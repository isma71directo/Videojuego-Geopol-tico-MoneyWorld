/**
 * Lo que se decide sobre las tiendas del país (0.60.3): los horarios, los permisos de las grandes superficies y las normas de la
 * venta por internet, que son leyes y se votan; la ayuda a las tiendas de barrio, y qué se contesta a las grandes cadenas de otros
 * países que quieren abrir. Motor puro, sin interfaz; los parámetros, en config/tiendas.json.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/tiendas.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarEmpleo } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import type { Sistema } from './motor';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { apuntarEntre } from './relaciones';
import {
  apuntarTiendas,
  conTiendas,
  dentroDe,
  efectoDe,
  LEYES_TIENDAS,
  loQueCuestaLaAyuda,
  loQueDaLaTasa,
  mesDeTiendas,
  NIVELES_LEY,
  sinTiendaCerca,
  type Cadena,
  type CambioTiendas,
  type ConTiendas,
  type DondeSeCompra,
  type EfectoTiendas,
  type LeyesTiendas,
  type NivelAyuda,
  type Tiendas,
} from './tiendas';

const { gusta: G, pesan: P, voto: W, cierre: C, cadena: K, ayuda: A } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const uno = (n: number): number => Math.round(10 * n) / 10 || 0;

export type RespuestaCadena = 'si' | 'condiciones' | 'no';
export const RESPUESTAS_CADENA: readonly RespuestaCadena[] = ['si', 'condiciones', 'no'];
export type AccionTiendas =
  { cambio: CambioTiendas } | { ayuda: NivelAyuda } | { cadena: RespuestaCadena };
/** Quién opina: quien compra, los dueños de las tiendas de barrio y quienes trabajan en ellas. */
export const OPINAN = ['clientes', 'tenderos', 'empleados'] as const;
export type Opina = (typeof OPINAN)[number];

/** Lo que cambia de verdad: las leyes que no son ya así. */
export function loQueCambia({ leyes }: Tiendas, cambio: CambioTiendas): CambioTiendas {
  return Object.fromEntries(
    LEYES_TIENDAS.flatMap((ley) => {
      const nuevo = cambio[ley];
      return nuevo === undefined || nuevo === leyes[ley] || !NIVELES_LEY[ley].includes(nuevo)
        ? []
        : [[ley, nuevo]];
    }),
  ) as CambioTiendas;
}
/** Lo que gusta a cada uno (puntos): por cada paso de cada ley. */
export function gustaACada({ leyes }: Tiendas, cambio: CambioTiendas): Record<Opina, number> {
  const suma = (i: number): number =>
    uno(
      LEYES_TIENDAS.reduce(
        (n, ley) => n + G[ley][i]! * ((cambio[ley] ?? leyes[ley]) - leyes[ley]),
        0,
      ),
    );
  return { clientes: suma(0), tenderos: suma(1), empleados: suma(2) };
}
export function gustoTiendas(x: Tiendas, cambio: CambioTiendas): number {
  const gusta = gustaACada(x, cambio);
  return uno(OPINAN.reduce((n, quien, i) => n + P[i]! * gusta[quien], 0));
}
/** La probabilidad de que las tiendas de barrio cierren unos días en protesta. */
export function riesgoDeCierre(x: Tiendas, cambio: CambioTiendas): number {
  const molesta = -gustaACada(x, cambio).tenderos - C.desde;
  return Math.round(100 * entre(molesta * C.porPunto, 0, C.maximo)) / 100;
}
/** Desde cuándo se puede cambiar otra vez, si aún no se puede. */
export function tiendasDesde(
  { tiendas }: Pick<EstadoPais, 'tiendas'>,
  fecha: string,
): string | null {
  const desde = tiendas?.desde ? sumarMeses(tiendas.desde, config.meses) : null;
  return desde && desde > fecha ? desde : null;
}

export interface PrevisionTiendas {
  gusta: Record<Opina, number>;
  popularidad: number;
  cierre: number;
  /** Dónde se comprará dentro de cinco años, y dónde si no se cambia nada. */
  hay: DondeSeCompra;
  sigue: DondeSeCompra;
  /** Lo que cambian los precios, el empleo y quien no tiene una tienda cerca, frente a no cambiar nada. */
  efecto: EfectoTiendas;
  /** Lo que da de más al Estado la tasa a los repartos, al año (dólares corrientes). */
  tasa: number;
  voto: PrevisionVoto | null;
}
const ANIOS = 5;
export function preverTiendas(
  partida: Partida,
  pais: string,
  pide: CambioTiendas,
): PrevisionTiendas | null {
  const estado = partida.paises[pais];
  if (!conTiendas(estado)) return null;
  const { tiendas: x } = estado;
  const cambio = loQueCambia(x, pide);
  const leyes: LeyesTiendas = { ...x.leyes, ...cambio };
  const con = dentroDe(pais, estado, { ...x, leyes }, partida.fecha, ANIOS);
  const sin = dentroDe(pais, estado, x, partida.fecha, ANIOS);
  return {
    gusta: gustaACada(x, cambio),
    popularidad: gustoTiendas(x, cambio),
    cierre: riesgoDeCierre(x, cambio),
    ...{ hay: con.hay, sigue: sin.hay },
    efecto: loQueCambiaCon(pais, estado, { leyes, ...con }, { leyes: x.leyes, ...sin }),
    tasa: (loQueDaLaTasa(estado, leyes) - loQueDaLaTasa(estado)) * estado.economia.nivelPrecios,
    voto: preverVotoTiendas(estado, cambio),
  };
}
type Como = Pick<Tiendas, 'leyes' | 'hay' | 'normal'>;
function loQueCambiaCon(pais: string, estado: ConTiendas, con: Como, sin: Como): EfectoTiendas {
  const [a, b] = [efectoDe(pais, estado, con), efectoDe(pais, estado, sin)];
  return {
    precios: a.precios - b.precios,
    empleo: a.empleo - b.empleo,
    sector: a.sector - b.sector,
    lejos: sinTiendaCerca(con.hay) - sinTiendaCerca(sin.hay),
  };
}
export function preverVotoTiendas(
  estado: EstadoPais,
  cambio: CambioTiendas,
  { campana = 0 }: { campana?: number } = {},
): PrevisionVoto | null {
  if (!conTiendas(estado)) return null;
  const gusto = gustoTiendas(estado.tiendas, cambio);
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: W.base + W.porPopularidad * gusto },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    gusto,
  );
}
/** La ley se vota (o se aprueba por decreto, donde no se vota) y vale desde ese día. */
export function votarTiendas(
  partida: Partida,
  pais: string,
  pide: CambioTiendas,
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conTiendas(estado)) return null;
  const { tiendas: x, camara } = estado;
  const cambio = loQueCambia(x, pide);
  if (!Object.keys(cambio).length) return null;
  const seVota = camara?.vota === true;
  const prevision = seVota ? preverVotoTiendas(estado, cambio, { campana }) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoTiendas(x, cambio);
  const cierran = votos.aprobada && azar.probabilidad(riesgoDeCierre(x, cambio));
  const antes = { ...x.leyes };
  if (votos.aprobada) {
    x.leyes = { ...x.leyes, ...cambio };
    x.desde = fecha;
    apuntarTiendas(estado);
  }
  const hecho = anotarDecision(
    partida,
    pais,
    votos.aprobada ? 'leyTiendas' : 'leyTiendasRechazada',
    {
      fecha,
      intensidad: 2,
      popularidad: votos.aprobada ? gusto : (prevision?.siSePierde ?? 0),
      votacion: {
        escanos: camara?.escanos ?? 0,
        ...votos,
        ...(seVota ? {} : { decreto: true }),
        cambios: [],
        dinero: 0,
        ley: 'tiendas',
      },
      tiendas: { cambio, antes },
    },
  );
  if (cierran) {
    const protesta = anotarDecision(partida, pais, 'tiendasCierran', {
      fecha,
      intensidad: 2,
      popularidad: C.popularidad,
      tiendas: {},
    });
    avisar(partida, protesta, false);
  }
  return hecho;
}

// ── La ayuda a las tiendas de barrio ──

export interface PrevisionAyuda {
  cuesta: number;
  popularidad: number;
  hay: DondeSeCompra;
  efecto: EfectoTiendas;
}
export function preverAyudaTiendas(
  partida: Partida,
  pais: string,
  ayuda: NivelAyuda,
): PrevisionAyuda | null {
  const estado = partida.paises[pais];
  if (!conTiendas(estado)) return null;
  const { tiendas: x } = estado;
  const { ayuda: hoy, ...sinAyuda } = x;
  const con = dentroDe(pais, estado, ayuda ? { ...x, ayuda } : sinAyuda, partida.fecha, ANIOS);
  const sin = dentroDe(pais, estado, x, partida.fecha, ANIOS);
  return {
    cuesta: loQueCuestaLaAyuda(estado, ayuda) * estado.economia.nivelPrecios,
    popularidad: uno(P[1]! * (A.gusta[ayuda]! - A.gusta[hoy ?? 0]!)),
    hay: con.hay,
    efecto: loQueCambiaCon(pais, estado, { leyes: x.leyes, ...con }, { leyes: x.leyes, ...sin }),
  };
}

// ── Una gran cadena ──

export interface PrevisionCadena {
  popularidad: number;
  /** Los puestos de trabajo que da al abrir, y lo que ganan las grandes superficies (puntos). */
  empleos: number;
  puntos: number;
  /** Lo que pierden las de barrio (puntos). */
  barrio: number;
  /** Al poner condiciones: la probabilidad de que las acepte. */
  acepta?: number;
}
export function preverCadena(
  { puntos, empleos }: Cadena,
  salida: RespuestaCadena,
): PrevisionCadena {
  if (salida === 'no') return { popularidad: K.no.popularidad, empleos: 0, puntos: 0, barrio: 0 };
  const con = salida === 'condiciones';
  const [clientes, tenderos] = K.si.popularidad as [number, number];
  return {
    popularidad: uno(con ? K.condiciones.popularidad : (puntos / 3) * (clientes + tenderos)),
    empleos,
    puntos,
    barrio: uno(-puntos * (con ? 1 - K.condiciones.quita : 1)),
    ...(con ? { acepta: K.condiciones.acepta } : {}),
  };
}
function contestar(
  partida: Partida,
  pais: string,
  estado: ConTiendas,
  salida: RespuestaCadena,
  azar: Azar,
): Acontecimiento | null {
  const { tiendas: x } = estado;
  const { cadena } = x;
  if (!cadena) return null;
  const acepta =
    salida === 'si' || (salida === 'condiciones' && azar.probabilidad(K.condiciones.acepta));
  const p = preverCadena(cadena, salida);
  delete x.cadena;
  x.ultima = partida.fecha;
  if (acepta) {
    x.abren = uno((x.abren ?? 0) + cadena.puntos);
    if (salida === 'condiciones')
      x.salva = uno((x.salva ?? 0) + cadena.puntos * K.condiciones.quita);
    const { activos } = estado.presupuesto;
    cambiarEmpleo(estado.economia, cadena.empleos / Math.max(1, activos));
  }
  if (salida === 'no') {
    const [puntos, meses] = K.no.relacion as [number, number];
    apuntarEntre(partida, pais, cadena.de, { tipo: 'cadena', puntos, meses });
  }
  return anotarDecision(partida, pais, 'cadenaRespuesta', {
    fecha: partida.fecha,
    intensidad: 1,
    popularidad: acepta || salida === 'no' ? p.popularidad : 0,
    tiendas: { cadena, salida, acepta },
  });
}
function llegaUnaCadena(partida: Partida, pais: string, estado: ConTiendas, azar: Azar): void {
  const { tiendas: x } = estado;
  const { fecha } = partida;
  if (x.cadena || (x.ultima && sumarMeses(x.ultima, K.espera) > fecha)) return;
  // (Donde casi todo se vende ya en grandes superficies, queda poco sitio.)
  const sitio = entre(x.hay.barrio / 40, 0.2, 1.3);
  if (!azar.probabilidad(K.mes[x.leyes.grandes]! * sitio)) return;
  const de = azar.elegir(K.de.filter((p) => p !== pais && partida.paises[p]));
  const [min, max] = K.puntos as [number, number];
  const puntos = uno(min + (max - min) * azar.siguiente());
  const { activos } = estado.presupuesto;
  const empleos = Math.round((activos * K.empleos * puntos) / 3 / 100) * 100;
  const cadena: Cadena = {
    de,
    tiendas: Math.max(3, Math.round(empleos / 260)),
    puntos,
    empleos: Math.max(300, empleos),
    hasta: sumarDias(fecha, K.dias),
  };
  x.cadena = cadena;
  const hecho = anotarDecision(partida, pais, 'cadenaPide', {
    fecha,
    intensidad: 2,
    tiendas: { cadena },
  });
  avisar(partida, hecho, false);
}

export function decidirTiendas(
  partida: Partida,
  pais: string,
  accion: Exclude<AccionTiendas, { cambio: CambioTiendas }>,
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conTiendas(estado)) return null;
  if ('cadena' in accion) return contestar(partida, pais, estado, accion.cadena, azar);
  const { tiendas: x } = estado;
  const { ayuda } = accion;
  const p = preverAyudaTiendas(partida, pais, ayuda);
  if (!p || ayuda === (x.ayuda ?? 0)) return null;
  if (ayuda) x.ayuda = ayuda;
  else delete x.ayuda;
  apuntarTiendas(estado);
  return anotarDecision(partida, pais, 'ayudaTiendas', {
    fecha: partida.fecha,
    coste: p.cuesta,
    intensidad: 1,
    popularidad: p.popularidad,
    tiendas: { ayuda },
  });
}
/** Lo que se cuenta de las tiendas en las noticias. */
export interface HechoTiendas {
  cambio?: CambioTiendas;
  antes?: LeyesTiendas;
  ayuda?: NivelAyuda;
  cadena?: Cadena;
  salida?: RespuestaCadena;
  acepta?: boolean;
}
export const sistemaTiendas: Sistema = (pasos, partida, azar) => {
  const pais = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    const estado = partida.paises[pais];
    if (!conTiendas(estado)) return;
    if (ritmo === 'mensual') {
      mesDeTiendas(pais, estado, fecha);
      llegaUnaCadena(partida, pais, estado, azar);
    }
    // (Sin respuesta, la cadena se va a otro país.)
    if (ritmo === 'diario' && estado.tiendas.cadena && estado.tiendas.cadena.hasta <= fecha) {
      delete estado.tiendas.cadena;
      estado.tiendas.ultima = fecha;
    }
  }
};
