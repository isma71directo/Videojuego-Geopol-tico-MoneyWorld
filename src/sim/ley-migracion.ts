/**
 * La política migratoria como ley (tarea f35-t2; decisión del jugador, 24/12/2026: palancas con su efecto
 * previsto y, donde hay Parlamento, votación en su fecha):
 *
 * - **Qué gusta:** abrir la puerta molesta más con mucho paro y mala convivencia, y se acepta bien si hacen
 *   falta trabajadores; cerrarla, al revés. A las empresas les gustan los visados de trabajo.
 * - **Qué se prevé:** dos años con la ley y sin ella, con las mismas reglas que la partida.
 * - **Qué hace la IA:** cierra cuando la convivencia va mal o sube el paro y abre cuando le faltan
 *   trabajadores; con una mala Presidencia, a veces hace lo contrario.
 *
 * El registro de la ley y el día en que se vota están en medidas.ts. Motor puro; parámetros en
 * src/sim/config/migracion.json.
 */
import { conDatos, servicioDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/migracion.json';
import { anotarDecision } from './decisiones-ia';
import { habitantes } from './demografia';
import { cambiarConfianza, crecimientoDelTrabajo, durezaDe } from './economia';
import { sumarMeses } from './efectos';
import {
  cambioValido,
  mundoMigratorio,
  ponerPolitica,
  popularidadPorConvivencia,
  redondearCupo,
  type CambioMigracion,
  type Migracion,
} from './migracion';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { avanzarPoblacion } from './poblacion';
import { simular, type MesPrevisto } from './prevision';
import { calidadObjetivo } from './servicios';

const { ley: W, ia: Q } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;
type EstadoConMigracion = PaisConDatos & { migracion: Migracion };
const conMigracion = (estado: EstadoPais | undefined): estado is EstadoConMigracion =>
  conDatos(estado) && !!estado.migracion && !!estado.demografia;

// ── Qué gusta ──

/** Cuánto abre la puerta un cambio (negativo: la cierra). */
export function aperturaDe({ politica }: Pick<Migracion, 'politica'>, c: CambioMigracion): number {
  const { entradas, asilo, regularizar, expulsiones, maxima } = W.apertura;
  // (Con un suelo, para que cerrar del todo no sea infinito.)
  const veces = (ahora: number, antes: number): number => {
    const suelo = 0.1 * Math.max(ahora, antes, 1);
    return Math.log(Math.max(ahora, suelo) / Math.max(antes, suelo));
  };
  const suma =
    (c.entradas === undefined ? 0 : entradas * veces(c.entradas, politica.entradas)) +
    (c.asilo === undefined ? 0 : (asilo * (c.asilo - politica.asilo)) / 0.35) +
    regularizar * (c.regularizar ?? 0) -
    (c.expulsiones === undefined ? 0 : expulsiones * veces(c.expulsiones, politica.expulsiones));
  return entre(suma, -maxima, maxima);
}

/** Cuánto molesta hoy abrir la puerta (negativo: se pide que venga gente). */
export function rechazoDe({ economia, migracion }: EstadoConMigracion): number {
  const { base, paroNormal, porParo, porConvivencia, limites } = W.rechazo;
  return entre(
    base +
      porParo * (economia.paro - paroNormal) +
      porConvivencia * (config.convivencia.normal - migracion.convivencia),
    limites[0]!,
    limites[1]!,
  );
}

/** Los puntos de popularidad que da o quita una ley al aprobarse. */
export function gustoDe(estado: EstadoConMigracion, cambio: CambioMigracion): number {
  const apertura = aperturaDe(estado.migracion, cambio);
  const gusto = -apertura * rechazoDe(estado) * W.popularidad;
  return redondo(gusto > 0 ? gusto * W.alCerrar : gusto);
}

/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoMigracion(
  estado: EstadoPais,
  cambio: CambioMigracion,
  campana = 0,
): PrevisionVoto | null {
  if (!conMigracion(estado)) return null;
  const gusto = gustoDe(estado, cambio);
  const tamano = Math.abs(aperturaDe(estado.migracion, cambio));
  const { base, porPopularidad, porTamano } = W.voto;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: base + porPopularidad * gusto - porTamano * tamano },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    gusto,
  );
}

/** ¿Hasta cuándo no se puede cambiar otra vez? Null si ya se puede. */
export function migracionDesde(
  { migracion }: Pick<EstadoPais, 'migracion'>,
  fecha: string,
): string | null {
  const desde = migracion?.desde ? sumarMeses(migracion.desde, W.meses) : null;
  return desde && desde > fecha ? desde : null;
}

/** La ley vale desde hoy. */
function aplicar(estado: EstadoConMigracion, cambio: CambioMigracion, fecha: string): void {
  const { politica } = estado.migracion;
  if (cambio.entradas !== undefined || cambio.trabajo !== undefined) {
    const visados = (p: { entradas: number; trabajo: number }): number =>
      Math.max(1, p.entradas * p.trabajo);
    const veces = visados({ ...politica, ...cambio }) / visados(politica);
    const { porTrabajo, maxima } = W.confianza;
    cambiarConfianza(estado.economia, entre(porTrabajo * Math.log(veces), -maxima, maxima));
  }
  ponerPolitica(estado, cambio);
  estado.migracion.desde = fecha;
}

/** Se vota la ley (o se aprueba por decreto, donde no se vota) y queda anotada en el historial. */
export function votarMigracion(
  partida: Partida,
  pais: string,
  pide: CambioMigracion,
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conMigracion(estado)) return null;
  const cambio = cambioValido(estado, pide);
  if (!cambio) return null;
  const { camara, migracion } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota ? preverVotoMigracion(estado, cambio, campana) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoDe(estado, cambio);
  const abre = aperturaDe(migracion, cambio) >= 0;
  const antes = { ...migracion.politica };
  const personas = Math.round(migracion.irregulares * (cambio.regularizar ?? 0));
  if (votos.aprobada) aplicar(estado, cambio, fecha);
  return anotarDecision(
    partida,
    pais,
    !votos.aprobada ? 'migracionRechazada' : abre ? 'migracionAbierta' : 'migracionCerrada',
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
        ley: 'migracion',
      },
      migracion: { cambio, antes, ...(personas ? { personas } : {}) },
    },
  );
}

// ── Qué se prevé ──

export const MESES_MIGRACION = 24;

/** Cómo estaría el país al cabo de unos meses. */
export interface PrevisionMigracion {
  mes: MesPrevisto;
  habitantes: number;
  /** Personas que llegan y se van al año. */
  llegadas: number;
  salidas: number;
  irregulares: number;
  convivencia: number;
  /** Lo que se paga de más por la migración (dólares al año). */
  gasto: number;
  /** Lo que ingresa y gasta el Estado (dólares al año). */
  ingresos: number;
  /** La población activa (personas). */
  activos: number;
  /** Hacia dónde va la calidad de la sanidad (0 a 100). */
  sanidad: number;
  /** Los puntos de popularidad ganados o perdidos hasta entonces. */
  popularidad: number;
}

/** Lo que pasaría con una ley (o sin cambiar nada), con las mismas reglas que la partida. */
export function preverMigracion(
  partida: Partida,
  pais: string,
  pide: CambioMigracion | null,
  meses = MESES_MIGRACION,
): PrevisionMigracion | null {
  const estado = partida.paises[pais];
  if (!conMigracion(estado)) return null;
  const mundo = mundoMigratorio(partida);
  const cambio = pide && cambioValido(estado, pide);
  const copia = structuredClone({
    demografia: estado.demografia,
    migracion: estado.migracion,
    acciones: estado.acciones,
  }) as EstadoConMigracion;
  let popularidad = cambio ? gustoDe(estado, cambio) : 0;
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
        if (mes === 0 && cambio) aplicar(copia, cambio, partida.fecha);
        avanzarPoblacion(copia, mundo);
        popularidad += popularidadPorConvivencia(copia.migracion.convivencia);
        return undefined;
      },
    },
  );
  const { servicios, activos, transversales } = copia.presupuesto;
  return {
    mes: previstos.at(-1)!,
    habitantes: habitantes(copia.demografia!),
    llegadas: copia.demografia!.alAnio.llegadas,
    salidas: copia.demografia!.alAnio.salidas,
    irregulares: copia.migracion.irregulares,
    convivencia: copia.migracion.convivencia,
    gasto: transversales.migracion ?? 0,
    ingresos: previstos.at(-1)!.recaudacion,
    activos,
    sanidad: servicios
      ? calidadObjetivo(servicios, copia.presupuesto, copia.economia, 'sanidad')
      : 0,
    popularidad: redondo(popularidad),
  };
}

// ── Qué hace la IA ──

/** Lo que cambiaría un Gobierno de la IA hoy; null si no ve motivo. */
export function loQueCambiariaLaIa(estado: EstadoConMigracion): CambioMigracion | null {
  const { economia, migracion } = estado;
  const { politica, base, convivencia } = migracion;
  const { cierra, abre } = Q;
  if (convivencia < cierra.convivencia || economia.paro - base.paro > cierra.paro) {
    return {
      entradas: redondearCupo(politica.entradas * cierra.entradas),
      asilo: politica.asilo * cierra.asilo,
      expulsiones: redondearCupo(politica.expulsiones * cierra.expulsiones),
    };
  }
  if (
    convivencia > abre.convivencia &&
    economia.paro < abre.paro &&
    crecimientoDelTrabajo(economia) < abre.trabajo
  ) {
    return {
      entradas: redondearCupo(politica.entradas * abre.entradas),
      integracion: politica.integracion * abre.integracion,
    };
  }
  return null;
}

/** Un mes de la política migratoria de un país de la IA. */
export function migracionComoIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conMigracion(estado) || !azar.probabilidad(1 / Q.cadaMeses)) return;
  const { desde, politica } = estado.migracion;
  if (desde && sumarMeses(desde, Q.espera) > fecha) return;
  let cambio = loQueCambiariaLaIa(estado);
  // Una mala Presidencia no siempre acierta: abre cuando no puede integrar a nadie, o cierra sin motivo.
  const mala = Math.max(0, 50 - servicioDe(estado, 'presidencia')) / 50;
  if (azar.probabilidad(Q.alReves * mala)) {
    const abre = cambio ? aperturaDe(estado.migracion, cambio) < 0 : azar.probabilidad(0.5);
    cambio = { entradas: redondearCupo(politica.entradas * (abre ? 1.4 : 0.6)) };
  }
  if (cambio) votarMigracion(partida, pais, cambio, azar, { fecha });
}
