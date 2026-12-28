/**
 * Economía › Política comercial › Exportaciones: limitar o prohibir que un producto se venda fuera, con lo que se gana y se pierde
 * antes de decidir, y los límites que ponen los demás países.
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { ramaDe, type Bien, type BienDeSector } from '../sim/bienes';
import { conComercio, type ConComercio } from '../sim/comercio';
import {
  BIENES_QUE_SE_LIMITAN,
  limiteDe,
  preverLimite,
  type Limite,
  type NivelLimite,
} from '../sim/limites';
import { lineasDelPais, mercadoDe } from '../sim/mercado-mundial';
import type { Partida } from '../sim/partida';
import { aduanaDe } from '../sim/tratados';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  desplegable,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { nombreAduana } from './nombres-aranceles';
import { bienEnFrase, iconoBien, nombreBien } from './nombres-bienes';
import { nombreRama } from './nombres-ramas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';

const v = 'juego.limites';
const NIVELES: readonly NivelLimite[] = [0, 1, 2];

export interface OpcionesLimites extends OpcionesGobierno {
  irAProducto?: (bien: Bien) => void;
}
let mirada: {
  partida: string;
  bien?: BienDeSector | undefined;
  nivel?: NivelLimite | undefined;
} = { partida: '' };

interface Contexto {
  opciones: OpcionesLimites;
  partida: Partida;
  pais: string;
  estado: ConComercio;
  elige: (cambios: Partial<typeof mirada>) => void;
}
/** Deja ese producto elegido (desde el mercado mundial). */
export function mirarLimite(partida: Partida, bien: BienDeSector): void {
  mirada = { partida: partida.id, bien };
}
export function vistaLimites(opciones: OpcionesLimites): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos limites',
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
        },
      };
      sitio.replaceChildren(...elegir(contexto, () => vista.actualizar()), losAjenos(contexto));
    },
  );
  return vista;
}
const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });

function elegir(contexto: Contexto, repintar: () => void): HTMLElement[] {
  const { partida, pais, estado, elige } = contexto;
  const puestos = Object.keys(estado.comercio.limites ?? {}) as BienDeSector[];
  // Los que ya tienen límite y los que más se venden.
  const venden = lineasDelPais(partida, pais)
    .filter((l) => BIENES_QUE_SE_LIMITAN.includes(l.bien as BienDeSector) && l.vende > 1e6)
    .sort((a, b) => b.vende - a.vende)
    .map((l) => l.bien as BienDeSector);
  const lista = [...new Set([...puestos, ...venden])];
  const bien = mirada.bien ?? lista[0];
  const union = aduanaDe(partida, pais);
  const cabeza = [
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`)),
    ...(union === pais ? [] : [nota(t(`${v}.union`, { union: nombreAduana(union) }))]),
  ];
  if (!bien) {
    return [
      el(
        'section',
        { class: 'banco__panel', 'data-parte': 'limitar' },
        ...cabeza,
        nota(t(`${v}.sinProductos`)),
      ),
    ];
  }
  const nivel = limiteDe(estado, bien)?.nivel ?? 0;
  const elegido = mirada.nivel ?? nivel;
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'limitar' },
      ...cabeza,
      el(
        'div',
        { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.productos`) },
        ...lista.slice(0, 8).map((x) => {
          const suyo = limiteDe(estado, x)?.nivel ?? 0;
          const b = boton('', () => elige({ bien: x, nivel: undefined }), {
            class: 'industria__candidato',
            'aria-pressed': String(x === bien),
            'data-foco': `limite-${x}`,
          });
          b.append(
            icono(iconoBien(x)),
            el('span', {}, nombreBien(x)),
            ...(suyo ? [el('small', { 'data-tono': 'mal' }, t(`${v}.estado.${suyo}`))] : []),
          );
          return b;
        }),
      ),
      desplegable(
        t(`${v}.otro`),
        'limite-bien',
        BIENES_QUE_SE_LIMITAN.map((x): [string, string] => [x, nombreBien(x)]).sort((a, b) =>
          a[1].localeCompare(b[1], 'es'),
        ),
        bien,
        (x) => elige({ bien: x as BienDeSector, nivel: undefined }),
      ),
      el(
        'div',
        { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.nivel`) },
        el('span', {}, t(`${v}.nivel`)),
        ...NIVELES.map((x) =>
          boton(t(`${v}.niveles.${x}`), () => elige({ nivel: x }), {
            class: 'industria__candidato',
            'aria-pressed': String(x === elegido),
            'data-foco': `nivel-${x}`,
          }),
        ),
      ),
      ...loPrevisto(contexto, bien, elegido, nivel, repintar),
    ),
  ];
}
function loPrevisto(
  { opciones, partida, pais, estado }: Contexto,
  bien: BienDeSector,
  nivel: NivelLimite,
  antes: NivelLimite,
  repintar: () => void,
): HTMLElement[] {
  const puesto = limiteDe(estado, bien);
  if (nivel === antes) {
    return [
      nota(
        puesto
          ? `${t(`${v}.estado.${puesto.nivel}`)}. ${t(`${v}.desde`, { fecha: formatearFechaLarga(puesto.desde) })}.`
          : t(`${v}.igual`),
      ),
    ];
  }
  const p = preverLimite(partida, pais, bien, nivel);
  if (p.no) return [nota(t(`${v}.nadaQueLimitar`))];
  const f = `${v}.cifras`;
  const nivelPrecios = estado.economia.nivelPrecios;
  const aplica = async (): Promise<void> => {
    if (nivel === 2) {
      const seguro = await pedirConfirmacion({
        titulo: t(`${v}.confirmar.titulo`),
        texto: t(`${v}.confirmar.texto`, { bien: bienEnFrase(bien) }),
        aceptar: t(`${v}.confirmar.si`),
        cancelar: t(`${v}.confirmar.no`),
        peligro: true,
      });
      if (!seguro) return;
    }
    sonar(nivel > antes ? 'fronteraCierra' : 'fronteraAbre');
    opciones.decidir({ tipo: 'limites', accion: { bien, nivel } });
    mirada.nivel = undefined;
    repintar();
  };
  const pesa = Math.abs(p.mundo) >= 0.005;
  return [
    el(
      'div',
      { class: 'industria__previsto', 'aria-live': 'polite' },
      cifras(
        cifra(
          t(`${f}.${p.pierde >= 0 ? 'pierde' : 'recupera'}`),
          dolares(Math.abs(p.pierde) * nivelPrecios),
          p.pierde > 0 ? 'mal' : 'bien',
        ),
        cifra(t(`${f}.parte`), porCiento(Math.abs(p.parte))),
        cifra(
          t(`${f}.sector`, { sector: nombreRama(ramaDe(bien)) }),
          cambioPorCiento(p.sector),
          Math.abs(p.sector) < 0.0005 ? undefined : tonoDe(p.sector),
        ),
        Math.abs(p.precios) >= 0.0005
          ? cifra(t(`${f}.precios`), cambioPorCiento(p.precios), tonoDe(-p.precios))
          : null,
        cifra(t(`${f}.mundo`), cambioPorCiento(p.mundo)),
        Math.abs(p.gusto) >= 0.05
          ? cifra(t(`${f}.popularidad`), conSigno(Math.round(10 * p.gusto) / 10), tonoDe(p.gusto))
          : null,
      ),
      nivel > antes
        ? nota(
            pesa
              ? t(`${v}.consejo.mucho`, { n: porCiento(p.mundo ? pesaDe(partida, pais, bien) : 0) })
              : t(`${v}.consejo.poco`),
          )
        : null,
      el('h5', {}, t(`${v}.clientes`)),
      p.clientes.length
        ? el(
            'ul',
            { class: 'contratos__vienen limites__clientes' },
            ...p.clientes.map((c) =>
              el(
                'li',
                { 'data-pais': c.pais },
                bandera(c.pais),
                el('span', {}, nombrePais(c.pais)),
                el('strong', { 'data-tono': tonoDe(c.puntos) }, conSigno(c.puntos)),
              ),
            ),
          )
        : nota(t(`${v}.clientesNada`)),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(t(`${v}.aplicar.${nivel}`), () => void aplica(), { 'data-foco': 'limite-aplicar' }),
        opciones.irAProducto
          ? boton(t(`${v}.verProducto`), () => opciones.irAProducto!(bien), {
              class: 'boton boton--pequeno',
              'data-foco': 'limite-producto',
            })
          : null,
      ),
    ),
  ];
}
const pesaDe = (partida: Partida, pais: string, bien: BienDeSector): number =>
  limiteDe(partida.paises[pais] as ConComercio, bien)?.pesa ??
  mercadoDe(partida, bien).venden.find((x) => x.pais === pais)?.parte ??
  0;

/** Los que ponen los demás, de los que más pesan a los que menos. */
function losAjenos({ partida, pais, opciones }: Contexto): HTMLElement {
  const a = `${v}.ajenos`;
  const lista = Object.entries(partida.paises)
    .flatMap(([id, estado]) =>
      id !== pais && conComercio(estado)
        ? (Object.entries(estado.comercio.limites ?? {}) as [BienDeSector, Limite][]).map(
            ([bien, l]) => ({ id, bien, l }),
          )
        : [],
    )
    .sort((x, y) => y.l.pesa - x.l.pesa)
    .slice(0, 12);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ajenos' },
    titulo(t(`${a}.titulo`), lista.length || undefined),
    lista.length
      ? el(
          'ul',
          { class: 'contratos__lista' },
          ...lista.map(({ id, bien, l }) => {
            const b = boton('', () => opciones.irAProducto?.(bien), {
              class: 'contratos__que contratos__fila',
              'data-foco': `ajeno-${id}-${bien}`,
            });
            b.append(
              icono(iconoBien(bien)),
              el(
                'span',
                {},
                bandera(id),
                ' ',
                el('strong', {}, t(`${a}.uno`, { pais: nombrePais(id), bien: bienEnFrase(bien) })),
                el(
                  'small',
                  {},
                  [
                    t(`${a}.vende`, { n: porCiento(l.pesa) }),
                    ...(l.hasta ? [t(`${a}.hasta`, { fecha: formatearFechaLarga(l.hasta) })] : []),
                  ].join(' · '),
                ),
              ),
              el('em', { 'data-tono': 'mal' }, t(`${v}.estado.${l.nivel}`)),
            );
            return el('li', { 'data-pais': id }, b);
          }),
        )
      : nota(t(`${a}.ninguno`)),
  );
}
