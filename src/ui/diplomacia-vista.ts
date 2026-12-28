/**
 * Mundo › Diplomacia (Fase 58). «Relaciones»: con quién se lleva bien o mal el país y por qué, a qué países da prioridad y qué se
 * dice de lo que pasa fuera. «Imagen»: cómo se ve al país en el mundo, por qué, para qué sirve y las campañas.
 */
import { urlBandera } from '../av/banderas';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import imagenes from '../sim/config/imagen.json';
import {
  asuntosDelMundo,
  preverCampanas,
  preverPrioritario,
  preverPronuncia,
  prioritariosDe,
  type AccionImagen,
  type Asunto,
} from '../sim/decidir-imagen';
import {
  atraePorImagen,
  conImagen,
  haciaDondeVa,
  partesDeLaImagen,
  relacionPorImagen,
  vendePorImagen,
  type ConImagen,
} from '../sim/imagen';
import type { AccionDiplomacia } from '../sim/decidir-diplomacia';
import type { Partida } from '../sim/partida';
import {
  nivelDeRelacion,
  partesDeLaRelacion,
  recuerdosEntre,
  relacionEntre,
  relacionesDe,
  type ParteRelacion,
  type Relacion,
} from '../sim/relaciones';
import { puntosDelRecuerdo } from '../sim/recuerdos';
import { deQuienDepende } from '../sim/tratados';
import { pedirConfirmacion } from './componentes/confirmacion';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import type { LoQueSeMira } from './alianzas-mapa';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, cifras, nota, titulo, tonoDe } from './gobierno-piezas';
import { avisarLineas } from './desplegables';
import { conSigno, nombrePais } from './hechos-vista';
import { listaDePaises, nombreMotivoImagen, notaDeImagen } from './nombres-diplomacia';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/diplomacia.css';

const v = 'juego.diplomacia';
/** Cuántos países se enseñan de cada lado. */
const CUANTOS = 8;

export interface OpcionesDiplomacia extends OpcionesGobierno {
  /** Ir al país que se acaba de escoger: su relación, o los agentes que hay en él. */
  verPais?: ((que: 'relacion' | 'agentes') => void) | undefined;
  /** Ir a lo que se puede hacer con un país (Fase 59). */
  verAcciones?: (() => void) | undefined;
  /** Ir a las operaciones secretas (Fase 60). */
  verOperaciones?: (() => void) | undefined;
  /** Enseñar en el mapa cómo se lleva un país con los demás. */
  verEnElMapa?: ((pais: string) => void) | undefined;
  /** Enseñar en el mapa los miembros de una organización, o quién defendería al país (Fase 62). */
  verAlianza?: ((que: LoQueSeMira) => void) | undefined;
}
let mirada: { partida: string; pais?: string | undefined } = { partida: '' };
/** Deja a la vista un país (desde una noticia, el mapa o su ficha). */
export function mirarRelacion(partida: Partida, pais: string): void {
  mirada = { partida: partida.id, pais: deQuienDepende(pais) };
}

export interface Contexto {
  opciones: OpcionesDiplomacia;
  partida: Partida;
  pais: string;
  estado: ConImagen;
  repintar: () => void;
  mandar: (accion: AccionImagen) => void;
  /** Las embajadas, las visitas y las cumbres (Fase 59). */
  hacer: (accion: AccionDiplomacia) => void;
}
export function crearDiplomacia(
  opciones: OpcionesDiplomacia,
  clase: string,
  partes: (contexto: Contexto) => HTMLElement[],
): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    `banco poblacion infra recursos sectores industria empresas inversores comercio contratos diplomacia ${clase}`,
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conImagen(estado)) {
        sitio.replaceChildren(nota(t(`${v}.sinDatos`)));
        return;
      }
      const repintar = (): void => {
        vista.actualizar();
        avisarLineas();
      };
      sitio.replaceChildren(
        ...partes({
          ...{ opciones, partida, pais, estado, repintar },
          mandar: (accion) => {
            opciones.decidir({ tipo: 'imagen', accion });
            repintar();
          },
          hacer: (accion) => {
            opciones.decidir({ tipo: 'diplomacia', accion });
            repintar();
          },
        }),
      );
    },
  );
  return vista;
}
export const vistaRelaciones = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--relaciones', (contexto) => {
    const lista = relacionesDe(contexto.partida, contexto.pais);
    return [conQuien(contexto, lista), losAsuntos(contexto), losPrioritarios(contexto)];
  });
/** La relación con el país escogido: por qué es así y con quién se lleva él. */
export const vistaPais = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--relaciones', (contexto) => [
    elPais(contexto, relacionesDe(contexto.partida, contexto.pais)),
  ]);
export const vistaImagen = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--imagen', (contexto) => [
    laNota(contexto),
    porQue(contexto),
    paraQue(contexto),
    lasCampanas(contexto),
  ]);

// ── Piezas ──

export const bandera = (id: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(id), alt: '', loading: 'lazy' });
export const entero = (n: number): string => conSigno(Math.round(n));
/** Una barra que sale del centro: a la derecha lo bueno y a la izquierda lo malo. */
function barra(n: number, maximo: number): HTMLElement {
  const b = el(
    'span',
    { class: 'diplomacia__barra', 'data-tono': tonoDe(Math.round(n)), 'aria-hidden': 'true' },
    el('i', {}),
  );
  b.style.setProperty('--n', String(Math.min(1, Math.abs(n) / maximo)));
  return b;
}
export const nombreNivel = (n: number): string => t(`${v}.niveles.${nivelDeRelacion(n)}`);
function filaDePais({ partida, opciones }: Contexto, { pais, puntos }: Relacion): HTMLElement {
  const b = boton(
    '',
    () => {
      sonar('pestana');
      mirarRelacion(partida, pais);
      opciones.verPais?.('relacion');
    },
    {
      class: 'diplomacia__fila',
      'data-foco': `relacion-${pais}`,
      'data-pais': pais,
    },
  );
  b.append(
    bandera(pais),
    el('span', {}, nombrePais(pais)),
    barra(puntos, 100),
    el('strong', { 'data-tono': tonoDe(Math.round(puntos)) }, entero(puntos)),
  );
  return b;
}

// ── Relaciones ──

export const elMirado = (
  { partida, pais }: Pick<Contexto, 'partida' | 'pais'>,
  lista: readonly Relacion[],
): string => {
  const x = mirada.partida === partida.id ? mirada.pais : undefined;
  if (x && x !== deQuienDepende(pais) && partida.paises[x]) return x;
  return prioritariosDe(partida, pais)[0] ?? lista[0]!.pais;
};
function conQuien(contexto: Contexto, lista: readonly Relacion[]): HTMLElement {
  const { opciones, partida, pais } = contexto;
  const r = `${v}.relaciones`;
  const cuantos = (niveles: readonly string[]): string =>
    String(lista.filter((x) => niveles.includes(nivelDeRelacion(x.puntos))).length);
  const columna = (que: 'mejores' | 'peores', suyos: readonly Relacion[]): HTMLElement =>
    el(
      'div',
      { 'data-que': que },
      el('h4', { class: 'diplomacia__sub' }, t(`${r}.${que}`)),
      ...suyos.map((x) => filaDePais(contexto, x)),
    );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'conQuien' },
    titulo(t(`${r}.titulo`)),
    nota(t(`${r}.nota`)),
    cifras(
      cifra(t(`${r}.amigos`), cuantos(['aliado', 'amigo']), 'bien'),
      cifra(t(`${r}.malas`), cuantos(['rival', 'enemigo']), 'mal'),
      cifra(
        t(`${r}.prioritarios`),
        `${prioritariosDe(partida, pais).length} / ${imagenes.prioritarios.cuantos}`,
      ),
    ),
    el(
      'div',
      { class: 'diplomacia__buscar' },
      ...(opciones.verEnElMapa
        ? [
            boton(t(`${r}.mapa`), () => opciones.verEnElMapa!(pais), {
              class: 'boton boton--pequeno',
              'data-foco': 'relaciones-mapa',
            }),
          ]
        : []),
    ),
    el(
      'div',
      { class: 'diplomacia__dos' },
      columna('mejores', lista.slice(0, CUANTOS)),
      columna('peores', lista.slice(-CUANTOS).reverse()),
    ),
  );
}
const detalleDeLaParte = ({ motivo, detalle }: ParteRelacion): string | null =>
  !detalle?.length
    ? null
    : new Intl.ListFormat('es').format(
        detalle.map((x) => t(`${v}.${motivo === 'alianzas' ? 'grupos' : 'porque'}.${x}`)),
      );
function elPais(contexto: Contexto, lista: readonly Relacion[]): HTMLElement {
  const { opciones, partida, pais, mandar, repintar } = contexto;
  const r = `${v}.relaciones`;
  const p = `${v}.prioritarios`;
  const otro = elMirado(contexto, lista);
  const puntos = relacionEntre(partida, pais, otro);
  const partes = partesDeLaRelacion(partida, pais, otro)
    .filter((x) => Math.round(x.puntos))
    .sort((a, b) => Math.abs(b.puntos) - Math.abs(a.puntos));
  const maximo = Math.max(10, ...partes.map((x) => Math.abs(x.puntos)));
  const recuerdos = [...recuerdosEntre(partida, pais, otro)]
    .filter((x) => x.hasta > partida.fecha && Math.round(puntosDelRecuerdo(x, partida.fecha)))
    .slice(-5)
    .reverse();
  const suyas = relacionesDe(partida, otro).filter((x) => x.pais !== deQuienDepende(pais));
  const cercanos = suyas.filter((x) => x.puntos >= 32).slice(0, 8);
  const lejanos = suyas
    .filter((x) => x.puntos <= -32)
    .slice(-8)
    .reverse();
  const banderas = (que: 'suyos' | 'rivales', quienes: readonly Relacion[]): HTMLElement =>
    el(
      'p',
      { class: 'diplomacia__otros', 'data-que': que },
      el('span', {}, t(`${r}.${que}`)),
      ...(quienes.length
        ? quienes.map(({ pais: id }) => {
            const b = boton(
              '',
              () => {
                sonar('pestana');
                mirada.pais = id;
                repintar();
              },
              {
                class: 'diplomacia__bandera',
                title: nombrePais(id),
                'aria-label': nombrePais(id),
                'data-foco': `${que}-${id}`,
              },
            );
            b.append(bandera(id));
            return b;
          })
        : [el('em', {}, t(`${r}.ninguno`))]),
    );
  const es = preverPrioritario(partida, pais, otro);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'pais', 'data-pais': otro },
    el(
      'div',
      { class: 'diplomacia__cabeza' },
      bandera(otro),
      el(
        'div',
        {},
        titulo(t(`${r}.con`, { a: nombrePais(pais), b: nombrePais(otro) })),
        el('p', { class: 'diplomacia__nivel' }, nombreNivel(puntos)),
      ),
      el('strong', { 'data-tono': tonoDe(Math.round(puntos)) }, entero(puntos)),
    ),
    el('h4', { class: 'diplomacia__sub' }, t(`${r}.porque`)),
    el(
      'ul',
      { class: 'diplomacia__partes' },
      ...partes.map((x) => {
        const mas = detalleDeLaParte(x);
        return el(
          'li',
          { 'data-motivo': x.motivo },
          el(
            'span',
            {},
            t(`${v}.motivos.${x.motivo}`),
            mas ? el('small', {}, `${mas.charAt(0).toLocaleUpperCase('es')}${mas.slice(1)}`) : null,
          ),
          barra(x.puntos, maximo),
          el('strong', { 'data-tono': tonoDe(Math.round(x.puntos)) }, entero(x.puntos)),
        );
      }),
    ),
    ...(recuerdos.length
      ? [
          el('h4', { class: 'diplomacia__sub' }, t(`${r}.recuerdos`)),
          el(
            'ul',
            { class: 'diplomacia__recuerdos' },
            ...recuerdos.map((x) =>
              el(
                'li',
                { 'data-tono': tonoDe(x.puntos) },
                el('span', {}, t(`juego.reuniones.recuerdos.${x.tipo}`)),
                el('small', {}, t(`${r}.hasta`, { fecha: formatearFechaLarga(x.hasta) })),
              ),
            ),
          ),
        ]
      : []),
    banderas('suyos', cercanos),
    banderas('rivales', lejanos),
    el(
      'div',
      { class: 'gob__acciones diplomacia__acciones' },
      es.no === 'ya'
        ? quitarPrioridad(contexto, otro)
        : boton(
            t(`${p}.poner`),
            () => {
              sonar('seleccionar');
              mandar({ prioritario: { pais: otro, si: true } });
            },
            {
              class: 'boton boton--pequeno',
              'data-foco': 'prioridad',
              ...(es.no ? { disabled: '' } : {}),
            },
          ),
      ...(opciones.verAcciones
        ? [
            boton(t(`${v}.verAcciones`), opciones.verAcciones, {
              class: 'boton boton--pequeno boton--principal',
              'data-foco': 'pais-acciones',
            }),
          ]
        : []),
      ...(opciones.verEnElMapa
        ? [
            boton(t(`${r}.mapa`), () => opciones.verEnElMapa!(otro), {
              class: 'boton boton--pequeno',
              'data-foco': 'pais-mapa',
            }),
          ]
        : []),
      es.no === 'ya'
        ? null
        : el(
            'small',
            { class: 'diplomacia__prevision' },
            es.no
              ? t(`${p}.no.${es.no}`)
              : [
                  t(`${p}.prevision`, {
                    n: String(es.gana),
                    meses: String(es.meses),
                    dinero: dolares(es.cuesta),
                  }),
                  ...(es.rivales.length
                    ? [t(`${p}.molesta`, { lista: listaDePaises(es.rivales) })]
                    : []),
                ].join(' '),
          ),
    ),
  );
}
function quitarPrioridad({ mandar }: Contexto, pais: string): HTMLElement {
  const q = `${v}.prioritarios.confirmar`;
  return boton(
    t(`${v}.prioritarios.quitar`),
    () => {
      void pedirConfirmacion({
        titulo: t(`${q}.titulo`, { pais: nombrePais(pais) }),
        texto: t(`${q}.texto`, { pais: nombrePais(pais) }),
        aceptar: t(`${q}.aceptar`),
        cancelar: t(`${v}.cancelar`),
      }).then((si) => {
        if (si) mandar({ prioritario: { pais, si: false } });
      });
    },
    { class: 'boton boton--pequeno', 'data-foco': `sin-prioridad-${pais}` },
  );
}
function losPrioritarios(contexto: Contexto): HTMLElement {
  const { partida, pais, estado } = contexto;
  const p = `${v}.prioritarios`;
  const suyos = Object.entries(estado.imagen.prioritarios ?? {});
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'prioritarios' },
    titulo(t(`${p}.titulo`), suyos.length),
    nota(t(`${p}.nota`)),
    suyos.length
      ? el(
          'ul',
          { class: 'contratos__lista' },
          ...suyos.map(([id, desde]) => {
            const gana =
              partesDeLaRelacion(partida, pais, id).find((x) => x.motivo === 'prioritario')
                ?.puntos ?? 0;
            return el(
              'li',
              { 'data-pais': id },
              el(
                'div',
                { class: 'diplomacia__cabeza' },
                bandera(id),
                el(
                  'div',
                  {},
                  el('strong', {}, nombrePais(id)),
                  el('small', {}, t(`${p}.desde`, { fecha: formatearFechaLarga(desde) })),
                ),
                quitarPrioridad(contexto, id),
              ),
              cifras(
                cifra(t(`${p}.gana`), entero(gana), tonoDe(Math.round(gana))),
                cifra(t(`${p}.alMes`), dolares(preverPrioritario(partida, pais, id).cuesta)),
              ),
            );
          }),
        )
      : nota(t(`${p}.ninguno`)),
  );
}

// ── Lo que pasa fuera ──

function losAsuntos(contexto: Contexto): HTMLElement {
  const { partida, pais } = contexto;
  const m = `${v}.mundo`;
  const lista = asuntosDelMundo(partida, pais);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'mundo' },
    titulo(t(`${m}.titulo`), lista.filter((x) => x.dicho === undefined).length),
    nota(t(`${m}.nota`)),
    lista.length
      ? el('ul', { class: 'contratos__lista' }, ...lista.map((x) => unAsunto(contexto, x)))
      : nota(t(`${m}.nada`)),
  );
}
function unAsunto({ partida, pais, mandar }: Contexto, x: Asunto): HTMLElement {
  const m = `${v}.mundo`;
  const nombre = nombrePais(x.pais);
  const opcion = (favor: boolean): HTMLElement => {
    const p = preverPronuncia(partida, pais, x, favor);
    const b = boton(
      '',
      () => {
        sonar('boton');
        mandar({ pronuncia: { hecho: x.hecho, pais: x.pais, favor } });
      },
      {
        class: 'contratos__tipo diplomacia__dice',
        'data-foco': `dice-${x.hecho}-${favor ? 'favor' : 'contra'}`,
        title: p.ecos.length
          ? t(`${m}.ecos`, {
              lista: new Intl.ListFormat('es').format(
                p.ecos.slice(0, 5).map((y) => `${nombrePais(y.pais)} (${entero(y.puntos)})`),
              ),
            })
          : undefined,
      },
    );
    b.append(
      el('strong', {}, t(`${m}.${favor ? 'favor' : 'contra'}`)),
      el(
        'em',
        { 'data-tono': tonoDe(p.puntos) },
        `${t(`${m}.relacion`, { pais: nombre })} ${entero(p.puntos)}`,
      ),
      el(
        'em',
        { 'data-tono': tonoDe(p.imagen) },
        p.imagen ? `${t(`${m}.imagen`)} ${conSigno(p.imagen)}` : `${t(`${m}.imagen`)} =`,
      ),
    );
    return b;
  };
  return el(
    'li',
    { 'data-asunto': x.hecho },
    el(
      'div',
      { class: 'diplomacia__cabeza' },
      bandera(x.pais),
      el(
        'div',
        {},
        el('strong', {}, t(`${m}.hechos.${x.tipo}.${x.reprime ? 1 : 0}`, { pais: nombre })),
        el(
          'small',
          {},
          t(`${m}.cuando`, {
            fecha: formatearFechaLarga(x.fecha),
            hasta: formatearFechaLarga(x.hasta),
          }),
        ),
      ),
    ),
    x.dicho === undefined
      ? el('div', { class: 'contratos__tipos' }, opcion(true), opcion(false))
      : nota(t(`${m}.dicho.${x.dicho ? 'favor' : 'contra'}`, { pais: nombre })),
  );
}

// ── La imagen ──

function laNota({ partida, pais, estado }: Contexto): HTMLElement {
  const i = `${v}.imagen`;
  const { nota: hoy, base, serie = [] } = estado.imagen;
  const va = haciaDondeVa(partida, pais);
  const orden = Object.entries(partida.paises)
    .filter(([id, x]) => deQuienDepende(id) === id && x.imagen)
    .map(([, x]) => x.imagen!.nota);
  const puesto = 1 + orden.filter((n) => n > hoy + 0.01).length;
  const inicio = Date.parse(partida.fecha);
  const fechaDe = (atras: number): number => {
    const d = new Date(inicio);
    return d.getUTCFullYear() + d.getUTCMonth() / 12 - atras / 12;
  };
  const puntos = serie.map((n, k): [number, number] => [fechaDe(serie.length - 1 - k), n]);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nota' },
    titulo(t(`${i}.titulo`)),
    nota(t(`${i}.nota`)),
    cifras(
      cifra(t(`${i}.hoy`), `${notaDeImagen(hoy)} / 100`, tonoDe(Math.round(hoy - base))),
      cifra(t(`${i}.de2010`), notaDeImagen(base)),
      cifra(t(`${i}.va`), notaDeImagen(va), tonoDe(Math.round(va - hoy))),
      cifra(
        t(`${i}.puesto`),
        t(`${i}.puestoDe`, { n: String(puesto), total: String(orden.length) }),
      ),
    ),
    puntos.length > 2
      ? graficoLineas({
          titulo: t(`${i}.evolucion`),
          alto: 150,
          series: [{ nombre: t(`${i}.titulo`), puntos }],
          formatoX: (x) => String(Math.floor(x + 0.01)),
          marcasX: puntos.map(([x]) => x).filter((x) => Math.abs(x - Math.round(x)) < 0.01),
          formatoY: (y) => notaDeImagen(y),
          desdeCero: false,
          aireMinimo: 4,
          etiquetas: false,
        })
      : nota(t(`${i}.empieza`)),
  );
}
function porQue({ partida, pais }: Contexto): HTMLElement {
  const i = `${v}.imagen`;
  const partes = partesDeLaImagen(partida, pais).sort(
    (a, b) => Math.abs(b.puntos) - Math.abs(a.puntos),
  );
  const maximo = Math.max(5, ...partes.map((x) => Math.abs(x.puntos)));
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'porque' },
    titulo(t(`${i}.porque`)),
    partes.length
      ? el(
          'ul',
          { class: 'diplomacia__partes' },
          ...partes.map(({ motivo, puntos }) =>
            el(
              'li',
              { 'data-motivo': motivo },
              el('span', {}, nombreMotivoImagen(motivo)),
              barra(puntos, maximo),
              el('strong', { 'data-tono': tonoDe(puntos) }, conSigno(puntos)),
            ),
          ),
        )
      : nota(t(`${i}.nada`)),
  );
}
function paraQue({ pais, estado }: Contexto): HTMLElement {
  const s = `${v}.imagen.sirve`;
  const [atrae, vende] = [atraePorImagen(estado), vendePorImagen(pais, estado)];
  const [a, b] = [0, 100].map((n) => Math.round(relacionPorImagen(estado, n))) as [number, number];
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'sirve' },
    titulo(t(`${s}.titulo`)),
    nota(t(`${s}.nota`)),
    cifras(
      cifra(t(`${s}.empresas`), t(`${s}.puntos`, { n: entero(atrae) }), tonoDe(Math.round(atrae))),
      cifra(t(`${s}.ventas`), cambioPorCiento(vende), tonoDe(Math.round(1000 * vende))),
      cifra(
        t(`${s}.relacion`),
        a === b
          ? t(`${s}.puntos`, { n: entero(b) })
          : t(`${s}.entre`, { a: conSigno(a), b: conSigno(b) }),
        tonoDe(b),
      ),
    ),
  );
}
function lasCampanas({ partida, pais, estado, mandar }: Contexto): HTMLElement {
  const c = `${v}.campana`;
  const { campana } = estado.imagen;
  const suma = partesDeLaImagen(partida, pais).find((x) => x.motivo === 'campana')?.puntos ?? 0;
  const lista = preverCampanas(partida, pais);
  const tiene = estado.tesoreria ?? 0;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'campanas' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    campana
      ? nota(t(`${c}.enMarcha`, { fecha: formatearFechaLarga(campana.hasta), n: conSigno(suma) }))
      : el(
          'div',
          { class: 'contratos__tipos' },
          el(
            'div',
            { class: 'contratos__cabecera' },
            ...(['campana', 'cuesta', 'gana'] as const).map((k) => el('span', {}, t(`${c}.${k}`))),
          ),
          ...lista.map((x) => {
            const b = boton(
              '',
              () => {
                const q = `${c}.confirmar`;
                void pedirConfirmacion({
                  titulo: t(`${q}.titulo`),
                  texto: t(`${q}.texto`, { dinero: dolares(x.cuesta), n: conSigno(x.gana) }),
                  aceptar: t(`${q}.aceptar`),
                  cancelar: t(`${v}.cancelar`),
                }).then((si) => {
                  if (si) mandar({ campana: x.nivel });
                });
              },
              {
                class: 'contratos__tipo',
                'data-foco': `campana-${x.nivel}`,
                ...(x.cuesta > tiene ? { disabled: '' } : {}),
              },
            );
            b.append(
              el('strong', {}, t(`${c}.niveles.${x.nivel}`)),
              el('em', {}, dolares(x.cuesta)),
              el('em', { 'data-tono': tonoDe(x.gana) }, conSigno(x.gana)),
            );
            return b;
          }),
        ),
    ...(!campana && lista[0] && lista[0].cuesta > tiene ? [nota(t(`${c}.sinDinero`))] : []),
  );
}
