/**
 * Las crisis de divisas (tarea f27-t3; decisión del jugador, 22/12/2026, GDD 6.1): a una moneda fija
 * más cara que el mercado se le acaban las reservas. El Gobierno tiene unos días para elegir: subir
 * los tipos, devaluar, limitar la salida de dinero, pedir ayuda al FMI o aguantar. Cada salida
 * tiene su coste y su riesgo de que la moneda se hunda aun así; sin decisión, decide el mercado.
 * La IA elige con las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/moneda.json («crisis»).
 */
import { conDatos, avisar, cambiarPopularidad, ocurrir, servicioDe } from './acontecimientos';
import type { Acontecimiento, PaisConDatos } from './acontecimientos';
import { ofertasDeAyuda, pedirAyuda } from './acreedores';
import type { Azar } from './azar';
import { cambiarCredibilidad, ponerTipo } from './banco-central';
import config from './config/moneda.json';
import { cambiarConfianza } from './economia';
import { sumarMeses } from './efectos';
import {
  controlesDe,
  desalineacion,
  enDolares,
  hundirMoneda,
  importacionesAlMes,
  mesesDeReservas,
  type Moneda,
  type NivelControles,
} from './moneda';
import { esMiembro } from './organizaciones';
import type { Partida } from './partida';
import { costeDe, decidirMoneda, type AccionMoneda, type Coste } from './politica-cambiaria';
import { popularidadDeLosTipos } from './politica-monetaria';
import { emitirA } from './presupuesto';
import { atender, estaAbierta } from './respuestas';

/** Las salidas de una crisis de divisas (la tercera es la de no hacer nada). */
export const SALIDAS_CRISIS = ['subirTipos', 'devaluar', 'aguantar', 'limitar', 'fmi'] as const;
export type SalidaDivisas = (typeof SALIDAS_CRISIS)[number];

const c = config.crisis;
const o = c.opciones;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que trae cada salida, para enseñarlo antes de elegir. */
export interface PrevisionDivisas extends Coste {
  /** Probabilidad de que la moneda se hunda aun así (tanto por uno). */
  riesgo: number;
  /** El tipo de interés que quedaría (%). */
  tipo?: number;
  /** Lo que se devalúa (tanto por uno, negativo). */
  cambio?: number;
  /** El límite a la salida de dinero que quedaría. */
  nivel?: NivelControles;
  /** Las reservas que se ganan o se gastan (dólares). */
  reservas?: number;
  /** Lo que presta el FMI al Estado además (dólares), con su objetivo de déficit. */
  prestamo?: number;
}

const riesgoDe = (base: number, moneda: Moneda): number =>
  entre(base * (0.6 + Math.max(0, desalineacion(moneda)) / c.escala), c.limites[0]!, c.limites[1]!);

const ofertaDelFmi = (partida: Partida, pais: string) =>
  ofertasDeAyuda(pais, partida.paises, partida.fecha, esMiembro(partida, 'fmi', pais)).find(
    (oferta) => oferta.fuente === 'fmi',
  );

/** Lo que haría una salida, o null si no se puede (ya hay un corralito, o el FMI no presta). */
export function preverDivisas(
  partida: Partida,
  pais: string,
  salida: SalidaDivisas,
): PrevisionDivisas | null {
  const moneda = partida.monedas?.[pais];
  const banco = partida.bancos?.[pais];
  if (!moneda || !banco) return null;
  const alMes = importacionesAlMes(partida, pais);
  switch (salida) {
    case 'subirTipos': {
      const q = o.subirTipos;
      const sube = entre(
        Math.round(q.porCara * Math.max(0, desalineacion(moneda))),
        q.minimo,
        q.maximo,
      );
      return {
        riesgo: riesgoDe(q.riesgo, moneda),
        popularidad: popularidadDeLosTipos(sube) - q.popularidad,
        confianza: -q.confianza,
        credibilidad: 0,
        tipo: banco.tipo + sube,
        reservas: q.meses * alMes,
      };
    }
    case 'devaluar': {
      const cambio =
        Math.round((Math.exp(-Math.max(0, desalineacion(moneda)) - o.devaluar.margen) - 1) * 100) /
        100;
      return {
        ...costeDe(moneda, { tipo: 'mover', cambio }),
        riesgo: o.devaluar.riesgo,
        cambio,
      };
    }
    case 'aguantar':
      return {
        riesgo: riesgoDe(o.aguantar.riesgo, moneda),
        popularidad: 0,
        confianza: 0,
        credibilidad: 0,
        reservas: -o.aguantar.parte * moneda.reservas,
      };
    case 'limitar': {
      if (moneda.controles >= 2) return null;
      const nivel = (moneda.controles + 1) as NivelControles;
      return {
        ...costeDe(moneda, { tipo: 'controles', nivel }),
        riesgo: riesgoDe(o.limitar.riesgo[nivel - 1]!, moneda),
        nivel,
      };
    }
    case 'fmi': {
      const oferta = ofertaDelFmi(partida, pais);
      if (!oferta) return null;
      return {
        riesgo: riesgoDe(o.fmi.riesgo, moneda),
        popularidad: -o.fmi.popularidad,
        confianza: 0,
        credibilidad: o.fmi.credibilidad,
        reservas: o.fmi.meses * alMes,
        prestamo: oferta.importe,
      };
    }
  }
}

/** Toma una decisión de la pestaña de la moneda, aunque se haya cambiado hace poco. */
function forzar(partida: Partida, pais: string, accion: AccionMoneda): void {
  const { desde } = partida.monedas![pais]!;
  if (accion.tipo === 'mover') delete desde.mover;
  if (accion.tipo === 'controles') delete desde.controles;
  decidirMoneda(partida, pais, accion);
}

/** El Gobierno elige una salida: se aplica y, según su riesgo, la moneda resiste o se hunde. */
export function salirDeLaCrisis(
  partida: Partida,
  hecho: Acontecimiento,
  salida: SalidaDivisas,
  azar: Azar,
): boolean {
  const { pais } = hecho;
  const estado = partida.paises[pais];
  const previsto = preverDivisas(partida, pais, salida);
  if (!previsto || !conDatos(estado)) return false;
  const { fecha } = partida;
  const moneda = partida.monedas![pais]!;
  const banco = partida.bancos![pais]!;
  if (salida === 'devaluar') {
    forzar(partida, pais, { tipo: 'mover', cambio: previsto.cambio! });
  } else if (salida === 'limitar') {
    forzar(partida, pais, { tipo: 'controles', nivel: previsto.nivel! });
  } else {
    cambiarConfianza(estado.economia, previsto.confianza);
    cambiarCredibilidad(banco, previsto.credibilidad);
    cambiarPopularidad(estado, hecho.id, previsto.popularidad);
    moneda.reservas = Math.max(0, moneda.reservas + (previsto.reservas ?? 0));
  }
  hecho.popularidad += previsto.popularidad;
  if (salida === 'subirTipos') {
    const sube = previsto.tipo! - banco.tipo;
    ponerTipo(banco, previsto.tipo!, fecha);
    // (Un banco independiente no los baja al mes siguiente: vuelve poco a poco a lo que toca.)
    banco.ajuste += sube;
  }
  if (salida === 'fmi') pedirAlFmi(partida, estado, previsto.reservas!);
  cerrarCrisis(partida, hecho, azar.probabilidad(previsto.riesgo));
  return true;
}

/** El FMI presta para las reservas y para el Estado, y pide a cambio un objetivo de déficit. */
function pedirAlFmi(partida: Partida, estado: PaisConDatos, paraReservas: number): void {
  const pais = Object.keys(partida.paises).find((id) => partida.paises[id] === estado)!;
  const oferta = ofertaDelFmi(partida, pais);
  if (!oferta || !estado.mercado) return;
  // Lo que va a las reservas también se debe (al cambio de 2010, como todo el dinero del país).
  const importe = paraReservas / enDolares(partida.monedas!, pais);
  const caja = { tesoreria: 0 };
  emitirA(estado.presupuesto, caja, importe, oferta.tipoInteres, oferta.plazoMeses);
  pedirAyuda(oferta, estado.mercado, estado.economia, estado.presupuesto, partida.fecha);
}

function cerrarCrisis(partida: Partida, hecho: Acontecimiento, seHunde: boolean): void {
  const moneda = partida.monedas![hecho.pais]!;
  delete moneda.crisis;
  moneda.desde.crisis = sumarMeses(partida.fecha, c.espera);
  const hundida = seHunde && moneda.regimen === 'fija';
  if (hundida) hundirMoneda(partida, hecho.pais, partida.fecha);
  hecho.emergencia!.cerrada = true;
  hecho.emergencia!.hundida = hundida;
}

/** Se acaba el plazo sin decisión: si la moneda sigue siendo demasiado cara, el mercado la hunde. */
export function vencerCrisis(partida: Partida, hecho: Acontecimiento): void {
  const moneda = partida.monedas?.[hecho.pais];
  if (!moneda) return;
  cerrarCrisis(partida, hecho, desalineacion(moneda) > config.reservasMes.margen);
}

/** Lo que elige la IA: con un buen ministerio, devaluar a tiempo; con uno malo, resistir. */
export function salidaDeLaIaAnteLaCrisis(
  partida: Partida,
  pais: string,
  azar: Azar,
): SalidaDivisas {
  const servicio = servicioDe(partida.paises[pais] as PaisConDatos, 'economia') / 100;
  const pesos = SALIDAS_CRISIS.map((salida) => {
    const [base, porServicio] = c.ia[salida] as [number, number];
    return preverDivisas(partida, pais, salida) ? Math.max(0, base + porServicio * servicio) : 0;
  });
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  return SALIDAS_CRISIS.find((_, i) => (resto -= pesos[i]!) < 0) ?? 'aguantar';
}

/** ¿Empieza una crisis? Salen reservas y quedan pocas, o durarán poco. */
export function hayCrisis(partida: Partida, banco: string, fecha: string): boolean {
  const moneda = partida.monedas![banco]!;
  if (moneda.regimen !== 'fija' || moneda.crisis || moneda.flujo >= 0) return false;
  if (moneda.desde.crisis && fecha < moneda.desde.crisis) return false;
  // (Las de una unión no son de un solo Gobierno: las decide el mercado.)
  if (!conDatos(partida.paises[banco])) return false;
  return (
    mesesDeReservas(partida, banco) < c.meses ||
    moneda.reservas / -moneda.flujo < c.mesesHastaAgotar
  );
}

/** Empieza una crisis: queda abierta para el jugador, y la IA la resuelve. */
export function empezarCrisis(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const hecho = ocurrir(partida, { tipo: 'crisisMoneda', pais, fecha, lugar: 0, intensidad: 3 });
  if (!hecho) return;
  partida.monedas![pais]!.crisis = hecho.id;
  atender(partida, hecho, azar);
  if (pais === partida.jugador.paisId) avisar(partida, hecho);
  else if (estaAbierta(hecho)) vencerCrisis(partida, hecho);
}

/** Lo que frena los controles que quedarían, para contarlo. */
export const frenoDe = (nivel: NivelControles): { inversion: number; consumo: number } => {
  const { inversion, consumo } = controlesDe(nivel);
  return { inversion: 1 - inversion, consumo: 1 - consumo };
};
