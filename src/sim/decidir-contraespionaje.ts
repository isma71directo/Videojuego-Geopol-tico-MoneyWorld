/**
 * Lo que hacen los servicios secretos de los demás (Fase 60): llegan a escondidas al país del jugador, intentan cosas y a veces se
 * descubren; y lo que se decide con los agentes descubiertos y con los presos. También se espían entre ellos. Las cuentas están en
 * contraespionaje.ts. Parámetros en config/contraespionaje.json. Motor puro, sin interfaz.
 */
import { avisar, cambiarPopularidad, conDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/contraespionaje.json';
import {
  apresar,
  cuantasRedes,
  loQueIntentaria,
  preverPresos,
  preverSalidaRed,
  probabilidadDeAtacar,
  probabilidadDeDescubrir,
  probabilidadDelAtaque,
  quienesEspiarian,
  SALIDAS_RED,
  soltarA,
  type Ataque,
  type QuePresos,
  type RedAjena,
  type SalidaRed,
} from './contraespionaje';
import { causar } from './decidir-operaciones';
import { anotarSecreto } from './decidir-secretos';
import { ponerTension } from './decidir-tension';
import { golpear } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import type { Sistema } from './motor';
import { enPuntosDeRecuerdo } from './operaciones-secretas';
import type { Partida } from './partida';
import { apuntarEntre, relacionEntre } from './relaciones';
import { nivelDelServicio, type Secretos } from './secretos';
import { nivelDeTension, sinRelaciones } from './tension';
import { enLaImagen, losImportantes } from './visitas';

const { ajenas: J, pierde: X, hallazgo: H, ofensa: O, presos: P, ia: I, historia } = config;

export type AccionContraespionaje =
  { ajena: { id: string; salida: SalidaRed } } | { presos: { con: string; que: QuePresos } };
export const esDeContraespionaje = (accion: object): accion is AccionContraespionaje =>
  'ajena' in accion || 'presos' in accion;

const idNuevo = (partida: Partida): string =>
  `s${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`;
const entreDos = ([min, max]: readonly number[], azar: Azar): number =>
  min! + (max! - min!) * azar.siguiente();
/** Una de la lista, según lo que pesa cada una. */
function segunPeso<X>(lista: readonly (readonly [X, number])[], azar: Azar): X | null {
  const todo = lista.reduce((t, [, n]) => t + n, 0);
  if (!(todo > 0)) return null;
  let resto = azar.siguiente() * todo;
  for (const [x, n] of lista) if ((resto -= n) < 0) return x;
  return lista.at(-1)![0];
}
const cambiarRed = (s: Secretos, id: string, cambia: Partial<RedAjena> | null): void => {
  s.ajenas = (s.ajenas ?? []).flatMap((r) =>
    r.id !== id ? [r] : cambia ? [{ ...r, ...cambia }] : [],
  );
};
const entrePaises = (
  partida: Partida,
  a: string,
  b: string,
  tipo: string,
  relacion: number,
  meses: number,
): void => apuntarEntre(partida, a, b, { tipo, puntos: enPuntosDeRecuerdo(relacion), meses });

// ── Lo que hacen ──

/** Llegan agentes de otro país, sin que se sepa. */
export function llegaUnaRed(partida: Partida, pais: string, azar: Azar): RedAjena | null {
  const s = partida.paises[pais]!.secretos!;
  const quien = segunPeso(
    quienesEspiarian(partida, pais).map(({ de, peso }) => [de, peso] as const),
    azar,
  );
  if (!quien) return null;
  const agentes = azar.entero(J.agentes[0]!, J.agentes[1]!);
  const red: RedAjena = { id: idNuevo(partida), de: quien, agentes, desde: partida.fecha };
  s.ajenas = [...(s.ajenas ?? []), red];
  return red;
}
/** Se sabe que un país espía: sirve de motivo para presionarlo. */
function ofender(partida: Partida, s: Secretos, de: string): void {
  s.ofensas = { ...s.ofensas, [de]: sumarMeses(partida.fecha, O.meses) };
}
/** Se descubre una red: hay unos días para decidir. */
export function descubrirRed(partida: Partida, pais: string, red: RedAjena): void {
  const s = partida.paises[pais]!.secretos!;
  const hasta = sumarDias(partida.fecha, H.dias);
  cambiarRed(s, red.id, { hasta });
  ofender(partida, s, red.de);
  const hecho = anotarSecreto(
    partida,
    pais,
    'redDescubierta',
    { con: red.de, agentes: red.agentes, hasta },
    { intensidad: 3 },
  );
  avisar(partida, hecho, true);
}
/** Otro país intenta algo contra el del jugador. */
export function atacar(partida: Partida, pais: string, red: RedAjena, azar: Azar): void {
  const estado = partida.paises[pais]!;
  const s = estado.secretos!;
  const tipo = segunPeso<Ataque>(loQueIntentaria(partida, pais, red.de), azar);
  if (!tipo || !conDatos(estado)) return;
  const p = probabilidadDelAtaque(partida, pais, red.de, tipo);
  const sale = !red.vigilada && azar.probabilidad(p.sale);
  const seSabe = !!red.vigilada || azar.probabilidad(sale ? p.autor : p.siFalla);
  const con = seSabe ? { con: red.de } : {};
  if (!sale) {
    // (Si no sale y no se sabe quién ha sido, no se entera nadie.)
    if (!seSabe) return;
    const evitado = anotarSecreto(
      partida,
      pais,
      'ataqueEvitado',
      { ...con, operacion: tipo },
      { popularidad: red.vigilada ? 0 : X.evita },
    );
    avisar(partida, evitado, false);
  } else {
    let popularidad = 0;
    switch (tipo) {
      case 'robarTecnologia':
        golpear(estado.economia, { capital: 0, trabajo: 0, productividad: -X.robarTecnologia });
        break;
      case 'desacreditar':
        popularidad = Math.round(10 * entreDos(X.desacreditar.popularidad, azar)) / 10;
        enLaImagen(partida, pais, X.desacreditar.imagen[0]!, X.desacreditar.imagen[1]!);
        break;
      case 'financiarOposicion': {
        const [min, max] = X.financiarOposicion.protesta;
        popularidad = X.financiarOposicion.popularidad;
        causar(partida, 'manifestaciones', pais, azar.entero(min!, max!), azar);
        break;
      }
      case 'sabotear': {
        const que = azar.probabilidad(0.5) ? 'accidenteIndustrial' : 'apagon';
        causar(partida, que, pais, azar.entero(X.sabotear[0]!, X.sabotear[1]!), azar);
        break;
      }
      case 'ciberatacar': {
        const [min, max] = X.ciberatacar;
        causar(partida, 'ciberataque', pais, azar.entero(min!, max!), azar);
        break;
      }
    }
    const hecho = anotarSecreto(
      partida,
      pais,
      'ataqueSecreto',
      { ...con, operacion: tipo },
      { popularidad, intensidad: 3 },
    );
    avisar(partida, hecho, seSabe);
  }
  if (!seSabe) return;
  ofender(partida, s, red.de);
  if (!red.vigilada && !red.hasta)
    cambiarRed(s, red.id, { hasta: sumarDias(partida.fecha, H.dias) });
}

// ── Decidir ──

function salir(partida: Partida, pais: string, red: RedAjena, salida: SalidaRed, azar: Azar): void {
  const s = partida.paises[pais]!.secretos!;
  const p = preverSalidaRed(partida, pais, red, salida);
  if (salida === 'vigilar') {
    s.ajenas = s.ajenas!.map((r) => {
      if (r.id !== red.id) return r;
      const { id, de, agentes, desde } = r;
      return { id, de, agentes, desde, vigilada: true };
    });
  } else cambiarRed(s, red.id, null);
  const { expulsar: e, detener: d } = H;
  if (salida === 'expulsar') {
    entrePaises(partida, pais, red.de, 'espionaje', e.relacion, e.meses);
    const suya = s.redes[red.de];
    if (suya)
      s.redes = {
        ...s.redes,
        [red.de]: { ...suya, contactos: Math.round(suya.contactos * (1 - e.contactos)) },
      };
  }
  if (salida === 'detener') {
    entrePaises(partida, pais, red.de, 'espionaje', d.relacion, d.meses);
    enLaImagen(partida, pais, d.imagen[0]!, d.imagen[1]!);
    enLaImagen(partida, red.de, d.suya[0]!, d.suya[1]!);
    apresar(s, 'presos', red.de, red.agentes, partida.fecha);
  }
  anotarSecreto(
    partida,
    pais,
    'redSalida',
    { con: red.de, agentes: red.agentes, salida },
    { intensidad: salida === 'detener' ? 3 : 1, popularidad: p.popularidad },
  );
  if (!p.responde || !azar.probabilidad(p.responde)) return;
  const antes = nivelDeTension(partida, red.de, pais);
  if (antes >= 2) return;
  const nivel = antes ? 2 : 1;
  ponerTension(partida, red.de, pais, nivel, 'espionaje');
  avisar(
    partida,
    anotarSecreto(partida, pais, 'espionajeResponde', { con: red.de, paso: nivel }),
    nivel >= 2,
  );
}
export function decidirContraespionaje(
  partida: Partida,
  pais: string,
  accion: AccionContraespionaje,
  azar: Azar,
): boolean {
  const estado = partida.paises[pais];
  const s = estado?.secretos;
  if (!conDatos(estado) || !s) return false;
  if ('ajena' in accion) {
    const { id, salida } = accion.ajena;
    const red = s.ajenas?.find((r) => r.id === id);
    // (Las que no se han descubierto no se pueden tocar.)
    if (!red || !(red.hasta || red.vigilada) || !SALIDAS_RED.includes(salida)) return false;
    if (salida === 'vigilar' && red.vigilada) return false;
    if (preverSalidaRed(partida, pais, red, salida).no) return false;
    salir(partida, pais, red, salida, azar);
    return true;
  }
  const { con, que } = accion.presos;
  if (que !== 'canje' && que !== 'soltar' && que !== 'traer') return false;
  const p = preverPresos(partida, pais, con, que);
  if (p.no) return false;
  const vuelven = que === 'soltar' ? 0 : soltarA(s, 'detenidos', con);
  const suyos = que === 'traer' ? 0 : soltarA(s, 'presos', con);
  s.agentes += vuelven;
  estado.tesoreria -= p.coste;
  if (que !== 'traer') {
    const [puntos, meses] = que === 'canje' ? P.canje : P.soltar;
    entrePaises(partida, pais, con, 'canje', puntos!, meses!);
  }
  anotarSecreto(
    partida,
    pais,
    'presosVuelven',
    { con, que, agentes: vuelven || suyos },
    { coste: p.coste, popularidad: p.popularidad },
  );
  return true;
}

// ── Cada día y cada mes ──

/** Los demás también se espían entre ellos. */
export function seEspian(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  const lista = losImportantes(partida, 45).filter((x) => x !== yo);
  const parejas = lista.flatMap((de) =>
    lista
      .filter(
        (a) =>
          a !== de &&
          nivelDelServicio(partida, de) >= J.nivel &&
          relacionEntre(partida, de, a) < I.desde,
      )
      .map((a) => [[de, a] as const, 20 + I.desde - relacionEntre(partida, de, a)] as const),
  );
  const pareja = segunPeso(parejas, azar);
  if (!pareja) return;
  const [de, a] = pareja;
  if (azar.probabilidad(I.detenidos)) detenidosEntreOtros(partida, de, a, azar.entero(1, 6), azar);
  else {
    const tipo = azar.probabilidad(0.6) ? 'ciberatacar' : 'desacreditar';
    if (tipo === 'ciberatacar') causar(partida, 'ciberataque', a, azar.entero(1, 3), azar);
    else
      cambiarPopularidad(
        partida.paises[a]!,
        idNuevo(partida),
        entreDos(X.desacreditar.popularidad, azar),
      );
    entrePaises(partida, de, a, 'juegoSucio', I.relacion[0]!, I.relacion[1]!);
    anotarSecreto(partida, a, 'ataqueAjeno', { con: de, operacion: tipo }, { intensidad: 2 });
    quizaPresione(partida, a, de, azar);
  }
}
function quizaPresione(partida: Partida, de: string, a: string, azar: Azar): void {
  if (nivelDeTension(partida, de, a) || sinRelaciones(partida, de, a)) return;
  if (azar.probabilidad(I.presion)) ponerTension(partida, de, a, 1, 'espionaje');
}
function detenidosEntreOtros(
  partida: Partida,
  de: string,
  a: string,
  agentes: number,
  azar: Azar,
): void {
  entrePaises(partida, de, a, 'espionaje', I.relacion[0]!, I.relacion[1]!);
  anotarSecreto(partida, a, 'espiasAjenos', { con: de, agentes }, { intensidad: 2 });
  quizaPresione(partida, a, de, azar);
}
/** Lo que pasó de verdad, si la partida sigue la historia. */
function loDeLaHistoria(partida: Partida, fecha: string, azar: Azar): void {
  const yo = partida.jugador.paisId;
  for (const h of historia) {
    if (h.fecha !== fecha || !conDatos(partida.paises[h.a])) continue;
    if (h.que === 'ciberatacar') {
      causar(partida, 'ciberataque', h.a, 3, azar);
      continue;
    }
    const [de, agentes] = [h.de!, h.agentes!];
    const s = partida.paises[yo]?.secretos;
    if (h.a === yo && s) {
      const red: RedAjena = { id: idNuevo(partida), de, agentes, desde: '2009-01-01' };
      s.ajenas = [...(s.ajenas ?? []).filter((r) => r.de !== de), red];
      descubrirRed(partida, yo, red);
    } else if (de !== yo) detenidosEntreOtros(partida, de, h.a, agentes, azar);
  }
}
function cadaMes(partida: Partida, pais: string, s: Secretos, azar: Azar): void {
  const { fecha } = partida;
  // Al empezar ya hay unas cuantas; después van llegando.
  const caben = cuantasRedes(partida, pais);
  if (!s.ajenas) {
    s.ajenas = [];
    for (let i = 0; i < caben; i++) llegaUnaRed(partida, pais, azar);
  } else if (s.ajenas.length < caben && azar.probabilidad(J.nueva))
    llegaUnaRed(partida, pais, azar);
  for (const red of s.ajenas) {
    if (red.vigilada) {
      if (azar.probabilidad(H.vigilar.fuga)) {
        cambiarRed(s, red.id, null);
        avisar(partida, anotarSecreto(partida, pais, 'redEscapa', { con: red.de }), false);
      } else if (azar.probabilidad(probabilidadDeAtacar(partida, pais, red.de)))
        atacar(partida, pais, red, azar);
      continue;
    }
    if (red.hasta || red.desde === fecha) continue;
    if (azar.probabilidad(probabilidadDeDescubrir(partida, pais, red.de)))
      descubrirRed(partida, pais, red);
    else if (azar.probabilidad(probabilidadDeAtacar(partida, pais, red.de)))
      atacar(partida, pais, red, azar);
  }
  // Los presos vuelven con el tiempo, y lo que se prometió y lo que ofendió se olvida.
  for (const que of ['presos', 'detenidos'] as const)
    for (const [con, x] of Object.entries(s[que] ?? {}))
      if (x.hasta <= fecha) {
        const n = soltarA(s, que, con);
        if (que === 'detenidos') s.agentes += n;
      }
  for (const que of ['prometen', 'ofensas'] as const) {
    const siguen = Object.entries(s[que] ?? {}).filter(([, x]) => x > fecha);
    if (siguen.length) s[que] = Object.fromEntries(siguen);
    else delete s[que];
  }
}
export const sistemaContraespionaje: Sistema = (pasos, partida, azar) => {
  const pais = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    const s = partida.paises[pais]?.secretos;
    if (ritmo === 'diario') {
      if (partida.opciones.eventosHistoricos) loDeLaHistoria(partida, fecha, azar);
      // (Sin decidir a tiempo, se van.)
      for (const red of s?.ajenas ?? [])
        if (red.hasta && red.hasta <= fecha) {
          cambiarRed(s!, red.id, null);
          avisar(partida, anotarSecreto(partida, pais, 'redEscapa', { con: red.de }), false);
        }
    }
    if (ritmo !== 'mensual') continue;
    if (azar.probabilidad(I.mes)) seEspian(partida, azar);
    if (s && conDatos(partida.paises[pais])) cadaMes(partida, pais, s, azar);
  }
};
