/** Cómo se llama lo que preocupa a la población (Fase 64), con su icono y la pantalla en la que se decide. */
import type { NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Preocupacion } from '../sim/preocupaciones';
import { conSigno } from './nombres-grupos';

const o = 'juego.opinion';
export const ICONO_PREOCUPACION: Readonly<Record<Preocupacion, NombreIcono>> = {
  paro: 'paro',
  economia: 'crecimiento',
  corrupcion: 'maletin',
  sanidad: 'sanidad',
  educacion: 'educacion',
  precios: 'inflacion',
  impuestos: 'impuestos',
  sueldos: 'personal',
  pensiones: 'pensiones',
  vivienda: 'vivienda',
  seguridad: 'comisaria',
  inmigracion: 'maleta',
  desigualdad: 'igualdad',
  cuentas: 'deuda',
  transporte: 'transportes',
  medioambiente: 'medioambiente',
  campo: 'agricultura',
  familias: 'familia',
  territorio: 'regiones',
  libertades: 'candado-roto',
};
export const nombrePreocupacion = (p: Preocupacion): string => t(`${o}.nombres.${p}`);
/** «el paro», para meterlo en una frase. */
export const deQueSeHabla = (p: Preocupacion): string => t(`${o}.con.${p}`);

/** Lo que se dice en las noticias de un discurso. */
export function datosDeDiscurso({
  discurso,
  popularidad,
}: Pick<Acontecimiento, 'discurso'> & { popularidad?: number }): Record<string, string> {
  if (!discurso) return {};
  const { sobre, como, bien, lider } = discurso;
  const datos = {
    tema: deQueSeHabla(sobre),
    lider: conSigno(lider),
    popularidad: conSigno(popularidad ?? 0),
  };
  const suerte = bien ? 'bien' : 'mal';
  return {
    discursoTitular: t(`${o}.titular.${como}.${suerte}`, datos),
    discursoTexto: t(`${o}.texto.${como}.${suerte}`, datos),
  };
}
