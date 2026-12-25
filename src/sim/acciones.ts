/**
 * Las acciones de cada ministerio (Fase 33; decisión del jugador, 23/12/2026): operaciones, programas,
 * intervenciones y emergencias que se ordenan en cualquier momento. El único límite es el dinero. Se
 * decide su tamaño, su duración y dónde se hacen, y antes de ordenarlas se ve lo que cuestan, cómo
 * pueden salir y lo que cambian.
 *
 * Nada es gratis: lo que sale mal empeora algo, lo que se repite hace menos, un programa cuesta dinero
 * todos los meses y una intervención gusta al principio y desgasta mientras dura. Cómo sale algo
 * depende del servicio de su ministerio, de quien lo lleva, de lo que se pide y de la suerte.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/acciones.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
  type TipoAcontecimiento,
} from './acontecimientos';
import {
  ACCION,
  enMarcha,
  type Accion,
  type EfectosAccion,
  type FuerzaAccion,
  type LugarAccion,
  type TipoAccion,
} from './acciones-datos';
import type { Azar } from './azar';
import config from './config/acciones.json';
import decisiones from './config/decisiones-ia.json';
import { anotarDecision, tutelado, type ResultadoLey } from './decisiones-ia';
import { cambiarConfianza, cambiarEmpleo, golpear, pibNominal } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { acumulada } from './medidas';
import { notaDelMinistro } from './ministros';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { totalIngresos, type Ministerio } from './presupuesto';
import { calidadObjetivo } from './servicios';

const RESULTADOS = ['bien', 'regular', 'mal'] as const satisfies readonly ResultadoLey[];
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que se pide al ordenar una acción. */
export interface PedidoAccion {
  accion: TipoAccion;
  /** De `tamano.minimo` a `tamano.maximo` (1 = normal). */
  tamano: number;
  /** Días (operación o emergencia) o meses (programa o intervención; 0, hasta que se retire). */
  dura: number;
  lugar?: LugarAccion;
}

/** Lo que decide el jugador sobre las acciones de sus ministerios. */
export type OrdenAccion =
  | { tipo: 'ordenar'; pedido: PedidoAccion }
  | { tipo: 'cambiar'; id: string; tamano: number }
  | { tipo: 'retirar'; id: string };

/** Por qué no se puede ordenar una acción, o null si se puede. */
export type ImpedimentoAccion = 'enMarcha' | 'dinero' | 'sinMotivo' | 'yaHecha';

/** ¿Se mide en días? (Un programa y una intervención, en meses.) */
export const enDias = (tipo: TipoAccion): boolean =>
  ACCION[tipo].clase === 'operacion' || ACCION[tipo].clase === 'emergencia';

/** Las duraciones entre las que se elige y la normal. */
export function duraciones(tipo: TipoAccion): { minima: number; normal: number; maxima: number } {
  const c = config.clases[ACCION[tipo].clase];
  const normal = ACCION[tipo].dura ?? c.dura;
  return {
    normal,
    minima: Math.max(1, Math.round(normal * c.minima)),
    maxima: Math.round(normal * c.maxima),
  };
}

/** Lo que se puede gastar hoy: lo que hay en la tesorería y lo que el Tesoro puede pedir enseguida. */
export const dineroDisponible = ({
  tesoreria,
  presupuesto,
}: Pick<PaisConDatos, 'tesoreria' | 'presupuesto'>): number =>
  tesoreria +
  (presupuesto.tesoro.abierto && presupuesto.tesoro.automatico
    ? config.credito * totalIngresos(presupuesto)
    : 0);

/** El suceso ante el que se puede tomar una acción de emergencia: el último de los suyos. */
export function motivoDe(
  estado: Pick<PaisConDatos, 'historial' | 'alerta'>,
  tipo: TipoAccion,
  fecha: string,
): Acontecimiento | null {
  const { cuando } = ACCION[tipo];
  if (!cuando) return null;
  const desde = sumarDias(fecha, -config.emergencia.plazo);
  // (Una epidemia sirve de motivo mientras dure: Fase 40.)
  const llegada =
    estado.alerta && (cuando as string[]).includes('epidemia')
      ? estado.historial?.findLast((h) => h.tipo === 'epidemiaLlega')
      : undefined;
  if (llegada) return llegada;
  const suyos = (estado.historial ?? []).filter(
    (h) =>
      h.fecha >= desde &&
      h.intensidad >= config.emergencia.desde &&
      (cuando as string[]).includes(h.tipo),
  );
  return suyos.at(-1) ?? null;
}

/** ¿Hacen dos acciones lo mismo en el mismo sitio? (Lo de todo el país incluye sus regiones.) */
const seCruzan = (a: LugarAccion | undefined, b: LugarAccion | undefined): boolean =>
  !a || !b || a.id === b.id;

/** Un pedido con sus límites puestos. */
export function ajustar(pedido: PedidoAccion): PedidoAccion {
  const d = ACCION[pedido.accion];
  const { minima, maxima, normal } = duraciones(pedido.accion);
  const { minimo, maximo } = config.tamano;
  const numero = (n: number, porDefecto: number): number => (Number.isFinite(n) ? n : porDefecto);
  const dura = Math.round(numero(pedido.dura, normal));
  const lugar = d.donde === 'pais' || d.clase === 'emergencia' ? undefined : pedido.lugar;
  return {
    accion: pedido.accion,
    tamano: entre(numero(pedido.tamano, 1), minimo, maximo),
    dura: !enDias(pedido.accion) && dura <= 0 ? 0 : entre(dura, minima, maxima),
    ...(lugar
      ? {
          lugar: {
            ...lugar,
            parte: entre(numero(lugar.parte, 0.01), 0.0005, 1),
            renta: entre(numero(lugar.renta, 1), 0.2, 5),
          },
        }
      : {}),
  };
}

/** Lo que cuesta un sitio frente a todo el país, y lo que se consigue en él. */
function porElLugar(tipo: TipoAccion, lugar: LugarAccion | undefined) {
  const l = config.lugar;
  if (ACCION[tipo].donde === 'ciudad') {
    const f = entre(
      Math.sqrt((lugar?.parte ?? l.ciudadNormal) / l.ciudadNormal),
      l.ciudadMinimo,
      l.ciudadMaximo,
    );
    return { coste: f, social: f, economia: f };
  }
  if (!lugar) return { coste: 1, social: 1, economia: 1 };
  const { parte, renta } = lugar;
  return {
    // (En una región rica cuesta más y da más a la economía; en una pobre se nota más.)
    coste: ((parte + l.fijo) / (1 + l.fijo)) * renta ** l.costePorRenta,
    social: parte * renta ** -l.socialPorRenta,
    economia: parte * renta,
  };
}

/** Lo que se ha hecho de lo mismo en el mismo sitio en los últimos meses (1 = una acción normal). */
function repetido(
  acciones: readonly Accion[] | undefined,
  { accion, lugar }: PedidoAccion,
  desde: string,
): number {
  return (acciones ?? []).reduce(
    (total, a) =>
      a.tipo !== accion ||
      (a.termina !== undefined && a.termina < desde) ||
      !seCruzan(a.lugar, lugar)
        ? total
        : total + a.tamano * (!lugar && a.lugar ? a.lugar.parte : 1),
    0,
  );
}

/** Los puntos de popularidad que han dado las acciones de los últimos meses. */
export const puntosRecientes = (acciones: readonly Accion[] | undefined, fecha: string): number => {
  const desde = sumarMeses(fecha, -config.repetir.mesesCostumbre);
  return (acciones ?? []).reduce(
    (total, a) => total + ((a.termina ?? fecha) >= desde ? (a.gustado ?? 0) : 0),
    0,
  );
};

function fuerzaDe(
  acciones: readonly Accion[] | undefined,
  pedido: PedidoAccion,
  fecha: string,
): FuerzaAccion {
  const { accion, tamano, dura, lugar } = pedido;
  const emergencia = ACCION[accion].clase === 'emergencia';
  const deTamano = tamano ** config.tamano.efecto;
  const deDuracion = enDias(accion)
    ? (dura / duraciones(accion).normal) ** config.duracion.efecto
    : 1;
  const r = config.repetir;
  const deNuevo = (meses: number, pierde: number): number =>
    emergencia ? 1 : 1 / (1 + pierde * repetido(acciones, pedido, sumarMeses(fecha, -meses)));
  const { social, economia } = porElLugar(accion, lugar);
  const f = deTamano * deDuracion;
  return {
    social: f * social * deNuevo(r.meses, r.pierde),
    economia: f * economia * deNuevo(r.mesesEconomia, r.pierdeEconomia),
    gusta: 1 / (1 + puntosRecientes(acciones, fecha) / r.costumbre),
  };
}

/** Lo que cuesta (dólares): de una vez o, en un programa o una intervención, al año. */
export function costeDe(
  estado: Pick<PaisConDatos, 'economia'>,
  pedido: PedidoAccion,
  /** De 1 a 5, lo grave que es el suceso de una emergencia. */
  intensidad = 3,
): number {
  const { accion, tamano, dura, lugar } = pedido;
  const d = ACCION[accion];
  const deDuracion = enDias(accion)
    ? (dura / duraciones(accion).normal) ** config.duracion.coste
    : 1;
  return (
    d.coste *
    pibNominal(estado.economia) *
    tamano ** config.tamano.coste *
    deDuracion *
    porElLugar(accion, lugar).coste *
    (d.clase === 'emergencia' ? intensidad / 3 : 1)
  );
}

/** La nota que se espera de una acción, sin la suerte. */
function notaDe(
  estado: PaisConDatos,
  { accion, tamano, dura, lugar }: PedidoAccion,
  fecha: string,
): number {
  const { ministerio, riesgo } = ACCION[accion];
  const { nota } = config;
  const prisa = enDias(accion) ? Math.min(0, dura / duraciones(accion).normal - 1) : 0;
  return (
    nota.base +
    (nota.porServicio * servicioDe(estado, ministerio)) / 100 +
    riesgo +
    (tutelado(estado.mercado) ? decisiones.nota.tutela : 0) +
    notaDelMinistro(estado, ministerio, fecha) +
    nota.porTamano * (1 - tamano) * (tamano > 1 ? 1 : 0.5) +
    nota.porPrisa * prisa +
    (lugar ? nota.porCercania : 0)
  );
}

/** Lo que hace un efecto con la fuerza que tiene. */
function conFuerza(e: EfectosAccion, { social, economia, gusta }: FuerzaAccion): EfectosAccion {
  const suyos: EfectosAccion = {};
  for (const [campo, valor] of Object.entries(e) as [keyof EfectosAccion, number][]) {
    if (campo === 'otros') {
      suyos.otros = Object.fromEntries(
        Object.entries(e.otros!).map(([m, puntos]) => [m, puntos * social]),
      );
    } else {
      const deEconomia = campo === 'produccion' || campo === 'ingresos';
      const f = deEconomia
        ? economia
        : campo === 'popularidad' && valor > 0
          ? social * gusta
          : social;
      suyos[campo] = valor * f;
    }
  }
  return suyos;
}

const porParte = (e: EfectosAccion, parte: number): EfectosAccion =>
  conFuerza(e, { social: parte, economia: parte, gusta: 1 });

/** Lo que pasa con cada resultado, con la fuerza normal: bien, todo; a medias, una parte; mal, empeora. */
export function efectosSegun(tipo: TipoAccion, resultado: ResultadoLey): EfectosAccion {
  const { da, mal } = ACCION[tipo];
  if (resultado === 'bien') return da;
  if (resultado === 'regular') return porParte(da, config.regular);
  const m = config.mal;
  // (Lo que iba a mejorar, empeora; lo que no se dice en «mal», en proporción a lo que daba.)
  return {
    popularidad: -m.popularidad * Math.abs(da.popularidad ?? 0) - m.enfado,
    ...(da.servicio ? { servicio: -m.servicio * Math.abs(da.servicio) } : {}),
    ...(da.produccion ? { produccion: -m.produccion * Math.abs(da.produccion) } : {}),
    ...(da.paro ? { paro: m.paro * Math.abs(da.paro) } : {}),
    ...mal,
  };
}

/** Lo que baja (o sube) la frecuencia de otros sucesos, con la fuerza que tiene. */
export function prevencionSegun(
  tipo: TipoAccion,
  fuerza: FuerzaAccion,
  parte = 1,
): Partial<Record<TipoAcontecimiento, number>> {
  const f = Math.min(1.5, fuerza.social) * parte;
  return Object.fromEntries(
    Object.entries(ACCION[tipo].previene ?? {}).map(([suceso, factor]) => [
      suceso,
      entre(factor < 1 ? factor ** f : 1 + (factor - 1) * f, 0.1, 3),
    ]),
  );
}

/** Cuánto de lo suyo hace hoy una acción en marcha (o recién terminada). */
const parteDe = (r: ResultadoLey | undefined): number =>
  r === 'bien' ? 1 : r === 'mal' ? 0 : config.regular;

const mesesEntre = (desde: string, hasta: string): number =>
  (Date.parse(hasta) - Date.parse(desde)) / (365.25 / 12) / 86_400_000;

/** Los años que lleva una intervención desgastando (hasta un tope). */
export const desgaste = (accion: Accion, fecha: string): number =>
  entre(mesesEntre(accion.fecha, fecha) / 12, 0, config.intervencion.tope / 12);

/** Pone al día lo que hacen las acciones en marcha sobre los servicios y sobre lo que puede pasar. */
export function recalcular(estado: PaisConDatos, fecha: string): void {
  const servicios: Partial<Record<Ministerio, number>> = {};
  const prevencion: Partial<Record<TipoAcontecimiento, number>> = {};
  const sumar = (m: Ministerio, puntos: number): void => {
    if (puntos) servicios[m] = (servicios[m] ?? 0) + puntos;
  };
  for (const accion of estado.acciones ?? []) {
    const d = ACCION[accion.tipo];
    if (enMarcha(accion) && !enDias(accion.tipo)) {
      // Lo que da mientras dura: en un programa, según cómo vaya; en una intervención, siempre.
      const efectos: EfectosAccion[] =
        d.clase === 'intervencion'
          ? [d.da, porParte(d.desgasta ?? {}, desgaste(accion, fecha))]
          : [efectosSegun(accion.tipo, accion.resultado ?? 'regular')];
      for (const e of efectos.map((x) => conFuerza(x, accion.fuerza))) {
        sumar(d.ministerio, e.servicio ?? 0);
        for (const [m, puntos] of Object.entries(e.otros ?? {})) sumar(m as Ministerio, puntos);
      }
    }
    if (!d.previene) continue;
    const sigue = enMarcha(accion)
      ? d.clase === 'intervencion' || enDias(accion.tipo)
        ? 1
        : parteDe(accion.resultado)
      : enDias(accion.tipo) && sumarMeses(accion.termina!, config.previene.meses) > fecha
        ? parteDe(accion.resultado)
        : 0;
    if (sigue === 0) continue;
    for (const [suceso, factor] of Object.entries(
      prevencionSegun(accion.tipo, accion.fuerza, sigue),
    ) as [TipoAcontecimiento, number][]) {
      prevencion[suceso] = entre((prevencion[suceso] ?? 1) * factor, 0.1, 4);
    }
  }
  const suyos = estado.presupuesto.servicios;
  if (suyos) {
    if (Object.keys(servicios).length > 0) suyos.acciones = servicios;
    else delete suyos.acciones;
  }
  if (Object.keys(prevencion).length > 0) estado.prevencion = prevencion;
  else delete estado.prevencion;
}

/** Por qué no se puede ordenar algo, o null si se puede. */
export function impedimentoAccion(
  partida: Pick<Partida, 'fecha' | 'paises'>,
  pais: string,
  sinAjustar: PedidoAccion,
): ImpedimentoAccion | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return 'sinMotivo';
  const pedido = ajustar(sinAjustar);
  const { accion, lugar } = pedido;
  const suyas = (estado.acciones ?? []).filter((a) => a.tipo === accion);
  let intensidad: number | undefined;
  if (ACCION[accion].clase === 'emergencia') {
    const motivo = motivoDe(estado, accion, partida.fecha);
    if (!motivo) return 'sinMotivo';
    if (suyas.some((a) => a.hecho === motivo.id)) return enMarchaAlguna(suyas) ?? 'yaHecha';
    intensidad = motivo.intensidad;
  }
  if (suyas.some((a) => enMarcha(a) && seCruzan(a.lugar, lugar))) return 'enMarcha';
  return costeDe(estado, pedido, intensidad) > dineroDisponible(estado) ? 'dinero' : null;
}
const enMarchaAlguna = (acciones: readonly Accion[]): ImpedimentoAccion | null =>
  acciones.some(enMarcha) ? 'enMarcha' : null;

/** Lo que se sabe de una acción antes de ordenarla. */
export interface PrevisionAccion {
  pedido: PedidoAccion;
  impedimento: ImpedimentoAccion | null;
  /** Lo que cuesta de una vez y al año (dólares). */
  coste: number;
  alAnio: number;
  /** Cuándo se sabrá cómo ha salido y cuándo acaba (null, sin fecha). */
  seSabe: string | null;
  acaba: string | null;
  /** La probabilidad de cada resultado (tanto por uno); en una intervención, null: siempre hace lo mismo. */
  sale: Record<ResultadoLey, number> | null;
  /** Lo que se nota al ordenarla y lo que cambia con cada resultado (en una intervención, en «bien»). */
  alOrdenar: EfectosAccion;
  efectos: Record<ResultadoLey, EfectosAccion>;
  /** Lo que mejora su servicio solo por el dinero que se gasta (puntos; un programa). */
  porElDinero: number;
  /** Lo que desgasta una intervención cada año y lo que pasa al retirarla. */
  desgasta: EfectosAccion | null;
  alRetirar: EfectosAccion | null;
  previene: Partial<Record<TipoAcontecimiento, number>>;
  /** ¿Hace menos porque ya se ha hecho hace poco en el mismo sitio? */
  repite: boolean;
  /** Lo que gusta, frente a lo que gustaría sin otros anuncios recientes (tanto por uno). */
  gusta: number;
  /** En una emergencia: el suceso, la parte de lo perdido que recupera y lo que se para mientras dura. */
  motivo: Acontecimiento | null;
  mitiga: number;
  para: number;
}

/** Lo que se nota al retirar algo antes de que acabe: se pierde lo que gustaba y los precios rebotan. */
function alRetirar(tipo: TipoAccion, fuerza: FuerzaAccion): EfectosAccion {
  const { da, clase } = ACCION[tipo];
  const p = da.popularidad ?? 0;
  const parte = clase === 'intervencion' ? config.intervencion : config.programa;
  return conFuerza(
    {
      popularidad: p > 0 ? -parte.alQuitar * p * fuerza.gusta : -parte.alivio * p,
      ...(clase === 'intervencion' && da.precios ? { precios: -da.precios } : {}),
    },
    fuerza,
  );
}

/** Lo que se nota el día que se ordena. */
function alOrdenar(tipo: TipoAccion, fuerza: FuerzaAccion): EfectosAccion {
  const { da, clase } = ACCION[tipo];
  if (clase === 'intervencion') {
    const { popularidad, precios, confianza } = da;
    return conFuerza(
      {
        ...(popularidad ? { popularidad } : {}),
        ...(precios ? { precios } : {}),
        ...(confianza ? { confianza } : {}),
      },
      fuerza,
    );
  }
  if (clase !== 'programa' || !da.popularidad) return {};
  return conFuerza({ popularidad: da.popularidad * config.programa.alAnunciar }, fuerza);
}

export function preverAccion(
  partida: Pick<Partida, 'fecha' | 'paises'>,
  pais: string,
  sinAjustar: PedidoAccion,
): PrevisionAccion | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !(sinAjustar.accion in ACCION)) return null;
  const pedido = ajustar(sinAjustar);
  const { fecha } = partida;
  const { accion, dura } = pedido;
  const d = ACCION[accion];
  const motivo = motivoDe(estado, accion, fecha);
  const fuerza = fuerzaDe(estado.acciones, pedido, fecha);
  const coste = costeDe(estado, pedido, motivo?.intensidad);
  const dias = enDias(accion);
  const media = notaDe(estado, pedido, fecha);
  const { bien, mal, azar } = decisiones.nota;
  const peorQue = (corte: number): number => acumulada((corte - media) / azar);
  return {
    pedido,
    impedimento: impedimentoAccion(partida, pais, pedido),
    coste: dias ? coste : 0,
    alAnio: dias ? 0 : coste,
    seSabe: dias
      ? sumarDias(fecha, dura)
      : d.clase === 'programa'
        ? sumarMeses(fecha, tardaDe(accion))
        : null,
    acaba: dias ? sumarDias(fecha, dura) : dura > 0 ? sumarMeses(fecha, dura) : null,
    sale:
      d.clase === 'intervencion'
        ? null
        : { bien: 1 - peorQue(bien), regular: peorQue(bien) - peorQue(mal), mal: peorQue(mal) },
    alOrdenar: alOrdenar(accion, fuerza),
    efectos: Object.fromEntries(
      RESULTADOS.map((r) => [
        r,
        conFuerza(d.clase === 'intervencion' ? d.da : efectosSegun(accion, r), fuerza),
      ]),
    ) as PrevisionAccion['efectos'],
    porElDinero: dias ? 0 : porElDinero(estado, d.ministerio, coste, accion),
    desgasta: d.desgasta ? conFuerza(d.desgasta, fuerza) : null,
    alRetirar: dias ? null : alRetirar(accion, fuerza),
    previene: prevencionSegun(accion, fuerza),
    repite:
      d.clase !== 'emergencia' &&
      repetido(estado.acciones, pedido, sumarMeses(fecha, -config.repetir.meses)) > 0,
    gusta: fuerza.gusta,
    motivo,
    mitiga: (d.mitiga ?? 0) * Math.min(1.5, fuerza.social),
    para: (d.para ?? 0) * Math.min(2, pedido.tamano),
  };
}

export const tardaDe = (tipo: TipoAccion): number => ACCION[tipo].tarda ?? config.programa.tarda;

/** Lo que acaba mejorando un servicio con ese dinero de más al año. */
function porElDinero(
  { presupuesto, economia }: PaisConDatos,
  m: Ministerio,
  alAnio: number,
  tipo: TipoAccion,
): number {
  const { servicios, ministerios } = presupuesto;
  if (!servicios || alAnio === 0) return 0;
  const partida = ACCION[tipo].partida ?? 'programas';
  const con = {
    ...presupuesto,
    ministerios: {
      ...ministerios,
      [m]: { ...ministerios[m], [partida]: ministerios[m][partida] + alAnio },
    },
  };
  return (
    calidadObjetivo(servicios, con, economia, m) -
    calidadObjetivo(servicios, presupuesto, economia, m)
  );
}

/** El gasto de un ministerio cambia (también en el presupuesto que ya esté preparado para el año). */
function cambiarGasto(partida: Partida, pais: string, tipo: TipoAccion, alAnio: number): void {
  const { ministerio: m, partida: p = 'programas' } = ACCION[tipo];
  const cambiar = (gasto: Record<string, number> | undefined): void => {
    if (gasto?.[p] !== undefined) gasto[p] = Math.max(0, gasto[p] + alAnio);
  };
  cambiar(partida.paises[pais]!.presupuesto!.ministerios[m]);
  if (pais === partida.jugador.paisId) cambiar(partida.presupuestoDecidido?.ministerios?.[m]);
}

/** Aplica de una vez lo que cambia algo: popularidad, precios, confianza, paro, ingresos y servicio. */
function aplicar(
  estado: PaisConDatos,
  de: string,
  e: EfectosAccion,
  { popularidad = true, servicio = true } = {},
): void {
  const { economia, presupuesto } = estado;
  if (popularidad && e.popularidad) cambiarPopularidad(estado, de, e.popularidad);
  if (e.confianza) cambiarConfianza(economia, e.confianza);
  if (e.precios) economia.preciosPendientes = (economia.preciosPendientes ?? 0) + e.precios;
  if (e.ingresos) estado.tesoreria += e.ingresos * pibNominal(economia);
  if (!servicio || !presupuesto.servicios) return;
  const { calidad } = presupuesto.servicios;
  for (const [m, puntos] of Object.entries(e.otros ?? {})) {
    calidad[m as Ministerio] = entre(calidad[m as Ministerio] + puntos, 3, 98);
  }
}

/** Suma a la producción (o le quita) algo a lo largo de unos meses. */
function producir(estado: PaisConDatos, de: string, produccion: number, meses: number): void {
  if (!produccion) return;
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    { de, meses, productividad: produccion / meses, capital: 0, popularidad: 0 },
  ];
}

/** Se apunta lo que ha gustado una acción: la siguiente gustará algo menos. */
function gustar(accion: Accion, { popularidad = 0 }: EfectosAccion): void {
  if (popularidad > 0) accion.gustado = (accion.gustado ?? 0) + popularidad;
}

const nuevoId = (partida: Partida): string =>
  `h${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`;

/** Anota una orden o un final. (De los demás países, solo lo que se nota desde fuera.) */
function anotarAccion(
  partida: Partida,
  pais: string,
  tipo: 'accionOrdenada' | 'accionTerminada' | 'accionRetirada',
  accion: Accion,
  fecha: string,
  datos: { popularidad?: number; coste?: number; produccion?: number; intensidad?: number },
): Acontecimiento {
  const hecho = anotarDecision(partida, pais, tipo, {
    fecha,
    popularidad: datos.popularidad ?? 0,
    coste: datos.coste ?? 0,
    intensidad: datos.intensidad ?? 1,
  });
  hecho.accion = accion.tipo;
  if (accion.lugar) hecho.sitio = accion.lugar.nombre;
  if (datos.produccion) hecho.pib = datos.produccion;
  return hecho;
}

/** Ordena una acción: se paga (o empieza a pagarse) y se pone en marcha. Null si no se puede. */
export function ordenarAccion(
  partida: Partida,
  pais: string,
  sinAjustar: PedidoAccion,
): Accion | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !(sinAjustar.accion in ACCION)) return null;
  const p = preverAccion(partida, pais, sinAjustar)!;
  if (p.impedimento) return null;
  const { pedido, motivo } = p;
  const { accion: tipo } = pedido;
  const { fecha } = partida;
  const d = ACCION[tipo];
  const accion: Accion = {
    id: '',
    tipo,
    fecha,
    tamano: pedido.tamano,
    ...(p.acaba ? { hasta: p.acaba } : {}),
    ...(p.seSabe ? { resuelve: p.seSabe } : {}),
    ...(pedido.lugar ? { lugar: pedido.lugar } : {}),
    ...(motivo ? { hecho: motivo.id } : {}),
    fuerza: fuerzaDe(estado.acciones, pedido, fecha),
    gastado: p.coste,
    alAnio: p.alAnio,
    ...(p.para ? { para: p.para } : {}),
  };
  estado.tesoreria -= p.coste;
  if (p.alAnio) cambiarGasto(partida, pais, tipo, p.alAnio);
  const suyo = pais === partida.jugador.paisId;
  if (suyo || d.clase === 'intervencion') {
    const { popularidad = 0 } = p.alOrdenar;
    const datos = { popularidad, coste: p.coste || p.alAnio, intensidad: suyo ? 2 : 1 };
    accion.id = anotarAccion(partida, pais, 'accionOrdenada', accion, fecha, datos).id;
    aplicar(estado, accion.id, p.alOrdenar, { popularidad: false });
  } else {
    accion.id = nuevoId(partida);
    aplicar(estado, accion.id, p.alOrdenar);
  }
  gustar(accion, p.alOrdenar);
  if (p.para) golpear(estado.economia, { capital: 0, productividad: -p.para, trabajo: 0 });
  if (p.desgasta?.produccion) {
    const { tope } = config.intervencion;
    producir(estado, accion.id, (p.desgasta.produccion * tope) / 12, tope);
  }
  estado.acciones = [...(estado.acciones ?? []), accion];
  recalcular(estado, fecha);
  return accion;
}

/** Se sabe cómo ha salido una acción: cambia lo que tiene que cambiar. */
function resolver(partida: Partida, pais: string, accion: Accion, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais] as PaisConDatos;
  const d = ACCION[accion.tipo];
  const { bien, mal, azar: suerte } = decisiones.nota;
  const { tamano, tipo, lugar } = accion;
  const dura = enDias(tipo) ? mesesODias(accion) : 0;
  const nota =
    notaDe(estado, { accion: tipo, tamano, dura, ...(lugar ? { lugar } : {}) }, accion.fecha) +
    suerte * azar.normal();
  const r: ResultadoLey = nota >= bien ? 'bien' : nota < mal ? 'mal' : 'regular';
  accion.resultado = r;
  delete accion.resuelve;
  const e = conFuerza(efectosSegun(tipo, r), accion.fuerza);
  const programa = d.clase === 'programa';
  const hecho = anotarAccion(partida, pais, 'accionTerminada', accion, fecha, {
    popularidad: e.popularidad ?? 0,
    produccion: e.produccion ?? 0,
    intensidad: r === 'mal' ? 2 : 1,
  });
  hecho.resultado = r;
  gustar(accion, e);
  aplicar(estado, hecho.id, e, { popularidad: false, servicio: !programa });
  const { servicios } = estado.presupuesto;
  if (!programa && servicios && e.servicio) {
    servicios.calidad[d.ministerio] = entre(servicios.calidad[d.ministerio] + e.servicio, 3, 98);
  }
  if (!programa && e.paro) cambiarEmpleo(estado.economia, -e.paro);
  const meses = programa ? config.programa.produce : config.operacion.produce;
  producir(estado, accion.id, e.produccion ?? 0, meses);
  if (r === 'mal' && d.deriva && azar.probabilidad(config.mal.deriva)) {
    partida.previstos = [
      ...(partida.previstos ?? []),
      {
        tipo: d.deriva,
        pais,
        fecha: sumarDias(fecha, azar.entero(3, 20)),
        lugar: Math.round(azar.siguiente() * 1000) / 1000,
        intensidad: azar.entero(1, 3),
      },
    ].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  }
  if (accion.hecho && r !== 'mal') {
    aliviar(
      estado,
      accion.hecho,
      (d.mitiga ?? 0) * Math.min(1.5, accion.fuerza.social) * parteDe(r),
    );
  }
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}

/** Los días que dura una operación. */
const mesesODias = (accion: Accion): number =>
  Math.round((Date.parse(accion.hasta!) - Date.parse(accion.fecha)) / 86_400_000);

/** Se recupera ya una parte de lo que un suceso ha parado y de lo que ha enfadado. */
function aliviar(estado: PaisConDatos, hecho: string, parte: number): void {
  const p = entre(parte, 0, 0.9);
  let productividad = 0;
  let popularidad = 0;
  estado.enCurso = estado.enCurso?.map((e) => {
    if (e.de !== hecho) return e;
    if (e.productividad > 0) productividad += e.productividad * e.meses * p;
    if (e.popularidad > 0) popularidad += e.popularidad * e.meses * p;
    return {
      ...e,
      productividad: e.productividad > 0 ? e.productividad * (1 - p) : e.productividad,
      popularidad: e.popularidad > 0 ? e.popularidad * (1 - p) : e.popularidad,
    };
  });
  golpear(estado.economia, { capital: 0, productividad, trabajo: 0 });
  estado.popularidad = entre(estado.popularidad + popularidad, 0, 100);
}

/** Acaba una acción, a su hora o antes: deja de costar y de hacer lo que hacía. */
function terminar(
  partida: Partida,
  pais: string,
  accion: Accion,
  fecha: string,
  antes: boolean,
): void {
  const estado = partida.paises[pais] as PaisConDatos;
  accion.termina = fecha;
  if (accion.para) {
    const vuelve = accion.para / (1 - accion.para);
    golpear(estado.economia, { capital: 0, productividad: vuelve, trabajo: 0 });
  }
  if (enDias(accion.tipo)) return;
  cambiarGasto(partida, pais, accion.tipo, -accion.alAnio);
  const { clase, desgasta } = ACCION[accion.tipo];
  // Lo que le quedaba por dar (o por quitar) a la economía ya no llega; de lo quitado vuelve una parte.
  estado.enCurso = estado.enCurso?.filter((e) => e.de !== accion.id || e.productividad === 0);
  if (clase === 'intervencion' && desgasta?.produccion) {
    const perdido = conFuerza(desgasta, accion.fuerza).produccion! * desgaste(accion, fecha);
    const { vuelve, mesesVuelta } = config.intervencion;
    producir(estado, accion.id, -perdido * vuelve, mesesVuelta);
  }
  if (antes) accion.retirada = true;
  const e = alRetirar(accion.tipo, accion.fuerza);
  // (Un programa que acaba en su fecha no enfada tanto como uno que se cancela.)
  if (!antes && clase === 'programa') e.popularidad = (e.popularidad ?? 0) / 3;
  const suyo = pais === partida.jugador.paisId;
  if (suyo || clase === 'intervencion') {
    const { popularidad = 0 } = e;
    const hecho = anotarAccion(partida, pais, 'accionRetirada', accion, fecha, {
      popularidad,
    });
    aplicar(estado, hecho.id, e, { popularidad: false });
    if (suyo && !antes) avisar(partida, hecho, false);
  } else aplicar(estado, accion.id, e);
}

/** Retira un programa o una intervención. Dice si se ha podido. */
export function retirarAccion(partida: Partida, pais: string, id: string): boolean {
  const estado = partida.paises[pais];
  const accion = estado?.acciones?.find((a) => a.id === id);
  if (!conDatos(estado) || !accion || !enMarcha(accion) || enDias(accion.tipo)) return false;
  terminar(partida, pais, accion, partida.fecha, true);
  recalcular(estado, partida.fecha);
  return true;
}

/** Lo que cambia al ampliar o reducir un programa. */
export function preverCambio(
  accion: Accion,
  tamano: number,
): { tamano: number; alAnio: number; popularidad: number } {
  const { minimo, maximo } = config.tamano;
  const nuevo = entre(tamano, minimo, maximo);
  const parte = (nuevo / accion.tamano) ** config.tamano.efecto;
  const p = conFuerza(ACCION[accion.tipo].da, accion.fuerza).popularidad ?? 0;
  return {
    tamano: nuevo,
    alAnio: accion.alAnio * (nuevo / accion.tamano) ** config.tamano.coste,
    popularidad:
      p * (parte - 1) * (parte < 1 ? config.programa.alQuitar : config.programa.alAnunciar),
  };
}

/** Amplía o reduce un programa en marcha. Dice si se ha podido. */
export function cambiarAccion(partida: Partida, pais: string, id: string, tamano: number): boolean {
  const estado = partida.paises[pais];
  const accion = estado?.acciones?.find((a) => a.id === id);
  if (!conDatos(estado) || !accion || !enMarcha(accion) || !Number.isFinite(tamano)) return false;
  if (ACCION[accion.tipo].clase !== 'programa') return false;
  const p = preverCambio(accion, tamano);
  const sube = p.alAnio - accion.alAnio;
  if (Math.abs(p.tamano - accion.tamano) < 0.01 || sube > dineroDisponible(estado)) return false;
  const parte = (p.tamano / accion.tamano) ** config.tamano.efecto;
  accion.fuerza = {
    social: accion.fuerza.social * parte,
    economia: accion.fuerza.economia * parte,
    gusta: accion.fuerza.gusta,
  };
  accion.tamano = p.tamano;
  accion.alAnio = p.alAnio;
  cambiarGasto(partida, pais, accion.tipo, sube);
  cambiarPopularidad(estado, accion.id, p.popularidad);
  estado.enCurso = estado.enCurso?.map((e) =>
    e.de === accion.id && e.productividad !== 0
      ? { ...e, productividad: e.productividad * parte }
      : e,
  );
  recalcular(estado, partida.fecha);
  return true;
}

/** Lo que ordena el jugador. Dice si se ha podido. */
export function decidirAccion(partida: Partida, orden: OrdenAccion): boolean {
  const pais = partida.jugador.paisId;
  if (orden.tipo === 'ordenar') return ordenarAccion(partida, pais, orden.pedido) !== null;
  if (orden.tipo === 'retirar') return retirarAccion(partida, pais, orden.id);
  return cambiarAccion(partida, pais, orden.id, orden.tamano);
}

/** Un mes de las acciones en marcha: lo que cuestan, el paro que cambian y lo que desgastan. */
function mesDe(estado: PaisConDatos, fecha: string): void {
  const { economia } = estado;
  for (const accion of estado.acciones ?? []) {
    if (!enMarcha(accion)) continue;
    accion.gastado += accion.alAnio / 12;
    const d = ACCION[accion.tipo];
    if (d.clase === 'programa' && accion.resultado) {
      const { paro } = conFuerza(efectosSegun(accion.tipo, accion.resultado), accion.fuerza);
      const pasados = mesesEntre(sumarMeses(accion.fecha, tardaDe(accion.tipo)), fecha);
      const { produce } = config.programa;
      if (paro && pasados < produce) cambiarEmpleo(economia, -paro / produce);
    }
    if (
      d.clase === 'intervencion' &&
      d.desgasta &&
      desgaste(accion, fecha) < config.intervencion.tope / 12
    ) {
      const e = conFuerza(d.desgasta, accion.fuerza);
      if (e.paro) cambiarEmpleo(economia, -e.paro / 12);
      if (e.confianza) cambiarConfianza(economia, e.confianza / 12);
      if (e.popularidad)
        estado.popularidad = entre(estado.popularidad + e.popularidad / 12, 0, 100);
    }
    if (d.clase === 'intervencion' && d.da.ingresos) {
      estado.tesoreria += (conFuerza(d.da, accion.fuerza).ingresos! * pibNominal(economia)) / 12;
    }
  }
}

/** Sistema de las acciones: cada día se ve cómo salen y acaban las que toca; cada mes, cuentan. */
export const sistemaAcciones: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'diario' && ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!estado.acciones?.length || !conDatos(estado)) continue;
      if (ritmo === 'mensual') {
        mesDe(estado, fecha);
        // (Se recuerda lo de los últimos años.)
        const desde = sumarMeses(fecha, -config.recuerda);
        estado.acciones = estado.acciones.filter((a) => (a.termina ?? fecha) >= desde);
        recalcular(estado, fecha);
        continue;
      }
      let cambia = false;
      for (const accion of estado.acciones) {
        if (!enMarcha(accion)) continue;
        if (accion.resuelve && accion.resuelve <= fecha) {
          resolver(partida, pais, accion, fecha, azar);
          cambia = true;
        }
        if (accion.hasta && accion.hasta <= fecha) {
          terminar(partida, pais, accion, fecha, false);
          cambia = true;
        }
      }
      if (cambia) recalcular(estado, fecha);
    }
  }
};
