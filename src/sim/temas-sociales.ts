/**
 * Lo que importa a los grupos sociales (tarea f63-t1): cómo van hoy el empleo, los precios, la sanidad, el
 * campo, las libertades… Cada tema tiene una nota de −50 (muy mal) a 50 (muy bien) que sale de lo que pasa
 * y se decide en todo el juego; 0 es lo normal.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/temas-sociales.json.
 */
import type { PaisConDatos } from './acontecimientos';
import config from './config/temas-sociales.json';
import { crecimientoInteranual, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  cuotaIrpf,
  DEFINICIONES,
  rendimientoDe,
  tipoMedio,
  type GrupoPagador,
  type Impuesto,
  type ImpuestosPais,
} from './impuestos';
import { prestacionDe, type PoliticaLaboral } from './laboral';
import { corrupcionDe } from './obras-publicas';
import { encarecida } from './precio-luz';
import {
  gastoMinisterio,
  MINISTERIOS,
  salarioMedio,
  saldo,
  totalIngresos,
  type Ministerio,
} from './presupuesto';
import { libertadesDe } from './relaciones';

const { tope, ...T } = config;

export const TEMAS = [
  'empleo',
  'sueldos',
  'derechos',
  'despido',
  'precios',
  'impuestos',
  'impuestosEmpresas',
  'impuestosAltos',
  'sanidad',
  'educacion',
  'justicia',
  'cultura',
  'igualdad',
  'pensiones',
  'prestaciones',
  'vivienda',
  'desigualdad',
  'transporte',
  'economia',
  'corrupcion',
  'familias',
  'seguridad',
  'cuentas',
  'empresas',
  'luz',
  'publico',
  'libertades',
  'medioambiente',
  'campo',
  'territorio',
  'religion',
  'defensa',
  'acogida',
  'convivencia',
] as const;
export type Tema = (typeof TEMAS)[number];

/** Lo que había al empezar a contar: con ello se comparan las notas. */
export interface Base2010 {
  /** Lo que se pagaba en impuestos (tanto por uno de la producción) y quien más ganaba (tipo medio, %). */
  pagan: Record<Bolsillo, number>;
  tipoAlto: number;
  /** Los empleados públicos, por habitante, y lo que cobraban frente al sueldo medio. */
  publicos: number;
  sueldoPublico: number;
  /** El gasto en Defensa y en las regiones, frente a lo que produce el país (tanto por uno). */
  defensa: number;
  regiones: number;
  /** Lo que cobraba cada parado, frente a lo que dice la ley (dólares de 2010). */
  paga?: number;
  /** Lo que producía el campo (dólares de 2010). */
  produceCampo: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const media = (lista: readonly number[]): number =>
  lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : 0;

/** De qué bolsillo sale cada impuesto, según a quién afecta. */
const BOLSILLOS = ['personas', 'empresas', 'altos', 'campo', 'enfermos', 'estudiantes'] as const;
type Bolsillo = (typeof BOLSILLOS)[number];
const DE_QUIEN: Partial<Record<GrupoPagador, Bolsillo | null>> = {
  rentasAltas: 'altos',
  ahorradores: 'altos',
  pymes: 'empresas',
  empresas: 'empresas',
  grandesEmpresas: 'empresas',
  bancos: 'empresas',
  agricultores: 'campo',
  enfermos: 'enfermos',
  jubilados: 'enfermos',
  estudiantes: 'estudiantes',
  extranjeros: null,
};
/** Lo que se paga en impuestos con los tipos de hoy, por bolsillos (tanto por uno de la producción). */
function loQueSePaga(i: ImpuestosPais): Record<Bolsillo, number> {
  const total = Object.fromEntries(BOLSILLOS.map((b) => [b, 0])) as Record<Bolsillo, number>;
  for (const k of Object.keys(i.activos) as Impuesto[]) {
    if (!i.activos[k]) continue;
    const { afecta, categoria } = DEFINICIONES[k];
    const paga = tipoMedio(k, i, i.desigualdad) * rendimientoDe(i, k) * i.pesos[categoria];
    if (k === 'cotizaciones') {
      const { empresa, trabajador } = i.cotizaciones;
      const parte = empresa / Math.max(1e-9, empresa + trabajador);
      total.empresas += paga * parte;
      total.personas += paga * (1 - parte);
      continue;
    }
    for (const quien of afecta) {
      const bolsillo = quien in DE_QUIEN ? DE_QUIEN[quien] : 'personas';
      if (bolsillo) total[bolsillo] += paga / afecta.length;
    }
  }
  return total;
}
/** El tipo medio (%) que paga en el impuesto de la renta quien gana varias veces el sueldo medio. */
const tipoAlto = (i: ImpuestosPais): number => {
  const { veces } = T.impuestosAltos;
  return i.activos.irpf ? (100 * cuotaIrpf(veces, i.irpf)) / veces : 0;
};

const empleados = ({ presupuesto }: PaisConDatos): number =>
  MINISTERIOS.reduce((t, m) => t + presupuesto.empleados[m], 0);
/** Lo que se gasta en un ministerio, frente a lo que produce el país (tanto por uno). */
const gastaEn = ({ presupuesto, economia }: PaisConDatos, m: Ministerio): number =>
  gastoMinisterio(presupuesto, m) / Math.max(1, pibNominal(economia));
/** Lo que cobra de media un empleado público, frente al sueldo medio del país. */
function sueldoPublico(estado: PaisConDatos): number {
  const { presupuesto, economia } = estado;
  const personal = MINISTERIOS.reduce((t, m) => t + presupuesto.ministerios[m].personal, 0);
  const sueldo = salarioMedio(presupuesto, economia);
  return personal / Math.max(1, empleados(estado)) / Math.max(1e-9, sueldo);
}

/** Lo que cobra cada parado, frente a lo que dice la ley laboral, sin contar lo que suben los precios. */
function paga({ laboral, presupuesto, economia }: PaisConDatos): number {
  const ley = laboral ? prestacionDe(laboral.politica, laboral.base.derecho) : 0;
  return ley > 0 ? presupuesto.prestacionParado / economia.nivelPrecios / ley : 0;
}

export function baseDeLosTemas(estado: PaisConDatos): Base2010 {
  const { presupuesto, economia } = estado;
  return {
    pagan: loQueSePaga(presupuesto.impuestos),
    tipoAlto: tipoAlto(presupuesto.impuestos),
    publicos: empleados(estado) / presupuesto.activos,
    sueldoPublico: sueldoPublico(estado),
    defensa: gastaEn(estado, 'defensa'),
    regiones: gastaEn(estado, 'territorial'),
    paga: paga(estado),
    produceCampo: economia.sectores.agricultura.valor,
  };
}

const LIMPIAS = ['hidraulica', 'eolica', 'solar', 'biomasa', 'otras'] as const;
/** Lo que vale una ley laboral para quien mira esas medidas. */
const segunLaLey = (
  politica: PoliticaLaboral,
  mide: Partial<Record<keyof PoliticaLaboral, number[]>>,
): number =>
  (Object.keys(mide) as (keyof PoliticaLaboral)[]).reduce(
    (t, k) => t + suma(politica[k], mide[k]!),
    0,
  );

type Nota = (
  estado: PaisConDatos,
  base: Base2010,
  pais: string,
  fecha: string,
  pagan: Record<Bolsillo, number>,
) => number;

/** `por` × (lo que hay − lo normal). */
const suma = (valor: number, [desde, por]: readonly number[]): number => por! * (valor - desde!);
const calidad = ({ presupuesto }: PaisConDatos, m: Ministerio): number =>
  (presupuesto.servicios?.calidad[m] ?? 50) - 50;
/** Los casos de unos tipos en los últimos doce meses: los de hace más, menos. */
function hanPasado(
  { historial = [] }: PaisConDatos,
  tipos: readonly string[],
  fecha: string,
): number {
  const desde = sumarMeses(fecha, -12);
  let cuantos = 0;
  for (let i = historial.length - 1; i >= 0 && historial[i]!.fecha >= desde; i--) {
    if (tipos.includes(historial[i]!.tipo)) cuantos += 1;
  }
  return cuantos;
}

const NOTAS: Readonly<Record<Tema, Nota>> = {
  empleo: ({ economia }) => T.empleo.por * (economia.paro - T.empleo.desde),
  sueldos: ({ presupuesto, economia, laboral }) => {
    const antes = presupuesto.servicios?.sueldo;
    const real = salarioMedio(presupuesto, economia) / economia.nivelPrecios;
    const { real: por, minimo, convenios } = T.sueldos;
    return (
      (antes ? por * (real / antes - 1) : 0) +
      (laboral
        ? suma(laboral.politica.minimo, minimo) + suma(laboral.politica.convenios, convenios)
        : 0)
    );
  },
  derechos: ({ laboral }) => (laboral ? segunLaLey(laboral.politica, T.derechos) : 0),
  despido: ({ laboral }) => (laboral ? segunLaLey(laboral.politica, T.despido) : 0),
  precios: ({ economia: { inflacion } }) => {
    const { desde, por, bajan, porBajar } = T.precios;
    return por * (inflacion - desde) + (inflacion < bajan ? porBajar * (inflacion - bajan) : 0);
  },
  impuestos: (_, base, __, ___, pagan) =>
    T.impuestos.siempre + T.impuestos.por * (pagan.personas - base.pagan.personas),
  impuestosEmpresas: (_, base, __, ___, pagan) =>
    T.impuestosEmpresas.siempre + T.impuestosEmpresas.por * (pagan.empresas - base.pagan.empresas),
  impuestosAltos: ({ presupuesto: { impuestos } }, base, _, __, pagan) =>
    T.impuestosAltos.siempre +
    T.impuestosAltos.tipo * (tipoAlto(impuestos) - base.tipoAlto) +
    T.impuestosAltos.por * (pagan.altos - base.pagan.altos),
  // (Lo que se paga al usarlas también cuenta: el copago, las matrículas.)
  sanidad: (estado, base, _, __, pagan) =>
    T.sanidad.por * calidad(estado, 'sanidad') +
    T.sanidad.pago * (pagan.enfermos - base.pagan.enfermos),
  educacion: (estado, base, _, __, pagan) =>
    T.educacion.por * calidad(estado, 'educacion') +
    T.educacion.pago * (pagan.estudiantes - base.pagan.estudiantes),
  justicia: (estado) => T.justicia.por * calidad(estado, 'justicia'),
  cultura: (estado) => T.cultura.por * calidad(estado, 'cultura'),
  igualdad: (estado) =>
    T.igualdad.por * calidad(estado, 'igualdad') +
    (estado.familias ? suma(estado.familias.hoy.guarderias, T.igualdad.guarderias) : 0),
  pensiones: ({ pensiones: p }) =>
    p
      ? suma(p.politica.cuantia, T.pensiones.cuantia) +
        suma(p.politica.cobertura, T.pensiones.cobertura) +
        suma(p.politica.edad, T.pensiones.edad) +
        suma(p.politica.cuentas, T.pensiones.cuentas) +
        suma(p.animo, T.pensiones.animo)
      : 0,
  prestaciones: (estado, base) => {
    const { laboral, economia } = estado;
    if (!laboral) return 0;
    return (
      (base.paga ? T.prestaciones.pagada * (paga(estado) / base.paga - 1) : 0) +
      suma(laboral.politica.cuantia, T.prestaciones.cuantia) +
      suma(laboral.politica.duracion, T.prestaciones.duracion) +
      suma(laboral.politica.renta, T.prestaciones.renta) +
      T.prestaciones.empleo * T.empleo.por * (economia.paro - T.empleo.desde)
    );
  },
  vivienda: (estado) => {
    const { vivienda: v, presupuesto } = estado;
    if (!v) return T.vivienda.servicio * calidad(estado, 'vivienda');
    const alquiler = v.alquiler.reduce((t, n) => t + n, 0) / Math.max(1, v.alquiler.length);
    return (
      suma(alquiler, T.vivienda.alquiler) +
      T.vivienda.servicio * calidad(estado, 'vivienda') +
      (T.vivienda.sinHogar * v.sinHogar) / Math.max(1, presupuesto.activos)
    );
  },
  desigualdad: ({ presupuesto }) =>
    T.desigualdad.por * ((presupuesto.efectos?.gini ?? T.desigualdad.desde) - T.desigualdad.desde),
  transporte: (estado) => T.transporte.servicio * calidad(estado, 'transportes'),
  economia: ({ economia }) => {
    const crece = crecimientoInteranual(economia);
    return crece === null ? T.economia.sinDato : T.economia.por * (crece - T.economia.desde);
  },
  corrupcion: (estado, _, __, fecha) =>
    T.corrupcion.justicia * (corrupcionDe(estado) - 1) +
    T.corrupcion.escandalo * hanPasado(estado, T.corrupcion.casos, fecha),
  familias: (estado) => {
    const { familias } = estado;
    return (
      T.familias.servicio * calidad(estado, 'igualdad') +
      (familias
        ? suma(familias.politica.ayuda, T.familias.ayuda) +
          suma(familias.politica.permiso, T.familias.permiso) +
          suma(familias.hoy.guarderias, T.familias.guarderias)
        : 0)
    );
  },
  seguridad: (estado, _, __, fecha) =>
    T.seguridad.servicio * calidad(estado, 'interior') +
    T.seguridad.hecho * hanPasado(estado, T.seguridad.hechos, fecha),
  cuentas: ({ presupuesto }) => {
    const ingresos = Math.max(1, totalIngresos(presupuesto));
    return (
      suma(saldo(presupuesto) / ingresos, T.cuentas.deficit) +
      suma(presupuesto.deuda / ingresos, T.cuentas.deuda)
    );
  },
  empresas: (estado) =>
    suma(estado.economia.confianzaEmpresas, T.empresas.confianza) +
    T.empresas.servicio * calidad(estado, 'industria'),
  luz: ({ energia }) =>
    energia
      ? T.luz.precio * (encarecida(energia)[0] - 1) +
        (T.luz.falta * energia.falta) / Math.max(1, energia.demanda)
      : 0,
  publico: (estado, base, _, fecha) =>
    T.publico.empleados *
      (empleados(estado) / estado.presupuesto.activos / Math.max(1e-6, base.publicos) - 1) +
    T.publico.sueldo * (sueldoPublico(estado) / Math.max(1e-6, base.sueldoPublico) - 1) +
    T.publico.impago * hanPasado(estado, ['impagoSueldos'], fecha),
  libertades: ({ telecom }, _, pais) =>
    suma(libertadesDe(pais), T.libertades.pais) + T.libertades.control[telecom?.control ?? 'libre'],
  medioambiente: (estado) => {
    const { energia, recursos } = estado;
    const g = energia?.genera;
    const total = g ? Object.values(g).reduce((t, n) => t + n, 0) : 0;
    const limpia = g
      ? LIMPIAS.reduce((t, k) => t + ((g as Record<string, number>)[k] ?? 0), 0) /
        Math.max(1e-9, total)
      : T.medioambiente.limpia[0]!;
    return (
      T.medioambiente.servicio * calidad(estado, 'medioambiente') +
      suma(limpia, T.medioambiente.limpia) +
      (recursos ? T.medioambiente.bosque * (recursos.bosque.hay - 1) : 0)
    );
  },
  campo: (estado, base, _, __, pagan) => {
    const { agua, economia } = estado;
    return (
      T.campo.servicio * calidad(estado, 'agricultura') +
      (agua ? T.campo.agua * media(agua.falta.campo) : 0) +
      T.campo.vende * (economia.sectores.agricultura.valor / Math.max(1, base.produceCampo) - 1) +
      T.campo.impuestos * (pagan.campo - base.pagan.campo)
    );
  },
  territorio: (estado, base) =>
    (estado.territorio ? suma(estado.territorio.cohesion, T.territorio.cohesion) : 0) +
    T.territorio.dinero * (gastaEn(estado, 'territorial') / Math.max(1e-6, base.regiones) - 1),
  religion: ({ familias, educacion }) =>
    (familias
      ? T.religion.planificacion * (familias.hoy.planificacion - familias.base.planificacion)
      : 0) +
    (educacion
      ? T.religion.concertada * (educacion.hoy.concertada - educacion.base.concertada)
      : 0),
  defensa: (estado, base) =>
    T.defensa.servicio * calidad(estado, 'defensa') +
    T.defensa.gasto * (gastaEn(estado, 'defensa') / Math.max(1e-6, base.defensa) - 1),
  acogida: ({ migracion: m }) =>
    m
      ? suma(m.politica.integracion, T.acogida.integracion) +
        suma(m.politica.asilo, T.acogida.asilo) +
        (T.acogida.expulsiones * (m.politica.expulsiones - m.base.politica.expulsiones)) /
          Math.max(1, m.extranjeros)
      : 0,
  convivencia: ({ migracion: m }) => (m ? T.convivencia.por * (m.convivencia - 50) : 0),
};

/** Las notas de todos los temas, de −50 a 50, en el orden de TEMAS. */
export const notasDeLosTemas = (
  estado: PaisConDatos,
  base: Base2010,
  pais: string,
  fecha: string,
): number[] => {
  const pagan = loQueSePaga(estado.presupuesto.impuestos);
  return TEMAS.map((tema) => {
    const nota = entre(NOTAS[tema](estado, base, pais, fecha, pagan), -tope, tope);
    // (Sin «−0», que no se guarda igual.)
    return Math.round(10 * nota) / 10 + 0;
  });
};
