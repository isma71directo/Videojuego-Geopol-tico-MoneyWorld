/**
 * Lo que se decide sobre los grandes encargos de otros países (0.60.2) y lo que pasa con ellos: se abren, se decide quién los hace,
 * avanzan las obras, surgen problemas, se acaban (o se dejan a medias) y se devuelve lo prestado.
 *
 * Lo que se prevé está en encargos.ts. Motor puro, sin interfaz; los parámetros, en config/encargos.json.
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { conComercio, type ConComercio } from './comercio';
import config from './config/encargos.json';
import type { HechoComercio } from './decidir-comercio';
import { anotar } from './decidir-contratos';
import { riesgoDeImpago } from './deuda-ajena';
import type { TipoDecision } from './decisiones-ia';
import { sumarDias, sumarMeses } from './efectos';
import { conEmpresas, cuentasDe, cuentasDeEmpresa } from './empresas';
import {
  empresaPara,
  encargosDe,
  FICHAS_ENCARGO,
  interesDelEstado,
  loHecho,
  loQueSabe,
  preverEncargo,
  PROBLEMAS,
  puntosDe,
  PUNTOS_ENCARGO,
  quienGanaria,
  riesgoDeProblema,
  sePuedePresentar,
  SIN_APOYO,
  TIPOS_ENCARGO,
  type Apoyo,
  type Encargo,
  type EncargosPais,
  type ObraFuera,
  type SalidaObra,
  type TipoEncargo,
} from './encargos';
import { mapaDe } from './libre-comercio';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { apuntarEntre, relacionEntre } from './relaciones';
import { enLaImagen } from './visitas';

const { fama: F, problemas: Q, credito: K, obra: O, ritmo: R, rivales: V, recuerdos: M } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const tres = (n: number): number => Math.round(1000 * n) / 1000;

export type AccionEncargos =
  | { presenta: string; apoyo: Apoyo }
  | { retira: string }
  | { obra: string; salida: SalidaObra }
  | { deja: string };

/** Para cambiar lo que guarda un país de sus encargos. */
const suyosDe = ({ comercio }: Pick<ConComercio, 'comercio'>): EncargosPais =>
  (comercio.encargos ??= {});
function limpiar(x: ConComercio['comercio']): void {
  const e = x.encargos;
  if (!e) return;
  if (!e.abiertos?.length) delete e.abiertos;
  if (!e.obras?.length) delete e.obras;
  if (!e.fama) delete e.fama;
  if (!Object.keys(e).length) delete x.encargos;
}
const cambiarFama = (e: EncargosPais, puntos: number): void => {
  const { fama = 0 } = e;
  // (Cuanta más se tiene, menos sube.)
  e.fama = tres(entre(fama + puntos * (puntos > 0 ? 1 - Math.max(0, fama) : 1), -1, 1));
};
const nivelDe = (partida: Partida, pais: string): number =>
  partida.paises[pais]?.economia?.nivelPrecios ?? 1;
/** Lo que se cuenta de un encargo o de una obra en las noticias. */
const datosDe = (
  { id, tipo, de, vale, anios }: Pick<Encargo, 'id' | 'tipo' | 'de' | 'vale' | 'anios'>,
  mas: Partial<HechoComercio['encargo']> = {},
): HechoComercio => ({ con: de, encargo: { id, tipo, vale, anios, ...mas } });
const contar = (
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  datos: HechoComercio,
  mas: Parameters<typeof anotar>[4] = {},
): Acontecimiento => anotar(partida, pais, tipo, datos, { aviso: true, ...mas });

// ── Lo que se decide ──

export interface PrevisionSalida {
  no: 'dinero' | null;
  /** Lo que paga el Estado (dólares corrientes), los meses de retraso y la fama (−1 a 1). */
  paga: number;
  meses: number;
  fama: number;
  /** Lo que empeora la empresa que lo hace (puntos de solidez). */
  empresa: number;
  /** La probabilidad de que salga bien (al negociar), y lo que pasa si no. */
  probabilidad?: number;
  siFalla?: { meses: number; fama: number };
}
/** Lo que baja la solidez de la empresa si lo paga ella: según lo que pesa en sus ventas. */
function loQueLeCuesta(partida: Partida, pais: string, o: ObraFuera, cuesta: number): number {
  const estado = partida.paises[pais];
  const e = conEmpresas(estado) && estado.empresas.lista.find((x) => x.id === o.empresa);
  if (!e) return 0;
  const { ventas } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const [menos, segun, max] = Q.empresa as [number, number, number];
  return Math.round(10 * Math.min(max, menos + (segun * cuesta) / Math.max(1, ventas))) / 10;
}
export function preverSalida(
  partida: Partida,
  pais: string,
  o: ObraFuera,
  salida: SalidaObra,
): PrevisionSalida | null {
  const estado = partida.paises[pais];
  if (!o.problema || !conComercio(estado)) return null;
  const { cuesta, meses } = o.problema;
  if (salida === 'pagar') {
    const paga = cuesta * nivelDe(partida, pais);
    return { no: estado.tesoreria < paga ? 'dinero' : null, paga, meses: 0, fama: 0, empresa: 0 };
  }
  if (salida === 'empresa') {
    const empresa = loQueLeCuesta(partida, pais, o, cuesta);
    // (Sin una empresa grande detrás, el retraso es entero.)
    const suyos = empresa ? Math.ceil(meses / 2) : meses;
    return { no: null, paga: 0, meses: suyos, fama: tres((-F.retraso * suyos) / 10), empresa };
  }
  const [base, porPunto, porFama] = Q.negocia as [number, number, number];
  const sale =
    base + porPunto * relacionEntre(partida, pais, o.de) + porFama * (encargosDe(estado).fama ?? 0);
  return {
    no: null,
    ...{ paga: 0, meses: 0, fama: 0, empresa: 0 },
    probabilidad: entre(sale, 0.05, 0.9),
    siFalla: { meses, fama: tres((-F.retraso * meses) / 10 - F.falla) },
  };
}
/** Lo que cuesta dejar una obra a medias (dólares corrientes): la multa, y lo prestado que no se recupera. */
export function preverDejar(
  partida: Partida,
  pais: string,
  o: ObraFuera,
): { multa: number; pierde: number } {
  const queda = 1 - loHecho(o, partida.fecha);
  return {
    multa: o.hecho ? 0 : config.dejar.multa * o.vale * queda * nivelDe(partida, pais),
    pierde: (1 - K.recupera) * (o.debe ?? 0),
  };
}
function retrasar(partida: Partida, pais: string, o: ObraFuera, meses: number, fama: number): void {
  const estado = partida.paises[pais];
  o.retraso = (o.retraso ?? 0) + meses;
  o.acaba = sumarMeses(o.acaba, meses);
  if (conComercio(estado)) cambiarFama(suyosDe(estado), fama);
}
function gastarSolidez(partida: Partida, pais: string, o: ObraFuera, puntos: number): void {
  const estado = partida.paises[pais];
  const e = conEmpresas(estado) && estado.empresas.lista.find((x) => x.id === o.empresa);
  if (e) e.solidez = Math.round(100 * entre(e.solidez - puntos, 1, 100)) / 100;
}
export function decidirEncargos(
  partida: Partida,
  pais: string,
  accion: AccionEncargos,
  azar: Azar,
): Encargo | ObraFuera | Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return null;
  const { abiertos = [], obras = [] } = encargosDe(estado);
  if ('presenta' in accion) {
    const encargo = abiertos.find((e) => e.id === accion.presenta);
    if (!encargo || encargo.hasta <= partida.fecha) return null;
    // (Lo que se ha gastado en ir a presentarla no vuelve.)
    const delegacion = accion.apoyo.delegacion || encargo.apoyo?.delegacion;
    const { rebaja, credito, tecnologia } = accion.apoyo;
    const apoyo: Apoyo = {
      ...{ rebaja: tres(rebaja), credito },
      ...(tecnologia ? { tecnologia } : {}),
      ...(delegacion ? { delegacion: true } : {}),
    };
    const p = preverEncargo(partida, pais, encargo, apoyo);
    if (p.no) return null;
    estado.tesoreria -= p.delegacion;
    encargo.apoyo = apoyo;
    return encargo;
  }
  if ('retira' in accion) {
    const encargo = abiertos.find((e) => e.id === accion.retira);
    if (!encargo?.apoyo) return null;
    delete encargo.apoyo;
    return encargo;
  }
  if ('obra' in accion) {
    const o = obras.find((x) => x.id === accion.obra);
    const p = o && preverSalida(partida, pais, o, accion.salida);
    if (!o?.problema || !p || p.no) return null;
    const { que } = o.problema;
    delete o.problema;
    const sale = p.probabilidad === undefined || azar.probabilidad(p.probabilidad);
    const { meses, fama } = sale || !p.siFalla ? p : p.siFalla;
    if (p.paga) {
      estado.tesoreria -= p.paga;
      o.puesto = Math.round((o.puesto ?? 0) + p.paga);
    }
    if (p.empresa) gastarSolidez(partida, pais, o, p.empresa);
    if (meses) retrasar(partida, pais, o, meses, fama);
    return contar(
      partida,
      pais,
      'encargoSalida',
      datosDe(o, { que, salida: accion.salida, sale, meses }),
      // (Solo hace falta avisar si no se sabía cómo iba a salir.)
      { coste: p.paga, aviso: accion.salida === 'negociar', intensidad: 1 },
    );
  }
  const o = obras.find((x) => x.id === accion.deja);
  if (!o || o.hecho) return null;
  const { multa } = preverDejar(partida, pais, o);
  estado.tesoreria -= multa;
  return dejarAMedias(partida, pais, o, { multa });
}
function dejarAMedias(
  partida: Partida,
  pais: string,
  o: ObraFuera,
  { multa = 0, embargo = false } = {},
): Acontecimiento {
  const estado = partida.paises[pais] as ConComercio;
  const suyos = suyosDe(estado);
  suyos.obras = suyos.obras?.filter((x) => x !== o);
  const pierde = perderLoPrestado(partida, pais, o);
  cambiarFama(suyos, (embargo ? 0.4 : 1) * -F.deja);
  apuntarEntre(partida, pais, o.de, { tipo: 'encargoDejado', ...M.encargoDejado });
  const [puntos, meses] = config.dejar.imagen as [number, number];
  if (!embargo) enLaImagen(partida, pais, puntos, meses, 'palabra');
  limpiar(estado.comercio);
  return contar(
    partida,
    pais,
    'encargoDeja',
    datosDe(o, { ...(embargo ? { embargo } : {}), pierde }),
    { coste: multa, aviso: embargo, importante: embargo },
  );
}
/** Se recupera una parte de lo prestado. Devuelve lo que se pierde. */
function perderLoPrestado(partida: Partida, pais: string, o: ObraFuera): number {
  const { debe = 0 } = o;
  if (!debe) return 0;
  const vuelve = Math.round(K.recupera * debe);
  partida.paises[pais]!.tesoreria += vuelve;
  const suyo = partida.paises[o.de];
  if (suyo) suyo.tesoreria -= vuelve;
  delete o.debe;
  return debe - vuelve;
}

// ── Los que se abren ──

/** Lo más que puede gastar un país en uno (dólares de 2010). */
const loQuePuede = (partida: Partida, de: string): number =>
  R.pib * (partida.paises[de]?.economia?.pib ?? 0);
/** Los que se presentan, además del país que mira: los que más opciones tienen, con algo de suerte. */
export function rivalesPara(
  partida: Partida,
  pais: string,
  tipo: TipoEncargo,
  de: string,
  azar: Azar,
): Encargo['rivales'] {
  const { saben, grande } = FICHAS_ENCARGO[tipo];
  const mapa = mapaDe(partida);
  const aprenden = Object.keys(encargosDe(partida.paises[pais] as ConComercio).aprenden ?? {})
    .filter((x) => x.startsWith(`${tipo}-`))
    .map((x) => x.slice(-3));
  // (Por orden, para que con la misma suerte salgan siempre los mismos.)
  const quienes = grande
    ? Object.keys(partida.paises)
    : [...new Set([...Object.keys(saben), ...aprenden])];
  return quienes
    .filter((x) => x !== pais && x !== de && partida.paises[x])
    .filter((x) => sePuedePresentar(partida, x, tipo) && !mapa.entre(x, de).embargo)
    .map((x) => {
      const p = puntosDe(partida, x, { tipo, de });
      const presta = (V.prestan as Record<string, number>)[x] ?? 0;
      const ayuda = Math.round(10 * (V.ayudan * azar.siguiente() + presta)) / 10;
      const puntos = PUNTOS_ENCARGO.reduce((n, i) => n + p[i], ayuda);
      return { pais: x, ayuda, puntos: puntos + 14 * azar.siguiente() };
    })
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, V.cuantos)
    .map(({ pais: x, ayuda }) => ({ pais: x, ayuda }));
}
function abrir(
  partida: Partida,
  pais: string,
  { tipo, de, vale, anios }: Pick<Encargo, 'tipo' | 'de' | 'vale' | 'anios'>,
  azar: Azar,
): Encargo | null {
  const estado = partida.paises[pais] as ConComercio;
  const rivales = rivalesPara(partida, pais, tipo, de, azar);
  if (!rivales.length) return null;
  const [min, max] = R.dias as [number, number];
  const encargo: Encargo = {
    id: `g${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    ...{ tipo, de, vale, anios, rivales },
    hasta: sumarDias(partida.fecha, azar.entero(min, max)),
  };
  const suyos = suyosDe(estado);
  suyos.abiertos = [...(suyos.abiertos ?? []), encargo];
  const { gana } = preverEncargo(partida, pais, encargo, SIN_APOYO);
  contar(
    partida,
    pais,
    'encargoAbre',
    { ...datosDe(encargo, { hasta: encargo.hasta }), ofertas: rivales.length + 1 },
    { aviso: gana >= R.avisa, intensidad: 1 },
  );
  return encargo;
}
/** Otro país pide algo que el del jugador sabe hacer. */
export function nuevoEncargo(partida: Partida, pais: string, azar: Azar): Encargo | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return null;
  const { abiertos = [], obras = [] } = encargosDe(estado);
  if (abiertos.length >= R.abiertos) return null;
  const tipos = TIPOS_ENCARGO.filter((tipo) => sePuedePresentar(partida, pais, tipo));
  if (!tipos.length) return null;
  const tipo = azar.elegir(tipos);
  const { piden, vale, anios } = FICHAS_ENCARGO[tipo];
  const [min, max] = vale.map((n) => 1e9 * n) as [number, number];
  const mapa = mapaDe(partida);
  const quienes = piden.filter(
    (de) =>
      de !== pais &&
      loQuePuede(partida, de) >= min &&
      !mapa.entre(pais, de).embargo &&
      ![...abiertos, ...obras.filter((o) => !o.hecho)].some((e) => e.de === de && e.tipo === tipo),
  );
  if (!quienes.length) return null;
  // (De dos, el que más mira a este país: por cercanía o porque se llevan bien.)
  const cercania = (de: string): number => {
    const p = puntosDe(partida, pais, { tipo, de });
    return p.relacion + p.lejos + p.tratado;
  };
  const dos = [azar.elegir(quienes), azar.elegir(quienes)] as const;
  const de = cercania(dos[0]) >= cercania(dos[1]) ? dos[0] : dos[1];
  const hasta = Math.min(max, loQuePuede(partida, de));
  // (Hay más pequeños que grandes.)
  const cuesta = min + (hasta - min) * azar.siguiente() ** 1.6;
  const dura = Math.max(2, Math.round(anios * (0.8 + (0.4 * (cuesta - min)) / (max - min))));
  return abrir(partida, pais, { tipo, de, vale: Number(cuesta.toPrecision(2)), anios: dura }, azar);
}

// ── Quién lo hace ──

function empezar(
  partida: Partida,
  pais: string,
  { id, tipo, de, vale, anios }: Encargo,
  apoyo: Apoyo,
): ObraFuera {
  const estado = partida.paises[pais] as ConComercio;
  const empresa = empresaPara(partida, pais, FICHAS_ENCARGO[tipo].rama);
  const obra: ObraFuera = {
    ...{ id, tipo, de, vale, anios, apoyo },
    ...(empresa ? { empresa: empresa.id } : {}),
    desde: partida.fecha,
    acaba: sumarMeses(partida.fecha, 12 * anios),
    ...(apoyo.credito ? { interes: interesDelEstado(partida, de) } : {}),
  };
  const suyos = suyosDe(estado);
  suyos.obras = [...(suyos.obras ?? []), obra];
  mejorarEmpresa(partida, pais, obra, O.solidez[0]!);
  return obra;
}
/** La empresa que lo hace gana solidez y crece, según lo que pesa en lo que vende. */
function mejorarEmpresa(partida: Partida, pais: string, o: ObraFuera, solidez: number): void {
  const estado = partida.paises[pais];
  const e = conEmpresas(estado) && estado.empresas.lista.find((x) => x.id === o.empresa);
  if (!e) return;
  const { ventas } = cuentasDeEmpresa(estado, e, cuentasDe(estado, pais));
  const [segun, max] = O.crece as [number, number];
  const pesa = o.vale / o.anios / Math.max(1, ventas);
  e.solidez = Math.round(100 * Math.min(97, e.solidez + solidez)) / 100;
  e.tam = tres(Math.min(1.8, e.tam * (1 + Math.min(max, (segun * pesa) / 2))));
}
function seDecide(partida: Partida, pais: string, encargo: Encargo, azar: Azar): void {
  const { apoyo } = encargo;
  const mapa = mapaDe(partida);
  const vienen = quienGanaria(partida, pais, encargo).filter(
    (x) => (x.pais !== pais || apoyo) && !mapa.entre(x.pais, encargo.de).embargo,
  );
  const total = vienen.reduce((n, x) => n + x.gana, 0);
  let dado = azar.siguiente() * total;
  const gana = vienen.find((x) => (dado -= x.gana) <= 0) ?? vienen[0];
  if (!gana) return;
  empezar(partida, gana.pais, encargo, gana.pais === pais ? apoyo! : SIN_APOYO);
  if (!apoyo) return;
  const propia = vienen.find((x) => x.pais === pais);
  contar(
    partida,
    pais,
    gana.pais === pais ? 'encargoGana' : 'encargoPierde',
    {
      ...datosDe(encargo, { probabilidad: (propia?.gana ?? 0) / Math.max(1e-9, total) }),
      ...(gana.pais === pais ? {} : { quien: gana.pais }),
    },
    gana.pais === pais ? { importante: true, popularidad: encargo.vale >= 1e9 ? 0.6 : 0.3 } : {},
  );
}

// ── Las obras ──

/** Un mes de las obras de un país. */
export function mesDeObras(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !estado.comercio.encargos) return;
  const mia = pais === partida.jugador.paisId;
  const suyos = estado.comercio.encargos;
  const mapa = mapaDe(partida);
  if (suyos.fama) {
    const olvida = Math.min(F.olvida, Math.abs(suyos.fama));
    suyos.fama = tres(suyos.fama - Math.sign(suyos.fama) * olvida);
  }
  for (const o of [...(suyos.obras ?? [])]) {
    pagarElMes(partida, pais, o);
    if (mia && o.debe && dejaDePagar(partida, o, azar)) {
      const pierde = perderLoPrestado(partida, pais, o);
      contar(partida, pais, 'encargoImpago', datosDe(o, { pierde }), { importante: true });
    }
    if (o.hecho) continue;
    if (mapa.entre(pais, o.de).embargo) {
      dejarAMedias(partida, pais, o, { embargo: true });
      continue;
    }
    // La empresa que lo hacía ha cerrado: se busca otra, y se pierde tiempo.
    if (
      o.empresa &&
      conEmpresas(estado) &&
      !estado.empresas.lista.some((e) => e.id === o.empresa)
    ) {
      const otra = empresaPara(partida, pais, FICHAS_ENCARGO[o.tipo].rama);
      if (otra) o.empresa = otra.id;
      else delete o.empresa;
      retrasar(partida, pais, o, 6, -F.retraso / 2);
    }
    if (partida.fecha >= o.acaba && !o.problema) {
      acabar(partida, pais, o);
      continue;
    }
    if (
      mia &&
      !o.problema &&
      (o.problemas ?? 0) < Q.maximo &&
      partida.fecha < sumarMeses(o.acaba, -2)
    ) {
      if (azar.probabilidad(riesgoDeProblema(partida, pais, o))) surgir(partida, pais, o, azar);
    }
  }
  // (Cuando ya no se cobra por mantenerlo ni se debe nada, se deja de contar.)
  suyos.obras = suyos.obras?.filter(
    (o) => !o.hecho || o.debe || partida.fecha < sumarMeses(o.hecho, 12 * O.mantiene[1]!),
  );
  limpiar(estado.comercio);
}
/** Lo que presta el Estado mientras se construye y lo que le devuelven después. */
function pagarElMes(partida: Partida, pais: string, o: ObraFuera): void {
  const { credito } = o.apoyo;
  if (!credito) return;
  const estado = partida.paises[pais]!;
  const suyo = partida.paises[o.de];
  const { debe = 0, interes = 0 } = o;
  const sube = (debe * interes) / 12;
  if (!o.hecho) {
    const meses = 12 * o.anios + (o.retraso ?? 0);
    const presta = (credito * o.vale * nivelDe(partida, pais)) / meses;
    estado.tesoreria -= presta;
    if (suyo) suyo.tesoreria += presta;
    o.debe = Math.round(debe + sube + presta);
    return;
  }
  if (!debe) return;
  const fin = sumarMeses(o.hecho, 12 * K.anios);
  const quedan = Math.max(
    1,
    Math.round((Date.parse(fin) - Date.parse(partida.fecha)) / (30.44 * 864e5)),
  );
  const cuota = Math.round(debe / quedan);
  estado.tesoreria += cuota + sube;
  if (suyo) suyo.tesoreria -= cuota + sube;
  o.debe = debe - cuota;
  if (o.debe <= 0) delete o.debe;
}
const dejaDePagar = (partida: Partida, o: ObraFuera, azar: Azar): boolean =>
  azar.probabilidad(
    1 - (1 - riesgoDeImpago(partida.paises[o.de]?.mercado?.prima ?? 0)) ** (1 / 12),
  );
function surgir(partida: Partida, pais: string, o: ObraFuera, azar: Azar): void {
  const que = azar.elegir([...PROBLEMAS]);
  const [min, max] = Q.cuesta as [number, number];
  const [menos, mas] = Q.meses as [number, number];
  o.problemas = (o.problemas ?? 0) + 1;
  o.problema = {
    que,
    hasta: sumarDias(partida.fecha, Q.plazo),
    cuesta: Number((o.vale * (min + (max - min) * azar.siguiente())).toPrecision(3)),
    meses: azar.entero(menos, mas),
  };
  const { cuesta, meses, hasta } = o.problema;
  contar(
    partida,
    pais,
    'encargoProblema',
    datosDe(o, { que, meses, hasta, cuesta: cuesta * nivelDe(partida, pais) }),
    { importante: true },
  );
}
function acabar(partida: Partida, pais: string, o: ObraFuera): void {
  const estado = partida.paises[pais] as ConComercio;
  const suyos = suyosDe(estado);
  const { retraso = 0 } = o;
  o.hecho = partida.fecha;
  suyos.acabadas = (suyos.acabadas ?? 0) + 1;
  const mal = retraso > 9;
  cambiarFama(suyos, mal ? 0.3 * F.acaba : F.acaba);
  const recuerdo = mal ? 'encargoMal' : 'encargo';
  apuntarEntre(partida, pais, o.de, { tipo: recuerdo, ...M[recuerdo] });
  mejorarEmpresa(partida, pais, o, mal ? 0 : O.solidez[1]!);
  if (!mal && o.vale >= 1e9) {
    const [puntos, meses] = config.dejar.acaba as [number, number];
    enLaImagen(partida, pais, puntos, meses, 'logros');
  }
  if (o.apoyo.tecnologia && pais === partida.jugador.paisId) {
    const [hasta, mas] = O.aprende as [number, number];
    const sabe = loQueSabe(partida, o.de, o.tipo);
    const propio = loQueSabe(partida, pais, o.tipo);
    // (Nunca llega a hacerlo tan bien como quien le ha enseñado.)
    const llega = Math.min(propio - 0.5, Math.max(hasta, sabe + mas));
    if (llega > sabe) suyos.aprenden = { ...suyos.aprenden, [`${o.tipo}-${o.de}`]: tres(llega) };
  }
  contar(
    partida,
    pais,
    'encargoAcaba',
    datosDe(o, { meses: retraso, ...(o.apoyo.tecnologia ? { aprende: true } : {}) }),
    { popularidad: mal ? 0 : 0.4 },
  );
}

export const sistemaEncargos: Sistema = (pasos, partida, azar) => {
  const yo = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      const estado = partida.paises[yo];
      if (!conComercio(estado)) continue;
      if (partida.opciones.eventosHistoricos) deLaHistoria(partida, yo, fecha, azar);
      const suyos = estado.comercio.encargos;
      if (!suyos) continue;
      const toca = (suyos.abiertos ?? []).filter((e) => e.hasta <= fecha);
      if (toca.length) {
        suyos.abiertos = suyos.abiertos!.filter((e) => e.hasta > fecha);
        for (const e of toca) seDecide(partida, yo, e, azar);
      }
      // Sin decidir a tiempo, lo paga la empresa como puede: el retraso es entero.
      for (const o of suyos.obras ?? []) {
        if (!o.problema || o.problema.hasta > fecha) continue;
        const { que, meses, cuesta } = o.problema;
        const puntos = loQueLeCuesta(partida, yo, o, cuesta);
        delete o.problema;
        gastarSolidez(partida, yo, o, puntos);
        retrasar(partida, yo, o, meses, (-F.retraso * meses) / 10);
        contar(
          partida,
          yo,
          'encargoSalida',
          datosDe(o, { que, salida: 'nada', sale: false, meses }),
        );
      }
      limpiar(estado.comercio);
    } else if (ritmo === 'mensual') {
      for (const pais of Object.keys(partida.paises)) mesDeObras(partida, pais, azar);
      if (azar.probabilidad(R.mes)) nuevoEncargo(partida, yo, azar);
    }
  }
};
/** Los que salieron por esos años. */
function deLaHistoria(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  for (const [dia, de, tipo, vale, anios] of config.historia as [
    string,
    string,
    TipoEncargo,
    number,
    number,
  ][]) {
    if (dia !== fecha || de === pais || !partida.paises[de]) continue;
    if (sePuedePresentar(partida, pais, tipo) && !mapaDe(partida).entre(pais, de).embargo)
      abrir(partida, pais, { tipo, de, vale: 1e9 * vale, anios }, azar);
  }
}
