/** Los acuerdos entre países se firman en su fecha, y las fechas señaladas del país (tarea f34-a3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/reuniones.json';
import { fechasPasadas, fechasSenaladas } from '../src/sim/fechas-senaladas';
import { anularFirma, celebrarFirma, firmaria, firmasDe, programarFirma } from '../src/sim/firmas';
import { crearMotor, type MensajeMotor } from '../src/sim/motor';
import { impedimentoPeticion } from '../src/sim/negociacion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { opinionDe, personajeDe, recordarle } from '../src/sim/personajes';
import { diaDeLaSemana } from '../src/sim/reloj';
import { decidirReunion } from '../src/sim/reuniones';
import { entradasDe, marcasDe } from '../src/ui/entradas-agenda';
import { reunirYa } from './ayudas/reunir';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 7 },
  paises.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida): PaisConDatos => partida.paises.ESP as PaisConDatos;
const OTRO = 'lider-MAR';
const lider = (partida: Partida) => personajeDe(partida, OTRO)!;
const vigilar = { pide: 'frenarSalidas', dinero: 0 } as const;
const siempre: Azar = { ...crearAzar(1), siguiente: () => 0, probabilidad: () => true };
const enfadar = (partida: Partida, puntos: number): void =>
  recordarle(de(partida), OTRO, { tipo: 'amenaza', puntos, meses: 12 }, partida.fecha);

describe('la firma de un acuerdo', () => {
  it('se acuerda en la reunión y hasta su día no cuenta nada', () => {
    const partida = nueva();
    const { economia, enCurso } = structuredClone(de(partida));
    reunirYa(partida, OTRO, siempre);
    decidirReunion(partida, { tipo: 'sentarse' }, siempre);
    expect(decidirReunion(partida, { tipo: 'proponer', propuesta: vigilar }, siempre)).toBe(true);
    const { mesa, acuerdos = [] } = de(partida).reuniones!;
    const [firma] = firmasDe(partida);
    expect(mesa).toMatchObject({ fin: 'acuerdo', firma: firma!.dia });
    expect(mesa!.acuerdo).toBeUndefined();
    expect(acuerdos).toEqual([]);
    expect(de(partida).economia).toEqual(economia);
    expect(de(partida).enCurso).toEqual(enCurso);
    expect(diaDeLaSemana(firma!.dia)).toBeLessThan(5);
    // Mientras tanto no se puede pedir otra vez, y está en la agenda.
    expect(impedimentoPeticion(partida, lider(partida), 'frenarSalidas')).toBe('porFirmar');
    expect(fechasSenaladas(partida)).toContainEqual(
      expect.objectContaining({ clase: 'firma', dia: firma!.dia }),
    );
  });

  it('en su día se firma y empieza a contar, sin parar la partida', () => {
    const partida = nueva();
    const { dia } = programarFirma(partida, lider(partida), vigilar);
    const motor = crearMotor({ sistemas: [] });
    motor.atender({ tipo: 'empezar', partida });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const mensajes: MensajeMotor[] = [];
    for (let i = 0; i < 500 && motor.partida!.fecha <= dia; i++)
      mensajes.push(...motor.avanzar(250));
    expect(motor.velocidad).toBe(3);
    const estado = de(motor.partida!);
    expect(estado.reuniones!.firmas).toEqual([]);
    expect(estado.reuniones!.acuerdos).toMatchObject([
      { con: OTRO, pide: 'frenarSalidas', desde: dia },
    ]);
    expect(estado.reuniones!.acuerdos![0]!.efectos.irregulares).toBeLessThan(1);
    const contado = mensajes.flatMap((m) => (m.tipo === 'suceso' ? [m] : []));
    expect(contado).toMatchObject([
      { pausado: false, suceso: { hecho: { tipo: 'firmaMigratoria' } } },
    ]);
    expect(fechasPasadas(motor.partida!, 6)).toHaveLength(1);
  });

  it('si se enfada a la otra parte antes del día, no firma: se pierde el acuerdo y popularidad', () => {
    const partida = nueva();
    const firma = programarFirma(partida, lider(partida), vigilar);
    // Un roce pequeño no lo estropea.
    enfadar(partida, -config.firma.margen + 2);
    expect(firmaria(partida, firma)).toBe(true);
    enfadar(partida, -6);
    expect(firmaria(partida, firma)).toBe(false);
    const { popularidad } = de(partida);
    const hecho = celebrarFirma(partida, firma.id, siempre)!;
    expect(hecho.tipo).toBe('firmaRechazada');
    expect(de(partida).popularidad).toBeLessThan(popularidad);
    expect(de(partida).reuniones!.acuerdos ?? []).toEqual([]);
    expect(firmasDe(partida)).toEqual([]);
    expect(celebrarFirma(partida, firma.id, siempre)).toBeNull();
  });

  it('anularla también cuesta: su opinión y la palabra del Gobierno', () => {
    const partida = nueva();
    const { id } = programarFirma(partida, lider(partida), vigilar);
    const opinion = opinionDe(partida, lider(partida));
    const { palabra } = de(partida).reuniones!;
    expect(decidirReunion(partida, { tipo: 'anularFirma', firma: id }, siempre)).toBe(true);
    expect(opinionDe(partida, lider(partida))).toBeLessThan(opinion);
    expect(de(partida).reuniones!.palabra).toBeLessThan(palabra);
    expect(partida.agenda.some((x) => x.firma)).toBe(false);
    expect(anularFirma(partida, id)).toBe(false);
  });
});

describe('las fechas señaladas', () => {
  it('salen de lo que hay en la partida, por orden, y nunca son de antes', () => {
    const partida = nueva();
    partida.fecha = '2010-01-20';
    const estado = de(partida);
    estado.presupuesto.pendientes = [
      { cambio: { tipo: 'emision', importe: 1e9, reparto: null }, desde: '2010-02-01' },
      { cambio: { tipo: 'recompra', importe: 1e9 }, desde: '2010-02-01' },
    ];
    estado.reuniones!.acuerdos = [
      { id: 'viejo', con: 'prensa', pide: 'tregua', desde: '', hasta: '2010-01-05', efectos: {} },
      {
        id: 'vale',
        con: 'sindicatos',
        pide: 'pazSocial',
        desde: '',
        hasta: '2010-06-05',
        efectos: {},
      },
      {
        id: 'malo',
        con: 'oposicion',
        pide: 'represalia',
        desde: '',
        hasta: '2010-07-05',
        efectos: {},
      },
    ];
    const fechas = fechasSenaladas(partida);
    const dias = fechas.map(({ dia }) => dia);
    expect(dias).toEqual([...dias].sort());
    expect(dias[0]! >= partida.fecha).toBe(true);
    const clases = fechas.map(({ clase }) => clase);
    // El BCE decide los tipos, vence deuda, entran en vigor los dos cambios juntos y acaban dos acuerdos.
    for (const clase of ['tipos', 'gobernador', 'deuda', 'cambios'] as const) {
      expect(
        clases.filter((x) => x === clase),
        clase,
      ).toHaveLength(1);
    }
    expect(clases.filter((x) => x === 'finAcuerdo')).toHaveLength(2);
    // Con sus textos, y en el calendario.
    const entradas = entradasDe(partida);
    for (const { texto, corto } of entradas) {
      expect(`${texto} ${corto}`).not.toMatch(/juego\.|undefined|NaN|\{/);
    }
    expect(entradas.some(({ texto }) => texto.startsWith('El BCE decide'))).toBe(true);
    expect(marcasDe(entradas, '2010-02-01').length).toBeGreaterThanOrEqual(3);
  });

  it('en todos los países: siempre con texto', () => {
    for (const id of ['USA', 'CUB', 'NGA', 'ECU', 'MCO', 'VEN', 'CHN']) {
      const partida = nueva();
      partida.jugador.paisId = id;
      for (const { texto, icono } of entradasDe(partida)) {
        expect(texto, id).not.toMatch(/juego\.|undefined|NaN|\{/);
        expect(icono, id).toBeTruthy();
      }
    }
  });
});
