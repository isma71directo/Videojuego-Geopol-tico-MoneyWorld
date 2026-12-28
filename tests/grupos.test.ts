/** Los grupos sociales: cuántos son, lo que les importa y lo contentos que están (Fase 63, tarea f63-t1). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { malestar } from '../src/sim/acontecimientos';
import { habitantes } from '../src/sim/demografia';
import { HACE, hacerNotar, QUE_HACEN } from '../src/sim/efectos-grupos';
import {
  avanzarGrupos,
  GRUPO,
  GRUPOS_SOCIALES,
  IMPORTA,
  mediaDe,
  motivosDelGrupo,
  pesosDe,
  sistemaGrupos,
  tamanosDe,
  type Grupo,
  type GruposPais,
} from '../src/sim/grupos';
import { MUNDO_2010, salidasDe } from '../src/sim/migracion';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import { TEMAS } from '../src/sim/temas-sociales';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')).paises;

const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 3 },
    paises,
    gobiernos,
  );
type ConGrupos = PaisConDatos & { grupos: GruposPais };
const de = (partida: Partida, id = partida.jugador.paisId): ConGrupos =>
  partida.paises[id] as ConGrupos;
/** Pasan unos meses solo para los grupos: lo demás se queda como está. */
function meses(partida: Partida, cuantos: number): Record<Grupo, number> {
  for (let i = 0; i < cuantos; i++) {
    sistemaGrupos([{ ritmo: 'mensual', fecha: partida.fecha }], partida, null as never);
  }
  return de(partida).grupos.contento;
}
/** Lo que cambia cada grupo en seis meses con un cambio en el país. */
function siCambia(cambiar: (estado: ConGrupos) => void, id = 'ESP'): Record<Grupo, number> {
  const partida = nueva(id);
  const antes = { ...de(partida).grupos.contento };
  cambiar(de(partida));
  const ahora = meses(partida, 6);
  return Object.fromEntries(GRUPOS_SOCIALES.map((g) => [g, ahora[g] - antes[g]])) as Record<
    Grupo,
    number
  >;
}

describe('los diecisiete grupos', () => {
  it('son los del diseño, con su ideología, su movilización y lo que les importa', () => {
    expect(GRUPOS_SOCIALES).toHaveLength(17);
    const importan = new Set<string>();
    for (const g of GRUPOS_SOCIALES) {
      const { ideologia, moviliza } = GRUPO[g];
      expect(Math.abs(ideologia), g).toBeLessThanOrEqual(100);
      expect(moviliza, g).toBeGreaterThan(0);
      expect(moviliza, g).toBeLessThanOrEqual(100);
      expect(IMPORTA[g].length, g).toBeGreaterThanOrEqual(5);
      expect(IMPORTA[g].reduce((t, [, n]) => t + Math.abs(n), 0)).toBeCloseTo(1, 6);
      for (const [tema] of IMPORTA[g]) {
        expect(TEMAS, `${g}: ${tema}`).toContain(tema);
        importan.add(tema);
      }
    }
    // Todos los temas importan a alguien.
    expect([...importan].sort()).toEqual([...TEMAS].sort());
  });

  it('todos los países los tienen, con un tamaño que cabe en su población', () => {
    const partida = nueva();
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { grupos, demografia } = estado as ConGrupos;
      expect(grupos, id).toBeDefined();
      const total = habitantes(demografia!);
      const cuantos = tamanosDe(estado as ConGrupos, id);
      for (const g of GRUPOS_SOCIALES) {
        expect(cuantos[g], `${id} ${g}`).toBeGreaterThanOrEqual(0);
        expect(cuantos[g], `${id} ${g}`).toBeLessThanOrEqual(total);
        expect(grupos.contento[g], `${id} ${g}`).toBeGreaterThanOrEqual(0);
        expect(grupos.contento[g], `${id} ${g}`).toBeLessThanOrEqual(100);
      }
      expect(
        GRUPOS_SOCIALES.reduce((t, g) => t + pesosDe(estado as ConGrupos, id)[g], 0),
      ).toBeCloseTo(1, 6);
    }
  });

  it('en España hay más jubilados que en la India, y en la India más agricultores', () => {
    const partida = nueva();
    const parte = (id: string, g: Grupo): number =>
      tamanosDe(de(partida, id), id)[g] / habitantes(de(partida, id).demografia!);
    expect(parte('ESP', 'jubilados')).toBeGreaterThan(1.5 * parte('IND', 'jubilados'));
    expect(parte('IND', 'agricultores')).toBeGreaterThan(4 * parte('ESP', 'agricultores'));
    expect(parte('ESP', 'inmigrantes')).toBeGreaterThan(0.1);
  });

  it('cambian de tamaño con el paro, la edad de jubilación y los estudios', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = tamanosDe(estado, 'ESP');
    estado.economia.paro += 0.05;
    estado.pensiones!.politica.edad += 2;
    estado.educacion!.universidad += 0.1;
    const ahora = tamanosDe(estado, 'ESP');
    expect(ahora.parados).toBeGreaterThan(antes.parados * 1.2);
    expect(ahora.trabajadores).toBeLessThan(antes.trabajadores);
    expect(ahora.claseMedia).toBeLessThan(antes.claseMedia);
    expect(ahora.jubilados).toBeLessThan(antes.jubilados);
    expect(ahora.estudiantes).toBeGreaterThan(antes.estudiantes);
    expect(ahora.religiosos).toBe(antes.religiosos);
  });
});

describe('lo contentos que están', () => {
  it('si nada cambia, nadie mejora ni empeora', () => {
    const partida = nueva();
    const antes = { ...de(partida).grupos.contento };
    const popularidad = de(partida).popularidad;
    const ahora = meses(partida, 24);
    for (const g of GRUPOS_SOCIALES) expect(Math.abs(ahora[g] - antes[g]), g).toBeLessThan(0.1);
    expect(de(partida).popularidad).toBeCloseTo(popularidad, 1);
  });

  it('recortar las pensiones enfada a los jubilados, y a los estudiantes les da igual', () => {
    const cambio = siCambia(({ pensiones }) => {
      pensiones!.politica.cuantia -= 0.2;
      pensiones!.politica.edad += 2;
    });
    expect(cambio.jubilados).toBeLessThan(-6);
    expect(cambio.funcionarios).toBeLessThan(-0.5);
    for (const g of ['estudiantes', 'agricultores', 'ecologistas'] as const)
      expect(Math.abs(cambio[g]), g).toBeLessThan(0.1);
  });

  it('subir el salario mínimo gusta a los trabajadores y no a los empresarios', () => {
    const cambio = siCambia(({ laboral }) => {
      laboral!.politica.minimo += 0.15;
    });
    expect(cambio.trabajadores).toBeGreaterThan(1);
    expect(cambio.jovenes).toBeGreaterThan(0.5);
    expect(cambio.empresarios).toBeLessThan(-1);
    expect(Math.abs(cambio.jubilados)).toBeLessThan(0.1);
  });

  it('cada uno mira lo suyo: el campo, la universidad, la luz limpia o la policía', () => {
    const servicio = (m: 'agricultura' | 'educacion' | 'medioambiente' | 'interior', n: number) =>
      siCambia(({ presupuesto }) => {
        presupuesto.servicios!.calidad[m] += n;
      });
    const elMas = (cambio: Record<Grupo, number>): Grupo =>
      GRUPOS_SOCIALES.reduce((a, b) => (Math.abs(cambio[b]) > Math.abs(cambio[a]) ? b : a));
    expect(elMas(servicio('agricultura', -25))).toBe('agricultores');
    expect(elMas(servicio('educacion', 20))).toBe('estudiantes');
    expect(elMas(servicio('medioambiente', -25))).toBe('ecologistas');
    expect(elMas(servicio('interior', -25))).toBe('militares');
  });

  it('a lo bueno se acostumbran: lo que mejoró una vez va dejando de notarse', () => {
    const partida = nueva();
    const antes = de(partida).grupos.contento.trabajadores;
    de(partida).laboral!.politica.minimo += 0.2;
    const alAnio = meses(partida, 12).trabajadores;
    const aLosSeis = meses(partida, 60).trabajadores;
    expect(alAnio).toBeGreaterThan(antes + 1);
    expect(aLosSeis).toBeLessThan(alAnio);
    expect(aLosSeis).toBeGreaterThan(antes);
  });

  it('en realista, lo que empeora molesta más', () => {
    const facil = nueva();
    const dificil = nueva();
    facil.opciones.dificultad = 'facil';
    dificil.opciones.dificultad = 'realista';
    for (const p of [facil, dificil]) de(p).economia.paro += 0.08;
    expect(meses(dificil, 6).trabajadores).toBeLessThan(meses(facil, 6).trabajadores);
  });

  it('se ve por qué: los puntos de cada tema suman lo que piensan', () => {
    const partida = nueva();
    const { contento } = de(partida).grupos;
    for (const g of GRUPOS_SOCIALES) {
      const motivos = motivosDelGrupo(partida, 'ESP', g);
      expect(motivos).toHaveLength(IMPORTA[g].length);
      const suma = 50 + motivos.reduce((t, m) => t + m.va + m.cambia, 0);
      expect(Math.abs(Math.min(100, Math.max(0, suma)) - contento[g]), g).toBeLessThan(0.6);
    }
  });
});

describe('lo que mueven', () => {
  it('si están peor baja la popularidad, con un límite, y lo de los servicios no se cuenta dos veces', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = (estado.popularidad = 60);
    estado.economia.paro += 0.12;
    estado.economia.inflacion = 0.12;
    meses(partida, 12);
    const baja = antes - estado.popularidad;
    expect(baja).toBeGreaterThan(2);
    expect(baja).toBeLessThanOrEqual(14.01);
    expect(mediaDe(estado.grupos.contento, pesosDe(estado, 'ESP'))).toBeLessThan(
      estado.grupos.base.media,
    );
    // Lo mismo, si los servicios ya habían quitado esos puntos.
    const otra = nueva();
    const suyo = de(otra);
    suyo.popularidad = 60;
    suyo.economia.paro += 0.12;
    suyo.economia.inflacion = 0.12;
    suyo.presupuesto.servicios!.notada = -20;
    meses(otra, 12);
    expect(suyo.popularidad).toBeCloseTo(60, 5);
  });

  it('los descontentos trabajan peor, se van y protestan; al principio, nadie', () => {
    const partida = nueva();
    const estado = de(partida);
    meses(partida, 1);
    const { produce, campo: suelo, malestar: enojo, seVan } = estado.grupos.hacen!;
    for (const n of [produce, suelo, enojo]) expect(Math.abs(n)).toBeLessThan(0.0005);
    expect(Math.abs(seVan)).toBeLessThan(200);
    const [pib, campo, tranquilos] = [
      estado.economia.pib,
      estado.economia.sectores.agricultura.valor,
      malestar(estado),
    ];
    const salidas = salidasDe(estado, MUNDO_2010, { expulsados: 0 });
    for (const g of GRUPOS_SOCIALES) estado.grupos.contento[g] = 10;
    hacerNotar(estado, tamanosDe(estado, 'ESP'), pesosDe(estado, 'ESP'));
    expect(estado.economia.pib).toBeLessThan(pib * 0.99);
    expect(estado.economia.pib).toBeGreaterThan(pib * 0.95);
    expect(estado.economia.sectores.agricultura.valor / campo).toBeLessThan(0.95);
    expect(malestar(estado)).toBeGreaterThan(tranquilos + 0.5);
    expect(salidasDe(estado, MUNDO_2010, { expulsados: 0 })).toBeGreaterThan(salidas + 50000);
    // Los funcionarios y los policías, en los servicios.
    expect(estado.presupuesto.servicios!.grupos!.sanidad).toBeLessThan(-3);
    expect(estado.presupuesto.servicios!.grupos!.interior).toBeLessThan(
      estado.presupuesto.servicios!.grupos!.sanidad!,
    );
    // Y si vuelven a estar como al principio, se recupera.
    estado.grupos.contento = { ...estado.grupos.base.contento };
    const { capital } = estado.economia.sectores.manufactura;
    hacerNotar(estado, tamanosDe(estado, 'ESP'), pesosDe(estado, 'ESP'));
    expect(estado.economia.sectores.manufactura.capital).toBe(capital);
    expect(estado.economia.sectores.agricultura.valor / campo).toBeGreaterThan(0.98);
    expect(estado.presupuesto.servicios!.grupos).toBeUndefined();
    expect(malestar(estado)).toBeCloseTo(tranquilos, 6);
  });

  it('muy contentos, también hay algo que ganar, pero menos', () => {
    for (const [, efectos] of Object.entries(HACE)) {
      for (const que of QUE_HACEN) {
        const par = efectos?.[que];
        if (!par) continue;
        const [mal, bien] = par;
        expect(Math.sign(mal), que).toBe(-Math.sign(bien));
        expect(Math.abs(bien), que).toBeLessThan(Math.abs(mal));
      }
    }
  });

  it('una partida de antes los recibe al cargarla y no cambia nada de golpe', () => {
    const partida = nueva();
    const popularidad = de(partida).popularidad;
    for (const estado of Object.values(partida.paises)) delete estado.grupos;
    ponerElMundo(partida);
    expect(Object.values(partida.paises).every((e) => e.grupos)).toBe(true);
    expect(de(partida).popularidad).toBe(popularidad);
    const copia = structuredClone(de(partida).grupos);
    avanzarGrupos(de(partida), 'ESP', partida.fecha, 1);
    expect(de(partida).grupos.contento.jubilados).toBeCloseTo(copia.contento.jubilados, 1);
  });
});
