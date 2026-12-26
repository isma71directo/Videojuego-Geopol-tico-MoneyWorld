// @vitest-environment happy-dom
/** Los préstamos con un fin (tarea f32-t1): pedir, terminar las obras, lo que dan y lo que cuestan. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { avanzarEnCurso, type PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import config from '../src/sim/config/proyectos.json';
import { sistemaMercado } from '../src/sim/deuda';
import { sistemaEconomia } from '../src/sim/economia';
import { sistemaHacienda } from '../src/sim/hacienda';
import { jugarConLaDeuda, type AccionDeuda } from '../src/sim/jugar-deuda';
import { crearMotor } from '../src/sim/motor';
import type { Paso } from '../src/sim/reloj';
import { enObras, FIN, FINES, type Fin } from '../src/sim/obras';
import { crearPartida, type Partida } from '../src/sim/partida';
import { prever } from '../src/sim/prevision';
import { sistemaPresupuesto, totalIngresos } from '../src/sim/presupuesto';
import {
  condicionesPrestamo,
  cuentasDe,
  impedimentoPrestamo,
  pedirPrestamo,
  quedaPorPedir,
  sistemaProyectos,
} from '../src/sim/proyectos';
import { deudaTesoro } from '../src/ui/deuda-tesoro';
import { lineasDe, titularDe } from '../src/ui/hechos-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const azar = crearAzar(5);
/** La suerte, siempre la misma: con 9 sale bien; con −9, mal. */
const conSuerte = (n: number) => ({ ...azar, normal: () => n, probabilidad: () => false });
const BIEN = conSuerte(9);
const MAL = conSuerte(-9);

const nueva = (id = 'ESP', jugador = id): { partida: Partida; pais: PaisConDatos } => {
  const partida = crearPartida(
    { paisId: jugador, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises.paises,
  );
  const pais = partida.paises[id] as PaisConDatos;
  partida.paises = {
    [id]: pais,
    ...(jugador === id ? {} : { [jugador]: partida.paises[jugador]! }),
  };
  return { partida, pais };
};
/** Pasan los meses, sin nada más que la economía, el presupuesto y la deuda. */
function pasar(partida: Partida, meses: number, suerte = BIEN): void {
  for (let k = 0; k < meses; k++) {
    const total = Number(partida.fecha.slice(0, 4)) * 12 + Number(partida.fecha.slice(5, 7));
    partida.fecha = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
    const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as unknown as Paso[];
    for (const estado of Object.values(partida.paises)) avanzarEnCurso(estado);
    for (const sistema of [
      sistemaEconomia,
      sistemaPresupuesto,
      sistemaMercado,
      sistemaHacienda,
      sistemaProyectos,
    ])
      sistema(pasos, partida, suerte);
  }
}
const importe = (pais: PaisConDatos, parte = 0.05): number =>
  parte * totalIngresos(pais.presupuesto);

let partida: Partida;
let pais: PaisConDatos;
beforeEach(() => {
  ({ partida, pais } = nueva());
});

describe('antes de pedir', () => {
  it('cada destino tiene su interés, sus probabilidades y lo que da', () => {
    for (const fin of FINES) {
      const con = condicionesPrestamo(pais, fin, importe(pais), partida.fecha);
      const { bien, regular, mal } = con.sale;
      expect(bien + regular + mal, fin).toBeCloseTo(1, 6);
      expect(con.intereses).toBeGreaterThan(0);
      if (FIN[fin].hogares) {
        expect(con.da.regular.economia).toBe(0);
        continue;
      }
      expect(con.da.bien.economia).toBeGreaterThan(con.da.regular.economia);
      expect(con.da.regular.economia).toBeGreaterThan(con.da.mal.economia);
      // Si sale bien, se paga solo; si sale mal, no.
      expect(con.da.bien.anios, fin).toBeLessThanOrEqual(35);
      expect(con.da.mal.anios).toBeNull();
      expect(con.da.mal.queda).toBeLessThan(0);
    }
  });

  it('pedir mucho es más difícil de gestionar, y repetir lo mismo da cada vez menos', () => {
    const poco = condicionesPrestamo(pais, 'obras', importe(pais, 0.02), partida.fecha);
    const mucho = condicionesPrestamo(pais, 'obras', importe(pais, 0.1), partida.fecha);
    expect(mucho.sale.bien).toBeLessThan(poco.sale.bien);
    expect(mucho.da.bien.economia / mucho.importe).toBeLessThan(
      poco.da.bien.economia / poco.importe,
    );
    pedirPrestamo(partida, 'ESP', 'obras', importe(pais));
    const otra = condicionesPrestamo(pais, 'obras', importe(pais, 0.02), partida.fecha);
    expect(otra.da.bien.economia).toBeLessThan(poco.da.bien.economia);
  });

  it('con un mal servicio en su ministerio sale peor', () => {
    const antes = condicionesPrestamo(pais, 'obras', importe(pais), partida.fecha).sale.bien;
    pais.presupuesto.servicios!.calidad.transportes = 15;
    expect(condicionesPrestamo(pais, 'obras', importe(pais), partida.fecha).sale.bien).toBeLessThan(
      antes / 2,
    );
  });

  it('no se puede sin crédito, con el mismo destino en marcha ni con demasiados a la vez', () => {
    expect(impedimentoPrestamo(pais, 'obras')).toBeNull();
    const pedido = pedirPrestamo(partida, 'ESP', 'obras', 10 * totalIngresos(pais.presupuesto))!;
    expect(pedido.importe).toBeCloseTo(importe(pais, config.maximo), -3);
    expect(impedimentoPrestamo(pais, 'obras')).toBe('enObras');
    expect(pedirPrestamo(partida, 'ESP', 'obras', importe(pais))).toBeNull();
    pedirPrestamo(partida, 'ESP', 'energia', importe(pais, 0.1));
    expect(quedaPorPedir(pais.presupuesto)).toBeLessThan(1);
    expect(impedimentoPrestamo(pais, 'ciencia')).toBe('demasiados');
    const otro = nueva().pais;
    otro.presupuesto.tesoro.abierto = false;
    expect(impedimentoPrestamo(otro, 'obras')).toBe('cerrado');
  });
});

describe('después de pedir', () => {
  /** El mismo país, con el préstamo y sin él. */
  const comparar = (fin: Fin, meses: number, suerte = BIEN) => {
    const sin = nueva();
    pedirPrestamo(partida, 'ESP', fin, importe(pais));
    pasar(partida, meses, suerte);
    pasar(sin.partida, meses, suerte);
    return {
      economia: pais.economia.pib / sin.pais.economia.pib - 1,
      deuda: pais.presupuesto.deuda - sin.pais.presupuesto.deuda,
      popularidad: pais.popularidad - sin.pais.popularidad,
      proyecto: pais.presupuesto.proyectos![0]!,
    };
  };

  it('el dinero llega poco a poco, la deuda sube y las obras dan trabajo', () => {
    const { deuda, economia, proyecto } = comparar('obras', 12);
    expect(proyecto.gastado).toBeCloseTo((12 / FIN.obras.meses) * proyecto.importe, -3);
    // (Una parte vuelve enseguida: con más trabajo se recauda más.)
    expect(deuda).toBeGreaterThan(0.4 * proyecto.gastado);
    expect(deuda).toBeLessThan(proyecto.gastado);
    expect(economia).toBeGreaterThan(0.0005);
    expect(enObras(proyecto)).toBe(true);
  });

  it('si sale bien, la economía crece y el Estado recauda más de lo que cuesta', () => {
    const { economia, proyecto } = comparar('obras', 72);
    expect(proyecto.resultado).toBe('bien');
    expect(economia).toBeGreaterThan(0.003);
    const { recauda, cuesta } = cuentasDe(proyecto, pais.presupuesto, partida.fecha);
    expect(recauda).toBeGreaterThan(1.5 * cuesta);
    expect(proyecto.ganado).toBeGreaterThan(0);
  });

  it('si sale mal, cuesta más de lo previsto, no da nada y se pierde popularidad', () => {
    const { economia, proyecto, deuda } = comparar('obras', 72, MAL);
    expect(proyecto.resultado).toBe('mal');
    expect(economia).toBeLessThan(0.001);
    expect(proyecto.gastado).toBeCloseTo((1 + config.sobrecoste.mal) * proyecto.importe, -3);
    expect(deuda).toBeGreaterThan(proyecto.importe);
    const hecho = pais.historial!.find((h) => h.tipo === 'obraTerminada')!;
    expect(hecho.popularidad).toBeLessThan(-2);
    const { recauda, cuesta } = cuentasDe(proyecto, pais.presupuesto, partida.fecha);
    expect(recauda).toBeLessThan(cuesta);
  });

  it('el gasto corriente gusta mientras dura y no deja nada más que la deuda', () => {
    const { popularidad } = comparar('corriente', 6);
    expect(popularidad).toBeGreaterThan(1.5);
    ({ partida, pais } = nueva());
    const despues = comparar('corriente', 60);
    expect(despues.popularidad).toBeLessThan(0.1);
    expect(despues.economia).toBeLessThan(0.001);
    expect(despues.deuda).toBeGreaterThan(despues.proyecto.importe);
  });

  it('si los mercados dejan de prestar, las obras se paran y al año se abandonan', () => {
    const p = pedirPrestamo(partida, 'ESP', 'obras', importe(pais))!;
    pasar(partida, 3);
    const gastado = p.gastado;
    for (let k = 0; k < config.paradaMaxima; k++) {
      // (Sin crédito, y sin que quiebre: solo se miran las obras.)
      pais.presupuesto.tesoro.abierto = false;
      sistemaPresupuesto([{ ritmo: 'mensual', fecha: '2011-06-01' }] as never, partida, BIEN);
    }
    expect(p.gastado).toBe(gastado);
    sistemaProyectos([{ ritmo: 'mensual', fecha: '2011-06-01' }] as never, partida, BIEN);
    expect(p).toMatchObject({ abandonada: true, resultado: 'mal' });
    expect(pais.historial!.some((h) => h.tipo === 'obraAbandonada')).toBe(true);
  });

  it('la previsión de la deuda ya cuenta los préstamos pedidos', () => {
    const { economia, presupuesto, mercado, tesoreria } = pais;
    const antes = prever(
      'ESP',
      { economia, presupuesto, mercado, tesoreria },
      { fecha: '2010-01-01' },
    );
    pedirPrestamo(partida, 'ESP', 'obras', importe(pais));
    const con = prever(
      'ESP',
      { economia, presupuesto, mercado, tesoreria },
      { fecha: '2010-01-01' },
    );
    expect(con.deuda).toBeGreaterThan(antes.deuda + 0.1 * importe(pais));
  });

  it('los avisos dicen qué ha pasado y cómo ha salido', () => {
    comparar('obras', 40, MAL);
    const hecho = pais.historial!.find((h) => h.tipo === 'obraTerminada')!;
    expect(titularDe(hecho)).toBe('ESP termina las obras de carreteras, trenes y puertos');
    expect(lineasDe(hecho).join(' ')).toContain('El resultado es malo');
    // (Al jugador solo se le para la partida si sale mal.)
    expect(partida.agenda.find((s) => s.hecho?.id === hecho.id)?.importante).toBe(true);
  });
});

describe('la IA y el motor', () => {
  it('la IA pide alguno de vez en cuando, y a veces lo gasta en gustar', () => {
    const fines = new Set<Fin>();
    // (Copiar una partida cuesta mucho menos que crearla.)
    const recien = nueva('DEU', 'ESP');
    for (let semilla = 1; semilla <= 30; semilla++) {
      const { partida: otra, pais: deu } = structuredClone(recien);
      deu.postura = semilla % 2 ? 'derroche' : 'prudente';
      const suerte = { ...crearAzar(semilla), probabilidad: (p: number) => p < 0.02 || p >= 0.5 };
      sistemaProyectos([{ ritmo: 'mensual', fecha: '2010-02-01' }] as never, otra, suerte);
      for (const p of deu.presupuesto.proyectos ?? []) fines.add(p.fin);
      // En el país del jugador decide el jugador.
      expect(otra.paises.ESP!.presupuesto!.proyectos).toBeUndefined();
    }
    expect(fines.has('corriente')).toBe(true);
    expect(fines.size).toBeGreaterThan(3);
  });

  it('el motor aplica lo que decide el jugador y lo cuenta', () => {
    const motor = crearMotor({ sistemas: [] });
    motor.atender({ tipo: 'empezar', partida });
    const accion: AccionDeuda = { tipo: 'prestamo', fin: 'ciencia', importe: importe(pais) };
    const mensajes = motor.atender({ tipo: 'deuda', accion });
    expect(mensajes.map((m) => m.tipo)).toContain('gobierno');
    expect(motor.partida!.paises.ESP!.presupuesto!.proyectos).toHaveLength(1);
    // (Algo que no existe no hace nada.)
    expect(jugarConLaDeuda(partida, 'ESP', { ...accion, fin: 'nada' as Fin })).toBe(false);
    expect(jugarConLaDeuda(partida, 'ESP', { ...accion, fin: 'obras', importe: NaN })).toBe(false);
  });
});

describe('la pantalla', () => {
  const abrir = () => {
    const decisiones: AccionDeuda[] = [];
    const vista = deudaTesoro({
      fuente: () => ({ ...pais, mercado: pais.mercado, fecha: partida.fecha }),
      ordenar: () => {},
      estado: () => pais,
      jugar: (accion) => {
        decisiones.push(accion);
        jugarConLaDeuda(partida, 'ESP', accion);
        vista.actualizar();
      },
    });
    document.body.replaceChildren(vista.elemento);
    vista.elemento.querySelector<HTMLElement>('[data-parte="prestamos"]')!.click();
    return { raiz: vista.elemento, decisiones };
  };

  it('se comparan los destinos, se elige uno y se pide', () => {
    const { raiz, decisiones } = abrir();
    expect(raiz.querySelectorAll('.prestamos__fin')).toHaveLength(FINES.length);
    raiz.querySelector<HTMLElement>('[data-fin="ciencia"]')!.click();
    expect(raiz.querySelectorAll('.prestamos__tabla tbody tr')).toHaveLength(3);
    raiz.querySelector<HTMLElement>('.prestamos__pie button')!.click();
    expect(decisiones).toMatchObject([{ tipo: 'prestamo', fin: 'ciencia' }]);
    expect(raiz.querySelector('.prestamos__tarjeta')!.textContent).toContain('faltan 36 meses');
    expect(raiz.querySelector<HTMLButtonElement>('.prestamos__pie button')!.disabled).toBe(true);
    expect(raiz.textContent).not.toMatch(/juego\.|\{\w+\}|NaN|undefined/);
  });

  it('el gasto corriente dice que no deja nada', () => {
    const { raiz } = abrir();
    raiz.querySelector<HTMLElement>('[data-fin="corriente"]')!.click();
    expect(raiz.querySelector('.prestamos__tabla')).toBeNull();
    expect(raiz.querySelector('.prestamos__preparar')!.textContent).toContain('no deja nada hecho');
  });

  it('enseña lo que da y lo que ha costado cada préstamo terminado', () => {
    pedirPrestamo(partida, 'ESP', 'obras', importe(pais));
    pasar(partida, 60);
    const { raiz } = abrir();
    const tarjeta = raiz.querySelector<HTMLElement>('.prestamos__tarjeta')!;
    expect(tarjeta.dataset.resultado).toBe('bien');
    expect(tarjeta.textContent).toContain('Saldo hasta hoy');
  });
});
