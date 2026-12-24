/** Cómo se llama lo que sale de las reuniones (tarea f34-t2): con quién, lo que se pide y lo prometido. */
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { TipoPeticion } from '../sim/negociacion';
import type { ClasePersonaje } from '../sim/personajes';
import type { Ministerio } from '../sim/presupuesto';
import { PROMESA, type PromesaPedida } from '../sim/promesas';
import { nombreMinisterio } from './nombres-gobierno';

const c = 'juego.reuniones';
const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** La clase de un personaje y a quién toca, por su identificador. */
export function claseDelId(id: string): { clase: ClasePersonaje; de?: string } {
  if (id.startsWith('ministro-')) return { clase: 'ministro', de: id.slice('ministro-'.length) };
  if (id.startsWith('lider-')) return { clase: 'lider', de: id.slice('lider-'.length) };
  return { clase: id as ClasePersonaje };
}

/** «los sindicatos», «quien dirige Sanidad», «Francia». */
export function conQuien(id: string, nombreDe: (pais: string) => string): string {
  const { clase, de } = claseDelId(id);
  return t(`${c}.conQuien.${clase}`, {
    ministerio: clase === 'ministro' ? nombreMinisterio(de as Ministerio) : '',
    pais: clase === 'lider' ? nombreDe(de!) : '',
  });
}

export const nombrePeticion = (pide: TipoPeticion): string => t(`${c}.peticiones.${pide}.nombre`);

export function textoPromesa({ tipo, ministerio, impuesto }: PromesaPedida): string {
  const { cambio = 0 } = PROMESA[tipo];
  return t(`${c}.promesas.${tipo}`, {
    ministerio: ministerio ? nombreMinisterio(ministerio) : '',
    impuesto: impuesto ? t(`${c}.losImpuestos.${impuesto}`) : '',
    cambio: `${Math.round(100 * cambio)} %`,
    puntos: numero.format(100 * cambio),
  });
}

const enMinuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

/** Lo que hace falta para contar lo que sale de una reunión. */
export function datosDeLaReunion(
  { reunion }: Pick<Acontecimiento, 'reunion'>,
  nombreDe: (pais: string) => string,
): Record<string, string> {
  if (!reunion) return {};
  const { con, pide, promesa } = reunion;
  return {
    con: conQuien(con, nombreDe),
    peticion: t(`${c}.peticiones.${pide ?? 'gesto'}.hecho`),
    promesa: promesa ? enMinuscula(textoPromesa(promesa)) : '',
    amenaza: t(`${c}.amenazas.${claseDelId(con).clase}.texto`),
  };
}
