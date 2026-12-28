/**
 * Lo que se decide sobre los residuos nucleares (Fase 47): hacer más sitio en las centrales y mandarlos a tratar a otro
 * país. Los almacenes se construyen como las demás obras (src/sim/obras-publicas.ts). Con los avisos, lo que hacen los
 * demás países y lo que cambia un accidente. Las cuentas están en src/sim/residuos.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/residuos.json';
import { anotarDecision, tutelado } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { conEnergia, mirarEnergia, type EstadoConEnergia } from './energia';
import { porRegiones } from './infraestructuras';
import { decidirObra } from './obras-publicas';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import {
  ALMACENES,
  conResiduos,
  contenedoresPara,
  costeDeContenedores,
  costeDeTratar,
  mesDeResiduos,
  multaPorDejarlo,
  quienLosTrata,
  sitioDeResiduos,
  type ConResiduos,
  type TipoAlmacen,
} from './residuos';

const A = config.amplia;
const F = config.fuera;
const I = config.ia;

export const ANIOS_DE_SITIO: readonly number[] = A.anios;

/** Lo que cambia; lo que no se dice, sigue igual. */
export interface CambioResiduos {
  /** Más sitio en las centrales, para estos años. */
  amplia?: number;
  /** Quién los trata; null, dejar de mandarlos. */
  fuera?: string | null;
}
export type AccionResiduos = { residuos: CambioResiduos };
export interface HechoResiduos {
  /** Las toneladas de más que cabrán, y los meses. */
  amplia?: number;
  meses?: number;
  /** El país que los trata, y si se deja de mandar. */
  fuera?: string;
  deja?: true;
  /** La parte ocupada, y los años que quedan. */
  lleno?: number;
  anios?: number;
}

type EstadoR = EstadoPais & ConResiduos;
const completo = (estado: EstadoPais | undefined): estado is EstadoR =>
  conEnergia(estado) && conResiduos(estado);

/** Lo que de verdad cambia, o null si nada. */
export function cambioDeResiduos(
  pais: string,
  estado: EstadoConEnergia,
  { residuos }: AccionResiduos,
): CambioResiduos | null {
  const hoy = estado.energia.residuos;
  if (!hoy) return null;
  const { amplia, fuera } = residuos;
  const valido: CambioResiduos = {};
  if (
    amplia !== undefined &&
    A.anios.includes(amplia) &&
    !hoy.amplia &&
    contenedoresPara(estado, amplia) > 0
  ) {
    valido.amplia = amplia;
  }
  if (fuera === null && hoy.fuera) valido.fuera = null;
  if (fuera && fuera !== hoy.fuera && quienLosTrata(pais).includes(fuera) && fuera !== '') {
    valido.fuera = fuera;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}
export interface CondicionesResiduos {
  /** Lo que se paga ahora (dólares de hoy), y lo que cambia el gasto al año. */
  coste: number;
  alAnio: number;
  popularidad: number;
  /** El sitio nuevo (toneladas) y los meses que tarda. */
  toneladas: number;
  meses: number;
}
export function condicionesDeResiduos(
  pais: string,
  estado: EstadoConEnergia,
  accion: AccionResiduos,
): CondicionesResiduos | null {
  const cambio = cambioDeResiduos(pais, estado, accion);
  if (!cambio) return null;
  const precios = estado.economia.nivelPrecios;
  const toneladas = cambio.amplia ? contenedoresPara(estado, cambio.amplia) : 0;
  const { fuera } = estado.energia.residuos!;
  const paga = (quien: string | null | undefined): number =>
    quien ? costeDeTratar(estado, pais, quien) : 0;
  const cambiaFuera = cambio.fuera !== undefined;
  return {
    coste: Math.round(
      precios *
        (costeDeContenedores(toneladas) + (cambiaFuera ? multaPorDejarlo(estado, pais) : 0)),
    ),
    alAnio: cambiaFuera ? Math.round(precios * (paga(cambio.fuera) - paga(fuera))) : 0,
    popularidad:
      (cambio.amplia ? A.popularidad : 0) +
      (cambiaFuera ? (cambio.fuera ? F.popularidad : -F.popularidad) : 0),
    toneladas,
    meses: cambio.amplia ? A.meses : 0,
  };
}
/** Decide sobre los residuos de un país; null si no se puede. */
export function decidirResiduos(
  partida: Partida,
  pais: string,
  accion: AccionResiduos,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  const cambio = cambioDeResiduos(pais, estado, accion);
  const c = condicionesDeResiduos(pais, estado, accion);
  if (!cambio || !c) return null;
  const r = estado.energia.residuos;
  const hecho: HechoResiduos = {};
  if (cambio.amplia) {
    r.amplia = { t: c.toneladas, hasta: sumarMeses(fecha, A.meses) };
    hecho.amplia = c.toneladas;
    hecho.meses = A.meses;
  }
  if (cambio.fuera === null) {
    hecho.fuera = r.fuera!;
    hecho.deja = true;
    delete r.fuera;
  } else if (cambio.fuera) {
    hecho.fuera = cambio.fuera;
    r.fuera = cambio.fuera;
  }
  estado.tesoreria -= c.coste;
  mirarEnergia(estado);
  return anotarDecision(partida, pais, 'residuos', {
    fecha,
    coste: c.coste,
    popularidad: c.popularidad,
    energia: { residuos: hecho },
  });
}

// ── Cada mes ──

/** Pasa un mes, y avisa si queda poco sitio o si ya no cabe más. */
export function mesDeResiduosDe(partida: Partida, pais: string, fecha: string): void {
  const estado = partida.paises[pais];
  if (!conEnergia(estado)) return;
  const cambia = mesDeResiduos(estado, fecha);
  if (!cambia) return;
  const esDelJugador = pais === partida.jugador.paisId;
  // (Lo de los demás solo es noticia cuando empiezan a parar.)
  if (cambia === 'casi' && !esDelJugador) return;
  const { lleno, anios } = sitioDeResiduos(estado);
  const hecho = anotarDecision(
    partida,
    pais,
    cambia === 'casi' ? 'residuosCasi' : 'residuosLlenos',
    {
      fecha,
      popularidad: cambia === 'casi' ? 0 : config.llenos.popularidad,
      energia: {
        residuos: {
          lleno: Math.round(100 * Math.min(1, lleno)) / 100,
          ...(cambia === 'casi' && anios !== null ? { anios: Math.round(10 * anios) / 10 } : {}),
        },
      },
    },
  );
  if (esDelJugador) avisar(partida, hecho, cambia === 'lleno');
}

// ── Qué hacen los demás países ──

/** Cada enero: si queda poco sitio, algunos lo arreglan; otros lo dejan para más tarde. */
export function residuosDeLaIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!completo(estado)) return;
  const { presupuesto, economia, mercado, infraestructuras: i } = estado;
  if (mercado?.quiebra || tutelado(mercado)) return;
  const enMarcha = i.obras.some((o) => (ALMACENES as readonly string[]).includes(o.tipo));
  const s = sitioDeResiduos(estado);
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const profundo = (I.profundo as Record<string, number>)[pais] ?? 0;
  if (!enMarcha && !s.profundo && saldo > -0.06 && azar.probabilidad(profundo)) {
    if (hacerAlmacen(partida, pais, estado, 'almacenProfundo', fecha)) return;
  }
  if (s.lleno < I.llenos || estado.energia.residuos.amplia || enMarcha) return;
  if (!azar.probabilidad(I.decide)) return;
  const [amplia, almacen] = I.elige as [number, number, number];
  const suerte = azar.siguiente();
  const [, normal] = A.anios as [number, number, number];
  if (suerte < amplia && decidirResiduos(partida, pais, { residuos: { amplia: normal } }, fecha)) {
    return;
  }
  if (suerte < amplia + almacen && hacerAlmacen(partida, pais, estado, 'almacenNuclear', fecha)) {
    return;
  }
  const [quien] = quienLosTrata(pais);
  if (quien && !estado.energia.residuos.fuera) {
    decidirResiduos(partida, pais, { residuos: { fuera: quien } }, fecha);
  } else hacerAlmacen(partida, pais, estado, 'almacenNuclear', fecha);
}
/** Donde vive menos gente. */
function hacerAlmacen(
  partida: Partida,
  pais: string,
  estado: EstadoR,
  que: TipoAlmacen,
  fecha: string,
): boolean {
  const [donde] = porRegiones(estado, que).sort((a, b) => a.gente - b.gente);
  if (!donde) return false;
  const accion = {
    tipo: 'construir',
    que,
    region: donde.region,
    edificios: que === 'almacenProfundo' ? 4 : 2,
    ritmo: 'normal',
  } as const;
  return !!decidirObra(partida, pais, accion, fecha);
}
