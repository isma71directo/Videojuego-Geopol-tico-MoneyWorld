/** Embajadas, visitas oficiales y cumbres (Fase 59, tarea f59-t1): lo que cuestan, lo que dan y lo que se pierde si salen mal. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/diplomacia.json';
import { celebrarCumbre, preverCumbre, preverInvitados, quienInvita } from '../src/sim/cumbres';
import {
  costeDeLaInvitacion,
  decidirDiplomacia,
  diaDeLaInvitacion,
  LO_QUE_VUELVE,
  ponerLoQueVenden,
  sistemaDiplomacia,
  type AccionDiplomacia,
} from '../src/sim/decidir-diplomacia';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import {
  diplomaticosDe2010,
  diplomaticosLibres,
  embajadaDe,
  embajadaDe2010,
  enSuPuesto,
  loQueCuestanLasEmbajadas,
  preverEmbajada,
  preverPlazas,
  relacionPorEmbajadas,
  ventasPorEmbajada,
} from '../src/sim/embajadas';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, ponerElMundo, type EstadoPais, type Partida } from '../src/sim/partida';
import { apuntarEntre, partesDeLaRelacion, relacionEntre } from '../src/sim/relaciones';
import { impedimentoViaje, primerDiaLibre, type Cumbre, type Visita } from '../src/sim/viajes';
import { celebrarVisita, preverVisita, quienPideVisita, viajesDelAno } from '../src/sim/visitas';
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
const nueva = (): Partida => structuredClone(base);
/** Países sin embajada española en 2010 en los que se puede abrir una. */
const SIN = Object.keys(base.paises).filter(
  (id) => !embajadaDe2010('ESP', id) && preverEmbajada(base, 'ESP', id, 1).no === null,
);
const pais = (partida: Partida, id = 'ESP'): EstadoPais => partida.paises[id]!;
const suya = (partida: Partida) => pais(partida).diplomacia!;
const hacer = (partida: Partida, accion: AccionDiplomacia) =>
  decidirDiplomacia(partida, 'ESP', accion, crearAzar(1));
/** Pasan los meses hasta que alguien pide algo. */
function hastaQuePidan(partida: Partida, clase: 'visita' | 'cumbre') {
  for (let i = 0; i < 400; i++) {
    const azar = crearAzar(i);
    const pide = clase === 'visita' ? quienPideVisita(partida, azar) : quienInvita(partida, azar);
    if (!pide) continue;
    // Con la misma suerte, el juego lo pone en la agenda.
    delete suya(partida).invitacion;
    delete suya(partida).pidieron;
    for (let j = 0; j < 400; j++) {
      sistemaDiplomacia([{ ritmo: 'mensual', fecha: partida.fecha }], partida, crearAzar(j));
      if (suya(partida).invitacion?.clase === clase) return suya(partida).invitacion!;
      delete suya(partida).invitacion;
      delete suya(partida).pidieron;
    }
  }
  throw new Error(`Nadie pide una ${clase}`);
}
/** Un azar que siempre da lo mismo: 0, sale bien; 0,999, mal. */
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
const pasar = (partida: Partida, meses: number): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaDiplomacia([{ ritmo: 'mensual', fecha: partida.fecha }], partida, fijo(0.9999));
  }
};
const visitar = (con: string, mas: Partial<Visita> = {}): Visita => ({
  ...{ id: 'v1', con, sentido: 'va', motivo: 'comercio', dice: 'cordial' },
  ...{ desde: base.fecha, dias: 3, coste: 0 },
  ...mas,
});

describe('las embajadas', () => {
  it('cada país empieza con las suyas, más grandes donde más le importa', () => {
    expect(embajadaDe2010('ESP', 'FRA')).toBe(3);
    expect(embajadaDe2010('ESP', 'MAR')).toBeGreaterThanOrEqual(2);
    expect(embajadaDe2010('ESP', 'TUV')).toBe(0);
    // Sin relaciones, o sin reconocerse, no hay embajada.
    for (const [a, b] of [
      ['USA', 'IRN'],
      ['USA', 'CUB'],
      ['ESP', 'XKX'],
      ['CHN', 'TWN'],
    ] as const)
      expect(embajadaDe2010(a, b), `${a} ${b}`).toBe(0);
  });

  it('abrir una cuesta dinero cada mes y mejora la relación y las ventas poco a poco', () => {
    const partida = nueva();
    const en = SIN[0]!;
    expect(embajadaDe(partida, 'ESP', en)).toBe(0);
    const p = preverEmbajada(partida, 'ESP', en, 2);
    expect(p).toMatchObject({ no: null, diplomaticos: 18 });
    expect(p.puntos).toBeGreaterThan(0);
    expect(p.vende).toBeGreaterThan(0);
    const [antes, caja] = [relacionEntre(partida, 'ESP', en), pais(partida).tesoreria!];
    expect(hacer(partida, { embajada: { en, nivel: 2 } })).toBeTruthy();
    expect(caja - pais(partida).tesoreria!).toBeCloseTo(p.coste, 0);
    expect(loQueCuestanLasEmbajadas(partida, 'ESP')).toBeCloseTo(p.mes, 0);
    expect(ventasPorEmbajada(partida, 'ESP', en)).toBeCloseTo(0, 5);
    partida.fecha = sumarMeses(partida.fecha, 6);
    const medio = relacionPorEmbajadas(partida, 'ESP', en);
    partida.fecha = sumarMeses(partida.fecha, 6);
    expect(relacionPorEmbajadas(partida, 'ESP', en)).toBeGreaterThan(medio);
    expect(relacionEntre(partida, 'ESP', en)).toBeGreaterThan(antes);
    ponerLoQueVenden(partida, 'ESP');
    expect(pais(partida).comercio!.cerca![en]).toBeCloseTo(p.vende, 2);
    expect(
      partesDeLaRelacion(partida, 'ESP', en).some((x) => x.motivo === 'embajadas' && x.puntos > 0),
    ).toBe(true);
  });

  it('si se hace mal, empeora: cerrarla ahorra dinero, pero se recuerda y se vende menos', () => {
    const partida = nueva();
    const antes = relacionEntre(partida, 'ESP', 'MAR');
    const p = preverEmbajada(partida, 'ESP', 'MAR', 0);
    expect(p.mes).toBeLessThan(0);
    hacer(partida, { embajada: { en: 'MAR', nivel: 0 } });
    expect(partesDeLaRelacion(partida, 'ESP', 'MAR').some((x) => x.motivo === 'recuerdos')).toBe(
      true,
    );
    partida.fecha = sumarMeses(partida.fecha, 12);
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeLessThan(antes - 4);
    expect(ventasPorEmbajada(partida, 'ESP', 'MAR')).toBeLessThan(0);
  });

  it('no hay diplomáticos para todo: se convocan plazas, que tardan', () => {
    const partida = nueva();
    suya(partida).diplomaticos = enSuPuesto(partida, 'ESP') + 5;
    expect(preverEmbajada(partida, 'ESP', SIN[0]!, 1).no).toBe('diplomaticos');
    expect(hacer(partida, { embajada: { en: SIN[0]!, nivel: 1 } })).toBeFalsy();
    const p = preverPlazas(partida, 'ESP');
    expect(hacer(partida, { plazas: true })).toBeTruthy();
    // Una convocatoria cada vez.
    expect(hacer(partida, { plazas: true })).toBeFalsy();
    expect(diplomaticosLibres(partida, 'ESP')).toBe(5);
    pasar(partida, p.meses);
    expect(diplomaticosLibres(partida, 'ESP')).toBe(5 + p.cuantas);
    expect(loQueCuestanLasEmbajadas(partida, 'ESP')).toBeGreaterThan(0);
  });

  it('hay un límite al año, y no se abre donde no hay relaciones', () => {
    const partida = nueva();
    suya(partida).diplomaticos += 1000;
    expect(preverEmbajada(partida, 'ESP', 'XKX', 1).no).toBe('noReconocido');
    expect(preverEmbajada(partida, 'ESP', 'GRL', 1).no).toBe('territorio');
    expect(SIN.length).toBeGreaterThan(config.embajadas.aLaVez);
    for (const en of SIN.slice(0, config.embajadas.aLaVez))
      expect(hacer(partida, { embajada: { en, nivel: 1 } })).toBeTruthy();
    expect(preverEmbajada(partida, 'ESP', SIN[config.embajadas.aLaVez]!, 1).no).toBe('muchas');
  });

  it('el otro país puede abrir o ampliar la suya si se llevan bien', () => {
    const partida = nueva();
    const en = SIN.find((id) => relacionEntre(partida, 'ESP', id) > 15)!;
    const suyaAntes = embajadaDe(partida, en, 'ESP');
    expect(suyaAntes).toBeLessThan(2);
    apuntarEntre(partida, 'ESP', en, { tipo: 'visita', puntos: 10, meses: 24 });
    hacer(partida, { embajada: { en, nivel: 2 } });
    for (let i = 0; i < 40 && embajadaDe(partida, en, 'ESP') === suyaAntes; i++) {
      partida.fecha = sumarMeses(partida.fecha, 1);
      sistemaDiplomacia([{ ritmo: 'mensual', fecha: partida.fecha }], partida, crearAzar(i));
    }
    expect(embajadaDe(partida, en, 'ESP')).toBe(suyaAntes + 1);
  });
});

describe('las visitas oficiales', () => {
  it('van en la agenda, con su día, y no se pisan con otras', () => {
    const partida = nueva();
    const que = { con: 'FRA', sentido: 'va', motivo: 'comercio', dice: 'cordial' } as const;
    const p = preverVisita(partida, 'ESP', que);
    expect(p.no).toBeNull();
    const desde = primerDiaLibre(partida, 'visita', p.dias)!;
    expect(desde >= sumarDias(partida.fecha, config.visitas.antelacion)).toBe(true);
    expect(hacer(partida, { visita: { ...que, desde: sumarDias(partida.fecha, 2) } })).toBeFalsy();
    expect(hacer(partida, { visita: { ...que, desde } })).toBeTruthy();
    expect(fechasSenaladas(partida).some((x) => x.clase === 'visita' && x.dia === desde)).toBe(
      true,
    );
    expect(impedimentoViaje(partida, 'visita', desde, 2)).toBe('ocupado');
    expect(preverVisita(partida, 'ESP', que).no).toBe('yaHay');
    // Se celebra ese día, y sale en las noticias.
    partida.fecha = desde;
    sistemaDiplomacia([{ ritmo: 'diario', fecha: desde }], partida, crearAzar(3));
    expect(suya(partida).visitas).toBeUndefined();
    const hecho = partida.noticias!.find((x) => x.tipo === 'visitaOficial' && x.pais === 'ESP')!;
    expect(titularDe(hecho)).toMatch(/visita/);
    expect(detalleDe(hecho)).not.toMatch(/juego\.|\{\w+\}/);
    expect(preverVisita(partida, 'ESP', que).no).toBe('pronto');
  });

  it('si sale bien, mejora la relación y se vende más; si sale mal, empeora', () => {
    const [bien, mal] = [nueva(), nueva()];
    const antes = relacionEntre(bien, 'ESP', 'MEX');
    const gusta = pais(mal).popularidad!;
    expect(celebrarVisita(bien, visitar('MEX'), fijo(0)).diplomacia!.como).toBe('bien');
    expect(celebrarVisita(mal, visitar('MEX'), fijo(0.9999)).diplomacia!.como).toBe('mal');
    expect(relacionEntre(bien, 'ESP', 'MEX')).toBeGreaterThan(antes + 5);
    expect(relacionEntre(mal, 'ESP', 'MEX')).toBeLessThan(antes - 3);
    expect(pais(bien).comercio!.lazos!.MEX).toBeGreaterThan(0);
    expect(pais(mal).comercio!.lazos?.MEX ?? 0).toBe(0);
    expect(pais(mal).popularidad!).toBeLessThan(gusta);
  });

  it('la popularidad cambia lo que dice la noticia, una sola vez', () => {
    const partida = nueva();
    const antes = pais(partida).popularidad!;
    const hecho = celebrarVisita(partida, visitar('MEX'), fijo(0));
    expect(hecho.popularidad).toBeGreaterThan(0);
    expect(pais(partida).popularidad! - antes).toBeCloseTo(hecho.popularidad, 6);
  });

  it('cada motivo sirve para una cosa', () => {
    const partida = nueva();
    const p = (motivo: Visita['motivo'], con = 'ARG') =>
      preverVisita(partida, 'ESP', { con, sentido: 'viene', motivo, dice: 'cordial' });
    expect(p('comercio').vende).toBeGreaterThan(0);
    expect(p('cultura').imagen).toBeGreaterThan(0);
    expect(p('seguridad').pacto).toBeGreaterThan(0);
    expect(p('seguridad').vende).toBe(0);
    // Resolver diferencias: se olvida parte de lo malo.
    apuntarEntre(partida, 'ESP', 'ARG', { tipo: 'aranceles', puntos: -12, meses: 40 });
    expect(p('acercar').olvida).toBeGreaterThan(0);
    const antes = relacionEntre(partida, 'ESP', 'ARG');
    celebrarVisita(partida, visitar('ARG', { motivo: 'acercar' }), fijo(0));
    expect(relacionEntre(partida, 'ESP', 'ARG')).toBeGreaterThan(antes + 15);
  });

  it('quien se lleva mal no acepta, salvo para resolver diferencias', () => {
    const partida = nueva();
    apuntarEntre(partida, 'ESP', 'VEN', { tipo: 'aranceles', puntos: -40, meses: 40 });
    const con = { con: 'VEN', sentido: 'viene', dice: 'cordial' } as const;
    expect(preverVisita(partida, 'ESP', { ...con, motivo: 'comercio' }).no).toBe('noQuiere');
    expect(preverVisita(partida, 'ESP', { ...con, motivo: 'acercar' }).pide).toBeLessThan(
      preverVisita(partida, 'ESP', { ...con, motivo: 'comercio' }).pide,
    );
  });

  it('lo que se dice en público tiene un precio', () => {
    const partida = nueva();
    const p = (dice: Visita['dice']) =>
      preverVisita(partida, 'ESP', { con: 'CHN', sentido: 'va', motivo: 'comercio', dice });
    expect(p('elogiar').bien).toBeGreaterThan(p('cordial').bien);
    expect(p('elogiar').imagen).toBeLessThan(0);
    expect(p('libertades').bien).toBeLessThan(p('cordial').bien);
    expect(p('libertades').imagen).toBeGreaterThan(0);
  });

  it('viajar demasiado quita popularidad', () => {
    const partida = nueva();
    const que = { con: 'ITA', sentido: 'va', motivo: 'comercio', dice: 'cordial' } as const;
    expect(preverVisita(partida, 'ESP', que).cansa).toBe(0);
    suya(partida).fuera = Array.from({ length: config.visitas.fuera.libres }, () => partida.fecha);
    expect(viajesDelAno(partida, 'ESP')).toBe(config.visitas.fuera.libres);
    const p = preverVisita(partida, 'ESP', que);
    expect(p.cansa).toBeLessThan(0);
    // Recibir en casa no cuenta.
    expect(preverVisita(partida, 'ESP', { ...que, sentido: 'viene' }).cansa).toBe(0);
    partida.fecha = sumarMeses(partida.fecha, 13);
    expect(viajesDelAno(partida, 'ESP')).toBe(0);
  });

  it('cancelar devuelve la mitad y sienta mal', () => {
    const partida = nueva();
    const que = { con: 'BRA', sentido: 'viene', motivo: 'cultura', dice: 'cordial' } as const;
    hacer(partida, { visita: { ...que, desde: primerDiaLibre(partida, 'visita', 2)! } });
    const [visita] = suya(partida).visitas!;
    const [caja, antes] = [pais(partida).tesoreria!, relacionEntre(partida, 'ESP', 'BRA')];
    expect(hacer(partida, { cancela: visita!.id })).toBeTruthy();
    expect(pais(partida).tesoreria! - caja).toBeCloseTo(LO_QUE_VUELVE * visita!.coste, 0);
    expect(relacionEntre(partida, 'ESP', 'BRA')).toBeLessThan(antes);
  });

  it('otros países piden visitar: se contesta a tiempo o se da por rechazado', () => {
    const partida = nueva();
    const pide = hastaQuePidan(partida, 'visita');
    expect(fechasSenaladas(partida).some((x) => x.clase === 'invitacion')).toBe(true);
    const otra = structuredClone(partida);
    expect(diaDeLaInvitacion(partida, pide)).not.toBeNull();
    expect(hacer(partida, { responde: { id: pide.id, si: true } })).toBeTruthy();
    expect(suya(partida).visitas).toHaveLength(1);
    expect(suya(partida).invitacion).toBeUndefined();
    // Sin contestar, se pasa el plazo.
    const antes = relacionEntre(otra, 'ESP', pide.de);
    otra.fecha = sumarDias(pide.hasta, 1);
    sistemaDiplomacia([{ ritmo: 'diario', fecha: otra.fecha }], otra, crearAzar(1));
    expect(suya(otra).invitacion).toBeUndefined();
    expect(relacionEntre(otra, 'ESP', pide.de)).toBeLessThan(antes);
  });
});

describe('las cumbres', () => {
  const VECINOS = ['FRA', 'DEU', 'ITA', 'PRT', 'NLD', 'BEL'];
  it('cada invitado decide: cuenta cómo se llevan, el tema y quién más va', () => {
    const partida = nueva();
    const van = preverInvitados(partida, 'ESP', 'economia', VECINOS);
    expect(van.every((x) => x.viene)).toBe(true);
    apuntarEntre(partida, 'ESP', 'ITA', { tipo: 'aranceles', puntos: -60, meses: 40 });
    const sin = preverInvitados(partida, 'ESP', 'economia', VECINOS);
    expect(sin.find((x) => x.pais === 'ITA')).toMatchObject({ viene: false, no: 'relacion' });
    expect(preverInvitados(partida, 'ESP', 'economia', ['XKX'])[0]!.no).toBe('noReconocido');
  });

  it('se convoca con meses por delante, una al año y con invitados de sobra', () => {
    const partida = nueva();
    expect(preverCumbre(partida, 'ESP', 'economia', ['FRA']).no).toBe('pocos');
    const desde = primerDiaLibre(partida, 'cumbre', config.cumbres.dias)!;
    expect(hacer(partida, { cumbre: { tema: 'clima', quienes: ['FRA'], desde } })).toBeFalsy();
    expect(hacer(partida, { cumbre: { tema: 'clima', quienes: VECINOS, desde } })).toBeTruthy();
    expect(preverCumbre(partida, 'ESP', 'clima', VECINOS).no).toBe('yaHay');
    expect(fechasSenaladas(partida).some((x) => x.clase === 'cumbre')).toBe(true);
    partida.fecha = desde;
    sistemaDiplomacia([{ ritmo: 'diario', fecha: desde }], partida, crearAzar(2));
    expect(suya(partida).cumbres).toBeUndefined();
    expect(preverCumbre(partida, 'ESP', 'clima', VECINOS).no).toBe('pronto');
  });

  it('con acuerdo ganan todos; sin él, se ha gastado el dinero y empeora la imagen', () => {
    const cumbre: Cumbre = {
      ...{ id: 'c1', sede: 'ESP', tema: 'economia', quienes: VECINOS },
      ...{ desde: base.fecha, dias: 2, coste: 0 },
    };
    const [bien, mal] = [nueva(), nueva()];
    const antes = relacionEntre(bien, 'ESP', 'PRT');
    const deImagen = (partida: Partida): number =>
      (pais(partida).imagen?.hechos ?? []).reduce((s, x) => s + x.puntos, 0);
    const con = celebrarCumbre(bien, cumbre, fijo(0));
    expect(con.diplomacia!.como).toBe('bien');
    expect(titularDe(con)).toMatch(/acuerdo/);
    expect(relacionEntre(bien, 'ESP', 'PRT')).toBeGreaterThan(antes);
    expect(pais(bien).comercio!.lazos!.PRT).toBeGreaterThan(0);
    const sin = celebrarCumbre(mal, cumbre, fijo(0.9999));
    expect(sin.diplomacia!.como).not.toBe('bien');
    expect(pais(mal).comercio!.lazos?.PRT ?? 0).toBe(0);
    expect(deImagen(mal)).toBeLessThan(deImagen(bien));
  });

  it('la de paz acerca a los enfrentados y es la más difícil', () => {
    const partida = nueva();
    const p = (tema: Cumbre['tema']) => preverCumbre(partida, 'ESP', tema, VECINOS).acuerdo;
    expect(p('paz')).toBeLessThan(p('economia'));
    const antes = relacionEntre(partida, 'IND', 'PAK');
    celebrarCumbre(
      partida,
      {
        ...{ id: 'c2', sede: 'ESP', tema: 'paz', quienes: ['IND', 'PAK', 'FRA'] },
        ...{ desde: partida.fecha, dias: 2, coste: 0 },
      },
      fijo(0),
    );
    expect(relacionEntre(partida, 'IND', 'PAK')).toBeGreaterThan(antes + 5);
  });

  it('otros países invitan, y aceptar cuesta dinero', () => {
    const partida = nueva();
    const pide = hastaQuePidan(partida, 'cumbre');
    const coste = costeDeLaInvitacion(partida, pide);
    expect(coste).toBeGreaterThan(0);
    const caja = pais(partida).tesoreria!;
    expect(hacer(partida, { responde: { id: pide.id, si: true } })).toBeTruthy();
    expect(caja - pais(partida).tesoreria!).toBeCloseTo(coste, 0);
    expect(suya(partida).cumbres).toHaveLength(1);
  });
});

describe('guardar y cargar', () => {
  it('se guarda lo que hay en marcha, y las partidas anteriores se completan', () => {
    const partida = nueva();
    hacer(partida, { embajada: { en: SIN[0]!, nivel: 1 } });
    const desde = primerDiaLibre(partida, 'visita', 3)!;
    hacer(partida, {
      visita: { con: 'FRA', sentido: 'va', motivo: 'cultura', dice: 'cordial', desde },
    });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.0', new Date(0)))).partida;
    expect(vuelta.embajadas).toEqual(partida.embajadas);
    expect(suya(vuelta)).toEqual(suya(partida));
    const vieja = nueva();
    delete vieja.embajadas;
    delete pais(vieja).diplomacia;
    ponerElMundo(vieja);
    expect(suya(vieja).diplomaticos).toBe(diplomaticosDe2010(vieja, 'ESP'));
  });
});
