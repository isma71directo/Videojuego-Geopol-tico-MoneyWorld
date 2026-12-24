/**
 * Convocar a alguien (tarea f34-a1): el botón «Reunirse» que hay en varias pantallas y la ventana en la
 * que se escoge el día en un calendario. También sirve para cambiar de día una cita.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import {
  antelacionDe,
  citaCon,
  citasPendientes,
  diasDe,
  impedimentoFecha,
  impedimentoReunion,
  molestiaPor,
  primerDia,
  type Cita,
} from '../sim/citas';
import config from '../sim/config/reuniones.json';
import { sumarDias, sumarMeses } from '../sim/efectos';
import { opinionDe, personajeDe, type IdPersonaje } from '../sim/personajes';
import { crearCalendario } from './componentes/calendario';
import { abrirVentana, type Ventana } from './componentes/ventana';
import { propio } from './consejo-vista';
import { el } from './dom';
import { entradasDe, marcasDe } from './entradas-agenda';
import { boton, nota } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { conQuien } from './nombres-reunion';
import { quienEs, retratoDelPersonaje } from './personajes-piezas';
import { medidorDeOpinion } from './personajes-vista';
import { abrirReunion, type OpcionesReunion } from './reunion-vista';
import { crearVista } from './vista-refrescable';
import './estilos/reuniones.css';

const c = 'juego.reuniones';
const a = `${c}.agenda`;

export interface OpcionesCitas extends OpcionesReunion {
  /** Lleva a la agenda, con un día escogido. */
  verAgenda?: (fecha: string) => void;
}

/** Las reuniones de la partida, para los botones que hay en otras pantallas. */
let reuniones: OpcionesCitas | null = null;
let ventana: Ventana | null = null;
export function prepararReuniones(opciones: OpcionesCitas | null): void {
  reuniones = opciones;
}
/** Cierra la ventana y olvida la partida (al salir de ella). */
export function olvidarCitar(): void {
  ventana?.cerrar(true);
  ventana = null;
  reuniones = null;
}

const mesDe = (fecha: string): string => fecha.slice(0, 7);

/** «Del 14 al 16 de enero de 2010», o el día, si es uno solo. */
export function textoTramo(desde: string, dias: number): string {
  const hasta = sumarDias(desde, dias - 1);
  if (dias <= 1) return formatearFechaLarga(desde);
  const [primero, ultimo] = [formatearFechaLarga(desde), formatearFechaLarga(hasta)];
  // (Sin repetir el mes ni el año.)
  const corto =
    mesDe(desde) === mesDe(hasta)
      ? String(Number(desde.slice(8)))
      : desde.slice(0, 4) === hasta.slice(0, 4)
        ? primero.replace(/ de \d{4}$/, '')
        : primero;
  return t(`${a}.delAl`, { desde: corto, hasta: ultimo });
}

/** Lo que baja su opinión al cancelar o cambiar de día una cita («4»), o null si no le importa. */
export function molestia(cita: Cita, que: 'cancelar' | 'mover'): string | null {
  const { puntos } = molestiaPor(reuniones!.partida, cita, que);
  return puntos === 0 ? null : String(-puntos);
}

/** La ventana para escoger el día: de una reunión nueva o de una cita que se cambia. */
export function elegirDia(id: IdPersonaje, mueve?: string): void {
  if (!reuniones || ventana?.abierta) return;
  const { partida, decidir } = reuniones;
  const personaje = personajeDe(partida, id);
  if (!personaje) return;
  const cita = mueve ? citasPendientes(partida).find((x) => x.id === mueve) : undefined;
  let elegido = cita?.desde ?? primerDia(partida, personaje);
  let mes = mesDe(elegido ?? partida.fecha);
  const cerrar = (): void => ventana?.cerrar();
  const vista = crearVista('gob citar', (elemento) => {
    const hoy = partida.fecha;
    const impide = (fecha: string) => impedimentoFecha(partida, personaje, fecha, mueve);
    // (Si pasa el tiempo con la ventana abierta, puede que el día ya no valga.)
    if (elegido && elegido !== cita?.desde && impide(elegido)) {
      elegido = primerDia(partida, personaje, mueve);
    }
    const dias = diasDe(partida, personaje);
    const antelacion = antelacionDe(personaje);
    const { nombre, cargo } = quienEs(personaje);
    const entradas = entradasDe(partida);
    const igual = elegido === cita?.desde;
    const coste = cita && molestia(cita, 'mover');
    elemento.replaceChildren(
      el(
        'div',
        { class: 'citar__quien' },
        retratoDelPersonaje(personaje),
        el(
          'div',
          {},
          el('strong', {}, nombre),
          el('span', { class: 'gob__cargo' }, cargo),
          medidorDeOpinion(opinionDe(partida, personaje)),
        ),
        el(
          'p',
          {},
          t(`${a}.ocupa.${dias === 1 ? 'uno' : 'varios'}`, { n: dias }),
          ...(antelacion > 0 ? [' ', t(`${a}.antelacion`, { n: antelacion })] : []),
        ),
      ),
      crearCalendario({
        mes,
        hoy,
        elegido,
        dias,
        marcas: (fecha) => marcasDe(entradas, fecha),
        impide: (fecha) => {
          const motivo = impide(fecha);
          return motivo && t(`${a}.impide.${motivo}`, { n: antelacion });
        },
        alElegir: (fecha) => {
          elegido = fecha;
          mes = mesDe(fecha);
          vista.actualizar();
        },
        alCambiarMes: (otro) => {
          mes = otro;
          vista.actualizar();
        },
        desde: mesDe(hoy),
        hasta: mesDe(sumarDias(hoy, config.agenda.maximo)),
      }),
      ...(coste ? [nota(t(`${a}.moverCuesta`, { puntos: coste }))] : []),
      el(
        'footer',
        { class: 'citar__pie' },
        el('span', { role: 'status' }, elegido ? textoTramo(elegido, dias) : t(`${a}.sinDias`)),
        boton(
          t(`${a}.${cita ? 'cambiar' : elegido === hoy ? 'ahora' : 'programar'}`),
          () => {
            if (!elegido) return;
            decidir(
              cita
                ? { tipo: 'mover', cita: cita.id, fecha: elegido }
                : { tipo: 'convocar', con: id, fecha: elegido },
            );
            cerrar();
          },
          {
            class: 'boton boton--principal',
            'data-foco': 'fijar',
            'data-que': 'fijar',
            disabled: !elegido || igual,
          },
        ),
      ),
    );
    ventana?.encajar();
  });
  ventana = abrirVentana({
    id: 'elegir-dia',
    titulo: t(`${a}.reunionCon`, { con: conQuien(id, nombrePais) }),
    icono: 'calendario',
    ancho: 460,
    contenido: [vista.elemento],
    alCerrar: () => {
      ventana = null;
    },
  });
}

/**
 * El botón para reunirse con alguien, con los días que ocupa (`texto`: la clave de otro que no sea
 * «Reunirse»). Con `fecha`, lo programa en ese día sin abrir la ventana.
 */
export function botonReunirse(
  id: IdPersonaje,
  {
    texto = `${c}.reunirse`,
    principal = false,
    fecha,
  }: { texto?: string; principal?: boolean; fecha?: string } = {},
): HTMLElement | null {
  const personaje = reuniones && personajeDe(reuniones.partida, id);
  if (!reuniones || !personaje) return null;
  const { partida, decidir, verAgenda } = reuniones;
  const comun = { 'data-foco': `reunirse-${id}` };
  if (propio(partida)?.reuniones?.mesa?.con === id) {
    return boton(t(`${c}.ventana.volver`), () => abrirReunion({ partida, decidir }), {
      ...comun,
      class: 'boton boton--principal',
      'data-que': 'volver',
    });
  }
  // (Si ya hay una cita, lleva a ella.)
  const cita = citaCon(partida, id);
  if (cita) {
    return boton(
      t(`${a}.citado`, { fecha: formatearFechaLarga(cita.desde).replace(/ de \d{4}$/, '') }),
      () => verAgenda?.(cita.desde),
      { ...comun, 'data-que': 'citado', title: textoTramo(cita.desde, cita.dias) },
    );
  }
  const n = diasDe(partida, personaje);
  const impide = impedimentoReunion(partida, personaje);
  // (Hoy, sin fecha: mientras se pulsa puede haber pasado el día.)
  const dia = fecha === partida.fecha ? {} : { fecha };
  const eseDia = fecha && !impide ? impedimentoFecha(partida, personaje, fecha) : null;
  return boton(
    t(`${texto}.${n === 1 ? 'uno' : 'varios'}`, { n }),
    () => (fecha ? decidir({ tipo: 'convocar', con: id, ...dia }) : elegirDia(id)),
    {
      ...comun,
      class: principal ? 'boton boton--principal' : 'boton',
      'data-que': 'reunirse',
      disabled: impide !== null || eseDia !== null,
      title: impide
        ? t(`${c}.impedimento.${impide}`)
        : eseDia
          ? t(`${a}.impide.${eseDia}`, { n: antelacionDe(personaje) })
          : undefined,
    },
  );
}

/** El último mes que enseña la agenda: el de la fecha más lejana en la que se puede programar algo. */
export const ultimoMes = (hoy: string): string => mesDe(sumarDias(hoy, config.agenda.maximo));
export const primerMes = (hoy: string): string => mesDe(sumarMeses(hoy, -config.agenda.recuerda));
