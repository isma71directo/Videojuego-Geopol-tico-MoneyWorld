/** Un mosaico: cada parte ocupa una superficie según lo que vale. Solo las cuentas; lo dibuja cada pantalla. */
export interface Tesela<T> {
  de: T;
  /** En tantos por uno del ancho y del alto. */
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/**
 * Reparte un rectángulo de `ancho` × `alto` entre las partes, lo más cuadradas que se pueda (Bruls, Huizing y Van Wijk).
 * Las de cero no salen.
 */
export function repartirMosaico<T>(
  partes: readonly { de: T; vale: number }[],
  ancho: number,
  alto: number,
): Tesela<T>[] {
  const lista = partes.filter((p) => p.vale > 0).sort((a, b) => b.vale - a.vale);
  const total = lista.reduce((n, p) => n + p.vale, 0);
  if (!(total > 0) || !(ancho > 0) || !(alto > 0)) return [];
  const escala = (ancho * alto) / total;
  const areas = lista.map((p) => p.vale * escala);
  const sale: Tesela<T>[] = [];
  let [x, y, w, h] = [0, 0, ancho, alto];
  /** Lo alargada que queda la peor de una fila. */
  const peor = (fila: readonly number[], lado: number): number => {
    const suma = fila.reduce((n, a) => n + a, 0);
    const [mayor, menor] = [Math.max(...fila), Math.min(...fila)];
    return Math.max((lado ** 2 * mayor) / suma ** 2, suma ** 2 / (lado ** 2 * menor));
  };
  let desde = 0;
  while (desde < areas.length) {
    const lado = Math.min(w, h);
    let hasta = desde + 1;
    while (
      hasta < areas.length &&
      peor(areas.slice(desde, hasta + 1), lado) <= peor(areas.slice(desde, hasta), lado)
    ) {
      hasta += 1;
    }
    const fila = areas.slice(desde, hasta);
    const suma = fila.reduce((n, a) => n + a, 0);
    const grueso = suma / lado;
    let va = 0;
    fila.forEach((area, i) => {
      const largo = area / grueso;
      const enColumna = w >= h;
      sale.push({
        de: lista[desde + i]!.de,
        x: (enColumna ? x : x + va) / ancho,
        y: (enColumna ? y + va : y) / alto,
        ancho: (enColumna ? grueso : largo) / ancho,
        alto: (enColumna ? largo : grueso) / alto,
      });
      va += largo;
    });
    if (w >= h) {
      x += grueso;
      w -= grueso;
    } else {
      y += grueso;
      h -= grueso;
    }
    desde = hasta;
  }
  return sale;
}
