/**
 * El agua (Fase 49, GDD 6.5 bis): la que llega a cada región, la que se guarda en los embalses y la que gastan el
 * campo, la industria y los hogares. Cada mes:
 *
 * - **Llueve más o menos de lo normal,** y un mes se parece al anterior: hay sequías de años, sobre todo donde es seco.
 * - **Lo que sobra se guarda** en los embalses, hasta que se llenan; lo que falta sale de ellos y, después, de los
 *   pozos. Los acuíferos se vacían si se saca más de lo que se recupera, y tardan décadas en volver.
 * - **Si aun así falta, se corta:** primero a quien se haya decidido. Con ello bajan las cosechas, la producción o la
 *   popularidad.
 * - **Cada año se gasta más:** crecen los habitantes y la producción, y hace más calor.
 *
 * Los embalses, las desaladoras y las depuradoras son obras (src/sim/infraestructuras.ts). Lo que se decide está en
 * src/sim/decidir-agua.ts. Motor puro, sin interfaz; los parámetros, en config/agua.json, y lo de 2010, en
 * config/agua-2010.json. Todo, en hectómetros cúbicos.
 */
import {
  aguaDe2010,
  regionesDeAgua,
  USOS_AGUA,
  VUELVE,
  type AguaRegion,
  type UsoAgua,
} from './agua-2010';
import type { Azar } from './azar';
import config from './config/agua.json';
import energia from './config/energia.json';
import { habitantes } from './demografia';
import { moverSectores, type EconomiaPais } from './economia';
import {
  paisDe,
  parteAbierta,
  rentaPorHabitante,
  zonasDe,
  type EstadoConInfra,
  type InfraCompleta,
} from './infraestructuras';
import type { Partida } from './partida';
import { partesDe } from './telecom';

const L = config.lluvia;
const G = config.guarda;
const P = config.pozos;
const R = config.riego;
const T = config.tierra;
const V = config.trasvases;
const E = config.efectos;

/** A quién se le corta primero. */
export type CorteAgua = UsoAgua | 'turnos';
export const CORTES_AGUA: readonly CorteAgua[] = ['campo', 'industria', 'hogares', 'turnos'];
export type NivelRiego = 0 | 1 | 2 | 3;
export type NivelPozos = 0 | 1 | 2;
/** Menos, igual, más o mucha más tierra de regadío que en 2010. */
export type NivelTierra = 0 | 1 | 2 | 3;

/** El agua que se lleva de una región a otra vecina. */
export interface Trasvase {
  id: string;
  de: string;
  a: string;
  /** Hectómetros cúbicos al año. */
  hm3: number;
  desde: string;
  meses: number;
  /** Los meses de obra que faltan. */
  quedan: number;
  coste: number;
  /** Cerrado porque la región que la da se está quedando sin agua. */
  cerrado?: boolean;
}
export interface Agua {
  /** Lo que llueve de más o de menos en todo el país y en cada región (0, lo normal; en logaritmo). */
  clima: number;
  llueve: number[];
  /** Lo que hay en los embalses de cada región, y cómo están los acuíferos (de 0 a 1). */
  guarda: number[];
  acuifero: number[];
  /** La parte que le falta a cada uno en cada región. */
  falta: Record<UsoAgua, number[]>;
  corta: CorteAgua;
  riego?: NivelRiego;
  tierra?: NivelTierra;
  pozos?: NivelPozos;
  /** Lo que ya se ahorra en el campo, y la tierra de regadío frente a 2010. */
  ahorra: number;
  regadio: number;
  trasvases?: Trasvase[];
  contador?: number;
  /** Los habitantes de cada región, la renta y lo que producía la industria al empezar, y el año. */
  base: { hab: number[]; renta: number; industria: number; desde: string };
  /** Lo que cuesta al Estado al año (dólares). */
  gasto?: number;
  /** Lo que ya ha cambiado la agricultura, la industria, el comercio y los precios. */
  puesto: [campo: number, industria: number, comercio: number, precios: number];
  malestar?: number;
  /** De qué región se avisó y cuándo; «fin», cuando ya no falta. */
  aviso?: { region: string; fecha: string; fin?: true };
}
export type ConAgua = InfraCompleta & { agua: Agua };
export const conAgua = <X extends EstadoConInfra & { agua?: Agua }>(
  estado: X | undefined,
): estado is X & ConAgua =>
  !!(
    estado?.agua &&
    estado.economia &&
    estado.presupuesto &&
    estado.demografia &&
    estado.infraestructuras?.redes.embalses
  );

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const cifras = (n: number, d = 1e4): number => Math.round(d * n) / d || 0;

export const aguaEn2010 = (estado: InfraCompleta): AguaRegion[] => {
  const zonas = zonasDe(estado);
  return regionesDeAgua(paisDe(estado, zonas), zonas);
};
export const datosDeAgua = (estado: InfraCompleta) => aguaDe2010(paisDe(estado, zonasDe(estado)));
const aniosDe = (desde: string, fecha: string): number =>
  Math.max(
    0,
    Number(fecha.slice(0, 4)) -
      Number(desde.slice(0, 4)) +
      (Number(fecha.slice(5, 7)) - Number(desde.slice(5, 7))) / 12,
  );
const industriaDe = ({ sectores }: Pick<EconomiaPais, 'sectores'>): number =>
  sectores.manufactura.valor + sectores.mineriaEnergia.valor;

// ── Lo que llega ──

/** Lo que cambia la lluvia de una región, según lo seca que es. */
const varia = (mm: number): number => L.varia[0]! + L.varia[1]! * Math.exp(-mm / L.varia[2]!);
/** Lo que llueve en cada región frente a lo normal de 2010 (1 = igual). */
export function lluviaDe({ agua: a, ...estado }: ConAgua, fecha: string): number[] {
  const [min, max] = L.limites as [number, number];
  const anios = aniosDe(a.base.desde, fecha);
  return aguaEn2010(estado as InfraCompleta).map(({ lluvia }, k) =>
    entre(
      Math.exp(varia(lluvia) * a.llueve[k]!) *
        (1 - L.menos * anios * entre(1 - lluvia / (2 * L.seco), 0, 1)),
      min,
      max,
    ),
  );
}
/** Pasa un mes de tiempo. Sin azar, vuelve poco a poco a lo normal. */
function cambiaElTiempo(a: Agua, azar: Azar | null): void {
  // (Una campana, con tres dados.)
  const dado = (): number =>
    azar ? 2 * (azar.siguiente() + azar.siguiente() + azar.siguiente() - 1.5) : 0;
  const nuevo = Math.sqrt(1 - L.sigue ** 2);
  const antes = a.clima;
  a.clima = cifras(L.sigue * antes + nuevo * dado());
  const suyo = Math.sqrt(1 - L.pais ** 2);
  a.llueve = a.llueve.map((n) => {
    // (Lo que tiene la región aparte de lo de todo el país.)
    const propio = (n - L.pais * antes) / suyo;
    return cifras(L.pais * a.clima + suyo * (L.sigue * propio + nuevo * dado()));
  });
}

/** Lo que limpian las depuradoras que hay, y lo que habría que limpiar en cada región. */
export function depuracionDe(estado: ConAgua, usan = gastoDeAgua(estado)): [number[], number[]] {
  const red = estado.infraestructuras.redes.depuradoras;
  const hay = usan.map((u) => VUELVE.hogares * u.hogares + VUELVE.industria * u.industria);
  return [hay.map((n, k) => Math.min(n, red.cap[k]! * parteAbierta(red.estado[k]!))), hay];
}
/** La parte del agua usada que se depura en el país. */
export function parteDepurada(estado: ConAgua): number {
  const [limpian, hay] = depuracionDe(estado);
  return suma(limpian) / Math.max(1e-6, suma(hay));
}

// ── Lo que se gasta ──

/** Lo que gasta cada uno en cada región al año, si no falta (hm³). */
export function gastoDeAgua(estado: ConAgua, fecha?: string): Record<UsoAgua, number>[] {
  const { agua: a, demografia, economia } = estado;
  const gente = habitantes(demografia);
  const partes = partesDe(estado);
  const renta = (economia.pib / Math.max(1, gente) / a.base.renta) ** config.gasto.renta;
  const industria =
    (industriaDe(economia) / Math.max(1e-9, a.base.industria)) ** config.gasto.industria;
  const calor = 1 + config.gasto.calor * (fecha ? aniosDe(a.base.desde, fecha) : 0);
  return aguaEn2010(estado).map(({ usa }, k) => ({
    campo: usa.campo * a.regadio * (1 - a.ahorra) * calor,
    industria: usa.industria * industria,
    hogares: usa.hogares * ((partes[k]! * gente) / Math.max(1, a.base.hab[k]!)) * renta,
  }));
}
const todo = (u: Record<UsoAgua, number>): number => u.campo + u.industria + u.hogares;

/** Reparte lo que falta (hm³) entre los que gastan, según a quién se corta primero. */
export function repartirCorte(
  usan: Record<UsoAgua, number>,
  falta: number,
  corta: CorteAgua,
): Record<UsoAgua, number> {
  const quita: Record<UsoAgua, number> = { campo: 0, industria: 0, hogares: 0 };
  let queda = Math.min(falta, todo(usan));
  const { maximo } = config.corta;
  if (corta !== 'turnos') {
    quita[corta] = Math.min(queda, maximo[corta] * usan[corta]);
    queda -= quita[corta];
  }
  // (Lo demás, entre todos según lo que les queda.)
  const resto = USOS_AGUA.map((u) => usan[u] - quita[u]);
  const total = suma(resto);
  USOS_AGUA.forEach((u, i) => {
    if (total > 0) quita[u] += (queda * resto[i]!) / total;
  });
  const parte = (u: UsoAgua): number => (usan[u] > 0 ? entre(quita[u] / usan[u], 0, 1) : 0);
  return { campo: parte('campo'), industria: parte('industria'), hogares: parte('hogares') };
}

// ── Los acuíferos y los trasvases ──

/** Lo que pueden sacar los pozos con lo que queda en el acuífero (de 0 a 1). */
const sanos = (acuifero: number): number => entre(acuifero / P.bajo, 0, 1);
/** El trasvase está terminado y sale agua por él. */
export const corre = (t: Trasvase): boolean => t.quedan <= 0 && !t.cerrado;
/** Lo que reciben (o dan, en negativo) las regiones por los trasvases, al año. */
export function porTrasvases({ agua: a }: Pick<ConAgua, 'agua'>, zonas: readonly string[]) {
  const salida = zonas.map(() => 0);
  for (const t of a.trasvases ?? []) {
    if (!corre(t)) continue;
    const [de, hasta] = [zonas.indexOf(t.de), zonas.indexOf(t.a)];
    if (de < 0 || hasta < 0) continue;
    salida[de]! -= t.hm3;
    salida[hasta]! += t.hm3;
  }
  return salida;
}
/** Lo llenos que están los embalses de cada región (de 0 a 1). */
export function llenos({ agua: a, infraestructuras: i }: ConAgua): number[] {
  const { cap } = i.redes.embalses;
  return a.guarda.map((n, k) => (cap[k]! > 0 ? entre(n / cap[k]!, 0, 1) : 0));
}

/** El agua de una región al año, con lo que llueve hoy (hm³). */
export interface Balance {
  rios: number;
  desaladoras: number;
  reutiliza: number;
  trasvases: number;
  /** Lo que sacan los pozos cada año, y lo que pueden sacar de más si hace falta. */
  pozos: number;
  pozosMas: number;
  usan: Record<UsoAgua, number>;
}
export function balancePorRegiones(
  estado: ConAgua,
  fecha: string,
  lluvia = lluviaDe(estado, fecha),
): Balance[] {
  const { agua: a, infraestructuras: i } = estado;
  const antes = aguaEn2010(estado);
  const usan = gastoDeAgua(estado, fecha);
  const [limpian] = depuracionDe(estado, usan);
  const { reutilizan } = datosDeAgua(estado);
  const plantas = i.redes.desaladoras;
  const van = porTrasvases(estado, zonasDe(estado));
  const nivel = a.pozos ?? 0;
  return antes.map((r, k) => {
    const sano = sanos(a.acuifero[k]!);
    return {
      rios: r.rios * lluvia[k]!,
      desaladoras: plantas.cap[k]! * parteAbierta(plantas.estado[k]!),
      reutiliza: limpian[k]! * reutilizan,
      trasvases: van[k]!,
      pozos: r.pozos * P.deja[nivel]! * sano,
      pozosMas: P.mas[nivel]! * todo(usan[k]!) * sano,
      usan: usan[k]!,
    };
  });
}
const entra = (b: Balance): number => b.rios + b.desaladoras + b.reutiliza + b.trasvases;

/** Los meses que aguantaría cada región si lloviera la mitad (60: cinco años o más). */
export function aguantan(estado: ConAgua, fecha: string): number[] {
  const mitad = aguaEn2010(estado).map(() => 0.5);
  return balancePorRegiones(estado, fecha, mitad).map((b, k) => {
    const falta = (todo(b.usan) - entra(b) - b.pozos - b.pozosMas) / 12;
    if (falta <= 0) return 60;
    return entre(Math.round(((1 - G.reserva / 2) * estado.agua.guarda[k]!) / falta), 0, 60);
  });
}

// ── Empezar ──

/** Pone el agua en los países que aún no la tienen: al empezar una partida o al cargar una de antes. */
export function ponerAgua({ paises, fecha }: Pick<Partida, 'paises' | 'fecha'>): void {
  for (const [pais, estado] of Object.entries(paises)) {
    if (estado.agua || !estado.economia || !estado.presupuesto || !estado.demografia) continue;
    if (!estado.infraestructuras) continue;
    const suyo = estado as unknown as ConAgua;
    const zonas = zonasDe(estado);
    const r = regionesDeAgua(pais, zonas);
    const gente = habitantes(suyo.demografia);
    const { cap } = suyo.infraestructuras.redes.embalses;
    const [sobra, justa] = G.llenos as [number, number];
    estado.agua = {
      clima: 0,
      llueve: r.map(() => 0),
      guarda: r.map(({ rios, usa }, k) => {
        const holgura = entre((rios / Math.max(0.1, todo(usa)) - 1) / 1.5, 0, 1);
        return cifras(cap[k]! * (justa + (sobra - justa) * holgura), 100);
      }),
      acuifero: r.map(({ pozos }) => (pozos > 0 ? 0.9 : 1)),
      falta: { campo: r.map(() => 0), industria: r.map(() => 0), hogares: r.map(() => 0) },
      corta: 'campo',
      ahorra: 0,
      regadio: 1,
      base: {
        hab: partesDe(estado).map((p) => Math.round(p * gente)),
        renta: cifras(suyo.economia.pib / Math.max(1, gente), 100),
        industria: Math.round(industriaDe(suyo.economia)),
        desde: fecha,
      },
      puesto: [0, 0, 0, 0],
    };
  }
}

// ── Lo que cuesta ──

/** Un dólar de obra en este país: los mismos en todas partes, algo menos en los países pobres. */
const localDe = (estado: InfraCompleta): number => {
  const { nivelPrecios } = estado.economia;
  const { renta, local } = energia.cuesta;
  return nivelPrecios * Math.min(1.3, rentaPorHabitante(estado) / nivelPrecios / renta) ** local;
};
/** Lo que cuesta al año modernizar el regadío (dólares de hoy). */
export function costeDelRiego(estado: InfraCompleta, nivel: number): number {
  const campo = suma(aguaEn2010(estado).map((r) => r.usa.campo));
  return Math.round(campo * 1e6 * R.ahorra[nivel]! * R.cuesta * localDe(estado));
}
/** Lo que se paga este año por los trasvases en obras. */
export const costeDeTrasvases = ({ agua: a }: Pick<ConAgua, 'agua'>): number =>
  Math.round(
    suma((a.trasvases ?? []).filter((t) => t.quedan > 0).map((t) => (12 * t.coste) / t.meses)),
  );
export function apuntarGastoAgua(estado: ConAgua): void {
  const gasto = costeDelRiego(estado, estado.agua.riego ?? 0) + costeDeTrasvases(estado);
  if (gasto) {
    estado.agua.gasto = gasto;
    estado.presupuesto.transversales.agua = gasto;
  } else {
    delete estado.agua.gasto;
    delete estado.presupuesto.transversales.agua;
  }
}

// ── Lo que se nota ──

/** La parte que le falta a cada uno en todo el país. */
export function faltaEnElPais(estado: ConAgua): Record<UsoAgua, number> {
  const { falta } = estado.agua;
  const r = aguaEn2010(estado);
  const media = (u: UsoAgua, pesos: number[]): number =>
    suma(falta[u].map((n, k) => n * pesos[k]!)) / Math.max(1e-9, suma(pesos));
  return {
    campo: media(
      'campo',
      r.map((x) => x.usa.campo),
    ),
    industria: media(
      'industria',
      r.map((x) => x.usa.industria),
    ),
    hogares: media('hogares', partesDe(estado)),
  };
}
/** Los puntos de popularidad que quita en un mes. */
export function popularidadPorAgua(estado: ConAgua): number {
  const falta = faltaEnElPais(estado);
  const [hogares, campo, tope] = E.popularidad as [number, number, number];
  const zonas = zonasDe(estado);
  const partes = partesDe(estado);
  const hay = llenos(estado);
  // (Y la región que da agua, si se está quedando sin ella.)
  const enfada = suma(
    (estado.agua.trasvases ?? []).filter(corre).map((t) => {
      const k = zonas.indexOf(t.de);
      return k >= 0 && hay[k]! < 0.45 ? V.alMes * Math.sqrt(partes[k]!) : 0;
    }),
  );
  const { regadio } = datosDeAgua(estado);
  return -Math.min(tope, hogares * falta.hogares + campo * regadio * falta.campo + enfada);
}
/** Lo que cambia el riesgo de una sequía o de una inundación con lo que llueve en el país. */
export function riesgoPorLluvia(estado: { agua?: Agua }, que: 'sequia' | 'inundacion'): number {
  const { agua: a } = estado;
  if (!a) return 1;
  const [min, max] = config.riesgo[que] as [number, number];
  return entre(
    Math.exp((que === 'sequia' ? -1.3 : 1.1) * a.clima) / config.riesgo.media[que],
    min,
    max,
  );
}
/** Una sequía o una inundación cambian lo que llueve: sobre todo, en una región. */
export function notarElTiempo(
  estado: ConAgua,
  que: 'sequia' | 'inundacion',
  intensidad: number,
  lugar: number,
): void {
  const { agua: a } = estado;
  const golpe = config.riesgo.golpe[que] * (0.4 + 0.3 * intensidad);
  const k = Math.floor((lugar % 1) * a.llueve.length);
  a.clima = cifras(entre(a.clima + 0.4 * golpe, -3, 3));
  a.llueve = a.llueve.map((n, i) => cifras(entre(n + golpe * (i === k ? 1 : 0.45), -3.2, 3.2)));
}
/** Lo que dan las centrales hidráulicas de cada región, según lo que llevan los ríos (1 = lo normal). */
export const aguaEnLasPresas = (estado: EstadoConInfra & { agua?: Agua }, k: number): number =>
  estado.agua
    ? entre(Math.exp(E.presas[0]! * (estado.agua.llueve[k] ?? 0)), E.presas[1]!, E.presas[2]!)
    : 1;

// ── Cada mes ──

/** Pasa un mes de agua en un país. Sin azar, llueve lo normal. Devuelve los trasvases que se terminan. */
export function mesDeAgua(estado: ConAgua, fecha: string, azar: Azar | null): Trasvase[] {
  const { agua: a, economia, presupuesto, infraestructuras: i } = estado;
  cambiaElTiempo(a, azar);
  // Lo que se decidió para el campo se nota poco a poco.
  a.ahorra = cifras(a.ahorra + haciaMeta(a.ahorra, R.ahorra[a.riego ?? 0]!, R.anios), 1e5);
  a.regadio = cifras(a.regadio + haciaMeta(a.regadio, T.veces[a.tierra ?? 1]!, T.anios), 1e5);
  // Los trasvases: las obras avanzan, y los hechos se cierran si la región que da agua se queda sin ella.
  const zonas = zonasDe(estado);
  const hay = llenos(estado);
  const listos: Trasvase[] = [];
  for (const t of a.trasvases ?? []) {
    if (t.quedan > 0) {
      t.quedan -= 1;
      if (t.quedan <= 0) listos.push(t);
      continue;
    }
    const suyos = hay[zonas.indexOf(t.de)] ?? 1;
    if (suyos < V.cierra) t.cerrado = true;
    else if (suyos > V.abre) delete t.cerrado;
  }
  // El agua de cada región.
  const de2010 = aguaEn2010(estado);
  const { cap, estado: estados } = i.redes.embalses;
  balancePorRegiones(estado, fecha).forEach((b, k) => {
    const pide = todo(b.usan) / 12;
    // (Un embalse mal cuidado no se puede llenar del todo.)
    const cabe = cap[k]! * parteAbierta(estados[k]!);
    const [lleno, suelta] = G.suelta as [number, number];
    const sobra = Math.max(0, a.guarda[k]! - lleno * cabe);
    let guarda = Math.min(cabe, a.guarda[k]! * (1 - G.pierde / 12) - (sobra * suelta) / 12);
    let pozos = b.pozos / 12;
    let falta = pide - entra(b) / 12;
    if (falta <= 0) {
      guarda = Math.min(cabe, guarda - falta);
      pozos = 0;
      falta = 0;
    } else {
      pozos = Math.min(pozos, falta);
      falta -= pozos;
      const reserva = G.reserva * cabe;
      const saca = Math.min(
        falta,
        Math.max(0, guarda - reserva) + 0.15 * Math.min(guarda, reserva),
      );
      guarda -= saca;
      falta -= saca;
      const mas = Math.min(falta, b.pozosMas / 12);
      pozos += mas;
      falta -= mas;
    }
    a.guarda[k] = cifras(guarda, 100);
    const cabenPozos = P.anios * Math.max(0.1, todo(de2010[k]!.usa));
    a.acuifero[k] = cifras(entre(a.acuifero[k]! - pozos / cabenPozos + P.recarga / 12, 0, 1), 1e5);
    const quita = repartirCorte(b.usan, 12 * Math.max(0, falta), a.corta);
    for (const u of USOS_AGUA) {
      const antes = a.falta[u][k]!;
      const nueva = antes + (quita[u] - antes) / 3;
      a.falta[u][k] = nueva < 0.0005 ? 0 : cifras(nueva);
    }
  });
  apuntarGastoAgua(estado);
  // Lo que nota la economía.
  const falta = faltaEnElPais(estado);
  const { regadio, depuran } = datosDeAgua(estado);
  const [campo, industria, comercio, precios] = a.puesto;
  const nuevo: Agua['puesto'] = [
    cifras(regadio * (T.rinde * (a.regadio - 1) - E.campo * falta.campo)),
    cifras(-E.industria * falta.industria),
    cifras(-E.comercio * falta.hogares),
    cifras(E.precios * regadio * falta.campo),
  ];
  if (nuevo[0] !== campo || nuevo[1] !== industria || nuevo[2] !== comercio) {
    moverSectores(economia, (s) =>
      s === 'agricultura'
        ? (1 + nuevo[0]) / (1 + campo)
        : s === 'manufactura' || s === 'mineriaEnergia'
          ? (1 + nuevo[1]) / (1 + industria)
          : s === 'comercio'
            ? (1 + nuevo[2]) / (1 + comercio)
            : 1,
    );
  }
  if (nuevo[3] !== precios) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + nuevo[3] - precios;
  }
  a.puesto = nuevo;
  // Lo que notan la sanidad y el medio ambiente.
  if (presupuesto.servicios) {
    const limpia = parteDepurada(estado) - depuran;
    const [ambiente, salud] = E.sucia as [number, number];
    const pesos = de2010.map((r) => todo(r.usa));
    const vacios =
      suma(a.acuifero.map((n, k) => (n - (de2010[k]!.pozos > 0 ? 0.9 : 1)) * pesos[k]!)) /
      Math.max(1e-9, suma(pesos));
    const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
    const puntos = {
      medioambiente: decimas(ambiente * limpia + E.acuifero * vacios),
      sanidad: decimas(salud * limpia - E.sanidad * falta.hogares),
    };
    const quedan = Object.entries(puntos).filter(([, n]) => n);
    if (quedan.length > 0) presupuesto.servicios.agua = Object.fromEntries(quedan);
    else delete presupuesto.servicios.agua;
  }
  const malestar = cifras(E.malestar * (falta.hogares + 0.3 * regadio * falta.campo));
  if (malestar) a.malestar = malestar;
  else delete a.malestar;
  // Lo que se usa de cada obra de agua.
  const [limpian] = depuracionDe(estado);
  i.usan.embalses = Math.round(suma(a.guarda));
  i.usan.desaladoras = Math.round(0.85 * suma(i.redes.desaladoras.cap));
  i.usan.depuradoras = Math.round(suma(limpian));
  return listos;
}
/** Lo que se acerca en un mes a donde va, si tarda unos años en llegar. */
const haciaMeta = (hoy: number, meta: number, anios: number): number =>
  Math.abs(meta - hoy) < 0.0005 ? meta - hoy : (meta - hoy) / (6 * anios);

// ── Las obras de agua ──

export const OBRAS_DE_AGUA = ['embalses', 'desaladoras', 'depuradoras'] as const;
export type ObraDeAgua = (typeof OBRAS_DE_AGUA)[number];
export const esDeAgua = (tipo: string): tipo is ObraDeAgua =>
  (OBRAS_DE_AGUA as readonly string[]).includes(tipo);
/** El tamaño de una obra normal (hm³): mayor, en un país que gasta más. */
export function hm3DeUna(estado: ConAgua, tipo: ObraDeAgua): number {
  const n =
    suma(aguaEn2010(estado).map((r) => todo(r.usa))) * (tipo === 'embalses' ? 0.004 : 0.001);
  const orden = 10 ** Math.floor(Math.log10(Math.max(0.1, n)));
  const veces = n / orden;
  return Number(
    (orden * (veces < 1.5 ? 1 : veces < 3.5 ? 2 : veces < 7.5 ? 5 : 10)).toPrecision(2),
  );
}
/** Cuántas se pueden pedir de una vez en una región. */
export function maximoDeAgua(estado: ConAgua, tipo: ObraDeAgua, region: string): number {
  const caben = cabeDeAgua(estado, tipo, region) / hm3DeUna(estado, tipo);
  return caben < 0.3 ? 0 : entre(Math.round(caben), 1, 20);
}
/** Lo que se puede construir todavía de una vez en una región (hm³). */
export function cabeDeAgua(estado: ConAgua, tipo: ObraDeAgua, region: string): number {
  const k = zonasDe(estado).indexOf(region);
  const r = aguaEn2010(estado)[k];
  if (!r) return 0;
  const O = config.obras;
  const usan = gastoDeAgua(estado)[k]!;
  if (tipo === 'desaladoras') return O.deUna.desaladoras * todo(usan);
  if (tipo === 'depuradoras') {
    const vuelve = VUELVE.hogares * usan.hogares + VUELVE.industria * usan.industria;
    const hay = estado.infraestructuras.redes.depuradoras.cap[k]!;
    return Math.min(O.deUna.depuradoras * vuelve, 1.05 * vuelve - hay);
  }
  // (En un río cabe lo que lleva en un par de años.)
  const hay = estado.infraestructuras.redes.embalses.cap[k]!;
  return Math.min(O.deUna.embalses * Math.max(r.rios, todo(r.usa)), O.cabe * r.rios - hay);
}
/** Los puntos de popularidad de una obra de agua: más, donde falta. */
export function gustoDelAgua(
  estado: ConAgua,
  tipo: ObraDeAgua,
  region: string,
  hm3: number,
): [number, number] {
  const k = Math.max(0, zonasDe(estado).indexOf(region));
  const parte = Math.sqrt(partesDe(estado)[k] ?? 0);
  const grande = entre(Math.sqrt(hm3 / Math.max(0.1, cabeDeAgua(estado, tipo, region))), 0.2, 1);
  const seca = tipo === 'depuradoras' ? 1 : 1.5 - (llenos(estado)[k] ?? 0.5);
  const [empieza, acaba] = config.obras.puntos[tipo] as [number, number];
  const con = (n: number): number => Math.round(10 * n * parte * grande) / 10 || 0;
  return [con(empieza), con(acaba * seca)];
}
/** Cómo queda una región con una obra de agua (o sin ella, con menos de cero hm³). */
export function trasObraDeAgua(
  estado: ConAgua,
  tipo: ObraDeAgua,
  region: string,
  hm3: number,
  fecha: string,
): { aguanta: [number, number]; depurada: [number, number] } {
  const k = Math.max(0, zonasDe(estado).indexOf(region));
  const { infraestructuras: i, agua: a } = estado;
  const red = i.redes[tipo];
  const mas = (l: readonly number[], n: number): number[] =>
    l.map((x, j) => (j === k ? Math.max(0, x + n) : x));
  const despues: ConAgua = {
    ...estado,
    infraestructuras: {
      ...i,
      redes: { ...i.redes, [tipo]: { ...red, cap: mas(red.cap, hm3) } },
    },
    // (Un embalse nuevo acaba tan lleno como los demás de la región.)
    agua: {
      ...a,
      guarda:
        tipo === 'embalses' ? mas(a.guarda, hm3 * Math.max(0.3, llenos(estado)[k]!)) : a.guarda,
    },
  };
  return {
    aguanta: [aguantan(estado, fecha)[k]!, aguantan(despues, fecha)[k]!],
    depurada: [parteDepurada(estado), parteDepurada(despues)],
  };
}
/** El agua que se gasta por cada una que llega (con lo que llueve hoy): por encima de 1, sale de lo guardado. */
export function esfuerzoDe(b: Balance): number {
  return todo(b.usan) / Math.max(1e-6, entra(b));
}
export function esfuerzoDelPais(estado: ConAgua, fecha: string): number {
  const balance = balancePorRegiones(estado, fecha);
  return suma(balance.map((b) => todo(b.usan))) / Math.max(1e-6, suma(balance.map(entra)));
}
/** Cómo está el agua de cada región, en el orden de las del país. */
export interface AguaDeRegion {
  region: string;
  parte: number;
  lluvia: number;
  /** Lo que hay en los embalses y lo que cabe (hm³). */
  guarda: number;
  cabe: number;
  lleno: number;
  acuifero: number;
  balance: Balance;
  esfuerzo: number;
  /** Los meses que aguanta si llueve la mitad (60, cinco años o más). */
  aguanta: number;
  falta: Record<UsoAgua, number>;
}
export function aguaPorRegiones(estado: ConAgua, fecha: string): AguaDeRegion[] {
  const { agua: a, infraestructuras: i } = estado;
  const partes = partesDe(estado);
  const lluvia = lluviaDe(estado, fecha);
  const balance = balancePorRegiones(estado, fecha, lluvia);
  const meses = aguantan(estado, fecha);
  const hay = llenos(estado);
  return zonasDe(estado).map((region, k) => ({
    region,
    parte: partes[k]!,
    lluvia: lluvia[k]!,
    guarda: a.guarda[k]!,
    cabe: i.redes.embalses.cap[k]!,
    lleno: hay[k]!,
    acuifero: a.acuifero[k]!,
    balance: balance[k]!,
    esfuerzo: esfuerzoDe(balance[k]!),
    aguanta: meses[k]!,
    falta: {
      campo: a.falta.campo[k]!,
      industria: a.falta.industria[k]!,
      hogares: a.falta.hogares[k]!,
    },
  }));
}
