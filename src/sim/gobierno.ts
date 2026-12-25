/**
 * Lo que decide el jugador en su Gobierno (Fase 29): nombrar y cesar ministros (ministros.ts), lo que
 * se trata en el Consejo de Ministros (medidas.ts), lo que se hace desde Presidencia (presidencia.ts) y
 * los asesores (asesores.ts).
 */
import { decidirAsesores, type AccionAsesores } from './asesores';
import type { Azar } from './azar';
import {
  decidirConsejo,
  registrarFamilias,
  registrarLaboral,
  registrarMigracion,
  retirarTramite,
  type AccionConsejo,
} from './medidas';
import type { CambioFamilias } from './familias';
import { cambioLaboral, type CambioLaboral } from './laboral';
import { decidirRegiones, type AccionRegional } from './decidir-regiones';
import type { CambioMigracion } from './migracion';
import { nombrar, type Nombramiento } from './ministros';
import type { Partida } from './partida';
import {
  hacerCampana,
  ponerPrioridades,
  separarMinisterio,
  sincronizar,
  unirMinisterios,
} from './presidencia';
import type { Ministerio } from './presupuesto';

export type AccionGobierno =
  | { tipo: 'nombrar'; cambios: Nombramiento[] }
  | { tipo: 'prioridades'; ministerios: Ministerio[] }
  | { tipo: 'unir'; ministerio: Ministerio; con: Ministerio }
  | { tipo: 'separar'; ministerio: Ministerio }
  /** Una campaña sobre lo que hace un ministerio o sobre una ley que se va a votar. */
  | { tipo: 'campana'; sobre: { ministerio: Ministerio } | { tramite: string } }
  /** Retirar una ley antes de que se vote (tarea f34-a2). */
  | { tipo: 'retirar'; tramite: string }
  /** Presentar una ley de migración (tarea f35-t2). */
  | { tipo: 'migracion'; cambio: CambioMigracion }
  | { tipo: 'familias'; cambio: CambioFamilias }
  /** Repartir la inversión, ayudar a una región o retirar su plan (tarea f36-t1). */
  | { tipo: 'regiones'; accion: AccionRegional }
  /** Presentar una ley laboral, o guardarla como borrador para negociarla en una reunión (Fase 37). */
  | { tipo: 'laboral'; cambio: CambioLaboral; borrador?: true }
  | AccionAsesores
  | AccionConsejo;

/** Aplica lo que decide el jugador; dice si se ha podido. */
export function decidirGobierno(partida: Partida, accion: AccionGobierno, azar: Azar): boolean {
  const pais = partida.jugador.paisId;
  const gabinete = partida.paises[pais]?.gabinete;
  if (!gabinete) return false;
  sincronizar(gabinete);
  switch (accion.tipo) {
    case 'nombrar':
      return nombrar(partida, pais, accion.cambios, azar) !== null;
    case 'prioridades':
      return ponerPrioridades(partida, pais, accion.ministerios);
    case 'unir':
      return unirMinisterios(partida, pais, accion.ministerio, accion.con, azar);
    case 'separar':
      return separarMinisterio(partida, pais, accion.ministerio);
    case 'campana':
      return hacerCampana(partida, pais, accion.sobre);
    case 'retirar':
      return retirarTramite(partida, pais, accion.tramite);
    case 'migracion':
      return registrarMigracion(partida, accion.cambio, azar) !== null;
    case 'familias':
      return registrarFamilias(partida, accion.cambio, azar) !== null;
    case 'regiones':
      return decidirRegiones(partida, pais, accion.accion) !== null;
    case 'laboral': {
      const { cambio, borrador } = accion;
      if (!borrador) return registrarLaboral(partida, cambio, azar) !== null;
      const { laboral } = partida.paises[pais]!;
      const valido = cambioLaboral({ laboral }, cambio);
      if (!laboral || !valido) return false;
      laboral.borrador = valido;
      return true;
    }
    case 'contratar':
    case 'aplicarAviso':
    case 'descartarAviso':
      return decidirAsesores(partida, accion, azar);
    default:
      return decidirConsejo(partida, accion, azar);
  }
}
