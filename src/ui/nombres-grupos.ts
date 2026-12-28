/** Cómo se llaman los grupos sociales y lo que les importa (Fase 63), con su icono y la pantalla en la que se decide. */
import type { NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import { formatearFechaLarga } from '../compartido/fechas';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Grupo } from '../sim/grupos';
import type { Ministerio } from '../sim/presupuesto';
import type { Tema } from '../sim/temas-sociales';
import { elementoDeMinisterio } from './secciones';

const g = 'juego.grupos';
export const ICONO_GRUPO: Readonly<Record<Grupo, NombreIcono>> = {
  trabajadores: 'grupo-trabajadores',
  claseMedia: 'grupo-clase-media',
  empresarios: 'grupo-empresarios',
  funcionarios: 'grupo-funcionarios',
  jubilados: 'grupo-jubilados',
  jovenes: 'grupo-jovenes',
  estudiantes: 'grupo-estudiantes',
  parados: 'grupo-parados',
  agricultores: 'grupo-agricultores',
  religiosos: 'grupo-religiosos',
  laicos: 'grupo-laicos',
  ecologistas: 'grupo-ecologistas',
  militares: 'grupo-militares',
  inmigrantes: 'grupo-inmigrantes',
  minorias: 'grupo-minorias',
  regionalistas: 'grupo-regionalistas',
  claseAlta: 'grupo-clase-alta',
};
export const nombreGrupo = (grupo: Grupo): string => t(`${g}.nombres.${grupo}`);
/** «los jubilados», para meterlo en una frase. */
export const losDelGrupo = (grupo: Grupo): string => t(`${g}.los.${grupo}`);
export const nombreTema = (tema: Tema): string => t(`${g}.temas.${tema}.nombre`);
/** Lo que pide un grupo de un tema (con `menos`, lo contrario). */
export const loQuePide = (tema: Tema, menos: boolean): string =>
  t(`${g}.temas.${tema}.${menos ? 'pideMenos' : 'pide'}`);

const del = (ministerio: Ministerio): string => `${elementoDeMinisterio(ministerio)}/acciones`;
/** Dónde se decide cada tema. */
const DONDE: Readonly<Record<Tema, string>> = {
  empleo: 'trabajo/mercado',
  sueldos: 'trabajo/mercado',
  derechos: 'trabajo/mercado',
  despido: 'trabajo/mercado',
  precios: 'economia/banco',
  impuestos: 'impuestos/impuestos',
  impuestosEmpresas: 'impuestos/impuestos',
  impuestosAltos: 'impuestos/impuestos',
  sanidad: 'sanidad/estado',
  educacion: 'educacion/estado',
  justicia: del('justicia'),
  cultura: del('cultura'),
  igualdad: del('igualdad'),
  pensiones: 'trabajo/pensiones',
  prestaciones: 'trabajo/mercado',
  vivienda: 'infraestructuras/vivienda',
  desigualdad: 'impuestos/impuestos',
  transporte: 'infraestructuras/transporte',
  economia: 'economia/indicadores',
  corrupcion: del('justicia'),
  familias: 'poblacion/familias',
  seguridad: del('interior'),
  cuentas: 'presupuesto/partidas',
  empresas: 'sectores/sectores',
  luz: 'infraestructuras/energia',
  publico: 'presupuesto/partidas',
  libertades: 'infraestructuras/internet',
  medioambiente: del('medioambiente'),
  campo: del('agricultura'),
  territorio: 'regiones/territorio',
  religion: 'poblacion/familias',
  defensa: del('defensa'),
  acogida: 'poblacion/migracion',
  convivencia: 'poblacion/migracion',
};
export const dondeSeDecide = (tema: Tema): string => DONDE[tema];

const signo = new Intl.NumberFormat('es', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
/** Con su signo y, como mucho, un decimal. */
export const conSigno = (n: number): string =>
  signo.format(Math.round(n * 10) / 10 + 0).replace('-', '−');
/** Lo que se dice en las noticias de lo que se hace por un grupo. */
export function datosDeGestos({ gesto }: Pick<Acontecimiento, 'gesto'>): Record<string, string> {
  if (!gesto) return {};
  const { con, que, puntos, tema, hasta } = gesto;
  const datos = {
    los: losDelGrupo(con),
    puntos: t(`${g}.general.puntos`, { puntos: conSigno(puntos) }),
    tema: tema ? nombreTema(tema) : '',
    hasta: hasta ? formatearFechaLarga(hasta) : '',
  };
  return {
    gestoTitular: t(`${g}.gestos.titular.${que}`, datos),
    gestoTexto: t(`${g}.gestos.texto.${que}`, datos),
  };
}
