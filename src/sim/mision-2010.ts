/**
 * La misión que la OTAN ya tenía en Afganistán en 2010 (Fase 62, tarea f62-t2): cada miembro tenía allí sus soldados, y se pueden
 * dejar, reducir, retirar o aumentar. Lo que ya costaba está en las cuentas del país: solo se nota lo que cambia.
 */
import config from './config/defensa-comun.json';
import votos from './config/votos-organizaciones.json';
import type { MisionPaz } from './decidir-propuestas';
import { esMiembro } from './organizaciones';
import type { Partida } from './partida';

const { mision2010: M } = config;
const SOLDADOS = M.soldados as Readonly<Record<string, number>>;

export function misionDe2010(partida: Partida): MisionPaz {
  const pais = partida.jugador.paisId;
  const { org, en, nivel, desde, hasta } = M;
  const suyos = esMiembro(partida, 'otan', pais) ? SOLDADOS[pais] : undefined;
  return {
    ...{ id: 'mision-2010', org: org as 'otan', en, nivel, desde, hasta },
    ...{ soldados: suyos ? M.base : 0, tenia: suyos ?? 0 },
  };
}
/** Cuántos soldados son cada nivel en una misión. */
export const soldadosDeLaMision = ({ tenia }: Pick<MisionPaz, 'tenia'>): readonly number[] =>
  tenia === undefined
    ? votos.mision.soldados
    : M.niveles.map((x) => {
        const n = x * (tenia || M.otros);
        return n >= 1000 ? 100 * Math.round(n / 100) : 10 * Math.round(n / 10);
      });
/** El nivel que ya estaba en las cuentas del país. */
export const nivelDeAntes = ({ tenia }: Pick<MisionPaz, 'tenia'>): number => (tenia ? M.base : 0);
/** La probabilidad de que haya bajas propias en un mes. */
export function bajasEnUnMes(m: MisionPaz): number {
  const n = soldadosDeLaMision(m)[m.soldados ?? 0]!;
  const suyas = (votos.mision.bajas * n) / 1000;
  return m.tenia === undefined ? suyas : Math.min(M.bajas, suyas);
}
