/**
 * La imagen de cada país en el mundo (Fase 58; GDD 6.19): una nota de 0 a 100 que sube o baja con lo que se hace dentro y
 * fuera.
 *
 * - **De dónde sale:** de cómo se le veía en 2010 y de lo que se recuerda de él: impagos, represión, tratados rotos, casos de
 *   corrupción, ayudas… Lo bueno y lo malo se van olvidando. Cuentan también las sanciones que recibe y si cumple sus contratos.
 * - **Para qué sirve:** frente a 2010, atrae o aleja a las empresas de fuera y a los turistas, y cambia cómo se lleva con todos.
 *
 * Lo que se decide está en decidir-imagen.ts. Parámetros en config/imagen.json. Motor puro, sin interfaz.
 */
import { conDatos, type Acontecimiento } from './acontecimientos';
import type { NivelCampana } from './decidir-imagen';
import config from './config/imagen.json';
import { sumarMeses } from './efectos';
import type { EstadoPais, Partida } from './partida';
import { habitantesDe } from './presupuesto';
import { conRamas, RAMAS, sitioDeRama, valoresDeRamas } from './ramas';
import { puntosDelRecuerdo, type Recuerdo } from './recuerdos';
import { deQuienDepende } from './tratados';

const { base: B, mueve: M, ahora: H, efectos: E, campana: C } = config;
export const MOTIVOS_IMAGEN = [
  'pagos',
  'palabra',
  'represion',
  'libertades',
  'orden',
  'corrupcion',
  'sanciones',
  'ayuda',
  'refugiados',
  'declaraciones',
  'diplomacia',
  'logros',
  'campana',
] as const;
export type MotivoImagen = (typeof MOTIVOS_IMAGEN)[number];

export interface ImagenPais {
  /** La de hoy y la de 2010 (0 a 100). */
  nota: number;
  base: number;
  /** Lo que se recuerda de él: el tipo es el motivo. */
  hechos?: Recuerdo[];
  /** La ayuda que ha dado a otros en toda la partida (veces), para ver la nueva cada mes. */
  ayudas?: number;
  campana?: { nivel: NivelCampana; hasta: string };
  /** Los países a los que se dedica más atención, y desde cuándo. */
  prioritarios?: Record<string, string>;
  /** Lo que ha dicho sobre lo que pasa fuera: el hecho y la fecha. */
  dichos?: { hecho: string; favor: boolean; fecha: string }[];
  /** La nota de los últimos meses (del más antiguo al último) y cuándo se avisó. */
  serie?: number[];
  aviso?: string;
}
export type ConImagen = EstadoPais & { imagen: ImagenPais };
export const conImagen = (estado: EstadoPais | undefined): estado is ConImagen => !!estado?.imagen;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
export const decima = (n: number): number => Math.round(n * 10) / 10 || 0;
const DE_2010 = new Map(
  config.de2010.split(' ').map((x) => [x.slice(0, 3), Number(x.slice(3))] as const),
);

// ── Al empezar ──

/** Cómo se veía a un país en 2010. `libertades`: de 0 a 100. */
export function imagenDe2010(pais: string, libertades: number, porHabitante: number): number {
  const suya = DE_2010.get(deQuienDepende(pais));
  if (suya !== undefined) return suya;
  const renta = B.renta * Math.log(Math.max(1, porHabitante / B.rentaDesde));
  return Math.round(entre(B.fija + B.libertades * libertades + renta, B.minimo, B.maximo));
}

// ── Lo que se recuerda y lo que pasa ahora ──

export interface ParteImagen {
  motivo: MotivoImagen;
  puntos: number;
}
/** Lo que pesa cada país en lo que piensa el mundo (su producción, tanto por uno). */
const pesosDe = new WeakMap<object, { mes: string; pesos: Map<string, number> }>();
export function pesoEnElMundo(partida: Pick<Partida, 'paises' | 'fecha'>, pais: string): number {
  const mes = partida.fecha.slice(0, 7);
  let suyo = pesosDe.get(partida.paises);
  if (suyo?.mes !== mes) {
    const pib = Object.entries(partida.paises).map(
      ([id, e]) => [id, e.economia?.pib ?? 0] as const,
    );
    const total = Math.max(
      1,
      pib.reduce((n, [, x]) => n + x, 0),
    );
    suyo = { mes, pesos: new Map(pib.map(([id, x]) => [id, x / total])) };
    pesosDe.set(partida.paises, suyo);
  }
  return suyo.pesos.get(pais) ?? 0;
}
type ConMundo = Pick<Partida, 'paises' | 'fecha' | 'sanciones' | 'rutas' | 'castigos'>;
/** Por qué está donde está: lo que suma y lo que resta cada motivo frente a 2010. */
export function partesDeLaImagen(partida: ConMundo, pais: string): ParteImagen[] {
  const estado = partida.paises[pais];
  if (!conImagen(estado)) return [];
  const { imagen, comercio } = estado;
  const puntos = {} as Record<MotivoImagen, number>;
  const sumar = (motivo: MotivoImagen, n: number): void => {
    puntos[motivo] = (puntos[motivo] ?? 0) + n;
  };
  for (const h of imagen.hechos ?? [])
    sumar(h.tipo as MotivoImagen, puntosDelRecuerdo(h, partida.fecha));
  if (comercio?.fama !== undefined) sumar('palabra', -H.fama * (1 - comercio.fama));
  for (const s of partida.sanciones ?? []) {
    if (s.a === pais) sumar('sanciones', H.sanciones * s.nivel * pesoEnElMundo(partida, s.de));
    else if (s.de === pais && !s.motivo) sumar('sanciones', H.sinMotivo * s.nivel);
  }
  // (Los de una organización, según lo que pesan los que los aplican.)
  for (const c of partida.castigos ?? [])
    if (c.a === pais)
      sumar(
        'sanciones',
        H.sanciones * c.nivel * c.quienes.reduce((n, id) => n + pesoEnElMundo(partida, id), 0),
      );
  for (const quienes of Object.values(partida.rutas?.protegen ?? {}))
    if (quienes?.includes(pais) && quienes.length < 8) sumar('ayuda', H.protege);
  // (Repetir lo mismo muchas veces no cuenta sin límite.)
  for (const [motivo, tope] of Object.entries(config.topes) as [MotivoImagen, number][])
    if (puntos[motivo]) puntos[motivo] = entre(puntos[motivo], -tope, tope);
  if (imagen.campana && imagen.campana.hasta > partida.fecha)
    sumar('campana', loQueDaLaCampana(imagen.campana.nivel, puntos));
  return MOTIVOS_IMAGEN.map((motivo) => ({ motivo, puntos: decima(puntos[motivo] ?? 0) })).filter(
    (x) => x.puntos,
  );
}
/** Una campaña convence menos si lo que se hace la desmiente. */
export function loQueDaLaCampana(
  nivel: NivelCampana,
  puntos: Partial<Record<MotivoImagen, number>>,
): number {
  const malo = Object.values(puntos).reduce((n, x) => n + Math.min(0, x), 0);
  return C.puntos[nivel - 1]! * entre(1 + C.desmiente * malo, C.queda, 1);
}
/** Hacia dónde va la nota, si no pasa nada más. */
export function haciaDondeVa(partida: ConMundo, pais: string): number {
  const { imagen } = partida.paises[pais] as ConImagen;
  const total = partesDeLaImagen(partida, pais).reduce((n, x) => n + x.puntos, 0);
  return decima(entre(imagen.base + M.limite * Math.tanh(total / M.limite), 1, 99));
}
/** Los puntos que ha cambiado frente a 2010. */
export const cambioDeImagen = (estado: Pick<EstadoPais, 'imagen'> | undefined): number =>
  estado?.imagen ? estado.imagen.nota - estado.imagen.base : 0;

// ── Para qué sirve ──

/** Los puntos que suma o resta al atraer empresas de fuera. */
export const atraePorImagen = (estado: Pick<EstadoPais, 'imagen'>): number =>
  entre(E.atractivo * cambioDeImagen(estado), -E.atractivoMaximo, E.atractivoMaximo);
/** Lo que cambia lo que se vende fuera (logaritmo): más, donde más pesa el turismo. */
export function vendePorImagen(pais: string, estado: EstadoPais): number {
  const cambio = cambioDeImagen(estado);
  if (!cambio) return 0;
  let turismo = 0;
  if (conRamas(estado)) {
    const valores = valoresDeRamas(pais, estado);
    const total = RAMAS.reduce((n, r) => n + valores[sitioDeRama(r)]!, 0);
    turismo = valores[sitioDeRama('turismo')]! / Math.max(1, total);
  }
  return cambio * (E.vende + E.turismo * turismo);
}
/** Lo que cambia cómo se lleva con otro país: a quien más libertades tiene, más le importa. */
export const relacionPorImagen = (
  estado: Pick<EstadoPais, 'imagen'> | undefined,
  libertadesDelOtro: number,
): number =>
  entre(
    E.relacion * cambioDeImagen(estado) * (0.4 + (0.6 * libertadesDelOtro) / 100),
    -E.relacionMaxima,
    E.relacionMaxima,
  );

// ── Cada mes ──

type Huella = [motivo: MotivoImagen, puntos: number, meses: number, fuerza?: string];
const HECHOS = config.hechos as unknown as Partial<Record<string, Huella>>;
/** Lo que deja un hecho en la imagen de su país. */
export function huellaDe(hecho: Acontecimiento): Recuerdo[] {
  const { tipo, fecha, intensidad, emergencia, comercio, refugiados } = hecho;
  const van: Recuerdo[] = [];
  const deja = (motivo: MotivoImagen, [puntos, meses]: readonly [number, number]): void => {
    if (puntos)
      van.push({ tipo: motivo, puntos: decima(puntos), fecha, hasta: sumarMeses(fecha, meses) });
  };
  const fuerza = Math.sqrt((intensidad || 3) / 3);
  const h = HECHOS[tipo];
  if (h) deja(h[0], [h[1] * (h[3] ? fuerza : 1), h[2]]);
  if (emergencia?.opcion === 'reprimir') {
    const [puntos, meses] = config.reprime as [number, number];
    deja('represion', [puntos * fuerza, meses]);
  }
  const frontera = refugiados && emergencia?.opcion;
  if (frontera && frontera in config.frontera)
    deja('refugiados', config.frontera[frontera as keyof typeof config.frontera] as never);
  if (tipo === 'contratoRoto' && comercio?.rompe === hecho.pais)
    deja('palabra', config.rompe as [number, number]);
  return van;
}
/** Añade algo a lo que se recuerda de un país. */
export function recordarDe(estado: ConImagen, nuevos: readonly Recuerdo[], fecha: string): void {
  const siguen = [...(estado.imagen.hechos ?? []), ...nuevos].filter((r) => r.hasta > fecha);
  // (Si hay demasiados, se olvidan antes los que menos cuentan.)
  while (siguen.length > M.guarda) {
    const peor = siguen.reduce((i, r, j) => {
      const pesa = (x: Recuerdo): number => Math.abs(puntosDelRecuerdo(x, fecha));
      return pesa(r) < pesa(siguen[i]!) ? j : i;
    }, 0);
    siguen.splice(peor, 1);
  }
  if (siguen.length) estado.imagen.hechos = siguen;
  else delete estado.imagen.hechos;
}
/** Cuántas veces ha ayudado un país a los demás. */
export function vecesQueAyudan(partida: Pick<Partida, 'paises'>): Map<string, number> {
  const veces = new Map<string, number>();
  for (const { ayudadoPor } of Object.values(partida.paises))
    for (const [quien, n] of Object.entries(ayudadoPor ?? {}))
      veces.set(quien, (veces.get(quien) ?? 0) + n);
  return veces;
}
/** Un mes: lo que ha pasado se recuerda, y la nota se acerca a donde toca. */
export function mesDeImagen(partida: Partida): void {
  const { fecha } = partida;
  const [desde, hasta] = [sumarMeses(fecha, -2), sumarMeses(fecha, -1)];
  const ayudan = vecesQueAyudan(partida);
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conImagen(estado)) continue;
    const { imagen } = estado;
    // (Un mes después, cuando ya se sabe qué ha decidido el Gobierno.)
    const nuevos = (estado.historial ?? [])
      .filter((h) => h.fecha >= desde && h.fecha < hasta)
      .flatMap(huellaDe);
    const ayudas = ayudan.get(pais) ?? 0;
    const mas = ayudas - (imagen.ayudas ?? 0);
    if (mas > 0) {
      const [puntos, meses] = H.ayuda as [number, number];
      nuevos.push({
        ...{ tipo: 'ayuda', fecha, hasta: sumarMeses(fecha, meses) },
        puntos: Math.min(H.ayudaMaximo, puntos * mas),
      });
    }
    if (ayudas) imagen.ayudas = ayudas;
    recordarDe(estado, nuevos, fecha);
    if (imagen.campana && imagen.campana.hasta <= fecha) delete imagen.campana;
    const va = haciaDondeVa(partida, pais);
    imagen.nota = Number((imagen.nota + (va - imagen.nota) / M.tarda).toFixed(2));
    if (pais === partida.jugador.paisId)
      imagen.serie = [...(imagen.serie ?? [imagen.base]), decima(imagen.nota)].slice(-60);
  }
}

/** Pone la imagen de cada país a las partidas que no la tienen. */
export function ponerImagen(
  partida: Pick<Partida, 'paises'>,
  libertades: (pais: string) => number,
): void {
  const ayudan = vecesQueAyudan(partida);
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (estado.imagen || !conDatos(estado)) continue;
    const { pib } = estado.economia;
    const nota = imagenDe2010(pais, libertades(pais), pib / Math.max(1, habitantesDe(estado)));
    const ayudas = ayudan.get(pais);
    estado.imagen = { nota, base: nota, ...(ayudas ? { ayudas } : {}) };
  }
}
