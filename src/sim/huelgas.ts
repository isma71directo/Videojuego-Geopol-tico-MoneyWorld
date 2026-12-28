/**
 * Las huelgas en el país del jugador (tarea f38-t2; decisiones del jugador, 25/12/2026: negociar antes, servicios
 * mínimos, prohibirla y campaña de opinión).
 *
 * - Se convocan con fecha, por una ley que no gusta a los sindicatos o por cómo está el país (sueldos, recortes, paro o
 *   una mala relación con ellos). Son generales o de un sector, y salen en la agenda.
 * - Hasta ese día se puede ceder, reunirse con los sindicatos (un pacto la desconvoca), fijar los servicios mínimos,
 *   hacer una campaña de opinión o prohibirla. Cada cosa cuesta algo y ninguna sale siempre bien.
 * - El día señalado, la sigue más o menos gente y, según eso, para más o menos el país.
 *
 * En los demás países las huelgas ocurren sin convocatoria (src/sim/acontecimientos.ts). Motor puro; parámetros en
 * config/huelgas.json.
 */
import config from './config/huelgas.json';
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  DEFINICION,
  impactoDe,
  malestar,
  ocurrir,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarDias } from './efectos';
import type { Sistema } from './motor';
import type { TipoPeticion } from './negociacion';
import type { LeyPactable } from './pactos';
import type { EstadoPais, Partida } from './partida';
import { opinionDe, personajeDe, recordarle } from './personajes';
import type { Ministerio } from './presupuesto';
import { atender } from './respuestas';
import { calidadObjetivo } from './servicios';

export type AlcanceHuelga = keyof typeof config.alcances;
export const ALCANCES = Object.keys(config.alcances) as AlcanceHuelga[];
export type MotivoHuelga = keyof typeof config.apoyo.motivos;

interface DatosAlcance {
  ministerio: Ministerio;
  parte: number;
  dias: number[];
  servicio: number;
  publico: boolean;
  peso: number;
}
export const ALCANCE = config.alcances as Record<AlcanceHuelga, DatosAlcance>;

/** Una huelga convocada. */
export interface Huelga {
  id: string;
  alcance: AlcanceHuelga;
  motivo: MotivoHuelga;
  /** Cuándo se convocó, qué día empieza y cuántos dura. */
  convocada: string;
  fecha: string;
  dias: number;
  /** Los trabajadores que la seguirán (tanto por uno). */
  apoyo: number;
  /** Los servicios mínimos (tanto por uno). */
  servicios: number;
  /** Cómo salió la campaña de opinión, si se ha hecho. */
  campana?: 'bien' | 'mal';
  /** Se ha prohibido, y los sindicatos la mantienen. */
  prohibida?: true;
}
export interface Huelgas {
  convocadas: Huelga[];
  /** Cuándo empezó o se desconvocó la última. */
  ultima?: string;
}
/** Lo que queda anotado de una huelga que se ha hecho. */
export interface HechoHuelga {
  alcance: AlcanceHuelga;
  motivo: MotivoHuelga;
  dias: number;
  /** Los que la siguieron y la parte de la actividad que paró (tanto por uno). */
  apoyo: number;
  para: number;
  prohibida?: true;
  /** Un tribunal ha anulado los servicios mínimos. */
  anulados?: true;
  /** Al convocarla, el día; al desconvocarla, por qué. */
  dia?: string;
  como?: 'cede' | 'pacto' | 'prohibida';
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 1000) / 1000 || 0;
const { servicios: S, prohibir: B, campana: C, ceder: Q, motivos: M, apoyo: A } = config;

const hayParlamento = (estado: EstadoPais): boolean => estado.camara?.vota === true;
/** La fuerza de los sindicatos, de 0 a 1. */
const fuerza = (estado: EstadoPais): number => (estado.laboral?.sindical ?? 30) / 100;
export const huelgasDe = (estado: EstadoPais | undefined): Huelga[] =>
  estado?.huelgas?.convocadas ?? [];
/** ¿Es por una ley que aún no se ha votado? */
export const esPorLey = (motivo: MotivoHuelga): motivo is LeyPactable | 'sanidad' | 'educacion' =>
  motivo === 'laboral' || motivo === 'pensiones' || motivo === 'sanidad' || motivo === 'educacion';
export const leyPendiente = (estado: EstadoPais, motivo: MotivoHuelga): string | null =>
  (esPorLey(motivo) && estado.gabinete?.mesa?.tramites.find((x) => x.via === motivo)?.id) || null;

// ── Quién la convoca y por qué ──

const elegido = <T>(pesos: readonly (readonly [T, number])[], azar: Azar): T => {
  let resto = azar.siguiente() * pesos.reduce((t, [, peso]) => t + peso, 0);
  for (const [cual, peso] of pesos) if ((resto -= peso) < 0) return cual;
  return pesos.at(-1)![0];
};

/** El servicio que más se recorta: lo que va a bajar su calidad con el presupuesto de ahora. */
function masRecortado({ presupuesto, economia }: PaisConDatos): [AlcanceHuelga, number] {
  const { servicios } = presupuesto;
  const lista = ALCANCES.filter((x) => ALCANCE[x].publico).map((x): [AlcanceHuelga, number] => {
    const { ministerio: m } = ALCANCE[x];
    return [
      x,
      servicios ? servicios.calidad[m] - calidadObjetivo(servicios, presupuesto, economia, m) : 0,
    ];
  });
  return lista.reduce((a, b) => (b[1] > a[1] ? b : a));
}

/** Por qué se convoca y quién para, según cómo está el país. */
export function porQue(
  partida: Partida,
  estado: PaisConDatos,
  azar: Azar,
): { motivo: MotivoHuelga; alcance: AlcanceHuelga } {
  const { economia } = estado;
  const sindicatos = personajeDe(partida, 'sindicatos');
  const opinion = sindicatos ? opinionDe(partida, sindicatos) : 50;
  const [recortado, cuanto] = masRecortado(estado);
  const motivo = elegido<MotivoHuelga>(
    [
      ['salarios', M.salarios + M.porPrecios * Math.max(0, economia.inflacion - M.precios)],
      ['recortes', M.recortes * Math.max(0, cuanto)],
      ['paro', M.paro * Math.max(0, economia.paro - M.desdeParo)],
      ['opinion', M.opinion * Math.max(0, M.desdeOpinion - opinion)],
    ],
    azar,
  );
  if (motivo === 'recortes') return { motivo, alcance: recortado };
  if (motivo === 'opinion') return { motivo, alcance: 'general' };
  const alcance = elegido(
    ALCANCES.map((x) => [x, ALCANCE[x].peso] as const),
    azar,
  );
  return { motivo, alcance };
}

/** Se convoca una huelga: sale en la agenda y se avisa sin parar la partida. Null si ya hay demasiadas. */
export function convocar(
  partida: Partida,
  pide: { motivo: MotivoHuelga; alcance: AlcanceHuelga; antesDe?: string },
  azar: Azar,
  fecha = partida.fecha,
): Huelga | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return null;
  const huelgas = (estado.huelgas ??= { convocadas: [] });
  const { motivo, alcance } = pide;
  if (
    huelgas.convocadas.length >= config.maximo ||
    huelgas.convocadas.some((x) => x.alcance === alcance || x.motivo === motivo)
  ) {
    return null;
  }
  const [min, max] = config.aviso as [number, number];
  let dia = sumarDias(fecha, azar.entero(min, max));
  // (Por una ley, unos días antes de que se vote.)
  if (pide.antesDe && dia >= pide.antesDe) dia = sumarDias(pide.antesDe, -azar.entero(3, 9));
  const [minimo, maximo] = A.limites as [number, number];
  const [corta, larga] = ALCANCE[alcance].dias as [number, number];
  const huelga: Huelga = {
    id: `huelga-${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    alcance,
    motivo,
    convocada: fecha,
    fecha: dia,
    dias: azar.entero(corta, larga),
    apoyo: redondo(
      entre(
        A.base +
          A.sindical * fuerza(estado) +
          A.malestar * (malestar(estado) - 1) +
          A.motivos[motivo] +
          A.azar * (2 * azar.siguiente() - 1),
        minimo,
        maximo,
      ),
    ),
    servicios: S.normales,
  };
  huelgas.convocadas = [...huelgas.convocadas, huelga].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  const hecho = anotarDecision(partida, pais, 'huelgaConvocada', {
    fecha,
    intensidad: alcance === 'general' ? 2 : 1,
    huelga: { alcance, motivo, dias: huelga.dias, apoyo: huelga.apoyo, para: 0, dia },
  });
  avisar(partida, hecho, false);
  return huelga;
}

/** Cómo está el país: puede que se convoque una (en lugar de la que iba a pasar sin más). */
export function convocarPorElPais(partida: Partida, fecha: string, azar: Azar): Huelga | null {
  const estado = partida.paises[partida.jugador.paisId];
  if (!conDatos(estado)) return null;
  const { ultima } = estado.huelgas ?? {};
  if (ultima && sumarDias(ultima, config.descanso) > fecha) return null;
  return convocar(partida, porQue(partida, estado, azar), azar, fecha);
}

// ── Lo que pasaría ──

/** La parte de la actividad que para (tanto por uno): los que la siguen, menos los servicios mínimos. */
export const loQuePara = (huelga: Pick<Huelga, 'apoyo' | 'servicios'>): number =>
  redondo(huelga.apoyo * (1 - S.frenan * huelga.servicios));

/** Su gravedad, de 1 a 5: la exacta (para lo que daña) y la que se cuenta. */
const exacta = (huelga: Pick<Huelga, 'apoyo' | 'servicios' | 'alcance'>): number =>
  entre(1 + config.intensidad.pendiente * ALCANCE[huelga.alcance].parte * loQuePara(huelga), 1, 5);
export const gravedad = (huelga: Pick<Huelga, 'apoyo' | 'servicios' | 'alcance'>): number =>
  Math.round(exacta(huelga));

/** La probabilidad de que un tribunal anule los servicios mínimos. */
export const riesgoDeAnular = (estado: EstadoPais, servicios: number): number =>
  hayParlamento(estado) ? entre(S.anula * (servicios - S.legal), 0, 0.95) : 0;

/** Lo que costaría al país si fuera hoy: lo que se deja de producir (dólares) y la popularidad. */
export function preverDano(
  estado: PaisConDatos,
  huelga: Huelga,
): { dinero: number; popularidad: number } {
  const { golpe, popularidad } = impactoDe(
    { tipo: 'huelga', intensidad: gravedad(huelga), exacta: exacta(huelga) },
    estado,
  );
  // (La producción vuelve poco a poco: de media se pierde la mitad durante esos meses.)
  const meses = DEFINICION.huelga.meses ?? 6;
  return { dinero: (golpe * pibNominal(estado.economia) * meses) / 24, popularidad };
}

/** Lo que cuesta ceder: retirar la ley, subir los sueldos (al año) o unas ayudas (una vez). */
export function preverCeder(
  estado: PaisConDatos,
  huelga: Pick<Huelga, 'alcance' | 'motivo'>,
): { como: 'ley' | 'sueldos' | 'ayudas'; dinero: number; popularidad: number } {
  if (leyPendiente(estado, huelga.motivo)) return { como: 'ley', dinero: 0, popularidad: Q.ley };
  const { publico, ministerio, parte } = ALCANCE[huelga.alcance];
  return publico
    ? {
        como: 'sueldos',
        dinero: Q.sueldos * estado.presupuesto.ministerios[ministerio].personal,
        popularidad: Q.popularidad,
      }
    : {
        como: 'ayudas',
        dinero: Q.ayudas * parte * pibNominal(estado.economia),
        popularidad: Q.popularidad,
      };
}

/** Lo que cuesta la campaña de opinión y la probabilidad de que salga bien. */
export function preverCampana(
  estado: PaisConDatos,
  huelga: Pick<Huelga, 'alcance' | 'motivo'>,
): { dinero: number; bien: number } {
  const [min, max] = C.limites as [number, number];
  return {
    dinero:
      C.coste * Math.max(C.suelo, ALCANCE[huelga.alcance].parte) * pibNominal(estado.economia),
    bien: redondo(
      entre(
        C.base + C.popularidad * (estado.popularidad - 50) + C.motivos[huelga.motivo],
        min,
        max,
      ),
    ),
  };
}

/** Lo que cuesta prohibirla y la probabilidad de que se haga igual. */
export function preverProhibir(
  estado: PaisConDatos,
  huelga: Pick<Huelga, 'alcance' | 'apoyo'>,
): { popularidad: number; sigue: number; disturbios: number } {
  const libre = hayParlamento(estado);
  const [min, max] = B.sigue.limites as [number, number];
  return {
    popularidad: redondo(B.popularidad[libre ? 0 : 1]! * Math.sqrt(ALCANCE[huelga.alcance].parte)),
    sigue: redondo(
      entre(
        (B.sigue.base + B.sigue.sindical * fuerza(estado) + B.sigue.apoyo * huelga.apoyo) *
          (libre ? 1 : B.sigue.sinParlamento),
        min,
        max,
      ),
    ),
    disturbios: B.disturbios,
  };
}

// ── Lo que se hace ──

/** Se desconvoca: deja de estar en la agenda y se avisa. */
function quitar(
  partida: Partida,
  huelga: Huelga,
  como: 'cede' | 'pacto' | 'prohibida',
  datos: { coste?: number; popularidad?: number } = {},
): Acontecimiento {
  const pais = partida.jugador.paisId;
  const huelgas = partida.paises[pais]!.huelgas!;
  huelgas.convocadas = huelgas.convocadas.filter((x) => x !== huelga);
  huelgas.ultima = partida.fecha;
  const { alcance, motivo, dias, apoyo } = huelga;
  return anotarDecision(partida, pais, 'huelgaDesconvocada', {
    fecha: partida.fecha,
    intensidad: 1,
    ...datos,
    huelga: { alcance, motivo, dias, apoyo, para: 0, como },
  });
}

export type DecisionHuelga =
  | { haz: 'ceder' }
  | { haz: 'campana' }
  | { haz: 'prohibir' }
  /** Los servicios mínimos (tanto por uno). */
  | { haz: 'servicios'; nivel: number };

/**
 * Lo que decide el Gobierno antes de una huelga. `retirar`: retira la ley que la provoca (en medidas.ts). Dice si se
 * ha podido.
 */
export function decidirHuelga(
  partida: Partida,
  id: string,
  decision: DecisionHuelga,
  azar: Azar,
  retirar: (ley: string) => void,
): boolean {
  const estado = partida.paises[partida.jugador.paisId];
  const huelga = huelgasDe(estado).find((x) => x.id === id);
  if (!conDatos(estado) || !huelga) return false;
  const { fecha } = partida;
  const recordar = (quien: 'sindicatos' | 'empresarios', puntos: number, tipo: string): void =>
    recordarle(estado, quien, { tipo, puntos, meses: 18 }, fecha);

  if (decision.haz === 'servicios') {
    if (!Number.isFinite(decision.nivel)) return false;
    huelga.servicios = redondo(entre(decision.nivel, 0, S.maximo));
    return true;
  }
  // (Una huelga prohibida ya no se negocia ni se discute.)
  if (huelga.prohibida) return false;
  if (decision.haz === 'ceder') {
    const { como, dinero, popularidad } = preverCeder(estado, huelga);
    const ley = leyPendiente(estado, huelga.motivo);
    if (ley) retirar(ley);
    else if (como === 'sueldos') {
      estado.presupuesto.ministerios[ALCANCE[huelga.alcance].ministerio].personal += dinero;
    } else estado.tesoreria -= dinero;
    // (Retirar la ley ya la ha desconvocado y ha costado su popularidad.)
    if (huelgasDe(estado).includes(huelga)) {
      const hecho = quitar(partida, huelga, 'cede', { coste: dinero, popularidad });
      cambiarPopularidad(estado, hecho.id, popularidad);
    }
    recordar('sindicatos', Q.sindicatos, 'cede');
    recordar('empresarios', Q.empresarios, 'cede');
    return true;
  }
  if (decision.haz === 'campana') {
    if (huelga.campana) return false;
    const { dinero, bien } = preverCampana(estado, huelga);
    estado.tesoreria -= dinero;
    const sale = azar.probabilidad(bien);
    const [min, max] = (sale ? C.bien : C.mal) as [number, number];
    const [minimo, maximo] = A.limites as [number, number];
    const cuanto = min + (max - min) * azar.siguiente();
    huelga.apoyo = redondo(entre(huelga.apoyo + (sale ? -cuanto : cuanto), minimo, maximo));
    huelga.campana = sale ? 'bien' : 'mal';
    if (!sale) cambiarPopularidad(estado, huelga.id, C.popularidadMal);
    return true;
  }
  const { popularidad, sigue } = preverProhibir(estado, huelga);
  recordar('sindicatos', B.sindicatos, 'prohibe');
  if (azar.probabilidad(sigue)) {
    huelga.prohibida = true;
    huelga.apoyo = redondo(huelga.apoyo * B.menos);
    cambiarPopularidad(estado, huelga.id, popularidad);
  } else {
    const hecho = quitar(partida, huelga, 'prohibida', { popularidad });
    cambiarPopularidad(estado, hecho.id, popularidad);
  }
  return true;
}

/** Los acuerdos con los sindicatos que desconvocan huelgas: la paz social, todas; el de una ley, la suya. */
export function desconvocarPorPacto(partida: Partida, pide: TipoPeticion | null): void {
  const motivo =
    pide === 'pactoSindical' ? 'laboral' : pide === 'pensionesSindical' ? 'pensiones' : null;
  const suya = (x: Huelga): boolean =>
    pide === 'pazSocial' ||
    (pide === 'apoyoRecorte' && x.motivo === 'recortes') ||
    (pide === 'moderarSalarios' && x.motivo === 'salarios') ||
    x.motivo === motivo;
  for (const huelga of huelgasDe(partida.paises[partida.jugador.paisId]).filter(suya)) {
    quitar(partida, huelga, 'pacto');
  }
}
/** Se retira la ley: ya no hay por qué hacerla. */
export function desconvocarPorLey(partida: Partida, via: string): void {
  const suya = huelgasDe(partida.paises[partida.jugador.paisId]).find((x) => x.motivo === via);
  if (suya) quitar(partida, suya, 'cede');
}

// ── El día de la huelga ──

/** Empieza: para más o menos el país, se resiente su servicio y se puede responder como a cualquier protesta. */
export function empezarHuelga(partida: Partida, huelga: Huelga, azar: Azar): Acontecimiento | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.huelgas) return null;
  const { alcance, motivo, dias, apoyo, prohibida, fecha } = huelga;
  estado.huelgas.convocadas = estado.huelgas.convocadas.filter((x) => x !== huelga);
  estado.huelgas.ultima = fecha;
  const anulados = azar.probabilidad(riesgoDeAnular(estado, huelga.servicios));
  if (huelga.servicios > S.legal) {
    const puntos = S.enfado * (huelga.servicios - S.legal);
    recordarle(estado, 'sindicatos', { tipo: 'servicios', puntos, meses: 12 }, fecha);
  }
  const real = anulados ? { ...huelga, servicios: S.normales } : huelga;
  const para = loQuePara(real);
  const hecho = ocurrir(partida, {
    tipo: 'huelga',
    pais,
    fecha,
    lugar: 0,
    intensidad: gravedad(real),
    exacta: exacta(real),
  });
  if (!hecho) return null;
  hecho.huelga = {
    alcance,
    motivo,
    dias,
    apoyo,
    para,
    ...(prohibida ? { prohibida } : {}),
    ...(anulados ? { anulados: true } : {}),
  };
  if (anulados) {
    cambiarPopularidad(estado, hecho.id, S.anulados);
    hecho.popularidad += S.anulados;
  }
  const { servicios } = estado.presupuesto;
  const { ministerio, servicio, parte } = ALCANCE[alcance];
  if (servicios) {
    servicios.calidad[ministerio] = entre(servicios.calidad[ministerio] - servicio * para, 3, 98);
  }
  // (Un seguimiento grande quita votos a la ley que la ha provocado.)
  const ley = leyPendiente(estado, motivo);
  const tramite = estado.gabinete?.mesa?.tramites.find((x) => x.id === ley);
  if (tramite) tramite.huelga = redondo((tramite.huelga ?? 0) + config.votos * apoyo * parte);
  if (prohibida && azar.probabilidad(B.disturbios)) {
    partida.previstos = [
      ...(partida.previstos ?? []),
      {
        tipo: 'disturbios' as const,
        pais,
        fecha: sumarDias(fecha, azar.entero(1, 4)),
        lugar: Math.round(azar.siguiente() * 1000) / 1000,
        intensidad: azar.entero(2, 4),
      },
    ].sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  atender(partida, hecho, azar);
  avisar(partida, hecho);
  return hecho;
}

/** Cada día empiezan las que tocan. */
export const sistemaHuelgas: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'diario') continue;
    const hoy = huelgasDe(partida.paises[partida.jugador.paisId]).filter((x) => x.fecha <= fecha);
    for (const huelga of hoy) empezarHuelga(partida, huelga, azar);
  }
};
