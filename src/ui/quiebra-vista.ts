/**
 * La quiebra a la vista (tarea f31-t2, GDD 6.2): en qué fase está el país, lo que se debe, lo que
 * pasará si todo sigue igual y las medidas que se pueden tomar, con lo que consigue y lo que cuesta
 * cada una. Sale en la ventana de cada fase y en «Deuda y Tesoro». Lo calcula y lo aplica el motor
 * (src/sim/quiebra.ts).
 */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { MINISTERIOS, totalGastos } from '../sim/presupuesto';
import {
  atrasosEnMeses,
  faltaAlMes,
  MEDIDAS_DE_FASE,
  preverMedida,
  rumboDe,
  type MedidaQuiebra,
  type RumboQuiebra,
} from '../sim/quiebra';
import { el, type Hijo } from './dom';
import { cifra, cifras } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { elementoDeMinisterio, nombreElemento } from './secciones';
import './estilos/bancos.css';
import './estilos/gobierno.css';
import './estilos/quiebra.css';
import './estilos/respuesta.css';

const c = 'juego.quiebra';
const nota = (texto: string): HTMLElement => el('p', { class: 'respuesta__nota' }, texto);
const unDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const parte = (n: number): string => `${Math.round(100 * n)} %`;
const enMeses = (n: number): string => t(`${c}.${n === 1 ? 'mes' : 'meses'}`, { n });

/** Los cuatro pasos: proveedores, sueldos, disturbios y la caída. */
function pasos(fase: number): HTMLElement {
  return el(
    'ol',
    { class: 'quiebra__pasos', 'aria-label': t(`${c}.pasosTitulo`) },
    ...[1, 2, 3, 4].map((n) =>
      el(
        'li',
        {
          'data-paso': n < fase ? 'pasado' : n === fase ? 'ahora' : 'falta',
          ...(n === fase ? { 'aria-current': 'step' } : {}),
        },
        el('span', {}, t(`${c}.pasos.${n}`)),
      ),
    ),
  );
}

/** Lo que pasará si nada cambia, en una frase. */
export function fraseDelRumbo(rumbo: RumboQuiebra, fase: number): string {
  if (rumbo.salida !== null) return t(`${c}.rumbo.salida`, { cuando: enMeses(rumbo.salida) });
  const partes = [
    rumbo.siguiente === null || fase >= 3
      ? ''
      : t(`${c}.rumbo.fase${fase + 1}`, { cuando: enMeses(rumbo.siguiente) }),
    rumbo.caida === null ? '' : t(`${c}.rumbo.caida`, { cuando: enMeses(rumbo.caida) }),
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(' ') : t(`${c}.rumbo.estable`);
}

/** En qué fase está, lo que se debe y lo que pasará. Null si no está en quiebra. */
export function estadoDeLaQuiebra(partida: Partida, pais: string): HTMLElement | null {
  const estado = partida.paises[pais];
  const quiebra = estado?.mercado?.quiebra;
  const presupuesto = estado?.presupuesto;
  if (!quiebra || !presupuesto) return null;
  const falta = faltaAlMes(presupuesto);
  const rumbo = rumboDe(quiebra, falta, totalGastos(presupuesto) / 12);
  return el(
    'div',
    { class: 'quiebra__estado' },
    pasos(quiebra.fase),
    cifras(
      cifra(
        t(`${c}.sinPagar`),
        t(`${c}.sinPagarValor`, {
          dinero: dolares(quiebra.atrasos),
          meses: unDecimal.format(atrasosEnMeses(quiebra, presupuesto)),
        }),
        'mal',
      ),
      cifra(
        t(`${c}.${falta > 0 ? 'falta' : 'sobra'}`),
        dolares(Math.abs(falta)),
        falta > 0 ? 'mal' : 'bien',
      ),
      quiebra.tregua > 0 ? cifra(t(`${c}.tregua`), enMeses(quiebra.tregua), 'bien') : null,
    ),
    el(
      'p',
      { class: 'quiebra__rumbo', 'data-tono': rumbo.caida === null ? 'bien' : 'mal' },
      fraseDelRumbo(rumbo, quiebra.fase),
    ),
  );
}

type Cifra = [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'];

/** Las medidas que se pueden tomar ahora, cada una con sus cifras. */
export function listaDeMedidas(
  partida: Partida,
  pais: string,
  medidas: readonly MedidaQuiebra[],
  decidir: (medida: MedidaQuiebra) => void,
): HTMLElement {
  const botones = medidas.flatMap((medida) => {
    const p = preverMedida(partida, pais, medida);
    if (!p) return [];
    const { rumbo } = p;
    const datos: Cifra[] = [
      ...(p.ahorro > 0 ? ([['ahorro', dolares(p.ahorro), 'bien']] as Cifra[]) : []),
      ...(p.recauda > 0 ? ([['recauda', dolares(p.recauda), 'bien']] as Cifra[]) : []),
      ...(p.paga > 0
        ? ([[medida === 'quita' ? 'perdona' : 'paga', dolares(p.paga), 'bien']] as Cifra[])
        : []),
      ...(p.popularidad !== 0
        ? ([
            ['popularidad', conSigno(p.popularidad), p.popularidad > 0 ? 'bien' : 'mal'],
          ] as Cifra[])
        : []),
      ...(p.produccion !== 0
        ? ([['produccion', `${conSigno(100 * p.produccion)} %`, 'mal']] as Cifra[])
        : []),
      ...(p.riesgo > 0
        ? ([['riesgo', parte(p.riesgo), p.riesgo >= 0.4 ? 'mal' : 'neutro']] as Cifra[])
        : []),
      ...(rumbo
        ? ([
            rumbo.salida !== null
              ? ['salida', enMeses(rumbo.salida), 'bien']
              : rumbo.caida === null
                ? ['aguanta', t(`${c}.noCae`), 'bien']
                : ['aguanta', enMeses(rumbo.caida), 'mal'],
          ] as Cifra[])
        : []),
    ];
    const servicios = MINISTERIOS.filter((m) => p.servicio[m]).map((m) =>
      t('juego.respuesta.protesta.servicio', {
        ministerio: nombreElemento(elementoDeMinisterio(m)),
        puntos: conSigno(p.servicio[m]!),
      }),
    );
    const boton = el(
      'button',
      { type: 'button', 'data-opcion': medida },
      el('strong', {}, t(`${c}.medidas.${medida}.nombre`)),
      el(
        'span',
        {},
        [t(`${c}.medidas.${medida}.texto`, { meses: p.tregua }), ...servicios].join(' '),
      ),
      el(
        'span',
        { class: 'salida-banco__cifras' },
        ...datos.map(([id, valor, tono]) =>
          el(
            'span',
            { 'data-cifra': id, 'data-tono': tono },
            el('small', {}, t(`${c}.cifras.${id}`)),
            el('b', {}, valor),
          ),
        ),
      ),
    );
    boton.addEventListener('click', () => {
      boton.disabled = true;
      decidir(medida);
    });
    return [el('li', {}, boton)];
  });
  return el(
    'ul',
    { class: 'respuesta__opciones respuesta__opciones--banco quiebra__medidas' },
    ...botones,
  );
}

/** La ventana de una fase: cómo está el país y entre qué se elige. */
export function quiebraPropia(
  partida: Partida,
  hecho: Acontecimiento,
  decidir: (medida: MedidaQuiebra) => void,
): Hijo[] {
  const medidas = MEDIDAS_DE_FASE[hecho.tipo as keyof typeof MEDIDAS_DE_FASE];
  // (La de no hacer nada, la última.)
  const orden: MedidaQuiebra[] = [...medidas.filter((m) => m !== 'esperar'), 'esperar'];
  return [
    estadoDeLaQuiebra(partida, hecho.pais),
    el(
      'section',
      { class: 'respuesta__apartado' },
      el('h3', {}, t('juego.respuesta.protesta.titulo')),
      listaDeMedidas(partida, hecho.pais, orden, decidir),
      nota(t(`${c}.despues`)),
    ),
  ];
}

/** Lo que se decidió en una fase, y si salió bien. */
export function balanceDeLaQuiebra({ emergencia }: Acontecimiento): Hijo[] {
  const medida = emergencia?.opcion as MedidaQuiebra | undefined;
  if (!medida || medida === 'esperar') return [nota(t(`${c}.sinMedida`))];
  return [
    nota(
      t('juego.respuesta.protesta.hecho', {
        opcion: t(`${c}.medidas.${medida}.nombre`).toLowerCase(),
      }),
    ),
    ...(emergencia!.falla ? [nota(t(`${c}.medidas.${medida}.falla`))] : []),
  ];
}
