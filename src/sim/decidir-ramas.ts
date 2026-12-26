/**
 * Lo que se decide sobre los sectores (Fase 52): ayudar a uno o cobrarle un impuesto especial, en varios niveles;
 * acelerar la vuelta de lo que se ha parado, y comprar a cualquier precio las piezas que faltan. También lo que hacen los
 * demás países y lo que se avisa. El modelo, en src/sim/ramas.ts; los parámetros, en config/ramas.json.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/ramas.json';
import { seReconvierte } from './industria';
import { cerrarFabricas, pasarPlanes, POPULARIDAD_DE_CERRAR } from './decidir-industria';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import {
  apuntarRamas,
  cambioDeRamas,
  conRamas,
  costeDeAyuda,
  costeDePiezas,
  empujes,
  encajeDe,
  FICHAS,
  llegaCon,
  loQueLesFalta,
  mesDelMundoDeRamas,
  mesDeRamas,
  mirarHoy,
  MOTIVOS,
  NIVELES_AYUDA,
  nuevoParon,
  pasarParones,
  RAMAS,
  sitioDeRama,
  trabajoDeRamas,
  porFirmas,
  porPlanes,
  valoresDeRamas,
  type ConRamas,
  type DeHoy,
  type Motivo,
  type NivelAyuda,
  type Paron,
  type Rama,
} from './ramas';

const A = config.ayuda;
const V = config.avisos;
const I = config.ia;
const P = config.parones;

export type AccionRamas =
  /** Ayudar a un sector (1 a 3), cobrarle un impuesto especial (−1 y −2) o nada (0). */
  | { ayuda: { rama: Rama; nivel: NivelAyuda } }
  /** Pagar para que vuelva antes lo que se ha parado en el país. */
  | { acelera: { rama: Rama } }
  /** Comprar a cualquier precio las piezas que faltan, o dejarlo. */
  | { piezas: { rama: Rama; si: boolean } };

/** Lo que se cuenta en las noticias de un sector. */
export interface HechoRamas {
  rama: Rama;
  nivel?: [antes: NivelAyuda, ahora: NivelAyuda];
  /** Lo que cuesta (o da) al año, en dólares de 2010. */
  coste?: number;
  /** Lo que ha cambiado en un año (tanto por uno) y por qué. */
  cambio?: number;
  por?: Motivo | 'pais' | 'ayuda' | 'paron' | 'plan' | 'empresas';
  /** Lo que se ha parado, los meses, lo que pesa el país en el mundo y el desastre que lo ha causado. */
  parte?: number;
  meses?: number;
  mundo?: number;
  desastre?: string;
  /** Cuando faltan piezas: quién las hace, a qué sectores les faltan y lo que pierde el país (parte del PIB). */
  de?: string;
  afecta?: Rama[];
  quita?: number;
  compra?: boolean;
  /** Las fábricas que cierran: en qué región y cuántas personas pierden el empleo. */
  cierra?: { region: string; personas: number };
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(n * 10) / 10 || 0;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
export const nivelDeAyuda = (estado: Pick<ConRamas, 'ramas'>, rama: Rama): NivelAyuda =>
  estado.ramas.ayudas?.[rama]?.nivel ?? 0;

// ── Las ayudas ──

export interface PrevisionAyuda {
  antes: NivelAyuda;
  nivel: NivelAyuda;
  /** Lo que cuesta al año ahora y lo que costaría (negativo, lo que se ingresa; dólares corrientes). */
  costeHoy: number;
  coste: number;
  /** Lo bien que le va el país (0 a 1). */
  nota: number;
  /** Lo que produce hoy, y lo que produciría en unos años con el nivel de ahora y con el nuevo (dólares de 2010). */
  valor: number;
  sigue: number;
  llega: number;
  empleos: number;
  /** Lo que cambia el PIB del país, en dólares de 2010 al año. */
  pib: number;
  popularidad: number;
  /** Por qué no se puede. */
  no?: 'estado' | 'igual' | 'espera' | 'maximo';
  desde?: string;
}
/** Qué pasaría con un nivel de ayuda (o de impuesto) para un sector. */
export function preverAyuda(
  partida: Partida,
  pais: string,
  rama: Rama,
  nivel: NivelAyuda,
  fecha = partida.fecha,
): PrevisionAyuda | null {
  const estado = partida.paises[pais];
  if (!conRamas(estado) || !RAMAS.includes(rama) || !NIVELES_AYUDA.includes(nivel)) return null;
  const { economia, ramas: r } = estado;
  const i = sitioDeRama(rama);
  const valores = valoresDeRamas(pais, estado);
  const { empleos } = trabajoDeRamas(estado, valores);
  const x = r.ayudas?.[rama];
  const antes = x?.nivel ?? 0;
  const { nota } = encajeDe(pais, estado, rama);
  const sin = valores[i]! / (1 + (x?.va ?? 0));
  const con = (n: NivelAyuda): number =>
    n === 0 ? (x?.queda ?? 0) : llegaCon(rama, n, { nota, valor: sin, pib: economia.pib });
  const llega = sin * (1 + con(nivel));
  const sigue = sin * (1 + con(antes));
  const precios = economia.nivelPrecios;
  const peso = empleos[i]! / Math.max(1, suma(empleos));
  const gustaCobrar = (A.gustaCobrar as Partial<Record<Rama, number>>)[rama];
  const paga = (n: NivelAyuda): number =>
    n < 0 && gustaCobrar ? -n * gustaCobrar : n * A.popularidad * peso * (n < 0 ? 1.4 : 1);
  const activas = Object.values(r.ayudas ?? {}).filter((a) => a.nivel !== 0).length;
  const libre = x ? sumarMeses(x.desde, A.espera) : fecha;
  const no =
    rama === 'publicos'
      ? 'estado'
      : nivel === antes
        ? 'igual'
        : fecha < libre
          ? 'espera'
          : antes === 0 && nivel !== 0 && activas >= A.maximo
            ? 'maximo'
            : undefined;
  return {
    antes,
    nivel,
    costeHoy: costeDeAyuda(antes, sin, economia.pib) * precios,
    coste: costeDeAyuda(nivel, sin, economia.pib) * precios,
    nota,
    valor: valores[i]!,
    sigue,
    llega,
    empleos: Math.round(empleos[i]! * A.empleo * (llega / Math.max(1, sigue) - 1)),
    pib: (llega - sigue) * A.nueva,
    popularidad: decimas(
      entre(paga(nivel) - paga(antes), -A.popularidadMaxima, A.popularidadMaxima),
    ),
    ...(no ? { no } : {}),
    ...(no === 'espera' ? { desde: libre } : {}),
  };
}
function ayudar(
  partida: Partida,
  pais: string,
  { rama, nivel }: { rama: Rama; nivel: NivelAyuda },
  fecha: string,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  const v = preverAyuda(partida, pais, rama, nivel, fecha);
  if (!v || v.no || !conRamas(estado)) return null;
  const { ramas: r, economia } = estado;
  const x = r.ayudas?.[rama];
  (r.ayudas ??= {})[rama] = { nivel, desde: fecha, va: x?.va ?? 0, queda: x?.queda ?? 0 };
  // (A las empresas no les gusta que se cobre de más a un sector: el siguiente puede ser el suyo.)
  if (nivel < Math.min(0, v.antes))
    cambiarConfianza(economia, A.confianza * (nivel - Math.min(0, v.antes)));
  return anotarDecision(partida, pais, 'ayudaSector', {
    fecha,
    popularidad: v.popularidad,
    ramas: { rama, nivel: [v.antes, nivel], coste: Math.round(v.coste) },
  });
}

// ── Lo que se para y lo que falta ──

/** Lo que cuesta que lo que se ha parado en el país vuelva en la mitad de tiempo (dólares corrientes). */
export function costeDeAcelerar(partida: Partida, pais: string, rama: Rama): number | null {
  const estado = partida.paises[pais];
  const p = partida.ramas?.parones.find((x) => x.pais === pais && x.rama === rama);
  if (!p || p.meses < 2 || p.pagado || !conRamas(estado)) return null;
  const valor = valoresDeRamas(pais, estado)[sitioDeRama(rama)]! / (1 - p.parte);
  return P.acelera * valor * p.parte * (p.meses / 12) * estado.economia.nivelPrecios;
}
function acelerar(
  partida: Partida,
  pais: string,
  { rama }: { rama: Rama },
  fecha: string,
): Acontecimiento | null {
  const coste = costeDeAcelerar(partida, pais, rama);
  if (coste === null) return null;
  const p = partida.ramas!.parones.find((x) => x.pais === pais && x.rama === rama)!;
  p.meses = Math.max(1, Math.ceil(p.meses / 2));
  p.pagado = true;
  partida.paises[pais]!.tesoreria -= coste;
  return anotarDecision(partida, pais, 'aceleraSector', {
    fecha,
    coste,
    popularidad: 0.3,
    ramas: { rama, meses: p.meses },
  });
}
export interface PiezasQueFaltan {
  rama: Rama;
  /** Lo que falta en el mundo (tanto por uno) y quién ha dejado de hacerlo. */
  falta: number;
  de: string[];
  /** A qué sectores del país les faltan, y lo que pierde cada uno (tanto por uno). */
  afecta: [rama: Rama, parte: number][];
  /** Lo que pierde el país (parte del PIB), lo que se evitaría comprándolas y lo que costaría al año (corrientes). */
  quita: number;
  evita: number;
  coste: number;
  compra: boolean;
}
/** Las piezas y los materiales que faltan en el mundo y usa el país. */
export function piezasQueFaltan(partida: Partida, pais: string): PiezasQueFaltan[] {
  const estado = partida.paises[pais];
  const mundo = partida.ramas;
  if (!mundo || !conRamas(estado)) return [];
  const { economia } = estado;
  const valores = valoresDeRamas(pais, estado);
  return RAMAS.flatMap((rama, i) => {
    const falta = mundo.falta[i]!;
    if (!(falta > 0)) return [];
    const solo = { base: mundo.base, falta: mundo.falta.map((n, k) => (k === i ? n : 0)) };
    const pierden = loQueLesFalta(solo, valores, economia.pib);
    const con = loQueLesFalta(solo, valores, economia.pib, { [rama]: true });
    const quita = suma(valores.map((v, k) => v * pierden[k]!));
    if (!(quita > 0)) return [];
    const tras = suma(valores.map((v, k) => v * con[k]!));
    return [
      {
        rama,
        falta,
        de: mundo.parones.filter((p) => p.rama === rama).map((p) => p.pais),
        afecta: RAMAS.map((r, k): [Rama, number] => [r, pierden[k]!])
          .filter(([, n]) => n > 0.002)
          .sort((a, b) => b[1] - a[1]),
        quita: quita / economia.pib,
        evita: (quita - tras) / economia.pib,
        coste: costeDePiezas(solo, estado, valores, { [rama]: true }) * economia.nivelPrecios,
        compra: !!estado.ramas.compran?.[rama],
      },
    ];
  }).sort((a, b) => b.quita - a.quita);
}
function comprarPiezas(
  partida: Partida,
  pais: string,
  { rama, si }: { rama: Rama; si: boolean },
  fecha: string,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return null;
  const { ramas: r } = estado;
  const suyas = piezasQueFaltan(partida, pais).find((x) => x.rama === rama);
  if (!!r.compran?.[rama] === si || (si && !suyas)) return null;
  if (si) (r.compran ??= {})[rama] = true;
  else delete r.compran![rama];
  return anotarDecision(partida, pais, 'piezasSector', {
    fecha,
    popularidad: 0,
    ramas: { rama, compra: si, ...(suyas ? { coste: Math.round(suyas.coste) } : {}) },
  });
}

/** Decide sobre un sector. Devuelve lo que se cuenta en las noticias, o null si no se puede. */
export function decidirRamas(
  partida: Partida,
  pais: string,
  accion: AccionRamas,
  fecha = partida.fecha,
): Acontecimiento | null {
  if ('ayuda' in accion) return ayudar(partida, pais, accion.ayuda, fecha);
  if ('acelera' in accion) return acelerar(partida, pais, accion.acelera, fecha);
  return comprarPiezas(partida, pais, accion.piezas, fecha);
}

// ── Los demás países ──

function comoIa(partida: Partida, pais: string, estado: ConRamas, fecha: string, azar: Azar): void {
  const { presupuesto, economia, ramas: r } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const apurado = saldo < I.corta || !!estado.mercado?.quiebra;
  const poner = (rama: Rama, nivel: NivelAyuda): void => {
    ayudar(partida, pais, { rama, nivel }, fecha);
  };
  const suyas = Object.entries(r.ayudas ?? {}) as [Rama, NonNullable<typeof r.ayudas>[Rama]][];
  const pagadas = suyas.filter(([, x]) => x!.nivel > 0);
  // Sin dinero, lo primero que se quita; lo que no funciona se quita tarde, y a veces nunca.
  for (const [rama, x] of pagadas) {
    const mal = encajeDe(pais, estado, rama).nota < 0.42 && x!.desde < sumarMeses(fecha, -36);
    if (azar.probabilidad(apurado ? 0.6 : mal ? I.quita * 2 : I.quita / 3)) poner(rama, 0);
  }
  for (const [rama, x] of suyas) {
    if (x!.nivel < 0 && saldo > -0.01 && azar.probabilidad(I.quita)) poner(rama, 0);
  }
  if (saldo > I.saldo && pagadas.length < 3 && azar.probabilidad(I.ayuda)) {
    const seEquivoca = azar.probabilidad(I.yerra);
    const valores = valoresDeRamas(pais, estado);
    const pesos = RAMAS.map((rama, i) => {
      const pesa = valores[i]! / economia.pib;
      if (pesa < 0.003 || nivelDeAyuda(estado, rama) !== 0 || rama === 'publicos') return 0;
      return Math.sqrt(pesa) * (seEquivoca ? 1 : encajeDe(pais, estado, rama).nota ** 5);
    });
    let resto = azar.siguiente() * suma(pesos);
    const rama = RAMAS.find((_, i) => (resto -= pesos[i]!) <= 0 && pesos[i]! > 0);
    if (rama) poner(rama, azar.probabilidad(0.35) ? 2 : 1);
  } else if (saldo < I.saldo && azar.probabilidad(I.impuesto)) {
    const valores = valoresDeRamas(pais, estado);
    // (A quien más produce y menos puede irse; a veces, a quien se va.)
    const [rama] = RAMAS.map((q, i): [Rama, number] => [
      q,
      valores[i]! *
        (azar.probabilidad(I.yerra) ? 1 : (1 - FICHAS[q].seVa) ** 2) *
        (q === 'publicos' ? 0 : 1),
    ]).sort((a, b) => b[1] - a[1])[0]!;
    if (nivelDeAyuda(estado, rama) === 0) poner(rama, -1);
  }
}

// ── El mes ──

const aniosDesde = (desde: string, fecha: string): number =>
  (Date.parse(fecha) - Date.parse(desde)) / (365.25 * 864e5);
/** Lo que más ha empujado a un sector en un sentido. */
export function porQueCambia(
  partida: Partida,
  pais: string,
  estado: ConRamas,
  rama: Rama,
): [Motivo, number][] {
  const i = sitioDeRama(rama);
  const hoy = mirarHoy(partida, pais, estado);
  const suyo = empujes(partida, estado, hoy, aniosDesde(partida.ramas!.desde, partida.fecha))[i]!;
  return MOTIVOS.map((m, k): [Motivo, number] => [m, suyo[k]!]);
}

/** Cuenta que un gran productor se ha parado; si le faltan piezas al país del jugador, se avisa. */
function contarParon(partida: Partida, p: Paron, fecha: string): void {
  const estado = partida.paises[p.pais]!;
  if (!conRamas(estado)) return;
  const i = sitioDeRama(p.rama);
  let total = 0;
  for (const [id, x] of Object.entries(partida.paises)) {
    if (conRamas(x)) total += valoresDeRamas(id, x)[i]!;
  }
  const mundo = valoresDeRamas(p.pais, estado)[i]! / Math.max(1, total);
  const hecho = anotarDecision(partida, p.pais, 'paronSector', {
    fecha,
    popularidad: -0.4,
    intensidad: mundo * p.parte > 0.04 ? 4 : 3,
    ramas: {
      rama: p.rama,
      parte: p.parte,
      meses: p.meses,
      mundo: Math.round(1e3 * mundo) / 1e3,
      ...(p.por ? { desastre: p.por } : {}),
    },
  });
  if (p.pais === partida.jugador.paisId) avisar(partida, hecho, true);
}
function avisarDeLasPiezas(partida: Partida, estado: ConRamas, fecha: string): void {
  const { paisId } = partida.jugador;
  for (const x of piezasQueFaltan(partida, paisId)) {
    if (x.quita < V.falta || x.de.includes(paisId)) continue;
    const visto = estado.ramas.avisos?.[x.rama];
    if (visto && fecha < sumarMeses(visto, 12)) continue;
    (estado.ramas.avisos ??= {})[x.rama] = fecha;
    const hecho = anotarDecision(partida, paisId, 'faltanPiezas', {
      fecha,
      popularidad: -decimas(entre(40 * x.quita, 0.2, 1.5)),
      ramas: {
        rama: x.rama,
        afecta: x.afecta.slice(0, 3).map(([r]) => r),
        quita: Math.round(1e4 * x.quita) / 1e4,
        ...(x.de[0] ? { de: x.de[0] } : {}),
      },
    });
    avisar(partida, hecho, true);
    return;
  }
}
/** En el país del jugador, si un sector importante se hunde o crece mucho (uno por trimestre, como mucho). */
function avisarDeLosSectores(partida: Partida, estado: ConRamas, fecha: string): void {
  const { paisId } = partida.jugador;
  if ((estado.ramas.serie?.length ?? 0) < 5) return;
  const cambios = cambioDeRamas(paisId, estado);
  if (!cambios) return;
  const { pib, serie } = estado.economia;
  const valores = valoresDeRamas(paisId, estado);
  const deTodos = serie.length > 12 ? pib / Math.max(1, serie[serie.length - 13]!) - 1 : 0;
  const [toca] = RAMAS.flatMap((rama, i) => {
    const cambio = cambios[i]!;
    const visto = estado.ramas.avisos?.[rama];
    if (valores[i]! / pib < V.pesa || (cambio - deTodos > V.baja && cambio - deTodos < V.sube))
      return [];
    // (Si cae menos de lo que sube el resto, o al revés, no es noticia.)
    if (Math.sign(cambio) !== Math.sign(cambio - deTodos)) return [];
    if (visto && fecha < sumarMeses(visto, V.cada)) return [];
    // (Si lo está cerrando el Estado con un plan, ya se sabe.)
    if (cambio < 0 && seReconvierte(estado, rama, fecha)) return [];
    return [{ rama, cambio, pesa: Math.abs(cambio - deTodos) * valores[i]! }];
  }).sort((a, b) => b.pesa - a.pesa);
  if (!toca) return;
  const { rama, cambio } = toca;
  (estado.ramas.avisos ??= {})[rama] = fecha;
  const ayuda = estado.ramas.ayudas?.[rama]?.va ?? 0;
  const signo = Math.sign(cambio);
  const [motivo] = porQueCambia(partida, paisId, estado, rama).sort(
    (a, b) => signo * (b[1] - a[1]),
  )[0]!;
  const por: HechoRamas['por'] = estado.ramas.parado?.[rama]
    ? 'paron'
    : signo * deTodos > Math.abs(cambio) / 2
      ? 'pais'
      : signo * ayuda > 0.04
        ? 'ayuda'
        : cambio > 0 && porPlanes(estado.ramas.mejoras?.[rama]) > 1.04
          ? 'plan'
          : signo * (porFirmas(estado.ramas.mejoras?.[rama]) - 1) > 0.04
            ? 'empresas'
            : motivo;
  // (Si nadie ayuda al sector ni lo reconvierte, cierran fábricas.)
  const cierra =
    cambio < 0 && !estado.ramas.parado?.[rama]
      ? cerrarFabricas(estado, paisId, rama, cambio - deTodos, fecha)
      : null;
  const hecho = anotarDecision(partida, paisId, cambio < 0 ? 'sectorCae' : 'sectorCrece', {
    fecha,
    popularidad: decimas(
      entre((8 * cambio * valores[sitioDeRama(rama)]!) / pib, -1, 0.6) -
        (cierra ? POPULARIDAD_DE_CERRAR : 0),
    ),
    ramas: {
      rama,
      cambio: Math.round(1e3 * cambio) / 1e3,
      por,
      ...(cierra ? { cierra } : {}),
    },
  });
  avisar(partida, hecho, cambio < 0);
}

/** Lo que pasa cada mes con los sectores de todos los países. */
export const sistemaRamas: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual' || !partida.ramas) continue;
    const { paisId } = partida.jugador;
    const anios = aniosDesde(partida.ramas.desde, fecha);
    const mirados = new Map<string, DeHoy>();
    pasarParones(partida.ramas);
    const paron = nuevoParon(partida, fecha, azar);
    if (paron) contarParon(partida, paron, fecha);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conRamas(estado)) continue;
      pasarPlanes(partida, id, estado, fecha, azar);
      mirados.set(id, mesDeRamas(partida, id, estado, anios));
      if (id !== paisId && fecha.slice(5, 7) === '01') comoIa(partida, id, estado, fecha, azar);
    }
    mesDelMundoDeRamas(partida, mirados);
    const suyo = partida.paises[paisId];
    if (!conRamas(suyo)) continue;
    avisarDeLasPiezas(partida, suyo, fecha);
    if (['01', '04', '07', '10'].includes(fecha.slice(5, 7))) {
      apuntarRamas(paisId, suyo, fecha);
      avisarDeLosSectores(partida, suyo, fecha);
    }
  }
};
