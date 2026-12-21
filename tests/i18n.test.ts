import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n';
import es from '../src/i18n/es.json';

describe('textos de la interfaz (i18n)', () => {
  it('devuelve el texto de una clave existente', () => {
    expect(t('comun.titulo')).toBe('Geopolítica 2010');
  });

  it('sustituye los parámetros entre llaves', () => {
    expect(t('comun.nuevaVersion', { version: 'v0.2.0' })).toBe('Hay una versión nueva: v0.2.0.');
  });

  it('devuelve la clave si el texto no existe, para que el fallo se vea', () => {
    expect(t('no.existe')).toBe('no.existe');
    expect(t('comun')).toBe('comun');
  });

  it('el juego no dice qué datos son reales, cuáles se inventan ni de dónde salen (ajuste f20-a3)', () => {
    const textos: string[] = [];
    const recorrer = (objeto: object, ruta: string): void => {
      for (const [clave, valor] of Object.entries(objeto)) {
        if (typeof valor === 'string') textos.push(`${ruta}.${clave}: ${valor}`);
        else recorrer(valor as object, `${ruta}.${clave}`);
      }
    };
    recorrer(es.juego, 'juego');
    const prohibido =
      /[Ee]stimad[oa]|[Ee]stimaci|dato real|datos reales|inventad|Banco Mundial|OCDE|Wikidata|Eurostat|no hay dato|\*/;
    expect(textos.filter((texto) => prohibido.test(texto))).toEqual([]);
  });
});
