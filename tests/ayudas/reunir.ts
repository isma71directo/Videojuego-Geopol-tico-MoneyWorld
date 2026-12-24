import type { Azar } from '../../src/sim/azar';
import { citar } from '../../src/sim/citas';
import type { Partida } from '../../src/sim/partida';
import { personajeDe, type IdPersonaje } from '../../src/sim/personajes';
import { celebrarCita, ponerReuniones } from '../../src/sim/reuniones';

/** Reúne al Gobierno con alguien hoy mismo: sin antelación y sin contar las demás citas. */
export function reunirYa(partida: Partida, con: IdPersonaje, azar: Azar): boolean {
  ponerReuniones(partida);
  partida.paises[partida.jugador.paisId]!.reuniones!.citas = [];
  const { id } = citar(partida, personajeDe(partida, con)!, partida.fecha);
  return celebrarCita(partida, id, azar) !== null;
}
