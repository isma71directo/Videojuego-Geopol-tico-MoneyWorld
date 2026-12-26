// @vitest-environment happy-dom
/** Los planes industriales (Fase 53): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/industria.json';
import medidas from '../src/sim/config/medidas.json';
import {
  cerrarFabricas,
  costeDeReforzar,
  decidirIndustria,
  preverPlan,
  preverVotoIndustria,
} from '../src/sim/decidir-industria';
import { sistemaRamas } from '../src/sim/decidir-ramas';
import { sumarMeses } from '../src/sim/efectos';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  candidatos,
  dondeEsta,
  empleosDelPlan,
  enMarcha,
  factoresDelPlan,
  impideIndustria,
  loQueRinde,
  loQueVuelve,
  mejorRegion,
  notaDeRegion,
  planDe,
  RAMAS_CON_PLAN,
  saleDe,
  type PidePlan,
} from '../src/sim/industria';
import { diaDeVotacion, industriaEnTramite, sistemaMedidas } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sitioDeRama, valoresDeRamas, type ConRamas } from '../src/sim/ramas';
import { TAMANOS_PLAN } from '../src/sim/regiones';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5350;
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
  return partida;
}
const de = (partida: Partida, id = partida.jugador.paisId): ConRamas =>
  partida.paises[id] as ConRamas;
/** Sin suerte ni para bien ni para mal: nada se para y los demás países no deciden nada. */
const quieto: Azar = {
  ...crearAzar(1),
  siguiente: () => 0.999,
  probabilidad: () => false,
  normal: (media = 0) => media,
};
const pasar = (partida: Partida, meses: number, azar: Azar = quieto): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaRamas([{ ritmo: 'mensual', fecha: partida.fecha } as never], partida, azar);
  }
};
const pide = (partida: Partida, cambio: Partial<PidePlan> = {}): PidePlan => {
  const { clase = 'moderniza', rama = 'automocion', tamano = 'mediano' } = cambio;
  const { region = mejorRegion(de(partida), clase, rama) } = cambio;
  return { clase, rama, region, tamano };
};
/** Un plan aprobado, con la nota que se quiera. */
function conPlan(partida: Partida, cambio: Partial<PidePlan> = {}, nota?: number) {
  const { paisId } = partida.jugador;
  const p = pide(partida, cambio);
  const prevision = preverPlan(partida, paisId, p)!;
  const hecho = decidirIndustria(partida, paisId, { plan: p }, quieto);
  const plan = planDe(de(partida), p.rama)!;
  if (nota !== undefined) plan.nota = nota;
  return { plan, prevision, hecho };
}
const valor = (partida: Partida, rama: PidePlan['rama']): number =>
  valoresDeRamas(partida.jugador.paisId, de(partida))[sitioDeRama(rama)]!;

describe('Antes de aprobar un plan', () => {
  it('no se puede en lo que llevan otros ministerios, ni crear lo que ya existe, ni modernizar lo que no hay', () => {
    const partida = nueva();
    const no = (cambio: Partial<PidePlan>) =>
      impideIndustria(de(partida), 'ESP', pide(partida, cambio), partida.fecha);
    expect(RAMAS_CON_PLAN).not.toContain('publicos');
    expect(no({ rama: 'publicos' })).toBe('sector');
    expect(no({ rama: 'mineria' })).toBe('sector');
    expect(no({ rama: 'turismo', clase: 'crea' })).toBe('grande');
    expect(no({ region: 'no-existe' })).toBe('region');
    expect(no({})).toBeNull();
    const kenia = nueva('KEN');
    expect(
      impideIndustria(de(kenia), 'KEN', pide(kenia, { rama: 'aeroespacial' }), kenia.fecha),
    ).toBe('pequeno');
  });

  it('los tamaños mayores cuestan más y llegan más lejos', () => {
    const partida = nueva();
    const [pequeno, mediano, grande] = TAMANOS_PLAN.map((tamano) =>
      preverPlan(partida, 'ESP', pide(partida, { tamano }))!,
    );
    expect(pequeno!.total).toBeLessThan(mediano!.total);
    expect(mediano!.total).toBeLessThan(grande!.total);
    expect(pequeno!.llega.bien).toBeLessThan(mediano!.llega.bien);
    expect(mediano!.llega.bien).toBeLessThan(grande!.llega.bien);
    expect([pequeno!.seVota, mediano!.seVota, grande!.seVota]).toEqual([false, false, true]);
    for (const p of [pequeno!, mediano!, grande!]) {
      expect(p.sale.bien + p.sale.regular + p.sale.mal).toBeCloseTo(1, 6);
      expect(p.pib.mal).toBeLessThan(p.pib.regular);
      expect(p.pib.regular).toBeLessThan(p.pib.bien);
      // (No sale gratis: ni saliendo bien se recupera en un año lo que cuesta.)
      expect(p.pib.bien).toBeLessThan(p.total / 2);
    }
  });

  it('sale mejor donde el país tiene lo que hace falta y en una región bien situada', () => {
    const [alemania, kenia] = [nueva('DEU'), nueva('KEN')];
    const nota = (p: Partida, cambio: Partial<PidePlan>) =>
      preverPlan(p, p.jugador.paisId, pide(p, cambio))!.nota;
    expect(nota(alemania, { rama: 'maquinaria' })).toBeGreaterThan(
      nota(kenia, { rama: 'maquinaria' }) + 0.2,
    );
    const estado = de(alemania);
    const zonas = Object.keys(estado.territorio!.regiones).sort(
      (a, b) => notaDeRegion(estado, b) - notaDeRegion(estado, a),
    );
    const en = (region: string) =>
      factoresDelPlan(estado, 'DEU', pide(alemania, { clase: 'crea', region }), alemania.fecha)
        .nota;
    expect(en(zonas[0]!)).toBeGreaterThan(en(zonas.at(-1)!));
    expect(mejorRegion(estado, 'crea', 'aeroespacial')).toBe(zonas[0]);
    // Modernizar sale mejor donde ya hay.
    const [[mas]] = dondeEsta(estado, 'automocion') as [[string, number]];
    const [menos] = dondeEsta(estado, 'automocion').at(-1)!;
    const moderniza = (region: string) => preverPlan(alemania, 'DEU', pide(alemania, { region }))!;
    expect(moderniza(mas).nota).toBeGreaterThan(moderniza(menos).nota);
  });

  it('dónde está cada sector: entre todas las regiones suman uno y no cambia de un día a otro', () => {
    const estado = de(nueva('FRA'));
    for (const rama of ['agricultura', 'automocion', 'finanzas'] as const) {
      const donde = dondeEsta(estado, rama);
      expect(donde.reduce((n, [, x]) => n + x, 0)).toBeCloseTo(1, 6);
      expect(dondeEsta(estado, rama)).toEqual(donde);
      expect(donde[0]![1]).toBeGreaterThan(donde.at(-1)![1]);
    }
    expect(dondeEsta({ territorio: undefined }, 'textil')).toEqual([]);
  });

  it('propone los que mejor saldrían y, para reconvertir, los que peor están', () => {
    const partida = nueva();
    const buenos = candidatos(de(partida), 'ESP', 'moderniza', 'mediano', partida.fecha);
    expect(buenos.length).toBeGreaterThan(8);
    expect(buenos[0]!.nota).toBeGreaterThan(buenos.at(-1)!.nota);
    const peores = candidatos(de(partida), 'ESP', 'reconvierte', 'mediano', partida.fecha);
    expect(buenos.slice(0, 3).map((x) => x.rama)).not.toContain(peores[0]!.rama);
  });

  it('las probabilidades siguen a la nota', () => {
    expect(saleDe(0.8).bien).toBeGreaterThan(0.9);
    expect(saleDe(0.2).mal).toBeGreaterThan(0.9);
    expect(loQueRinde(0.8)).toBeGreaterThan(loQueRinde(0.5));
    expect(loQueRinde(0)).toBeGreaterThan(0);
  });
});

describe('Un plan en marcha', () => {
  it('subvencionar un sector aumenta su empleo y cuesta lo previsto', () => {
    const [con, sin] = [nueva(), nueva()];
    const { plan, prevision, hecho } = conPlan(con, {}, 0.7);
    expect(hecho?.tipo).toBe('planIndustrial');
    pasar(con, 72);
    pasar(sin, 72);
    expect(plan.resultado).toBe('bien');
    const precios = de(con).economia.nivelPrecios;
    expect(plan.gastado).toBeGreaterThan((prevision.total / precios) * 0.85);
    expect(plan.gastado).toBeLessThan(prevision.total * Math.max(1, precios) * 1.05);
    expect(valor(con, 'automocion') / valor(sin, 'automocion')).toBeGreaterThan(1.12);
    const empleos = empleosDelPlan(de(con), 'ESP', plan);
    expect(empleos).toBeGreaterThan(prevision.empleos.regular);
    // Mientras dura, el Estado lo paga; al acabar, ya no.
    expect(de(con).ramas.gasto ?? 0).toBe(0);
  });

  it('el Estado lo paga cada mes y se ve en la región', () => {
    const partida = nueva();
    const { plan } = conPlan(partida, {}, 0.7);
    pasar(partida, 6);
    const { gasto } = de(partida).ramas;
    expect(gasto).toBeCloseTo(plan.anual, -3);
    expect(de(partida).territorio!.industria![plan.region]).toBeGreaterThan(0);
  });

  it('si sale mal, se pierde casi todo el dinero y lo conseguido se deshace', () => {
    const [bien, mal] = [nueva('KEN'), nueva('KEN')];
    const buena = conPlan(bien, { clase: 'crea', rama: 'electronica' }, 0.75).plan;
    const mala = conPlan(mal, { clase: 'crea', rama: 'electronica' }, 0.1).plan;
    pasar(bien, 72);
    pasar(mal, 72);
    expect([buena.resultado, mala.resultado]).toEqual(['bien', 'mal']);
    expect(mala.lleva).toBeLessThan(buena.lleva / 5);
    expect(mala.gastado).toBeGreaterThan(buena.gastado * 0.8);
    const al = de(mal).ramas.mejoras!.electronica!.sube!;
    pasar(mal, 60);
    expect(de(mal).ramas.mejoras!.electronica!.sube!).toBeLessThan(al * 0.7);
  });

  it('al cabo de un año se sabe si va mal, y se avisa una sola vez', () => {
    const partida = nueva();
    conPlan(partida, { clase: 'crea', rama: 'aeroespacial' }, 0.1);
    pasar(partida, 11);
    const malos = () =>
      (de(partida).historial ?? []).filter((h) => h.tipo === 'planIndustrialMal').length;
    expect(malos()).toBe(0);
    pasar(partida, 20);
    expect(malos()).toBe(1);
  });

  it('reforzarlo cuesta más y mejora lo que se puede esperar, una sola vez', () => {
    const partida = nueva();
    const { plan } = conPlan(partida, {}, 0.4);
    expect(costeDeReforzar(de(partida), plan, partida.fecha)).toBeNull();
    pasar(partida, 13);
    const { anual } = plan;
    expect(costeDeReforzar(de(partida), plan, partida.fecha)).toBeGreaterThan(0);
    expect(decidirIndustria(partida, 'ESP', { refuerza: plan.id }, quieto)?.tipo).toBe(
      'planReforzado',
    );
    expect(plan.anual).toBeGreaterThan(anual * 1.3);
    expect(plan.nota).toBeCloseTo(0.4 + config.nota.refuerzo, 5);
    expect(decidirIndustria(partida, 'ESP', { refuerza: plan.id }, quieto)).toBeNull();
  });

  it('cancelarlo deja de costar, resta popularidad y se pierde más de la mitad', () => {
    const partida = nueva();
    const { plan } = conPlan(partida, {}, 0.7);
    pasar(partida, 48);
    const antes = de(partida).ramas.mejoras!.automocion!.sube!;
    const hecho = decidirIndustria(partida, 'ESP', { cancela: plan.id }, quieto);
    expect(hecho?.tipo).toBe('planCancelado');
    expect(hecho!.popularidad).toBeLessThan(-0.5);
    expect(enMarcha(de(partida))).toEqual([]);
    expect(de(partida).ramas.mejoras!.automocion!.sube!).toBeLessThan(antes * 0.5);
    pasar(partida, 1);
    expect(de(partida).ramas.gasto ?? 0).toBe(0);
  });

  it('no hay dos planes para un sector, ni más de cuatro a la vez, ni otro nada más acabar', () => {
    const partida = nueva();
    const { plan } = conPlan(partida, { tamano: 'pequeno' }, 0.7);
    const no = (rama: PidePlan['rama']) =>
      impideIndustria(de(partida), 'ESP', pide(partida, { rama }), partida.fecha);
    expect(no('automocion')).toBe('yaHay');
    for (const rama of ['quimica', 'turismo', 'textil'] as const) conPlan(partida, { rama }, 0.7);
    expect(no('alimentacion')).toBe('maximo');
    pasar(partida, 48);
    expect(plan.resultado).toBe('bien');
    expect(no('automocion')).toBe('espera');
    expect(no('alimentacion')).toBeNull();
    pasar(partida, config.espera);
    expect(no('automocion')).toBeNull();
  });
});

describe('Cerrar un sector', () => {
  it('reconvertirlo lo hace más pequeño, y sus trabajadores pasan a otros si va bien', () => {
    const [con, sin] = [nueva(), nueva()];
    const { plan } = conPlan(con, { clase: 'reconvierte', rama: 'textil' }, 0.7);
    pasar(con, 72);
    pasar(sin, 72);
    expect(plan.lleva).toBeCloseTo(-0.2, 2);
    expect(valor(con, 'textil')).toBeLessThan(valor(sin, 'textil') * 0.85);
    expect(de(con).ramas.mejoras!.textil!.vuelve!).toBeGreaterThan(0.8);
    // Si sale mal, el país pierde lo que producían.
    expect(loQueVuelve(loQueRinde(0.1), 0.4)).toBeLessThan(0.5);
    // Y cerrar lo que tenía futuro no compensa.
    expect(loQueVuelve(loQueRinde(0.7), 0.75)).toBeLessThan(loQueVuelve(loQueRinde(0.7), 0.4));
  });

  it('si un sector se hunde y nadie hace nada, cierran fábricas y sube el paro; con un plan o una ayuda, no', () => {
    const partida = nueva();
    const estado = de(partida);
    const { paro } = estado.economia;
    const cierra = cerrarFabricas(estado, 'ESP', 'automocion', -0.2, partida.fecha)!;
    expect(cierra.region).toBe(dondeEsta(estado, 'automocion')[0]![0]);
    expect(cierra.personas).toBeGreaterThan(1000);
    expect(estado.economia.paro).toBeGreaterThan(paro);
    pasar(partida, 1);
    expect(de(partida).territorio!.industria![cierra.region]).toBeLessThan(0);
    pasar(partida, config.cierre.dura + 1);
    expect((de(partida).ramas.cierres ?? []).map((x) => x.rama)).not.toContain('automocion');
    const otra = nueva();
    conPlan(otra);
    expect(cerrarFabricas(de(otra), 'ESP', 'automocion', -0.2, otra.fecha)).toBeNull();
    expect(cerrarFabricas(de(otra), 'ESP', 'publicos', -0.2, otra.fecha)).toBeNull();
  });
});

describe('Los planes grandes se votan', () => {
  const accion = (partida: Partida) =>
    ({
      tipo: 'industria',
      accion: { plan: pide(partida, { tamano: 'grande' }) },
    }) as const;
  it('se presenta, se vota en su día y, si se aprueba, empieza', () => {
    const partida = nueva();
    const siempre: Azar = { ...quieto };
    expect(decidirGobierno(partida, accion(partida), siempre)).toBe(true);
    const tramite = industriaEnTramite(de(partida).gabinete)!;
    expect(tramite.vota).toBe(diaDeVotacion(partida.fecha, medidas.vias.industria.dias));
    expect(enMarcha(de(partida))).toEqual([]);
    // (Uno grande a la vez.)
    expect(decidirGobierno(partida, accion(partida), siempre)).toBe(false);
    partida.fecha = tramite.vota;
    sistemaMedidas([{ ritmo: 'diario', fecha: tramite.vota } as never], partida, siempre);
    const [ley] = (de(partida).historial ?? []).filter((h) => h.votacion?.ley === 'industria');
    expect(ley?.tipo).toMatch(/^planIndustrial(Rechazado)?$/);
    expect(enMarcha(de(partida))).toHaveLength(ley!.votacion!.aprobada ? 1 : 0);
  });

  it('cuanto más cuesta, menos votos; y los pequeños los aprueba el Gobierno', () => {
    const partida = nueva();
    const votos = (rama: PidePlan['rama']) =>
      preverVotoIndustria(de(partida), pide(partida, { rama, tamano: 'grande' }))!.factores.find(
        (f) => f.factor === 'coste',
      )!.valor;
    expect(votos('turismo')).toBeLessThan(votos('automocion'));
    expect(
      decidirGobierno(
        partida,
        { tipo: 'industria', accion: { plan: pide(partida, { tamano: 'pequeno' }) } },
        quieto,
      ),
    ).toBe(true);
    expect(enMarcha(de(partida))).toHaveLength(1);
  });
});

describe('Los demás países y las partidas guardadas', () => {
  it('los demás países también hacen planes, y no siempre aciertan', () => {
    const partida = delMundo('PRT');
    pasar(partida, 120, crearAzar(77));
    const hechos = Object.entries(partida.paises)
      .filter(([id]) => id !== 'PRT')
      .flatMap(([, e]) => e.historial ?? [])
      .filter((h) => h.industria);
    expect(hechos.length).toBeGreaterThan(5);
    const planes = Object.values(partida.paises).flatMap(
      (e) => (e as Partial<ConRamas>).ramas?.planes ?? [],
    );
    expect(planes.length).toBeGreaterThan(20);
    const acabados = planes.filter((p) => p.resultado).map((p) => p.resultado);
    expect(acabados).toContain('bien');
    expect(acabados).toContain('mal');
  });

  it('los planes se guardan con la partida', () => {
    const partida = nueva();
    conPlan(partida, {}, 0.6);
    pasar(partida, 14);
    const { partida: leida } = deTexto(aTexto(archivoDe(partida, '0.54.0', new Date(0))));
    expect(de(partida).ramas.planes![0]!.lleva).toBeGreaterThan(0);
    expect(de(leida).ramas.planes).toEqual(de(partida).ramas.planes);
    expect(de(leida).ramas.mejoras).toEqual(de(partida).ramas.mejoras);
  });
});
