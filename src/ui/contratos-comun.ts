/** Lo que comparten las pantallas de los contratos: lo que se está pensando y cómo se escriben sus cifras. */
import { urlBandera } from '../av/banderas';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { type Bien } from '../sim/bienes';
import type { ConComercio } from '../sim/comercio';
import type { AccionConcursos } from '../sim/concursos';
import config from '../sim/config/contratos.json';
import {
  frenteAHoy,
  type ComoSePaga,
  type Condiciones,
  type Contrato,
  type Papel,
} from '../sim/contratos';
import type { AccionContratos, PrevisionContrato } from '../sim/decidir-contratos';
import type { Partida } from '../sim/partida';
import { el } from './dom';
import { cifra, nota, porCiento } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { bienEnFrase, cantidadDeBien, precioDeBien } from './nombres-bienes';

const v = 'juego.contratos';

/** El contrato que se piensa. */
export interface Mirada extends Condiciones, ComoSePaga {
  partida: string;
  papel: Papel;
  bien?: Bien | undefined;
  con?: string | undefined;
  anios: number;
  /** Sin decirlo, lo que se propone. */
  cantidad?: number | undefined;
  /** Frente al precio de hoy (tanto por uno). */
  precio: number;
  /** Varios países a la vez, en un concurso. */
  concurso?: boolean | undefined;
  /** El contrato en marcha que se renueva o se cambia. */
  cambia?: string | undefined;
  /** De qué contrato en marcha se ve todo. */
  abierto?: string | undefined;
}
export let mirada: Mirada = { partida: '', papel: 'vende', anios: 3, precio: 0 };
export const alDia = (partida: Partida): Mirada => {
  if (mirada.partida !== partida.id) {
    mirada = { partida: partida.id, papel: 'vende', anios: 3, precio: 0 };
  }
  return mirada;
};
/** Uno normal: con un solo país y a un precio fijo. */
export const SIN_CONDICIONES = {
  tipo: undefined,
  crece: undefined,
  exclusivo: undefined,
  concurso: undefined,
  cambia: undefined,
  pago: undefined,
  aCambio: undefined,
} as const;
/** Deja preparado un contrato con ese país (desde su ficha o desde sus socios). */
export function mirarContrato(partida: Partida, cambios: Partial<Omit<Mirada, 'partida'>>): void {
  mirada = { ...alDia(partida), cantidad: undefined, ...SIN_CONDICIONES, ...cambios };
}

export interface Contexto {
  partida: Partida;
  pais: string;
  estado: ConComercio;
  repintar: () => void;
  mandar: (accion: AccionContratos) => void;
  mandarConcurso: (accion: AccionConcursos) => void;
}
export const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });
/** «+3 %», «−2,5 %» frente al precio de hoy; «el de hoy» si es igual. */
export const frenteAlDeHoy = (n: number): string =>
  Math.abs(n) < 0.0005
    ? t(`${v}.deHoy`)
    : t(`${v}.frenteAHoy`, { n: conSigno(Math.round(1000 * n) / 10) });
/** Lo que se gana (o se pierde) para quien mira, frente al precio de hoy. */
export const loQueGana = (
  partida: Partida,
  c: Pick<Contrato, 'bien' | 'cantidad' | 'precio' | 'tipo' | 'prima'>,
  papel: Papel,
) => (papel === 'vende' ? 1 : -1) * frenteAHoy(partida, c);
/** «+171 M$», «−171 M$». */
export const conSignoDinero = (n: number): string => `${n > 0 ? '+' : ''}${dolares(n)}`;
export const cifraDeGana = (n: number): HTMLElement | null =>
  Math.abs(n) < 1e6
    ? null
    : cifra(t(`${v}.${n >= 0 ? 'gana' : 'pierde'}`), dolares(Math.abs(n)), n > 0 ? 'bien' : 'mal');

/** Cómo se fija el precio: «Fijo», «El del mundo, +3 %», «Entre 240 $ y 290 $ por tonelada». */
export function comoSePaga(
  { bien, precio, tipo, prima }: Pick<Contrato, 'bien' | 'precio' | 'tipo' | 'prima'>,
  hoy: number,
): string {
  if (!tipo) return t(`${v}.tipos.fijo.nombre`);
  if (tipo === 'mercado') {
    const n = prima ?? precio / hoy - 1;
    return Math.abs(n) < 0.0005
      ? t(`${v}.tipos.mercado.nombre`)
      : t(`${v}.tipos.mercado.con`, { n: conSigno(Math.round(1000 * n) / 10) });
  }
  const { tope } = config.condiciones;
  return t(`${v}.tipos.tope.entre`, {
    menos: dolares(precio * (1 - tope)),
    mas: precioDeBien(bien, precio * (1 + tope)),
  });
}
/** Lo demás que se ha pactado, en una línea; vacío si no hay nada. */
export const loPactado = (c: Condiciones & ComoSePaga): string[] => [
  ...(c.pago ? [t(`${v}.pagos.${c.pago}.nombre`)] : []),
  ...(c.crece ? [t(`${v}.pactado.crece`, { n: porCiento(c.crece) })] : []),
  ...(c.exclusivo ? [t(`${v}.pactado.exclusivo`)] : []),
];
/** Lo que se cobra y se paga, y cuándo, si no es al recibirlo; y lo que se arriesga. */
export function cifrasDelPago(p: PrevisionContrato, papel: Papel): HTMLElement[] {
  const c = `${v}.pagos.cifras`;
  const { pago, cambio } = p;
  if (cambio) {
    return [
      cifra(
        t(`${c}.${papel === 'vende' ? 'aCambio' : 'seEntrega'}`),
        t(`${c}.deQue`, {
          cantidad: cantidadDeBien(cambio.bien, cambio.cantidad),
          bien: bienEnFrase(cambio.bien),
        }),
      ),
    ];
  }
  if (!pago) return [];
  const { alFirmar, espera, despues, meses, interes, intereses, riesgo, pierde } = pago;
  const dinero = (clave: string, n: number): HTMLElement =>
    cifra(
      t(`${c}.${clave}.${n > 0 ? 'cobra' : 'paga'}`),
      dolares(Math.abs(n)),
      n > 0 ? 'bien' : 'mal',
    );
  return [
    ...(alFirmar ? [dinero('alFirmar', alFirmar)] : []),
    ...(espera
      ? [
          cifra(
            t(`${c}.espera.${espera > 0 ? 'cobra' : 'paga'}`, { n: meses }),
            dolares(Math.abs(espera)),
            espera > 0 ? 'bien' : 'mal',
          ),
        ]
      : []),
    dinero('despues', despues),
    ...(interes
      ? [
          cifra(
            t(`${c}.intereses`),
            `${dolares(Math.abs(intereses))} · ${porCiento(interes)}`,
            intereses > 0 ? 'bien' : 'mal',
            t(`${c}.interesesQue`),
          ),
        ]
      : []),
    ...(pierde
      ? [
          cifra(
            t(`${c}.riesgo`),
            porCiento(riesgo),
            riesgo > 0.1 ? 'mal' : undefined,
            t(`${c}.riesgoQue`, { dinero: dolares(pierde) }),
          ),
        ]
      : []),
  ];
}
/** Un aviso si se vende más de lo que sobra. */
export function avisoDeMas(papel: Papel, cantidad: number, p: PrevisionContrato): HTMLElement[] {
  if (papel !== 'vende' || cantidad <= p.libre * 1.001) return [];
  const { hace } = p.vendedor;
  return [
    nota(t(`${v}.nuevo.${cantidad + p.vendido > hace * 1.001 ? 'deMas' : 'deCasa'}`), {
      clase: 'contratos__aviso',
    }),
  ];
}
export const textoDelNo = (p: PrevisionContrato): string =>
  t(`${v}.no.${p.no}`, {
    max: config.limites.cuantos,
    fecha: p.desde ? formatearFechaLarga(p.desde) : '',
  });
