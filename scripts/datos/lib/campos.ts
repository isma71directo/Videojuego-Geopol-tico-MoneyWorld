/**
 * Catálogo de campos del conjunto final: de qué fuente sale cada uno, cómo se combina
 * cuando un país de 2010 son hoy varios, qué valor de respaldo se usa si falta y entre
 * qué límites es creíble.
 */
import type { GrupoCampo } from '../../../src/datos/paises.ts';

/** Archivo intermedio de fuentes/datos/ del que sale un indicador. */
export type Archivo =
  | 'bm'
  | 'fmi'
  | 'fiscal'
  | 'onu'
  | 'presupuesto'
  | 'ocde'
  | 'gobernanza'
  | 'desigualdad'
  | 'divisas'
  | 'bancos'
  | 'extraordinario'
  | 'energia'
  | 'emisiones'
  | 'recursos'
  | 'superficie';

/** Sigla de cada archivo en el campo «origen». */
export const SIGLA: Record<Archivo, string> = {
  bm: 'BM',
  fmi: 'FMI',
  fiscal: 'FMI',
  onu: 'ONU',
  presupuesto: 'BM',
  ocde: 'OCDE',
  gobernanza: 'BM',
  desigualdad: 'BM',
  divisas: 'BM',
  bancos: 'BM',
  extraordinario: 'Eurostat',
  energia: 'OWID',
  emisiones: 'OWID',
  recursos: 'OWID',
  superficie: 'OWID',
};

export type Agregacion = 'suma' | 'media-poblacion' | 'media-pib';

export type Respaldo =
  /** Sin estimación: el campo queda vacío. */
  | 'ninguno'
  /** Mediana de los países de su misma región y nivel de renta. */
  | 'mediana'
  /** Mediana por habitante de su grupo, multiplicada por su población. */
  | 'per-capita'
  /** Se supone 0 (p. ej. un microestado sin producción de carbón). */
  | 'cero'
  /** Superficie medida en el mapa (territorios sin dato oficial de superficie). */
  | 'mapa';

export interface Campo {
  clave: string;
  nombre: string;
  unidad: string;
  grupo: GrupoCampo;
  /** Fuentes por orden de preferencia; `factor` convierte a la unidad del campo. */
  fuentes: { archivo: Archivo; indicador: string; factor?: number }[];
  /** Años por orden de preferencia (por defecto 2010, 2009, 2008). */
  anios?: number[];
  agregacion: Agregacion;
  respaldo: Respaldo;
  /** Límites imposibles de superar: fuera de ellos el dato es un error. */
  limites: [number, number];
  /** Rango habitual: fuera de él el valor se lista en el informe para revisarlo. */
  habitual?: [number, number];
  /** La fuente solo lista productores: no figurar equivale a 0 (dato, no estimación). */
  ausenteEsCero?: boolean;
  /** La fuente no tiene el año del escenario: cualquier valor suyo es una estimación. */
  soloOtroAnio?: boolean;
}

const ANIOS_AMPLIOS = [2010, 2009, 2011, 2008, 2012, 2007, 2006, 2005];
const PORCENTAJE: [number, number] = [0, 100];
const ENERGIA: [number, number] = [0, 6000];

const bm = (indicador: string) => ({ archivo: 'bm' as const, indicador });
const onu = (indicador: string) => ({ archivo: 'onu' as const, indicador });

/** Una de las siete ramas de actividad de la ONU (tarea f15-t1), en % del valor añadido. */
function rama(clave: string, nombre: string, habitual: [number, number]): Campo {
  return {
    clave,
    nombre,
    unidad: '% del valor añadido',
    grupo: 'economia',
    fuentes: [onu(clave)],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: PORCENTAJE,
    habitual,
  };
}

/** Una parte de la demanda (tarea f15-t1), en % del PIB. */
function demanda(
  clave: string,
  nombre: string,
  limites: [number, number],
  habitual: [number, number],
): Campo {
  return {
    clave,
    nombre,
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [onu(clave)],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites,
    habitual,
  };
}
const presupuesto = (indicador: string) => ({ archivo: 'presupuesto' as const, indicador });

/** Una parte de los ingresos o del gasto públicos (tarea f17-t1), en % del total. */
function partePresupuesto(clave: string, nombre: string, unidad: string): Campo {
  return {
    clave,
    nombre,
    unidad,
    grupo: 'estado',
    fuentes: [presupuesto(clave)],
    anios: ANIOS_AMPLIOS,
    agregacion: 'media-pib',
    respaldo: 'mediana',
    // Puede ser algo negativa: devoluciones mayores que lo recaudado (Ghana, Hungría, Rusia). El
    // motor la toma como 0.
    limites: [-20, 100],
    habitual: [0, 100],
  };
}

const fmi = (indicador: string, factor?: number) => ({
  archivo: 'fmi' as const,
  indicador,
  factor,
});

function energia(clave: string, nombre: string, respaldo: Respaldo): Campo {
  return {
    clave,
    nombre,
    unidad: 'TWh',
    grupo: 'energia',
    fuentes: [{ archivo: 'energia', indicador: clave }],
    agregacion: 'suma',
    respaldo,
    // La energía primaria y la producción de combustibles superan con mucho a la electricidad.
    limites: /^(consumoEnergiaPrimaria|produccion)/.test(clave) ? [0, 40000] : ENERGIA,
  };
}

function produccionMineral(mineral: string, nombre: string): Campo {
  return {
    clave: `produccion${mineral}`,
    nombre: `Producción minera de ${nombre}`,
    unidad: 'toneladas',
    grupo: 'recursos',
    fuentes: [{ archivo: 'recursos', indicador: `produccion${mineral}` }],
    agregacion: 'suma',
    respaldo: 'ninguno',
    limites: [0, 1e9],
    ausenteEsCero: true,
  };
}

function reservasMineral(mineral: string, nombre: string): Campo {
  return {
    clave: `reservas${mineral}`,
    nombre: `Reservas de ${nombre}`,
    unidad: 'toneladas',
    grupo: 'recursos',
    fuentes: [{ archivo: 'recursos', indicador: `reservas${mineral}` }],
    anios: [2022, 2023, 2024, 2025],
    agregacion: 'suma',
    respaldo: 'ninguno',
    limites: [0, 1e12],
    soloOtroAnio: true,
  };
}

export const CAMPOS: Campo[] = [
  // ── Demografía ──
  {
    clave: 'poblacion',
    nombre: 'Población',
    unidad: 'habitantes',
    grupo: 'demografia',
    fuentes: [
      bm('poblacion'),
      fmi('poblacion', 1e6),
      { archivo: 'energia', indicador: 'poblacion' },
    ],
    agregacion: 'suma',
    respaldo: 'ninguno',
    limites: [100, 2e9],
  },
  {
    clave: 'superficie',
    nombre: 'Superficie terrestre',
    unidad: 'km²',
    grupo: 'demografia',
    fuentes: [{ archivo: 'superficie', indicador: 'superficie' }],
    anios: [2010, 2009, 2011, 2008, 2012],
    agregacion: 'suma',
    respaldo: 'mapa',
    limites: [0.1, 17_500_000],
  },
  // ── Economía ──
  {
    clave: 'pib',
    nombre: 'PIB',
    unidad: 'US$ corrientes',
    grupo: 'economia',
    fuentes: [bm('pib'), fmi('pib', 1e9)],
    agregacion: 'suma',
    respaldo: 'per-capita',
    limites: [1e6, 3e13],
  },
  {
    clave: 'crecimientoPib',
    nombre: 'Crecimiento del PIB real',
    unidad: '% anual',
    grupo: 'economia',
    fuentes: [bm('crecimientoPib'), fmi('crecimientoPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [-60, 100],
    habitual: [-10, 15],
  },
  {
    clave: 'agriculturaPib',
    nombre: 'Agricultura, silvicultura y pesca',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [bm('agriculturaPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: PORCENTAJE,
  },
  {
    clave: 'industriaPib',
    nombre: 'Industria y construcción',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [bm('industriaPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: PORCENTAJE,
  },
  {
    clave: 'serviciosPib',
    nombre: 'Servicios',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [bm('serviciosPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: PORCENTAJE,
  },
  {
    clave: 'paro',
    nombre: 'Paro',
    unidad: '% de la población activa',
    grupo: 'economia',
    fuentes: [bm('paro'), fmi('paro')],
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: [0, 70],
    habitual: [0, 30],
  },
  {
    clave: 'inflacion',
    nombre: 'Inflación',
    unidad: '% anual',
    grupo: 'economia',
    fuentes: [bm('inflacion'), fmi('inflacion')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [-30, 1000],
    habitual: [-5, 30],
  },
  {
    clave: 'comercioPib',
    nombre: 'Comercio exterior (exportaciones más importaciones)',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [bm('comercioPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 600],
  },
  {
    clave: 'cuentaCorrientePib',
    nombre: 'Balanza por cuenta corriente',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [fmi('cuentaCorrientePib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [-300, 300],
    habitual: [-40, 40],
  },
  // ── Economía por ramas y demanda (tarea f15-t1, decisión del jugador: siete sectores) ──
  rama('vabAgricultura', 'Agricultura, ganadería y pesca', [0, 60]),
  rama('vabMineriaEnergia', 'Minería y energía', [0, 70]),
  rama('vabManufactura', 'Industria manufacturera', [0, 45]),
  rama('vabConstruccion', 'Construcción', [0, 25]),
  rama('vabComercio', 'Comercio, hostelería y turismo', [0, 40]),
  rama('vabTransporte', 'Transporte y comunicaciones', [0, 30]),
  rama('vabOtrosServicios', 'Otros servicios', [5, 85]),
  demanda('consumoHogaresPib', 'Consumo de los hogares', [0, 250], [20, 110]),
  // Hasta el 150 %: Timor Oriental (2010) gasta el fondo del petróleo sobre un PIB sin petróleo.
  demanda('consumoPublicoPib', 'Consumo público', [0, 150], [3, 40]),
  demanda('inversionPib', 'Inversión (formación bruta de capital)', [-20, 150], [5, 60]),
  demanda('exportacionesPib', 'Exportaciones de bienes y servicios', [0, 400], [2, 150]),
  demanda('importacionesPib', 'Importaciones de bienes y servicios', [0, 400], [5, 150]),
  // ── Estado ──
  {
    clave: 'deudaPib',
    nombre: 'Deuda pública',
    unidad: '% del PIB',
    grupo: 'estado',
    // El FMI mide todas las administraciones; el Banco Mundial, solo el gobierno central.
    fuentes: [fmi('deudaPib'), bm('deudaPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 400],
    habitual: [0, 150],
  },
  {
    clave: 'saldoFiscalPib',
    nombre: 'Saldo fiscal (superávit o déficit público)',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [fmi('saldoFiscalPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [-80, 80],
    habitual: [-15, 15],
  },
  // Fase 10: tesorería inicial provisional y, más adelante, el presupuesto.
  {
    clave: 'ingresosPublicosPib',
    nombre: 'Ingresos públicos',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [{ archivo: 'fiscal', indicador: 'ingresosPublicosPib' }],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 150],
    habitual: [5, 60],
  },
  {
    clave: 'gastoPublicoPib',
    nombre: 'Gasto público',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [{ archivo: 'fiscal', indicador: 'gastoPublicoPib' }],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 150],
    habitual: [5, 65],
  },
  {
    clave: 'gastoSanidadPib',
    nombre: 'Gasto en sanidad',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [bm('gastoSanidadPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 40],
  },
  {
    clave: 'gastoEducacionPib',
    nombre: 'Gasto público en educación',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [bm('gastoEducacionPib')],
    anios: ANIOS_AMPLIOS,
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 40],
  },
  {
    clave: 'gastoDefensaPib',
    nombre: 'Gasto militar',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [bm('gastoDefensaPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 40],
    habitual: [0, 10],
  },
  // Fase 17: de qué se nutren los ingresos y en qué se va el gasto (Banco Mundial, a partir de
  // las estadísticas de finanzas públicas del FMI; 26-bm-presupuesto.ts).
  partePresupuesto(
    'ingresosRenta',
    'Impuestos sobre la renta y los beneficios',
    '% de los ingresos',
  ),
  partePresupuesto('ingresosConsumo', 'Impuestos sobre bienes y servicios', '% de los ingresos'),
  partePresupuesto('ingresosCotizaciones', 'Cotizaciones sociales', '% de los ingresos'),
  partePresupuesto('ingresosComercio', 'Aranceles e impuestos al comercio', '% de los ingresos'),
  partePresupuesto('ingresosOtrosImpuestos', 'Otros impuestos', '% de los ingresos'),
  partePresupuesto('ingresosOtros', 'Ayudas recibidas y otros ingresos', '% de los ingresos'),
  partePresupuesto('gastoSueldos', 'Sueldos públicos', '% del gasto'),
  partePresupuesto('gastoCompras', 'Compras de bienes y servicios', '% del gasto'),
  partePresupuesto('gastoIntereses', 'Intereses de la deuda', '% del gasto'),
  partePresupuesto('gastoTransferencias', 'Subvenciones y transferencias', '% del gasto'),
  partePresupuesto('gastoOtros', 'Otros gastos', '% del gasto'),
  {
    clave: 'inversionPublicaPib',
    nombre: 'Inversión pública',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [presupuesto('inversionPublicaPib')],
    anios: ANIOS_AMPLIOS,
    agregacion: 'media-pib',
    respaldo: 'mediana',
    // Neta: puede ser negativa si el Estado vende más activos de los que compra.
    limites: [-20, 40],
    habitual: [-1, 15],
  },
  {
    clave: 'gastoSanidadPublicoPib',
    nombre: 'Gasto sanitario público',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [presupuesto('gastoSanidadPublicoPib')],
    agregacion: 'media-pib',
    respaldo: 'mediana',
    limites: [0, 30],
  },
  // Ajuste f20-a1: lo que se gastó una sola vez (28-eurostat-extraordinario.ts).
  {
    clave: 'gastoExtraordinarioPib',
    nombre: 'Gasto público extraordinario (rescates bancarios y otras operaciones de una sola vez)',
    unidad: '% del PIB',
    grupo: 'estado',
    fuentes: [{ archivo: 'extraordinario', indicador: 'gastoExtraordinarioPib' }],
    // Solo vale el de 2010: el de otro año no dice nada de este.
    anios: [2010],
    agregacion: 'media-pib',
    // Solo los países de Eurostat: de los demás no se sabe (y no se estima).
    respaldo: 'ninguno',
    limites: [0, 60],
    habitual: [0, 5],
  },
  // Fase 18: riesgo país (27-riesgo-pais.ts).
  {
    clave: 'tipoBono10',
    nombre: 'Tipo de interés del bono público a 10 años',
    unidad: '% anual',
    grupo: 'estado',
    fuentes: [{ archivo: 'ocde', indicador: 'tipoBono10' }],
    agregacion: 'media-pib',
    // Solo los 40 países de la OCDE: los demás lo calcula el juego (fórmula de la prima).
    respaldo: 'ninguno',
    limites: [-5, 60],
    habitual: [0, 15],
  },
  {
    clave: 'estabilidadPolitica',
    nombre: 'Estabilidad política y ausencia de violencia (WGI)',
    // Escala actual del Banco Mundial (0 = media mundial; Alemania 2010, 16,7; Yemen, −50,9).
    unidad: 'índice WGI (0 = media mundial)',
    grupo: 'estado',
    fuentes: [{ archivo: 'gobernanza', indicador: 'estabilidadPolitica' }],
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: [-100, 100],
  },
  // Fase 27: la moneda (31-divisas.ts). Lo que falta lo pone el juego (src/sim/config/moneda.json).
  {
    clave: 'tipoCambio',
    nombre: 'Tipo de cambio oficial',
    unidad: 'moneda local por dólar',
    grupo: 'economia',
    fuentes: [{ archivo: 'divisas', indicador: 'tipoCambio' }],
    agregacion: 'media-pib',
    respaldo: 'ninguno',
    limites: [0.1, 1e11],
  },
  {
    clave: 'reservasDivisas',
    nombre: 'Reservas de divisas y oro',
    unidad: 'dólares',
    grupo: 'economia',
    fuentes: [{ archivo: 'divisas', indicador: 'reservasDivisas' }],
    // El cierre de 2009: con ellas empieza 2010.
    anios: [2009, 2010, 2008, 2011],
    agregacion: 'suma',
    respaldo: 'ninguno',
    limites: [0, 1e13],
  },
  {
    clave: 'deudaExteriorPublica',
    nombre: 'Deuda exterior pública',
    unidad: 'dólares',
    grupo: 'estado',
    fuentes: [{ archivo: 'divisas', indicador: 'deudaExteriorPublica' }],
    anios: [2009, 2010, 2008, 2011],
    agregacion: 'suma',
    respaldo: 'ninguno',
    limites: [0, 1e13],
  },
  // Fase 28: los bancos y la bolsa (32-bancos.ts). Lo que falta lo pone el juego (src/sim/config/banca.json).
  {
    clave: 'creditoPrivadoPib',
    nombre: 'Crédito al sector privado',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [{ archivo: 'bancos', indicador: 'creditoPrivadoPib' }],
    anios: [2009, 2010, 2008, 2011],
    agregacion: 'media-pib',
    respaldo: 'ninguno',
    limites: [0, 400],
    habitual: [1, 250],
  },
  {
    clave: 'capitalBancos',
    nombre: 'Capital de los bancos',
    unidad: '% de sus activos',
    grupo: 'economia',
    fuentes: [{ archivo: 'bancos', indicador: 'capitalBancos' }],
    anios: [2009, 2010, 2008, 2011],
    agregacion: 'media-pib',
    respaldo: 'ninguno',
    limites: [-20, 60],
    habitual: [2, 30],
  },
  {
    clave: 'morosidadBancos',
    nombre: 'Créditos que no se pagan',
    unidad: '% de los créditos',
    grupo: 'economia',
    fuentes: [{ archivo: 'bancos', indicador: 'morosidadBancos' }],
    anios: [2009, 2010, 2008, 2011],
    agregacion: 'media-pib',
    respaldo: 'ninguno',
    limites: [0, 80],
    habitual: [0, 40],
  },
  {
    clave: 'capitalizacionBolsaPib',
    nombre: 'Valor en bolsa de las empresas del país',
    unidad: '% del PIB',
    grupo: 'economia',
    fuentes: [{ archivo: 'bancos', indicador: 'capitalizacionBolsaPib' }],
    anios: [2009, 2010, 2008, 2011],
    agregacion: 'media-pib',
    respaldo: 'ninguno',
    limites: [0, 2000],
    habitual: [0, 300],
  },
  {
    clave: 'poblacionMayor65',
    nombre: 'Población de 65 años o más',
    unidad: '% de la población',
    grupo: 'demografia',
    fuentes: [presupuesto('poblacionMayor65')],
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: [0, 50],
  },
  {
    clave: 'efectivosMilitares',
    nombre: 'Personal de las fuerzas armadas',
    unidad: 'personas',
    grupo: 'estado',
    fuentes: [bm('efectivosMilitares')],
    agregacion: 'suma',
    respaldo: 'per-capita',
    limites: [0, 5e6],
  },
  // ── Sociedad ──
  {
    clave: 'esperanzaVida',
    nombre: 'Esperanza de vida al nacer',
    unidad: 'años',
    grupo: 'sociedad',
    fuentes: [bm('esperanzaVida')],
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: [25, 90],
  },
  {
    clave: 'alfabetizacion',
    nombre: 'Alfabetización de adultos',
    unidad: '%',
    grupo: 'sociedad',
    fuentes: [bm('alfabetizacion')],
    anios: ANIOS_AMPLIOS,
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: PORCENTAJE,
  },
  {
    clave: 'gini',
    nombre: 'Desigualdad (índice de Gini)',
    unidad: 'de 0 (todos igual) a 100',
    grupo: 'sociedad',
    // Se mide pocas veces: el año más cercano a 2010 (30-desigualdad.ts).
    fuentes: [{ archivo: 'desigualdad', indicador: 'gini' }],
    anios: Array.from({ length: 29 }, (_, i) => 1995 + i).sort(
      (a, b) => Math.abs(a - 2010) - Math.abs(b - 2010) || a - b,
    ),
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: [15, 75],
    habitual: [24, 62],
  },
  {
    clave: 'accesoElectricidad',
    nombre: 'Acceso a la electricidad',
    unidad: '% de la población',
    grupo: 'sociedad',
    fuentes: [bm('accesoElectricidad')],
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: PORCENTAJE,
  },
  {
    clave: 'usuariosInternet',
    nombre: 'Usuarios de internet',
    unidad: '% de la población',
    grupo: 'sociedad',
    fuentes: [bm('usuariosInternet')],
    agregacion: 'media-poblacion',
    respaldo: 'mediana',
    limites: PORCENTAJE,
  },
  // ── Energía ──
  energia('generacionElectrica', 'Generación eléctrica', 'per-capita'),
  energia('demandaElectrica', 'Demanda eléctrica', 'per-capita'),
  {
    ...energia('importacionesNetasElectricidad', 'Importaciones netas de electricidad', 'cero'),
    limites: [-500, 500],
  },
  energia('elecCarbon', 'Electricidad de carbón', 'cero'),
  energia('elecGas', 'Electricidad de gas', 'cero'),
  energia('elecPetroleo', 'Electricidad de petróleo y fuel', 'cero'),
  energia('elecNuclear', 'Electricidad nuclear', 'cero'),
  energia('elecHidraulica', 'Electricidad hidráulica', 'cero'),
  energia('elecEolica', 'Electricidad eólica', 'cero'),
  energia('elecSolar', 'Electricidad solar', 'cero'),
  energia('elecBiomasa', 'Electricidad de biomasa', 'cero'),
  energia('elecOtrasRenovables', 'Electricidad de otras renovables', 'cero'),
  energia('consumoEnergiaPrimaria', 'Consumo de energía primaria', 'per-capita'),
  energia('produccionCarbon', 'Producción de carbón', 'cero'),
  energia('produccionPetroleo', 'Producción de petróleo', 'cero'),
  energia('produccionGas', 'Producción de gas natural', 'cero'),
  // ── Emisiones ──
  {
    clave: 'co2',
    nombre: 'Emisiones de CO₂',
    unidad: 'millones de toneladas',
    grupo: 'emisiones',
    fuentes: [{ archivo: 'emisiones', indicador: 'co2' }],
    agregacion: 'suma',
    respaldo: 'per-capita',
    limites: [0, 15000],
  },
  {
    clave: 'co2Acumulado',
    nombre: 'CO₂ acumulado desde 1750',
    unidad: 'millones de toneladas',
    grupo: 'emisiones',
    fuentes: [{ archivo: 'emisiones', indicador: 'co2Acumulado' }],
    agregacion: 'suma',
    respaldo: 'per-capita',
    limites: [0, 500000],
  },
  {
    clave: 'gasesInvernadero',
    nombre: 'Gases de efecto invernadero',
    unidad: 'millones de toneladas de CO₂ equivalente',
    grupo: 'emisiones',
    fuentes: [{ archivo: 'emisiones', indicador: 'gasesInvernadero' }],
    agregacion: 'suma',
    respaldo: 'per-capita',
    limites: [-500, 15000],
  },
  // ── Recursos ──
  {
    clave: 'reservasPetroleo',
    nombre: 'Reservas probadas de petróleo',
    unidad: 'millones de barriles',
    grupo: 'recursos',
    fuentes: [{ archivo: 'recursos', indicador: 'reservasPetroleo' }],
    agregacion: 'suma',
    respaldo: 'cero',
    limites: [0, 400000],
  },
  {
    clave: 'reservasGas',
    nombre: 'Reservas probadas de gas natural',
    unidad: 'miles de millones de m³',
    grupo: 'recursos',
    fuentes: [{ archivo: 'recursos', indicador: 'reservasGas' }],
    agregacion: 'suma',
    respaldo: 'cero',
    limites: [0, 80000],
  },
  {
    clave: 'reservasCarbon',
    nombre: 'Reservas probadas de carbón',
    unidad: 'millones de toneladas',
    grupo: 'recursos',
    fuentes: [{ archivo: 'recursos', indicador: 'reservasCarbon' }],
    agregacion: 'suma',
    respaldo: 'cero',
    limites: [0, 400000],
  },
  produccionMineral('Cobre', 'cobre'),
  produccionMineral('Bauxita', 'bauxita'),
  produccionMineral('Litio', 'litio'),
  produccionMineral('Cobalto', 'cobalto'),
  produccionMineral('Oro', 'oro'),
  produccionMineral('Plata', 'plata'),
  produccionMineral('Fosfatos', 'roca fosfática'),
  produccionMineral('Uranio', 'uranio'),
  reservasMineral('Hierro', 'mineral de hierro'),
  reservasMineral('Cobre', 'cobre'),
  reservasMineral('Bauxita', 'bauxita'),
  reservasMineral('Niquel', 'níquel'),
  reservasMineral('Litio', 'litio'),
  reservasMineral('Cobalto', 'cobalto'),
  reservasMineral('TierrasRaras', 'tierras raras'),
  reservasMineral('Oro', 'oro'),
  reservasMineral('Plata', 'plata'),
  reservasMineral('Fosfatos', 'roca fosfática'),
];

/** Campos calculados a partir de otros (no salen de ninguna fuente). */
export const DERIVADOS: (Omit<Campo, 'fuentes' | 'agregacion' | 'respaldo'> & {
  de: [string, string];
  calcular: (a: number, b: number) => number;
})[] = [
  {
    clave: 'pibPerCapita',
    nombre: 'PIB per cápita',
    unidad: 'US$ corrientes',
    grupo: 'economia',
    de: ['pib', 'poblacion'],
    calcular: (pib, poblacion) => pib / poblacion,
    limites: [50, 300000],
  },
  {
    clave: 'densidad',
    nombre: 'Densidad de población',
    unidad: 'habitantes por km²',
    grupo: 'demografia',
    de: ['poblacion', 'superficie'],
    calcular: (poblacion, superficie) => poblacion / superficie,
    limites: [0, 30000],
  },
  {
    clave: 'co2PerCapita',
    nombre: 'Emisiones de CO₂ por habitante',
    unidad: 'toneladas',
    grupo: 'emisiones',
    de: ['co2', 'poblacion'],
    calcular: (co2, poblacion) => (co2 * 1e6) / poblacion,
    limites: [0, 100],
  },
];

/** Los tres grandes sectores, que deben sumar el 100 % del PIB. */
export const SECTORES = ['agriculturaPib', 'industriaPib', 'serviciosPib'];

/** Fuentes del mix eléctrico, que deben sumar la generación total. */
export const MIX_ELECTRICO = [
  'elecCarbon',
  'elecGas',
  'elecPetroleo',
  'elecNuclear',
  'elecHidraulica',
  'elecEolica',
  'elecSolar',
  'elecBiomasa',
  'elecOtrasRenovables',
];

/**
 * Umbrales del Banco Mundial para clasificar los países por su RNB per cápita de 2010
 * (clasificación del ejercicio 2012): bajo ≤ 1.005 $; medio-bajo ≤ 3.975 $;
 * medio-alto ≤ 12.275 $; alto por encima.
 */
export const UMBRALES_RENTA: [number, 'bajo' | 'medio-bajo' | 'medio-alto'][] = [
  [1005, 'bajo'],
  [3975, 'medio-bajo'],
  [12275, 'medio-alto'],
];
