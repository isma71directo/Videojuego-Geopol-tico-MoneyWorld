/** Dejar de compartir la moneda (tarea f27-t3): salida pactada, inmediata y lo que trae cada una. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { ofertasDeAyuda } from '../src/sim/acreedores';
import { crearAzar } from '../src/sim/azar';
import { avanzarMes } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { aTexto, archivoDe, desempaquetar } from '../src/sim/guardado';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirMoneda, impedimento } from '../src/sim/politica-cambiaria';
import { mandoDe, sistemaBancoCentral } from '../src/sim/politica-monetaria';
import {
  avanzarSalidas,
  caidaAlSalir,
  decidirSalida,
  impedimentoUnion,
  mesDeLasSalidas,
  mesesHastaSalir,
  preverLeySalida,
  preverSalida,
  salirDeLaUnion,
} from '../src/sim/salida-union';
import { sistemaMoneda } from '../src/sim/sistema-moneda';
import { bancoDelPais, miembrosDe, papelDe, unionDelPais } from '../src/sim/uniones';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);
const inmediata = { tipo: 'salir', modo: 'inmediata' } as const;
const pactada = { tipo: 'salir', modo: 'pactada' } as const;

/** Unos meses con los tipos, la moneda y la economía. */
function pasar(partida: Partida, meses: number): void {
  const azar = crearAzar(1);
  for (let mes = 0; mes < meses; mes++) {
    const fecha = sumarMeses(partida.fecha, 1).slice(0, 8) + '01';
    partida.fecha = fecha;
    const pasos = [
      { ritmo: 'diario', fecha },
      { ritmo: 'mensual', fecha },
    ] as const;
    sistemaBancoCentral([...pasos], partida, azar);
    sistemaMoneda([...pasos], partida, azar);
    for (const { economia } of Object.values(partida.paises)) if (economia) avanzarMes(economia);
  }
}

describe('la salida inmediata', () => {
  it('estrena moneda y banco central, y la unión sigue sin el país', () => {
    const partida = nueva();
    const reservas = partida.monedas!.EUR!.reservas;
    expect(decidirSalida(partida, 'ESP', inmediata)).toBe(true);
    expect(bancoDelPais('ESP', partida)).toBe('ESP');
    expect(unionDelPais('ESP', partida)).toBeNull();
    expect(papelDe('ESP', partida)).toBe('propio');
    expect(miembrosDe('EUR', partida)).toHaveLength(15);
    expect(miembrosDe('EUR', {})).toHaveLength(16);
    expect(mandoDe(partida, 'ESP')).toBe('gobierno');
    const { ESP, EUR } = partida.monedas!;
    expect(ESP).toMatchObject({ regimen: 'flotante', controles: 2 });
    expect(ESP!.valor).toBeLessThan(EUR!.valor - 0.15);
    expect(ESP!.reservas).toBeGreaterThan(0);
    expect(EUR!.reservas + ESP!.reservas).toBeCloseTo(reservas, -1);
    // Ya puede hacer lo que no podía.
    partida.monedas!.ESP!.mercado = ESP!.valor;
    expect(impedimento(partida, 'ESP', { tipo: 'regimen', ancla: 'USA' })).not.toBe('compartida');
    expect(decidirMoneda(partida, 'ESP', { tipo: 'reservas', importe: 1e9 })).toBe(true);
    // Y no se sale dos veces.
    expect(decidirSalida(partida, 'ESP', inmediata)).toBe(false);
  });

  it('al principio la economía empeora: menos actividad, más paro, más precios y más deuda', () => {
    const sale = nueva();
    const sigue = nueva();
    decidirSalida(sale, 'ESP', inmediata);
    pasar(sale, 6);
    pasar(sigue, 6);
    const [a, b] = [sigue, sale].map((p) => p.paises.ESP!) as [typeof sale.paises.ESP, never];
    const mal = b as NonNullable<typeof a>;
    expect(mal.economia!.pib).toBeLessThan(a!.economia!.pib * 0.95);
    expect(mal.economia!.paro).toBeGreaterThan(a!.economia!.paro + 0.01);
    expect(mal.economia!.nivelPrecios).toBeGreaterThan(a!.economia!.nivelPrecios * 1.02);
    expect(mal.presupuesto!.deuda).toBeGreaterThan(a!.presupuesto!.deuda * 1.08);
    expect(mal.popularidad).toBeLessThan(a!.popularidad - 5);
  });

  it('los socios también lo notan, y más si el que se va es grande', () => {
    const grande = nueva();
    const pequeno = nueva();
    decidirSalida(grande, 'ESP', inmediata);
    salirDeLaUnion(pequeno, 'MLT', 'inmediata', pequeno.fecha);
    const de = (p: Partida): number => p.paises.ITA!.economia!.confianzaConsumidores;
    expect(de(grande)).toBeLessThan(de(pequeno));
    expect(de(pequeno)).toBeLessThan(de(nueva()));
    expect(grande.paises.GBR!.economia).toEqual(original.paises.GBR!.economia);
  });

  it('fuera del euro ya no hay fondo de rescate', () => {
    const partida = nueva();
    const fuentes = (): string[] =>
      ofertasDeAyuda('ESP', partida.paises, '2011-01-01').map((o) => o.fuente);
    expect(fuentes()).toContain('eurozona');
    decidirSalida(partida, 'ESP', inmediata);
    expect(fuentes()).not.toContain('eurozona');
  });
});

describe('la salida pactada', () => {
  it('pasa por el Parlamento y tarda un año, con fuga de dinero mientras tanto', () => {
    const partida = nueva();
    // (Con mayoría de sobra, sale seguro.)
    partida.paises.ESP!.camara!.mayoria = 0.5;
    expect(decidirSalida(partida, 'ESP', pactada)).toBe(true);
    expect(impedimentoUnion(partida, 'ESP', pactada)).toBe('enCurso');
    avanzarSalidas(partida, '2010-02-15', crearAzar(1));
    expect(partida.salidas!.ESP!.fase).toBe('tramite');
    avanzarSalidas(partida, partida.salidas!.ESP!.fecha, crearAzar(1));
    expect(partida.salidas!.ESP!.fase).toBe('transicion');
    const voto = partida.paises.ESP!.historial!.at(-1)!;
    expect(voto).toMatchObject({ tipo: 'salidaAprobada', votacion: { ley: 'salidaUnion' } });
    const { confianzaConsumidores } = partida.paises.ESP!.economia!;
    const { recargo } = partida.paises.ESP!.mercado!;
    mesDeLasSalidas(partida, crearAzar(1));
    expect(partida.paises.ESP!.economia!.confianzaConsumidores).toBeLessThan(confianzaConsumidores);
    expect(partida.paises.ESP!.mercado!.recargo).toBeGreaterThan(recargo);
    expect(papelDe('ESP', partida)).toBe('union');
    avanzarSalidas(partida, partida.salidas!.ESP!.fecha, crearAzar(1));
    expect(papelDe('ESP', partida)).toBe('propio');
    expect(partida.salidas!.ESP).toBeUndefined();
  });

  it('si el Parlamento la rechaza, no se sale y hay que esperar', () => {
    const partida = nueva();
    partida.paises.ESP!.camara!.mayoria = -0.4;
    decidirSalida(partida, 'ESP', pactada);
    avanzarSalidas(partida, partida.salidas!.ESP!.fecha, crearAzar(1));
    expect(partida.salidas!.ESP!.fase).toBe('espera');
    expect(papelDe('ESP', partida)).toBe('union');
    expect(partida.paises.ESP!.popularidad).toBeLessThan(original.paises.ESP!.popularidad);
    expect(impedimentoUnion(partida, 'ESP', pactada)).toBe('espera');
    expect(impedimentoUnion(partida, 'ESP', inmediata)).toBeNull();
    avanzarSalidas(partida, partida.salidas!.ESP!.fecha, crearAzar(1));
    expect(impedimentoUnion(partida, 'ESP', pactada)).toBeNull();
  });

  it('se puede dar marcha atrás: retirar la ley es gratis; cancelar la salida, no', () => {
    const partida = nueva();
    decidirSalida(partida, 'ESP', pactada);
    const { popularidad } = partida.paises.ESP!;
    expect(decidirSalida(partida, 'ESP', { tipo: 'quedarse' })).toBe(true);
    expect(partida.paises.ESP!.popularidad).toBe(popularidad);
    partida.salidas = { ESP: { fase: 'transicion', fecha: '2011-01-01' } };
    expect(decidirSalida(partida, 'ESP', { tipo: 'quedarse' })).toBe(true);
    expect(partida.paises.ESP!.popularidad).toBeLessThan(popularidad);
    expect(partida.salidas.ESP!.fase).toBe('espera');
    expect(decidirSalida(partida, 'ESP', { tipo: 'quedarse' })).toBe(false);
  });

  it('hace menos daño que la inmediata, y una crisis larga le da votos', () => {
    expect(caidaAlSalir(original, 'ESP', 'pactada')).toBeLessThan(
      caidaAlSalir(original, 'ESP', 'inmediata'),
    );
    const anio = (modo: 'pactada' | 'inmediata'): number => {
      const mes = mesesHastaSalir(modo) + 12;
      const [con, sin] = [modo, null].map((m) => preverSalida(original, 'ESP', m, mes)[mes]!.pib);
      return con! / sin!;
    };
    expect(anio('pactada')).toBeLessThan(1);
    expect(anio('inmediata')).toBeLessThan(anio('pactada'));
    const estado = structuredClone(original.paises.ESP!);
    const antes = preverLeySalida(estado)!.apoyo;
    estado.economia!.paro = 0.27;
    estado.mercado!.prima = 16;
    expect(preverLeySalida(estado)!.apoyo).toBeGreaterThan(antes + 0.1);
  });
});

describe('las demás uniones, la IA, el motor y las partidas guardadas', () => {
  it('también se deja el franco CFA o el dólar; quien tiene moneda propia no sale de nada', () => {
    for (const pais of ['SEN', 'ECU']) {
      const partida = nueva();
      expect(decidirSalida(partida, pais, inmediata), pais).toBe(true);
      expect(partida.monedas![pais]!.reservas, pais).toBeGreaterThan(0);
      pasar(partida, 3);
      expect(partida.paises[pais]!.economia!.pib, pais).toBeGreaterThan(0);
    }
    expect(impedimentoUnion(original, 'GBR', inmediata)).toBe('propia');
  });

  it('la IA solo se va en una crisis larga y con el Gobierno en contra', () => {
    const hartos = (prima: number): number => {
      const partida = nueva();
      const { GRC } = partida.paises;
      GRC!.popularidad = 20;
      GRC!.economia!.paro = 0.25;
      const azar = crearAzar(2);
      for (let mes = 0; mes < 200; mes++) {
        GRC!.mercado!.prima = prima;
        mesDeLasSalidas(partida, azar);
      }
      return (
        Object.keys(partida.salidas ?? {}).length + Object.keys(partida.monedasPropias ?? {}).length
      );
    };
    expect(hartos(3)).toBe(0);
    expect(hartos(20)).toBe(1);
  });

  it('por el motor: la orden vuelve con la moneda nueva', () => {
    const motor = crearMotor({ sistemas: [sistemaMoneda] });
    motor.atender({ tipo: 'empezar', partida: nueva() });
    const [banco] = motor.atender({ tipo: 'moneda', accion: inmediata });
    expect(banco).toMatchObject({
      tipo: 'banco',
      id: 'ESP',
      monedasPropias: { ESP: { de: 'EUR' } },
    });
  });

  it('se guarda y se carga', () => {
    const partida = nueva();
    decidirSalida(partida, 'ESP', inmediata);
    const texto = aTexto(archivoDe(partida, '0.28.0', new Date(0)));
    expect(desempaquetar(JSON.parse(texto)).partida).toEqual(partida);
  });
});
