import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crearAzar, type Azar } from '../src/sim/azar';
import transporte from '../src/sim/config/transporte.json';
import { sistemaInfraestructuras, type EstadoInfra } from '../src/sim/decidir-infraestructuras';
import { decidirGobierno } from '../src/sim/gobierno';
import {
  costeDeLasObras,
  enlacesDe,
  ponerInfraestructuras,
  porRegiones,
  resumenDe,
  zonasDe,
  type ObraInfra,
} from '../src/sim/infraestructuras';
import { condicionesDeEnlace, type AccionObra, type PedidoObra } from '../src/sim/obras-publicas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { enObrasEn2010, pasosDe, redDe2010, vecindadesDe } from '../src/sim/red';
import {
  condicionesDeCerrarEnlace,
  conexiones,
  conexionTras,
  costeDeRescatar,
  elEnlaceQueFalta,
  enlaceEntre,
  impedimentoEnlace,
  mediaDelPais,
  mirarConexion,
  notarConexion,
  ponerConexion,
  traficoPrevisto,
} from '../src/sim/transporte';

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
const de = (partida: Partida, id = partida.jugador.paisId): EstadoInfra =>
  partida.paises[id] as EstadoInfra;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
const mes = (partida: Partida, fecha: string, azar: Azar = siempre(0.9999)): void => {
  partida.fecha = fecha;
  sistemaInfraestructuras([{ ritmo: 'mensual', fecha }], partida, azar);
};
/** Pasan meses desde la fecha de la partida (solo en el país del jugador, para que sea rápido). */
const pasar = (partida: Partida, meses: number, azar?: Azar): void => {
  const { paises: todos } = partida;
  const { paisId } = partida.jugador;
  partida.paises = { [paisId]: todos[paisId]! };
  for (let i = 0; i < meses; i++) {
    const [a, m] = partida.fecha.split('-').map(Number) as [number, number];
    mes(partida, `${m === 12 ? a + 1 : a}-${String((m % 12) + 1).padStart(2, '0')}-01`, azar);
  }
  partida.paises = todos;
};
const orden = (partida: Partida, accion: AccionObra): boolean =>
  decidirGobierno(partida, { tipo: 'infraestructuras', accion }, siempre(0.5));
const [CAT, VAL, MAD, EXT, CLM] = [
  'ESP-cataluna',
  'ESP-comunidad-valenciana',
  'ESP-comunidad-de-madrid',
  'ESP-extremadura',
  'ESP-castilla-la-mancha',
] as const;
type Construir = PedidoObra & { tipo: 'construir' };
const enlace = (hasta: string, mas: Partial<Construir> = {}): Construir => ({
  tipo: 'construir',
  que: 'altaVelocidad',
  region: CAT,
  hasta,
  edificios: 1,
  ritmo: 'normal',
  ...mas,
});

describe('las redes de 2010 (tarea f44-t1)', () => {
  it('cada país tiene las suyas, y los enlaces unen regiones que existen', () => {
    const partida = nueva();
    let enlaces = 0;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!estado.infraestructuras) continue;
      const zonas = zonasDe(estado);
      const suyas = new Set(zonas);
      for (const e of vecindadesDe(id, zonas)) {
        expect(suyas.has(e.a) && suyas.has(e.b) && e.a !== e.b, `${id} ${e.a} ${e.b}`).toBe(true);
        expect(e.km).toBeGreaterThan(0);
        enlaces++;
      }
      for (const p of pasosDe(id, zonas)) expect(suyas.has(p.region)).toBe(true);
      for (const letra of ['k', 'a', 't', 'h', 'm', 'p', 'v'] as const) {
        const red = redDe2010(id, letra);
        if (red) expect(red, `${id} ${letra}`).toHaveLength(zonas.length);
      }
    }
    expect(enlaces).toBeGreaterThan(4000);
    // Un país sin regiones también tiene sus carreteras, su puerto y su frontera.
    const mco = de(partida, 'MCO');
    expect(zonasDe(mco)).toEqual(['']);
    expect(resumenDe(mco, 'carreteras').cap).toBeGreaterThan(10);
    expect(resumenDe(mco, 'puertos').cap).toBeGreaterThan(0);
    expect(conexiones(mco)[0]).toBeGreaterThan(10);
  });

  it('España tiene la alta velocidad de 2010 y dos líneas en obras', () => {
    const esp = de(nueva());
    expect(resumenDe(esp, 'altaVelocidad').cap).toBeGreaterThan(1200);
    expect(enlaceEntre(esp, MAD, CLM)?.hay).toContain('altaVelocidad');
    expect(enlaceEntre(esp, 'ESP-aragon', CAT)?.hay).toContain('altaVelocidad');
    expect(enlaceEntre(esp, CLM, EXT)?.hay).not.toContain('altaVelocidad');
    expect(enObrasEn2010('ESP', zonasDe(esp))).toHaveLength(2);
    const heredadas = esp.infraestructuras.obras.filter((o) => o.heredada);
    expect(heredadas.map((o) => o.hasta)).toHaveLength(2);
    // (Ya se pagaban en 2010: no son un gasto nuevo.)
    expect(costeDeLasObras(esp)).toBe(0);
    expect(impedimentoEnlace(esp, { tipo: 'altaVelocidad', a: VAL, b: CLM })).toBe('enObras');
    // La red de cada región está en su sitio: en Extremadura no hay.
    const suya = porRegiones(esp, 'altaVelocidad').find((r) => r.region === EXT)!;
    expect(suya.cap).toBe(0);
  });

  it('una partida anterior las recibe al cargar, sin cambiar lo demás', () => {
    const partida = nueva();
    const esp = de(partida);
    esp.infraestructuras.conserva.hospitales = 1.5;
    const guardada = structuredClone(partida);
    const i = guardada.paises.ESP!.infraestructuras!;
    for (const tipo of ['carreteras', 'autopistas', 'trenes', 'altaVelocidad', 'metro'] as const) {
      delete (i.redes as Partial<typeof i.redes>)[tipo];
      delete (i.base as Partial<typeof i.base>)[tipo];
      delete (i.conserva as Partial<typeof i.conserva>)[tipo];
      delete (i.usan as Partial<typeof i.usan>)[tipo];
    }
    i.obras = [];
    delete i.conexion;
    ponerInfraestructuras(guardada);
    ponerConexion(guardada);
    const cargado = de(guardada);
    expect(cargado.infraestructuras.conserva.hospitales).toBe(1.5);
    expect(resumenDe(cargado, 'autopistas').cap).toBe(resumenDe(esp, 'autopistas').cap);
    expect(cargado.infraestructuras.conexion!.ahora).toEqual(esp.infraestructuras.conexion!.ahora);
  });
});

describe('lo conectada que está cada región (tarea f44-t2)', () => {
  it('las del centro lo están más que las islas, y los países ricos más que los pobres', () => {
    const partida = nueva();
    const suya = (id: string): number => {
      const estado = de(partida, id);
      const todas = conexiones(estado);
      for (const n of todas) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(100);
      }
      return mediaDelPais(estado, todas);
    };
    expect(suya('DEU')).toBeGreaterThan(suya('NGA') + 20);
    expect(suya('ESP')).toBeGreaterThan(suya('MDA') + 20);
    const esp = de(partida);
    const [zonas, hoy] = [zonasDe(esp), conexiones(esp)];
    const n = (id: string): number => hoy[zonas.indexOf(id)]!;
    expect(n(CLM)).toBeGreaterThan(n('ESP-canarias') + 20);
    // Al empezar no cambia nada.
    const { pib } = esp.economia;
    notarConexion(esp);
    expect(esp.economia.pib).toBe(pib);
  });

  it('si las redes empeoran, el país produce menos; si mejoran, más', () => {
    const [mal, bien] = [de(nueva()), de(nueva())];
    const antes = mal.economia.pib;
    const cambiar = (esp: EstadoInfra, n: number): void => {
      for (const tipo of ['carreteras', 'autopistas', 'trenes', 'altaVelocidad'] as const) {
        const red = esp.infraestructuras.redes[tipo];
        red.estado = red.estado.map(() => n);
      }
      mirarConexion(esp);
      for (let i = 0; i < 60; i++) notarConexion(esp);
    };
    cambiar(mal, 15);
    cambiar(bien, 95);
    expect(mal.economia.pib).toBeLessThan(antes * 0.97);
    expect(mal.economia.pib).toBeGreaterThan(antes * 0.85);
    expect(bien.economia.pib).toBeGreaterThan(antes * 1.003);
    expect(bien.economia.pib).toBeLessThan(antes * 1.05);
    // Y venden más o menos fuera.
    expect(mal.economia.conexion).toBeLessThan(-0.03);
    expect(bien.economia.conexion).toBeGreaterThan(0.003);
  });

  it('una región que se conecta gana renta frente a las demás', () => {
    const partida = nueva();
    const esp = de(partida);
    const { regiones } = esp.territorio!;
    const parte = (): number => regiones[EXT]!.renta / regiones[MAD]!.renta;
    const antes = parte();
    const { conexion } = esp.infraestructuras;
    conexion!.ahora[zonasDe(esp).indexOf(EXT)]! += 15;
    for (let i = 0; i < 60; i++) notarConexion(esp);
    expect(parte()).toBeGreaterThan(antes * 1.03);
  });
});

describe('un enlace nuevo (decisión del jugador)', () => {
  it('cuesta, tarda y, al inaugurarse, une las dos regiones', () => {
    const partida = nueva();
    const esp = de(partida);
    esp.infraestructuras.obras = [];
    const pedido = { tipo: 'altaVelocidad', a: CAT, b: VAL } as const;
    const c = condicionesDeEnlace(esp, pedido, 'normal');
    expect(c.km).toBeGreaterThan(250);
    expect(c.coste).toBeGreaterThan(3e9);
    expect(c.coste).toBeLessThan(1.2e10);
    expect(orden(partida, enlace(VAL))).toBe(true);
    const obra = esp.infraestructuras.obras[0]!;
    expect(obra).toMatchObject({ region: CAT, hasta: VAL, plazas: c.km, coste: c.coste });
    expect(costeDeLasObras(esp)).toBeGreaterThan(1e8);
    expect(orden(partida, enlace(VAL))).toBe(false);
    const antes = conexiones(esp);
    const { cap } = resumenDe(esp, 'altaVelocidad');
    pasar(partida, c.meses + 1);
    expect(esp.infraestructuras.obras).toHaveLength(0);
    expect(esp.historial!.some((h) => h.tipo === 'inauguracion')).toBe(true);
    expect(enlaceEntre(esp, CAT, VAL)?.hay).toContain('altaVelocidad');
    expect(resumenDe(esp, 'altaVelocidad').cap).toBeCloseTo(cap + c.km, 0);
    const k = zonasDe(esp).indexOf(VAL);
    expect(conexiones(esp)[k]).toBeGreaterThan(antes[k]!);
    // Y desde entonces cuesta dinero cada año.
    expect(esp.presupuesto.transversales.infraestructuras).toBeGreaterThan(1e8);
  });

  it('lo usan más entre regiones con mucha gente, y una línea vacía une menos', () => {
    const esp = de(nueva());
    const usan = (a: string, b: string): number =>
      traficoPrevisto(esp, { tipo: 'altaVelocidad', a, b });
    expect(usan(CAT, VAL)).toBeGreaterThan(2 * usan('ESP-navarra', 'ESP-la-rioja'));
    expect(impedimentoEnlace(esp, { tipo: 'altaVelocidad', a: MAD, b: CAT })).toBe('sinVecina');
    expect(impedimentoEnlace(esp, { tipo: 'altaVelocidad', a: MAD, b: CLM })).toBe('yaHay');
    const tras = conexionTras(esp, {
      tipo: 'altaVelocidad',
      region: CAT,
      hasta: VAL,
      plazas: 365,
      usan: 0.6,
    });
    expect(tras.map((r) => r.region)).toContain(VAL);
    for (const r of tras.slice(0, 2)) expect(r.ahora).toBeGreaterThan(r.antes);
  });

  it('cerrar uno ahorra dinero, pero aísla y disgusta', () => {
    const partida = nueva();
    const esp = de(partida);
    const pedido = { tipo: 'altaVelocidad', a: MAD, b: CLM } as const;
    const c = condicionesDeCerrarEnlace(esp, pedido)!;
    expect(c.ahorra).toBeGreaterThan(0);
    expect(c.popularidad).toBeLessThan(0);
    const [antes, { popularidad }] = [mediaDelPais(esp, conexiones(esp)), esp];
    expect(
      orden(partida, {
        tipo: 'cerrar',
        que: 'altaVelocidad',
        region: MAD,
        hasta: CLM,
        edificios: 1,
      }),
    ).toBe(true);
    expect(mediaDelPais(esp, conexiones(esp))).toBeLessThan(antes);
    expect(esp.popularidad).toBeLessThan(popularidad);
    expect(enlaceEntre(esp, MAD, CLM)?.hay).not.toContain('altaVelocidad');
    expect(esp.presupuesto.transversales.infraestructuras).toBeLessThan(0);
  });

  it('lo mal pedido no hace nada', () => {
    const partida = nueva();
    const antes = structuredClone(partida);
    for (const accion of [
      enlace('ESP-galicia'),
      enlace('FRA-bretana'),
      enlace(CAT),
      enlace(VAL, { que: 'metro' as never, edificios: 400 }),
      enlace(VAL, { ritmo: 'nada' as never }),
      enlace(VAL, { paga: 'otro' as never }),
      { ...enlace(VAL), hasta: undefined },
      { ...enlace(VAL), tipo: 'ampliar' },
      { tipo: 'cerrar', que: 'trenes', region: CAT, hasta: 'ESP-galicia', edificios: 1 },
      { tipo: 'peajes', id: 'x', orden: 'rescatar' },
    ] as AccionObra[]) {
      const hecho = orden(partida, accion);
      if (accion.tipo === 'construir' && accion.que === ('metro' as never)) continue;
      expect(hecho, JSON.stringify(accion)).toBe(false);
    }
    expect(partida.paises.FRA).toEqual(antes.paises.FRA);
  });

  it('el metro llega a donde no lo hay, y los puertos solo donde hay mar', () => {
    const partida = nueva();
    const esp = de(partida);
    esp.infraestructuras.obras = [];
    const pedido = (que: 'metro' | 'puertos', region: string): AccionObra => ({
      tipo: 'construir',
      que,
      region,
      edificios: 1,
      ritmo: 'normal',
    });
    expect(orden(partida, pedido('puertos', EXT))).toBe(false);
    expect(orden(partida, pedido('metro', 'ESP-aragon'))).toBe(true);
    pasar(partida, esp.infraestructuras.obras[0]!.meses + 1);
    const suya = porRegiones(esp, 'metro').find((r) => r.region === 'ESP-aragon')!;
    expect(suya.cap).toBeGreaterThan(5);
    expect(Number.isFinite(suya.llenas) && suya.estado > 80).toBe(true);
  });
});

describe('las empresas con peajes (decisión del jugador)', () => {
  const conPeajes = (usan?: number): { partida: Partida; esp: EstadoInfra; obra: ObraInfra } => {
    const partida = nueva();
    const esp = de(partida);
    esp.infraestructuras.obras = [];
    expect(orden(partida, enlace(VAL, { paga: 'empresa' }))).toBe(true);
    const obra = esp.infraestructuras.obras[0]!;
    if (usan !== undefined) obra.usan = usan;
    pasar(partida, obra.meses + 1);
    return { partida, esp, obra };
  };

  it('no le cuesta nada al Estado, pero une menos; y al acabar el plazo es gratis', () => {
    const { partida, esp, obra } = conPeajes(0.6);
    expect(esp.presupuesto.transversales.infraestructuras ?? 0).toBe(0);
    const [c] = esp.infraestructuras.concesiones!;
    expect(c).toMatchObject({ tipo: 'altaVelocidad', region: CAT, hasta: VAL });
    expect(enlaceEntre(esp, CAT, VAL)?.peajes).toEqual(['altaVelocidad']);
    const conEmpresa = conexiones(esp);
    // Quitarlos cuesta dinero, y menos cuanto menos falta.
    const cuesta = costeDeRescatar(c!, partida.fecha);
    expect(cuesta).toBeGreaterThan(0.9 * obra.coste);
    expect(costeDeRescatar(c!, '2035-01-01')).toBeLessThan(0.5 * cuesta);
    const { tesoreria } = esp;
    expect(orden(partida, { tipo: 'peajes', id: c!.id, orden: 'dejar' })).toBe(false);
    expect(orden(partida, { tipo: 'peajes', id: c!.id, orden: 'rescatar' })).toBe(true);
    expect(esp.tesoreria).toBeCloseTo(tesoreria - cuesta, -3);
    expect(esp.infraestructuras.concesiones).toBeUndefined();
    expect(esp.presupuesto.transversales.infraestructuras).toBeGreaterThan(1e8);
    const k = zonasDe(esp).indexOf(VAL);
    expect(conexiones(esp)[k]).toBeGreaterThan(conEmpresa[k]!);
    // Si se espera, pasa al Estado sin pagar.
    const otra = conPeajes(0.6);
    otra.esp.infraestructuras.concesiones![0]!.acaba = otra.partida.fecha;
    pasar(otra.partida, 1);
    expect(otra.esp.infraestructuras.concesiones).toBeUndefined();
    expect(otra.esp.historial!.at(-1)!.tipo).toBe('peajesFin');
  });

  it('nadie lo hace donde pasaría poca gente', () => {
    const partida = nueva();
    expect(orden(partida, enlace('ESP-la-rioja', { region: 'ESP-navarra', paga: 'empresa' }))).toBe(
      false,
    );
  });

  it('si lo usan pocos, la empresa deja de cubrir gastos y, sin decidir, cierra', () => {
    const { partida, esp } = conPeajes(0.12);
    partida.fecha = `${Number(partida.fecha.slice(0, 4)) + 3}-12-01`;
    pasar(partida, 1, siempre(0));
    const [c] = esp.infraestructuras.concesiones!;
    expect(c!.crisis).toBe(partida.fecha);
    expect(esp.historial!.some((h) => h.tipo === 'empresaQuiebra')).toBe(true);
    // Rescatarla ahora sale más barato.
    expect(costeDeRescatar(c!, partida.fecha)).toBeLessThan(
      costeDeRescatar({ ...c!, crisis: undefined }, partida.fecha),
    );
    const { popularidad } = esp;
    pasar(partida, transporte.peajes.espera);
    expect(esp.infraestructuras.concesiones).toBeUndefined();
    expect(enlaceEntre(esp, CAT, VAL)?.hay).not.toContain('altaVelocidad');
    expect(esp.popularidad).toBeLessThan(popularidad);
  });
});

describe('los demás países', () => {
  it('un país que crece y tiene dinero hace el enlace que más falta le hace', () => {
    const partida = nueva();
    const chn = de(partida, 'CHN');
    const falta = elEnlaceQueFalta(chn, 4500)!;
    expect(enlaceEntre(chn, falta.a, falta.b)!.hay).not.toContain(falta.tipo);
    const antes = chn.infraestructuras.obras.length;
    for (let anio = 2011; anio < 2016; anio++) mes(partida, `${anio}-01-01`, siempre(0.2));
    const hechos = chn.historial!.filter(
      (h) => h.tipo === 'obraNueva' && h.infraestructuras?.hasta,
    );
    expect(hechos.length).toBeGreaterThan(0);
    expect(antes).toBeGreaterThan(0);
    // Uno arruinado, no.
    const chd = de(partida, 'GRC');
    expect(chd.historial!.filter((h) => h.tipo === 'obraNueva')).toHaveLength(0);
    // Los enlaces siguen siendo entre regiones vecinas.
    for (const e of chn.infraestructuras.enlaces ?? []) {
      expect(enlacesDe(chn).some((x) => x.a === e.a || x.b === e.a)).toBe(true);
    }
  });
});
