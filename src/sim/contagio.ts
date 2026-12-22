/**
 * El contagio de una crisis (tarea f28-t2, GDD 6.1): lo que pierden los bancos de los demás países por
 * el dinero que tienen en uno en el que cae un banco, que deja de pagar su deuda o cuya moneda se
 * hunde. Cuanto más dinero tienen allí, más pierden.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/crisis-bancaria.json («contagio»).
 */
import { avisar, conDatos, type Acontecimiento } from './acontecimientos';
import { sumar, type Banca } from './banca';
import { golpearCentro } from './centro-financiero';
import config from './config/crisis-bancaria.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza } from './economia';
import type { Partida } from './partida';

const c = config.contagio;

/** Lo que los bancos de un país tienen en otro (dólares de 2010). */
export const dineroEn = (banca: Pick<Banca, 'bancos' | 'exposicion'>, pais: string): number =>
  (banca.exposicion[pais] ?? 0) * sumar(banca.bancos, (b) => b.exterior);

/** Quita `dinero` de lo que tienen en un país, y pierden `perdida` de ello. */
export function quitarDe(banca: Banca, pais: string, dinero: number, perdida: number): void {
  const fuera = sumar(banca.bancos, (b) => b.exterior);
  if (!(fuera > 0) || !(dinero > 0)) return;
  for (const b of banca.bancos) {
    const parte = b.exterior / fuera;
    b.exterior -= dinero * parte;
    b.capital -= perdida * parte;
  }
  // (Lo que tienen en los demás países no cambia; cambia el reparto.)
  const queda = Math.max(0, dineroEnBruto(banca, pais, fuera) - dinero);
  const total = fuera - dinero;
  for (const id of Object.keys(banca.exposicion)) {
    const suyo = id === pais ? queda : dineroEnBruto(banca, id, fuera);
    banca.exposicion[id] = total > 0 ? suyo / total : 0;
  }
}
const dineroEnBruto = (banca: Banca, pais: string, fuera: number): number =>
  (banca.exposicion[pais] ?? 0) * fuera;

/**
 * Los bancos de fuera pierden `parte` (tanto por uno) del dinero que tenían en `hecho.pais`. Quedan
 * anotados en el hecho los que más pierden, y es noticia en los países que lo notan mucho.
 */
export function contagiar(partida: Partida, hecho: Acontecimiento, parte: number): void {
  const origen = hecho.pais;
  const pierden: { pais: string; dinero: number }[] = [];
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const { banca } = estado;
    if (pais === origen || !banca || !conDatos(estado)) continue;
    const pierde = dineroEn(banca, origen) * Math.min(1, parte);
    const capital = sumar(banca.bancos, (b) => Math.max(0, b.capital));
    if (!(pierde > 0)) continue;
    quitarDe(banca, origen, pierde, pierde);
    const golpe = capital > 0 ? pierde / capital : 1;
    golpearCentro(banca, estado.economia, golpe);
    if (golpe < c.contar) continue;
    const dinero = Math.round(pierde * estado.economia.nivelPrecios);
    pierden.push({ pais, dinero });
    cambiarConfianza(estado.economia, -c.confianza * Math.min(1, golpe));
    if (golpe < c.noticia) continue;
    const nota = anotarDecision(partida, pais, 'contagio', { fecha: partida.fecha, dinero });
    nota.para = { pais: origen, hecho: hecho.id, tipo: hecho.tipo };
    if (pais === partida.jugador.paisId) avisar(partida, nota, true);
  }
  if (pierden.length === 0) return;
  hecho.contagia = pierden.sort((a, b) => b.dinero - a.dinero).slice(0, c.maximo);
}

/** El contagio de lo que ha pasado desde el mes anterior: un país que no paga o una moneda hundida. */
export function contagiarSucesos(partida: Partida, desde: string, hasta: string): void {
  for (const estado of Object.values(partida.paises)) {
    for (const hecho of (estado.historial ?? []).slice()) {
      if (hecho.fecha < desde || hecho.fecha >= hasta || hecho.contagia) continue;
      if (hecho.tipo === 'impago') contagiar(partida, hecho, c.impago);
      else if (hecho.tipo === 'monedaHundida') {
        contagiar(partida, hecho, c.monedaHundida * Math.abs(hecho.moneda?.caida ?? 0));
      }
    }
  }
}
