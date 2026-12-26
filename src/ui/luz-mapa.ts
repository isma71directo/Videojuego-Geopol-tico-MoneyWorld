/**
 * La red eléctrica en el mapa pequeño de las regiones (Fase 46): cada línea con el color de lo llena que va, y con
 * puntos que van de donde sobra electricidad a donde se gasta, más deprisa cuanto más pasa.
 */
import type { LineaDeHoy } from '../sim/red-electrica';
import { svg } from './componentes/graficos';
import type { PuntoPantalla } from './contagio-mapa';
import './estilos/red-electrica.css';

/** Lo que se dibuja de una línea: el sentido de «pasa» es de «a» a «b». */
export type LineaDibujada = Pick<LineaDeHoy, 'a' | 'b' | 'mw' | 'pasa' | 'llena'> & {
  /** Se está haciendo o ampliando. */
  obras?: boolean;
};
export const CARGAS = ['holgada', 'cargada', 'llena'] as const;
export type Carga = (typeof CARGAS)[number];
/** Holgada, cargada (desde el 70 %) o llena (desde el 95 %). */
export const cargaDe = (llena: number): Carga =>
  llena >= 0.95 ? 'llena' : llena >= 0.7 ? 'cargada' : 'holgada';

export function ponerLuz(
  dibujo: SVGElement,
  lineas: readonly LineaDibujada[],
  punto: (region: string) => PuntoPantalla | undefined,
  unidad: number,
): void {
  const capa = svg('g', { class: 'luz' });
  const nudos = new Set<string>();
  const mayor = Math.max(1, ...lineas.map((l) => l.mw));
  for (const { a, b, mw, pasa, llena, obras } of lineas) {
    if (!(mw > 0) && !obras) continue;
    const [p, q] = pasa < 0 ? [punto(b), punto(a)] : [punto(a), punto(b)];
    if (!p || !q) continue;
    nudos.add(a).add(b);
    const d = `M${p[0].toFixed(2)} ${p[1].toFixed(2)}L${q[0].toFixed(2)} ${q[1].toFixed(2)}`;
    const grueso = unidad * (0.35 + 0.75 * Math.sqrt(mw / mayor));
    const largo = Math.hypot(q[0] - p[0], q[1] - p[1]) / unidad;
    const grupo = svg(
      'g',
      { 'data-carga': cargaDe(llena), ...(obras ? { 'data-obras': '' } : {}) },
      svg('path', { d, class: 'luz__linea', 'stroke-width': grueso }),
    );
    if (mw > 0 && llena > 0.02) {
      const corre = svg('path', { d, class: 'luz__pasa', 'stroke-width': grueso, pathLength: 1 });
      // (Un punto cada seis anchos, más o menos, y más deprisa si va llena.)
      const cada = 1 / Math.max(1, Math.round(largo / 6));
      corre.style.strokeDasharray = `${Math.min(0.04, 0.25 * cada)} ${cada - Math.min(0.04, 0.25 * cada)}`;
      corre.style.setProperty('--cada', String(cada));
      corre.style.animationDuration = `${(2.6 - 1.7 * Math.min(1, llena)).toFixed(2)}s`;
      grupo.append(corre);
    }
    capa.append(grupo);
  }
  for (const id of nudos) {
    const [x, y] = punto(id)!;
    capa.append(svg('circle', { class: 'luz__nudo', cx: x, cy: y, r: unidad * 0.6 }));
  }
  dibujo.append(capa);
}
