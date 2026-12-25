/** Los nombres y los iconos de las infraestructuras (Fase 42), para la pantalla y las noticias. */
import type { NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { TipoInfra } from '../sim/infraestructuras';
import { nombreRegion } from '../sim/regiones';

export const ICONO_INFRA: Readonly<Record<TipoInfra, NombreIcono>> = {
  hospitales: 'hospital',
  colegios: 'colegio',
  universidades: 'universidad',
  prisiones: 'prision',
  comisarias: 'comisaria',
};

/** «Hospitales», y lo que cabe en ellos: «camas». */
export const nombreInfra = (tipo: TipoInfra): string =>
  t(`juego.infraestructuras.tipos.${tipo}.nombre`);
export const unidadInfra = (tipo: TipoInfra): string =>
  t(`juego.infraestructuras.tipos.${tipo}.unidad`);
/** «los hospitales», en mitad de una frase. */
export const losInfra = (tipo: TipoInfra): string => t(`juego.infraestructuras.tipos.${tipo}.los`);

/** Lo que hace falta para contar una decisión sobre ellas, o lo que les pasa. */
export function datosDeLasInfraestructuras({
  infraestructuras: i,
}: Pick<Acontecimiento, 'infraestructuras'>): Record<string, string> {
  if (!i) return {};
  const { que, region, conserva = [] } = i;
  return {
    los: que ? losInfra(que) : '',
    donde: region ? t('juego.infraestructuras.enRegion', { region: nombreRegion(region) }) : '',
    cuales: conserva.map((c) => nombreInfra(c.que).toLowerCase()).join(', '),
  };
}
