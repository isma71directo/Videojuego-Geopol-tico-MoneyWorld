// @vitest-environment happy-dom
/** Diplomacia › Acciones y Cumbres (Fase 59, tarea f59-t1): lo que se ve antes de decidir y lo que se manda. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import {
  decidirDiplomacia,
  type AccionDiplomacia,
  type HechoDiplomacia,
} from '../src/sim/decidir-diplomacia';
import { embajadaDe, embajadaDe2010, preverEmbajada } from '../src/sim/embajadas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { MOTIVOS_VISITA, TEMAS_CUMBRE } from '../src/sim/viajes';
import { vistaAccionesDiplomaticas, vistaVisitas } from '../src/ui/acciones-diplomacia-vista';
import { vistaCumbres } from '../src/ui/cumbres-vista';
import { mirarRelacion } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 59 },
  conjunto.paises,
  gobiernos,
);
const SIN = Object.keys(base.paises).find(
  (id) => !embajadaDe2010('ESP', id) && preverEmbajada(base, 'ESP', id, 1).no === null,
)!;
let n = 0;
const nueva = (): Partida => ({ ...structuredClone(base), id: `a${++n}` });
const SUELTO = /juego\.|\{\w+\}|undefined|NaN|\bPIB\b/;

type Vista = typeof vistaCumbres;
function abrir(vista: Vista, partida: Partida) {
  const decidir = vi.fn(({ accion }: { accion: AccionDiplomacia }) => {
    decidirDiplomacia(partida, 'ESP', accion, crearAzar(1));
    return Promise.resolve(true);
  });
  const { elemento } = vista({ partida, decidir } as unknown as Parameters<Vista>[0]);
  document.body.replaceChildren(elemento);
  return {
    elemento,
    decidir,
    foco: (que: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${que}"]`)!,
    parte: (que: string) => elemento.querySelector<HTMLElement>(`[data-parte="${que}"]`)!,
  };
}
const confirmar = async (): Promise<void> => {
  await vi.waitFor(() =>
    expect(document.querySelector('dialog, [role="alertdialog"]')).toBeTruthy(),
  );
  const botones = [
    ...document.querySelectorAll<HTMLButtonElement>('dialog button, [role="alertdialog"] button'),
  ];
  botones.at(-1)!.click();
};
beforeEach(() => document.body.replaceChildren());

describe('la pestaña «Acciones»', () => {
  it('abre una embajada tras enseñar lo que cuesta y lo que da', async () => {
    const partida = nueva();
    const con = SIN;
    mirarRelacion(partida, con);
    const { elemento, parte, foco, decidir } = abrir(vistaAccionesDiplomaticas, partida);
    expect(elemento.textContent).not.toMatch(SUELTO);
    expect(parte('embajada').querySelectorAll('.contratos__tipo')).toHaveLength(4);
    const hoy = embajadaDe(partida, 'ESP', con);
    expect(foco(`embajada-${hoy}`).getAttribute('aria-pressed')).toBe('true');
    foco(`embajada-${hoy + 1}`).click();
    await confirmar();
    await vi.waitFor(() => expect(decidir).toHaveBeenCalled());
    expect(embajadaDe(partida, 'ESP', con)).toBe(hoy + 1);
  });

  it('programa una visita, la enseña en la agenda y deja cancelarla', () => {
    const partida = nueva();
    mirarRelacion(partida, 'ARG');
    const { elemento, parte, foco, decidir } = abrir(vistaAccionesDiplomaticas, partida);
    foco('sentido-viene').click();
    for (const motivo of MOTIVOS_VISITA) {
      foco(`motivo-${motivo}`).click();
      expect(foco(`motivo-${motivo}`).getAttribute('aria-pressed')).toBe('true');
      expect(parte('visita').textContent).toMatch(/Sale bien\s*\d+\s%/);
      expect(elemento.textContent).not.toMatch(SUELTO);
    }
    foco('programar-visita').click();
    expect(decidir.mock.calls[0]![0]).toMatchObject({
      tipo: 'diplomacia',
      accion: { visita: { con: 'ARG', sentido: 'viene', motivo: 'acercar', dice: 'cordial' } },
    });
    expect(parte('agenda').querySelectorAll('[data-viaje]')).toHaveLength(1);
    expect(foco('programar-visita').disabled).toBe(true);
    expect(parte('visita').querySelector('[data-no="yaHay"]')).toBeTruthy();
    const entrada = entradasDe(partida).find((x) => x.ir === 'diplomacia/acciones')!;
    expect(entrada.texto).not.toMatch(SUELTO);
  });

  it('dice por qué no se puede con quien no hay relaciones', () => {
    const partida = nueva();
    mirarRelacion(partida, 'XKX');
    const { elemento, parte } = abrir(vistaAccionesDiplomaticas, partida);
    expect(parte('embajada').querySelector('button.contratos__tipo')).toBeNull();
    expect(elemento.textContent).toMatch(/no reconoce/);
    expect(elemento.textContent).not.toMatch(SUELTO);
  });

  it('deja contestar a una invitación', () => {
    const partida = nueva();
    partida.paises.ESP!.diplomacia!.invitacion = {
      ...{ id: 'i1', de: 'BRA', clase: 'visita', motivo: 'comercio' },
      ...{ desde: '2010-02-20', hasta: '2010-01-28' },
    };
    // (La de un país no sale en los demás, pero sí en «Visitas», con todas.)
    mirarRelacion(partida, 'ARG');
    expect(abrir(vistaAccionesDiplomaticas, partida).parte('invitacion')).toBeNull();
    expect(abrir(vistaVisitas, partida).parte('invitacion')).toBeTruthy();
    mirarRelacion(partida, 'BRA');
    const { elemento, foco, parte } = abrir(vistaAccionesDiplomaticas, partida);
    expect(parte('invitacion').textContent).not.toMatch(SUELTO);
    foco('invitacion-si').click();
    expect(elemento.querySelector('[data-parte="invitacion"]')).toBeNull();
    expect(partida.paises.ESP!.diplomacia!.visitas).toHaveLength(1);
    expect(abrir(vistaVisitas, partida).parte('agenda').querySelectorAll('li')).toHaveLength(1);
  });
});

describe('la pestaña «Cumbres»', () => {
  it('se llena la lista por grupos y se ve quién iría', () => {
    const partida = nueva();
    const { elemento, foco, parte, decidir } = abrir(vistaCumbres, partida);
    expect(foco('convocar-cumbre').disabled).toBe(true);
    foco('grupo-amigos').click();
    expect(parte('invitados').querySelectorAll('li').length).toBeGreaterThanOrEqual(5);
    for (const tema of TEMAS_CUMBRE) {
      foco(`tema-${tema}`).click();
      expect(elemento.textContent).not.toMatch(SUELTO);
    }
    foco('tema-economia').click();
    const [uno] = parte('invitados').querySelectorAll<HTMLElement>('li');
    foco(`quitar-${uno!.dataset.pais}`).click();
    expect(parte('invitados').querySelector(`[data-pais="${uno!.dataset.pais}"]`)).toBeNull();
    foco('convocar-cumbre').click();
    expect(decidir).toHaveBeenCalledOnce();
    expect(parte('programada').textContent).not.toMatch(SUELTO);
    expect(parte('preparar')).toBeNull();
    expect(entradasDe(partida).some((x) => x.ir === 'diplomacia/cumbres')).toBe(true);
  });
});

describe('las noticias', () => {
  const quienes = ['FRA', 'ITA', 'PRT'];
  const hasta = '2010-03-01';
  const visita = { con: 'FRA', motivo: 'comercio' } as const;
  it.each<[string, HechoDiplomacia]>([
    ['embajada', { con: 'LAO', nivel: 1, antes: 0 }],
    ['embajada', { con: 'LAO', nivel: 2, antes: 1, ajena: true }],
    ['embajada', { con: 'LAO', nivel: 1, antes: 2 }],
    ['embajada', { con: 'LAO', nivel: 0, antes: 2 }],
    ['visitaOficial', { ...visita, sentido: 'va', dice: 'cordial', como: 'bien' }],
    ['visitaOficial', { ...visita, sentido: 'viene', dice: 'elogiar', como: 'mal' }],
    ['visitaOficial', { ...visita, sentido: 'va', dice: 'libertades', como: 'regular' }],
    ['visitaPedida', { ...visita, hasta }],
    ['cumbre', { sede: 'ESP', tema: 'clima', como: 'bien', quienes }],
    ['cumbre', { sede: 'ESP', tema: 'paz', como: 'mal', quienes: [] }],
    ['cumbreInvitacion', { con: 'BRA', tema: 'economia', quienes, hasta }],
  ])('%s se cuenta bien: %o', (tipo, diplomacia) => {
    const hecho = {
      ...{ id: 'h1', tipo, pais: 'ESP', fecha: '2010-02-01', intensidad: 2 },
      ...{ coste: 0, efectos: [], diplomacia },
    } as unknown as Acontecimiento;
    const texto = `${titularDe(hecho)} ${detalleDe(hecho)}`;
    expect(texto).not.toMatch(SUELTO);
    expect(texto.length).toBeGreaterThan(30);
  });
});
