import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoGobiernos } from '../src/datos/gobiernos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { sistemaAcontecimientos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { sistemaDecisiones } from '../src/sim/decisiones-ia';
import { sistemaMercado } from '../src/sim/deuda';
import { sistemaEconomia } from '../src/sim/economia';
import { sistemaHacienda } from '../src/sim/hacienda';
import { DEFINICIONES, IMPUESTOS, valorDelImpuesto, type Impuesto } from '../src/sim/impuestos';
import { crearMotor } from '../src/sim/motor';
import {
  cambiosValidos,
  completarCamaras,
  contarVotos,
  escanosDe,
  faltanCamaras,
  olvidar,
  preverVotacion,
  votarImpuestos,
  votoDe,
  type CambioImpuesto,
} from '../src/sim/parlamento';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sistemaPresupuesto } from '../src/sim/presupuesto';
import { sistemaServicios } from '../src/sim/servicios';

const leer = (ruta: string) =>
  JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8')) as never;
const { paises } = leer('../public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = (leer('../public/data/gobiernos-2010.json') as ConjuntoGobiernos).paises;

/** Una partida de verdad, y copias para cada prueba (crearla cuesta). */
const deEspana = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 24 },
  paises,
  gobiernos,
);
const nueva = (pais = 'ESP'): Partida => {
  const copia = structuredClone(deEspana);
  copia.jugador.paisId = pais;
  return copia;
};
const espana = (partida: Partida) => partida.paises[partida.jugador.paisId]!;

/** Subir el IVA `puntos` puntos. */
const subirIva = (partida: Partida, puntos: number): CambioImpuesto => {
  const { iva } = espana(partida).presupuesto!.impuestos;
  return { tipo: 'impuesto', impuesto: 'iva', valor: { ...iva, general: iva.general + puntos } };
};
const sube = (partida: Partida, k: Impuesto, por: number): CambioImpuesto => ({
  tipo: 'impuesto',
  impuesto: k,
  valor: (valorDelImpuesto(espana(partida).presupuesto!.impuestos, k) as number) * por,
});
/** Un azar en el que el ambiente del día es `n` y los que dudan van de uno en uno. */
const suerte = (n: number): Azar => {
  let i = -1;
  return { ...crearAzar(1), siguiente: () => (i++ < 0 ? n : (i * 0.0667) % 1) };
};

describe('la cámara de cada país', () => {
  it('España tiene 350 diputados; los que no se saben, según su población', () => {
    expect(espana(nueva()).camara).toEqual({
      escanos: 350,
      mayoria: -0.01,
      vota: true,
      cansancio: 0,
    });
    expect(escanosDe('XXX', 1_000_000)).toBe(100);
    expect(escanosDe('XXX', 10)).toBe(21);
  });

  it('en los regímenes cerrados no se vota: se gobierna por decreto', () => {
    const { paises: estados } = deEspana;
    for (const id of ['CHN', 'SAU', 'CUB', 'PRK'])
      expect(estados[id]!.camara!.vota, id).toBe(false);
    for (const id of ['FRA', 'USA', 'IND', 'BRA']) expect(estados[id]!.camara!.vota, id).toBe(true);
  });

  it('una partida anterior recibe sus cámaras al cargar', () => {
    const partida = nueva();
    for (const estado of Object.values(partida.paises)) delete estado.camara;
    expect(faltanCamaras(partida)).toBe(true);
    completarCamaras(partida, gobiernos);
    expect(faltanCamaras(partida)).toBe(false);
    expect(partida.paises.ESP!.camara).toEqual(deEspana.paises.ESP!.camara);
    expect(partida.paises.CHN!.camara!.vota).toBe(false);
  });
});

describe('lo que se sabe antes de votar', () => {
  it('cuentan la popularidad, cuánto sube y a quién afecta', () => {
    const partida = nueva();
    const con = (popularidad: number, ...cambios: CambioImpuesto[]) =>
      preverVotacion({ ...espana(partida), popularidad }, cambios)!;
    // Con más popularidad, más votos.
    expect(con(60, subirIva(partida, 2)).aFavor).toBeGreaterThan(
      con(20, subirIva(partida, 2)).aFavor,
    );
    // Subir más, menos votos.
    expect(con(45, subirIva(partida, 6)).aFavor).toBeLessThan(con(45, subirIva(partida, 1)).aFavor);
    // Lo que pagan los bancos molesta menos que lo que pagan todos.
    expect(votoDe('banca')).toBeLessThan(votoDe('iva'));
    // La suma de los tres grupos es la cámara.
    const p = con(45, subirIva(partida, 2));
    expect(p.aFavor + p.enContra + p.dudan).toBe(350);
    expect(p.factores.map((f) => f.factor)).toEqual(
      expect.arrayContaining(['base', 'subidas', 'cuentas']),
    );
  });

  it('una tasa pequeña sale con la popularidad de 2010; una subida enorme, no', () => {
    const partida = nueva();
    expect(
      preverVotacion(espana(partida), [sube(partida, 'museos', 1.3)])!.probabilidad,
    ).toBeGreaterThan(0.9);
    expect(preverVotacion(espana(partida), [subirIva(partida, 8)])!.probabilidad).toBe(0);
  });

  it('bajar impuestos gusta, pero con mucho déficit los diputados ponen pegas', () => {
    const partida = nueva();
    const estado = espana(partida);
    const baja = subirIva(partida, -3);
    const conDeficit = preverVotacion(estado, [baja])!;
    const saneado = structuredClone(estado);
    saneado.presupuesto!.ingresos.otrosIngresos += 2e11;
    const sinDeficit = preverVotacion(saneado, [baja])!;
    expect(sinDeficit.aFavor).toBeGreaterThan(conDeficit.aFavor);
    expect(conDeficit.siSale).toBeGreaterThan(0);
    expect(conDeficit.dinero).toBeLessThan(0);
  });

  it('subir por encima de lo que más recauda no sale gratis: quien lo paga lo nota', () => {
    const partida = nueva();
    const tabaco = sube(partida, 'tabaco', 3);
    const p = preverVotacion(espana(partida), [tabaco])!;
    expect(p.factores.find((f) => f.factor === 'subidas')!.valor).toBeLessThan(-0.003);
    expect(p.siSale).toBeLessThan(0);
  });

  it('solo valen los cambios con sentido', () => {
    const { impuestos } = espana(nueva()).presupuesto!;
    const tengo = IMPUESTOS.find((k) => impuestos.activos[k])!;
    const falta = IMPUESTOS.find((k) => !impuestos.activos[k] && DEFINICIONES[k].nuevo > 0)!;
    expect(
      cambiosValidos(
        [
          { tipo: 'crearImpuesto', impuesto: tengo, valor: 5 },
          { tipo: 'quitarImpuesto', impuesto: falta },
          { tipo: 'impuesto', impuesto: 'inventado' as Impuesto, valor: 5 },
          { tipo: 'prestacion', prestacionParado: 5 },
          { tipo: 'crearImpuesto', impuesto: falta, valor: 5 },
          { tipo: 'crearImpuesto', impuesto: falta, valor: 9 },
        ],
        impuestos,
      ),
    ).toEqual([{ tipo: 'crearImpuesto', impuesto: falta, valor: 5 }]);
  });
});

describe('la votación', () => {
  it('los que dudan deciden: con los mismos diputados puede salir que sí o que no', () => {
    const justa = { aFavor: 170, enContra: 165, dudan: 15 };
    const bien = contarVotos(justa, suerte(0.9));
    const mal = contarVotos(justa, suerte(0.1));
    expect(bien.aprobada).toBe(true);
    expect(mal.aprobada).toBe(false);
    for (const { aFavor, enContra, abstenciones } of [bien, mal]) {
      expect(aFavor + enContra + abstenciones).toBe(350);
    }
    // Y la probabilidad que se enseña es la que hay.
    const azar = crearAzar(5);
    const partida = nueva();
    const p = preverVotacion(espana(partida), [subirIva(partida, 3)])!;
    const veces = Array.from({ length: 2000 }, () => contarVotos(p, azar).aprobada);
    expect(veces.filter(Boolean).length / 2000).toBeCloseTo(p.probabilidad, 1);
  });

  it('si sale que sí, el cambio queda ordenado y molesta a quien lo paga', () => {
    const partida = nueva();
    espana(partida).popularidad = 70;
    const cambio = subirIva(partida, 2);
    const hecho = votarImpuestos(partida, [cambio], crearAzar(1))!;
    expect(hecho.tipo).toBe('impuestosAprobados');
    expect(hecho.votacion!.aFavor).toBeGreaterThan(hecho.votacion!.enContra);
    expect(partida.cambiosPresupuesto).toEqual([cambio]);
    expect(espana(partida).popularidad).toBeLessThan(70);
    expect(espana(partida).camara!.cansancio).toBeGreaterThan(0);
    expect(espana(partida).historial!.at(-1)).toBe(hecho);
  });

  it('con poca popularidad y una subida grande, se pierde: no cambia nada y baja la popularidad', () => {
    const partida = nueva();
    const estado = espana(partida);
    estado.popularidad = 20;
    const antes = structuredClone(estado.presupuesto!.impuestos);
    const hecho = votarImpuestos(partida, [subirIva(partida, 6)], crearAzar(1))!;
    expect(hecho.tipo).toBe('impuestosRechazados');
    expect(partida.cambiosPresupuesto).toBeUndefined();
    expect(estado.presupuesto!.impuestos).toEqual(antes);
    expect(estado.popularidad).toBeLessThan(18);
  });

  it('repetir una votación perdida o subir a trocitos sale cada vez peor; con el tiempo se olvida', () => {
    const partida = nueva();
    const estado = espana(partida);
    const cambio = subirIva(partida, 6);
    const antes = preverVotacion(estado, [cambio])!.apoyo;
    votarImpuestos(partida, [cambio], crearAzar(1));
    estado.popularidad = deEspana.paises.ESP!.popularidad;
    const despues = preverVotacion(estado, [cambio])!.apoyo;
    expect(despues).toBeLessThan(antes - 0.015);
    for (let mes = 0; mes < 36; mes++) olvidar(estado.camara!);
    expect(preverVotacion(estado, [cambio])!.apoyo).toBeCloseTo(antes, 2);
  });

  it('por decreto siempre sale, pero la misma subida molesta más', () => {
    const cuba = nueva('CUB');
    const estado = espana(cuba);
    const cambio = sube(cuba, 'tabaco', 1.5);
    const votada = preverVotacion({ ...estado, camara: { ...estado.camara!, vota: true } }, [
      cambio,
    ])!;
    const popularidad = estado.popularidad;
    const hecho = votarImpuestos(cuba, [cambio], crearAzar(1))!;
    expect(hecho.tipo).toBe('impuestosDecreto');
    expect(hecho.votacion).toMatchObject({ decreto: true, aprobada: true });
    expect(popularidad - estado.popularidad).toBeGreaterThan(-votada.siSale);
  });

  it('el motor responde al momento con los votos', () => {
    const partida = nueva();
    const motor = crearMotor();
    motor.atender({ tipo: 'empezar', partida });
    const [mensaje] = motor.atender({ tipo: 'votarImpuestos', cambios: [subirIva(partida, 1)] });
    expect(mensaje).toMatchObject({ tipo: 'noticias', propio: { camara: { escanos: 350 } } });
    const [hecho] = (mensaje as { hechos: { votacion: { escanos: number } }[] }).hechos;
    expect(hecho!.votacion.escanos).toBe(350);
    // Sin nada que votar, no pasa nada.
    expect(motor.atender({ tipo: 'votarImpuestos', cambios: [] })).toEqual([]);
  });
});

describe('los gobiernos de la IA', () => {
  it('llevan sus subidas a votar: unas se pierden, y algunos crean impuestos nuevos', () => {
    const motor = crearMotor({
      sistemas: [
        sistemaDecisiones,
        sistemaAcontecimientos,
        sistemaEconomia,
        sistemaPresupuesto,
        sistemaMercado,
        sistemaHacienda,
        sistemaServicios,
      ],
    });
    motor.atender({ tipo: 'empezar', partida: nueva(), pausaAutomatica: false });
    motor.atender({ tipo: 'velocidad', velocidad: 64 });
    const hechos: { tipo: string; pais: string; votacion?: { cambios: CambioImpuesto[] } }[] = [];
    while (motor.partida!.fecha < '2012-01-03') {
      for (const m of motor.avanzar(400)) if (m.tipo === 'noticias') hechos.push(...m.hechos);
    }
    const perdidas = hechos.filter((h) => h.tipo === 'impuestosRechazados');
    const nuevos = hechos.filter((h) => h.tipo === 'impuestoNuevo');
    expect(perdidas.length).toBeGreaterThan(3);
    expect(nuevos.length).toBeGreaterThan(3);
    for (const { pais, votacion } of nuevos) {
      const { impuestos } = motor.partida!.paises[pais]!.presupuesto!;
      expect(impuestos.activos[votacion!.cambios[0]!.impuesto], pais).toBe(true);
    }
    // En el país del jugador no decide la IA.
    expect(hechos.some((h) => h.pais === 'ESP' && h.votacion)).toBe(false);
  });
});
