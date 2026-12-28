/**
 * Personas inventadas (tarea f29-t1): de un número (su semilla) salen siempre el mismo nombre, el
 * mismo sexo, la misma edad y las mismas ideas. Así una partida guarda un número y no una ficha, y
 * el retrato es siempre el de la misma persona. Los nombres son los que se usan en cada país
 * (config/nombres.json).
 *
 * Motor puro, sin interfaz.
 */
import { crearAzar, type Azar } from './azar';
import config from './config/nombres.json';

export interface Persona {
  nombre: string;
  sexo: 'h' | 'm';
  /** Año en que nació. */
  nacimiento: number;
  /** De −2 (izquierda) a 2 (derecha). */
  ideologia: number;
}

interface Grupo {
  mujeres: number;
  apellidoDelante: boolean;
  dosApellidos: boolean;
  hombre: string[];
  mujer: string[];
  apellidos: string[];
}

const GRUPOS = new Map<string, Grupo>();
for (const datos of Object.values(config.grupos)) {
  const grupo: Grupo = {
    mujeres: datos.mujeres,
    apellidoDelante: 'apellidoDelante' in datos,
    dosApellidos: 'dosApellidos' in datos,
    hombre: datos.hombre.split(' '),
    mujer: datos.mujer.split(' '),
    apellidos: datos.apellidos.split(' '),
  };
  for (const pais of datos.paises.split(' ')) GRUPOS.set(pais, grupo);
}
const GENERAL = GRUPOS.get('GBR')!;

/** ¿Hay nombres propios de este país? */
export const tieneNombres = (pais: string): boolean => GRUPOS.has(pais);

/** Los apellidos de un país. */
export const apellidosDe = (pais: string): readonly string[] =>
  (GRUPOS.get(pais) ?? GENERAL).apellidos;

/** Un número a partir de un texto (siempre el mismo), para sembrar el azar. */
export function numeroDe(texto: string): number {
  let n = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    n ^= texto.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return (n >>> 1) + 1;
}

const conocidas = new Map<string, Persona>();

/** La persona de un país que sale de una semilla. */
export function personaDe(pais: string, semilla: number): Persona {
  const clave = `${pais}-${semilla}`;
  const conocida = conocidas.get(clave);
  if (conocida) return conocida;
  const azar: Azar = crearAzar(semilla);
  const grupo = GRUPOS.get(pais) ?? GENERAL;
  const sexo = azar.probabilidad(grupo.mujeres) ? 'm' : 'h';
  const propio = azar.elegir(sexo === 'm' ? grupo.mujer : grupo.hombre);
  const apellido = azar.elegir(grupo.apellidos);
  const segundo = azar.elegir(grupo.apellidos.filter((a) => a !== apellido));
  const persona: Persona = {
    nombre: grupo.apellidoDelante
      ? `${apellido} ${propio}`
      : grupo.dosApellidos
        ? `${propio} ${apellido} ${segundo}`
        : `${propio} ${apellido}`,
    sexo,
    nacimiento: 2010 - azar.entero(38, 67),
    ideologia: Math.max(-2, Math.min(2, Math.round(azar.normal(0, 1.1)))) || 0,
  };
  if (conocidas.size > 5000) conocidas.clear();
  conocidas.set(clave, persona);
  return persona;
}
