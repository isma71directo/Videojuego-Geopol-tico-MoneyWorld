/** Quién es cada personaje de las reuniones (tarea f34-t1): su nombre, su cargo y su retrato. */
import { rasgosDe, svgRetrato, type Expresion, type Rasgos } from '../av/retratos';
import type { NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import type { Caracter, ClasePersonaje, Personaje } from '../sim/personajes';
import { personaDe } from '../sim/personas';
import { el } from './dom';
import { nombrePais } from './hechos-vista';
import { cargoDe, datosDelPais, liderDe } from './nombres-gobierno';

const c = 'juego.reuniones';

export const ICONO_CLASE: Readonly<Record<ClasePersonaje, NombreIcono>> = {
  sindicatos: 'megafono',
  empresarios: 'maleta',
  oposicion: 'urna',
  prensa: 'microfono',
  regiones: 'regiones',
  ministro: 'ministros',
  lider: 'mundo',
};

export interface QuienEs {
  nombre: string;
  sexo: 'h' | 'm';
  /** «secretaria general de los sindicatos». */
  cargo: string;
  edad: number | null;
}

export function quienEs({ clase, pais, semilla, ministerio }: Personaje): QuienEs {
  if (clase === 'lider') {
    const lider = liderDe(pais);
    if (lider) {
      return { ...lider, sexo: lider.sexo ?? 'h' };
    }
  }
  const persona = personaDe(pais, semilla);
  return {
    nombre: persona.nombre,
    sexo: persona.sexo,
    edad: 2010 - persona.nacimiento,
    cargo: ministerio
      ? cargoDe(pais, ministerio, persona.sexo)
      : t(`${c}.cargos.${clase}.${persona.sexo}`, { pais: nombrePais(pais) }),
  };
}

export const nombreCaracter = (caracter: Caracter, sexo: 'h' | 'm'): string =>
  t(`${c}.caracteres.${caracter}.${sexo}`);

/** La ropa que distingue a cada uno. */
const ROPA: Partial<Record<ClasePersonaje, { h: Partial<Rasgos>; m?: Partial<Rasgos> }>> = {
  sindicatos: { h: { ropa: 'camisa', colorRopa: '#7d3b3b' }, m: { colorRopa: '#8a4040' } },
  prensa: { h: { ropa: 'chaqueta', colorRopa: '#4d4a44' }, m: { colorRopa: '#55524b' } },
};
const FONDO: Record<ClasePersonaje, string> = {
  sindicatos: '#4a2a2e',
  empresarios: '#25404a',
  oposicion: '#3d2f52',
  prensa: '#3f3b2c',
  regiones: '#2c4636',
  ministro: '#22324f',
  lider: '#2a3f5e',
};
const dibujados = new Map<string, string>();

/** Cómo es su retrato, con el gesto que tenga. */
export function rasgosDelPersonaje(personaje: Personaje, expresion?: Expresion): Rasgos {
  const { clase, pais, semilla, id } = personaje;
  const lider = clase === 'lider' ? liderDe(pais) : null;
  const quien = quienEs(personaje);
  return {
    ...rasgosDe({
      pais,
      ...datosDelPais(pais),
      sexo: lider ? lider.sexo : quien.sexo,
      edad: quien.edad,
      persona:
        lider?.persona ?? (clase === 'ministro' ? `ministro-${semilla}` : `${id}-${semilla}`),
    }),
    ...(ROPA[clase]?.[quien.sexo] ?? {}),
    ...(expresion ? { expresion } : {}),
  };
}

/** El retrato, ya dibujado. */
export function svgDelPersonaje(personaje: Personaje, expresion?: Expresion): string {
  const { clase, pais, semilla, id } = personaje;
  const lider = clase === 'lider' ? liderDe(pais) : null;
  const clave = `${lider?.persona ?? `${pais}-${id}-${semilla}`}-${expresion ?? ''}`;
  let svg = dibujados.get(clave);
  if (!svg) {
    svg = svgRetrato(rasgosDelPersonaje(personaje, expresion), FONDO[clase]);
    if (dibujados.size > 200) dibujados.clear();
    dibujados.set(clave, svg);
  }
  return svg;
}

export function retratoDelPersonaje(
  personaje: Personaje,
  clase = '',
  expresion?: Expresion,
): HTMLElement {
  const marco = el('span', {
    class: `gob__retrato ${clase}`,
    role: 'img',
    'aria-label': t('juego.mapa.pais.cargos.retrato', { nombre: quienEs(personaje).nombre }),
  });
  // (El SVG lo dibuja el propio juego, sin textos de fuera.)
  marco.innerHTML = svgDelPersonaje(personaje, expresion);
  return marco;
}
