/**
 * La reforma de las pensiones (Fase 38): cómo se vota, qué se prevé, el pacto con los sindicatos y los
 * empresarios (como en la ley laboral) y lo que hacen los países de la IA.
 *
 * El registro de la ley y el día en que se vota están en medidas.ts. Motor puro; parámetros en
 * src/sim/config/pensiones.json.
 */
import { conDatos, servicioDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/pensiones.json';
import configLaboral from './config/laboral.json';
import { anotarDecision, preverHuelga } from './decisiones-ia';
import type { Demografia } from './demografia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Agente } from './laboral';
import type { Sistema } from './motor';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import {
  aplicarPensiones,
  cambioDePensiones,
  gustanPensiones,
  gustoPensiones,
  mesDePensiones,
  poblacionFutura,
  popularidadPorMayores,
  proyectarPensiones,
  type CambioPensiones,
  type Pensiones,
} from './pensiones';
import { totalGastos, totalIngresos } from './presupuesto';

const { ley: W, ia: Q } = config;
const T = configLaboral.pacto;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

export type EstadoPensiones = PaisConDatos & { pensiones: Pensiones; demografia: Demografia };
export const conPensiones = (estado: EstadoPais | undefined | null): estado is EstadoPensiones =>
  !!estado && conDatos(estado) && !!estado.pensiones && !!estado.demografia;

/** Los años que se miran para saber lo que ahorra o cuesta una reforma. */
const HORIZONTE = 10;

/**
 * Lo que cuesta al Estado al año, de media, en los próximos diez años (dólares de hoy; negativo, lo que
 * ahorra). Lo que se mete en el fondo cuenta como coste, aunque siga siendo del Estado.
 */
export function costeDeReforma(estado: EstadoPensiones, cambio: CambioPensiones): number {
  const futura = poblacionFutura(estado.demografia, HORIZONTE);
  const [sin, con] = [null, cambio].map((x) =>
    proyectarPensiones(estado, futura, x)
      .slice(1)
      .reduce((t, { saldo }) => t + saldo, 0),
  );
  const ahorro =
    ((cambio.ahorro ?? estado.pensiones.politica.ahorro) - estado.pensiones.politica.ahorro) *
    totalIngresos(estado.presupuesto);
  return Math.round((sin! - con!) / HORIZONTE + ahorro);
}

/** La popularidad que da o quita, con lo que ayuda haberla pactado. */
export const gustoPensionesConPacto = (
  pensiones: Pensiones,
  cambio: CambioPensiones,
  pactos: readonly Agente[],
): number => redondo(gustoPensiones(pensiones, cambio) + T.popularidad * pactos.length);

/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoPensiones(
  estado: EstadoPais,
  cambio: CambioPensiones,
  {
    campana = 0,
    pactos = [],
    huelga = 0,
  }: { campana?: number; pactos?: readonly Agente[]; huelga?: number } = {},
): PrevisionVoto | null {
  if (!conPensiones(estado)) return null;
  const { base, porPopularidad, porCoste, porDeficit, pacto } = W.voto;
  const gusto = gustoPensionesConPacto(estado.pensiones, cambio, pactos);
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const parte = costeDeReforma(estado, cambio) / ingresos;
  const cuentas =
    parte > 0 ? -porCoste * parte * (1 + porDeficit * deficit) : -porCoste * parte * deficit;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: base + porPopularidad * gusto },
      { factor: 'coste', valor: entre(cuentas, -0.4, 0.15) },
      ...(pactos.length ? [{ factor: 'pacto' as const, valor: pacto * pactos.length }] : []),
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
      ...(huelga ? [{ factor: 'huelga' as const, valor: huelga }] : []),
    ],
    gusto,
  );
}

/** ¿Hasta cuándo no se puede reformar otra vez? Null si ya se puede. */
export function pensionesDesde(
  { pensiones }: Pick<EstadoPais, 'pensiones'>,
  fecha: string,
): string | null {
  const desde = pensiones?.desde ? sumarMeses(pensiones.desde, W.meses) : null;
  return desde && desde > fecha ? desde : null;
}

/** La probabilidad de que la reforma acabe en una huelga general, según la fuerza de los sindicatos. */
export function riesgoPorPensiones(
  { pensiones, laboral }: Pick<EstadoPais, 'pensiones' | 'laboral'>,
  cambio: CambioPensiones,
  pactos: readonly Agente[] = [],
): number {
  if (!pensiones || pactos.includes('sindicatos')) return 0;
  const { desde, porPunto, maxima } = W.protesta;
  const molesta = -gustanPensiones('sindicatos', pensiones, cambio) - desde;
  return (
    Math.round(100 * entre((molesta * porPunto * (laboral?.sindical ?? 50)) / 50, 0, maxima)) / 100
  );
}

/** Se vota la reforma (o se aprueba por decreto, donde no se vota) y queda anotada en el historial. */
export function votarPensiones(
  partida: Partida,
  pais: string,
  pide: CambioPensiones,
  azar: Azar,
  {
    fecha = partida.fecha,
    campana = 0,
    pactos = [],
    votosDeHuelga = 0,
    sinHuelga = false,
  }: {
    fecha?: string;
    campana?: number;
    pactos?: readonly Agente[];
    /** Los votos que le ha quitado una huelga, y si ya se ha visto antes si la provoca. */
    votosDeHuelga?: number;
    sinHuelga?: boolean;
  } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conPensiones(estado)) return null;
  const cambio = cambioDePensiones(estado, pide);
  if (!cambio) return null;
  const { camara, pensiones } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota
    ? preverVotoPensiones(estado, cambio, { campana, pactos, huelga: votosDeHuelga })
    : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoPensionesConPacto(pensiones, cambio, pactos);
  const coste = costeDeReforma(estado, cambio);
  const antes = { ...pensiones.politica };
  // (La que gusta menos a los mayores y a los trabajadores es un recorte; la otra, una mejora.)
  const mejora = gustanPensiones('sindicatos', pensiones, cambio) >= 0;
  const huelga = votos.aprobada ? riesgoPorPensiones(estado, cambio, pactos) : 0;
  if (votos.aprobada) {
    aplicarPensiones(pensiones, cambio, fecha);
    delete pensiones.borrador;
    delete pensiones.pactos;
  }
  const hecho = anotarDecision(
    partida,
    pais,
    !votos.aprobada ? 'pensionesRechazada' : mejora ? 'pensionesMejora' : 'pensionesReforma',
    {
      fecha,
      intensidad: 2,
      popularidad: votos.aprobada ? gusto : (prevision?.siSePierde ?? 0),
      votacion: {
        escanos: camara?.escanos ?? 0,
        ...votos,
        ...(seVota ? {} : { decreto: true }),
        cambios: [],
        dinero: 0,
        ley: 'pensiones',
      },
      pensiones: { cambio, antes, coste },
    },
  );
  if (!sinHuelga && huelga > 0 && azar.probabilidad(huelga)) {
    preverHuelga(partida, pais, fecha, azar, 'pensiones');
  }
  return hecho;
}

// ── Qué hace la IA ──

/** Lo que cambiaría un Gobierno de la IA hoy; null si no ve motivo. */
export function loQueHariaConLasPensiones(estado: EstadoPensiones): CambioPensiones | null {
  const { economia, presupuesto, popularidad, pensiones } = estado;
  const { politica: p, fondo } = pensiones;
  const ingresos = totalIngresos(presupuesto);
  const saldo = (ingresos - totalGastos(presupuesto)) / pibNominal(economia);
  const carga = presupuesto.transversales.pensiones / Math.max(1, ingresos);
  if (saldo < Q.cuentasMalas && p.ahorro > 0) return { ahorro: 0 };
  if (saldo < Q.cuentasMalas && carga > Q.carga) {
    return p.edad < Q.edadMaxima
      ? { edad: Math.min(Q.edadMaxima, p.edad + Q.edad) }
      : { cuantia: p.cuantia + Q.cuantia };
  }
  if (saldo > Q.cuentasSanas && p.cobertura < 0.8) return { cobertura: p.cobertura + Q.cobertura };
  if (saldo > Q.cuentasSanas && p.ahorro === 0) return { ahorro: Q.ahorro };
  if (popularidad < Q.impopular && saldo > Q.cuentasMalas) {
    return { cuantia: p.cuantia + Q.regalo };
  }
  // (Sin fondo del que sacar, se deja de sacar.)
  if (p.ahorro < 0 && fondo <= 0) return { ahorro: 0 };
  return null;
}

function comoIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conPensiones(estado)) return;
  const { desde } = estado.pensiones;
  if (desde && sumarMeses(desde, Q.espera) > fecha) return;
  // (Una mala Presidencia deja las reformas para más tarde.)
  if (azar.probabilidad(Math.max(0, 50 - servicioDe(estado, 'presidencia')) / 60)) return;
  const pide = loQueHariaConLasPensiones(estado);
  const cambio = pide && cambioDePensiones(estado, pide);
  if (cambio) votarPensiones(partida, pais, cambio, azar, { fecha });
}

/** Cada mes: las reformas se van notando y los mayores están más o menos contentos. */
export const sistemaPensiones: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conPensiones(estado)) continue;
      if (id !== partida.jugador.paisId && azar.probabilidad(1 / Q.cadaMeses)) {
        comoIa(partida, id, fecha, azar);
      }
      mesDePensiones(estado);
      estado.popularidad = entre(
        estado.popularidad + popularidadPorMayores(estado.pensiones.animo, estado.demografia),
        0,
        100,
      );
    }
  }
};
