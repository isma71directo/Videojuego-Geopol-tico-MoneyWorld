/**
 * Las empresas que cambian de país (Fase 55): qué gran empresa amenaza con irse, a dónde y por qué, y lo que pasa cuando una
 * abre en otro país o se marcha. Lo usan el suceso «traslado» (src/sim/acontecimientos.ts y respuestas.ts) y la inversión de
 * fuera (src/sim/decidir-inversores.ts). Parámetros en config/inversores.json. Motor puro, sin interfaz.
 */
import type { Acontecimiento, Previsto } from './acontecimientos';
import type { HechoEmpresa } from './decidir-empresas';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza } from './economia';
import { crearAzar, type Azar } from './azar';
import config from './config/inversores.json';
import { sumarMeses } from './efectos';
import {
  cerrar,
  conEmpresas,
  cuentasDe,
  cuentasDeEmpresa,
  mandaEnElla,
  type ConEmpresas,
  type Empresa,
} from './empresas';
import { mejorRegion, notaDeRegion } from './industria';
import { conInversores, porQueSeVa, type ConInversores } from './inversores';
import type { EstadoPais, Partida } from './partida';
import { numeroDe } from './personas';
import { encajeDe, FICHAS, porFirmas, sitioDeRama, valoresDeRamas, type Rama } from './ramas';

const { traslado: T, proyecto: P } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que atrae un país a una empresa de un sector (de 0 a 100, más o menos). */
export function notaPara(pais: string, estado: ConInversores, rama: Rama, region?: string): number {
  const donde = region ? P.region * (notaDeRegion(estado, region) - 0.5) : 0;
  return (
    estado.inversores.atractivo + P.encaje * (encajeDe(pais, estado, rama).nota - 0.55) + donde
  );
}
/** ¿Puede entrar en ese sector una empresa de fuera? */
export const estaCerrado = ({ inversores }: EstadoPais, rama: Rama): boolean =>
  !!inversores?.protege?.[rama];

/** Los países que mejor nota tienen para un sector, de unos cuantos mirados al azar. */
export function losMejores(
  partida: Partida,
  rama: Rama,
  { cuantos, mirados, sin }: { cuantos: number; mirados: number; sin: readonly string[] },
  azar: Azar,
): [pais: string, nota: number][] {
  const ids = Object.keys(partida.paises);
  const vistos = new Set<string>();
  const lista: [string, number][] = [];
  for (let i = 0; i < mirados; i++) {
    const id = azar.elegir(ids);
    const estado = partida.paises[id];
    if (vistos.has(id) || sin.includes(id) || !conInversores(estado) || !conEmpresas(estado))
      continue;
    vistos.add(id);
    if (estaCerrado(estado, rama) || estado.economia.pib < P.minimo) continue;
    lista.push([id, Math.round(10 * notaPara(id, estado, rama)) / 10]);
  }
  return lista.sort((a, b) => b[1] - a[1]).slice(0, cuantos);
}

/** Lo que se multiplica la probabilidad de que alguna amenace con irse, por lo que ha cambiado el país desde 2010. */
export function ganasDeIrse({ inversores: x }: EstadoPais): number {
  if (!x) return 1;
  const [min, max] = T.limites as [number, number];
  // (Los impuestos ya se cuentan aparte.)
  return entre(3 ** ((x.baseSin - (x.sin ?? x.baseSin)) / T.por), min, max);
}
/** La gran empresa que amenaza con irse, a dónde y por qué. Null si no hay ninguna que pueda. */
export function quienSeIria(
  partida: Partida,
  pais: string,
  dado: number,
  fecha: string,
): HechoEmpresa | null {
  const estado = partida.paises[pais];
  if (!conInversores(estado) || !conEmpresas(estado)) return null;
  const azar = crearAzar(numeroDe(`${pais}-${fecha}-${dado}`) >>> 0);
  const pueden = estado.empresas.lista
    .filter(
      (e) =>
        !mandaEnElla(e) &&
        FICHAS[e.rama].seVa >= 0.1 &&
        !(e.promete && e.promete > fecha) &&
        estado.empresas.crisis?.id !== e.id,
    )
    .map((e) => ({
      e,
      pesa:
        FICHAS[e.rama].seVa *
        (e.de ? T.deFuera * (e.trato ? 0.3 : T.sinTrato) : 1) *
        (e.margen < 0.02 ? 1.5 : 1),
    }));
  let resto = azar.siguiente() * pueden.reduce((n, x) => n + x.pesa, 0);
  const e = pueden.find((x) => (resto -= x.pesa) <= 0)?.e;
  if (!e) return null;
  const [mejor] = losMejores(
    partida,
    e.rama,
    { cuantos: 1, mirados: T.mirados, sin: [pais] },
    azar,
  );
  const gana = mejor ? mejor[1] - notaPara(pais, estado, e.rama, e.region) : -99;
  if (!mejor || gana < T.gana) return null;
  const { empleos } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const [min, max] = T.tientaLimites as [number, number];
  return {
    id: e.id,
    rama: e.rama,
    region: e.region,
    nombre: e.nombre,
    forma: e.forma,
    empleos,
    ...(e.de ? { de: e.de } : {}),
    a: mejor[0],
    motivo: porQueSeVa(estado, partida.paises[mejor[0]] as ConInversores).motivo,
    tienta: Math.round(100 * entre(0.75 + T.tienta * gana, min, max)) / 100,
  };
}

/** Un identificador que no haya tenido otra. */
export function nuevoId({ empresas: x }: ConEmpresas): string {
  const usados = [...x.lista, ...(x.obras ?? [])].map((e) => Number(e.id.slice(1)));
  x.numero = Math.max(x.numero ?? 0, 0, ...usados) + 1;
  return `e${x.numero}`;
}
/** Lo que sería, frente a su sector, una empresa que produce eso. */
export const parteDe = (estado: ConEmpresas, pais: string, rama: Rama, produce: number): number =>
  produce /
  Math.max(
    1,
    valoresDeRamas(pais, estado)[sitioDeRama(rama)]! / porFirmas(estado.ramas.mejoras?.[rama]),
  );

export interface Llegada extends Pick<Empresa, 'nombre' | 'forma' | 'rama' | 'trato'> {
  de: string;
  /** Lo que producirá (dólares de 2010). */
  produce: number;
  region?: string;
}
/** Una empresa de fuera empieza a construir donde va a abrir. */
export function empezarFuera(
  pais: string,
  estado: ConEmpresas,
  { nombre, forma, rama, trato, de, produce, region }: Llegada,
  fecha: string,
  azar: Azar,
): string | null {
  const x = estado.empresas;
  if (x.lista.length + (x.obras?.length ?? 0) >= P.enLista) return null;
  const [min, max] = P.meses as [number, number];
  const hasta = sumarMeses(fecha, azar.entero(min, max));
  (x.obras ??= []).push({
    id: nuevoId(estado),
    rama,
    region: region ?? mejorRegion(estado, 'crea', rama),
    desde: fecha,
    hasta,
    anual: 0,
    nota: Math.round(1e3 * encajeDe(pais, estado, rama).nota) / 1e3,
    deFuera: { de, nombre, forma, produce: Math.round(produce), ...(trato ? { trato } : {}) },
  });
  return hasta;
}
/** Se va a otro país: aquí deja un hueco en su sector y allí empieza a construir. */
function mudarse(
  partida: Partida,
  pais: string,
  id: string,
  destino: string,
  fecha: string,
  azar: Azar,
): { e: Empresa; empleos: number } | null {
  const estado = partida.paises[pais];
  if (!conEmpresas(estado)) return null;
  const e = estado.empresas.lista.find((x) => x.id === id);
  if (!e) return null;
  const { empleos, produce } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  cerrar(estado, e);
  const otro = partida.paises[destino];
  if (conEmpresas(otro)) {
    const de = e.de ?? pais;
    const llega = { nombre: e.nombre, forma: e.forma, rama: e.rama, de };
    const [minimo, techo] = T.abre as [number, number];
    const alli = Math.min(T.lleva * produce, techo * otro.economia.pib);
    if (de !== destino && alli >= minimo) {
      empezarFuera(destino, otro, { ...llega, produce: alli }, fecha, azar);
    }
  }
  return { e, empleos };
}
/** Llega el día: una gran empresa que había avisado se va. */
export function irse(
  partida: Partida,
  { pais, fecha, empresa, lugar }: Previsto,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!empresa?.id || !empresa.a || !conEmpresas(estado)) return null;
  const azar = crearAzar(numeroDe(`${pais}-${empresa.id}-${lugar}`) >>> 0);
  const sale = mudarse(partida, pais, empresa.id, empresa.a, fecha, azar);
  if (!sale) return null;
  const peso = Math.min(
    2,
    Math.sqrt((250 * sale.empleos) / Math.max(1, estado.presupuesto.activos)),
  );
  cambiarConfianza(estado.economia, -1.5 * peso);
  const { rama, region, nombre, forma, de, a, motivo } = empresa;
  return anotarDecision(partida, pais, 'empresaSeVa', {
    fecha,
    popularidad: Math.round(-14 * peso) / 10,
    intensidad: peso > 1 ? 4 : 3,
    empresa: {
      ...{ rama, region, nombre, forma, a },
      ...(de ? { de } : {}),
      ...(motivo ? { motivo } : {}),
      empleos: sale.empleos,
    },
  });
}
