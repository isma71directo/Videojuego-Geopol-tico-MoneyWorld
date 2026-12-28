/**
 * El límite de gasto de la Unión Europea (Fase 62, tarea f62-t1): un miembro que gasta mucho más de lo que ingresa recibe un plazo.
 * Si al acabar cumple, sale de la lista; si no, puede haber multa y fondos retenidos, según lo que haya mejorado. Se puede pedir
 * más tiempo. Motor puro, sin interfaz; parámetros en config/limite-gasto.json.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/limite-gasto.json';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { conFondos } from './fondos-union';
import { pesoEnElMundo } from './imagen';
import { losQueMasPesan } from './miembros-organizaciones';
import { esMiembro } from './organizaciones';
import type { EstadoPais, Partida } from './partida';
import { saldo, totalIngresos } from './presupuesto';
import { relacionEntre } from './relaciones';
import { anotarDiplomacia, enLaImagen } from './visitas';

const { pide: P, multa: M, plazo: Z } = config;
export const LIMITE_GASTO = config.limite;
const PLAZOS_2010 = config.plazos2010 as Readonly<Record<string, string>>;

/** Cómo va un país con el límite. */
export interface ExpedienteGasto {
  /** Los meses seguidos por encima (sin plazo) o por debajo (con él). */
  encima?: number;
  debajo?: number;
  /** El plazo: desde cuándo, hasta cuándo y cuánto se gastaba de más al darlo (tanto por uno). */
  desde?: string;
  hasta?: string;
  de?: number;
  /** Cuántas veces se ha dado más tiempo, las multas, y el plazo para el que ya han dicho que no. */
  veces?: number;
  multas?: number;
  niega?: string;
}
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Cuánto más de lo que ingresa gasta un país (tanto por uno; negativo, si le sobra). */
export const excesoDe = ({ presupuesto }: Pick<EstadoPais, 'presupuesto'>): number =>
  presupuesto ? -saldo(presupuesto) / Math.max(1, totalIngresos(presupuesto)) : 0;
/** Lo que ha mejorado desde que tiene el plazo (0, nada; 1, ya cumple). */
export const mejoraDe = (exceso: number, de = 0): number =>
  exceso <= config.limite ? 1 : entre((de - exceso) / Math.max(0.01, de - config.limite), 0, 1);
/** Lo que tendría que gastar de menos (o ingresar de más) para cumplir (dólares al año). */
export const loQueSobra = ({ presupuesto }: Pick<EstadoPais, 'presupuesto'>): number =>
  presupuesto ? Math.max(0, -saldo(presupuesto) - config.limite * totalIngresos(presupuesto)) : 0;

export type NoMasTiempo = 'sinPlazo' | 'pronto' | 'negado' | 'cumple';
export interface PrevisionTiempo {
  no: NoMasTiempo | null;
  probabilidad: number;
  /** El plazo nuevo, y desde cuándo se puede pedir. */
  hasta: string;
  abre: string;
}
export function preverMasTiempo(partida: Partida, pais: string): PrevisionTiempo | null {
  const estado = partida.paises[pais];
  if (!conFondos(estado) || !estado.fondos.gasto?.hasta) return null;
  const { hasta, de, veces = 0, niega } = estado.fondos.gasto;
  const exceso = excesoDe(estado);
  const grandes = losQueMasPesan(partida, 'ue', pais).slice(0, 8);
  const media =
    grandes.reduce((t, id) => t + relacionEntre(partida, pais, id), 0) /
    Math.max(1, grandes.length);
  const abre = sumarMeses(hasta, -P.antes);
  return {
    no:
      exceso <= config.limite
        ? 'cumple'
        : niega === hasta
          ? 'negado'
          : partida.fecha < abre
            ? 'pronto'
            : null,
    probabilidad: entre(
      P.base +
        P.mejora * mejoraDe(exceso, de) +
        P.paro * Math.max(0, 100 * estado.economia.paro - 10) +
        P.relacion * media +
        P.peso * pesoEnElMundo(partida, pais) +
        P.otra * veces,
      P.limites[0]!,
      P.limites[1]!,
    ),
    hasta: sumarMeses(hasta, P.meses),
    abre,
  };
}
/** Lo que se pagaría de multa (dólares) y lo que se retendría de los fondos (tanto por uno). */
export const preverMulta = (estado: EstadoPais): { dinero: number; retiene: number } => ({
  dinero: estado.economia ? M.parte * pibNominal(estado.economia) : 0,
  retiene: M.retiene,
});

/** Lo que cuenta la noticia. */
export interface HechoGasto {
  paso: 'abre' | 'cumple' | 'mas' | 'niega' | 'perdona' | 'multa';
  hasta?: string;
  /** Cuánto se gasta de más (tanto por uno) y la multa (dólares). */
  exceso?: number;
  dinero?: number;
}
const anotar = (
  partida: Partida,
  pais: string,
  gasto: HechoGasto,
  popularidad = 0,
  coste = 0,
): Acontecimiento =>
  anotarDiplomacia(
    partida,
    pais,
    'gastoUnion',
    { gasto },
    { intensidad: gasto.paso === 'multa' ? 3 : 2, popularidad, coste },
  );

export function pedirMasTiempo(partida: Partida, pais: string, azar: Azar): Acontecimiento | false {
  const estado = partida.paises[pais];
  const p = preverMasTiempo(partida, pais);
  if (!p || p.no || !conFondos(estado)) return false;
  const { gasto } = estado.fondos;
  if (azar.probabilidad(p.probabilidad)) {
    estado.fondos.gasto = { ...gasto, hasta: p.hasta, veces: (gasto!.veces ?? 0) + 1 };
    enLaImagen(partida, pais, P.imagen, 18, 'palabra');
    return anotar(partida, pais, { paso: 'mas', hasta: p.hasta });
  }
  estado.fondos.gasto = { ...gasto, niega: gasto!.hasta! };
  return anotar(partida, pais, { paso: 'niega', hasta: gasto!.hasta! });
}

/** Quien ya tenía un plazo en 2010, desde el primer día (también en una partida anterior). */
export function ponerPlazos(partida: Partida): void {
  for (const [id, estado] of Object.entries(partida.paises))
    if (conFondos(estado) && !estado.fondos.gasto && esMiembro(partida, 'ue', id))
      estado.fondos.gasto = primerPlazo(partida, id, excesoDe(estado));
}
function primerPlazo(partida: Partida, pais: string, exceso: number): ExpedienteGasto {
  const plazo = partida.organizaciones?.ue?.entran?.[pais] ? undefined : PLAZOS_2010[pais];
  return plazo && plazo > partida.fecha && exceso > config.limite
    ? { desde: partida.fecha, hasta: plazo, de: exceso }
    : {};
}

/** Un mes: se mira cómo va cada miembro. */
export function mesDelLimite(partida: Partida, azar: Azar): void {
  ponerPlazos(partida);
  const { fecha } = partida;
  const yo = partida.jugador.paisId;
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!conFondos(estado) || !esMiembro(partida, 'ue', id)) continue;
    const { fondos } = estado;
    const exceso = excesoDe(estado);
    const contar = (hecho: HechoGasto, popularidad = 0, coste = 0): void => {
      // (De los demás solo se cuentan las multas.)
      if (id !== yo && hecho.paso !== 'multa') return;
      const x = anotar(partida, id, hecho, popularidad, coste);
      if (id === yo) avisar(partida, x, hecho.paso === 'multa' || hecho.paso === 'abre');
    };
    fondos.gasto ??= {};
    const g = fondos.gasto;
    if (!g.hasta) {
      const encima = exceso > config.limite ? (g.encima ?? 0) + 1 : 0;
      if (encima < config.abre) {
        fondos.gasto = encima ? { ...g, encima } : { ...(g.multas ? { multas: g.multas } : {}) };
        continue;
      }
      const meses = Math.min(Z.maximo, Math.round(Z.base + Z.porPunto * (exceso - config.limite)));
      const hasta = sumarMeses(fecha, meses);
      fondos.gasto = {
        ...(g.multas ? { multas: g.multas } : {}),
        ...{ desde: fecha, hasta, de: exceso },
      };
      contar({ paso: 'abre', hasta, exceso });
      continue;
    }
    const debajo = exceso <= config.limite ? (g.debajo ?? 0) + 1 : 0;
    if (debajo >= config.cierra) {
      fondos.gasto = g.multas ? { multas: g.multas } : {};
      enLaImagen(partida, id, config.cumple.imagen, 24, 'palabra');
      contar({ paso: 'cumple' }, config.cumple.popularidad);
      continue;
    }
    fondos.gasto = { ...g, debajo };
    if (!debajo) delete fondos.gasto.debajo;
    if (id !== yo && !preverMasTiempo(partida, id)?.no && sumarMeses(fecha, 3) >= g.hasta)
      pedirMasTiempo(partida, id, azar);
    if ((fondos.gasto.hasta ?? g.hasta) > fecha || debajo) continue;
    if (mejoraDe(exceso, g.de) >= config.perdona.mejora) {
      const hasta = sumarMeses(fecha, config.perdona.meses);
      fondos.gasto = { ...fondos.gasto, hasta, veces: (g.veces ?? 0) + 1 };
      contar({ paso: 'perdona', hasta, exceso });
      continue;
    }
    const { dinero, retiene } = preverMulta(estado);
    const hasta = sumarMeses(fecha, M.plazo);
    estado.tesoreria -= dinero;
    fondos.gasto = { desde: fecha, hasta, de: exceso, multas: (g.multas ?? 0) + 1 };
    const suya = fondos.retiene;
    if (!suya || suya.parte < retiene)
      fondos.retiene = { parte: retiene, hasta: sumarMeses(fecha, M.meses) };
    enLaImagen(partida, id, M.imagen, 24, 'palabra');
    contar({ paso: 'multa', hasta, exceso, dinero }, M.popularidad, dinero);
  }
}
