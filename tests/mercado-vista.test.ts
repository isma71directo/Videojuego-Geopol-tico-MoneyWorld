// @vitest-environment happy-dom
/** Economía › Recursos: de quién son las empresas y los precios del mundo (Fase 51). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { explotaHoy } from '../src/sim/explotacion';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearMotor, ponerElMes } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { conRecursos, valorDeMinas, type ConRecursos } from '../src/sim/recursos';
import { MINERALES } from '../src/sim/recursos-2010';
import { empresasDe, preciosDeHoy, serieDe } from '../src/sim/resumen-mercado';
import { mirarEmpresas, vistaEmpresas } from '../src/ui/empresas-recursos-vista';
import { contenidoPanel } from '../src/ui/ficha-pais';
import { SONIDO_TIPO } from '../src/ui/hechos-vista';
import { mirarPrecios, precioDe, vistaPrecios } from '../src/ui/precios-vista';
import { crearRecursosMapa } from '../src/ui/recursos-mapa';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5100;
const nueva = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    conjunto.paises,
    gobiernos,
  );
type Estado = Partida['paises'][string] & ConRecursos;
const de = (partida: Partida, pais = partida.jugador.paisId): Estado => {
  const estado = partida.paises[pais];
  if (!conRecursos(estado)) throw new Error('sin recursos');
  return estado as Estado;
};
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const decidirDe = (partida: Partida) =>
  vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
function enPantalla(elemento: HTMLElement) {
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`no está ${sel}`);
    return e;
  };
  return {
    ver,
    hay: (sel: string) => !!elemento.querySelector(sel),
    pulsar: (sel: string, nombre?: string) => {
      const b = nombre
        ? [...ver(sel).querySelectorAll('button')].find((x) => texto(x) === nombre)
        : ver(sel);
      if (!b) throw new Error(`no está ${nombre}`);
      b.click();
    },
  };
}
beforeEach(() => document.body.replaceChildren());

describe('lo que se ve del mercado', () => {
  it('en 2010 los precios son los de siempre y nadie ha ganado ni perdido', () => {
    const partida = nueva('CHL');
    const filas = preciosDeHoy(partida, 'CHL');
    expect(filas).toHaveLength(14);
    for (const f of filas) expect([f.que, f.gana, f.cambia]).toEqual([f.que, 0, 0]);
    const cobre = filas.find((f) => f.que === 'cobre')!;
    expect(cobre.vende).toBeGreaterThan(0);
    expect(filas.find((f) => f.que === 'petroleo')!.vende).toBeLessThan(0);
  });

  it('si el cobre sube, Chile gana y China pierde', () => {
    const partida = nueva('CHL');
    partida.minerales!.precio.cobre = 1.5;
    const gana = (pais: string): number =>
      preciosDeHoy(partida, pais).find((f) => f.que === 'cobre')!.gana;
    expect(gana('CHL')).toBeGreaterThan(5e9);
    expect(gana('CHN')).toBeLessThan(-1e9);
    // Y al bajar, al contrario: no es gratis depender de un mineral.
    partida.minerales!.precio.cobre = 0.6;
    expect(gana('CHL')).toBeLessThan(-5e9);
  });

  it('la serie de cada recurso empieza en 2010', () => {
    const partida = nueva('ESP');
    partida.minerales!.serie.push(MINERALES.map((_, i) => 1 + i / 10));
    expect(serieDe(partida, 'hierro')).toEqual([1, 1 + MINERALES.indexOf('hierro') / 10]);
    expect(serieDe(partida, 'petroleo')[0]).toBe(1);
  });

  it('las empresas, de lo que más vale a lo que menos', () => {
    const filas = empresasDe(nueva('SAU'), 'SAU');
    expect(filas[0]).toMatchObject({ que: 'petroleo', hoy: { quien: 'estado' }, debe: 0 });
    expect(filas.map((f) => f.vale)).toEqual([...filas.map((f) => f.vale)].sort((a, b) => b - a));
  });
});

describe('la pestaña de las empresas', () => {
  it('se ve lo que cuesta antes de cambiar de dueño, y se cambia al aplicar', () => {
    const partida = nueva('ESP');
    mirarEmpresas(partida, 'cobre');
    const decidir = decidirDe(partida);
    const p = enPantalla(vistaEmpresas({ partida, decidir }).elemento);
    expect(p.hay('[data-foco="quien-aplicar"]')).toBe(false);
    p.pulsar('[data-norma="quien"] [data-parte="estado"]');
    expect(texto(p.ver('[data-norma="quien"]'))).toMatch(/Coste.*M\$ en \d+ años/);
    // Sin pagar no cuesta dinero, pero sube la prima de riesgo y otros países se enfadan.
    p.pulsar('[data-norma="quien"] .obras__eleccion', 'No pagar');
    expect(texto(p.ver('[data-norma="quien"]'))).not.toMatch(/Coste/);
    expect(texto(p.ver('[data-norma="quien"]'))).toContain('Prima de riesgo');
    p.pulsar('[data-foco="quien-aplicar"]');
    expect(decidir).toHaveBeenCalledOnce();
    expect(explotaHoy(de(partida), 'ESP', 'cobre').quien).toBe('estado');
    expect(texto(p.ver('.recursos__lista tr[data-recurso="cobre"]'))).toContain('Conflicto hasta');
    // Recién cambiada, no se puede volver a cambiar.
    p.pulsar('[data-norma="quien"] [data-parte="pais"]');
    expect(p.hay('[data-foco="quien-aplicar"]')).toBe(false);
  });

  it('cobrar más da ingresos hoy y menos producción cada año', () => {
    const partida = nueva('CHL');
    mirarEmpresas(partida, 'cobre');
    const p = enPantalla(vistaEmpresas({ partida, decidir: decidirDe(partida) }).elemento);
    const barra = p.ver('[data-foco="cobra"]') as HTMLInputElement;
    barra.value = '60';
    barra.dispatchEvent(new Event('change', { bubbles: true }));
    const caja = texto(p.ver('[data-norma="cobra"]'));
    expect(caja).toMatch(/Ingresos del Estado\+/);
    expect(caja).toMatch(/Producción−[\d,]+\s%\scada año/);
    p.pulsar('[data-foco="cobra-aplicar"]');
    expect(explotaHoy(de(partida), 'CHL', 'cobre').cobra).toBeCloseTo(0.6);
    expect(p.hay('[data-foco="cobra-aplicar"]')).toBe(false);
  });

  it('un país sin recursos lo dice', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    estado.recursos.minas = {};
    for (const que of ['petroleo', 'gas'] as const) estado.energia!.combustibles![que].saca = 0;
    expect(empresasDe(partida, 'ESP')).toEqual([]);
    const p = enPantalla(vistaEmpresas({ partida, decidir: decidirDe(partida) }).elemento);
    expect(texto(p.ver('.gob__nota'))).toMatch(/no explota/);
  });
});

describe('la pestaña de los precios', () => {
  const abrir = (partida: Partida) => {
    const decidir = decidirDe(partida);
    const irACombustibles = vi.fn();
    const vista = vistaPrecios({ partida, decidir, irACombustibles });
    return { ...enPantalla(vista.elemento), decidir, irACombustibles, vista };
  };

  it('cada precio, en su unidad', () => {
    expect(precioDe('petroleo', 1)).toMatch(/\$ por barril/);
    expect(precioDe('cobre', 1)).toMatch(/^7\.\d{3} \$ por tonelada$/);
    expect(precioDe('oro', 1)).toMatch(/\$ por kilo$/);
  });

  it('la cinta y la lista tienen los catorce, y la copia de la cinta no se lee dos veces', () => {
    const p = abrir(nueva('ESP'));
    expect(p.ver('.precios__cinta').querySelectorAll('li')).toHaveLength(28);
    expect(p.ver('.precios__cinta').querySelectorAll('ul[aria-hidden="true"]')).toHaveLength(1);
    expect(p.ver('.precios__lista tbody').children).toHaveLength(14);
  });

  it('el gráfico aparece con los meses y el mes nuevo se dibuja', () => {
    const partida = nueva('CHL');
    mirarPrecios(partida, 'cobre');
    const p = abrir(partida);
    expect(p.hay('.precios__grafico svg.grafico, .precios__grafico .grafico')).toBe(false);
    for (let n = 0; n < 14; n++) partida.minerales!.serie.push(MINERALES.map(() => 1 + n / 20));
    partida.fecha = '2011-03-01';
    p.vista.actualizar();
    const ejes = [...p.ver('.precios__grafico').querySelectorAll('.grafico__eje')].map(texto);
    // Una marca por año, sin repetir.
    expect(ejes.filter((x) => /^20\d\d$/.test(x))).toEqual(['2010', '2011']);
  });

  it('dejar de vender fuera se ve antes, se aplica y queda dicho', () => {
    const partida = nueva('CHL');
    mirarPrecios(partida, 'cobre');
    const p = abrir(partida);
    p.pulsar('[data-norma="veto"]', 'Prohibida');
    expect(texto(p.ver('[data-norma="veto"]'))).toMatch(/Ventas que se pierden, al año[\d.]+ M\$/);
    p.pulsar('[data-foco="veto-aplicar"]');
    expect(de(partida).recursos.veto?.cobre).toBeTruthy();
    expect(texto(p.ver('tr[data-recurso="cobre"]'))).toContain('No se vende fuera');
  });

  it('una reserva se paga: se ve el coste de llenarla y de mantenerla', () => {
    const partida = nueva('DEU');
    mirarPrecios(partida, 'tierrasRaras');
    const p = abrir(partida);
    p.pulsar('[data-norma="reserva"]', '12 meses');
    expect(texto(p.ver('[data-norma="reserva"]'))).toMatch(
      /Coste de llenarla.*Coste de mantenerla/,
    );
    p.pulsar('[data-foco="reserva-deshacer"]');
    expect(p.hay('[data-foco="reserva-aplicar"]')).toBe(false);
    p.pulsar('[data-norma="reserva"]', '6 meses');
    p.pulsar('[data-foco="reserva-aplicar"]');
    expect(de(partida).recursos.explotacion?.guarda?.tierrasRaras?.meses).toBe(6);
  });

  it('el petróleo y el gas llevan a su pantalla', () => {
    const partida = nueva('SAU');
    mirarPrecios(partida, 'petroleo');
    const p = abrir(partida);
    p.pulsar('[data-foco="ir-combustibles"]');
    expect(p.irACombustibles).toHaveBeenCalledOnce();
    expect(p.hay('[data-norma="veto"]')).toBe(false);
  });
});

describe('lo que llega a la pantalla', () => {
  it('cada mes, los precios del petróleo y de los minerales', () => {
    const partida = nueva('ESP');
    const motor = crearMotor({ sistemas: [] });
    motor.atender({ tipo: 'empezar', partida: structuredClone(partida), pausaAutomatica: false });
    const copia = structuredClone(partida);
    copia.combustibles!.precio.petroleo = 1.4;
    copia.minerales!.precio.cobre = 1.3;
    copia.fecha = '2010-02-01';
    copia.avisos = [];
    ponerElMes(partida, copia);
    expect(partida.combustibles!.precio.petroleo).toBe(1.4);
    expect(partida.minerales!.precio.cobre).toBe(1.3);
    expect(partida.fecha).toBe('2010-02-01');
    // Lo que lleva la pantalla no se pisa.
    expect(partida.avisos).toBeUndefined();
  });

  it('la ficha de un país lleva su PIB de ahora, no el de 2010', () => {
    const pais = conjunto.paises.CHL!;
    const panel = document.createElement('div');
    panel.append(
      ...(contenidoPanel(pais, conjunto, () => undefined, {
        deAhora: { pib: 3.5e11, pibPerCapita: 20_000 },
      }).filter((x) => x instanceof Node) as Node[]),
    );
    expect(texto(panel)).toContain('PIB350.000 M$');
    expect(texto(panel)).toContain('20.000 $');
  });

  it('lo que valen las minas cambia con los precios', () => {
    const partida = nueva('CHL');
    const antes = valorDeMinas(de(partida), partida.minerales!.precio);
    partida.minerales!.precio.cobre = 2;
    expect(valorDeMinas(de(partida), partida.minerales!.precio)).toBeGreaterThan(1.5 * antes);
  });

  it('un yacimiento nuevo sale en el mapa una vez, y los de antes no', () => {
    vi.useFakeTimers();
    const partida = nueva('ESP');
    const accion = { id: 'h1', tipo: 'yacimientoNuevo', pais: 'ESP', fecha: '2010-05-01' };
    const recursos = { que: 'cobre', region: 'ESP-andalucia', hallado: 400, grande: 1 };
    const historial = (de(partida).historial = [{ ...accion, recursos } as never]);
    // (Desde lejos no se distinguen las regiones: sale donde la noticia.)
    const mapa = { enlacesDeRegiones: () => [], puntosEnPantalla: () => [[10, 20]] } as never;
    const m = crearRecursosMapa(mapa, partida, () => false, vi.fn());
    m.refrescar();
    expect(m.elemento.querySelectorAll('.hallazgos__uno')).toHaveLength(0);
    historial.push({ ...accion, id: 'h2', recursos } as never);
    m.refrescar();
    m.refrescar();
    expect(m.elemento.querySelectorAll('.hallazgos__uno')).toHaveLength(1);
    expect(texto(m.elemento.querySelector('.hallazgos__uno b'))).toMatch(/^\+400/);
    vi.advanceTimersByTime(7000);
    expect(m.elemento.querySelectorAll('.hallazgos__uno')).toHaveLength(0);
    vi.useRealTimers();
  });

  it('los avisos del mercado suenan', () => {
    for (const tipo of ['veto', 'precioMineral', 'faltaMineral'] as const)
      expect(SONIDO_TIPO[tipo], tipo).toBeTruthy();
  });
});
