/** La ventana con el calendario para escoger el día de una visita oficial o de una cumbre (Fase 59). */
import { t } from '../i18n';
import { sumarDias } from '../sim/efectos';
import type { Partida } from '../sim/partida';
import { crearCalendario } from './componentes/calendario';
import { abrirVentana, type Ventana } from './componentes/ventana';
import { textoTramo } from './citar-vista';
import { el } from './dom';
import { entradasDe, marcasDe } from './entradas-agenda';
import { boton } from './gobierno-piezas';
import { crearVista } from './vista-refrescable';
import './estilos/reuniones.css';

const a = 'juego.reuniones.agenda';
const mesDe = (fecha: string): string => fecha.slice(0, 7);
let ventana: Ventana | null = null;

export interface OpcionesDia {
  partida: Partida;
  titulo: string;
  elegido: string | null;
  dias: number;
  antelacion: number;
  maximo: number;
  /** El motivo por el que no se puede ese día («ocupado»), o null. */
  impide: (fecha: string) => string | null;
  alElegir: (fecha: string) => void;
}
export function escogerDia(opciones: OpcionesDia): void {
  if (ventana?.abierta) return;
  const { partida, dias, antelacion, maximo } = opciones;
  let { elegido } = opciones;
  let mes = mesDe(elegido ?? partida.fecha);
  const vista = crearVista('gob citar', (elemento) => {
    const hoy = partida.fecha;
    if (elegido && opciones.impide(elegido)) elegido = null;
    const entradas = entradasDe(partida);
    elemento.replaceChildren(
      el(
        'p',
        { class: 'gob__nota' },
        t(`${a}.ocupa.${dias === 1 ? 'uno' : 'varios'}`, { n: dias }),
        ' ',
        t(`${a}.antelacion`, { n: antelacion }),
      ),
      crearCalendario({
        ...{ mes, hoy, elegido, dias },
        marcas: (fecha) => marcasDe(entradas, fecha),
        impide: (fecha) => {
          const motivo = opciones.impide(fecha);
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
        hasta: mesDe(sumarDias(hoy, maximo)),
      }),
      el(
        'footer',
        { class: 'citar__pie' },
        el('span', { role: 'status' }, elegido ? textoTramo(elegido, dias) : t(`${a}.sinElegir`)),
        boton(
          t(`${a}.escoger`),
          () => {
            if (!elegido) return;
            const dia = elegido;
            ventana?.cerrar();
            opciones.alElegir(dia);
          },
          { class: 'boton boton--principal', 'data-foco': 'fijar', disabled: !elegido },
        ),
      ),
    );
    ventana?.encajar();
  });
  ventana = abrirVentana({
    id: 'escoger-dia',
    titulo: opciones.titulo,
    icono: 'calendario',
    ancho: 460,
    contenido: [vista.elemento],
    alCerrar: () => {
      ventana = null;
    },
  });
}
/** Cierra la ventana al salir de la partida. */
export function olvidarEscogerDia(): void {
  ventana?.cerrar(true);
  ventana = null;
}
