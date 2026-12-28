/** Lo que se ve en el calendario de la agenda (tareas f34-a1 a f34-a3): cada cita y cada fecha, con su icono. */
import type { NombreIcono } from '../av/iconos';
import { diasEntre } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { finDe, type Cita } from '../sim/citas';
import config from '../sim/config/reuniones.json';
import { sumarDias } from '../sim/efectos';
import {
  fechasPasadas,
  fechasSenaladas,
  type ClaseFecha,
  type FechaSenalada,
} from '../sim/fechas-senaladas';
import type { Firma } from '../sim/firmas';
import { nombreDeHuelga } from './nombres-huelgas';
import type { Partida } from '../sim/partida';
import type { IdPersonaje } from '../sim/personajes';
import type { Ministerio } from '../sim/presupuesto';
import { aduanaDe } from '../sim/tratados';
import { describirCambio, ES_DE_IMPUESTOS } from './cambios-presupuesto';
import type { MarcaDia } from './componentes/calendario';
import { propio } from './consejo-vista';
import { mirarRelacion } from './diplomacia-vista';
import { nombreDeLaAccion, nombrePais, titularDe } from './hechos-vista';
import { describirArancel, nombreAduana } from './nombres-aranceles';
import { describirPropuesta } from './nombres-tratados';
import { elBancoInicial } from './nombres-banco';
import { mirarGrupo } from './grupos-vista';
import { nombreSuceso } from './nombres-aduanas';
import { nombreOperacion } from './nombres-secretos';
import { bienEnFrase } from './nombres-bienes';
import { encargoEnFrase } from './nombres-encargos';
import { nombrePacto, temaDeCumbre } from './nombres-diplomacia';
import { mirarEleccion } from './cargos-vista';
import { laOrg, mirarOrg, nombreEleccion, propuestaEnFrase } from './nombres-organizaciones';
import { nombreEmpresa } from './nombres-empresas';
import { nombreMinisterio } from './nombres-gobierno';
import { losDelGrupo, nombreTema } from './nombres-grupos';
import { deQueSeHabla } from './nombres-opinion';
import { mirarPreocupacion } from './opinion-vista';
import { claseDelId, conQuien, nombrePeticion, textoPromesa } from './nombres-reunion';
import { elementoDeMinisterio } from './secciones';
import { nombreDelTramite } from './tramites-vista';
import { mirarPropuesta } from './votaciones-vista';

const a = 'juego.reuniones.agenda';

export interface Entrada {
  id: string;
  desde: string;
  dias: number;
  icono: NombreIcono;
  /** «Reunión con los sindicatos» y, para el calendario, «Sindicatos». */
  texto: string;
  corto: string;
  tono: NonNullable<MarcaDia['tono']>;
  cita?: Cita;
  /** La firma que se puede anular. */
  firma?: Firma;
  /** Dónde se ve (o se decide) todo lo de esa fecha: «parlamento/hemiciclo». */
  ir?: string;
  /** Lo que se deja a la vista antes de ir. */
  mira?: (partida: Partida) => void;
  /** Lo que pasó, para abrirlo. */
  hecho?: Acontecimiento;
}

/** «Sindicatos», «Francia», «Sanidad». */
export function nombreCorto(id: IdPersonaje): string {
  const { clase, de } = claseDelId(id);
  if (clase === 'ministro') return nombreMinisterio(de as Ministerio);
  return clase === 'lider' ? nombrePais(de!) : t(`${a}.quien.${clase}`);
}
const con = (id: IdPersonaje): string => conQuien(id, nombrePais);

const deLaCita = (cita: Cita): Entrada => ({
  id: cita.id,
  desde: cita.desde,
  dias: cita.dias,
  icono: 'mesa-redonda',
  texto: t(`${a}.reunionCon`, { con: con(cita.con) }),
  corto: nombreCorto(cita.con),
  tono: cita.hecha ? 'pasada' : 'cita',
  cita,
});

const ICONOS: Record<ClaseFecha, NombreIcono> = {
  union: 'urna',
  omc: 'ley',
  propuesta: 'urna',
  votacionOrg: 'urna',
  reunionOrg: 'organizaciones',
  eleccionOrg: 'urna',
  miembroOrg: 'apreton',
  gastoUnion: 'presupuesto',
  promesaDefensa: 'ejercito',
  malUsoUnion: 'ayuda-exterior',
  tratado: 'tratado',
  votacion: 'urna',
  tribunales: 'ley',
  huelga: 'megafono',
  empresa: 'persiana',
  proyecto: 'fabrica-fuera',
  operacion: 'fusion',
  mision: 'maletin',
  visita: 'visita-oficial',
  cumbre: 'cumbre',
  invitacion: 'reloj-arena',
  pacto: 'pacto',
  mediacion: 'mediacion',
  reunionGrupo: 'mesa-redonda',
  pactoGrupo: 'reloj-arena',
  discurso: 'discurso',
  contrato: 'contrato',
  finContrato: 'contrato',
  concurso: 'concurso',
  encargo: 'grua',
  escandaloMarca: 'advertencia',
  cadena: 'tienda',
  secreta: 'espia',
  caso: 'advertencia',
  ajena: 'espia',
  aduana: 'aduana',
  problemaObra: 'advertencia',
  finObra: 'grua',
  oferta: 'reloj-arena',
  firma: 'contrato',
  tipos: 'banco',
  gobernador: 'banco',
  cambios: 'presupuesto',
  deuda: 'deuda',
  promesa: 'reloj-arena',
  finAcuerdo: 'contrato',
  peticion: 'reloj-arena',
  respuesta: 'reloj-arena',
  finAccion: 'ministros',
};
/** Las que son un plazo que se acaba. */
const PLAZOS: ReadonlySet<ClaseFecha> = new Set([
  'empresa',
  'operacion',
  'oferta',
  'problemaObra',
  'escandaloMarca',
  'cadena',
  'malUsoUnion',
  'caso',
  'ajena',
  'aduana',
  'promesa',
  'peticion',
  'invitacion',
  'pactoGrupo',
  'respuesta',
]);

/** Lo que cambia de una clase a otra: cómo se dice y a dónde lleva. */
/** Dónde se contesta a cada cosa que piden. */
const PESTANA_INVITA = {
  visita: 'diplomacia/acciones',
  cumbre: 'diplomacia/cumbres',
  pacto: 'pactos/pactos',
  apoyo: 'pactos/pactos',
  extradita: 'pactos/pactos',
} as const;
function detalleDe(partida: Partida, x: FechaSenalada): Pick<Entrada, 'texto'> & Partial<Entrada> {
  const texto = (datos: Record<string, string | number> = {}, clase: string = x.clase): string =>
    t(`${a}.fechas.${clase}`, datos);
  switch (x.clase) {
    case 'votacion':
      return { texto: texto({ ley: nombreDelTramite(x.tramite) }), ir: 'parlamento/hemiciclo' };
    case 'tribunales':
      return { texto: texto({ ley: nombreDelTramite(x.tramite) }), ir: 'consejo/orden' };
    case 'huelga':
      return {
        texto: texto({ huelga: nombreDeHuelga(x.huelga.alcance) }),
        ir: 'trabajo/huelgas',
      };
    case 'empresa':
      return { texto: texto({ empresa: nombreEmpresa(x.empresa) }), ir: 'sectores/empresas' };
    case 'proyecto':
      return { texto: texto({ empresa: nombreEmpresa(x.proyecto) }), ir: 'sectores/inversion' };
    case 'operacion':
      return { texto: texto({ empresa: nombreEmpresa(x.empresa) }), ir: 'sectores/inversion' };
    case 'mision':
      return {
        texto: texto({ pais: nombrePais(x.mision.con) }),
        ir: 'politicaComercial/mercados',
      };
    case 'visita':
      return {
        texto: texto({ pais: nombrePais(x.visita.con) }, `visita_${x.visita.sentido}`),
        dias: x.visita.dias,
        tono: 'cita',
        ir: 'diplomacia/acciones',
        mira: (partida) => mirarRelacion(partida, x.visita.con),
      };
    case 'reunionGrupo':
      return {
        texto: texto({ con: losDelGrupo(x.reunion.con) }),
        tono: 'cita',
        ir: 'sociedad/gestos',
        mira: (partida) => mirarGrupo(partida, x.reunion.con),
      };
    case 'discurso':
      return {
        texto: texto({ tema: deQueSeHabla(x.discurso.sobre) }),
        tono: 'cita',
        ir: 'sociedad/hablar',
        mira: (partida) => mirarPreocupacion(partida, x.discurso.sobre),
      };
    case 'pactoGrupo':
      return {
        texto: texto({ con: losDelGrupo(x.pacto.con), tema: nombreTema(x.pacto.tema) }),
        ir: 'sociedad/gestos',
        mira: (partida) => mirarGrupo(partida, x.pacto.con),
      };
    case 'cumbre':
      return {
        texto: texto({ pais: nombrePais(x.cumbre.sede), tema: temaDeCumbre(x.cumbre.tema) }),
        dias: x.cumbre.dias,
        tono: 'cita',
        ir: 'diplomacia/cumbres',
      };
    case 'invitacion':
      return {
        texto: texto({ pais: nombrePais(x.invitacion.de) }),
        ir: PESTANA_INVITA[x.invitacion.clase],
        mira: (partida) => mirarRelacion(partida, x.invitacion.de),
      };
    case 'mediacion': {
      const [uno, otro] = x.mediacion.entre;
      return {
        texto: texto({ a: nombrePais(uno), b: nombrePais(otro) }),
        ...{ tono: 'cita' as const, ir: 'pactos/conflictos' },
      };
    }
    case 'pacto': {
      const { con, tipo } = x.trato;
      return {
        texto: texto({ pais: nombrePais(con), pacto: nombrePacto(tipo) }, `pacto_${x.que}`),
        ...(x.que === 'contesta' ? {} : { tono: 'cita' as const }),
        ir: 'pactos/pactos',
        mira: (partida) => mirarRelacion(partida, con),
      };
    }
    case 'contrato':
    case 'finContrato': {
      const { vende, compra, bien } = x.contrato;
      const pais = nombrePais(vende === x.pais ? compra : vende);
      return { texto: texto({ pais, bien: bienEnFrase(bien) }), ir: 'comercio/contratos' };
    }
    case 'oferta': {
      const { con: quien, bien, concurso } = x.oferta;
      return {
        texto: texto(
          { pais: nombrePais(quien), bien: bienEnFrase(bien) },
          concurso ? 'ofertaConcurso' : undefined,
        ),
        ir: 'comercio/contratos',
      };
    }
    case 'concurso': {
      const { concurso } = x;
      const { bien } = concurso;
      const ajeno = 'con' in concurso;
      return {
        texto: texto(
          { bien: bienEnFrase(bien), ...(ajeno ? { pais: nombrePais(concurso.con) } : {}) },
          ajeno ? 'concursoAjeno' : 'concurso',
        ),
        ir: 'comercio/contratos',
      };
    }
    case 'cadena':
      return { texto: texto({ pais: nombrePais(x.cadena.de) }), ir: 'tiendas/tiendas' };
    case 'ajena':
      return { texto: texto({ pais: nombrePais(x.ajena.de) }), ir: 'secretos/contra' };
    case 'secreta':
    case 'caso': {
      const { tipo } = x.clase === 'caso' ? x.caso : x.secreta;
      return { texto: texto({ que: nombreOperacion(tipo) }), ir: 'secretos/marcha' };
    }
    case 'aduana':
      return { texto: texto({ que: nombreSuceso(x.suceso) }), ir: 'rutas/aduanas' };
    case 'escandaloMarca':
      return { texto: texto({ bien: bienEnFrase(x.bien) }), ir: 'politicaComercial/marcas' };
    case 'encargo':
      return {
        texto: texto({
          pais: nombrePais(x.encargo.de),
          encargo: encargoEnFrase(x.encargo.tipo),
        }),
        ir: 'comercio/encargos',
      };
    case 'problemaObra':
    case 'finObra':
      return {
        texto: texto({ pais: nombrePais(x.obra.de), encargo: encargoEnFrase(x.obra.tipo) }),
        ir: 'comercio/encargos',
      };
    case 'union':
      return {
        texto: texto({
          union: nombreAduana(x.votacion.union),
          cambio: describirArancel(x.votacion.cambio),
        }),
        ir: 'politicaComercial/politica',
      };
    case 'propuesta':
      return {
        texto: texto(
          { union: nombreAduana(x.propuesta.union), cambio: describirPropuesta(x.propuesta.que) },
          'union',
        ),
        ir: 'politicaComercial/tratados',
      };
    case 'tratado': {
      const { entre, espera, hasta } = x.negociacion;
      const clase = espera ? 'tratadoResponder' : hasta ? 'tratadoFirmar' : 'tratado';
      return {
        texto: texto({ con: nombreAduana(entre[1]) }, clase),
        ir: 'politicaComercial/tratados',
        ...(espera || hasta ? { tono: 'plazo' as const } : {}),
      };
    }
    case 'votacionOrg':
      return {
        texto: texto({ org: laOrg(x.propuesta.org), que: propuestaEnFrase(x.propuesta) }),
        ir: 'organizaciones/votaciones',
        tono: 'cita',
        mira: (partida) => mirarPropuesta(partida, x.propuesta.id),
      };
    case 'eleccionOrg':
      return {
        texto: texto({ org: laOrg(x.eleccion.org), que: nombreEleccion(x.eleccion) }),
        ir: 'organizaciones/cargos',
        tono: 'cita',
        mira: (partida) => mirarEleccion(partida, x.eleccion.org, x.eleccion.id),
      };
    case 'miembroOrg':
      return {
        texto: texto(
          { org: laOrg(x.org) },
          x.que === 'entra' ? 'miembroOrgEntra' : 'miembroOrgSale',
        ),
        ir: 'organizaciones/entrar',
        tono: 'cita',
        mira: (partida) => mirarOrg(partida, x.org),
      };
    case 'gastoUnion':
    case 'malUsoUnion':
      return {
        texto: texto('dinero' in x ? { dinero: dolares(x.dinero) } : {}),
        ir: 'organizaciones/obligaciones',
        tono: 'cita',
        mira: (partida) => mirarOrg(partida, 'ue'),
      };
    case 'promesaDefensa':
      return {
        texto: texto({ org: laOrg(x.org) }),
        ir: 'organizaciones/obligaciones',
        tono: 'cita',
        mira: (partida) => mirarOrg(partida, x.org),
      };
    case 'reunionOrg':
      return {
        texto: texto({ org: laOrg(x.org) }),
        ir: 'organizaciones/resumen',
        mira: (partida) => mirarOrg(partida, x.org),
      };
    case 'omc': {
      const { queja } = x;
      const suya =
        aduanaDe(partida, queja.contra) === queja.contra
          ? queja.contra
          : aduanaDe(partida, queja.contra);
      return {
        texto: texto(
          { contra: nombreAduana(suya), de: nombreAduana(queja.de) },
          queja.hasta ? 'omcPlazo' : 'omc',
        ),
        ir: 'politicaComercial/politica',
      };
    }
    case 'firma':
      return {
        texto: texto({
          con: con(x.firma.con),
          peticion: nombrePeticion(x.firma.propuesta.pide!).toLowerCase(),
        }),
        firma: x.firma,
      };
    case 'tipos':
    case 'gobernador':
      return { texto: texto({ banco: elBancoInicial(x.banco) }), ir: 'economia/banco' };
    case 'cambios': {
      const { cambios } = x;
      const deImpuestos = cambios.every(({ tipo }) => ES_DE_IMPUESTOS.has(tipo));
      return {
        texto:
          cambios.length === 1
            ? texto({ cambio: describirCambio(cambios[0]!) })
            : texto({ n: cambios.length }, deImpuestos ? 'cambiosImpuestos' : 'cambiosPresupuesto'),
        ...(deImpuestos ? { icono: 'impuestos' } : {}),
        ir: deImpuestos ? 'impuestos' : 'presupuesto',
      };
    }
    case 'deuda':
      return {
        texto: texto({ dinero: dolares(x.importe) }),
        ir: `${elementoDeMinisterio('economia')}/deuda`,
      };
    case 'promesa':
      return {
        texto: texto({ con: con(x.promesa.con), promesa: textoPromesa(x.promesa) }),
        ir: 'reuniones/compromisos',
      };
    case 'finAcuerdo': {
      const { pide, con: quien } = x.acuerdo;
      const malo = pide === 'represalia' || pide === 'amenaza';
      return {
        texto: malo
          ? texto({ con: con(quien) }, `fin${pide === 'amenaza' ? 'Amenaza' : 'Represalia'}`)
          : texto({ con: con(quien), peticion: nombrePeticion(pide) }),
        ir: 'reuniones/compromisos',
      };
    }
    case 'peticion':
      return { texto: texto({ con: con(x.con) }) };
    case 'respuesta':
      return { texto: texto({ hecho: titularDe(x.hecho) }), hecho: x.hecho };
    case 'finAccion':
      return { texto: texto({ accion: nombreDeLaAccion(x.accion) }) };
  }
}

const deLaFecha = (partida: Partida, x: FechaSenalada): Entrada => ({
  id: `fecha-${x.id}`,
  desde: x.dia,
  dias: 1,
  icono: ICONOS[x.clase],
  corto: t(`${a}.cortas.${x.clase}`),
  tono: PLAZOS.has(x.clase) ? 'plazo' : 'fecha',
  ...detalleDe(partida, x),
});

/** Una votación o una firma de hace poco. */
const deLoPasado = (hecho: Acontecimiento): Entrada => ({
  id: `hecho-${hecho.id}`,
  desde: hecho.fecha,
  dias: 1,
  icono: hecho.votacion ? 'urna' : 'contrato',
  texto: titularDe(hecho),
  corto: t(`${a}.cortas.${hecho.votacion ? 'votacion' : 'firma'}`),
  tono: 'pasada',
  hecho,
});

/** Todo lo que hay en la agenda, por orden. */
export const entradasDe = (partida: Partida): Entrada[] =>
  [
    ...(propio(partida)?.reuniones?.citas ?? []).map(deLaCita),
    ...fechasSenaladas(partida).map((x) => deLaFecha(partida, x)),
    ...fechasPasadas(partida, config.agenda.recuerda).map(deLoPasado),
  ].sort((x, y) => x.desde.localeCompare(y.desde));

export const enElDia = (entradas: readonly Entrada[], fecha: string): Entrada[] =>
  entradas.filter((x) => x.desde <= fecha && fecha < finDe(x));

/** Las que quedan: hoy no, desde mañana. */
export const proximasDe = (partida: Partida, cuantas: number): Entrada[] =>
  entradasDe(partida)
    .filter(({ desde }) => desde > partida.fecha)
    .slice(0, cuantas);

/** Las marcas de un día para el calendario. */
export const marcasDe = (entradas: readonly Entrada[], fecha: string): MarcaDia[] =>
  enElDia(entradas, fecha).map(({ icono, texto, corto, tono, desde, dias }) => ({
    icono,
    texto,
    corto,
    tono,
    ...(dias > 1
      ? {
          tramo:
            fecha === desde ? 'inicio' : fecha === sumarDias(desde, dias - 1) ? 'fin' : 'medio',
          quedan: diasEntre(fecha, sumarDias(desde, dias)),
        }
      : {}),
  }));
