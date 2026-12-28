// @vitest-environment happy-dom
/** Lo que se puede hacer por un grupo social (Fase 63, tarea f63-t3). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { impedimentoFecha } from '../src/sim/citas';
import {
  aQuienMolesta,
  avanceDelPacto,
  decidirGrupos,
  gestoDesde,
  pactables,
  preverGesto,
  sistemaGestos,
} from '../src/sim/decidir-grupos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import {
  avanzarGrupos,
  GRUPOS_SOCIALES,
  loQueQueda,
  puntosDeGestos,
  type GruposPais,
} from '../src/sim/grupos';
import { decidirGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import { personajeDe } from '../src/sim/personajes';
import { primerDiaLibre } from '../src/sim/viajes';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { desplegableDe, lineasDe, quitarDesplegables } from '../src/ui/desplegables';
import { ponerDesplegables } from '../src/ui/desplegables-partida';
import { entradasDe } from '../src/ui/entradas-agenda';
import { vistaGestos } from '../src/ui/gestos-grupos-vista';
import { mirarGrupo, vistaGrupo } from '../src/ui/grupos-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')).paises;
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
/** Todo sale bien, o todo sale mal. */
const [BIEN, MAL] = [fijo(0), fijo(0.999)];
let partida: Partida;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 3 },
    paises,
    gobiernos,
  );
});
afterEach(() => {
  cerrarVentanas();
  quitarDesplegables();
});
const esp = () => partida.paises.ESP as PaisConDatos & { grupos: GruposPais };
const ultima = () => partida.paises.ESP!.historial!.at(-1)!;
/** Pasa un día (o varios) solo para esto. */
function pasar(dias: number, azar: Azar = BIEN): void {
  for (let i = 0; i < dias; i++) {
    partida.fecha = sumarDias(partida.fecha, 1);
    sistemaGestos([{ ritmo: 'diario', fecha: partida.fecha }], partida, azar);
  }
}

describe('una ayuda', () => {
  it('cuesta según cuántos son, gusta enseguida, se va olvidando y molesta a los contrarios', () => {
    const { tesoreria, grupos } = esp();
    const antes = { ...grupos.contento };
    const prevista = preverGesto(partida, 'ESP', {
      ...{ clase: 'ayuda', con: 'religiosos', tamano: 'grande' },
    })!;
    expect(prevista.coste).toBeGreaterThan(1e9);
    const ayuda = { con: 'religiosos', tamano: 'grande' } as const;
    expect(decidirGrupos(partida, 'ESP', { ayuda }, BIEN)).toBe(true);
    expect(esp().tesoreria).toBe(tesoreria - prevista.coste);
    expect(esp().grupos.contento.religiosos).toBeGreaterThan(antes.religiosos + 5);
    expect(esp().grupos.contento.laicos).toBeLessThan(antes.laicos);
    expect(esp().grupos.contento.claseMedia).toBe(antes.claseMedia);
    expect(ultima()).toMatchObject({ tipo: 'gestoGrupo', gesto: { con: 'religiosos' } });
    const [gesto] = esp().grupos.gestos!;
    const [hoy, luego] = [0, 7].map((m) => loQueQueda(gesto!, sumarMeses(partida.fecha, m)));
    expect(hoy).toBe(prevista.bien);
    expect(luego).toBeLessThan(hoy! * 0.6);
    expect(puntosDeGestos(esp().grupos, 'religiosos', sumarMeses(partida.fecha, 14))).toBe(0);
  });

  it('no se puede repetir enseguida, ni sin dinero; y repetida gusta menos', () => {
    const ayuda = { ayuda: { con: 'parados', tamano: 'media' } } as const;
    const pide = { clase: 'ayuda', con: 'parados', tamano: 'media' } as const;
    const primera = preverGesto(partida, 'ESP', pide)!;
    expect(decidirGrupos(partida, 'ESP', ayuda, BIEN)).toBe(true);
    expect(decidirGrupos(partida, 'ESP', ayuda, BIEN)).toBe(false);
    const desde = gestoDesde(esp().grupos, 'ayuda', 'parados', partida.fecha)!;
    expect(desde).toBe(sumarMeses(partida.fecha, 6));
    partida.fecha = desde;
    const segunda = preverGesto(partida, 'ESP', pide)!;
    expect(segunda.impide).toBeNull();
    expect(segunda.bien).toBe(primera.bien / 2);
    esp().tesoreria = 1e6;
    expect(preverGesto(partida, 'ESP', pide)!.impide).toBe('dinero');
    expect(decidirGrupos(partida, 'ESP', ayuda, BIEN)).toBe(false);
  });
});

describe('una campaña', () => {
  it('puede salir bien o mal, y con un grupo muy descontento es más fácil que siente peor', () => {
    const pide = { clase: 'campana', con: 'empresarios' } as const;
    const normal = preverGesto(partida, 'ESP', pide)!;
    esp().grupos.contento.empresarios = 8;
    expect(preverGesto(partida, 'ESP', pide)!.probabilidad).toBeLessThan(normal.probabilidad - 0.1);
    expect(decidirGrupos(partida, 'ESP', { campana: { con: 'empresarios' } }, MAL)).toBe(true);
    expect(esp().grupos.contento.empresarios).toBeLessThan(8);
    expect(ultima().gesto!.que).toBe('campanaMal');
    const { jovenes } = esp().grupos.contento;
    expect(decidirGrupos(partida, 'ESP', { campana: { con: 'jovenes' } }, BIEN)).toBe(true);
    expect(esp().grupos.contento.jovenes).toBeGreaterThan(jovenes);
  });
});

describe('una reunión', () => {
  it('va en la agenda, ocupa el día y se celebra ese día', () => {
    const desde = primerDiaLibre(partida, 'grupo', 1)!;
    const accion = { reunion: { con: 'jubilados', desde } } as const;
    expect(decidirGobierno(partida, { tipo: 'grupos', accion }, BIEN)).toBe(true);
    // Ni otra el mismo día, ni dos con el mismo grupo.
    expect(decidirGrupos(partida, 'ESP', { reunion: { con: 'jovenes', desde } }, BIEN)).toBe(false);
    const otro = sumarDias(desde, 3);
    expect(
      decidirGrupos(partida, 'ESP', { reunion: { con: 'jubilados', desde: otro } }, BIEN),
    ).toBe(false);
    expect(fechasSenaladas(partida).find((x) => x.clase === 'reunionGrupo')!.dia).toBe(desde);
    expect(entradasDe(partida).some((x) => x.texto === 'Reunión con los jubilados')).toBe(true);
    const { jubilados } = esp().grupos.contento;
    pasar(4);
    expect(esp().grupos.reuniones).toBeUndefined();
    expect(esp().grupos.contento.jubilados).toBeGreaterThan(jubilados + 2);
    expect(titularDe(ultima())).toBe('Buena reunión del Gobierno con los jubilados');
    expect(preverGesto(partida, 'ESP', { clase: 'reunion', con: 'jubilados' })!.impide).toBe(
      'descanso',
    );
  });

  it('puede salir mal, y anularla también molesta', () => {
    const desde = primerDiaLibre(partida, 'grupo', 1)!;
    const { estudiantes, parados } = esp().grupos.contento;
    decidirGrupos(partida, 'ESP', { reunion: { con: 'estudiantes', desde } }, BIEN);
    pasar(4, MAL);
    expect(esp().grupos.contento.estudiantes).toBeLessThan(estudiantes);
    const dia = primerDiaLibre(partida, 'grupo', 1)!;
    decidirGrupos(partida, 'ESP', { reunion: { con: 'parados', desde: dia } }, BIEN);
    expect(decidirGrupos(partida, 'ESP', { anular: `grupo-parados-${dia}` }, BIEN)).toBe(true);
    expect(esp().grupos.contento.parados).toBeLessThan(parados);
    expect(decidirGrupos(partida, 'ESP', { anular: 'no está' }, BIEN)).toBe(false);
  });

  it('ese día ya no se puede citar a nadie', () => {
    const desde = primerDiaLibre(partida, 'grupo', 1)!;
    decidirGrupos(partida, 'ESP', { reunion: { con: 'jubilados', desde } }, BIEN);
    const alguien = personajeDe(partida, 'sindicatos')!;
    expect(impedimentoFecha(partida, alguien, desde)).toBe('ocupado');
    expect(primerDiaLibre(partida, 'grupo', 1)).not.toBe(desde);
  });
});

describe('un pacto', () => {
  const pacta = (tema: 'pensiones' | 'sanidad' = 'sanidad') =>
    decidirGrupos(partida, 'ESP', { pacto: { con: 'jubilados', tema, nivel: 'modesto' } }, BIEN);

  it('gusta al firmarlo y, si no se cumple, hace más daño que no haberlo firmado', () => {
    const { jubilados } = esp().grupos.contento;
    expect(pacta()).toBe(true);
    expect(pacta()).toBe(false);
    const firmado = esp().grupos.contento.jubilados;
    expect(firmado).toBeGreaterThan(jubilados);
    const [pacto] = esp().grupos.pactos!;
    expect(avanceDelPacto(partida, 'ESP', pacto!)).toBe(0);
    pasar(185);
    expect(esp().grupos.pactos).toBeUndefined();
    expect(ultima().gesto).toMatchObject({ que: 'incumplido', con: 'jubilados', tema: 'sanidad' });
    expect(esp().grupos.contento.jubilados).toBeLessThan(jubilados);
    // Y se sigue recordando dos años.
    expect(puntosDeGestos(esp().grupos, 'jubilados', sumarMeses(partida.fecha, 12))).toBeLessThan(
      -3,
    );
  });

  it('si se mejora lo prometido, se cumple a partir de la mitad del plazo', () => {
    expect(pacta()).toBe(true);
    const { contento } = esp().grupos;
    esp().presupuesto.servicios!.calidad.sanidad += 6;
    expect(avanceDelPacto(partida, 'ESP', esp().grupos.pactos![0]!)).toBeGreaterThan(1);
    pasar(60);
    expect(esp().grupos.pactos).toHaveLength(1);
    pasar(35);
    expect(esp().grupos.pactos).toBeUndefined();
    expect(ultima().gesto!.que).toBe('cumplido');
    expect(esp().grupos.contento.jubilados).toBeGreaterThan(contento.jubilados);
    expect(detalleDe(ultima())).toContain('Sanidad');
  });

  it('como mucho tres a la vez, y solo de lo que le importa y puede mejorar', () => {
    for (const con of ['jubilados', 'jovenes', 'agricultores', 'parados'] as const) {
      const lista = pactables(partida, 'ESP', con);
      expect(lista.length, con).toBeGreaterThan(1);
      const { tema } = lista[0]!;
      const hecho = decidirGrupos(partida, 'ESP', { pacto: { con, tema, nivel: 'grande' } }, BIEN);
      expect(hecho, con).toBe(con !== 'parados');
    }
    expect(fechasSenaladas(partida).filter((x) => x.clase === 'pactoGrupo')).toHaveLength(3);
    // De la religión no se puede pactar con quien no le importa.
    delete esp().grupos.pactos;
    expect(
      decidirGrupos(
        partida,
        'ESP',
        { pacto: { con: 'parados', tema: 'religion', nivel: 'modesto' } },
        BIEN,
      ),
    ).toBe(false);
  });
});

it('molesta a los de ideas contrarias, no a todos', () => {
  const molestos = aQuienMolesta('claseAlta', 10).map((x) => x.grupo);
  expect(molestos).toContain('ecologistas');
  expect(molestos).not.toContain('empresarios');
  expect(molestos).not.toContain('claseAlta');
});

it('lo que se ha hecho se queda en su opinión unos meses, y después vuelve a como estaba', () => {
  const { grupos } = esp();
  const antes = grupos.contento.jubilados;
  decidirGrupos(partida, 'ESP', { ayuda: { con: 'jubilados', tamano: 'grande' } }, BIEN);
  const estado = esp();
  for (let i = 1; i <= 3; i++) avanzarGrupos(estado, 'ESP', sumarMeses(partida.fecha, i), 1);
  expect(estado.grupos.contento.jubilados).toBeGreaterThan(antes + 5);
  for (let i = 4; i <= 40; i++) avanzarGrupos(estado, 'ESP', sumarMeses(partida.fecha, i), 1);
  expect(Math.abs(estado.grupos.contento.jubilados - antes)).toBeLessThan(2.5);
});

it('los demás países también lo intentan con quien peor está, y no siempre lo cumplen', () => {
  const griegos = partida.paises.GRC as PaisConDatos & { grupos: GruposPais };
  for (const g of GRUPOS_SOCIALES) griegos.grupos.contento[g] = 25;
  const azar = crearAzar(5);
  for (let i = 1; i <= 60; i++) {
    partida.fecha = sumarMeses('2010-01-01', i);
    for (const g of GRUPOS_SOCIALES)
      griegos.grupos.contento[g] = Math.min(25, griegos.grupos.contento[g]);
    sistemaGestos([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
  }
  expect(
    Object.keys(griegos.grupos.ultimos ?? {}).length + (griegos.grupos.gestos?.length ?? 0),
  ).toBeGreaterThan(0);
  // Sin llenar las noticias.
  expect((partida.noticias ?? []).some((x) => x.tipo === 'gestoGrupo')).toBe(false);
});

describe('la pestaña «Qué hacer»', () => {
  it('salen las cuatro cosas, con lo que cuesta y a quién molesta, y se manda lo decidido', () => {
    mirarGrupo(partida, 'jubilados');
    const decidir = vi.fn();
    const { elemento } = vistaGestos({ partida, decidir });
    for (const parte of ['reunion', 'pacto', 'ayuda', 'campana'])
      expect(elemento.querySelector(`[data-parte="${parte}"]`), parte).toBeTruthy();
    expect(elemento.textContent).not.toMatch(/juego\.|undefined|NaN|PIB/);
    expect(elemento.querySelector('[data-parte="ayuda"]')!.textContent).toContain('Pierden:');
    const pulsa = (foco: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
    pulsa('ayudar-grupo');
    expect(decidir).toHaveBeenLastCalledWith({
      tipo: 'grupos',
      accion: { ayuda: { con: 'jubilados', tamano: 'pequena' } },
    });
    pulsa('pactar-grupo');
    expect(decidir.mock.lastCall![0].accion.pacto).toMatchObject({ nivel: 'importante' });
    pulsa('reunion-grupo');
    expect(decidir.mock.lastCall![0].accion.reunion.con).toBe('jubilados');
  });

  it('lo pactado se ve con lo que se ha avanzado, y avisa en la lista si queda poco', () => {
    decidirGrupos(
      partida,
      'ESP',
      { pacto: { con: 'jubilados', tema: 'sanidad', nivel: 'modesto' } },
      BIEN,
    );
    mirarGrupo(partida, 'jubilados');
    const { elemento } = vistaGestos({ partida, decidir: () => undefined });
    const pactado = elemento.querySelector('[data-parte="pactado"]')!;
    expect(pactado.textContent).toContain('Jubilados: Sanidad');
    expect(pactado.querySelector('[data-ir]')!.getAttribute('data-ir')).toBe('sanidad/estado');
    ponerDesplegables(partida);
    const suya = () => lineasDe(desplegableDe('sociedad')!).find((l) => l.id === 'jubilados')!;
    expect(suya().avisa).toBeUndefined();
    partida.fecha = sumarMeses(partida.fecha, 5);
    expect(suya().avisa).toContain('Queda poco');
    // Y en «Cómo está» se ve lo que recuerda.
    expect(vistaGrupo({ partida }).elemento.querySelector('[data-gesto="pacto"]')).toBeTruthy();
  });
});
