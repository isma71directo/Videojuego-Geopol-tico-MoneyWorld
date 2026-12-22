/**
 * Lo que decide el jugador en su Gobierno (Fase 29): nombrar y cesar ministros (ministros.ts) y lo que
 * se trata en el Consejo de Ministros (medidas.ts).
 */
import type { Azar } from './azar';
import { decidirConsejo, type AccionConsejo } from './medidas';
import { nombrar, type Nombramiento } from './ministros';
import type { Partida } from './partida';

export type AccionGobierno = { tipo: 'nombrar'; cambios: Nombramiento[] } | AccionConsejo;

/** Aplica lo que decide el jugador; dice si se ha podido. */
export function decidirGobierno(partida: Partida, accion: AccionGobierno, azar: Azar): boolean {
  if (accion.tipo === 'nombrar') {
    return nombrar(partida, partida.jugador.paisId, accion.cambios, azar) !== null;
  }
  return decidirConsejo(partida, accion, azar);
}
