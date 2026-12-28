/** Cómo se cuenta lo que se propone y se vota en las organizaciones internacionales (Fase 61): nombres, noticias y agenda. */
import type { NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoOrg } from '../sim/decidir-propuestas';
import type { EleccionOrg, HechoEleccion } from '../sim/elecciones-organizaciones';
import type { Requisito } from '../sim/miembros-organizaciones';
import type { HechoFondos } from '../sim/fondos-union';
import { FICHAS_ORG, orgsDe, type Org, type TipoPropuesta } from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import type { MotivoGrave, QueSePide } from '../sim/votos-organizaciones';
import { nombrePais } from './hechos-vista';

const v = 'juego.organizaciones';
const n = `${v}.noticia`;
export const ICONO_PROPUESTA: Record<TipoPropuesta, NombreIcono> = {
  condena: 'megafono',
  sancion: 'sancion',
  levanta: 'hecho',
  mision: 'casco',
  ayuda: 'ayuda-exterior',
  petroleo: 'barril',
  acuerdo: 'pacto',
  entra: 'apreton',
  suspende: 'pausa',
  readmite: 'hecho',
  expulsa: 'salir',
};
let mirada: { partida: string; org?: Org } = { partida: '' };
/** Deja a la vista una organización (desde la lista, una noticia o la ficha de un país). */
export function mirarOrg(partida: Partida, org: Org): void {
  mirada = { partida: partida.id, org };
}
export const laMirada = (partida: Partida): Org =>
  (mirada.partida === partida.id ? mirada.org : undefined) ??
  orgsDe(partida, partida.jugador.paisId)[0] ??
  'onu';

export const siglasDe = (org: Org): string => t(`${v}.orgs.${org}.siglas`);
/** «la OTAN», para meterlo en una frase. */
export const laOrg = (org: Org): string => t(`${v}.orgs.${org}.la`);
export const enMayuscula = (texto: string): string =>
  texto.charAt(0).toLocaleUpperCase('es') + texto.slice(1);
/** «poner sanciones limitadas a Irán», «sacar menos petróleo». */
export function propuestaEnFrase({ tipo, a, nivel, acuerdo }: QueSePide): string {
  const cual =
    tipo === 'petroleo' || tipo === 'sancion' || tipo === 'ayuda' || tipo === 'mision'
      ? `.${(nivel ?? 1) < 0 ? 'menos' : (nivel ?? 1)}`
      : tipo === 'acuerdo'
        ? `.${acuerdo!}`
        : '';
  return t(`${v}.tipos.${tipo}.frase${cual}`, { pais: a ? nombrePais(a) : '' });
}
/** «Poner sanciones limitadas a Irán». */
export const nombrePropuesta = (q: QueSePide): string => enMayuscula(propuestaEnFrase(q));
/** «Estar en Europa», «Volver a tener relaciones con Serbia». */
export function nombreRequisito({ que, lugar, con }: Requisito): string {
  const r = `${v}.pertenencia.requisitos`;
  if (que === 'lugar') return t(`${r}.lugares.${lugar!}`);
  return que === 'paz' && con ? t(`${r}.pazCon`, { pais: nombrePais(con) }) : t(`${r}.${que}`);
}
/** «Consejo de Seguridad: África», «Quién dirigirá la organización». */
export const nombreEleccion = ({ que, grupo }: Pick<EleccionOrg, 'que' | 'grupo'>): string =>
  que === 'consejo'
    ? t(`${v}.cargos.consejo`, { grupo: t(`${v}.cargos.grupos.${grupo!}`) })
    : t(`${v}.cargos.deDirigir`);
export const nombreMotivoGrave = (motivo: MotivoGrave): string => t(`${v}.graves.${motivo}`);
const lista = (ids: readonly string[]): string =>
  new Intl.ListFormat('es').format(ids.map((id) => nombrePais(id)));

/** Lo que se cuenta de los fondos de la Unión Europea. */
function deLosFondos({ paso, dinero = 0, hasta, que }: HechoFondos): Record<string, string> {
  const datos = {
    dinero: paso === 'reparto' ? dineroConSigno(dinero) : dolares(dinero),
    fecha: hasta ? formatearFechaLarga(hasta) : '',
  };
  return {
    orgTitular: t(`${n}.fondos.${paso}.${que ?? 'titular'}`, datos),
    orgTexto: t(`${n}.fondos.${paso}.texto`, datos),
  };
}

/** Los datos de una noticia de una organización. */
export function datosDeOrganizaciones({
  tipo,
  pais,
  diplomacia,
}: Pick<Acontecimiento, 'tipo' | 'pais' | 'diplomacia'>): Record<string, string> {
  if (diplomacia?.miembro) {
    const { org, paso, fecha } = diplomacia.miembro;
    const datos = {
      ...{ pais: nombrePais(pais), org: laOrg(org) },
      fecha: fecha ? formatearFechaLarga(fecha) : '',
    };
    return {
      orgTitular: t(`${n}.miembro.${paso}.titular`, datos),
      orgTexto: t(`${n}.miembro.${paso}.texto`, datos),
    };
  }
  if (diplomacia?.fondos) return deLosFondos(diplomacia.fondos);
  if (diplomacia?.gasto) {
    const { paso, hasta, exceso = 0, dinero = 0 } = diplomacia.gasto;
    const datos = {
      ...{ pais: nombrePais(pais), dinero: dolares(dinero) },
      exceso: `${Math.round(100 * exceso)} %`,
      fecha: hasta ? formatearFechaLarga(hasta) : '',
    };
    return {
      orgTitular: t(`${n}.gasto.${paso}.titular`, datos),
      orgTexto: t(`${n}.gasto.${paso}.texto`, datos),
    };
  }
  if (diplomacia?.defensa) {
    const { paso, org, gasta, pide, hasta } = diplomacia.defensa;
    const datos = {
      ...{ org: laOrg(org), gasta: dolares(gasta), pide: dolares(pide) },
      fecha: hasta ? formatearFechaLarga(hasta) : '',
    };
    return {
      orgTitular: t(`${n}.defensa.${paso}.titular`, datos),
      orgTexto: t(`${n}.defensa.${paso}.texto`, datos),
    };
  }
  if (diplomacia?.credito) {
    const { paso, para, importe } = diplomacia.credito;
    const datos = {
      ...{ pais: nombrePais(pais), dinero: dolares(importe) },
      ...{ banco: laOrg('bancoMundial'), Banco: enMayuscula(laOrg('bancoMundial')) },
      para: t(`${v}.obligaciones.credito.para.${para}.para`),
    };
    return {
      orgTitular: t(`${n}.credito.${paso}.titular`, datos),
      orgTexto: t(`${n}.credito.${paso}.texto`, datos),
    };
  }
  if (diplomacia?.eleccion) return deLaEleccion(diplomacia.eleccion, pais);
  const h = diplomacia?.organizacion;
  if (!h) return {};
  const datos = {
    ...{ org: laOrg(h.org), Org: enMayuscula(laOrg(h.org)), siglas: siglasDe(h.org) },
    ...{ de: nombrePais(h.de), a: h.a ? nombrePais(h.a) : '', que: propuestaEnFrase(h) },
    fecha: h.fecha ? formatearFechaLarga(h.fecha) : '',
  };
  switch (tipo) {
    case 'propuestaOrg':
      return {
        // (Quien pide entrar, o volver a votar, habla de sí mismo.)
        orgTitular: t(
          `${n}.propone.${h.a === h.de && /^(entra|readmite)$/.test(h.tipo) ? `${h.tipo}.` : ''}${h.de === pais ? 'propia' : 'titular'}`,
          datos,
        ),
        orgTexto: juntar(
          t(`${n}.propone.texto`, datos),
          h.a === pais && t(`${n}.propone.suyo`),
          h.favor && t(`${n}.propone.favor`, datos),
        ),
      };
    case 'votacionOrg':
      return deLaVotacion(h, pais, datos);
    case 'misionPaz':
      return {
        orgTitular: t(`${n}.mision.${h.bajas ? 'bajas' : 'acaba'}.titular`, datos),
        orgTexto: t(`${n}.mision.${h.bajas ? 'bajas' : 'acaba'}.texto`, {
          ...datos,
          n: String(h.bajas ?? 0),
        }),
      };
    case 'cedeOrg':
      return {
        orgTitular: t(`${n}.cede.titular`, { ...datos, pais: nombrePais(pais) }),
        orgTexto: t(`${n}.cede.${h.motivo ?? 'represion'}`),
      };
    default:
      return {};
  }
}
const juntar = (...partes: (string | false | undefined)[]): string =>
  partes.filter(Boolean).join(' ');
function deLaEleccion(h: HechoEleccion, pais: string): Record<string, string> {
  const e = `${n}.eleccion.${h.que}`;
  const datos = {
    ...{ org: laOrg(h.org), quienes: lista(h.quienes) },
    grupo: h.grupo ? t(`${v}.cargos.grupos.${h.grupo}`) : '',
    fecha: h.fecha ? formatearFechaLarga(h.fecha) : '',
  };
  if (h.paso === 'abre')
    return { orgTitular: t(`${e}.abre.titular`, datos), orgTexto: t(`${e}.abre.texto`, datos) };
  const como = h.quienes.includes(pais)
    ? 'gana'
    : h.mios !== undefined
      ? 'pierde'
      : h.quienes.length > 1
        ? 'acabaVarios'
        : 'acaba';
  // (Donde cada voto cuenta según la economía, son una parte del total.)
  const porPeso = Object.values(FICHAS_ORG[h.org].propone).includes('peso');
  const cuantos = (x: number): string => (porPeso ? `${x} %` : String(x));
  const votos = h.quienes.map((id, i) => `${nombrePais(id)}, ${cuantos(h.votos?.[i] ?? 0)}`);
  return {
    orgTitular: t(`${e}.${como}`, datos),
    orgTexto: juntar(
      t(`${n}.eleccion.votos`, { votos: votos.join('; ') }),
      como === 'pierde' && t(`${n}.eleccion.mios`, { n: cuantos(h.mios!) }),
      como === 'gana' && h.que === 'consejo' && t(`${n}.eleccion.desde`),
    ),
  };
}
function deLaVotacion(
  h: HechoOrg,
  pais: string,
  datos: Record<string, string>,
): Record<string, string> {
  const veta = h.veta?.length ? lista(h.veta) : '';
  // (La propuesta podía tener votos de sobra y caer por un veto.)
  const como = h.sale ? 'sale' : veta && (h.si ?? 0) > (h.no ?? 0) ? 'veto' : 'no';
  return {
    orgTitular: t(`${n}.vota.${como}${como === 'veto' && h.veta!.length > 1 ? 'Varios' : ''}`, {
      ...datos,
      veta,
    }),
    orgTexto: juntar(
      t(`${n}.vota.recuento`, {
        ...{ si: String(h.si ?? 0), no: String(h.no ?? 0), abs: String(h.abs ?? 0) },
      }),
      h.mio && h.de !== pais && t(`${n}.vota.mio.${h.mio}`),
      h.sale && t(`${v}.tipos.${h.tipo}.pasa${deQue(h)}`, datos),
      Boolean(h.dinero) && t(`${n}.vota.dinero`, { ...datos, dinero: dolares(h.dinero ?? 0) }),
    ),
  };
}
/** La parte de los textos que depende del nivel o del acuerdo. */
export const deQue = ({ tipo, nivel, acuerdo }: QueSePide): string =>
  tipo === 'sancion'
    ? `.${nivel ?? 1}`
    : tipo === 'petroleo'
      ? `.${(nivel ?? 0) < 0 ? 'menos' : (nivel ?? 0)}`
      : tipo === 'acuerdo'
        ? `.${acuerdo!}`
        : '';
