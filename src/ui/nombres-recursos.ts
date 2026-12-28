/** Los nombres y las cifras de los recursos naturales (Fase 50), para las noticias, los avisos y sus pantallas. */
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import config from '../sim/config/recursos.json';
import type { HechoRecursos } from '../sim/decidir-recursos';
import type { Explotable } from '../sim/explotacion';
import type { Partida } from '../sim/partida';
import { esMineral, type Mineral, type Recurso } from '../sim/recursos-2010';
import { nombreRegion } from '../sim/regiones';
import { porCiento } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import type { NombreIcono } from '../av/iconos';

const g = 'juego.recursos';

export const ICONO_RECURSO = {
  petroleo: 'barril',
  gas: 'gas',
  carbon: 'carbon',
  uranio: 'uranio',
  hierro: 'hierro',
  cobre: 'cobre',
  bauxita: 'bauxita',
  niquel: 'niquel',
  litio: 'litio',
  cobalto: 'cobalto',
  tierrasRaras: 'tierras-raras',
  oro: 'oro',
  plata: 'plata',
  fosfatos: 'fosfatos',
  madera: 'madera',
  pesca: 'pez',
  cultivo: 'agricultura',
  agua: 'gota',
} as const satisfies Record<Recurso, NombreIcono>;
export const nombreRecurso = (que: Recurso): string => t(`${g}.nombres.${que}`);
/** En medio de una frase: «el cobre» no, «cobre». */
export const enFrase = (que: Recurso): string => nombreRecurso(que).toLocaleLowerCase('es');
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });

const TONELADAS: Record<string, number> = { t: 1, kt: 1e3, Mt: 1e6 };
const conComa = (n: number): string =>
  n.toLocaleString('es-ES', { maximumFractionDigits: n < 10 ? 1 : 0 });
/** Una cantidad de un mineral, en toneladas: «5,4 millones de t», «12.500 t». */
export const cantidadDe = (que: Mineral, n: number): string =>
  enToneladas(n * TONELADAS[config.minerales[que].unidad]!);
export function enToneladas(toneladas: number): string {
  if (toneladas >= 1e6) return t(`${g}.millones`, { n: conComa(toneladas / 1e6) });
  const redondo = toneladas >= 100 ? Number(toneladas.toPrecision(3)) : toneladas;
  return t(`${g}.toneladas`, { n: redondo >= 100 ? enteros(redondo) : conComa(redondo) });
}

/** «ordena parar las minas de cobre», «protege los bosques»… */
function loQueDecide(h: HechoRecursos): string {
  const n = `${g}.noticia`;
  if (h.que && h.cobra) {
    const [antes, ahora] = h.cobra;
    return t(`${n}.cobra.${ahora > antes ? 'sube' : 'baja'}`, {
      que: enFrase(h.que),
      antes: porCiento(antes),
      ahora: porCiento(ahora),
    });
  }
  if (h.que && h.quien && h.quien[1] !== 'estado') {
    return t(`${n}.quien.${h.quien[1]}`, { que: enFrase(h.que) });
  }
  if (h.ritmo && h.que) return t(`${n}.ritmo.${h.ritmo[1]}`, { que: enFrase(h.que) });
  if (h.bosque) return t(`${n}.bosque.${h.bosque[1]}`);
  if (h.pesca) return t(`${n}.pesca.${h.pesca[1]}`);
  if (h.criaderos) return t(`${n}.criaderos.${h.criaderos[1]}`);
  return '';
}
/** «El precio mundial de cobre sube un 45 %». */
function cambioDePrecio({ que, precio }: HechoRecursos): string {
  if (!que || !precio) return '';
  const cambia = precio[1] / precio[0] - 1;
  return t(`${g}.noticia.precio.${cambia >= 0 ? 'sube' : 'baja'}`, {
    que: enFrase(que),
    n: porCiento(Math.abs(cambia)),
  });
}
/** Lo que hace falta para el titular. */
export function datosDeRecursos(
  { recursos: h }: Pick<Acontecimiento, 'recursos'>,
  pais: string,
): Record<string, string> {
  if (!h) return {};
  return {
    decisionRecursos: loQueDecide(h),
    mineral: h.que ? enFrase(h.que) : '',
    precioMineral: cambioDePrecio(h),
    // (En un país sin regiones, en el país entero.)
    ...(h.region !== undefined ? { region: h.region ? nombreRegion(h.region) : pais } : {}),
    hallazgo: h.grande === undefined ? '' : t(`${g}.hallazgo.${h.grande}`),
  };
}
type Cifras = [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][];
/** Las de quién los explota y del precio (Fase 51). */
function cifrasDelMercado(h: HechoRecursos, tipo: string): Cifras {
  const cifras: Cifras = [];
  if (h.cobra) {
    cifras.push(['mineralCobra', `${porCiento(h.cobra[0])} → ${porCiento(h.cobra[1])}`, 'neutro']);
  }
  if (h.paga === false) {
    cifras.push(['mineralPaga', t('juego.hechos.datos.mineralSinPagar'), 'mal']);
  }
  if (h.venta) cifras.push(['mineralVenta', dolares(h.venta), 'bien']);
  if (h.parte) cifras.push(['mineralParte', porCiento(h.parte), 'neutro']);
  if (h.paises?.length) {
    cifras.push(['mineralCompran', enumerar.format(h.paises.map(nombrePais)), 'neutro']);
  }
  if (h.guarda) cifras.push(['mineralGuarda', `${h.guarda[0]} → ${h.guarda[1]}`, 'neutro']);
  if (h.precio) {
    const [antes, ahora] = h.precio;
    const signo = (n: number): string => `${n >= 1 ? '+' : '−'}${porCiento(Math.abs(n - 1))}`;
    cifras.push(['mineralPrecio', `${signo(antes)} → ${signo(ahora)}`, 'neutro']);
    if (tipo === 'precioMineral') {
      const sube = ahora > antes;
      const efecto = h.vende ? (sube ? 'Gana' : 'Pierde') : sube ? 'Cuesta' : 'Ahorra';
      cifras.push([
        'mineralEfecto',
        t(`juego.hechos.datos.mineralEfecto${efecto}`),
        h.vende === sube ? 'bien' : 'mal',
      ]);
    }
  }
  if (h.quita) {
    cifras.push(['mineralQuita', `−${(100 * h.quita).toFixed(1).replace('.', ',')} %`, 'mal']);
  }
  return cifras;
}
/** Las cifras de un hecho sobre los recursos. */
export function cifrasDeRecursos(
  h: HechoRecursos | undefined,
  tipo: string,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeRecursos> = [];
  cifras.push(...cifrasDelMercado(h, tipo));
  if (h.que && esMineral(h.que) && h.saca) {
    const cierra = tipo === 'minaCerrada';
    cifras.push([cierra ? 'minaSacaba' : 'minaSaca', cantidadDe(h.que, h.saca), 'neutro']);
  }
  if (h.que && esMineral(h.que) && h.hallado) {
    cifras.push(['yacimientoHallado', cantidadDe(h.que, h.hallado), 'bien']);
  }
  if (h.meses) {
    const id = { busqueda: 'busquedaMeses', protestaMina: 'minaRetraso' }[tipo] ?? 'minaMeses';
    cifras.push([
      id,
      t('juego.infraestructuras.meses', { n: h.meses }),
      tipo === 'protestaMina' ? 'mal' : 'neutro',
    ]);
  }
  return cifras;
}

/** El recurso que se mira: el mismo en las minas, en las empresas y en los precios. */
let mirado: { partida: string; que?: Explotable } = { partida: '' };
export function mirarRecurso(partida: Pick<Partida, 'id'>, que: Explotable): void {
  mirado = { partida: partida.id, que };
}
export const recursoMirado = (partida: Pick<Partida, 'id'>): Explotable | undefined =>
  mirado.partida === partida.id ? mirado.que : undefined;
