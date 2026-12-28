// @vitest-environment happy-dom
/** Las grandes empresas de cada país (Fase 54): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/empresas.json';
import medidas from '../src/sim/config/medidas.json';
import {
  decidirEmpresas,
  impideEmpresa,
  preverCrear,
  preverOrden,
  preverParte,
  preverSalidas,
  preverVotoEmpresas,
  sistemaEmpresas,
} from '../src/sim/decidir-empresas';
import { sistemaRamas } from '../src/sim/decidir-ramas';
import { sumarMeses } from '../src/sim/efectos';
import {
  cuentasDe,
  cuentasDeEmpresa,
  loQueCobra,
  mandaEnElla,
  mirarEmpresas,
  porQueGana,
  RAMAS_CON_EMPRESA,
  saludDe,
  type ConEmpresas,
  type Empresa,
} from '../src/sim/empresas';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { diaDeVotacion, empresasEnTramite, sistemaMedidas } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { totalGastos } from '../src/sim/presupuesto';
import { ponerRamas, sitioDeRama, valoresDeRamas } from '../src/sim/ramas';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5450;
const delMundo = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
/** Con el país del jugador solo (los demás no hacen falta y se tarda mucho menos). */
function nueva(paisId = 'ESP'): Partida {
  const partida = delMundo(paisId);
  partida.paises = { [paisId]: partida.paises[paisId]! };
  // (El mundo es solo este país: no le falta lo que hacían los demás.)
  delete partida.ramas;
  ponerRamas(partida);
  return partida;
}
const de = (partida: Partida, id = partida.jugador.paisId): ConEmpresas =>
  partida.paises[id] as ConEmpresas;
/** Sin suerte ni para bien ni para mal. */
const quieto: Azar = {
  ...crearAzar(1),
  siguiente: () => 0.5,
  probabilidad: () => false,
  normal: (media = 0) => media,
};
const pasar = (partida: Partida, meses: number, azar: Azar = quieto): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    const pasos = [{ ritmo: 'mensual', fecha: partida.fecha } as never];
    sistemaRamas(pasos, partida, azar);
    sistemaEmpresas(pasos, partida, azar);
  }
};
const privada = (partida: Partida): Empresa =>
  de(partida).empresas.lista.find((e) => !e.estado && e.margen > 0.03)!;
const cuentas = (partida: Partida, e: Empresa) =>
  cuentasDeEmpresa(de(partida), e, cuentasDe(de(partida), partida.jugador.paisId));
const comprar = (partida: Partida, e: Empresa, parte = 1, paga = true, azar = quieto) =>
  decidirEmpresas(
    partida,
    partida.jugador.paisId,
    { pide: { hace: 'parte', id: e.id, parte, paga } },
    azar,
  );
const alAnio = (partida: Partida): number => de(partida).presupuesto.transversales.empresas ?? 0;

describe('Las que hay en 2010', () => {
  const mundo = delMundo();
  it('todos los países tienen alguna, y más cuanto mayor es su economía', () => {
    const conAlguna = Object.values(mundo.paises).filter((e) => e.ramas);
    expect(conAlguna.every((e) => (e.empresas?.lista.length ?? 0) >= 1)).toBe(true);
    const n = (id: string): number => de(mundo, id).empresas.lista.length;
    expect(n('USA')).toBeGreaterThan(n('ESP'));
    expect(n('ESP')).toBeGreaterThan(n('KEN'));
    expect(n('KEN')).toBeGreaterThan(n('TUV'));
  });
  it('cada una es de un sector que se lleva aquí, está en una región y no comparte nombre', () => {
    for (const id of ['ESP', 'CHN', 'SAU', 'KEN']) {
      const estado = de(mundo, id);
      const { lista } = estado.empresas;
      for (const e of lista) {
        expect(RAMAS_CON_EMPRESA).toContain(e.rama);
        expect(Object.keys(estado.territorio!.regiones)).toContain(e.region);
        expect(e.solidez).toBeGreaterThan(config.solidez.crisis);
      }
      expect(new Set(lista.map((e) => e.nombre)).size).toBe(lista.length);
    }
  });
  it('el Estado tiene muchas más donde manda en la economía', () => {
    const parte = (id: string): number => {
      const { lista } = de(mundo, id).empresas;
      return lista.filter((e) => e.estado).length / lista.length;
    };
    expect(parte('CUB')).toBeGreaterThan(0.8);
    expect(parte('GBR')).toBeLessThan(0.3);
  });
  it('no cambian de una partida a otra, y al empezar no suman ni restan al presupuesto', () => {
    const otra = delMundo('FRA');
    expect(de(otra, 'ESP').empresas.lista.map((e) => [e.rama, e.nombre, e.parte])).toEqual(
      de(mundo, 'ESP').empresas.lista.map((e) => [e.rama, e.nombre, e.parte]),
    );
    expect(de(mundo).presupuesto.transversales.empresas).toBeUndefined();
  });
  it('entre todas no hacen más de lo que hace su sector', () => {
    for (const [id, estado] of Object.entries(mundo.paises)) {
      const total: Record<string, number> = {};
      for (const e of estado.empresas?.lista ?? []) {
        total[e.rama] = (total[e.rama] ?? 0) + e.parte;
      }
      expect(Math.max(0, ...Object.values(total)), id).toBeLessThan(0.95);
    }
  });
});

describe('Comprar, vender y quitar', () => {
  it('nacionalizar pasa los beneficios al presupuesto', () => {
    const partida = nueva();
    const e = privada(partida);
    const antes = totalGastos(de(partida).presupuesto);
    const { gana } = cuentas(partida, e);
    const p = preverParte(partida, 'ESP', { id: e.id, parte: 1, paga: true })!;
    expect(p.cobra[0]).toBe(0);
    expect(p.cobra[1]).toBeCloseTo(loQueCobra(gana, 1) * de(partida).economia.nivelPrecios, 0);
    expect(comprar(partida, e)?.tipo).toBe('empresaComprada');
    expect(mandaEnElla(e)).toBe(true);
    // Mientras se paga cuesta más de lo que da; después, da dinero todos los años.
    expect(totalGastos(de(partida).presupuesto)).toBeGreaterThan(antes);
    pasar(partida, config.plazo + 1);
    expect(de(partida).empresas.pagos).toBeUndefined();
    expect(alAnio(partida)).toBeLessThan(0);
  });
  it('quitarla sin pagar sale gratis hoy, pero asusta a los inversores y la empresa gana menos', () => {
    const partida = nueva();
    const e = privada(partida);
    const pagando = preverParte(partida, 'ESP', { id: e.id, parte: 1, paga: true })!;
    const quitando = preverParte(partida, 'ESP', { id: e.id, parte: 1, paga: false })!;
    expect(quitando.coste).toBe(0);
    expect(quitando.prima).toBeGreaterThan(0);
    expect(quitando.confianza).toBeLessThan(pagando.confianza);
    expect(quitando.popularidad).toBeLessThan(pagando.popularidad);
    const { recargo } = de(partida).mercado!;
    expect(comprar(partida, e, 1, false)?.tipo).toBe('empresaQuitada');
    expect(de(partida).mercado!.recargo).toBeGreaterThan(recargo);
    const mira = mirarEmpresas(partida, 'ESP', de(partida));
    const por = Object.fromEntries(porQueGana('ESP', de(partida), e, mira, partida.fecha));
    expect(por.conflicto).toBeLessThan(0);
  });
  it('en un país pobre, quitarla gusta más que en uno rico', () => {
    const gusta = (id: string): number => {
      const partida = nueva(id);
      const e = de(partida).empresas.lista.find((x) => !mandaEnElla(x))!;
      const p = preverParte(partida, id, { id: e.id, parte: 1, paga: false })!;
      return p.popularidad;
    };
    expect(gusta('KEN')).toBeGreaterThan(gusta('DEU'));
  });
  it('venderla da dinero hoy, quita lo que daba cada año y recorta la plantilla', () => {
    const partida = nueva();
    const e = de(partida).empresas.lista.find((x) => x.estado === 1)!;
    const tenia = de(partida).tesoreria;
    const p = preverParte(partida, 'ESP', { id: e.id, parte: 0, paga: true })!;
    expect(p.coste).toBeLessThan(0);
    expect(p.empleos).toBeLessThan(0);
    expect(p.cobra[1]).toBe(0);
    const { empleos } = cuentas(partida, e);
    expect(comprar(partida, e, 0)?.tipo).toBe('empresaVendida');
    expect(de(partida).tesoreria).toBeCloseTo(tenia - p.coste, -3);
    pasar(partida, 24);
    expect(cuentas(partida, e).empleos).toBeLessThan(empleos * 0.98);
    expect(alAnio(partida)).toBeGreaterThan(0);
  });
  it('comprar y volver a vender enseguida no se puede, y pierde dinero', () => {
    const partida = nueva();
    const e = privada(partida);
    const compra = preverParte(partida, 'ESP', { id: e.id, parte: 1, paga: true })!.coste;
    comprar(partida, e);
    expect(impideEmpresa(partida, 'ESP', { hace: 'parte', id: e.id, parte: 0, paga: true })).toBe(
      'pronto',
    );
    partida.fecha = sumarMeses(partida.fecha, 12);
    const venta = preverParte(partida, 'ESP', { id: e.id, parte: 0, paga: true })!;
    expect(venta.no).toBeNull();
    expect(-venta.coste).toBeLessThan(compra);
  });
  it('no vale una parte que no está entre las posibles ni una empresa que no existe', () => {
    const partida = nueva();
    const e = privada(partida);
    expect(preverParte(partida, 'ESP', { id: e.id, parte: 0.4, paga: true })).toBeNull();
    expect(comprar(partida, { ...e, id: 'nada' })).toBeNull();
    expect(comprar(partida, e, 0)).toBeNull();
  });
});

describe('Las órdenes', () => {
  const conEmpresa = (): [Partida, Empresa] => {
    const partida = nueva();
    return [partida, de(partida).empresas.lista.find((x) => x.estado === 1)!];
  };
  const mandar = (
    partida: Partida,
    e: Empresa,
    orden: 'empleo' | 'precios' | 'invertir' | 'ganar',
  ) => decidirEmpresas(partida, 'ESP', { orden: { id: e.id, orden } }, quieto);
  it('mantener empleos da trabajo y baja lo que gana la empresa', () => {
    const [partida, e] = conEmpresa();
    const [sin] = conEmpresa();
    const p = preverOrden(partida, 'ESP', e.id, 'empleo')!;
    expect(p.empleos).toBeGreaterThan(0);
    expect(p.gana[1]).toBeLessThan(p.gana[0]);
    expect(mandar(partida, e, 'empleo')?.tipo).toBe('ordenEmpresa');
    pasar(partida, 18);
    pasar(sin, 18);
    expect(de(partida).economia.paro).toBeLessThan(de(sin).economia.paro);
    expect(alAnio(partida)).toBeGreaterThan(alAnio(sin));
  });
  it('bajar precios frena la inflación; ganar más dinero la sube y cuesta empleos', () => {
    const empuje = (orden: 'precios' | 'ganar'): number => {
      const [partida, e] = conEmpresa();
      mandar(partida, e, orden);
      de(partida).economia.preciosPendientes = 0;
      pasar(partida, 6);
      return de(partida).economia.preciosPendientes ?? 0;
    };
    expect(empuje('precios')).toBeLessThan(0);
    expect(empuje('ganar')).toBeGreaterThan(0);
    const [partida, e] = conEmpresa();
    expect(preverOrden(partida, 'ESP', e.id, 'ganar')!.empleos).toBeLessThan(0);
  });
  it('invertir la hace crecer y, con ella, su sector', () => {
    const produce = (invierte: boolean): number => {
      const [partida, e] = conEmpresa();
      if (invierte) mandar(partida, e, 'invertir');
      pasar(partida, 48);
      return valoresDeRamas('ESP', de(partida))[sitioDeRama(e.rama)]!;
    };
    expect(produce(true)).toBeGreaterThan(produce(false) * 1.01);
  });
  it('si es toda del Estado no quiebra, pero cuesta dinero todos los años', () => {
    const [partida, e] = conEmpresa();
    e.racha = -0.2;
    e.margen = -0.12;
    pasar(partida, 30);
    expect(de(partida).empresas.lista).toContain(e);
    expect(de(partida).empresas.crisis).toBeUndefined();
    expect(alAnio(partida)).toBeGreaterThan(0);
  });
  it('solo se manda en las que controla el Estado, y no se cambia de orden cada mes', () => {
    const partida = nueva();
    const e = privada(partida);
    expect(preverOrden(partida, 'ESP', e.id, 'empleo')).toBeNull();
    comprar(partida, e, 0.25);
    expect(mandar(partida, e, 'empleo')).toBeNull();
    const [otra, suya] = conEmpresa();
    mandar(otra, suya, 'empleo');
    expect(mandar(otra, suya, 'ganar')).toBeNull();
    otra.fecha = sumarMeses(otra.fecha, config.ordenar.espera);
    expect(mandar(otra, suya, 'ganar')).not.toBeNull();
  });
  it('si el ministerio funciona mal, las empresas del Estado ganan menos', () => {
    const gestion = (nota: number): number => {
      const [partida, e] = conEmpresa();
      de(partida).presupuesto.servicios!.calidad.industria = nota;
      const mira = mirarEmpresas(partida, 'ESP', de(partida));
      return Object.fromEntries(porQueGana('ESP', de(partida), e, mira, partida.fecha)).gestion!;
    };
    expect(gestion(20)).toBeLessThan(gestion(90));
  });
});

describe('Crear una empresa pública', () => {
  const pide = { rama: 'maquinaria', region: 'ESP-cataluna', tamano: 'mediano' } as const;
  const crear = (partida: Partida, que: Omit<typeof pide, 'rama'> & { rama: never }) =>
    decidirEmpresas(partida, 'ESP', { pide: { hace: 'crea', ...que } }, quieto);
  it('cuesta dinero mientras se crea, y al abrir da empleos y produce', () => {
    const partida = nueva();
    const p = preverCrear(partida, 'ESP', pide)!;
    expect(p.no).toBeNull();
    expect(p.total).toBeCloseTo(p.anual * p.anios, 0);
    expect(p.gana.bien).toBeGreaterThan(p.gana.mal);
    expect(crear(partida, pide as never)?.tipo).toBe('empresaCreada');
    expect(alAnio(partida)).toBeGreaterThan(0.9 * p.anual);
    const sin = nueva();
    pasar(partida, 12 * p.anios + 12);
    pasar(sin, 12 * p.anios + 12);
    const { lista, obras } = de(partida).empresas;
    expect(obras).toBeUndefined();
    const abierta = lista.find((e) => e.nueva)!;
    expect(abierta).toMatchObject({ rama: 'maquinaria', estado: 1, region: 'ESP-cataluna' });
    expect(cuentas(partida, abierta).empleos).toBeGreaterThan(100);
    expect(de(partida).ramas.mejoras!.maquinaria!.firmas).toBeGreaterThan(0);
    const produce = (x: Partida): number =>
      valoresDeRamas('ESP', de(x))[sitioDeRama('maquinaria')]!;
    expect(produce(partida)).toBeGreaterThan(produce(sin) * 1.02);
  });
  it('los primeros años pierde dinero, y si sale mal lo pierde siempre', () => {
    const partida = nueva();
    const p = preverCrear(partida, 'ESP', pide)!;
    expect(p.gana.mal).toBeLessThan(p.gana.regular);
    crear(partida, pide as never);
    pasar(partida, 12 * p.anios + 1);
    expect(
      cuentas(
        partida,
        de(partida).empresas.lista.find((e) => e.nueva)!,
      ).gana,
    ).toBeLessThan(0);
  });
  it('en un país sin lo que hace falta es más fácil que salga mal', () => {
    const mal = (id: string): number => {
      const partida = nueva(id);
      const region = Object.keys(de(partida).territorio!.regiones)[0]!;
      return preverCrear(partida, id, { rama: 'aeroespacial', region, tamano: 'mediano' })!.sale
        .mal;
    };
    expect(mal('KEN')).toBeGreaterThan(mal('DEU') + 0.2);
  });
  it('no más de dos a la vez, ni en un sector que se lleva en otra pantalla', () => {
    const partida = nueva();
    crear(partida, pide as never);
    crear(partida, { ...pide, rama: 'textil' } as never);
    expect(preverCrear(partida, 'ESP', { ...pide, rama: 'quimica' })!.no).toBe('obras');
    expect(preverCrear(partida, 'ESP', { ...pide, rama: 'finanzas' })).toBeNull();
    expect(preverCrear(partida, 'ESP', { ...pide, rama: 'nada' as never })).toBeNull();
    expect(preverCrear(nueva(), 'ESP', { ...pide, region: 'nada' })!.no).toBe('region');
  });
});

describe('Una empresa que se queda sin dinero', () => {
  const enCrisis = (cual?: (e: Empresa) => boolean): [Partida, Empresa] => {
    const partida = nueva();
    const { lista } = de(partida).empresas;
    const e = cual ? lista.find(cual)! : lista[1]!;
    e.margen = -0.15;
    e.racha = -0.2;
    e.solidez = 5;
    partida.fecha = '2010-03-01';
    pasar(partida, 1);
    return [partida, e];
  };
  const elegir = (
    partida: Partida,
    crisis: 'prestar' | 'entrar' | 'comprador' | 'caer',
    sale = true,
  ) => decidirEmpresas(partida, 'ESP', { crisis }, { ...quieto, probabilidad: () => sale });
  it('se avisa, con un plazo para decidir', () => {
    const [partida, e] = enCrisis();
    expect(saludDe(e)).toBe('crisis');
    expect(de(partida).empresas.crisis).toMatchObject({ id: e.id, hasta: '2010-06-01' });
    expect(partida.agenda.some((x) => x.importante)).toBe(true);
    expect(preverSalidas(partida, 'ESP')).toHaveLength(4);
  });
  it('si no se hace nada, cierra: se pierden empleos y el sector produce menos', () => {
    const [partida, e] = enCrisis();
    const antes = valoresDeRamas('ESP', de(partida))[sitioDeRama(e.rama)]!;
    const paro = de(partida).economia.paroEstructural;
    pasar(partida, 8);
    expect(de(partida).empresas.lista).not.toContain(e);
    const hecho = de(partida).historial!.find((h) => h.tipo === 'empresaCierra')!;
    expect(hecho.popularidad).toBeLessThan(0);
    expect(valoresDeRamas('ESP', de(partida))[sitioDeRama(e.rama)]!).toBeLessThan(antes);
    expect(de(partida).economia.paroEstructural).toBeGreaterThan(paro);
    // Con los años, las demás hacen lo que hacía ella.
    const falta = de(partida).empresas.huecos![e.rama]!;
    pasar(partida, 36);
    expect(de(partida).empresas.huecos?.[e.rama] ?? 0).toBeLessThan(falta * 0.7);
  });
  it('prestarle dinero la salva y lo devuelve; entrar en ella deja al Estado al mando', () => {
    const [partida, e] = enCrisis();
    const tenia = de(partida).tesoreria;
    const [prestar] = preverSalidas(partida, 'ESP');
    expect(elegir(partida, 'prestar')?.tipo).toBe('empresaRescatada');
    expect(de(partida).tesoreria).toBeCloseTo(tenia - prestar!.coste, -3);
    expect(prestar!.cuota! * 5).toBeGreaterThan(prestar!.coste);
    expect(e.debe).toBeDefined();
    expect(de(partida).empresas.crisis).toBeUndefined();
    expect(saludDe(e)).not.toBe('crisis');
    const [otra, suya] = enCrisis((x) => !x.estado);
    elegir(otra, 'entrar');
    expect(mandaEnElla(suya)).toBe(true);
  });
  it('un rescate puede salir mal: vuelve a caer con el dinero ya gastado', () => {
    const [partida, e] = enCrisis();
    elegir(partida, 'prestar', false);
    expect(de(partida).empresas.crisis).toBeUndefined();
    de(partida).empresas.ultima = '2008-01-01';
    pasar(partida, 24);
    expect(de(partida).empresas.lista).not.toContain(e);
  });
  it('rescatar a una privada anima a las demás a arriesgar: ganan menos', () => {
    const [partida, e] = enCrisis((x) => !x.estado);
    const otra = de(partida).empresas.lista.find((x) => x !== e && !mandaEnElla(x))!;
    const resta = (): number =>
      Object.fromEntries(
        porQueGana(
          'ESP',
          de(partida),
          otra,
          mirarEmpresas(partida, 'ESP', de(partida)),
          partida.fecha,
        ),
      ).rescates!;
    expect(resta()).toBeCloseTo(0);
    elegir(partida, 'prestar');
    expect(resta()).toBeLessThan(0);
  });
  it('puede no aparecer comprador, y no se busca dos veces', () => {
    const [partida] = enCrisis();
    expect(elegir(partida, 'comprador', false)?.tipo).toBe('empresaSinComprador');
    expect(de(partida).empresas.crisis!.buscado).toBe(true);
    expect(elegir(partida, 'comprador')).toBeNull();
    const [otra, suya] = enCrisis((x) => x.estado === 0.51);
    expect(elegir(otra, 'comprador')?.tipo).toBe('empresaConComprador');
    expect(suya.estado).toBeUndefined();
  });
});

describe('La votación', () => {
  it('lo grande se presenta y se vota en su día; lo pequeño lo decide el Gobierno', () => {
    const partida = delMundo();
    const { lista } = de(partida).empresas;
    const grande = lista.find(
      (e) => !e.estado && preverParte(partida, 'ESP', { id: e.id, parte: 1, paga: true })!.seVota,
    )!;
    const pide = { hace: 'parte', id: grande.id, parte: 1, paga: true } as const;
    expect(decidirGobierno(partida, { tipo: 'empresas', accion: { pide } }, crearAzar(3))).toBe(
      true,
    );
    expect(grande.estado).toBeUndefined();
    const tramite = empresasEnTramite(de(partida).gabinete)!;
    expect(tramite.vota).toBe(diaDeVotacion(partida.fecha, medidas.vias.empresas.dias));
    // Solo una a la vez.
    expect(decidirGobierno(partida, { tipo: 'empresas', accion: { pide } }, crearAzar(3))).toBe(
      false,
    );
    partida.fecha = tramite.vota;
    sistemaMedidas([{ ritmo: 'diario', fecha: tramite.vota } as never], partida, crearAzar(4));
    expect(empresasEnTramite(de(partida).gabinete)).toBeNull();
    const hecho = de(partida).historial!.at(-1)!;
    expect(hecho.votacion).toMatchObject({ ley: 'empresas' });
    expect(hecho.tipo).toBe(hecho.votacion!.aprobada ? 'empresaComprada' : 'empresaRechazada');
    expect(grande.estado).toBe(hecho.votacion!.aprobada ? 1 : undefined);
  });
  it('quitarla sin pagar siempre se vota, y saca menos votos', () => {
    const partida = delMundo('DEU');
    const e = de(partida).empresas.lista.find((x) => !x.estado)!;
    const pide = { hace: 'parte', id: e.id, parte: 1, paga: false } as const;
    expect(preverParte(partida, 'DEU', pide)!.seVota).toBe(true);
    const sin = preverVotoEmpresas(de(partida), pide)!;
    const con = preverVotoEmpresas(de(partida), { ...pide, paga: true })!;
    expect(sin.aFavor).toBeLessThan(con.aFavor);
  });
});

describe('Con los años', () => {
  it('los demás países compran, venden, rescatan y dejan caer', () => {
    const partida = delMundo('LUX');
    const quedan = [
      'CHN',
      'VEN',
      'FRA',
      'KEN',
      'ARG',
      'RUS',
      'LUX',
      'IND',
      'EGY',
      'BRA',
      'IDN',
      'UKR',
    ];
    partida.paises = Object.fromEntries(quedan.map((id) => [id, partida.paises[id]!]));
    pasar(partida, 120, crearAzar(12));
    const tipos = new Set(
      quedan.flatMap((id) => de(partida, id).historial ?? []).map((h) => h.tipo),
    );
    for (const tipo of ['empresaVendida', 'ordenEmpresa', 'empresaRescatada', 'empresaCierra']) {
      expect(tipos, tipo).toContain(tipo);
    }
    for (const id of quedan) {
      for (const e of de(partida, id).empresas.lista) {
        const c = cuentasDeEmpresa(de(partida, id), e, cuentasDe(de(partida, id), id));
        expect(Object.values(c).every(Number.isFinite), `${id} ${e.id}`).toBe(true);
        expect(c.vale).toBeGreaterThan(0);
      }
    }
  });
  it('se guardan con la partida', () => {
    const partida = nueva();
    comprar(partida, privada(partida));
    const { empresas } = de(partida);
    const { partida: leida } = deTexto(aTexto(archivoDe(partida, '0.55.0', new Date(0))));
    expect(de(leida).empresas).toEqual(empresas);
  });
});
