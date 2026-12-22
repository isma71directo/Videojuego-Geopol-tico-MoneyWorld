/**
 * Las crisis de los bancos (tarea f28-t2; decisión del jugador, 22/12/2026, GDD 6.1). Cada banco que se
 * queda casi sin capital abre su propia crisis, con un plazo y cinco salidas: poner dinero público,
 * nacionalizarlo, venderlo a otro banco, que paguen sus accionistas y grandes depositantes o dejarlo
 * caer. Ninguna es gratis: unas cuestan dinero y deuda; otras, crédito, empleo y riesgo de pánico.
 * La IA elige con las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/crisis-bancaria.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  ocurrir,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import {
  cortarCredito,
  estadoDe,
  objetivoDe,
  prestado,
  prestadoEnCasa,
  solvencia,
  sumar,
} from './banca';
import type { Banca, Banco } from './banca';
import config from './config/crisis-bancaria.json';
import { contagiar } from './contagio';
import { cambiarConfianza, golpearSector, pibNominal, SECTORES } from './economia';
import type { Partida } from './partida';
import { atender } from './respuestas';
import { perderParticipacion } from './socio-bancos';

/** Las salidas de la crisis de un banco (la tercera es la de no hacer nada). */
export const SALIDAS_BANCO = ['inyectar', 'nacionalizar', 'caer', 'vender', 'accionistas'] as const;
export type SalidaBanco = (typeof SALIDAS_BANCO)[number];

interface DefinicionSalida {
  parte: number;
  popularidad: number[];
  confianza: number[];
  empleo: number;
  panico: number;
  riesgo?: number;
}
const SALIDAS: Readonly<Record<SalidaBanco, DefinicionSalida>> = config.salidas;

/** Desde qué intensidad es la crisis de un banco grande. */
export const BANCO_GRANDE = config.grande;

/** El banco de una crisis, si sigue abierto. */
export const bancoDelHecho = (
  partida: Partida,
  hecho: Pick<Acontecimiento, 'pais' | 'entidad'>,
): Banco | undefined =>
  partida.paises[hecho.pais]?.banca?.bancos.find((b) => b.id === hecho.entidad);

/** Qué parte del crédito del país da un banco (de 0 a 1). */
export const tamanoDe = (banca: Pick<Banca, 'bancos'>, b: Banco): number => {
  const total = sumar(banca.bancos, prestadoEnCasa);
  return total > 0 ? prestadoEnCasa(b) / total : 0;
};

/** El capital que le falta a un banco para volver a estar bien (dólares de 2010). */
export const agujeroDe = (banca: Pick<Banca, 'exigido'>, b: Banco): number =>
  Math.max(0, ((config.reflotar * banca.exigido) / 100) * prestado(b) - b.capital);

/** Quién podría comprarlo: el que mejor quede después, si queda bien. */
function compradorDe(banca: Banca, b: Banco): Banco | null {
  const pone = SALIDAS.vender.parte * agujeroDe(banca, b);
  const tras = (otro: Banco): number =>
    (100 * (otro.capital + b.capital + pone)) / (prestado(otro) + prestado(b));
  const mejor = banca.bancos
    .filter((otro) => otro !== b && !otro.crisis)
    .reduce<Banco | null>((a, otro) => (a && tras(a) >= tras(otro) ? a : otro), null);
  return mejor && tras(mejor) >= config.compradorMinimo * banca.exigido ? mejor : null;
}

/** Lo que trae cada salida, para enseñarlo antes de elegir. */
export interface PrevisionBanco {
  /** Lo que paga el Estado (dólares), y cuánto es de lo que produce el país en un año. */
  coste: number;
  /** Lo que pierden los accionistas y los grandes depositantes (dólares). */
  pagan: number;
  /** El crédito que desaparece (dólares) y los empleos que se pierden en la banca. */
  credito: number;
  empleos: number;
  popularidad: number;
  confianza: number;
  /** Probabilidad de que cunda el pánico en los demás bancos (tanto por uno). */
  panico: number;
  /** Quién lo compra (el número del banco). */
  compra?: number;
  /** Lo que perdería el Estado de lo que tiene en el banco (dólares). */
  socio: number;
}

/** Lo que haría una salida, o null si no se puede (nadie está en condiciones de comprarlo). */
export function preverBanco(
  partida: Partida,
  hecho: Pick<Acontecimiento, 'pais' | 'entidad'>,
  salida: SalidaBanco,
): PrevisionBanco | null {
  const estado = partida.paises[hecho.pais];
  const b = bancoDelHecho(partida, hecho);
  if (!conDatos(estado) || !estado.banca || !b) return null;
  const { banca, economia, presupuesto } = estado;
  const s = SALIDAS[salida];
  const comprador = salida === 'vender' ? compradorDe(banca, b) : null;
  if (salida === 'vender' && !comprador) return null;
  const tamano = tamanoDe(banca, b);
  const agujero = agujeroDe(banca, b);
  const q = config.caer;
  const garantizados =
    (q.depositos * prestado(b) + q.agujero * Math.max(0, -b.capital)) *
    (banca.garantia ? q.conGarantia : 1);
  const nominal = economia.nivelPrecios;
  const coste = (salida === 'caer' ? garantizados : s.parte * agujero) * nominal;
  const pagan = salida === 'accionistas' ? agujero * nominal : 0;
  const porCien = (100 * (coste + pagan)) / pibNominal(economia);
  const [fija, porCoste, porTamano] = s.popularidad as [number, number, number];
  const [siempre, segunTamano] = s.confianza as [number, number];
  const p = config.panico;
  return {
    coste: Math.round(coste),
    pagan: Math.round(pagan),
    credito: Math.round(salida === 'caer' ? (1 - q.pasa) * prestadoEnCasa(b) * nominal : 0),
    empleos: Math.round(
      s.empleo * tamano * config.empleoDeLaBanca * presupuesto.activos * (1 - economia.paro),
    ),
    popularidad: -Math.min(
      config.popularidadMaxima,
      fija + porCoste * porCien + porTamano * tamano,
    ),
    confianza: -(siempre + segunTamano * tamano),
    panico:
      banca.bancos.length < 2
        ? 0
        : Math.min(
            p.maximo,
            s.panico * (p.base + p.porTamano * tamano) * (banca.garantia ? p.conGarantia : 1),
          ),
    ...(comprador ? { compra: comprador.id } : {}),
    // (Solo si se salva con sus dueños conserva el Estado su parte.)
    socio: salida === 'inyectar' ? 0 : Math.round((b.socio?.pagado ?? 0) * nominal),
  };
}

/** El Gobierno decide qué hacer con un banco: se aplica y, según su riesgo, cunde o no el pánico. */
export function salirDeLaCrisisBancaria(
  partida: Partida,
  hecho: Acontecimiento,
  salida: SalidaBanco,
  azar: Azar,
): boolean {
  const estado = partida.paises[hecho.pais];
  const previsto = preverBanco(partida, hecho, salida);
  const b = bancoDelHecho(partida, hecho);
  if (!previsto || !b || !conDatos(estado) || !estado.banca) return false;
  const { banca, economia } = estado;
  const tamano = tamanoDe(banca, b);
  delete b.crisis;
  estado.tesoreria -= previsto.coste;
  hecho.coste += previsto.coste;
  cambiarConfianza(economia, previsto.confianza);
  cambiarPopularidad(estado, hecho.id, previsto.popularidad);
  hecho.popularidad += previsto.popularidad;
  despedir(estado, tamano * SALIDAS[salida].empleo);
  const reales = previsto.coste / economia.nivelPrecios;
  if (salida !== 'inyectar') {
    // (Al nacionalizarlo, lo que ya había puesto cuenta como dinero del Estado en el banco.)
    const perdido = perderParticipacion(b);
    if (salida === 'nacionalizar') b.publico = (b.publico ?? 0) + perdido;
    else if (perdido > 0) hecho.dinero = Math.round(perdido * economia.nivelPrecios);
  }
  if (salida === 'caer') caer(banca, economia, b);
  else if (salida === 'vender') {
    absorber(
      banca.bancos.find((otro) => otro.id === previsto.compra)!,
      b,
      reales,
    );
    banca.bancos = banca.bancos.filter((otro) => otro !== b);
  } else {
    b.capital += agujeroDe(banca, b);
    b.riesgo *= SALIDAS[salida].riesgo ?? 1;
    if (salida === 'nacionalizar') b.publico = (b.publico ?? 0) + reales;
    // (El que ya era público lo sigue siendo, salvo que sus acreedores se queden con él.)
    else if (salida === 'accionistas') {
      delete b.publico;
      delete b.orden;
    } else if (b.publico !== undefined) b.publico += reales;
  }
  const emergencia = hecho.emergencia!;
  emergencia.cerrada = true;
  emergencia.panico = azar.probabilidad(previsto.panico);
  if (emergencia.panico) cundirPanico(estado, hecho);
  const { contagio } = config;
  const fuera =
    salida === 'caer' ? contagio.caer : salida === 'accionistas' ? contagio.accionistas : 0;
  const parte = fuera * tamano + (emergencia.panico ? contagio.panico : 0);
  if (parte > 0) contagiar(partida, hecho, parte);
  return true;
}

/** Se acaba el plazo sin decidir: el banco cae. */
export function vencerCrisisBancaria(partida: Partida, hecho: Acontecimiento, azar: Azar): void {
  if (salirDeLaCrisisBancaria(partida, hecho, 'caer', azar)) return;
  hecho.emergencia!.cerrada = true;
}

/** Los que trabajaban en el banco (`parte`: del total de la banca) se quedan sin empleo. */
function despedir({ economia }: PaisConDatos, parte: number): void {
  if (!(parte > 0)) return;
  const { otrosServicios } = economia.sectores;
  const ocupados = SECTORES.reduce((t, s) => t + economia.sectores[s].trabajo, 0);
  if (!(otrosServicios.trabajo > 0)) return;
  const suya = (parte * config.empleoDeLaBanca * ocupados) / otrosServicios.trabajo;
  golpearSector(economia, 'otrosServicios', Math.min(0.2, suya), config.aParoEstructural);
}

/** Un banco se queda con otro, con lo que pone el Estado. */
function absorber(comprador: Banco, b: Banco, ayuda: number): void {
  const antes = prestado(comprador);
  const suyo = prestado(b);
  const media = (a: number, c: number): number => (a * antes + c * suyo) / (antes + suyo);
  comprador.morosidad = media(comprador.morosidad, b.morosidad);
  comprador.riesgo = media(comprador.riesgo, b.riesgo);
  for (const clave of ['creditos', 'hipotecas', 'exterior'] as const) comprador[clave] += b[clave];
  comprador.capital += b.capital + ayuda;
}

/** Un banco cierra: los demás se quedan con parte de sus créditos y pierden lo que les debía. */
function caer(banca: Banca, economia: PaisConDatos['economia'], b: Banco): void {
  const q = config.caer;
  const total = sumar(banca.bancos, prestadoEnCasa);
  const otros = banca.bancos.filter((otro) => otro !== b);
  // El crédito que desaparece lo notan enseguida las empresas y las familias.
  if (total > 0) cortarCredito(economia, ((1 - q.pasa) * prestadoEnCasa(b)) / total);
  if (otros.length === 0) {
    // (Era el único: abre otro con lo que funciona.)
    b.id += 1;
    delete b.publico;
    delete b.orden;
    b.creditos *= q.pasa;
    b.hipotecas *= q.pasa;
    b.morosidad /= 2;
    b.capital = (objetivoDe(b, banca) / 100) * prestado(b);
    return;
  }
  const suyos = total - prestadoEnCasa(b);
  // (Se los quedan por menos de lo que valen: así les llega el capital que se les exige por ellos.)
  const conCapital = ((q.pasa * banca.exigido) / 100) * prestadoEnCasa(b);
  for (const otro of otros) {
    const parte = suyos > 0 ? prestadoEnCasa(otro) / suyos : 1 / otros.length;
    otro.capital += (conCapital - q.interbancario * prestadoEnCasa(b)) * parte;
    otro.creditos += q.pasa * b.creditos * parte;
    otro.hipotecas += q.pasa * b.hipotecas * parte;
  }
  banca.bancos = otros;
}

/** Los clientes de los demás bancos retiran su dinero: pierden capital y dejan de prestar. */
function cundirPanico(estado: PaisConDatos, hecho: Acontecimiento): void {
  const p = config.panico;
  const { banca, economia } = estado;
  const freno = banca!.garantia ? p.conGarantia : 1;
  for (const b of banca!.bancos) b.capital -= p.capital * freno * b.riesgo * prestado(b);
  cortarCredito(economia, p.oferta * freno);
  cambiarConfianza(economia, -p.confianza * freno);
  cambiarPopularidad(estado, hecho.id, -p.popularidad);
  hecho.popularidad -= p.popularidad;
}

/** Lo que elige la IA: con un buen ministerio, venderlo o que paguen sus dueños; sin dinero, eso o caer. */
export function salidaDeLaIaAnteUnBanco(
  partida: Partida,
  hecho: Acontecimiento,
  azar: Azar,
): SalidaBanco {
  const { ia } = config;
  const estado = partida.paises[hecho.pais] as PaisConDatos;
  const servicio = servicioDe(estado, 'economia') / 100;
  const b = bancoDelHecho(partida, hecho);
  const pequeno = b && tamanoDe(estado.banca!, b) < ia.pequeno;
  const pesos = SALIDAS_BANCO.map((salida) => {
    if (!preverBanco(partida, hecho, salida)) return 0;
    const [base, porServicio] = ia[salida] as [number, number];
    const peso = Math.max(0, base + porServicio * servicio);
    if (salida === 'caer') return pequeno ? peso * ia.dejaPequeno : peso;
    const cuesta = salida === 'inyectar' || salida === 'nacionalizar';
    return cuesta && estado.mercado?.cerrado ? peso * ia.sinDinero : peso;
  });
  let resto = azar.siguiente() * pesos.reduce((x, y) => x + y, 0);
  return SALIDAS_BANCO.find((_, i) => (resto -= pesos[i]!) < 0) ?? 'caer';
}

/** Un país ha prestado el dinero que hacía falta: se cierran las crisis de los que ya están bien. */
export function cerrarConPrestamo(partida: Partida, pais: string, de: string): void {
  const { banca, historial } = partida.paises[pais]!;
  for (const b of banca?.bancos ?? []) {
    if (!b.crisis || solvencia(b) < banca!.exigido) continue;
    const hecho = historial?.find((h) => h.id === b.crisis);
    delete b.crisis;
    if (!hecho?.emergencia) continue;
    hecho.emergencia.cerrada = true;
    hecho.emergencia.prestamo = de;
    partida.noticias = [...(partida.noticias ?? []), hecho];
  }
}

/** Abre la crisis de cada banco que se ha quedado casi sin capital. */
export function empezarCrisisBancarias(
  partida: Partida,
  pais: string,
  fecha: string,
  azar: Azar,
): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return;
  // (Al resolver una puede cambiar la lista de bancos.)
  for (const b of [...estado.banca.bancos]) {
    const { banca, economia } = estado;
    if (b.crisis || !banca.bancos.includes(b) || estadoDe(b, banca) !== 'apuros') continue;
    const peso = prestado(b) / economia.pib;
    const intensidad = 2 + config.intensidad.filter((desde) => peso >= desde).length;
    const previsto = { tipo: 'crisisBancaria' as const, pais, fecha, lugar: 0, intensidad };
    const hecho = ocurrir(partida, previsto);
    if (!hecho) return;
    hecho.entidad = b.id;
    b.crisis = hecho.id;
    atender(partida, hecho, azar);
    if (pais === partida.jugador.paisId) avisar(partida, hecho, true);
  }
}

/** Con muy pocos bancos, de vez en cuando abre uno nuevo, con capital de sus accionistas. */
export function abrirBanco(banca: Banca, azar: Azar): void {
  const n = config.nuevo;
  if (banca.bancos.length >= n.minimo || !azar.probabilidad(1 / n.meses)) return;
  const nuevo: Banco = {
    id: Math.max(...banca.bancos.map((b) => b.id)) + 1,
    creditos: 0,
    hipotecas: 0,
    exterior: 0,
    capital: 0,
    morosidad: 0,
    riesgo: 1,
    colchon: 1,
    beneficio: 0,
  };
  for (const b of banca.bancos) {
    for (const clave of ['creditos', 'hipotecas'] as const) {
      nuevo[clave] += n.parte * b[clave];
      b[clave] *= 1 - n.parte;
    }
  }
  nuevo.capital = ((config.reflotar * objetivoDe(nuevo, banca)) / 100) * prestado(nuevo);
  banca.bancos.push(nuevo);
}

/** ¿Lo está pasando mal la banca de un país? Tiene bancos en crisis, o nadie le presta al Estado. */
export const bancaEnApuros = (estado: Pick<PaisConDatos, 'banca' | 'mercado'>): boolean =>
  Boolean(
    estado.mercado?.programa ||
    estado.banca?.bancos.some((b) => b.crisis || solvencia(b) < 0.6 * estado.banca!.exigido),
  );
