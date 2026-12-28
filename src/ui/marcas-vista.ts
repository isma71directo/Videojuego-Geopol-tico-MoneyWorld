/**
 * Economía › Política comercial › Marcas: la fama de los productos del país en el mundo, en cuáles se invierte, la calidad que se
 * exige y qué hacer cuando hay un escándalo, con lo que se gana y se pierde antes de decidir.
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Bien, BienDeSector } from '../sim/bienes';
import { conComercio, type ConComercio } from '../sim/comercio';
import {
  BIENES_CON_MARCA,
  famaDe2010,
  famaDeMarca,
  losMasFamosos,
  marcaDe,
  NIVELES_MARCA,
  preverEscandalo,
  preverMarca,
  PRODUCTOS_A_LA_VEZ,
  SALIDAS_ESCANDALO,
  seInvierteEn,
  susProductos,
  type AccionMarcas,
  type Marca,
  type NivelMarca,
  type SalidaEscandalo,
} from '../sim/marcas';
import type { Partida } from '../sim/partida';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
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
import { iconoBien, nombreBien } from './nombres-bienes';
import { comoEsLaFama, loQuePasa, nombreNivelMarca } from './nombres-marcas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/marcas.css';

const v = 'juego.marcas';

export interface OpcionesMarcas extends OpcionesGobierno {
  irAProducto?: (bien: Bien) => void;
}
let mirada: {
  partida: string;
  bien?: BienDeSector | undefined;
  nivel?: NivelMarca | undefined;
  sello?: boolean | undefined;
} = { partida: '' };
/** Deja ese producto elegido (desde una noticia, la agenda o el resumen). */
export function mirarMarca(partida: Partida, bien: BienDeSector): void {
  mirada = { partida: partida.id, bien };
}

interface Contexto {
  opciones: OpcionesMarcas;
  partida: Partida;
  pais: string;
  estado: ConComercio;
  elige: (cambios: Partial<typeof mirada>) => void;
  mandar: (accion: AccionMarcas) => void;
}
export function vistaMarcas(opciones: OpcionesMarcas): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos famosos',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const contexto: Contexto = {
        ...{ opciones, partida, pais, estado },
        elige: (cambios) => {
          sonar('pestana');
          Object.assign(mirada, cambios);
          vista.actualizar();
          // (En pantallas pequeñas, lo que se puede hacer con él queda debajo de la lista.)
          if (cambios.bien)
            sitio.querySelector('[data-parte="invertir"]')?.scrollIntoView?.({ block: 'nearest' });
        },
        mandar: (accion) => {
          opciones.decidir({ tipo: 'marcas', accion });
          Object.assign(mirada, { nivel: undefined, sello: undefined });
          vista.actualizar();
        },
      };
      const productos = susProductos(partida, pais).filter((x) => x.vende > 1e6);
      const suyos = Object.keys(estado.comercio.marcas ?? {}) as BienDeSector[];
      const conEscandalo = suyos.filter((b) => marcaDe(estado, b)?.escandalo);
      const lista = [
        ...new Set([...conEscandalo, ...seInvierteEn(estado), ...productos.map((x) => x.bien)]),
      ];
      const bien = mirada.bien ?? lista[0];
      sitio.replaceChildren(
        ...conEscandalo.map((b) => elEscandalo(contexto, b)),
        losProductos(contexto, lista, bien),
        ...(bien ? [invertir(contexto, bien), conQuienCompite(contexto, bien)] : []),
      );
    },
  );
  return vista;
}
const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });
/** La fama de 0 a 100, con una raya donde estaba en 2010. */
function barraDeFama(fama: number, de2010: number): HTMLElement {
  const barra = el(
    'span',
    { class: 'famosos__barra', title: t(`${v}.de2010`, { n: Math.round(de2010) }) },
    el('i', {}),
    el('b', {}),
  );
  barra.style.setProperty('--fama', `${Math.max(2, fama)}%`);
  barra.style.setProperty('--antes', `${de2010}%`);
  return barra;
}

// ── Los productos del país ──

function losProductos(
  { partida, pais, estado, elige }: Contexto,
  lista: readonly BienDeSector[],
  elegido: BienDeSector | undefined,
): HTMLElement {
  const enVenta = new Map(susProductos(partida, pais).map((x) => [x.bien, x.vende]));
  const nivelPrecios = estado.economia.nivelPrecios;
  const gasta = estado.comercio.prestigio?.paga ?? 0;
  const invierte = seInvierteEn(estado).length;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'productos' },
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`)),
    lista.length
      ? el(
          'ul',
          { class: 'famosos__lista', 'aria-label': t(`${v}.productos`) },
          ...lista.slice(0, 10).map((bien) => {
            const m = marcaDe(estado, bien);
            const fama = famaDeMarca(partida, pais, bien);
            const de2010 = famaDe2010(partida, pais, bien);
            const b = boton('', () => elige({ bien, nivel: undefined, sello: undefined }), {
              class: 'famosos__producto',
              'aria-pressed': String(bien === elegido),
              'data-foco': `marca-${bien}`,
            });
            b.append(
              icono(iconoBien(bien)),
              el(
                'span',
                {},
                el('strong', {}, nombreBien(bien)),
                el('small', {}, queSeHace(m, (enVenta.get(bien) ?? 0) * nivelPrecios)),
              ),
              barraDeFama(fama, de2010),
              el('em', {}, String(Math.round(fama))),
              cambioDeFama(fama - de2010),
            );
            return el('li', { 'data-bien': bien }, b);
          }),
        )
      : nota(t(`${v}.sinProductos`)),
    cifras(
      cifra(t(`${v}.cifras.invierte`), `${invierte}/${PRODUCTOS_A_LA_VEZ}`),
      cifra(t(`${v}.cifras.gasta`), dolares(gasta * nivelPrecios)),
      ...elEfecto(estado),
    ),
    desplegable(
      t(`${v}.otro`),
      'marca-bien',
      BIENES_CON_MARCA.map((x): [string, string] => [x, nombreBien(x)]).sort((a, b) =>
        a[1].localeCompare(b[1], 'es'),
      ),
      elegido ?? BIENES_CON_MARCA[0]!,
      (x) => elige({ bien: x as BienDeSector, nivel: undefined, sello: undefined }),
    ),
  );
}
const cambioDeFama = (cambia: number): HTMLElement =>
  Math.abs(cambia) < 0.5
    ? el('b', {}, '')
    : el('b', { 'data-tono': tonoDe(cambia) }, conSigno(Math.round(cambia)));
function queSeHace(m: Marca | undefined, vende: number): string {
  const vendeTexto = t(`${v}.vende`, { n: dolares(vende) });
  if (m?.escandalo) return `${t(`${v}.escandalo.hay`)} · ${vendeTexto}`;
  const hace = [
    ...(m?.nivel ? [nombreNivelMarca(m.nivel)] : []),
    ...(m?.sello ? [t(`${v}.sello.corto`)] : []),
  ];
  return [vendeTexto, ...hace].join(' · ');
}
/** Lo que da hoy a las empresas lo que ha cambiado la fama. */
function elEfecto({ comercio, economia }: ConComercio): HTMLElement[] {
  const p = comercio.prestigio;
  if (!p) return [];
  const fuera = economia.pib * economia.demanda.exportaciones;
  const gana = (p.precio + (Math.exp(p.vende) - 1) * fuera) * economia.nivelPrecios;
  return [
    cifra(
      t(`${v}.cifras.gana`),
      dineroConSigno(gana),
      Math.abs(gana) < 5e5 ? undefined : tonoDe(gana),
      t(`${v}.cifras.ganaQue`),
    ),
  ];
}

// ── Invertir en uno ──

function invertir(contexto: Contexto, bien: BienDeSector): HTMLElement {
  const { opciones, partida, pais, estado, elige, mandar } = contexto;
  const m = marcaDe(estado, bien);
  const antes: NivelMarca = m?.nivel ?? 0;
  const conSello = !!m?.sello;
  const nivel = mirada.nivel ?? antes;
  const sello = mirada.sello ?? conSello;
  const p = preverMarca(partida, pais, bien, nivel, sello);
  const f = `${v}.cifras`;
  const igual = nivel === antes && sello === conSello;
  const acciones = el('div', { class: 'gob__acciones' });
  if (!igual) {
    acciones.append(
      boton(
        t(`${v}.aplicar.${nivel ? 'invertir' : antes ? 'dejar' : sello ? 'exigir' : 'quitar'}`),
        () => {
          sonar(nivel > antes || (sello && !conSello) ? 'firmaAcuerdo' : 'boton');
          mandar({ bien, nivel, sello });
        },
        { 'data-foco': 'marca-aplicar', ...(p.no ? { disabled: '' } : {}) },
      ),
    );
  }
  if (opciones.irAProducto) {
    acciones.append(
      boton(t(`${v}.verProducto`), () => opciones.irAProducto!(bien), {
        class: 'boton boton--pequeno',
        'data-foco': 'marca-producto',
      }),
    );
  }
  return el(
    'section',
    { class: 'banco__panel famosos__invertir', 'data-parte': 'invertir' },
    titulo(nombreBien(bien)),
    el(
      'p',
      { class: 'famosos__fama' },
      el('strong', {}, String(Math.round(p.fama))),
      barraDeFama(p.fama, p.de2010),
      el('span', {}, comoEsLaFama(p.fama)),
    ),
    m?.gana
      ? nota(
          t(`${v}.ganaDe`, {
            pais: nombrePais(m.gana.a),
            n: porCiento(m.gana.cuanto),
            fecha: formatearFechaLarga(m.gana.hasta),
          }),
        )
      : null,
    m?.cae
      ? nota(t(`${v}.cae`, { n: porCiento(m.cae.cuanto), fecha: formatearFechaLarga(m.cae.hasta) }))
      : null,
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.nivel`) },
      el('span', {}, t(`${v}.nivel`)),
      ...NIVELES_MARCA.map((x) => {
        const suyo = preverMarca(partida, pais, bien, x, sello);
        const b = boton('', () => elige({ nivel: x }), {
          class: 'industria__candidato',
          'aria-pressed': String(x === nivel),
          'data-foco': `marca-nivel-${x}`,
        });
        b.append(
          el('span', {}, nombreNivelMarca(x)),
          el('small', {}, x ? t(`${v}.alAnio`, { n: dolares(suyo.cuesta) }) : t(`${v}.gratis`)),
        );
        return b;
      }),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.sello.nombre`) },
      el('span', { title: t(`${v}.sello.que`) }, t(`${v}.sello.nombre`)),
      ...[false, true].map((x) =>
        boton(t(`${v}.sello.${x ? 'si' : 'no'}`), () => elige({ sello: x }), {
          class: 'industria__candidato',
          'aria-pressed': String(x === sello),
          'data-foco': `marca-sello-${x ? 'si' : 'no'}`,
        }),
      ),
    ),
    nota(t(`${v}.sello.que`)),
    p.no
      ? nota(t(`${v}.no.${p.no}`, { n: PRODUCTOS_A_LA_VEZ }))
      : el(
          'div',
          { class: 'industria__previsto', 'aria-live': 'polite' },
          cifras(
            cifra(
              t(`${f}.llega`),
              t(`${f}.llegaEn`, { n: p.llega, anios: p.anios }),
              Math.abs(p.llega - p.fama) < 1 ? undefined : tonoDe(p.llega - p.fama),
            ),
            cifra(
              t(`${f}.precio`),
              dineroConSigno(p.precio),
              Math.abs(p.precio) < 5e5 ? undefined : tonoDe(p.precio),
              t(`${f}.precioQue`),
            ),
            cifra(
              t(`${f}.ventas`),
              dineroConSigno(p.ventas),
              Math.abs(p.ventas) < 5e5 ? undefined : tonoDe(p.ventas),
            ),
            cifra(t(`${f}.cuesta`), dolares(p.cuesta), p.cuesta ? 'mal' : undefined),
            cifra(t(`${f}.riesgo`), porCiento(p.riesgo), undefined, t(`${f}.riesgoQue`)),
          ),
        ),
    acciones,
  );
}

// ── Un escándalo ──

function elEscandalo(contexto: Contexto, bien: BienDeSector): HTMLElement {
  const { partida, pais, estado, mandar } = contexto;
  const { que, hasta } = marcaDe(estado, bien)!.escandalo!;
  const e = `${v}.escandalo`;
  const una = (salida: SalidaEscandalo): HTMLElement => {
    const p = preverEscandalo(partida, pais, bien, salida)!;
    const lineas = [
      p.cuesta ? t(`${e}.cuesta`, { n: dolares(p.cuesta) }) : t(`${e}.noCuesta`),
      p.cree === undefined
        ? t(`${e}.pierde`, { n: Math.round(p.fama), ventas: porCiento(p.cae) })
        : t(`${e}.cree`, {
            n: porCiento(p.cree),
            bien: Math.round(p.fama),
            mal: Math.round(p.siNo!),
          }),
    ];
    const b = boton(
      '',
      () => {
        sonar(salida === 'negar' ? 'desacuerdo' : 'firmaAcuerdo');
        mandar({ bien, salida });
      },
      {
        class: 'famosos__salida',
        'data-foco': `escandalo-${salida}`,
        ...(p.no ? { disabled: '' } : {}),
      },
    );
    b.append(
      el('strong', {}, t(`${e}.${salida}`)),
      ...lineas.map((x) => el('small', {}, x)),
      ...(p.no ? [el('small', { 'data-tono': 'mal' }, t(`${v}.no.${p.no}`))] : []),
    );
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel famosos__escandalo', 'data-parte': 'escandalo' },
    titulo(t(`${e}.titulo`, { bien: nombreBien(bien) })),
    nota(`${loQuePasa(que)} ${t(`${e}.hasta`, { fecha: formatearFechaLarga(hasta) })}`),
    el('div', { class: 'famosos__salidas' }, ...SALIDAS_ESCANDALO.map(una)),
  );
}

// ── Con quién compite ──

function conQuienCompite({ partida, pais }: Contexto, bien: BienDeSector): HTMLElement {
  const todos = losMasFamosos(partida, bien);
  if (!todos.some((x) => x.pais === pais)) {
    todos.push({ pais, fama: famaDeMarca(partida, pais, bien) });
    todos.sort((a, b) => b.fama - a.fama);
  }
  const lista = todos.slice(0, 10);
  const suyo = todos.find((x) => x.pais === pais)!;
  if (!lista.includes(suyo)) lista.push(suyo);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'rivales' },
    titulo(t(`${v}.rivales`)),
    el(
      'ul',
      { class: 'famosos__rivales' },
      ...lista.map((x) =>
        el(
          'li',
          { 'data-pais': x.pais, ...(x.pais === pais ? { 'data-propio': '' } : {}) },
          bandera(x.pais),
          el('span', {}, nombrePais(x.pais)),
          barraDeFama(x.fama, famaDe2010(partida, x.pais, bien)),
          el('strong', {}, String(Math.round(x.fama))),
        ),
      ),
    ),
  );
}
