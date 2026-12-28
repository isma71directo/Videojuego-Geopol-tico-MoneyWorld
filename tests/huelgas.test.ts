/** Las huelgas en el país del jugador: se convocan, se puede hacer algo y ocurren (tarea f38-t2). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import {
  ALCANCES,
  convocar,
  desconvocarPorPacto,
  empezarHuelga,
  gravedad,
  huelgasDe,
  loQuePara,
  porQue,
  preverCampana,
  preverCeder,
  preverDano,
  preverProhibir,
  riesgoDeAnular,
  sistemaHuelgas,
  type AlcanceHuelga,
  type Huelga,
  type MotivoHuelga,
} from '../src/sim/huelgas';
import { laboralEnTramite, pensionesEnTramite, preverTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { opinionDe, personajeDe } from '../src/sim/personajes';
import type { Paso } from '../src/sim/reloj';
import { sistemaAcontecimientos } from '../src/sim/acontecimientos';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 7 } as never,
    Object.fromEntries(['ESP', 'FRA', 'DEU', 'CHN'].map((id) => [id, paises[id]!])),
    gobiernos,
  );
const suyo = (partida: Partida): PaisConDatos =>
  partida.paises[partida.jugador.paisId] as PaisConDatos;
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;
const una = (
  partida: Partida,
  alcance: AlcanceHuelga = 'general',
  motivo: MotivoHuelga = 'salarios',
): Huelga => convocar(partida, { motivo, alcance }, siempre(0.5))!;
const decidir = (
  partida: Partida,
  huelga: Huelga,
  decision: Parameters<typeof decidirGobierno>[1] extends infer A
    ? A extends { tipo: 'huelga'; decision: infer D }
      ? D
      : never
    : never,
  azar = siempre(0),
): boolean => decidirGobierno(partida, { tipo: 'huelga', id: huelga.id, decision }, azar);
const opinion = (partida: Partida, quien: 'sindicatos' | 'empresarios' = 'sindicatos'): number =>
  opinionDe(partida, personajeDe(partida, quien)!);

describe('La convocatoria', () => {
  it('tiene fecha, sale en la agenda y avisa sin parar la partida', () => {
    const partida = nueva();
    const huelga = una(partida, 'transportes');
    expect(huelga.fecha > '2010-01-14' && huelga.fecha < '2010-02-05').toBe(true);
    expect(fechasSenaladas(partida)).toContainEqual({
      id: huelga.id,
      dia: huelga.fecha,
      clase: 'huelga',
      huelga,
    });
    expect(partida.agenda.at(-1)).toMatchObject({ importante: false });
    expect(suyo(partida).historial!.at(-1)!.tipo).toBe('huelgaConvocada');
    // (Como mucho dos, y no dos iguales.)
    expect(convocar(partida, { motivo: 'paro', alcance: 'transportes' }, siempre(0))).toBeNull();
    expect(convocar(partida, { motivo: 'paro', alcance: 'sanidad' }, siempre(0))).not.toBeNull();
    expect(convocar(partida, { motivo: 'opinion', alcance: 'general' }, siempre(0))).toBeNull();
  });

  it('con sindicatos fuertes la sigue más gente', () => {
    const [fuerte, debil] = [nueva(), nueva()];
    suyo(fuerte).laboral!.sindical = 90;
    suyo(debil).laboral!.sindical = 10;
    expect(una(fuerte).apoyo).toBeGreaterThan(una(debil).apoyo + 0.2);
  });

  it('el motivo depende de cómo está el país', () => {
    const partida = nueva();
    const estado = suyo(partida);
    estado.economia.paro = 0.05;
    estado.economia.inflacion = 0.02;
    estado.presupuesto.servicios!.calidad.sanidad += 20;
    // (Un recorte: la sanidad de ahora es mejor que la que da su presupuesto.)
    expect(porQue(partida, estado, siempre(0.8))).toEqual({
      motivo: 'recortes',
      alcance: 'sanidad',
    });
    expect(porQue(partida, estado, siempre(0.01)).motivo).toBe('salarios');
  });

  it('en el país del jugador, una huelga al azar se convoca; en los demás, ocurre', () => {
    const partida = nueva();
    const azar = siempre(0);
    sistemaAcontecimientos([{ ritmo: 'mensual', fecha: '2010-02-01' } as Paso], partida, azar);
    expect(huelgasDe(suyo(partida))).toHaveLength(1);
    const previstas = partida.previstos!.filter((x) => x.tipo === 'huelga');
    expect(previstas.length).toBeGreaterThan(0);
    expect(previstas.every((x) => x.pais !== 'ESP')).toBe(true);
  });

  it('una ley que molesta a los sindicatos la provoca antes de votarse', () => {
    const partida = nueva();
    decidirGobierno(partida, { tipo: 'pensiones', cambio: { edad: 68 } }, siempre(0));
    const tramite = pensionesEnTramite(suyo(partida).gabinete)!;
    const [huelga] = huelgasDe(suyo(partida));
    expect(huelga).toMatchObject({ motivo: 'pensiones', alcance: 'general' });
    expect(huelga!.fecha < tramite.vota).toBe(true);
    expect(tramite.sinHuelga).toBe(true);
    // Si se hace con mucho seguimiento, la ley pierde votos.
    const antes = preverTramite(suyo(partida), tramite)!.apoyo;
    empezarHuelga(partida, { ...huelga!, apoyo: 0.8 }, siempre(0.99));
    expect(preverTramite(suyo(partida), tramite)!.apoyo).toBeLessThan(antes - 0.05);
  });
});

describe('Lo que se puede hacer antes', () => {
  it('ceder: retira la ley, sube los sueldos o da ayudas, y se desconvoca', () => {
    const conLey = nueva();
    decidirGobierno(conLey, { tipo: 'laboral', cambio: { despido: 10 } }, siempre(0));
    expect(preverCeder(suyo(conLey), huelgasDe(suyo(conLey))[0]!).como).toBe('ley');
    expect(decidir(conLey, huelgasDe(suyo(conLey))[0]!, { haz: 'ceder' })).toBe(true);
    expect(laboralEnTramite(suyo(conLey).gabinete)).toBeNull();
    expect(huelgasDe(suyo(conLey))).toHaveLength(0);

    const publica = nueva();
    const { personal } = suyo(publica).presupuesto.ministerios.sanidad;
    const antes = opinion(publica);
    decidir(publica, una(publica, 'sanidad'), { haz: 'ceder' });
    expect(suyo(publica).presupuesto.ministerios.sanidad.personal).toBeCloseTo(1.05 * personal, 0);
    expect(huelgasDe(suyo(publica))).toHaveLength(0);
    expect(opinion(publica)).toBeGreaterThan(antes + 2);

    const privada = nueva();
    const { tesoreria } = suyo(privada);
    decidir(privada, una(privada, 'industria'), { haz: 'ceder' });
    expect(suyo(privada).tesoreria).toBeLessThan(tesoreria - 1e9);
    expect(opinion(privada, 'empresarios')).toBeLessThan(opinion(nueva(), 'empresarios'));
  });

  it('un pacto con los sindicatos la desconvoca', () => {
    const partida = nueva();
    una(partida, 'transportes');
    desconvocarPorPacto(partida, 'moderarSalarios');
    expect(huelgasDe(suyo(partida))).toHaveLength(0);
    una(partida, 'sanidad', 'recortes');
    desconvocarPorPacto(partida, 'pactoSindical');
    expect(huelgasDe(suyo(partida))).toHaveLength(1);
    desconvocarPorPacto(partida, 'pazSocial');
    expect(huelgasDe(suyo(partida))).toHaveLength(0);
    expect(suyo(partida).historial!.at(-1)).toMatchObject({
      tipo: 'huelgaDesconvocada',
      huelga: { como: 'pacto' },
    });
  });

  it('más servicios mínimos paran menos el país, pero los puede anular un tribunal', () => {
    const partida = nueva();
    const huelga = una(partida);
    const antes = preverDano(suyo(partida), huelga);
    decidir(partida, huelga, { haz: 'servicios', nivel: 0.8 });
    expect(huelga.servicios).toBe(0.8);
    expect(loQuePara(huelga)).toBeLessThan(0.4 * huelga.apoyo);
    expect(preverDano(suyo(partida), huelga).dinero).toBeLessThan(antes.dinero);
    expect(riesgoDeAnular(suyo(partida), 0.5)).toBe(0);
    expect(riesgoDeAnular(suyo(partida), 0.8)).toBeCloseTo(0.6, 5);
    expect(riesgoDeAnular(suyo(nueva('CHN')), 0.8)).toBe(0);
    const popularidad = suyo(partida).popularidad;
    const quejas = opinion(partida);
    const hecho = empezarHuelga(partida, huelga, siempre(0))!;
    expect(hecho.huelga!.anulados).toBe(true);
    expect(hecho.huelga!.para).toBeCloseTo(loQuePara({ ...huelga, servicios: 0.3 }), 5);
    expect(suyo(partida).popularidad).toBeLessThan(popularidad - 1);
    expect(opinion(partida)).toBeLessThan(quejas);
    // (Fuera de rango o sin sentido.)
    const otra = una(partida);
    decidir(partida, otra, { haz: 'servicios', nivel: 7 });
    expect(otra.servicios).toBe(0.8);
    expect(decidir(partida, otra, { haz: 'servicios', nivel: NaN })).toBe(false);
  });

  it('la campaña de opinión cuesta dinero y puede salir bien o mal, una sola vez', () => {
    const [bien, mal] = [nueva(), nueva()];
    const [a, b] = [una(bien), una(mal)];
    const apoyo = a.apoyo;
    const { tesoreria, popularidad } = suyo(bien);
    expect(preverCampana(suyo(bien), a).bien).toBeGreaterThan(0.12);
    decidir(bien, a, { haz: 'campana' }, siempre(0));
    decidir(mal, b, { haz: 'campana' }, siempre(0.99));
    expect(suyo(bien).tesoreria).toBeLessThan(tesoreria);
    expect(a).toMatchObject({ campana: 'bien' });
    expect(a.apoyo).toBeLessThan(apoyo - 0.05);
    expect(b.apoyo).toBeGreaterThan(apoyo);
    expect(suyo(mal).popularidad).toBeLessThan(popularidad);
    expect(decidir(bien, a, { haz: 'campana' })).toBe(false);
    // Con más popularidad, es más fácil.
    suyo(bien).popularidad += 20;
    expect(preverCampana(suyo(bien), a).bien).toBeGreaterThan(preverCampana(suyo(mal), b).bien);
  });

  it('prohibirla cuesta más donde hay Parlamento, y a veces se hace igual', () => {
    const [libre, sin] = [nueva(), nueva('CHN')];
    const [a, b] = [una(libre), una(sin)];
    expect(preverProhibir(suyo(libre), a).popularidad).toBeLessThan(
      2 * preverProhibir(suyo(sin), b).popularidad,
    );
    expect(preverProhibir(suyo(libre), a).sigue).toBeGreaterThan(
      preverProhibir(suyo(sin), b).sigue,
    );
    const { popularidad } = suyo(libre);
    const antes = opinion(libre);
    decidir(libre, a, { haz: 'prohibir' }, siempre(0));
    expect(a.prohibida).toBe(true);
    expect(suyo(libre).popularidad).toBeLessThan(popularidad - 4);
    expect(opinion(libre)).toBeLessThan(antes - 10);
    expect(decidir(libre, a, { haz: 'ceder' })).toBe(false);
    empezarHuelga(libre, a, siempre(0));
    expect(libre.previstos!.some((x) => x.tipo === 'disturbios' && x.pais === 'ESP')).toBe(true);
    // O se desconvoca.
    decidir(sin, b, { haz: 'prohibir' }, siempre(0.99));
    expect(huelgasDe(suyo(sin))).toHaveLength(0);
  });
});

describe('El día de la huelga', () => {
  it('ocurre en su fecha, para el país y se puede responder', () => {
    const partida = nueva();
    const huelga = una(partida);
    const { calidad } = suyo(partida).presupuesto.servicios!;
    const servicio = calidad.trabajo;
    sistemaHuelgas([{ ritmo: 'diario', fecha: '2010-01-05' } as Paso], partida, siempre(0.99));
    expect(huelgasDe(suyo(partida))).toHaveLength(1);
    sistemaHuelgas([{ ritmo: 'diario', fecha: huelga.fecha } as Paso], partida, siempre(0.99));
    expect(huelgasDe(suyo(partida))).toHaveLength(0);
    const hecho = suyo(partida).historial!.at(-1)!;
    expect(hecho).toMatchObject({ tipo: 'huelga', huelga: { alcance: 'general', dias: 1 } });
    expect(hecho.intensidad).toBe(gravedad(huelga));
    expect(hecho.pib).toBeLessThan(0);
    expect(calidad.trabajo).toBeLessThan(servicio);
  });

  it('una general para más que la de un sector, y con más seguimiento es más grave', () => {
    const x = { apoyo: 0.6, servicios: 0.3 };
    for (const alcance of ALCANCES) {
      expect(gravedad({ ...x, alcance })).toBeLessThanOrEqual(
        gravedad({ ...x, alcance: 'general' }),
      );
    }
    expect(gravedad({ ...x, apoyo: 0.9, alcance: 'general' })).toBeGreaterThan(
      gravedad({ ...x, apoyo: 0.2, alcance: 'general' }),
    );
  });
});
