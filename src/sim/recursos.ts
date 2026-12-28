/**
 * Los recursos naturales (Fase 50, GDD 6.8): las minas de cada región, los bosques, la pesca y la tierra de cultivo.
 * Cada mes:
 *
 * - **Lo que se saca se acaba.** Cuando a un yacimiento le quedan pocos años, da cada vez menos y, al final, se
 *   cierra: la región pierde esos empleos. Para seguir hay que abrir otras minas o encontrar yacimientos nuevos.
 * - **Sacar más o menos se nota** en la minería, en el empleo de las regiones que viven de ella, en lo que ingresa el
 *   Estado y en el medio ambiente.
 * - **Los bosques y los peces vuelven** si no se abusa de ellos; si se abusa, hay menos madera y menos pescado.
 *
 * El petróleo y el gas van aparte (src/sim/combustibles.ts), y el agua también (src/sim/agua.ts). Lo que se decide está
 * en src/sim/decidir-recursos.ts. Motor puro, sin interfaz; los parámetros, en config/recursos.json.
 */
import type { Azar } from './azar';
import config from './config/recursos.json';
import { cambiarEmpleo, moverSectores } from './economia';
import { habitantes } from './demografia';
import type { ComercioPais } from './comercio';
import type { Energia } from './energia';
import type { Explotacion } from './explotacion';
import {
  paisDe,
  rentaPorHabitante,
  zonasDe,
  type EstadoConInfra,
  type InfraCompleta,
} from './infraestructuras';
import type { Partida } from './partida';
import {
  MINERALES,
  recursosDe2010,
  valeEn2010,
  type Mineral,
  type RecursosDe2010,
  type Yacimiento,
} from './recursos-2010';
import { partesDe } from './telecom';

const A = config.agota;
const R = config.ritmo;
const B = config.bosque;
const P = config.pesca;
const E = config.efectos;

/** Parar, sacar menos, lo normal o sacar más. */
export type NivelRitmo = 0 | 1 | 2 | 3;
/** Proteger, replantar, como en 2010, talar más o talar para cultivar. */
export type NivelBosque = 0 | 1 | 2 | 3 | 4;
/** Proteger, pescar menos, como en 2010 o sin límites. */
export type NivelPesca = 0 | 1 | 2 | 3;
export type NivelCriaderos = 0 | 1 | 2;
/** Pequeña, mediana o grande; y poco, bastante o mucho dinero para buscar. */
export type Tamano = 0 | 1 | 2;

export interface Minas {
  /** Lo que se saca al año. */
  saca: number;
  /** Cada yacimiento: la región, lo que puede sacar al año y lo que queda. */
  hay: Yacimiento[];
  ritmo?: NivelRitmo;
  /** Por dónde va de verdad (tarda unos meses en notarse). */
  va?: number;
}
export interface MinaNueva {
  id: string;
  que: Mineral;
  region: string;
  /** Lo que sacará al año. */
  saca: number;
  desde: string;
  meses: number;
  quedan: number;
  /** Lo que paga el Estado (dólares), y las protestas que ha tenido. */
  coste: number;
  protestas?: number;
}
export interface Busqueda {
  id: string;
  que: Mineral;
  region: string;
  gasto: Tamano;
  desde: string;
  meses: number;
  quedan: number;
  coste: number;
}
export interface Recursos {
  minas: Partial<Record<Mineral, Minas>>;
  /** Los bosques, los peces y la tierra de cultivo frente a 2010 (los peces, frente a los que caben). */
  bosque: {
    hay: number;
    madera: number;
    norma?: NivelBosque;
    /** Lo que habría si no se hiciera nada, donde ya crecían en 2010: eso no mejora el medio ambiente. */
    solo?: number;
  };
  pesca: {
    peces: number;
    captura: number;
    cria: number;
    norma?: NivelPesca;
    criaderos?: NivelCriaderos;
    agotada?: true;
  };
  tierra: number;
  obras?: MinaNueva[];
  buscan?: Busqueda[];
  /** Las veces que se ha buscado cada mineral en cada región. */
  buscado?: Record<string, number>;
  contador?: number;
  /** Lo que valían la minería, el campo y todo el país al empezar, y por habitante (dólares de 2010). */
  base: { mineria: number; campo: number; pib?: number; renta?: number };
  /** Lo que ya han cambiado la minería, el campo y el empleo. */
  puesto: [mineria: number, campo: number, empleo: number];
  /** Lo que cuesta al Estado al año (dólares; negativo, lo que ingresa de más). */
  gasto?: number;
  /** Los minerales que no se dejan vender fuera, y desde cuándo (Fase 51). */
  veto?: Partial<Record<Mineral, string>>;
  /** De quién son las empresas, lo que cobra el Estado y las reservas (Fase 51). */
  explotacion?: Explotacion;
  /** Lo que ha cambiado la producción del país por los precios del mundo (Fase 51). */
  renta?: number;
}
export type ConRecursos = InfraCompleta & {
  recursos: Recursos;
  energia?: Energia;
  comercio?: Pick<ComercioPais, 'cubre'>;
};
export const conRecursos = <X extends EstadoConInfra & { recursos?: Recursos }>(
  estado: X | undefined,
): estado is X & ConRecursos =>
  !!(
    estado?.recursos &&
    estado.economia &&
    estado.presupuesto &&
    estado.demografia &&
    estado.infraestructuras
  );

/** El precio de cada mineral frente a 2010. */
export type Precios = Readonly<Partial<Record<Mineral, number>>>;
/** Lo que hacen las empresas con los precios del mundo (src/sim/mercado-recursos.ts). */
export interface Empuje {
  /** Lo que amplían las minas al año (parte; negativo, las dejan caer). */
  crece?: Partial<Record<Mineral, number>>;
  /** Lo que encuentran al lado de lo que ya explotan, frente a lo normal. */
  busca?: Partial<Record<Mineral, number>>;
  /** Lo más que se saca, si no se deja vender fuera: lo que gasta el país. */
  tope?: Partial<Record<Mineral, number>>;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
/** (Con cuatro o cinco cifras basta, y ocupa menos en la partida guardada.) */
const corto = (n: number, c = 5): number =>
  n > 0 && Number.isFinite(n) ? Number(n.toPrecision(c)) : 0;

export const de2010 = (estado: InfraCompleta): RecursosDe2010 => {
  const zonas = zonasDe(estado);
  return recursosDe2010(paisDe(estado, zonas), zonas);
};
export const mineralesDe = ({ recursos: r }: Pick<ConRecursos, 'recursos'>): Mineral[] =>
  MINERALES.filter((que) => r.minas[que]);
/** Los años que durará lo que se conoce al ritmo de ahora. */
export function aniosQueQuedan({ saca, hay }: Pick<Minas, 'saca' | 'hay'>): number {
  return saca > 0 ? suma(hay.map((y) => y[2])) / saca : Infinity;
}
/** Lo que da una mina: con lo que manda el Gobierno. */
const ritmoDe = (m: Minas): number => m.va ?? R.veces[m.ritmo ?? 2]!;
const sacaAhora = (m: Minas): number => corto(ritmoDe(m) * suma(m.hay.map((y) => y[1])));

// ── Empezar ──

/** Pone los de 2010 a los países que no los tienen. */
export function ponerRecursos({ paises }: Pick<Partida, 'paises'>): void {
  for (const [pais, estado] of Object.entries(paises)) {
    if (estado.recursos || !estado.economia || !estado.presupuesto || !estado.demografia) continue;
    if (!estado.infraestructuras) continue;
    const r = recursosDe2010(pais, zonasDe(estado));
    const { sectores } = estado.economia;
    estado.recursos = {
      minas: Object.fromEntries(
        MINERALES.flatMap((que) => {
          const hay = r.minas[que];
          if (!hay) return [];
          const suyas = hay.map(([k, saca, queda]): Yacimiento => [k, corto(saca), corto(queda)]);
          return [[que, { saca: corto(suma(suyas.map((y) => y[1]))), hay: suyas }]];
        }),
      ),
      bosque: { hay: 1, madera: 1 },
      pesca: { peces: r.pesca.peces, captura: 1, cria: 1 },
      tierra: 1,
      base: {
        mineria: Math.round(sectores.mineriaEnergia.valor),
        campo: Math.round(sectores.agricultura.valor),
        pib: Math.round(estado.economia.pib),
        renta: Math.round(estado.economia.pib / Math.max(1, habitantes(estado.demografia))),
      },
      puesto: [0, 0, 0],
    };
  }
}

// ── Lo que vale ──

/** Lo que vale lo que saca una región (dólares de 2010, a los precios de 2010), hoy y en 2010. */
export function minasDeRegion(estado: ConRecursos, k: number): { hoy: number; era: number } {
  const r = de2010(estado);
  let hoy = 0;
  let era = 0;
  for (const que of MINERALES) {
    const m = estado.recursos.minas[que];
    if (m) for (const [z, cap] of m.hay) if (z === k) hoy += valeEn2010(que, cap * ritmoDe(m));
    for (const [z, saca] of r.minas[que] ?? []) if (z === k) era += valeEn2010(que, saca);
  }
  return { hoy, era };
}
/** Lo que valen la madera y el pescado de un año (dólares de 2010), hoy y en 2010. */
export function maderaYPesca(estado: ConRecursos): Record<'madera' | 'pesca', [number, number]> {
  const r = de2010(estado);
  const { bosque, pesca } = estado.recursos;
  const madera = 1e6 * r.bosque.madera * B.precio;
  const captura = 1e3 * r.pesca.captura * P.precio;
  const cria = 1e3 * r.pesca.cria * P.criaderos.precio;
  return {
    madera: [madera * bosque.madera, madera],
    pesca: [captura * pesca.captura + cria * pesca.cria, captura + cria],
  };
}
/** Lo que vale todo lo que sacan las minas al año, con los precios de hoy (dólares de 2010). */
export const valorDeMinas = ({ recursos: r }: Pick<ConRecursos, 'recursos'>, p: Precios = {}) =>
  suma(
    mineralesDe({ recursos: r }).map((que) => valeEn2010(que, r.minas[que]!.saca) * (p[que] ?? 1)),
  );

// ── Lo que cuesta ──

/** Un dólar de obra en este país: los mismos en todas partes, algo menos en los países pobres. */
export const cuestaAqui = (estado: InfraCompleta): number => {
  const { nivelPrecios } = estado.economia;
  return (
    nivelPrecios * entre((rentaPorHabitante(estado) / nivelPrecios / 30000) ** 0.45, 0.25, 1.3)
  );
};
/** Lo que cuesta al año lo que se hace con los bosques o con los criaderos (dólares de hoy). */
export function costeDeNormas(
  estado: ConRecursos,
  normas: { bosque?: NivelBosque; criaderos?: NivelCriaderos } = {},
): number {
  const { bosque, pesca } = estado.recursos;
  const r = de2010(estado);
  const n = normas.bosque ?? bosque.norma ?? 2;
  const c = normas.criaderos ?? pesca.criaderos ?? 0;
  const { ayuda, precio } = P.criaderos;
  return Math.round(
    r.bosque.km2 * bosque.hay * B.coste[n]! * cuestaAqui(estado) +
      1e3 * r.pesca.cria * pesca.cria * precio * ayuda[c]! * estado.economia.nivelPrecios,
  );
}
const alAnio = (l: readonly { coste: number; meses: number }[]): number =>
  suma(l.map(({ coste, meses }) => (12 * coste) / meses));
/** Apunta en el presupuesto lo que cuestan las minas en obras, las búsquedas y las normas, y lo que se ingresa. */
export function apuntarGastoRecursos(estado: ConRecursos, precios: Precios = {}): void {
  const { recursos: r, economia, presupuesto } = estado;
  const x = r.explotacion;
  const era = suma(
    Object.entries(de2010(estado).minas).map(([que, l]) =>
      valeEn2010(que as Mineral, suma(l.map((y) => y[1]))),
    ),
  );
  // (Las cantidades se guardan redondeadas: una diferencia mínima no cuenta. Con lo que crece el país ya crecen los
  // demás ingresos: para que las minas den de más, tienen que crecer algo.)
  const crecido = Math.max(1, economia.pib / (r.base.pib ?? economia.pib)) ** E.crecido;
  const cambia = valorDeMinas(estado, precios) - crecido * era;
  const deMas = Math.abs(cambia) < 2e-4 * era ? 0 : cambia;
  const gasto = Math.round(
    alAnio(r.obras ?? []) +
      alAnio(r.buscan ?? []) +
      alAnio(x?.pagos ?? []) +
      costeDeNormas(estado) +
      ((x?.compras ?? 0) - (x?.ingresa ?? 0) - E.estado * deMas) * economia.nivelPrecios,
  );
  if (gasto) {
    r.gasto = gasto;
    presupuesto.transversales.recursos = gasto;
  } else {
    delete r.gasto;
    delete presupuesto.transversales.recursos;
  }
}

// ── Cada mes ──

/** Lo que ha pasado en un mes. */
export interface MesDeRecursos {
  abren: MinaNueva[];
  agotadas: { que: Mineral; k: number; valia: number }[];
  acaban: Busqueda[];
  protestas: MinaNueva[];
  accidentes: { que: Mineral; k: number }[];
  peces?: 'agotada' | 'vuelven';
}
/** Lo que protesta un país por el medio ambiente: más, cuanto más rico. */
export const concienciaDe = (estado: InfraCompleta): number =>
  entre(rentaPorHabitante(estado) / estado.economia.nivelPrecios / 35000, 0.05, 1.2);

function mesDeMinas(
  estado: ConRecursos,
  azar: Azar | null,
  { crece = {}, busca = {}, tope = {} }: Empuje,
): Pick<MesDeRecursos, 'agotadas' | 'accidentes'> {
  const agotadas: MesDeRecursos['agotadas'] = [];
  const accidentes: MesDeRecursos['accidentes'] = [];
  const { minas } = estado.recursos;
  for (const que of mineralesDe(estado)) {
    const m = minas[que]!;
    const cabe = suma(m.hay.map((y) => y[1]));
    const meta = Math.min(R.veces[m.ritmo ?? 2]!, cabe > 0 ? (tope[que] ?? Infinity) / cabe : 1);
    const hoy = m.va ?? 1;
    const amplian = crece[que] ?? 0;
    const repone = Math.min(A.reponeMas, A.repone * Math.max(0, busca[que] ?? 1));
    if (hoy !== meta) {
      const va = hoy + entre(meta - hoy, -R.alMes, R.alMes);
      if (Math.abs(va - 1) < 1e-9) delete m.va;
      else m.va = Math.round(1000 * va) / 1000;
    }
    const veces = ritmoDe(m);
    for (const y of m.hay) {
      const [k, cap, queda] = y;
      if (!(cap > 0)) continue;
      const anios = queda / cap;
      // (Cuando queda poco, cada vez cuesta más sacarlo.)
      let puede = cap * (1 - (A.cae * entre(1 - anios / A.anios, 0, 1)) / 12);
      // (Las empresas amplían donde queda para años; si no compensa, las dejan caer en todas partes.)
      puede *= 1 + (amplian * (amplian > 0 ? entre(anios / A.anios - 1, 0, 1) : 1)) / 12;
      if (
        azar &&
        m.ritmo === 3 &&
        azar.probabilidad((R.accidente * Math.min(1, cap / m.saca || 0)) / 12)
      ) {
        puede *= 0.85;
        accidentes.push({ que, k });
      }
      y[2] = corto(Math.max(0, queda - (cap * veces * (1 - repone)) / 12), 7);
      if (y[2] < A.cierra * puede) {
        agotadas.push({ que, k, valia: valeEn2010(que, cap) });
        puede = 0;
      }
      y[1] = corto(puede);
    }
    m.saca = sacaAhora(m);
  }
  return { agotadas, accidentes };
}
/** Las minas en obras y las búsquedas avanzan. */
function mesDeObras(
  estado: ConRecursos,
  azar: Azar | null,
): Pick<MesDeRecursos, 'abren' | 'acaban' | 'protestas'> {
  const { recursos: r } = estado;
  const zonas = zonasDe(estado);
  const abren: MinaNueva[] = [];
  const protestas: MinaNueva[] = [];
  const conciencia = concienciaDe(estado);
  for (const o of r.obras ?? []) {
    o.quedan -= 1;
    if (o.quedan <= 0) {
      ponerMina(r, o.que, zonas.indexOf(o.region), o.saca);
      abren.push(o);
      continue;
    }
    // (La gente que vive cerca puede protestar: las obras se retrasan. Como mucho, dos veces.)
    const sucio = config.minerales[o.que].sucio;
    const teme = config.mina.protesta * conciencia * sucio * 0.7;
    if (azar && (o.protestas ?? 0) < 2 && azar.probabilidad(teme / 12)) {
      o.protestas = (o.protestas ?? 0) + 1;
      o.quedan += config.mina.retrasa;
      o.meses += config.mina.retrasa;
      protestas.push(o);
    }
  }
  if (abren.length > 0) {
    r.obras = r.obras!.filter((o) => o.quedan > 0);
    if (r.obras.length === 0) delete r.obras;
  }
  for (const b of r.buscan ?? []) b.quedan -= 1;
  const acaban = (r.buscan ?? []).filter((b) => b.quedan <= 0);
  if (acaban.length > 0) {
    r.buscan = r.buscan!.filter((b) => b.quedan > 0);
    if (r.buscan.length === 0) delete r.buscan;
  }
  return { abren, acaban, protestas };
}
/** Suma lo que saca una mina nueva a las de su región. */
export function ponerMina(r: Recursos, que: Mineral, k: number, saca: number): void {
  const m = r.minas[que];
  const y = m?.hay.find(([z]) => z === k);
  if (!m || !y) return;
  y[1] = corto(y[1] + saca);
  m.saca = sacaAhora(m);
}
/** Suma lo que se ha encontrado a lo que queda en una región. */
export function ponerYacimiento(r: Recursos, que: Mineral, k: number, cuanto: number): void {
  const m = (r.minas[que] ??= { saca: 0, hay: [] });
  const y = m.hay.find(([z]) => z === k);
  if (y) y[2] = corto(y[2] + cuanto, 7);
  else m.hay.push([k, 0, corto(cuanto)]);
}

function mesDeBosques(estado: ConRecursos): void {
  const { recursos: r } = estado;
  const { bosque: suyo, cultivo } = de2010(estado);
  const n = r.bosque.norma ?? 2;
  if (suyo.km2 > 0) {
    // (Lo que ya cambiaba en 2010 se va frenando si no se hace nada: queda menos por talar o por crecer.)
    const antes = r.bosque.hay;
    const hoy = entre(antes * (1 + (suyo.cambia * 0.7 + B.cambia[n]!) / 1200), 0.02, 1.6);
    r.bosque.hay = Math.round(1e6 * hoy) / 1e6;
    if (suyo.cambia > 0) {
      const solo = (r.bosque.solo ?? 1) * (1 + (suyo.cambia * 0.7) / 1200);
      r.bosque.solo = Math.round(1e6 * Math.min(1.6, solo)) / 1e6;
    }
    if (hoy < antes && cultivo.hectareas > 0) {
      const talado = 100 * suyo.km2 * (antes - hoy);
      const crece = (talado * B.tierra[n]!) / (1e6 * cultivo.hectareas);
      r.tierra = Math.round(1e6 * Math.min(B.tope, r.tierra + Math.min(crece, B.crece / 12))) / 1e6;
    }
  }
  const meta = B.madera[n]! * Math.min(1.25, r.bosque.hay ** 1.2);
  r.bosque.madera = Math.round(1e5 * (r.bosque.madera + (meta - r.bosque.madera) / B.meses)) / 1e5;
}
function mesDePesca(estado: ConRecursos): MesDeRecursos['peces'] {
  const { pesca } = estado.recursos;
  const { peces: era, captura, cria } = de2010(estado).pesca;
  const { criaderos: C } = P;
  if (cria > 0) {
    const nivel = pesca.criaderos ?? 0;
    const tope = C.tope[nivel]!;
    if (pesca.cria < tope) {
      pesca.cria = Math.round(1e5 * Math.min(tope, pesca.cria * (1 + C.crece[nivel]! / 12))) / 1e5;
    } else if (pesca.cria > tope) {
      // (Sin la ayuda, algunos cierran.)
      pesca.cria = Math.round(1e5 * Math.max(tope, pesca.cria * (1 - 0.06 / 12))) / 1e5;
    }
  }
  if (!(captura > 0)) return undefined;
  const esfuerzo = P.esfuerzo[pesca.norma ?? 2]!;
  // (Lo que se pesca en 2010 es algo más de lo que se recupera.)
  const sacan = P.sobra * P.crece * era * (1 - era) * esfuerzo * (pesca.peces / era);
  const nacen = P.crece * pesca.peces * (1 - pesca.peces);
  pesca.peces = Math.round(1e6 * entre(pesca.peces + (nacen - sacan) / 12, 0.02, 1)) / 1e6;
  const meta = esfuerzo * (pesca.peces / era);
  pesca.captura = Math.round(1e5 * (pesca.captura + (meta - pesca.captura) / 3)) / 1e5;
  if (!pesca.agotada && pesca.peces < P.agotada) {
    pesca.agotada = true;
    return 'agotada';
  }
  if (pesca.agotada && pesca.peces > P.vuelve) {
    delete pesca.agotada;
    return 'vuelven';
  }
  return undefined;
}

/** Puntos de medio ambiente por las minas, los bosques y los peces, frente a 2010. */
export function ambienteDeRecursos(estado: ConRecursos): number {
  const { recursos: r, economia } = estado;
  const suyo = de2010(estado);
  const { ambiente: W } = E;
  const sucio = suma(
    MINERALES.map((que) => {
      const era = suma((suyo.minas[que] ?? []).map((y) => y[1]));
      const hoy = r.minas[que]?.saca ?? 0;
      return hoy === era ? 0 : config.minerales[que].sucio * valeEn2010(que, hoy - era);
    }),
  );
  const conPesca = suyo.pesca.captura > 0 ? 1 : 0;
  const conBosque = entre(suyo.bosque.km2 / 60000, 0, 1);
  const puntos =
    -W.minas * entre(sucio / Math.max(1, economia.pib), -0.08, 0.2) +
    W.bosque * conBosque * (r.bosque.hay - (r.bosque.solo ?? 1)) +
    W.peces * conPesca * (r.pesca.peces - suyo.pesca.peces);
  return Math.round(10 * entre(puntos, W.limites[0]!, W.limites[1]!)) / 10 || 0;
}

/** Lo que notan la economía, el empleo de cada región y el medio ambiente. */
export function notarRecursos(estado: ConRecursos): void {
  const { recursos: r, economia, presupuesto, territorio } = estado;
  const zonas = zonasDe(estado);
  const suyo = de2010(estado);
  const minas = zonas.map((_, k) => {
    const { hoy, era } = minasDeRegion(estado, k);
    return hoy - era;
  });
  const { madera, pesca } = maderaYPesca(estado);
  const campo = zonas.map(
    (_, k) =>
      (madera[0] - madera[1]) * (suyo.bosque.partes[k] ?? 0) +
      (pesca[0] - pesca[1]) * (suyo.pesca.partes[k] ?? 0),
  );
  const [min, max] = E.limites as [number, number];
  const redondo = (n: number): number => Math.round(1e5 * n) / 1e5 || 0;
  const mineria = redondo(entre((E.mineria * suma(minas)) / Math.max(1, r.base.mineria), min, max));
  const agricultura = redondo(
    entre(
      (E.campo * suma(campo)) / Math.max(1, r.base.campo) + E.tierra * (r.tierra - 1),
      min,
      max,
    ),
  );
  const [antesMinas, antesCampo, antesEmpleo] = r.puesto;
  if (mineria !== antesMinas || agricultura !== antesCampo) {
    moverSectores(economia, (s) =>
      s === 'mineriaEnergia'
        ? (1 + mineria) / (1 + antesMinas)
        : s === 'agricultura'
          ? (1 + agricultura) / (1 + antesCampo)
          : 1,
    );
  }
  const empleo = redondo(
    entre((E.empleo * (suma(minas) + suma(campo))) / Math.max(1, economia.pib), -0.12, 0.12),
  );
  if (Math.abs(empleo - antesEmpleo) >= 2e-5) cambiarEmpleo(economia, empleo - antesEmpleo);
  r.puesto = [mineria, agricultura, Math.abs(empleo - antesEmpleo) >= 2e-5 ? empleo : antesEmpleo];
  if (territorio) {
    // (Lo que gana o pierde cada región frente a lo que produce.)
    const partes = partesDe(estado);
    const dan = zonas.flatMap((id, k): [string, number][] => {
      const pib = economia.pib * partes[k]! * territorio.regiones[id]!.renta;
      const n = entre((E.empleo * (minas[k]! + campo[k]!)) / Math.max(1, pib), -0.2, 0.2);
      return Math.abs(n) >= 0.0005 ? [[id, Math.round(1e4 * n) / 1e4]] : [];
    });
    if (dan.length > 0) territorio.recursos = Object.fromEntries(dan);
    else delete territorio.recursos;
  }
  if (presupuesto.servicios) {
    const puntos = ambienteDeRecursos(estado);
    if (puntos) presupuesto.servicios.recursos = { medioambiente: puntos };
    else delete presupuesto.servicios.recursos;
  }
}

/** Pasa un mes en un país. Sin azar no hay protestas ni accidentes. */
export function mesDeRecursos(
  estado: ConRecursos,
  azar: Azar | null,
  precios: Precios = {},
  empuje: Empuje = {},
): MesDeRecursos {
  const mes: MesDeRecursos = { ...mesDeMinas(estado, azar, empuje), ...mesDeObras(estado, azar) };
  mesDeBosques(estado);
  const peces = mesDePesca(estado);
  if (peces) mes.peces = peces;
  notarRecursos(estado);
  apuntarGastoRecursos(estado, precios);
  return mes;
}
