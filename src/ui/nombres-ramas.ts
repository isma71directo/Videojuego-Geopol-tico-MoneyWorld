/** Los nombres, los iconos y las cifras de los veintiocho sectores (Fase 52), para las noticias y sus pantallas. */
import type { NombreIcono } from '../av/iconos';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoRamas } from '../sim/decidir-ramas';
import { FICHAS, type Entrada, type NivelAyuda, type Rama } from '../sim/ramas';
import { esMineral } from '../sim/recursos-2010';
import { porCiento } from './gobierno-piezas';
import { ICONO_RECURSO, nombreRecurso } from './nombres-recursos';
import { nombreRegion } from '../sim/regiones';
import { meses } from './obras-piezas';

const g = 'juego.ramas';

export const ICONO_RAMA = {
  agricultura: 'agricultura',
  ganaderia: 'vaca',
  pesca: 'pez',
  silvicultura: 'arbol',
  mineria: 'pico',
  petroleoGas: 'barril',
  electricidad: 'linea-electrica',
  agua: 'grifo',
  alimentacion: 'alimentos',
  textil: 'camiseta',
  quimica: 'matraz',
  farmaceutica: 'pastilla',
  metalurgia: 'viga',
  automocion: 'coche',
  aeroespacial: 'cohete',
  defensa: 'tanque',
  electronica: 'chip',
  maquinaria: 'engranajes',
  construccion: 'grua',
  comercio: 'tienda',
  turismo: 'sombrilla',
  transporte: 'camion',
  telecomunicaciones: 'telecomunicaciones',
  informatica: 'ordenador',
  finanzas: 'caja-fuerte',
  inmobiliario: 'edificio',
  publicos: 'servicios',
  ocio: 'claqueta',
} as const satisfies Record<Rama, NombreIcono>;

export const nombreRama = (rama: Rama): string => t(`${g}.nombres.${rama}`);
/** «el turismo», «la industria textil». */
export const elSector = (rama: Rama): string => t(`${g}.elSector.${rama}`);
/** «al turismo», «a la industria textil». */
export const aElSector = (rama: Rama): string => `a ${elSector(rama)}`.replace(/^a el /, 'al ');
/** «del turismo», «de la industria textil». */
export const delSector = (rama: Rama): string => `de ${elSector(rama)}`.replace(/^de el /, 'del ');
/** Lo que hace un sector: «componentes electrónicos». */
export const loQueHace = (rama: Rama): string => t(`${g}.hace.${rama}`);
export const nombreNivelAyuda = (nivel: NivelAyuda): string => t(`${g}.niveles.${nivel}`);
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });
const mayuscula = (texto: string): string => texto[0]!.toLocaleUpperCase('es') + texto.slice(1);
const esRama = (que: Entrada): que is Rama => que in FICHAS;
/** Cómo se llama y qué dibujo tiene lo que gasta un sector para producir. */
export function entradaDe(que: Entrada): { nombre: string; icono: NombreIcono } {
  if (que === 'luz') return { nombre: t(`${g}.entradas.luz`), icono: 'bombilla' };
  if (que === 'petroleo' || que === 'gas') {
    return { nombre: t(`${g}.entradas.${que}`), icono: ICONO_RECURSO[que] };
  }
  if (esRama(que)) return { nombre: mayuscula(loQueHace(que)), icono: ICONO_RAMA[que] };
  return esMineral(que)
    ? { nombre: nombreRecurso(que), icono: ICONO_RECURSO[que] }
    : { nombre: que, icono: 'paquete' };
}

/** «ayuda al turismo», «quita el impuesto especial a la industria textil»… */
function loQueDecide({ rama, nivel, compra }: HechoRamas): string {
  const con = { aElSector: aElSector(rama), hace: loQueHace(rama) };
  if (compra !== undefined) return t(`${g}.noticia.${compra ? 'compra' : 'compraNo'}`, con);
  if (!nivel) return '';
  const [antes, ahora] = nivel;
  const que = ahora > 0 || (ahora === 0 && antes > 0) ? 'ayuda' : 'impuesto';
  const era = que === 'ayuda' ? Math.max(0, antes) : Math.max(0, -antes);
  const es = Math.abs(ahora);
  const como = es === 0 ? 'No' : era === 0 ? '' : es > era ? 'Mas' : 'Menos';
  return t(`${g}.noticia.${que}${como}`, con);
}
/** Por qué cambia un sector: «La moneda está cara». */
export const motivoDe = (por: NonNullable<HechoRamas['por']>, sube: boolean): string =>
  t(`${g}.motivos.${por}.${sube ? 'bien' : 'mal'}`);

/** Lo que hace falta para el titular. */
export function datosDeRamas({ ramas: h }: Pick<Acontecimiento, 'ramas'>): Record<string, string> {
  if (!h) return {};
  return {
    decisionSector: loQueDecide(h),
    elSector: elSector(h.rama),
    delSector: delSector(h.rama),
    ElSector: mayuscula(elSector(h.rama)),
    hace: loQueHace(h.rama),
    cambioSector: porCiento(Math.abs(h.cambio ?? 0)),
  };
}
/** Las cifras de un hecho sobre un sector. */
export function cifrasDeRamas(
  h: HechoRamas | undefined,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeRamas> = [];
  if (h.nivel) {
    cifras.push([
      'ramaNivel',
      `${nombreNivelAyuda(h.nivel[0])} → ${nombreNivelAyuda(h.nivel[1])}`,
      'neutro',
    ]);
  }
  if (h.coste) {
    cifras.push(
      h.coste > 0
        ? ['ramaCoste', dolares(h.coste), 'mal']
        : ['ramaIngreso', dolares(-h.coste), 'bien'],
    );
  }
  if (h.cierra) {
    cifras.push(['ramaCierra', enteros(h.cierra.personas), 'mal']);
    if (h.cierra.region) cifras.push(['ramaDonde', nombreRegion(h.cierra.region), 'neutro']);
  }
  if (h.por) cifras.push(['ramaPor', motivoDe(h.por, (h.cambio ?? 0) > 0), 'neutro']);
  if (h.mundo) cifras.push(['ramaMundo', porCiento(h.mundo), 'neutro']);
  if (h.parte) cifras.push(['ramaParte', porCiento(h.parte), 'mal']);
  if (h.meses) {
    cifras.push(['ramaMeses', meses(h.meses), 'neutro']);
  }
  if (h.desastre) {
    cifras.push(['ramaDesastre', t(`juego.hechos.tipos.${h.desastre}.nombre`), 'neutro']);
  }
  if (h.afecta?.length) {
    cifras.push(['ramaAfecta', enumerar.format(h.afecta.map(nombreRama)), 'neutro']);
  }
  if (h.quita) {
    cifras.push(['ramaQuita', `−${(100 * h.quita).toFixed(1).replace('.', ',')} %`, 'mal']);
  }
  return cifras;
}
