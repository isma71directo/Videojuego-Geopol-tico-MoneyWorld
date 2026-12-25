// @vitest-environment happy-dom
/** Internet y las telecomunicaciones: la red de cada región, lo que se decide y lo que nota el país (Fase 48). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { ocurrir } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  cambioDeTelecom,
  condicionesDeDespliegue,
  condicionesDeTelecom,
  decidirTelecom,
  esperaDelDueno,
  impideDespliegue,
  ingresoDeSubasta,
  preverTelecom,
  sistemaTelecom,
  type CambioTelecom,
} from '../src/sim/decidir-telecom';
import { decidirGobierno } from '../src/sim/gobierno';
import { zonasDe } from '../src/sim/infraestructuras';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import {
  amenazaDe,
  atraeCentros,
  conexionPorRegiones,
  frenaElControl,
  hastaDonde,
  media,
  mesDeTelecom,
  mundoTelecom,
  partesDe,
  ponerTelecom,
  produccionPorOtros,
  redQueEspera,
  type ConTelecom,
} from '../src/sim/telecom';
import { cifrasDe, lineasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 4800;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & ConTelecom;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const mes = (n: number): string =>
  `${2010 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
/** Pasan unos meses solo para internet, con los demás países quietos. */
const pasar = (partida: Partida, hasta: number, desde = 0, id = partida.jugador.paisId): void => {
  const estado = de(partida, id);
  for (let k = desde + 1; k <= hasta; k++) {
    mesDeTelecom(estado, mes(k), mundoTelecom(partida.paises, mes(k)));
  }
};
const cambiar = (partida: Partida, cambio: CambioTelecom, fecha = partida.fecha) =>
  decidirTelecom(partida, partida.jugador.paisId, { cambio }, fecha);
const nunca = { ...crearAzar(1), probabilidad: () => false } as Azar;
const siempre = { ...crearAzar(1), probabilidad: () => true } as Azar;
/** La región donde menos llegan las empresas. */
const laPeor = (estado: Estado): number => {
  const hasta = hastaDonde(estado, 'fibra');
  return hasta.indexOf(Math.min(...hasta));
};

describe('internet en 2010 (tarea f48-t1)', () => {
  it('todos los países tienen red, y los ricos están mejor conectados', () => {
    const partida = nueva();
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { telecom: t } = estado;
      expect(t, id).toBeDefined();
      expect(t!.nota, id).toBeGreaterThan(0);
      expect(t!.nota, id).toBeLessThan(75);
      expect(t!.ventaja, id).toBe(0);
      expect(t!.amenaza, id).toBe(1);
      expect(t!.gasto, id).toBeUndefined();
    }
    const nota = (id: string): number => de(partida, id).telecom.nota;
    expect(nota('KOR')).toBeGreaterThan(nota('ESP'));
    expect(nota('ESP')).toBeGreaterThan(nota('IND'));
    expect(nota('IND')).toBeGreaterThan(nota('PRK'));
    expect(de(partida, 'CHN').telecom.control).toBe('censurada');
    expect(de(partida, 'PRK').telecom.control).toBe('cortada');
  });

  it('dentro de un país, las ciudades tienen más que el campo, y la media es la del país', () => {
    const partida = nueva();
    const estado = de(partida);
    const zonas = conexionPorRegiones(estado);
    expect(zonas).toHaveLength(zonasDe(estado).length);
    const madrid = zonas.find((z) => z.region === 'ESP-comunidad-de-madrid')!;
    const extremadura = zonas.find((z) => z.region === 'ESP-extremadura')!;
    expect(madrid.nota).toBeGreaterThan(extremadura.nota);
    expect(madrid.fibraHasta).toBeGreaterThan(extremadura.fibraHasta);
    const total = zonas.reduce((n, z) => n + z.parte * z.nota, 0);
    expect(total).toBeCloseTo(estado.telecom.nota, 1);
  });

  it('una partida de antes la recibe al cargarse, y lo que ya está no se toca', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).telecom);
    ponerTelecom(partida);
    expect(de(partida).telecom).toEqual(antes);
    for (const estado of Object.values(partida.paises)) delete estado.telecom;
    ponerTelecom(partida);
    expect(de(partida).telecom).toEqual(antes);
  });
});

describe('las empresas llegan donde les sale a cuenta', () => {
  it('sin hacer nada, la fibra crece en las ciudades y se queda corta en el campo', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = media(partesDe(estado), estado.telecom.fibra);
    pasar(partida, 120);
    const zonas = conexionPorRegiones(estado);
    expect(media(partesDe(estado), estado.telecom.fibra)).toBeGreaterThan(antes + 0.3);
    const peor = Math.min(...zonas.map((z) => z.fibra));
    const mejor = Math.max(...zonas.map((z) => z.fibra));
    expect(mejor - peor).toBeGreaterThan(0.1);
    expect(peor).toBeLessThan(0.9);
  });

  it('las ayudas llevan la red más lejos y se pagan; obligarlas no cuesta, pero sube el precio', () => {
    const [nada, ayuda, obliga] = [nueva(), nueva(), nueva()];
    cambiar(ayuda, { ayuda: 3 });
    cambiar(obliga, { obliga: 2 });
    for (const p of [nada, ayuda, obliga]) pasar(p, 96);
    const peor = (p: Partida): number => Math.min(...de(p).telecom.fibra);
    expect(peor(ayuda)).toBeGreaterThan(peor(nada) + 0.03);
    expect(peor(obliga)).toBeGreaterThan(peor(nada) + 0.03);
    expect(de(ayuda).presupuesto.transversales.telecomunicaciones).toBeGreaterThan(0);
    expect(de(obliga).presupuesto.transversales.telecomunicaciones).toBeUndefined();
    expect(de(obliga).telecom.precio).toBeGreaterThan(1.1);
    expect(de(nada).telecom.precio).toBe(1);
  });

  it('una sola empresa cobra más y llega más tarde; una pública llega a más sitios y se paga', () => {
    const [varias, una, publica] = [nueva(), nueva(), nueva()];
    cambiar(una, { dueno: 'privada' });
    cambiar(publica, { dueno: 'publica' });
    for (const p of [varias, una, publica]) pasar(p, 72);
    const fibra = (p: Partida): number => media(partesDe(de(p)), de(p).telecom.fibra);
    expect(fibra(una)).toBeLessThan(fibra(varias) - 0.05);
    expect(de(una).telecom.precio).toBeGreaterThan(1.3);
    expect(de(una).telecom.usan).toBeLessThan(de(varias).telecom.usan);
    expect(Math.min(...de(publica).telecom.fibra)).toBeGreaterThan(
      Math.min(...de(varias).telecom.fibra),
    );
    expect(de(publica).telecom.gasto).toBeGreaterThan(3e8);
  });

  it('cambiar de dueño se paga o se cobra, y no se repite hasta dos años después', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = estado.tesoreria;
    const c = condicionesDeTelecom(estado, { dueno: 'publica' }, partida.fecha);
    expect(c.coste).toBeGreaterThan(5e9);
    expect(c.confianza).toBeLessThan(0);
    const hecho = cambiar(partida, { dueno: 'publica', ayuda: 2 })!;
    expect(hecho.telecom).toEqual({ dueno: ['competencia', 'publica'] });
    expect(estado.tesoreria).toBe(antes - c.coste);
    expect(esperaDelDueno(estado.telecom, '2010-07-01')).toBe(18);
    expect(cambioDeTelecom(estado, { dueno: 'privada' }, '2010-07-01')).toBeNull();
    const vuelta = condicionesDeTelecom(estado, { dueno: 'privada' }, '2012-02-01');
    expect(vuelta.coste).toBeLessThan(0);
    expect(-vuelta.coste).toBeLessThan(2 * c.coste);
    expect(cambioDeTelecom(estado, { dueno: 'privada' }, '2012-02-01')).toEqual({
      dueno: 'privada',
    });
  });

  it('una decisión que no cambia nada o no existe no se toma', () => {
    const partida = nueva();
    expect(cambiar(partida, {})).toBeNull();
    expect(cambiar(partida, { ciber: 1, control: 'libre', dueno: 'competencia' })).toBeNull();
    expect(cambiar(partida, { ayuda: 7 as 3 })).toBeNull();
    expect(cambiar(partida, { control: 'rara' as 'libre' })).toBeNull();
    expect(
      decidirGobierno(partida, { tipo: 'telecom', accion: { cambio: { ciber: 2 } } }, crearAzar(3)),
    ).toBe(true);
    expect(de(partida).telecom.ciber).toBe(2);
  });
});

describe('las redes móviles nuevas', () => {
  it('no se montan hasta que se dan las frecuencias', () => {
    const partida = nueva();
    expect(redQueEspera(de(partida).telecom, '2010-06-01')).toBeNull();
    expect(decidirTelecom(partida, 'ESP', { subasta: 'medias' }, '2010-06-01')).toBeNull();
    const estado = de(partida);
    const antes = estado.tesoreria;
    const caras = ingresoDeSubasta(estado, 'caras');
    expect(caras).toBeGreaterThan(ingresoDeSubasta(estado, 'medias'));
    expect(ingresoDeSubasta(estado, 'medias')).toBeGreaterThan(
      ingresoDeSubasta(estado, 'cobertura'),
    );
    const hecho = decidirTelecom(partida, 'ESP', { subasta: 'caras' }, '2011-08-01')!;
    expect(hecho.tipo).toBe('redMovil');
    expect(estado.tesoreria).toBe(antes + caras);
    expect(estado.telecom.gen).toBe(4);
    // (Mientras llegan las antenas nuevas, vale la red de antes.)
    const nota = estado.telecom.nota;
    mesDeTelecom(estado, '2011-09-01', null);
    expect(estado.telecom.nota).toBeGreaterThan(nota - 1);
    expect(redQueEspera(estado.telecom, '2015-01-01')).toBeNull();
    expect(redQueEspera(estado.telecom, '2019-08-01')).toBe(5);
  });

  it('pedir cobertura ingresa poco, pero llega al campo', () => {
    const [caras, cobertura] = [nueva(), nueva()];
    decidirTelecom(caras, 'ESP', { subasta: 'caras' }, mes(19));
    decidirTelecom(cobertura, 'ESP', { subasta: 'cobertura' }, mes(19));
    pasar(caras, 60, 19);
    pasar(cobertura, 60, 19);
    const peor = (p: Partida): number => Math.min(...de(p).telecom.movil);
    expect(peor(cobertura)).toBeGreaterThan(peor(caras) + 0.1);
    expect(de(cobertura).telecom.precio).toBeLessThan(de(caras).telecom.precio);
  });

  it('si no se dan nunca, el país se queda atrás y produce menos (si se hace mal, empeora)', () => {
    const partida = nueva();
    const otra = nueva();
    // Los demás avanzan: tanto como un país rico que reparte pronto.
    for (const p of [partida, otra]) {
      for (const [id, e] of Object.entries(p.paises)) {
        if (id !== 'ESP' && e.telecom) e.telecom.nota = Math.min(92, e.telecom.nota + 45);
      }
    }
    decidirTelecom(otra, 'ESP', { subasta: 'medias' }, mes(19));
    pasar(otra, 108, 19);
    decidirTelecom(otra, 'ESP', { subasta: 'medias' }, mes(116));
    pasar(otra, 180, 116);
    pasar(partida, 180, 19);
    const [mal, bien] = [de(partida).telecom, de(otra).telecom];
    expect(mal.ventaja).toBeLessThan(-6);
    expect(mal.puesto[0]).toBeLessThan(-0.006);
    expect(bien.ventaja).toBeGreaterThan(mal.ventaja + 8);
    expect(bien.puesto[0]).toBeGreaterThan(mal.puesto[0]);
    // (Y los puntos de la educación y del ministerio van detrás.)
    const { servicios } = de(partida).presupuesto;
    expect(servicios?.internet?.educacion).toBeLessThan(0);
    expect(servicios?.internet?.telecomunicaciones).toBeLessThan(0);
  });

  it('avisa una vez cuando la red nueva ya se puede instalar', () => {
    const partida = nueva();
    sistemaTelecom([{ ritmo: 'mensual', fecha: '2011-07-01' }], partida, nunca);
    sistemaTelecom([{ ritmo: 'mensual', fecha: '2011-08-01' }], partida, nunca);
    const avisos = de(partida).historial!.filter((h) => h.tipo === 'redMovilLista');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.telecom?.red).toBe(4);
  });
});

describe('las redes del Estado por regiones', () => {
  it('llegan a donde no van las empresas, se pagan mientras se hacen y luego se alquilan', () => {
    const partida = nueva();
    const estado = de(partida);
    const k = laPeor(estado);
    const region = zonasDe(estado)[k]!;
    const c = condicionesDeDespliegue(estado, region, 'fibra', 0.95, partida.fecha);
    expect(c.solas).toBeLessThan(0.95);
    expect(c.coste).toBeGreaterThan(1e7);
    expect(c.coste).toBeLessThan(3e9);
    // (Llegar a todos es bastante más caro que llegar a ocho de cada diez.)
    const [ocho, todos] = [0.8, 1].map((meta) =>
      condicionesDeDespliegue(estado, region, 'fibra', meta, partida.fecha),
    );
    expect(todos!.coste / todos!.llega).toBeGreaterThan(1.2 * (ocho!.coste / ocho!.llega));
    const despliega = { region, que: 'fibra', meta: 0.95 } as const;
    expect(decidirTelecom(partida, 'ESP', { despliega })).not.toBeNull();
    expect(impideDespliegue(estado, region, 'fibra', 0.95)).toBe('enMarcha');
    expect(decidirTelecom(partida, 'ESP', { despliega })).toBeNull();
    expect(estado.telecom.gasto).toBeGreaterThan(0);
    pasar(partida, c.meses);
    expect(estado.telecom.fibra[k]).toBeGreaterThanOrEqual(0.95);
    expect(estado.telecom.despliegues).toBeUndefined();
    expect(estado.telecom.alquila).toBeGreaterThan(0);
    expect(estado.telecom.gasto).toBeLessThan(0);
    expect(impideDespliegue(estado, region, 'fibra', 0.95)).toBe('yaEsta');
  });

  it('como mucho tres a la vez, y se pueden cancelar', () => {
    const partida = nueva();
    const estado = de(partida);
    const zonas = zonasDe(estado);
    for (const region of zonas.slice(0, 4)) {
      decidirTelecom(partida, 'ESP', { despliega: { region, que: 'fibra', meta: 0.8 } });
    }
    expect(estado.telecom.despliegues).toHaveLength(3);
    expect(impideDespliegue(estado, zonas[3]!, 'fibra', 0.8)).toBe('muchas');
    const gasto = estado.telecom.gasto!;
    const [uno] = estado.telecom.despliegues!;
    expect(decidirTelecom(partida, 'ESP', { cancela: uno!.id })!.popularidad).toBeLessThan(0);
    expect(estado.telecom.gasto).toBeLessThan(gasto);
    expect(decidirTelecom(partida, 'ESP', { cancela: 'x9' })).toBeNull();
  });

  it('al terminar se anuncia, y en un país sin regiones también se puede', () => {
    const partida = nueva('LUX');
    const estado = de(partida);
    const [region] = zonasDe(estado);
    decidirTelecom(partida, 'LUX', {
      despliega: { region: region!, que: 'fibra', meta: 1 },
    });
    const { meses } = estado.telecom.despliegues![0]!;
    for (let k = 1; k <= meses; k++) {
      sistemaTelecom([{ ritmo: 'mensual', fecha: mes(k) }], partida, nunca);
    }
    const suyo = de(partida).historial!.find((h) => h.tipo === 'internetRegion');
    expect(suyo?.telecom?.que).toBe('fibra');
    expect(titularDe(suyo!)).toMatch(/^La fibra llega a /);
    expect(estado.telecom.fibra[0]).toBe(1);
  });
});

describe('el control de internet', () => {
  it('frena las protestas y las malas noticias, y se paga con producción, popularidad y confianza', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = estado.economia.pib;
    const c = condicionesDeTelecom(estado, { control: 'censurada' }, partida.fecha);
    expect(c.popularidad).toBeLessThan(-4);
    expect(c.confianza).toBeLessThan(-2);
    cambiar(partida, { control: 'censurada' });
    expect(frenaElControl(estado, 'protestas')).toBeLessThan(0.8);
    expect(frenaElControl(estado, 'noticias')).toBeLessThan(0.9);
    expect(amenazaDe(estado, partida.fecha)).toBeLessThan(1);
    pasar(partida, 12);
    expect(estado.economia.pib).toBeLessThan(0.996 * antes);
    // (Volver atrás devuelve solo una parte.)
    const vuelta = condicionesDeTelecom(estado, { control: 'libre' }, partida.fecha);
    expect(vuelta.popularidad).toBeGreaterThan(0);
    expect(vuelta.popularidad).toBeLessThan(-c.popularidad);
  });

  it('cortarlo hunde la producción y cansa cada mes', () => {
    const partida = nueva();
    const estado = de(partida);
    cambiar(partida, { control: 'cortada' });
    expect(produccionPorOtros(estado)[0]).toBeCloseTo(-0.035, 5);
    const antes = estado.popularidad;
    sistemaTelecom([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, nunca);
    expect(estado.popularidad).toBeLessThan(antes);
  });

  it('donde hay elecciones, la justicia lo anula; donde no, sigue', () => {
    const partida = nueva();
    cambiar(partida, { control: 'cortada' });
    sistemaTelecom([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, siempre);
    expect(de(partida).telecom.control).toBe('vigilada');
    expect(de(partida).historial!.some((h) => h.tipo === 'tribunalInternet')).toBe(true);
    const china = nueva('CHN');
    cambiar(china, { control: 'cortada' });
    sistemaTelecom([{ ritmo: 'mensual', fecha: '2010-02-01' }], china, siempre);
    expect(de(china).telecom.control).toBe('cortada');
  });

  it('abrirlo donde estaba censurado también da algo: producción y centros de datos', () => {
    const partida = nueva('CHN');
    const estado = de(partida);
    const antes = atraeCentros(estado);
    cambiar(partida, { control: 'libre' });
    expect(produccionPorOtros(estado)[0]).toBeGreaterThan(0);
    expect(atraeCentros(estado)).toBeGreaterThan(2 * antes);
    expect(frenaElControl(estado, 'protestas')).toBeGreaterThan(1);
  });
});

describe('la ciberseguridad y los ciberataques', () => {
  it('con el mismo gasto el riesgo crece cada año; gastar más lo baja, poco a poco', () => {
    const [igual, mas] = [nueva(), nueva()];
    cambiar(mas, { ciber: 3 });
    expect(amenazaDe(de(mas), mas.fecha)).toBe(1);
    pasar(igual, 60);
    pasar(mas, 60);
    expect(de(igual).telecom.amenaza).toBeGreaterThan(1.6);
    expect(de(mas).telecom.amenaza).toBeLessThan(0.6 * de(igual).telecom.amenaza);
    expect(de(mas).telecom.gasto).toBeGreaterThan(0);
    // (Y recortarla ahorra, pero trae más ataques.)
    const menos = nueva();
    cambiar(menos, { ciber: 0 });
    pasar(menos, 60);
    expect(de(menos).telecom.gasto).toBeLessThan(0);
    expect(de(menos).telecom.amenaza).toBeGreaterThan(1.8 * de(igual).telecom.amenaza);
  });

  const atacar = (partida: Partida, id = partida.jugador.paisId) =>
    ocurrir(partida, {
      pais: id,
      tipo: 'ciberataque',
      fecha: '2012-03-10',
      intensidad: 4,
      lugar: 0.3,
    } as Parameters<typeof ocurrir>[1]);

  it('un ataque fuerte bloquea un servicio y pide un rescate: se paga o se recuperan los datos', () => {
    const partida = nueva();
    const hecho = atacar(partida)!;
    const estado = de(partida);
    const { ataque } = estado.telecom;
    expect(ataque).toBeDefined();
    expect(hecho.telecom?.rescate).toBe(ataque!.rescate);
    expect(ataque!.rescate).toBeGreaterThan(1e6);
    // Recuperarlos: semanas con el servicio mal, sin animar a nadie más.
    const calidad = structuredClone(estado.presupuesto.servicios?.internet ?? {});
    const responde = decidirTelecom(partida, 'ESP', { ataque: 'recuperar' }, '2012-03-12')!;
    expect(responde.telecom?.responde).toBe('recuperar');
    expect(estado.telecom.ataque).toBeUndefined();
    expect(estado.telecom.caido?.puntos).toBeLessThan(0);
    mesDeTelecom(estado, '2012-04-01', null);
    const ministerio = estado.telecom.caido!.ministerio;
    expect(estado.presupuesto.servicios!.internet![ministerio]).toBeLessThan(
      calidad[ministerio] ?? 0,
    );
    expect(estado.telecom.pago).toBeUndefined();
    expect(decidirTelecom(partida, 'ESP', { ataque: 'pagar' })).toBeNull();
    for (let k = 28; k < 36; k++) mesDeTelecom(estado, mes(k), null);
    expect(estado.telecom.caido).toBeUndefined();
  });

  it('pagar lo resuelve casi siempre, pero durante dos años hay más ataques', () => {
    const partida = nueva();
    atacar(partida);
    const estado = de(partida);
    estado.telecom.ataque!.rescate = 7000900;
    const antes = amenazaDe(estado, '2012-03-12');
    const dinero = estado.tesoreria;
    const hecho = decidirTelecom(partida, 'ESP', { ataque: 'pagar' }, '2012-03-12')!;
    expect(hecho.telecom?.falla).toBeUndefined();
    expect(estado.tesoreria).toBe(dinero - 7000900);
    expect(estado.telecom.caido).toBeUndefined();
    expect(estado.telecom.amenaza).toBeGreaterThan(1.5 * antes);
    pasar(partida, 52, 26);
    expect(estado.telecom.pago).toBeUndefined();
    // (Una de cada cinco veces no los devuelven.)
    const otra = nueva();
    atacar(otra);
    de(otra).telecom.ataque!.rescate = 7000100;
    const mal = decidirTelecom(otra, 'ESP', { ataque: 'pagar' }, '2012-03-12')!;
    expect(mal.telecom?.falla).toBe(true);
    expect(de(otra).telecom.caido).toBeDefined();
    expect(mal.popularidad!).toBeLessThan(hecho.popularidad!);
  });

  it('sin respuesta, a los doce días se recuperan los datos; los demás países lo deciden solos', () => {
    const partida = nueva();
    atacar(partida);
    sistemaTelecom([{ ritmo: 'diario', fecha: '2012-03-22' }], partida, nunca);
    expect(de(partida).telecom.ataque).toBeDefined();
    sistemaTelecom([{ ritmo: 'diario', fecha: '2012-03-23' }], partida, nunca);
    expect(de(partida).telecom.ataque).toBeUndefined();
    expect(de(partida).telecom.caido).toBeDefined();
    atacar(partida, 'FRA');
    expect(de(partida, 'FRA').telecom.ataque).toBeUndefined();
    expect(de(partida, 'FRA').telecom.caido).toBeDefined();
  });
});

describe('los centros de datos', () => {
  it('van donde hay electricidad barata, buena conexión, libertad o ayudas, y gastan luz', () => {
    const [nada, ayudas] = [nueva(), nueva()];
    cambiar(ayudas, { ayudaCentros: 2 });
    pasar(nada, 96);
    pasar(ayudas, 96);
    const [a, b] = [de(nada), de(ayudas)];
    expect(b.telecom.centros).toBeGreaterThan(1.25 * a.telecom.centros);
    expect(b.energia!.centros![0]).toBeGreaterThan(a.energia!.centros![0]);
    expect(produccionPorOtros(b)[1]).toBeGreaterThan(produccionPorOtros(a)[1]);
    expect(b.telecom.gasto).toBeGreaterThan(0);
    const antes = atraeCentros(a);
    a.telecom.control = 'censurada';
    expect(atraeCentros(a)).toBeLessThan(0.5 * antes);
    a.telecom.control = 'libre';
    a.energia!.coste /= 2;
    if (a.energia!.precio) a.energia!.precio.industria /= 2;
    expect(atraeCentros(a)).toBeGreaterThan(1.8 * antes);
  });
});

describe('lo que se prevé y lo que hacen los demás', () => {
  it('la previsión no cambia el país y cuenta lo que pasará', () => {
    const partida = nueva();
    const estado = de(partida);
    const foto = structuredClone(estado.telecom);
    const iguales = preverTelecom(estado, null, [2, 5, 10], partida.fecha);
    const conAyudas = preverTelecom(estado, { ayuda: 3 }, [2, 5, 10], partida.fecha);
    const deGolpe = preverTelecom(estado, { subasta: 'medias' }, [5], '2011-08-01');
    expect(estado.telecom).toEqual(foto);
    expect(iguales).toHaveLength(3);
    expect(iguales[2]!.fibra).toBeGreaterThan(iguales[0]!.fibra);
    expect(conAyudas[2]!.fibra).toBeGreaterThan(iguales[2]!.fibra);
    expect(conAyudas[1]!.gasto).toBeGreaterThan(0);
    expect(deGolpe[0]!.nota).toBeGreaterThan(iguales[1]!.nota);
    pasar(partida, 24);
    expect(media(partesDe(estado), estado.telecom.fibra)).toBeCloseTo(iguales[0]!.fibra, 2);
  });

  it('los demás países reparten frecuencias con el tiempo; el del jugador, no, si no se decide', () => {
    const partida = nueva();
    const azar = crearAzar(48);
    for (let k = 1; k <= 72; k++) {
      sistemaTelecom([{ ritmo: 'mensual', fecha: mes(k) }], partida, azar);
    }
    const ricos = Object.entries(partida.paises).filter(
      ([id, e]) => id !== 'ESP' && e.economia?.nivelRenta === 'alto' && e.telecom,
    );
    const con4 = ricos.filter(([, e]) => e.telecom!.gen >= 4);
    expect(con4.length).toBeGreaterThan(0.75 * ricos.length);
    expect(de(partida).telecom.gen).toBe(3);
    for (const [id, { telecom: t }] of Object.entries(partida.paises)) {
      if (!t) continue;
      for (const n of [t.nota, t.usan, t.precio, t.centros, t.amenaza, ...t.fibra, ...t.movil]) {
        expect(Number.isFinite(n), id).toBe(true);
        expect(n, id).toBeGreaterThanOrEqual(0);
      }
      expect(t.nota, id).toBeLessThanOrEqual(110);
    }
  });
});

describe('las noticias de internet', () => {
  it('cada decisión y cada suceso tiene su titular y sus cifras, con palabras claras', () => {
    const partida = nueva();
    const estado = de(partida);
    const region = 'ESP-extremadura';
    const ver = (hecho: Parameters<typeof titularDe>[0] | null): string => {
      expect(hecho).not.toBeNull();
      const cifras = cifrasDe(hecho!).map((c) => `${c.nombre} ${c.valor}`);
      const todo = [titularDe(hecho!), ...lineasDe(hecho!), ...cifras].join(' | ');
      expect(todo).not.toMatch(/juego\.|undefined|NaN|\{/);
      return todo;
    };
    expect(ver(cambiar(partida, { dueno: 'publica' }))).toContain('empresa pública');
    expect(ver(cambiar(partida, { control: 'censurada' }))).toContain('censura internet');
    expect(ver(cambiar(partida, { ciber: 0 }))).toContain('recorta la ciberseguridad');
    expect(ver(cambiar(partida, { ayudaCentros: 1 }))).toContain('centros de datos');
    const despliega = { region, que: 'fibra', meta: 0.95 } as const;
    expect(ver(decidirTelecom(partida, 'ESP', { despliega }))).toMatch(
      /lleva la fibra a Extremadura.*95.%/,
    );
    const { id } = estado.telecom.despliegues![0]!;
    expect(ver(decidirTelecom(partida, 'ESP', { cancela: id }))).toContain('cancela la fibra');
    estado.telecom.dueno = 'competencia';
    expect(ver(decidirTelecom(partida, 'ESP', { subasta: 'medias' }, '2011-08-01'))).toMatch(
      /reparte las frecuencias 4G.*Ingresos del Estado/,
    );
    const ataque = ocurrir(partida, {
      pais: 'ESP',
      tipo: 'ciberataque',
      fecha: '2012-03-10',
      intensidad: 4,
      lugar: 0.3,
    } as Parameters<typeof ocurrir>[1]);
    expect(ver(ataque)).toContain('Rescate que piden');
    expect(ver(decidirTelecom(partida, 'ESP', { ataque: 'recuperar' }))).toContain(
      'recupera sus datos sin pagar',
    );
  });
});
