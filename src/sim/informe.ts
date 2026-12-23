/**
 * El informe del mes (tarea f30-t3; decisión del jugador: un aviso discreto en la barra, sin parar el
 * tiempo). Al empezar cada mes se apunta cómo ha cerrado el anterior, solo en el país del jugador. Con los
 * cierres y con lo que ha pasado se escribe el informe: cómo está el país, qué ha cambiado y por qué, y
 * el titular. No cambia nada de la partida. Motor puro: los textos los pone la pantalla.
 */
import { claseDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import config from './config/informe.json';
import { crecimientoInteranual, type EconomiaPais } from './economia';
import { sumarMeses } from './efectos';
import { vaMuyMal } from './medidas';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';

/** Cómo cierra un país un mes. El dinero, en dólares; los tantos, por uno. */
export interface CierreMes {
  /** «2010-01». */
  mes: string;
  popularidad: number;
  /** En el último año (o desde enero de 2010, si aún no ha pasado). */
  crecimiento: number;
  paro: number;
  precios: number;
  /** Los del mes. */
  ingresos: number;
  gastos: number;
  tesoreria: number;
  deuda: number;
  /** La popularidad que le ha quitado o dado la deuda hasta entonces (puntos; tarea f31-t1). */
  porDeuda?: number;
  /** Y la calidad de los servicios (ajuste f33-a1). */
  porServicios?: number;
}
export type DatoInforme = Exclude<keyof CierreMes, 'mes' | 'porDeuda' | 'porServicios'> | 'saldo';

/** Los datos del informe, en orden. */
export const DATOS_INFORME = [
  'popularidad',
  'crecimiento',
  'paro',
  'precios',
  'ingresos',
  'gastos',
  'saldo',
  'deuda',
  'tesoreria',
] as const satisfies readonly DatoInforme[];
/** Los que mejoran al bajar, y los que ni una cosa ni la otra. */
export const MEJOR_BAJANDO: ReadonlySet<DatoInforme> = new Set(['paro', 'precios', 'deuda']);
export const SIN_TONO: ReadonlySet<DatoInforme> = new Set(['ingresos', 'gastos', 'tesoreria']);

export const valorDe = (cierre: CierreMes, dato: DatoInforme): number =>
  dato === 'saldo' ? cierre.ingresos - cierre.gastos : cierre[dato];

const crecimientoDe = (economia: EconomiaPais): number =>
  crecimientoInteranual(economia) ??
  (economia.serie.length > 1 ? economia.serie.at(-1)! / economia.serie[0]! - 1 : 0);

const mesAnterior = (fecha: string): string =>
  sumarMeses(`${fecha.slice(0, 7)}-01`, -1).slice(0, 7);

/** Cómo está un país ahora mismo, como cierre del mes anterior a la fecha. */
export function cierreDe(estado: EstadoPais, fecha: string): CierreMes | null {
  const { economia, presupuesto } = estado;
  if (!economia || !presupuesto) return null;
  return {
    mes: mesAnterior(fecha),
    popularidad: estado.popularidad,
    crecimiento: crecimientoDe(economia),
    paro: economia.paro,
    precios: economia.inflacion,
    ingresos: totalIngresos(presupuesto) / 12,
    gastos: totalGastos(presupuesto) / 12,
    tesoreria: estado.tesoreria,
    deuda: presupuesto.deuda,
    porDeuda: estado.mercado?.peso?.popularidad ?? 0,
    porServicios: presupuesto.servicios?.notada ?? 0,
  };
}

/** Apunta el cierre del mes que acaba. */
export function cerrarMes(partida: Partida, fecha: string): void {
  const estado = partida.paises[partida.jugador.paisId];
  const cierre = estado && cierreDe(estado, fecha);
  if (!cierre) return;
  const otros = (estado.cierres ?? []).filter(({ mes }) => mes < cierre.mes);
  estado.cierres = [...otros, cierre].slice(-config.meses);
}

export const sistemaInforme: Sistema = (pasos, partida) => {
  for (const { ritmo, fecha } of pasos) if (ritmo === 'mensual') cerrarMes(partida, fecha);
};

/** Cómo está el país en su conjunto. */
export const SITUACIONES = ['buena', 'estable', 'dificil', 'critica'] as const;
export type Situacion = (typeof SITUACIONES)[number];

/** Con qué se titula: lo que ha pasado o el dato que más ha cambiado. */
export type Titular =
  | { clave: 'suceso' | 'oportunidad'; hecho: Acontecimiento }
  | { clave: 'popularidadSube' | 'popularidadBaja' | 'paroSube' | 'paroBaja'; valor: number }
  | { clave: 'recesion' | 'tranquilo' };

export interface Informe {
  cierre: CierreMes;
  /** El del mes anterior y el de hace un año, si se guardan. */
  anterior: CierreMes | null;
  haceUnAno: CierreMes | null;
  situacion: Situacion;
  titular: Titular;
  /** Lo que ha pasado en el país ese mes: lo que más ha contado, primero. */
  hechos: Acontecimiento[];
  /** De dónde viene el cambio de popularidad (puntos). «resto»: lo de meses anteriores, que se va
   * olvidando. */
  popularidad: {
    sucesos: number;
    decisiones: number;
    deuda: number;
    servicios: number;
    resto: number;
  } | null;
}

function situacionDe(
  { popularidad, crecimiento, paro }: CierreMes,
  haceUnAno: CierreMes | null,
  hechos: readonly Acontecimiento[],
  muyMal: boolean,
): Situacion {
  const s = config.situacion;
  let puntos = 0;
  if (crecimiento >= s.crece) puntos += 1;
  if (crecimiento < s.cae) puntos -= 1;
  if (crecimiento < s.caeMucho) puntos -= 1;
  if (popularidad >= s.popular) puntos += 1;
  if (popularidad < s.impopular) puntos -= 1;
  if (popularidad < s.muyImpopular) puntos -= 1;
  if (haceUnAno && paro - haceUnAno.paro <= s.paroMejora) puntos += 1;
  if (haceUnAno && paro - haceUnAno.paro >= s.paroEmpeora) puntos -= 1;
  if (hechos.some((h) => esDesgracia(h) && h.intensidad >= s.sucesoGrave)) puntos -= 2;
  if (muyMal) puntos -= 2;
  const { buena, estable, dificil } = s.limites;
  if (puntos >= buena) return 'buena';
  if (puntos >= estable) return 'estable';
  return puntos >= dificil ? 'dificil' : 'critica';
}

const esDesgracia = ({ tipo }: Acontecimiento): boolean =>
  !['decision', 'oportunidad'].includes(claseDe(tipo));

function titularDe(
  cierre: CierreMes,
  anterior: CierreMes | null,
  hechos: readonly Acontecimiento[],
): Titular {
  const T = config.titular;
  const peor = hechos.filter(esDesgracia).sort((a, b) => b.intensidad - a.intensidad)[0];
  if (peor && peor.intensidad >= T.suceso) return { clave: 'suceso', hecho: peor };
  if (anterior && anterior.crecimiento >= 0 && cierre.crecimiento < 0) return { clave: 'recesion' };
  const popularidad = anterior ? cierre.popularidad - anterior.popularidad : 0;
  if (Math.abs(popularidad) >= T.popularidad) {
    return {
      clave: popularidad > 0 ? 'popularidadSube' : 'popularidadBaja',
      valor: Math.abs(popularidad),
    };
  }
  const paro = anterior ? cierre.paro - anterior.paro : 0;
  if (Math.abs(paro) >= T.paro)
    return { clave: paro > 0 ? 'paroSube' : 'paroBaja', valor: cierre.paro };
  const buena = hechos.find(
    (h) => claseDe(h.tipo) === 'oportunidad' && h.intensidad >= T.oportunidad,
  );
  return buena ? { clave: 'oportunidad', hecho: buena } : { clave: 'tranquilo' };
}

/** Los meses con informe, del más nuevo al más viejo. (Del primero que se guardó no se sabe el cambio.) */
export const mesesConInforme = (partida: Partida): string[] =>
  (partida.paises[partida.jugador.paisId]?.cierres ?? [])
    .map(({ mes }) => mes)
    .filter((mes) => mes >= '2010-01')
    .reverse();

/** El informe de un mes; null si no se guarda su cierre. */
export function informeDe(partida: Partida, mes: string): Informe | null {
  const estado = partida.paises[partida.jugador.paisId];
  const cierres = estado?.cierres ?? [];
  const cierre = cierres.find((x) => x.mes === mes);
  if (!estado || !cierre) return null;
  const buscar = (atras: number): CierreMes | null => {
    const suyo = sumarMeses(`${mes}-01`, -atras).slice(0, 7);
    return cierres.find((x) => x.mes === suyo) ?? null;
  };
  const anterior = buscar(1);
  const haceUnAno = buscar(12);
  const hechos = (estado.historial ?? [])
    .filter(({ fecha }) => fecha.startsWith(mes))
    .sort(
      (a, b) => Math.abs(b.popularidad) - Math.abs(a.popularidad) || a.fecha.localeCompare(b.fecha),
    );
  const sumar = (decision: boolean): number =>
    hechos
      .filter(({ tipo }) => (claseDe(tipo) === 'decision') === decision)
      .reduce((total, h) => total + h.popularidad, 0);
  const [sucesos, decisiones] = [sumar(false), sumar(true)];
  const deuda = anterior ? (cierre.porDeuda ?? 0) - (anterior.porDeuda ?? 0) : 0;
  const servicios = anterior ? (cierre.porServicios ?? 0) - (anterior.porServicios ?? 0) : 0;
  const ultimo = cierres.at(-1) === cierre;
  return {
    cierre,
    anterior,
    haceUnAno,
    situacion: situacionDe(
      cierre,
      haceUnAno,
      hechos,
      ultimo && Boolean(estado.economia) && vaMuyMal(estado as PaisConDatos),
    ),
    titular: titularDe(cierre, anterior, hechos),
    hechos,
    popularidad: anterior && {
      sucesos,
      decisiones,
      deuda,
      servicios,
      resto: cierre.popularidad - anterior.popularidad - sucesos - decisiones - deuda - servicios,
    },
  };
}
