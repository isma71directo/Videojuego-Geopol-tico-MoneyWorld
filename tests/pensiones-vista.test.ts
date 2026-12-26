// @vitest-environment happy-dom
/** Economía › Trabajo › Pensiones: las cifras, la proyección, el pacto y la votación (tarea f38-t1). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { votarPensiones } from '../src/sim/ley-pensiones';
import { pensionesEnTramite } from '../src/sim/medidas';
import { pactar } from '../src/sim/pactos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { olvidarCitar, prepararReuniones } from '../src/ui/citar-vista';
import { titularDe } from '../src/ui/hechos-vista';
import { contenidoVotacion } from '../src/ui/parlamento-vista';
import { vistaPensiones } from '../src/ui/pensiones-vista';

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
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function montar(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  prepararReuniones({ partida, decidir: vi.fn() });
  const vista = vistaPensiones({ partida, decidir });
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    decidir,
    mover(medida: string, valor: number) {
      const mando = elemento.querySelector<HTMLInputElement>(`[data-foco="palanca-${medida}"]`)!;
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input'));
      mando.dispatchEvent(new Event('change'));
    },
    fila: (medida: string) =>
      texto(elemento.querySelector(`.migracion__tabla [data-medida="${medida}"]`)),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
    pacto: (quien = '') =>
      texto(elemento.querySelector(quien ? `[data-quien="${quien}"]` : '.laboral__pacto')),
  };
}

describe('Economía › Trabajo › Pensiones', () => {
  beforeEach(() => {
    olvidarCitar();
    document.body.replaceChildren();
  });

  it('enseña el sistema de 2010 y los próximos veinte años, sin hablar del PIB', () => {
    const { elemento, fila, boton } = montar(nueva());
    expect(texto(elemento.querySelector('.poblacion__cifras'))).toMatch(
      /Pensionistas\s*7,\d M.*Trabajadores por pensionista\s*3,1.*Satisfacción de los mayores\s*50 de 100/,
    );
    expect(elemento.querySelectorAll('[type="range"]')).toHaveLength(5);
    expect(texto(elemento)).toContain('65 años');
    expect(texto(elemento)).toContain('El sistema en 2030');
    expect(elemento.querySelector('.grafico')).not.toBeNull();
    expect(texto(elemento)).not.toContain('PIB');
    expect(fila('gasto')).toMatch(/—$/);
    expect(boton('presentar-pensiones')).toBeNull();
    expect(elemento.querySelector('[data-ir="ministerio-trabajo/presupuesto"]')).not.toBeNull();
  });

  it('al retrasar la jubilación, compara la previsión y avisa de la huelga', () => {
    const { elemento, mover, fila, pacto, boton, decidir } = montar(nueva());
    mover('edad', 67);
    expect(texto(elemento)).toContain('Pensiones, con la reforma');
    expect(fila('gasto')).toMatch(/−\d+\.\d{3} M\$$/);
    expect(fila('animo')).toMatch(/−\d+$/);
    expect(pacto('sindicatos')).toMatch(/−\d/);
    expect(pacto('empresarios')).toMatch(/\+\d/);
    expect(pacto()).toMatch(/huelga/i);
    boton('reunirse-sindicatos')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'pensiones',
      cambio: { edad: 67 },
      borrador: true,
    });
  });

  it('se presenta con lo pactado y queda en trámite', () => {
    const partida = nueva();
    const una = montar(partida);
    una.mover('edad', 67);
    una.boton('reunirse-sindicatos')!.click();
    pactar(partida.paises.ESP!, 'pensiones', 'sindicatos', partida.fecha);
    una.vista.actualizar();
    expect(una.pacto('sindicatos')).toMatch(/hasta/);
    una.boton('presentar-pensiones')!.click();
    expect(pensionesEnTramite(partida.paises.ESP!.gabinete)?.pactos).toEqual(['sindicatos']);
    una.vista.actualizar();
    expect(texto(una.elemento)).toMatch(/pactada con los sindicatos/i);
  });

  it('la ventana de la votación dice qué ha cambiado', () => {
    const partida = nueva();
    partida.paises.ESP!.camara!.vota = false;
    votarPensiones(partida, 'ESP', { edad: 67, ahorro: 0.02 }, crearAzar(1));
    const hecho = partida.paises.ESP!.historial!.find((x) => x.pensiones)!;
    expect(titularDe(hecho)).toMatch(/reforma las pensiones para gastar menos/);
    const caja = document.createElement('div');
    caja.append(...contenidoVotacion(hecho).filter((x): x is HTMLElement => !!x));
    const ventana = texto(caja);
    expect(ventana).toContain('Edad de jubilación: de 65 años a 67 años');
    expect(ventana).toMatch(/Fondo de reserva: meter el 2\s?% de los ingresos/);
  });
});
