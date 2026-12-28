/**
 * Lo que decide el jugador en su Gobierno (Fase 29): nombrar y cesar ministros (ministros.ts), lo que
 * se trata en el Consejo de Ministros (medidas.ts), lo que se hace desde Presidencia (presidencia.ts) y
 * los asesores (asesores.ts).
 */
import { decidirAsesores, type AccionAsesores } from './asesores';
import type { Azar } from './azar';
import {
  decidirConsejo,
  registrarFamilias,
  registrarPactable,
  registrarEducacion,
  registrarEmpresas,
  registrarTratado,
  registrarIndustria,
  registrarTiendas,
  registrarPoliticaEducativa,
  registrarSanidad,
  registrarMigracion,
  retirarTramite,
  type AccionConsejo,
} from './medidas';
import type { CambioFamilias } from './familias';
import { decidirHuelga, type DecisionHuelga } from './huelgas';
import { cambioLaboral, type CambioLaboral } from './laboral';
import { decidirMedidas, type CambioMedidas } from './alerta-sanitaria';
import { decidirPersonal } from './ley-sanidad';
import { cambioDePensiones, type CambioPensiones } from './pensiones';
import { decidirEnergia, type AccionEnergia } from './decidir-energia';
import { decidirTelecom, type AccionTelecom } from './decidir-telecom';
import { decidirVivienda, type AccionVivienda } from './decidir-vivienda';
import { decidirAgua, type AccionAgua } from './decidir-agua';
import { decidirComercio, type AccionComercio } from './decidir-comercio';
import { decidirAranceles, type AccionAranceles } from './decidir-aranceles';
import { decidirTratados, type AccionTratados } from './decidir-tratados';
import { decidirConcursos, type AccionConcursos } from './concursos';
import { decidirEncargos, type AccionEncargos } from './decidir-encargos';
import { decidirReserva, type AccionReserva } from './almacen';
import { decidirMarcas, type AccionMarcas } from './marcas';
import { decidirAduanas, type AccionAduanas } from './decidir-aduanas';
import { decidirLimites, type AccionLimites } from './limites';
import { decidirOrganizaciones, type AccionOrg } from './decidir-propuestas';
import { decidirDiplomacia, type AccionDiplomacia } from './decidir-diplomacia';
import {
  decidirContraespionaje,
  esDeContraespionaje,
  type AccionContraespionaje,
} from './decidir-contraespionaje';
import { decidirOperacion, esDeOperacion, type AccionOperacion } from './decidir-operaciones';
import { decidirSecretos, type AccionSecretos } from './decidir-secretos';
import { decidirImagen, type AccionImagen } from './decidir-imagen';
import { decidirRutas, type AccionRutas } from './decidir-rutas';
import { decidirContratos, type AccionContratos } from './decidir-contratos';
import { decidirInversores, type AccionInversores } from './decidir-inversores';
import { decidirEmpresas, hayQueVotar, type AccionEmpresas } from './decidir-empresas';
import { decidirIndustria, type AccionIndustria } from './decidir-industria';
import { decidirTiendas, type AccionTiendas } from './decidir-tiendas';
import { decidirRamas, type AccionRamas } from './decidir-ramas';
import { decidirRecursos, type AccionRecursos } from './decidir-recursos';
import { decidirGrupos, type AccionGrupos } from './decidir-grupos';
import { decidirOpinion, type AccionOpinion } from './decidir-opinion';
import { decidirInfraestructuras, type AccionInfra } from './decidir-infraestructuras';
import type { CambioEducacion, CambioPoliticaEducativa } from './educacion';
import type { CambioPersonal, CambioSanidad } from './sanidad';
import { decidirRegiones, type AccionRegional } from './decidir-regiones';
import type { CambioMigracion } from './migracion';
import { nombrar, type Nombramiento } from './ministros';
import type { Partida } from './partida';
import {
  hacerCampana,
  ponerPrioridades,
  separarMinisterio,
  sincronizar,
  unirMinisterios,
} from './presidencia';
import type { Ministerio } from './presupuesto';

export type AccionGobierno =
  | { tipo: 'nombrar'; cambios: Nombramiento[] }
  | { tipo: 'prioridades'; ministerios: Ministerio[] }
  | { tipo: 'unir'; ministerio: Ministerio; con: Ministerio }
  | { tipo: 'separar'; ministerio: Ministerio }
  /** Una campaña sobre lo que hace un ministerio o sobre una ley que se va a votar. */
  | { tipo: 'campana'; sobre: { ministerio: Ministerio } | { tramite: string } }
  /** Retirar una ley antes de que se vote (tarea f34-a2). */
  | { tipo: 'retirar'; tramite: string }
  /** Presentar una ley de migración (tarea f35-t2). */
  | { tipo: 'migracion'; cambio: CambioMigracion }
  | { tipo: 'familias'; cambio: CambioFamilias }
  /** Repartir la inversión, ayudar a una región o retirar su plan (tarea f36-t1). */
  | { tipo: 'regiones'; accion: AccionRegional }
  /** Presentar una ley laboral, o guardarla como borrador para negociarla en una reunión (Fase 37). */
  | { tipo: 'laboral'; cambio: CambioLaboral; borrador?: true }
  /** Lo mismo, con la reforma de las pensiones (Fase 38). */
  | { tipo: 'pensiones'; cambio: CambioPensiones; borrador?: true }
  /** Presentar una ley del modelo sanitario, y cambiar las medidas para el personal (Fase 39). */
  | { tipo: 'sanidad'; cambio: CambioSanidad }
  | { tipo: 'educacion'; cambio: CambioEducacion }
  | { tipo: 'infraestructuras'; accion: AccionInfra }
  /** Permisos, ayudas y cierres de las centrales (Fase 45). */
  | { tipo: 'energia'; accion: AccionEnergia }
  | { tipo: 'telecom'; accion: AccionTelecom }
  | { tipo: 'vivienda'; accion: AccionVivienda }
  | { tipo: 'agua'; accion: AccionAgua }
  | { tipo: 'recursos'; accion: AccionRecursos }
  | { tipo: 'sectores'; accion: AccionRamas }
  /** Los planes industriales (Fase 53): los grandes se votan. */
  | { tipo: 'industria'; accion: AccionIndustria }
  /** Las tiendas del país (0.60.3): las leyes se votan. */
  | { tipo: 'tiendas'; accion: AccionTiendas }
  /** Las grandes empresas (Fase 54): lo grande se vota. */
  | { tipo: 'empresas'; accion: AccionEmpresas }
  /** La inversión de otros países y las fusiones (Fase 55): sin votación. */
  | { tipo: 'inversores'; accion: AccionInversores }
  | { tipo: 'comercio'; accion: AccionComercio }
  | { tipo: 'contratos'; accion: AccionContratos }
  | { tipo: 'concursos'; accion: AccionConcursos }
  | { tipo: 'encargos'; accion: AccionEncargos }
  | { tipo: 'marcas'; accion: AccionMarcas }
  | { tipo: 'aduanas'; accion: AccionAduanas }
  | { tipo: 'limites'; accion: AccionLimites }
  /** Las reservas de productos del Estado. */
  | { tipo: 'reserva'; accion: AccionReserva }
  | { tipo: 'rutas'; accion: AccionRutas }
  /** Los países prioritarios, lo que se dice de lo que pasa fuera y las campañas de imagen (Fase 58). */
  | { tipo: 'imagen'; accion: AccionImagen }
  /** Las embajadas, las visitas oficiales y las cumbres (Fase 59). */
  | { tipo: 'diplomacia'; accion: AccionDiplomacia }
  /** El servicio secreto: medios, agentes y operaciones (Fase 60). */
  | { tipo: 'secretos'; accion: AccionSecretos | AccionOperacion | AccionContraespionaje }
  /** Proponer, votar y convencer en las organizaciones internacionales (Fase 61). */
  | { tipo: 'organizaciones'; accion: AccionOrg }
  /** Los aranceles, las cuotas y las ayudas a la exportación (Fase 57): en una unión aduanera, se vota entre sus países. */
  | { tipo: 'aranceles'; accion: AccionAranceles }
  /** Los tratados de libre comercio y las sanciones (Fase 57). */
  | { tipo: 'tratados'; accion: AccionTratados }
  /** Reunirse o pactar con un grupo social, ayudarlo o hacer una campaña (Fase 63). */
  | { tipo: 'grupos'; accion: AccionGrupos }
  /** Dar un discurso sobre algo que preocupa a la población (Fase 64). */
  | { tipo: 'opinion'; accion: AccionOpinion }
  | { tipo: 'politicaEducativa'; cambio: CambioPoliticaEducativa }
  | { tipo: 'personalSanitario'; cambio: CambioPersonal }
  /** Las medidas contra las epidemias (Fase 40): sin votación y cuando se quiera. */
  | { tipo: 'epidemia'; cambio: CambioMedidas }
  /** Ante una huelga convocada: ceder, servicios mínimos, campaña o prohibirla (Fase 38). */
  | { tipo: 'huelga'; id: string; decision: DecisionHuelga }
  | AccionAsesores
  | AccionConsejo;

/** Presenta una ley que se puede pactar, o la guarda para llevarla a una reunión. */
function decidirPactable(
  partida: Partida,
  accion: Extract<AccionGobierno, { tipo: 'laboral' | 'pensiones' }>,
  azar: Azar,
): boolean {
  if (!accion.borrador) return registrarPactable(partida, accion, azar) !== null;
  const { laboral, pensiones } = partida.paises[partida.jugador.paisId]!;
  if (accion.tipo === 'laboral') {
    const valido = cambioLaboral({ laboral }, accion.cambio);
    if (!laboral || !valido) return false;
    laboral.borrador = valido;
    return true;
  }
  const valido = cambioDePensiones({ pensiones }, accion.cambio);
  if (!pensiones || !valido) return false;
  pensiones.borrador = valido;
  return true;
}

/** Aplica lo que decide el jugador; dice si se ha podido. */
export function decidirGobierno(partida: Partida, accion: AccionGobierno, azar: Azar): boolean {
  const pais = partida.jugador.paisId;
  const gabinete = partida.paises[pais]?.gabinete;
  if (!gabinete) return false;
  sincronizar(gabinete);
  switch (accion.tipo) {
    case 'nombrar':
      return nombrar(partida, pais, accion.cambios, azar) !== null;
    case 'prioridades':
      return ponerPrioridades(partida, pais, accion.ministerios);
    case 'unir':
      return unirMinisterios(partida, pais, accion.ministerio, accion.con, azar);
    case 'separar':
      return separarMinisterio(partida, pais, accion.ministerio);
    case 'campana':
      return hacerCampana(partida, pais, accion.sobre);
    case 'retirar':
      return retirarTramite(partida, pais, accion.tramite);
    case 'migracion':
      return registrarMigracion(partida, accion.cambio, azar) !== null;
    case 'familias':
      return registrarFamilias(partida, accion.cambio, azar) !== null;
    case 'infraestructuras':
      return decidirInfraestructuras(partida, pais, accion.accion) !== null;
    case 'energia':
      return decidirEnergia(partida, pais, accion.accion) !== null;
    case 'telecom':
      return decidirTelecom(partida, pais, accion.accion) !== null;
    case 'vivienda':
      return decidirVivienda(partida, pais, accion.accion) !== null;
    case 'agua':
      return decidirAgua(partida, pais, accion.accion) !== null;
    case 'recursos':
      return decidirRecursos(partida, pais, accion.accion) !== null;
    case 'sectores':
      return decidirRamas(partida, pais, accion.accion) !== null;
    case 'tiendas':
      return 'cambio' in accion.accion
        ? registrarTiendas(partida, accion.accion.cambio, azar) !== null
        : decidirTiendas(partida, pais, accion.accion, azar) !== null;
    case 'industria':
      return 'plan' in accion.accion && accion.accion.plan.tamano === 'grande'
        ? registrarIndustria(partida, accion.accion.plan, azar) !== null
        : decidirIndustria(partida, pais, accion.accion, azar) !== null;
    case 'empresas':
      return 'pide' in accion.accion && hayQueVotar(partida, pais, accion.accion.pide)
        ? registrarEmpresas(partida, accion.accion.pide, azar) !== null
        : decidirEmpresas(partida, pais, accion.accion, azar) !== null;
    case 'inversores':
      return decidirInversores(partida, pais, accion.accion, azar) !== null;
    case 'comercio':
      return decidirComercio(partida, pais, accion.accion) !== null;
    case 'contratos':
      return decidirContratos(partida, pais, accion.accion) !== null;
    case 'concursos':
      return decidirConcursos(partida, pais, accion.accion) !== null;
    case 'aduanas':
      return decidirAduanas(partida, pais, accion.accion, azar) !== null;
    case 'marcas':
      return decidirMarcas(partida, pais, accion.accion, azar) !== null;
    case 'encargos':
      return decidirEncargos(partida, pais, accion.accion, azar) !== null;
    case 'limites':
      return decidirLimites(partida, pais, accion.accion, azar) !== null;
    case 'reserva':
      return decidirReserva(partida, pais, accion.accion);
    case 'diplomacia':
      return decidirDiplomacia(partida, pais, accion.accion, azar) !== false;
    case 'organizaciones':
      return decidirOrganizaciones(partida, pais, accion.accion, azar) !== false;
    case 'secretos':
      return esDeOperacion(accion.accion)
        ? decidirOperacion(partida, pais, accion.accion, azar)
        : esDeContraespionaje(accion.accion)
          ? decidirContraespionaje(partida, pais, accion.accion, azar)
          : decidirSecretos(partida, pais, accion.accion);
    case 'imagen':
      return decidirImagen(partida, pais, accion.accion) !== null;
    case 'grupos':
      return decidirGrupos(partida, pais, accion.accion, azar);
    case 'opinion':
      return decidirOpinion(partida, pais, accion.accion);
    case 'rutas':
      return decidirRutas(partida, pais, accion.accion) !== null;
    case 'aranceles':
      return decidirAranceles(partida, pais, accion.accion) !== null;
    case 'tratados':
      return 'firma' in accion.accion
        ? registrarTratado(partida, accion.accion.firma, azar) !== null
        : decidirTratados(partida, pais, accion.accion, azar) !== null;
    case 'regiones':
      return decidirRegiones(partida, pais, accion.accion) !== null;
    case 'laboral':
    case 'pensiones':
      return decidirPactable(partida, accion, azar);
    case 'sanidad':
      return registrarSanidad(partida, accion.cambio, azar) !== null;
    case 'educacion':
      return registrarEducacion(partida, accion.cambio, azar) !== null;
    case 'politicaEducativa':
      return registrarPoliticaEducativa(partida, accion.cambio, azar);
    case 'personalSanitario':
      return decidirPersonal(partida, pais, accion.cambio);
    case 'epidemia':
      return decidirMedidas(partida, pais, accion.cambio);
    case 'huelga':
      return decidirHuelga(partida, accion.id, accion.decision, azar, (ley) =>
        retirarTramite(partida, partida.jugador.paisId, ley),
      );
    case 'contratar':
    case 'aplicarAviso':
    case 'descartarAviso':
      return decidirAsesores(partida, accion, azar);
    default:
      return decidirConsejo(partida, accion, azar);
  }
}
