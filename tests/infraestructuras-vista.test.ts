// @vitest-environment happy-dom
/** La pestaña «Infraestructuras» de los ministerios y la ficha de cada región (Fase 42). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { TIPOS_INFRA } from '../src/sim/infraestructuras';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { Ministerio } from '../src/sim/presupuesto';
import { cifrasDe, iconoDe, lineasDe, titularDe } from '../src/ui/hechos-vista';
import {
  mirarInfra,
  nivelDelEstado,
  vistaInfraestructuras,
} from '../src/ui/infraestructuras-vista';
import { ICONO_INFRA } from '../src/ui/nombres-infraestructuras';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 31;
/** (Sin las obras de alta velocidad que España ya tenía en marcha.) */
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
  partida.paises[paisId]!.infraestructuras!.obras = [];
  return partida;
};
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function montar(partida: Partida, ministerio: Ministerio) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = vistaInfraestructuras({ partida, decidir }, ministerio);
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    decidir,
    mover(foco: string, valor: number) {
      const mando = elemento.querySelector<HTMLInputElement>(`[data-foco="${foco}"]`)!;
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input'));
      mando.dispatchEvent(new Event('change'));
    },
    fila: (medida: string) => elemento.querySelector(`table [data-medida="${medida}"]`),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
  };
}

describe('ministerio › Infraestructuras', () => {
  beforeEach(() => document.body.replaceChildren());

  it('enseña los hospitales de cada región, de los que están peor a los que están mejor', () => {
    const { elemento, boton } = montar(nueva(), 'sanidad');
    expect(texto(elemento)).not.toContain('juego.');
    expect(texto(elemento.querySelector('.infra__cabecera'))).toMatch(/Hospitales\s*7\d\d.*Camas/);
    const filas = [...elemento.querySelectorAll('.infra__tabla tbody tr')];
    expect(filas).toHaveLength(19);
    const estados = filas.map((f) => Number(texto(f.querySelector('.infra__estado'))));
    expect(estados).toEqual([...estados].sort((a, b) => a - b));
    boton('infra-orden-nombre')!.click();
    expect(texto(elemento.querySelector('.infra__tabla tbody tr'))).toContain('Andalucía');
    boton('infra-orden-estado')!.click();
  });

  it('prueba la conservación con su previsión antes de aplicarla', () => {
    const partida = nueva();
    const { elemento, mover, fila, boton, decidir } = montar(partida, 'justicia');
    expect(texto(elemento)).toContain('Prisiones');
    expect(boton('conservar-aplicar')).toBeNull();
    mover('conservar-prisiones', 0);
    const celdas = [...fila('estado')!.querySelectorAll('td')];
    expect(celdas).toHaveLength(4);
    expect(celdas.slice(1).every((c) => c.dataset.tono === 'mal')).toBe(true);
    expect(texto(fila('coste')!.querySelector('td'))).toBe('0 $');
    boton('conservar-aplicar')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'infraestructuras',
      accion: { tipo: 'conservar', cambio: { prisiones: 0 } },
    });
    expect(partida.paises.ESP!.infraestructuras!.conserva.prisiones).toBe(0);
    const hecho = partida.paises.ESP!.historial!.at(-1)!;
    expect(titularDe(hecho)).toContain('conservar sus infraestructuras');
    expect(lineasDe(hecho).join(' ')).toContain('prisiones');
    expect(cifrasDe(hecho).find(({ id }) => id === 'conserva-prisiones')!.valor).toBe(
      '100 % → 0 %',
    );
  });

  it('repara las de una región, y se ve la obra', () => {
    const partida = nueva();
    const { elemento, boton } = montar(partida, 'interior');
    boton('infra-ESP-galicia')!.click();
    const detalle = (): string => texto(elemento.querySelector('.infra__detalle'));
    expect(detalle()).toMatch(/Coste.*M\$.*Duración.*meses.*→ 93/);
    boton('obra-empezar')!.click();
    expect(detalle()).toMatch(/En obras.*Fin previsto/);
    expect(elemento.querySelector('[data-region="ESP-galicia"] .infra__obra')).not.toBeNull();
    const hecho = partida.paises.ESP!.historial!.at(-1)!;
    expect(titularDe(hecho)).toMatch(/empieza a reparar las comisarías de Galicia/);
    expect(iconoDe(hecho.tipo)).toBe('grua');
    // Las demás que caben, de una vez.
    boton('reparar-peores')!.click();
    expect(partida.paises.ESP!.infraestructuras!.obras).toHaveLength(5);
    expect(boton('reparar-peores')).toBeNull();
    expect(boton('infra-ESP-andalucia')).not.toBeNull();
  });

  it('un ministerio con dos tipos deja elegir, y se llega al que se pide', () => {
    const partida = nueva('PRT');
    mirarInfra(partida, 'universidades');
    const { elemento } = montar(partida, 'educacion');
    expect(texto(elemento.querySelector('.infra__cabecera'))).toContain('Universidades');
    elemento.querySelector<HTMLButtonElement>('[data-parte="colegios"]')!.click();
    expect(texto(elemento.querySelector('.infra__cabecera'))).toContain('Colegios');
  });

  it('cada tipo tiene su icono, y el estado, su nombre', () => {
    expect(new Set(TIPOS_INFRA.map((tipo) => ICONO_INFRA[tipo])).size).toBe(TIPOS_INFRA.length);
    expect([20, 40, 60, 80].map(nivelDelEstado)).toEqual(['ruina', 'malo', 'regular', 'bueno']);
  });
});
