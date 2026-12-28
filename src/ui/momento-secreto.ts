/** El dibujo de una noticia de los servicios secretos (tarea f60-t4): dónde pasa y si los han descubierto. */
import { escenaNoche, type LugarNoche } from '../av/escena-noche';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { TipoOperacion } from '../sim/operaciones-secretas';

export const LUGAR_OPERACION: Readonly<Record<TipoOperacion, LugarNoche>> = {
  sobornar: 'farola',
  desacreditar: 'pantallas',
  financiarOposicion: 'farola',
  robarTecnologia: 'pantallas',
  sabotear: 'torres',
  ciberatacar: 'pantallas',
  vigilarOposicion: 'furgoneta',
  desacreditarOposicion: 'furgoneta',
  callarPrensa: 'farola',
};
/** El dibujo de la noticia, si lo tiene. */
export function escenaSecreta({
  tipo,
  pais,
  secretos: h,
}: Pick<Acontecimiento, 'tipo' | 'pais' | 'secretos'>): SVGSVGElement | null {
  if (!h) return null;
  const lugar = h.operacion ? LUGAR_OPERACION[h.operacion] : 'farola';
  switch (tipo) {
    case 'operacionHecha':
      return escenaNoche({ lugar, en: h.con ?? pais, falla: !h.salio });
    case 'operacionDescubierta':
    case 'agentesDetenidos':
      return escenaNoche({ lugar, en: h.con ?? pais, descubierta: true });
    case 'ataqueSecreto':
      return escenaNoche({ lugar, en: pais });
    case 'ataqueEvitado':
    case 'ataqueAjeno':
    case 'redDescubierta':
    case 'espiasAjenos':
      return escenaNoche({ lugar, en: pais, descubierta: true });
    case 'redSalida':
      return h.salida === 'expulsar'
        ? null
        : escenaNoche({
            ...{ lugar: h.salida === 'vigilar' ? 'furgoneta' : 'farola', en: pais },
            descubierta: h.salida === 'detener',
          });
    case 'presosVuelven':
      return escenaNoche({ lugar: 'puente', en: pais, con: h.con ?? pais });
    default:
      return null;
  }
}
