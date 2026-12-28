/**
 * Sistema de los bancos (Fase 28): cada mes, después de las monedas y antes de la economía. La IA revisa
 * su regulación, los bancos prestan y cobran, cambia el precio de la vivienda, estallan las burbujas y
 * se abre la crisis de cada banco que se queda sin capital, que puede contagiarse a otros países. Al
 * final, suben o bajan las bolsas.
 */
import { avisar, conDatos, ocurrir } from './acontecimientos';
import type { Azar } from './azar';
import { publicaComoIa } from './banca-publica';
import { burbujaDe, mesDeLaBanca, riesgoDeEstallido } from './banca';
import { mesDeLasBolsas } from './bolsa';
import { anotarHuida, centroComoIa, ponerAlDiaElCentro } from './centro-financiero';
import config from './config/banca.json';
import { contagiarSucesos } from './contagio';
import { abrirBanco, empezarCrisisBancarias } from './crisis-bancaria';
import { acordarComoIa, anotarFinal } from './credito-dirigido';
import { golpearSector } from './economia';
import { sumarMeses } from './efectos';
import { cobrarDividendos, invertirComoIa } from './inversion';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { cobrarPrestamos, primaDeLaGarantia, protegerComoIa } from './politica-bancaria';
import { regularComoIa } from './regulacion';
import { atender } from './respuestas';
import { participarComoIa } from './socio-bancos';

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
    contagiarSucesos(partida, sumarMeses(paso.fecha, -1), paso.fecha);
    for (const [pais, estado] of Object.entries(partida.paises)) {
      const { banca, economia } = estado;
      if (!banca || !economia) continue;
      if (pais !== partida.jugador.paisId) regularComoIa(partida, pais, azar);
      ponerAlDiaElCentro(partida, pais);
      const acuerdos = banca.acuerdos?.filter((a) => a.meses > 0) ?? [];
      // (Lo que ganan o pierden los bancos públicos es del Estado.)
      estado.tesoreria +=
        mesDeLaBanca(banca, economia, estado.orgs?.bancos) * economia.nivelPrecios;
      for (const a of acuerdos) if (a.meses === 0) anotarFinal(partida, pais, paso.fecha, a);
      anotarHuida(partida, pais, paso.fecha);
      cobrarPrestamos(partida, pais, paso.fecha);
      if (banca.garantia && estado.mercado && conDatos(estado)) {
        estado.mercado.recargo = Math.max(estado.mercado.recargo, primaDeLaGarantia(estado));
      }
      if (azar.probabilidad(1 - Math.pow(1 - riesgoDeEstallido(banca, economia), 1 / 12))) {
        estallarBurbuja(partida, pais, paso.fecha, azar);
      }
      empezarCrisisBancarias(partida, pais, paso.fecha, azar);
      abrirBanco(banca, azar);
      cobrarDividendos(partida, pais);
      if (pais === partida.jugador.paisId) continue;
      protegerComoIa(partida, pais, azar);
      publicaComoIa(partida, pais, azar);
      acordarComoIa(partida, pais, azar);
      participarComoIa(partida, pais, azar);
      centroComoIa(partida, pais, azar);
      invertirComoIa(partida, pais, azar);
    }
    mesDeLasBolsas(partida, paso.fecha, azar);
  }
};
