/**
 * Lo que deciden los gobiernos de la IA (tarea f23-t2; decisión del jugador, 22/12/2026: que a un
 * país le vaya mal por sus malas decisiones, no porque el juego lo diga).
 *
 * - Cada país aprueba leyes de sus ministerios. Unos meses después se ve cómo ha salido cada una:
 *   bien, a medias o mal. Depende del servicio de ese ministerio (que sube y baja con lo que se
 *   gasta), de lo arriesgada que sea y de la suerte. Nada está escrito: un país mal gobernado puede
 *   acertar, y uno bueno, equivocarse.
 * - Cada enero decide su postura ante el presupuesto: prudente, laxa o de derroche.
 * - Vigilado desde fuera (un rescate del FMI o una ayuda con condiciones), se equivoca menos.
 * - En el país del jugador decide el jugador.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/decisiones-ia.json.
 */
import { ayudaActiva } from './acreedores';
import {
  anotar,
  conDatos,
  cambiarPopularidad,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
  type Previsto,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/decisiones-ia.json';
import type { MercadoDeuda } from './deuda';
import { pibNominal } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { notaDelMinistro } from './ministros';
import type { Sistema } from './motor';
import type { Votacion } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import type { HechoMoneda } from './moneda';
import type { HechoBanco } from './politica-monetaria';
import type { Ministerio } from './presupuesto';

/** Cómo hace la IA el presupuesto de un año. */
export type Postura = 'prudente' | 'laxo' | 'derroche';

export type TipoLey = keyof typeof config.leyes;
export const LEYES = Object.keys(config.leyes) as TipoLey[];
/** Lo que decide con su presupuesto, su deuda y los demás países. */
export const DECISIONES_HACIENDA = {
  austeridad: 'economia',
  electoralista: 'economia',
  rescate: 'economia',
  impago: 'economia',
  ayudaExterior: 'exteriores',
  // Los impuestos en el Parlamento (src/sim/parlamento.ts).
  impuestosAprobados: 'economia',
  impuestosRechazados: 'economia',
  impuestosDecreto: 'economia',
  impuestoNuevo: 'economia',
  // Los tipos de interés y el banco central (src/sim/politica-monetaria.ts).
  tiposSuben: 'economia',
  tiposBajan: 'economia',
  peticionLograda: 'economia',
  peticionRechazada: 'economia',
  dineroNuevo: 'economia',
  gobernadorNuevo: 'economia',
  gobernadorSustituido: 'economia',
  bancoIntervenido: 'economia',
  bancoIndependiente: 'economia',
  leyBancoRechazada: 'economia',
  // La moneda (src/sim/moneda.ts y politica-cambiaria.ts).
  monedaHundida: 'economia',
  monedaDevaluada: 'economia',
  monedaRevaluada: 'economia',
  monedaFlota: 'economia',
  monedaFija: 'economia',
  controlesCapital: 'economia',
  corralito: 'economia',
  controlesFin: 'economia',
  // Dejar de compartir la moneda (src/sim/salida-union.ts).
  salidaAprobada: 'economia',
  salidaRechazada: 'economia',
  salidaCancelada: 'economia',
  salidaUnion: 'economia',
  // La regulación de los bancos (src/sim/regulacion.ts).
  creditoFrenado: 'economia',
  creditoLiberado: 'economia',
  // Las crisis de los bancos (src/sim/contagio.ts y politica-bancaria.ts).
  contagio: 'economia',
  exposicionReducida: 'economia',
  garantiaAhorros: 'economia',
  garantiaRetirada: 'economia',
  prestamoBancos: 'economia',
  prestamoPerdido: 'economia',
  // La banca pública y la bolsa (src/sim/banca-publica.ts e inversion.ts).
  bancaPublica: 'economia',
  bancaPublicaMenos: 'economia',
  accionesCompradas: 'economia',
  accionesVendidas: 'economia',
  bancoVendido: 'economia',
  // Los acuerdos de crédito (src/sim/credito-dirigido.ts).
  acuerdoCredito: 'economia',
  acuerdoTerminado: 'economia',
  // El Estado, socio de los bancos (src/sim/socio-bancos.ts).
  parteComprada: 'economia',
  parteVendida: 'economia',
  ordenBanco: 'economia',
  // El centro financiero (src/sim/centro-financiero.ts).
  centroFinanciero: 'economia',
  centroHuye: 'economia',
  // Los cambios en el Gobierno (src/sim/ministros.ts).
  ministroNombrado: 'presidencia',
  ministroCesado: 'presidencia',
  ministroDimite: 'presidencia',
  nombramientoRechazado: 'presidencia',
  remodelacion: 'presidencia',
  filtracion: 'presidencia',
  escandaloMinistro: 'presidencia',
  conspiracion: 'presidencia',
} as const satisfies Record<string, Ministerio>;
export type TipoDecision = TipoLey | keyof typeof DECISIONES_HACIENDA;

export type ResultadoLey = 'bien' | 'regular' | 'mal';

interface DefinicionLey {
  ministerio: Ministerio;
  peso: number;
  riesgo: number;
  coste: number;
  popularidad: number;
  cuando?: 'paro' | 'inflacion' | 'malServicio';
  protesta?: number;
}
export const LEY = config.leyes as Record<TipoLey, DefinicionLey>;

/** Una ley aprobada de la que aún no se sabe el resultado. */
export interface LeyEnMarcha {
  id: string;
  tipo: TipoLey;
  /** Cuándo se aprobó y cuándo se sabrá cómo ha salido. */
  fecha: string;
  resuelve: string;
}

/** ¿Está vigilado desde fuera? (Un rescate del FMI o una ayuda con objetivo de déficit.) */
export function tutelado(mercado: Pick<MercadoDeuda, 'programa' | 'ayuda'> | null): boolean {
  if (!mercado) return false;
  if (mercado.programa?.tipo === 'fmi') return true;
  return ayudaActiva(mercado.ayuda) && mercado.ayuda!.objetivoDeficit !== null;
}

/** Cómo sale una ley, según el servicio de su ministerio, su riesgo, la tutela y la suerte. */
export function resultadoDe(
  tipo: TipoLey,
  servicio: number,
  vigilado: boolean,
  azar: Azar,
  /** Lo que suma o resta quien la lleva (src/sim/ministros.ts). */
  extra = 0,
): ResultadoLey {
  const { nota } = config;
  const puntos =
    nota.base +
    (nota.porServicio * servicio) / 100 +
    LEY[tipo].riesgo +
    (vigilado ? nota.tutela : 0) +
    extra +
    nota.azar * azar.normal();
  if (puntos >= nota.bien) return 'bien';
  return puntos < nota.mal ? 'mal' : 'regular';
}

/** Una ley al azar: unas se eligen más si hay paro, inflación o malos servicios. */
export function elegirLey(estado: PaisConDatos, azar: Azar): TipoLey {
  const pesos = LEYES.map((tipo) => {
    const ley = LEY[tipo];
    if (ley.cuando === 'paro') {
      return ley.peso * (1 + config.porParo * Math.max(0, estado.economia.paro - 0.08) * 10);
    }
    if (ley.cuando === 'inflacion') {
      return (
        ley.peso * (0.3 + config.porInflacion * Math.max(0, estado.economia.inflacion - 0.05) * 10)
      );
    }
    if (ley.cuando === 'malServicio') {
      return ley.peso * Math.exp((50 - servicioDe(estado, ley.ministerio)) / config.malServicio);
    }
    return ley.peso;
  });
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  for (const [i, peso] of pesos.entries()) {
    resto -= peso;
    if (resto < 0) return LEYES[i]!;
  }
  return LEYES.at(-1)!;
}

/** Anota una decisión en el historial del país. */
export function anotarDecision(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  datos: {
    fecha: string;
    coste?: number;
    popularidad?: number;
    resuelve?: string;
    votacion?: Votacion;
    /** El dinero creado (dólares). */
    dinero?: number;
    banco?: HechoBanco;
    moneda?: HechoMoneda;
    regulacion?: Acontecimiento['regulacion'];
    ministros?: Acontecimiento['ministros'];
    /** De 1 a 5 (sin decirlo, 3 en lo de Hacienda y 2 en las leyes). */
    intensidad?: number;
  },
): Acontecimiento {
  const estado = partida.paises[pais]!;
  const hecho: Acontecimiento = {
    id: `h${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    tipo,
    pais,
    fecha: datos.fecha,
    lugar: 0,
    intensidad: datos.intensidad ?? (tipo in DECISIONES_HACIENDA ? 3 : 2),
    fallecidos: 0,
    danos: 0,
    coste: Math.round(datos.coste ?? 0),
    pib: 0,
    popularidad: datos.popularidad ?? 0,
    ...(datos.resuelve ? { resuelve: datos.resuelve } : {}),
    ...(datos.votacion ? { votacion: datos.votacion } : {}),
    ...(datos.dinero ? { dinero: Math.round(datos.dinero) } : {}),
    ...(datos.banco ? { banco: datos.banco } : {}),
    ...(datos.moneda ? { moneda: datos.moneda } : {}),
    ...(datos.regulacion ? { regulacion: datos.regulacion } : {}),
    ...(datos.ministros ? { ministros: datos.ministros } : {}),
  };
  cambiarPopularidad(estado, hecho.id, hecho.popularidad);
  anotar(partida, hecho);
  return hecho;
}

/** Aprueba una ley: cuesta dinero, gusta más o menos y se sabrá cómo sale en unos meses. */
export function aprobarLey(
  partida: Partida,
  pais: string,
  tipo: TipoLey,
  fecha: string,
  azar: Azar,
): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return;
  const ley = LEY[tipo];
  const coste = ley.coste * pibNominal(estado.economia);
  estado.tesoreria -= coste;
  const [min, max] = config.mesesResultado as [number, number];
  const resuelve = sumarMeses(fecha, azar.entero(min, max));
  const { id } = anotarDecision(partida, pais, tipo, {
    fecha,
    coste,
    popularidad: ley.popularidad,
    resuelve,
  });
  estado.leyes = [...(estado.leyes ?? []), { id, tipo, fecha, resuelve }];
  // Algunas acaban en una huelga unos días después.
  if (azar.probabilidad(ley.protesta ?? 0)) {
    const huelga: Previsto = {
      tipo: 'huelga',
      pais,
      fecha: sumarDias(fecha, azar.entero(5, 25)),
      lugar: 0,
      intensidad: azar.entero(2, 4),
    };
    partida.previstos = [...(partida.previstos ?? []), huelga].sort((a, b) =>
      a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0,
    );
  }
}

/** Se ve cómo ha salido una ley: cambia la productividad, la popularidad y su ministerio. */
export function resolverLey(
  partida: Partida,
  pais: string,
  ley: LeyEnMarcha,
  fecha: string,
  azar: Azar,
): ResultadoLey | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return null;
  const { ministerio } = LEY[ley.tipo];
  const resultado = resultadoDe(
    ley.tipo,
    servicioDe(estado, ministerio),
    tutelado(estado.mercado),
    azar,
    notaDelMinistro(estado, ministerio, fecha),
  );
  const efecto = config.resultados[resultado];
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    {
      de: ley.id,
      meses: efecto.meses,
      productividad: efecto.productividad / efecto.meses,
      capital: 0,
      popularidad: 0,
    },
  ];
  cambiarPopularidad(estado, ley.id, efecto.popularidad);
  const { servicios } = estado.presupuesto;
  if (servicios) {
    servicios.calidad[ministerio] = Math.min(
      98,
      Math.max(3, servicios.calidad[ministerio] + efecto.servicio),
    );
  }
  // En el historial, la ley con su resultado (en el día en que se sabe).
  const aprobada = estado.historial?.find((h) => h.id === ley.id);
  estado.historial = estado.historial?.filter((h) => h.id !== ley.id);
  anotar(partida, {
    id: ley.id,
    tipo: ley.tipo,
    pais,
    lugar: 0,
    intensidad: 2,
    fallecidos: 0,
    danos: 0,
    coste: aprobada?.coste ?? 0,
    fecha,
    aprobada: ley.fecha,
    resultado,
    pib: efecto.productividad,
    popularidad: efecto.popularidad,
  });
  return resultado;
}

/** La postura de la IA ante el presupuesto de un año. */
export function posturaDe(estado: EstadoPais, azar: Azar): Postura {
  if (tutelado(estado.mercado)) return 'prudente';
  const p = config.presupuesto;
  const servicio = servicioDe(estado, 'economia');
  const derroche = Math.max(0.01, p.derroche - p.derrocheBaja * servicio);
  const laxo = Math.max(0.04, p.laxo - p.laxoBaja * servicio);
  const suerte = azar.siguiente();
  if (suerte < derroche) return 'derroche';
  return suerte < derroche + laxo ? 'laxo' : 'prudente';
}

/** Sistema de las decisiones de la IA: cada mes, antes de la economía. */
export const sistemaDecisiones: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const { fecha } = paso;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (pais === partida.jugador.paisId || !conDatos(estado)) continue;
      const salen = (estado.leyes ?? []).filter((ley) => ley.resuelve <= fecha);
      if (salen.length > 0) {
        estado.leyes = estado.leyes!.filter((ley) => ley.resuelve > fecha);
        for (const ley of salen) resolverLey(partida, pais, ley, fecha, azar);
      }
      if (
        (estado.leyes?.length ?? 0) < config.enMarcha &&
        azar.probabilidad(config.leyesAlAnio / 12)
      ) {
        aprobarLey(partida, pais, elegirLey(estado, azar), fecha, azar);
      }
      if (fecha.slice(5, 7) === '01') estado.postura = posturaDe(estado, azar);
    }
  }
};
