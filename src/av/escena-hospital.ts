/**
 * La sala de espera de un hospital (tarea f39-t4): el mostrador, el reloj, el panel de turnos y quienes esperan. Con
 * listas de espera más largas hay más gente, sentada y de pie, y el reloj corre más; si faltan médicos, hay
 * consultas con la luz apagada. Dibujada con código.
 */
import { crearAzar, type Azar } from '../sim/azar';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import '../ui/estilos/escena-hospital.css';

export const ANCHO_HOSPITAL = 640;
export const ALTO_HOSPITAL = 150;
const SUELO = 126;
/** Las sillas y los que caben de pie. */
const SILLAS = 11;
const DE_PIE = 16;
const PUERTAS = 4;

export interface DatosEscenaHospital {
  pais: string;
  /** La espera, frente a la de 2010 (veces). */
  espera: number;
  /** Los puestos sin cubrir (tanto por uno). */
  vacantes: number;
}
const n1 = (n: number): string => n.toFixed(1);

/** Cuántos esperan: con las listas de 2010, media sala. */
export const cuantosEsperan = ({ espera }: Pick<DatosEscenaHospital, 'espera'>): number =>
  Math.max(1, Math.min(SILLAS + DE_PIE, Math.round(6 * espera ** 1.1)));

/** Las consultas abiertas, de cuatro. */
export const consultasAbiertas = ({ vacantes }: Pick<DatosEscenaHospital, 'vacantes'>): number =>
  Math.max(1, Math.round(PUERTAS * (1 - Math.min(1, 3 * vacantes))));

const TONOS = ['#6f86a8', '#8a6f86', '#5f8a80', '#9a8462', '#7a7fa6', '#a06b62'];

/** Alguien sentado. */
const sentado = (x: number): string =>
  `M${n1(x)} 84a5 5.4 0 1 0 .1 0zM${n1(x - 6)} 97q6 -3.5 12 0l1.5 13h8.5v16h-4v-11.5h-14.5q-4 0 -3.8 -4z`;
/** Alguien de pie. */
function dePie(x: number, y: number, alto: number): string {
  const n = (v: number): string => n1((v * alto) / 44);
  return (
    `M${n1(x)} ${y}m${n(-6)} 0l${n(1)} ${n(-22)}q${n(-1)} ${n(-10)} ${n(5)} ${n(-11)}q${n(6)} ${n(1)} ${n(5)} ${n(11)}l${n(1)} ${n(22)}h${n(-4)}l${n(-2)} ${n(-14)}l${n(-2)} ${n(14)}z` +
    `M${n1(x)} ${n1(y - alto)}a${n(4.6)} ${n(4.9)} 0 1 0 .1 0z`
  );
}
const persona = (d: string, azar: Azar): SVGElement =>
  svg('path', {
    class: 'escena-hospital__persona',
    style: `animation-delay: ${n1(-azar.siguiente() * 5)}s`,
    fill: TONOS[Math.floor(azar.siguiente() * TONOS.length)]!,
    d,
  });

/** La sala de espera. Es un adorno: lo que cuenta está escrito. */
export function escenaHospital(datos: DatosEscenaHospital): SVGSVGElement {
  const azar = crearAzar(numeroDe(`hospital-${datos.pais}`));
  const esperan = cuantosEsperan(datos);
  const abiertas = consultasAbiertas(datos);
  const sillas = Array.from({ length: SILLAS }, (_, i) => 190 + i * 26);
  // (Se sientan salteados, y siempre en el mismo orden.)
  const orden = sillas.map((x, i) => [x, (i * 5) % SILLAS] as const).sort((a, b) => a[1] - b[1]);
  const enPie = Math.max(0, esperan - SILLAS);
  return svg(
    'svg',
    {
      class: 'escena-hospital',
      viewBox: `0 0 ${ANCHO_HOSPITAL} ${ALTO_HOSPITAL}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-esperan': esperan,
    },
    svg('rect', { class: 'escena-hospital__pared', width: ANCHO_HOSPITAL, height: SUELO }),
    svg('path', {
      class: 'escena-hospital__zocalo',
      d: `M0 ${SUELO - 26}H${ANCHO_HOSPITAL}V${SUELO}H0z`,
    }),
    svg('path', {
      class: 'escena-hospital__suelo',
      d: `M0 ${SUELO}H${ANCHO_HOSPITAL}V${ALTO_HOSPITAL}H0z`,
    }),
    // El mostrador, con su cruz y quien atiende.
    svg('path', {
      class: 'escena-hospital__cruz',
      d: 'M66 24h12v12h12v12h-12v12h-12v-12h-12v-12h12z',
    }),
    svg('path', {
      class: 'escena-hospital__bata',
      d: 'M72 74a6 6.4 0 1 0 .1 0zM62 104q0 -14 10 -15q10 1 10 15z',
    }),
    svg('path', {
      class: 'escena-hospital__mostrador',
      d: `M22 ${SUELO}V98H128V${SUELO}zM16 92h118v7H16z`,
    }),
    // Las consultas: con la luz encendida, las que atienden.
    ...Array.from({ length: PUERTAS }, (_, i) => {
      const x = 494 + i * 36;
      return svg(
        'g',
        { class: 'escena-hospital__consulta', 'data-abierta': String(i < abiertas) },
        svg('path', { class: 'escena-hospital__puerta', d: `M${x} ${SUELO}V66h26v${SUELO - 66}z` }),
        svg('path', { class: 'escena-hospital__cristal', d: `M${x + 6} 74h14v18h-14z` }),
        svg('circle', { class: 'escena-hospital__piloto', cx: x + 13, cy: 58, r: 3.4 }),
      );
    }),
    // El panel de turnos y el reloj.
    svg('path', { class: 'escena-hospital__panel', d: 'M238 22h92v30h-92z' }),
    svg('path', {
      class: 'escena-hospital__turno',
      d: 'M248 30h34v5h-34zM248 40h24v5h-24zM296 30h24v15h-24z',
    }),
    svg('circle', { class: 'escena-hospital__reloj', cx: 400, cy: 38, r: 15 }),
    svg('path', { class: 'escena-hospital__hora', d: 'M400 38v-6.5' }),
    svg('path', {
      class: 'escena-hospital__aguja',
      style: `animation-duration: ${n1(Math.max(1.2, 9 / Math.max(0.3, datos.espera)))}s`,
      d: 'M400 38v-11',
    }),
    // Las sillas y quienes esperan.
    svg('path', {
      class: 'escena-hospital__sillas',
      d: sillas.map((x) => `M${x - 9} 92h3v18h17v4h-3v12h-2.4v-12h-12v12h-2.6z`).join(''),
    }),
    ...orden.slice(0, Math.min(SILLAS, esperan)).map(([x]) => persona(sentado(x), azar)),
    ...Array.from({ length: enPie }, (_, i) => {
      const x = 148 + ((i * 0.618) % 1) * 350;
      return persona(dePie(x, 136 + (i % 3) * 4, 46 + azar.siguiente() * 6), azar);
    }),
  );
}
