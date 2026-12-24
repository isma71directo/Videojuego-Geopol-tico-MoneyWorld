// @vitest-environment happy-dom
/** Política › Población › Migración: las palancas, su efecto previsto y la ley (tarea f35-t2). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import type { AccionGobierno } from '../src/sim/gobierno';
import { decidirGobierno } from '../src/sim/gobierno';
import { votarMigracion } from '../src/sim/ley-migracion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { nombreConvivencia, vistaMigracion } from '../src/ui/migracion-vista';
import { contenidoVotacion } from '../src/ui/parlamento-vista';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 7;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    {
      paisId,
      dificultad: 'normal',
      eventosHistoricos: true,
      semilla: semilla++,
      finPorQuiebra: true,
    },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ');

function montar(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const { paisId } = partida.jugador;
  const vista = vistaMigracion({
    partida,
    decidir,
    origenes: paises[paisId]!.demografia.origenes,
    nombreDe: (id) => paises[id]?.nombre ?? id,
  });
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    decidir,
    mover(palanca: string, valor: number) {
      const mando = elemento.querySelector<HTMLInputElement>(`[data-foco="palanca-${palanca}"]`)!;
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input'));
      mando.dispatchEvent(new Event('change'));
    },
    fila: (medida: string) =>
      texto(elemento.querySelector(`.migracion__tabla [data-medida="${medida}"]`)),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
  };
}

describe('Política › Población › Migración', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('enseña cuántos llegan, cómo entran y de dónde proceden', () => {
    const { elemento, fila, boton } = montar(nueva());
    expect(texto(elemento.querySelector('.poblacion__cifras'))).toMatch(
      /Llegan al año\s*305 mil.*Extranjeros\s*13,4 %.*Convivencia\s*60 · normal/,
    );
    expect(texto(elemento)).toContain('Marruecos12 %');
    expect(elemento.querySelectorAll('[type="range"]')).toHaveLength(5);
    // (Sin cambios, solo se ve lo que pasará si no se hace nada.)
    expect(fila('paro')).toMatch(/^Paro\d+(,\d)? %—$/);
    expect(boton('presentar-migracion')).toBeNull();
  });

  it('al mover una palanca se ve su efecto y cómo se votaría; al presentarla, queda en trámite', () => {
    const partida = nueva();
    const { decidir, mover, fila, boton, elemento, vista } = montar(partida);
    mover('entradas', 540_000);
    expect(fila('llegadas')).toMatch(/\+\d+ mil$/);
    expect(fila('saldo')).toMatch(/−[\d.]+ M\$−[\d.]+ M\$−[\d.]+ M\$$/);
    expect(texto(elemento.querySelector('.votos'))).toContain('Probabilidad');
    // Volver a lo de ahora quita el cambio.
    mover('entradas', 270_000);
    expect(boton('presentar-migracion')).toBeNull();
    mover('asilo', 0.6);
    boton('regularizar-0.5')!.click();
    boton('presentar-migracion')!.click();
    expect(decidir).toHaveBeenCalledTimes(1);
    const accion = decidir.mock.calls[0]![0] as Extract<AccionGobierno, { tipo: 'migracion' }>;
    expect(accion.cambio.asilo).toBeCloseTo(0.6, 5);
    expect(accion.cambio.regularizar).toBe(0.5);
    vista.actualizar();
    expect(texto(elemento)).toContain('La ley está en trámite');
    expect(texto(elemento.querySelector('.gob__tramite'))).toMatch(
      /Ley de migración.*Asilo aceptado: de 35 % a 60 %.*Regularización de \d{3}\.\d{3} personas/,
    );
    const mando = elemento.querySelector<HTMLInputElement>('[data-foco="palanca-entradas"]')!;
    expect(mando.disabled).toBe(true);
  });

  it('donde no se vota, se aprueba por decreto; y los cambios se pueden deshacer', () => {
    const { mover, boton, elemento, vista } = montar(nueva('CHN'));
    mover('trabajo', 0.8);
    expect(texto(boton('presentar-migracion'))).toBe('Aprobar la ley por decreto');
    boton('deshacer-migracion')!.click();
    expect(boton('presentar-migracion')).toBeNull();
    mover('trabajo', 0.8);
    boton('presentar-migracion')!.click();
    vista.actualizar();
    expect(texto(elemento)).toContain('Se puede presentar otra a partir del 1 de julio de 2010');
  });

  it('cuenta la ley con sus cambios en la votación y en las noticias', () => {
    const partida = nueva();
    const hecho = votarMigracion(
      partida,
      'ESP',
      { entradas: 100_000, integracion: 2 },
      crearAzar(3),
    )!;
    const ventana = document.createElement('div');
    ventana.append(...(contenidoVotacion(hecho).filter(Boolean) as Node[]));
    expect(texto(ventana)).toMatch(
      /Ley de migración.*Entradas al año: de 270\.000 a 100\.000.*integración: de 100 %/,
    );
    expect(titularDe(hecho)).toMatch(/migración|extranjeros/);
    expect(cifrasDe(hecho).map(({ id }) => id)).toContain('votos');
  });

  it('dice con palabras cómo va la convivencia', () => {
    expect([80, 60, 45, 20].map(nombreConvivencia)).toEqual(['buena', 'normal', 'tensa', 'mala']);
  });
});
