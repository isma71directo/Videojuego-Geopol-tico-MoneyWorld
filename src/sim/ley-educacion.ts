/**
 * La ley de educación (Fase 41): cómo se vota, qué se prevé, cuándo protestan los profesores y lo que hacen los
 * países de la IA. También, las medidas que no se votan: profesores, sueldos y plazas.
 *
 * El registro de la ley y el día en que se vota están en medidas.ts. Motor puro; parámetros en
 * src/sim/config/educacion.json.
 */
import { conDatos, servicioDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/educacion.json';
import { anotarDecision } from './decisiones-ia';
import { proyectar, usuarios, type Demografia } from './demografia';
import {
  cambioDeEducacion,
  cambioDePoliticaEducativa,
  costeDeLaPolitica,
  costeDelSistema,
  mesDeEducacion,
  type CambioEducacion,
  type CambioPoliticaEducativa,
  type Educacion,
  type SistemaEducativo,
} from './educacion';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { mesDeInfraestructuras } from './infraestructuras';
import type { Agente } from './laboral';
import type { Sistema } from './motor';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { PARTIDAS, totalGastos, totalIngresos } from './presupuesto';
import { avanzarServicios } from './servicios';

const { ley: W, ia: Q } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

export type EstadoEducacion = PaisConDatos & { educacion: Educacion; demografia: Demografia };
export const conEducacion = (estado: EstadoPais | undefined | null): estado is EstadoEducacion =>
  !!estado && conDatos(estado) && !!estado.educacion && !!estado.demografia;

// ── Lo que piensan y lo que se vota ──

/** La popularidad que da o quita la ley al aprobarse. */
export function gustoEducacion(
  { modelo }: Pick<Educacion, 'modelo'>,
  { obligatoria = modelo.obligatoria, concertada = modelo.concertada }: CambioEducacion,
): number {
  const g = W.gusto;
  const anios = g.obligatoria * (obligatoria - modelo.obligatoria);
  const pasa = (x: number): number => Math.max(0, x - g.desde);
  const [min, max] = g.limites as [number, number];
  return redondo(
    entre(
      (anios < 0 ? anios * g.quitar : anios) +
        g.concertada * (pasa(concertada) - pasa(modelo.concertada)),
      min,
      max,
    ),
  );
}

/** Y la que dan o quitan las medidas que no se votan. */
export function gustoPolitica(
  { politica }: Pick<Educacion, 'politica'>,
  cambio: CambioPoliticaEducativa,
): number {
  const g = W.politica;
  const [min, max] = g.limites as [number, number];
  let total = 0;
  for (const k of ['profesores', 'sueldo', 'fp', 'plazas'] as const) {
    const puntos = g[k] * ((cambio[k] ?? politica[k]) - politica[k]);
    total += puntos < 0 ? puntos * g.quitar : puntos;
  }
  return redondo(entre(total, min, max));
}

/** Los puntos de opinión que da o quita la ley de ahora, frente a la de 2010. */
export function opinionEducacion(
  quien: Agente,
  ahora: SistemaEducativo,
  antes: SistemaEducativo,
): number {
  const p = W[quien];
  return redondo(
    entre(
      p.obligatoria * (ahora.obligatoria - antes.obligatoria) +
        p.concertada * (ahora.concertada - antes.concertada),
      -p.maximo,
      p.maximo,
    ),
  );
}

/** Lo que cuesta de más al año cuando ya funciona entera (dólares; negativo, lo que ahorra). */
export const costeDeLaLeyEducativa = (estado: EstadoEducacion, cambio: CambioEducacion): number => {
  const { modelo } = estado.educacion;
  return costeDelSistema(estado, { ...modelo, ...cambio }) - costeDelSistema(estado, modelo);
};

/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoEducacion(
  estado: EstadoPais,
  cambio: CambioEducacion,
  { campana = 0, huelga = 0 }: { campana?: number; huelga?: number } = {},
): PrevisionVoto | null {
  if (!conEducacion(estado)) return null;
  const { base, porPopularidad, porCoste, porDeficit } = W.voto;
  const gusto = gustoEducacion(estado.educacion, cambio);
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const parte = costeDeLaLeyEducativa(estado, cambio) / ingresos;
  const cuentas =
    parte > 0 ? -porCoste * parte * (1 + porDeficit * deficit) : -porCoste * parte * deficit;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: base + porPopularidad * gusto },
      { factor: 'coste', valor: entre(cuentas, -0.35, 0.15) },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
      ...(huelga ? [{ factor: 'huelga' as const, valor: huelga }] : []),
    ],
    gusto,
  );
}

const hastaCuando = (desde: string | undefined, meses: number, fecha: string): string | null => {
  const hasta = desde ? sumarMeses(desde, meses) : null;
  return hasta && hasta > fecha ? hasta : null;
};
/** ¿Hasta cuándo no se puede cambiar otra vez la ley? Null si ya se puede. */
export const educacionDesde = (
  { educacion }: Pick<EstadoPais, 'educacion'>,
  fecha: string,
): string | null => hastaCuando(educacion?.desde, W.meses, fecha);
/** ¿Y las medidas? */
export const politicaDesde = (
  { educacion }: Pick<EstadoPais, 'educacion'>,
  fecha: string,
): string | null => hastaCuando(educacion?.politicaDesde, W.mesesPolitica, fecha);

/** La probabilidad de que los profesores convoquen una huelga por la ley o por las medidas. */
export function riesgoPorEducacion(
  { educacion, laboral }: Pick<EstadoPais, 'educacion' | 'laboral'>,
  cambio: CambioEducacion & CambioPoliticaEducativa,
): number {
  if (!educacion) return 0;
  const p = W.protesta;
  const { modelo, politica } = educacion;
  const baja = (k: 'profesores' | 'sueldo'): number =>
    Math.max(0, politica[k] - (cambio[k] ?? politica[k]));
  const molesta =
    p.concertada * Math.max(0, (cambio.concertada ?? modelo.concertada) - modelo.concertada) +
    p.obligatoria * Math.max(0, modelo.obligatoria - (cambio.obligatoria ?? modelo.obligatoria)) +
    p.profesores * baja('profesores') +
    p.sueldo * baja('sueldo') -
    p.desde;
  return Math.round(100 * entre((molesta * (laboral?.sindical ?? 50)) / 50, 0, p.maxima)) / 100;
}

/** Se vota la ley (o se aprueba por decreto, donde no se vota) y queda anotada en el historial. */
export function votarEducacion(
  partida: Partida,
  pais: string,
  pide: CambioEducacion,
  azar: Azar,
  {
    fecha = partida.fecha,
    campana = 0,
    votosDeHuelga = 0,
  }: { fecha?: string; campana?: number; votosDeHuelga?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conEducacion(estado)) return null;
  const cambio = cambioDeEducacion(estado, pide);
  if (!cambio) return null;
  const { camara, educacion } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota
    ? preverVotoEducacion(estado, cambio, { campana, huelga: votosDeHuelga })
    : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoEducacion(educacion, cambio);
  const coste = costeDeLaLeyEducativa(estado, cambio);
  const antes = { ...educacion.modelo };
  if (votos.aprobada) {
    Object.assign(educacion.modelo, cambio);
    educacion.desde = fecha;
  }
  return anotarDecision(partida, pais, votos.aprobada ? 'leyEducacion' : 'educacionRechazada', {
    fecha,
    intensidad: 2,
    popularidad: votos.aprobada ? gusto : (prevision?.siSePierde ?? 0),
    votacion: {
      escanos: camara?.escanos ?? 0,
      ...votos,
      ...(seVota ? {} : { decreto: true }),
      cambios: [],
      dinero: 0,
      ley: 'educacion',
    },
    educacion: { cambio, antes, coste },
  });
}

/** Cambia las medidas que no se votan. Devuelve lo que ha cambiado, o null si no se ha podido. */
export function decidirPoliticaEducativa(
  partida: Partida,
  pais: string,
  pide: CambioPoliticaEducativa,
  fecha = partida.fecha,
): CambioPoliticaEducativa | null {
  const estado = partida.paises[pais];
  if (!conEducacion(estado) || politicaDesde(estado, fecha)) return null;
  const cambio = cambioDePoliticaEducativa(estado, pide);
  if (!cambio) return null;
  const { educacion } = estado;
  const popularidad = gustoPolitica(educacion, cambio);
  const antes = costeDeLaPolitica(estado);
  Object.assign(educacion.politica, cambio);
  educacion.politicaDesde = fecha;
  anotarDecision(partida, pais, 'medidasEducacion', {
    fecha,
    intensidad: 1,
    popularidad,
    medidasEducacion: { cambio, coste: costeDeLaPolitica(estado) - antes },
  });
  return cambio;
}

// ── Lo que se prevé ──

export interface PrevisionEducacion {
  educacion: Educacion;
  /** De 0 a 100. */
  calidad: number;
  /** Lo que cambia la producción y el paro estructural (tantos por uno). */
  produccion: number;
  paro: number;
  coste: number;
}
/**
 * Cómo estará la educación dentro de cada uno de esos años si se cambia algo y todo lo demás sigue igual.
 * `gasto`: lo que se gasta en el Ministerio frente a ahora (veces).
 */
export function preverEducacion(
  estado: EstadoEducacion,
  {
    modelo,
    politica,
    gasto = 1,
  }: { modelo?: CambioEducacion; politica?: CambioPoliticaEducativa; gasto?: number },
  anios: readonly number[],
): PrevisionEducacion[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    educacion: estado.educacion,
    familias: estado.familias,
    acciones: estado.acciones,
    infraestructuras: estado.infraestructuras,
    territorio: estado.territorio,
  }) as unknown as EstadoEducacion;
  const { educacion, presupuesto, economia } = copia;
  Object.assign(educacion.modelo, modelo);
  Object.assign(educacion.politica, politica);
  if (gasto !== 1) {
    // (Con más o menos dinero, también cambian los puestos.)
    const { educacion: suyo } = presupuesto.ministerios;
    for (const p of PARTIDAS) suyo[p] *= gasto;
    presupuesto.empleados.educacion *= gasto;
  }
  const salida: PrevisionEducacion[] = [];
  for (let anio = 1; anio <= Math.max(...anios); anio++) {
    for (let mes = 0; mes < 12; mes++) {
      mesDeInfraestructuras(copia);
      mesDeEducacion(copia);
      if (presupuesto.servicios) avanzarServicios(presupuesto.servicios, presupuesto, economia);
    }
    copia.demografia = proyectar(copia.demografia, 1, {});
    if (presupuesto.usuarios) {
      presupuesto.usuarios.educacion = usuarios(copia.demografia, 'educacion');
    }
    if (anios.includes(anio)) {
      salida.push({
        educacion: structuredClone(educacion),
        calidad: presupuesto.servicios?.calidad.educacion ?? 50,
        produccion: educacion.puesto.produccion,
        paro: educacion.puesto.paro,
        coste: costeDelSistema(copia) + costeDeLaPolitica(copia),
      });
    }
  }
  return salida;
}

// ── Qué hace la IA ──

/** El saldo de sus cuentas, en parte de lo que produce. */
const saldoDe = ({ economia, presupuesto }: EstadoEducacion): number =>
  (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pibNominal(economia);

/** Lo que cambiaría de la ley un Gobierno de la IA hoy; null si no ve motivo. */
export function loQueHariaConLaEducacion(estado: EstadoEducacion): CambioEducacion | null {
  const { modelo: m, abandono } = estado.educacion;
  const saldo = saldoDe(estado);
  if (saldo < Q.cuentasMalas && m.concertada < Q.concertadaMaxima) {
    return { concertada: m.concertada + Q.concertada };
  }
  if (saldo > Q.cuentasSanas && abandono > Q.abandono && m.obligatoria < Q.edadMaxima) {
    return { obligatoria: m.obligatoria + 1 };
  }
  return null;
}
/** Y de las medidas. */
export function loQueHariaConLosProfesores(
  estado: EstadoEducacion,
): CambioPoliticaEducativa | null {
  const { politica: p, abandono } = estado.educacion;
  const saldo = saldoDe(estado);
  if (saldo < Q.cuentasMuyMalas && p.profesores > -0.15) {
    return { profesores: p.profesores + Q.recorte };
  }
  if (saldo > Q.cuentasSanas) {
    if (abandono > Q.abandono && p.fp < 2) return { fp: p.fp + Q.fp };
    if (p.profesores < 0.15) return { profesores: p.profesores + Q.profesores };
  }
  return null;
}

function comoIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conEducacion(estado)) return;
  // (Una mala Presidencia deja las reformas para más tarde.)
  if (azar.probabilidad(Math.max(0, 50 - servicioDe(estado, 'presidencia')) / 60)) return;
  const medidas = loQueHariaConLosProfesores(estado);
  if (medidas && azar.probabilidad(0.5)) {
    decidirPoliticaEducativa(partida, pais, medidas, fecha);
    return;
  }
  const { desde } = estado.educacion;
  if (desde && sumarMeses(desde, Q.espera) > fecha) return;
  const cambio = loQueHariaConLaEducacion(estado);
  if (cambio) votarEducacion(partida, pais, cambio, azar, { fecha });
}

/** Cada mes: los alumnos, los trabajadores y lo que se nota. */
export const sistemaEducacion: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    const enero = fecha.slice(5, 7) === '01';
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conEducacion(estado)) continue;
      const propio = id === partida.jugador.paisId;
      if (!propio && azar.probabilidad(1 / Q.cadaMeses)) comoIa(partida, id, fecha, azar);
      mesDeEducacion(estado);
      const { educacion } = estado;
      if (propio && enero) {
        const { abandono, nota } = educacion;
        (educacion.serie ??= []).push([Math.round(1000 * abandono) / 10, Math.round(nota)]);
      }
    }
  }
};
