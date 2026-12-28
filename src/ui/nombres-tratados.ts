/** Los nombres de los tratados de libre comercio y de las sanciones (Fase 57), y cómo se cuentan sus noticias. */
import type { NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { QueSePropone } from '../sim/decidir-tratados';
import type { HechoComercio } from '../sim/decidir-comercio';
import {
  CAPITULOS,
  type Apertura,
  type Capitulo,
  type Capitulos,
  type NivelSancion,
} from '../sim/libre-comercio';
import { nombrePais } from './hechos-vista';
import { mayuscula, nombreAduana, puntos } from './nombres-aranceles';

const v = 'juego.tratados';
export const ICONO_CAPITULO: Readonly<Record<Capitulo, NombreIcono>> = {
  alimentos: 'alimentos',
  industria: 'industria',
  servicios: 'servicios',
  inversion: 'inversion',
  normas: 'libro',
};
export const nombreCapitulo = (c: Capitulo): string => t(`${v}.capitulos.${c}.nombre`);
/** Un embargo tiene su icono; lo demás, el de sanción. */
export const iconoSancion = (nivel: NivelSancion): NombreIcono =>
  nivel === 3 ? 'embargo' : 'sancion';
export const nombreApertura = (n: Apertura): string => t(`${v}.aperturas.${n}`);
/** «sanciones limitadas», «un embargo». */
export const nombreSancion = (nivel: NivelSancion): string =>
  t(`${v}.sanciones.niveles.${nivel}.frase`);
/** «alimentos, industria y normas». */
export const enumerar = (lista: readonly string[]): string =>
  new Intl.ListFormat('es', { type: 'conjunction' }).format(lista);
/** «Alimentos: en parte. Industria: del todo.» */
export const describirCapitulos = (abre: Capitulos): string =>
  CAPITULOS.map(
    (c) => `${nombreCapitulo(c)}: ${nombreApertura(abre[c]).toLocaleLowerCase('es')}`,
  ).join(' · ');
/** «negociar un tratado de libre comercio con Corea del Sur», «imponer un embargo a Irán». */
export function describirPropuesta(que: QueSePropone): string {
  const datos = { con: nombreAduana(que.con) };
  if (que.hace !== 'sancionar') return t(`${v}.propuesta.${que.hace}`, datos);
  return que.nivel
    ? t(`${v}.propuesta.sancionar`, { ...datos, nivel: nombreSancion(que.nivel) })
    : t(`${v}.propuesta.levantar`, datos);
}

const n = `${v}.noticia`;
/** Los datos de una noticia sobre un tratado o una sanción. */
export function datosDeTratados(pais: string, h: HechoComercio): Record<string, string> {
  if (!h.tratado && !h.sancion) return {};
  const otro = h.con ? nombreAduana(h.con) : '';
  const mia = h.union ? nombreAduana(h.union) : nombrePais(pais);
  const quien = h.sancion ? nombreAduana(h.sancion.de) : mia;
  const [favor, todos] = h.votos ?? [0, 0];
  const datos = {
    pais: nombrePais(pais),
    mia,
    Mia: mayuscula(mia),
    otro,
    Otro: mayuscula(otro),
    Quien: mayuscula(quien),
    sancionado: h.sancion ? nombreAduana(h.sancion.a) : '',
    fecha: h.fecha ? formatearFechaLarga(h.fecha) : '',
    nivel: h.sancion?.nivel ? nombreSancion(h.sancion.nivel) : '',
    ronda: String(h.ronda ?? ''),
    capitulos: enumerar((h.capitulos ?? []).map((c) => nombreCapitulo(c).toLocaleLowerCase('es'))),
    pide: h.pide ? nombrePais(h.pide) : nombrePais(pais),
    favor: String(favor),
    todos: String(todos),
    gente: puntos(100 * (h.parte ?? 0)),
  };
  const que =
    h.hace && h.con
      ? describirPropuesta({
          hace: h.hace,
          con: h.con,
          nivel: h.sancion?.nivel ?? 0,
        } as QueSePropone)
      : '';
  const suma = { ...datos, que };
  return {
    tratadoMia: datos.Mia,
    tratadoCon: otro,
    tratadoOtro: datos.Otro,
    tratadoFecha: datos.fecha,
    tratadoCapitulos: datos.capitulos,
    rondaTitular: t(
      `${n}.${h.ronda ? 'ronda' : 'acepta'}.${h.capitulos?.length ? 'cierra' : 'nada'}`,
      datos,
    ),
    rondaTexto: datos.fecha ? t(`${n}.siguiente`, datos) : t(`${n}.quedan`),
    propuestaPide: t(`${n}.pide`, suma),
    propuestaVoto: t(`${n}.voto.${h.gana ? 'favor' : 'contra'}`, suma),
    propuestaVota: t(`${n}.vota.${h.gana ? 'si' : 'no'}`, suma),
    propuestaVotos: t('juego.aranceles.noticia.votos', datos),
    sancionTitular: t(`${n}.sancion.pone`, datos),
    sancionQuita: t(`${n}.sancion.quita`, datos),
    sancionTexto: h.sancion?.nivel ? t(`${n}.sancion.texto.${h.sancion.nivel}`) : '',
    sancionPorque: t(`${n}.sancion.motivo.${h.sancion?.motivo ?? 'nada'}`, datos),
    sancionCede: t(`${n}.sancion.cede.${h.motivo ?? 'aranceles'}`, datos),
    sancionParte: puntos(100 * (h.parte ?? 0)),
  };
}
export function cifrasDeTratados(
  h: HechoComercio,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  const cifras: ReturnType<typeof cifrasDeTratados> = [];
  if (h.votos) {
    cifras.push(['votosUnion', `${h.votos[0]} / ${h.votos[1]}`, h.gana ? 'bien' : 'mal']);
    cifras.push(['genteUnion', puntos(100 * (h.parte ?? 0)), h.gana ? 'bien' : 'mal']);
  } else if (h.parte) cifras.push(['sancionCorta', puntos(100 * h.parte), 'mal']);
  if (h.ronda) cifras.push(['ronda', String(h.ronda), 'neutro']);
  return cifras;
}
