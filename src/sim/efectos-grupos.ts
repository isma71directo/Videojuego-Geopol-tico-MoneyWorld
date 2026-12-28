/**
 * Lo que hacen los grupos sociales según lo contentos que están (tarea f63-t2): descontentos, trabajan
 * peor, invierten menos, se van del país o protestan; contentos, al revés (y se nota menos).
 *
 * Solo cuenta lo que cambia desde 2010: en 2010 nadie nota nada. Motor puro, sin interfaz; parámetros
 * en src/sim/config/grupos.json («hacen»).
 */
import type { PaisConDatos } from './acontecimientos';
import deLaEconomia from './config/economia.json';
import config from './config/grupos.json';
import { golpear, moverSectores } from './economia';
import type { Grupo } from './grupos';
import { MINISTERIOS, type Ministerio } from './presupuesto';

const { hacen: H, grupos } = config;
const GRUPOS = Object.keys(grupos) as Grupo[];

export const QUE_HACEN = ['produce', 'campo', 'consume', 'invierte', 'servicios', 'seVan'] as const;
export type QueHacen = (typeof QUE_HACEN)[number];
type Efectos = Partial<Record<QueHacen, readonly [mal: number, bien: number]>> & {
  ministerios?: readonly Ministerio[];
};
export const HACE = H as unknown as Readonly<Partial<Record<Grupo, Efectos>>>;

/** Lo que ya se ha llevado a la economía, y las protestas de más. */
export interface LoQueHacen {
  produce: number;
  campo: number;
  /** El malestar que añaden los grupos muy descontentos (puede ser negativo, si están mejor que en 2010). */
  malestar: number;
  /** Las personas de más que se van cada año. */
  seVan: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
/** De −1 (muy descontento) a 1 (muy contento); entre los dos límites, 0. */
export const animoDe = (contento: number): number =>
  contento < H.mal
    ? -entre((H.mal - contento) / H.mal, 0, 1)
    : contento > H.bien
      ? entre((contento - H.bien) / (100 - H.bien), 0, 1)
      : 0;
const suyo = ([mal, bien]: readonly [number, number], contento: number): number => {
  const animo = animoDe(contento);
  return animo < 0 ? -animo * mal : animo * bien;
};

type ConGrupos = PaisConDatos & { grupos: NonNullable<PaisConDatos['grupos']> };

/** Lo que hace hoy un grupo de más o de menos que en 2010. */
export function loQueHace(estado: ConGrupos, grupo: Grupo, que: QueHacen): number {
  const efecto = HACE[grupo]?.[que];
  if (!efecto) return 0;
  const { contento, base } = estado.grupos;
  return suyo(efecto, contento[grupo]) - suyo(efecto, base.contento[grupo]);
}
const entreTodos = (estado: ConGrupos, que: QueHacen, veces: (g: Grupo) => number = () => 1) =>
  GRUPOS.reduce((t, g) => t + loQueHace(estado, g, que) * veces(g), 0);

/** Lo que añaden a las protestas los grupos descontentos, frente a 2010. */
export function malestarDe(estado: ConGrupos, pesos: Readonly<Record<Grupo, number>>): number {
  const { contento, base } = estado.grupos;
  return GRUPOS.reduce(
    (t, g) =>
      t +
      H.malestar *
        pesos[g] *
        (Math.max(0, -animoDe(contento[g])) - Math.max(0, -animoDe(base.contento[g]))),
    0,
  );
}

/** Un mes: se nota en lo que se produce, en lo que se invierte, en los servicios y en quién se va. */
export function hacerNotar(
  estado: PaisConDatos,
  cuantos: Readonly<Record<Grupo, number>>,
  pesos: Readonly<Record<Grupo, number>>,
): void {
  if (!estado.grupos) return;
  const conGrupos = estado as ConGrupos;
  const { economia, presupuesto } = estado;
  const antes = estado.grupos.hacen ?? { produce: 0, campo: 0, malestar: 0, seVan: 0 };
  const [produce, campo] = [entreTodos(conGrupos, 'produce'), entreTodos(conGrupos, 'campo')];
  if (produce !== antes.produce || campo !== antes.campo) {
    const todos = (1 + produce) / (1 + antes.produce);
    const suelo = (1 + campo) / (1 + antes.campo);
    moverSectores(economia, (sector) => (sector === 'agricultura' ? todos * suelo : todos));
  }
  const invierte = entreTodos(conGrupos, 'invierte');
  if (invierte) golpear(economia, { capital: invierte / 12, productividad: 0, trabajo: 0 });
  const consume = entreTodos(conGrupos, 'consume');
  if (consume) {
    // (La confianza vuelve sola a su sitio: cada mes se la empuja un poco.)
    const { minimo, maximo } = deLaEconomia.confianza;
    economia.confianzaConsumidores = entre(
      economia.confianzaConsumidores + consume / 12,
      minimo,
      maximo,
    );
  }
  const { servicios } = presupuesto;
  if (servicios) {
    const puntos: Partial<Record<Ministerio, number>> = {};
    for (const g of GRUPOS) {
      const n = loQueHace(conGrupos, g, 'servicios');
      if (n) for (const m of HACE[g]!.ministerios ?? MINISTERIOS) puntos[m] = (puntos[m] ?? 0) + n;
    }
    if (Object.keys(puntos).length > 0) servicios.grupos = puntos;
    else delete servicios.grupos;
  }
  const seVan = Math.round(entreTodos(conGrupos, 'seVan', (g) => cuantos[g])) + 0;
  estado.grupos.hacen = { produce, campo, malestar: malestarDe(conGrupos, pesos), seVan };
}
