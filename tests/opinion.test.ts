/** La opinión pública (Fase 64): lo que preocupa, la popularidad del líder y la nota de los ministros. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/opinion.json';
import {
  comoVa,
  decidirOpinion,
  impideElDiscurso,
  MODOS_HABLAR,
  preverDiscurso,
  sistemaDiscursos,
} from '../src/sim/decidir-opinion';
import { decidirGrupos, preverGesto } from '../src/sim/decidir-grupos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import { loQueLeImporta } from '../src/sim/grupos';
import {
  avanzarOpinion,
  notaDelGobierno,
  quienLoNombra,
  sistemaOpinion,
  type ConOpinion,
} from '../src/sim/opinion';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  LUGAR_DE,
  PREOCUPACION,
  PREOCUPACIONES,
  type Preocupacion,
} from '../src/sim/preocupaciones';
import { TEMAS } from '../src/sim/temas-sociales';
import { primerDiaLibre } from '../src/sim/viajes';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')).paises;
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
const [BIEN, MAL] = [fijo(0), fijo(0.999)];
let partida: Partida;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 3 },
    paises,
    gobiernos,
  );
});
const de = (pais = 'ESP') => partida.paises[pais] as ConOpinion;
const nombran = (p: Preocupacion, pais = 'ESP') => de(pais).opinion.nombran[LUGAR_DE[p]]!;
/** Pasan unos meses solo para la opinión. */
function meses(n: number, antes: () => void = () => undefined, pais = 'ESP'): void {
  for (let i = 0; i < n; i++) {
    antes();
    const desde = partida.fecha;
    partida.fecha = sumarMeses(partida.fecha, 1);
    avanzarOpinion(de(pais), pais, partida.fecha, desde);
  }
}

describe('lo que preocupa', () => {
  it('cada tema de los grupos es de una preocupación, y solo de una', () => {
    const temas = PREOCUPACIONES.flatMap((p) => PREOCUPACION[p].temas);
    expect([...temas].sort()).toEqual([...TEMAS].sort());
  });

  it('en 2010 cada país se preocupa por lo suyo, y todo pesa lo de siempre', () => {
    const primera = (pais: string) =>
      [...PREOCUPACIONES].sort((a, b) => nombran(b, pais) - nombran(a, pais))[0];
    expect(primera('ESP')).toBe('paro');
    expect(nombran('paro')).toBeGreaterThan(0.7);
    expect(primera('IND')).toBe('precios');
    expect(primera('SOM')).toBe('seguridad');
    expect(de().opinion.pesan.every((x) => x === 1)).toBe(true);
  });

  it('si sube el paro, el paro gana peso; y si baja, lo pierde', () => {
    const alemanes = nombran('paro', 'DEU');
    meses(6, () => (de('DEU').economia.paro += 1), 'DEU');
    expect(nombran('paro', 'DEU')).toBeGreaterThan(alemanes + 0.08);
    expect(de('DEU').opinion.pesan[LUGAR_DE.paro]).toBeGreaterThan(1.05);
    const antes = nombran('paro');
    meses(6, () => (de().economia.paro -= 2));
    expect(nombran('paro')).toBeLessThan(antes - 0.05);
  });

  it('una noticia grave calienta su tema y se va olvidando', () => {
    const antes = nombran('corrupcion');
    de().historial = [
      { id: 'x', pais: 'ESP', tipo: 'corrupcion', fecha: partida.fecha, intensidad: 5 } as never,
    ];
    meses(1);
    expect(de().opinion.noticias!.corrupcion).toBeCloseTo(5 * config.noticias.porGrado, 3);
    const luego = nombran('corrupcion');
    expect(luego).toBeGreaterThan(antes * 1.15);
    meses(12);
    expect(de().opinion.noticias).toBeUndefined();
    expect(nombran('corrupcion')).toBeLessThan(luego);
  });

  it('lo que más preocupa pesa más en cada grupo, y lo demás, menos', () => {
    const pesan = PREOCUPACIONES.map((p) => (p === 'sanidad' ? 2 : 1));
    const de0 = new Map(loQueLeImporta('jubilados'));
    const con = new Map(loQueLeImporta('jubilados', pesan));
    expect(con.get('sanidad')).toBeGreaterThan(de0.get('sanidad')! * 1.3);
    expect(con.get('pensiones')).toBeLessThan(de0.get('pensiones')!);
    expect([...con.values()].reduce((t, n) => t + Math.abs(n), 0)).toBeCloseTo(1, 9);
  });

  it('a cada grupo le preocupa más lo suyo', () => {
    const { grupos } = quienLoNombra(de(), 'ESP', partida.fecha);
    const n = (g: 'jubilados' | 'parados' | 'agricultores', p: Preocupacion) =>
      grupos[g][LUGAR_DE[p]]!;
    expect(n('jubilados', 'pensiones')).toBeGreaterThan(n('parados', 'pensiones'));
    expect(n('agricultores', 'campo')).toBeGreaterThan(n('jubilados', 'campo'));
  });
});

describe('el líder y los ministros', () => {
  it('sin cambios, nadie quita ni da nada', () => {
    const { popularidad } = de();
    meses(6);
    expect(Math.abs(de().popularidad - popularidad)).toBeLessThan(0.8);
  });

  it('un líder que gusta tira de su Gobierno, y uno que no, lo hunde', () => {
    const { popularidad } = de();
    de().opinion.lider += 25;
    meses(3);
    expect(de().popularidad).toBeGreaterThan(popularidad + 1);
    de().opinion.lider = 2;
    meses(6);
    expect(de().opinion.notadaLider).toBeLessThan(0);
  });

  it('si va mal lo que lleva un ministro, su nota baja, y con ella la popularidad', () => {
    const { ministros } = de().gabinete!;
    const [trabajo, cultura] = [ministros.trabajo.imagen, ministros.cultura.imagen];
    meses(8, () => (de().economia.paro += 1));
    expect(ministros.trabajo.imagen).toBeLessThan(trabajo - 2);
    expect(ministros.cultura.imagen).toBeCloseTo(cultura, 0);
    expect(de().opinion.notadaMinistros).toBeLessThan(0);
  });

  it('cambiar a quien tiene mala nota mejora la nota del Gobierno', () => {
    const { gabinete, opinion } = de();
    gabinete!.ministros.economia.imagen = 12;
    const antes = notaDelGobierno(gabinete, opinion);
    gabinete!.ministros.economia = { ...gabinete!.ministros.economia, imagen: 55, semilla: 7 };
    expect(notaDelGobierno(gabinete, opinion)).toBeGreaterThan(antes + 0.2);
  });
});

describe('un discurso', () => {
  const pon = (sobre: Preocupacion, como: (typeof MODOS_HABLAR)[number]) => {
    const desde = primerDiaLibre(partida, 'discurso', 1)!;
    const accion = { discurso: { sobre, como, desde } } as const;
    return decidirGobierno(partida, { tipo: 'opinion', accion }, BIEN);
  };
  const espera = (dias: number, azar: Azar) => {
    for (let i = 0; i < dias; i++) {
      partida.fecha = sumarDias(partida.fecha, 1);
      sistemaDiscursos([{ ritmo: 'diario', fecha: partida.fecha }], partida, azar);
    }
  };

  it('va en la agenda, ocupa el día y se da ese día: se habla más del tema y el líder gana', () => {
    expect(pon('sanidad', 'destacar')).toBe(true);
    expect(pon('paro', 'restar')).toBe(false);
    const { discurso, lider } = de().opinion;
    expect(fechasSenaladas(partida).find((x) => x.clase === 'discurso')!.dia).toBe(discurso!.desde);
    expect(
      decidirGrupos(partida, 'ESP', { reunion: { con: 'jovenes', desde: discurso!.desde } }, BIEN),
    ).toBe(false);
    espera(3, BIEN);
    expect(de().opinion.discurso).toBeUndefined();
    expect(de().opinion.lider).toBe(lider + config.hablar.modos.destacar.bien.lider);
    expect(de().historial!.at(-1)).toMatchObject({
      ...{ tipo: 'discursoTema', discurso: { sobre: 'sanidad', como: 'destacar', bien: true } },
    });
    const antes = nombran('sanidad');
    meses(3);
    expect(nombran('sanidad')).toBeGreaterThan(antes * 1.4);
    // Y hay que esperar para dar otro.
    partida.fecha = sumarMeses(de().opinion.ultimo!, 1);
    expect(preverDiscurso(partida, 'ESP', { sobre: 'paro', como: 'defender' })!.impide).toBe(
      'descanso',
    );
  });

  it('si sale mal, el líder y el Gobierno pierden y se habla más del problema', () => {
    const { lider } = de().opinion;
    const { popularidad } = de();
    pon('paro', 'restar');
    espera(3, MAL);
    expect(de().opinion.lider).toBeLessThan(lider);
    expect(de().popularidad).toBeLessThan(popularidad);
    expect(de().opinion.focos![0]).toMatchObject({ sobre: 'paro', puntos: 1 });
  });

  it('defender un tema que va mal es más difícil, y un líder popular convence más', () => {
    const p = (sobre: Preocupacion) =>
      preverDiscurso(partida, 'ESP', { sobre, como: 'defender' })!.probabilidad;
    const va = comoVa(partida, 'ESP');
    const orden = [...PREOCUPACIONES].sort((a, b) => va[a][0] - va[b][0]);
    expect(p(orden[0]!)).toBeLessThan(p(orden.at(-1)!));
    const antes = p('sanidad');
    const reunion = () =>
      preverGesto(partida, 'ESP', { clase: 'reunion', con: 'jovenes' })!.probabilidad;
    const con = reunion();
    de().opinion.lider = 80;
    expect(p('sanidad')).toBeGreaterThan(antes);
    // (Y las reuniones con los grupos salen mejor.)
    expect(reunion()).toBeGreaterThan(con);
  });

  it('destacar lo que va mal no conviene: los grupos pierden; quitarle importancia, sí', () => {
    const que = (como: 'destacar' | 'restar') =>
      preverDiscurso(partida, 'ESP', { sobre: 'paro', como })!.gana.bien.media;
    expect(que('destacar')).toBeLessThan(0);
    expect(que('restar')).toBeGreaterThan(0);
  });

  it('se puede anular, y no se puede poner cualquier día ni sobre cualquier cosa', () => {
    pon('paro', 'defender');
    const { id } = de().opinion.discurso!;
    expect(decidirOpinion(partida, 'ESP', { anular: 'otro' })).toBe(false);
    expect(decidirOpinion(partida, 'ESP', { anular: id })).toBe(true);
    expect(impideElDiscurso(partida, partida.fecha)).toBe('antelacion');
    const desde = primerDiaLibre(partida, 'discurso', 1)!;
    const raro = { sobre: 'nada', como: 'destacar', desde } as never;
    expect(decidirOpinion(partida, 'ESP', { discurso: raro })).toBe(false);
  });

  it('los demás líderes también hablan, sin llenar las noticias', () => {
    for (let i = 1; i <= 12; i++)
      sistemaDiscursos(
        [{ ritmo: 'mensual', fecha: sumarMeses(partida.fecha, i) }],
        partida,
        crearAzar(i),
      );
    const hablan = Object.values(partida.paises).filter((x) => x.opinion?.ultimo).length;
    expect(hablan).toBeGreaterThan(20);
    expect((partida.noticias ?? []).some((x) => x.tipo === 'discursoTema')).toBe(false);
  });
});

it('se guarda la evolución de cada mes, solo en el país del jugador', () => {
  for (let i = 1; i <= 3; i++)
    sistemaOpinion([{ ritmo: 'mensual', fecha: sumarMeses(partida.fecha, i) }], partida, BIEN);
  expect(de().opinion.serie!.nombran).toHaveLength(4);
  expect(de().opinion.serie!.lider).toHaveLength(3);
  expect(de('FRA').opinion.serie).toBeUndefined();
});
