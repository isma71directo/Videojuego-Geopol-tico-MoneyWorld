/**
 * Las cumbres (Fase 59; GDD 6.19): el país del jugador invita a otros a hablar de un tema, o va a la que organiza otro.
 *
 * - Cada invitado va o no según cómo se lleva con quien invita, lo que pesa este, lo que le interesa el tema y si va un rival suyo.
 * - Si acaban en acuerdo, todos se llevan algo mejor y, según el tema, se vende más, es más fácil firmar pactos, mejora la imagen o
 *   se acercan los que estaban enfrentados. Si no, se ha gastado el dinero y lo nota la imagen.
 *
 * Motor puro, sin interfaz; parámetros en «cumbres», en src/sim/config/diplomacia.json.
 */
import { conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/diplomacia.json';
import relaciones from './config/relaciones.json';
import { sumarMeses } from './efectos';
import { escalaDe } from './embajadas';
import { pesoEnElMundo } from './imagen';
import type { Partida } from './partida';
import { gruposDe } from './alianzas';
import { apuntarEntre, libertadesDe, relacionEntre } from './relaciones';
import { seReconocen } from './tension';
import { deQuienDepende } from './tratados';
import type { Cumbre, TemaCumbre } from './viajes';
import { TEMAS_CUMBRE } from './viajes';
import {
  anotarDiplomacia,
  enLaImagen,
  facilitar,
  losImportantes,
  venderMas,
  type ComoSale,
} from './visitas';

const C = config.cumbres;
const VECES = relaciones.partes.recuerdos.veces;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

/** Lo que le interesa un tema a un país (de −1 a 1). */
export function leInteresa(partida: Partida, pais: string, tema: TemaCumbre): number {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return 0;
  const { economia, mercado } = estado;
  if (tema === 'economia') return entre((economia.paro - 6) / 8, -0.2, 1);
  if (tema === 'clima') return entre((libertadesDe(pais) - 55) / 40, -1, 1);
  if (tema === 'seguridad') return gruposDe(partida, pais).length > 1 ? 0.5 : 0;
  // (La paz, a quien tiene cerca un conflicto.)
  const cerca = Object.keys(partida.paises).filter(
    (x) =>
      x !== pais &&
      deQuienDepende(x) === x &&
      partida.paises[x]!.mercado?.region === mercado?.region,
  );
  return cerca.some((x) => relacionEntre(partida, pais, x) <= C.viene.rival[0]!) ? 1 : -0.3;
}
export type NoViene = 'relacion' | 'rival' | 'noReconocido' | null;
export interface Invitado {
  pais: string;
  viene: boolean;
  no: NoViene;
  /** Lo que le falta o le sobra para ir (puntos de relación). */
  nota: number;
  rival?: string;
}
/** Quién iría y quién no. */
export function preverInvitados(
  partida: Partida,
  sede: string,
  tema: TemaCumbre,
  quienes: readonly string[],
): Invitado[] {
  const { relacion, peso, interesa, rival } = C.viene;
  const pesa = peso * Math.log10(1 + 100 * pesoEnElMundo(partida, sede));
  return quienes.map((pais) => {
    if (!seReconocen(partida, sede, pais))
      return { pais, viene: false, no: 'noReconocido', nota: -100 };
    const enfrente =
      tema === 'paz'
        ? undefined
        : quienes.find((x) => x !== pais && relacionEntre(partida, pais, x) <= rival[0]!);
    const sin =
      relacionEntre(partida, sede, pais) +
      pesa +
      interesa * leInteresa(partida, pais, tema) -
      relacion;
    const nota = Math.round(sin + (enfrente ? rival[1]! : 0));
    return {
      ...{ pais, nota, viene: nota >= 0 },
      no: nota >= 0 ? null : sin >= 0 ? 'rival' : 'relacion',
      ...(enfrente ? { rival: enfrente } : {}),
    };
  });
}
export type NoCumbre = 'pocos' | 'muchos' | 'pronto' | 'yaHay' | 'dinero' | null;
export interface PrevisionCumbre {
  no: NoCumbre;
  desde?: string;
  invitados: Invitado[];
  vienen: string[];
  dias: number;
  coste: number;
  /** La probabilidad de acabar en acuerdo. */
  acuerdo: number;
  /** Si lo hay: los puntos con cada uno, lo que se vende de más a cada uno, y la imagen. */
  puntos: number;
  vende: number;
  imagen: number;
  /** La parte del mundo (en producción) que va. */
  pesan: number;
}
/** La probabilidad de que una cumbre acabe en acuerdo. */
function suerteDe(
  partida: Partida,
  sede: string,
  tema: TemaCumbre,
  vienen: readonly string[],
): number {
  const L = C.suerte;
  const todos = [sede, ...vienen];
  const pares = todos.flatMap((a, i) =>
    todos.slice(i + 1).map((b) => relacionEntre(partida, a, b)),
  );
  const media = pares.length ? suma(pares) / pares.length : 0;
  const nota = partida.paises[sede]?.imagen?.nota ?? 50;
  return entre(
    L.base + L.relacion * media + L.imagen * (nota - 50) + L.cada * vienen.length + L.temas[tema],
    L.limites[0]!,
    L.limites[1]!,
  );
}
const imagenPorTema = (tema: TemaCumbre): number =>
  tema === 'clima' ? C.clima[0]! : tema === 'paz' ? C.paz.imagen[0]! : 0;
export function preverCumbre(
  partida: Partida,
  pais: string,
  tema: TemaCumbre,
  quienes: readonly string[],
): PrevisionCumbre {
  const estado = partida.paises[pais]!;
  const suya = estado.diplomacia;
  const invitados = preverInvitados(partida, pais, tema, quienes);
  const vienen = invitados.filter((x) => x.viene).map((x) => x.pais);
  const desde = suya?.ultimaCumbre && sumarMeses(suya.ultimaCumbre, C.descanso);
  const [fijo, cada] = C.coste as [number, number];
  const coste = (fijo + cada * vienen.length) * Math.max(0.25, escalaDe(estado));
  const pesan = suma(vienen.map((x) => pesoEnElMundo(partida, x)));
  const no: NoCumbre = suya?.cumbres?.some((x) => x.sede === pais)
    ? 'yaHay'
    : desde && desde > partida.fecha
      ? 'pronto'
      : quienes.length > C.maximo
        ? 'muchos'
        : vienen.length < C.minimo
          ? 'pocos'
          : estado.tesoreria < coste
            ? 'dinero'
            : null;
  return {
    ...{ no, invitados, vienen, dias: C.dias, coste, pesan },
    ...(no === 'pronto' ? { desde: desde! } : {}),
    acuerdo: vienen.length ? suerteDe(partida, pais, tema, vienen) : 0,
    puntos: VECES * C.bien[0]!,
    vende: tema === 'economia' ? Math.exp(C.economia.vende) - 1 : 0,
    imagen: Math.round(10 * (imagenPorTema(tema) + C.imagen[0]! * pesan)) / 10,
  };
}

/** Llega el día: acaba en acuerdo o no. */
export function celebrarCumbre(partida: Partida, cumbre: Cumbre, azar: Azar): Acontecimiento {
  const pais = partida.jugador.paisId;
  const { sede, tema, quienes, coste } = cumbre;
  const propia = sede === pais;
  const suya = partida.paises[pais]!.diplomacia!;
  // (Quien se ha enfadado desde que aceptó ya no va.)
  const van = propia
    ? preverInvitados(partida, sede, tema, quienes)
        .filter((x) => x.nota >= -8)
        .map((x) => x.pais)
    : quienes.filter((x) => x !== pais && x !== sede);
  const otros = propia ? van : [sede, ...van];
  const bastan = van.length + (propia ? 0 : 1) >= C.minimo;
  const bien =
    bastan && azar.probabilidad(suerteDe(partida, sede, tema, propia ? van : [...van, pais]));
  const como: ComoSale = bien ? 'bien' : bastan ? 'regular' : 'mal';
  const [puntos, meses, gusta] = (bien ? C.bien : C.sin) as [number, number, number];
  for (const x of otros)
    apuntarEntre(partida, pais, x, {
      tipo: 'cumbre',
      puntos: propia || x === sede ? puntos : puntos / 2,
      meses,
    });
  if (bien) {
    const [suyos, dura] = C.entreSi as [number, number];
    for (const [i, a] of otros.entries())
      for (const b of otros.slice(i + 1)) {
        const enfrentados = tema === 'paz' && relacionEntre(partida, a, b) <= C.paz.desde;
        const [n, m] = enfrentados ? (C.paz.puntos as [number, number]) : [suyos, dura];
        apuntarEntre(partida, a, b, { tipo: 'cumbre', puntos: n, meses: m });
      }
    if (tema === 'economia') {
      for (const x of otros) {
        venderMas(partida, pais, x, C.economia.vende * (propia ? 1 : 0.5));
        venderMas(partida, x, pais, C.economia.vende / 2);
      }
      const { economia } = partida.paises[pais]!;
      if (economia) economia.confianzaEmpresas += C.economia.confianza * (propia ? 1 : 0.5);
    }
    if (tema === 'seguridad') for (const x of otros) facilitar(partida, x, C.seguridad);
  }
  if (propia) {
    suya.ultimaCumbre = partida.fecha;
    const pesan = suma(van.map((x) => pesoEnElMundo(partida, x)));
    const [, dura] = C.imagen as [number, number];
    enLaImagen(partida, pais, bien ? imagenPorTema(tema) + C.imagen[0]! * pesan : -1.2, dura);
  }
  return anotarDiplomacia(
    partida,
    pais,
    'cumbre',
    { con: sede, sede, tema, como, quienes: van.slice(0, C.maximo) },
    { coste, popularidad: propia ? gusta : gusta / 2, intensidad: propia ? 3 : 2 },
  );
}

/** Otro país invita al del jugador a una cumbre, si alguno lo hace este mes. */
export function quienInvita(
  partida: Partida,
  azar: Azar,
): { de: string; tema: TemaCumbre; quienes: string[] } | null {
  const pais = partida.jugador.paisId;
  const I = C.invitan;
  if (!azar.probabilidad(I.mes)) return null;
  const importantes = losImportantes(partida, 40);
  const region = partida.paises[pais]?.mercado?.region;
  const sedes = importantes.filter(
    (x) =>
      seReconocen(partida, pais, x) &&
      relacionEntre(partida, pais, x) >= 0 &&
      (partida.paises[x]?.mercado?.region === region || pesoEnElMundo(partida, x) > 0.015),
  );
  if (!sedes.length) return null;
  const de = azar.elegir(sedes)!;
  const tema = azar.elegir(TEMAS_CUMBRE)!;
  const [min, max] = I.cuantos as [number, number];
  const suRegion = partida.paises[de]?.mercado?.region;
  const lista = losImportantes(partida, 110)
    .filter(
      (x) =>
        x !== de && (partida.paises[x]?.mercado?.region === suRegion || importantes.includes(x)),
    )
    .filter((x) => seReconocen(partida, de, x) && relacionEntre(partida, de, x) >= 0);
  const quienes = azar.barajar(lista).slice(0, azar.entero(min, max));
  return quienes.length < C.minimo ? null : { de, tema, quienes };
}
