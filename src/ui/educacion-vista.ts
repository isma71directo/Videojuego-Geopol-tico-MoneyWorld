/**
 * Política › Educación (Fase 41), en tres pestañas: cómo está (los niveles, el abandono, la nota de los alumnos y lo
 * que se notará dentro de veinte años), el sistema educativo, que se cambia con una ley, y los profesores y las
 * plazas, que se deciden sin votar.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros, puntos as decimal } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/educacion.json';
import configLeyes from '../sim/config/medidas.json';
import {
  alumnosPorProfesor,
  cambioDeEducacion,
  cambioDePoliticaEducativa,
  CAUSAS_ABANDONO,
  causasDelAbandono,
  costeDeLaPolitica,
  estudianFp,
  LIMITES_EDUCACION,
  LIMITES_EDUCATIVOS,
  MEDIDAS_EDUCACION,
  MEDIDAS_EDUCATIVAS,
  pasoDeEducacion,
  programasEducativos,
  type CambioEducacion,
  type CambioPoliticaEducativa,
  type CausaAbandono,
  type Educacion,
  type MedidaEducacion,
  type MedidaEducativa,
} from '../sim/educacion';
import type { AccionGobierno } from '../sim/gobierno';
import { tasaUniversitaria } from '../sim/impuestos';
import {
  conEducacion,
  costeDeLaLeyEducativa,
  educacionDesde,
  gustoEducacion,
  gustoPolitica,
  opinionEducacion,
  politicaDesde,
  preverEducacion,
  preverVotoEducacion,
  riesgoPorEducacion,
  type EstadoEducacion,
  type PrevisionEducacion,
} from '../sim/ley-educacion';
import { educacionEnTramite } from '../sim/medidas';
import type { Partida } from '../sim/partida';
import { crearDeslizador } from './componentes/deslizador';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { ICONO_ACCION } from './iconos-acciones';
import {
  dinero,
  enDecimas,
  leyDePoblacion,
  losGrupos,
  masDinero,
  tablaPrevision,
  type FilaPrevista,
} from './ley-poblacion';
import { valorEducacion, valorEducativo } from './nombres-educacion';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/educacion.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/poblacion.css';
import './estilos/sanidad.css';

const s = 'juego.educacion';
/** Los años que se prevén: la educación se nota tarde. */
const ANIOS = [5, 10, 20] as const;
const HORIZONTE = 20;
const TODOS = Array.from({ length: HORIZONTE }, (_, i) => i + 1);

export interface OpcionesEducacion {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** Lo que se está probando, y en qué partida. */
let sistema: { partida: string; cambio: CambioEducacion } = { partida: '', cambio: {} };
let politica: { partida: string; cambio: CambioPoliticaEducativa } = { partida: '', cambio: {} };
let gasto = { partida: '', veces: 1 };

const entero = (n: number): string => String(Math.round(n));
const enCien = (n: number): string => `${decimal(n)} %`;
const conMas = (n: number): string => `${conSigno(Math.round(10 * n) / 10)} %`;

/** Una pestaña, con su aviso si el país no tiene datos. */
function pestana(
  { partida }: OpcionesEducacion,
  clase: string,
  hijos: (
    estado: EstadoEducacion,
    alMover: (mueve: boolean) => void,
    repintar: () => void,
  ) => Node[],
): VistaRefrescable {
  let seMueve = false;
  const vista = crearVista(`banco poblacion migracion educacion ${clase}`, (elemento) => {
    // (Mientras se mueve una palanca no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    elemento.replaceChildren(
      ...(conEducacion(estado)
        ? hijos(
            estado,
            (mueve) => (seMueve = mueve),
            () => vista.actualizar(),
          )
        : [nota(t(`${s}.sinDatos`))]),
    );
  });
  return vista;
}

// ── Cómo está ──

const tono = (cambio: number, bueno: 1 | -1, desde: number): 'bien' | 'mal' | undefined =>
  Math.abs(cambio) < desde ? undefined : cambio > 0 === bueno > 0 ? 'bien' : 'mal';

function lasCifras({ educacion: e, presupuesto }: EstadoEducacion): HTMLElement {
  const c = `${s}.cifras`;
  const ratio = alumnosPorProfesor(e, presupuesto);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${c}.nota`), entero(e.nota), tono(e.nota - e.base.nota, 1, 5)),
    cifra(
      t(`${c}.abandono`),
      enCien(100 * e.abandono),
      tono(e.abandono - e.base.abandono, -1, 0.02),
    ),
    cifra(t(`${c}.ratio`), decimal(ratio), tono(ratio / e.base.ratio - 1, -1, 0.07)),
    cifra(t(`${c}.calidad`), entero(presupuesto.servicios?.calidad.educacion ?? 50)),
    cifra(t(`${c}.medios`), porCiento(e.medios)),
    cifra(t(`${c}.superiores`), porCiento(e.superiores)),
    cifra(t(`${c}.investigadores`), enteros(e.investigadores)),
  );
}

/** Los niveles: de cada 100 jóvenes, cuántos pasan por cada uno, ahora y en 2010. */
export const NIVELES = ['infantil', 'primaria', 'secundaria', 'fp', 'universidad'] as const;
type Nivel = (typeof NIVELES)[number];
const ICONO_NIVEL: Record<Nivel, NombreIcono> = {
  infantil: 'cubos',
  primaria: 'lapiz',
  secundaria: 'libro',
  fp: 'taller',
  universidad: 'universidad',
};
export function deCadaCien(e: Educacion): Record<Nivel, [ahora: number, antes: number]> {
  const { base } = e;
  const cien = (ahora: number, antes: number): [number, number] => [
    Math.round(100 * ahora),
    Math.round(100 * antes),
  ];
  return {
    infantil: cien(e.infantil, base.infantil),
    primaria: cien(e.primaria, base.primaria),
    secundaria: cien(1 - e.abandono, 1 - base.abandono),
    fp: cien(estudianFp(e), base.fp * base.secundaria),
    universidad: cien(e.universidad, base.universidad),
  };
}
function losNiveles(estado: EstadoEducacion): HTMLElement {
  const v = `${s}.niveles`;
  const niveles = deCadaCien(estado.educacion);
  return el(
    'section',
    { class: 'banco__panel' },
    titulo(t(`${v}.titulo`)),
    el(
      'ol',
      { class: 'educacion__niveles' },
      ...NIVELES.map((id, i) => {
        const [ahora, antes] = niveles[id];
        return el(
          'li',
          {
            'data-nivel': id,
            'data-tono': tono(ahora - antes, 1, 1),
            style: `--parte: ${ahora}%; --antes: ${antes}%; --turno: ${i}`,
          },
          icono(ICONO_NIVEL[id]),
          el('span', {}, t(`${v}.${id}`)),
          el('span', { class: 'educacion__barra', 'aria-hidden': 'true' }),
          el('strong', {}, String(ahora)),
          el(
            'small',
            {},
            ahora === antes ? t(`${v}.igual`) : t(`${v}.antes`, { n: String(antes) }),
          ),
        );
      }),
    ),
    nota(t(`${v}.nota`)),
  );
}

const ICONO_CAUSA: Record<CausaAbandono, NombreIcono> = {
  calidad: 'pizarra',
  obligatoria: 'calendario',
  fp: 'taller',
  acciones: 'seguir',
};
/** Lo que sube o baja el abandono, frente a 2010. */
function lasCausas(estado: EstadoEducacion): HTMLElement {
  const causas = causasDelAbandono(estado);
  const lista = CAUSAS_ABANDONO.map((id) => [id, (causas[id] ?? 1) - 1] as const).filter(
    ([, n]) => Math.abs(n) >= 0.005,
  );
  if (lista.length === 0) return nota(t(`${s}.causas.nada`));
  const mayor = Math.max(0.25, ...lista.map(([, n]) => Math.abs(n)));
  return el(
    'ul',
    { class: 'sanidad__causas' },
    ...lista.map(([id, n]) =>
      el(
        'li',
        { 'data-causa': id, 'data-tono': n > 0 ? 'mal' : 'bien' },
        icono(ICONO_CAUSA[id]),
        el('span', {}, t(`${s}.causas.${id}`)),
        el('span', {
          class: 'sanidad__barra',
          style: `--parte: ${Math.round((100 * Math.abs(n)) / mayor)}%`,
        }),
        el('strong', {}, cambioPorCiento(n)),
      ),
    ),
  );
}

const PREVISTAS: readonly FilaDeAnios<PrevisionEducacion>[] = [
  ['calidad', (p) => p.calidad, entero, 1, 1],
  ['abandono', (p) => 100 * p.educacion.abandono, enCien, -1, 0.3],
  ['nota', (p) => p.educacion.nota, entero, 1, 1],
  ['universidad', (p) => 100 * p.educacion.universidad, enCien, 1, 0.3],
  ['produccion', (p) => 100 * p.produccion, conMas, 1, 0.05],
  ['paro', (p) => 100 * p.paro, enDecimas, -1, 0.05],
];
const deHoy = ({ educacion, presupuesto }: EstadoEducacion): PrevisionEducacion => ({
  educacion,
  calidad: presupuesto.servicios?.calidad.educacion ?? 50,
  produccion: educacion.puesto.produccion,
  paro: educacion.puesto.paro,
  coste: 0,
});
const deEsosAnios = (todos: readonly PrevisionEducacion[]): PrevisionEducacion[] =>
  ANIOS.map((n) => todos[n - 1]!);

/** Los efectos con retraso: la producción de más o de menos, año a año. */
function losEfectos(
  partida: Partida,
  estado: EstadoEducacion,
  iguales: readonly PrevisionEducacion[],
  previstos: readonly PrevisionEducacion[] | null,
  nombres: { sin: string; con: string },
): HTMLElement {
  const anio = Number(partida.fecha.slice(0, 4));
  const linea = (todos: readonly PrevisionEducacion[]): [number, number][] => [
    [anio, 100 * estado.educacion.puesto.produccion],
    ...todos.map((p, i): [number, number] => [anio + i + 1, 100 * p.produccion]),
  ];
  return el(
    'div',
    { class: 'educacion__efectos' },
    graficoLineas({
      titulo: t(`${s}.efectos.titulo`),
      series: [
        ...(previstos ? [{ nombre: nombres.con, puntos: linea(previstos) }] : []),
        { nombre: nombres.sin, puntos: linea(iguales) },
      ],
      alto: 170,
      desdeCero: false,
      aireMinimo: 0.5,
      marcasX: [anio, anio + 5, anio + 10, anio + 15, anio + 20],
      formatoY: (n) => `${conSigno(Math.round(10 * n) / 10)} %`,
    }),
    nota(t(`${s}.efectos.nota`)),
  );
}

/** Lo que pasaría con más o menos dinero en el Ministerio. */
function conOtroGasto(
  partida: Partida,
  estado: EstadoEducacion,
  alMover: (mueve: boolean) => void,
): HTMLElement {
  const v = `${s}.futuro`;
  const total = Object.values(estado.presupuesto.ministerios.educacion).reduce((a, b) => a + b, 0);
  const iguales = preverEducacion(estado, {}, TODOS);
  const sitio = el('div', { 'aria-live': 'polite' });
  const pintar = (): void => {
    const { veces } = gasto;
    const previstos = veces === 1 ? null : preverEducacion(estado, { gasto: veces }, TODOS);
    sitio.replaceChildren(
      tablaDeAnios({
        v,
        anios: ANIOS,
        filas: PREVISTAS,
        hoy: deHoy(estado),
        previstos: deEsosAnios(previstos ?? iguales),
        iguales: previstos && deEsosAnios(iguales),
      }),
      ...(previstos ? [nota(t(`${v}.colores`))] : []),
      losEfectos(partida, estado, iguales, previstos, {
        sin: t(`${v}.sin`),
        con: t(`${v}.con`, { cambio: cambioPorCiento(veces - 1) }),
      }),
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${v}.gasto`),
    icono: 'presupuesto',
    ayuda: t(`${v}.gastoAyuda`, { dinero: dolares(total) }),
    min: -0.3,
    max: 0.3,
    paso: 0.05,
    valor: gasto.veces - 1,
    formato: (n) =>
      Math.abs(n) < 0.001
        ? t(`${v}.igual`)
        : `${cambioPorCiento(n)} (${masDinero(Math.round(n * total))})`,
    alCambiar: () => alMover(true),
    alSoltar: (n) => {
      alMover(false);
      gasto.veces = 1 + n;
      pintar();
    },
  });
  mando.control.dataset.foco = 'gasto-educacion';
  pintar();
  return el(
    'section',
    { class: 'banco__panel sanidad__futuro' },
    titulo(t(`${v}.titulo`)),
    mando.elemento,
    sitio,
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${s}.presupuesto`), () => undefined, {
        'data-ir': 'ministerio-educacion/presupuesto',
      }),
      boton(t(`${s}.acciones`), () => undefined, { 'data-ir': 'ministerio-educacion/acciones' }),
    ),
  );
}

export function vistaEducacion(opciones: OpcionesEducacion): VistaRefrescable {
  const { partida } = opciones;
  if (gasto.partida !== partida.id) gasto = { partida: partida.id, veces: 1 };
  return pestana(opciones, 'educacion--estado', (estado, alMover) => {
    const { serie = [] } = estado.educacion;
    // (El dato de cada enero.)
    const primero = Number(partida.fecha.slice(0, 4)) - serie.length + 1;
    return [
      lasCifras(estado),
      losNiveles(estado),
      el(
        'section',
        { class: 'banco__panel' },
        titulo(t(`${s}.causas.titulo`)),
        lasCausas(estado),
        nota(t(`${s}.causas.nota`)),
      ),
      conOtroGasto(partida, estado, alMover),
      ...(serie.length > 2
        ? [
            graficoLineas({
              titulo: t(`${s}.grafico`),
              series: [
                {
                  nombre: t(`${s}.cifras.abandono`),
                  puntos: serie.map(([abandono], i) => [primero + i, abandono]),
                },
              ],
              alto: 150,
              formatoY: (n) => `${decimal(n)} %`,
            }),
          ]
        : []),
    ];
  });
}

// ── El sistema educativo ──

const ICONO_MEDIDA: Record<MedidaEducacion | MedidaEducativa, NombreIcono> = {
  obligatoria: 'calendario',
  concertada: 'convenio',
  profesores: 'pizarra',
  sueldo: 'billete',
  fp: 'taller',
  plazas: 'universidad',
};

/** Lo que cambia una ley o unas medidas: al cabo de los años y en la opinión. */
interface ConCambio {
  prevista: PrevisionEducacion;
  coste: number;
  popularidad: number;
  sindicatos: number;
  empresarios: number;
}
const CON_CAMBIO: readonly FilaPrevista<ConCambio>[] = [
  ['coste', (x) => x.coste, dinero, masDinero, -1],
  ['calidad', (x) => x.prevista.calidad, entero, enDecimas, 1],
  ['abandono', (x) => 100 * x.prevista.educacion.abandono, enCien, enDecimas, -1],
  ['nota', (x) => x.prevista.educacion.nota, entero, enDecimas, 1],
  ['universidad', (x) => 100 * x.prevista.educacion.universidad, enCien, enDecimas, 1],
  ['produccion', (x) => 100 * x.prevista.produccion, conMas, enDecimas, 1],
  ['paro', (x) => 100 * x.prevista.paro, enDecimas, enDecimas, -1],
];
const OPINION: readonly FilaPrevista<ConCambio>[] = [
  ['popularidad', (x) => x.popularidad, conSigno, enDecimas, 1],
  ['sindicatos', (x) => x.sindicatos, conSigno, enDecimas, 1],
  ['empresarios', (x) => x.empresarios, conSigno, enDecimas, 1],
];

const elRiesgo = (riesgo: number, texto: string): HTMLElement =>
  el(
    'p',
    { class: 'gob__nota sanidad__huelga', 'data-tono': riesgo > 0.3 ? 'mal' : undefined },
    icono('megafono'),
    t(texto, { parte: porCiento(riesgo) }),
  );

export function vistaSistemaEducativo(opciones: OpcionesEducacion): VistaRefrescable {
  const { partida, decidir } = opciones;
  if (sistema.partida !== partida.id) sistema = { partida: partida.id, cambio: {} };
  return pestana(opciones, 'educacion--sistema', (estado, alMover, repintar) => {
    const { educacion, camara, gabinete, presupuesto } = estado;
    const con = (cambio: CambioEducacion | null): [ConCambio, PrevisionEducacion[]] => {
      const todos = preverEducacion(estado, { modelo: cambio ?? {} }, TODOS);
      const queda = { ...educacion.modelo, ...cambio };
      return [
        {
          prevista: todos.at(-1)!,
          coste: cambio ? costeDeLaLeyEducativa(estado, cambio) : 0,
          popularidad: cambio ? gustoEducacion(educacion, cambio) : 0,
          sindicatos: opinionEducacion('sindicatos', queda, educacion.modelo),
          empresarios: opinionEducacion('empresarios', queda, educacion.modelo),
        },
        todos,
      ];
    };
    const [antes, iguales] = con(null);
    return [
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(
          t(`${s}.medidas.obligatoria.nombre`),
          valorEducacion('obligatoria', educacion.hoy.obligatoria),
        ),
        cifra(t(`${s}.medidas.concertada.nombre`), porCiento(educacion.hoy.concertada)),
        cifra(t(`${s}.tasas.nombre`), `${Math.round(tasaUniversitaria(presupuesto.impuestos))} %`),
      ),
      leyDePoblacion<CambioEducacion, MedidaEducacion>({
        via: 'educacion',
        partida,
        camara,
        decidir,
        borrador: sistema,
        enTramite: educacionEnTramite(gabinete),
        espera: educacionDesde(estado, partida.fecha),
        dias: configLeyes.vias.educacion.dias,
        nota: t(`${s}.nota`, { n: String(HORIZONTE) }),
        palancas: () =>
          MEDIDAS_EDUCACION.map((id) => ({
            id,
            nombre: t(`${s}.medidas.${id}.nombre`),
            icono: ICONO_MEDIDA[id],
            ayuda: t(`${s}.medidas.${id}.ayuda`),
            limites: LIMITES_EDUCACION[id],
            paso: pasoDeEducacion(id),
            ahora: educacion.modelo[id],
            formato: (n: number) => valorEducacion(id, n),
          })),
        otras: () =>
          el(
            'div',
            { class: 'gob__acciones' },
            nota(t(`${s}.tasas.nota`)),
            boton(t(`${s}.tasas.cambiar`), () => undefined, {
              'data-ir': 'ministerio-educacion/impuestos',
            }),
          ),
        valido: (cambio) => cambioDeEducacion(estado, cambio),
        votos: (cambio) => preverVotoEducacion(estado, cambio),
        antesDelVoto: (cambio) => {
          const riesgo = riesgoPorEducacion(estado, cambio);
          return riesgo > 0 ? [elRiesgo(riesgo, `${s}.huelga`)] : [];
        },
        efecto: (cambio) => {
          const [despues, todos] = cambio ? con(cambio) : [null, null];
          const anio = String(Number(partida.fecha.slice(0, 4)) + HORIZONTE);
          return [
            titulo(t(`${s}.prevision.titulo`, { anio })),
            tablaPrevision(`${s}.prevision`, CON_CAMBIO, antes, despues),
            titulo(t(`${s}.prevision.opinion`)),
            tablaPrevision(`${s}.prevision`, OPINION, antes, despues),
            losEfectos(partida, estado, iguales, todos, {
              sin: t('juego.leyPoblacion.sin'),
              con: t('juego.leyPoblacion.con'),
            }),
          ];
        },
        presentar: (cambio) => ({ tipo: 'educacion', cambio }),
        alMover,
        repintar,
      }),
    ];
  });
}

// ── Los profesores y las plazas ──

/** Lo que cuesta mover una medida un 10 % (dólares al año). */
function costeDeDiez(estado: EstadoEducacion, id: MedidaEducativa): number {
  const nada = { profesores: 0, sueldo: 0, fp: 1, plazas: 1 };
  return Math.abs(costeDeLaPolitica(estado, { ...nada, [id]: nada[id] + 0.1 }));
}

/** Las acciones del Ministerio que ayudan a no dejar los estudios. */
function losProgramas(estado: EstadoEducacion): HTMLElement {
  const v = `${s}.programas`;
  return el(
    'section',
    { class: 'banco__panel' },
    titulo(t(`${v}.titulo`)),
    el(
      'ul',
      { class: 'educacion__programas' },
      ...programasEducativos(estado).map(({ tipo, enMarcha }) =>
        el(
          'li',
          { 'data-programa': tipo, 'data-marcha': String(enMarcha) },
          icono(ICONO_ACCION[tipo]),
          el('span', {}, t(`juego.acciones.tipos.${tipo}.nombre`)),
          el('strong', {}, t(`${v}.${enMarcha ? 'enMarcha' : 'parado'}`)),
        ),
      ),
    ),
    nota(t(`${v}.nota`)),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${s}.acciones`), () => undefined, { 'data-ir': 'ministerio-educacion/acciones' }),
    ),
  );
}

export function vistaProfesores(opciones: OpcionesEducacion): VistaRefrescable {
  const { partida, decidir } = opciones;
  if (politica.partida !== partida.id) politica = { partida: partida.id, cambio: {} };
  return pestana(opciones, 'educacion--profesores', (estado, alMover, repintar) => {
    const { educacion, presupuesto } = estado;
    const v = `${s}.profesores`;
    const espera = politicaDesde(estado, partida.fecha);
    const efecto = el('div', { class: 'migracion__efecto', 'aria-live': 'polite' });
    const con = (cambio: CambioPoliticaEducativa | null): [ConCambio, PrevisionEducacion[]] => {
      const todos = preverEducacion(estado, { politica: cambio ?? {} }, TODOS);
      return [
        {
          prevista: todos.at(-1)!,
          coste: costeDeLaPolitica(estado, { ...educacion.politica, ...cambio }),
          popularidad: cambio ? gustoPolitica(educacion, cambio) : 0,
          sindicatos: 0,
          empresarios: 0,
        },
        todos,
      ];
    };
    const [antes, iguales] = con(null);
    const anio = String(Number(partida.fecha.slice(0, 4)) + HORIZONTE);
    const probar = (): void => {
      const cambio = cambioDePoliticaEducativa(estado, politica.cambio);
      const [despues, todos] = cambio ? con(cambio) : [null, null];
      const riesgo = cambio ? riesgoPorEducacion(estado, cambio) : 0;
      efecto.replaceChildren(
        titulo(t(`${s}.prevision.titulo`, { anio })),
        tablaPrevision(`${s}.prevision`, [...CON_CAMBIO, OPINION[0]!], antes, despues, {
          sin: t(`${v}.sin`),
          con: t(`${v}.con`),
        }),
        ...(cambio ? losGrupos(partida, 'politicaEducativa', cambio) : []),
        ...(riesgo > 0 ? [elRiesgo(riesgo, `${v}.huelga`)] : []),
        ...(espera
          ? [nota(t(`${v}.espera`, { fecha: formatearFechaLarga(espera) }))]
          : !cambio
            ? [nota(t(`${v}.sinCambios`))]
            : [
                el(
                  'div',
                  { class: 'gob__acciones' },
                  boton(
                    t(`${v}.aplicar`),
                    () => {
                      politica.cambio = {};
                      sonar('accionHecha');
                      decidir({ tipo: 'politicaEducativa', cambio });
                      repintar();
                    },
                    { class: 'boton boton--principal', 'data-foco': 'aplicar-educacion' },
                  ),
                ),
              ]),
        losEfectos(partida, estado, iguales, todos, { sin: t(`${v}.sin`), con: t(`${v}.con`) }),
      );
    };
    const mandos = MEDIDAS_EDUCATIVAS.map((id) => {
      const [min, max] = LIMITES_EDUCATIVOS[id];
      const paso = pasoDeEducacion(id);
      const mando = crearDeslizador({
        etiqueta: t(`${v}.medidas.${id}.nombre`),
        icono: ICONO_MEDIDA[id],
        ayuda: t(`${v}.medidas.${id}.ayuda`, { coste: dolares(costeDeDiez(estado, id)) }),
        min,
        max,
        paso,
        valor: politica.cambio[id] ?? educacion.politica[id],
        formato: (n) => valorEducativo(id, n),
        alCambiar: (n) => {
          alMover(true);
          if (Math.abs(n - educacion.politica[id]) < paso / 2) delete politica.cambio[id];
          else politica.cambio[id] = n;
        },
        alSoltar: () => {
          alMover(false);
          probar();
        },
      });
      mando.control.disabled = Boolean(espera);
      mando.control.dataset.foco = `palanca-${id}`;
      return mando.elemento;
    });
    probar();
    const profesores = presupuesto.empleados.educacion * (1 + educacion.politica.profesores);
    return [
      el(
        'ul',
        { class: 'gob__cifras poblacion__cifras' },
        cifra(t(`${v}.cifras.profesores`), enteros(Math.round(profesores / 100) * 100)),
        cifra(t(`${s}.cifras.ratio`), decimal(alumnosPorProfesor(educacion, presupuesto))),
        cifra(t(`${v}.cifras.fp`), porCiento(estudianFp(educacion))),
        cifra(t(`${s}.niveles.universidad`), porCiento(educacion.universidad)),
      ),
      el(
        'section',
        { class: 'banco__panel migracion__ley' },
        titulo(t(`${v}.titulo`)),
        nota(t(`${v}.nota`, { meses: String(config.ley.mesesPolitica) })),
        el(
          'div',
          { class: 'poblacion__cuerpo' },
          el('div', { class: 'migracion__palancas' }, ...mandos),
          efecto,
        ),
      ),
      losProgramas(estado),
    ];
  });
}
