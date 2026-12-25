/**
 * La ley laboral (Fase 37): qué gusta y a quién molesta, cómo se vota, qué se prevé, el pacto previo con los
 * sindicatos y los empresarios, y lo que hacen los países de la IA.
 *
 * - A los sindicatos les gusta lo que protege a los trabajadores; a los empresarios, lo que abarata contratar
 *   y despedir. Lo que piensan dura mientras dura la ley.
 * - Si se pacta antes en una reunión, la ley tiene más votos y no provoca huelgas. Si después se presenta otra
 *   que les gusta menos, el pacto se rompe y se recuerda.
 *
 * El registro de la ley y el día en que se vota están en medidas.ts. Motor puro; parámetros en
 * src/sim/config/laboral.json.
 */
import { conDatos, servicioDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/laboral.json';
import { anotarDecision, preverHuelga } from './decisiones-ia';
import { cambiarConfianza, durezaDe, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  AGENTES,
  aplicarLaboral,
  cambioLaboral,
  costeLaboral,
  gustaA,
  gustoLaboral,
  mesLaboral,
  salariosDe,
  type Agente,
  type CambioLaboral,
  type Laboral,
  type PoliticaLaboral,
} from './laboral';
import type { Sistema } from './motor';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import { simular, type MesPrevisto } from './prevision';

const { ley: W, pacto: T, ia: Q } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

export type EstadoLaboral = PaisConDatos & { laboral: Laboral };
export const conLaboral = (estado: EstadoPais | undefined | null): estado is EstadoLaboral =>
  !!estado && conDatos(estado) && !!estado.laboral;

/** El dinero que se paga a los parados al año. */
const enPrestaciones = ({ presupuesto, economia }: PaisConDatos): number =>
  presupuesto.prestacionParado * economia.paro * presupuesto.activos;

/** Una copia de lo que toca la ley, para probarla sin cambiar la partida. */
const copiaDe = (estado: EstadoLaboral): EstadoLaboral => ({
  ...estado,
  economia: structuredClone(estado.economia),
  presupuesto: structuredClone(estado.presupuesto),
  laboral: structuredClone(estado.laboral),
});

/** Lo que costará de más al año un cambio cuando esté todo en marcha (dólares; negativo, si se ahorra). */
export function costeDelCambioLaboral(estado: EstadoLaboral, cambio: CambioLaboral): number {
  const despues = copiaDe(estado);
  aplicarLaboral(despues, cambio, '');
  return Math.round(
    costeLaboral(despues, true) -
      costeLaboral(estado, true) +
      enPrestaciones(despues) -
      enPrestaciones(estado),
  );
}

// ── El voto ──

/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoLaboral(
  estado: EstadoPais,
  cambio: CambioLaboral,
  { campana = 0, pactos = [] }: { campana?: number; pactos?: readonly Agente[] } = {},
): PrevisionVoto | null {
  if (!conLaboral(estado)) return null;
  const { base, porPopularidad, porCoste, porDeficit, pacto } = W.voto;
  const gusto = gustoConPacto(estado.laboral, cambio, pactos);
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const parte = costeDelCambioLaboral(estado, cambio) / ingresos;
  const cuentas = parte > 0 ? -porCoste * parte * (1 + porDeficit * deficit) : -parte * deficit;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: base + porPopularidad * gusto },
      { factor: 'coste', valor: cuentas },
      ...(pactos.length ? [{ factor: 'pacto' as const, valor: pacto * pactos.length }] : []),
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    gusto,
  );
}
/** La popularidad que da o quita, con lo que ayuda haberla pactado. */
export const gustoConPacto = (
  laboral: Laboral,
  cambio: CambioLaboral,
  pactos: readonly Agente[],
): number => redondo(gustoLaboral(laboral, cambio) + T.popularidad * pactos.length);

/** ¿Hasta cuándo no se puede cambiar otra vez? Null si ya se puede. */
export function laboralDesde(
  { laboral }: Pick<EstadoPais, 'laboral'>,
  fecha: string,
): string | null {
  const desde = laboral?.desde ? sumarMeses(laboral.desde, W.meses) : null;
  return desde && desde > fecha ? desde : null;
}

/** La probabilidad de que la ley acabe en una huelga general. */
export function riesgoDeHuelga(
  laboral: Laboral,
  cambio: CambioLaboral,
  pactos: readonly Agente[] = [],
): number {
  if (pactos.includes('sindicatos')) return 0;
  const { desde, porPunto, maxima } = W.protesta;
  const molesta = -gustaA('sindicatos', laboral, cambio) - desde;
  return redondo100(entre((molesta * porPunto * laboral.sindical) / 50, 0, maxima));
}
const redondo100 = (n: number): number => Math.round(n * 100) / 100;

function aplicar(
  partida: Partida,
  pais: string,
  estado: EstadoLaboral,
  cambio: CambioLaboral,
  fecha: string,
): void {
  const { empresas, consumidores, maxima } = W.confianza;
  const { economia, laboral } = estado;
  const paraEmpresas = entre(
    empresas * gustaA('empresarios', laboral, cambio),
    -maxima,
    maxima / 2,
  );
  const paraConsumidores = entre(
    consumidores * gustaA('sindicatos', laboral, cambio),
    -maxima,
    maxima / 2,
  );
  cambiarConfianza(economia, (paraEmpresas + paraConsumidores) / 2);
  aplicarLaboral(
    estado,
    cambio,
    fecha,
    pais === partida.jugador.paisId ? partida.presupuestoDecidido : null,
  );
  delete laboral.borrador;
  delete laboral.pactos;
}

/** Se vota la ley (o se aprueba por decreto, donde no se vota) y queda anotada en el historial. */
export function votarLaboral(
  partida: Partida,
  pais: string,
  pide: CambioLaboral,
  azar: Azar,
  {
    fecha = partida.fecha,
    campana = 0,
    pactos = [],
  }: { fecha?: string; campana?: number; pactos?: readonly Agente[] } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conLaboral(estado)) return null;
  const cambio = cambioLaboral(estado, pide);
  if (!cambio) return null;
  const { camara, laboral } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota ? preverVotoLaboral(estado, cambio, { campana, pactos }) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoConPacto(laboral, cambio, pactos);
  const coste = costeDelCambioLaboral(estado, cambio);
  const antes = { ...laboral.politica };
  // (La que protege menos a los trabajadores es una reforma; la otra, una ley de derechos.)
  const protege = gustaA('sindicatos', laboral, cambio) >= 0;
  const huelga = votos.aprobada ? riesgoDeHuelga(laboral, cambio, pactos) : 0;
  if (votos.aprobada) aplicar(partida, pais, estado, cambio, fecha);
  const hecho = anotarDecision(
    partida,
    pais,
    !votos.aprobada ? 'laboralRechazada' : protege ? 'laboralAprobada' : 'laboralRecortada',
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
        ley: 'laboral',
      },
      laboral: { cambio, antes, coste },
    },
  );
  if (huelga > 0 && azar.probabilidad(huelga)) preverHuelga(partida, pais, fecha, azar);
  return hecho;
}

// ── El pacto ──

/** Los pactos que valen hoy para una ley, y los que se rompen si se presenta. */
export function pactosPara(
  laboral: Laboral,
  cambio: CambioLaboral,
  fecha: string,
): { valen: Agente[]; rotos: Agente[] } {
  const suyos = AGENTES.filter((quien) => (laboral.pactos?.[quien]?.hasta ?? '') > fecha);
  const vale = (quien: Agente): boolean =>
    gustaA(quien, laboral, cambio) >=
    gustaA(quien, laboral, laboral.pactos![quien]!.cambio) - T.margen;
  return { valen: suyos.filter(vale), rotos: suyos.filter((quien) => !vale(quien)) };
}
/** Lo que cuesta romper un pacto: puntos de opinión y de la palabra del Gobierno. */
export const PACTO_ROTO = { opinion: T.roto, palabra: T.palabra } as const;

// ── Qué se prevé ──

/** Cómo estaría el país dentro de dos años. */
export interface PrevisionLaboral {
  mes: MesPrevisto;
  /** Los salarios al mes (dólares). */
  medio: number;
  bajo: number;
  minimo: number;
  /** Los puntos de paro que sube una caída de la economía del 3 %. */
  crisis: number;
  /** Lo que se paga a los parados, en renta mínima y en dependencia (dólares al año). */
  gasto: number;
  sindical: number;
  popularidad: number;
}
export const MESES_LABORAL = 24;

/** Lo que pasaría con una ley (o sin cambiar nada) en dos años, con las mismas reglas que la partida. */
export function preverLaboral(
  partida: Partida,
  pais: string,
  pide: CambioLaboral | null,
  { meses = MESES_LABORAL, pactos = [] }: { meses?: number; pactos?: readonly Agente[] } = {},
): PrevisionLaboral | null {
  const estado = partida.paises[pais];
  if (!conLaboral(estado)) return null;
  const cambio = pide && cambioLaboral(estado, pide);
  const copia = { ...estado, laboral: structuredClone(estado.laboral) };
  const { economia, presupuesto, mercado, tesoreria } = estado;
  const { meses: previstos } = simular(
    pais,
    { economia, presupuesto, mercado: mercado ?? null, tesoreria },
    {
      fecha: partida.fecha,
      meses,
      dureza: durezaDe(partida.opciones.dificultad),
      popularidad: estado.popularidad,
      cadaMes: (mes, suyo) => {
        copia.economia = suyo.economia;
        copia.presupuesto = suyo.presupuesto;
        if (mes === 0 && cambio) aplicarLaboral(copia, cambio, partida.fecha);
        mesLaboral(copia);
        return undefined;
      },
    },
  );
  return {
    mes: previstos.at(-1)!,
    ...salariosDe(copia),
    crisis: 3 * copia.economia.sensibilidadParo,
    gasto: enPrestaciones(copia) + costeLaboral(copia),
    sindical: copia.laboral.sindical,
    popularidad: cambio ? gustoConPacto(estado.laboral, cambio, pactos) : 0,
  };
}

// ── Qué hace la IA ──

/** Lo que cambiaría un Gobierno de la IA hoy; null si no ve motivo. */
export function loQueHariaConElTrabajo(estado: EstadoLaboral): CambioLaboral | null {
  const { economia, presupuesto, popularidad, laboral } = estado;
  const { politica: p } = laboral;
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pibNominal(economia);
  const paro2010 = economia.serieParo[0] ?? economia.paro;
  if (economia.paro > paro2010 + Q.paroAlto) {
    return { despido: Math.max(0, p.despido + Q.despido), temporales: p.temporales + Q.temporales };
  }
  if (saldo < Q.cuentasMalas && p.cuantia * p.duracion > 0) {
    return { duracion: Math.round(p.duracion * Q.duracion), cuantia: p.cuantia * Q.cuantia };
  }
  if (popularidad < Q.impopular && p.minimo > 0) return { minimo: p.minimo + Q.minimo };
  if (saldo > Q.cuentasSanas) {
    return { renta: p.renta + Q.renta, dependencia: p.dependencia + Q.dependencia };
  }
  return null;
}

function comoIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conLaboral(estado)) return;
  const { desde, politica } = estado.laboral;
  if (desde && sumarMeses(desde, Q.espera) > fecha) return;
  let cambio = loQueHariaConElTrabajo(estado);
  // Una mala Presidencia no siempre acierta: sube el salario mínimo de golpe, o recorta donde no toca.
  const mala = Math.max(0, 50 - servicioDe(estado, 'presidencia')) / 50;
  if (azar.probabilidad(Q.alReves * mala)) {
    cambio = azar.probabilidad(0.5)
      ? { minimo: politica.minimo + 3 * Q.minimo }
      : { duracion: Math.round(politica.duracion * Q.duracion), despido: politica.despido + 8 };
  }
  const valido = cambio && cambioLaboral(estado, cambio);
  if (!valido) return;
  // (La que no va a salir, casi nunca se presenta.)
  const voto = estado.camara?.vota ? preverVotoLaboral(estado, valido) : null;
  if (voto && voto.probabilidad < Q.sinVotos && azar.probabilidad(Q.desiste)) return;
  votarLaboral(partida, pais, valido, azar, { fecha });
}

/** Cada mes: lo que cambió la ley se va notando. */
export const sistemaLaboral: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conLaboral(estado)) continue;
      if (id !== partida.jugador.paisId && azar.probabilidad(1 / Q.cadaMeses)) {
        comoIa(partida, id, fecha, azar);
      }
      mesLaboral(estado);
    }
  }
};

export type { PoliticaLaboral };
