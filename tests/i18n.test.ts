import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n';
import es from '../src/i18n/es.json';

/** Todos los textos de una parte del archivo, cada uno con su clave delante. */
function textosDe(objeto: object, ruta: string): string[] {
  return Object.entries(objeto).flatMap(([clave, valor]) =>
    typeof valor === 'string'
      ? [`${ruta}.${clave}: ${valor}`]
      : textosDe(valor as object, `${ruta}.${clave}`),
  );
}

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
    const textos = textosDe(es.juego, 'juego');
    const prohibido =
      /[Ee]stimad[oa]|[Ee]stimaci|dato real|datos reales|inventad|Banco Mundial|OCDE|Wikidata|Eurostat|no hay dato|\*/;
    // (El Banco Mundial es también una de las organizaciones de la Fase 61: ahí se puede nombrar.)
    const permitido = /^juego\.organizaciones\.orgs\.bancoMundial\./;
    expect(textos.filter((x) => prohibido.test(x) && !permitido.test(x))).toEqual([]);
  });

  it('trato impersonal y sin expresiones coloquiales (ajuste f25-a1; guía en el GDD, 7.2)', () => {
    const textos = Object.entries(es).flatMap(([parte, valor]) => textosDe(valor, parte));
    const tuteo =
      /(?<![\p{L}])(tú|tu|tus|te|ti|contigo|has|puedes|podrás|tienes|quieres|debes|eres|estás|elige|pulsa|haz|mira|escribe|arrastra|decides|gobiernas|recaudas|[\p{L}]{3,}(?:arás|erás|irás)|[\p{L}]{3,}[ai]ste)(?![\p{L}])/iu;
    const coloquial =
      /(?<![\p{L}])(la gente|mandar|manda|tumba|de momento|dinero de más|sin tocar nada|no dan abasto|bola de nieve|se dispara|se disparan|desbocada|papeles|un montón|echan el cierre)(?![\p{L}])/iu;
    const permitidos = /: Desgaste|existe|consiste/;
    const texto = (x: string): string => x.slice(x.indexOf(': '));
    expect(textos.filter((x) => tuteo.test(texto(x)) && !permitidos.test(x))).toEqual([]);
    expect(textos.filter((x) => coloquial.test(texto(x)))).toEqual([]);
  });
});
