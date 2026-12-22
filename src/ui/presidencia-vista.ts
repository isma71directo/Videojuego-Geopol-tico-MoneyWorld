/**
 * Gobierno › Presidencia › Acciones (tarea f29-t4): los ministerios prioritarios, las campañas y los
 * ministerios que se unen o se separan. Lo que se puede hacer depende del sistema del país
 * (src/sim/presidencia.ts).
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { servicioDe } from '../sim/acontecimientos';
import config from '../sim/config/presidencia.json';
import { sistemaPolitico, vacante } from '../sim/ministros';
import {
  campanaDesde,
  ministeriosConMinistro,
  preverCampana,
  preverFusion,
  prioridadesDesde,
  separarDesde,
  sePuedeUnirA,
} from '../sim/presidencia';
import { MINISTERIOS, type Ministerio } from '../sim/presupuesto';
import { sonar } from './componentes/sonidos';
import { poderesDe, propio, type OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  puntos,
  titulo,
  tonoDe,
  type ConGabinete,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { previsionVoto } from './parlamento-vista';
import { ICONO_MINISTERIO } from './presupuesto-en-vivo';
import { crearVista, type VistaRefrescable } from './vista-refrescable';

const c = 'juego.presidencia';

/** Lo que se está preparando (se conserva al refrescar). */
let prioridades: Ministerio[] | null = null;
let deCampana: Ministerio | null = null;
let seUne: Ministerio | null = null;
let con: Ministerio | null = null;

export function olvidarPresidencia(): void {
  prioridades = null;
  deCampana = null;
  seUne = null;
  con = null;
}

/** Un botón por ministerio, con su nota. */
function rejilla(
  ministerios: readonly Ministerio[],
  grupo: string,
  marcado: (m: Ministerio) => boolean,
  detalle: (m: Ministerio) => HTMLElement | string,
  alPulsar: (m: Ministerio) => void,
  apagado: (m: Ministerio) => boolean = () => false,
): HTMLElement {
  return el(
    'div',
    { class: 'gob__rejilla' },
    ...ministerios.map((m) => {
      const b = el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(marcado(m)),
          'data-foco': `${grupo}-${m}`,
          'data-ministerio': m,
          disabled: apagado(m),
        },
        icono(ICONO_MINISTERIO[m]),
        el('span', {}, nombreMinisterio(m)),
        el('small', {}, detalle(m)),
      );
      b.addEventListener('click', () => alPulsar(m));
      return b;
    }),
  );
}

export function vistaPresidencia({ partida, decidir }: OpcionesGobierno): VistaRefrescable {
  const calidadDe = (estado: ConGabinete, m: Ministerio): string =>
    t(`${c}.calidad`, { n: Math.round(servicioDe(estado, m)) });

  const losPrioritarios = (estado: ConGabinete): HTMLElement[] => {
    const { gabinete } = estado;
    const { maximo, meses, rinde, resto, cuenta } = config.prioridades;
    const vigentes = gabinete.prioridades?.ministerios ?? [];
    const espera = prioridadesDesde(gabinete, partida.fecha);
    if (espera) prioridades = null;
    const elegidos = prioridades ?? vigentes;
    const cambia = [...elegidos].sort().join() !== [...vigentes].sort().join();
    return [
      titulo(t(`${c}.prioridades.titulo`)),
      nota(
        t(`${c}.prioridades.nota`, {
          n: maximo,
          rinde: cambioPorCiento(rinde),
          resto: cambioPorCiento(-resto),
          cuenta: cambioPorCiento(cuenta - 1),
        }),
      ),
      rejilla(
        ministeriosConMinistro(gabinete),
        'prioridad',
        (m) => elegidos.includes(m),
        (m) => calidadDe(estado, m),
        (m) => {
          prioridades = elegidos.includes(m)
            ? elegidos.filter((x) => x !== m)
            : [...elegidos, m].slice(-maximo);
          sonar(elegidos.includes(m) ? 'deseleccionar' : 'seleccionar');
          vista.actualizar();
        },
        () => espera !== null,
      ),
      espera
        ? nota(t(`${c}.prioridades.espera`, { fecha: formatearFechaLarga(espera) }))
        : el(
            'div',
            { class: 'gob__pie' },
            boton(
              t(`${c}.prioridades.${elegidos.length === 0 && cambia ? 'quitar' : 'fijar'}`),
              () => {
                sonar('presupuestoAprobado');
                decidir({ tipo: 'prioridades', ministerios: elegidos });
                prioridades = null;
              },
              {
                class: 'boton boton--principal',
                disabled: !cambia,
                'data-foco': 'prioridades',
              },
            ),
            el('span', { class: 'gob__detalle' }, t(`${c}.prioridades.meses`, { n: meses })),
          ),
    ];
  };

  const lasCampanas = (estado: ConGabinete): HTMLElement[] => {
    const { gabinete } = estado;
    const posibles = ministeriosConMinistro(gabinete);
    if (!deCampana || !posibles.includes(deCampana)) deCampana = null;
    const noSePuede = (m: Ministerio): boolean =>
      vacante(gabinete.ministros[m]) || campanaDesde(gabinete, m, partida.fecha) !== null;
    const p = deCampana && !noSePuede(deCampana) ? preverCampana(estado, deCampana) : null;
    return [
      titulo(t(`${c}.campanas.titulo`)),
      nota(t(`${c}.campanas.nota`)),
      rejilla(
        posibles,
        'campana',
        (m) => m === deCampana,
        (m) => {
          const suya = preverCampana(estado, m)!;
          return noSePuede(m)
            ? t(`${c}.campanas.${vacante(gabinete.ministros[m]) ? 'vacante' : 'hecha'}`)
            : el('b', { 'data-tono': tonoDe(suya.popularidad) }, conSigno(suya.popularidad));
        },
        (m) => {
          deCampana = m === deCampana ? null : m;
          sonar('seleccionar');
          vista.actualizar();
        },
        noSePuede,
      ),
      ...(p && deCampana
        ? [
            cifras(
              cifra(t(`${c}.cuesta`), dolares(p.coste), 'mal'),
              cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad)),
              cifra(t(`${c}.campanas.imagen`), puntos(p.imagen), tonoDe(p.imagen)),
              p.cansancio >= 0.01
                ? cifra(t(`${c}.campanas.cansancio`), `−${porCiento(p.cansancio)}`, 'mal')
                : null,
            ),
            nota(
              t(`${c}.campanas.${p.popularidad >= 0 ? 'funciona' : 'fracasa'}`, {
                ministerio: nombreMinisterio(deCampana),
                n: Math.round(servicioDe(estado, deCampana)),
              }),
            ),
            el(
              'div',
              { class: 'gob__pie' },
              boton(
                t(`${c}.campanas.hacer`),
                () => {
                  sonar('campana');
                  const sobre = { ministerio: deCampana! };
                  deCampana = null;
                  decidir({ tipo: 'campana', sobre });
                },
                { class: 'boton boton--principal', 'data-foco': 'hacer-campana' },
              ),
            ),
          ]
        : []),
    ];
  };

  const lasUniones = (estado: ConGabinete): HTMLElement[] => {
    const { gabinete } = estado;
    const { fecha } = partida;
    const { fusionar } = sistemaPolitico(gabinete);
    const cabecera = titulo(t(`${c}.uniones.titulo`));
    if (!fusionar) return [cabecera, nota(t(`${c}.uniones.nunca`))];
    const unidos = MINISTERIOS.filter((m) => gabinete.dependen?.[m]);
    const posibles = MINISTERIOS.filter((m) => sePuedeUnirA(gabinete, m, fecha).length > 0);
    if (!seUne || !posibles.includes(seUne)) seUne = null;
    const destinos = seUne ? sePuedeUnirA(gabinete, seUne, fecha) : [];
    if (!con || !destinos.includes(con)) con = destinos[0] ?? null;
    const p = seUne && con ? preverFusion(estado, seUne, con, fecha) : null;
    return [
      cabecera,
      nota(t(`${c}.uniones.nota`)),
      ...(unidos.length > 0
        ? [
            el(
              'ul',
              { class: 'gob__tramites' },
              ...unidos.map((m) => {
                const espera = separarDesde(gabinete, m, fecha);
                return el(
                  'li',
                  { class: 'gob__tramite' },
                  el(
                    'div',
                    { class: 'gob__tramite-que' },
                    el('strong', {}, nombreMinisterio(m)),
                    el(
                      'span',
                      { class: 'gob__detalle' },
                      t(`${c}.uniones.depende`, {
                        ministerio: nombreMinisterio(gabinete.dependen![m]!.de),
                      }),
                    ),
                  ),
                  boton(
                    espera
                      ? t(`${c}.uniones.separarDesde`, { fecha: formatearFechaLarga(espera) })
                      : t(`${c}.uniones.separar`),
                    () => {
                      sonar('boton');
                      decidir({ tipo: 'separar', ministerio: m });
                    },
                    { disabled: espera !== null, 'data-foco': `separar-${m}` },
                  ),
                );
              }),
            ),
          ]
        : []),
      ...(posibles.length === 0
        ? [
            nota(
              gabinete.sinFusionesHasta && gabinete.sinFusionesHasta > fecha
                ? t(`${c}.uniones.espera`, {
                    fecha: formatearFechaLarga(gabinete.sinFusionesHasta),
                  })
                : t(`${c}.uniones.ninguno`),
            ),
          ]
        : [
            rejilla(
              posibles,
              'unir',
              (m) => m === seUne,
              (m) => t(`${c}.uniones.puestos`, { n: enteros(estado.presupuesto.empleados[m]) }),
              (m) => {
                seUne = m === seUne ? null : m;
                con = null;
                sonar('seleccionar');
                vista.actualizar();
              },
            ),
          ]),
      ...(p && seUne && con
        ? [
            el(
              'div',
              {
                class: 'gob__vias',
                role: 'group',
                'aria-label': t(`${c}.uniones.con`, { ministerio: nombreMinisterio(seUne) }),
              },
              ...destinos.map((a) =>
                boton(
                  t(`${c}.uniones.a`, { ministerio: nombreMinisterio(a) }),
                  () => {
                    con = a;
                    sonar('seleccionar');
                    vista.actualizar();
                  },
                  { class: 'gob__via', 'aria-pressed': String(a === con), 'data-foco': `con-${a}` },
                ),
              ),
            ),
            cifras(
              cifra(t(`${c}.uniones.ahorro`), dolares(p.ahorro), 'bien'),
              cifra(t(`${c}.uniones.sobran`), enteros(p.puestos), 'mal'),
              cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad)),
              cifra(
                t(`${c}.uniones.rinden`),
                t(`${c}.uniones.yLuego`, {
                  antes: cambioPorCiento(-p.alEmpezar),
                  luego: cambioPorCiento(-p.siempre),
                }),
                'mal',
              ),
            ),
            ...(p.voto && estado.camara ? [previsionVoto(p.voto, estado.camara)] : []),
            el(
              'div',
              { class: 'gob__pie' },
              boton(
                t(`${c}.uniones.${p.voto ? 'votar' : 'decretar'}`),
                () => {
                  sonar(p.voto ? 'boton' : 'presupuestoAprobado');
                  const accion = { tipo: 'unir' as const, ministerio: seUne!, con: con! };
                  seUne = null;
                  decidir(accion);
                },
                { class: 'boton boton--principal', 'data-foco': 'unir' },
              ),
            ),
          ]
        : []),
    ];
  };

  const vista = crearVista('gob', (elemento) => {
    const estado = propio(partida);
    if (!estado) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    elemento.replaceChildren(
      poderesDe(estado),
      ...losPrioritarios(estado),
      ...lasCampanas(estado),
      ...lasUniones(estado),
      titulo(t(`${c}.remodelar.titulo`)),
      nota(
        t(`${c}.remodelar.nota`, {
          n: config.remodelar.minimo,
          meses: config.remodelar.meses,
        }),
      ),
      el(
        'div',
        { class: 'gob__pie' },
        el(
          'button',
          { type: 'button', class: 'boton', 'data-ir': 'consejo/ministros' },
          t(`${c}.remodelar.abrir`),
        ),
      ),
    );
  });
  return vista;
}
