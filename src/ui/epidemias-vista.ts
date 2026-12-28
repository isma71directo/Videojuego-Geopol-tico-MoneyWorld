/**
 * Política › Sanidad › Epidemias (Fase 40): las que hay en el mundo, cómo está el país, las medidas con lo
 * que se prevé para un año y las que ya han pasado. Las medidas se aplican sin votación y se cambian
 * cuando se quiera.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { puntos as decimal, enteros } from '../compartido/formato';
import { t } from '../i18n';
import {
  cambioDeMedidas,
  conocidas,
  LIMITES_MEDIDAS,
  medidasDe,
  preverEpidemia,
  type CambioMedidas,
  type PalancaMedidas,
  type PrevisionEpidemia,
} from '../sim/alerta-sanitaria';
import { sumarDias } from '../sim/efectos';
import {
  contagioReal,
  EPIDEMIA,
  fichaDe,
  PRIMERO,
  protegidos,
  totalDe,
  type Epidemia,
  type EpidemiaPasada,
  type Ficha,
} from '../sim/epidemias';
import type { AccionGobierno } from '../sim/gobierno';
import type { Partida } from '../sim/partida';
import { crearDeslizador } from './componentes/deslizador';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import {
  dinero,
  enDecimas,
  enPersonas,
  masDinero,
  tablaPrevision,
  type FilaPrevista,
} from './ley-poblacion';
import { nombreEpidemia } from './nombres-epidemias';
import { corto } from './poblacion-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/epidemias.css';
import './estilos/gobierno.css';
import './estilos/poblacion.css';
import './estilos/sanidad.css';

const e = 'juego.sanidad.epidemias';
const SEMANAS = 52;

export interface OpcionesEpidemias {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
  /** Abre el mapa con los contagios. */
  verEnElMapa: () => void;
}

const ICONO: Record<PalancaMedidas, NombreIcono> = {
  restricciones: 'candado',
  fronteras: 'aduana',
  rastreo: 'buscar',
  refuerzo: 'cama',
  campana: 'megafono',
  ayudas: 'mano-corazon',
  investigar: 'investigacion',
  vacunas: 'jeringa',
  prisa: 'reloj-arena',
};
const GRUPOS: readonly [id: string, palancas: readonly PalancaMedidas[]][] = [
  ['frenar', ['restricciones', 'fronteras', 'rastreo', 'campana']],
  ['cuidar', ['refuerzo', 'ayudas']],
  ['vacunar', ['investigar', 'vacunas', 'prisa']],
];
const PASO: Partial<Record<PalancaMedidas, number>> = {
  restricciones: 1,
  fronteras: 1,
  prisa: 1,
  vacunas: 0.05,
};
/** El valor de una palanca: «Confinamiento», «Controles», «60 %»… */
export function valorMedida(palanca: PalancaMedidas, valor: number): string {
  if (palanca === 'restricciones' || palanca === 'fronteras' || palanca === 'prisa') {
    return t(`${e}.medidas.${palanca}.niveles.${Math.round(valor)}`);
  }
  return valor <= 0 ? t(`${e}.medidas.nada`) : porCiento(valor);
}

/** Lo que se está probando, y en qué partida. */
let borrador: { partida: string; cambio: CambioMedidas } = { partida: '', cambio: {} };

const PREVISTAS: readonly FilaPrevista<PrevisionEpidemia>[] = [
  ['pico', (p) => Math.max(0, ...p.serie), corto, enPersonas, -1],
  ['muertes', (p) => p.muertes, (n) => enteros(Math.round(n)), enPersonas, -1],
  ['ocupacion', (p) => 100 * p.ocupacion, (n) => `${Math.round(n)} %`, enDecimas, -1],
  ['perdida', (p) => 100 * p.perdida, (n) => `${decimal(n)} %`, enDecimas, -1],
  ['coste', (p) => p.coste, dinero, masDinero, -1],
  ['popularidad', (p) => p.popularidad, conSigno, enDecimas, 1],
  ['vacunados', (p) => 100 * p.vacunados, (n) => `${Math.round(n)} %`, enDecimas, 1],
];

/** Cada epidemia que hay en el mundo, con los países con más enfermos. */
function tarjeta(partida: Partida, epidemia: Epidemia, ficha: Ficha | null): HTMLElement {
  const { paisId } = partida.jugador;
  const fichas = new Map<string, Ficha>();
  for (const pais of Object.keys(epidemia.paises)) {
    const suya = fichaDe(partida.paises[pais]);
    if (suya) fichas.set(pais, suya);
  }
  const gente = (pais: string): number => fichas.get(pais)?.habitantes ?? 0;
  const mundo = totalDe(epidemia, gente);
  const d = EPIDEMIA[epidemia.tipo];
  const brote = epidemia.paises[paisId];
  const { alerta } = partida.paises[paisId]!;
  const medidas = medidasDe(partida.paises[paisId]);
  const real =
    ficha && brote ? contagioReal(epidemia, brote, medidas, alerta?.cansancio ?? 0, ficha) : null;
  const peores = Object.entries(epidemia.paises)
    .filter(([pais, b]) => b.contagiados > 0 && gente(pais) > 0)
    .sort((a, b) => b[1].contagiados * gente(b[0]) - a[1].contagiados * gente(a[0]))
    .slice(0, 5);
  const { vacuna } = epidemia;
  return el(
    'article',
    { class: 'epidemia', 'data-epidemia': epidemia.id },
    el('h3', { class: 'epidemia__nombre' }, icono('virus'), nombreEpidemia(epidemia)),
    nota(
      t(`${e}.${epidemia.origen === paisId ? 'aqui' : 'origen'}`, {
        pais: nombrePais(epidemia.origen),
        fecha: formatearFechaLarga(epidemia.desde),
        texto: t(`${e}.tipos.${epidemia.tipo}.texto`),
      }),
    ),
    el(
      'ul',
      { class: 'gob__cifras poblacion__cifras' },
      cifra(t(`${e}.cifras.mundo`), corto(Math.round(mundo.contagiados))),
      cifra(t(`${e}.cifras.paises`), String(mundo.paises)),
      cifra(t(`${e}.cifras.muertesMundo`), corto(mundo.muertes)),
      cifra(t(`${e}.cifras.letalidad`), `${decimal(100 * epidemia.letalidad)} %`),
      ...(brote && ficha
        ? [
            cifra(
              t(`${e}.cifras.aqui`),
              corto(Math.round(brote.contagiados * ficha.habitantes)),
              brote.contagiados > 0.001 ? 'mal' : undefined,
            ),
            cifra(t(`${e}.cifras.muertes`), enteros(brote.muertes)),
            cifra(
              t(`${e}.cifras.contagio`),
              decimal(real ?? 0),
              (real ?? 0) > 1.05 ? 'mal' : 'bien',
            ),
            cifra(
              t(`${e}.cifras.protegidos`),
              porCiento(protegidos(epidemia.tipo, brote, medidas)),
            ),
          ]
        : [cifra(t(`${e}.cifras.aqui`), t(`${e}.noHaLlegado`), 'bien')]),
    ),
    el(
      'div',
      { class: 'epidemia__vacuna' },
      icono('jeringa'),
      el(
        'span',
        {},
        d.vacuna === 0
          ? t(`${e}.vacuna.existe`)
          : vacuna.lista
            ? t(`${e}.vacuna.lista`, { fecha: formatearFechaLarga(vacuna.lista) })
            : t(`${e}.vacuna.falta`, { parte: porCiento(vacuna.avance) }),
      ),
      el('span', {
        class: 'epidemia__avance',
        style: `--parte: ${Math.round(100 * vacuna.avance)}%`,
      }),
    ),
    peores.length > 0
      ? el(
          'ol',
          { class: 'epidemia__paises', 'aria-label': t(`${e}.peores`) },
          ...peores.map(([pais, b]) =>
            el(
              'li',
              { 'data-propio': pais === paisId ? 'true' : undefined },
              el('span', {}, nombrePais(pais)),
              el('strong', {}, corto(Math.round(b.contagiados * gente(pais)))),
            ),
          ),
        )
      : null,
  );
}

/** Las que han acabado: las muertes propias frente a las de los demás. */
function lasPasadas(pasadas: readonly EpidemiaPasada[]): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel' },
    titulo(t(`${e}.pasadas.titulo`)),
    el(
      'ul',
      { class: 'epidemia__pasadas' },
      ...pasadas.slice(0, 6).map((p) =>
        el(
          'li',
          {},
          el('strong', {}, nombreEpidemia(p)),
          el(
            'span',
            {},
            t(`${e}.pasadas.mundo`, { muertes: corto(p.muertes), paises: String(p.paises) }),
          ),
          p.propias
            ? el(
                'span',
                { 'data-tono': p.propias.porMillon > p.propias.demas ? 'mal' : 'bien' },
                t(`${e}.pasadas.propias`, {
                  muertes: enteros(p.propias.muertes),
                  propio: enteros(Math.round(p.propias.porMillon)),
                  demas: enteros(Math.round(p.propias.demas)),
                }),
              )
            : null,
        ),
      ),
    ),
  );
}

let abierta: VistaRefrescable | null = null;
/** Cada semana de epidemia, si la pestaña está a la vista. */
export function refrescarEpidemias(): void {
  if (!abierta?.elemento.isConnected) abierta = null;
  else if (!abierta.elemento.closest('[hidden]') && !abierta.elemento.matches(':active')) {
    abierta.actualizar();
  }
}

export function vistaEpidemias({
  partida,
  decidir,
  verEnElMapa,
}: OpcionesEpidemias): VistaRefrescable {
  if (borrador.partida !== partida.id) borrador = { partida: partida.id, cambio: {} };
  let seMueve = false;
  const { paisId } = partida.jugador;

  /** El mes de una semana, contada desde hoy: «03/2010». */
  const mesDeLaSemana = (semana: number): string =>
    sumarDias(partida.fecha, 7 * semana)
      .slice(0, 7)
      .split('-')
      .reverse()
      .join('/');

  /** Las palancas, con lo que se prevé. */
  const lasMedidas = (): HTMLElement => {
    const estado = partida.paises[paisId]!;
    const ahora = medidasDe(estado);
    const efecto = el('div', { class: 'migracion__efecto', 'aria-live': 'polite' });
    const sin = preverEpidemia(partida, paisId, {}, SEMANAS);
    const probar = (): void => {
      const cambio = cambioDeMedidas(estado, borrador.cambio);
      const con = cambio && preverEpidemia(partida, paisId, cambio, SEMANAS);
      if (!sin) return;
      const serie = (p: PrevisionEpidemia): [number, number][] => p.serie.map((n, i) => [i + 1, n]);
      efecto.replaceChildren(
        titulo(t(`${e}.prevision.titulo`)),
        graficoLineas({
          titulo: t(`${e}.prevision.grafico`),
          series: [
            { nombre: t(`${e}.prevision.sin`), puntos: serie(sin) },
            ...(con ? [{ nombre: t(`${e}.prevision.con`), puntos: serie(con) }] : []),
          ],
          alto: 150,
          formatoX: mesDeLaSemana,
          formatoY: corto,
          marcasX: [1, 13, 26, 39, 52],
          nombreX: t(`${e}.prevision.semana`),
        }),
        tablaPrevision(`${e}.prevision`, PREVISTAS, sin, con, {
          sin: t(`${e}.prevision.sin`),
          con: t(`${e}.prevision.con`),
        }),
        nota(t(`${e}.prevision.nota`)),
        el(
          'div',
          { class: 'gob__acciones' },
          cambio
            ? boton(
                t(`${e}.aplicar`),
                () => {
                  borrador.cambio = {};
                  sonar('accionHecha');
                  decidir({ tipo: 'epidemia', cambio });
                  vista.actualizar();
                },
                { class: 'boton boton--principal', 'data-foco': 'aplicar-epidemia' },
              )
            : nota(t(`${e}.sinCambios`)),
          cambio
            ? boton(
                t(`${e}.deshacer`),
                () => {
                  borrador.cambio = {};
                  vista.actualizar();
                },
                { 'data-foco': 'deshacer-epidemia' },
              )
            : null,
        ),
      );
    };
    const mando = (palanca: PalancaMedidas): HTMLElement => {
      const paso = PASO[palanca] ?? 0.1;
      const suyo = crearDeslizador({
        etiqueta: t(`${e}.medidas.${palanca}.nombre`),
        icono: ICONO[palanca],
        ayuda: t(`${e}.medidas.${palanca}.ayuda`),
        min: 0,
        max: LIMITES_MEDIDAS[palanca],
        paso,
        valor: borrador.cambio[palanca] ?? ahora[palanca],
        formato: (n) => valorMedida(palanca, n),
        alCambiar: (n) => {
          seMueve = true;
          if (Math.abs(n - ahora[palanca]) < paso / 2) delete borrador.cambio[palanca];
          else borrador.cambio[palanca] = n;
        },
        alSoltar: () => {
          seMueve = false;
          probar();
        },
      });
      suyo.control.dataset.foco = `medida-${palanca}`;
      return suyo.elemento;
    };
    const elegido = borrador.cambio.primero ?? ahora.primero;
    const primero = el(
      'div',
      { class: 'epidemia__primero', role: 'group', 'aria-label': t(`${e}.primero.titulo`) },
      el('span', {}, t(`${e}.primero.titulo`)),
      ...PRIMERO.map((id) =>
        boton(
          t(`${e}.primero.${id}`),
          () => {
            if (id === ahora.primero) delete borrador.cambio.primero;
            else borrador.cambio.primero = id;
            sonar('pestana');
            vista.actualizar();
          },
          {
            class: 'boton epidemia__opcion',
            'data-foco': `primero-${id}`,
            'aria-pressed': String(id === elegido),
            title: t(`${e}.primero.${id}Ayuda`),
          },
        ),
      ),
    );
    probar();
    return el(
      'section',
      { class: 'banco__panel migracion__ley' },
      titulo(t(`${e}.medidas.titulo`)),
      nota(t(`${e}.medidas.nota`)),
      el(
        'div',
        { class: 'poblacion__cuerpo' },
        el(
          'div',
          { class: 'migracion__palancas' },
          ...GRUPOS.flatMap(([id, palancas]) => [
            el('h4', { class: 'epidemia__grupo' }, t(`${e}.grupos.${id}`)),
            ...palancas.map(mando),
            ...(id === 'vacunar' ? [primero] : []),
          ]),
        ),
        el('div', { class: 'epidemia__previsto' }, efecto, laHistoria()),
      ),
    );
  };
  /** Los enfermos de cada semana, desde que llegó. */
  const laHistoria = (): HTMLElement | null => {
    const serie = partida.paises[paisId]!.alerta?.serie ?? [];
    if (serie.length < 3) return null;
    const ultima = serie.length - 1;
    return graficoLineas({
      titulo: t(`${e}.historia`),
      series: [
        {
          nombre: t(`${e}.enfermos`),
          puntos: serie.map(([n], i) => [i - ultima, n] as [number, number]),
        },
      ],
      alto: 150,
      formatoX: mesDeLaSemana,
      formatoY: corto,
      marcasX: [-ultima, Math.round(-ultima / 2), 0],
      nombreX: t(`${e}.prevision.semana`),
    });
  };

  const vista = crearVista('banco poblacion migracion sanidad epidemias', (elemento) => {
    if (seMueve) return;
    const lista = conocidas(partida);
    const estado = partida.paises[paisId];
    const ficha = fichaDe(estado);
    const pasadas = partida.epidemiasPasadas ?? [];
    const { alerta } = estado ?? {};
    if (lista.length === 0) {
      borrador.cambio = {};
      elemento.replaceChildren(
        el(
          'section',
          { class: 'banco__panel epidemia__calma' },
          icono('virus'),
          el('strong', {}, t(`${e}.ninguna`)),
          nota(t(`${e}.prevenir`)),
          boton(t('juego.sanidad.acciones'), () => undefined, {
            'data-ir': 'ministerio-sanidad/acciones',
          }),
        ),
        ...(pasadas.length > 0 ? [lasPasadas(pasadas)] : []),
      );
      return;
    }
    elemento.replaceChildren(
      ...(alerta
        ? [
            el(
              'ul',
              { class: 'gob__cifras' },
              cifra(
                t(`${e}.cifras.ocupacion`),
                porCiento(alerta.ocupacion),
                alerta.ocupacion > 1 ? 'mal' : undefined,
              ),
              cifra(
                t(`${e}.cifras.golpe`),
                `${decimal(100 * alerta.golpe)} %`,
                alerta.golpe > 0.02 ? 'mal' : undefined,
              ),
              cifra(t(`${e}.cifras.coste`), dinero(alerta.coste)),
              cifra(
                t(`${e}.cifras.cansancio`),
                porCiento(alerta.cansancio),
                alerta.cansancio > 0.5 ? 'mal' : undefined,
              ),
            ),
          ]
        : []),
      ...lista.map((x) => tarjeta(partida, x, ficha)),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(t(`${e}.verMapa`), verEnElMapa, { 'data-foco': 'ver-mapa-epidemias' }),
      ),
      lasMedidas(),
      ...(pasadas.length > 0 ? [lasPasadas(pasadas)] : []),
    );
  });
  abierta = vista;
  return vista;
}
