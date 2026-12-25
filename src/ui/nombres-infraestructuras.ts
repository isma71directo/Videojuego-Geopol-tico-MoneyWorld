/** Los nombres y los iconos de las infraestructuras (Fase 42), para la pantalla y las noticias. */
import type { NombreIcono } from '../av/iconos';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { INFRA, type TipoInfra } from '../sim/infraestructuras';
import { nombreRegion } from '../sim/regiones';

export const ICONO_INFRA: Readonly<Record<TipoInfra, NombreIcono>> = {
  hospitales: 'hospital',
  colegios: 'colegio',
  universidades: 'universidad',
  prisiones: 'prision',
  comisarias: 'comisaria',
  carreteras: 'carretera',
  autopistas: 'autopista',
  trenes: 'tren',
  altaVelocidad: 'alta-velocidad',
  metro: 'metro',
  puertos: 'puerto',
  aeropuertos: 'aeropuerto',
};
/** Lo que se cuenta: edificios o, en el transporte, kilómetros, toneladas o viajeros. */
export const cantidadInfra = (
  tipo: TipoInfra,
  { edificios, cap }: { edificios: number; cap: number },
): string => (INFRA[tipo].red ? `${conDecimal(cap)} ${unidadInfra(tipo)}` : enteros(edificios));
/** «1.371», «0,4»: con un decimal solo si es poco. */
const conDecimal = (n: number): string =>
  n > 0 && n < 10 ? (Math.round(10 * n) / 10).toString().replace('.', ',') : enteros(n);
/** «Autopista Madrid – Castilla-La Mancha». */
export const nombreEnlace = (tipo: TipoInfra, a: string, b: string): string =>
  t('juego.transporte.enlace', {
    tipo: t(`juego.infraestructuras.tipos.${tipo}.enlace`),
    a: nombreRegion(a),
    b: nombreRegion(b),
  });

/** «Hospitales», y lo que cabe en ellos: «camas». */
export const nombreInfra = (tipo: TipoInfra): string =>
  t(`juego.infraestructuras.tipos.${tipo}.nombre`);
export const unidadInfra = (tipo: TipoInfra): string =>
  t(`juego.infraestructuras.tipos.${tipo}.unidad`);
/** «3 hospitales», «1 hospital»; sin decir cuántos, «hospitales». */
export const cuantasInfra = (tipo: TipoInfra, n?: number): string =>
  n === undefined
    ? nombreInfra(tipo).toLowerCase()
    : `${enteros(n)} ${t(`juego.infraestructuras.tipos.${tipo}.${n === 1 ? 'uno' : 'varios'}`)}`;
/** «los hospitales», en mitad de una frase. */
export const losInfra = (tipo: TipoInfra): string => t(`juego.infraestructuras.tipos.${tipo}.los`);

/** Lo que hace falta para contar una decisión sobre ellas, o lo que les pasa. */
export function datosDeLasInfraestructuras({
  infraestructuras: i,
}: Pick<Acontecimiento, 'infraestructuras'>): Record<string, string> {
  if (!i) return {};
  const { que, region, hasta, conserva = [], clase, edificios, meses, decision } = i;
  // (Un enlace se nombra con las dos regiones que une.)
  const enlace = que && region && hasta ? nombreEnlace(que, region, hasta) : '';
  return {
    obra: enlace
      ? enlace
      : que && clase
        ? t(`juego.obras.titulos.${clase}`, { cuantos: cuantasInfra(que, edificios) }).toLowerCase()
        : '',
    explota:
      enlace || (que ? `${nombreInfra(que)}${region ? ` · ${nombreRegion(region)}` : ''}` : ''),
    decisionPeajes:
      decision === 'rescatar' || decision === 'dejar'
        ? t(`juego.transporte.decisiones.${decision}`)
        : '',
    cuantos: enlace || (que ? cuantasInfra(que, edificios) : ''),
    enLa: region && !enlace ? t('juego.obras.en', { region: nombreRegion(region) }) : '',
    mesesObra: meses
      ? t(meses === 1 ? 'juego.obras.unMes' : 'juego.infraestructuras.meses', { n: String(meses) })
      : '',
    decisionObra:
      decision === 'seguir' || decision === 'cambiar'
        ? t(`juego.obras.decisiones.${decision}`)
        : '',
    los: que ? losInfra(que) : '',
    donde: region ? t('juego.infraestructuras.enRegion', { region: nombreRegion(region) }) : '',
    cuales: conserva.map((c) => nombreInfra(c.que).toLowerCase()).join(', '),
  };
}
