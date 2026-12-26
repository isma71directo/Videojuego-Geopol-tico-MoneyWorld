/** La electricidad: las centrales y la demanda de cada país, y lo que decide el Gobierno (Fase 45). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/energia.json';
import {
  cambioDeEnergia,
  condicionesDeEnergia,
  preverEnergia,
  sistemaEnergia,
  type CambioEnergia,
} from '../src/sim/decidir-energia';
import { ponerCombustibles } from '../src/sim/combustibles';
import { ponerResiduos } from '../src/sim/residuos';
import { ponerTelecom } from '../src/sim/telecom';
import { ponerAgua } from '../src/sim/agua';
import { ponerRecursos } from '../src/sim/recursos';
import { ponerVivienda } from '../src/sim/vivienda';
import { sistemaInfraestructuras } from '../src/sim/decidir-infraestructuras';
import {
  co2De,
  conEnergia,
  costeDeLasAyudas,
  costeDeNueva,
  loQueGanaElEstado,
  parteLimpia,
  ponerEnergia,
  producirCon,
  riesgoNuclear,
  riosLibres,
  type EstadoConEnergia,
} from '../src/sim/energia';
import { CENTRALES, energiaDe2010, USOS_ENERGIA, type TipoCentral } from '../src/sim/energia-2010';
import { decidirGobierno } from '../src/sim/gobierno';
import { porRegiones, puntosDeEdificios, resumenDe, zonasDe } from '../src/sim/infraestructuras';
import {
  condicionesDeCierre,
  condicionesDeObra,
  impedimentoNueva,
  trasLaObra,
  type AccionObra,
} from '../src/sim/obras-publicas';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';

const leer = <T>(archivo: string): T =>
  JSON.parse(readFileSync(new URL(`../public/data/${archivo}`, import.meta.url), 'utf8')) as T;
const { paises } = leer<{ paises: Parameters<typeof crearPartida>[1] }>('paises-2010.json');
const { paises: gobiernos } = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'gobiernos-2010.json',
);
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 7 },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & EstadoConEnergia;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
/** Pasan meses (solo en el país del jugador, para que sea rápido). */
function pasar(partida: Partida, meses: number, azar: Azar = siempre(0.9999)): void {
  const { paises: todos } = partida;
  const { paisId } = partida.jugador;
  partida.paises = { [paisId]: todos[paisId]! };
  for (let i = 0; i < meses; i++) {
    const [a, m] = partida.fecha.split('-').map(Number) as [number, number];
    partida.fecha = `${m === 12 ? a + 1 : a}-${String((m % 12) + 1).padStart(2, '0')}-01`;
    const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as const;
    sistemaInfraestructuras(pasos as never, partida, azar);
    sistemaEnergia(pasos as never, partida, azar);
  }
  partida.paises = todos;
}
const decidir = (partida: Partida, que: TipoCentral, cambio: CambioEnergia): boolean =>
  decidirGobierno(partida, { tipo: 'energia', accion: { que, cambio } }, siempre(0.5));
const obra = (partida: Partida, accion: AccionObra): boolean =>
  decidirGobierno(partida, { tipo: 'infraestructuras', accion }, siempre(0.5));
const total = (g: Readonly<Record<string, number>>): number =>
  Object.values(g).reduce((n, x) => n + x, 0);
const parte = (estado: Estado, tipo: TipoCentral): number =>
  estado.energia.genera[tipo] / total(estado.energia.genera);

describe('la electricidad de 2010 (tareas f45-t1 y f45-t2)', () => {
  it('cada país produce la suya, y lo que se produce y se compra es lo que se gasta', () => {
    const partida = nueva();
    let cuantos = 0;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conEnergia(estado)) continue;
      cuantos++;
      const { genera, demanda, compra, falta, usos, coste, margen, puesto } = estado.energia;
      const de2010 = energiaDe2010(id)!;
      // (Lo que ni se gasta ni se vende, poco, se pierde.)
      expect(Math.abs(total(genera) + compra + falta - demanda), id).toBeLessThan(
        0.005 * demanda + 0.02,
      );
      expect(total(usos), id).toBeCloseTo(demanda, 1);
      expect(falta, id).toBeLessThan(0.02 * demanda + 0.001);
      for (const tipo of CENTRALES) {
        expect(Math.abs(genera[tipo] - de2010.genera[tipo]), `${id} ${tipo}`).toBeLessThan(
          0.04 * demanda + 0.01,
        );
      }
      expect(coste, id).toBeGreaterThanOrEqual(config.cuesta.minimo);
      expect(coste, id).toBeLessThan(250);
      expect(margen, id).toBeGreaterThan(0.95);
      expect(puesto).toEqual([0, 0]);
    }
    expect(cuantos).toBeGreaterThan(190);
  });

  it('Francia vive de la nuclear, Polonia del carbón y Noruega del agua', () => {
    const partida = nueva();
    const [fra, pol, nor] = ['FRA', 'POL', 'NOR'].map((id) => de(partida, id)) as [
      Estado,
      Estado,
      Estado,
    ];
    expect(parte(fra, 'nuclear')).toBeGreaterThan(0.7);
    expect(parte(pol, 'carbon')).toBeGreaterThan(0.8);
    expect(parte(nor, 'hidraulica')).toBeGreaterThan(0.9);
    // Y se nota en el CO2.
    const porTwh = (e: Estado): number => co2De(e.energia.genera) / total(e.energia.genera);
    expect(porTwh(pol)).toBeGreaterThan(5 * porTwh(fra));
    expect(parteLimpia(fra.energia.genera)).toBeGreaterThan(0.85);
  });

  it('las centrales están en sus regiones, y ninguna trabaja más de lo que puede', () => {
    const esp = de(nueva());
    const conNuclear = porRegiones(esp, 'nuclear').filter((r) => r.cap > 0);
    expect(conNuclear.map((r) => r.region)).toContain('ESP-cataluna');
    expect(resumenDe(esp, 'nuclear').cap).toBeGreaterThan(7000);
    for (const tipo of CENTRALES) expect(resumenDe(esp, tipo).llenas).toBeLessThanOrEqual(1);
    // (Sin ríos con agua que aprovechar no hay presas nuevas.)
    expect(riosLibres(esp).every((n) => n >= 0)).toBe(true);
  });

  it('una partida anterior recibe la suya, y la que ya la tiene no cambia', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).energia);
    ponerEnergia(partida);
    expect(de(partida).energia).toEqual(antes);
    delete partida.paises.ESP!.energia;
    delete partida.paises.ESP!.telecom;
    ponerEnergia(partida);
    ponerCombustibles(partida);
    ponerResiduos(partida.paises);
    ponerTelecom(partida);
    ponerVivienda(partida);
    ponerAgua(partida);
    ponerRecursos(partida);
    expect(de(partida).energia).toEqual(antes);
  });
});

describe('la demanda y el paso del tiempo', () => {
  it('si crece la producción se gasta más; si se encarece la electricidad, algo menos', () => {
    const partida = nueva();
    const esp = de(partida);
    const { usos } = structuredClone(esp.energia);
    for (const s of Object.values(esp.economia.sectores)) s.productividad *= 1.3;
    esp.economia.pib *= 1.3;
    pasar(partida, 24);
    for (const uso of USOS_ENERGIA) expect(esp.energia.usos[uso], uso).toBeGreaterThan(usos[uso]);
    expect(esp.energia.usos.industria / usos.industria).toBeGreaterThan(1.1);
  });

  it('las empresas construyen cuando falta margen; si se les prohíbe todo, acaba faltando', () => {
    const partida = nueva('IND');
    const ind = de(partida);
    const crecer = (): void => {
      for (let i = 0; i < 12; i++) {
        for (const s of Object.values(ind.economia.sectores)) s.productividad *= 1.055;
        ind.economia.pib *= 1.055;
        pasar(partida, 12);
      }
    };
    const libre = structuredClone(partida);
    for (const tipo of CENTRALES) decidir(partida, tipo, { permiso: false });
    crecer();
    expect(ind.energia.falta).toBeGreaterThan(0.05 * ind.energia.demanda);
    expect(ind.energia.puesto[1]).toBeLessThan(-0.01);
    expect(puntosDeEdificios(ind, 'energia')).toBeLessThan(-2);
    expect(partida.noticias!.some((h) => h.tipo === 'faltaLuz')).toBe(true);
    // Con permiso, las empresas hacen las que hacen falta.
    const suelta = de(libre);
    for (let i = 0; i < 12; i++) {
      for (const s of Object.values(suelta.economia.sectores)) s.productividad *= 1.055;
      suelta.economia.pib *= 1.055;
      pasar(libre, 12);
    }
    expect(suelta.energia.falta).toBeLessThan(0.01 * suelta.energia.demanda);
  }, 30_000);
});

describe('lo que decide el Gobierno para las empresas (decisión del jugador, 25/12/2026)', () => {
  it('cerrar las nucleares de Francia deja menos margen, más CO2 y la electricidad más cara', () => {
    const partida = nueva('FRA');
    const igual = structuredClone(partida);
    const fra = de(partida);
    const antes = fra.tesoreria;
    const accion = { que: 'nuclear', cambio: { cierre: 5 } } as const;
    const { indemniza, popularidad } = condicionesDeEnergia(fra, accion);
    expect(indemniza).toBeGreaterThan(0);
    expect(popularidad).toBeLessThan(0);
    expect(decidir(partida, 'nuclear', { cierre: 5 })).toBe(true);
    expect(fra.tesoreria).toBeCloseTo(antes - indemniza, -3);
    pasar(partida, 66);
    pasar(igual, 66);
    expect(resumenDe(fra, 'nuclear').cap).toBe(0);
    const otra = de(igual);
    expect(fra.energia.margen).toBeLessThan(otra.energia.margen);
    expect(co2De(fra.energia.genera)).toBeGreaterThan(2 * co2De(otra.energia.genera));
    expect(fra.energia.coste + 100 * fra.energia.falta).toBeGreaterThan(otra.energia.coste);
    expect(fra.energia.puesto[0] + fra.energia.puesto[1]).toBeLessThan(-0.005);
  }, 20_000);

  it('las ayudas traen centrales, y se pagan cada año; dejar de pagarlas sale caro', () => {
    const partida = nueva();
    const igual = structuredClone(partida);
    const esp = de(partida);
    decidir(partida, 'solar', { ayuda: 3 });
    decidir(igual, 'solar', { ayuda: 0 });
    pasar(partida, 48);
    pasar(igual, 48);
    const mw = (p: Partida): number => resumenDe(de(p), 'solar').cap;
    expect(mw(partida)).toBeGreaterThan(1.3 * mw(igual));
    const paga = costeDeLasAyudas(esp);
    expect(paga).toBeGreaterThan(costeDeLasAyudas(de(igual)));
    expect(esp.presupuesto.transversales.energia).toBeGreaterThan(0);
    // Dejar de pagar lo prometido: se ahorra, pero las empresas se fían menos.
    const { confianzaEmpresas } = esp.economia;
    const { popularidad } = esp;
    const c = condicionesDeEnergia(esp, { que: 'solar', cambio: { sinPrimas: true } });
    expect(c.ahorra).toBeGreaterThan(0);
    decidir(partida, 'solar', { sinPrimas: true });
    expect(esp.energia.primas.solar).toBeUndefined();
    expect(esp.economia.confianzaEmpresas).toBeLessThan(confianzaEmpresas);
    expect(esp.popularidad).toBeLessThan(popularidad);
  }, 20_000);

  it('lo que no cambia nada, o no vale, no se decide', () => {
    const partida = nueva();
    const esp = de(partida);
    const nada: [TipoCentral, CambioEnergia][] = [
      ['carbon', {}],
      ['carbon', { permiso: true }],
      ['carbon', { ayuda: 0 }],
      ['carbon', { cierre: null }],
      ['carbon', { cierre: 7 }],
      ['carbon', { ayuda: 9 as never }],
      ['carbon', { sinPrimas: true }],
      ['hospitales' as never, { ayuda: 1 }],
    ];
    for (const [que, cambio] of nada) {
      expect(cambioDeEnergia(esp, { que, cambio }), JSON.stringify(cambio)).toBeNull();
      expect(decidir(partida, que, cambio)).toBe(false);
    }
  });

  it('la previsión coincide con lo que pasa, y no toca la partida', () => {
    const partida = nueva('DEU');
    const deu = de(partida);
    const antes = structuredClone(deu);
    const accion = { que: 'carbon', cambio: { cierre: 10 } } as const;
    const [cinco] = preverEnergia(deu, accion, [5], partida.fecha);
    expect(deu).toEqual(antes);
    decidir(partida, 'carbon', accion.cambio);
    pasar(partida, 60);
    expect(cinco!.mw.carbon / resumenDe(deu, 'carbon').cap).toBeCloseTo(1, 1);
    expect(cinco!.mw.carbon).toBeLessThan(0.7 * 48_700);
  }, 20_000);
});

describe('las centrales del Estado', () => {
  const GAL = 'ESP-galicia';
  it('se construyen por regiones, dan electricidad y dinero, y se ve antes de decidir', () => {
    const partida = nueva();
    const esp = de(partida);
    esp.infraestructuras.obras = [];
    const pedido = { que: 'gas', region: GAL, edificios: 2, ritmo: 'normal' } as const;
    const c = condicionesDeObra(esp, 'construir', pedido);
    const tras = trasLaObra(esp, 'construir', 'gas', GAL, c.plazas);
    expect(tras.energia![1].margen).toBeGreaterThan(tras.energia![0].margen);
    expect(obra(partida, { tipo: 'construir', ...pedido })).toBe(true);
    const antes = resumenDe(esp, 'gas').cap;
    // (Un azar en el que nada sale mal.)
    pasar(partida, c.meses + 14);
    expect(esp.energia.estatales.gas).toBeCloseTo(c.plazas, 0);
    expect(resumenDe(esp, 'gas').cap).toBeGreaterThan(antes);
    expect(loQueGanaElEstado(esp)).not.toBe(0);
  }, 20_000);

  it('en 2010 una planta solar pública da pérdidas o casi nada; una hidráulica, dinero', () => {
    const esp = de(nueva());
    const alAnio = (que: TipoCentral): number =>
      condicionesDeObra(esp, 'construir', { que, region: GAL, edificios: 1, ritmo: 'normal' })
        .mantener /
      condicionesDeObra(esp, 'construir', { que, region: GAL, edificios: 1, ritmo: 'normal' })
        .coste;
    // (Lo que da al año, frente a lo que cuesta hacerla.)
    expect(-alAnio('hidraulica')).toBeGreaterThan(-2 * alAnio('solar'));
    expect(costeDeNueva(esp, 'solar')).toBeGreaterThan(2 * esp.energia.coste);
  });

  it('no se hacen donde no hay ríos, si están prohibidas o si el país no sabe', () => {
    const partida = nueva();
    const esp = de(partida);
    expect(impedimentoNueva(esp, 'nuclear', GAL)).toBe('prohibida');
    decidir(partida, 'nuclear', { permiso: true });
    expect(impedimentoNueva(esp, 'nuclear', GAL)).toBeNull();
    const secas = zonasDe(esp).filter((_, k) => riosLibres(esp)[k]! < 5);
    for (const region of secas) {
      expect(impedimentoNueva(esp, 'hidraulica', region), region).toBe('sinRio');
    }
    const otra = nueva('ETH');
    const eth = de(otra);
    const [region] = zonasDe(eth) as [string];
    expect(impedimentoNueva(eth, 'nuclear', region)).toBe('sinTecnica');
    // Con un programa de ayudas, sí.
    decidir(otra, 'nuclear', { ayuda: 1 });
    expect(impedimentoNueva(eth, 'nuclear', region)).toBeNull();
  });

  it('cerrar una central ajena se paga a su dueño, y deja menos margen', () => {
    const partida = nueva();
    const esp = de(partida);
    const { region } = porRegiones(esp, 'nuclear').find((r) => r.cap > 1000)!;
    const c = condicionesDeCierre(esp, 'nuclear', region, 1);
    expect(c.indemniza).toBeGreaterThan(0);
    const { margen } = esp.energia;
    const antes = esp.tesoreria;
    expect(obra(partida, { tipo: 'cerrar', que: 'nuclear', region, edificios: 1 })).toBe(true);
    expect(esp.tesoreria).toBeLessThan(antes);
    expect(producirCon(esp).margen).toBeLessThan(margen);
  });

  it('sin centrales nucleares no hay accidentes nucleares; viejas, hay más riesgo', () => {
    const partida = nueva();
    const [esp, prt] = [de(partida), de(partida, 'PRT')];
    expect(riesgoNuclear(prt, 5)).toBe(0);
    const normal = riesgoNuclear(esp, 2);
    expect(normal).toBeGreaterThan(0);
    esp.infraestructuras.redes.nuclear.estado = esp.infraestructuras.redes.nuclear.estado.map(
      () => 30,
    );
    expect(riesgoNuclear(esp, 2)).toBeGreaterThan(normal);
  });
});

it('los demás países también deciden sobre sus centrales, y casi nunca se quedan sin luz', () => {
  const partida = nueva();
  const azar = crearAzar(11);
  const elegidos = ['ESP', 'DEU', 'CHN', 'IND', 'USA', 'NGA', 'BRA', 'ZAF', 'JPN', 'EGY'];
  partida.paises = Object.fromEntries(elegidos.map((id) => [id, partida.paises[id]!]));
  for (let anio = 2010; anio < 2022; anio++) {
    for (let m = 1; m <= 12; m++) {
      partida.fecha = `${anio}-${String(m).padStart(2, '0')}-01`;
      const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as const;
      sistemaInfraestructuras(pasos as never, partida, azar);
      sistemaEnergia(pasos as never, partida, azar);
    }
  }
  expect(partida.noticias!.some((h) => h.tipo === 'politicaEnergia' && h.pais !== 'ESP')).toBe(
    true,
  );
  for (const id of elegidos) {
    const { energia } = de(partida, id);
    expect(energia.falta / energia.demanda, id).toBeLessThan(0.05);
  }
  // La solar se abarata en todo el mundo.
  expect(de(partida, 'ESP').energia.tecnica!.solar!).toBeLessThan(0.75);
}, 30_000);
