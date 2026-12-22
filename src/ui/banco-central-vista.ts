/**
 * Economía › Banco central (Fase 26): el tipo de interés, quién lo decide y lo que puede hacer el
 * Gobierno con él, según sea una unión monetaria, un banco independiente o uno que controla. Todo
 * enseña antes lo que cuesta y lo que cambiaría; lo que se decide lo aplica el motor
 * (src/sim/politica-monetaria.ts).
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { diasEntre, formatearFecha, formatearFechaLarga } from '../compartido/fechas';
import { dolares, porcentaje, puntosConSigno, textoTipo } from '../compartido/formato';
import { t } from '../i18n';
import {
  bancoDelPais,
  creadoEnUnAnio,
  deseoDelMiembro,
  dineroPosible,
  PERFILES,
  pesosDe,
  preciosDelDinero,
  resultadoDeLaVotacion,
  situacionDe,
  tipoDeLaRegla,
  unionDelPais,
  type BancoCentral,
  type Perfil,
  type Sentido,
  type Union,
} from '../sim/banco-central';
import config from '../sim/config/banco-central.json';
import { pibNominal, durezaDe, type EconomiaPais } from '../sim/economia';
import type { EstadoPais, Partida } from '../sim/partida';
import {
  costeDelObjetivo,
  fechaDeLaReforma,
  mandoDe,
  politicaDe,
  popularidadDeLosTipos,
  preverReforma,
  probabilidadDeApoyo,
  probabilidadDePresion,
  proximaReunion,
  puedeNombrar,
  votacionPrevista,
  type AccionBanco,
} from '../sim/politica-monetaria';
import { simular, type MesPrevisto } from '../sim/prevision';
import type { DecisionPendiente } from './cuadro-mando';
import { crearDeslizador } from './componentes/deslizador';
import { cambioPara } from '../sim/moneda';
import { graficoLineas } from './componentes/graficos';
import { crearMedidorTipos, type MedidorTipos } from './componentes/medidor-tipos';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { textoMes } from './economia-en-vivo';
import { conSigno, nombrePais } from './hechos-vista';
import { elBanco, elBancoInicial, nombreBanco } from './nombres-banco';
import { previsionVoto } from './parlamento-vista';
import './estilos/banco-central.css';

export interface OpcionesBanco {
  partida: Partida;
  /** Manda al motor lo que se decide. */
  decidir: (accion: AccionBanco) => void;
}

const parteDe = (n: number): string => `${Math.round(n * 100)} %`;

/** Hacia dónde: el nombre de cada voto y de cada sentido. */
const CLAVE = { [1]: 'subir', [0]: 'mantener', [-1]: 'bajar' } as const;
const SENTIDOS: readonly Sentido[] = [-1, 0, 1];

const vistas = new Set<{ elemento: HTMLElement; pintar: () => void }>();

/** Pone al día la pestaña si está a la vista (cada mes y al decidir algo). */
export function refrescarBancoCentral(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.pintar();
    else vistas.delete(vista);
  }
}

const ficha = (nombre: string, valor: string, detalle?: string, tono?: string): HTMLElement =>
  el(
    'div',
    { class: 'fichas__dato', 'data-tono': tono },
    el('dt', {}, nombre),
    el('dd', {}, el('strong', {}, valor), detalle ? el('span', {}, detalle) : null),
  );

/** «Subió desde el 1,00 % el 1 de marzo de 2011». */
function ultimoCambio(banco: BancoCentral): string {
  if (!banco.ultimo) return t('juego.banco.sinCambios');
  return t(banco.tipo > banco.ultimo.de ? 'juego.banco.subio' : 'juego.banco.bajo', {
    de: textoTipo(banco.ultimo.de),
    fecha: formatearFechaLarga(banco.ultimo.fecha),
  });
}

/** De 0 a 100, con palabras: para no depender solo del color. */
const nivelDeCredibilidad = (n: number): string =>
  t(
    `juego.banco.niveles.${n < 0.25 ? 'muyBaja' : n < 0.45 ? 'baja' : n < 0.65 ? 'media' : n < 0.85 ? 'alta' : 'muyAlta'}`,
  );

/** El tipo que pide la situación del país (en una unión, el que le conviene a él). */
function recomendadoPara(partida: Partida, banco: BancoCentral): number | null {
  const pais = partida.jugador.paisId;
  const mando = mandoDe(partida, pais);
  if (mando === 'union') {
    return Math.max(0, banco.tipo + deseoDelMiembro(partida, unionDelPais(pais, partida)!, pais));
  }
  const situacion = mando === 'sigue' ? null : situacionDe(partida, pais);
  return situacion && Math.max(0, tipoDeLaRegla(banco, situacion));
}

function cabecera(
  partida: Partida,
  id: string,
  banco: BancoCentral,
  eco: EconomiaPais,
  medidor: MedidorTipos,
): Hijo[] {
  const recomendado = recomendadoPara(partida, banco);
  medidor.poner({ tipo: banco.tipo, recomendado });
  const reunion = proximaReunion(partida.fecha);
  const dias = diasEntre(partida.fecha, reunion);
  const { perfil, hasta } = banco.gobernador;
  const desvio = Math.abs(eco.inflacion * 100 - banco.objetivo);
  return [
    el(
      'div',
      { class: 'banco__tipo' },
      el('p', { class: 'banco__nombre' }, icono('banco'), nombreBanco(id)),
      medidor.elemento,
      el('strong', { class: 'banco__cifra' }, textoTipo(banco.tipo)),
      recomendado === null
        ? null
        : el(
            'p',
            { class: 'banco__recomendado', title: t('juego.banco.recomendadoAyuda') },
            t('juego.banco.recomendado', { tipo: textoTipo(recomendado) }),
          ),
      el('p', { class: 'banco__ultimo' }, ultimoCambio(banco)),
    ),
    el(
      'dl',
      { class: 'fichas banco__fichas' },
      ficha(
        t('juego.banco.reunion'),
        formatearFecha(reunion),
        t(dias === 1 ? 'juego.banco.manana' : 'juego.banco.dias', { n: dias }),
      ),
      ficha(
        t('juego.banco.inflacion', { pais: nombrePais(partida.jugador.paisId) }),
        porcentaje(eco.inflacion * 100),
        t('juego.banco.objetivoDe', { n: porcentaje(banco.objetivo) }),
        desvio > 2 ? 'mal' : desvio <= 1 ? 'bien' : 'neutro',
      ),
      ficha(
        t('juego.banco.credibilidad'),
        t('juego.banco.sobreCien', { n: Math.round(banco.credibilidad * 100) }),
        nivelDeCredibilidad(banco.credibilidad),
      ),
      banco.independiente
        ? ficha(
            t('juego.banco.gobernador'),
            t(`juego.banco.perfiles.${perfil}.nombre`),
            t('juego.banco.mandatoHasta', { fecha: formatearFecha(hasta) }),
          )
        : ficha(
            t('juego.banco.decide'),
            t('juego.banco.elGobierno'),
            t('juego.banco.sinIndependencia'),
          ),
    ),
  ];
}

const boton = (
  texto: string,
  alPulsar: () => void,
  { principal = false, inactivo = false, ayuda = '' } = {},
): HTMLButtonElement => {
  const b = el(
    'button',
    {
      type: 'button',
      class: `boton${principal ? ' boton--principal' : ' boton--pequeno'}`,
      disabled: inactivo,
      title: ayuda || undefined,
    },
    texto,
  );
  b.addEventListener('click', alPulsar);
  return b;
};

const apartado = (texto: string): HTMLElement => el('h3', { class: 'panel-pais__apartado' }, texto);
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
/** Dos bloques, uno al lado del otro si caben. */
const par = (uno: Hijo[], otro: Hijo[]): HTMLElement =>
  el(
    'div',
    { class: 'banco__par' },
    el('div', { class: 'banco__panel' }, ...uno),
    el('div', { class: 'banco__panel' }, ...otro),
  );

// ── Unión monetaria ──

/** La barra de la votación: bajar a la izquierda, subir a la derecha y la marca de la mitad. */
function barraDeVotos(votos: { subir: number; mantener: number; bajar: number }): HTMLElement {
  const texto = SENTIDOS.map(
    (s) => `${t(`juego.banco.votos.${CLAVE[s]}`)}: ${parteDe(votos[CLAVE[s]])}`,
  );
  return el(
    'div',
    { class: 'banco__votacion' },
    el(
      'div',
      { class: 'banco__barra', role: 'img', 'aria-label': texto.join(' · ') },
      ...SENTIDOS.filter((s) => votos[CLAVE[s]] > 0.0005).map((s) => {
        const parte = el('span', { 'data-voto': CLAVE[s] });
        parte.style.flexGrow = String(votos[CLAVE[s]]);
        return parte;
      }),
    ),
    el(
      'ul',
      { class: 'banco__leyenda' },
      ...SENTIDOS.map((s, i) => el('li', { 'data-voto': CLAVE[s] }, texto[i]!)),
    ),
  );
}

function panelUnion(
  partida: Partida,
  union: Union,
  banco: BancoCentral,
  decidir: (accion: AccionBanco) => void,
): HTMLElement {
  const propio = partida.jugador.paisId;
  const { peticion, apoyos } = politicaDe(partida);
  const prevista = votacionPrevista(partida, union);
  const resultado = resultadoDeLaVotacion(prevista);
  const pesos = pesosDe(partida, union);
  const delMiembro = (1 - config.uniones[union].ejecutivo) * (pesos[propio] ?? 0);

  const peticiones = el(
    'div',
    { class: 'banco__opciones', role: 'group', 'aria-label': t('juego.banco.pedir') },
    ...SENTIDOS.map((s) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'boton banco__opcion',
          'data-voto': CLAVE[s],
          'aria-pressed': String(peticion === s),
          disabled: s === -1 && banco.tipo <= config.minimo,
        },
        t(`juego.banco.peticiones.${CLAVE[s]}`),
      );
      b.addEventListener('click', () => {
        sonar('pestana');
        decidir({ tipo: 'pedir', sentido: peticion === s ? null : s });
      });
      return b;
    }),
  );

  const miembros = Object.entries(pesos)
    .filter(([id]) => id !== propio)
    .sort((a, b) => b[1] - a[1])
    .map(([id, peso]) => {
      const voto = prevista.votos[id]!;
      const contestado = id in apoyos;
      let accion: Hijo = null;
      if (contestado) {
        accion = el(
          'span',
          { class: 'banco__respuesta', 'data-apoya': String(apoyos[id]) },
          t(apoyos[id] ? 'juego.banco.apoya' : 'juego.banco.noApoya'),
        );
      } else if (peticion !== null && voto !== peticion) {
        const probabilidad = probabilidadDeApoyo(partida, union, id, peticion);
        accion = boton(
          t('juego.banco.pedirApoyo', { n: parteDe(probabilidad) }),
          () => decidir({ tipo: 'apoyo', pais: id }),
          { ayuda: t('juego.banco.pedirApoyoAyuda') },
        );
      }
      return el(
        'li',
        { 'data-pais': id },
        el('img', { src: urlBandera(id), alt: '', width: 20, height: 14 }),
        el('span', { class: 'banco__miembro' }, nombrePais(id)),
        el(
          'span',
          { class: 'banco__peso' },
          porcentaje(peso * 100 * (1 - config.uniones[union].ejecutivo)),
        ),
        el(
          'span',
          { class: 'banco__voto', 'data-voto': CLAVE[voto] },
          t(`juego.banco.votos.${CLAVE[voto]}`),
        ),
        el('span', { class: 'banco__accion' }, accion),
      );
    });

  return el(
    'div',
    { class: 'banco__panel' },
    apartado(t('juego.banco.pedir')),
    nota(
      t('juego.banco.unionNota', {
        banco: elBancoInicial(union),
        n: Object.keys(pesos).length,
        peso: porcentaje(delMiembro * 100),
      }),
    ),
    peticiones,
    barraDeVotos(prevista),
    el(
      'p',
      { class: 'banco__resultado', role: 'status', 'data-voto': CLAVE[resultado] },
      t(`juego.banco.previsto.${CLAVE[resultado]}`),
    ),
    nota(
      t(peticion === null ? 'juego.banco.sinPeticion' : 'juego.banco.costePeticion', {
        puntos: conSigno(-config.politica.peticion.popularidad),
      }),
    ),
    apartado(t('juego.banco.miembros')),
    el(
      'ul',
      { class: 'banco__miembros' },
      ...miembros,
      el(
        'li',
        { class: 'banco__ejecutivo' },
        icono('banco'),
        el('span', { class: 'banco__miembro' }, t('juego.banco.ejecutivo')),
        el('span', { class: 'banco__peso' }, porcentaje(config.uniones[union].ejecutivo * 100)),
        el(
          'span',
          { class: 'banco__voto', 'data-voto': CLAVE[prevista.ejecutivo] },
          t(`juego.banco.votos.${CLAVE[prevista.ejecutivo]}`),
        ),
        el('span', { class: 'banco__accion' }),
      ),
    ),
  );
}

// ── La ley del banco (independiente o no) ──

function panelLey(
  partida: Partida,
  estado: EstadoPais,
  banco: BancoCentral,
  decidir: (accion: AccionBanco) => void,
): Hijo[] {
  const { reforma, reformaDesde } = politicaDe(partida);
  const quiere = !banco.independiente;
  const clave = quiere ? 'dar' : 'quitar';
  const prevision = preverReforma(estado, banco, reforma?.independiente ?? quiere);
  const espera = !reforma && reformaDesde !== null && partida.fecha < reformaDesde;
  const presentar = boton(
    t(estado.camara?.vota ? `juego.banco.ley.${clave}` : `juego.banco.ley.${clave}Decreto`),
    () => {
      sonar('presupuestoAprobado');
      decidir({ tipo: 'reformar', independiente: quiere });
    },
  );
  return [
    apartado(t('juego.banco.ley.titulo')),
    nota(
      t(`juego.banco.ley.${clave}Texto`, {
        recargo: conSigno(config.politica.reforma.recargo),
        esperada: conSigno(config.politica.reforma.esperada),
      }),
    ),
    ...(espera
      ? [nota(t('juego.banco.ley.espera', { fecha: formatearFechaLarga(reformaDesde) }))]
      : [
          prevision && estado.camara ? previsionVoto(prevision, estado.camara) : null,
          reforma
            ? el(
                'p',
                { class: 'banco__decidido', role: 'status' },
                t(estado.camara?.vota ? 'juego.banco.ley.vota' : 'juego.banco.ley.decreta', {
                  fecha: formatearFechaLarga(reforma.vota),
                }),
              )
            : el(
                'div',
                { class: 'banco__pie' },
                presentar,
                el(
                  'span',
                  {},
                  t('juego.banco.ley.fecha', {
                    fecha: formatearFechaLarga(fechaDeLaReforma(estado, partida.fecha)),
                  }),
                ),
              ),
        ]),
  ];
}

// ── Banco independiente ──

function panelIndependiente(
  partida: Partida,
  estado: EstadoPais,
  banco: BancoCentral,
  decidir: (accion: AccionBanco) => void,
): HTMLElement {
  const pais = partida.jugador.paisId;
  const politica = politicaDe(partida);
  const { presion: c, sustituir: s } = config.politica;
  const nombra = puedeNombrar(banco, partida.fecha);
  const espera = politica.sustituirDesde !== null && partida.fecha < politica.sustituirDesde;
  const situacion = situacionDe(partida, pais);
  const pide = situacion ? Math.max(0, tipoDeLaRegla(banco, situacion)) : banco.tipo;

  const presiones =
    politica.presion !== null
      ? el(
          'p',
          { class: 'banco__decidido', role: 'status' },
          t(`juego.banco.presion.hecha.${CLAVE[politica.presion]}`, {
            fecha: formatearFechaLarga(proximaReunion(partida.fecha)),
          }),
        )
      : el(
          'div',
          { class: 'banco__opciones' },
          ...([-1, 1] as const).map((sentido) => {
            const b = el(
              'button',
              {
                type: 'button',
                class: 'boton banco__opcion',
                'data-voto': CLAVE[sentido],
                disabled: sentido === -1 && banco.tipo <= config.minimo,
              },
              el('span', {}, t(`juego.banco.presion.${CLAVE[sentido]}`)),
              el(
                'small',
                {},
                t('juego.banco.presion.exito', {
                  n: parteDe(probabilidadDePresion(partida, pais, sentido)),
                }),
              ),
            );
            b.addEventListener('click', () => {
              sonar('pestana');
              decidir({ tipo: 'presionar', sentido });
            });
            return b;
          }),
        );

  const perfiles = PERFILES.map((perfil: Perfil) => {
    const elegido = nombra ? politica.sucesor === perfil : false;
    const b = el(
      'button',
      {
        type: 'button',
        class: 'banco__perfil',
        'aria-pressed': String(elegido),
        disabled: !nombra && espera,
      },
      el('strong', {}, t(`juego.banco.perfiles.${perfil}.nombre`)),
      el('span', {}, t(`juego.banco.perfiles.${perfil}.texto`)),
    );
    b.addEventListener('click', () => {
      sonar('presupuestoAprobado');
      decidir({ tipo: nombra ? 'nombrar' : 'sustituir', perfil });
    });
    return b;
  });

  return el(
    'div',
    { class: 'banco__panel' },
    apartado(t('juego.banco.presion.titulo')),
    nota(t('juego.banco.independienteNota', { tipo: textoTipo(pide) })),
    presiones,
    nota(
      t('juego.banco.presion.coste', {
        credibilidad: conSigno(-c.credibilidad * 100),
        puntos: conSigno(-c.popularidad),
      }),
    ),
    apartado(t(nombra ? 'juego.banco.nombrar.titulo' : 'juego.banco.sustituir.titulo')),
    nota(
      nombra
        ? t('juego.banco.nombrar.texto', { fecha: formatearFechaLarga(banco.gobernador.hasta) })
        : espera
          ? t('juego.banco.sustituir.espera', {
              fecha: formatearFechaLarga(politica.sustituirDesde!),
            })
          : t('juego.banco.sustituir.texto', {
              fecha: formatearFechaLarga(banco.gobernador.hasta),
              credibilidad: conSigno(-s.credibilidad * 100),
              puntos: conSigno(-s.popularidad),
            }),
    ),
    el('div', { class: 'banco__perfiles' }, ...perfiles),
    ...panelLey(partida, estado, banco, decidir),
  );
}

// ── El banco en manos del Gobierno ──

/** Lo que se está probando con los mandos (se conserva al cambiar de mes). */
interface Borrador {
  tipo: number | null;
  objetivo: number | null;
  dinero: number;
}

const MESES = 24;
const AL_ANIO = 12;

/** Lo que pasaría en dos años con un tipo (el de ahora, si no se dice). */
function preverTipos(partida: Partida, banco: BancoCentral, tipo?: number): MesPrevisto[] {
  const pais = partida.jugador.paisId;
  const { economia, presupuesto, mercado, tesoreria, popularidad } = partida.paises[pais]!;
  return simular(
    pais,
    { economia: economia!, presupuesto: presupuesto!, mercado, tesoreria },
    {
      fecha: partida.fecha,
      meses: MESES,
      dureza: durezaDe(partida.opciones.dificultad),
      popularidad,
      banco: tipo === undefined ? banco : { ...banco, tipo },
      cambio: cambioPara(partida, pais),
      banca: partida.paises[pais]!.banca,
    },
  ).meses;
}

/** En una pantalla grande, el gráfico es más ancho y no solo más grande. */
const anchoGrafico = (): number => (window.innerWidth >= 1600 ? 660 : 460);

const mesDe = (fecha: string): number =>
  (Number(fecha.slice(0, 4)) - 2010) * 12 + Number(fecha.slice(5, 7)) - 1;

/** La comparación: dentro de un año, con los tipos de ahora y con los que se prueban. */
function comparacion(sin: readonly MesPrevisto[], con: readonly MesPrevisto[] | null): HTMLElement {
  const a = sin[AL_ANIO]!;
  const b = con?.[AL_ANIO] ?? null;
  const filas: [string, (m: MesPrevisto) => string, (m: MesPrevisto) => number, boolean][] = [
    ['inflacion', (m) => porcentaje(m.inflacion * 100), (m) => m.inflacion * 100, false],
    ['paro', (m) => porcentaje(m.paro * 100), (m) => m.paro * 100, false],
    ['pib', (m) => dolares(m.pib), (m) => (m.pib / a.pib - 1) * 100, true],
    ['deuda', (m) => porcentaje(m.tipoMercado ?? 0), (m) => m.tipoMercado ?? 0, false],
  ];
  return el(
    'table',
    { class: 'banco__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, t('juego.banco.tabla.dentroDeUnAnio')),
        el('th', { scope: 'col' }, t('juego.banco.tabla.sin')),
        el('th', { scope: 'col' }, t('juego.banco.tabla.con')),
        el('th', { scope: 'col' }, t('juego.banco.tabla.cambia')),
      ),
    ),
    el(
      'tbody',
      {},
      ...filas.map(([id, texto, valor, masEsMejor]) => {
        const cambio = b ? Math.round((valor(b) - valor(a)) * 100) / 100 : 0;
        return el(
          'tr',
          { 'data-medida': id },
          el('th', { scope: 'row' }, t(`juego.banco.tabla.${id}`)),
          el('td', {}, texto(a)),
          el('td', {}, b ? texto(b) : '—'),
          el(
            'td',
            {
              'data-tono': cambio === 0 ? 'igual' : cambio > 0 === masEsMejor ? 'bien' : 'mal',
            },
            b ? (cambio === 0 ? '=' : puntosConSigno(cambio)) : '',
          ),
        );
      }),
    ),
  );
}

/** La inflación de los dos próximos años, con y sin el cambio. */
function graficoPrevision(
  sin: readonly MesPrevisto[],
  con: readonly MesPrevisto[] | null,
): HTMLElement {
  return graficoLineas({
    titulo: t('juego.banco.graficoPrevision'),
    series: [
      {
        nombre: t('juego.banco.tabla.sin'),
        puntos: sin.map((m) => [mesDe(m.fecha), m.inflacion * 100] as const),
      },
      ...(con
        ? [
            {
              nombre: t('juego.banco.tabla.con'),
              puntos: con.map((m) => [mesDe(m.fecha), m.inflacion * 100] as const),
            },
          ]
        : []),
    ],
    ancho: anchoGrafico(),
    alto: 170,
    desdeCero: false,
    formatoX: textoMes,
    marcasX: sin.filter((_, i) => i % 6 === 0).map((m) => mesDe(m.fecha)),
    formatoY: (v) => porcentaje(v),
    nombreX: t('juego.economia.mes'),
  });
}

function panelGobierno(
  partida: Partida,
  estado: EstadoPais,
  banco: BancoCentral,
  borrador: Borrador,
  medidor: MedidorTipos,
  alMover: (moviendo: boolean) => void,
  decidir: (accion: AccionBanco) => void,
): HTMLElement {
  const economia = estado.economia!;
  const politica = politicaDe(partida);
  const reunion = formatearFechaLarga(proximaReunion(partida.fecha));
  const sin = preverTipos(partida, banco);
  const recomendado = recomendadoPara(partida, banco);
  const tabla = el('div', { class: 'banco__panel' });
  const graficos = el('div', { class: 'banco__panel' });

  // El tipo de interés para la próxima reunión.
  const enMarcha = politica.tipo;
  const inicial = borrador.tipo ?? enMarcha ?? banco.tipo;
  const coste = el('p', { class: 'banco__nota', role: 'status' });
  const fijar = boton(
    t('juego.banco.fijar.boton'),
    () => {
      sonar('presupuestoAprobado');
      const valor = mando.valor;
      borrador.tipo = null;
      decidir({ tipo: 'fijar', valor });
    },
    { principal: true },
  );
  const probar = (tipo: number): void => {
    const cambia = tipo !== banco.tipo;
    const puntos = popularidadDeLosTipos(tipo - banco.tipo);
    coste.textContent = cambia
      ? t('juego.banco.fijar.coste', { puntos: conSigno(puntos), fecha: reunion })
      : t('juego.banco.fijar.sinMover');
    fijar.disabled = tipo === (enMarcha ?? banco.tipo);
    medidor.poner({ tipo: banco.tipo, prueba: cambia ? tipo : null, recomendado });
    const con = cambia ? preverTipos(partida, banco, tipo) : null;
    tabla.replaceChildren(apartado(t('juego.banco.prevision')), comparacion(sin, con));
    graficos.replaceChildren(graficoPrevision(sin, con));
  };
  const mando = crearDeslizador({
    etiqueta: t('juego.banco.fijar.mando'),
    min: 0,
    max: Math.min(config.maximo, Math.max(12, Math.ceil(banco.tipo * 1.5 + 6))),
    paso: config.paso,
    valor: inicial,
    formato: textoTipo,
    alCambiar: (valor) => {
      borrador.tipo = valor;
      alMover(true);
      probar(valor);
    },
    alSoltar: () => alMover(false),
  });
  probar(inicial);

  // El objetivo de inflación.
  const esperaObjetivo = politica.objetivoDesde !== null && partida.fecha < politica.objetivoDesde;
  const costeObjetivo = el('p', { class: 'banco__nota' });
  const ponerObjetivo = boton(t('juego.banco.objetivo.boton'), () => {
    sonar('presupuestoAprobado');
    const valor = mandoObjetivo.valor;
    borrador.objetivo = null;
    decidir({ tipo: 'objetivo', valor });
  });
  const probarObjetivo = (valor: number): void => {
    const cambia = valor !== banco.objetivo;
    ponerObjetivo.disabled = !cambia || esperaObjetivo;
    costeObjetivo.textContent = esperaObjetivo
      ? t('juego.banco.objetivo.espera', { fecha: formatearFechaLarga(politica.objetivoDesde!) })
      : cambia
        ? t(valor > banco.objetivo ? 'juego.banco.objetivo.sube' : 'juego.banco.objetivo.baja', {
            credibilidad: conSigno(-costeDelObjetivo(banco, valor) * 100),
          })
        : t('juego.banco.objetivo.texto');
  };
  const mandoObjetivo = crearDeslizador({
    etiqueta: t('juego.banco.objetivo.mando'),
    min: config.limitesObjetivo[0]!,
    max: Math.min(config.limitesObjetivo[1]!, Math.max(10, Math.ceil(banco.objetivo + 5))),
    paso: 0.5,
    valor: borrador.objetivo ?? banco.objetivo,
    formato: porcentaje,
    alCambiar: (valor) => {
      borrador.objetivo = valor;
      alMover(true);
      probarObjetivo(valor);
    },
    alSoltar: () => alMover(false),
  });
  mandoObjetivo.control.disabled = esperaObjetivo;
  probarObjetivo(mandoObjetivo.valor);

  // Crear dinero (en miles de millones de dólares, o en millones si el país es pequeño).
  const pib = pibNominal(economia);
  const posible = dineroPosible(banco, economia, partida.fecha);
  const creado = creadoEnUnAnio(banco, partida.fecha);
  const precio = el('p', { class: 'banco__nota', role: 'status' });
  const crear = boton(t('juego.banco.dinero.boton'), () => {
    const importe = (mandoDinero.valor / 100) * posible;
    borrador.dinero = 0;
    sonar('dineroNuevo');
    decidir({ tipo: 'dinero', importe });
  });
  const probarDinero = (parte: number): void => {
    const importe = (parte / 100) * posible;
    crear.disabled = importe <= 0;
    precio.textContent =
      importe > 0
        ? t('juego.banco.dinero.efecto', {
            dinero: dolares(importe),
            precios: puntosConSigno(preciosDelDinero(banco, importe / pib, partida.fecha) * 100),
            credibilidad: conSigno((-config.dinero.credibilidad * importe * 100) / pib),
          })
        : t(posible > 0 ? 'juego.banco.dinero.texto' : 'juego.banco.dinero.tope');
  };
  const mandoDinero = crearDeslizador({
    etiqueta: t('juego.banco.dinero.mando'),
    min: 0,
    max: 100,
    paso: 5,
    valor: posible > 0 ? borrador.dinero : 0,
    formato: (parte) => dolares((parte / 100) * posible),
    alCambiar: (valor) => {
      borrador.dinero = valor;
      alMover(true);
      probarDinero(valor);
    },
    alSoltar: () => alMover(false),
  });
  mandoDinero.control.disabled = posible <= 0;
  probarDinero(mandoDinero.valor);

  const anular = boton(t('juego.banco.fijar.anular'), () => {
    borrador.tipo = null;
    decidir({ tipo: 'fijar', valor: null });
  });
  return el(
    'div',
    { class: 'banco__panel' },
    par(
      [
        apartado(t('juego.banco.fijar.titulo')),
        mando.elemento,
        coste,
        el('div', { class: 'banco__pie' }, fijar, enMarcha === null ? null : anular),
        enMarcha === null
          ? null
          : el(
              'p',
              { class: 'banco__decidido', role: 'status' },
              t('juego.banco.fijar.decidido', { tipo: textoTipo(enMarcha), fecha: reunion }),
            ),
      ],
      [tabla],
    ),
    graficos,
    par(
      [
        apartado(t('juego.banco.objetivo.titulo')),
        mandoObjetivo.elemento,
        costeObjetivo,
        el('div', { class: 'banco__pie' }, ponerObjetivo),
      ],
      [
        apartado(t('juego.banco.dinero.titulo')),
        mandoDinero.elemento,
        precio,
        creado > 0 ? nota(t('juego.banco.dinero.creado', { dinero: dolares(creado * pib) })) : null,
        el('div', { class: 'banco__pie' }, crear),
      ],
    ),
    ...panelLey(partida, estado, banco, decidir),
  );
}

// ── La evolución ──

/** El tipo de interés, la inflación y el objetivo, mes a mes. */
function evolucion(banco: BancoCentral, economia: EconomiaPais, animado: boolean): HTMLElement {
  const meses = economia.meses;
  // (Una partida anterior a la v0.27.0 tiene menos meses de tipos que de inflación.)
  const primero = Math.max(0, economia.serieInflacion.length - banco.serie.length);
  const cada = Math.max(3, Math.ceil(Math.max(1, meses - primero) / 6 / 3) * 3);
  return graficoLineas({
    titulo: t('juego.banco.grafico'),
    series: [
      {
        nombre: t('juego.banco.serieTipo'),
        puntos: banco.serie.map((tipo, i) => [primero + i, tipo] as const),
      },
      {
        nombre: t('juego.banco.serieInflacion'),
        puntos: economia.serieInflacion
          .slice(primero)
          .map((n, i) => [primero + i, n * 100] as const),
      },
    ],
    referencias: [{ valor: banco.objetivo, etiqueta: t('juego.banco.serieObjetivo') }],
    ancho: anchoGrafico(),
    alto: 190,
    animado,
    formatoX: textoMes,
    marcasX: Array.from(
      { length: Math.floor((meses - primero) / cada) + 1 },
      (_, i) => primero + i * cada,
    ),
    formatoY: (v) => porcentaje(v),
    nombreX: t('juego.economia.mes'),
  });
}

/** Lo decidido sobre los tipos que aún no vale, para el lateral del despacho. */
export function pendientesDelBanco(partida: Partida): DecisionPendiente[] {
  const { peticion, presion, tipo, reforma } = politicaDe(partida);
  const mando = mandoDe(partida, partida.jugador.paisId);
  const reunion = proximaReunion(partida.fecha);
  const lista: DecisionPendiente[] = [];
  if (mando === 'union' && peticion !== null) {
    lista.push({ desde: reunion, texto: t(`juego.banco.pendientes.peticion.${CLAVE[peticion]}`) });
  }
  if (mando === 'independiente' && presion !== null) {
    lista.push({ desde: reunion, texto: t(`juego.banco.pendientes.presion.${CLAVE[presion]}`) });
  }
  if (mando === 'gobierno' && tipo !== null) {
    lista.push({
      desde: reunion,
      texto: t('juego.banco.pendientes.tipo', { tipo: textoTipo(tipo) }),
    });
  }
  if (reforma) {
    const ley = reforma.independiente ? 'bancoIndependiente' : 'bancoIntervenido';
    lista.push({ desde: reforma.vota, texto: t(`juego.banco.ley.nombres.${ley}`) });
  }
  return lista;
}

/** La pestaña entera. */
export function vistaBancoCentral({ partida, decidir }: OpcionesBanco): HTMLElement {
  const elemento = el('section', { class: 'banco', 'aria-label': t('juego.banco.titulo') });
  const borrador: Borrador = { tipo: null, objetivo: null, dinero: 0 };
  // (Se crea una vez: la aguja va del tipo de antes al nuevo.)
  const medidor = crearMedidorTipos({ tipo: 0 });
  let moviendo = false;
  let pendiente = false;
  let primera = true;

  const pintar = (): void => {
    // (Con un mando en la mano no se rehace nada: se pone al día al soltarlo.)
    if (moviendo) {
      pendiente = true;
      return;
    }
    pendiente = false;
    const pais = partida.jugador.paisId;
    const estado = partida.paises[pais];
    const id = bancoDelPais(pais, partida);
    const banco = partida.bancos?.[id];
    const mando = mandoDe(partida, pais);
    if (!estado?.economia || !estado.presupuesto || !banco || !mando) {
      elemento.replaceChildren(el('p', { class: 'economia__vacio' }, t('juego.economia.sinDatos')));
      return;
    }
    let panel: HTMLElement;
    if (mando === 'gobierno') {
      panel = panelGobierno(partida, estado, banco, borrador, medidor, mover, decidir);
    } else if (mando === 'union')
      panel = panelUnion(partida, unionDelPais(pais, partida)!, banco, decidir);
    else if (mando === 'independiente') panel = panelIndependiente(partida, estado, banco, decidir);
    else {
      panel = el(
        'div',
        { class: 'banco__panel' },
        apartado(t('juego.banco.sigue.titulo')),
        nota(t('juego.banco.sigue.texto', { pais: nombrePais(pais), banco: elBanco(id) })),
      );
    }
    elemento.replaceChildren(
      el(
        'div',
        { class: 'banco__cabecera' },
        ...(cabecera(partida, id, banco, estado.economia, medidor) as Node[]),
      ),
      panel,
      apartado(t('juego.banco.evolucion')),
      evolucion(banco, estado.economia, primera),
      nota(t('juego.banco.efectos')),
    );
    primera = false;
  };
  function mover(si: boolean): void {
    moviendo = si;
    if (!si && pendiente) pintar();
  }
  pintar();
  vistas.add({ elemento, pintar });
  return elemento;
}
