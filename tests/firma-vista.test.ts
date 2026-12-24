// @vitest-environment happy-dom
/** La firma de un acuerdo comercial: en la mesa, en la agenda, en los compromisos y su ventana (tarea f34-a3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { escenaFirma, trazoDeFirma } from '../src/av/escena-firma';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { celebrarFirma, firmasDe } from '../src/sim/firmas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { recordarle } from '../src/sim/personajes';
import { decidirReunion, type AccionReunion } from '../src/sim/reuniones';
import { mirarDia, vistaAgenda } from '../src/ui/agenda-reuniones-vista';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { vistaCompromisos } from '../src/ui/compromisos-vista';
import { esDeFirma, mostrarFirma } from '../src/ui/firma-vista';
import { abrirReunion, olvidarReunion } from '../src/ui/reunion-vista';
import { refrescarResumenes } from '../src/ui/vista-refrescable';
import { reunirYa } from './ayudas/reunir';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 3 },
  paises,
  gobiernos,
);
const SIN_TRADUCIR = /juego\.|\{\w+\}|undefined|NaN/;
const siempre: Azar = { ...crearAzar(1), siguiente: () => 0, probabilidad: () => true };
const FRANCIA = 'lider-FRA';

/** Se acuerda en la mesa; la ventana de la reunión queda abierta. */
function acordar() {
  const partida: Partida = structuredClone(original);
  const decidir = (accion: AccionReunion): void => {
    decidirReunion(partida, accion, siempre);
    refrescarResumenes();
  };
  reunirYa(partida, FRANCIA, siempre);
  abrirReunion({ partida, decidir });
  decidir({ tipo: 'sentarse' });
  decidir({ tipo: 'proponer', propuesta: { pide: 'comercio', dinero: 0 } });
  return { partida, decidir, firma: firmasDe(partida)[0]! };
}
const ventana = () => document.querySelector('.firma')!;

afterEach(() => {
  cerrarVentanas();
  olvidarReunion();
  mirarDia(null);
  document.body.replaceChildren();
});

describe('la firma en la pantalla', () => {
  it('al acabar la reunión se dice cuándo se firma, sin contar lo que aún no ha cambiado', () => {
    acordar();
    const texto = document.querySelector('.reunion')!.textContent!;
    expect(texto).toMatch(/Se firma el \d+ de \w+ de 2010/);
    expect(texto).not.toMatch(SIN_TRADUCIR);
    expect(texto).not.toContain('Economía, en un año');
  });

  it('en los compromisos, si hoy se firmaría; con peor opinión, que no', () => {
    const { partida } = acordar();
    const lista = () => vistaCompromisos(partida).elemento;
    expect(lista().querySelector('li')!.dataset.tono).toBe('bien');
    expect(lista().textContent).not.toMatch(SIN_TRADUCIR);
    const recuerdo = { tipo: 'amenaza', puntos: -30, meses: 12 } as const;
    recordarle(partida.paises.ESP as PaisConDatos, FRANCIA, recuerdo, partida.fecha);
    expect(lista().querySelector('li')!.dataset.tono).toBe('mal');
  });

  it('en la agenda, en su día, y desde ahí se puede anular', () => {
    const { partida, decidir, firma } = acordar();
    const { elemento } = vistaAgenda({ partida, decidir });
    document.body.append(elemento);
    mirarDia(firma.dia);
    const anular = () => elemento.querySelector<HTMLButtonElement>('[data-que="anular-firma"]');
    expect(elemento.querySelector('.agenda__fechas')!.textContent).toContain(
      'Firma con FRA: acuerdo comercial',
    );
    expect(elemento.textContent).not.toMatch(SIN_TRADUCIR);
    anular()!.click();
    expect(firmasDe(partida)).toEqual([]);
    expect(anular()).toBeNull();
  });

  it('su ventana: el documento, lo que cambia y hasta cuándo', () => {
    const { partida, firma } = acordar();
    const hecho = celebrarFirma(partida, firma.id, siempre)!;
    expect(esDeFirma(hecho)).toBe(true);
    mostrarFirma(partida, hecho);
    expect(ventana().querySelectorAll('.escena-firma__trazo')).toHaveLength(2);
    expect(ventana().querySelectorAll('.reuniones__motivos li')).toHaveLength(2);
    expect(ventana().textContent).toMatch(/En vigor hasta el/);
    expect(ventana().textContent).not.toMatch(SIN_TRADUCIR);
  });

  it('si la otra parte no firma, solo hay una firma y se dice por qué', () => {
    const { partida, firma } = acordar();
    const recuerdo = { tipo: 'amenaza', puntos: -30, meses: 12 } as const;
    recordarle(partida.paises.ESP as PaisConDatos, FRANCIA, recuerdo, partida.fecha);
    const hecho = celebrarFirma(partida, firma.id, siempre)!;
    // (Con otra ya abierta: pasa a esta.)
    mostrarFirma(partida, { ...hecho, tipo: 'firmaComercial' });
    mostrarFirma(partida, hecho);
    expect(ventana().querySelectorAll('.escena-firma__trazo')).toHaveLength(1);
    expect(ventana().querySelector('.reuniones__motivos')).toBeNull();
    expect(ventana().textContent).toContain('no firma');
    expect(ventana().textContent).not.toMatch(SIN_TRADUCIR);
  });
});

describe('la escena de la firma', () => {
  it('cada persona firma siempre igual, y distinto de las demás', () => {
    expect(trazoDeFirma(5, 0, 0)).toBe(trazoDeFirma(5, 0, 0));
    expect(trazoDeFirma(5, 0, 0)).not.toBe(trazoDeFirma(6, 0, 0));
    expect(trazoDeFirma(5, 0, 0)).not.toMatch(/NaN|undefined/);
  });

  it('es un adorno: no la lee el lector de pantalla', () => {
    const semillas = { propia: 1, suya: 2 };
    const escena = escenaFirma({ propio: 'ESP', suyo: 'FRA', semillas, firmado: true });
    expect(escena.getAttribute('aria-hidden')).toBe('true');
  });
});
