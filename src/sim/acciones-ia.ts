/**
 * Las acciones que ordena la IA (tarea f33-t3): las mismas que el jugador, con el mismo coste y el
 * mismo riesgo. Cada Gobierno elige según lo que le pasa, lo que opina quien lleva el ministerio y las
 * cuentas del Estado; uno poco competente se equivoca más y tarda más en retirar lo que desgasta.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/acciones.json («ia»).
 */
import { conDatos, type PaisConDatos } from './acontecimientos';
import {
  desgaste,
  duraciones,
  motivoDe,
  ordenarAccion,
  preverAccion,
  retirarAccion,
  type PedidoAccion,
  type PrevisionAccion,
} from './acciones';
import { ACCION, ACCIONES, enMarcha, type Accion } from './acciones-datos';
import type { Azar } from './azar';
import config from './config/acciones.json';
import { tutelado } from './decisiones-ia';
import { aprietoDe, miraLasCuentas } from './medidas';
import { competenciaDe } from './ministros';
import type { Sistema } from './motor';
import { opinionDelMinistro } from './opinion-ministro';
import type { Partida } from './partida';
import { totalIngresos, type Ministerio } from './presupuesto';

const I = config.ia;
const DE_EMERGENCIA = ACCIONES.filter((a) => ACCION[a].clase === 'emergencia');
const LAS_DEMAS = ACCIONES.filter((a) => ACCION[a].clase !== 'emergencia');

/** Lo competente que es quien lleva un ministerio (de 0 a 1). */
const sabe = (estado: PaisConDatos, m: Ministerio, fecha: string): number => {
  const ministro = estado.gabinete?.ministros[m];
  return ministro ? competenciaDe(ministro, fecha) / 100 : 0.3;
};
/** Cuánto pesan las cuentas en lo que se decide: nada si no falta dinero o si nadie las mira. */
const apuro = (estado: PaisConDatos, fecha: string): number =>
  tutelado(estado.mercado)
    ? 2
    : aprietoDe(estado) * miraLasCuentas(100 * sabe(estado, 'economia', fecha));

/** Lo que atrae una acción a un Gobierno: lo que le resuelve y lo que opina el ministro. */
export function loQueAtrae(
  partida: Pick<Partida, 'fecha' | 'paises'>,
  pais: string,
  p: PrevisionAccion,
): number {
  const { economia, popularidad } = partida.paises[pais] as PaisConDatos;
  const { da } = ACCION[p.pedido.accion];
  const opina = opinionDelMinistro(partida, pais, p)?.acuerdo;
  const falta = Math.max(0, I.popularidad - popularidad) / I.popularidad;
  return (
    (opina ? I.opina[opina] : 0) +
    I.porPopularidad * falta * (da.popularidad ?? 0) +
    (economia.inflacion > I.inflacion && (da.precios ?? 0) < 0 ? I.porSituacion : 0) +
    (economia.paro > I.paro && (da.paro ?? 0) < 0 ? I.porSituacion : 0)
  );
}

/** Busca algo que ordenar entre unas cuantas acciones y lo ordena, si alguna convence. */
function ordenarAlgo(partida: Partida, pais: string, azar: Azar): Accion | null {
  const estado = partida.paises[pais] as PaisConDatos;
  const { fecha } = partida;
  const ingresos = totalIngresos(estado.presupuesto);
  const alAnio = (estado.acciones ?? []).filter(enMarcha).reduce((t, a) => t + a.alAnio, 0);
  // (Con las cuentas mal, menos dinero para esto.)
  const queda = ingresos * I.tope * Math.max(0, 1 - apuro(estado, fecha)) - alAnio;
  let mejor: { pedido: PedidoAccion; vale: number } | null = null;
  for (const accion of azar.barajar(LAS_DEMAS).slice(0, I.mira)) {
    const { normal } = duraciones(accion);
    const pedido = { accion, tamano: azar.elegir(I.tamanos), dura: normal };
    const p = preverAccion(partida, pais, pedido);
    if (!p || p.impedimento || p.coste + p.alAnio > queda) continue;
    const seEquivoca = I.error * (1 - sabe(estado, ACCION[accion].ministerio, fecha));
    const vale = loQueAtrae(partida, pais, p) + seEquivoca * azar.normal();
    if (vale > (mejor?.vale ?? I.convence)) mejor = { pedido, vale };
  }
  return mejor && ordenarAccion(partida, pais, mejor.pedido);
}

/** Ante algo grave, alguna de las acciones de emergencia que sirven. */
function responder(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais] as PaisConDatos;
  if (!estado.historial?.length) return;
  if (!azar.probabilidad(I.emergencia)) return;
  const posibles = DE_EMERGENCIA.filter((accion) => {
    // (Una por cada suceso; ante lo más grave, las que hagan falta.)
    const motivo = motivoDe(estado, accion, partida.fecha);
    return (
      motivo !== null &&
      (motivo.intensidad >= I.muyGrave || !estado.acciones?.some((a) => a.hecho === motivo.id))
    );
  });
  if (posibles.length === 0) return;
  const accion = azar.elegir(posibles);
  ordenarAccion(partida, pais, { accion, tamano: 1, dura: duraciones(accion).normal });
}

/** Deja lo que ya no compensa: un programa, si falta dinero; una intervención, si desgasta mucho. */
function dejar(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais] as PaisConDatos;
  const { fecha } = partida;
  const activas = (estado.acciones ?? []).filter(enMarcha);
  const de = (clase: string): Accion[] => activas.filter((a) => ACCION[a.tipo].clase === clase);
  const [caro] = de('programa').sort((a, b) => b.alAnio - a.alAnio);
  if (caro && apuro(estado, fecha) > 1 && azar.probabilidad(I.cancela)) {
    retirarAccion(partida, pais, caro.id);
  }
  for (const a of de('intervencion')) {
    const ve = sabe(estado, ACCION[a.tipo].ministerio as Ministerio, fecha);
    if (desgaste(a, fecha) >= I.aguanta && azar.probabilidad(I.retira * ve)) {
      retirarAccion(partida, pais, a.id);
    }
  }
}

/** Sistema de las acciones de la IA: cada mes. (En el país del jugador decide el jugador.) */
export const sistemaAccionesIa: Sistema = (pasos, partida, azar) => {
  for (const { ritmo } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (pais === partida.jugador.paisId || !conDatos(estado)) continue;
      dejar(partida, pais, azar);
      responder(partida, pais, azar);
      if (azar.probabilidad(I.alAnio / 12)) ordenarAlgo(partida, pais, azar);
    }
  }
};
