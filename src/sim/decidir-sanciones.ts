/**
 * Las sanciones y los embargos (Fase 57, tarea f57-t3): se venden menos el uno al otro, así que cuestan a los dos. El
 * sancionado puede contestar, y si pierde mucho puede ceder en lo que se le pide. En una unión aduanera se votan
 * (decidir-tratados.ts). Parámetros en config/tratados.json. Motor puro, sin interfaz.
 */
import { conDatos } from './acontecimientos';
import type { Azar } from './azar';
import { contratosDe } from './combustibles';
import { COMBUSTIBLES, type TipoCombustible } from './combustibles-2010';
import { conComercio } from './comercio';
import config from './config/tratados.json';
import {
  anotar,
  cabezaDe,
  castigar,
  esMia,
  nuevaId,
  quitarBarreras,
  yoSoy,
} from './decidir-aranceles';
import { cortarCombustible, SIN_FECHA } from './decidir-combustibles';
import type { HechoComercio } from './decidir-comercio';
import { sumarMeses } from './efectos';
import {
  type ConTratados,
  type MotivoSancion,
  type NivelSancion,
  type Sancion,
} from './libre-comercio';
import { preverConLosDemas, type PrevisionTratado } from './negociar-tratados';
import type { Partida } from './partida';
import { apuntarEntreAduanas, relacionEntre } from './relaciones';
import { aduanaDe, decidePorSuCuenta, esUnionAduanera, paisesDeLaAduana } from './tratados';

const S = config.sanciones;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** La sanción que ha puesto una aduana a un país, si la hay. */
export const sancionDe = (partida: ConTratados, de: string, a: string): Sancion | undefined =>
  partida.sanciones?.find((s) => s.de === de && s.a === a);
/** Lo que se le puede pedir a un país: que quite lo que ha puesto, o que deje de reprimir. */
export function motivoContra(partida: Partida, de: string, a: string): MotivoSancion | null {
  if (partida.aduanas?.[aduanaDe(partida, a)]?.contra?.[de]) return 'aranceles';
  return reprime(partida, a) ? 'represion' : null;
}
/** ¿Ha reprimido hace poco un estallido social? (Donde no hay un Parlamento que vote.) */
export function reprime(partida: Partida, pais: string, meses = 18): boolean {
  const estado = partida.paises[pais];
  if (!estado || estado.camara?.vota !== false) return false;
  const desde = sumarMeses(partida.fecha, -meses);
  return (estado.historial ?? []).some((h) => h.tipo === 'estallidoSocial' && h.fecha >= desde);
}

export type NoSancion = 'mismo' | 'depende' | 'igual' | 'pronto' | 'sinDatos';
export interface PrevisionSancion extends PrevisionTratado {
  no: NoSancion | null;
  /** Desde cuándo se puede quitar, si es pronto. */
  desde?: string;
  motivo: MotivoSancion | null;
  /** La probabilidad de que el otro ceda en un año, y de que conteste. */
  cede: number;
  responde: number;
  /** Lo que se deja de comprar de petróleo y de gas (parte de lo que se compra) y los contratos que se rompen. */
  energia: { que: TipoCombustible; parte: number }[];
  contratos: number;
}
/** Las sanciones con una más, cambiada o sin ella. */
const conOtra = (
  { sanciones = [], ...resto }: ConTratados,
  de: string,
  a: string,
  nivel: 0 | NivelSancion,
): ConTratados => ({
  ...resto,
  sanciones: [
    ...sanciones.filter((s) => s.de !== de || s.a !== a),
    ...(nivel ? [{ id: '', de, a, nivel, desde: '' }] : []),
  ],
});
const contratosEntre = (partida: Partida, de: string, a: string) => {
  const suyos = paisesDeLaAduana(partida, de);
  return (partida.contratos ?? []).filter(
    (c) =>
      (c.vende === a && suyos.includes(c.compra)) || (c.compra === a && suyos.includes(c.vende)),
  );
};
/** Lo que pierde el sancionado (de lo que vende fuera), pasado a la probabilidad de que ceda en un mes. */
const cedeAlMes = (dano: number): number =>
  dano > 0 ? entre(S.cede.base + S.cede.dano * dano, 0, S.cede.maximo) : 0;
/** Lo que recuperaría el sancionado si se le quitara (de lo que vende fuera). */
const loQuePierde = (partida: Partida, de: string, a: string): number =>
  preverConLosDemas(partida, cabezaDe(partida, de), a, conOtra(partida, de, a, 0)).suyo;
/** Lo que se espera de sancionar a un país con un nivel (0: de quitar la sanción). */
export function preverSancion(
  partida: Partida,
  pais: string,
  a: string,
  nivel: 0 | NivelSancion,
): PrevisionSancion {
  const de = aduanaDe(partida, pais);
  const ya = sancionDe(partida, de, a);
  const p = preverConLosDemas(partida, pais, a, conOtra(partida, de, a, nivel));
  const motivo = motivoContra(partida, de, a);
  const estado = partida.paises[pais];
  const otro = partida.paises[a];
  const pronto = ya && nivel === 0 ? sumarMeses(ya.desde, S.levanta) : undefined;
  const no: NoSancion | null =
    !otro || !conComercio(otro) || !conComercio(estado) || (nivel && !S.cierra[nivel])
      ? 'sinDatos'
      : a === pais || aduanaDe(partida, a) === de
        ? 'mismo'
        : !decidePorSuCuenta(de)
          ? 'depende'
          : (ya?.nivel ?? 0) === nivel
            ? 'igual'
            : pronto && pronto > partida.fecha
              ? 'pronto'
              : null;
  const combustibles = estado?.energia?.combustibles;
  const energia =
    nivel === 3 && combustibles
      ? COMBUSTIBLES.flatMap((que) => {
          const parte = contratosDe(combustibles[que], pais, que)[a] ?? 0;
          return parte >= 0.01 ? [{ que, parte }] : [];
        })
      : [];
  const alMes = motivo ? cedeAlMes(-p.suyo) : 0;
  return {
    ...p,
    no,
    ...(pronto ? { desde: pronto } : {}),
    motivo,
    gusto:
      nivel > (ya?.nivel ?? 0)
        ? S[motivo ? 'conMotivo' : 'sinMotivo'][nivel]!
        : nivel === 0 && ya?.motivo && motivo
          ? -0.5
          : 0,
    cede: nivel ? 1 - (1 - alMes) ** 12 : 0,
    responde: nivel > (ya?.nivel ?? 0) ? contestaria(nivel as NivelSancion) : 0,
    energia,
    contratos:
      nivel === 3
        ? contratosEntre(partida, de, a).filter((c) => [c.vende, c.compra].includes(pais)).length
        : 0,
  };
}
const contestaria = (nivel: NivelSancion): number =>
  entre(S.responde.base + S.responde.porNivel * nivel, 0, 0.95);

const guardar = (partida: Partida, sanciones: Sancion[]): void => {
  if (sanciones.length) partida.sanciones = sanciones;
  else delete partida.sanciones;
};
function recordarSancion(partida: Partida, de: string, con: string, puntos: number): void {
  const tipo = puntos < 0 ? 'sancion' : 'sancionFuera';
  if (puntos) apuntarEntreAduanas(partida, de, con, { tipo, puntos, meses: S.recuerda });
}
/** Con un embargo se rompen los contratos y no se vende petróleo ni gas; al quitarlo, se puede volver a vender. */
function embargar(partida: Partida, de: string, a: string, si: boolean): void {
  if (si) {
    const rotos = new Set(contratosEntre(partida, de, a));
    if (rotos.size) {
      partida.contratos = partida.contratos!.filter((c) => !rotos.has(c));
      if (!partida.contratos.length) delete partida.contratos;
    }
  }
  for (const pais of paisesDeLaAduana(partida, de)) {
    const { comercio } = partida.paises[pais] ?? {};
    if (si && comercio?.ofertas) {
      comercio.ofertas = comercio.ofertas.filter((o) => o.con !== a);
    }
    for (const que of COMBUSTIBLES) {
      const compran = (quien: string, aQuien: string): boolean => {
        const c = partida.paises[quien]?.energia?.combustibles?.[que];
        return !!c && (contratosDe(c, quien, que)[aQuien] ?? 0) > 0;
      };
      for (const [vendedor, comprador] of [
        [pais, a],
        [a, pais],
      ] as const) {
        if (!si || compran(comprador, vendedor)) {
          cortarCombustible(
            partida.paises,
            vendedor,
            comprador,
            que,
            si ? SIN_FECHA : null,
            partida.fecha,
          );
        }
      }
    }
  }
}
/** Pone una sanción, la cambia de nivel o la quita (nivel 0). */
export function sancionar(
  partida: Partida,
  de: string,
  a: string,
  nivel: 0 | NivelSancion,
  azar: Azar | null,
  motivo: MotivoSancion | null = motivoContra(partida, de, a),
): void {
  const ya = sancionDe(partida, de, a);
  const quedan = (partida.sanciones ?? []).filter((s) => s !== ya);
  if (ya?.nivel === 3 && nivel !== 3) embargar(partida, de, a, false);
  if (nivel) {
    const sube = nivel > (ya?.nivel ?? 0);
    const contesta =
      sube &&
      !esMia(partida, a) &&
      decidePorSuCuenta(aduanaDe(partida, a)) &&
      azar?.probabilidad(contestaria(nivel))
        ? sumarMeses(partida.fecha, azar.entero(S.responde.meses[0]!, S.responde.meses[1]!))
        : ya?.contesta;
    guardar(partida, [
      ...quedan,
      {
        id: ya?.id ?? nuevaId(partida),
        de,
        a,
        nivel,
        desde: partida.fecha,
        ...(motivo ? { motivo } : {}),
        ...(contesta ? { contesta } : {}),
      },
    ]);
    if (nivel === 3 && ya?.nivel !== 3) embargar(partida, de, a, true);
    if (sube) {
      recordarSancion(partida, de, a, S.opinion[nivel]! - S.opinion[ya?.nivel ?? 0]!);
    }
  } else {
    guardar(partida, quedan);
    if (ya) recordarSancion(partida, de, a, S.quitar);
  }
}
/** Lo que cuenta la noticia de una sanción. */
export const datosDeLaSancion = (
  partida: Partida,
  { de, a, nivel, motivo }: Pick<Sancion, 'de' | 'a' | 'nivel' | 'motivo'>,
  visto: string,
): HechoComercio => ({
  con: esLaDe(partida, de, visto) ? a : de,
  sancion: { de, a, nivel, ...(motivo ? { motivo } : {}) },
  ...(esUnionAduanera(de) ? { union: de } : {}),
});
const esLaDe = (partida: Partida, aduana: string, pais: string): boolean =>
  aduana === pais || aduanaDe(partida, pais) === aduana;

// ── Cada mes ──

/** El sancionado contesta: corta el petróleo o el gas que vende, o pone un arancel. */
function contestar(partida: Partida, s: Sancion, azar: Azar): void {
  const otro = partida.paises[s.a];
  const suyos = paisesDeLaAduana(partida, s.de);
  const vendido = COMBUSTIBLES.filter((que) =>
    suyos.some((pais) => {
      const c = partida.paises[pais]?.energia?.combustibles?.[que];
      return c && (contratosDe(c, pais, que)[s.a] ?? 0) >= 0.03;
    }),
  );
  if (otro && s.nivel >= 2 && vendido.length && azar.probabilidad(S.responde.corta)) {
    for (const que of vendido) {
      for (const pais of suyos) {
        const c = partida.paises[pais]?.energia?.combustibles?.[que];
        if (!c || !(contratosDe(c, pais, que)[s.a] ?? 0)) continue;
        cortarCombustible(
          partida.paises,
          s.a,
          pais,
          que,
          sumarMeses(partida.fecha, 6),
          partida.fecha,
        );
      }
    }
    if (esMia(partida, s.de)) {
      const yo = yoSoy(partida);
      const mio = partida.paises[yo]?.energia?.combustibles;
      const parte = mio
        ? Math.max(...vendido.map((que) => contratosDe(mio[que], yo, que)[s.a] ?? 0))
        : 0;
      anotar(
        partida,
        yo,
        'sancionCorta',
        { con: s.a, parte: Math.round(1000 * parte) / 1000 },
        { intensidad: 3, aviso: true, importante: parte > 0 },
      );
    }
    return;
  }
  const de = aduanaDe(partida, s.a);
  castigar(
    partida,
    de,
    s.de,
    { clase: 'contra', grupo: 'alimentos', contra: de },
    { valor: S.responde.arancel[s.nivel - 1]! },
  );
}
/** Lo mismo, sin lo que iba a contestar. */
const sinContestar = (s: Sancion): Sancion => {
  const nueva = { ...s };
  delete nueva.contesta;
  return nueva;
};
export function mesDeSanciones(partida: Partida, azar: Azar): void {
  for (const s of [...(partida.sanciones ?? [])]) {
    if (s.contesta && s.contesta <= partida.fecha) {
      guardar(
        partida,
        partida.sanciones!.map((x) => (x === s ? sinContestar(x) : x)),
      );
      contestar(partida, s, azar);
    }
    const hoy = partida.sanciones?.find((x) => x.id === s.id);
    if (!hoy) continue;
    const mia = esMia(partida, hoy.de);
    // Lo que pierde le hace ceder: quita sus aranceles o deja de reprimir.
    if (hoy.motivo && !esMia(partida, hoy.a)) {
      const sigue =
        hoy.motivo === 'aranceles'
          ? Boolean(partida.aduanas?.[aduanaDe(partida, hoy.a)]?.contra?.[hoy.de])
          : true;
      if (sigue && azar.probabilidad(cedeAlMes(loQuePierde(partida, hoy.de, hoy.a)))) {
        if (hoy.motivo === 'aranceles') quitarBarreras(partida, aduanaDe(partida, hoy.a), hoy.de);
        const { motivo, ...resto } = hoy;
        guardar(
          partida,
          partida.sanciones!.map((x) => (x === hoy ? resto : x)),
        );
        if (mia) {
          anotar(
            partida,
            yoSoy(partida),
            'sancionCede',
            { ...datosDeLaSancion(partida, hoy, yoSoy(partida)), motivo },
            { intensidad: 3, aviso: true, importante: true, popularidad: 1.2 },
          );
        }
      }
    }
    // Las de los demás se quitan solas con el tiempo, o cuando ya no hay motivo.
    if (mia) continue;
    const [min, max] = S.ia.meses as [number, number];
    const lleva = sumarMeses(hoy.desde, min) < partida.fecha;
    const quedan = partida.sanciones?.find((x) => x.id === s.id);
    if (!quedan || !(lleva || !quedan.motivo)) continue;
    if (!azar.probabilidad(quedan.motivo ? 2 / (max - min) : 0.25)) continue;
    sancionar(partida, quedan.de, quedan.a, 0, null);
    if (esMia(partida, quedan.a)) {
      anotar(
        partida,
        yoSoy(partida),
        'sancionFuera',
        datosDeLaSancion(partida, quedan, yoSoy(partida)),
        {
          intensidad: 3,
          aviso: true,
          importante: true,
        },
      );
    }
  }
}
/** Los países que reprimen este mes, y quién los puede sancionar. */
export function aQuienSancionarian(
  partida: Partida,
  azar: Azar,
): { de: string; a: string; nivel: NivelSancion }[] {
  const salen: { de: string; a: string; nivel: NivelSancion }[] = [];
  for (const [a, estado] of Object.entries(partida.paises)) {
    if (!conDatos(estado) || !reprime(partida, a, 1)) continue;
    for (const de of ['USA', 'UE']) {
      // (El jugador decide las suyas; en su unión, se votan.)
      if (de === aduanaDe(partida, a) || de === yoSoy(partida)) continue;
      if (sancionDe(partida, de, a)) continue;
      // (A un aliado casi nunca; a un rival, antes.)
      const relacion = relacionEntre(partida, cabezaDe(partida, de), a);
      const veces = entre(1 - relacion / S.ia.relacion, S.ia.aliado, 2);
      if (!azar.probabilidad(entre(S.ia.mes * veces, 0, 0.95))) continue;
      salen.push({ de, a, nivel: azar.probabilidad(0.35) ? 2 : 1 });
    }
  }
  return salen;
}
