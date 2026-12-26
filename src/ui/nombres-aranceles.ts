/** Los nombres de la política comercial (Fase 57): los grupos de productos, las uniones aduaneras, los cambios y sus noticias. */
import type { NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Grupo } from '../sim/aranceles';
import type { CambioArancel } from '../sim/decidir-aranceles';
import type { HechoComercio } from '../sim/decidir-comercio';
import { esUnionAduanera } from '../sim/tratados';
import { nombrePais } from './hechos-vista';

const v = 'juego.aranceles';
export const ICONO_GRUPO: Readonly<Record<Grupo, NombreIcono>> = {
  alimentos: 'alimentos',
  textil: 'camiseta',
  materias: 'viga',
  quimica: 'matraz',
  vehiculos: 'coche',
  maquinas: 'chip',
};
/** «Vehículos» y «los vehículos». */
export const nombreGrupo = (g: Grupo): string => t(`${v}.grupos.${g}.nombre`);
export const grupoEnFrase = (g: Grupo): string => t(`${v}.grupos.${g}.frase`);
/** «China», «la Unión Europea». */
export const nombreAduana = (id: string): string =>
  esUnionAduanera(id) ? t(`${v}.uniones.${id}`) : nombrePais(id);
export const mayuscula = (texto: string): string =>
  texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1);
/** «7,5 %». */
export const puntos = (n: number): string =>
  t(`${v}.puntos`, { n: n.toLocaleString('es-ES', { maximumFractionDigits: 1 }) });
const parteQueEntra = (n: number): string => puntos(100 * n);

/** «un arancel del 25 % a los vehículos», «retirar la cuota de alimentos». */
export function describirArancel(c: CambioArancel): string {
  if ('cupo' in c) {
    const datos = { grupo: grupoEnFrase(c.cupo), ahora: parteQueEntra(c.parte) };
    return t(`${v}.cambio.${c.parte < 1 ? 'cupo' : 'cupoFuera'}`, datos);
  }
  const grupo = 'contra' in c ? c.grupo : c.general;
  const datos = {
    grupo: grupoEnFrase(grupo),
    ahora: puntos(c.valor),
    con: 'contra' in c ? nombreAduana(c.contra) : '',
  };
  if ('general' in c) return t(`${v}.cambio.general`, datos);
  return t(`${v}.cambio.${c.valor > 0 ? 'contra' : 'contraFuera'}`, datos);
}
/** El cambio que cuenta una noticia. */
function cambioDe(h: HechoComercio): CambioArancel | null {
  const { grupo, ahora } = h;
  if (!grupo || ahora === undefined) return null;
  if (h.medida === 'cupo') return { cupo: grupo, parte: ahora };
  if (h.medida === 'contra') return { contra: h.con ?? '', grupo, valor: ahora };
  return { general: grupo, valor: ahora };
}

const n = `${v}.noticia`;
/** Los datos de una noticia sobre aranceles. */
export function datosDeAranceles(pais: string, h: HechoComercio): Record<string, string> {
  if (!h.grupo) return {};
  const yo = nombrePais(pais);
  const otro = h.con ? nombreAduana(h.con) : '';
  const c = cambioDe(h);
  const mia = h.union ? nombreAduana(h.union) : yo;
  const sube = (h.ahora ?? 0) > (h.antes ?? 0) !== (h.medida === 'cupo');
  const denuncia = h.denuncia === h.con ? 'recibida' : 'propia';
  // (Se da la razón a quien denuncia o a quien puso la barrera.)
  const razon = (h.denuncia === h.con) === Boolean(h.gana) ? otro : yo;
  const [favor, todos] = h.votos ?? [0, 0];
  const datos = {
    pais: yo,
    paisCon: mayuscula(otro),
    otro,
    mia,
    grupo: grupoEnFrase(h.grupo),
    antes: puntos(h.antes ?? 0),
    ahora: puntos(h.ahora ?? 0),
    cambio: c ? describirArancel(c) : '',
    razon: mayuscula(razon),
    fecha: h.fecha ? formatearFechaLarga(h.fecha) : '',
    favor: String(favor),
    todos: String(todos),
    gente: parteQueEntra(h.parte ?? 0),
    medida: h.medida ? t(`${n}.medida.${h.medida}`, { grupo: grupoEnFrase(h.grupo) }) : '',
  };
  const general = h.medida === 'general';
  const quien = h.pide ? nombrePais(h.pide) : yo;
  return {
    grupoArancel: datos.grupo,
    arancelCambio: general
      ? t(`${n}.general.${sube ? 'sube' : 'baja'}`, datos)
      : h.medida === 'cupo'
        ? t(`${n}.cupo.${(h.ahora ?? 1) < 1 ? 'pone' : 'quita'}`, {
            ...datos,
            ahora: parteQueEntra(h.ahora ?? 1),
          })
        : t(`${n}.contra.${h.ahora ? 'pone' : 'quita'}`, datos),
    arancelCambioTexto: t(`${n}.cambioTexto.${sube ? 'sube' : 'baja'}`),
    arancelRecibe: t(`${n}.recibe.${general ? 'general' : 'contra'}`, datos),
    arancelFuera: t(`${n}.fuera`, datos),
    primaTitular: t(`${n}.prima.${h.ahora ? 'pone' : 'quita'}`, {
      ...datos,
      ahora: parteQueEntra(h.ahora ?? 0),
    }),
    unionPide: t(`${n}.pide`, {
      ...datos,
      pais: quien,
      union: h.union ? nombreAduana(h.union) : '',
    }),
    unionFecha: datos.fecha,
    unionVoto: t(`${n}.voto.${h.gana ? 'favor' : 'contra'}`, datos),
    unionVota: t(`${n}.vota.${h.gana ? 'si' : 'no'}`, { ...datos, mia: mayuscula(mia) }),
    unionVotos: t(`${n}.votos`, datos),
    omcDenuncia: t(`${n}.denuncia.${denuncia}`, datos),
    omcMotivo: t(`${n}.motivo`, datos),
    omcFallo: t(`${n}.fallo`, datos),
    omcFalloTexto: t(
      `${n}.falloTexto.${denuncia}.${h.gana ? (h.fecha ? 'plazo' : 'gana') : 'pierde'}`,
      datos,
    ),
    omcCumple: t(`${n}.cumple.${denuncia}.${h.gana ? 'si' : 'no'}`, datos),
    omcCumpleTexto: t(`${n}.cumpleTexto.${denuncia}.${h.gana ? 'si' : 'no'}`, datos),
  };
}
export function cifrasDeAranceles(
  h: HechoComercio,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h.grupo) return [];
  const cifras: ReturnType<typeof cifrasDeAranceles> = [];
  if (h.votos) {
    cifras.push(['votosUnion', `${h.votos[0]} / ${h.votos[1]}`, h.gana ? 'bien' : 'mal']);
    cifras.push(['genteUnion', parteQueEntra(h.parte ?? 0), h.gana ? 'bien' : 'mal']);
  } else if (h.medida && h.ahora !== undefined && !h.pide) {
    const [antes, ahora] =
      h.medida === 'cupo'
        ? [parteQueEntra(h.antes ?? 1), parteQueEntra(h.ahora)]
        : [puntos(h.antes ?? 0), puntos(h.ahora)];
    cifras.push([
      h.medida === 'cupo' ? 'cuotaCambia' : 'arancelCambia',
      h.antes === undefined ? ahora : `${antes} → ${ahora}`,
      'neutro',
    ]);
  }
  if (h.ventas) cifras.push(['primaCuesta', dolares(h.ventas), 'mal']);
  if (h.parte && !h.votos) cifras.push(['comercioParte', parteQueEntra(h.parte), 'neutro']);
  return cifras;
}
