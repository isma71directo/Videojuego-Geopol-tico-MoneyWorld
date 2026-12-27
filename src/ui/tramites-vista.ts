/**
 * Lo que está en trámite (tareas f29-t2 y f34-a2): las leyes registradas, con el día en que se votan, cómo
 * se votarían hoy y lo que se puede hacer hasta entonces (una campaña o retirarla). Se ve en el Consejo de
 * Ministros y en el Parlamento.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { AccionGobierno } from '../sim/gobierno';
import config from '../sim/config/medidas.json';
import { preverTramite, sePuedeRetirar, type Tramite } from '../sim/medidas';
import type { EstadoPais, Partida } from '../sim/partida';
import { preverCampanaDeLey, sePuedeExplicar } from '../sim/presidencia';
import { describirCambio } from './cambios-presupuesto';
import { sonar } from './componentes/sonidos';
import type { DecisionPendiente } from './cuadro-mando';
import { el } from './dom';
import { boton, porCiento } from './gobierno-piezas';
import { conSigno, nombreDeLaLey } from './hechos-vista';
import { describirFamilias } from './nombres-familias';
import { nombreAduana } from './nombres-aranceles';
import { describirCapitulos } from './nombres-tratados';
import { describirEmpresa } from './nombres-empresas';
import { describirPlan } from './nombres-industria';
import { describirTiendas } from './nombres-tiendas';
import { describirLaboral } from './nombres-laborales';
import { describirPensiones } from './nombres-pensiones';
import { describirEducacion } from './nombres-educacion';
import { describirSanidad } from './nombres-sanidad';
import { describirMigracion } from './nombres-migracion';
import { previsionVoto } from './parlamento-vista';

const c = 'juego.consejo';

export interface OpcionesTramites {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** Lo que cambia una ley de impuestos o de población, línea a línea. */
function cambiosDe(tramite: Tramite, estado: EstadoPais): string[] {
  if (tramite.via === 'impuestos') return tramite.cambios.map(describirCambio);
  if (tramite.via === 'industria') return [describirPlan(tramite.cambio)];
  if (tramite.via === 'tiendas') return describirTiendas(tramite.cambio);
  if (tramite.via === 'empresas') return [describirEmpresa(tramite.cambio, estado)];
  if (tramite.via === 'tratado') {
    const { con, abre } = tramite.cambio;
    return [
      t('juego.tratados.enElParlamento', { con: nombreAduana(con) }),
      describirCapitulos(abre),
    ];
  }
  if (tramite.via === 'familias') {
    const antes = estado.familias?.politica;
    return antes ? describirFamilias({ cambio: tramite.cambio, antes }) : [];
  }
  if (tramite.via === 'laboral') {
    const antes = estado.laboral?.politica;
    return antes ? describirLaboral({ cambio: tramite.cambio, antes }) : [];
  }
  if (tramite.via === 'pensiones') {
    const antes = estado.pensiones?.politica;
    return antes ? describirPensiones({ cambio: tramite.cambio, antes }) : [];
  }
  if (tramite.via === 'sanidad') {
    const antes = estado.sanidad?.modelo;
    return antes ? describirSanidad({ cambio: tramite.cambio, antes }) : [];
  }
  if (tramite.via === 'educacion') {
    const antes = estado.educacion?.modelo;
    return antes ? describirEducacion({ cambio: tramite.cambio, antes }) : [];
  }
  if (tramite.via !== 'migracion' || !estado.migracion) return [];
  const { politica, irregulares } = estado.migracion;
  const { cambio } = tramite;
  const personas = Math.round(irregulares * (cambio.regularizar ?? 0));
  return describirMigracion({ cambio, antes: politica, personas });
}

/** «Ley de impuestos: IVA», «Ley de impuestos (3 cambios)» o el nombre de la medida. */
export function nombreDelTramite(tramite: Tramite): string {
  if ('ley' in tramite) return nombreDeLaLey(tramite.ley);
  if (tramite.via !== 'impuestos') return nombreDeLaLey(tramite.via);
  const { cambios } = tramite;
  return cambios.length === 1
    ? t(`${c}.leyImpuesto`, { impuesto: t(`juego.impuestos.nombres.${cambios[0]!.impuesto}`) })
    : t(`${c}.leyImpuestos`, { n: cambios.length });
}

function fila({ partida, decidir }: OpcionesTramites, tramite: Tramite): HTMLElement {
  const estado = partida.paises[partida.jugador.paisId]!;
  const voto = preverTramite(estado, tramite);
  const cambios = cambiosDe(tramite, estado);
  const campana = sePuedeExplicar(tramite) ? preverCampanaDeLey(estado) : null;
  return el(
    'li',
    { class: 'gob__tramite' },
    el(
      'div',
      { class: 'gob__tramite-que' },
      el('strong', {}, nombreDelTramite(tramite)),
      el(
        'span',
        { class: 'gob__detalle' },
        t(`${c}.tramites.${tramite.via}`, {
          fecha: formatearFechaLarga(tramite.vota),
          n: porCiento('riesgo' in tramite ? (tramite.riesgo ?? 0) : 0),
        }),
      ),
      cambios.length > 0
        ? el('ul', { class: 'gob__tramite-cambios' }, ...cambios.map((x) => el('li', {}, x)))
        : null,
    ),
    voto && estado.camara ? previsionVoto(voto, estado.camara) : null,
    el(
      'div',
      { class: 'gob__acciones' },
      campana && voto
        ? boton(
            t(`${c}.explicar`, {
              coste: dolares(campana.coste),
              votos: conSigno(Math.round(campana.apoyo * (estado.camara?.escanos ?? 0))),
            }),
            () => {
              sonar('presupuestoAprobado');
              decidir({ tipo: 'campana', sobre: { tramite: tramite.id } });
            },
            { 'data-foco': `campana-${tramite.id}` },
          )
        : null,
      sePuedeRetirar(tramite)
        ? boton(
            t(`${c}.retirar`, { puntos: conSigno(config.vias.retirar) }),
            () => decidir({ tipo: 'retirar', tramite: tramite.id }),
            { 'data-foco': `retirar-${tramite.id}`, 'data-que': 'retirar-ley' },
          )
        : null,
    ),
  );
}

const tramitesDe = (partida: Partida): readonly Tramite[] =>
  partida.paises[partida.jugador.paisId]?.gabinete?.mesa?.tramites ?? [];

/** La lista, por fecha (null si no hay nada; `soloVotos`: sin lo que deciden los tribunales). */
export function listaDeTramites(
  opciones: OpcionesTramites,
  { soloVotos = false, solo }: { soloVotos?: boolean; solo?: string } = {},
): { cuantos: number; lista: HTMLElement } | null {
  const suyos = tramitesDe(opciones.partida)
    .filter(({ id, via }) => (!soloVotos || via !== 'orden') && (!solo || id === solo))
    .toSorted((a, b) => a.vota.localeCompare(b.vota));
  if (suyos.length === 0) return null;
  return {
    cuantos: suyos.length,
    lista: el('ul', { class: 'gob__tramites' }, ...suyos.map((x) => fila(opciones, x))),
  };
}

/** Lo que está en trámite, para el lateral del despacho. */
export const pendientesDelConsejo = (partida: Partida): DecisionPendiente[] =>
  tramitesDe(partida)
    .filter(({ via }) => via !== 'orden')
    .map((tramite) => ({
      desde: tramite.vota,
      texto: t(`${c}.pendiente`, { ley: nombreDelTramite(tramite) }),
    }));
