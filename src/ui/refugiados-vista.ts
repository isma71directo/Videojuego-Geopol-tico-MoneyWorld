/**
 * Llegan muchos refugiados (tarea f35-t4): de dónde vienen y por qué, lo que trae cada respuesta —acoger a
 * todos, fijar un cupo, cerrar la frontera o pagar a otro país— y, al decidir, cómo ha acabado. Lo calcula
 * y lo aplica el motor (src/sim/refugiados.ts).
 */
import { escenaFrontera, type MomentoFrontera } from '../av/escena-frontera';
import { icono } from '../av/iconos';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import config from '../sim/config/refugiados.json';
import type { Partida } from '../sim/partida';
import {
  conMigracionYDatos,
  OPCIONES_REFUGIADOS,
  preverLaLey,
  preverLlegada,
  type OpcionRefugiados,
  type PrevisionRefugiados,
} from '../sim/refugiados';
import { crearDeslizador } from './componentes/deslizador';
import { el, type Hijo } from './dom';
import { porCiento } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import './estilos/respuesta.css';
import './estilos/bancos.css';

const c = 'juego.refugiados';
const nota = (texto: string): HTMLElement => el('p', { class: 'respuesta__nota' }, texto);

type Cifra = [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'];
const segun = (n: number): Cifra[2] => (n > 0 ? 'bien' : n < 0 ? 'mal' : 'neutro');

/** Lo que trae una decisión, en cifras (solo lo que cambia). */
function cifrasDeLaDecision(p: PrevisionRefugiados): Cifra[] {
  const todas: (Cifra | null)[] = [
    ['entran', enteros(p.entran), 'neutro'],
    p.sinPermiso ? ['sinPermiso', enteros(p.sinPermiso), 'mal'] : null,
    ['coste', dolares(p.coste), p.coste > 0 ? 'mal' : 'neutro'],
    ['popularidad', conSigno(p.popularidad), segun(p.popularidad)],
    p.convivencia ? ['convivencia', conSigno(p.convivencia), segun(p.convivencia)] : null,
    p.trabajadores ? ['trabajadores', enteros(p.trabajadores), 'bien'] : null,
    p.opinion ? ['opinion', conSigno(p.opinion), segun(p.opinion)] : null,
  ];
  return todas.filter((x) => x !== null);
}
const enFichas = (p: PrevisionRefugiados): HTMLElement[] =>
  cifrasDeLaDecision(p).map(([id, valor, tono]) =>
    el(
      'span',
      {
        'data-cifra': id,
        'data-tono': tono,
        title: ['trabajadores', 'opinion', 'convivencia'].includes(id)
          ? t(`${c}.ayudas.${id}`)
          : undefined,
      },
      el('small', {}, t(`${c}.cifras.${id}`)),
      el('b', {}, valor),
    ),
  );

export type DecidirLlegada = (opcion: OpcionRefugiados, cupo?: number) => void;

/** El cupo: un deslizador con lo que trae cada parte, y su botón. */
function elCupo(
  partida: Partida,
  hecho: Acontecimiento,
  decidir: DecidirLlegada,
): HTMLElement | null {
  const { minimo, maximo, normal } = config.cupo;
  const personas = hecho.refugiados!.personas;
  const cifras = el('span', { class: 'salida-banco__cifras', 'aria-live': 'polite' });
  const pintar = (parte: number): void => {
    const previsto = preverLlegada(partida, hecho, 'fijarCupo', parte / 100);
    if (previsto) cifras.replaceChildren(...enFichas(previsto));
  };
  const control = crearDeslizador({
    etiqueta: t(`${c}.cupo`),
    min: 100 * minimo,
    max: 100 * maximo,
    paso: 5,
    valor: 100 * normal,
    formato: (parte) =>
      t(`${c}.cupoValor`, {
        parte: porCiento(parte / 100),
        personas: enteros(Math.round((personas * parte) / 100)),
      }),
    alCambiar: pintar,
  });
  const boton = el(
    'button',
    { type: 'button', class: 'boton boton--principal', 'data-opcion': 'fijarCupo' },
    t(`${c}.fijar`),
  );
  boton.addEventListener('click', () => decidir('fijarCupo', control.valor / 100));
  pintar(control.valor);
  return el(
    'li',
    { class: 'refugiados__cupo' },
    el('strong', {}, t(`${c}.opciones.fijarCupo.nombre`)),
    el('span', {}, t(`${c}.opciones.fijarCupo.texto`)),
    control.elemento,
    cifras,
    boton,
  );
}

/** La ventana: de dónde vienen y entre qué se elige. */
export function llegadaPropia(
  partida: Partida,
  hecho: Acontecimiento,
  decidir: DecidirLlegada,
  verEnElMapa?: () => void,
): Hijo[] {
  const { refugiados } = hecho;
  const estado = partida.paises[hecho.pais];
  if (!refugiados || !conMigracionYDatos(estado)) return [];
  const ley = preverLaLey(estado, refugiados.personas);
  return [
    escenaFrontera(hecho.pais, refugiados.de, 'llegada'),
    el(
      'div',
      { class: 'refugiados__destinos' },
      refugiados.otros?.length ? nota(tambienVan(refugiados.otros)) : null,
      verEnElMapa ? botonDelMapa(verEnElMapa) : null,
    ),
    el(
      'section',
      { class: 'respuesta__apartado' },
      el('h3', {}, t('juego.respuesta.protesta.titulo')),
      el(
        'ul',
        { class: 'respuesta__opciones respuesta__opciones--presion' },
        ...OPCIONES_REFUGIADOS.flatMap((opcion) => {
          if (opcion === 'fijarCupo') return [elCupo(partida, hecho, decidir)];
          const previsto = preverLlegada(partida, hecho, opcion);
          if (!previsto) return [];
          const datos = {
            vecino: previsto.vecino ? nombrePais(previsto.vecino) : '',
            acepta: porCiento(previsto.acepta ?? 0),
          };
          const boton = el(
            'button',
            { type: 'button', 'data-opcion': opcion },
            el('strong', {}, t(`${c}.opciones.${opcion}.nombre`, datos)),
            el('span', {}, t(`${c}.opciones.${opcion}.texto`, datos)),
            el('span', { class: 'salida-banco__cifras' }, ...enFichas(previsto)),
          );
          boton.addEventListener('click', () => decidir(opcion));
          return [el('li', {}, boton)];
        }),
      ),
      nota(
        t(`${c}.sinDecidir`, {
          entran: enteros(ley.entran),
          sinPermiso: enteros(ley.sinPermiso),
        }),
      ),
    ),
  ];
}

const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });
const tambienVan = (otros: readonly string[]): string =>
  t(`${c}.destinos`, { paises: enumerar.format(otros.map(nombrePais)) });

/** En la noticia de quien huye: a dónde van y cuántos llegan a cada país. */
export function aDondeHuyen({ refugiados }: Acontecimiento, ver?: () => void): HTMLElement | null {
  if (!refugiados?.llegan?.length) return null;
  const mapa = ver ? botonDelMapa(ver) : null;
  return el(
    'section',
    { class: 'respuesta__apartado' },
    el('h3', {}, t(`${c}.aDonde`)),
    el(
      'ul',
      { class: 'respuesta__ayudas' },
      ...refugiados.llegan.map(({ pais, personas, opcion }) =>
        el(
          'li',
          {},
          el('span', {}, nombrePais(pais)),
          opcion === 'cerrarFrontera' ? el('small', {}, t(`${c}.cerrada`)) : null,
          el('strong', {}, enteros(personas)),
        ),
      ),
    ),
    mapa,
  );
}
function botonDelMapa(ver: () => void): HTMLElement {
  const boton = el(
    'button',
    { type: 'button', class: 'respuesta__mapa' },
    icono('mundo'),
    t(`${c}.verMapa`),
  );
  boton.addEventListener('click', ver);
  return boton;
}

/** Cómo ha acabado: el puesto fronterizo, según lo decidido. (Las cifras se cuentan arriba.) */
export function balanceDeLaLlegada({ pais, refugiados, emergencia }: Acontecimiento): Hijo[] {
  if (!refugiados) return [];
  const { opcion, falla } = emergencia ?? {};
  const momento: MomentoFrontera =
    opcion && !falla
      ? (opcion as OpcionRefugiados)
      : (refugiados.entran ?? 0) > 0
        ? 'fijarCupo'
        : 'cerrarFrontera';
  return [escenaFrontera(pais, refugiados.de, momento)];
}
