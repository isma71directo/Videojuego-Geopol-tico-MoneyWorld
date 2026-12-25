// @vitest-environment happy-dom
/** Los residuos nucleares, los accidentes y su pantalla (Fase 47). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { maquetaObra } from '../src/av/maqueta-obra';
import { ocurrir } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import {
  condicionesDeResiduos,
  decidirResiduos,
  mesDeResiduosDe,
} from '../src/sim/decidir-residuos';
import { mirarEnergia, producirCon, riesgoNuclear } from '../src/sim/energia';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { ponerLoNuevo, zonasDe } from '../src/sim/infraestructuras';
import { gustoDeLaObra, impedimentoNueva, plazasDeUno } from '../src/sim/obras-publicas';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import {
  mesDeResiduos,
  ponerResiduos,
  riesgoPorResiduos,
  sitioDeResiduos,
  type ConResiduos,
} from '../src/sim/residuos';
import { mirarCentral, vistaEnergia } from '../src/ui/energia-vista';
import { cifrasDe, lineasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 4700;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & ConResiduos;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const mes = (n: number): string =>
  `${2010 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
/** Pasan unos meses, solo para los residuos y la electricidad. */
const pasar = (partida: Partida, meses: number, desde = 0): void => {
  const estado = de(partida);
  for (let k = desde + 1; k <= desde + meses; k++) {
    mesDeResiduosDe(partida, partida.jugador.paisId, mes(k));
    mirarEnergia(estado);
  }
};
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('los residuos nucleares (tarea f47-t4)', () => {
  it('los tienen los países con centrales, y todos con sitio para unos años', () => {
    const partida = nueva();
    const con = Object.keys(partida.paises).filter((id) => partida.paises[id]!.energia?.residuos);
    expect(con.length).toBeGreaterThan(28);
    expect(con).toContain('FRA');
    expect(con).not.toContain('AUT');
    for (const id of con) {
      const s = sitioDeResiduos(de(partida, id));
      expect(s.lleno, id).toBeGreaterThan(0.25);
      expect(s.lleno, id).toBeLessThan(1);
      expect(s.anios ?? 99, id).toBeGreaterThan(3);
    }
    expect(sitioDeResiduos(de(partida)).alAnio).toBeCloseTo(
      2.7 * de(partida).energia.genera.nuclear,
      5,
    );
  });

  it('si no se decide nada, se llenan, las centrales paran y falta esa electricidad', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = estado.energia.genera.nuclear;
    const { coste } = estado.energia;
    pasar(partida, 72);
    expect(estado.historial!.some((h) => h.tipo === 'residuosCasi')).toBe(true);
    pasar(partida, 48, 72);
    expect(estado.historial!.some((h) => h.tipo === 'residuosLlenos')).toBe(true);
    expect(estado.energia.residuos.para).toBeGreaterThan(0.5);
    expect(estado.energia.genera.nuclear).toBeLessThan(0.5 * antes);
    expect(estado.energia.coste).toBeGreaterThan(coste);
    // (Y no se guarda más de lo que cabe.)
    const s = sitioDeResiduos(estado);
    expect(estado.energia.residuos.hay).toBeLessThanOrEqual(s.caben + 0.01);
    // Al hacer sitio, vuelven poco a poco.
    expect(decidirResiduos(partida, 'ESP', { residuos: { amplia: 10 } }, mes(120))).not.toBeNull();
    pasar(partida, 30, 120);
    expect(estado.energia.residuos.para).toBeUndefined();
    expect(estado.energia.genera.nuclear).toBeGreaterThan(0.95 * antes);
  });

  it('más sitio en las centrales cuesta dinero, tarda y sube el riesgo de accidente', () => {
    const partida = nueva();
    const estado = de(partida);
    const c = condicionesDeResiduos('ESP', estado, { residuos: { amplia: 10 } })!;
    expect(c.coste).toBeGreaterThan(1e8);
    expect(c.toneladas).toBeGreaterThan(1000);
    const { tesoreria } = estado;
    decidirResiduos(partida, 'ESP', { residuos: { amplia: 10 } });
    expect(tesoreria - estado.tesoreria).toBeCloseTo(c.coste, -1);
    const antes = sitioDeResiduos(estado).caben;
    // (Mientras se hace, no se puede pedir más.)
    expect(condicionesDeResiduos('ESP', estado, { residuos: { amplia: 5 } })).toBeNull();
    pasar(partida, 12);
    const s = sitioDeResiduos(estado);
    expect(s.caben - antes).toBeCloseTo(c.toneladas, 0);
    // Con el mismo sitio ocupado, los contenedores tienen más riesgo que un almacén aparte.
    const conAlmacen = structuredClone(estado);
    conAlmacen.energia.residuos.contenedores = 0;
    conAlmacen.infraestructuras.redes.almacenNuclear.cap[0] = c.toneladas;
    expect(riesgoPorResiduos(conAlmacen)).toBeLessThan(riesgoPorResiduos(estado));
  });

  it('un almacén profundo los va enterrando y deja de llenarse', () => {
    const partida = nueva();
    const estado = de(partida);
    const uno = plazasDeUno(estado, 'almacenProfundo');
    ponerLoNuevo(estado, {
      tipo: 'almacenProfundo',
      region: 'ESP-extremadura',
      clase: 'construir',
      plazas: 5 * uno,
    } as never);
    const { hay } = estado.energia.residuos;
    pasar(partida, 60);
    expect(estado.energia.residuos.fondo).toBeGreaterThan(1000);
    expect(estado.energia.residuos.hay).toBeLessThan(hay);
    expect(riesgoPorResiduos(estado)).toBeLessThan(1);
  });

  it('donde vive poca gente, el almacén disgusta menos; sin centrales no hace falta', () => {
    const partida = nueva();
    const estado = de(partida);
    const [poca] = gustoDeLaObra(estado, 'almacenNuclear', 'ESP-extremadura', 700);
    const [mucha] = gustoDeLaObra(estado, 'almacenNuclear', 'ESP-cataluna', 700);
    expect(poca).toBeLessThan(0);
    expect(mucha).toBeLessThan(poca);
    const sin = nueva('PRT');
    const suyo = sin.paises.PRT as Estado;
    const region = zonasDe(suyo)[0]!;
    expect(impedimentoNueva(suyo, 'almacenNuclear', region)).toBe('sinNucleares');
    expect(impedimentoNueva(estado, 'almacenNuclear', 'ESP-extremadura')).toBeNull();
  });

  it('enviarlos a Francia se paga cada año, y dejarlo tiene multa', () => {
    const partida = nueva();
    const estado = de(partida);
    const c = condicionesDeResiduos('ESP', estado, { residuos: { fuera: 'FRA' } })!;
    expect(c.alAnio).toBeGreaterThan(5e7);
    decidirResiduos(partida, 'ESP', { residuos: { fuera: 'FRA' } });
    const { hay } = estado.energia.residuos;
    pasar(partida, 24);
    expect(estado.energia.residuos.gasto).toBeGreaterThan(5e7);
    expect(estado.presupuesto.transversales.energia).toBeGreaterThan(3e7);
    expect(estado.energia.residuos.hay).toBeLessThan(hay * 1.02);
    const deja = condicionesDeResiduos('ESP', estado, { residuos: { fuera: null } })!;
    expect(deja.coste).toBeGreaterThan(1e7);
    expect(deja.alAnio).toBeLessThan(0);
    // Francia ya trataba los suyos: no le cuesta de más.
    const francia = de(partida, 'FRA');
    mesDeResiduos(francia, '2010-02-01');
    expect(Math.abs(francia.energia.residuos.gasto ?? 0)).toBeLessThan(5e8);
  });

  it('un accidente cierra parte de las centrales de una región y para las demás unos meses', () => {
    const partida = nueva();
    const estado = de(partida);
    const { cap } = estado.infraestructuras.redes.nuclear;
    const antes = cap.reduce((n, x) => n + x, 0);
    const daba = producirCon(estado).genera.nuclear;
    const hecho = ocurrir(partida, {
      tipo: 'accidenteNuclear',
      pais: 'ESP',
      fecha: '2010-01-01',
      lugar: 0.2,
      intensidad: 4,
    })!;
    const a = hecho.energia!.accidente!;
    expect(a.mw).toBeGreaterThan(300);
    expect(cap.reduce((n, x) => n + x, 0)).toBe(antes - a.mw);
    expect(producirCon(estado).genera.nuclear).toBeLessThan(0.4 * daba);
    pasar(partida, a.meses + 1);
    expect(estado.energia.residuos.revisa).toBeUndefined();
    expect(producirCon(estado).genera.nuclear).toBeGreaterThan(0.4 * daba);
    expect(titularDe(hecho)).toMatch(/^Accidente en una central nuclear de /);
    expect(JSON.stringify(cifrasDe(hecho))).toMatch(/Centrales cerradas para siempre/);
  });

  it('cuanto más llenas, más riesgo; al completar una partida antigua se ponen los suyos', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = riesgoNuclear(estado, 1);
    estado.energia.residuos.hay = sitioDeResiduos(estado).caben;
    expect(riesgoNuclear(estado, 1)).toBeGreaterThan(1.1 * antes);
    const era = structuredClone(de(nueva()).energia.residuos);
    delete (estado.energia as Partial<typeof estado.energia>).residuos;
    ponerResiduos(partida.paises);
    expect(estado.energia.residuos).toEqual(era);
  });
});

describe('los residuos en pantalla', () => {
  beforeEach(() => document.body.replaceChildren());
  const montar = (partida: Partida) => {
    const decidir = vi.fn((accion: AccionGobierno) => {
      decidirGobierno(partida, accion, crearAzar(3));
    });
    mirarCentral(partida, 'nuclear');
    const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
    const { elemento } = vistaEnergia({ partida, decidir, lugares: lugares as never });
    document.body.append(elemento);
    const panel = (): HTMLElement =>
      elemento.querySelector<HTMLElement>('section[aria-label="Residuos nucleares"]')!;
    return {
      elemento,
      decidir,
      panel,
      foco: (cual: string) => elemento.querySelector<HTMLElement>(`[data-foco="${cual}"]`)!,
      pulsar: (nombre: string): void => {
        [...panel().querySelectorAll<HTMLButtonElement>('button')]
          .find((b) => texto(b) === nombre)!
          .click();
      },
    };
  };
  it('enseña el sitio que queda y las cuatro salidas, y cada una lo que cuesta', () => {
    const partida = nueva();
    const { panel, pulsar, foco, decidir } = montar(partida);
    expect(texto(panel())).toMatch(/Guardados4\.000 t/);
    for (const salida of [
      'Más sitio en las centrales',
      'Almacén en una región',
      'Almacén profundo',
      'Enviarlos a tratar a otro país',
    ]) {
      pulsar(salida);
      expect(texto(panel()), salida).not.toMatch(/juego\.|NaN|undefined/);
      expect(texto(panel()), salida).toMatch(/M\$/);
    }
    foco('residuos-fuera').click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'energia',
      accion: { residuos: { fuera: 'FRA' } },
    });
    pulsar('Más sitio en las centrales');
    foco('residuos-amplia').click();
    expect(texto(panel())).toMatch(/Se está haciendo sitio para [\d.]+ toneladas más/);
  });
  it('Francia los trata en casa; quien no tiene centrales no ve nada', () => {
    const { panel, pulsar } = montar(nueva('FRA'));
    pulsar('Tratarlos en el propio país');
    expect(texto(panel())).toContain('Hoy se tratan en el país');
    expect(montar(nueva('PRT')).panel()).toBeNull();
  });
  it('las noticias se leen bien y los almacenes tienen su maqueta', () => {
    const partida = nueva();
    const hecho = decidirResiduos(partida, 'ESP', { residuos: { fuera: 'FRA' } })!;
    expect(titularDe(hecho)).toMatch(/envía sus residuos nucleares a/);
    expect(lineasDe(hecho).join()).not.toContain('juego.');
    for (const tipo of ['almacenNuclear', 'almacenProfundo'] as const) {
      const hecha = maquetaObra(tipo, 1, 'terminada');
      const obras = maquetaObra(tipo, 0.3, 'obras');
      expect(hecha.querySelectorAll('path').length).toBeGreaterThan(
        obras.querySelectorAll('path').length - 8,
      );
      expect(hecha.dataset.tipo ?? hecha.getAttribute('data-tipo')).toBe(tipo);
    }
  });
});
