/**
 * Gobierno › Consejo de Ministros › Ministros (tarea f29-t4): quién lleva cada ministerio, los ocho
 * candidatos que hay para sustituirlo y lo que pasaría al cambiarlo. Se pueden preparar varios cambios
 * y aprobarlos a la vez: es una remodelación del Gobierno. La calcula src/sim/ministros.ts.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import remodelar from '../sim/config/presidencia.json';
import {
  candidatosPara,
  cohesionDe,
  competenciaDe,
  PERFIL,
  preverCambios,
  probabilidadDeConfirmar,
  remodelacionReciente,
  rendimientoDe,
  riesgosDelGobierno,
  sePuedeCambiar,
  sistemaPolitico,
  vacante,
  type Ministro,
} from '../sim/ministros';
import { dependeDe, ministeriosConMinistro } from '../sim/presidencia';
import { personaDe } from '../sim/personas';
import type { Ministerio } from '../sim/presupuesto';
import { conInformacion } from './componentes/info';
import { sonar } from './componentes/sonidos';
import { propio, type OpcionesGobierno } from './consejo-vista';
import { el, type Hijo } from './dom';
import {
  avisosDe,
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  fichaDelMinistro,
  medidoresDe,
  nivelDe,
  nota,
  porCiento,
  puntos,
  quienEs,
  retratoDe,
  titulo,
  tonoDe,
  type ConGabinete,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { ICONO_MINISTERIO } from './presupuesto-en-vivo';
import { botonReunirse } from './reunion-vista';
import { idDelMinistro } from '../sim/personajes';
import { crearVista, type VistaRefrescable } from './vista-refrescable';

const c = 'juego.gobierno';

/** El ministerio que se está mirando y los cambios preparados (se conservan al refrescar). */
let mirado: Ministerio | null = null;
const preparados = new Map<Ministerio, number>();

/** Abre la pantalla con un ministerio elegido. */
export function mirarMinisterio(ministerio: Ministerio): void {
  mirado = ministerio;
}
/** Olvida lo preparado (al empezar otra partida). */
export function olvidarNombramientos(): void {
  mirado = null;
  preparados.clear();
}

/** Lo que se nota de un ministro en el dinero de su ministerio: «+6 %». */
const efectoEnElDinero = (ministro: Ministro, fecha: string): number =>
  rendimientoDe(ministro, fecha) - 1;

/** Lo unido que está el Gobierno y lo que puede pasar en un año. */
function estadoDelGobierno(estado: ConGabinete): HTMLElement {
  const cohesion = Math.round(cohesionDe(estado.gabinete));
  const riesgos = riesgosDelGobierno(estado);
  const { cerrado } = sistemaPolitico(estado.gabinete);
  const cuales = ['filtracion', 'dimision', 'escandalo', ...(cerrado ? ['conspiracion'] : [])];
  return el(
    'div',
    { class: 'gob__estado' },
    cifras(
      cifra(t(`${c}.ministerios`), enteros(ministeriosConMinistro(estado.gabinete).length)),
      cifra(t(`${c}.unidad`), t(`${c}.sobre100`, { n: cohesion }), tonoDe(cohesion - 42)),
      ...cuales.map((id) => {
        const riesgo = riesgos[id as keyof typeof riesgos];
        const dato = cifra(
          t(`${c}.riesgos.${id}`),
          porCiento(riesgo),
          riesgo > 0.3 ? 'mal' : undefined,
        );
        dato.tabIndex = 0;
        conInformacion(dato, () => [
          el('p', {}, t(`${c}.riesgosTexto.${id}`)),
          el('p', {}, t(`${c}.riesgosNota`)),
        ]);
        return dato;
      }),
    ),
  );
}

/** La lista de los ministerios, con quien los lleva. */
function listaDeMinistros(
  estado: ConGabinete,
  fecha: string,
  elegir: (m: Ministerio) => void,
): HTMLElement {
  const { gabinete } = estado;
  return el(
    'ul',
    { class: 'gob__lista' },
    ...ministeriosConMinistro(gabinete).map((m) => {
      const ministro = gabinete.ministros[m];
      const cambia = preparados.has(m);
      const nota100 = Math.round(competenciaDe(ministro, fecha));
      const malos = avisosDe(gabinete, m, fecha).filter((x) => x.dataset.tono === 'mal');
      const quien = vacante(ministro)
        ? t(`${c}.sinMinistro`)
        : t(`${c}.enLaLista`, {
            nombre: personaDe(gabinete.pais, ministro.semilla).nombre,
            competencia: nota100,
            lealtad: Math.round(ministro.lealtad),
            imagen: Math.round(ministro.imagen),
          });
      const avisos = [...(cambia ? [t(`${c}.cambia`)] : []), ...malos.map((x) => x.textContent)];
      const descripcion = [nombreMinisterio(m), quien, ...avisos].join(' · ');
      const b = el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(m === mirado),
          'data-ministerio': m,
          'data-foco': `ministerio-${m}`,
          'aria-label': descripcion,
          title: descripcion,
        },
        retratoDe(gabinete.pais, ministro),
        vacante(ministro) ? null : el('i', { 'data-nivel': nivelDe(nota100) }, String(nota100)),
        // (Solo el principio: «Industria»; el nombre completo está en la ayuda y en la ficha.)
        el('strong', {}, nombreMinisterio(m).split(/ y |, /)[0]!),
        cambia || malos.length > 0
          ? el('span', { class: 'gob__marca', 'data-tono': cambia ? 'bien' : 'mal' })
          : null,
      );
      b.addEventListener('click', () => elegir(m));
      return el('li', {}, b);
    }),
  );
}

/** Los candidatos para un ministerio. */
function candidatos(
  { partida }: OpcionesGobierno,
  estado: ConGabinete,
  m: Ministerio,
  elegir: (semilla: number | null) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const { fecha } = partida;
  const elegido = preparados.get(m);
  return el(
    'ul',
    { class: 'gob__candidatos' },
    ...candidatosPara(partida, paisId, m).map((x) => {
      const confirman = probabilidadDeConfirmar(estado, x.perfil);
      const { votos } = PERFIL[x.perfil];
      const persona = personaDe(paisId, x.semilla);
      const despues = efectoEnElDinero({ ...x, desde: '2009-01-01' }, fecha);
      const b = el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(x.semilla === elegido),
          'data-candidato': x.semilla,
          'data-foco': `candidato-${x.semilla}`,
        },
        retratoDe(paisId, x),
        el(
          'span',
          { class: 'gob__quien' },
          el('strong', {}, persona.nombre),
          el('span', { class: 'gob__detalle' }, quienEs(paisId, x, fecha)),
        ),
        medidoresDe({ ...x, desde: fecha }, fecha),
        el(
          'span',
          { class: 'gob__extras' },
          el(
            'span',
            { 'data-tono': tonoDe(despues) },
            t(`${c}.dinero`, { n: cambioPorCiento(despues) }),
          ),
          Math.abs(votos) >= 0.0005 && estado.camara?.vota
            ? el(
                'span',
                { 'data-tono': tonoDe(votos) },
                t(`${c}.votos`, {
                  n: conSigno(Math.round(votos * estado.camara.escanos * 10) / 10),
                }),
              )
            : null,
          confirman < 1
            ? el(
                'span',
                { 'data-tono': confirman < 0.6 ? 'mal' : undefined },
                t(`${c}.confirman`, { n: porCiento(confirman) }),
              )
            : null,
        ),
      );
      b.addEventListener('click', () => elegir(x.semilla === elegido ? null : x.semilla));
      return el('li', {}, b);
    }),
  );
}

/** Lo que pasaría al aprobar los cambios preparados. */
function prevision(
  { partida, decidir }: OpcionesGobierno,
  estado: ConGabinete,
  repintar: () => void,
  alAprobar: () => void,
): Hijo[] {
  const { paisId } = partida.jugador;
  const cambios = [...preparados].flatMap(([ministerio, semilla]) => {
    const ministro = candidatosPara(partida, paisId, ministerio).find((x) => x.semilla === semilla);
    return ministro ? [{ ministerio, ministro }] : [];
  });
  const p = preverCambios(partida, paisId, cambios);
  if (!p) return [];
  const { minimo, meses } = remodelar.remodelar;
  const porque = Object.entries(p.porque).filter(([, n]) => Math.abs(n) >= 0.05);
  const votos = Math.round(p.votos * (estado.camara?.escanos ?? 0));
  return [
    el(
      'div',
      { class: 'gob__prevision', 'aria-live': 'polite' },
      titulo(t(`${c}.preparados`), cambios.length),
      cifras(
        cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad)),
        cifra(
          t(`${c}.lealtadResto`),
          p.lealtad === 0 ? '0' : conSigno(-p.lealtad),
          tonoDe(-p.lealtad),
        ),
        estado.camara?.vota && votos !== 0
          ? cifra(t(`${c}.apoyos`), conSigno(votos), tonoDe(votos))
          : null,
        p.confirmar < 1
          ? cifra(
              t(`${c}.confirmar`),
              porCiento(p.confirmar),
              p.confirmar < 0.6 ? 'mal' : undefined,
            )
          : null,
      ),
      porque.length > 0
        ? el(
            'p',
            { class: 'gob__porque' },
            t(`${c}.porque.titulo`),
            ' ',
            porque
              .map(([id, n]) => `${t(`${c}.porque.${id}`)} ${conSigno(Math.round(n * 10) / 10)}`)
              .join(' · '),
          )
        : null,
      el(
        'ul',
        { class: 'gob__rinden' },
        ...p.rinde.map(({ ministerio, antes, alLlegar, despues }) =>
          el(
            'li',
            {},
            icono(ICONO_MINISTERIO[ministerio]),
            el('span', {}, nombreMinisterio(ministerio)),
            el(
              'span',
              { class: 'gob__detalle' },
              t(`${c}.rinde`, {
                antes: cambioPorCiento(antes - 1),
                alLlegar: cambioPorCiento(alLlegar - 1),
                despues: cambioPorCiento(despues - 1),
              }),
            ),
            boton(
              '✕',
              () => {
                preparados.delete(ministerio);
                sonar('deseleccionar');
                repintar();
              },
              {
                class: 'gob__quitar',
                'aria-label': t(`${c}.quitar`, { ministerio: nombreMinisterio(ministerio) }),
              },
            ),
          ),
        ),
      ),
      cambios.length < minimo && cambios.length > 1
        ? nota(
            t(
              remodelacionReciente(estado.gabinete, partida.fecha)
                ? `${c}.reciente`
                : `${c}.remodelar`,
              {
                n: minimo,
                meses,
              },
            ),
          )
        : null,
      el(
        'div',
        { class: 'gob__pie' },
        boton(
          t(cambios.length > 1 ? `${c}.aprobarVarios` : `${c}.aprobar`, { n: cambios.length }),
          () => {
            sonar('nombramiento');
            const pedidos = cambios.map(({ ministerio, ministro }) => ({
              ministerio,
              candidato: ministro.semilla,
            }));
            preparados.clear();
            decidir({ tipo: 'nombrar', cambios: pedidos });
            alAprobar();
          },
          { class: 'boton boton--principal', 'data-foco': 'nombrar' },
        ),
        boton(t(`${c}.descartar`), () => {
          preparados.clear();
          sonar('deseleccionar');
          repintar();
        }),
      ),
    ),
  ];
}

export function vistaMinistros(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  const vista = crearVista('gob', (elemento) => {
    const estado = propio(partida);
    if (!estado) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const { gabinete } = estado;
    const { fecha } = partida;
    const todos = ministeriosConMinistro(gabinete);
    if (!mirado || !todos.includes(mirado)) {
      const deQuien = mirado && dependeDe(gabinete, mirado);
      mirado = deQuien ?? todos.find((m) => vacante(gabinete.ministros[m])) ?? todos[0]!;
    }
    const m = mirado;
    // (Los candidatos cambian cada trimestre: lo preparado con uno que ya no está se quita.)
    for (const [ministerio, semilla] of preparados) {
      const sigue = candidatosPara(partida, partida.jugador.paisId, ministerio).some(
        (x) => x.semilla === semilla,
      );
      if (!sigue || !todos.includes(ministerio)) preparados.delete(ministerio);
    }
    const repintar = (): void => vista.actualizar();
    const actual = gabinete.ministros[m];
    const sePuede = sePuedeCambiar(gabinete, m);
    elemento.replaceChildren(
      estadoDelGobierno(estado),
      listaDeMinistros(estado, fecha, (otro) => {
        mirado = otro;
        sonar('seleccionar');
        repintar();
      }),
      el(
        'div',
        { class: 'gob__elegido' },
        fichaDelMinistro(gabinete, m, fecha, botonReunirse(idDelMinistro(m))),
        vacante(actual)
          ? nota(t(`${c}.vacanteNota`))
          : cifras(
              cifra(
                t(`${c}.enElCargo`),
                t(`${c}.desde`, { fecha: formatearFechaLarga(actual.desde) }),
              ),
              cifra(
                t(`${c}.rindeHoy`),
                cambioPorCiento(efectoEnElDinero(actual, fecha)),
                tonoDe(efectoEnElDinero(actual, fecha)),
              ),
            ),
        titulo(t(`${c}.candidatos`)),
        ...(sePuede
          ? [
              nota(t(`${c}.candidatosNota`)),
              candidatos(opciones, estado, m, (semilla) => {
                if (semilla === null) preparados.delete(m);
                else preparados.set(m, semilla);
                sonar(semilla === null ? 'deseleccionar' : 'seleccionar');
                repintar();
              }),
            ]
          : [nota(t(`${c}.noSePuede`))]),
      ),
      ...prevision(opciones, estado, repintar, () =>
        elemento.scrollIntoView({ block: 'start' }),
      ).filter((x): x is HTMLElement => x instanceof Node),
    );
  });
  return vista;
}
