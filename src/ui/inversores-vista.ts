/**
 * Economía › Sectores y empresas › Inversión de fuera (Fase 55): lo que atrae o aleja a las empresas, comparado con otro país;
 * la que busca dónde abrir y lo que se le puede ofrecer; la fusión o la compra que necesita permiso; la campaña para traer
 * empresas; los sectores cerrados a los de fuera y las que ya están en el país.
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFechaLarga, formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import {
  atractivoDe,
  dineroQueLlega,
  FACTORES_ATRACTIVO,
  ordenDelMundo,
  puntosDelAtractivo,
  type FactorAtractivo,
} from '../sim/atractivo';
import {
  conTodo,
  empleosDelProyecto,
  lasDeLaOperacion,
  preverCampana,
  preverCierre,
  preverOfertas,
  preverOperacion,
  repartoDePaises,
  type AccionInversores,
  type ConTodo,
  type PrevisionOferta,
  type PrevisionOperacion,
} from '../sim/decidir-inversores';
import { cuentasDe, cuentasDeEmpresa, RAMAS_CON_EMPRESA, type CuentasPais } from '../sim/empresas';
import { mejorRegion } from '../sim/industria';
import { zonasDe } from '../sim/infraestructuras';
import { esDeFuera, esDelicado } from '../sim/inversores';
import type { Partida } from '../sim/partida';
import { encajeDe, type Rama } from '../sim/ramas';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  cifra,
  cifras,
  desplegable,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { emblemaDe, nombreEmpresa } from './nombres-empresas';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';
import { nombreZona } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/sectores.css';
import './estilos/industria.css';
import './estilos/empresas.css';
import './estilos/inversores.css';

const v = 'juego.inversores';

export interface OpcionesInversores extends OpcionesPanorama {
  /** Abrir la ficha de una empresa del país. */
  verEmpresa?: (id: string) => void;
}
interface Mirada {
  partida: string;
  /** Con qué país se compara, la campaña y el sector que se piensan. */
  otro?: string;
  campana?: { rama?: Rama; region?: string };
  cierra?: Rama;
}
let mirada: Mirada = { partida: '' };

interface Contexto {
  opciones: OpcionesInversores;
  partida: Partida;
  pais: string;
  estado: ConTodo;
  cuentas: CuentasPais;
  repintar: () => void;
  mandar: (accion: AccionInversores) => void;
}

export function vistaInversores(opciones: OpcionesInversores): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = conTodo(partida, pais);
      if (!estado) {
        sitio.replaceChildren(nota(t(`${v}.sinDatos`)));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const contexto: Contexto = {
        opciones,
        partida,
        pais,
        estado,
        cuentas: cuentasDe(estado, pais),
        repintar,
        mandar: (accion) => {
          opciones.decidir({ tipo: 'inversores', accion });
          repintar();
        },
      };
      sitio.replaceChildren(
        lasCifras(contexto),
        ...elProyecto(contexto),
        ...laOperacion(contexto),
        loQueAtrae(contexto),
        laCampana(contexto),
        lasDeFuera(contexto),
        losCerrados(contexto),
      );
    },
  );
  return vista;
}
const redondo = (n: number): string => String(Math.round(n));
const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });

// ── En conjunto ──

function lasCifras({ partida, pais, estado, cuentas }: Contexto): HTMLElement {
  const { atractivo, base } = estado.inversores;
  const orden = ordenDelMundo(partida);
  const cambia = Math.round(atractivo) - Math.round(base);
  const empleos = estado.empresas.lista
    .filter(esDeFuera)
    .reduce((n, e) => n + cuentasDeEmpresa(estado, e, cuentas).empleos, 0);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.cifras.atractivo`), t(`${v}.cifras.de100`, { n: redondo(atractivo) })),
    cifra(
      t(`${v}.cifras.puesto`),
      t(`${v}.cifras.puestoDe`, {
        n: orden.findIndex(([id]) => id === pais) + 1,
        total: orden.length,
      }),
    ),
    ...(cambia ? [cifra(t(`${v}.cifras.desde`), conSigno(cambia), tonoDe(cambia))] : []),
    cifra(
      t(`${v}.cifras.llega`),
      dolares(dineroQueLlega(estado, atractivo) * estado.economia.nivelPrecios),
    ),
    ...(empleos ? [cifra(t(`${v}.cifras.empleos`), enteros(empleos))] : []),
  );
}

// ── Lo que atrae, comparado con otro país ──

/** Los países con los que se compara: los que más producen. */
const losGrandes = (partida: Partida, pais: string): string[] =>
  Object.entries(partida.paises)
    .filter(([id, e]) => id !== pais && e.inversores && e.economia)
    .sort((a, b) => b[1].economia!.pib - a[1].economia!.pib)
    .slice(0, 40)
    .map(([id]) => id);
function loQueAtrae(contexto: Contexto): HTMLElement {
  const { partida, pais, estado, repintar } = contexto;
  const grandes = losGrandes(partida, pais);
  const rival = estado.inversores.proyecto?.rivales[0]?.[0];
  const otro = mirada.otro ?? rival ?? grandes[0]!;
  const suyo = conTodo(partida, otro);
  const puntos = puntosDelAtractivo(estado);
  const ajenos = suyo ? puntosDelAtractivo(suyo) : null;
  const maximo = Math.max(
    8,
    ...FACTORES_ATRACTIVO.flatMap((f) => [Math.abs(puntos[f]), Math.abs(ajenos?.[f] ?? 0)]),
  );
  const mejores = ajenos
    ? FACTORES_ATRACTIVO.filter((f) => ajenos[f] - puntos[f] >= 1)
        .sort((a, b) => ajenos[b] - puntos[b] - (ajenos[a] - puntos[a]))
        .slice(0, 3)
    : [];
  const barra = (n: number, clase: string): HTMLElement => {
    const b = el(
      'span',
      { class: `empresas__barra ${clase}`, 'data-tono': n < 0 ? 'mal' : 'bien' },
      el('i', {}),
    );
    b.style.setProperty('--n', String(Math.min(1, Math.abs(n) / maximo)));
    return b;
  };
  const fila = (f: FactorAtractivo): HTMLElement =>
    el(
      'tr',
      { 'data-factor': f, title: t(`${v}.factorAyuda.${f}`) },
      el('th', { scope: 'row' }, t(`${v}.factores.${f}`)),
      el('td', { class: 'inversores__barras' }, barra(puntos[f], 'inversores__suya')),
      el('td', { 'data-tono': tonoDe(Math.round(puntos[f])) }, conSigno(Math.round(puntos[f]))),
      ...(ajenos
        ? [
            el('td', { class: 'inversores__barras' }, barra(ajenos[f], 'inversores__ajena')),
            el(
              'td',
              { 'data-tono': tonoDe(Math.round(ajenos[f])) },
              conSigno(Math.round(ajenos[f])),
            ),
          ]
        : []),
    );
  const cabeza = (id: string, nombre: string, n: number): HTMLElement =>
    el(
      'th',
      { scope: 'colgroup', colspan: '2' },
      bandera(id),
      ' ',
      t(`${v}.atrae.suyo`, { pais: nombre, n: redondo(n) }),
    );
  const serie = estado.inversores.serie ?? [];
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'atrae' },
    titulo(t(`${v}.atrae.titulo`)),
    nota(t(`${v}.atrae.nota`)),
    desplegable(
      t(`${v}.atrae.comparar`),
      'comparar',
      [...new Set([otro, ...grandes])]
        .map((id): [string, string] => [id, nombrePais(id)])
        .sort((a, b) => a[1].localeCompare(b[1], 'es')),
      otro,
      (id) => {
        mirada.otro = id;
        repintar();
      },
    ),
    el(
      'table',
      { class: 'inversores__tabla' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('td', {}, ''),
          cabeza(pais, nombrePais(pais), estado.inversores.atractivo),
          ...(suyo
            ? [cabeza(otro, nombrePais(otro), suyo.inversores.atractivo ?? atractivoDe(suyo))]
            : []),
        ),
      ),
      el(
        'tbody',
        {},
        ...FACTORES_ATRACTIVO.filter((f) => f !== 'trato' || puntos.trato || ajenos?.trato).map(
          fila,
        ),
      ),
    ),
    ...(suyo
      ? [
          nota(
            mejores.length
              ? t(`${v}.atrae.mejor`, {
                  pais: nombrePais(otro),
                  cosas: mejores
                    .map((f) => t(`${v}.factores.${f}`).toLocaleLowerCase('es'))
                    .join(', '),
                })
              : t(`${v}.atrae.igual`, { pais: nombrePais(otro) }),
          ),
        ]
      : []),
    ...(serie.length >= 4
      ? [el('h5', {}, t(`${v}.atrae.serie`)), elGrafico(serie, partida.fecha)]
      : []),
  );
}

/** Un punto por trimestre desde 2010. */
function elGrafico(serie: readonly number[], hoy: string): HTMLElement {
  const fin = Number(hoy.slice(0, 4)) + Math.floor((Number(hoy.slice(5, 7)) - 1) / 3) / 4;
  const puntos = serie.map((n, i): [number, number] => [fin - (serie.length - 1 - i) / 4, n]);
  const cada = serie.length > 32 ? 2 : 1;
  return graficoLineas({
    titulo: t(`${v}.atrae.serie`),
    alto: 130,
    series: [{ nombre: t(`${v}.atrae.serieNombre`), puntos }],
    marcasX: puntos.map(([x]) => x).filter((x) => x % cada === 0),
    formatoX: (x) => String(Math.floor(x + 0.001)),
    formatoY: redondo,
    desdeCero: false,
    etiquetas: false,
  });
}

// ── Una empresa que busca dónde abrir ──

function elProyecto(contexto: Contexto): HTMLElement[] {
  const { partida, pais, estado, mandar } = contexto;
  const p = estado.inversores.proyecto;
  if (!p) return [];
  const oferta = p.oferta ?? 'nada';
  const reparto = repartoDePaises(pais, estado, oferta);
  return [
    el(
      'section',
      { class: 'banco__panel inversores__proyecto', 'data-parte': 'proyecto' },
      el(
        'div',
        { class: 'empresas__cabeza' },
        emblemaDe(p, 56),
        el(
          'div',
          {},
          titulo(t(`${v}.proyecto.titulo`)),
          el(
            'p',
            { class: 'inversores__quien' },
            bandera(p.de),
            ' ',
            el(
              'strong',
              {},
              t(`${v}.proyecto.quien`, { empresa: nombreEmpresa(p), pais: nombrePais(p.de) }),
            ),
            ' · ',
            p.region
              ? t(`${v}.proyecto.que`, {
                  sector: nombreRama(p.rama),
                  region: nombreZona(p.region, partida),
                })
              : nombreRama(p.rama),
          ),
        ),
      ),
      nota(
        (p.buscada ? `${t(`${v}.proyecto.buscada`)} ` : '') +
          t(`${v}.proyecto.texto`, { fecha: formatearFechaLarga(p.hasta) }),
      ),
      cifras(
        cifra(
          t(`${v}.proyecto.invierte`),
          dolares(p.invierte * estado.economia.nivelPrecios),
          'bien',
        ),
        cifra(t(`${v}.proyecto.empleos`), enteros(empleosDelProyecto(pais, estado, p)), 'bien'),
        cifra(t(`${v}.proyecto.valora`), t(`${v}.proyecto.ofertas.${p.importa}`)),
        cifra(t(`${v}.proyecto.decide`), formatearFechaLarga(p.hasta)),
      ),
      el('h5', {}, t(`${v}.proyecto.probabilidad`)),
      el(
        'ul',
        { class: 'inversores__reparto', 'aria-live': 'polite' },
        ...reparto.map(([id, n], i) => {
          const barra = el('span', { class: 'inversores__parte' }, el('i', {}));
          barra.style.setProperty('--n', String(n));
          return el(
            'li',
            { 'data-pais': id, 'data-propio': i ? undefined : '' },
            bandera(id),
            el('span', {}, nombrePais(id)),
            barra,
            el('strong', {}, porCiento(n)),
          );
        }),
      ),
      el(
        'ul',
        { class: 'empresas__salidas' },
        ...preverOfertas(pais, estado).map((o) =>
          unaOferta(contexto, o, oferta, o.oferta === p.importa),
        ),
      ),
      nota(t(`${v}.proyecto.soloSiViene`)),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${v}.proyecto.rechazar`),
          () => {
            sonar('firmaRechazada');
            mandar({ oferta: 'rechazar' });
          },
          { 'data-foco': 'proyecto-rechazar', title: t(`${v}.proyecto.rechazarNota`) },
        ),
      ),
    ),
  ];
}
const ICONO_OFERTA = {
  nada: 'reloj-arena',
  suelo: 'lugar',
  impuestos: 'impuestos',
  dinero: 'billete',
} as const;
function unaOferta(
  { estado, mandar }: Contexto,
  o: PrevisionOferta,
  actual: PrevisionOferta['oferta'],
  prefiere: boolean,
): HTMLElement {
  const es = o.oferta === actual && !!estado.inversores.proyecto?.oferta;
  return el(
    'li',
    { 'data-oferta': o.oferta, 'data-elegida': es ? '' : undefined },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(ICONO_OFERTA[o.oferta]),
      el('strong', {}, t(`${v}.proyecto.ofertas.${o.oferta}`)),
    ),
    nota(
      t(`${v}.proyecto.explica.${o.oferta}`, { n: o.anios }) +
        (prefiere ? ` ${t(`${v}.proyecto.prefiere`)}.` : ''),
    ),
    cifras(
      cifra(t(`${v}.proyecto.gana`), porCiento(o.gana)),
      o.alAnio
        ? cifra(t(`${v}.proyecto.alAnio`), dolares(o.alAnio), 'mal')
        : cifra(
            t(`${v}.proyecto.cuesta`),
            o.coste ? dolares(o.coste) : t(`${v}.proyecto.gratis`),
            o.coste ? 'mal' : undefined,
          ),
      ...(o.popularidad
        ? [cifra(t(`${v}.proyecto.popularidad`), conSigno(o.popularidad), 'mal')]
        : []),
    ),
    es
      ? el('span', { class: 'inversores__elegida' }, icono('hecho'), t(`${v}.proyecto.ofrecido`))
      : boton(
          t(`${v}.proyecto.${o.oferta === 'nada' ? 'ofertas.nada' : 'ofrecer'}`),
          () => {
            sonar('firmaAcuerdo');
            mandar({ oferta: o.oferta });
          },
          { 'data-foco': `oferta-${o.oferta}` },
        ),
  );
}

// ── Una fusión o una compra ──

function laOperacion(contexto: Contexto): HTMLElement[] {
  const { pais, estado } = contexto;
  const o = estado.inversores.operacion;
  const las = o && lasDeLaOperacion(estado, o);
  if (!o || !las) return [];
  const { vendida, compra } = las;
  const principal = compra ?? vendida;
  const otra = compra
    ? vendida
    : { rama: vendida.rama, region: '', nombre: o.nombre ?? '', forma: o.forma ?? 0 };
  return [
    el(
      'section',
      { class: 'banco__panel inversores__operacion', 'data-parte': 'operacion' },
      el(
        'div',
        { class: 'empresas__cabeza' },
        el(
          'span',
          { class: 'inversores__dos', 'data-clase': o.clase },
          emblemaDe(compra ? principal : otra, 48),
          icono('fusion'),
          emblemaDe(compra ? otra : principal, 48),
        ),
        el(
          'div',
          {},
          titulo(t(`${v}.operacion.${o.clase}`)),
          el(
            'p',
            { class: 'inversores__quien' },
            ...(o.de ? [bandera(o.de), ' '] : []),
            el(
              'strong',
              {},
              t(`${v}.operacion.${compra ? 'quienFusion' : 'quienFuera'}`, {
                empresa: nombreEmpresa(principal),
                otra: nombreEmpresa(otra),
                pais: o.de ? nombrePais(o.de) : '',
              }),
            ),
            ' · ',
            nombreRama(vendida.rama),
          ),
        ),
      ),
      nota(t(`${v}.operacion.${compra ? 'textoFusion' : 'textoFuera'}`)),
      ...(!compra && esDelicado(vendida.rama) ? [nota(t(`${v}.operacion.delicado`))] : []),
      el(
        'ul',
        { class: 'empresas__salidas' },
        ...preverOperacion(pais, estado).map((p) => unaRespuesta(contexto, p)),
      ),
      nota(t(`${v}.operacion.plazo`, { fecha: formatearFechaLarga(o.hasta) })),
    ),
  ];
}
const ICONO_RESPUESTA = {
  autorizar: 'apreton',
  condiciones: 'contrato',
  bloquear: 'barrera',
} as const;
function unaRespuesta({ mandar }: Contexto, p: PrevisionOperacion): HTMLElement {
  const { respuesta: r } = p;
  const o = `${v}.operacion`;
  return el(
    'li',
    { 'data-respuesta': r },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(ICONO_RESPUESTA[r]),
      el('strong', {}, t(`${o}.respuestas.${r}`)),
    ),
    nota(t(`${o}.explica.${r}`)),
    cifras(
      cifra(
        t(`${o}.empleos`),
        p.empleos ? `−${enteros(-p.empleos)}` : t(`${o}.igual`),
        tonoDe(p.empleos),
      ),
      ...(p.precios ? [cifra(t(`${o}.precios`), `+${porCiento(p.precios)}`, 'mal')] : []),
      cifra(t(`${o}.gana`), conSigno(100 * p.margen), tonoDe(p.margen)),
      cifra(t(`${o}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
      cifra(t(`${o}.confianza`), conSigno(p.confianza), tonoDe(p.confianza)),
      ...(p.renuncia ? [cifra(t(`${o}.renuncia`), porCiento(p.renuncia))] : []),
    ),
    boton(
      t(`${o}.respuestas.${r}`),
      () => {
        sonar(r === 'bloquear' ? 'firmaRechazada' : 'firmaAcuerdo');
        mandar({ operacion: r });
      },
      {
        class: r === 'bloquear' ? 'boton boton--peligro' : 'boton',
        'data-foco': `operacion-${r}`,
      },
    ),
  );
}

// ── Salir a buscarlas ──

function laCampana(contexto: Contexto): HTMLElement {
  const { partida, pais, estado, repintar, mandar } = contexto;
  const { campana, proyecto } = estado.inversores;
  const c = `${v}.campana`;
  const parte = (...hijos: HTMLElement[]): HTMLElement =>
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'campana' },
      titulo(t(`${c}.titulo`)),
      ...(proyecto ? [] : [nota(t(`${c}.esperando`))]),
      ...hijos,
    );
  if (campana) {
    const lleva =
      (Date.parse(partida.fecha) - Date.parse(campana.desde)) /
      (Date.parse(campana.hasta) - Date.parse(campana.desde));
    const barra = el('div', { class: 'industria__progreso' }, el('i', {}));
    barra.style.setProperty('--avance', String(Math.min(1, Math.max(0, lleva))));
    return parte(
      el(
        'p',
        { class: 'inversores__marcha' },
        icono(ICONO_RAMA[campana.rama]),
        t(`${c}.enMarcha`, {
          sector: nombreRama(campana.rama),
          fecha: formatearMes(campana.hasta),
        }),
      ),
      barra,
      nota(t(`${c}.hanVenido`, { n: campana.llegan ?? 0 })),
    );
  }
  const abiertos = RAMAS_CON_EMPRESA.filter((r) => !estado.inversores.protege?.[r]);
  const buenos = [...abiertos]
    .map((r) => [r, preverCampana(pais, estado, { rama: r }, partida.fecha).llega] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([r]) => r);
  const rama = mirada.campana?.rama ?? buenos[0] ?? RAMAS_CON_EMPRESA[0]!;
  const zonas = zonasDe(estado);
  const region = mirada.campana?.region ?? mejorRegion(estado, 'crea', rama);
  const p = preverCampana(pais, estado, { rama }, partida.fecha);
  const poner = (cambio: { rama: Rama; region?: string }): void => {
    mirada.campana = cambio;
    repintar();
  };
  return parte(
    nota(t(`${c}.texto`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group' },
      el('span', {}, t(`${c}.mejores`)),
      ...buenos.map((r) => {
        const b = boton(
          '',
          () => {
            sonar('pestana');
            poner({ rama: r });
          },
          {
            class: 'industria__candidato',
            'aria-pressed': String(r === rama),
            'data-foco': `campana-${r}`,
          },
        );
        b.append(icono(ICONO_RAMA[r]), el('span', {}, nombreRama(r)));
        return b;
      }),
    ),
    desplegable(t(`${c}.sector`), 'campana-sector', porNombre(abiertos), rama, (r) =>
      poner({ rama: r as Rama }),
    ),
    ...(zonas.length > 1
      ? [
          desplegable(
            t(`${c}.region`),
            'campana-region',
            zonas
              .map((z): [string, string] => [z, nombreZona(z, partida)])
              .sort((a, b) => a[1].localeCompare(b[1], 'es')),
            region,
            (z) => poner({ rama, region: z }),
          ),
        ]
      : []),
    cifras(
      cifra(t(`${c}.cuesta`), dolares(p.coste), 'mal'),
      cifra(t(`${c}.dura`), t(`${c}.meses`, { n: p.meses })),
      cifra(t(`${c}.llega`), porCiento(p.llega)),
      cifra(t(`${c}.encaje`), t(`${v}.cifras.de100`, { n: redondo(100 * p.encaje) })),
    ),
    p.no
      ? nota(t(`${c}.no.${p.no}`, { fecha: p.desde ? formatearFechaLarga(p.desde) : '' }))
      : boton(
          t(`${c}.hacer`),
          () => {
            sonar('presupuestoAprobado');
            mandar({ campana: { rama, region } });
          },
          { 'data-foco': 'campana-hacer' },
        ),
  );
}
const porNombre = (ramas: readonly Rama[]): [string, string][] =>
  ramas
    .map((r): [string, string] => [r, nombreRama(r)])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'));

// ── Las que ya están ──

function lasDeFuera({ opciones, partida, estado, cuentas }: Contexto): HTMLElement {
  const { lista, obras = [] } = estado.empresas;
  const { nivelPrecios } = estado.economia;
  const con = lista
    .filter(esDeFuera)
    .map((e) => [e, cuentasDeEmpresa(estado, e, cuentas).empleos] as const)
    .sort((a, b) => b[1] - a[1]);
  const vienen = obras.filter((o) => o.deFuera);
  const d = `${v}.deFuera`;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'deFuera' },
    titulo(t(`${d}.titulo`), con.length || undefined),
    ...(con.length || vienen.length ? [] : [nota(t(`${d}.ninguna`))]),
    el(
      'ul',
      { class: 'inversores__lista' },
      ...con.map(([e, empleos]) =>
        el(
          'li',
          { 'data-empresa': e.id },
          emblemaDe(e, 36),
          el(
            'span',
            { class: 'empresas__quien' },
            el('strong', {}, nombreEmpresa(e)),
            el(
              'small',
              {},
              bandera(e.de!),
              ` ${t(`${d}.de`, { pais: nombrePais(e.de!) })} · ${t(`${d}.empleos`, { n: enteros(empleos) })}`,
            ),
            ...(e.trato
              ? [
                  el(
                    'small',
                    {},
                    t(`${d}.trato`, {
                      fecha: formatearMes(e.trato.hasta),
                      n: dolares(e.trato.anual * nivelPrecios),
                    }),
                  ),
                ]
              : []),
          ),
          opciones.verEmpresa
            ? boton(t(`${d}.verla`), () => opciones.verEmpresa!(e.id), {
                'data-foco': `verla-${e.id}`,
              })
            : null,
        ),
      ),
      ...vienen.map((o) => {
        const lleva =
          (Date.parse(partida.fecha) - Date.parse(o.desde)) /
          (Date.parse(o.hasta) - Date.parse(o.desde));
        const barra = el('div', { class: 'industria__progreso' }, el('i', {}));
        barra.style.setProperty('--avance', String(Math.min(1, Math.max(0, lleva))));
        const e = { ...o, ...o.deFuera! };
        return el(
          'li',
          { 'data-obra': o.id },
          emblemaDe(e, 36),
          el(
            'span',
            { class: 'empresas__quien' },
            el('strong', {}, nombreEmpresa(e)),
            el(
              'small',
              {},
              bandera(e.de),
              ` ${t(`${d}.de`, { pais: nombrePais(e.de) })} · ${t(`${d}.obra`, { fecha: formatearMes(o.hasta) })}`,
            ),
            barra,
          ),
        );
      }),
    ),
  );
}

// ── Los sectores cerrados ──

function losCerrados({ partida, pais, estado, repintar, mandar }: Contexto): HTMLElement {
  const { protege = {} } = estado.inversores;
  const cerrados = Object.entries(protege) as [Rama, string][];
  const abiertos = RAMAS_CON_EMPRESA.filter((r) => !protege[r]);
  const rama = mirada.cierra && !protege[mirada.cierra] ? mirada.cierra : 'defensa';
  const cual = abiertos.includes(rama as Rama) ? (rama as Rama) : abiertos[0];
  const c = `${v}.cierre`;
  const p = cual && preverCierre(estado, cual, true, partida.fecha);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'cierre' },
    titulo(t(`${c}.titulo`), cerrados.length || undefined),
    nota(t(`${c}.texto`)),
    ...(cerrados.length
      ? [
          el(
            'ul',
            { class: 'inversores__lista' },
            ...cerrados.map(([r, desde]) => {
              const abre = preverCierre(estado, r, false, partida.fecha);
              return el(
                'li',
                { 'data-rama': r },
                icono(ICONO_RAMA[r]),
                el(
                  'span',
                  { class: 'empresas__quien' },
                  el('strong', {}, nombreRama(r)),
                  el('small', {}, t(`${c}.desde`, { fecha: formatearMes(desde) })),
                  ...(abre.desde
                    ? [
                        el(
                          'small',
                          {},
                          t(`${c}.pronto`, { fecha: formatearFechaLarga(abre.desde) }),
                        ),
                      ]
                    : []),
                ),
                abre.desde
                  ? null
                  : boton(
                      t(`${c}.abrir`),
                      () => {
                        sonar('pestana');
                        mandar({ protege: { rama: r, cierra: false } });
                      },
                      { 'data-foco': `abrir-${r}` },
                    ),
              );
            }),
          ),
        ]
      : [nota(t(`${c}.ninguno`))]),
    ...(cual && p
      ? [
          desplegable(t(`${c}.elegir`), 'cierre-sector', porNombre(abiertos), cual, (r) => {
            mirada.cierra = r as Rama;
            repintar();
          }),
          ...(esDelicado(cual) ? [nota(t(`${c}.delicado`))] : []),
          cifras(
            cifra(t(`${c}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            cifra(t(`${c}.confianza`), conSigno(p.confianza), tonoDe(p.confianza)),
            cifra(
              t(`${c}.atractivo`),
              t(`${c}.puntos`, { n: conSigno(p.atractivo) }),
              tonoDe(p.atractivo),
            ),
            cifra(
              t(`${v}.campana.encaje`),
              t(`${v}.cifras.de100`, { n: redondo(100 * encajeDe(pais, estado, cual).nota) }),
            ),
          ),
          p.desde
            ? nota(t(`${c}.pronto`, { fecha: formatearFechaLarga(p.desde) }))
            : boton(
                t(`${c}.cerrar`),
                () => {
                  sonar('presupuestoAprobado');
                  mandar({ protege: { rama: cual, cierra: true } });
                },
                { 'data-foco': 'cierre-hacer' },
              ),
        ]
      : []),
  );
}
