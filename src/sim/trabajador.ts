/**
 * Web Worker del motor (tarea f12-t1): la simulación corre aquí, en otro hilo, para que la
 * pantalla nunca se bloquee aunque calcular un paso lleve tiempo. Solo une el motor y su bucle
 * con los mensajes del navegador; la lógica está en motor.ts y bucle.ts.
 */
import { arrancarBucle } from './bucle';
import { crearMotor, type MensajeMotor, type OrdenMotor } from './motor';
import { sistemaAcontecimientos } from './acontecimientos';
import { sistemaMedidas } from './medidas';
import { sistemaMinistros } from './ministros';
import { sistemaAlertas } from './alertas';
import { sistemaAsesores } from './asesores';
import { sistemaInforme } from './informe';
import { sistemaReuniones } from './reuniones';
import { sistemaBancoCentral } from './politica-monetaria';
import { sistemaMoneda } from './sistema-moneda';
import { sistemaBanca } from './sistema-banca';
import { sistemaEconomia } from './economia';
import { sistemaPoblacion } from './poblacion';
import { sistemaRegiones } from './decidir-regiones';
import { sistemaHuelgas } from './huelgas';
import { sistemaLaboral } from './ley-laboral';
import { sistemaPensiones } from './ley-pensiones';
import { sistemaEducacion } from './ley-educacion';
import { sistemaInfraestructuras } from './decidir-infraestructuras';
import { sistemaEnergia } from './decidir-energia';
import { sistemaTelecom } from './decidir-telecom';
import { sistemaVivienda } from './decidir-vivienda';
import { sistemaAgua } from './decidir-agua';
import { sistemaEmpresas } from './decidir-empresas';
import { sistemaComercio } from './decidir-comercio';
import { sistemaAranceles } from './decidir-aranceles';
import { sistemaTratados } from './decidir-tratados';
import { sistemaRelaciones } from './relaciones';
import { sistemaMercadoMundial } from './mercado-mundial';
import { sistemaConcursos } from './concursos';
import { sistemaEncargos } from './decidir-encargos';
import { sistemaContratos } from './decidir-contratos';
import { sistemaAlmacen } from './almacen';
import { sistemaMarcas } from './marcas';
import { sistemaTiendas } from './decidir-tiendas';
import { sistemaLimites } from './limites';
import { sistemaDiplomacia } from './decidir-diplomacia';
import { sistemaContraespionaje } from './decidir-contraespionaje';
import { sistemaOrganizaciones } from './decidir-organizaciones';
import { sistemaOperaciones } from './decidir-operaciones';
import { sistemaSecretos } from './decidir-secretos';
import { sistemaImagen } from './decidir-imagen';
import { sistemaRutas } from './decidir-rutas';
import { sistemaAduanas } from './decidir-aduanas';
import { sistemaInversores } from './decidir-inversores';
import { sistemaRamas } from './decidir-ramas';
import { sistemaRecursos } from './decidir-recursos';
import { sistemaSanidad } from './ley-sanidad';
import { sistemaEpidemias } from './alerta-sanitaria';
import { sistemaDecisiones } from './decisiones-ia';
import { sistemaPresupuesto } from './presupuesto';
import { sistemaMercado } from './deuda';
import { sistemaQuiebra } from './quiebra';
import { sistemaHacienda } from './hacienda';
import { sistemaProyectos } from './proyectos';
import { sistemaTenedores } from './quien-presta';
import { sistemaDeudaAjena } from './deuda-ajena';
import { sistemaEfectos } from './efectos-impuestos';
import { sistemaServicios } from './servicios';
import { sistemaGestos } from './decidir-grupos';
import { sistemaDiscursos } from './decidir-opinion';
import { sistemaGrupos } from './grupos';
import { sistemaOpinion } from './opinion';
import { sistemaAcciones } from './acciones';
import { sistemaAccionesIa } from './acciones-ia';
import { sistemaAcreedores } from './acreedores';

/** Lo que se usa del ámbito del worker (sin depender de los tipos de la ventana). */
const ambito = self as unknown as {
  postMessage(mensaje: MensajeMotor): void;
  onmessage: ((evento: MessageEvent<OrdenMotor>) => void) | null;
};

// Los sistemas de la simulación (tarea f15-t2: la economía; f16-t4: sus alertas, después).
const sistemas = [
  sistemaDecisiones,
  sistemaAcontecimientos,
  sistemaHuelgas,
  sistemaMinistros,
  sistemaMedidas,
  sistemaAcciones,
  sistemaAccionesIa,
  sistemaBancoCentral,
  sistemaMoneda,
  sistemaBanca,
  sistemaPoblacion,
  sistemaRegiones,
  sistemaLaboral,
  sistemaPensiones,
  sistemaInfraestructuras,
  sistemaAgua,
  sistemaRecursos,
  sistemaEnergia,
  sistemaTelecom,
  sistemaVivienda,
  sistemaSanidad,
  sistemaEducacion,
  sistemaEpidemias,
  sistemaRamas,
  sistemaEmpresas,
  sistemaInversores,
  sistemaRelaciones,
  sistemaImagen,
  sistemaDiplomacia,
  sistemaSecretos,
  sistemaOperaciones,
  sistemaContraespionaje,
  sistemaOrganizaciones,
  sistemaTratados,
  sistemaAranceles,
  sistemaRutas,
  sistemaAduanas,
  sistemaMercadoMundial,
  sistemaLimites,
  sistemaAlmacen,
  sistemaEncargos,
  sistemaMarcas,
  sistemaTiendas,
  sistemaContratos,
  sistemaConcursos,
  sistemaComercio,
  sistemaEconomia,
  sistemaPresupuesto,
  sistemaMercado,
  sistemaQuiebra,
  sistemaAcreedores,
  sistemaHacienda,
  sistemaTenedores,
  sistemaDeudaAjena,
  sistemaProyectos,
  sistemaEfectos,
  sistemaServicios,
  sistemaGestos,
  sistemaDiscursos,
  sistemaOpinion,
  sistemaGrupos,
  sistemaReuniones,
  sistemaAlertas,
  sistemaAsesores,
  sistemaInforme,
];
const bucle = arrancarBucle(crearMotor({ ahora: () => performance.now(), sistemas }), {
  enviar: (mensaje) => ambito.postMessage(mensaje),
  ahora: () => performance.now(),
  programar: (accion, ms) => setTimeout(accion, ms),
  cancelar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
});

ambito.onmessage = (evento) => bucle.atender(evento.data);
