/** Los personajes de las reuniones: cómo son, lo que piensan y lo que hacen (tarea f34-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { representante } from '../src/datos/gobiernos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { probabilidadAlMes, type PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import { sumarMeses } from '../src/sim/efectos';
import { cambiarImpuesto } from '../src/sim/impuestos';
import { preverLey } from '../src/sim/parlamento';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  CARACTERES,
  DEL_PAIS,
  idDelLider,
  idDelMinistro,
  influenciaDe,
  lideresCercanos,
  ministrosConQuienHablar,
  motivosDeOpinion,
  opinionDe,
  personajeDe,
  recordarle,
  type DelPais,
} from '../src/sim/personajes';
import { MINISTERIOS } from '../src/sim/presupuesto';
import { ponerAlDia, ponerReuniones, sistemaReuniones } from '../src/sim/reuniones';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const originales: Record<string, Partida> = {};
const nueva = (paisId = 'ESP'): Partida =>
  structuredClone(
    (originales[paisId] ??= crearPartida(
      { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
      paises,
      gobiernos,
    )),
  );
const de = (partida: Partida) => partida.paises[partida.jugador.paisId] as PaisConDatos;
const opinion = (partida: Partida, id: Parameters<typeof personajeDe>[1]): number =>
  opinionDe(partida, personajeDe(partida, id)!);

describe('quiénes son', () => {
  it('cada país tiene sus cinco, sus ministros y los líderes de los demás', () => {
    for (const pais of ['ESP', 'USA', 'SAU', 'NGA', 'CHN']) {
      const partida = nueva(pais);
      for (const quien of DEL_PAIS) {
        const p = personajeDe(partida, quien)!;
        expect(CARACTERES, `${pais} ${quien}`).toContain(p.caracter);
        expect(p.pais).toBe(pais);
        const suya = opinionDe(partida, p);
        expect(suya).toBeGreaterThan(15);
        expect(suya).toBeLessThan(75);
        // Los motivos suman lo que piensa.
        const suma = motivosDeOpinion(partida, p).reduce((t, m) => t + m.puntos, 0);
        expect(suma).toBeCloseTo(suya, 5);
      }
      const ministros = ministrosConQuienHablar(partida);
      expect(ministros.length).toBe(MINISTERIOS.length - 1);
      expect(ministros.every((m) => m.ministerio !== 'presidencia')).toBe(true);
      const lideres = lideresCercanos(partida);
      expect(lideres.length).toBeGreaterThanOrEqual(8);
      expect(lideres).not.toContain(pais);
      expect(new Set(lideres).size).toBe(lideres.length);
    }
    expect(personajeDe(nueva(), idDelLider('ESP'))).toBeNull();
    expect(personajeDe(nueva(), idDelLider('NADIE'))).toBeNull();
  });

  it('son siempre los mismos y no todos iguales', () => {
    const [a, b] = [nueva(), nueva()];
    for (const quien of DEL_PAIS) expect(personajeDe(a, quien)).toEqual(personajeDe(b, quien));
    const vistos = new Set(
      Object.keys(a.paises)
        .filter((id) => id !== 'ESP')
        .map((id) => personajeDe(a, idDelLider(id))?.caracter),
    );
    for (const caracter of CARACTERES) expect(vistos).toContain(caracter);
  });

  it('con los demás países habla quien lleva su política exterior', () => {
    expect(representante(gobiernos.DEU)!.persona).toBe(gobiernos.DEU.gobierno.persona);
    expect(representante(gobiernos.FRA)!.persona).toBe(gobiernos.FRA.estado.persona);
    expect(representante(gobiernos.JPN)!.persona).toBe(gobiernos.JPN.gobierno.persona);
  });
});

describe('lo que piensan', () => {
  it('los sindicatos, peor con más paro y con más impuestos a las personas', () => {
    const partida = nueva();
    const antes = opinion(partida, 'sindicatos');
    de(partida).economia.paro += 0.03;
    const conParo = opinion(partida, 'sindicatos');
    expect(conParo).toBeLessThan(antes - 5);
    const { impuestos } = de(partida).presupuesto;
    cambiarImpuesto(impuestos, 'iva', {
      general: impuestos.iva.general + 6,
      reducido: impuestos.iva.reducido + 4,
      superreducido: impuestos.iva.superreducido + 4,
    });
    expect(opinion(partida, 'sindicatos')).toBeLessThan(conParo - 2);
  });

  it('las empresas, mejor si pagan menos; las regiones, si reciben más', () => {
    const partida = nueva();
    const [empresarios, regiones] = [opinion(partida, 'empresarios'), opinion(partida, 'regiones')];
    const { impuestos, ministerios } = de(partida).presupuesto;
    cambiarImpuesto(impuestos, 'sociedades', { general: 12, pymes: 10 });
    expect(opinion(partida, 'empresarios')).toBeGreaterThan(empresarios + 1);
    ministerios.territorial.programas *= 0.4;
    expect(opinion(partida, 'regiones')).toBeLessThan(regiones - 4);
  });

  it('empeorar los servicios que les importan les disgusta', () => {
    const partida = nueva();
    const antes = opinion(partida, 'sindicatos');
    const { servicios } = de(partida).presupuesto;
    for (const m of ['sanidad', 'educacion', 'trabajo'] as const) servicios!.calidad[m] -= 12;
    expect(opinion(partida, 'sindicatos')).toBeLessThan(antes - 6);
  });

  it('un líder agradece la ayuda y no olvida una presión', () => {
    const partida = nueva();
    const antes = opinion(partida, idDelLider('PRT'));
    partida.paises.PRT!.ayudadoPor = { ESP: 1 };
    const agradecido = opinion(partida, idDelLider('PRT'));
    expect(agradecido).toBeGreaterThan(antes);
    de(partida).pedido = { PRT: { hasta: '2011-01-01', resultado: 'mal' } };
    expect(opinion(partida, idDelLider('PRT'))).toBeLessThan(agradecido - 10);
  });

  it('lo que recuerdan se va olvidando; a un ministro le cambia la lealtad', () => {
    const partida = nueva();
    const antes = opinion(partida, 'prensa');
    recordarle(de(partida), 'prensa', { tipo: 'x', puntos: -20, meses: 12 }, partida.fecha);
    expect(opinion(partida, 'prensa')).toBeCloseTo(antes - 20, 0);
    partida.fecha = sumarMeses(partida.fecha, 6);
    expect(opinion(partida, 'prensa')).toBeCloseTo(antes - 10, 0);
    partida.fecha = sumarMeses(partida.fecha, 7);
    expect(opinion(partida, 'prensa')).toBeCloseTo(antes, 0);
    const { lealtad } = de(partida).gabinete!.ministros.sanidad;
    recordarle(de(partida), idDelMinistro('sanidad'), { tipo: 'x', puntos: 9, meses: 1 }, '');
    expect(de(partida).gabinete!.ministros.sanidad.lealtad).toBeCloseTo(lealtad + 9, 5);
  });
});

describe('lo que hacen por su cuenta', () => {
  it('en 2010 no se nota nada', () => {
    const partida = nueva();
    const { sucesos, votos } = de(partida).reuniones!;
    for (const factor of Object.values(sucesos!)) expect(factor).toBeCloseTo(1, 6);
    expect(votos!.oposicion).toBeCloseTo(0, 6);
  });

  it('descontentos hacen daño; contentos, ayudan', () => {
    for (const quien of DEL_PAIS as readonly DelPais[]) {
      const [mal, bien] = [influenciaDe(quien, 10, 50), influenciaDe(quien, 90, 50)];
      if (mal.votos !== undefined) expect(mal.votos).toBeLessThan(bien.votos!);
      if (mal.alMes !== undefined) expect(mal.alMes).toBeLessThan(bien.alMes!);
      for (const [tipo, factor] of Object.entries(mal.sucesos ?? {})) {
        const mejor = bien.sucesos![tipo as keyof typeof bien.sucesos]!;
        if (tipo === 'inversion') expect(factor).toBeLessThan(mejor);
        else expect(factor).toBeGreaterThan(mejor);
      }
    }
  });

  it('unos sindicatos enfadados convocan más huelgas, y la oposición quita votos', () => {
    const partida = nueva();
    const estado = de(partida);
    const huelgas = probabilidadAlMes('huelga', 'ESP', estado);
    const votos = preverLey(estado, [], 0)!.apoyo;
    recordarle(estado, 'sindicatos', { tipo: 'x', puntos: -40, meses: 24 }, partida.fecha);
    recordarle(estado, 'oposicion', { tipo: 'x', puntos: -30, meses: 24 }, partida.fecha);
    ponerAlDia(partida);
    expect(probabilidadAlMes('huelga', 'ESP', estado)).toBeGreaterThan(huelgas * 1.2);
    expect(preverLey(estado, [], 0)!.apoyo).toBeLessThan(votos - 0.01);
  });

  it('la prensa mueve la popularidad cada mes', () => {
    const partida = nueva();
    const estado = de(partida);
    recordarle(estado, 'prensa', { tipo: 'x', puntos: -40, meses: 36 }, partida.fecha);
    const antes = estado.popularidad;
    sistemaReuniones([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, crearAzar(1));
    expect(estado.popularidad).toBeLessThan(antes);
  });

  it('una partida guardada sin reuniones las recibe al cargar', () => {
    const partida = nueva();
    delete de(partida).reuniones;
    ponerReuniones(partida);
    expect(de(partida).reuniones!.en2010.paro).toBe(de(partida).economia.paro);
  });
});
