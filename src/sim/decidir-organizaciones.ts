/**
 * Lo que pasa y lo que se decide en las organizaciones internacionales (Fase 61): las cuotas de cada mes y quién las dirige.
 * Quién está en cada una, en organizaciones.ts. Motor puro, sin interfaz.
 */
import { conDatos } from './acontecimientos';
import type { Azar } from './azar';
import { cambiarOrg, miembrosCadaDia } from './decidir-miembros';
import { propuestasCadaDia, propuestasCadaMes } from './decidir-propuestas';
import { pibNominal } from './economia';
import { eleccionesCadaDia, mesDeLosCargos } from './elecciones-organizaciones';
import { mesDelBancoMundial } from './banco-mundial';
import { mesDeLaDefensa } from './defensa-comun';
import { mesDeLosFondos } from './fondos-union';
import { mesDelLimite } from './limite-gasto';
import type { Sistema } from './motor';
import {
  cuandoAcaba,
  cuotaDe,
  FICHAS_ORG,
  ORGS,
  orgsDe,
  quienDirige,
  siguienteTurno,
  votantesDe,
  type Org,
} from './organizaciones';
import type { Partida } from './partida';
import { opinionEntre } from './relaciones';

/** A quién elegirían los miembros para dirigirla, sin contar con el jugador. */
export function aQuienElegirian(partida: Partida, org: Org, azar: Azar): string {
  const votan = votantesDe(partida, org).filter((id) => conDatos(partida.paises[id]));
  const hoy = quienDirige(partida, org).pais;
  const nota = (id: string): number => {
    const { economia } = partida.paises[id]!;
    const cerca = votan
      .slice(0, 40)
      .reduce((n, otro) => n + (otro === id ? 0 : opinionEntre(partida, otro, id)), 0);
    return (
      cerca / Math.max(1, Math.min(40, votan.length)) +
      3 * Math.log10(economia ? pibNominal(economia) : 1) +
      (id === hoy ? 6 : 0) +
      22 * azar.siguiente()
    );
  };
  return votan
    .filter((id) => id !== partida.jugador.paisId || id === hoy)
    .map((id) => ({ id, n: nota(id) }))
    .reduce((a, b) => (b.n > a.n ? b : a), { id: hoy, n: -Infinity }).id;
}
function acabanLosMandatos(partida: Partida, fecha: string, azar: Azar): void {
  for (const org of ORGS) {
    const { hasta } = quienDirige(partida, org);
    if (hasta >= fecha) continue;
    // (Lo normal es que ya se haya votado; si no, por venir de una partida anterior o por una salida, se escoge ahora.)
    const pais = FICHAS_ORG[org].dirige.turno.length
      ? (siguienteTurno(partida, org) ?? quienDirige(partida, org).pais)
      : (partida.organizaciones?.[org]?.sigue ?? aQuienElegirian(partida, org, azar));
    cambiarOrg(partida, org, {
      dirige: { pais, hasta: cuandoAcaba(org, hasta) },
      sigue: undefined,
    });
  }
}
/** Lo que paga un país al mes por todas en las que está (dólares). */
export const loQuePagaEnCuotas = (partida: Partida, pais: string): number =>
  orgsDe(partida, pais).reduce((n, org) => n + cuotaDe(partida, org, pais), 0);

export const sistemaOrganizaciones: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      miembrosCadaDia(partida, fecha);
      eleccionesCadaDia(partida, fecha, azar);
      acabanLosMandatos(partida, fecha, azar);
      propuestasCadaDia(partida, fecha, azar);
    }
    if (ritmo !== 'mensual') continue;
    propuestasCadaMes(partida, azar);
    mesDeLosCargos(partida);
    mesDeLosFondos(partida, azar);
    mesDelLimite(partida, azar);
    mesDeLaDefensa(partida);
    mesDelBancoMundial(partida, azar);
    for (const [pais, estado] of Object.entries(partida.paises))
      if (conDatos(estado)) estado.tesoreria -= loQuePagaEnCuotas(partida, pais);
  }
};
