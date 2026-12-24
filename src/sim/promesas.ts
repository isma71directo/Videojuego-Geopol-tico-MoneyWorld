/**
 * Las promesas que hace el Gobierno del jugador en una reunión (tarea f34-t2): cada una se puede
 * comprobar con las cifras del país, tiene un plazo y, al llegar, se ha cumplido o no. Cumplirla da
 * confianza; romperla se recuerda y tiene represalias.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/reuniones.json.
 */
import { claseDe, conDatos, type PaisConDatos } from './acontecimientos';
import { rentaFrenteALaPropia } from './acuerdos-migratorios';
import config from './config/reuniones.json';
import { tieneDe } from './deuda-ajena';
import { sumarMeses } from './efectos';
import { tipoMedio, type Impuesto } from './impuestos';
import { limitesDe } from './migracion';
import type { Partida } from './partida';
import { cargaDeImpuestos, type IdPersonaje, type Personaje } from './personajes';
import { prioridadesDesde } from './presidencia';
import { gastoMinisterio, saldo, totalIngresos, type Ministerio } from './presupuesto';

export type TipoPromesa = keyof typeof config.promesas;
export const PROMESAS = Object.keys(config.promesas) as TipoPromesa[];
export const PROMESA = config.promesas as Record<
  TipoPromesa,
  { vale: number; meses: number; margen?: number; cambio?: number }
>;

/** Lo que se ofrece prometer. */
export interface PromesaPedida {
  tipo: TipoPromesa;
  ministerio?: Ministerio;
  impuesto?: Impuesto;
}

export interface Promesa extends PromesaPedida {
  id: string;
  con: IdPersonaje;
  desde: string;
  hasta: string;
  /** Lo que valía al prometerla y a lo que tiene que llegar (dinero, tanto por uno o %). */
  de: number;
  meta: number;
  /** A quién se le hizo, si es un ministro. */
  semilla?: number;
  /** El acuerdo que depende de ella. */
  acuerdo?: string;
}

/** Los impuestos que se puede prometer bajar. */
const DE_LAS_EMPRESAS: readonly Impuesto[] = ['sociedades', 'cotizaciones'];

type ParaPromesas = Pick<Partida, 'paises' | 'jugador' | 'fecha' | 'monedas'>;
const propio = (partida: Pick<Partida, 'paises' | 'jugador'>): PaisConDatos =>
  partida.paises[partida.jugador.paisId] as PaisConDatos;

/** Lo que mide una promesa, como está hoy. */
export function valorDe(partida: Partida, p: PromesaPedida, con: IdPersonaje): number {
  const estado = propio(partida);
  const { presupuesto, economia, gabinete } = estado;
  switch (p.tipo) {
    case 'noRecortar':
    case 'masGasto':
      return gastoMinisterio(presupuesto, p.ministerio!);
    case 'noSubirImpuestos': {
      const { personas, empresas } = cargaDeImpuestos(presupuesto.impuestos);
      return personas + empresas;
    }
    case 'bajarImpuesto': {
      const { impuestos } = presupuesto;
      return impuestos.activos[p.impuesto!]
        ? tipoMedio(p.impuesto!, impuestos, impuestos.desigualdad)
        : 0;
    }
    case 'bajarParo':
      return economia.paro;
    case 'menosDeficit':
      return saldo(presupuesto) / Math.max(1, totalIngresos(presupuesto));
    case 'seguir':
      return gabinete!.ministros[p.ministerio!].semilla;
    case 'prioridad':
      return gabinete!.prioridades?.ministerios.includes(p.ministerio!) ? 1 : 0;
    case 'comprarDeuda':
      return tieneDe(partida, partida.jugador.paisId, con.slice('lider-'.length));
    case 'visados':
      return estado.migracion?.politica.entradas ?? 0;
    case 'ayudaMutua':
      return partida.paises[con.slice('lider-'.length)]?.ayudadoPor?.[partida.jugador.paisId] ?? 0;
  }
}

/** A lo que tiene que llegar. */
export function metaDe(partida: Partida, p: PromesaPedida, de: number): number {
  const { margen = 0, cambio = 0 } = PROMESA[p.tipo];
  switch (p.tipo) {
    case 'noRecortar':
      return de * (1 - margen);
    case 'noSubirImpuestos':
      return de * (1 + margen);
    case 'masGasto':
    case 'visados':
      return de * (1 + cambio);
    case 'bajarImpuesto':
      return de * (1 - cambio);
    case 'bajarParo':
      return Math.max(0, de - cambio);
    case 'menosDeficit':
      return Math.min(0, de + cambio);
    case 'comprarDeuda':
      return de + cambio * totalIngresos(propio(partida).presupuesto);
    case 'seguir':
      return de;
    case 'prioridad':
    case 'ayudaMutua':
      return de + 1;
  }
}

const mismaPromesa = (a: PromesaPedida, b: PromesaPedida): boolean =>
  a.tipo === b.tipo && a.ministerio === b.ministerio && a.impuesto === b.impuesto;

/** ¿Tiene sentido prometerlo hoy? (Lo que ya se cumple o ya se ha prometido, no.) */
export function sePuedePrometer(partida: Partida, con: IdPersonaje, p: PromesaPedida): boolean {
  const estado = propio(partida);
  if (estado.reuniones?.promesas?.some((otra) => otra.con === con && mismaPromesa(otra, p))) {
    return false;
  }
  const { presupuesto, economia, gabinete } = estado;
  switch (p.tipo) {
    case 'bajarImpuesto':
      return Boolean(presupuesto.impuestos.activos[p.impuesto!]) && valorDe(partida, p, con) > 1;
    case 'bajarParo':
      return economia.paro > 0.03;
    case 'menosDeficit':
      return valorDe(partida, p, con) < -PROMESA.menosDeficit.cambio! / 2;
    case 'prioridad':
      return Boolean(
        gabinete &&
        !gabinete.prioridades?.ministerios.includes(p.ministerio!) &&
        !prioridadesDesde(gabinete, sumarMeses(partida.fecha, PROMESA.prioridad.meses)),
      );
    case 'comprarDeuda':
      return (partida.paises[con.slice('lider-'.length)]?.presupuesto?.deuda ?? 0) > 0;
    case 'visados':
      // (A un país más pobre, y si la ley deja subir las entradas.)
      return (
        valorDe(partida, p, con) > 0 &&
        metaDe(partida, p, valorDe(partida, p, con)) <= limitesDe(estado).entradas[1] &&
        rentaFrenteALaPropia(partida, con.slice('lider-'.length)) < 0.7
      );
    case 'noRecortar':
    case 'masGasto':
      return gastoMinisterio(presupuesto, p.ministerio!) > 0;
    default:
      return true;
  }
}

/** Lo que se le puede prometer hoy a alguien. */
export function promesasPara(partida: Partida, personaje: Personaje): PromesaPedida[] {
  const { clase, id, intereses } = personaje;
  const posibles = (config.clases[clase].promesas as TipoPromesa[]).flatMap(
    (tipo): PromesaPedida[] => {
      if (tipo === 'noRecortar' || tipo === 'masGasto') {
        return intereses.map((ministerio) => ({ tipo, ministerio }));
      }
      if (tipo === 'bajarImpuesto') return DE_LAS_EMPRESAS.map((impuesto) => ({ tipo, impuesto }));
      if (tipo === 'seguir' || tipo === 'prioridad') {
        return [{ tipo, ministerio: personaje.ministerio! }];
      }
      return [{ tipo }];
    },
  );
  return posibles.filter((p) => sePuedePrometer(partida, id, p));
}

/** La promesa, con lo que hay que cumplir y hasta cuándo. */
export function redactar(
  partida: Partida,
  { id: con, clase, semilla }: Pick<Personaje, 'id' | 'clase' | 'semilla'>,
  { tipo, ministerio, impuesto }: PromesaPedida,
): Omit<Promesa, 'id'> {
  const pedida: PromesaPedida = {
    tipo,
    ...(ministerio ? { ministerio } : {}),
    ...(impuesto ? { impuesto } : {}),
  };
  const de = valorDe(partida, pedida, con);
  return {
    ...pedida,
    con,
    desde: partida.fecha,
    hasta: sumarMeses(partida.fecha, PROMESA[tipo].meses),
    de,
    meta: metaDe(partida, pedida, de),
    ...(clase === 'ministro' ? { semilla } : {}),
  };
}

export type EstadoPromesa = 'sigue' | 'cumplida' | 'rota' | 'anulada';

/** ¿Se está cumpliendo? Las de «no hacer algo» se rompen en cuanto se hace. */
export function comprobar(partida: Partida, p: Promesa, fecha = partida.fecha): EstadoPromesa {
  const valor = valorDe(partida, p, p.con);
  const acaba = p.hasta <= fecha;
  // (Lo prometido a un ministro que ya no está no obliga, salvo que siguiera en su puesto.)
  if (p.semilla !== undefined && p.tipo !== 'seguir') {
    const { gabinete } = propio(partida);
    const ministerio = p.con.slice('ministro-'.length) as Ministerio;
    if (gabinete?.ministros[ministerio]?.semilla !== p.semilla) return 'anulada';
  }
  switch (p.tipo) {
    case 'noRecortar':
      return valor < p.meta * 0.9999 ? 'rota' : acaba ? 'cumplida' : 'sigue';
    case 'noSubirImpuestos':
      return valor > p.meta * 1.0001 ? 'rota' : acaba ? 'cumplida' : 'sigue';
    case 'masGasto':
    case 'visados':
    case 'comprarDeuda':
      return valor >= p.meta * 0.999 ? 'cumplida' : acaba ? 'rota' : 'sigue';
    case 'menosDeficit':
      return valor >= p.meta - 1e-6 ? 'cumplida' : acaba ? 'rota' : 'sigue';
    case 'prioridad':
      return valor >= p.meta ? 'cumplida' : acaba ? 'rota' : 'sigue';
    case 'bajarImpuesto':
      return valor <= p.meta * 1.001 ? 'cumplida' : acaba ? 'rota' : 'sigue';
    case 'bajarParo':
      return valor <= p.meta + 1e-6 ? 'cumplida' : acaba ? 'rota' : 'sigue';
    case 'seguir': {
      if (valor === p.de) return acaba ? 'cumplida' : 'sigue';
      // (Si se ha ido por su cuenta, nadie ha faltado a su palabra.)
      const { historial = [] } = propio(partida);
      return historial.some(
        (h) =>
          h.tipo === 'ministroDimite' &&
          h.fecha >= p.desde &&
          h.ministros?.some((m) => m.ministerio === p.ministerio && m.sale === p.de),
      )
        ? 'anulada'
        : 'rota';
    }
    case 'ayudaMutua': {
      if (valor >= p.meta) return 'cumplida';
      const otro = partida.paises[p.con.slice('lider-'.length)];
      // Una catástrofe grave sin ayuda en dos meses.
      const limite = sumarMeses(fecha, -2);
      const abandonado =
        conDatos(otro) &&
        (otro.historial ?? []).some(
          (h) =>
            claseDe(h.tipo) === 'catastrofe' &&
            h.intensidad >= 4 &&
            h.fecha > p.desde &&
            h.fecha <= limite,
        );
      return abandonado ? 'rota' : acaba ? 'anulada' : 'sigue';
    }
  }
}

/** Lo que falta para cumplirla, de 0 (nada hecho) a 1 (cumplida); en las de aguantar, el tiempo. */
export function avanceDe(partida: ParaPromesas & Partida, p: Promesa): number {
  const entre = (n: number): number => Math.min(1, Math.max(0, n));
  const tiempo =
    (Date.parse(partida.fecha) - Date.parse(p.desde)) /
    Math.max(1, Date.parse(p.hasta) - Date.parse(p.desde));
  if (['noRecortar', 'noSubirImpuestos', 'seguir', 'ayudaMutua'].includes(p.tipo)) {
    return entre(tiempo);
  }
  const camino = p.meta - p.de;
  return camino === 0 ? 1 : entre((valorDe(partida, p, p.con) - p.de) / camino);
}
