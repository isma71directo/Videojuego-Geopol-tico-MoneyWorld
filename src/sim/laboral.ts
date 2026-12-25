/**
 * El mercado laboral (Fase 37; decisión del jugador, 25/12/2026: una ley con palancas y su efecto previsto,
 * que se puede pactar antes con los sindicatos y los empresarios).
 *
 * - **Salario mínimo:** suben los salarios más bajos y baja la desigualdad. Hasta cierto nivel no se pierde
 *   empleo; desde ahí, cada vez más.
 * - **Jornada:** con menos horas se reparte algo de empleo y se produce menos.
 * - **Despido y contratos temporales:** despedir barato y contratar por meses baja el paro en los años buenos,
 *   pero en una crisis se despide antes, y a quien se va a ir se le forma menos.
 * - **Convenios colectivos:** salarios más altos y repartidos, sindicatos más fuertes y algo más de paro.
 * - **Prestaciones:** el paro, la renta mínima y la atención a las personas dependientes reducen la
 *   desigualdad y cuestan dinero todos los años.
 *
 * Sin decisiones no cambia nada: solo cuenta lo que se aparta de la ley de 2010. La ley y lo que se prevé
 * están en ley-laboral.ts. Motor puro; parámetros en src/sim/config/laboral.json.
 */
import type { NivelRenta } from '../datos/paises';
import config from './config/laboral.json';
import { habitantes, mayores, type Demografia } from './demografia';
import { cambiarEmpleo, golpear, type EconomiaPais } from './economia';
import { sumarMeses } from './efectos';
import type { EstadoPais, Partida } from './partida';
import { salarioMedio, type PresupuestoPais } from './presupuesto';

const {
  inicio,
  limites,
  cumple: C,
  paro: P,
  crisis: X,
  produccion: Y,
  salarios: S,
  desigualdad: G,
  prestacion: D,
  renta: R,
  dependencia: A,
  sindical: F,
  ley: W,
  pacto: T,
} = config;

/** Lo que dice la ley laboral de un país. */
export interface PoliticaLaboral {
  /** El salario mínimo frente al medio (tanto por uno; 0: no hay). */
  minimo: number;
  /** Las horas a la semana, como máximo. */
  jornada: number;
  /** Los días de salario que se pagan en un despido por cada año trabajado. */
  despido: number;
  /** Los trabajadores que pueden tener un contrato temporal (tanto por uno). */
  temporales: number;
  /** Los trabajadores que cubre un convenio colectivo (tanto por uno). */
  convenios: number;
  /** La parte del salario anterior que cobra un parado con derecho a prestación, y durante cuántos meses. */
  cuantia: number;
  duracion: number;
  /** La renta mínima de un hogar sin ingresos, frente al salario medio (tanto por uno). */
  renta: number;
  /** Las personas dependientes que atiende el Estado (tanto por uno). */
  dependencia: number;
}
export type MedidaLaboral = keyof PoliticaLaboral;
export const MEDIDAS_LABORALES = Object.keys(limites) as MedidaLaboral[];
/** Lo que cambia una ley laboral: lo que no se dice, sigue igual. */
export type CambioLaboral = Partial<PoliticaLaboral>;

/** Con quién se puede pactar. */
export const AGENTES = ['sindicatos', 'empresarios'] as const;
export type Agente = (typeof AGENTES)[number];
export interface PactoLaboral {
  cambio: CambioLaboral;
  hasta: string;
}

export interface Laboral {
  politica: PoliticaLaboral;
  /** La atención a la dependencia que ya funciona (tanto por uno): se amplía poco a poco. */
  atiende: number;
  /** La fuerza de los sindicatos, de 0 a 100. */
  sindical: number;
  /** Lo que la ley ya ha cambiado, frente a la de 2010 (todo, en tanto por uno). */
  puesto: {
    paro: number;
    produccion: number;
    /** Lo que se deja de producir por formar menos a los temporales. */
    formacion: number;
    /** Lo que multiplica lo que una crisis sube el paro. */
    crisis: number;
  };
  /** Cuándo cambió la ley por última vez. */
  desde?: string;
  /** La ley que se está preparando, para llevarla a una reunión, y con quién se ha pactado ya. */
  borrador?: CambioLaboral;
  pactos?: Partial<Record<Agente, PactoLaboral>>;
  /** Lo de 2010, que no cambia. */
  base: PoliticaLaboral & {
    sindical: number;
    /** De los parados, los que tienen derecho a prestación (tanto por uno). */
    derecho: number;
  };
}
export type EstadoConLaboral = Pick<EstadoPais, 'demografia'> & {
  economia: EconomiaPais;
  presupuesto: PresupuestoPais;
  laboral: Laboral;
};

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, d = 6): number => Number(n.toFixed(d)) || 0;

// ── El principio ──

type DeInicio = PoliticaLaboral & { sindical: number };

/** La parte de los parados con derecho que cobra, según los meses que dura la prestación. */
const cobran = (meses: number): number => meses / (meses + D.mitad);

/** La ley que tenía un país en 2010. */
export function laboralInicial(
  pais: string,
  economia: EconomiaPais,
  presupuesto: PresupuestoPais,
): Laboral {
  const nivel = economia.nivelRenta;
  const suyo: DeInicio = {
    ...inicio[nivel],
    ...(inicio.propios as Record<string, Partial<DeInicio>>)[pais],
  };
  const { sindical, ...politica } = suyo;
  // (Donde el Estado no pagaba nada a los parados, no había prestación.)
  const paga = presupuesto.prestacionParado / salarioAnual(economia, presupuesto);
  if (!(paga > 0.002) || !(politica.cuantia > 0) || !(politica.duracion > 0)) {
    politica.cuantia = 0;
    politica.duracion = 0;
  }
  const teorica = politica.cuantia * cobran(politica.duracion);
  return {
    politica,
    atiende: politica.dependencia,
    sindical,
    puesto: { paro: 0, produccion: 0, formacion: 0, crisis: 1 },
    base: {
      ...politica,
      sindical,
      derecho: redondo(teorica > 0 ? Math.min(1, paga / teorica) : D.derecho[nivel], 3),
    },
  };
}

/** Pone la ley laboral a los países que no la tienen (al empezar, o al cargar una partida anterior a la v0.38.0). */
export function ponerLaboral(partida: Pick<Partida, 'paises'>): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!estado.economia || !estado.presupuesto || estado.laboral) continue;
    estado.laboral = laboralInicial(id, estado.economia, estado.presupuesto);
  }
}

// ── Los salarios ──

/** Lo que gana de media al año quien trabaja (dólares), sin contar lo que cambia la ley. */
const salarioAnual = (economia: EconomiaPais, presupuesto: PresupuestoPais): number =>
  Math.max(1, salarioMedio(presupuesto, economia));

/** La parte de los trabajadores a los que llega la ley: con un mínimo muy alto, se contrata sin declarar. */
export const cumpleLaLey = (nivel: NivelRenta, minimo: number): number =>
  C[nivel] * (1 - C.porMinimo * Math.max(0, minimo - P.umbral));

/** Lo que cambia una ley el salario medio, frente a la de 2010 (tanto por uno). */
function subeElMedio(p: PoliticaLaboral, base: PoliticaLaboral, nivel: NivelRenta): number {
  const { medio } = S;
  return (
    cumpleLaLey(nivel, p.minimo) *
    (medio.minimo * (p.minimo - base.minimo) +
      medio.convenios * (p.convenios - base.convenios) +
      medio.jornada * (p.jornada - base.jornada))
  );
}

/** Lo que gana el 20 % que menos cobra, frente al salario medio (tanto por uno). */
export function salarioBajo({ laboral, economia, presupuesto }: EstadoConLaboral): number {
  const { politica: p, base } = laboral;
  const { bajo } = S;
  const gini = presupuesto.efectos?.base.gini ?? 38;
  const de2010 = entre(bajo.base - bajo.porGini * gini, bajo.minimo, bajo.maximo);
  const cumple = cumpleLaLey(economia.nivelRenta, p.minimo);
  /** Lo que empuja el mínimo a los que cobran poco más. */
  const empuja = (minimo: number): number => Math.max(0, bajo.alcance * minimo - de2010 * 0.8);
  return redondo(
    entre(
      de2010 +
        cumple *
          (empuja(p.minimo) -
            empuja(base.minimo) +
            S.convenios * de2010 * (p.convenios - base.convenios)),
      0.1,
      0.95,
    ),
  );
}

/** Los salarios de un país: lo que se cobra al mes (dólares). */
export function salariosDe(estado: EstadoConLaboral): {
  medio: number;
  bajo: number;
  minimo: number;
} {
  const { laboral, economia, presupuesto } = estado;
  const mes = salarioAnual(economia, presupuesto) / 12;
  const medio = mes * (1 + subeElMedio(laboral.politica, laboral.base, economia.nivelRenta));
  return { medio, bajo: medio * salarioBajo(estado), minimo: mes * laboral.politica.minimo };
}

// ── Las prestaciones ──

/** Lo que cobra de media cada parado al año, frente al salario medio, con una ley (tanto por uno). */
const prestacionDe = (p: PoliticaLaboral, derecho: number): number =>
  p.cuantia * cobran(p.duracion) * derecho;

/** Los hogares que cobran la renta mínima. */
export function hogaresConRenta({ economia, presupuesto, demografia }: EstadoConLaboral): number {
  if (!demografia) return 0;
  const gini = presupuesto.efectos?.gini ?? 38;
  const pobres = entre(
    (R.base + R.porParo * economia.paro + R.porGini * Math.max(0, gini - R.gini)) *
      R.nivel[economia.nivelRenta],
    R.minimo,
    R.maximo,
  );
  return Math.round((pobres * R.llega * habitantes(demografia)) / R.personas);
}
/** Las personas que no pueden valerse solas. */
export const dependientes = (d: Demografia): number => {
  const suyos = mayores(d);
  return Math.round(A.mayores * suyos + A.resto * (habitantes(d) - suyos));
};

/**
 * Lo que paga el Estado al año por la renta mínima y la dependencia, además de lo de 2010 (dólares; negativo,
 * si se ha recortado). Con `alFinal`, con todas las plazas abiertas. (La prestación por desempleo está en el
 * presupuesto: `prestacionParado`.)
 */
export function costeLaboral(estado: EstadoConLaboral, alFinal = false): number {
  const { laboral, economia, presupuesto, demografia } = estado;
  if (!demografia) return 0;
  const { politica: p, base, atiende } = laboral;
  const plazas = (alFinal ? p.dependencia : atiende) - base.dependencia;
  const renta = p.renta - base.renta;
  if (!plazas && !renta) return 0;
  return Math.round(
    salarioAnual(economia, presupuesto) *
      (hogaresConRenta(estado) * renta + A.coste * dependientes(demografia) * plazas),
  );
}

// ── Lo que cambia en el país ──

/** Lo que acabará subiendo el paro la ley, frente a la de 2010 (tanto por uno), sin contar las crisis. */
export function paroPorLaLey({ politica: p, base }: Laboral, nivel: NivelRenta): number {
  const cambia = (k: MedidaLaboral): number => p[k] - base[k];
  const exceso = (minimo: number): number => Math.max(0, minimo - P.umbral) ** 2;
  return redondo(
    cumpleLaLey(nivel, p.minimo) *
      (P.minimo * (exceso(p.minimo) - exceso(base.minimo)) +
        P.jornada * cambia('jornada') +
        P.despido * cambia('despido') +
        P.temporales * cambia('temporales') +
        P.convenios * cambia('convenios')) +
      P.prestacion * (prestacionDe(p, base.derecho) - prestacionDe(base, base.derecho)) +
      P.renta * cambia('renta') +
      P.dependencia * cambia('dependencia'),
  );
}
/** Lo que multiplica la ley lo que una crisis sube el paro, frente a la de 2010. */
export const fuerzaDeLaCrisis = ({ politica: p, base }: Laboral, nivel: NivelRenta): number =>
  entre(
    1 +
      C[nivel] *
        (X.despido * (p.despido - base.despido) + X.temporales * (p.temporales - base.temporales)),
    X.minimo,
    X.maximo,
  );

/** ¿Es la ley de 2010, y ya no queda nada por notarse? */
const comoEn2010 = ({ politica, base, puesto, atiende }: Laboral): boolean =>
  MEDIDAS_LABORALES.every((k) => politica[k] === base[k]) &&
  atiende === base.dependencia &&
  puesto.paro === 0 &&
  puesto.produccion === 0 &&
  puesto.formacion === 0 &&
  puesto.crisis === 1;

/** Pasa un mes: lo que cambió la ley se va notando y se paga lo que cuesta. */
export function mesLaboral(estado: EstadoConLaboral): void {
  const { laboral: l, economia, presupuesto } = estado;
  if (comoEn2010(l)) return;
  const { politica: p, base, puesto } = l;
  const nivel = economia.nivelRenta;
  /** Se acerca a lo que toca; al final, llega del todo. */
  const acercar = (ahora: number, meta: number, ritmo: number): number =>
    Math.abs(meta - ahora) < 1e-5 ? meta : redondo(ahora + (meta - ahora) * ritmo);

  l.atiende = redondo(l.atiende + entre(p.dependencia - l.atiende, -A.ritmo, A.ritmo), 4);
  const paro = acercar(puesto.paro, paroPorLaLey(l, nivel), P.ritmo);
  const antes = economia.paroEstructural;
  cambiarEmpleo(economia, puesto.paro - paro);
  // (Si ya no quedan parados que contratar, lo que falta se nota después.)
  puesto.paro = redondo(puesto.paro + economia.paroEstructural - antes);

  const produce = acercar(
    puesto.produccion,
    Y.jornada * C[nivel] * (p.jornada - base.jornada),
    P.ritmo,
  );
  const formacion = redondo(
    entre(
      puesto.formacion + (Y.temporalesAlAnio * C[nivel] * (p.temporales - base.temporales)) / 12,
      -Y.maximo,
      Y.maximo,
    ),
  );
  const factor =
    ((1 + produce) * (1 + formacion)) / ((1 + puesto.produccion) * (1 + puesto.formacion));
  if (factor !== 1) golpear(economia, { capital: 0, productividad: factor - 1, trabajo: 0 });
  puesto.produccion = produce;
  puesto.formacion = formacion;

  const crisis = acercar(puesto.crisis, fuerzaDeLaCrisis(l, nivel), P.ritmo);
  economia.sensibilidadParo *= crisis / puesto.crisis;
  puesto.crisis = crisis;

  l.sindical = redondo(
    entre(
      l.sindical +
        F.ritmo *
          (base.sindical +
            F.convenios * (p.convenios - base.convenios) +
            F.temporales * (p.temporales - base.temporales) +
            F.despido * (p.despido - base.despido) -
            l.sindical),
      0,
      100,
    ),
    2,
  );
  const { efectos } = presupuesto;
  if (efectos) {
    const cumple = cumpleLaLey(nivel, p.minimo);
    efectos.laboral = redondo(
      cumple *
        (G.minimo * (p.minimo - base.minimo) +
          G.convenios * (p.convenios - base.convenios) +
          G.temporales * (p.temporales - base.temporales)) +
        G.renta * (p.renta - base.renta),
      3,
    );
    efectos.costeLaboral = redondo(S.coste * subeElMedio(p, base, nivel), 3);
  }
  const gasto = costeLaboral(estado);
  if (gasto) presupuesto.transversales.laboral = gasto;
  else delete presupuesto.transversales.laboral;
}

// ── Lo que se decide ──

export const LIMITES_LABORALES = limites as unknown as Record<MedidaLaboral, [number, number]>;

/** Lo que de verdad cambia, dentro de los límites. Null si no cambia nada. */
export function cambioLaboral(
  { laboral }: Pick<EstadoPais, 'laboral'>,
  cambio: CambioLaboral,
): CambioLaboral | null {
  if (!laboral) return null;
  const { politica } = laboral;
  const valido: CambioLaboral = {};
  for (const clave of MEDIDAS_LABORALES) {
    const pide = cambio[clave];
    if (typeof pide !== 'number' || !Number.isFinite(pide)) continue;
    const [min, max] = LIMITES_LABORALES[clave];
    const valor = entre(pide, Math.min(min, politica[clave]), Math.max(max, politica[clave]));
    if (Math.abs(valor - politica[clave]) > 1e-6) valido[clave] = redondo(valor, 4);
  }
  // (Sin prestación, da igual cuántos meses dure; y con cero meses, no hay prestación.)
  const cuantia = valido.cuantia ?? politica.cuantia;
  const duracion = valido.duracion ?? politica.duracion;
  if (politica.cuantia * politica.duracion === 0 && cuantia * duracion === 0) {
    delete valido.cuantia;
    delete valido.duracion;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}

/** La ley vale desde hoy: la prestación por desempleo cambia en el presupuesto. */
export function aplicarLaboral(
  estado: EstadoConLaboral,
  cambio: CambioLaboral,
  fecha: string,
  /** El presupuesto que ha decidido el jugador para este año, si es su país. */
  decidido?: { prestacionParado: number } | null,
): void {
  const { laboral, economia, presupuesto } = estado;
  const antes = laboral.politica;
  const politica = { ...antes, ...cambio };
  const nivel = economia.nivelRenta;
  const { derecho } = laboral.base;
  const [era, sera] = [prestacionDe(antes, derecho), prestacionDe(politica, derecho)];
  if (era !== sera) {
    const nueva =
      era > 0 && presupuesto.prestacionParado > 0
        ? presupuesto.prestacionParado * (sera / era)
        : sera * salarioAnual(economia, presupuesto);
    if (decidido) {
      decidido.prestacionParado =
        era > 0 && decidido.prestacionParado > 0 ? decidido.prestacionParado * (sera / era) : nueva;
    }
    presupuesto.prestacionParado = nueva;
  }
  const sube = subeElMedio(politica, laboral.base, nivel) - subeElMedio(antes, laboral.base, nivel);
  economia.preciosPendientes = (economia.preciosPendientes ?? 0) + S.precios * sube;
  laboral.politica = politica;
  laboral.desde = fecha;
}

// ── Qué les parece ──

/** Lo que cuenta un salario mínimo: desde cierto nivel, también da miedo a perder el empleo. */
const mirarMinimo = (n: number): number => {
  const { umbral } = P;
  return Math.min(n, umbral) + (1 - W.gusto.miedo) * Math.max(0, n - umbral);
};

/** Los puntos que quita o pone la ley a la opinión de los sindicatos o de los empresarios. */
export function opinionLaboral(quien: Agente, p: PoliticaLaboral, base: PoliticaLaboral): number {
  const pesos = W[quien];
  const suma = MEDIDAS_LABORALES.reduce((t, k) => t + pesos[k] * (p[k] - base[k]), 0);
  return redondo(entre(suma, -pesos.maximo, pesos.maximo), 1);
}
/** Lo que les gusta un cambio, frente a la ley de ahora (puntos de opinión). */
export const gustaA = (quien: Agente, { politica }: Laboral, cambio: CambioLaboral): number =>
  opinionLaboral(quien, { ...politica, ...cambio }, politica);

/** Los puntos de popularidad que da o quita un cambio al aprobarse. */
export function gustoLaboral({ politica }: Laboral, cambio: CambioLaboral): number {
  const g = W.gusto;
  let suma = 0;
  for (const k of MEDIDAS_LABORALES) {
    const [antes, ahora] = [politica[k], cambio[k] ?? politica[k]];
    if (antes === ahora) continue;
    const puntos =
      g[k] * (k === 'minimo' ? mirarMinimo(ahora) - mirarMinimo(antes) : ahora - antes);
    suma += puntos < 0 ? g.quitar * puntos : puntos;
  }
  return redondo(entre(suma, g.limites[0]!, g.limites[1]!), 1);
}

// ── El pacto ──

/** Lo que suma o quita la ley a la probabilidad de que acepten pactarla (tanto por uno). */
export const ganasDePactar = (quien: Agente, laboral: Laboral, cambio: CambioLaboral): number =>
  redondo(entre(T.porPunto * gustaA(quien, laboral, cambio), T.minimo, T.maximo), 2);

/** Se firma el pacto: vale unos meses para la ley que se ha enseñado. */
export function pactar(laboral: Laboral, quien: Agente, fecha: string): void {
  if (!laboral.borrador) return;
  laboral.pactos = {
    ...laboral.pactos,
    [quien]: { cambio: { ...laboral.borrador }, hasta: sumarMeses(fecha, T.meses) },
  };
}
