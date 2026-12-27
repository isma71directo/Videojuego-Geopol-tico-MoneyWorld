/**
 * Lo que se decide sobre las operaciones secretas (Fase 60): empezarlas, dejarlas y contestar cuando se descubren; y lo que pasa
 * al terminar. Las cuentas están en operaciones-secretas.ts. Parámetros en config/operaciones-secretas.json. Motor puro, sin
 * interfaz.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  ocurrir,
  type Acontecimiento,
  type TipoAcontecimiento,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/operaciones-secretas.json';
import { apresar } from './contraespionaje';
import { anotarSecreto } from './decidir-secretos';
import { ponerTension } from './decidir-tension';
import { golpear } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { loQueSeCopia } from './informe-secreto';
import type { Sistema } from './motor';
import {
  claveOperacion,
  COMO_OPERACION,
  cuantoCaeria,
  danoDe,
  enPuntosDeRecuerdo,
  esDentro,
  OPERACIONES,
  preverOperacion,
  preverRespuesta,
  probabilidades,
  RESPUESTAS_CASO,
  susClientes,
  type CasoSecreto,
  type ComoOperacion,
  type DanoSecreto,
  type EfectoSecreto,
  type OperacionSecreta,
  type RespuestaCaso,
  type TipoOperacion,
} from './operaciones-secretas';
import type { Partida } from './partida';
import { apuntarEntre } from './relaciones';
import type { Secretos } from './secretos';
import { nivelDeTension, sinRelaciones, type NivelTension } from './tension';
import { enLaImagen, olvidarLoMalo, venderMas } from './visitas';

const { tipos: T, gana: G, casos: K, respuestas: R } = config;

export type AccionOperacion =
  | { operacion: { tipo: TipoOperacion; a: string; como: ComoOperacion } }
  /** Dejar una que se está preparando: vuelven los agentes, pero no el dinero. */
  | { dejar: string }
  | { caso: { id: string; que: RespuestaCaso } };
export const esDeOperacion = (accion: object): accion is AccionOperacion =>
  'operacion' in accion || 'dejar' in accion || 'caso' in accion;

const idNuevo = (partida: Partida): string =>
  `s${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`;
const entreDos = ([min, max]: readonly number[], azar: Azar): number =>
  min! + (max! - min!) * azar.siguiente();
function poner<C extends 'operaciones' | 'efectos' | 'casos'>(
  s: Secretos,
  que: C,
  lista: NonNullable<Secretos[C]>,
): void {
  if (lista.length) s[que] = lista;
  else delete s[que];
}

// ── Decidir ──

export function decidirOperacion(
  partida: Partida,
  pais: string,
  accion: AccionOperacion,
  azar: Azar,
): boolean {
  const estado = partida.paises[pais];
  const s = estado?.secretos;
  if (!conDatos(estado) || !s) return false;
  if ('caso' in accion) {
    const caso = s.casos?.find((x) => x.id === accion.caso.id);
    if (!caso || !RESPUESTAS_CASO.includes(accion.caso.que)) return false;
    contestar(partida, pais, caso, accion.caso.que, azar);
    return true;
  }
  if ('dejar' in accion) {
    const quedan = (s.operaciones ?? []).filter((x) => x.id !== accion.dejar);
    if (quedan.length === (s.operaciones?.length ?? 0)) return false;
    poner(s, 'operaciones', quedan);
    return true;
  }
  const { tipo, a, como } = accion.operacion;
  if (!OPERACIONES.includes(tipo) || !COMO_OPERACION.includes(como)) return false;
  if (!partida.paises[a]) return false;
  const p = preverOperacion(partida, pais, { tipo, a, como });
  if (p.no) return false;
  estado.tesoreria -= p.coste;
  const { fecha } = partida;
  const nueva: OperacionSecreta = {
    ...{ id: idNuevo(partida), tipo, a, como, agentes: p.agentes },
    ...{ desde: fecha, hasta: sumarMeses(fecha, p.meses) },
  };
  s.operaciones = [...(s.operaciones ?? []), nueva];
  return true;
}

// ── Al terminar ──

/** Pasa algo malo en el otro país, como si fuera un accidente. */
export function causar(
  partida: Partida,
  tipo: TipoAcontecimiento,
  pais: string,
  intensidad: number,
  azar: Azar,
): void {
  const lugar = Math.round(1000 * azar.siguiente()) / 1000;
  ocurrir(partida, { tipo, pais, fecha: partida.fecha, lugar, intensidad });
}
/** Cae el Gobierno del otro país y llega uno que se lleva bien con el propio. */
function caeElGobierno(partida: Partida, pais: string, a: string): void {
  const s = partida.paises[pais]!.secretos!;
  const x = G.financiarOposicion;
  s.caidos = { ...s.caidos, [a]: (s.caidos?.[a] ?? 0) + 1 };
  olvidarLoMalo(partida, pais, a, x.olvida);
  const puntos = enPuntosDeRecuerdo(x.puntos);
  apuntarEntre(partida, pais, a, { tipo: 'gobiernoAmigo', puntos, meses: x.meses });
  if (nivelDeTension(partida, a, pais)) ponerTension(partida, a, pais, 0);
  const suyo = partida.paises[a]!;
  suyo.popularidad = Math.max(suyo.popularidad, x.empieza);
  avisar(partida, anotarSecreto(partida, pais, 'gobiernoCae', { con: a }, { intensidad: 4 }), true);
}
/** Lo que se consigue si sale bien. */
function conseguir(partida: Partida, pais: string, o: OperacionSecreta, azar: Azar): void {
  const estado = partida.paises[pais]!;
  const s = estado.secretos!;
  const { tipo, a } = o;
  const { dura } = T[tipo];
  const { fecha } = partida;
  const suyo = partida.paises[a];
  if (dura) {
    const efecto: EfectoSecreto = { tipo, a, hasta: sumarMeses(fecha, dura) };
    s.efectos = [...(s.efectos ?? []).filter((x) => x.tipo !== tipo || x.a !== a), efecto];
  }
  if (tipo === 'desacreditarOposicion')
    cambiarPopularidad(estado, o.id, G.desacreditarOposicion.popularidad);
  if (!conDatos(suyo) || a === pais) return;
  switch (tipo) {
    case 'desacreditar': {
      const { popularidad, imagen } = G.desacreditar;
      cambiarPopularidad(suyo, o.id, entreDos(popularidad, azar));
      enLaImagen(partida, a, imagen[0]!, imagen[1]!);
      break;
    }
    case 'financiarOposicion': {
      const cae = cuantoCaeria(partida, a);
      cambiarPopularidad(suyo, o.id, G.financiarOposicion.popularidad);
      causar(partida, 'manifestaciones', a, G.financiarOposicion.protesta, azar);
      if (azar.probabilidad(cae)) caeElGobierno(partida, pais, a);
      break;
    }
    case 'robarTecnologia':
      if (estado.economia)
        golpear(estado.economia, {
          ...{ capital: 0, trabajo: 0 },
          productividad: loQueSeCopia(partida, pais, a),
        });
      break;
    case 'sabotear': {
      const { fuerza, vende } = G.sabotear;
      for (const x of susClientes(partida, a, pais)) venderMas(partida, pais, x, vende);
      const que = azar.probabilidad(0.5) ? 'accidenteIndustrial' : 'apagon';
      causar(partida, que, a, azar.entero(fuerza[0]!, fuerza[1]!), azar);
      break;
    }
    case 'ciberatacar': {
      const { fuerza, contactos } = G.ciberatacar;
      causar(partida, 'ciberataque', a, azar.entero(fuerza[0]!, fuerza[1]!), azar);
      const red = s.redes[a] ?? { agentes: 0, contactos: 0, desde: fecha };
      const suma = Math.min(100, red.contactos + contactos);
      s.redes = { ...s.redes, [a]: { ...red, contactos: suma } };
      break;
    }
  }
}
export function terminarOperacion(
  partida: Partida,
  pais: string,
  o: OperacionSecreta,
  azar: Azar,
): void {
  const s = partida.paises[pais]!.secretos!;
  poner(
    s,
    'operaciones',
    (s.operaciones ?? []).filter((x) => x.id !== o.id),
  );
  const { tipo, a } = o;
  if (!esDentro(tipo) && !conDatos(partida.paises[a])) return;
  const { sale, siSale, siFalla } = probabilidades(partida, pais, tipo, a, o.como);
  const salio = azar.probabilidad(sale);
  const descanso = sumarMeses(partida.fecha, T[tipo].descanso);
  s.descansos = { ...s.descansos, [claveOperacion(tipo, a)]: descanso };
  const con = a === pais ? {} : { con: a };
  const hecho = anotarSecreto(
    partida,
    pais,
    'operacionHecha',
    { ...con, operacion: tipo, salio },
    { intensidad: 2 },
  );
  avisar(partida, hecho, false);
  if (salio) conseguir(partida, pais, o, azar);
  if (azar.probabilidad(salio ? siSale : siFalla)) descubrir(partida, pais, o, salio);
}

// ── Cuando se descubre ──

/** Se sabe quién ha sido: detienen a parte de los agentes y hay que contestar. */
export function descubrir(
  partida: Partida,
  pais: string,
  { tipo, a, agentes }: Pick<OperacionSecreta, 'tipo' | 'a' | 'agentes'>,
  salio: boolean,
): CasoSecreto {
  const s = partida.paises[pais]!.secretos!;
  const detenidos =
    esDentro(tipo) || tipo === 'ciberatacar'
      ? 0
      : Math.min(s.agentes, Math.ceil(agentes * K.detienen));
  s.agentes -= detenidos;
  const caso: CasoSecreto = {
    ...{ id: idNuevo(partida), tipo, a, salio },
    ...{ hasta: sumarDias(partida.fecha, K.dias), agentes: detenidos },
  };
  s.casos = [...(s.casos ?? []), caso];
  const hecho = anotarSecreto(
    partida,
    pais,
    'operacionDescubierta',
    {
      ...(a === pais ? {} : { con: a }),
      ...{ operacion: tipo, hasta: caso.hasta },
      ...(detenidos ? { agentes: detenidos } : {}),
    },
    { intensidad: 4 },
  );
  avisar(partida, hecho, true);
  return caso;
}
function hacerDano(
  partida: Partida,
  pais: string,
  { tipo, a }: CasoSecreto,
  dano: DanoSecreto,
  meses: number,
): void {
  enLaImagen(partida, pais, dano.imagen, K.imagen);
  if (a !== pais) {
    const puntos = enPuntosDeRecuerdo(dano.relacion);
    apuntarEntre(partida, pais, a, { tipo: 'juegoSucio', puntos, meses });
    return;
  }
  // (Contra la oposición o la prensa: se enfadan mucho.)
  const reuniones = partida.paises[pais]!.reuniones;
  if (!reuniones) return;
  const quien = tipo === 'callarPrensa' ? 'prensa' : 'oposicion';
  const { fecha } = partida;
  const [puntos, duran] = K.enfada as [number, number];
  const parte = dano.popularidad / T[tipo].dano.popularidad;
  reuniones.recuerdos[quien] = [
    ...(reuniones.recuerdos[quien] ?? []),
    {
      ...{ tipo: 'juegoSucio', puntos: Math.round(10 * puntos * parte) / 10 },
      ...{ fecha, hasta: sumarMeses(fecha, duran) },
    },
  ].slice(-12);
}
/** Lo que se contesta (o no) a una operación descubierta, y lo que pasa después. */
export function contestar(
  partida: Partida,
  pais: string,
  caso: CasoSecreto,
  que: RespuestaCaso | 'callar',
  azar: Azar,
): Acontecimiento {
  const s = partida.paises[pais]!.secretos!;
  poner(
    s,
    'casos',
    (s.casos ?? []).filter((x) => x.id !== caso.id),
  );
  const p = que === 'callar' ? null : preverRespuesta(partida, pais, caso, que);
  const creen = p?.creen === undefined ? undefined : azar.probabilidad(p.creen);
  const dano = p ? (creen === false ? p.siNo! : p.dano) : danoDe(caso.tipo, R.callar);
  const meses = que === 'reconocer' ? Math.round(K.meses * R.reconocer.meses) : K.meses;
  hacerDano(partida, pais, caso, dano, meses);
  if (p?.vuelven) s.agentes += p.vuelven;
  else apresar(s, 'detenidos', caso.a, caso.agentes, partida.fecha);
  if (p?.nivel) s.nivel = Math.max(5, s.nivel + p.nivel);
  if (p?.parada) s.parada = sumarMeses(partida.fecha, p.parada);
  const con = caso.a === pais ? {} : { con: caso.a };
  const hecho = anotarSecreto(
    partida,
    pais,
    'casoCerrado',
    { ...con, operacion: caso.tipo, respuesta: que, ...(creen === undefined ? {} : { creen }) },
    { intensidad: 3, popularidad: dano.popularidad },
  );
  avisar(partida, hecho, que === 'callar');
  // El otro país puede subir la presión.
  const { paso } = T[caso.tipo];
  const { a } = caso;
  if (a === pais || !paso || sinRelaciones(partida, pais, a)) return hecho;
  const antes = nivelDeTension(partida, a, pais);
  const responde =
    que === 'negar'
      ? T[caso.tipo].responde * (creen ? 0.2 : 1)
      : (p?.responde ?? T[caso.tipo].responde);
  const nivel = Math.min(2, Math.max(paso, antes + 1)) as NivelTension;
  if (nivel <= antes || !azar.probabilidad(responde)) return hecho;
  ponerTension(partida, a, pais, nivel, 'espionaje');
  const sube = anotarSecreto(partida, pais, 'espionajeResponde', { con: a, paso: nivel });
  avisar(partida, sube, nivel >= 2);
  return hecho;
}

// ── Cada día ──

export const sistemaOperaciones: Sistema = (pasos, partida, azar) => {
  const pais = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    const s = partida.paises[pais]?.secretos;
    if (!s) return;
    if (ritmo === 'diario') {
      for (const o of s.operaciones ?? [])
        if (o.hasta <= fecha) terminarOperacion(partida, pais, o, azar);
      for (const caso of s.casos ?? [])
        if (caso.hasta <= fecha) contestar(partida, pais, caso, 'callar', azar);
    }
    if (ritmo !== 'mensual') continue;
    if (s.efectos)
      poner(
        s,
        'efectos',
        s.efectos.filter((x) => x.hasta > fecha),
      );
    if (s.parada && s.parada <= fecha) delete s.parada;
    if (s.descansos) {
      const siguen = Object.entries(s.descansos).filter(([, x]) => x > fecha);
      if (siguen.length) s.descansos = Object.fromEntries(siguen);
      else delete s.descansos;
    }
  }
};
