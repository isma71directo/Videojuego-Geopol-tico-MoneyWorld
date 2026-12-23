/**
 * Lo que opina un ministro de una acción de su ministerio (tarea f33-t1; decisión del jugador,
 * 23/12/2026: solo da su opinión; siempre obedece). Cuenta con sus ideas, con las cuentas del Estado,
 * con lo que hace falta y con lo que cree que va a pasar. Uno poco competente se equivoca al calcularlo.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/acciones.json («opinion»).
 */
import { servicioDe, type PaisConDatos } from './acontecimientos';
import type { PrevisionAccion } from './acciones';
import { ACCION } from './acciones-datos';
import { crearAzar } from './azar';
import config from './config/acciones.json';
import { sumarMeses } from './efectos';
import { aprietoDe, miraLasCuentas } from './medidas';
import { competenciaDe } from './ministros';
import type { Partida } from './partida';
import { personaDe } from './personas';
import { totalIngresos } from './presupuesto';

const O = config.opinion;

/** («noUrge»: no tiene nada en contra, pero tampoco la ve necesaria.) */
export type MotivoOpinion = keyof typeof O.peso | 'noUrge';
export interface OpinionMinistro {
  /** A favor, con dudas o en contra. */
  acuerdo: 'favor' | 'dudas' | 'contra';
  /** Por qué: lo que más pesa, primero. */
  motivos: MotivoOpinion[];
}

/** Lo que opina el ministro de algo que se va a ordenar. (Sin ministro, null.) */
export function opinionDelMinistro(
  partida: Pick<Partida, 'fecha' | 'paises'>,
  pais: string,
  prevision: PrevisionAccion,
): OpinionMinistro | null {
  const estado = partida.paises[pais] as PaisConDatos;
  const { accion } = prevision.pedido;
  const d = ACCION[accion];
  const ministro = estado.gabinete?.ministros[d.ministerio];
  if (!ministro) return null;
  const { fecha } = partida;
  const competencia = competenciaDe(ministro, fecha);
  const { ideologia } = personaDe(pais, ministro.semilla);
  // (Lo que calcula mal, siempre lo mismo en la misma acción.)
  const semilla = [...accion].reduce((n, letra) => n * 31 + letra.charCodeAt(0), ministro.semilla);
  const error = (crearAzar(semilla >>> 0).siguiente() * 2 - 1) * O.error * (1 - competencia / 100);
  const pesan: Partial<Record<keyof typeof O.peso, number>> = {};
  const distancia = Math.abs(d.signo - ideologia);
  if (Math.abs(d.signo) >= 1) {
    if (distancia <= O.cerca) pesan.ideas = 1;
    else if (distancia >= O.lejos) pesan.otrasIdeas = 1;
  }
  const parte = (prevision.coste + prevision.alAnio) / totalIngresos(estado.presupuesto);
  if (parte < O.barata) pesan.barata = 1;
  else {
    const aprieto = aprietoDe(estado) * miraLasCuentas(competencia) * (parte / O.cara);
    if (aprieto > 0.2) pesan.cuentas = Math.min(1.5, aprieto);
  }
  const { sale } = prevision;
  if (sale) {
    if (sale.mal + error > O.malDesde) pesan.saldraMal = 1;
    else if (sale.bien - error > O.bienDesde) pesan.saldraBien = 1;
  } else if (competencia >= O.vePorDelante) pesan.desgaste = 1;
  const desde = sumarMeses(fecha, -12);
  const haPasado = estado.historial?.some(
    (h) => h.fecha >= desde && (d.previene?.[h.tipo as keyof typeof d.previene] ?? 1) < 1,
  );
  if (d.clase === 'emergencia' || haPasado || servicioDe(estado, d.ministerio) < O.malServicio) {
    pesan.haceFalta = 1;
  }
  if (prevision.repite) pesan.repetida = 1;
  const puntos = (Object.entries(pesan) as [keyof typeof O.peso, number][]).map(
    ([motivo, cuanto]) => [motivo, cuanto * O.peso[motivo]] as const,
  );
  const total = puntos.reduce((t, [, p]) => t + p, 0);
  const acuerdo = total >= O.corte ? 'favor' : total <= -O.corte ? 'contra' : 'dudas';
  const motivos: MotivoOpinion[] = puntos
    .filter(([, p]) => acuerdo === 'dudas' || p > 0 === (acuerdo === 'favor'))
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 2)
    .map(([motivo]) => motivo);
  if (acuerdo === 'dudas' && puntos.every(([, p]) => p > 0)) {
    motivos.splice(0, 2, 'noUrge', ...motivos.slice(0, 1));
  }
  return { acuerdo, motivos };
}
