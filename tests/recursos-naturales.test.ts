// @vitest-environment happy-dom
/** Los recursos naturales: minas, yacimientos, bosques y pesca, y lo que se decide sobre ellos (Fase 50). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  cambioDeRecursos,
  condicionesDeBusca,
  condicionesDeCierre,
  condicionesDeMina,
  condicionesDeRecursos,
  decidirRecursos,
  impedimentoBusca,
  impedimentoMina,
  preverRecursos,
  sistemaRecursos,
} from '../src/sim/decidir-recursos';
import { decidirGobierno } from '../src/sim/gobierno';
import { zonasDe } from '../src/sim/infraestructuras';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import {
  ambienteDeRecursos,
  aniosQueQuedan,
  mesDeRecursos,
  ponerRecursos,
  type ConRecursos,
  type Recursos,
} from '../src/sim/recursos';
import { MINERALES, mundoEn2010, recursosDe2010, RECURSOS } from '../src/sim/recursos-2010';
import { paroPorRegion } from '../src/sim/regiones';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import { cantidadDe } from '../src/ui/nombres-recursos';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5050;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & ConRecursos;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p: number) => n < p,
  elegir: <X>(l: readonly X[]): X => l[Math.floor(n * l.length)]!,
});
const meses = (estado: Estado, n: number, azar: Azar | null = null): void => {
  for (let i = 0; i < n; i++) mesDeRecursos(estado, azar);
};
const mesNumero = (n: number): string =>
  `${2010 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;

describe('Los recursos de 2010', () => {
  it('están donde estaban: el cobre en Chile, el litio en Chile y Australia, los fosfatos en Marruecos', () => {
    const mundo = mundoEn2010();
    const parte = (pais: string, que: (typeof MINERALES)[number], k: 1 | 2): number =>
      (recursosDe2010(pais, ['']).minas[que] ?? []).reduce((n, y) => n + y[k], 0) /
      mundo[que][k === 1 ? 'saca' : 'reservas'];
    expect(parte('CHL', 'cobre', 1)).toBeGreaterThan(0.3);
    expect(parte('CHL', 'litio', 2) + parte('AUS', 'litio', 2)).toBeGreaterThan(0.5);
    expect(parte('MAR', 'fosfatos', 2)).toBeGreaterThan(0.6);
    expect(parte('CHN', 'tierrasRaras', 1)).toBeGreaterThan(0.9);
    expect(parte('AUS', 'hierro', 1)).toBeGreaterThan(0.2);
    expect(parte('COD', 'cobalto', 1)).toBeGreaterThan(0.5);
    expect(RECURSOS).toHaveLength(18);
  });

  it('ningún país saca de donde no tiene reservas, y cada yacimiento está en una región del país', () => {
    const partida = nueva();
    let paisesConMinas = 0;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!estado.recursos) continue;
      const zonas = zonasDe(estado as Estado);
      const lista = Object.values(estado.recursos.minas);
      if (lista.length > 0) paisesConMinas++;
      for (const m of lista) {
        for (const [k, saca, queda] of m.hay) {
          expect(zonas[k], id).toBeTruthy();
          if (saca > 0) expect(queda / saca, id).toBeGreaterThan(2);
        }
      }
    }
    expect(paisesConMinas).toBeGreaterThan(100);
  });

  it('todas las regiones suman lo del país', () => {
    const partida = nueva();
    for (const id of ['ESP', 'CHL', 'AUS', 'COD', 'NOR']) {
      const { minas } = recursosDe2010(id, zonasDe(de(partida, id)));
      for (const [que, m] of Object.entries(de(partida, id).recursos.minas)) {
        const suma = minas[que as 'oro']!.reduce((n, y) => n + y[1], 0);
        expect(Math.abs(m.saca - suma)).toBeLessThanOrEqual(1e-3 * suma + 1e-9);
      }
    }
  });
});

describe('Lo que se saca se acaba', () => {
  it('sacar agota las reservas, y más deprisa si se fuerza', () => {
    const a = de(nueva('ZAF'));
    const b = structuredClone(a);
    b.recursos.minas.oro!.ritmo = 3;
    const queda = (e: Estado): number => e.recursos.minas.oro!.hay.reduce((n, y) => n + y[2], 0);
    const antes = queda(a);
    meses(a, 60);
    meses(b, 60);
    expect(queda(a)).toBeLessThan(antes);
    expect(queda(b)).toBeLessThan(queda(a));
  });

  it('una mina a la que le queda poco da cada vez menos y acaba cerrando: la región se queda sin ese empleo', () => {
    const partida = nueva('ZMB');
    const estado = de(partida);
    const m = estado.recursos.minas.cobre!;
    const [k, cap] = m.hay[0]!;
    m.hay[0]![2] = 2 * cap;
    const region = zonasDe(estado)[k]!;
    const paro = paroPorRegion(estado as never)[region]!;
    const { pib } = estado.economia;
    let cierran = 0;
    for (let i = 0; i < 120; i++) {
      cierran += mesDeRecursos(estado, null).agotadas.filter(
        (a) => a.k === k && a.que === 'cobre',
      ).length;
    }
    expect(cierran).toBe(1);
    expect(m.hay[0]![1]).toBe(0);
    expect(estado.economia.pib).toBeLessThan(pib);
    expect(paroPorRegion(estado as never)[region]!).toBeGreaterThan(paro + 0.01);
    expect(estado.recursos.puesto[2]).toBeLessThan(0);
    // (Y el Estado ingresa menos.)
    expect(estado.presupuesto.transversales.recursos).toBeGreaterThan(0);
  });

  it('si no se hace nada, no mejora nada: ni las minas ni el medio ambiente', () => {
    for (const id of ['ESP', 'PER', 'ZAF', 'DEU']) {
      const estado = de(nueva(id));
      meses(estado, 180);
      const { minas, puesto } = estado.recursos;
      for (const [que, m] of Object.entries(minas)) {
        const era = recursosDe2010(id, zonasDe(estado)).minas[que as 'oro']!;
        const total = era.reduce((n, y) => n + y[1], 0);
        expect(m.saca, `${id} ${que}`).toBeLessThanOrEqual(total * 1.0001 + 1e-9);
      }
      expect(puesto[0]).toBeLessThanOrEqual(1e-4);
      expect(ambienteDeRecursos(estado)).toBeLessThanOrEqual(0.2);
    }
  });
});

describe('Lo que se decide sobre las minas', () => {
  it('abrir una mina cuesta dinero y tarda; después da empleo e ingresos, ensucia y gasta lo que hay', () => {
    const partida = nueva('PER');
    const estado = de(partida);
    const region = zonasDe(estado)[estado.recursos.minas.cobre!.hay[0]![0]]!;
    const c = condicionesDeMina(estado, 'cobre', region, 2);
    expect(c.coste).toBeGreaterThan(0);
    expect(c.empresas).toBeGreaterThan(c.coste);
    const quieto = structuredClone(estado);
    expect(
      decidirRecursos(partida, 'PER', { mina: { que: 'cobre', region, tamano: 2 } }),
    ).not.toBeNull();
    expect(estado.presupuesto.transversales.recursos).toBeCloseTo((12 * c.coste) / c.meses, -3);
    // (No se hacen dos a la vez en el mismo sitio.)
    expect(impedimentoMina(estado, 'cobre', region, 0)).toBe('yaHay');
    const saca = estado.recursos.minas.cobre!.saca;
    meses(estado, c.meses - 1);
    meses(quieto, c.meses - 1);
    expect(estado.recursos.minas.cobre!.saca).toBeCloseTo(saca, -1);
    meses(estado, 24);
    meses(quieto, 24);
    expect(estado.recursos.minas.cobre!.saca).toBeCloseTo(saca + c.saca, -2);
    expect(estado.recursos.puesto[2]).toBeGreaterThan(quieto.recursos.puesto[2]);
    expect(estado.presupuesto.transversales.recursos!).toBeLessThan(0);
    expect(ambienteDeRecursos(estado)).toBeLessThan(ambienteDeRecursos(quieto));
    expect(aniosQueQuedan(estado.recursos.minas.cobre!)).toBeLessThan(
      aniosQueQuedan(quieto.recursos.minas.cobre!),
    );
  });

  it('en un país rico gusta menos que en uno pobre, y puede haber protestas que la retrasen', () => {
    const mina = (id: string): { estado: Estado; region: string; partida: Partida } => {
      const partida = nueva(id);
      const estado = de(partida);
      return { partida, estado, region: zonasDe(estado)[estado.recursos.minas.oro!.hay[0]![0]]! };
    };
    const [gha, aus] = [mina('GHA'), mina('AUS')];
    const gusta = (x: typeof gha): number =>
      condicionesDeMina(x.estado, 'oro', x.region, 1).popularidad;
    expect(gusta(gha)).toBeGreaterThan(gusta(aus));
    decidirRecursos(aus.partida, 'AUS', { mina: { que: 'oro', region: aus.region, tamano: 1 } });
    const obra = aus.estado.recursos.obras![0]!;
    const quedan = obra.quedan;
    const { protestas } = mesDeRecursos(aus.estado, siempre(0));
    expect(protestas).toHaveLength(1);
    expect(obra.quedan).toBeGreaterThan(quedan);
  });

  it('parar o cerrar una mina quita empleo a la región, y lo que queda bajo tierra no se pierde', () => {
    const partida = nueva('ZMB');
    const estado = de(partida);
    const m = estado.recursos.minas.cobre!;
    const [k, , queda] = m.hay[0]!;
    const region = zonasDe(estado)[k]!;
    const c = condicionesDeCierre(estado, 'cobre', region);
    expect(c.popularidad).toBeLessThan(-1);
    const tesoro = estado.tesoreria;
    expect(
      decidirGobierno(
        partida,
        { tipo: 'recursos', accion: { cierra: { que: 'cobre', region } } },
        siempre(0.5),
      ),
    ).toBe(true);
    expect(estado.tesoreria).toBeCloseTo(tesoro - c.coste, -2);
    expect(m.hay[0]![1]).toBe(0);
    expect(m.hay[0]![2]).toBeCloseTo(queda, 0);
    expect(estado.territorio!.recursos![region]!).toBeLessThan(0);
    // Forzar al máximo gusta algo a quien vive de ello; parar del todo, no.
    const otro = de(nueva('ZMB'));
    const gusta = (n: 0 | 3): number =>
      condicionesDeRecursos(otro, { ritmo: { cobre: n } }).popularidad;
    expect(gusta(0)).toBeLessThan(-2);
    expect(gusta(3)).toBeGreaterThan(0);
  });

  it('forzar las minas trae accidentes', () => {
    const estado = de(nueva('ZAF'));
    estado.recursos.minas.oro!.ritmo = 3;
    expect(mesDeRecursos(estado, siempre(0)).accidentes.length).toBeGreaterThan(0);
    const normal = de(nueva('ZAF'));
    expect(mesDeRecursos(normal, siempre(0)).accidentes).toHaveLength(0);
  });
});

describe('Buscar yacimientos', () => {
  it('cuesta dinero, y puede salir bien o no encontrar nada', () => {
    const buscar = (suerte: number): { partida: Partida; estado: Estado; region: string } => {
      const partida = nueva('ESP');
      const estado = de(partida);
      const region = zonasDe(estado)[estado.recursos.minas.cobre!.hay[0]![0]]!;
      decidirRecursos(partida, 'ESP', { busca: { que: 'cobre', region, gasto: 1 } });
      expect(estado.presupuesto.transversales.recursos).toBeGreaterThan(0);
      expect(impedimentoBusca(estado, 'cobre', region)).toBe('yaSeBusca');
      const n = estado.recursos.buscan![0]!.meses;
      for (let i = 1; i <= n; i++) {
        sistemaRecursos(
          [{ ritmo: 'mensual', fecha: mesNumero(i) } as never],
          partida,
          siempre(suerte),
        );
      }
      return { partida, estado, region };
    };
    const era = de(nueva('ESP')).recursos.minas.cobre!.hay[0]![2];
    const bien = buscar(0);
    expect(bien.estado.recursos.minas.cobre!.hay[0]![2]).toBeGreaterThan(era);
    expect(bien.partida.noticias!.some((h) => h.tipo === 'yacimientoNuevo')).toBe(true);
    const mal = buscar(0.999);
    expect(mal.estado.recursos.minas.cobre!.hay[0]![2]).toBeLessThan(era);
    expect(mal.partida.noticias!.some((h) => h.tipo === 'busquedaNada')).toBe(true);
    // Volver a buscar en el mismo sitio sirve cada vez para menos.
    const posible = (e: Estado): number => condicionesDeBusca(e, 'cobre', mal.region, 1).posible;
    expect(posible(mal.estado)).toBeLessThan(posible(de(nueva('ESP'))));
  });

  it('gastar más acierta más, y donde ya hay es más fácil', () => {
    const estado = de(nueva('ESP'));
    const zonas = zonasDe(estado);
    const con = zonas[estado.recursos.minas.cobre!.hay[0]![0]]!;
    const sin = zonas.find((z) => z !== con)!;
    const de0 = condicionesDeBusca(estado, 'cobre', con, 0);
    const de2 = condicionesDeBusca(estado, 'cobre', con, 2);
    expect(de2.posible).toBeGreaterThan(de0.posible);
    expect(de2.coste).toBeGreaterThan(3 * de0.coste);
    expect(condicionesDeBusca(estado, 'cobre', sin, 2).posible).toBeLessThan(de2.posible);
    expect(condicionesDeBusca(estado, 'litio', sin, 2).posible).toBeLessThan(0.2);
    // Donde no hay nada conocido no se puede abrir una mina.
    expect(impedimentoMina(estado, 'cobre', sin, 0)).toBe('sinReservas');
  });
});

describe('Los bosques y la pesca', () => {
  it('pescar sin límites da más al principio y agota los peces; con unos años de pescar menos, vuelven', () => {
    const partida = nueva('PER');
    const estado = de(partida);
    const quieto = structuredClone(estado);
    decidirRecursos(partida, 'PER', { cambio: { pesca: 3 } });
    meses(estado, 6);
    expect(estado.recursos.pesca.captura).toBeGreaterThan(1.1);
    const mes: string[] = [];
    for (let i = 0; i < 150; i++) {
      const { peces } = mesDeRecursos(estado, null);
      if (peces) mes.push(peces);
    }
    expect(mes).toEqual(['agotada']);
    expect(estado.recursos.pesca.captura).toBeLessThan(0.65);
    expect(estado.economia.pib).toBeLessThan(quieto.economia.pib);
    decidirRecursos(partida, 'PER', { cambio: { pesca: 0 } });
    meses(estado, 120);
    expect(estado.recursos.pesca.agotada).toBeUndefined();
    expect(estado.recursos.pesca.peces).toBeGreaterThan(0.4);
  });

  it('pescar menos unos años permite pescar después más que en 2010', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    expect(condicionesDeRecursos(estado, { pesca: 0 }).popularidad).toBeLessThan(0.7);
    decidirRecursos(partida, 'ESP', { cambio: { pesca: 0 } });
    meses(estado, 12);
    expect(estado.recursos.pesca.captura).toBeLessThan(0.8);
    meses(estado, 60);
    decidirRecursos(partida, 'ESP', { cambio: { pesca: 2 } });
    meses(estado, 12);
    expect(estado.recursos.pesca.captura).toBeGreaterThan(1.2);
  });

  it('talar para cultivar da tierra y madera, pero el bosque mengua y empeora el medio ambiente', () => {
    const partida = nueva('BRA');
    const estado = de(partida);
    const quieto = structuredClone(estado);
    decidirRecursos(partida, 'BRA', { cambio: { bosque: 4 } });
    meses(estado, 60);
    meses(quieto, 60);
    expect(estado.recursos.tierra).toBeGreaterThan(quieto.recursos.tierra);
    expect(estado.recursos.puesto[1]).toBeGreaterThan(quieto.recursos.puesto[1]);
    expect(estado.recursos.bosque.hay).toBeLessThan(quieto.recursos.bosque.hay);
    expect(ambienteDeRecursos(estado)).toBeLessThan(ambienteDeRecursos(quieto));
    // La tierra tiene un límite, y sin bosque también falta la madera.
    meses(estado, 360);
    expect(estado.recursos.tierra).toBeLessThanOrEqual(1.5);
    expect(estado.recursos.bosque.madera).toBeLessThan(1.2);
  });

  it('replantar cuesta dinero al año y hace crecer el bosque', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    const quieto = structuredClone(estado);
    const { alAnio } = condicionesDeRecursos(estado, { bosque: 1 });
    expect(alAnio).toBeGreaterThan(1e7);
    decidirRecursos(partida, 'ESP', { cambio: { bosque: 1 } });
    expect(estado.presupuesto.transversales.recursos).toBe(alAnio);
    meses(estado, 60);
    meses(quieto, 60);
    expect(estado.recursos.bosque.hay).toBeGreaterThan(quieto.recursos.bosque.hay);
    expect(ambienteDeRecursos(estado)).toBeGreaterThan(ambienteDeRecursos(quieto));
  });

  it('los criaderos crecen con la ayuda y menguan sin ella', () => {
    const partida = nueva('NOR');
    const estado = de(partida);
    decidirRecursos(partida, 'NOR', { cambio: { criaderos: 2 } });
    meses(estado, 60);
    const con = estado.recursos.pesca.cria;
    expect(con).toBeGreaterThan(1.4);
    decidirRecursos(partida, 'NOR', { cambio: { criaderos: 0 } });
    meses(estado, 60);
    expect(estado.recursos.pesca.cria).toBeLessThan(con);
  });
});

describe('Las noticias de los recursos', () => {
  it('cada hecho tiene su titular y sus cifras', () => {
    const partida = nueva('PER');
    const estado = de(partida);
    const region = zonasDe(estado)[estado.recursos.minas.cobre!.hay[0]![0]]!;
    const abre = decidirRecursos(partida, 'PER', { mina: { que: 'cobre', region, tamano: 1 } })!;
    expect(titularDe(abre)).toMatch(/abrirá una mina de cobre en /);
    expect(cifrasDe(abre).map((c) => c.id)).toEqual(
      expect.arrayContaining(['minaSaca', 'minaMeses']),
    );
    const fuerza = decidirRecursos(partida, 'PER', { cambio: { ritmo: { oro: 3 } } })!;
    expect(titularDe(fuerza)).toMatch(/fuerza la producción de oro/);
    const bosque = decidirRecursos(partida, 'PER', { cambio: { bosque: 0 } })!;
    expect(titularDe(bosque)).toMatch(/protege los bosques/);
    const pesca = decidirRecursos(partida, 'PER', { cambio: { pesca: 1 } })!;
    expect(titularDe(pesca)).toMatch(/reduce la pesca permitida/);
    const deja = decidirRecursos(partida, 'PER', { deja: estado.recursos.obras![0]!.id })!;
    expect(titularDe(deja)).toMatch(/cierra las minas de cobre/);
    expect(estado.recursos.obras).toBeUndefined();
  });
  it('las cantidades se leen en toneladas', () => {
    expect(cantidadDe('cobre', 5420)).toBe('5,4 millones de t');
    expect(cantidadDe('oro', 163.7)).toBe('164 t');
    expect(cantidadDe('hierro', 433)).toBe('433 millones de t');
    expect(cantidadDe('uranio', 5.25)).toBe('5,3 t');
    expect(cantidadDe('cobre', 54.3)).toBe('54.300 t');
  });
});

describe('Lo que se prevé y los demás países', () => {
  it('la previsión no toca la partida y avisa de lo que pasará', () => {
    const estado = de(nueva('ESP'));
    const antes = JSON.stringify(estado);
    const [sigue] = preverRecursos(estado, null, [10]);
    const [sinLimite] = preverRecursos(estado, { pesca: 3 }, [10]);
    expect(JSON.stringify(estado)).toBe(antes);
    expect(sinLimite!.peces).toBeLessThan(sigue!.peces);
    expect(sinLimite!.captura).toBeLessThan(sigue!.captura);
  });

  it('no acepta lo que no existe', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    expect(cambioDeRecursos(estado, { pesca: 2, ritmo: { cobre: 2 } })).toBeNull();
    expect(cambioDeRecursos(estado, { bosque: 9 as never })).toBeNull();
    expect(cambioDeRecursos(estado, { ritmo: { cobalto: 1 } })).toBeNull();
    expect(decidirRecursos(partida, 'ESP', { deja: 'nada' })).toBeNull();
    expect(
      decidirRecursos(partida, 'ESP', { mina: { que: 'cobre', region: 'nada', tamano: 1 } }),
    ).toBeNull();
    expect(
      decidirRecursos(partida, 'ESP', { busca: { que: 'cobre', region: 'nada', gasto: 1 } }),
    ).toBeNull();
  });

  it('los demás países también deciden, unos bien y otros mal, y una partida antigua los recibe', () => {
    const partida = nueva('ESP');
    const azar = crearAzar(77);
    for (let i = 1; i <= 96; i++) {
      sistemaRecursos([{ ritmo: 'mensual', fecha: mesNumero(i) } as never], partida, azar);
    }
    const otros = Object.entries(partida.paises)
      .filter(([id, e]) => id !== 'ESP' && e.recursos)
      .map(([, e]) => e.recursos!);
    const cuantos = (si: (r: Recursos) => boolean): number => otros.filter(si).length;
    expect(cuantos((r) => (r.obras?.length ?? 0) > 0)).toBeGreaterThan(5);
    expect(cuantos((r) => (r.bosque.norma ?? 2) > 2)).toBeGreaterThan(2);
    expect(cuantos((r) => (r.bosque.norma ?? 2) < 2)).toBeGreaterThan(2);
    expect(cuantos((r) => r.pesca.norma === 3)).toBeGreaterThan(5);
    expect(cuantos((r) => r.puesto[0] > 0.01)).toBeGreaterThan(5);
    expect(cuantos((r) => r.puesto[0] < -0.002)).toBeGreaterThan(2);
    for (const e of Object.values(partida.paises)) delete e.recursos;
    ponerRecursos(partida);
    expect(de(partida).recursos.pesca.captura).toBe(1);
  });
});
