/**
 * Una noche de los servicios secretos (tarea f60-t4): la cita bajo una farola, la sala de los ordenadores, las torres de la luz, la
 * furgoneta que escucha y el puente donde se cambian los presos. Si sale mal, llegan los focos y la policía. Dibujada con código;
 * las banderas, las del juego.
 */
import { crearAzar } from '../sim/azar';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { ALTO, ANCHO, edificios, SUELO } from './escena-informe';
import { persona } from './escena-quiebra';
import { enElMastil } from './escena-visita';
import '../ui/estilos/escena-noche.css';

export const LUGARES_NOCHE = ['farola', 'pantallas', 'torres', 'furgoneta', 'puente'] as const;
export type LugarNoche = (typeof LUGARES_NOCHE)[number];
export interface OpcionesNoche {
  lugar: LugarNoche;
  /** El país donde pasa y, en el puente, el del otro lado. */
  en: string;
  con?: string;
  descubierta?: boolean;
  /** No se ha conseguido nada: la luz no se va. */
  falla?: boolean;
  raiz?: string;
}
const c = 'escena-noche';
let cuenta = 0;
const trazo = (clase: string, d: string): SVGElement => svg('path', { class: `${c}__${clase}`, d });

/** Alguien con sombrero, de pie. */
const conSombrero = (x: number, y: number, h: number): SVGElement[] => {
  const [ala, copa] = [y - h * 0.9, h * 0.11];
  return [
    trazo('figura', persona(x, y, h)),
    trazo(
      'sombrero',
      `M${x - h * 0.2} ${ala + 3}q${h * 0.09} -3 ${h * 0.09} -3l${h * 0.02} ${-copa}q${h * 0.09} -4 ${h * 0.18} 0l${h * 0.02} ${copa}l${h * 0.09} 3z`,
    ),
  ];
};
/** Una bandera en una pared. */
const enLaPared = (pais: string, x: number, y: number, raiz: string): SVGElement =>
  svg('image', { href: urlBandera(pais, raiz), ...{ x, y, width: 36, height: 24 } });

function farola(en: string, mal: boolean, raiz: string): SVGElement[] {
  const pie = ALTO - 10;
  return [
    trazo('muro', `M40 ${SUELO + 4}V52H226V${SUELO + 4}z`),
    trazo('ventana-apagada', 'M60 74h22v30h-22zM100 74h22v30h-22zM184 74h22v30h-22z'),
    trazo('puerta', `M140 ${SUELO + 4}V116h30V${SUELO + 4}z`),
    enLaPared(en, 137, 76, raiz),
    trazo('cono', `M333 44L262 ${ALTO}H424L345 44z`),
    trazo('charco', `M262 ${pie - 2}a81 9 0 0 1 162 0a81 9 0 0 1 -162 0z`),
    trazo('poste', `M371 ${pie - 6}V34q0 -8 -9 -8H346v5h14q5 0 5 6V${pie - 6}z`),
    trazo('bombilla', 'M331 31h16l6 12h-28z'),
    ...conSombrero(318, pie, 84),
    ...conSombrero(362, pie, 80),
    // El maletín pasa de una mano a otra.
    svg(
      'g',
      { class: mal ? '' : `${c}__maletin` },
      trazo('piel', `M329 ${pie - 40}h22v16h-22zM336 ${pie - 44}h8v4h-8z`),
      trazo('cierre', `M329 ${pie - 33}h22v1.6h-22z`),
    ),
  ];
}
function pantallas(en: string, mal: boolean, raiz: string): SVGElement[] {
  const azar = crearAzar(numeroDe(en));
  const lineas = (x: number, y: number, ancho: number, cuantas: number): string =>
    Array.from({ length: cuantas }, (_, i) => {
      const sangria = 4 * Math.floor(azar.siguiente() * 4);
      return `M${x + 8 + sangria} ${y + 11 + i * 8}h${(ancho - 24 - sangria) * (0.3 + 0.7 * azar.siguiente())}`;
    }).join('');
  const una = (x: number, y: number, ancho: number, alto: number, clase = ''): SVGElement =>
    svg(
      'g',
      { class: `${c}__pantalla ${clase}` },
      trazo('marco', `M${x - 4} ${y - 4}h${ancho + 8}v${alto + 8}h${-ancho - 8}z`),
      trazo('cristal', `M${x} ${y}h${ancho}v${alto}h${-ancho}z`),
      ...(mal
        ? [
            trazo(
              'aviso',
              `M${x + ancho / 2} ${y + alto / 2 - 22}l24 40h-48zm-2.5 14v13h5v-13zm0 17v5h5v-5z`,
            ),
          ]
        : [trazo('codigo', lineas(x, y, ancho, Math.floor((alto - 12) / 8)))]),
    );
  return [
    trazo('sala', `M0 0H${ANCHO}V${ALTO}H0z`),
    trazo('estante', `M24 30h92v128h-92zM524 30h92v128h-92z`),
    trazo(
      'luces',
      [0, 1, 2, 3, 4, 5]
        .flatMap((i) =>
          [34, 534].map((x) => `M${x} ${44 + i * 19}h4v4h-4zm9 0h4v4h-4zm9 0h4v4h-4z`),
        )
        .join(''),
    ),
    una(142, 40, 104, 74),
    una(262, 24, 126, 92),
    una(404, 40, 104, 74),
    trazo('mesa', `M112 142H532l18 ${ALTO - 142}H94z`),
    trazo('teclado', 'M268 146h112l5 9H263z'),
    enLaPared(en, 440, 126, raiz),
    // De espaldas, con los cascos puestos.
    trazo(
      'figura',
      `M325 78a25 27 0 0 1 25 27q0 16 -9 24q40 8 48 ${ALTO - 129}H261q8 -62 48 ${129 - ALTO + 9}q-9 -8 -9 -24a25 27 0 0 1 25 -27z`,
    ),
    trazo('cinta', 'M298 102q0 -28 27 -28t27 28'),
    trazo('cascos', 'M293 97h9v19h-9zM348 97h9v19h-9z'),
    ...(mal ? [trazo('rendija', `M600 0H${ANCHO}V${ALTO}H570z`)] : []),
  ];
}
function torres(en: string, mal: boolean, raiz: string): SVGElement[] {
  const torre = (x: number, h: number): string => {
    const [y, w] = [SUELO + 6 - h, h * 0.17];
    return `M${x - w} ${SUELO + 6}L${x - 4} ${y}h8L${x + w} ${SUELO + 6}M${x - w * 1.7} ${y + h * 0.18}H${x + w * 1.7}M${x - w * 1.5} ${y + h * 0.36}H${x + w * 1.5}M${x - w * 0.55} ${y + h * 0.55}L${x + w * 0.78} ${y + h * 0.8}M${x + w * 0.55} ${y + h * 0.55}L${x - w * 0.78} ${y + h * 0.8}M${x - w * 0.78} ${y + h * 0.8}L${x + w} ${SUELO + 6}M${x + w * 0.78} ${y + h * 0.8}L${x - w} ${SUELO + 6}`;
  };
  const pie = ALTO - 8;
  return [
    trazo('hierro', torre(96, 138) + torre(330, 150) + torre(560, 132)),
    trazo(
      'cable',
      `M0 74Q40 92 76 71Q200 110 300 61Q450 108 540 74Q600 92 ${ANCHO} 78M0 96Q50 112 78 96Q200 134 304 88Q450 130 542 98Q600 114 ${ANCHO} 100`,
    ),
    ...(mal
      ? []
      : [
          trazo(
            'chispa',
            'M330 60l-9 15h8l-5 17l17 -21h-9l8 -11zM300 58l-8 -6M356 54l9 -7M344 38l4 -9',
          ),
        ]),
    trazo('caseta', `M420 ${SUELO + 6}v-46h76v46z`),
    enLaPared(en, 440, SUELO - 34, raiz),
    trazo(
      'valla',
      `M0 ${pie}V${pie - 30}M${Array.from({ length: 33 }, (_, i) => `${i * 20} ${pie}v-30`).join('M')}M0 ${pie - 25}H${ANCHO}M0 ${pie - 8}H${ANCHO}`,
    ),
    trazo('figura', `${persona(238, pie, 62)}${persona(266, pie, 60)}`),
    trazo('mochila', `M225 ${pie - 40}h8v20h-8z`),
  ];
}
function furgoneta(en: string, mal: boolean, raiz: string): SVGElement[] {
  const pie = ALTO - 14;
  return [
    trazo('muro', `M380 ${SUELO + 6}V20H606V${SUELO + 6}z`),
    trazo(
      'ventana-apagada',
      'M400 38h28v34h-28zM556 38h28v34h-28zM400 92h28v34h-28zM556 92h28v34h-28z',
    ),
    trazo('ventana', 'M452 38h80v44h-80z'),
    trazo('figura', `${persona(478, 82, 36)}${persona(506, 82, 38)}`),
    trazo('balcon', 'M446 82h92v5h-92z'),
    enLaPared(en, 474, 94, raiz),
    ...[0, 1, 2].map((i) =>
      svg('path', {
        class: `${c}__onda`,
        d: `M${250 + i * 34} ${84 - i * 14}q${17 + i * 3} ${8 + i * 2} ${20 + i * 3} ${30 + i * 6}`,
        style: `animation-delay: ${i * 0.35}s`,
      }),
    ),
    trazo('furgoneta', `M60 ${pie}V92q0 -8 8 -8H226q8 0 12 7l18 34q24 4 28 12v${pie - 137}z`),
    trazo('franja', `M60 132H262l8 6H60z`),
    trazo('luna', 'M214 94h10l15 28h-25z'),
    trazo('rendija', `M92 96h70v${mal ? 60 : 2.4}h-70z`),
    ...(mal ? [trazo('figura', `${persona(112, 156, 52)}${persona(142, 156, 50)}`)] : []),
    trazo(
      'rueda',
      `M96 ${pie}m-17 0a17 17 0 0 1 34 0a17 17 0 0 1 -34 0zM238 ${pie}m-17 0a17 17 0 0 1 34 0a17 17 0 0 1 -34 0z`,
    ),
    trazo('plato', 'M168 66q22 24 46 6q-10 -30 -40 -28zM186 72v12h6V72zM190 58l16 -14'),
    trazo('foco', `M282 ${pie - 34}h6v9h-6z`),
  ];
}
function puente(en: string, con: string, raiz: string): SVGElement[] {
  const y = 134;
  const grupo = (x: number, sentido: 1 | -1, clase: string): SVGElement =>
    svg(
      'g',
      { class: `${c}__cruza ${c}__cruza--${clase}` },
      trazo('figura', [0, 1, 2].map((i) => persona(x - sentido * i * 24, y, 54 - i)).join('')),
    );
  return [
    trazo('agua', `M0 156H${ANCHO}V${ALTO}H0z`),
    trazo('reflejo', 'M150 176h60M380 184h90M250 190h40M520 172h50M40 186h50'),
    trazo(
      'arco',
      `M0 ${y}H${ANCHO}v24H604q-4 -14 -92 -14t-92 14H412q-4 -14 -92 -14t-92 14H220q-4 -14 -92 -14t-92 14H0z`,
    ),
    trazo(
      'pilar',
      `M212 ${y + 20}h16v${ALTO - y - 20}h-16zM412 ${y + 20}h16v${ALTO - y - 20}h-16z`,
    ),
    ...[120, 320, 520].flatMap((x) => [
      trazo('cono', `M${x - 5} 60L${x - 46} ${y}H${x + 46}L${x + 5} 60z`),
      trazo('poste', `M${x - 1.5} ${y}V52h3V${y}z`),
      trazo('bombilla', `M${x - 5} 50h10l3 9h-16z`),
    ]),
    svg('path', { class: `${c}__raya`, d: `M320 ${y + 1}v6` }),
    enElMastil(con, 26, raiz, 0, { arriba: 40, ancho: 44 }),
    enElMastil(en, ANCHO - 72, raiz, -0.7, { arriba: 40, ancho: 44 }),
    grupo(272, 1, 'uno'),
    grupo(368, -1, 'otro'),
    trazo(
      'baranda',
      `M0 ${y - 16}H${ANCHO}v2.4H0zM${Array.from({ length: 33 }, (_, i) => `${i * 20} ${y - 14}h1.8v14h-1.8z`).join('M')}`,
    ),
    trazo('niebla', `M-40 150q80 -22 180 -6t200 -4t190 2t170 -6v40H-40z`),
  ];
}
/** Los focos y el coche de la policía. */
function losDescubren(lugar: LugarNoche): SVGElement[] {
  if (lugar === 'pantallas') return [];
  const [x, y] = [lugar === 'furgoneta' ? 330 : 520, ALTO - 12];
  return [
    trazo('haz', `M-10 -6L236 ${ALTO}H342z`),
    trazo('haz', `M${ANCHO + 10} -6L300 ${ALTO}H410z`),
    trazo('coche', `M${x} ${y}v-15q0 -5 7 -6l14 -2l12 -13q3 -3 7 -3h28q5 0 8 4l9 13q11 1 11 8v14z`),
    trazo('luna', `M${x + 28} ${y - 23}l9 -10h11v10zM${x + 51} ${y - 23}v-10h14l8 10z`),
    trazo(
      'rueda',
      [22, 76].map((r) => `M${x + r - 8} ${y}a8 8 0 0 1 16 0a8 8 0 0 1 -16 0z`).join(''),
    ),
    trazo('sirena-roja', `M${x + 40} ${y - 44}h9v5h-9z`),
    trazo('sirena-azul', `M${x + 50} ${y - 44}h9v5h-9z`),
  ];
}

/** La noche de una operación. Es un adorno: lo que cuenta está escrito. */
export function escenaNoche({
  lugar,
  en,
  con = en,
  descubierta = false,
  falla = descubierta,
  raiz = './',
}: OpcionesNoche): SVGSVGElement {
  const id = `${c}-${++cuenta}`;
  const semilla = numeroDe(en);
  // (Un sabotaje que sale bien deja la ciudad sin luz.)
  const luces = lugar === 'torres' ? (falla ? 0.3 : 0) : 0.16;
  const { perfil, ventanas } = edificios(semilla, { ancho: [20, 46], alto: [24, 92] }, luces);
  const lunaEn =
    lugar === 'farola' ? 520 : lugar === 'torres' ? 214 : lugar === 'puente' ? 430 : 316;
  return svg(
    'svg',
    {
      class: c,
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-lugar': lugar,
      'data-descubierta': String(descubierta),
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        ...(descubierta ? ['#1a1626', '#4a2f3c'] : ['#0b1224', '#2b3a58']).map((color, i) =>
          svg('stop', { offset: i, 'stop-color': color }),
        ),
      ),
    ),
    svg('rect', { width: ANCHO, height: ALTO, fill: `url(#${id})` }),
    ...(lugar === 'pantallas'
      ? []
      : [
          svg('circle', { class: `${c}__luna-llena`, cx: lunaEn, cy: 34, r: 15 }),
          trazo('ciudad', perfil),
          trazo('luces-ciudad', ventanas),
          ...(lugar === 'puente'
            ? []
            : [svg('rect', { class: `${c}__suelo`, y: SUELO, width: ANCHO, height: 40 })]),
        ]),
    ...(lugar === 'farola'
      ? farola(en, descubierta, raiz)
      : lugar === 'pantallas'
        ? pantallas(en, descubierta, raiz)
        : lugar === 'torres'
          ? torres(en, falla, raiz)
          : lugar === 'furgoneta'
            ? furgoneta(en, descubierta, raiz)
            : puente(en, con, raiz)),
    ...(descubierta ? losDescubren(lugar) : []),
  ) as SVGSVGElement;
}
