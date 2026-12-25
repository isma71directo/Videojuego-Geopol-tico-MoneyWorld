/** Los nombres y los iconos de las infraestructuras (Fase 42), para la pantalla y las noticias. */
import type { NombreIcono } from '../av/iconos';
import { formatearMes } from '../compartido/fechas';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoEnergia } from '../sim/decidir-energia';
import type { HechoPrecio } from '../sim/decidir-precio';
import { INFRA, type TipoInfra } from '../sim/infraestructuras';
import { nombreRegion } from '../sim/regiones';
import { nombrePais } from './hechos-vista';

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
  carbon: 'central-carbon',
  gas: 'central-gas',
  petroleo: 'central-petroleo',
  nuclear: 'central-nuclear',
  hidraulica: 'central-hidraulica',
  eolica: 'central-eolica',
  solar: 'central-solar',
  biomasa: 'central-biomasa',
  lineas: 'linea-electrica',
};
/** Lo que se cuenta: edificios o, en el transporte, kilómetros, toneladas o viajeros. */
export const cantidadInfra = (
  tipo: TipoInfra,
  { edificios, cap }: { edificios: number; cap: number },
): string =>
  INFRA[tipo].central
    ? potencia(cap)
    : INFRA[tipo].red
      ? `${conDecimal(cap)} ${unidadInfra(tipo)}`
      : enteros(edificios);
/** «7,8 GW», «450 MW»; y «289 TWh». */
export const potencia = (mw: number): string =>
  Math.abs(mw) >= 1000
    ? t('juego.energia.gw', { n: conPocos(mw / 1000) })
    : t('juego.energia.mw', { n: conPocos(mw) });
export const teravatios = (n: number): string => t('juego.energia.twh', { n: conPocos(n) });
/** «66 $ por MWh». */
export const porMwh = (n: number): string =>
  t('juego.energia.porMwh', { n: String(Math.round(n)) });
export const conPocos = (n: number): string => {
  const pocos = Math.abs(n) < 20;
  const de = Math.round(pocos ? 10 * n : n) / (pocos ? 10 : 1);
  return (de || 0).toLocaleString('es-ES', { useGrouping: 'always' } as Intl.NumberFormatOptions);
};
/** «1.371», «0,4»: con un decimal solo si es poco. */
const conDecimal = (n: number): string =>
  n > 0 && n < 10 ? (Math.round(10 * n) / 10).toString().replace('.', ',') : enteros(n);
/** «Autopista Madrid – Castilla-La Mancha». */
export const nombreEnlace = (tipo: TipoInfra, a: string, b: string): string =>
  t('juego.transporte.enlace', {
    tipo: t(`juego.infraestructuras.tipos.${tipo}.enlace`),
    a: nombreSitio(a),
    b: nombreSitio(b),
  });
/** El de una región o, si es un código de país, el del país. */
export const nombreSitio = (id: string): string =>
  id.length === 3 ? nombrePais(id) : nombreRegion(id);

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

/** «prohíbe las centrales de carbón nuevas y sube las ayudas a los parques eólicos». */
function loQueSeDecide({ que, permiso, cierre, ayuda, primas }: HechoEnergia): string {
  if (!que) return '';
  const v = 'juego.energia.noticia';
  const los = losInfra(que);
  const frases = [
    ...(permiso === undefined
      ? []
      : [permiso ? 'permite' : los.startsWith('los ') ? 'prohibeLos' : 'prohibe']),
    ...(cierre === undefined ? [] : [cierre ? 'cierra' : 'sigue']),
    ...(primas ? ['deja'] : ayuda ? [ayuda[1] > ayuda[0] ? 'sube' : 'baja'] : []),
  ];
  return frases
    .map((f) =>
      t(`${v}.${f}`, {
        los,
        varios: cuantasInfra(que, 2).slice(2),
        fecha: cierre ? formatearMes(cierre) : '',
      }),
    )
    .join(t(`${v}.y`));
}
/** «fija una tarifa para la electricidad»; y cuánto ha subido o bajado para los hogares. */
function loDelPrecio({ regimen, cortes, hogares, industria }: HechoPrecio): Record<string, string> {
  const v = 'juego.energia.precio.noticia';
  const cambia = ([de, a]: [number, number]): number => Math.round(100 * (a / de - 1));
  const suyo = hogares ? cambia(hogares) : industria ? cambia(industria) : 0;
  const n = String(Math.abs(suyo));
  return {
    decisionLuz: regimen
      ? t(`${v}.${regimen}`)
      : suyo
        ? t(`${v}.${suyo > 0 ? 'sube' : 'baja'}`, { n })
        : cortes
          ? t(`${v}.cortes.${cortes}`)
          : t(`${v}.ajusta`),
    cambiaLuz: n,
  };
}
/** Lo que hace falta para contar una decisión sobre ellas, o lo que les pasa. */
export function datosDeLasInfraestructuras({
  infraestructuras: i,
  energia,
}: Pick<Acontecimiento, 'infraestructuras' | 'energia'>): Record<string, string> {
  if (energia?.precio) return loDelPrecio(energia.precio);
  if (energia) return { decisionEnergia: loQueSeDecide(energia) };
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
