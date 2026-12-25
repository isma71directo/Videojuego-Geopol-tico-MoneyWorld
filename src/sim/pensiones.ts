/**
 * Las pensiones (Fase 38): la edad de jubilación, lo que se cobra al jubilarse, cuántos mayores tienen
 * pensión, el reparto o las cuentas de cada trabajador y el fondo de reserva.
 *
 * Cada país empieza con su sistema de 2010 y solo cuenta lo que se cambia:
 *
 * - **La edad:** sube o baja unos meses cada año. Con más, hay menos pensionistas y más trabajadores; a los
 *   mayores y a los sindicatos no les gusta.
 * - **Lo que se cobra:** solo cambia para quienes se jubilan desde entonces. Bajarlo ahorra despacio.
 * - **Las cuentas (capitalización):** una parte de las cotizaciones deja de pagar las pensiones de hoy, que hay
 *   que seguir pagando; con los años, cada trabajador cobra de lo suyo, según vaya la bolsa.
 * - **El fondo de reserva:** se mete dinero en los años buenos para sacarlo en los malos.
 *
 * La subida de cada enero se decide en el presupuesto del Ministerio de Trabajo. La ley está en
 * ley-pensiones.ts. Motor puro; parámetros en src/sim/config/pensiones.json.
 */
import config from './config/pensiones.json';
import { enEdadDeTrabajar, mayores, proyectar, type Demografia } from './demografia';
import { golpear, pibNominal } from './economia';
import type { Agente } from './laboral';
import type { EstadoPais, Partida } from './partida';
import { totalIngresos } from './presupuesto';

const {
  inicio,
  limites,
  ritmo: R,
  gasto: G,
  trabajo: T,
  fondo: F,
  ahorroPrivado,
  animo: A,
  ley: W,
} = config;

export interface PoliticaPensiones {
  /** La edad de jubilación (años). */
  edad: number;
  /** Lo que se cobra al jubilarse, frente al último salario (tanto por uno). */
  cuantia: number;
  /** La parte de los mayores que tiene pensión (tanto por uno). */
  cobertura: number;
  /** La parte de las cotizaciones de pensiones que va a la cuenta de cada trabajador (tanto por uno). */
  cuentas: number;
  /** Lo que se mete al año en el fondo de reserva, frente a los ingresos del Estado (negativo: se saca). */
  ahorro: number;
}
export type MedidaPensiones = keyof PoliticaPensiones;
export const MEDIDAS_PENSIONES = Object.keys(limites) as MedidaPensiones[];
export type CambioPensiones = Partial<PoliticaPensiones>;

/** Lo que ya funciona: las reformas se notan poco a poco. */
export interface PensionesHoy {
  edad: number;
  /** Lo que cobran de media los pensionistas, frente a su salario. */
  cuantia: number;
  cobertura: number;
  /** La parte de las pensiones que pagan las cuentas de los trabajadores, además de lo de 2010. */
  cuentas: number;
}

export interface Pensiones {
  politica: PoliticaPensiones;
  hoy: PensionesHoy;
  /** El fondo de reserva (dólares). */
  fondo: number;
  /** La satisfacción de los mayores (0 a 100). */
  animo: number;
  /** Los que siguen trabajando por la edad de jubilación, frente a todos los que trabajan (tanto por uno). */
  trabajo: number;
  /** Lo que ya ha cambiado el gasto en pensiones por las reformas (veces el de 2010). */
  puesto: number;
  /** Desde cuándo está la última reforma. */
  desde?: string;
  /** La reforma que se prepara para negociarla y con quién se ha pactado (src/sim/pactos.ts). */
  borrador?: CambioPensiones;
  pactos?: Partial<Record<Agente, { cambio: CambioPensiones; hasta: string }>>;
  /** El sistema de 2010, y lo que se cobraba entonces por cada mayor (dólares de 2010). */
  base: PensionesHoy & { ahorro: number; porMayor: number; sanidad: number };
}

export type EstadoConPensiones = Pick<EstadoPais, 'economia' | 'presupuesto' | 'demografia'> & {
  pensiones?: Pensiones;
  bolsa?: EstadoPais['bolsa'];
};

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, decimales = 6): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales || 0;
/** Se acerca a lo decidido, como mucho un paso. */
const hacia = (ahora: number, meta: number, paso: number): number =>
  redondo(ahora + entre(meta - ahora, -paso, paso));

// ── Cómo se empieza ──

type DeInicio = Pick<PoliticaPensiones, 'edad' | 'cuantia' | 'cobertura' | 'cuentas'> & {
  fondo: number;
};

/** Pone el sistema de pensiones a los países que no lo tienen (al empezar o al cargar una partida anterior). */
export function ponerPensiones(partida: Pick<Partida, 'paises'>): void {
  const propios = inicio.propios as Record<string, Partial<DeInicio> | undefined>;
  for (const [id, estado] of Object.entries(partida.paises)) {
    const { economia, presupuesto, demografia } = estado;
    if (!economia || !presupuesto || !demografia || estado.pensiones) continue;
    const { fondo, ...suyo }: DeInicio = { ...inicio[economia.nivelRenta], ...propios[id] };
    const hoy: PensionesHoy = { ...suyo, cuentas: 0 };
    estado.pensiones = {
      politica: { ...suyo, ahorro: 0 },
      hoy,
      fondo: Math.round(fondo * pibNominal(economia)),
      animo: 50,
      trabajo: 0,
      puesto: 1,
      base: {
        ...suyo,
        ahorro: 0,
        porMayor: redondo(
          presupuesto.transversales.pensiones /
            Math.max(1, mayores(demografia)) /
            economia.nivelPrecios,
          2,
        ),
        sanidad: presupuesto.servicios?.calidad.sanidad ?? 50,
      },
    };
  }
}

// ── Lo que hace cada cosa ──

/** Las personas de una edad o más. */
export function desdeEdad(d: Pick<Demografia, 'h' | 'm'>, edad: number): number {
  let total = 0;
  for (let g = 0; g < d.h.length; g++) {
    // (El último grupo es «80 o más»: no se parte.)
    const parte = g === d.h.length - 1 ? 1 : entre((g * 5 + 5 - edad) / 5, 0, 1);
    total += parte * (d.h[g]! + d.m[g]!);
  }
  return total;
}
/** Los que cobran una pensión. */
export const pensionistas = (d: Pick<Demografia, 'h' | 'm'>, hoy: PensionesHoy): number =>
  desdeEdad(d, hoy.edad) * hoy.cobertura;

/** Lo que cuestan las pensiones frente a las que habría con el sistema de 2010 (veces). */
export function vecesElGasto(
  d: Pick<Demografia, 'h' | 'm'>,
  { hoy, base }: Pick<Pensiones, 'hoy' | 'base'>,
): number {
  const personas = desdeEdad(d, hoy.edad) / Math.max(1, desdeEdad(d, base.edad));
  const sube = hoy.cobertura - base.cobertura;
  const cobertura =
    sube > 0
      ? 1 + (G.noContributiva * sube) / Math.max(0.02, base.cobertura)
      : hoy.cobertura / Math.max(0.02, base.cobertura);
  return personas * (hoy.cuantia / base.cuantia) * cobertura * (1 - hoy.cuentas);
}

/** Lo que dejan de pagar las cotizaciones (dólares al año): lo que va a las cuentas de los trabajadores. */
const aLasCuentas = (
  { politica, base }: Pick<Pensiones, 'politica' | 'base'>,
  cotizaciones: number,
): number => (politica.cuentas - base.cuentas) * G.parte * cotizaciones;

/** Lo que paga el Estado al año para el fondo y para las cuentas (dólares; negativo, lo que saca). */
export function ahorroAlAnio(estado: EstadoConPensiones): number {
  const { pensiones: p, presupuesto } = estado;
  if (!p || !presupuesto) return 0;
  const pide = p.politica.ahorro * totalIngresos(presupuesto);
  // (Del fondo no se saca más de lo que tiene.)
  const alFondo = Math.max(pide, -12 * p.fondo);
  return Math.round(alFondo + aLasCuentas(p, presupuesto.ingresos.cotizaciones));
}

/** Los trabajadores que ganan (o pierden) las pensiones por la edad de jubilación (tanto por uno). */
export function trabajoPorLaEdad(
  { hoy, base }: Pick<Pensiones, 'hoy' | 'base'>,
  d: Demografia,
): number {
  const franja = desdeEdad(d, base.edad) - desdeEdad(d, hoy.edad);
  return redondo((T.siguen * franja) / Math.max(1, enEdadDeTrabajar(d)));
}

/** Lo que se puede comprar con la pensión, frente a la de 2010 (tanto por uno; 1: lo mismo). */
export function poderDeCompra(estado: EstadoConPensiones): number {
  const { pensiones: p, presupuesto, economia, demografia: d } = estado;
  if (!p || !presupuesto || !economia || !d || !(p.base.porMayor > 0)) return 1;
  const porMayor = presupuesto.transversales.pensiones / p.puesto / Math.max(1, mayores(d));
  return (porMayor / economia.nivelPrecios / p.base.porMayor) * (p.hoy.cuantia / p.base.cuantia);
}
/** La pensión media al mes (dólares). */
export function pensionMedia(estado: EstadoConPensiones): number {
  const { pensiones: p, presupuesto, demografia: d } = estado;
  if (!p || !presupuesto || !d) return 0;
  return presupuesto.transversales.pensiones / Math.max(1, pensionistas(d, p.hoy)) / 12;
}

/** La satisfacción a la que van los mayores con lo que hay. */
export function animoObjetivo(estado: EstadoConPensiones): number {
  const { pensiones: p, presupuesto, bolsa } = estado;
  if (!p) return 50;
  const { politica, base, hoy } = p;
  const poder = poderDeCompra(estado) - 1;
  const fuera = Math.sign(poder) * Math.max(0, Math.abs(poder) - A.margen);
  const sanidad = (presupuesto?.servicios?.calidad.sanidad ?? base.sanidad) - base.sanidad;
  // (Quien cobra de su cuenta depende de la bolsa: lo que ha caído en el último año.)
  const serie = bolsa?.serie ?? [];
  const antes = serie.at(-13) ?? serie[0];
  const cae = antes ? Math.min(0, serie.at(-1)! / antes - 1) : 0;
  const [min, max] = A.limites as [number, number];
  return entre(
    50 +
      entre(A.poder * fuera, -40, 25) +
      A.edad * (politica.edad - base.edad) +
      A.cuantia * (politica.cuantia - base.cuantia) +
      A.cobertura * (politica.cobertura - base.cobertura) +
      A.sanidad * sanidad +
      A.bolsa * cae * Math.max(0, hoy.cuentas),
    min,
    max,
  );
}

/** Los puntos de popularidad que dan o quitan los mayores en un mes. */
export const popularidadPorMayores = (animo: number, d: Pick<Demografia, 'h' | 'm'>): number => {
  const todos = d.h.reduce((t, n, g) => t + n + d.m[g]!, 0);
  return (A.popularidad * (mayores(d) / Math.max(1, todos)) * (animo - 50)) / 50;
};

/** ¿Está todo como en 2010? */
export const comoEn2010 = ({ politica, hoy, base, puesto, trabajo }: Pensiones): boolean =>
  MEDIDAS_PENSIONES.every((k) => politica[k] === base[k]) &&
  hoy.edad === base.edad &&
  hoy.cuantia === base.cuantia &&
  hoy.cobertura === base.cobertura &&
  hoy.cuentas === 0 &&
  puesto === 1 &&
  trabajo === 0;

/**
 * Pasa un mes: las reformas se van notando, se mete o se saca del fondo y cambia la satisfacción de los
 * mayores. Los trabajadores que se ganan con la edad de jubilación salen de la población (poblacion.ts).
 */
export function mesDePensiones(estado: EstadoConPensiones): void {
  const { pensiones: p, presupuesto, economia, demografia: d } = estado;
  if (!p || !presupuesto || !economia || !d) return;
  const { politica, hoy, base } = p;
  // El fondo rinde algo más que los precios.
  p.fondo = Math.round(p.fondo * (1 + F.rinde / 12 + Math.max(0, economia.inflacion) / 12));
  if (!comoEn2010(p)) {
    hoy.edad = hacia(hoy.edad, politica.edad, R.edad / 12);
    hoy.cuantia =
      Math.abs(politica.cuantia - hoy.cuantia) < 5e-5
        ? politica.cuantia
        : redondo(hoy.cuantia + ((politica.cuantia - hoy.cuantia) * R.cuantia) / 12);
    hoy.cobertura = hacia(hoy.cobertura, politica.cobertura, R.cobertura / 12);
    const cubren = G.rinden * (politica.cuentas - base.cuentas);
    hoy.cuentas =
      Math.abs(cubren - hoy.cuentas) < 5e-5
        ? redondo(cubren)
        : redondo(hoy.cuentas + ((cubren - hoy.cuentas) * R.cuentas) / 12);
    // (Nunca cero, aunque nadie cobre pensión: si no, no se sabría cuánto volver a pagar después.)
    const veces = Math.max(0.001, redondo(vecesElGasto(d, p)));
    presupuesto.transversales.pensiones *= veces / p.puesto;
    p.puesto = veces;
    // Lo que va al fondo y a las cuentas.
    const gasto = ahorroAlAnio(estado);
    p.fondo = Math.max(
      0,
      Math.round(
        p.fondo + Math.max(politica.ahorro * totalIngresos(presupuesto), -12 * p.fondo) / 12,
      ),
    );
    if (gasto) presupuesto.transversales.ahorro = gasto;
    else delete presupuesto.transversales.ahorro;
    // Las cuentas dan dinero a las empresas del país para invertir.
    const capital = (ahorroPrivado * (politica.cuentas - base.cuentas)) / 12;
    if (capital) golpear(economia, { capital, productividad: 0, trabajo: 0 });
  }
  if (presupuesto.efectos) {
    const pobreza =
      A.gini * (0.25 * (hoy.cobertura - base.cobertura) + 0.5 * (hoy.cuantia - base.cuantia));
    if (pobreza) presupuesto.efectos.pensiones = redondo(pobreza, 3);
    else delete presupuesto.efectos.pensiones;
  }
  p.animo = redondo(p.animo + (animoObjetivo(estado) - p.animo) * A.ritmo, 2);
}

/** Lo que crecen al año los trabajadores por la edad de jubilación (tanto por uno); lo apunta. */
export function trabajoDelMes(p: Pensiones | undefined, d: Demografia): number {
  if (!p) return 0;
  const nuevos = (trabajoPorLaEdad(p, d) - p.trabajo) * T.ritmo;
  if (Math.abs(nuevos) < 1e-7) return 0;
  p.trabajo = redondo(p.trabajo + nuevos, 7);
  return 12 * nuevos;
}

// ── Lo que se decide ──

export const LIMITES_PENSIONES = limites as unknown as Record<MedidaPensiones, [number, number]>;
const PASO: Record<MedidaPensiones, number> = {
  edad: 0.5,
  cuantia: 0.01,
  cobertura: 0.01,
  cuentas: 0.01,
  ahorro: 0.005,
};
export const pasoDePensiones = (k: MedidaPensiones): number => PASO[k];

/** Lo que de verdad cambia, dentro de los límites. Null si no cambia nada. */
export function cambioDePensiones(
  { pensiones }: Pick<EstadoPais, 'pensiones'>,
  cambio: CambioPensiones,
): CambioPensiones | null {
  if (!pensiones) return null;
  const { politica } = pensiones;
  const valido: CambioPensiones = {};
  for (const k of MEDIDAS_PENSIONES) {
    const pide = cambio[k];
    if (typeof pide !== 'number' || !Number.isFinite(pide)) continue;
    const [min, max] = LIMITES_PENSIONES[k];
    const paso = PASO[k];
    const n = redondo(
      Math.round(entre(pide, Math.min(min, politica[k]), Math.max(max, politica[k])) / paso) * paso,
      4,
    );
    if (Math.abs(n - politica[k]) >= paso / 2) valido[k] = n;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}

/** Aplica una reforma: desde ahora se va notando. */
export function aplicarPensiones(p: Pensiones, cambio: CambioPensiones, fecha: string): void {
  Object.assign(p.politica, cambio);
  p.desde = fecha;
}

// ── Lo que piensan ──

/** Los puntos de opinión que da o quita el sistema de ahora, frente al de 2010. */
export function opinionPensiones(
  quien: Agente,
  politica: PoliticaPensiones,
  base: PoliticaPensiones,
): number {
  const pesos = W[quien];
  const suma = MEDIDAS_PENSIONES.reduce((t, k) => t + pesos[k] * (politica[k] - base[k]), 0);
  return redondo(entre(suma, -pesos.maximo, pesos.maximo), 1);
}
export const gustanPensiones = (
  quien: Agente,
  { politica }: Pick<Pensiones, 'politica'>,
  cambio: CambioPensiones,
): number => opinionPensiones(quien, { ...politica, ...cambio }, politica);

/** Los puntos de popularidad que da o quita una reforma al aprobarse. */
export function gustoPensiones(
  { politica }: Pick<Pensiones, 'politica'>,
  cambio: CambioPensiones,
): number {
  const g = W.gusto;
  const suma = MEDIDAS_PENSIONES.reduce((t, k) => {
    const puntos = g[k] * ((cambio[k] ?? politica[k]) - politica[k]);
    return t + (puntos < 0 ? puntos * g.quitar : puntos);
  }, 0);
  const [min, max] = g.limites as [number, number];
  return redondo(entre(suma, min, max), 1);
}

// ── A largo plazo ──

/** Cómo estará el sistema un año: las cifras, a precios y salarios de hoy. */
export interface AnioDePensiones {
  anio: number;
  /** Los que cobran y los que cotizan por cada uno. */
  pensionistas: number;
  porPensionista: number;
  gasto: number;
  /** Lo que entra por cotizaciones para pagarlas. */
  cotizaciones: number;
  saldo: number;
  fondo: number;
}

/** La población de hoy y de los próximos años, para no calcularla con cada palanca que se mueve. */
export function poblacionFutura(d: Demografia, anios = 20): Demografia[] {
  const todas = [d];
  for (let i = 0; i < anios; i++) todas.push(proyectar(todas.at(-1)!, 1));
  return todas;
}

/** Las pensiones de cada año, de hoy a dentro de «futura.length − 1», con una reforma o sin ella. */
export function proyectarPensiones(
  estado: EstadoConPensiones,
  futura: readonly Demografia[],
  cambio: CambioPensiones | null = null,
): AnioDePensiones[] {
  const { pensiones: p, presupuesto } = estado;
  if (!p || !presupuesto || futura.length === 0) return [];
  const politica = { ...p.politica, ...cambio };
  const { base } = p;
  const hoy = { ...p.hoy };
  const inicial = futura[0]!;
  const ingresos = totalIngresos(presupuesto);
  const activos = enEdadDeTrabajar(inicial);
  const deHoy = trabajoPorLaEdad(p, inicial);
  const encuentran = Math.max(0, 1 - 2.5 * (estado.economia?.paro ?? 0));
  // (Lo que se paga hoy, sin lo que ya va a las cuentas.)
  const porTrabajador = presupuesto.ingresos.cotizaciones * G.parte;
  let { fondo } = p;
  return futura.map((d, i) => {
    if (i > 0) {
      hoy.edad = hacia(hoy.edad, politica.edad, R.edad);
      hoy.cuantia += (politica.cuantia - hoy.cuantia) * (1 - Math.exp(-R.cuantia));
      hoy.cobertura = hacia(hoy.cobertura, politica.cobertura, R.cobertura);
      const cubren = G.rinden * (politica.cuentas - base.cuentas);
      hoy.cuentas += (cubren - hoy.cuentas) * (1 - Math.exp(-R.cuentas));
      fondo = Math.max(0, fondo * (1 + F.rinde) + politica.ahorro * ingresos);
    }
    // (Con mucho paro, no todos los que se jubilan más tarde siguen cotizando.)
    const siguen = (trabajoPorLaEdad({ hoy, base }, d) - deHoy) * encuentran;
    const trabajan = (enEdadDeTrabajar(d) / activos) * (1 + siguen);
    const gasto =
      ((presupuesto.transversales.pensiones / p.puesto) *
        vecesElGasto(d, { hoy, base }) *
        mayores(d)) /
      Math.max(1, mayores(inicial));
    const cotizaciones = porTrabajador * trabajan * (1 - (politica.cuentas - base.cuentas));
    const cobran = pensionistas(d, hoy);
    return {
      anio: i,
      pensionistas: Math.round(cobran),
      porPensionista: (presupuesto.activos * trabajan) / Math.max(1, cobran),
      gasto,
      cotizaciones,
      saldo: cotizaciones - gasto,
      fondo,
    };
  });
}
