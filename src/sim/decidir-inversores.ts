/**
 * Lo que se decide sobre la inversión de otros países y las fusiones (Fase 55): qué ofrecer a una empresa de fuera que busca
 * dónde abrir, salir a buscarlas, cerrar un sector a los de fuera y autorizar, con condiciones o no, que dos empresas se unan
 * o que una de fuera compre una del país. Los demás países hacen lo mismo. Lo que atrae cada uno está en atractivo.ts; los que
 * se van, en traslados.ts. Parámetros en config/inversores.json. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/inversores.json';
import { deEmpresa, pesa, type HechoEmpresa } from './decidir-empresas';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { cambiarConfianza, pibNominal } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import {
  apuntarGastoEmpresas,
  bautizar,
  conEmpresas,
  cuentasDe,
  cuentasDeEmpresa,
  deSector,
  mandaEnElla,
  RAMAS_CON_EMPRESA,
  rentaDelPais,
  tieneEmpresas,
  type ConEmpresas,
  type Empresa,
} from './empresas';
import { mejorRegion } from './industria';
import {
  conInversores,
  esDelicado,
  mirarElAtractivo,
  OFERTAS,
  porQueSeVa,
  RESPUESTAS_OPERACION,
  type ConInversores,
  type Oferta,
  type Operacion,
  type Proyecto,
  type RespuestaOperacion,
} from './inversores';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { encajeDe, FICHAS, sitioDeRama, valoresDeRamas, type Rama } from './ramas';
import { empezarFuera, estaCerrado, losMejores, notaPara, parteDe } from './traslados';

const { proyecto: P, ofertas: O, campana: C, operacion: U, protege: X, ia: I } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);

export type AccionInversores =
  | { oferta: Oferta | 'rechazar' }
  | { campana: { rama: Rama; region: string } }
  | { protege: { rama: Rama; cierra: boolean } }
  | { operacion: RespuestaOperacion };

/** Un país con sus empresas y lo que atrae a las de fuera. */
export type ConTodo = ConInversores & ConEmpresas;
export const conTodo = (partida: Pick<Partida, 'paises'>, pais: string): ConTodo | null => {
  const estado = partida.paises[pais];
  return conInversores(estado) && conEmpresas(estado) ? (estado as ConTodo) : null;
};
/** Lo que atrae por encima (o por debajo) de un país normal: 1, con 50 puntos. */
const llama = (atractivo: number): number => Math.exp((atractivo - 50) / P.por);

// ── Una empresa de fuera que busca dónde abrir ──

/** Los puntos que da una oferta a esa empresa. */
export const puntosDeOferta = (x: Pick<Proyecto, 'importa' | 'buscada'>, oferta: Oferta): number =>
  O[oferta].puntos * (oferta === x.importa ? config.prefiere : 1) + (x.buscada ? C.puntos : 0);

export interface PrevisionOferta {
  oferta: Oferta;
  /** La probabilidad de que elija este país (0 a 1). */
  gana: number;
  /** Lo que se paga de una vez y lo que se deja de cobrar al año, durante esos años (dólares corrientes). */
  coste: number;
  alAnio: number;
  anios: number;
  popularidad: number;
}
export function preverOfertas(pais: string, estado: ConTodo): PrevisionOferta[] {
  const x = estado.inversores.proyecto;
  if (!x) return [];
  const { nivelPrecios } = estado.economia;
  return OFERTAS.map((oferta) => {
    return {
      oferta,
      gana: repartoDePaises(pais, estado, oferta)[0]![1],
      coste: O[oferta].coste * x.invierte * nivelPrecios,
      alAnio: O[oferta].alAnio * x.produce * nivelPrecios,
      anios: O[oferta].alAnio ? config.aniosTrato : 0,
      popularidad: O[oferta].gusta,
    };
  });
}
/** La probabilidad de que elija cada país con una oferta (0 a 1): primero, el que decide. */
export function repartoDePaises(
  pais: string,
  estado: ConTodo,
  oferta: Oferta,
): [pais: string, parte: number][] {
  const x = estado.inversores.proyecto;
  if (!x) return [];
  const suya = notaPara(pais, estado, x.rama, x.region) + puntosDeOferta(x, oferta);
  const todos = [[pais, suya] as const, ...x.rivales].map(([id, n]): [string, number] => [
    id,
    Math.exp(n / P.ancho),
  ]);
  const total = suma(todos.map(([, n]) => n));
  return todos.map(([id, n]) => [id, n / total]);
}
/** Los empleos que daría en ese país. */
export function empleosDelProyecto(
  pais: string,
  estado: ConTodo,
  x: Pick<Proyecto, 'rama' | 'produce'>,
): number {
  const parte = parteDe(estado, pais, x.rama, x.produce);
  const nueva = { id: '', rama: x.rama, region: '', nombre: '', forma: 0, parte, tam: 1 };
  const e: Empresa = { ...nueva, margen: 0, racha: 0, solidez: 60 };
  return cuentasDeEmpresa(estado, e, cuentasDe(estado, pais)).empleos;
}
const datosDe = (
  { rama, region, nombre, forma, de, invierte }: Proyecto,
  nivelPrecios: number,
): HechoEmpresa => ({
  rama,
  region,
  nombre,
  forma,
  de,
  invierte: Math.round(invierte * nivelPrecios),
});

/** Un sector para una empresa de fuera: donde el país encaja, y más si es de los que se mueven con facilidad. */
function sectorQueLlama(pais: string, estado: ConTodo, azar: Azar): Rama | null {
  const valores = valoresDeRamas(pais, estado);
  const total = Math.max(1, suma(valores));
  const pesos = RAMAS_CON_EMPRESA.map((rama) =>
    estaCerrado(estado, rama)
      ? 0
      : (0.01 + valores[sitioDeRama(rama)]! / total) *
        (0.15 + FICHAS[rama].seVa) *
        encajeDe(pais, estado, rama).nota ** 3,
  );
  let resto = azar.siguiente() * suma(pesos);
  return RAMAS_CON_EMPRESA.find((_, i) => (resto -= pesos[i]!) <= 0 && pesos[i]! > 0) ?? null;
}
/** Una empresa de otro país de ese sector. */
function deDonde(
  partida: Partida,
  pais: string,
  rama: Rama,
  azar: Azar,
): Pick<Proyecto, 'de' | 'nombre' | 'forma'> | null {
  const pueden = Object.entries(partida.paises).filter(
    ([id, e]) => id !== pais && conEmpresas(e) && e.empresas.lista.length > 1,
  ) as [string, ConEmpresas][];
  // (Más fácil, de un país grande y rico.)
  const pesos = pueden.map(([, e]) => e.economia.pib ** 0.8 * (rentaDelPais(e) / 1e4));
  let resto = azar.siguiente() * suma(pesos);
  const [de, otro] = pueden.find((_, i) => (resto -= pesos[i]!) <= 0) ?? [];
  if (!de || !otro) return null;
  const suya = otro.empresas.lista.find((e) => e.rama === rama && !mandaEnElla(e) && !e.de);
  if (suya) return { de, nombre: suya.nombre, forma: suya.forma };
  return { de, ...bautizar(de, `${rama}-fuera-${azar.entero(1, 99)}`, otro.empresas.lista) };
}
function llegarProyecto(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  fecha: string,
  azar: Azar,
  pide?: { rama: Rama; region: string },
): Proyecto | null {
  const rama = pide?.rama ?? sectorQueLlama(pais, estado, azar);
  const quien = rama && deDonde(partida, pais, rama, azar);
  if (!rama || !quien) return null;
  const rivales = losMejores(
    partida,
    rama,
    { cuantos: P.rivales, mirados: P.mirados, sin: [pais, quien.de] },
    azar,
  );
  if (!rivales.length) return null;
  const [min, max] = P.valor as [number, number];
  const produce = (min + (max - min) * azar.siguiente() ** 1.5) * estado.economia.pib;
  return {
    ...quien,
    rama,
    region: pide?.region ?? mejorRegion(estado, 'crea', rama),
    desde: fecha,
    hasta: sumarDias(fecha, P.dias),
    produce: Math.round(produce),
    invierte: Math.round(produce * P.inversion),
    // (Los demás países también le ofrecen algo.)
    rivales: rivales.map(([id, n]) => [id, decimas(n + azar.siguiente() * 6)]),
    importa: azar.elegir(['suelo', 'impuestos', 'dinero'] as const),
    ...(pide ? { buscada: true } : {}),
  };
}
/** La empresa decide: este país o uno de los otros. */
function elegirPais(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  fecha: string,
  azar: Azar,
): Acontecimiento | null {
  const { inversores: x, economia } = estado;
  const p = x.proyecto;
  if (!p) return null;
  const oferta = p.oferta ?? 'nada';
  const prevista = preverOfertas(pais, estado).find((o) => o.oferta === oferta)!;
  delete x.proyecto;
  (x.ultimo ??= {}).proyecto = fecha;
  const empresa: HechoEmpresa = { ...datosDe(p, economia.nivelPrecios), oferta };
  const cerrado = estaCerrado(estado, p.rama);
  const sale = !cerrado && azar.siguiente() < prevista.gana;
  if (sale) {
    const { alAnio } = O[oferta];
    const trato = alAnio
      ? {
          hasta: sumarMeses(fecha, 12 * config.aniosTrato),
          anual: Math.round(alAnio * p.produce),
        }
      : undefined;
    if (empezarFuera(pais, estado, { ...p, trato }, fecha, azar)) {
      estado.tesoreria -= prevista.coste;
      cambiarConfianza(economia, 0.4);
      return anotarDecision(partida, pais, 'proyectoGanado', {
        fecha,
        popularidad: decimas(0.5 + prevista.popularidad),
        ...(prevista.coste ? { coste: Math.round(prevista.coste) } : {}),
        empresa: { ...empresa, empleos: empleosDelProyecto(pais, estado, p) },
      });
    }
  }
  // Se va al que más le convence de los otros.
  const [a] = [...p.rivales].sort((r, s) => s[1] - r[1])[0]!;
  const otro = conTodo(partida, a);
  if (otro) {
    const produce = p.produce * entre(otro.economia.pib / economia.pib, 0.05, 1);
    empezarFuera(a, otro, { ...p, region: undefined, produce, trato: undefined }, fecha, azar);
  }
  return anotarDecision(partida, pais, 'proyectoPerdido', {
    fecha,
    popularidad: -0.1,
    empresa: { ...empresa, a, ...(otro ? { motivo: porQueSeVa(estado, otro).motivo } : {}) },
  });
}

// ── Salir a buscarlas ──

export type ImpideCampana = 'ya' | 'pronto' | 'cerrado';
export interface PrevisionCampana {
  no: ImpideCampana | null;
  desde?: string;
  coste: number;
  meses: number;
  /** La probabilidad de que venga a mirar al menos una (0 a 1), y lo que el país tiene para el sector. */
  llega: number;
  encaje: number;
}
const alMesConCampana = (pais: string, estado: ConTodo, rama: Rama): number =>
  entre(
    C.alMes *
      Math.sqrt(llama(estado.inversores.atractivo)) *
      (encajeDe(pais, estado, rama).nota / 0.55) ** 2 *
      (0.6 + FICHAS[rama].seVa),
    0.01,
    0.4,
  );
export function preverCampana(
  pais: string,
  estado: ConTodo,
  { rama }: { rama: Rama },
  fecha: string,
): PrevisionCampana {
  const { campana, ultimo } = estado.inversores;
  const pronto = ultimo?.campana ? sumarMeses(ultimo.campana, C.descanso) : '';
  const no: ImpideCampana | null = campana
    ? 'ya'
    : pronto > fecha
      ? 'pronto'
      : estaCerrado(estado, rama)
        ? 'cerrado'
        : null;
  return {
    no,
    ...(no === 'pronto' ? { desde: pronto } : {}),
    coste: C.coste * pibNominal(estado.economia),
    meses: C.meses,
    llega: 1 - (1 - alMesConCampana(pais, estado, rama)) ** C.meses,
    encaje: encajeDe(pais, estado, rama).nota,
  };
}

// ── Cerrar un sector a los de fuera ──

export interface PrevisionCierre {
  /** Desde cuándo se puede cambiar, si es pronto. */
  desde: string | null;
  popularidad: number;
  confianza: number;
  /** Los puntos que cambia el atractivo del país. */
  atractivo: number;
}
export function preverCierre(
  estado: ConTodo,
  rama: Rama,
  cierra: boolean,
  fecha: string,
): PrevisionCierre {
  const { protege, abierto } = estado.inversores;
  const ultimo = protege?.[rama] ?? abierto?.[rama];
  const desde = ultimo ? sumarMeses(ultimo, X.espera) : '';
  const delicado = esDelicado(rama);
  return {
    desde: desde > fecha ? desde : null,
    popularidad: (cierra ? 1 : -1) * X.popularidad * (delicado ? 1.5 : 0.4),
    confianza: cierra ? X.confianza * (delicado ? 0.7 : 1.3) : -0.5 * X.confianza,
    atractivo: (cierra ? -1 : 1) * config.atractivo.protege,
  };
}

// ── Fusiones y compras ──

export interface PrevisionOperacion {
  respuesta: RespuestaOperacion;
  /** Los empleos que se pierden (o se salvan) y lo que suben sus precios (tanto por uno). */
  empleos: number;
  precios: number;
  /** Lo que ganaría de más de cada dólar que vende (tanto por uno). */
  margen: number;
  popularidad: number;
  confianza: number;
  /** La probabilidad de que lo dejen si se les ponen condiciones (0 a 1). */
  renuncia: number;
}
/** Las dos empresas de una operación: la que se vende (o se une) y, si es del país, la que la compra. */
export function lasDeLaOperacion(
  estado: ConTodo,
  o: Operacion,
): { vendida: Empresa; compra?: Empresa } | null {
  const la = (id?: string): Empresa | undefined =>
    id ? estado.empresas.lista.find((e) => e.id === id) : undefined;
  if (o.clase === 'deFuera') {
    const vendida = la(o.vendida);
    return vendida && !mandaEnElla(vendida) ? { vendida } : null;
  }
  const compra = la(o.compra);
  if (!compra) return null;
  const vendida = la(o.vendida) ?? laRival(compra, o);
  return { vendida, compra };
}
/** Una rival que no está entre las grandes: la parte de su sector que se lleva quien la compra. */
const laRival = (compra: Empresa, o: Operacion): Empresa => ({
  ...compra,
  id: '',
  nombre: o.nombre ?? '',
  forma: o.forma ?? -1,
  parte: Math.min(0.45 * compra.parte, 0.6 * Math.max(0, 1 - compra.parte)),
  tam: 1,
});
export function preverOperacion(pais: string, estado: ConTodo): PrevisionOperacion[] {
  const o = estado.inversores.operacion;
  const las = o && lasDeLaOperacion(estado, o);
  if (!o || !las) return [];
  const cuentas = cuentasDe(estado, pais);
  const { empleos, ventas } = cuentasDeEmpresa(estado, las.vendida, cuentas);
  const suya = las.compra ? cuentasDeEmpresa(estado, las.compra, cuentas) : null;
  const E = U[o.clase];
  const tamano = Math.min(2, pesa(estado, ventas + (suya?.ventas ?? 0)));
  const todos = empleos + (suya?.empleos ?? 0);
  const delicada = o.clase === 'deFuera' && esDelicado(las.vendida.rama);
  const gusta = tamano * (delicada ? U.deFuera.delicados : E.popularidad);
  const precios = o.clase === 'fusion' ? -U.fusion.precios : 0;
  const pieza = (
    respuesta: RespuestaOperacion,
    resto: Omit<PrevisionOperacion, 'respuesta'>,
  ): PrevisionOperacion => ({ respuesta, ...resto });
  return [
    pieza('autorizar', {
      empleos: Math.round(E.plantilla * todos),
      precios,
      margen: E.margen,
      popularidad: gusta,
      confianza: E.confianza,
      renuncia: 0,
    }),
    pieza('condiciones', {
      empleos: 0,
      precios: 0,
      margen: E.margen * U.condiciones.margen,
      popularidad: U.condiciones.popularidad * tamano + (delicada ? 0.5 * gusta : 0),
      confianza: U.condiciones.confianza,
      renuncia: U.renuncia,
    }),
    pieza('bloquear', {
      empleos: 0,
      precios: 0,
      margen: U.bloquear.ajuste,
      popularidad: U.bloquear.popularidad * tamano * (delicada ? 1.6 : 1),
      confianza: U.bloquear.confianza,
      renuncia: 0,
    }),
  ];
}
/** Dos empresas del país se quieren unir, o una de fuera quiere comprar una del país. */
function proponerOperacion(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  clase: Operacion['clase'],
  fecha: string,
  azar: Azar,
): Operacion | null {
  const { lista, crisis } = estado.empresas;
  const pueden = lista.filter((e) => !e.estado && !e.conflicto && crisis?.id !== e.id);
  const plazo = { desde: fecha, hasta: sumarDias(fecha, U.dias) };
  if (clase === 'deFuera') {
    const suyas = pueden.filter((e) => !e.de && !estaCerrado(estado, e.rama));
    if (!suyas.length) return null;
    const vendida = azar.elegir(suyas);
    const quien = deDonde(partida, pais, vendida.rama, azar);
    return quien && { clase, vendida: vendida.id, ...quien, ...plazo };
  }
  const compran = pueden.filter((e) => e.solidez > 45 && e.parte < 0.6);
  if (!compran.length) return null;
  const compra = azar.elegir(compran);
  const otra = pueden.find((e) => e !== compra && e.rama === compra.rama);
  if (otra) {
    const [grande, menor] = otra.parte > compra.parte ? [otra, compra] : [compra, otra];
    return { clase, compra: grande.id, vendida: menor.id, ...plazo };
  }
  const nueva = bautizar(pais, `${compra.rama}-rival-${azar.entero(1, 99)}`, lista);
  return { clase, compra: compra.id, vendida: '', ...nueva, ...plazo };
}
/** Lo que se cuenta de una operación: la que se vende y quién la compra. */
function hechoDeOperacion(estado: ConTodo, o: Operacion): HechoEmpresa | null {
  const las = lasDeLaOperacion(estado, o);
  if (!las) return null;
  const { compra, vendida } = las;
  return compra
    ? { ...deEmpresa(compra), otra: { nombre: vendida.nombre, forma: vendida.forma } }
    : {
        ...deEmpresa(vendida),
        de: o.de,
        otra: { nombre: o.nombre ?? '', forma: o.forma ?? 0 },
      };
}
function resolverOperacion(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  respuesta: RespuestaOperacion,
  fecha: string,
  azar: Azar,
): Acontecimiento | null {
  const { inversores: x, empresas, economia } = estado;
  const o = x.operacion;
  if (!o) return null;
  const las = lasDeLaOperacion(estado, o);
  const p = preverOperacion(pais, estado).find((y) => y.respuesta === respuesta);
  const empresa = hechoDeOperacion(estado, o);
  delete x.operacion;
  (x.ultimo ??= {}).operacion = fecha;
  if (!las || !p || !empresa) return null;
  cambiarConfianza(economia, p.confianza);
  const contar = (tipo: TipoDecision, popularidad = p.popularidad): Acontecimiento =>
    anotarDecision(partida, pais, tipo, {
      fecha,
      popularidad: decimas(popularidad),
      empresa: { ...empresa, respuesta, ...(p.empleos ? { empleos: -p.empleos } : {}) },
    });
  const queda = las.compra ?? las.vendida;
  if (respuesta === 'bloquear') {
    // (Sin quien ponga dinero o sin crecer, le va algo peor.)
    las.vendida.ajuste = (las.vendida.ajuste ?? 0) + U.bloquear.ajuste;
    return contar(o.clase === 'fusion' ? 'fusionBloqueada' : 'compraBloqueada');
  }
  if (respuesta === 'condiciones' && azar.probabilidad(p.renuncia)) {
    return contar('operacionRota', 0.4 * p.popularidad);
  }
  const E = U[o.clase];
  queda.margen = Math.round(1e4 * queda.margen) / 1e4;
  queda.ajuste = (queda.ajuste ?? 0) + p.margen;
  queda.solidez = entre(queda.solidez + E.solidez, 5, 96);
  if (las.compra) {
    las.compra.parte = Math.round(1e4 * (las.compra.parte + las.vendida.parte)) / 1e4;
    empresas.lista = empresas.lista.filter((e) => e !== las.vendida);
  } else {
    queda.de = o.de!;
    queda.nombre = las.vendida.nombre;
  }
  if (respuesta === 'autorizar') {
    queda.meta = decimas(100 * ((queda.meta ?? 0) + E.plantilla)) / 100;
    if (p.precios) queda.suben = p.precios;
    delete queda.promete;
  } else queda.promete = sumarMeses(fecha, 48);
  return contar(o.clase === 'fusion' ? 'fusionHecha' : 'compraDeFuera');
}

// ── Decidir ──

/** Decide el Gobierno del país. Devuelve lo que se cuenta, o null si no se puede. */
export function decidirInversores(
  partida: Partida,
  pais: string,
  accion: AccionInversores,
  azar: Azar,
): Acontecimiento | null {
  const estado = conTodo(partida, pais);
  if (!estado) return null;
  const { inversores: x, economia } = estado;
  const { fecha } = partida;
  if ('oferta' in accion) {
    const p = x.proyecto;
    if (!p) return null;
    const { oferta } = accion;
    if (oferta === 'rechazar') {
      delete x.proyecto;
      (x.ultimo ??= {}).proyecto = fecha;
      cambiarConfianza(economia, -0.4);
      return anotarDecision(partida, pais, 'proyectoRechazado', {
        fecha,
        popularidad: esDelicado(p.rama) ? 0.1 : -0.3,
        empresa: datosDe(p, economia.nivelPrecios),
      });
    }
    if (!OFERTAS.includes(oferta) || p.oferta === oferta) return null;
    p.oferta = oferta;
    // (Con una oferta en la mano, decide en un mes como mucho.)
    const pronto = sumarDias(fecha, 30);
    if (pronto < p.hasta) p.hasta = pronto;
    return anotarDecision(partida, pais, 'proyectoOferta', {
      fecha,
      popularidad: 0,
      empresa: { ...datosDe(p, economia.nivelPrecios), oferta },
    });
  }
  if ('campana' in accion) {
    const { rama, region } = accion.campana;
    if (!tieneEmpresas(rama) || !(estado.territorio?.regiones[region] || region === ''))
      return null;
    const p = preverCampana(pais, estado, { rama }, fecha);
    if (p.no) return null;
    x.campana = { rama, region, desde: fecha, hasta: sumarMeses(fecha, C.meses) };
    estado.tesoreria -= p.coste;
    return anotarDecision(partida, pais, 'campanaInversion', {
      fecha,
      popularidad: 0.1,
      coste: Math.round(p.coste),
      empresa: { rama, region },
    });
  }
  if ('protege' in accion) {
    const { rama, cierra } = accion.protege;
    if (!tieneEmpresas(rama) || !!x.protege?.[rama] === cierra) return null;
    const p = preverCierre(estado, rama, cierra, fecha);
    if (p.desde) return null;
    if (cierra) {
      (x.protege ??= {})[rama] = fecha;
      delete x.abierto?.[rama];
      if (x.proyecto?.rama === rama) delete x.proyecto;
      if (x.campana?.rama === rama) delete x.campana;
      const las = x.operacion?.clase === 'deFuera' && lasDeLaOperacion(estado, x.operacion);
      if (las && las.vendida.rama === rama) delete x.operacion;
    } else {
      delete x.protege![rama];
      if (!Object.keys(x.protege!).length) delete x.protege;
      (x.abierto ??= {})[rama] = fecha;
    }
    if (x.abierto && !Object.keys(x.abierto).length) delete x.abierto;
    cambiarConfianza(economia, p.confianza);
    return anotarDecision(partida, pais, cierra ? 'sectorCerrado' : 'sectorAbierto', {
      fecha,
      popularidad: decimas(p.popularidad),
      empresa: { rama, region: '' },
    });
  }
  if (!RESPUESTAS_OPERACION.includes(accion.operacion)) return null;
  return resolverOperacion(partida, pais, estado, accion.operacion, fecha, azar);
}

// ── El paso del tiempo ──

/** Lo que llega en el país del jugador: empresas que buscan sitio, fusiones y compras. */
function mesDelJugador(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  fecha: string,
  azar: Azar,
): void {
  const { inversores: x, economia } = estado;
  const descansa = (ultima: string | undefined, meses: number): boolean =>
    !!ultima && fecha < sumarMeses(ultima, meses);
  if (x.campana && x.campana.hasta <= fecha) {
    (x.ultimo ??= {}).campana = x.campana.hasta;
    delete x.campana;
  }
  const buscada =
    !x.proyecto && !!x.campana && azar.probabilidad(alMesConCampana(pais, estado, x.campana.rama));
  const sola =
    !x.proyecto &&
    !buscada &&
    !descansa(x.ultimo?.proyecto, P.descanso) &&
    azar.probabilidad(Math.min(P.maximo, P.alAnio * llama(x.atractivo)) / 12);
  if (buscada || sola) {
    const p = llegarProyecto(partida, pais, estado, fecha, azar, buscada ? x.campana : undefined);
    if (p) {
      x.proyecto = p;
      if (buscada) x.campana!.llegan = (x.campana!.llegan ?? 0) + 1;
      const hecho = anotarDecision(partida, pais, 'proyectoLlega', {
        fecha,
        popularidad: 0,
        empresa: {
          ...datosDe(p, economia.nivelPrecios),
          empleos: empleosDelProyecto(pais, estado, p),
        },
      });
      avisar(partida, hecho, false);
    }
  }
  // (Lo que se puede decidir no se junta todo a la vez.)
  if (x.operacion || x.proyecto || descansa(x.ultimo?.operacion, U.descanso)) return;
  if (!azar.probabilidad(U.alAnio / 12)) return;
  const clase = azar.probabilidad(0.5) ? 'fusion' : 'deFuera';
  const o = proponerOperacion(partida, pais, estado, clase, fecha, azar);
  if (!o) return;
  x.operacion = o;
  const empresa = hechoDeOperacion(estado, o);
  if (!empresa) return void delete x.operacion;
  const tipo = clase === 'fusion' ? 'fusionPedida' : 'compraPedida';
  avisar(partida, anotarDecision(partida, pais, tipo, { fecha, popularidad: 0, empresa }), false);
}
/** Lo que se acaba hoy en el país del jugador. */
function diaDelJugador(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  fecha: string,
  azar: Azar,
): void {
  const { proyecto, operacion } = estado.inversores;
  if (proyecto && proyecto.hasta <= fecha) {
    const hecho = elegirPais(partida, pais, estado, fecha, azar);
    if (hecho) avisar(partida, hecho, false);
  }
  if (operacion && operacion.hasta <= fecha) {
    // (Quien calla, otorga.)
    const hecho = resolverOperacion(partida, pais, estado, 'autorizar', fecha, azar);
    if (hecho) avisar(partida, hecho, false);
  }
}
/** Un año de otro país: empresas que llegan, fusiones y compras, con las mismas reglas. */
function anioComoIa(
  partida: Partida,
  pais: string,
  estado: ConTodo,
  fecha: string,
  azar: Azar,
): void {
  const { inversores: x, economia } = estado;
  if (azar.probabilidad(Math.min(0.5, I.llega * llama(x.atractivo)))) {
    const p = llegarProyecto(partida, pais, estado, fecha, azar);
    if (p && empezarFuera(pais, estado, { ...p, trato: undefined }, fecha, azar)) {
      anotarDecision(partida, pais, 'proyectoGanado', {
        fecha,
        popularidad: 0.4,
        empresa: { ...datosDe(p, economia.nivelPrecios), oferta: 'nada' },
      });
    }
  }
  const dado = azar.siguiente();
  const clase = dado < I.fusion ? 'fusion' : dado < I.fusion + I.compra ? 'deFuera' : null;
  if (!clase) return;
  const o = proponerOperacion(partida, pais, estado, clase, fecha, azar);
  if (!o) return;
  x.operacion = o;
  const respuesta = azar.probabilidad(I.permite)
    ? azar.probabilidad(0.6)
      ? 'autorizar'
      : 'condiciones'
    : 'bloquear';
  resolverOperacion(partida, pais, estado, respuesta, fecha, azar);
  // (Si no se ha podido, no se queda a medias.)
  delete x.operacion;
}
/** Se acaban los tratos especiales y las promesas. */
function cumplir(pais: string, estado: ConTodo, fecha: string): void {
  let cambia = false;
  for (const e of estado.empresas.lista) {
    if (e.trato && e.trato.hasta <= fecha) {
      delete e.trato;
      cambia = true;
    }
    if (e.promete && e.promete <= fecha) delete e.promete;
  }
  if (cambia) apuntarGastoEmpresas(pais, estado);
}
/** Lo que pasa cada mes con la inversión de fuera y las fusiones. */
export const sistemaInversores: Sistema = (pasos, partida, azar) => {
  const { paisId } = partida.jugador;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      const suyo = conTodo(partida, paisId);
      if (suyo) diaDelJugador(partida, paisId, suyo, fecha, azar);
      continue;
    }
    if (ritmo !== 'mensual') continue;
    const mes = fecha.slice(5, 7);
    const trimestre = ['01', '04', '07', '10'].includes(mes);
    for (const id of Object.keys(partida.paises)) {
      const estado = conTodo(partida, id);
      if (!estado) continue;
      const propio = id === paisId;
      if (trimestre) mirarElAtractivo(estado, propio);
      cumplir(id, estado, fecha);
      if (propio) mesDelJugador(partida, id, estado, fecha, azar);
      else if (mes === '09') anioComoIa(partida, id, estado, fecha, azar);
    }
  }
};
/** Lo que gana normalmente una empresa de un sector, de cada dólar que vende. */
export const margenNormal = (rama: Rama): number => deSector(rama).margen;
