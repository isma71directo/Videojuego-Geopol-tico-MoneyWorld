/**
 * Las fechas señaladas del país del jugador (tareas f34-a2 y f34-a3): lo que ya se sabe que va a pasar un
 * día concreto. Se calculan con lo que hay en la partida, sin guardar nada: la agenda solo las enseña.
 *
 * Motor puro, sin interfaz.
 */
import pactos from './config/pactos-paises.json';
import type { TipoAccion } from './acciones-datos';
import type { Acontecimiento } from './acontecimientos';
import type { Acuerdo } from './acuerdos';
import { solicitudDe } from './agenda-reuniones';
import { leToca } from './decidir-propuestas';
import { sumarMeses } from './efectos';
import { grupoOnuDe, type EleccionOrg } from './elecciones-organizaciones';
import { cuandoEntra, cuandoSale } from './miembros-organizaciones';
import { esMiembro, ORGS, orgsDe, proximaReunionDe, type Org } from './organizaciones';
import type { PropuestaOrg } from './votos-organizaciones';
import type { Empresa } from './empresas';
import type { Mision } from './comercio';
import {
  contratosDelPais,
  type Concurso,
  type ConcursoAjeno,
  type Contrato,
  type OfertaDeContrato,
} from './contratos';
import type { Queja, Votacion } from './decidir-aranceles';
import type { Encargo, ObraFuera } from './encargos';
import type { BienDeSector } from './bienes';
import type { SucesoAduana } from './aduanas';
import type { Marca } from './marcas';
import type { Cadena } from './tiendas';
import type { Propuesta } from './decidir-tratados';
import type { Negociacion } from './negociar-tratados';
import type { RedAjena } from './contraespionaje';
import type { CasoSecreto, OperacionSecreta } from './operaciones-secretas';
import { aduanaDe } from './tratados';
import type { Operacion, Proyecto } from './inversores';
import type { Firma } from './firmas';
import type { PactoGrupo, ReunionGrupo } from './grupos';
import type { DiscursoPendiente } from './opinion';
import type { TratoPacto } from './pactos-paises';
import type { Cumbre, Invitacion, Mediacion, Visita } from './viajes';
import type { Huelga } from './huelgas';
import { tratadoEnTramite, type Tramite } from './medidas';
import type { Partida } from './partida';
import type { IdPersonaje } from './personajes';
import { mandoDe, proximaReunion } from './politica-monetaria';
import { SE_FIRMAN } from './negociacion';
import type { CambioPresupuesto } from './presupuesto';
import type { Promesa } from './promesas';
import { bancoDelPais } from './uniones';

/** Una fecha: qué pasa y cuándo. */
export type FechaSenalada = { id: string; dia: string } & (
  | {
      /** Se vota una ley, o los tribunales deciden sobre una orden. */
      clase: 'votacion' | 'tribunales';
      tramite: Tramite;
    }
  /** Empieza una huelga convocada (Fase 38). */
  | { clase: 'huelga'; huelga: Huelga }
  /** Cierra una gran empresa sin dinero si no se decide nada (Fase 54). */
  | { clase: 'empresa'; empresa: Empresa }
  /** Una empresa de fuera elige dónde abrir, o se da por buena una fusión o una compra (Fase 55). */
  | { clase: 'proyecto'; proyecto: Proyecto }
  | { clase: 'operacion'; operacion: Operacion; empresa: Empresa }
  /** Acaba una misión comercial (Fase 56). */
  | { clase: 'mision'; mision: Mision }
  /** Se firma un contrato con otro país, acaba, o acaba el plazo para contestar a una oferta (Fase 57). */
  | { clase: 'contrato' | 'finContrato'; contrato: Contrato; pais: string }
  | { clase: 'oferta'; oferta: OfertaDeContrato }
  /** Llegan las ofertas de un concurso propio, o se resuelve uno de otro país. */
  | { clase: 'concurso'; concurso: Concurso | ConcursoAjeno }
  /** Se decide quién hace un gran encargo, acaba el plazo para resolver un problema de la obra, o se termina. */
  | { clase: 'encargo'; encargo: Encargo }
  /** Acaba el plazo para responder a un escándalo con un producto del país. */
  | { clase: 'escandaloMarca'; bien: BienDeSector }
  /** Hay que decidir qué se hace con un alijo o con un caso de sobornos en las aduanas. */
  | { clase: 'aduana'; suceso: SucesoAduana }
  /** Acaba el plazo para contestar a una cadena que quiere abrir tiendas grandes. */
  | { clase: 'cadena'; cadena: Cadena }
  /** Acaba una operación secreta, y el plazo para contestar por una descubierta. */
  | { clase: 'secreta'; secreta: OperacionSecreta }
  | { clase: 'caso'; caso: CasoSecreto }
  /** Agentes de otro país descubiertos: el plazo para decidir qué se hace con ellos. */
  | { clase: 'ajena'; ajena: RedAjena }
  | { clase: 'problemaObra' | 'finObra'; obra: ObraFuera }
  /** Se vota un arancel en la unión aduanera, o falla la OMC (o acaba el plazo para cumplir). */
  | { clase: 'union'; votacion: Votacion }
  | { clase: 'omc'; queja: Queja }
  /** Se vota en la unión un tratado o una sanción, o hay una ronda (o un plazo) de una negociación. */
  | { clase: 'propuesta'; propuesta: Propuesta }
  | { clase: 'tratado'; negociacion: Negociacion }
  /** Una visita oficial, una cumbre, o el fin del plazo para contestar a una invitación (Fase 59). */
  | { clase: 'visita'; visita: Visita }
  | { clase: 'cumbre'; cumbre: Cumbre }
  | { clase: 'invitacion'; invitacion: Invitacion }
  /** Una reunión con un grupo social, o el fin del plazo de lo que se pactó con él (Fase 63). */
  | { clase: 'reunionGrupo'; reunion: ReunionGrupo }
  | { clase: 'pactoGrupo'; pacto: PactoGrupo }
  /** Un discurso sobre algo que preocupa (Fase 64). */
  | { clase: 'discurso'; discurso: DiscursoPendiente }
  /** Acaba la mediación entre dos países. */
  | { clase: 'mediacion'; mediacion: Mediacion }
  /** Contesta el otro país sobre un pacto, o se vota o se firma. */
  | { clase: 'pacto'; trato: TratoPacto; que: 'contesta' | 'vota' | 'firma' }
  /** Se vota algo que toca al país en una organización, o se reúne una de las suyas (Fase 61). */
  | { clase: 'votacionOrg'; propuesta: PropuestaOrg }
  | { clase: 'reunionOrg'; org: Org }
  /** Se escoge quién dirige una de sus organizaciones, o el Consejo de Seguridad; o el país entra o sale de una. */
  | { clase: 'eleccionOrg'; eleccion: EleccionOrg }
  | { clase: 'miembroOrg'; org: Org; que: 'entra' | 'sale' }
  /** Acaba el plazo de la Unión Europea para gastar menos, o el de responder por dinero mal usado (Fase 62). */
  | { clase: 'gastoUnion' }
  /** Acaba el plazo que se prometió a una alianza para gastar el mínimo en defensa. */
  | { clase: 'promesaDefensa'; org: Org }
  | { clase: 'malUsoUnion'; dinero: number }
  /** Se firma un acuerdo comercial o migratorio. */
  | { clase: 'firma'; firma: Firma }
  /** El banco central decide los tipos de interés, o se acaba el mandato de quien lo dirige. */
  | { clase: 'tipos' | 'gobernador'; banco: string }
  /** Entran en vigor unos cambios del presupuesto o de los impuestos. */
  | { clase: 'cambios'; cambios: CambioPresupuesto[] }
  /** Vence deuda del Estado (dólares). */
  | { clase: 'deuda'; importe: number }
  /** Acaba el plazo de una promesa, un acuerdo, una petición de reunión o una respuesta. */
  | { clase: 'promesa'; promesa: Promesa }
  | { clase: 'finAcuerdo'; acuerdo: Acuerdo }
  | { clase: 'peticion'; con: IdPersonaje }
  | { clase: 'respuesta'; hecho: Acontecimiento }
  /** Acaba un programa o una intervención de un ministerio. */
  | { clase: 'finAccion'; accion: TipoAccion }
);
export type ClaseFecha = FechaSenalada['clase'];

/** Si varias caen el mismo día, en este orden: antes lo que se puede decidir o perder. */
const ORDEN: readonly ClaseFecha[] = [
  'respuesta',
  'huelga',
  'votacion',
  'votacionOrg',
  'eleccionOrg',
  'miembroOrg',
  'malUsoUnion',
  'gastoUnion',
  'promesaDefensa',
  'union',
  'omc',
  'propuesta',
  'tratado',
  'firma',
  'promesa',
  'peticion',
  'invitacion',
  'mediacion',
  'pacto',
  'cumbre',
  'visita',
  'reunionGrupo',
  'discurso',
  'pactoGrupo',
  'tribunales',
  'cambios',
  'tipos',
  'finAccion',
  'finAcuerdo',
  'gobernador',
  'reunionOrg',
  'deuda',
];

/** Todas las que quedan, por orden. */
export function fechasSenaladas(partida: Partida): FechaSenalada[] {
  const { fecha: hoy, jugador } = partida;
  const estado = partida.paises[jugador.paisId];
  if (!estado) return [];
  const fechas: FechaSenalada[] = [];

  for (const tramite of estado.gabinete?.mesa?.tramites ?? []) {
    const clase = tramite.via === 'orden' ? 'tribunales' : 'votacion';
    fechas.push({ id: tramite.id, dia: tramite.vota, clase, tramite });
  }

  for (const huelga of estado.huelgas?.convocadas ?? []) {
    fechas.push({ id: huelga.id, dia: huelga.fecha, clase: 'huelga', huelga });
  }

  const { crisis, lista = [] } = estado.empresas ?? {};
  const empresa = crisis && lista.find((e) => e.id === crisis.id);
  if (crisis && empresa) {
    fechas.push({ id: `empresa-${empresa.id}`, dia: crisis.hasta, clase: 'empresa', empresa });
  }
  for (const mision of estado.comercio?.misiones ?? []) {
    fechas.push({ id: `mision-${mision.id}`, dia: mision.hasta, clase: 'mision', mision });
  }
  for (const contrato of contratosDelPais(partida, jugador.paisId)) {
    // (El final, solo cuando ya se ha firmado.)
    const { id, firma, hasta } = contrato;
    const [clase, dia] =
      firma >= hoy ? ['contrato' as const, firma] : ['finContrato' as const, hasta];
    fechas.push({ id: `contrato-${id}`, dia, clase, contrato, pais: jugador.paisId });
  }
  for (const propuesta of partida.propuestasOrg ?? []) {
    if (propuesta.de !== jugador.paisId && !leToca(partida, propuesta)) continue;
    const { id, fecha: dia } = propuesta;
    fechas.push({ id, dia, clase: 'votacionOrg', propuesta });
  }
  // (Del Consejo de Seguridad, solo la de su zona del mundo.)
  for (const eleccion of partida.eleccionesOrg ?? []) {
    const { id, org, que, grupo, fecha: dia } = eleccion;
    if (!esMiembro(partida, org, jugador.paisId)) continue;
    if (que === 'consejo' && grupo !== grupoOnuDe(jugador.paisId)) continue;
    fechas.push({ id, dia, clase: 'eleccionOrg', eleccion });
  }
  for (const org of ORGS)
    for (const [que, dia] of [
      ['entra', cuandoEntra(partida, org, jugador.paisId)],
      ['sale', cuandoSale(partida, org, jugador.paisId)],
    ] as const)
      if (dia) fechas.push({ id: `${que}-${org}`, dia, clase: 'miembroOrg', org, que });
  const { gasto, mal } = partida.paises[jugador.paisId]?.fondos ?? {};
  const { reuniones, pactos: conGrupos } = partida.paises[jugador.paisId]?.grupos ?? {};
  for (const reunion of reuniones ?? [])
    fechas.push({ id: reunion.id, dia: reunion.desde, clase: 'reunionGrupo', reunion });
  for (const pacto of conGrupos ?? [])
    fechas.push({ id: pacto.id, dia: pacto.hasta, clase: 'pactoGrupo', pacto });
  const discurso = partida.paises[jugador.paisId]?.opinion?.discurso;
  if (discurso) fechas.push({ id: discurso.id, dia: discurso.desde, clase: 'discurso', discurso });
  const promete = partida.paises[jugador.paisId]?.defensaComun?.promete;
  if (promete) {
    const { org, hasta: dia } = promete;
    fechas.push({ id: 'promesa-defensa', dia, clase: 'promesaDefensa', org });
  }
  if (gasto?.hasta) fechas.push({ id: 'gasto-union', dia: gasto.hasta, clase: 'gastoUnion' });
  if (mal) fechas.push({ id: 'mal-uso', dia: mal.hasta, clase: 'malUsoUnion', dinero: mal.dinero });
  // (La próxima reunión de cada organización del país.)
  for (const org of orgsDe(partida, jugador.paisId))
    fechas.push({
      ...{ id: `reunion-${org}`, clase: 'reunionOrg', org },
      dia: proximaReunionDe(org, hoy),
    });
  const mia = aduanaDe(partida, jugador.paisId);
  for (const votacion of partida.votaciones ?? []) {
    if (votacion.union !== mia) continue;
    fechas.push({ id: `union-${votacion.id}`, dia: votacion.fecha, clase: 'union', votacion });
  }
  for (const propuesta of partida.propuestas ?? []) {
    if (propuesta.union !== mia) continue;
    const { id, fecha: dia } = propuesta;
    fechas.push({ id: `propuesta-${id}`, dia, clase: 'propuesta', propuesta });
  }
  for (const negociacion of partida.negociaciones ?? []) {
    if (!negociacion.entre.includes(mia)) continue;
    // (Firmado y pendiente del Parlamento: ya está el día de la votación.)
    const { id, espera, hasta, proxima } = negociacion;
    if (hasta && (mia !== jugador.paisId || tratadoEnTramite(estado.gabinete))) continue;
    const dia = espera ?? hasta ?? proxima;
    fechas.push({ id: `tratado-${id}`, dia, clase: 'tratado', negociacion });
  }
  for (const queja of partida.quejas ?? []) {
    // (El fallo; o, si ya se ha perdido, hasta cuándo se puede cumplir.)
    if (![queja.de, queja.contra].some((a) => a === mia || a === jugador.paisId)) continue;
    fechas.push({ id: `omc-${queja.id}`, dia: queja.hasta ?? queja.fecha, clase: 'omc', queja });
  }
  const {
    visitas = [],
    cumbres = [],
    tratos = [],
    mediaciones = [],
    invitacion,
  } = estado.diplomacia ?? {};
  for (const mediacion of mediaciones)
    fechas.push({ id: mediacion.id, dia: mediacion.hasta, clase: 'mediacion', mediacion });
  for (const trato of tratos)
    fechas.push({
      ...{ id: trato.id, dia: trato.firma ?? trato.contesta, clase: 'pacto', trato },
      que: !trato.firma
        ? 'contesta'
        : estado.camara?.vota && pactos.tipos[trato.tipo].vota
          ? 'vota'
          : 'firma',
    });
  for (const visita of visitas)
    fechas.push({ id: visita.id, dia: visita.desde, clase: 'visita', visita });
  for (const cumbre of cumbres)
    fechas.push({ id: cumbre.id, dia: cumbre.desde, clase: 'cumbre', cumbre });
  if (invitacion)
    fechas.push({ id: invitacion.id, dia: invitacion.hasta, clase: 'invitacion', invitacion });
  const { ofertas = [], concursos = [], ajenos = [] } = estado.comercio ?? {};
  for (const oferta of ofertas) {
    // (De las que llegan a un concurso, solo la primera: el plazo es el mismo.)
    if (oferta.concurso && ofertas.find((o) => o.concurso === oferta.concurso) !== oferta) continue;
    fechas.push({ id: `oferta-${oferta.id}`, dia: oferta.hasta, clase: 'oferta', oferta });
  }
  for (const concurso of [...concursos, ...ajenos]) {
    fechas.push({ id: concurso.id, dia: concurso.hasta, clase: 'concurso', concurso });
  }
  for (const [bien, m] of Object.entries(estado.comercio?.marcas ?? {}) as [BienDeSector, Marca][])
    if (m.escandalo)
      fechas.push({ id: `marca-${bien}`, dia: m.escandalo.hasta, clase: 'escandaloMarca', bien });
  const suceso = estado.comercio?.aduanas?.suceso;
  if (suceso) fechas.push({ id: 'aduana', dia: suceso.hasta, clase: 'aduana', suceso });
  const cadena = estado.tiendas?.cadena;
  if (cadena) fechas.push({ id: 'cadena', dia: cadena.hasta, clase: 'cadena', cadena });
  for (const secreta of estado.secretos?.operaciones ?? [])
    fechas.push({ id: secreta.id, dia: secreta.hasta, clase: 'secreta', secreta });
  for (const caso of estado.secretos?.casos ?? [])
    fechas.push({ id: caso.id, dia: caso.hasta, clase: 'caso', caso });
  for (const ajena of estado.secretos?.ajenas ?? [])
    if (ajena.hasta) fechas.push({ id: ajena.id, dia: ajena.hasta, clase: 'ajena', ajena });
  const { abiertos = [], obras = [] } = estado.comercio?.encargos ?? {};
  for (const encargo of abiertos)
    fechas.push({ id: encargo.id, dia: encargo.hasta, clase: 'encargo', encargo });
  for (const obra of obras) {
    if (obra.hecho) continue;
    fechas.push({ id: `fin-${obra.id}`, dia: obra.acaba, clase: 'finObra', obra });
    if (obra.problema)
      fechas.push({ id: obra.id, dia: obra.problema.hasta, clase: 'problemaObra', obra });
  }
  const { proyecto, operacion } = estado.inversores ?? {};
  if (proyecto) {
    fechas.push({ id: 'proyecto', dia: proyecto.hasta, clase: 'proyecto', proyecto });
  }
  if (operacion) {
    const { compra, vendida } = operacion;
    const suya = lista.find((e) => e.id === (compra ?? vendida));
    if (suya) {
      const dia = operacion.hasta;
      fechas.push({ id: 'operacion', dia, clase: 'operacion', operacion, empresa: suya });
    }
  }

  const { firmas = [], promesas = [], acuerdos = [] } = estado.reuniones ?? {};
  for (const firma of firmas) fechas.push({ id: firma.id, dia: firma.dia, clase: 'firma', firma });
  for (const promesa of promesas) {
    fechas.push({ id: `promesa-${promesa.id}`, dia: promesa.hasta, clase: 'promesa', promesa });
  }
  for (const acuerdo of acuerdos) {
    fechas.push({ id: `fin-${acuerdo.id}`, dia: acuerdo.hasta, clase: 'finAcuerdo', acuerdo });
  }
  const solicitud = solicitudDe(partida);
  if (solicitud) {
    const { con, hasta } = solicitud;
    fechas.push({ id: `peticion-${con}`, dia: hasta, clase: 'peticion', con });
  }

  // (Solo la próxima: se decide cada mes.)
  const uno = proximaReunion(hoy);
  const mando = mandoDe(partida, jugador.paisId);
  const idBanco = bancoDelPais(jugador.paisId, partida);
  const banco = partida.bancos?.[idBanco];
  if (mando === 'union' || mando === 'independiente') {
    fechas.push({ id: 'tipos', dia: uno, clase: 'tipos', banco: idBanco });
  }
  if (banco && mando !== 'sigue') {
    fechas.push({
      id: 'mandato',
      dia: banco.gobernador.hasta,
      clase: 'gobernador',
      banco: idBanco,
    });
  }

  const { presupuesto } = estado;
  if (presupuesto) {
    const vence = presupuesto.vencimientos[0] ?? 0;
    if (vence > 0) fechas.push({ id: 'deuda', dia: uno, clase: 'deuda', importe: vence });
    // (Lo que se aplica el mismo día, junto.)
    const porDia = new Map<string, CambioPresupuesto[]>();
    for (const { cambio, desde } of presupuesto.pendientes) {
      porDia.set(desde, [...(porDia.get(desde) ?? []), cambio]);
    }
    for (const [dia, cambios] of porDia) {
      fechas.push({ id: `cambios-${dia}`, dia, clase: 'cambios', cambios });
    }
  }

  for (const { id, tipo, hasta } of estado.acciones ?? []) {
    if (hasta) fechas.push({ id: `accion-${id}`, dia: hasta, clase: 'finAccion', accion: tipo });
  }
  for (const { pais, hecho: id, limite } of partida.emergencias ?? []) {
    const hecho = pais === jugador.paisId ? estado.historial?.find((h) => h.id === id) : undefined;
    if (hecho) fechas.push({ id: `respuesta-${id}`, dia: limite, clase: 'respuesta', hecho });
  }

  return fechas
    .filter(({ dia }) => dia >= hoy)
    .sort((a, b) => a.dia.localeCompare(b.dia) || ORDEN.indexOf(a.clase) - ORDEN.indexOf(b.clase));
}

/** Las votaciones y las firmas de los últimos meses, para el calendario. */
export function fechasPasadas(partida: Partida, meses: number): Acontecimiento[] {
  const desde = sumarMeses(partida.fecha, -meses);
  return (partida.paises[partida.jugador.paisId]?.historial ?? []).filter(
    ({ fecha, votacion, reunion }) =>
      fecha >= desde &&
      fecha <= partida.fecha &&
      ((votacion && !votacion.decreto) || SE_FIRMAN.has(reunion?.pide ?? '')),
  );
}
