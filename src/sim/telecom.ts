/**
 * Internet y las telecomunicaciones (Fase 48, GDD 6.7): la fibra y las antenas de cada región, la gente que usa
 * internet, su precio, la ciberseguridad y los centros de datos. Cada mes:
 *
 * - **Las empresas llegan donde les sale a cuenta:** más donde hay ciudad y dinero. En el campo hacen falta ayudas,
 *   obligarlas o que ponga la red el Estado.
 * - **Cada pocos años llega una red móvil nueva,** que no se monta hasta que se dan las frecuencias.
 * - **La conexión del país (0 a 100)** se compara con la de los países con una renta parecida: quien se queda atrás
 *   produce menos, y quien se adelanta, más. Lo que cambia es respecto a la distancia que ya había en 2010.
 * - **Los ciberataques crecen** cada año: con el mismo gasto en ciberseguridad, hay cada vez más riesgo.
 *
 * Lo que se decide está en src/sim/decidir-telecom.ts. Motor puro, sin interfaz; los parámetros, en
 * config/telecom.json, y lo de 2010, en config/telecom-2010.json.
 */
import config from './config/telecom.json';
import datos from './config/telecom-2010.json';
import { habitantes } from './demografia';
import { moverSectores, pibNominal, type EconomiaPais, type Sector } from './economia';
import { paisDe, zonasDe, type EstadoConInfra, type InfraCompleta } from './infraestructuras';
import type { EstadoPais, Partida } from './partida';
import type { Ministerio } from './presupuesto';
import { regionesIniciales } from './regiones';

const N = config.nota;
const K = config.cuesta;
const X = config.centros;
const C = config.ciber;
const E = config.efectos;
const U = config.usan;

export type Generacion = 3 | 4 | 5 | 6;
export type DuenoRed = 'competencia' | 'privada' | 'publica';
export const DUENOS_RED: readonly DuenoRed[] = ['competencia', 'privada', 'publica'];
export type NivelControl = 'libre' | 'vigilada' | 'censurada' | 'cortada';
export const NIVELES_CONTROL: readonly NivelControl[] = [
  'libre',
  'vigilada',
  'censurada',
  'cortada',
];
export type RedInternet = 'fibra' | 'movil';
export type ModoSubasta = 'caras' | 'medias' | 'cobertura';
export const MODOS_SUBASTA: readonly ModoSubasta[] = ['caras', 'medias', 'cobertura'];
export type ObjetivoAtaque = keyof typeof config.ataque.objetivos;
/** Los niveles de ayudas a la red, de obligación, de ciberseguridad y de ayudas a los centros de datos. */
export type NivelTelecom = 0 | 1 | 2 | 3;

/** Una red que pone el Estado en una región. */
export interface Despliegue {
  id: string;
  region: string;
  que: RedInternet;
  /** La cobertura al empezar y a la que se quiere llegar. */
  desde: number;
  meta: number;
  meses: number;
  quedan: number;
  coste: number;
  fecha: string;
}
/** Un ciberataque sin resolver. */
export interface Ciberataque {
  objetivo: ObjetivoAtaque;
  fecha: string;
  /** Cuándo se deja de poder pagar. */
  hasta: string;
  rescate: number;
  recuperar: number;
  meses: number;
}

export interface Telecom {
  /** Cómo estaba en 2010. */
  base: {
    nota: number;
    /** La de los países con una renta parecida. */
    grupo: number;
    usan: number;
    precio: number;
    control: NivelControl;
    dueno: DuenoRed;
    ciber: NivelTelecom;
    protege: number;
    /** Los centros de datos: lo que atraía el país frente a otro igual, y con lo que tenía entonces. */
    centros: number;
    atrae: number;
    /** Los que había por cada uno que hacía falta. */
    tenia: number;
    /** Lo que había hasta 2010 de telefonía fija (0 a 1). */
    cobre: number;
  };
  /** Por regiones, en tanto por uno: los hogares con fibra y la gente con la red móvil de hoy y con la anterior. */
  fibra: number[];
  movil: number[];
  antes?: number[];
  gen: Generacion;
  usan: number;
  /** Lo que cuesta al mes (1, con varias empresas y sin nada más). */
  precio: number;
  /** La conexión del país, de 0 a 100, y lo que ha ganado o perdido frente a los países parecidos. */
  nota: number;
  ventaja: number;
  dueno: DuenoRed;
  /** Cuándo cambió de dueño. */
  cambiado?: string;
  ayuda?: NivelTelecom;
  obliga?: NivelTelecom;
  subasta?: ModoSubasta;
  control: NivelControl;
  ciber: NivelTelecom;
  /** La protección (0 a 100), y las veces que hay hoy más riesgo de ciberataque que en 2010. */
  protege: number;
  amenaza: number;
  /** Se pagó un rescate: hasta esta fecha hay más ataques. */
  pago?: string;
  ataque?: Ciberataque;
  /** Un servicio que aún no funciona bien después de un ataque. */
  caido?: { ministerio: Ministerio; puntos: number; hasta: string };
  /** Los centros de datos (megavatios) y sus ayudas. */
  centros: number;
  /** Los que tendría si atrajera lo mismo que en 2010. */
  normales: number;
  ayudaCentros?: NivelTelecom;
  despliegues?: Despliegue[];
  contador?: number;
  /** Lo que ingresa el Estado al año por alquilar lo que ha puesto (dólares). */
  alquila?: number;
  /** Lo que invierten las empresas en la red al año, y lo que cuesta todo al Estado (dólares). */
  invierten: number;
  gasto?: number;
  /** Lo que ha cambiado la producción: por la conexión, y por el control y los centros de datos. */
  puesto: [conexion: number, otros: number];
}
export type ConTelecom = InfraCompleta & { telecom: Telecom; energia?: EstadoPais['energia'] };
export const conTelecom = <T extends EstadoConInfra & { telecom?: Telecom }>(
  estado: T | undefined,
): estado is T & ConTelecom =>
  !!(estado?.telecom && estado.economia && estado.presupuesto && estado.demografia);

const DATOS = datos.paises as unknown as Record<
  string,
  { u: number; f: number; m: number; d?: DuenoRed; c?: NivelControl; x?: number } | undefined
>;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cuatro = (n: number): number => Math.round(1e4 * n) / 1e4 || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const sigmoide = (x: number): number => 1 / (1 + Math.exp(-x));
/** Los años desde 2010, con decimales. */
const aniosDesde = (fecha: string): number =>
  Number(fecha.slice(0, 4)) - 2010 + (Number(fecha.slice(5, 7)) - 1) / 12;

// ── Las regiones ──

interface Zona {
  urb: number;
  renta: number;
}
const ZONAS = new Map<string, Zona[]>();
function zonasDe2010(pais: string, zonas: readonly string[]): Zona[] {
  const hecho = ZONAS.get(pais);
  if (hecho?.length === zonas.length) return hecho;
  const de2010 = regionesIniciales(pais);
  const suyas = zonas.map((id) => ({
    urb: de2010[id]?.urb ?? 0.6,
    renta: de2010[id]?.renta ?? 1,
  }));
  ZONAS.set(pais, suyas);
  return suyas;
}
/** La parte de los habitantes del país que vive en cada región. */
export function partesDe({ territorio }: Pick<EstadoConInfra, 'territorio'>): number[] {
  if (!territorio) return [1];
  const hab = Object.values(territorio.regiones).map((r) => r.hab);
  const total = suma(hab) || 1;
  return hab.map((n) => n / total);
}
/** La media de algo por regiones, según la gente que vive en cada una. */
export const media = (partes: readonly number[], valores: readonly number[]): number =>
  partes.reduce((t, p, k) => t + p * (valores[k] ?? 0), 0);

/** La renta por habitante, frente a la de un país rico. */
const rentaDe = ({ economia, demografia }: Pick<InfraCompleta, 'economia' | 'demografia'>) =>
  Math.max(0.005, economia.pib / Math.max(1, habitantes(demografia)) / K.renta);

// ── Lo que cuesta y lo que sale a cuenta ──

/** Lo que se ha abaratado la fibra: de 0 (2010) a 1. */
const tecnicaDe = (fecha: string): number => {
  const [mitad, tarda] = config.fibra.tecnica as [number, number];
  return sigmoide((2010 + aniosDesde(fecha) - mitad) / tarda);
};
/** Lo que cuesta dar fibra a un hogar, o cobertura a una persona, en una región ($ de 2010). */
export function costeDeUno(
  estado: ConTelecom,
  que: RedInternet,
  region: number,
  fecha: string,
): number {
  const zonas = zonasDe(estado);
  const { urb } = zonasDe2010(paisDe(estado, zonas), zonas)[region]!;
  const [min, max] = K.limites as [number, number];
  const [cara, barata] = K.barata as [number, number];
  return (
    K[que] *
    entre(rentaDe(estado) ** K.local, min, max) *
    (1 + K.campo * (1 - urb)) *
    (que === 'fibra' ? cara + (barata - cara) * tecnicaDe(fecha) : 1)
  );
}
/** Los hogares o las personas de una región. */
export const cuantosHay = (estado: ConTelecom, que: RedInternet, parte: number): number =>
  (habitantes(estado.demografia) * parte) / (que === 'fibra' ? K.hogar : 1);

/** Hasta dónde llegarán las empresas en cada región con lo que está decidido (tanto por uno). */
export function hastaDonde(estado: ConTelecom, que: RedInternet): number[] {
  const { telecom: t } = estado;
  const zonas = zonasDe(estado);
  const [desde, ciudad, dinero] = config[que].techo as [number, number, number];
  const suyo = config.duenos[t.dueno].techo + config.ayudas.techo * (t.ayuda ?? 0);
  const renta = rentaDe(estado);
  // (Donde casi nadie puede pagarla, tampoco se puede exigir tanta fibra.)
  const minimo = Math.max(
    config.obliga[que][t.obliga ?? 0]! * (que === 'fibra' ? Math.min(1, 1.1 * renta ** 0.25) : 1),
    que === 'movil' && t.subasta ? config.subasta[t.subasta].minimo : 0,
  );
  return zonasDe2010(paisDe(estado, zonas), zonas).map((z) =>
    Math.max(
      minimo,
      config[que].maximo *
        sigmoide(desde + ciudad * z.urb + dinero * Math.log(renta * Math.max(0.1, z.renta)) + suyo),
    ),
  );
}
/** La parte de lo que falta que ponen las empresas al año. */
export function ritmoDe(
  { telecom: t, ...resto }: ConTelecom,
  que: RedInternet,
  fecha: string,
): number {
  return (
    config[que].alAnio *
    config.duenos[t.dueno].ritmo *
    (t.control === 'cortada' ? config.control.niveles.cortada.red : 1) *
    (1 + config.ayudas.ritmo * (t.ayuda ?? 0)) *
    config.obliga.ritmo[t.obliga ?? 0]! *
    entre(rentaDe(resto) ** 0.2, 0.45, 1.15) *
    (que === 'fibra' ? tecnicaDe(fecha) : t.subasta ? config.subasta[t.subasta].ritmo : 1)
  );
}
/** El precio al que se va. */
export const precioPrevisto = ({
  dueno,
  obliga = 0,
  subasta,
}: Pick<Telecom, 'dueno' | 'obliga' | 'subasta'>): number =>
  config.duenos[dueno].precio *
  config.obliga.precio[obliga]! *
  (subasta && dueno !== 'publica' ? config.subasta[subasta].precio : 1);

/** La red móvil nueva que ya se podría montar, o null. */
export function redQueEspera({ gen }: Pick<Telecom, 'gen'>, fecha: string): Generacion | null {
  const otra = (gen + 1) as Generacion;
  const cual = (config.generaciones as Record<string, { desde: string } | undefined>)[otra];
  return cual && fecha >= cual.desde ? otra : null;
}
const valeLa = (gen: number): number =>
  (config.generaciones as Record<string, { vale: number } | undefined>)[gen]?.vale ?? 0;

// ── La conexión ──

export interface ConexionRegion {
  region: string;
  parte: number;
  fibra: number;
  movil: number;
  /** De 0 a 100. */
  nota: number;
  /** Hasta dónde llegarán las empresas. */
  fibraHasta: number;
  movilHasta: number;
}
/** Lo que valen lo fijo y lo móvil en una región (0 a 1). */
const fijoEn = ({ base, fibra }: Telecom, k: number): number =>
  fibra[k]! + (1 - fibra[k]!) * base.cobre * N.cobre;
const movilEn = ({ gen, movil, antes }: Telecom, k: number): number =>
  Math.min(
    1,
    valeLa(gen) * movil[k]! + valeLa(gen - 1) * Math.max(0, (antes?.[k] ?? 0) - movil[k]!),
  );
/** La conexión de una región (0 a 100). */
export const notaDeRegion = (t: Telecom, k: number): number =>
  100 * (N.fijo * fijoEn(t, k) + N.movil * movilEn(t, k) + N.usan * t.usan);
/** Cómo está cada región, en el orden de las del país. */
export function conexionPorRegiones(estado: ConTelecom): ConexionRegion[] {
  const { telecom: t } = estado;
  const partes = partesDe(estado);
  const fibraHasta = hastaDonde(estado, 'fibra');
  const movilHasta = hastaDonde(estado, 'movil');
  return zonasDe(estado).map((region, k) => ({
    region,
    parte: partes[k]!,
    fibra: t.fibra[k]!,
    movil: t.movil[k]!,
    nota: notaDeRegion(t, k),
    fibraHasta: Math.max(t.fibra[k]!, fibraHasta[k]!),
    movilHasta: Math.max(t.movil[k]!, movilHasta[k]!),
  }));
}
/** La conexión del país (0 a 100). */
function notaDe(t: Telecom, partes: readonly number[]): number {
  let nota = N.usan * t.usan;
  for (const [k, p] of partes.entries())
    nota += p * (N.fijo * fijoEn(t, k) + N.movil * movilEn(t, k));
  return Math.round(1e4 * nota) / 100;
}
/** La gente que usaría internet con lo que llega y lo que cuesta. */
function losQueLoUsarian(estado: ConTelecom, partes: readonly number[]): number {
  const { telecom: t } = estado;
  const fijo = Math.max(t.base.cobre, media(partes, t.fibra));
  const movil = media(
    partes,
    t.movil.map((n, k) => Math.max(n, t.antes?.[k] ?? 0)),
  );
  const [desde, cuanto] = U.puede as [number, number];
  const puede = sigmoide(cuanto * (desde + Math.log(rentaDe(estado) / t.precio)));
  const quita =
    config.control.niveles[t.control].usan / config.control.niveles[t.base.control].usan;
  return (
    quita *
    Math.min(
      U.maximo,
      Math.max(
        (1 - (1 - fijo) * (1 - movil)) * puede,
        t.base.usan * (t.base.precio / t.precio) ** 0.3,
      ),
    )
  );
}

// ── Los centros de datos ──

/** Los megavatios que hacen falta en un país. */
export const centrosQueNecesita = (
  { economia, telecom: t }: Pick<ConTelecom, 'economia' | 'telecom'>,
  fecha: string,
): number => X.porMil * (economia.pib / 1e9) * (t.nota / 50) * (1 + X.crece) ** aniosDesde(fecha);
/** Lo que atrae un país a los que pueden ir a cualquiera, por partes (1, lo de un país medio). */
export function porQueVienenCentros({
  telecom: t,
  energia,
}: Pick<ConTelecom, 'telecom' | 'energia'>): Record<
  'luz' | 'conexion' | 'control' | 'ayudas',
  number
> {
  const [precio, cuanto] = X.luz as [number, number];
  const luz = energia ? (energia.precio?.industria ?? energia.coste) : precio;
  const falta = energia ? energia.falta / Math.max(1e-6, energia.demanda) : 0;
  return {
    // (Donde falta electricidad, casi nadie se arriesga.)
    luz: (Math.max(15, luz) / precio) ** -cuanto * (falta > 0.005 ? X.sinLuz : 1),
    conexion: (Math.max(2, t.nota) / 50) ** X.conexion,
    control: config.control.niveles[t.control].centros,
    ayudas: X.ayudas[t.ayudaCentros ?? 0]!,
  };
}
export const atraeCentros = (estado: Pick<ConTelecom, 'telecom' | 'energia'>): number =>
  Object.values(porQueVienenCentros(estado)).reduce((n, x) => n * x, 1);
/** La electricidad que gastan (TWh al año), por encima de la que ya gastaban en 2010 al mismo ritmo que lo demás. */
export const luzDeLosCentros = (mw: number): number => (mw * X.trabajan * 8760) / 1e6;
/** Lo que se reparten los países: lo que piden todos y lo que atraen entre todos. */
export interface MundoTelecom {
  pool: number;
  pesos: number;
  grupos: Record<EconomiaPais['nivelRenta'], number>;
}
const pesoDe = (estado: ConTelecom, necesita: number): number =>
  necesita * estado.telecom.base.centros * atraeCentros(estado);
export function mundoTelecom(paises: Partida['paises'], fecha: string): MundoTelecom {
  let pool = 0;
  let pesos = 0;
  const grupos = {} as Record<EconomiaPais['nivelRenta'], [number, number]>;
  for (const estado of Object.values(paises)) {
    if (!conTelecom(estado)) continue;
    const necesita = centrosQueNecesita(estado, fecha);
    pool += (1 - X.casa) * necesita;
    pesos += pesoDe(estado, necesita);
    const suyo = (grupos[estado.economia.nivelRenta] ??= [0, 0]);
    suyo[0] += estado.telecom.nota;
    suyo[1] += 1;
  }
  return {
    pool,
    pesos,
    grupos: Object.fromEntries(
      Object.entries(grupos).map(([k, [n, cuantos]]) => [k, n / cuantos]),
    ) as MundoTelecom['grupos'],
  };
}
/** Los centros de datos a los que se va. */
const centrosPrevistos = (estado: ConTelecom, { pool, pesos }: MundoTelecom, fecha: string) => {
  const necesita = centrosQueNecesita(estado, fecha);
  return (
    X.casa *
      necesita *
      Math.min(1, atraeCentros(estado) / Math.max(1e-6, estado.telecom.base.atrae)) +
    (pesos > 0 ? (pool * pesoDe(estado, necesita)) / pesos : 0)
  );
};

// ── Empezar ──

/** Lo que llega a cada región: más donde hay ciudad y dinero, con la media del país. */
function repartir(total: number, partes: readonly number[], zonas: readonly Zona[], tope: number) {
  const pesos = zonas.map((z) => Math.exp(1.6 * z.urb) * Math.max(0.2, z.renta) ** 0.6);
  // (Se busca lo que hay que subir o bajar para que la media sea la del país.)
  let abajo = 0;
  let arriba = 60;
  const con = (x: number): number[] => pesos.map((p) => tope * (1 - Math.exp((-x * p) / 3)));
  for (let k = 0; k < 40; k++) {
    const x = (abajo + arriba) / 2;
    if (media(partes, con(x)) < total) abajo = x;
    else arriba = x;
  }
  return con((abajo + arriba) / 2).map(cuatro);
}

/** Pone internet en los países que aún no lo tienen: al empezar una partida o al cargar una de antes. */
export function ponerTelecom({ paises, fecha }: Pick<Partida, 'paises' | 'fecha'>): void {
  const nuevos: ConTelecom[] = [];
  for (const [pais, estado] of Object.entries(paises)) {
    if (estado.telecom || !estado.economia || !estado.presupuesto || !estado.demografia) continue;
    if (!estado.infraestructuras) continue;
    const de2010 = DATOS[pais] ?? { u: 0.2, f: 0, m: 0.25 };
    const zonas = zonasDe(estado);
    const suyas = zonasDe2010(pais, zonas);
    const partes = partesDe(estado);
    const dueno = de2010.d ?? 'competencia';
    const control = de2010.c ?? 'libre';
    const ciber = ({ alto: 1, 'medio-alto': 1, 'medio-bajo': 0, bajo: 0 } as const)[
      estado.economia.nivelRenta
    ];
    const precio = precioPrevisto({ dueno });
    const telecom: Telecom = {
      base: {
        nota: 0,
        grupo: 0,
        usan: de2010.u,
        precio,
        control,
        dueno,
        ciber,
        protege: C.llega[ciber]!,
        centros: de2010.x ?? 1,
        atrae: 1,
        tenia: 1,
        cobre: cuatro(Math.min(1, de2010.u / 0.85)),
      },
      fibra: repartir(de2010.f, partes, suyas, 0.99),
      movil: repartir(de2010.m, partes, suyas, 0.995),
      gen: 3,
      usan: de2010.u,
      precio,
      nota: 0,
      ventaja: 0,
      dueno,
      control,
      ciber,
      protege: C.llega[ciber]!,
      amenaza: 1,
      centros: 0,
      normales: 0,
      invierten: 0,
      puesto: [0, 0],
    };
    telecom.base.nota = telecom.nota = notaDe(telecom, partes);
    estado.telecom = telecom;
    const suyo = estado as unknown as ConTelecom;
    telecom.base.atrae = cuatro(atraeCentros(suyo));
    nuevos.push(suyo);
  }
  if (nuevos.length === 0) return;
  const mundo = mundoTelecom(paises, fecha);
  for (const estado of nuevos) {
    const { telecom: t, economia } = estado;
    t.base.grupo = Math.round(100 * mundo.grupos[economia.nivelRenta]) / 100;
    t.centros = t.normales = Math.round(1e3 * centrosPrevistos(estado, mundo, fecha)) / 1e3;
    t.base.tenia = cuatro(t.centros / Math.max(1e-6, centrosQueNecesita(estado, fecha)));
    if (estado.energia) estado.energia.centros = [0, t.centros];
  }
}

// ── Cada mes ──

/** Las veces que hay más riesgo de ciberataque que en 2010. */
export function amenazaDe({ telecom: t }: Pick<ConTelecom, 'telecom'>, fecha: string): number {
  const { niveles } = config.control;
  return (
    Math.round(
      100 *
        Math.min(
          C.maximo,
          (1 + C.crecen * Math.max(0, aniosDesde(fecha))) *
            Math.min(2, Math.sqrt(t.nota / Math.max(1, t.base.nota))) *
            Math.exp((t.base.protege - t.protege) / C.riesgo) *
            (niveles[t.control].ataques / niveles[t.base.control].ataques) *
            (t.pago && fecha < t.pago ? config.ataque.repiten[0]! : 1),
        ),
    ) / 100
  );
}
/** Lo que frena el control de internet las protestas, o lo que se nota de las malas noticias (1, como en 2010). */
export function frenaElControl(
  { telecom: t }: Pick<EstadoPais, 'telecom'>,
  que: 'protestas' | 'noticias',
): number {
  if (!t) return 1;
  const { niveles } = config.control;
  return niveles[t.control][que] / niveles[t.base.control][que];
}

/** Lo que cuesta al Estado al año (dólares de hoy; negativo, lo que gana), por partes. */
export function gastoDeTelecom({
  telecom: t,
  economia,
}: Pick<ConTelecom, 'telecom' | 'economia'>): Record<
  'ayudas' | 'red' | 'despliegues' | 'ciber' | 'centros' | 'alquila',
  number
> {
  const { nivelPrecios } = economia;
  const pib = pibNominal(economia);
  const publica = (dueno: DuenoRed): number =>
    dueno === 'publica' ? config.duenos.publica.pone : 0;
  return {
    ayudas: config.ayudas.paga[t.ayuda ?? 0]! * t.invierten * nivelPrecios,
    red: (publica(t.dueno) - publica(t.base.dueno)) * pib,
    despliegues: suma((t.despliegues ?? []).map((d) => (12 * d.coste) / d.meses)),
    ciber: (C.gasto[t.ciber]! - C.gasto[t.base.ciber]!) * pib,
    centros: X.paga[t.ayudaCentros ?? 0]! * t.centros * nivelPrecios,
    alquila: -(t.alquila ?? 0) * nivelPrecios,
  };
}
export function apuntarGasto(estado: ConTelecom): void {
  const gasto = Math.round(suma(Object.values(gastoDeTelecom(estado))));
  if (gasto) {
    estado.telecom.gasto = gasto;
    estado.presupuesto.transversales.telecomunicaciones = gasto;
  } else {
    delete estado.telecom.gasto;
    delete estado.presupuesto.transversales.telecomunicaciones;
  }
}

/** Lo que cambia la producción lo que no es la conexión: el control y los centros de datos. */
export function produccionPorOtros({
  telecom: t,
  economia,
}: Pick<ConTelecom, 'telecom' | 'economia'>): [control: number, centros: number] {
  const { niveles } = config.control;
  const [min, max] = X.limites as [number, number];
  const cambia = niveles[t.control].produccion - niveles[t.base.control].produccion;
  return [
    cambia > 0 ? config.control.abre * cambia : cambia,
    entre(((t.centros - t.normales) * X.da) / Math.max(1, economia.pib), min, max),
  ];
}

/**
 * Pasa un mes en la red de un país. Devuelve las redes del Estado que se han acabado. `mundo`, null si solo se
 * prevé un país.
 */
export function mesDeTelecom(
  estado: ConTelecom,
  fecha: string,
  mundo: MundoTelecom | null,
): Despliegue[] {
  const { telecom: t, economia, presupuesto } = estado;
  const partes = partesDe(estado);
  // Las empresas.
  let invierten = 0;
  for (const que of ['fibra', 'movil'] as const) {
    const hasta = hastaDonde(estado, que);
    const ritmo = Math.min(1, ritmoDe(estado, que, fecha) / 12);
    const red = t[que];
    for (let k = 0; k < red.length; k++) {
      const mas = (hasta[k]! - red[k]!) * ritmo;
      if (!(mas > 0)) continue;
      red[k] = cuatro(red[k]! + mas);
      invierten += mas * cuantosHay(estado, que, partes[k]!) * costeDeUno(estado, que, k, fecha);
    }
  }
  t.invierten = Math.round(12 * invierten);
  // Lo que pone el Estado.
  const acaban: Despliegue[] = [];
  if (t.despliegues) {
    const zonas = zonasDe(estado);
    for (const d of t.despliegues) {
      d.quedan -= 1;
      const k = zonas.indexOf(d.region);
      const hecho = 1 - d.quedan / d.meses;
      if (k >= 0)
        t[d.que][k] = cuatro(Math.max(t[d.que][k]!, d.desde + (d.meta - d.desde) * hecho));
      if (d.quedan <= 0) {
        acaban.push(d);
        t.alquila = Math.round((t.alquila ?? 0) + config.despliegues.alquila * d.coste);
      }
    }
    t.despliegues = t.despliegues.filter((d) => d.quedan > 0);
    if (t.despliegues.length === 0) delete t.despliegues;
  }
  // El precio y la gente.
  t.precio = cuatro(t.precio + (precioPrevisto(t) - t.precio) / U.precio);
  const van = losQueLoUsarian(estado, partes) - t.usan;
  t.usan = cuatro(
    entre(t.usan + (van * (van > 0 ? U.alAnio : 3 * U.alAnio)) / 12, 0.001, U.maximo),
  );
  t.nota = notaDe(t, partes);
  // La ciberseguridad.
  t.protege = Math.round(100 * (t.protege + (C.llega[t.ciber]! - t.protege) / C.meses)) / 100;
  t.amenaza = amenazaDe(estado, fecha);
  if (t.pago && fecha >= t.pago) delete t.pago;
  if (t.caido && fecha >= t.caido.hasta) delete t.caido;
  if (mundo) {
    // Los centros de datos.
    const va = (hoy: number, meta: number): number =>
      Math.round(1e3 * (hoy + ((meta - hoy) * X.alAnio[meta > hoy ? 0 : 1]!) / 12)) / 1e3;
    t.centros = va(t.centros, centrosPrevistos(estado, mundo, fecha));
    t.normales = va(t.normales, t.base.tenia * centrosQueNecesita(estado, fecha));
    if (estado.energia) {
      const de2010 = estado.energia.centros?.[1] ?? t.centros;
      estado.energia.centros = [cuatro(luzDeLosCentros(t.centros - de2010)), de2010];
    }
    // (Cuanto más cerca de 100 están los demás, menos distancia cabe con ellos.)
    const grupo = mundo.grupos[economia.nivelRenta];
    const cabe = entre((100 - grupo) / Math.max(1, 100 - t.base.grupo), 0, 1);
    t.ventaja = Math.round(100 * (t.nota - grupo - cabe * (t.base.nota - t.base.grupo))) / 100;
  }
  apuntarGasto(estado);
  // Lo que nota la economía.
  const [min, max] = E.limites as [number, number];
  const [antes, otrosAntes] = t.puesto;
  const ahora =
    Math.round(1e7 * (antes + (entre(E.produccion * t.ventaja, min, max) - antes) / E.meses)) / 1e7;
  const otrosMeta = suma(produccionPorOtros(estado));
  const otros = Math.round(1e7 * (otrosAntes + (otrosMeta - otrosAntes) / 2)) / 1e7;
  if (ahora !== antes || otros !== otrosAntes) {
    const sectores = E.sectores as Record<Sector, number>;
    moverSectores(
      economia,
      (s) => (1 + sectores[s] * ahora + otros) / (1 + sectores[s] * antes + otrosAntes),
    );
    t.puesto = [ahora, otros];
  }
  if (presupuesto.servicios) {
    const con = ([cuanto, tope]: readonly number[]): number =>
      Math.round(10 * entre(cuanto! * t.ventaja, -tope!, tope!)) / 10;
    const puntos: Partial<Record<Ministerio, number>> = {
      telecomunicaciones: con(E.servicio),
      educacion: con(E.educacion),
    };
    if (t.caido) {
      puntos[t.caido.ministerio] = (puntos[t.caido.ministerio] ?? 0) + t.caido.puntos;
    }
    presupuesto.servicios.internet = puntos;
  }
  return acaban;
}
