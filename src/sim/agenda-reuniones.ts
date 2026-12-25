/**
 * Quien pide una reunión (tarea f34-t3; decisión del jugador, 23/12/2026): como mucho uno al mes, solo si
 * tiene un motivo, y llega con una propuesta. Si no se le atiende en ese mes, se molesta un poco. Los días
 * de las reuniones están en citas.ts.
 *
 * Motor puro, sin interfaz; parámetros en «agenda», en src/sim/config/reuniones.json.
 */
import type { PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/reuniones.json';
import { temasPosibles, type AsuntoTema, type Tema } from './conversacion';
import { sumarMeses } from './efectos';
import {
  impedimentoPeticion,
  peticionesPara,
  type Propuesta,
  type TipoPeticion,
} from './negociacion';
import type { Partida } from './partida';
import {
  DEL_PAIS,
  idDelLider,
  lideresCercanos,
  ministrosConQuienHablar,
  opinionDe,
  personajeDe,
  recordarle,
  type IdPersonaje,
  type Personaje,
} from './personajes';
import { promesasPara, type PromesaPedida, type TipoPromesa } from './promesas';
import { horaAbsoluta, momentoDe } from './reloj';
import type { Reuniones } from './reuniones';
import { programar } from './sucesos';

const A = config.agenda;
/** Alguien que quiere hablar con el Gobierno, con lo que propone. */
export interface Solicitud {
  id: string;
  con: IdPersonaje;
  semilla: number;
  fecha: string;
  hasta: string;
  tema: Tema;
  propuesta: Propuesta & { pide: TipoPeticion; promesa: PromesaPedida };
}

const reunionesDe = (partida: Partida): Reuniones | undefined =>
  partida.paises[partida.jugador.paisId]?.reuniones;

/** Quien pide hablar, si sigue esperando. */
export function solicitudDe(partida: Partida): Solicitud | null {
  const solicitud = reunionesDe(partida)?.solicitud;
  if (!solicitud || solicitud.hasta <= partida.fecha) return null;
  return personajeDe(partida, solicitud.con)?.semilla === solicitud.semilla ? solicitud : null;
}

// ── Las peticiones ──

/** Lo que pide cada uno según lo que le preocupa. */
const PROMESAS_DE: Partial<Record<AsuntoTema, readonly TipoPromesa[]>> = {
  paro: ['bajarParo', 'masGasto'],
  servicios: ['masGasto', 'noRecortar', 'prioridad'],
  impuestos: ['bajarImpuesto', 'noSubirImpuestos'],
  crecimiento: ['bajarImpuesto', 'masGasto'],
  cuentas: ['menosDeficit', 'noSubirImpuestos'],
  dinero: ['masGasto', 'noRecortar'],
  equipo: ['prioridad', 'masGasto', 'seguir'],
  popularidad: ['seguir', 'bajarParo', 'masGasto'],
  relacion: ['visados', 'ayudaMutua', 'comprarDeuda'],
  comercio: ['comprarDeuda', 'ayudaMutua'],
};

interface Candidato {
  personaje: Personaje;
  tema: Tema;
  peso: number;
}

/** Quién tiene hoy un motivo para pedir una reunión. */
export function quienTieneMotivo(partida: Partida): Candidato[] {
  const { ultimas = {}, pedidas = {} } = reunionesDe(partida)!;
  const desde = sumarMeses(partida.fecha, -A.descansa);
  const descansa = (id: string): boolean =>
    (ultimas[id] ?? '') > desde || (pedidas[id] ?? '') > desde;
  const personas = [
    ...DEL_PAIS.map((id) => personajeDe(partida, id)),
    ...ministrosConQuienHablar(partida),
    ...lideresCercanos(partida).map((pais) => personajeDe(partida, idDelLider(pais))),
  ].filter((p): p is Personaje => p !== null && !descansa(p.id));
  return personas.flatMap((personaje): Candidato[] => {
    const opinion = opinionDe(partida, personaje);
    const temas = temasPosibles(partida, personaje);
    if (personaje.clase === 'lider') {
      // (Uno que se lleva bien propone comerciar; uno que se lleva mal, arreglarlo.)
      const tema = temas.find(({ asunto }) => asunto === (opinion >= 55 ? 'comercio' : 'relacion'));
      return tema && (opinion >= 55 || opinion < 35)
        ? [{ personaje, tema, peso: A.pesos.lider }]
        : [];
    }
    if (personaje.clase === 'ministro') {
      const tema = temas.find(({ asunto }) => asunto === 'equipo');
      return tema && opinion < A.lealtad ? [{ personaje, tema, peso: A.pesos.ministro }] : [];
    }
    const tema = temas.find(({ asunto, estado }) => estado === 'mal' && PROMESAS_DE[asunto]);
    return tema && opinion < A.opinion
      ? [{ personaje, tema, peso: A.pesos.pais * (1 + (A.opinion - opinion) / 25) }]
      : [];
  });
}

/** Lo que propone: algo suyo a cambio de una promesa. */
function loQuePropone(
  partida: Partida,
  { personaje, tema }: Candidato,
  azar: Azar,
): Solicitud['propuesta'] | null {
  const promesas = promesasPara(partida, personaje);
  const promesa = (PROMESAS_DE[tema.asunto] ?? [])
    .map((tipo) => promesas.find((p) => p.tipo === tipo))
    .find((p) => p !== undefined);
  const ofrece = peticionesPara(personaje).filter(
    (pide) =>
      !(A.noOfrecen as readonly string[]).includes(pide) &&
      !impedimentoPeticion(partida, personaje, pide),
  );
  if (!promesa || ofrece.length === 0) return null;
  return { pide: azar.elegir(ofrece), dinero: 0, promesa };
}

/** El primer día del mes: caduca lo que no se ha atendido y, a veces, alguien pide una reunión. */
export function mesDeAgenda(partida: Partida, fecha: string, azar: Azar): void {
  const reuniones = reunionesDe(partida)!;
  const estado = partida.paises[partida.jugador.paisId] as PaisConDatos;
  const { solicitud } = reuniones;
  if (solicitud) {
    delete reuniones.solicitud;
    if (personajeDe(partida, solicitud.con)?.semilla === solicitud.semilla) {
      recordarle(estado, solicitud.con, { tipo: 'sinAtender', ...A.sinAtender }, fecha);
    }
  }
  if (reuniones.mesa) return;
  // (Quien ya tiene día no pide otro.)
  const citados = new Set(reuniones.citas?.filter(({ hecha }) => !hecha).map(({ con }) => con));
  const candidatos = quienTieneMotivo(partida).filter(({ personaje: p }) => !citados.has(p.id));
  if (candidatos.length === 0 || !azar.probabilidad(A.probabilidad)) return;
  let resto = azar.siguiente() * candidatos.reduce((t, { peso }) => t + peso, 0);
  const quien = candidatos.find(({ peso }) => (resto -= peso) <= 0) ?? candidatos.at(-1)!;
  const propuesta = loQuePropone(partida, quien, azar);
  if (!propuesta) return;
  const { id: con, semilla } = quien.personaje;
  const id = `solicitud-${fecha}`;
  reuniones.solicitud = {
    id,
    con,
    semilla,
    fecha,
    hasta: sumarMeses(fecha, 1),
    tema: quien.tema,
    propuesta,
  };
  reuniones.pedidas = { ...reuniones.pedidas, [con]: fecha };
  // Un aviso discreto (tipo «reuniones»: src/sim/avisos.ts).
  const cuando = momentoDe(horaAbsoluta(partida) + 1);
  partida.agenda = programar(partida.agenda, {
    id,
    titulo: '',
    texto: '',
    ...cuando,
    importante: false,
    origen: 'evento',
    solicitud: { personaje: quien.personaje, tema: quien.tema },
  });
}

/** Se le dice que no: se molesta algo menos que si no se le contesta. */
export function rechazarSolicitud(partida: Partida): boolean {
  const solicitud = solicitudDe(partida);
  if (!solicitud) return false;
  delete reunionesDe(partida)!.solicitud;
  const estado = partida.paises[partida.jugador.paisId] as PaisConDatos;
  recordarle(estado, solicitud.con, { tipo: 'rechazada', ...A.rechazada }, partida.fecha);
  return true;
}
