/**
 * Lo que un Gobierno puede hacer con los tipos de interés (tarea f26-t2; decisiones del jugador,
 * 22/12/2026, GDD 6.1), según quién manda en su banco central:
 *
 * - En una unión monetaria (el BCE): pedir una subida o una bajada para la próxima reunión y buscar
 *   el apoyo de otros miembros. Pedir sin lograrlo cuesta popularidad y confianza.
 * - Con un banco independiente: presionarlo en público, nombrar al gobernador y reformar su ley.
 * - Con el banco en sus manos: fijar el tipo de la próxima reunión y el objetivo de inflación, y
 *   crear dinero. También puede hacerlo independiente.
 * - Si el país usa la moneda de otro, nada: sigue al suyo (los regímenes de moneda, en la Fase 27).
 *
 * Los tipos solo cambian en la reunión del día 1 de cada mes; las leyes tardan meses en votarse.
 * Motor puro, sin interfaz; parámetros en src/sim/config/banco-central.json.
 */
import { avisar, conDatos, servicioDe } from './acontecimientos';
import type { Acontecimiento, PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import {
  avanzarCredibilidad,
  bancoDelPais,
  cambiarCredibilidad,
  crearDinero,
  decidirComoIa,
  desgastarAjuste,
  deseoDelMiembro,
  esUnion,
  llevarTipos,
  miembrosDe,
  papelDe,
  perfilAlAzar,
  PERFILES,
  ponerTipo,
  resultadoDeLaVotacion,
  reunirBanco,
  reunirUnion,
  situacionDe,
  tipoDeLaRegla,
  unionDelPais,
  votarTipos,
  type BancoCentral,
  type Papel,
  type Perfil,
  type Reunion,
  type Sentido,
  type Union,
} from './banco-central';
import config from './config/banco-central.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import { contarVotos, preverLey, recordar, type PrevisionVoto, type Votacion } from './parlamento';
import type { EstadoPais, Partida } from './partida';

/** Lo que el jugador tiene decidido sobre los tipos, y lo que lleva gastado. */
export interface PoliticaMonetariaPropia {
  /** En una unión: lo que pide para la próxima reunión y lo que han contestado los demás. */
  peticion: Sentido | null;
  apoyos: Record<string, boolean>;
  /** Los favores pedidos hace poco (cada uno hace más difícil el siguiente). */
  favores: number;
  /** Con un banco independiente: lo que se le ha pedido en público este mes, y las veces recientes. */
  presion: 1 | -1 | null;
  presiones: number;
  /** El gobernador elegido para cuando acabe el mandato. */
  sucesor: Perfil | null;
  /** Desde cuándo se puede volver a sustituir al gobernador antes de tiempo. */
  sustituirDesde: string | null;
  /** Con el banco en sus manos: el tipo para la próxima reunión. */
  tipo: number | null;
  /** Desde cuándo se puede volver a cambiar el objetivo de inflación. */
  objetivoDesde: string | null;
  /** La ley que se va a votar y desde cuándo se puede proponer otra. */
  reforma: { independiente: boolean; vota: string } | null;
  reformaDesde: string | null;
}

export type AccionBanco =
  | { tipo: 'pedir'; sentido: Sentido | null }
  | { tipo: 'apoyo'; pais: string }
  | { tipo: 'presionar'; sentido: 1 | -1 }
  | { tipo: 'nombrar'; perfil: Perfil }
  | { tipo: 'sustituir'; perfil: Perfil }
  | { tipo: 'reformar'; independiente: boolean }
  | { tipo: 'fijar'; valor: number | null }
  | { tipo: 'objetivo'; valor: number }
  | { tipo: 'dinero'; importe: number };

/** Lo que se cuenta de un banco central en una noticia. */
export interface HechoBanco {
  id: string;
  tipo?: number;
  de?: number;
  perfil?: Perfil;
  sentido?: Sentido;
}

const p = config.politica;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const politicaInicial = (): PoliticaMonetariaPropia => ({
  peticion: null,
  apoyos: {},
  favores: 0,
  presion: null,
  presiones: 0,
  sucesor: null,
  sustituirDesde: null,
  tipo: null,
  objetivoDesde: null,
  reforma: null,
  reformaDesde: null,
});

/** Lo decidido por el jugador (vacío, si aún no ha decidido nada). */
export const politicaDe = (partida: Pick<Partida, 'politicaMonetaria'>): PoliticaMonetariaPropia =>
  partida.politicaMonetaria ?? politicaInicial();

/** El primer día 1 después de una fecha: la próxima reunión. */
export const proximaReunion = (fecha: string): string => sumarMeses(`${fecha.slice(0, 7)}-01`, 1);

/** Quién decide los tipos de un país. */
export type Mando = 'union' | 'sigue' | 'independiente' | 'gobierno';
export function mandoDe(partida: Partida, pais: string): Mando | null {
  const banco = partida.bancos?.[bancoDelPais(pais, partida)];
  if (!banco) return null;
  const papel: Papel = papelDe(pais, partida);
  if (papel !== 'propio') return papel;
  return banco.independiente ? 'independiente' : 'gobierno';
}

// ── En una unión: pedir y buscar apoyos ──

/** Los votos que ya tiene decididos el jugador: el suyo y los de quienes le apoyan. */
export function posturasDe(partida: Partida): Record<string, Sentido> {
  const { peticion, apoyos } = politicaDe(partida);
  if (peticion === null) return {};
  const si = Object.keys(apoyos).filter((id) => apoyos[id]);
  return Object.fromEntries([partida.jugador.paisId, ...si].map((id) => [id, peticion]));
}

/** Probabilidad de que un miembro apoye una petición (1, si ya iba a votar lo mismo). */
export function probabilidadDeApoyo(
  partida: Partida,
  union: Union,
  pais: string,
  sentido: Sentido,
): number {
  if (votarTipos(partida, union).votos[pais] === sentido) return 1;
  const { base, porInteres, porFavor, limites } = p.apoyo;
  const deseo = deseoDelMiembro(partida, union, pais);
  const interes = sentido === 0 ? 0.5 - Math.abs(deseo) : deseo * sentido;
  const [min, max] = limites as [number, number];
  return entre(
    base + porInteres * entre(interes, -1.5, 1.5) - porFavor * politicaDe(partida).favores,
    min,
    max,
  );
}

/** Lo que saldría hoy en la reunión, con la petición y los apoyos del jugador. */
export const votacionPrevista = (partida: Partida, union: Union): Omit<Reunion, 'fecha'> =>
  votarTipos(partida, union, posturasDe(partida));

// ── Con un banco independiente: presionar y nombrar ──

/** Probabilidad de que una presión en público mueva los tipos un cuarto de punto. */
export function probabilidadDePresion(partida: Partida, pais: string, sentido: 1 | -1): number {
  const banco = partida.bancos?.[pais];
  const situacion = situacionDe(partida, pais);
  if (!banco || !situacion) return 0;
  const c = p.presion;
  const deseo = (tipoDeLaRegla(banco, situacion) - banco.tipo) * sentido;
  const { perfil } = banco.gobernador;
  const afin =
    perfil === 'equilibrado' ? 0 : (perfil === 'estricto') === sentido > 0 ? c.afin : -c.afin;
  const [min, max] = c.limites as [number, number];
  return entre(
    c.base -
      c.porCredibilidad * banco.credibilidad +
      c.porInteres * entre(deseo, -2, 2) +
      afin -
      c.porPresion * politicaDe(partida).presiones,
    min,
    max,
  );
}

/** ¿Queda poco para que acabe el mandato? (Entonces se elige al siguiente sin coste.) */
export const puedeNombrar = (banco: BancoCentral, fecha: string): boolean =>
  banco.gobernador.hasta <= sumarMeses(fecha, p.mesesSucesor);

function nombrarGobernador(banco: BancoCentral, perfil: Perfil, hasta: string): void {
  banco.gobernador = { perfil, hasta };
  cambiarCredibilidad(banco, p.gobernador[perfil]);
}

// ── La ley del banco central ──

/** Lo que se sabe antes de votar la ley que quita (o da) la independencia. */
export function preverReforma(
  estado: EstadoPais,
  banco: BancoCentral,
  independiente: boolean,
): PrevisionVoto | null {
  const r = p.reforma;
  const falla = Math.max(0, (estado.economia?.inflacion ?? 0) * 100 - banco.objetivo - 1);
  const precios = Math.min(r.preciosMaximo, r.porPrecios * falla);
  return preverLey(
    estado,
    independiente
      ? [
          { factor: 'reforma', valor: r.dar },
          { factor: 'precios', valor: precios },
        ]
      : [
          { factor: 'reforma', valor: r.quitar },
          { factor: 'prestigio', valor: -r.porCredibilidad * banco.credibilidad },
          { factor: 'precios', valor: precios },
        ],
    independiente ? r.popularidadDar : r.popularidadQuitar,
  );
}

/** Cuándo se votaría una ley presentada hoy (por decreto, antes). */
export const fechaDeLaReforma = (estado: EstadoPais, fecha: string): string =>
  sumarMeses(fecha, estado.camara?.vota ? p.reforma.meses : p.reforma.mesesDecreto);

/** El banco pasa a depender del Gobierno, o deja de hacerlo. */
export function cambiarIndependencia(
  estado: EstadoPais,
  banco: BancoCentral,
  independiente: boolean,
): void {
  if (banco.independiente === independiente) return;
  banco.independiente = independiente;
  banco.desvio = 0;
  if (independiente) {
    cambiarCredibilidad(banco, p.reforma.credibilidadDar);
    return;
  }
  cambiarCredibilidad(banco, -p.reforma.credibilidadQuitar);
  if (estado.economia) estado.economia.inflacionEsperada += p.reforma.esperada / 100;
  if (estado.mercado) {
    estado.mercado.recargo = (estado.mercado.recargo ?? 0) + p.reforma.recargo;
  }
}

/** Se vota la ley del banco central de un país. */
export function votarReforma(
  partida: Partida,
  pais: string,
  independiente: boolean,
  fecha: string,
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  const banco = partida.bancos?.[pais];
  if (!estado?.camara || !banco || banco.independiente === independiente) return null;
  const prevision = preverReforma(estado, banco, independiente);
  if (!prevision) return null;
  const { camara } = estado;
  const decreto = !camara.vota;
  const votos = decreto
    ? { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true }
    : contarVotos(prevision, azar);
  if (!votos.aprobada) recordar(camara, 0, false);
  else cambiarIndependencia(estado, banco, independiente);
  const votacion: Votacion = {
    escanos: camara.escanos,
    ...votos,
    ...(decreto ? { decreto } : {}),
    cambios: [],
    dinero: 0,
    ley: independiente ? 'bancoIndependiente' : 'bancoIntervenido',
  };
  return anotarDecision(
    partida,
    pais,
    votos.aprobada
      ? independiente
        ? 'bancoIndependiente'
        : 'bancoIntervenido'
      : 'leyBancoRechazada',
    {
      fecha,
      popularidad: votos.aprobada ? prevision.siSale : prevision.siSePierde,
      votacion,
      banco: { id: pais },
    },
  );
}

// ── Con el banco en manos del Gobierno ──

/** Puntos de popularidad de mover los tipos: las hipotecas suben con ellos. */
export function popularidadDeLosTipos(cambio: number): number {
  const { porSubida, porBajada, maximoSubida, maximoBajada } = p.popularidad;
  const puntos =
    cambio > 0
      ? -Math.min(maximoSubida, porSubida * cambio)
      : Math.min(maximoBajada, porBajada * -cambio);
  return Math.round(puntos * 10) / 10 || 0;
}

// ── Las órdenes del jugador ──

/** Atiende lo que decide el jugador sobre su banco central. Devuelve si ha hecho algo. */
export function decidirBanco(partida: Partida, accion: AccionBanco, azar: Azar): boolean {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  const banco = partida.bancos?.[bancoDelPais(pais, partida)];
  const mando = mandoDe(partida, pais);
  if (!banco || !conDatos(estado) || !mando) return false;
  const { fecha } = partida;
  const politica = (partida.politicaMonetaria ??= politicaInicial());
  switch (accion.tipo) {
    case 'pedir': {
      if (mando !== 'union' || politica.peticion === accion.sentido) return false;
      // Otra petición: los apoyos de la anterior no valen.
      politica.peticion = accion.sentido;
      politica.apoyos = {};
      return true;
    }
    case 'apoyo': {
      const union = unionDelPais(pais, partida);
      const { peticion, apoyos } = politica;
      if (!union || peticion === null || accion.pais === pais || accion.pais in apoyos)
        return false;
      if (!miembrosDe(union, partida).includes(accion.pais)) return false;
      const probabilidad = probabilidadDeApoyo(partida, union, accion.pais, peticion);
      apoyos[accion.pais] = azar.probabilidad(probabilidad);
      if (probabilidad < 1) politica.favores += 1;
      return true;
    }
    case 'presionar': {
      if (mando !== 'independiente' || politica.presion !== null) return false;
      politica.presion = accion.sentido;
      cambiarCredibilidad(banco, -p.presion.credibilidad);
      cambiarConfianza(estado.economia, -p.presion.confianza);
      return true;
    }
    case 'nombrar': {
      if (mando !== 'independiente' || !puedeNombrar(banco, fecha)) return false;
      if (!PERFILES.includes(accion.perfil)) return false;
      politica.sucesor = accion.perfil;
      return true;
    }
    case 'sustituir': {
      if (mando !== 'independiente' || !PERFILES.includes(accion.perfil)) return false;
      if (politica.sustituirDesde && fecha < politica.sustituirDesde) return false;
      const s = p.sustituir;
      politica.sustituirDesde = sumarMeses(fecha, s.meses);
      politica.sucesor = null;
      cambiarCredibilidad(banco, -s.credibilidad);
      cambiarConfianza(estado.economia, -s.confianza);
      nombrarGobernador(banco, accion.perfil, sumarMeses(fecha, 12 * config.mandatoAnios));
      anotarDecision(partida, pais, 'gobernadorSustituido', {
        fecha,
        popularidad: -s.popularidad,
        banco: { id: pais, perfil: accion.perfil },
      });
      return true;
    }
    case 'reformar': {
      if (mando !== 'independiente' && mando !== 'gobierno') return false;
      if (politica.reforma || banco.independiente === accion.independiente) return false;
      if (politica.reformaDesde && fecha < politica.reformaDesde) return false;
      const vota = fechaDeLaReforma(estado, fecha);
      politica.reforma = { independiente: accion.independiente, vota };
      return true;
    }
    case 'fijar': {
      if (mando !== 'gobierno') return false;
      const valor =
        accion.valor === null || !Number.isFinite(accion.valor)
          ? null
          : entre(Math.round(accion.valor * 100) / 100, config.minimo, config.maximo);
      politica.tipo = valor === banco.tipo ? null : valor;
      return true;
    }
    case 'objetivo': {
      const [min, max] = config.limitesObjetivo as [number, number];
      const valor = entre(Math.round(accion.valor * 2) / 2, min, max);
      if (mando !== 'gobierno' || !Number.isFinite(valor) || valor === banco.objetivo) return false;
      if (politica.objetivoDesde && fecha < politica.objetivoDesde) return false;
      cambiarCredibilidad(banco, -costeDelObjetivo(banco, valor));
      banco.objetivo = valor;
      politica.objetivoDesde = sumarMeses(fecha, p.objetivo.meses);
      llevarTipos(estado.economia, banco, false);
      return true;
    }
    case 'dinero': {
      if (mando !== 'gobierno') return false;
      const creado = crearDinero(estado, banco, accion.importe, fecha);
      if (creado <= 0) return false;
      llevarTipos(estado.economia, banco, false);
      anotarDecision(partida, pais, 'dineroNuevo', { fecha, dinero: creado, banco: { id: pais } });
      return true;
    }
  }
}

/** Credibilidad que cuesta otro objetivo: siempre algo, y más si se acepta más inflación. */
export const costeDelObjetivo = (banco: BancoCentral, valor: number): number =>
  p.objetivo.credibilidad + p.objetivo.porPunto * Math.max(0, valor - banco.objetivo);

// ── Cada mes ──

/** El país en el que se cuenta lo que decide un banco central. */
function paisDelBanco(partida: Partida, banco: string): string {
  if (!esUnion(banco)) return banco;
  const propio = partida.jugador.paisId;
  return unionDelPais(propio, partida) === banco ? propio : config.uniones[banco].sede;
}

/** ¿Se cuenta en las noticias? Lo del jugador, lo de los grandes bancos y los golpes de timón. */
const seCuenta = (partida: Partida, banco: string, cambio: number): boolean =>
  banco === bancoDelPais(partida.jugador.paisId, partida) ||
  config.noticias.bancos.includes(banco) ||
  Math.abs(cambio) >= config.noticias.cambio;

/** Avisa al jugador de lo que ha salido de su petición o de su presión. */
function contarAlJugador(
  partida: Partida,
  tipo: 'peticionLograda' | 'peticionRechazada',
  fecha: string,
  banco: string,
  sentido: Sentido,
  puntos: number,
): void {
  const pais = partida.jugador.paisId;
  avisar(
    partida,
    anotarDecision(partida, pais, tipo, {
      fecha,
      popularidad: puntos,
      banco: { id: banco, sentido, tipo: partida.bancos![banco]!.tipo },
    }),
    false,
  );
}

/** La reunión de una unión en la que está el jugador: con su petición y sus apoyos. */
function reunionConPeticion(partida: Partida, union: Union, fecha: string): void {
  const politica = politicaDe(partida);
  const { peticion } = politica;
  const sinPedir = resultadoDeLaVotacion(votarTipos(partida, union));
  const reunion = reunirUnion(partida, union, fecha, posturasDe(partida));
  if (!reunion || peticion === null) return;
  politica.peticion = null;
  politica.apoyos = {};
  const salio = resultadoDeLaVotacion(reunion);
  const { economia } = partida.paises[partida.jugador.paisId]!;
  if (salio !== peticion) {
    // (Pedir que no se muevan no enfada a nadie.)
    const cuesta = peticion !== 0;
    if (cuesta && economia) cambiarConfianza(economia, -p.peticion.confianza);
    contarAlJugador(
      partida,
      'peticionRechazada',
      fecha,
      union,
      peticion,
      cuesta ? -p.peticion.popularidad : 0,
    );
  } else if (salio !== sinPedir) {
    // Solo se gana algo si la petición ha cambiado el resultado.
    contarAlJugador(partida, 'peticionLograda', fecha, union, peticion, p.peticion.lograda);
  }
}

/** La reunión del banco independiente del jugador, con su presión en público. */
function reunionConPresion(partida: Partida, banco: BancoCentral, fecha: string, azar: Azar): void {
  const pais = partida.jugador.paisId;
  const politica = politicaDe(partida);
  const { presion } = politica;
  const cede = presion !== null && azar.probabilidad(probabilidadDePresion(partida, pais, presion));
  const antes = banco.tipo;
  reunirBanco(banco, situacionDe(partida, pais)!, fecha, true);
  if (presion === null) return;
  politica.presion = null;
  politica.presiones += 1;
  if (cede) {
    // Un cuarto de punto en ese sentido, aunque fuese a hacer lo contrario.
    const suyo = (banco.tipo - antes) * presion;
    ponerTipo(banco, antes + presion * (Math.max(0, suyo) + config.paso), fecha);
  }
  contarAlJugador(
    partida,
    cede ? 'peticionLograda' : 'peticionRechazada',
    fecha,
    pais,
    presion,
    cede ? 0 : -p.presion.popularidad,
  );
}

/** La reunión del banco que manda el jugador: se aplica el tipo que haya decidido. */
function reunionDelGobierno(partida: Partida, banco: BancoCentral, fecha: string): number {
  const politica = politicaDe(partida);
  const antes = banco.tipo;
  if (politica.tipo !== null) ponerTipo(banco, politica.tipo, fecha);
  politica.tipo = null;
  return popularidadDeLosTipos(banco.tipo - antes);
}

/** Al acabar el mandato, el que haya elegido el jugador o el que toque. */
function relevo(
  partida: Partida,
  id: string,
  banco: BancoCentral,
  fecha: string,
  azar: Azar,
): void {
  if (fecha < banco.gobernador.hasta) return;
  const propio = id === partida.jugador.paisId;
  const politica = politicaDe(partida);
  const perfil = (propio ? politica.sucesor : null) ?? perfilAlAzar(azar.siguiente());
  nombrarGobernador(banco, perfil, sumarMeses(banco.gobernador.hasta, 12 * config.mandatoAnios));
  if (propio) politica.sucesor = null;
  if (banco.independiente && seCuenta(partida, id, 0)) {
    anotarDecision(partida, paisDelBanco(partida, id), 'gobernadorNuevo', {
      fecha,
      banco: { id, perfil },
    });
  }
}

/** Alguna vez, un gobierno de la IA le quita la independencia a su banco, o se la da. */
function reformaDeLaIa(
  partida: Partida,
  pais: string,
  estado: PaisConDatos,
  banco: BancoCentral,
  fecha: string,
  azar: Azar,
): void {
  const r = config.ia.reforma;
  const servicio = servicioDe(estado, 'economia');
  const quiere = banco.independiente
    ? estado.popularidad < r.popularidad && servicio < r.servicioQuitar
    : estado.economia.inflacion > r.inflacion && servicio > r.servicioDar;
  if (!quiere || !azar.probabilidad((banco.independiente ? r.quitar : r.dar) / 12)) return;
  votarReforma(partida, pais, !banco.independiente, fecha, azar);
}

function mesDelBanco(
  partida: Partida,
  id: string,
  banco: BancoCentral,
  fecha: string,
  azar: Azar,
): void {
  const situacion = situacionDe(partida, id);
  if (!situacion) return;
  const antes = banco.tipo;
  const propio = partida.jugador.paisId;
  let puntos = 0;
  desgastarAjuste(banco);
  relevo(partida, id, banco, fecha, azar);
  if (esUnion(id)) {
    if (unionDelPais(propio, partida) === id) reunionConPeticion(partida, id, fecha);
    else reunirUnion(partida, id, fecha);
  } else if (id !== propio) {
    const estado = partida.paises[id];
    if (conDatos(estado)) {
      if (!banco.independiente) {
        const creado = decidirComoIa(estado, banco, fecha, azar);
        if (creado > config.noticias.dinero * pibNominal(estado.economia)) {
          anotarDecision(partida, id, 'dineroNuevo', { fecha, dinero: creado, banco: { id } });
        }
      }
      reformaDeLaIa(partida, id, estado, banco, fecha, azar);
    }
    reunirBanco(banco, situacion, fecha, true);
  } else if (banco.independiente) reunionConPresion(partida, banco, fecha, azar);
  else puntos = reunionDelGobierno(partida, banco, fecha);
  const cambio = banco.tipo - antes;
  if (cambio !== 0 && seCuenta(partida, id, cambio)) {
    anotarDecision(partida, paisDelBanco(partida, id), cambio > 0 ? 'tiposSuben' : 'tiposBajan', {
      fecha,
      popularidad: puntos,
      banco: { id, tipo: banco.tipo, de: antes },
    });
  }
  avanzarCredibilidad(banco, situacion.inflacion);
  banco.serie.push(banco.tipo);
}

/** El día de la votación de la ley del jugador. */
function votarLaDelJugador(partida: Partida, fecha: string, azar: Azar): void {
  const politica = partida.politicaMonetaria;
  if (!politica?.reforma || fecha < politica.reforma.vota) return;
  const { independiente } = politica.reforma;
  politica.reforma = null;
  politica.reformaDesde = sumarMeses(fecha, p.reforma.espera);
  votarReforma(partida, partida.jugador.paisId, independiente, fecha, azar);
  // Lo que se le hubiera pedido al banco ya no cuenta.
  politica.presion = null;
  politica.tipo = null;
}

/** Sistema del banco central: las reuniones del día 1 y las leyes, antes de la economía. */
export const sistemaBancoCentral: Sistema = (pasos, partida, azar) => {
  if (!partida.bancos) return;
  for (const paso of pasos) {
    if (paso.ritmo === 'diario') votarLaDelJugador(partida, paso.fecha, azar);
    if (paso.ritmo !== 'mensual') continue;
    for (const [id, banco] of Object.entries(partida.bancos)) {
      mesDelBanco(partida, id, banco, paso.fecha, azar);
    }
    for (const [pais, estado] of Object.entries(partida.paises)) {
      const banco = partida.bancos[bancoDelPais(pais, partida)];
      if (banco && estado.economia)
        llevarTipos(estado.economia, banco, papelDe(pais, partida) !== 'propio');
    }
    const politica = partida.politicaMonetaria;
    if (politica) {
      politica.favores *= p.apoyo.olvido;
      politica.presiones *= p.presion.olvido;
    }
  }
};
