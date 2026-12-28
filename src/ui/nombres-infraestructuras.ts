/** Los nombres y los iconos de las infraestructuras (Fase 42), para la pantalla y las noticias. */
import type { NombreIcono } from '../av/iconos';
import { formatearMes } from '../compartido/fechas';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { enSuMedida } from '../sim/combustibles';
import type { TipoCombustible } from '../sim/combustibles-2010';
import type { HechoCombustible } from '../sim/decidir-combustibles';
import type { HechoEnergia } from '../sim/decidir-energia';
import type { HechoResiduos } from '../sim/decidir-residuos';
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
  gasoductos: 'gasoducto',
  regasificadoras: 'regasificadora',
  almacenNuclear: 'almacen-nuclear',
  almacenProfundo: 'almacen-profundo',
  viviendas: 'vivienda-publica',
  embalses: 'embalse',
  desaladoras: 'desaladora',
  depuradoras: 'depuradora',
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
/** «petróleo», «gas». */
export const nombreCombustible = (que: TipoCombustible): string =>
  t(`juego.energia.combustibles.nombres.${que}`);
/** «comprará menos gas a Rusia», «guardará 90 días de petróleo». */
function loDelCombustible(c: HechoCombustible): Record<string, string> {
  const v = 'juego.energia.combustibles.noticia';
  const combustible = nombreCombustible(c.que);
  const otro = c.otro ? nombrePais(c.otro) : '';
  const cambia = c.precio ? Math.round(100 * Math.abs(c.precio[1] / c.precio[0] - 1)) : 0;
  const cual = c.compra
    ? c.compra[1] > c.compra[0]
      ? 'compraMas'
      : c.compra[1] > 0
        ? 'compraMenos'
        : 'compraNada'
    : c.corta !== undefined
      ? c.corta
        ? 'corta'
        : 'vuelve'
      : c.ritmo
        ? `ritmo.${(['menos', 'normal', 'mas'] as const)[c.ritmo[1] + 1]!}`
        : c.dias
          ? 'dias'
          : c.uso
            ? `uso.${c.uso}`
            : c.busca
              ? 'busca'
              : c.encontrado !== undefined
                ? c.encontrado > 0
                  ? 'encuentra'
                  : 'noEncuentra'
                : '';
  return {
    combustible,
    otroPais: otro,
    cambiaCombustible: String(cambia),
    decisionCombustible: cual
      ? t(`${v}.${cual}`, { combustible, otro, n: String(c.dias?.[1] ?? 0) })
      : '',
  };
}
/** «82 $ por barril», «310 $ por mil m³». */
export const porUnidad = (que: TipoCombustible, precio: number): string =>
  t(`juego.energia.combustibles.por.${que}`, { n: enteros(precio) });
/** «530 mil barriles al día», «32 mil millones de m³»; lo que se guarda o queda, «480 millones de barriles». */
export function cantidadCombustible(que: TipoCombustible, twh: number, total = false): string {
  const v = 'juego.energia.combustibles.medidas';
  const n = enSuMedida(que, twh);
  if (que === 'gas') return t(`${v}.gas`, { n: conPocos(n) });
  if (total) return t(`${v}.barriles`, { n: conPocos((n * 365) / 1000) });
  return n >= 2000
    ? t(`${v}.millonesAlDia`, { n: conPocos(n / 1000) })
    : t(`${v}.alDia`, { n: conPocos(n) });
}
const porCien = (n: number): string => `${enteros(100 * n)} %`;
/** Las cifras de un hecho sobre el petróleo o el gas. */
export function cifrasDelCombustible(
  c: HechoCombustible | undefined,
  tipo: Acontecimiento['tipo'],
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!c) return [];
  const dias = (n: number): string => t('juego.energia.precio.dias', { n: String(n) });
  return [
    ...(c.compra
      ? [['parteContrato', `${porCien(c.compra[0])} → ${porCien(c.compra[1])}`, 'neutro'] as const]
      : []),
    ...(c.dias
      ? [
          [
            'reservaDias',
            `${c.dias[0]} → ${dias(c.dias[1])}`,
            c.dias[1] > c.dias[0] ? 'bien' : 'mal',
          ] as const,
        ]
      : []),
    ...(c.precio
      ? [
          [
            c.que === 'petroleo' ? 'precioBarril' : 'precioGas',
            `${enteros(c.precio[0])} → ${enteros(c.precio[1])} $`,
            c.precio[1] > c.precio[0] ? 'mal' : 'bien',
          ] as const,
        ]
      : []),
    ...(c.falta
      ? [
          [
            tipo === 'cortaCombustible'
              ? 'dependia'
              : tipo === 'paroPozos'
                ? 'dejaDeSacar'
                : 'faltaCombustible',
            porCien(c.falta),
            'mal',
          ] as const,
        ]
      : []),
    ...(c.encontrado
      ? [['encontrado', cantidadCombustible(c.que, c.encontrado, true), 'bien'] as const]
      : []),
    ...(c.meses
      ? [['duraParo', t('juego.infraestructuras.meses', { n: String(c.meses) }), 'neutro'] as const]
      : []),
  ].map(([id, valor, tono]) => [id, valor, tono]);
}
/** «amplía el sitio para los residuos…», «envía sus residuos a Francia». */
function loDeLosResiduos({ amplia, fuera, deja }: HechoResiduos, pais: string): string {
  const v = 'juego.energia.residuos.noticia';
  if (fuera) {
    const cual = fuera === pais ? (deja ? 'dejaCasa' : 'casa') : deja ? 'deja' : 'fuera';
    return t(`${v}.${cual}`, { otroPais: nombrePais(fuera) });
  }
  return amplia ? t(`${v}.amplia`) : '';
}
/** Las cifras de un hecho sobre los residuos o de un accidente nuclear. */
export function cifrasDeLaNuclear({
  residuos: r,
  accidente: a,
}: Pick<HechoEnergia, 'residuos' | 'accidente'>): [
  id: string,
  valor: string,
  tono: 'bien' | 'mal' | 'neutro',
][] {
  const v = 'juego.energia.residuos';
  const meses = (n: number): string => t(`${v}.meses`, { n: String(n) });
  const salida: [string, string, 'bien' | 'mal' | 'neutro'][] = [];
  if (r?.amplia)
    salida.push(['residuosAmplia', t(`${v}.toneladas`, { n: enteros(r.amplia) }), 'bien']);
  if (r?.meses) salida.push(['residuosMeses', meses(r.meses), 'neutro']);
  if (r?.lleno) salida.push(['residuosLleno', porCien(r.lleno), 'mal']);
  if (r?.anios !== undefined) {
    const n = String(r.anios).replace('.', ',');
    salida.push(['residuosAnios', r.anios < 1 ? t(`${v}.unAnio`) : n, 'mal']);
  }
  if (a && a.mw > 0) salida.push(['cierranReactores', potencia(a.mw), 'mal']);
  if (a) salida.push(['paranReactores', `${porCien(a.parte)} · ${meses(a.meses)}`, 'mal']);
  return salida;
}
/** Lo que hace falta para contar una decisión sobre ellas, o lo que les pasa. */
export function datosDeLasInfraestructuras({
  infraestructuras: i,
  energia,
  pais,
}: Pick<Acontecimiento, 'infraestructuras' | 'energia' | 'pais'>): Record<string, string> {
  if (energia?.precio) return loDelPrecio(energia.precio);
  if (energia?.combustible) return loDelCombustible(energia.combustible);
  if (energia?.residuos) return { decisionResiduos: loDeLosResiduos(energia.residuos, pais) };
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
