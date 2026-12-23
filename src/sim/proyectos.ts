/**
 * Los préstamos con un fin (tarea f32-t1; decisión del jugador, 23/12/2026, GDD 6.2): endeudarse para
 * algo concreto. Mientras duran las obras dan trabajo; al terminar se ve cómo han salido, según el
 * servicio de su ministerio, quien lo lleva, lo que se ha pedido y la suerte. Si salen bien, la economía
 * crece, el Estado recauda más y el préstamo se paga solo; si salen mal, cuestan más y no dan nada. El
 * gasto corriente gusta mientras dura y no deja nada.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/proyectos.json.
 */
import { conDatos, avisar, servicioDe, type PaisConDatos } from './acontecimientos';
import { ayudaActiva } from './acreedores';
import type { Azar } from './azar';
import config from './config/proyectos.json';
import decisiones from './config/decisiones-ia.json';
import { anotarDecision, tutelado, type ResultadoLey } from './decisiones-ia';
import { pibNominal } from './economia';
import { acumulada } from './medidas';
import { notaDelMinistro } from './ministros';
import type { Sistema } from './motor';
import { enObras, FIN, FINES, type DefinicionFin, type Fin, type Proyecto } from './obras';
import type { Partida } from './partida';
import { totalIngresos, type PresupuestoPais } from './presupuesto';

const RESULTADOS = ['bien', 'regular', 'mal'] as const satisfies readonly ResultadoLey[];
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const meses = (desde: string, hasta: string): number => {
  const mes = (f: string): number => Number(f.slice(0, 4)) * 12 + Number(f.slice(5, 7));
  return mes(hasta) - mes(desde);
};

/** Por qué no se puede pedir un préstamo para algo, o null si se puede. */
export type ImpedimentoPrestamo = 'crisis' | 'cerrado' | 'enObras' | 'demasiados';

const pedidoEnObras = (presupuesto: PresupuestoPais): number =>
  (presupuesto.proyectos ?? []).filter(enObras).reduce((t, p) => t + p.importe, 0);

/** Lo que aún se puede pedir hoy, entre todos los fines (dólares). */
export function quedaPorPedir(presupuesto: PresupuestoPais): number {
  const ingresos = totalIngresos(presupuesto);
  return entre(
    config.enMarcha * ingresos - pedidoEnObras(presupuesto),
    0,
    config.maximo * ingresos,
  );
}

export function impedimentoPrestamo(
  { presupuesto, mercado }: Pick<PaisConDatos, 'presupuesto' | 'mercado'>,
  fin: Fin,
): ImpedimentoPrestamo | null {
  if (mercado?.programa) return 'crisis';
  if (!presupuesto.tesoro.abierto) return 'cerrado';
  if (presupuesto.proyectos?.some((p) => p.fin === fin && enObras(p))) return 'enObras';
  return quedaPorPedir(presupuesto) < config.minimo * totalIngresos(presupuesto)
    ? 'demasiados'
    : null;
}

/** Lo que se sabe de un préstamo antes de pedirlo. */
export interface CondicionesPrestamo {
  importe: number;
  /** El tipo (tanto por uno), lo que duran las obras y a cuántos meses se devuelve. */
  tipo: number;
  meses: number;
  plazoMeses: number;
  /** Lo que cuesta al año (dólares): los intereses y conservar lo hecho. */
  intereses: number;
  mantener: number;
  /** La probabilidad de cada resultado (tanto por uno). */
  sale: Record<ResultadoLey, number>;
  /**
   * Lo que da cada resultado: lo que crece la economía (tanto por uno) y, para el Estado, al año, lo que
   * recauda de más, lo que le queda después de pagar lo que cuesta y en cuántos años se paga solo.
   */
  da: Record<
    ResultadoLey,
    { economia: number; recauda: number; queda: number; anios: number | null; popularidad: number }
  >;
}

/** Lo que gana la economía si sale bien (tanto por uno): menos, si ya se ha pedido mucho para lo mismo. */
function rindeBien(estado: PaisConDatos, fin: Fin, importe: number, fecha: string): number {
  const { presupuesto, economia } = estado;
  const d = FIN[fin];
  const ingresos = totalIngresos(presupuesto);
  const pib = pibNominal(economia);
  if (!(ingresos > 0) || !(pib > 0)) return 0;
  const antes = (presupuesto.proyectos ?? [])
    .filter((p) => p.fin === fin && meses(p.fecha, fecha) < config.mesesSaturacion)
    .reduce((t, p) => t + p.importe, 0);
  const saturado = 1 / (1 + (config.saturacion * (antes + importe / 2)) / ingresos);
  const [sin, con] = config.necesidad as [number, number];
  const necesidad = sin + ((con - sin) * servicioDe(estado, d.ministerio)) / 100;
  return (d.rinde * necesidad * saturado * importe) / pib;
}

/** La nota que se espera, sin la suerte. */
function notaDe(estado: PaisConDatos, fin: Fin, importe: number, fecha: string): number {
  const { nota } = decisiones;
  const { ministerio, riesgo } = FIN[fin];
  const parte = importe / Math.max(1, config.maximo * totalIngresos(estado.presupuesto));
  return (
    nota.base +
    config.nota +
    (nota.porServicio * servicioDe(estado, ministerio)) / 100 +
    notaDelMinistro(estado, ministerio, fecha) +
    riesgo +
    (tutelado(estado.mercado) ? nota.tutela : 0) -
    config.porTamano * entre(parte, 0, 1)
  );
}

const tamanoDe = (presupuesto: PresupuestoPais, importe: number): number =>
  entre(importe / Math.max(1, config.normal * totalIngresos(presupuesto)), 0.2, 1.5);

const popularidadAlSalir = (fin: Fin, r: ResultadoLey, tamano: number): number =>
  config.popularidad[r] * tamano * (r === 'mal' ? 1 : FIN[fin].popularidad);

/**
 * En cuántos años, desde que se pide, lo que recauda de más el Estado paga los intereses, la conservación
 * y todo lo prestado; null, si no llega a verse. Lo que recauda sube con los precios; los intereses, no.
 */
function aniosEnPagarse(
  { economia }: PaisConDatos,
  d: DefinicionFin,
  recauda: number,
  total: number,
  tipo: number,
): number | null {
  if (!(recauda > 0)) return null;
  const precios = 1 + entre(economia.inflacionEsperada, 0, 0.2);
  let falta = total;
  for (let anio = 1; anio <= config.aniosVista; anio++) {
    const hechas = Math.min(1, (12 * (anio - 0.5)) / d.meses);
    const seNota = entre((12 * (anio - 0.5) - d.meses) / d.tarda, 0, 1);
    const gana = recauda * seNota * precios ** (anio - 0.5);
    const cuesta = total * hechas * tipo + (hechas < 1 ? 0 : total * d.mantener);
    if (gana - cuesta >= falta) return anio;
    falta -= gana - cuesta;
  }
  return null;
}

export function condicionesPrestamo(
  estado: PaisConDatos,
  fin: Fin,
  importe: number,
  fecha: string,
): CondicionesPrestamo {
  const { presupuesto } = estado;
  const d = FIN[fin];
  const tipo = presupuesto.tesoro.tipos.bonos10 + d.recargo / 100;
  const ingresos = totalIngresos(presupuesto);
  const { bien, mal, azar } = decisiones.nota;
  const nota = notaDe(estado, fin, importe, fecha);
  const peorQue = (corte: number): number => acumulada((corte - nota) / azar);
  const rinde = rindeBien(estado, fin, importe, fecha);
  const tamano = tamanoDe(presupuesto, importe);
  const da = Object.fromEntries(
    RESULTADOS.map((r) => {
      const economia = rinde * config.resultado[r];
      const total = importe * (1 + (d.hogares ? 0 : config.sobrecoste[r]));
      const recauda = economia * ingresos;
      const queda = recauda - total * (tipo + d.mantener);
      return [
        r,
        {
          economia,
          recauda,
          queda,
          anios: aniosEnPagarse(estado, d, recauda, total, tipo),
          popularidad: d.hogares ? -d.alAcabar! * tamano : popularidadAlSalir(fin, r, tamano),
        },
      ];
    }),
  ) as CondicionesPrestamo['da'];
  return {
    importe,
    tipo,
    meses: d.meses,
    plazoMeses: config.plazoMeses,
    intereses: importe * tipo,
    mantener: importe * d.mantener,
    sale: d.hogares
      ? { bien: 0, regular: 1, mal: 0 }
      : {
          bien: 1 - peorQue(bien),
          regular: peorQue(bien) - peorQue(mal),
          mal: peorQue(mal),
        },
    da,
  };
}

/** Pide un préstamo para algo: las obras empiezan el mes que viene. Devuelve si se ha podido. */
export function pedirPrestamo(
  partida: Partida,
  pais: string,
  fin: Fin,
  pedido: number,
): Proyecto | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !FINES.includes(fin) || !Number.isFinite(pedido)) return null;
  if (impedimentoPrestamo(estado, fin)) return null;
  const { presupuesto } = estado;
  const { fecha } = partida;
  const importe = entre(
    pedido,
    config.minimo * totalIngresos(presupuesto),
    quedaPorPedir(presupuesto),
  );
  const { tipo, plazoMeses } = condicionesPrestamo(estado, fin, importe, fecha);
  const d = FIN[fin];
  const { id } = anotarDecision(partida, pais, 'prestamoConFin', {
    fecha,
    dinero: importe,
    fin,
    intensidad: 1,
  });
  const proyecto: Proyecto = {
    id,
    fin,
    fecha,
    importe,
    tipo,
    plazoMeses,
    quedan: d.meses,
    gastado: 0,
    rinde: 0,
    mantener: 0,
    ganado: 0,
    pagado: 0,
  };
  presupuesto.proyectos = [...(presupuesto.proyectos ?? []), proyecto];
  if (d.hogares) ayudasNotadas(estado, proyecto, 1);
  return proyecto;
}

/** Las ayudas a las familias gustan mientras duran: la popularidad sube, y al acabarse vuelve atrás. */
function ayudasNotadas(estado: PaisConDatos, p: Proyecto, signo: 1 | -1): void {
  const puntos = signo * popularidadDeLasAyudas(estado.presupuesto, p.importe);
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    { de: p.id, meses: 3, productividad: 0, capital: 0, popularidad: puntos / 3 },
  ];
}
export const popularidadDeLasAyudas = (presupuesto: PresupuestoPais, importe: number): number =>
  FIN.corriente.popularidad * tamanoDe(presupuesto, importe);

/** Se acaban las obras (o se dejan a medias): se ve cómo han salido. */
function terminar(partida: Partida, pais: string, p: Proyecto, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais] as PaisConDatos;
  const { presupuesto } = estado;
  const d = FIN[p.fin];
  p.termina = fecha;
  p.quedan = 0;
  delete p.parada;
  const tamano = tamanoDe(presupuesto, p.importe);
  if (d.hogares) {
    // Se acaban las ayudas: se pierde lo ganado y, por un tiempo, algo más.
    ayudasNotadas(estado, p, -1);
    const hecho = anotarDecision(partida, pais, 'ayudasAcabadas', {
      fecha,
      dinero: p.gastado,
      fin: p.fin,
      popularidad: -d.alAcabar! * tamano,
      intensidad: 1,
    });
    if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
    return;
  }
  const { bien, mal, azar: suerte } = decisiones.nota;
  const nota = notaDe(estado, p.fin, p.importe, fecha) + suerte * azar.normal();
  const r: ResultadoLey = p.abandonada || nota < mal ? 'mal' : nota >= bien ? 'bien' : 'regular';
  p.resultado = r;
  // Lo que cuesta de más también se debe (lo que se deja a medias, no).
  const deMas = p.abandonada ? 0 : p.gastado * config.sobrecoste[r];
  if (deMas > 0) {
    estado.tesoreria -= deMas;
    p.gastado += deMas;
  }
  // (Lo suyo no cuenta como pedido antes.)
  presupuesto.proyectos = presupuesto.proyectos!.filter((otro) => otro !== p);
  p.rinde = rindeBien(estado, p.fin, p.importe, fecha) * config.resultado[r];
  presupuesto.proyectos.push(p);
  p.mantener = p.gastado * d.mantener;
  presupuesto.ministerios[d.ministerio].mantenimiento += p.mantener;
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    {
      de: p.id,
      meses: d.tarda,
      productividad: p.rinde / d.tarda,
      capital: 0,
      popularidad: 0,
    },
  ];
  const hecho = anotarDecision(partida, pais, p.abandonada ? 'obraAbandonada' : 'obraTerminada', {
    fecha,
    dinero: p.gastado,
    fin: p.fin,
    coste: deMas,
    popularidad: popularidadAlSalir(p.fin, r, tamano),
    intensidad: r === 'mal' ? 2 : 1,
  });
  hecho.resultado = r;
  hecho.pib = p.rinde;
  if (pais === partida.jugador.paisId) avisar(partida, hecho, r === 'mal');
}

/** La parte de lo que acaba dando que ya se nota (tanto por uno). */
export const notado = (p: Proyecto, fecha: string): number =>
  p.termina ? entre(meses(p.termina, fecha) / FIN[p.fin].tarda, 0, 1) : 0;

/** Lo que da al Estado y lo que le cuesta hoy un préstamo (dólares, al ritmo de un año). */
export function cuentasDe(
  p: Proyecto,
  presupuesto: PresupuestoPais,
  fecha: string,
): { recauda: number; cuesta: number } {
  return {
    recauda: p.rinde * notado(p, fecha) * totalIngresos(presupuesto),
    cuesta: p.gastado * p.tipo + p.mantener,
  };
}

/** Para qué pide dinero un Gobierno de la IA: lo que peor está, casi siempre; a veces, para gustar. */
function finDeLaIa(estado: PaisConDatos, azar: Azar): Fin {
  if (azar.probabilidad(config.ia.corriente[estado.postura ?? 'prudente'])) return 'corriente';
  const pesos = FINES.map(
    (fin) => FIN[fin].peso * Math.exp((50 - servicioDe(estado, FIN[fin].ministerio)) / 60),
  );
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  return FINES.find((_, i) => (resto -= pesos[i]!) < 0) ?? 'obras';
}

/**
 * Sistema de los préstamos con un fin: cada mes, después de Hacienda. Terminan las obras que tocan, se
 * apunta lo que da y lo que cuesta cada préstamo, y la IA pide alguno.
 */
export const sistemaProyectos: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado)) continue;
      const { presupuesto, mercado } = estado;
      for (const p of presupuesto.proyectos ?? []) {
        if (p.termina !== undefined) continue;
        if ((p.parada ?? 0) >= config.paradaMaxima) p.abandonada = true;
        if (p.quedan <= 0 || p.abandonada) terminar(partida, pais, p, fecha, azar);
      }
      for (const p of presupuesto.proyectos ?? []) {
        const { recauda, cuesta } = cuentasDe(p, presupuesto, fecha);
        p.ganado += recauda / 12;
        p.pagado += cuesta / 12;
      }
      if (pais === partida.jugador.paisId || !mercado || mercado.programa) continue;
      if (mercado.prima > config.ia.primaMaxima || ayudaActiva(mercado.ayuda)) continue;
      if (presupuesto.proyectos?.some(enObras)) continue;
      if (!azar.probabilidad(config.ia.alAnio / 12)) continue;
      const [min, max] = config.ia.parte as [number, number];
      const parte = min + (max - min) * azar.siguiente();
      pedirPrestamo(partida, pais, finDeLaIa(estado, azar), parte * totalIngresos(presupuesto));
      // (De los más antiguos ya no hace falta acordarse.)
      presupuesto.proyectos = presupuesto.proyectos?.slice(-config.recuerda);
    }
  }
};
