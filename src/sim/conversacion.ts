/**
 * La conversación con la que empieza una reunión (tarea f34-t2): el personaje saca tres temas, los que
 * más le importan según cómo va el país, y se le contesta escuchando, con datos, con un elogio o con
 * firmeza. Cada tono tiene su probabilidad de sentar bien, según su carácter, lo que piensa y cómo van
 * de verdad las cosas. Lo que se gana o se pierde es su actitud en la mesa.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/reuniones.json.
 */
import { claseDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/reuniones.json';
import { crecimientoInteranual } from './economia';
import { sumarMeses } from './efectos';
import type { Partida } from './partida';
import { CARACTER, cargaDeImpuestos, opinionDe, type Personaje, type Tono } from './personajes';
import { gastoMinisterio, saldo, totalIngresos } from './presupuesto';

const C = config.conversacion;
export const TURNOS = C.turnos;

export type AsuntoTema =
  | 'paro'
  | 'precios'
  | 'servicios'
  | 'impuestos'
  | 'crecimiento'
  | 'cuentas'
  | 'popularidad'
  | 'escandalos'
  | 'dinero'
  | 'futuro'
  | 'relacion'
  | 'comercio'
  | 'catastrofe'
  | 'equipo'
  | 'promesaRota'
  | 'promesaCumplida';

/** Cómo va lo que saca: bien, mal o ni una cosa ni otra. */
export type EstadoTema = 'bien' | 'mal' | 'neutro';
export interface Tema {
  asunto: AsuntoTema;
  estado: EstadoTema;
  /** El dato con el que se puede contestar: cómo estaba y cómo está. */
  antes?: number;
  ahora?: number;
}

const propio = (partida: Partida): PaisConDatos =>
  partida.paises[partida.jugador.paisId] as PaisConDatos;

/** Bien si ha bajado (o subido, con `sube`) más de un margen; mal, si ha hecho lo contrario. */
function comparar(
  asunto: AsuntoTema,
  antes: number,
  ahora: number,
  margen: number,
  sube = false,
): Tema {
  const cambio = sube ? ahora - antes : antes - ahora;
  return {
    asunto,
    estado: cambio > margen ? 'bien' : cambio < -margen ? 'mal' : 'neutro',
    antes,
    ahora,
  };
}

/** De lo que puede hablar alguien hoy. */
export function temasPosibles(partida: Partida, personaje: Personaje): Tema[] {
  const estado = propio(partida);
  const { economia, presupuesto, popularidad, reuniones, historial = [] } = estado;
  const { clase, id, intereses } = personaje;
  const { en2010 } = reuniones!;
  const { servicios } = presupuesto;
  const impuestos = cargaDeImpuestos(presupuesto.impuestos);
  const hace = (meses: number): string => sumarMeses(partida.fecha, -meses);
  const calidad = (cual: 'calidad' | 'base'): number =>
    intereses.reduce((t, m) => t + (servicios?.[cual][m] ?? 0), 0) / Math.max(1, intereses.length);
  const crece = crecimientoInteranual(economia);
  const cuentas = saldo(presupuesto) / Math.max(1, totalIngresos(presupuesto));

  const paro = (): Tema => comparar('paro', en2010.paro, economia.paro, 0.005);
  const precios = (): Tema => ({
    asunto: 'precios',
    estado: economia.inflacion > 0.045 ? 'mal' : economia.inflacion < 0.02 ? 'bien' : 'neutro',
    ahora: economia.inflacion,
  });
  const suServicio = (): Tema =>
    comparar('servicios', calidad('base'), calidad('calidad'), 1.5, true);
  const crecimiento = (): Tema => ({
    asunto: 'crecimiento',
    estado: crece === null ? 'neutro' : crece > 0.02 ? 'bien' : crece < 0.005 ? 'mal' : 'neutro',
    ...(crece === null ? {} : { ahora: crece }),
  });
  const lasCuentas = (): Tema => ({
    asunto: 'cuentas',
    estado: cuentas > -0.03 ? 'bien' : cuentas < -0.12 ? 'mal' : 'neutro',
    ahora: cuentas,
  });
  const apoyo = (): Tema => ({
    asunto: 'popularidad',
    estado: popularidad >= 52 ? 'bien' : popularidad < 38 ? 'mal' : 'neutro',
    ahora: popularidad,
  });
  const escandalos = (): Tema => {
    const n = historial.filter(
      (h) => (h.tipo === 'corrupcion' || h.tipo === 'escandaloMinistro') && h.fecha >= hace(12),
    ).length;
    return { asunto: 'escandalos', estado: n === 0 ? 'bien' : 'mal', ahora: n };
  };
  const neutro = (asunto: AsuntoTema): Tema => ({ asunto, estado: 'neutro' });

  const recuerda = (tipo: string): boolean =>
    (reuniones!.recuerdos[id] ?? []).some((r) => r.tipo === tipo && r.fecha >= hace(18));
  const memoria: Tema[] = [
    ...(recuerda('promesaRota') ? [{ asunto: 'promesaRota', estado: 'mal' } as const] : []),
    ...(recuerda('promesaCumplida')
      ? [{ asunto: 'promesaCumplida', estado: 'bien' } as const]
      : []),
  ];

  switch (clase) {
    case 'sindicatos':
      return [
        ...memoria,
        paro(),
        suServicio(),
        precios(),
        comparar('impuestos', en2010.impuestos.personas, impuestos.personas, 0.004),
        neutro('futuro'),
      ];
    case 'empresarios':
      return [
        ...memoria,
        crecimiento(),
        comparar('impuestos', en2010.impuestos.empresas, impuestos.empresas, 0.002),
        lasCuentas(),
        suServicio(),
        neutro('futuro'),
      ];
    case 'oposicion':
      return [...memoria, apoyo(), lasCuentas(), paro(), escandalos(), neutro('futuro')];
    case 'prensa':
      return [...memoria, escandalos(), apoyo(), suServicio(), precios(), neutro('futuro')];
    case 'regiones': {
      const parte =
        gastoMinisterio(presupuesto, 'territorial') /
        Object.keys(presupuesto.ministerios).reduce(
          (t, m) => t + gastoMinisterio(presupuesto, m as keyof typeof presupuesto.ministerios),
          0,
        );
      return [
        ...memoria,
        comparar('dinero', en2010.regiones, parte, 0.002, true),
        suServicio(),
        paro(),
        neutro('futuro'),
      ];
    }
    case 'ministro':
      return [suServicio(), apoyo(), neutro('equipo'), lasCuentas(), neutro('futuro')];
    case 'lider': {
      const otro = partida.paises[personaje.pais] as PaisConDatos;
      const sufre = (otro.historial ?? []).some(
        (h) => claseDe(h.tipo) === 'catastrofe' && h.intensidad >= 3 && h.fecha >= hace(6),
      );
      const opinion = opinionDe(partida, personaje);
      return [
        ...memoria,
        ...(sufre ? [neutro('catastrofe')] : []),
        {
          asunto: 'relacion',
          estado: opinion >= 60 ? 'bien' : opinion < 40 ? 'mal' : 'neutro',
        },
        neutro('comercio'),
        lasCuentas(),
        neutro('futuro'),
      ];
    }
  }
}

const PESO: Record<EstadoTema, number> = { mal: 3, bien: 1.6, neutro: 1.2 };

/** Los temas de una reunión: primero, casi siempre, lo que peor va. */
export function elegirTemas(partida: Partida, personaje: Personaje, azar: Azar): Tema[] {
  return temasPosibles(partida, personaje)
    .map((tema) => ({
      tema,
      peso:
        (PESO[tema.estado] + (tema.asunto.startsWith('promesa') ? 3 : 0)) *
        (0.6 + 0.8 * azar.siguiente()),
    }))
    .sort((a, b) => b.peso - a.peso)
    .slice(0, TURNOS)
    .map(({ tema }) => tema);
}

/** Lo que se ha contestado a un tema y cómo le ha sentado. */
export interface Dicho {
  tema: Tema;
  tono: Tono;
  bien: boolean;
  puntos: number;
  /** Para que las frases no sean siempre las mismas. */
  frase: number;
}

export interface PrevisionTono {
  tono: Tono;
  /** La probabilidad de que le siente bien (0 a 1). */
  probabilidad: number;
  gana: number;
  pierde: number;
}

/** Lo que se puede esperar de cada tono ante un tema. */
export function preverTono(
  partida: Partida,
  personaje: Personaje,
  tema: Tema,
  tono: Tono,
  dichos: readonly Pick<Dicho, 'tono'>[],
): PrevisionTono {
  const d: { p: number; gana: number; pierde: number; bien?: number; mal?: number } = C.tonos[tono];
  const [minimo, maximo] = C.limites as [number, number];
  const p =
    d.p +
    CARACTER[personaje.caracter].tonos[tono] +
    C.opinion * (opinionDe(partida, personaje) - 50) +
    C.repetir * dichos.filter((x) => x.tono === tono).length +
    (tema.estado === 'neutro' ? 0 : (d[tema.estado] ?? 0));
  return {
    tono,
    probabilidad: Math.min(maximo, Math.max(minimo, p)),
    gana: d.gana,
    pierde: d.pierde,
  };
}
