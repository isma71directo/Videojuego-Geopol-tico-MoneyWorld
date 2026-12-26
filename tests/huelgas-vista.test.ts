// @vitest-environment happy-dom
/** Economía › Trabajo › Huelgas: lo que pararía, lo que se puede hacer y las últimas (tarea f38-t2). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { escenaHuelga, type DatosEscenaHuelga } from '../src/av/escena-huelga';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { ALCANCES, convocar, empezarHuelga, huelgasDe, type Huelga } from '../src/sim/huelgas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { olvidarCitar, prepararReuniones } from '../src/ui/citar-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { lineasDe, SONIDO_TIPO, titularDe } from '../src/ui/hechos-vista';
import { vistaHuelgas } from '../src/ui/huelgas-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 7;
const nueva = (): Partida =>
  crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;
const suyo = (partida: Partida): PaisConDatos => partida.paises.ESP as PaisConDatos;
const deTransportes = (partida: Partida): Huelga =>
  convocar(partida, { motivo: 'salarios', alcance: 'transportes' }, siempre(0.5))!;

function montar(partida: Partida, azar = siempre(0)) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, azar);
  });
  prepararReuniones({ partida, decidir: vi.fn() });
  const vista = vistaHuelgas({ partida, decidir });
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    decidir,
    opcion: (cual: string) => elemento.querySelector(`[data-opcion="${cual}"]`),
  };
}

describe('Economía › Trabajo › Huelgas', () => {
  beforeEach(() => {
    olvidarCitar();
    document.body.replaceChildren();
  });

  it('sin huelgas, dice el riesgo y cómo reducirlo', () => {
    const { elemento } = montar(nueva());
    expect(texto(elemento)).toMatch(/Riesgo de huelga en un año\s*\d+ %/);
    expect(texto(elemento)).toContain('No hay ninguna huelga convocada');
    expect(elemento.querySelector('[data-foco="reunirse-sindicatos"]')).not.toBeNull();
  });

  it('con una, enseña el día, el seguimiento, el coste y las cuatro salidas', () => {
    const partida = nueva();
    const huelga = deTransportes(partida);
    const { elemento, opcion } = montar(partida);
    const tarjeta = texto(elemento.querySelector('.huelga'));
    expect(tarjeta).toContain('Huelga de transportes');
    expect(tarjeta).toMatch(/Del \d+ de enero al \d+ de enero de 2010/);
    expect(tarjeta).toMatch(/Faltan \d+ días/);
    expect(tarjeta).toMatch(/Coste para el país\s*\d+ M\$/);
    expect(texto(opcion('ceder'))).toMatch(/Se suben los sueldos del sector: \d+ M\$ más cada año/);
    expect(texto(opcion('prohibir'))).toMatch(/−4,2 puntos de popularidad/);
    expect(opcion('reunirse')!.querySelector('button')).not.toBeNull();
    // Y está en la agenda, con su enlace.
    expect(entradasDe(partida)).toContainEqual(
      expect.objectContaining({
        texto: 'Huelga de transportes',
        desde: huelga.fecha,
        ir: 'trabajo/huelgas',
      }),
    );
  });

  it('los servicios mínimos se mueven, avisan si son excesivos y se ordenan al soltar', () => {
    const partida = nueva();
    const huelga = deTransportes(partida);
    const { elemento, decidir } = montar(partida);
    const antes = texto(elemento.querySelector('.huelga__efecto'));
    const mando = elemento.querySelector<HTMLInputElement>(`[data-foco="servicios-${huelga.id}"]`)!;
    mando.value = '0.7';
    mando.dispatchEvent(new Event('input'));
    expect(texto(elemento.querySelector('.huelga__efecto'))).not.toBe(antes);
    expect(texto(elemento)).toContain('un 40 % de probabilidad de que un tribunal los anule');
    expect(decidir).not.toHaveBeenCalled();
    mando.dispatchEvent(new Event('change'));
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'huelga',
      id: huelga.id,
      decision: { haz: 'servicios', nivel: 0.7 },
    });
    expect(huelga.servicios).toBe(0.7);
  });

  it('tras la campaña o la prohibición, cambia lo que se puede hacer', () => {
    const partida = nueva();
    const huelga = deTransportes(partida);
    const { vista, elemento, opcion } = montar(partida);
    opcion('campana')!.querySelector('button')!.click();
    vista.actualizar();
    expect(texto(opcion('campana'))).toContain('La campaña ha convencido');
    expect(opcion('campana')!.querySelector('button')).toBeNull();
    opcion('prohibir')!.querySelector('button')!.click();
    vista.actualizar();
    expect(huelga.prohibida).toBe(true);
    expect(elemento.querySelector('.huelga__opciones')).toBeNull();
    expect(texto(elemento)).toContain('La huelga está prohibida, pero los sindicatos la mantienen');
  });

  it('al ceder, queda como desconvocada; al hacerse, con su seguimiento', () => {
    const partida = nueva();
    deTransportes(partida);
    const { vista, elemento, opcion } = montar(partida);
    opcion('ceder')!.querySelector('button')!.click();
    vista.actualizar();
    expect(huelgasDe(suyo(partida))).toHaveLength(0);
    expect(texto(elemento)).toMatch(/Huelga de transportes desconvocada en/);
    const hecho = empezarHuelga(partida, deTransportes(partida), siempre(0.99))!;
    expect(titularDe(hecho)).toMatch(/^Huelga de transportes en/);
    expect(lineasDe(hecho).join(' ')).toMatch(/La ha seguido el \d+ % de los trabajadores/);
    vista.actualizar();
    expect(texto(elemento.querySelector('.huelga__ultimas'))).toMatch(/Seguimiento: \d+ %/);
  });
});

describe('La calle el día de la huelga (tarea f38-t3)', () => {
  it('cambia con cada alcance y hay más gente cuanto más se sigue', () => {
    const dibujos = ALCANCES.map((alcance) =>
      escenaHuelga({ pais: 'ESP', alcance, apoyo: 0.5 })
        .querySelector('.escena-huelga__lugar')!
        .getAttribute('d'),
    );
    expect(new Set(dibujos).size).toBe(ALCANCES.length);
    const gente = (datos: Partial<DatosEscenaHuelga>): number =>
      escenaHuelga({ pais: 'ESP', alcance: 'general', apoyo: 0.5, ...datos }).querySelectorAll(
        '.escena-huelga__persona',
      ).length;
    expect(gente({ apoyo: 0.9 })).toBeGreaterThan(gente({ apoyo: 0.3 }));
    expect(gente({ convocada: true })).toBeLessThan(gente({}));
    expect(gente({ apoyo: 0 })).toBe(3);
  });

  it('sale en la convocatoria, y las huelgas tienen su sonido', () => {
    const partida = nueva();
    deTransportes(partida);
    const { elemento } = montar(partida);
    expect(elemento.querySelector('.escena-huelga')!.getAttribute('data-momento')).toBe(
      'convocada',
    );
    expect(SONIDO_TIPO.huelga).toBe('alertaHuelga');
    expect(SONIDO_TIPO.huelgaConvocada).toBe('alertaConvocatoria');
  });
});
