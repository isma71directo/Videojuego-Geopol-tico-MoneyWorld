/**
 * Sistema de los bancos (Fase 28): cada mes, después de las monedas y antes de la economía. La IA revisa
 * su regulación, los bancos prestan y cobran, cambia el precio de la vivienda y estallan las burbujas.
 */
import { avisar, conDatos, ocurrir } from './acontecimientos';
import type { Azar } from './azar';
import { burbujaDe, mesDeLaBanca, riesgoDeEstallido } from './banca';
import config from './config/banca.json';
import { golpearSector } from './economia';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { regularComoIa } from './regulacion';
import { atender } from './respuestas';

const e = config.estallido;

/** Estalla la burbuja de la vivienda: los precios caen durante meses y se para la construcción. */
export function estallarBurbuja(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return;
  const { vivienda } = estado.banca;
  const burbuja = burbujaDe(vivienda);
  vivienda.caida = {
    meses: e.meses,
    ritmo: Math.exp((-e.caida * burbuja) / (e.meses / 12)) - 1,
  };
  golpearSector(
    estado.economia,
    'construccion',
    Math.min(e.maximoConstruccion, e.construccion * burbuja),
    e.aParoEstructural,
  );
  const intensidad = 2 + e.intensidad.filter((desde) => burbuja >= desde).length;
  const hecho = ocurrir(partida, { tipo: 'crisisVivienda', pais, fecha, lugar: 0, intensidad });
  if (!hecho) return;
  atender(partida, hecho, azar);
  if (pais === partida.jugador.paisId) avisar(partida, hecho);
}

export const sistemaBanca: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      const { banca, economia } = estado;
      if (!banca || !economia) continue;
      if (pais !== partida.jugador.paisId) regularComoIa(partida, pais, azar);
      mesDeLaBanca(banca, economia);
      if (azar.probabilidad(1 - Math.pow(1 - riesgoDeEstallido(banca, economia), 1 / 12))) {
        estallarBurbuja(partida, pais, paso.fecha, azar);
      }
    }
  }
};
