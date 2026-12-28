/**
 * Los préstamos del Banco Mundial (Fase 62, tarea f62-t2): a sus miembros con menos renta les presta barato para obras, escuelas,
 * salud o el campo. El dinero llega durante tres años y hay que devolverlo; con mucha corrupción, una parte se pierde.
 * Motor puro, sin interfaz; parámetros en config/banco-mundial.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/banco-mundial.json';
import {
  cambiarEmpleo,
  golpear,
  moverSectores,
  pibNominal,
  produccion,
  SECTORES,
} from './economia';
import { sumarMeses } from './efectos';
import { corrupcionDe } from './obras-publicas';
import { esMiembro, quienDirige } from './organizaciones';
import type { Partida } from './partida';
import { emitirA, habitantesDe } from './presupuesto';
import { relacionEntre } from './relaciones';
import { anotarVenta } from './tenedores';
import { anotarDiplomacia } from './visitas';

const { aprueba: A, aprovecha: V, para: PARA } = config;
export const DESTINOS_CREDITO = Object.keys(PARA) as DestinoCredito[];
export type DestinoCredito = keyof typeof PARA;
export type TamanoCredito = 0 | 1 | 2;
export const TAMANOS_CREDITO: readonly TamanoCredito[] = [0, 1, 2];
export interface PideCredito {
  para: DestinoCredito;
  cuanto: TamanoCredito;
}
export interface Credito {
  para: DestinoCredito;
  /** Dólares, y los meses que faltan por llegar. */
  importe: number;
  quedan: number;
  desde: string;
}
/** Lo que un país tiene con el Banco Mundial. */
export interface ConElBancoMundial {
  creditos: Credito[];
  /** Hasta cuándo no se puede pedir otro. */
  hasta?: string;
}
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

const mesesEntre = (desde: string, hasta: string): number =>
  12 * (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) +
  Number(hasta.slice(5, 7)) -
  Number(desde.slice(5, 7));

export const porHabitante = (estado: PaisConDatos): number =>
  pibNominal(estado.economia) / Math.max(1, habitantesDe(estado));
export const RENTA_MAXIMA = config.renta;
/** Lo que queda de los préstamos que ha pedido, cuando se hayan entregado del todo (dólares). */
export const loQueDebeAlBanco = (suyo: ConElBancoMundial | undefined, fecha: string): number =>
  (suyo?.creditos ?? []).reduce(
    (n, x) => n + x.importe * Math.max(0, 1 - mesesEntre(x.desde, fecha) / config.plazo),
    0,
  );
/** Qué parte del dinero se aprovecha (tanto por uno). */
export const seAprovecha = (estado: PaisConDatos): number =>
  entre(V.base + V.corrupcion * (corrupcionDe(estado) - 1), V.limites[0]!, V.limites[1]!);

export type NoCredito = 'noMiembro' | 'rico' | 'espera' | 'tope';
export interface PrevisionCredito {
  no: NoCredito | null;
  importe: number;
  probabilidad: number;
  /** Lo que se paga de intereses al año, y lo que costaría con el interés al que presta el mercado (tanto por uno). */
  intereses: number;
  tipo: number;
  mercado: number;
  aprovecha: number;
  /** Lo que se nota al final (tanto por uno; la popularidad, en puntos). */
  produccion: number;
  campo: number;
  paro: number;
  popularidad: number;
}
/** Lo que pesa la agricultura en lo que se produce. */
const pesaElCampo = ({ economia }: PaisConDatos): number =>
  Math.max(
    0.004,
    produccion(economia.sectores.agricultura) /
      Math.max(
        1,
        SECTORES.reduce((t, s) => t + produccion(economia.sectores[s]), 0),
      ),
  );
export function preverCredito(
  partida: Partida,
  pais: string,
  { para, cuanto }: PideCredito,
): PrevisionCredito | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return null;
  const { bancoMundial: suyo, mercado } = estado;
  const pib = pibNominal(estado.economia);
  const importe = config.cuanto[cuanto]! * pib;
  const parte = config.cuanto[cuanto]! * seAprovecha(estado);
  const efecto = PARA[para];
  const dirige = quienDirige(partida, 'bancoMundial').pais;
  const no: NoCredito | null = !esMiembro(partida, 'bancoMundial', pais)
    ? 'noMiembro'
    : porHabitante(estado) > config.renta
      ? 'rico'
      : (suyo?.hasta ?? '') > partida.fecha
        ? 'espera'
        : loQueDebeAlBanco(suyo, partida.fecha) + importe > config.tope * pib
          ? 'tope'
          : null;
  return {
    ...{ no, importe },
    probabilidad: entre(
      A.base +
        A.corrupcion * Math.max(0, corrupcionDe(estado) - 1) +
        (dirige === pais ? 0.1 : A.relacion * relacionEntre(partida, pais, dirige)) +
        A.tamano * cuanto +
        (mercado?.programa || mercado?.quiebra ? A.impago : 0),
      A.limites[0]!,
      A.limites[1]!,
    ),
    intereses: config.tipo * importe,
    tipo: config.tipo,
    mercado: estado.presupuesto.tesoro?.tipos.bonos10 ?? estado.presupuesto.tipoInteres,
    aprovecha: seAprovecha(estado),
    produccion: efecto.produccion * parte + efecto.campo * parte,
    campo: (efecto.campo * parte) / pesaElCampo(estado),
    paro: efecto.paro * parte,
    popularidad: efecto.popularidad * 100 * parte,
  };
}

/** Lo que cuenta la noticia. */
export interface HechoCredito {
  paso: 'si' | 'no' | 'acaba';
  para: DestinoCredito;
  importe: number;
}
const anotar = (
  partida: Partida,
  pais: string,
  credito: HechoCredito,
  popularidad = 0,
): Acontecimiento =>
  anotarDiplomacia(partida, pais, 'creditoMundial', { credito }, { intensidad: 2, popularidad });

export function pedirCredito(
  partida: Partida,
  pais: string,
  pide: PideCredito,
  azar: Azar,
): Acontecimiento | false {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !pide || !DESTINOS_CREDITO.includes(pide.para)) return false;
  if (!TAMANOS_CREDITO.includes(pide.cuanto)) return false;
  const { para } = pide;
  const { no, importe, probabilidad } = preverCredito(partida, pais, pide)!;
  if (no) return false;
  const si = azar.probabilidad(probabilidad);
  const antes = estado.bancoMundial?.creditos ?? [];
  estado.bancoMundial = {
    hasta: sumarMeses(partida.fecha, config.descanso),
    creditos: si
      ? [...antes, { para, importe, quedan: config.entrega, desde: partida.fecha }]
      : antes,
  };
  return anotar(partida, pais, { paso: si ? 'si' : 'no', para, importe });
}

/** Un mes: llega el dinero y se gasta en lo que se pidió. */
export function mesDelBancoMundial(partida: Partida, azar: Azar): void {
  const { fecha } = partida;
  const yo = partida.jugador.paisId;
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!conDatos(estado)) continue;
    if (id !== yo && fecha.slice(5, 7) === '01' && azar.probabilidad(config.ia))
      pedirComoIa(partida, id, estado, azar);
    const suyo = estado.bancoMundial;
    if (!suyo) continue;
    const socio = esMiembro(partida, 'bancoMundial', id);
    const siguen: Credito[] = [];
    for (const x of suyo.creditos) {
      // (Quien se va del banco no recibe lo que faltaba.)
      if (!x.quedan || !socio) {
        if (loQueDebeAlBanco({ creditos: [x] }, fecha) > 0) siguen.push({ ...x, quedan: 0 });
        continue;
      }
      const tramo = x.importe / config.entrega;
      emitirA(estado.presupuesto, estado, tramo, config.tipo, config.plazo);
      anotarVenta(estado.presupuesto, { grupo: 'organismos' }, tramo);
      estado.tesoreria -= tramo;
      seNota(estado, x.para, tramo);
      const quedan = x.quedan - 1;
      siguen.push({ ...x, quedan });
      if (quedan) continue;
      const parte = (100 * x.importe * seAprovecha(estado)) / pibNominal(estado.economia);
      const popularidad = PARA[x.para].popularidad * parte;
      if (id !== yo) cambiarPopularidad(estado, `credito-${fecha}`, popularidad);
      else
        avisar(
          partida,
          anotar(partida, id, { paso: 'acaba', para: x.para, importe: x.importe }, popularidad),
          false,
        );
    }
    if (siguen.length || (suyo.hasta ?? '') > fecha)
      estado.bancoMundial = {
        creditos: siguen,
        ...((suyo.hasta ?? '') > fecha ? { hasta: suyo.hasta! } : {}),
      };
    else delete estado.bancoMundial;
  }
}
function seNota(estado: PaisConDatos, para: DestinoCredito, dinero: number): void {
  const { economia } = estado;
  const parte = (dinero * seAprovecha(estado)) / pibNominal(economia);
  const e = PARA[para];
  if (e.produccion)
    golpear(economia, { capital: 0, productividad: e.produccion * parte, trabajo: 0 });
  if (e.paro) cambiarEmpleo(economia, e.paro * parte);
  if (e.campo) {
    const crece = 1 + (e.campo * parte) / pesaElCampo(estado);
    moverSectores(economia, (s) => (s === 'agricultura' ? crece : 1));
  }
}
function pedirComoIa(partida: Partida, pais: string, estado: PaisConDatos, azar: Azar): void {
  if (porHabitante(estado) > config.renta) return;
  const para = estado.economia.paro > 0.12 ? 'escuelas' : azar.elegir(DESTINOS_CREDITO);
  pedirCredito(partida, pais, { para, cuanto: azar.entero(0, 1) as TamanoCredito }, azar);
}
