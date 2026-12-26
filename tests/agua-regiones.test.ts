// @vitest-environment happy-dom
/** El agua: la que llega a cada región, la que se guarda, la que falta y lo que se decide (Fase 49). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  aguaEn2010,
  aguaEnLasPresas,
  aguantan,
  gastoDeAgua,
  llenos,
  lluviaDe,
  maximoDeAgua,
  mesDeAgua,
  notarElTiempo,
  parteDepurada,
  ponerAgua,
  popularidadPorAgua,
  repartirCorte,
  riesgoPorLluvia,
  type ConAgua,
} from '../src/sim/agua';
import { USOS_AGUA } from '../src/sim/agua-2010';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  cambioDeAgua,
  condicionesDeAgua,
  condicionesDeTrasvase,
  decidirAgua,
  impedimentoTrasvase,
  preverAgua,
  puedeDar,
  sistemaAgua,
  vecinasDe,
  type CambioAgua,
} from '../src/sim/decidir-agua';
import { decidirGobierno } from '../src/sim/gobierno';
import { INFRA, zonasDe } from '../src/sim/infraestructuras';
import { condicionesDeObra, decidirObra, impedimentoNueva } from '../src/sim/obras-publicas';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 4950;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & ConAgua;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const mes = (n: number): string =>
  `${2010 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
/** Pasan unos meses solo para el agua de un país. */
const pasar = (partida: Partida, hasta: number, desde = 0): void => {
  for (let k = desde + 1; k <= hasta; k++) mesDeAgua(de(partida), mes(k), null);
};
const cambiar = (partida: Partida, cambio: CambioAgua) =>
  decidirAgua(partida, partida.jugador.paisId, { cambio });
const suma = (l: readonly number[]): number => l.reduce((n, x) => n + x, 0);
/** Los embalses y los acuíferos se quedan sin agua, y no llueve. */
const secar = (partida: Partida): void => {
  const { agua } = de(partida);
  agua.guarda = agua.guarda.map(() => 0);
  agua.acuifero = agua.acuifero.map(() => 0.01);
  agua.clima = -3;
  agua.llueve = agua.llueve.map(() => -3);
};
const [MURCIA, MANCHA, GALICIA, MADRID] = [
  'ESP-region-de-murcia',
  'ESP-castilla-la-mancha',
  'ESP-galicia',
  'ESP-comunidad-de-madrid',
];

describe('el agua en 2010 (tarea f49-t2)', () => {
  it('todos los países tienen agua, y nada ha cambiado todavía', () => {
    const partida = nueva();
    for (const [id, estado] of Object.entries(partida.paises)) {
      const suyo = estado as Estado;
      const zonas = zonasDe(suyo);
      expect(suyo.agua, id).toBeDefined();
      expect(suyo.agua.guarda, id).toHaveLength(zonas.length);
      for (const r of aguaEn2010(suyo)) {
        expect(suma(USOS_AGUA.map((u) => r.usa[u])), id).toBeGreaterThan(0);
        expect(
          Math.min(r.rios, r.embalses, r.desaladoras, r.depuradoras, r.pozos),
          id,
        ).toBeGreaterThanOrEqual(0);
      }
      expect(Math.max(0, ...suyo.agua.guarda), id).toBeLessThan(1e7);
      expect(popularidadPorAgua(suyo) || 0, id).toBe(0);
      expect(suyo.agua.gasto, id).toBeUndefined();
    }
  });
  it('si llueve lo normal, los cinco primeros años no hay cortes casi en ninguna parte', () => {
    const partida = nueva();
    let conCortes = 0;
    for (const estado of Object.values(partida.paises)) {
      for (let k = 1; k <= 60; k++) mesDeAgua(estado as Estado, mes(k), null);
      if (popularidadPorAgua(estado as Estado) < -0.02) conCortes++;
    }
    expect(conCortes).toBeLessThan(8);
  });
  it('donde llueve menos, el tiempo cambia más', () => {
    const partida = nueva();
    const { agua } = de(partida);
    agua.llueve = agua.llueve.map(() => -1);
    const lluvia = lluviaDe(de(partida), '2010-01-01');
    const k = (r: string): number => lluvia[zonasDe(de(partida)).indexOf(r)]!;
    expect(k(MURCIA)).toBeLessThan(k(GALICIA));
    expect(k(GALICIA)).toBeLessThan(1);
  });
  it('se pone en las partidas de antes, y no cambia las que ya lo tienen', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).agua);
    delete partida.paises.ESP!.agua;
    ponerAgua(partida);
    expect(de(partida).agua).toEqual(antes);
    de(partida).agua.corta = 'turnos';
    ponerAgua(partida);
    expect(de(partida).agua.corta).toBe('turnos');
  });
});

describe('cuando falta el agua', () => {
  it('se corta primero a quien se ha decidido, y lo que falta se reparte entre los demás', () => {
    const usan = { campo: 60, industria: 20, hogares: 20 };
    const campo = repartirCorte(usan, 30, 'campo');
    expect(campo).toEqual({ campo: 0.5, industria: 0, hogares: 0 });
    const hogares = repartirCorte(usan, 30, 'hogares');
    expect(hogares.hogares).toBeGreaterThan(0.5);
    expect(hogares.campo).toBeGreaterThan(0);
    const turnos = repartirCorte(usan, 30, 'turnos');
    expect(turnos.campo).toBeCloseTo(0.3);
    expect(turnos.hogares).toBeCloseTo(0.3);
    // (Nunca falta más de lo que se gasta.)
    expect(repartirCorte(usan, 500, 'industria')).toEqual({ campo: 1, industria: 1, hogares: 1 });
  });
  it('sin embalses ni lluvia bajan las cosechas y la popularidad, y sube el malestar', () => {
    const partida = nueva();
    secar(partida);
    const { sectores } = de(partida).economia;
    const antes = sectores.agricultura.productividad;
    pasar(partida, 6);
    expect(de(partida).agua.puesto[0]).toBeLessThan(-0.03);
    expect(de(partida).economia.sectores.agricultura.productividad).toBeLessThan(antes);
    expect(popularidadPorAgua(de(partida))).toBeLessThan(0);
    expect(de(partida).agua.malestar).toBeGreaterThan(0);
  });
  it('cortar el agua a los hogares antes que al campo enfada mucho más', () => {
    const [campo, hogares] = [nueva(), nueva()];
    secar(campo);
    secar(hogares);
    expect(cambiar(hogares, { corta: 'hogares' })!.popularidad).toBeLessThan(-2);
    pasar(campo, 6);
    pasar(hogares, 6);
    expect(popularidadPorAgua(de(hogares))).toBeLessThan(1.4 * popularidadPorAgua(de(campo)));
    expect(de(hogares).agua.puesto[0]).toBeGreaterThan(de(campo).agua.puesto[0]);
  });
  it('una sequía deja menos lluvia, menos electricidad y más riesgo de otra; una inundación, al revés', () => {
    const [seca, llueve] = [nueva(), nueva()];
    notarElTiempo(de(seca), 'sequia', 3, 0);
    notarElTiempo(de(llueve), 'inundacion', 3, 0);
    expect(suma(lluviaDe(de(seca), mes(1)))).toBeLessThan(suma(lluviaDe(de(llueve), mes(1))));
    expect(aguaEnLasPresas(de(seca), 0)).toBeLessThan(0.9);
    expect(aguaEnLasPresas(de(llueve), 0)).toBeGreaterThan(1);
    expect(riesgoPorLluvia(de(seca), 'sequia')).toBeGreaterThan(1);
    expect(riesgoPorLluvia(de(seca), 'inundacion')).toBeLessThan(1);
    expect(riesgoPorLluvia({}, 'sequia')).toBe(1);
  });
  it('al jugador se le avisa cuando faltan agua y cuando vuelve', () => {
    const partida = nueva();
    secar(partida);
    const paso = (n: number): void =>
      sistemaAgua([{ ritmo: 'mensual', fecha: mes(n) }] as never, partida, crearAzar(3));
    const tipos = (): string[] =>
      (partida.noticias ?? []).filter((h) => h.pais === 'ESP').map((h) => h.tipo);
    for (let k = 1; k <= 4; k++) paso(k);
    const falta = (partida.noticias ?? []).find((h) => h.pais === 'ESP' && h.tipo === 'faltaAgua')!;
    expect(falta.popularidad).toBeLessThan(0);
    expect(titularDe(falta)).toContain('Falta agua en');
    expect(cifrasDe(falta).map((c) => c.id)).toContain('aguaCampo');
    const { agua, infraestructuras } = de(partida);
    agua.guarda = [...infraestructuras.redes.embalses.cap];
    agua.clima = 2;
    agua.llueve = agua.llueve.map(() => 2);
    for (let k = 5; k <= 20; k++) paso(k);
    expect(tipos()).toContain('vuelveAgua');
    expect(tipos().filter((x) => x === 'faltaAgua')).toHaveLength(1);
  });
});

describe('lo que se decide para el campo', () => {
  it('solo se cambia lo que de verdad cambia', () => {
    const partida = nueva();
    expect(cambioDeAgua(de(partida), { riego: 0, tierra: 1, pozos: 0, corta: 'campo' })).toBeNull();
    expect(cambioDeAgua(de(partida), { riego: 7 as never })).toBeNull();
    expect(cambioDeAgua(de(partida), { riego: 2, tierra: 1 })).toEqual({ riego: 2 });
    expect(cambiar(partida, { riego: 0 })).toBeNull();
  });
  it('modernizar el regadío cuesta dinero cada año y ahorra agua poco a poco', () => {
    const partida = nueva();
    const hecho = cambiar(partida, { riego: 3 })!;
    expect(titularDe(hecho)).toBe('ESP paga la modernización del regadío');
    expect(de(partida).presupuesto.transversales.agua).toBeGreaterThan(5e8);
    const antes = suma(gastoDeAgua(de(partida)).map((u) => u.campo));
    pasar(partida, 12);
    const alAnio = suma(gastoDeAgua(de(partida)).map((u) => u.campo));
    pasar(partida, 120, 12);
    const alFinal = suma(gastoDeAgua(de(partida)).map((u) => u.campo));
    expect(alAnio).toBeLessThan(antes);
    expect(alFinal).toBeLessThan(alAnio);
    expect(alFinal / antes).toBeGreaterThan(0.7);
    // (Al dejarlo, ya no cuesta y se pierde lo ahorrado.)
    cambiar(partida, { riego: 0 });
    expect(de(partida).presupuesto.transversales.agua).toBeUndefined();
    pasar(partida, 200, 120);
    expect(suma(gastoDeAgua(de(partida)).map((u) => u.campo))).toBeGreaterThan(alFinal);
  });
  it('ampliar mucho el regadío da más cosechas, pero deja menos agua: si se hace mal, empeora', () => {
    const [mal, igual] = [nueva('EGY'), nueva('EGY')];
    cambiar(mal, { tierra: 3 });
    const a = preverAgua(de(mal), null, [3, 15], '2010-01-01');
    const b = preverAgua(de(igual), null, [3, 15], '2010-01-01');
    expect(a[0]!.campo).toBeGreaterThan(0.05);
    expect(a[1]!.llenos).toBeLessThan(b[1]!.llenos);
    expect(a[1]!.falta.campo).toBeGreaterThan(b[1]!.falta.campo + 0.03);
    expect(a[1]!.campo).toBeLessThan(a[0]!.campo);
    expect(a[1]!.popularidad).toBeLessThan(b[1]!.popularidad);
  });
  it('sin hacer nada, los países secos vacían sus acuíferos; limitar los pozos los cuida, a cambio de cortes', () => {
    const [libre, limitado] = [nueva('EGY'), nueva('EGY')];
    cambiar(limitado, { pozos: 2 });
    const [a] = preverAgua(de(libre), null, [10], '2010-01-01');
    const [b] = preverAgua(de(limitado), null, [10], '2010-01-01');
    expect(a!.acuifero).toBeLessThan(0.85);
    expect(b!.acuifero).toBeGreaterThan(a!.acuifero);
    expect(b!.falta.campo).toBeGreaterThan(a!.falta.campo);
    expect(condicionesDeAgua(de(libre), { pozos: 2 }).popularidad).toBeLessThan(0);
  });
  it('la previsión no toca la partida', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida));
    preverAgua(de(partida), { riego: 2, tierra: 3 }, [5, 10], '2010-01-01');
    expect(de(partida)).toEqual(antes);
  });
});

describe('las obras de agua', () => {
  it('son de Medio Ambiente, y cada región construye lo que puede', () => {
    const estado = de(nueva());
    for (const tipo of ['embalses', 'desaladoras', 'depuradoras'] as const) {
      expect(INFRA[tipo].ministerio).toBe('medioambiente');
      expect(maximoDeAgua(estado, tipo, MURCIA)).toBeGreaterThan(0);
    }
    // (Sin mar no hay desaladoras; sin ríos, tampoco embalses.)
    expect(impedimentoNueva(estado, 'desaladoras', MADRID)).toBe('sinMar');
    expect(impedimentoNueva(estado, 'desaladoras', MURCIA)).toBeNull();
    expect(impedimentoNueva(de(nueva('EGY')), 'embalses', 'EGY-el-cairo')).toBe('sinRio');
  });
  it('un embalse se paga, tarda años y, terminado, hace que la región aguante más sin lluvia', () => {
    const partida = nueva();
    const c = condicionesDeObra(de(partida), 'construir', {
      que: 'embalses',
      region: MURCIA,
      edificios: 4,
      ritmo: 'normal',
    });
    expect(c.coste).toBeGreaterThan(1e8);
    expect(c.meses).toBeGreaterThan(40);
    const pedido = { tipo: 'construir', que: 'embalses', region: MURCIA, edificios: 4 } as const;
    expect(decidirObra(partida, 'ESP', { ...pedido, ritmo: 'normal' })).not.toBeNull();
    const k = zonasDe(de(partida)).indexOf(MURCIA);
    const con = structuredClone(partida);
    de(con).infraestructuras.redes.embalses.cap[k]! += c.plazas;
    // (Unos años de lluvia: cabe más agua.)
    for (const p of [partida, con]) {
      de(p).agua.clima = 3;
      de(p).agua.llueve = de(p).agua.llueve.map(() => 3);
      pasar(p, 24);
    }
    expect(aguantan(de(con), mes(24))[k]!).toBeGreaterThanOrEqual(
      aguantan(de(partida), mes(24))[k]!,
    );
    expect(de(con).agua.guarda[k]!).toBeGreaterThan(de(partida).agua.guarda[k]!);
  });
  it('si las depuradoras se dejan caer, el agua va sucia y empeoran el medio ambiente y la sanidad', () => {
    const [bien, mal] = [nueva(), nueva()];
    const red = de(mal).infraestructuras.redes.depuradoras;
    red.estado = red.estado.map(() => 8);
    pasar(bien, 2);
    pasar(mal, 2);
    expect(parteDepurada(de(mal))).toBeLessThan(parteDepurada(de(bien)) - 0.1);
    const puntos = de(mal).presupuesto.servicios!.agua!;
    expect(puntos.medioambiente!).toBeLessThan(-1);
    expect(puntos.sanidad!).toBeLessThan(0);
  });
  it('un embalse mal cuidado guarda menos', () => {
    const partida = nueva();
    pasar(partida, 24);
    const antes = suma(llenos(de(partida)));
    const red = de(partida).infraestructuras.redes.embalses;
    red.estado = red.estado.map(() => 5);
    pasar(partida, 26, 24);
    expect(suma(llenos(de(partida)))).toBeLessThan(antes);
  });
});

describe('los trasvases', () => {
  const pedir = (partida: Partida, parte = 1) =>
    decidirAgua(partida, 'ESP', { trasvase: { de: MANCHA, a: MURCIA, parte } });
  it('solo entre regiones vecinas, y nunca más de lo que puede dar la que lo da', () => {
    const partida = nueva();
    const estado = de(partida);
    expect(vecinasDe(estado, MURCIA)).toContain(MANCHA);
    expect(impedimentoTrasvase(estado, GALICIA, MURCIA)).toBe('lejos');
    expect(impedimentoTrasvase(estado, MANCHA, MURCIA)).toBeNull();
    const c = condicionesDeTrasvase(estado, MANCHA, MURCIA, 1, '2010-01-01');
    expect(c.hm3).toBeCloseTo(puedeDar(estado, MANCHA), 0);
    expect(c.coste).toBeGreaterThan(1e8);
    pedir(partida);
    expect(impedimentoTrasvase(estado, MURCIA, MANCHA)).toBe('yaHay');
    expect(impedimentoTrasvase(estado, MANCHA, MURCIA)).toBe('poca');
  });
  it('se paga mientras se construye y, al acabar, el agua pasa de una región a otra', () => {
    const partida = nueva();
    const hecho = pedir(partida)!;
    expect(titularDe(hecho)).toContain('ESP llevará agua de');
    expect(cifrasDe(hecho).map((c) => c.id)).toEqual(
      expect.arrayContaining(['aguaTrasvase', 'aguaMeses']),
    );
    expect(de(partida).presupuesto.transversales.agua).toBeGreaterThan(0);
    const meses = hecho.agua!.meses!;
    pasar(partida, meses);
    const igual = nueva();
    pasar(igual, meses);
    expect(de(partida).presupuesto.transversales.agua).toBeUndefined();
    pasar(partida, meses + 12, meses);
    pasar(igual, meses + 12, meses);
    const zonas = zonasDe(de(partida));
    const [da, recibe] = [zonas.indexOf(MANCHA), zonas.indexOf(MURCIA)];
    expect(de(partida).agua.guarda[da]!).toBeLessThanOrEqual(de(igual).agua.guarda[da]!);
    expect(de(partida).agua.guarda[recibe]!).toBeGreaterThanOrEqual(de(igual).agua.guarda[recibe]!);
    expect(aguantan(de(partida), mes(50))[recibe]!).toBeGreaterThan(
      aguantan(de(igual), mes(50))[recibe]!,
    );
  });
  it('se cierra solo si la región que da el agua se queda sin ella, y se puede retirar', () => {
    const partida = nueva();
    const hecho = pedir(partida, 0.5)!;
    pasar(partida, hecho.agua!.meses! + 1);
    const { agua } = de(partida);
    const k = zonasDe(de(partida)).indexOf(MANCHA);
    agua.guarda[k] = 0;
    pasar(partida, 60, 59);
    expect(agua.trasvases![0]!.cerrado).toBe(true);
    const fuera = decidirAgua(partida, 'ESP', { cierra: agua.trasvases![0]!.id })!;
    expect(titularDe(fuera)).toContain('ESP deja de llevar agua');
    expect(agua.trasvases).toBeUndefined();
    expect(decidirAgua(partida, 'ESP', { cierra: 't9' })).toBeNull();
  });
  it('llevar agua de una región seca enfada más de lo que gusta', () => {
    const estado = de(nueva());
    const c = condicionesDeTrasvase(estado, MANCHA, MURCIA, 1, '2010-01-01');
    expect(c.popularidad).toBeLessThan(0);
    expect(
      condicionesDeTrasvase(estado, MANCHA, MURCIA, 0.2, '2010-01-01').popularidad,
    ).toBeGreaterThan(c.popularidad);
  });
});

describe('quién decide', () => {
  it('se decide desde el Gobierno', () => {
    const partida = nueva();
    const accion = { tipo: 'agua', accion: { cambio: { corta: 'turnos' } } } as const;
    expect(decidirGobierno(partida, accion, crearAzar(1))).toBe(true);
    expect(decidirGobierno(partida, accion, crearAzar(1))).toBe(false);
    expect(de(partida).agua.corta).toBe('turnos');
  });
  it('el mismo mes, en la misma partida, llueve siempre lo mismo', () => {
    const partida = nueva();
    const otra = structuredClone(partida);
    const pasos = [{ ritmo: 'mensual', fecha: '2010-02-01' }] as never;
    const nunca = { ...crearAzar(1), probabilidad: () => false } as Azar;
    sistemaAgua(pasos, partida, nunca);
    sistemaAgua(pasos, otra, { ...crearAzar(99), probabilidad: () => false } as Azar);
    expect(de(otra).agua).toEqual(de(partida).agua);
    expect(de(partida).agua.clima).not.toBe(0);
  });
  it('los demás países actúan cuando les falta el agua, no siempre', () => {
    const partida = nueva('ESP');
    const { agua } = de(partida, 'EGY');
    agua.acuifero = agua.acuifero.map(() => 0.2);
    agua.guarda = agua.guarda.map(() => 0);
    const siempre = { ...crearAzar(1), probabilidad: () => true, siguiente: () => 0.99 } as Azar;
    sistemaAgua([{ ritmo: 'mensual', fecha: '2010-02-01' }] as never, partida, siempre);
    expect(de(partida, 'EGY').agua.pozos).toBe(1);
  });
});
