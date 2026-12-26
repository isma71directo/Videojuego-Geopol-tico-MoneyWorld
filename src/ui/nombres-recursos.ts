/** Los nombres y las cifras de los recursos naturales (Fase 50), para las noticias, los avisos y sus pantallas. */
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import config from '../sim/config/recursos.json';
import type { HechoRecursos } from '../sim/decidir-recursos';
import type { Mineral, Recurso } from '../sim/recursos-2010';
import { nombreRegion } from '../sim/regiones';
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
const enFrase = (que: Mineral): string => nombreRecurso(que).toLocaleLowerCase('es');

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
  if (h.ritmo && h.que) return t(`${n}.ritmo.${h.ritmo[1]}`, { que: enFrase(h.que) });
  if (h.bosque) return t(`${n}.bosque.${h.bosque[1]}`);
  if (h.pesca) return t(`${n}.pesca.${h.pesca[1]}`);
  if (h.criaderos) return t(`${n}.criaderos.${h.criaderos[1]}`);
  return '';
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
    // (En un país sin regiones, en el país entero.)
    ...(h.region !== undefined ? { region: h.region ? nombreRegion(h.region) : pais } : {}),
    hallazgo: h.grande === undefined ? '' : t(`${g}.hallazgo.${h.grande}`),
  };
}
/** Las cifras de un hecho sobre los recursos. */
export function cifrasDeRecursos(
  h: HechoRecursos | undefined,
  tipo: string,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeRecursos> = [];
  if (h.que && h.saca) {
    const cierra = tipo === 'minaCerrada';
    cifras.push([cierra ? 'minaSacaba' : 'minaSaca', cantidadDe(h.que, h.saca), 'neutro']);
  }
  if (h.que && h.hallado) cifras.push(['yacimientoHallado', cantidadDe(h.que, h.hallado), 'bien']);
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
