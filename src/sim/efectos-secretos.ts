/**
 * Lo que cambia en el propio país mientras hace efecto una operación secreta (Fase 60): si se vigila a la oposición o si se
 * presiona a la prensa. Está aparte para que lo puedan usar los acontecimientos y el Parlamento. Parámetros en
 * config/operaciones-secretas.json. Motor puro, sin interfaz.
 */
import config from './config/operaciones-secretas.json';
import type { Secretos } from './secretos';

type ConSecretos = { secretos?: Pick<Secretos, 'efectos'> };
const { vigilarOposicion: V, callarPrensa: C } = config.gana;
const dura = ({ secretos }: ConSecretos, tipo: string): boolean =>
  !!secretos?.efectos?.some((x) => x.tipo === tipo);

/** Lo que pesan las malas noticias (1, como siempre). */
export const pesanLasNoticias = (estado: ConSecretos): number =>
  dura(estado, 'callarPrensa') ? C.noticias : 1;
/** Las protestas que hay (1, como siempre). */
export const protestasVigiladas = (estado: ConSecretos): number =>
  dura(estado, 'vigilarOposicion') ? V.protestas : 1;
/** Los votos que se consiguen por saber lo que prepara la oposición (tanto por uno). */
export const votosPorVigilar = (estado: ConSecretos): number =>
  dura(estado, 'vigilarOposicion') ? V.votos : 0;
