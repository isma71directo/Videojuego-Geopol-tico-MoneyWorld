/**
 * Lo que se decide sobre las infraestructuras (Fase 42; opciones recomendadas, 25/12/2026): cuánto se
 * conserva cada tipo y qué se repara en cada región. Con lo que se prevé, los cierres de urgencia, lo que
 * hace la IA y el sistema que las hace envejecer cada mes. Las cuentas están en
 * src/sim/infraestructuras.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/infraestructuras.json';
import { anotarDecision, tutelado } from './decisiones-ia';
import { habitantes, proyectar, usuarios } from './demografia';
import { crecimientoPotencial, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  conInfraestructuras,
  costeDeConservar,
  costeDeReparar,
  costeDeLasInfraestructuras,
  impedimentoReparar,
  INFRA,
  mesDeInfraestructuras,
  notarLasInfraestructuras,
  porRegiones,
  puntosDeEdificios,
  resumenDe,
  SIN_CENTRALES,
  TIPOS_INFRA,
  zonasDe,
  notarEnLasRegiones,
  type ClaseObra,
  type InfraCompleta,
  type InfraRegional,
  type ObraInfra,
  type ResumenInfra,
  type TipoInfra,
} from './infraestructuras';
import type { Sistema } from './motor';
import {
  decidirObra,
  inaugurar,
  loQueConstruiria,
  mesDePeajes,
  problemasDelMes,
  type AccionObra,
} from './obras-publicas';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos, type Ministerio } from './presupuesto';
import transporte from './config/transporte.json';
import { elEnlaceQueFalta, mirarConexion, notarConexion } from './transporte';

const V = config.conserva;
const O = config.reparar;
const X = config.cierre;
const Q = config.ia;

export type Conservacion = Partial<Record<TipoInfra, number>>;
/** Lo que puede hacer el Gobierno con las infraestructuras. */
export type AccionInfra =
  | { tipo: 'conservar'; cambio: Conservacion }
  | { tipo: 'reparar'; que: TipoInfra; region: string }
  | AccionObra;

/** Lo que se cuenta de una decisión, o de lo que pasa con ellas. */
export interface HechoInfra {
  que?: TipoInfra;
  region?: string;
  /** En un enlace, la otra región; y si lo hace una empresa a cambio de peajes. */
  hasta?: string;
  paga?: 'empresa';
  /** Los edificios que se reparan o se cierran, y los meses de obras. */
  edificios?: number;
  meses?: number;
  /** El estado, de 0 a 100: antes y después. */
  antes?: number;
  ahora?: number;
  /** Lo que se conserva cada tipo que ha cambiado: antes y ahora (1, como en 2010). */
  conserva?: { que: TipoInfra; antes: number; ahora: number }[];
  /** En una obra: de qué clase, cuál es y las plazas que añade (o que se cierran). */
  clase?: ClaseObra;
  obra?: string;
  plazas?: number;
  /** Lo que se decide en un caso de corrupción. */
  decision?: 'seguir' | 'cambiar' | 'rescatar' | 'dejar';
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10;

export type EstadoInfra = EstadoPais & InfraCompleta;
const completo = (estado: EstadoPais | undefined): estado is EstadoInfra =>
  conInfraestructuras(estado);

/** Lo que de verdad cambia de la conservación, dentro de sus límites; null si nada. */
export function cambioDeConservacion(
  { infraestructuras: i }: Pick<InfraCompleta, 'infraestructuras'>,
  pide: Conservacion,
): Conservacion | null {
  const valido: Conservacion = {};
  for (const tipo of SIN_CENTRALES) {
    const n = pide[tipo];
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    const nuevo = decimas(Math.round(entre(n, V.min, V.max) / V.paso) * V.paso);
    if (Math.abs(nuevo - i.conserva[tipo]) >= V.paso / 2) valido[tipo] = nuevo;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}

/** Los puntos de popularidad de unas obras, al empezar y al terminar: más, cuanta más gente y peor estaban. */
export function gustoDeReparar(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): [number, number] {
  const suya = porRegiones(estado, tipo).find((r) => r.region === region);
  if (!suya) return [0, 0];
  const cuenta = entre((90 - suya.estado) / 60, 0.1, 1.3) * (0.25 + 0.75 * suya.gente ** 0.5);
  const [alEmpezar, alAcabar] = O.popularidad as [number, number];
  return [decimas(alEmpezar * cuenta), decimas(alAcabar * cuenta)];
}

/** Decide sobre las infraestructuras de un país; null si no se puede. */
export function decidirInfraestructuras(
  partida: Partida,
  pais: string,
  accion: AccionInfra,
  fecha = partida.fecha,
): Acontecimiento | true | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  const { infraestructuras: i } = estado;
  if (accion.tipo !== 'conservar' && accion.tipo !== 'reparar') {
    return decidirObra(partida, pais, accion, fecha);
  }
  if (accion.tipo === 'conservar') {
    const cambio = cambioDeConservacion(estado, accion.cambio);
    if (!cambio) return null;
    const antes = costeDeLasInfraestructuras(estado);
    const conserva = (Object.entries(cambio) as [TipoInfra, number][]).map(([que, ahora]) => ({
      que,
      antes: i.conserva[que],
      ahora,
    }));
    Object.assign(i.conserva, cambio);
    notarLasInfraestructuras(estado);
    return anotarDecision(partida, pais, 'conservacion', {
      fecha,
      coste: costeDeLasInfraestructuras(estado) - antes,
      infraestructuras: { conserva },
    });
  }
  const { que, region } = accion;
  if (!(que in INFRA) || impedimentoReparar(estado, que, region)) return null;
  const suya = porRegiones(estado, que).find((r) => r.region === region)!;
  const [popularidad] = gustoDeReparar(estado, que, region);
  const { coste, meses } = costeDeReparar(estado, que, region);
  i.contador = (i.contador ?? 0) + 1;
  i.obras.push({
    id: `o${i.contador}`,
    tipo: que,
    region,
    clase: 'reparar',
    desde: fecha,
    meses,
    quedan: meses,
    coste,
    gastado: 0,
    antes: Math.round(suya.estado),
  });
  notarLasInfraestructuras(estado);
  return anotarDecision(partida, pais, 'reparacion', {
    fecha,
    coste,
    popularidad,
    infraestructuras: {
      que,
      ...(region ? { region } : {}),
      edificios: suya.edificios,
      meses,
      antes: Math.round(suya.estado),
    },
  });
}

/** Terminan unas obras. */
function acabaLaObra(partida: Partida, pais: string, obra: ObraInfra, fecha: string): void {
  if (obra.clase !== 'reparar') return inaugurar(partida, pais, obra, fecha);
  const estado = partida.paises[pais] as EstadoInfra;
  const { antes, region, tipo: que } = obra;
  const suya = porRegiones(estado, que).find((r) => r.region === region);
  if (!suya) return;
  // (Lo que gusta depende de cómo estaban.)
  const cuenta = entre((90 - antes) / 60, 0.1, 1.3) * (0.25 + 0.75 * suya.gente ** 0.5);
  const hecho = anotarDecision(partida, pais, 'reparacionAcaba', {
    fecha,
    coste: obra.gastado,
    popularidad: decimas(O.popularidad[1]! * cuenta),
    infraestructuras: {
      que,
      ...(region ? { region } : {}),
      edificios: suya.edificios,
      antes,
      ahora: Math.round(suya.estado),
    },
  });
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}

/** Las que han caído tanto que pueden cerrar de urgencia, y la probabilidad de que cierren este mes. */
export function enPeligro(
  estado: InfraCompleta,
): (InfraRegional & { que: TipoInfra; p: number })[] {
  const { base, obras } = estado.infraestructuras;
  // (Las centrales las conservan sus dueños.)
  return SIN_CENTRALES.flatMap((que) =>
    porRegiones(estado, que)
      .filter(
        ({ estado: como, region, cap }) =>
          cap > 0 &&
          como < X.desde &&
          como < base[que].estado - X.menos &&
          !obras.some((o) => o.tipo === que && o.region === region),
      )
      .map((r) => ({ ...r, que, p: X.alMes * (1 - r.estado / X.desde) })),
  );
}

/** En el país del jugador: si se han dejado caer, a veces hay que cerrar algunas de un día para otro. */
function cierreDeUrgencia(partida: Partida, estado: EstadoInfra, fecha: string, azar: Azar): void {
  const { infraestructuras: i } = estado;
  if (i.cierre && fecha < sumarMeses(i.cierre, X.meses)) return;
  const peligro = enPeligro(estado).sort((a, b) => b.p - a.p);
  const cae = peligro.find(({ p }) => azar.probabilidad(p));
  if (!cae) return;
  const { que, region } = cae;
  const { cap } = i.redes[que];
  const k = zonasDe(estado).indexOf(region);
  cap[k] = Math.round(cap[k]! * (1 - X.pierde));
  i.cierre = fecha;
  const [min, max] = X.popularidad as [number, number];
  const hecho = anotarDecision(partida, partida.jugador.paisId, 'cierreEdificios', {
    fecha,
    popularidad: -decimas(min + (max - min) * cae.gente ** 0.5),
    infraestructuras: {
      que,
      ...(region ? { region } : {}),
      edificios: Math.max(1, Math.round(cae.edificios * X.pierde)),
      ahora: Math.round(cae.estado),
    },
  });
  avisar(partida, hecho, false);
}

/** Sistema del motor: cada mes, las infraestructuras de cada país. Va después de las regiones. */
export const sistemaInfraestructuras: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!completo(estado)) continue;
      const esDelJugador = id === partida.jugador.paisId;
      const aFondo = esDelJugador || Number(fecha.slice(5, 7)) % 3 === 1;
      for (const obra of mesDeInfraestructuras(estado, aFondo)) {
        acabaLaObra(partida, id, obra, fecha);
      }
      if (estado.infraestructuras.obras.length > 0) {
        problemasDelMes(partida, id, estado, fecha, azar);
      }
      if (estado.infraestructuras.concesiones) mesDePeajes(partida, id, estado, fecha, azar);
      if (esDelJugador || fecha.slice(5, 7) === '01') mirarConexion(estado);
      notarConexion(estado);
      notarEnLasRegiones(estado, aFondo);
      if (esDelJugador) cierreDeUrgencia(partida, estado, fecha, azar);
      else if (fecha.slice(5, 7) === '01') comoIa(partida, id, estado, fecha, azar);
    }
  }
};

// ── Lo que se prevé ──

export interface PrevisionInfra {
  tipos: Record<TipoInfra, ResumenInfra & { coste: number }>;
  /** Los puntos que suman o quitan a la calidad de cada ministerio. */
  servicio: (ministerio: Ministerio) => number;
}
/**
 * Cómo estarán dentro de cada uno de esos años si se cambia la conservación o se reparan unas, y todo lo
 * demás sigue igual. Usa las mismas cuentas que la partida.
 */
export function preverInfraestructuras(
  estado: InfraCompleta,
  { conserva, repara }: { conserva?: Conservacion; repara?: { que: TipoInfra; region: string }[] },
  anios: readonly number[],
): PrevisionInfra[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    territorio: estado.territorio,
    mercado: estado.mercado,
    educacion: estado.educacion,
    infraestructuras: estado.infraestructuras,
  }) as unknown as InfraCompleta;
  const { infraestructuras: i, presupuesto } = copia;
  Object.assign(i.conserva, conserva);
  for (const { que, region } of repara ?? []) {
    if (impedimentoReparar(copia, que, region)) continue;
    const { coste, meses } = costeDeReparar(copia, que, region);
    i.obras.push({
      id: `${que}${region}`,
      tipo: que,
      region,
      clase: 'reparar',
      desde: '',
      meses,
      quedan: meses,
      coste,
      gastado: 0,
      antes: 0,
    });
  }
  const salida: PrevisionInfra[] = [];
  const mirar = (): void => {
    const foto = structuredClone(copia);
    salida.push({
      tipos: Object.fromEntries(
        TIPOS_INFRA.map((tipo) => [
          tipo,
          { ...resumenDe(foto, tipo), coste: costeDeConservar(foto, tipo) },
        ]),
      ) as PrevisionInfra['tipos'],
      servicio: (ministerio) => puntosDeEdificios(foto, ministerio),
    });
  };
  for (let anio = 1; anio <= Math.max(...anios); anio++) {
    for (let mes = 0; mes < 12; mes++) mesDeInfraestructuras(copia);
    copia.demografia = proyectar(copia.demografia, 1, {});
    // (Con el mismo dinero para más gente, se cuidan menos.)
    if (presupuesto.usuarios) {
      for (const u of ['sanidad', 'educacion'] as const) {
        presupuesto.usuarios[u] = usuarios(copia.demografia, u);
      }
    }
    if (anios.includes(anio)) mirar();
  }
  return salida;
}

// ── Qué hace la IA ──

/** Lo que haría hoy un Gobierno de la IA; null si no ve motivo. */
export function loQueHariaConLasInfraestructuras(estado: EstadoInfra): AccionInfra | null {
  const { infraestructuras: i, mercado } = estado;
  const saldo = saldoDe(estado);
  if (saldo < Q.cuentasMuyMalas || tutelado(mercado)) {
    const cambio = Object.fromEntries(
      SIN_CENTRALES.filter((tipo) => i.conserva[tipo] > Q.minimo).map((tipo) => [
        tipo,
        Math.max(Q.minimo, i.conserva[tipo] - Q.recorte),
      ]),
    );
    return Object.keys(cambio).length > 0 ? { tipo: 'conservar', cambio } : null;
  }
  if (saldo < Q.cuentasSanas) return null;
  // Con dinero, primero lo que está peor.
  const peor = SIN_CENTRALES.flatMap((que) => porRegiones(estado, que).map((r) => ({ ...r, que })))
    .filter((r) => r.estado < Q.ruina && !impedimentoReparar(estado, r.que, r.region))
    .sort((a, b) => a.estado - b.estado)[0];
  if (peor) return { tipo: 'reparar', que: peor.que, region: peor.region };
  // Después, plazas donde no caben.
  const nueva = loQueConstruiria(estado, SIN_CENTRALES);
  if (nueva) return nueva;
  const cambio = Object.fromEntries(
    SIN_CENTRALES.filter((tipo) => i.conserva[tipo] < Q.maximo).map((tipo) => [
      tipo,
      Math.min(Q.maximo, i.conserva[tipo] + Q.recorte / 2),
    ]),
  );
  return Object.keys(cambio).length > 0 ? { tipo: 'conservar', cambio } : null;
}
/** El saldo de las cuentas, frente a lo que produce el país. */
const saldoDe = ({ presupuesto, economia }: InfraCompleta): number =>
  (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pibNominal(economia);

function comoIa(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  fecha: string,
  azar: Azar,
): void {
  if (azar.probabilidad(Q.repara)) {
    const accion = loQueHariaConLasInfraestructuras(estado);
    if (accion) decidirInfraestructuras(partida, pais, accion, fecha);
  }
  // Un enlace nuevo: con las cuentas sanas, y más a menudo cuanto más crece el país.
  const { alAnio, mucho } = transporte.ia;
  const crece = Math.max(0, crecimientoPotencial(estado.economia));
  if (saldoDe(estado) < Q.cuentasSanas || estado.mercado?.quiebra) return;
  if (!azar.probabilidad(Math.min(mucho, alAnio * (0.5 + 25 * crece)))) return;
  const { economia } = estado;
  const falta = elEnlaceQueFalta(
    estado,
    pibNominal(economia) / Math.max(1, habitantes(estado.demografia)),
  );
  if (!falta) return;
  const { tipo: que, a: region, b: hasta } = falta;
  decidirInfraestructuras(
    partida,
    pais,
    { tipo: 'construir', que, region, hasta, edificios: 1, ritmo: 'normal' },
    fecha,
  );
}
