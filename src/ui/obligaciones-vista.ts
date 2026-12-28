/**
 * Mundo › Organizaciones › Obligaciones (Fase 62): lo que da y lo que pide cada organización a sus miembros, con lo que se puede
 * decidir. La Unión Europea está en fondos-vista.ts.
 */
import { t } from '../i18n';
import { esMiembro } from '../sim/organizaciones';
import type { OpcionesDiplomacia } from './diplomacia-vista';
import { deLaUnion, panel } from './fondos-vista';
import { nota, titulo } from './gobierno-piezas';
import { laMirada, laOrg } from './nombres-organizaciones';
import type { VistaRefrescable } from './vista-refrescable';
import { crearVistaOrg } from './votaciones-vista';

const o = 'juego.organizaciones.obligaciones';

export const vistaObligaciones = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearVistaOrg(opciones, 'organizaciones--obligaciones', (contexto) => {
    const { partida, pais } = contexto;
    const org = laMirada(partida);
    const partes = org === 'ue' && esMiembro(partida, org, pais) ? deLaUnion(contexto) : [];
    return partes.length
      ? partes
      : [
          panel(
            'nada',
            titulo(t(`${o}.titulo`)),
            nota(
              t(`${o}.${esMiembro(partida, org, pais) ? 'nada' : 'fuera'}`, { org: laOrg(org) }),
            ),
          ),
        ];
  });
