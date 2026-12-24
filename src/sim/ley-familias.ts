/**
 * Las medidas de población como ley (tarea f35-t3): qué gusta y a quién molesta, cómo se vota, qué se prevé
 * (a dos años y, para los nacimientos, a 2030 y 2050) y qué hacen los países de la IA.
 *
 * - Las ayudas, el permiso y las guarderías gustan; quitarlos molesta más de lo que gustó darlos. A las
 *   empresas no les gusta un permiso más largo. La planificación familiar tiene oposición donde se tienen
 *   muchos hijos, y pagar a quien vuelve molesta si hay mucho paro.
 * - El Parlamento mira también las cuentas: lo que cuesta mucho, con déficit, tiene menos votos.
 *
 * El registro de la ley y el día en que se vota están en medidas.ts. Motor puro; parámetros en
 * src/sim/config/familias.json.
 */
import { conDatos, servicioDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/familias.json';
import { anotarDecision } from './decisiones-ia';
import { proyectar, type Demografia } from './demografia';
import { cambiarConfianza, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  cambioDeFamilias,
  costeDeFamilias,
  losQueVuelven,
  medidasDe,
  rentaPorHabitante,
  type CambioFamilias,
  type Familias,
  type PoliticaFamilias,
} from './familias';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { entornoDe } from './poblacion';
import { totalGastos, totalIngresos } from './presupuesto';
import type { MesPrevisto } from './prevision';
import { MESES_POBLACION, preverPoblacion } from './prevision-poblacion';

const { ley: W, ia: Q } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;
export type EstadoConFamilias = PaisConDatos & { familias: Familias; demografia: Demografia };
export const conFamilias = (estado: EstadoPais | undefined): estado is EstadoConFamilias =>
  conDatos(estado) && !!estado.familias && !!estado.demografia;

/** El país como quedaría con otra política (sin tocar el de la partida). */
const conPolitica = (estado: EstadoConFamilias, cambio: CambioFamilias): EstadoConFamilias => {
  const politica = { ...estado.familias.politica, ...cambio };
  const vuelven = losQueVuelven(estado, politica.retorno);
  return { ...estado, familias: { ...estado.familias, politica, vuelven } };
};

/** Lo que costará de más al año un cambio cuando esté todo abierto (dólares; negativo, si se ahorra). */
export const costeDelCambio = (estado: EstadoConFamilias, cambio: CambioFamilias): number =>
  costeDeFamilias(conPolitica(estado, cambio), true) -
  costeDeFamilias(conPolitica(estado, {}), true);

// ── Qué gusta ──

/** Los puntos de popularidad que da o quita una ley al aprobarse. */
export function gustoDeFamilias(estado: EstadoConFamilias, c: CambioFamilias): number {
  const { familias, economia, demografia } = estado;
  const { politica } = familias;
  const renta = Math.max(1, rentaPorHabitante(estado));
  const G = W.gusto;
  const sube = (clave: keyof PoliticaFamilias): number =>
    (c[clave] ?? politica[clave]) - politica[clave];
  const conSuPeso = (n: number): number => (n < 0 ? G.quitar * n : n);
  const suma =
    conSuPeso((G.ayuda * 12 * sube('ayuda')) / renta) +
    conSuPeso(G.permiso * sube('permiso')) +
    conSuPeso(100 * G.guarderias * sube('guarderias')) +
    // (Ampliarla molesta a una parte, y más donde se tienen más hijos; quitarla, a las mujeres.)
    100 *
      G.planificacion *
      Math.abs(sube('planificacion')) *
      entre(demografia.tendencia / 5, 0.4, 1.2) +
    (sube('retorno') / renta) * (G.retorno - G.retornoPorParo * Math.max(0, economia.paro - 0.08));
  return redondo(entre(suma, G.limites[0]!, G.limites[1]!));
}

/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoFamilias(
  estado: EstadoPais,
  cambio: CambioFamilias,
  campana = 0,
): PrevisionVoto | null {
  if (!conFamilias(estado)) return null;
  const gusto = gustoDeFamilias(estado, cambio);
  const { base, porPopularidad, porCoste, porDeficit } = W.voto;
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const parte = costeDelCambio(estado, cambio) / ingresos;
  // (Ahorrar también da algún voto, si faltan ingresos.)
  const cuentas = parte > 0 ? -porCoste * parte * (1 + porDeficit * deficit) : -parte * deficit;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: base + porPopularidad * gusto },
      { factor: 'coste', valor: cuentas },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    gusto,
  );
}

/** ¿Hasta cuándo no se puede cambiar otra vez? Null si ya se puede. */
export function familiasDesde(
  { familias }: Pick<EstadoPais, 'familias'>,
  fecha: string,
): string | null {
  const desde = familias?.desde ? sumarMeses(familias.desde, W.meses) : null;
  return desde && desde > fecha ? desde : null;
}

/** La ley vale desde hoy: las plazas y los centros se abrirán en los meses siguientes. */
function aplicar(estado: EstadoConFamilias, cambio: CambioFamilias, fecha: string): void {
  const { familias } = estado;
  if (cambio.permiso !== undefined) {
    const semanas = cambio.permiso - familias.politica.permiso;
    const { porSemana, maxima } = W.empresas;
    const puntos = entre(-porSemana * semanas, -maxima, maxima);
    cambiarConfianza(estado.economia, puntos > 0 ? puntos / 2 : puntos);
  }
  familias.politica = { ...familias.politica, ...cambio };
  familias.desde = fecha;
}

/** Se vota la ley (o se aprueba por decreto, donde no se vota) y queda anotada en el historial. */
export function votarFamilias(
  partida: Partida,
  pais: string,
  pide: CambioFamilias,
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conFamilias(estado)) return null;
  const cambio = cambioDeFamilias(estado, pide);
  if (!cambio) return null;
  const { camara, familias } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota ? preverVotoFamilias(estado, cambio, campana) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoDeFamilias(estado, cambio);
  const coste = costeDelCambio(estado, cambio);
  const antes = { ...familias.politica };
  if (votos.aprobada) aplicar(estado, cambio, fecha);
  const tipo = !votos.aprobada
    ? 'familiasRechazada'
    : coste >= 0
      ? 'familiasAprobada'
      : 'familiasRecortada';
  return anotarDecision(partida, pais, tipo, {
    fecha,
    intensidad: 2,
    popularidad: votos.aprobada ? gusto : (prevision?.siSePierde ?? 0),
    votacion: {
      escanos: camara?.escanos ?? 0,
      ...votos,
      ...(seVota ? {} : { decreto: true }),
      cambios: [],
      dinero: 0,
      ley: 'familias',
    },
    familias: { cambio, antes, coste },
  });
}

// ── Qué se prevé ──

/** Cómo estaría el país dentro de dos años. */
export interface PrevisionFamilias {
  mes: MesPrevisto;
  /** Lo que se paga de más por las medidas (dólares al año). */
  gasto: number;
  activos: number;
  nacimientos: number;
  /** Los que vuelven al año. */
  vuelven: number;
  popularidad: number;
}

/** Lo que pasaría con una ley (o sin cambiar nada) en dos años, con las mismas reglas que la partida. */
export function preverFamilias(
  partida: Partida,
  pais: string,
  pide: CambioFamilias | null,
  meses = MESES_POBLACION,
): PrevisionFamilias | null {
  const estado = partida.paises[pais];
  if (!conFamilias(estado)) return null;
  const cambio = pide && cambioDeFamilias(estado, pide);
  const { copia, mes } = preverPoblacion(
    partida,
    pais,
    estado,
    cambio && ((suyo) => aplicar(suyo, cambio, partida.fecha)),
    meses,
  );
  return {
    mes,
    gasto: copia.presupuesto.transversales.familias ?? 0,
    activos: copia.presupuesto.activos,
    nacimientos: copia.demografia.alAnio.nacimientos,
    vuelven: copia.familias.vuelven,
    popularidad: cambio ? gustoDeFamilias(estado, cambio) : 0,
  };
}

/** Cómo será la población dentro de unos años con una ley (o sin ella), y lo que costará entonces. */
export function proyectarFamilias(
  estado: EstadoConFamilias,
  cambio: CambioFamilias | null,
  anios: number,
): { d: Demografia; coste: number } {
  const con = conPolitica(estado, cambio ?? {});
  const { alAnio } = estado.demografia;
  const masVuelven = con.familias.vuelven - estado.familias.vuelven;
  const d = proyectar(
    { ...estado.demografia, alAnio: { ...alAnio, llegadas: alAnio.llegadas + masVuelven } },
    anios,
    { ...entornoDe(estado), medidas: medidasDe(con, true) },
  );
  return { d, coste: costeDeFamilias(con, true, d) };
}

// ── Qué hace la IA ──

/** Lo que cambiaría un Gobierno de la IA hoy; null si no ve motivo. */
export function loQueHariaLaIa(estado: EstadoConFamilias): CambioFamilias | null {
  const { economia, presupuesto, demografia, familias } = estado;
  const { politica, base } = familias;
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pibNominal(economia);
  if (saldo < Q.cuentasMalas) {
    const cambio: CambioFamilias = {};
    if (politica.ayuda > 0) cambio.ayuda = Math.round(politica.ayuda * Q.recorta);
    if (politica.retorno > 0) cambio.retorno = 0;
    return Object.keys(cambio).length > 0 ? cambio : null;
  }
  if (demografia.tendencia > Q.muchos) {
    return { planificacion: Math.round(100 * (politica.planificacion + Q.planificacion)) / 100 };
  }
  // (Con pocos nacimientos y dinero, hasta el doble de lo que había.)
  const { guarderias } = politica;
  if (saldo > Q.cuentasSanas && demografia.hijos < Q.pocos && guarderias < base.guarderias + 0.2) {
    const renta = rentaPorHabitante(estado);
    return {
      ayuda: Math.round(politica.ayuda + (Q.ayuda * renta) / 12),
      permiso: politica.permiso + Q.permiso,
      guarderias: Math.round(100 * (guarderias + Q.guarderias)) / 100,
    };
  }
  return null;
}

/** Un mes de las medidas de población de un país de la IA. */
export function familiasComoIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conFamilias(estado) || !azar.probabilidad(1 / Q.cadaMeses)) return;
  const { desde, politica } = estado.familias;
  if (desde && sumarMeses(desde, Q.espera) > fecha) return;
  let cambio = loQueHariaLaIa(estado);
  // Una mala Presidencia no siempre acierta: quita lo que funcionaba.
  const mala = Math.max(0, 50 - servicioDe(estado, 'presidencia')) / 50;
  if (azar.probabilidad(Q.alReves * mala)) {
    cambio = {
      ayuda: Math.round(politica.ayuda * Q.recorta),
      guarderias: Math.round(100 * politica.guarderias * 0.85) / 100,
    };
  }
  if (cambio) votarFamilias(partida, pais, cambio, azar, { fecha });
}
