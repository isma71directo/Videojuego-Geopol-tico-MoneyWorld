/** Lo que se escoge en la lista del despacho en cada sección de una partida (`desplegables.ts`). */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { esMiembro, FICHAS_ORG, ORGS, type Org } from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { ponerDesplegable, type Linea } from './desplegables';
import { ICONO_CLASE_ORG, laMirada, mirarOrg, siglasDe } from './nombres-organizaciones';
import { faltaElVoto } from './votaciones-vista';

/** Mundo › Organizaciones: primero las del país. */
function lasOrganizaciones(partida: Partida): void {
  const d = 'juego.organizaciones.desplegable';
  const { paisId } = partida.jugador;
  const linea = (org: Org): Linea => ({
    ...{ id: org, nombre: siglasDe(org), titulo: t(`juego.organizaciones.orgs.${org}.nombre`) },
    dibujo: () => icono(ICONO_CLASE_ORG[FICHAS_ORG[org].clase]),
    avisa: partida.propuestasOrg?.some((p) => p.org === org && faltaElVoto(partida, paisId, p))
      ? t(`${d}.vota`)
      : undefined,
  });
  const grupo = (id: 'suyas' | 'demas') => ({
    ...{ id, titulo: t(`${d}.${id}`), cerrado: id === 'demas' },
    lineas: ORGS.filter((org) => esMiembro(partida, org, paisId) === (id === 'suyas')).map(linea),
  });
  ponerDesplegable('organizaciones', {
    grupos: () => [grupo('suyas'), grupo('demas')],
    elegida: () => laMirada(partida),
    elegir: (id) => mirarOrg(partida, id as Org),
  });
}

/** Pone los de todas las secciones. */
export function ponerDesplegables(partida: Partida): void {
  lasOrganizaciones(partida);
}
