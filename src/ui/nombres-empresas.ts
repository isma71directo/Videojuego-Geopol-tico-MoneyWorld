/** Cómo se llaman las grandes empresas (Fase 54), su emblema y lo que se cuenta de ellas en las noticias. */
import { icono } from '../av/iconos';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoEmpresa, PideEmpresa } from '../sim/decidir-empresas';
import type { Empresa, OrdenEmpresa } from '../sim/empresas';
import type { EstadoPais } from '../sim/partida';
import { numeroDe } from '../sim/personas';
import { nombreRegion } from '../sim/regiones';
import { el } from './dom';
import { porCiento } from './gobierno-piezas';
import { svg } from './componentes/graficos';
import { nombrePais } from './hechos-vista';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';

const v = 'juego.empresas';
type ConNombre = Pick<Empresa, 'rama' | 'region' | 'nombre' | 'forma'>;

/** «Aceros Ibarra»; las del Estado, «Compañía Nacional del Acero» o, si es de una región, con su nombre. */
export function nombreEmpresa({ rama, region, nombre, forma }: ConNombre): string {
  if (forma >= 0) return t(`${v}.nombres.${rama}.${forma}`, { a: nombre });
  const nacional = t(`${v}.nombres.${rama}.nacional`);
  return forma === -2 && region
    ? t(`${v}.deRegion`, { nombre: nacional, region: nombreRegion(region) })
    : nacional;
}
export const nombreOrden = (orden: OrdenEmpresa | null | undefined): string =>
  t(`${v}.ordenes.${orden ?? 'nada'}`);
const enParte = (n: number): string => porCiento(Math.abs(n));

// ── Los emblemas ──

/** Los colores de fondo: todos dejan leer el dibujo blanco. */
const COLORES = [
  '#2f6fb0',
  '#a8443c',
  '#3a7d4c',
  '#7a4fa3',
  '#b0622a',
  '#2b7f86',
  '#8a6a1f',
  '#a63f73',
  '#4a5aa8',
  '#5b6b78',
] as const;
/** Las formas, en un cuadro de 48 de lado. */
const FORMAS_EMBLEMA = [
  'M24 8a16 16 0 1 0 0 32a16 16 0 1 0 0-32z',
  'M10 13q0-3 3-3h22q3 0 3 3v22q0 3-3 3H13q-3 0-3-3z',
  'M24 7l14.7 8.5v17L24 41 9.3 32.5v-17z',
  'M24 7l14 4.5v12C38 32 32 38 24 41c-8-3-14-9-14-17.5v-12z',
  'M24 6.5l17.5 17.5L24 41.5 6.5 24z',
  'M16 9.5h16l7.5 7.5v14L32 38.5H16L8.5 31V17z',
] as const;
/** El emblema de una empresa: siempre el mismo para el mismo nombre, con la parte del Estado en el anillo. */
export function emblemaDe(e: ConNombre & Pick<Empresa, 'estado'>, lado = 44): HTMLElement {
  const n = numeroDe(`${e.rama}-${e.nombre}-${e.forma}-${e.region}`) >>> 0;
  const color = COLORES[n % COLORES.length]!;
  const forma = FORMAS_EMBLEMA[(n >>> 8) % FORMAS_EMBLEMA.length]!;
  const raya = (n >>> 16) % 3;
  const parte = e.estado ?? 0;
  const vuelta = 2 * Math.PI * 22;
  const dibujo = svg(
    'svg',
    { viewBox: '0 0 48 48', width: String(lado), height: String(lado), 'aria-hidden': 'true' },
    svg('circle', { class: 'emblema__anillo', cx: '24', cy: '24', r: '22' }),
    ...(parte
      ? [
          svg('circle', {
            class: 'emblema__estado',
            cx: '24',
            cy: '24',
            r: '22',
            'stroke-dasharray': `${(vuelta * parte).toFixed(1)} ${vuelta.toFixed(1)}`,
            transform: 'rotate(-90 24 24)',
          }),
        ]
      : []),
    svg('path', { d: forma, fill: color }),
    // (Un filo claro que las distingue: por dentro, abajo o ninguno.)
    ...(raya === 1
      ? [
          svg('path', {
            d: forma,
            class: 'emblema__filo',
            transform: 'translate(24 24) scale(.86) translate(-24 -24)',
          }),
        ]
      : raya === 2
        ? [svg('path', { d: 'M17 35.5h14', class: 'emblema__filo' })]
        : []),
  );
  const emblema = el(
    'span',
    { class: 'emblema', 'data-raya': String(raya), 'data-estado': parte ? '' : undefined },
    dibujo,
    icono(ICONO_RAMA[e.rama]),
  );
  emblema.style.setProperty('--lado', `${lado}px`);
  return emblema;
}

// ── En las noticias ──

/** Lo que hace falta para el titular. */
export function datosDeEmpresas({
  empresa: h,
}: Pick<Acontecimiento, 'empresa'>): Record<string, string> {
  if (!h) return {};
  const nombre = conNombre(h) ? nombreEmpresa(h) : '';
  const [antes, ahora] = h.partes ?? [0, 0];
  const cambia = enParte(ahora - antes);
  return {
    empresa: nombre,
    parteEmpresa: cambia,
    sectorEmpresa: nombreRama(h.rama).toLocaleLowerCase('es'),
    ordenEmpresa: t(`${v}.ordenVerbo.${h.orden ?? 'nada'}`),
    loQuePide: nombre
      ? t(`${v}.verbos.${ahora < antes ? 'vende' : h.paga === false ? 'quita' : 'compra'}`, {
          n: cambia,
          empresa: nombre,
        })
      : t(`${v}.verbos.crea`, { sector: nombreRama(h.rama).toLocaleLowerCase('es') }),
    ...(h.region ? { region: nombreRegion(h.region) } : {}),
    paisDe: h.de ? nombrePais(h.de) : '',
    paisA: h.a ? nombrePais(h.a) : '',
    motivoEmpresa: h.motivo ? t(`juego.inversores.motivos.${h.motivo}`) : '',
    otraEmpresa: h.otra ? nombreEmpresa({ ...h, ...h.otra }) : '',
    ofertaEmpresa: h.oferta
      ? t(`juego.inversores.proyecto.ofertas.${h.oferta}`).toLocaleLowerCase('es')
      : '',
    respuestaEmpresa: h.respuesta ? t(`juego.inversores.noticia.${h.respuesta}`) : '',
  };
}
const conNombre = (h: HechoEmpresa): h is HechoEmpresa & ConNombre =>
  h.nombre !== undefined && h.forma !== undefined;
/** Aquí los empleos son los que se pierden. */
const PIERDEN: ReadonlySet<Acontecimiento['tipo']> = new Set([
  'empresaCierra',
  'empresaSeVa',
  'traslado',
  'fusionHecha',
  'compraDeFuera',
]);
/** Las cifras de un hecho sobre una empresa. */
export function cifrasDeEmpresas(
  h: HechoEmpresa | undefined,
  tipo: Acontecimiento['tipo'],
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeEmpresas> = [];
  if (h.tamano) cifras.push(['empresaTamano', t(`${v}.crear.tamanos.${h.tamano}`), 'neutro']);
  if (h.partes && h.partes[0] !== h.partes[1])
    cifras.push([
      'empresaParte',
      `${porCiento(h.partes[0])} → ${porCiento(h.partes[1])}`,
      'neutro',
    ]);
  if (h.venta) cifras.push(['empresaVenta', dolares(h.venta), 'bien']);
  if (h.oferta && h.oferta !== 'nada')
    cifras.push(['empresaOferta', t(`juego.inversores.proyecto.ofertas.${h.oferta}`), 'neutro']);
  if (h.invierte) cifras.push(['empresaInvierte', dolares(h.invierte), 'neutro']);
  if (h.empleos) {
    const n = enteros(Math.abs(h.empleos));
    if (PIERDEN.has(tipo)) cifras.push(['empresaPerdidos', n, 'mal']);
    else if (tipo === 'empresaRescatada' || tipo === 'empresaConComprador')
      cifras.push(['empresaSalvados', n, 'bien']);
    else if (tipo === 'proyectoLlega' || tipo === 'proyectoGanado')
      cifras.push(['empresaFuturos', n, 'bien']);
    else if (tipo === 'ordenEmpresa')
      cifras.push([
        'empresaEmpleos',
        `${h.empleos > 0 ? '+' : '−'}${n}`,
        h.empleos > 0 ? 'bien' : 'mal',
      ]);
    else cifras.push(['empresaEmpleos', n, 'neutro']);
  }
  if (h.gana)
    cifras.push([
      h.gana > 0 ? 'empresaGana' : 'empresaPierde',
      dolares(Math.abs(h.gana)),
      h.gana > 0 ? 'bien' : 'mal',
    ]);
  return cifras;
}
/** «Comprar el 51 % de Aceros Ibarra», para una operación que se va a votar. */
export function describirEmpresa(pide: PideEmpresa, estado: EstadoPais): string {
  const mayuscula = (x: string): string => x.replace(/^./, (l) => l.toLocaleUpperCase('es'));
  if (pide.hace === 'crea')
    return [
      mayuscula(t(`${v}.verbos.crea`, { sector: nombreRama(pide.rama).toLocaleLowerCase('es') })),
      ...(pide.region ? [nombreRegion(pide.region)] : []),
      t(`${v}.crear.tamanos.${pide.tamano}`),
    ].join(' · ');
  const e = estado.empresas?.lista.find((x) => x.id === pide.id);
  if (!e) return t('juego.banco.ley.nombres.empresas');
  return mayuscula(
    datosDeEmpresas({
      empresa: { ...e, orden: null, partes: [e.estado ?? 0, pide.parte], paga: pide.paga },
    }).loQuePide!,
  );
}
