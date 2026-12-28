/**
 * Lo que les pasa a los países (tarea f23-t1; decisión del jugador, 22/12/2026: a ningún país le va
 * mal porque sí, sino por sus catástrofes, crisis, protestas y malas decisiones).
 *
 * - Cada mes se sortea qué pasa en cada país, el del jugador incluido, y qué día. La probabilidad
 *   depende de su geografía (config/riesgos.json), de su tamaño, de la calidad del servicio que
 *   tendría que evitarlo y, en las protestas, del malestar.
 * - Al llegar su día hace daño: destruye capital, para parte de la producción, causa víctimas y
 *   cuesta dinero y popularidad. Con peores servicios, más.
 * - Lo que dura (rehacer lo destruido, volver a producir, el enfado) queda «en curso» y avanza
 *   cada mes. Todo se anota en el historial del país.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/acontecimientos.json.
 */
import type { PromesaPedida } from './promesas';
import type { Azar } from './azar';
import type { MedidaQuiebra } from './quiebra';
import type { TipoAccion } from './acciones-datos';
import type { ResultadoLey, TipoDecision, TipoLey } from './decisiones-ia';
import type { TipoEpidemia } from './epidemias';
import config from './config/acontecimientos.json';
import riesgos from './config/riesgos.json';
import { cambiarConfianza, golpear, pibNominal, type EconomiaPais, type Sector } from './economia';
import { sumarDias } from './efectos';
import { pesanLasNoticias, protestasVigiladas } from './efectos-secretos';
import { tentacion } from './efectos-impuestos';
import type { Sistema } from './motor';
import type { Fin } from './obras';
import type { Votacion } from './parlamento';
import type { TemaChoque } from './medidas';
import type { HechoInfra } from './decidir-infraestructuras';
import type { HechoEnergia } from './decidir-energia';
import { trasElCiberataque, type HechoTelecom } from './decidir-telecom';
import type { HechoVivienda } from './decidir-vivienda';
import type { HechoAgua } from './decidir-agua';
import type { HechoComercio } from './decidir-comercio';
import type { HechoEmpresa } from './decidir-empresas';
import { ganasDeIrse, irse, quienSeIria } from './traslados';
import type { HechoIndustria } from './decidir-industria';
import type { HechoTiendas } from './decidir-tiendas';
import type { HechoRamas } from './decidir-ramas';
import type { HechoRecursos } from './decidir-recursos';
import { conEnergia, riesgoNuclear } from './energia';
import { conAgua, notarElTiempo, riesgoPorLluvia } from './agua';
import { conTelecom, frenaElControl } from './telecom';
import { trasElAccidente } from './residuos';
import { dondeSeVa, riesgoDeApagon } from './precio-luz';
import type { HechoRegional } from './decidir-regiones';
import type { CambioFamilias, PoliticaFamilias } from './familias';
import type { CambioLaboral, PoliticaLaboral } from './laboral';
import type { CambioPensiones, PoliticaPensiones } from './pensiones';
import type { CambioEducacion, CambioPoliticaEducativa, SistemaEducativo } from './educacion';
import type { CambioPersonal, CambioSanidad, ModeloSanitario } from './sanidad';
import { convocarPorElPais, type HechoHuelga } from './huelgas';
import { malestarPorConvivencia, type CambioMigracion, type PoliticaMigratoria } from './migracion';
import type { CambioDeMinistro } from './ministros';
import type { HechoMoneda } from './moneda';
import type { HechoBanco } from './politica-monetaria';
import type { Peticion } from './quien-presta';
import type { HechoRefugiados } from './refugiados';
import type { HechoDiplomacia } from './decidir-diplomacia';
import type { HechoGesto } from './decidir-grupos';
import type { HechoDiscurso } from './decidir-opinion';
import type { HechoSecretos } from './decidir-secretos';
import type { HechoImagen } from './decidir-imagen';
import type { ClaveRegulacion } from './regulacion';
import type { EstadoPais, Partida } from './partida';
import { perderHabitantes } from './demografia';
import { habitantesDe, type Ministerio, type PresupuestoPais } from './presupuesto';
import { horaAbsoluta, momentoDe } from './reloj';
import type { OrdenBanco } from './socio-bancos';
import { atender, cerrarVencidas, type Emergencia } from './respuestas';
import { calidadObjetivo } from './servicios';
import { programar } from './sucesos';

export const CLASES = ['catastrofe', 'accidente', 'crisis', 'protesta', 'oportunidad'] as const;
export type Clase = (typeof CLASES)[number];

export type TipoAcontecimiento = keyof typeof config.tipos;
export const TIPOS = Object.keys(config.tipos) as TipoAcontecimiento[];
/** Los que pueden pasar por azar (una crisis de divisas empieza cuando faltan las reservas; la de la
 * vivienda, cuando estalla una burbuja). */
const AL_AZAR = TIPOS.filter((tipo) => config.tipos[tipo].frecuencia > 0);

export interface DefinicionTipo {
  clase: Clase;
  /** El ministerio que lo previene y responde. */
  ministerio: Ministerio;
  /** Al año, en un país de referencia con riesgo 1 y un servicio de 50. */
  frecuencia: number;
  /** El riesgo de los países que no están en su lista. */
  general: number;
  /** Cuánto lo evita un buen servicio (negativo: cuánto lo atrae). */
  prevencion?: number;
  /** Capital destruido (tanto por uno) y producción parada, con intensidad 3. */
  capital: number;
  golpe: number;
  /** Fallecidos por millón de habitantes, con intensidad 3. */
  fallecidos: number;
  /** O una cifra fija (un accidente no mata más por pasar en un país más poblado). */
  victimas?: number;
  confianza: number;
  popularidad: number;
  /** Cuántos meses tarda en volver la producción (6 si no se dice). */
  meses?: number;
  /** Lo que cuesta al Estado además de los daños (tanto por uno del PIB). */
  costePib?: number;
}

export const DEFINICION = config.tipos as unknown as Record<TipoAcontecimiento, DefinicionTipo>;

/** Algo que ha pasado o que ha decidido un gobierno (src/sim/decisiones-ia.ts). */
export type TipoHecho = TipoAcontecimiento | TipoDecision;
export type ClaseHecho = Clase | 'decision';

export function claseDe(tipo: TipoHecho): ClaseHecho {
  return DEFINICION[tipo as TipoAcontecimiento]?.clase ?? 'decision';
}

export interface Acontecimiento {
  id: string;
  tipo: TipoHecho;
  pais: string;
  fecha: string;
  /** En qué parte del país (de 0 a 1; la pantalla lo lleva a una ciudad). */
  lugar: number;
  /** De 1 (leve) a 5 (histórico). */
  intensidad: number;
  fallecidos: number;
  /** Lo destruido (negativo: lo que gana), en dólares. */
  danos: number;
  /** Lo que ha pagado el Estado, en dólares. */
  coste: number;
  /** Lo que cambia el PIB (tanto por uno) y la popularidad (puntos) al momento. */
  pib: number;
  popularidad: number;
  /** En una ley: cuándo se sabrá cómo ha salido; y, al saberse, cuándo se aprobó y cómo salió. */
  resuelve?: string;
  aprobada?: string;
  resultado?: ResultadoLey;
  /** Lo que se puede hacer, o se ha hecho, ante ello (src/sim/respuestas.ts). */
  emergencia?: Emergencia;
  /** En una votación del Parlamento: qué se votó y con qué votos (src/sim/parlamento.ts). */
  votacion?: Votacion;
  /** En lo que decide un banco central: cuál y qué (src/sim/politica-monetaria.ts). */
  banco?: HechoBanco;
  /** En lo que le pasa a una moneda: cuál y cuánto (src/sim/moneda.ts). */
  moneda?: HechoMoneda;
  /** Al cambiar la regulación de los bancos: qué se cambia y de cuánto a cuánto (%). */
  regulacion?: { que: ClaveRegulacion; antes: number; ahora: number };
  /** En un desplome de la bolsa: lo que ha caído (tanto por uno). */
  bolsa?: { cae: number };
  /** En los cambios del Gobierno: quién sale y quién entra (src/sim/ministros.ts). */
  ministros?: CambioDeMinistro[];
  /** En lo que pasa con una medida (src/sim/medidas.ts): cuál es. */
  ley?: TipoLey;
  /** En un choque entre ministros: por qué y cómo se ha resuelto. */
  tema?: TemaChoque;
  como?: 'apoyo' | 'acuerdo' | 'roto';
  /** En un préstamo con un fin: para qué (src/sim/proyectos.ts). */
  fin?: Fin;
  /** En la crisis de un banco: cuál es (su número en el país). */
  entidad?: number;
  /** Los países cuyos bancos pierden dinero por esto, y cuánto (dólares). */
  contagia?: { pais: string; dinero: number }[];
  /** El dinero que ha creado, sacado, prestado o perdido (dólares). */
  dinero?: number;
  /** Lo que el Estado pide a un banco en el que manda. */
  orden?: OrdenBanco | 'libre';
  /** Lo que se ofrece a los bancos de fuera (0 a 2), o los que se han ido (%). */
  nivel?: number;
  parte?: number;
  /** En una ley de migración: lo que cambia, cómo era antes y a cuántos se regulariza. */
  migracion?: { cambio: CambioMigracion; antes: PoliticaMigratoria; personas?: number };
  /** En una ley de familias: lo que cambia, cómo era antes y lo que cuesta de más al año (dólares). */
  familias?: { cambio: CambioFamilias; antes: PoliticaFamilias; coste: number };
  /** Lo mismo, en una ley laboral (Fase 37). */
  laboral?: { cambio: CambioLaboral; antes: PoliticaLaboral; coste: number };
  /** Y en una reforma de las pensiones (Fase 38). */
  pensiones?: { cambio: CambioPensiones; antes: PoliticaPensiones; coste: number };
  /** En una ley del modelo sanitario, y en las medidas para el personal (Fase 39). */
  sanidad?: { cambio: CambioSanidad; antes: ModeloSanitario; coste: number };
  personalSanitario?: { cambio: CambioPersonal; coste: number };
  /** En una ley de educación, y en las medidas que no se votan (Fase 41). */
  /** En una decisión sobre las infraestructuras, o en lo que pasa con ellas (Fase 42). */
  infraestructuras?: HechoInfra;
  /** En una decisión sobre las centrales, o si falta electricidad (Fase 45). */
  energia?: HechoEnergia;
  /** Una decisión sobre internet, o un ciberataque (Fase 48). */
  telecom?: HechoTelecom;
  /** Una decisión sobre la vivienda (Fase 49). */
  vivienda?: HechoVivienda;
  /** Una decisión sobre el agua, o si falta (Fase 49). */
  agua?: HechoAgua;
  /** Una decisión sobre las minas, los bosques o la pesca, o lo que pasa con ellos (Fase 50). */
  recursos?: HechoRecursos;
  /** Una decisión sobre un sector, o lo que pasa con él (Fase 52). */
  ramas?: HechoRamas;
  /** Un plan industrial (src/sim/decidir-industria.ts). */
  industria?: HechoIndustria;
  /** Las tiendas del país (src/sim/decidir-tiendas.ts). */
  tiendas?: HechoTiendas;
  /** Una gran empresa (src/sim/decidir-empresas.ts). */
  empresa?: HechoEmpresa;
  /** El comercio con otro país (src/sim/decidir-comercio.ts). */
  comercio?: HechoComercio;
  /** La imagen del país y lo que se dice de otros (src/sim/decidir-imagen.ts). */
  imagen?: HechoImagen;
  /** Las embajadas, las visitas y las cumbres (src/sim/decidir-diplomacia.ts). */
  diplomacia?: HechoDiplomacia;
  /** Los servicios secretos (src/sim/decidir-secretos.ts). */
  secretos?: HechoSecretos;
  /** Lo que se ha hecho por un grupo social (src/sim/decidir-grupos.ts). */
  gesto?: HechoGesto;
  /** Un discurso sobre algo que preocupa (src/sim/decidir-opinion.ts). */
  discurso?: HechoDiscurso;
  educacion?: { cambio: CambioEducacion; antes: SistemaEducativo; coste: number };
  medidasEducacion?: { cambio: CambioPoliticaEducativa; coste: number };
  /** En las noticias de una epidemia (Fase 40): cuál y, al acabar, las muertes propias y las de los demás. */
  epidemia?: {
    id: string;
    tipo: TipoEpidemia;
    muertes?: number;
    porMillon?: number;
    demas?: number;
  };
  /** En una huelga del país del jugador (src/sim/huelgas.ts): quién para, por qué y cuánto. */
  huelga?: HechoHuelga;
  /** En una decisión sobre las regiones: cuál, y qué cambia (src/sim/decidir-regiones.ts). */
  territorio?: HechoRegional;
  /** Cuando sale o llega gente que huye: cuántos, de dónde y a dónde (src/sim/refugiados.ts). */
  refugiados?: HechoRefugiados;
  /** En un acuerdo de crédito: el sector y, al terminar, los empleos que ha creado. */
  sector?: Sector;
  empleos?: number;
  /** En una quiebra, la medida que se ha tomado, y si no ha servido (src/sim/quiebra.ts). */
  medida?: MedidaQuiebra;
  fallida?: boolean;
  /** En una acción de un ministerio (src/sim/acciones.ts): cuál es y en qué región o ciudad. */
  accion?: TipoAccion;
  sitio?: string;
  /** En lo que sale de una reunión (src/sim/acuerdos.ts): con quién, lo que se logró y lo prometido. */
  reunion?: { con: string; semilla: number; pide?: string; promesa?: PromesaPedida };
  /** El país al que se le debe: el que presiona, y lo que pide, o al que se le ha vendido deuda. */
  acreedor?: { pais: string; pide?: Peticion };
  /** En una ayuda a otro país: a cuál y por qué. */
  para?: { pais: string; hecho: string; tipo: TipoHecho };
}

/** Lo que falta por pasar este mes. */
export interface Previsto {
  tipo: TipoAcontecimiento;
  pais: string;
  fecha: string;
  lugar: number;
  intensidad: number;
  /** Su fuerza exacta, de 1 a 5, si no es la de su intensidad (una huelga, según lo que para). */
  exacta?: number;
  /** Si es una gran empresa que se va a otro país (Fase 55): cuál, a dónde y por qué. */
  empresa?: HechoEmpresa;
}

/** Algo que sigue haciendo efecto durante unos meses. */
export interface EnCurso {
  /** El acontecimiento del que viene. */
  de: string;
  meses: number;
  /** Lo que cambia cada mes: la productividad y el capital (tanto por uno) y la popularidad. */
  productividad: number;
  capital: number;
  popularidad: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** El riesgo de cada país para cada tipo, leído de las listas. */
const RIESGO = new Map<string, Map<string, number>>(
  Object.entries(riesgos)
    .filter(([tipo]) => !tipo.startsWith('$'))
    .map(([tipo, listas]) => [
      tipo,
      new Map(
        Object.entries(listas as Record<string, string>).flatMap(([riesgo, paises]) =>
          paises.split(' ').map((pais): [string, number] => [pais, Number(riesgo)]),
        ),
      ),
    ]),
);

export function riesgoDe(tipo: TipoAcontecimiento, pais: string): number {
  return RIESGO.get(tipo)?.get(pais) ?? DEFINICION[tipo].general;
}

/** El tamaño de un país frente al de referencia: en uno grande pasan más cosas, pero pesan menos. */
export function tamanoDe(habitantes: number): number {
  const { exponente, minimo, maximo } = config.tamano;
  return entre(Math.pow(habitantes / config.poblacionReferencia, exponente), minimo, maximo);
}

export type PaisConDatos = EstadoPais & { economia: EconomiaPais; presupuesto: PresupuestoPais };
export const conDatos = (estado: EstadoPais | undefined): estado is PaisConDatos =>
  Boolean(estado?.economia && estado.presupuesto);

/** La calidad del servicio de un ministerio (50 si aún no se sabe). */
export const servicioDe = (estado: EstadoPais, ministerio: Ministerio): number =>
  estado.presupuesto?.servicios?.calidad[ministerio] ?? 50;

/**
 * El malestar de un país (1 = normal): paro, precios, popularidad, recortes que se notan y una
 * desigualdad mayor que al empezar (tarea f25-t1).
 */
export function malestar(estado: PaisConDatos): number {
  const m = config.malestar;
  const { economia, presupuesto, popularidad } = estado;
  const { servicios, efectos } = presupuesto;
  const recortes = servicios
    ? (['sanidad', 'educacion', 'trabajo'] as const).reduce(
        (t, k) => t + servicios.calidad[k] - calidadObjetivo(servicios, presupuesto, economia, k),
        0,
      ) / 3
    : 0;
  return entre(
    1 +
      m.porParo * Math.max(0, economia.paro - m.paro) +
      m.porPrecios * Math.max(0, economia.inflacion - m.precios) +
      m.porPopularidad * (m.popularidad - popularidad) +
      m.porRecortes * Math.max(0, recortes) * (estado.reuniones?.recortes ?? 1) +
      m.porDesigualdad * (efectos ? efectos.gini - efectos.base.gini : 0) +
      (estado.migracion ? malestarPorConvivencia(estado.migracion.convivencia) : 0) +
      // (Y si el alquiler sube mucho: tarea f49-t1.)
      (estado.vivienda?.malestar ?? 0) +
      // (O si falta el agua: tarea f49-t2.)
      (estado.agua?.malestar ?? 0) +
      // (Y si hay grupos muy descontentos: tarea f63-t2.)
      (estado.grupos?.hacen?.malestar ?? 0) -
      // (Y menos, con una misión de paz: Fase 61.)
      (estado.orgs?.calma ?? 0),
    m.minimo,
    m.maximo,
  );
}

/** La probabilidad de que pase algo de un tipo este mes en un país. */
export function probabilidadAlMes(
  tipo: TipoAcontecimiento,
  id: string,
  estado: PaisConDatos,
): number {
  const definicion = DEFINICION[tipo];
  // (Un accidente nuclear, solo donde hay centrales nucleares.)
  const riesgo =
    tipo === 'accidenteNuclear' && estado.energia
      ? riesgoNuclear(estado, riesgoDe(tipo, id))
      : tipo === 'apagon' && conEnergia(estado)
        ? // (Y un apagón, según cómo está la red eléctrica: tarea f46-t2.)
          riesgoDeApagon(estado, riesgoDe(tipo, id))
        : // (Los ciberataques crecen cada año, más si el país no se protege: tarea f48-t2.)
          // (Y las sequías y las inundaciones dependen de lo que ha llovido: tarea f49-t2.)
          riesgoDe(tipo, id) *
          (tipo === 'ciberataque'
            ? (estado.telecom?.amenaza ?? 1)
            : tipo === 'sequia' || tipo === 'inundacion'
              ? riesgoPorLluvia(estado, tipo)
              : 1);
  if (riesgo <= 0) return 0;
  const servicio = servicioDe(estado, definicion.ministerio);
  const alAnio =
    definicion.frecuencia *
    riesgo *
    // (Lo que depende de la geografía o de los accidentes pasa más en un país grande.)
    (definicion.clase === 'catastrofe' || definicion.clase === 'accidente'
      ? tamanoDe(habitantesDe(estado))
      : 1) *
    Math.exp(((definicion.prevencion ?? 0) * (50 - servicio)) / 30) *
    // (Con internet vigilado o cortado, cuesta más organizarse.)
    // (Y si se vigila a la oposición: Fase 60.)
    (definicion.clase === 'protesta'
      ? malestar(estado) * frenaElControl(estado, 'protestas') * protestasVigiladas(estado)
      : 1) *
    // (Las empresas se van o llegan según lo que pagan: tarea f25-t1.)
    tentacion(tipo, estado.presupuesto) *
    // (Y según lo demás que atrae o aleja: sueldos, energía, orden, trato… Fase 55.)
    (tipo === 'traslado' ? ganasDeIrse(estado) : 1) *
    // (Y lo que se hace para evitarlo: tarea f33-t1.)
    (estado.prevencion?.[tipo] ?? 1) *
    // (Y lo que hacen los sindicatos, las empresas o las regiones: tarea f34-t1.)
    (estado.reuniones?.sucesos?.[tipo] ?? 1);
  return Math.min(0.5, alAnio / 12);
}

/** La probabilidad (0 a 1) de que en un año haya alguna protesta, con el país como está. */
export function riesgoDeProtestas(id: string, estado: PaisConDatos): number {
  const ninguna = TIPOS.filter((tipo) => DEFINICION[tipo].clase === 'protesta').reduce(
    (p, tipo) => p * (1 - probabilidadAlMes(tipo, id, estado)),
    1,
  );
  return 1 - ninguna ** 12;
}

/** Una intensidad al azar, de 1 a 5. */
function intensidadAlAzar(azar: Azar): number {
  let resto = azar.siguiente();
  for (const [i, p] of config.intensidad.probabilidad.entries()) {
    resto -= p;
    if (resto < 0) return i + 1;
  }
  return 1;
}

/** Lo que pasará este mes en el mundo, por orden (`fecha`, el día 1). */
export function sortearMes(partida: Partida, fecha: string, azar: Azar): Previsto[] {
  const previstos: Previsto[] = [];
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conDatos(estado)) continue;
    for (const tipo of AL_AZAR) {
      if (!azar.probabilidad(probabilidadAlMes(tipo, pais, estado))) continue;
      previstos.push({
        tipo,
        pais,
        fecha: sumarDias(fecha, azar.entero(1, 27)),
        lugar: Math.round(azar.siguiente() * 1000) / 1000,
        intensidad: intensidadAlAzar(azar),
      });
    }
  }
  return previstos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

/** El valor de una lista de cinco (de 1 a 5), también entre dos de ellos. */
function entreDos(lista: readonly number[], n: number): number {
  const abajo = Math.floor(n);
  const uno = lista[abajo - 1]!;
  return uno + (n - abajo) * ((lista[abajo] ?? uno) - uno);
}

/** Lo que destruye, para, cuesta y a cuántos mata algo así en un país con los servicios de ahora. */
export function impactoDe(
  previsto: Pick<Previsto, 'tipo' | 'intensidad' | 'exacta'>,
  estado: PaisConDatos,
): { capital: number; golpe: number; fallecidos: number; popularidad: number; confianza: number } {
  const d = DEFINICION[previsto.tipo];
  const { fuerza, peso } = config.intensidad;
  const exacta = previsto.exacta ?? previsto.intensidad;
  const f = entreDos(fuerza, exacta);
  const p = entreDos(peso, exacta);
  const s = config.servicio;
  const servicio = servicioDe(estado, d.ministerio);
  const buena = d.clase === 'oportunidad';
  const vulnerable = buena ? 1 : entre(Math.exp((50 - servicio) / s.danos), s.minimo, s.maximo);
  const enPeligro = entre(Math.exp((50 - servicio) / s.victimas), s.minimo / 3, s.maximo);
  const habitantes = habitantesDe(estado);
  // (Una crisis o una protesta son de todo el país; un terremoto, de una parte.)
  const parte = d.clase === 'crisis' || d.clase === 'protesta' ? 1 : 1 / tamanoDe(habitantes);
  const { maximos } = config;
  const victimas =
    (d.fallecidos / 1e6) * parte * habitantes * f * enPeligro +
    (d.victimas ?? 0) * f * Math.sqrt(enPeligro);
  return {
    capital: Math.min(maximos.capital, d.capital * (buena ? p : f) * vulnerable * parte),
    golpe: Math.min(maximos.golpe, d.golpe * p * vulnerable * parte),
    fallecidos: Math.round(Math.min(maximos.fallecidos * habitantes, victimas)),
    popularidad: d.popularidad * p * (buena ? 1 : Math.sqrt(vulnerable)),
    confianza: d.confianza * p * Math.min(1, parte),
  };
}

/** Suma puntos a la popularidad de un país; se van olvidando en unos meses. */
export function cambiarPopularidad(estado: EstadoPais, de: string, puntos: number): void {
  if (puntos === 0) return;
  estado.popularidad = entre(estado.popularidad + puntos, 0, 100);
  const meses = config.mesesPopularidad;
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    { de, meses, productividad: 0, capital: 0, popularidad: -puntos / meses },
  ];
}

/** Anota algo en el historial de un país (los más antiguos se olvidan). */
export function anotar(partida: Partida, hecho: Acontecimiento): void {
  const estado = partida.paises[hecho.pais];
  if (!estado) return;
  const { jugador, resto } = config.guardar;
  const maximo = hecho.pais === partida.jugador.paisId ? jugador : resto;
  estado.historial = [...(estado.historial ?? []), hecho].slice(-maximo);
  partida.noticias = [...(partida.noticias ?? []), hecho];
}

/** Pasa lo previsto: hace su daño y queda anotado. Null si el país no tiene economía. */
export function ocurrir(partida: Partida, previsto: Previsto): Acontecimiento | null {
  const estado = partida.paises[previsto.pais];
  if (!conDatos(estado)) return null;
  // (Una gran empresa que ya había avisado se va: Fase 55.)
  if (previsto.empresa && previsto.tipo !== 'traslado') return irse(partida, previsto);
  const { economia, presupuesto } = estado;
  const d = DEFINICION[previsto.tipo];
  const impacto = impactoDe(previsto, estado);
  // (Con internet censurado, las malas noticias se conocen menos.)
  // (Y si se presiona a la prensa: Fase 60.)
  if (impacto.popularidad < 0)
    impacto.popularidad *= frenaElControl(estado, 'noticias') * pesanLasNoticias(estado);
  const pibAntes = economia.pib;
  const habitantes = habitantesDe(estado);
  const muertos = habitantes > 0 ? impacto.fallecidos / habitantes : 0;
  const destruido = golpear(economia, {
    capital: -impacto.capital,
    productividad: -impacto.golpe,
    trabajo: -muertos,
  });
  presupuesto.activos *= 1 - muertos;
  if (estado.demografia) perderHabitantes(estado.demografia, impacto.fallecidos);
  cambiarConfianza(economia, impacto.confianza);
  const danos = destruido * economia.nivelPrecios;
  const coste =
    Math.max(0, danos) * config.publico +
    (d.costePib ?? 0) * pibNominal(economia) * config.intensidad.peso[previsto.intensidad - 1]!;
  estado.tesoreria -= coste;
  const { tipo, pais, fecha, lugar, intensidad } = previsto;
  const hecho: Acontecimiento = {
    tipo,
    pais,
    fecha,
    lugar,
    intensidad,
    id: `h${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    fallecidos: impacto.fallecidos,
    danos: Math.round(danos),
    coste: Math.round(coste),
    pib: economia.pib / pibAntes - 1,
    popularidad: impacto.popularidad,
  };
  if (tipo === 'traslado') {
    const empresa = quienSeIria(partida, pais, lugar, fecha);
    if (empresa) hecho.empresa = empresa;
  }
  if (tipo === 'apagon' && conEnergia(estado)) {
    const apagon = dondeSeVa(estado, intensidad, lugar);
    hecho.energia = { apagon };
    if (pais === partida.jugador.paisId) {
      estado.energia.apagon = {
        regiones: apagon.regiones,
        hasta: sumarDias(fecha, apagon.dias),
      };
    }
  }
  if (tipo === 'accidenteNuclear' && conEnergia(estado)) {
    const accidente = trasElAccidente(estado, intensidad, lugar, fecha);
    if (accidente) hecho.energia = { accidente };
  }
  if (tipo === 'ciberataque' && conTelecom(estado)) {
    const decide = pais === partida.jugador.paisId;
    hecho.telecom = trasElCiberataque(estado, intensidad, lugar, fecha, decide);
  }
  if ((tipo === 'sequia' || tipo === 'inundacion') && conAgua(estado)) {
    notarElTiempo(estado, tipo, intensidad, lugar);
  }
  // Lo que se va recuperando: la producción, parte de lo destruido y el enfado (o la alegría).
  const meses = d.meses ?? 6;
  const servicio = servicioDe(estado, d.ministerio) / 100;
  const rehecho =
    impacto.capital > 0 ? impacto.capital * (config.reparar + config.porServicio * servicio) : 0;
  const nuevos: EnCurso[] = [
    { de: hecho.id, meses, productividad: impacto.golpe / meses, capital: 0, popularidad: 0 },
    {
      de: hecho.id,
      meses: config.mesesReparar,
      productividad: 0,
      capital: rehecho / config.mesesReparar,
      popularidad: 0,
    },
  ];
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    ...nuevos.filter((e) => e.productividad !== 0 || e.capital !== 0),
  ];
  cambiarPopularidad(estado, hecho.id, impacto.popularidad);
  anotar(partida, hecho);
  return hecho;
}

/** Un mes de lo que sigue en curso en un país. */
export function avanzarEnCurso(estado: EstadoPais): void {
  const { enCurso, economia } = estado;
  if (!enCurso?.length || !economia) return;
  const suma = (campo: 'productividad' | 'capital' | 'popularidad'): number =>
    enCurso.reduce((t, e) => t + e[campo], 0);
  golpear(economia, { capital: suma('capital'), productividad: suma('productividad'), trabajo: 0 });
  estado.popularidad = entre(estado.popularidad + suma('popularidad'), 0, 100);
  estado.enCurso = enCurso.map((e) => ({ ...e, meses: e.meses - 1 })).filter((e) => e.meses > 0);
}

/** ¿Es lo bastante importante para parar la partida del jugador? */
export const esImportante = (hecho: Pick<Acontecimiento, 'intensidad' | 'tipo'>): boolean =>
  hecho.intensidad >= 3 && claseDe(hecho.tipo) !== 'oportunidad';

/** Avisa al jugador de algo que ha pasado en su país, una hora después (los importantes, parando). */
export function avisar(
  partida: Partida,
  hecho: Acontecimiento,
  importante = esImportante(hecho),
): void {
  const { fecha, hora } = momentoDe(horaAbsoluta(partida) + 1);
  partida.agenda = programar(partida.agenda, {
    id: hecho.id,
    titulo: '',
    texto: '',
    fecha,
    hora,
    importante,
    origen: 'evento',
    hecho,
  });
}

/**
 * Sistema de los acontecimientos: cada mes, lo que sigue en curso avanza y se sortea lo que
 * pasará; cada día pasa lo que toca. Va antes de la economía.
 */
export const sistemaAcontecimientos: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo === 'mensual') {
      for (const estado of Object.values(partida.paises)) avanzarEnCurso(estado);
      // (En el país del jugador, las huelgas no ocurren sin más: se convocan, tarea f38-t2.)
      const suya = ({ tipo, pais }: Previsto): boolean =>
        tipo === 'huelga' && pais === partida.jugador.paisId;
      const nuevos = sortearMes(partida, paso.fecha, azar);
      if (nuevos.some(suya)) convocarPorElPais(partida, paso.fecha, azar);
      partida.previstos = [...(partida.previstos ?? []), ...nuevos.filter((x) => !suya(x))];
    }
    if (paso.ritmo !== 'diario') continue;
    cerrarVencidas(partida, paso.fecha, azar);
    if (!partida.previstos?.length) continue;
    const hoy = partida.previstos.filter((p) => p.fecha <= paso.fecha);
    if (hoy.length === 0) continue;
    partida.previstos = partida.previstos.filter((p) => p.fecha > paso.fecha);
    for (const previsto of hoy) {
      const hecho = ocurrir(partida, previsto);
      if (!hecho) continue;
      atender(partida, hecho, azar);
      if (hecho.pais === partida.jugador.paisId) avisar(partida, hecho);
    }
  }
};
