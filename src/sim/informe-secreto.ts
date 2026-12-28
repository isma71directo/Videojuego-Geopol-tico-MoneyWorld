/**
 * Lo que el servicio secreto sabe de cada país (Fase 60): según los contactos, su dinero, cómo está su Gobierno, lo que ayuda a
 * negociar con él, lo que prepara contra el país y su tecnología. Parámetros en config/secretos.json. Motor puro, sin interfaz.
 */
import { conDatos, riesgoDeProtestas } from './acontecimientos';
import config from './config/secretos.json';
import { presionariaEnUnAno } from './decidir-tension';
import { pibNominal } from './economia';
import { aprendeDe } from './pactos-paises';
import type { Partida } from './partida';
import { saldo, totalIngresos } from './presupuesto';
import { loQueAyuda, seSabe, type QueSeSabe } from './secretos';

export interface InformeSecreto {
  /** El dinero que tiene, su saldo al año y su deuda (en años de ingresos). */
  dinero?: { caja: number; saldo: number; deuda: number; quiebra: boolean };
  /** La popularidad de su Gobierno y la probabilidad de que haya protestas en un año. */
  gobierno?: { popularidad: number; protestas: number };
  /** Lo que ayuda al negociar: en un contrato, en un pacto y en un tratado. */
  negocia?: { contrato: number; pacto: number; tratado: number };
  /** La probabilidad de que en un año suba la presión contra el país. */
  planes?: { presion: number };
  /** Lo que valdría al año copiar su tecnología (dólares). */
  tecnologia?: { vale: number };
}
export function informeSecreto(partida: Partida, pais: string, en: string): InformeSecreto {
  const estado = partida.paises[en];
  if (!conDatos(estado)) return {};
  const sabe = (que: QueSeSabe): boolean => seSabe(partida, pais, en, que);
  const informe: InformeSecreto = {};
  const { presupuesto } = estado;
  if (sabe('dinero')) {
    const ingresos = Math.max(1, totalIngresos(presupuesto));
    informe.dinero = {
      caja: estado.tesoreria,
      saldo: saldo(presupuesto),
      deuda: presupuesto.deuda / ingresos,
      quiebra: !!estado.mercado?.quiebra,
    };
  }
  if (sabe('gobierno'))
    informe.gobierno = {
      popularidad: estado.popularidad,
      protestas: riesgoDeProtestas(en, estado),
    };
  if (sabe('negocia'))
    informe.negocia = {
      contrato: loQueAyuda(partida, pais, en, 'contrato'),
      pacto: loQueAyuda(partida, pais, en, 'pacto'),
      tratado: loQueAyuda(partida, pais, en, 'tratado'),
    };
  if (sabe('planes')) informe.planes = { presion: presionariaEnUnAno(partida, en, pais) };
  const propio = partida.paises[pais];
  if (sabe('tecnologia') && conDatos(propio))
    informe.tecnologia = { vale: loQueSeCopia(partida, pais, en) * pibNominal(propio.economia) };
  return informe;
}
/** Lo que crecería la producción con la tecnología de otro país (tanto por uno): más, si es más rico y grande. */
export const loQueSeCopia = (partida: Partida, pais: string, de: string): number =>
  config.copia * aprendeDe(partida, pais, de);
