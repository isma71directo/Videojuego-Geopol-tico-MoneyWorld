/**
 * Lo que se decide sobre la electricidad (Fase 45; decisión del jugador, 25/12/2026): qué centrales se permiten a las
 * empresas, cuáles reciben ayudas y cuáles se cierran y cuándo. Las del Estado se construyen como las demás obras
 * (src/sim/obras-publicas.ts). Con lo que se prevé, lo que hacen los demás países y el sistema que lo mueve cada mes.
 * Las cuentas están en src/sim/energia.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/energia.json';
import configRed from './config/red-electrica.json';
import { anotarDecision, tutelado } from './decisiones-ia';
import { hayPara } from './combustibles';
import {
  combustiblesDelMundo,
  decidirCombustible,
  mesDeCombustiblesDe,
  type AccionCombustible,
  type HechoCombustible,
} from './decidir-combustibles';
import {
  decidirPrecio,
  notarElCorte,
  notarElPrecio,
  precioDeLaIa,
  precioTras,
  type CambioPrecio,
  type HechoPrecio,
} from './decidir-precio';
import { habitantes } from './demografia';
import { crecimientoPotencial, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  avanzarLaTecnica,
  conEnergia,
  costeDeLasAyudas,
  costeDeNueva,
  intercambiar,
  loQueInteresa,
  mesDeEnergia,
  mirarEnergia,
  type Energia,
  type EstadoConEnergia,
  type NivelAyuda,
  type PoliticaCentral,
} from './energia';
import { CENTRALES, energiaDe2010, esCentral, recursoDe, type TipoCentral } from './energia-2010';
import {
  costeDeConstruir,
  mesDeInfraestructuras,
  paisDe,
  porRegiones,
  zonasDe,
  type InfraCompleta,
  type TipoInfra,
} from './infraestructuras';
import type { Sistema } from './motor';
import { decidirObra, maximoDeObra } from './obras-publicas';
import { elVecinoQueFalta, laLineaQueFalta } from './obras-red';
import type { EstadoPais, Partida } from './partida';
import {
  decidirResiduos,
  mesDeResiduosDe,
  residuosDeLaIa,
  type AccionResiduos,
  type HechoResiduos,
} from './decidir-residuos';
import { mesDeResiduos, type AccidenteNuclear } from './residuos';
import { corteDe, pagaDeMas, type Apagon } from './precio-luz';
import { totalGastos, totalIngresos } from './presupuesto';

const A = config.ayudas;
const Z = config.cierre;
const V = config.aviso;
const I = config.ia;

export const PLAZOS_CIERRE = Z.plazos;
export const NIVELES_AYUDA: readonly NivelAyuda[] = [0, 1, 2, 3];

/** Lo que cambia para un tipo de central; lo que no se dice, sigue igual. */
export interface CambioEnergia {
  permiso?: boolean;
  /** Los años que se dan para cerrarlas todas; null, ya no se cierran. */
  cierre?: number | null;
  ayuda?: NivelAyuda;
  /** Dejar de pagar las ayudas prometidas a las que ya están hechas. */
  sinPrimas?: true;
}
export type AccionCentral = { que: TipoCentral; cambio: CambioEnergia };
/** De un tipo de central, del precio y de a quién se corta (Fase 46), o del petróleo y el gas (Fase 47). */
export type AccionEnergia =
  AccionCentral | { precio: CambioPrecio } | AccionCombustible | AccionResiduos;

/** Lo que se cuenta de una decisión sobre la electricidad, o de lo que pasa con ella. */
export interface HechoEnergia {
  que?: TipoCentral;
  permiso?: boolean;
  /** Hasta cuándo pueden abrir; si ya no se cierran, vacío. */
  cierre?: string;
  ayuda?: [antes: NivelAyuda, ahora: NivelAyuda];
  /** Lo que se deja de pagar al año. */
  primas?: number;
  /** La parte de la electricidad que falta (tanto por uno). */
  falta?: number;
  /** Lo que cambia el precio (Fase 46), y las regiones a oscuras en un apagón. */
  precio?: HechoPrecio;
  apagon?: Apagon;
  /** El petróleo o el gas (Fase 47). */
  combustible?: HechoCombustible;
  /** Los residuos nucleares, y dónde ha sido un accidente (Fase 47). */
  residuos?: HechoResiduos;
  accidente?: AccidenteNuclear;
}

type EstadoE = EstadoPais & EstadoConEnergia;
const completo = (estado: EstadoPais | undefined): estado is EstadoE => conEnergia(estado);
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

// ── Decidir ──

/** Lo que de verdad cambia, o null si nada. */
export function cambioDeEnergia(
  { energia }: Pick<EstadoConEnergia, 'energia'>,
  { que, cambio }: AccionCentral,
): CambioEnergia | null {
  if (!esCentral(que)) return null;
  const hoy = energia.politica[que] ?? {};
  const valido: CambioEnergia = {};
  if (typeof cambio.permiso === 'boolean' && cambio.permiso !== !hoy.sinPermiso) {
    valido.permiso = cambio.permiso;
  }
  if (cambio.cierre === null && hoy.cierre) valido.cierre = null;
  if (typeof cambio.cierre === 'number' && Z.plazos.includes(cambio.cierre)) {
    valido.cierre = cambio.cierre;
  }
  if (
    cambio.ayuda !== undefined &&
    NIVELES_AYUDA.includes(cambio.ayuda) &&
    cambio.ayuda !== (hoy.ayuda ?? 0)
  ) {
    valido.ayuda = cambio.ayuda;
  }
  if (cambio.sinPrimas && energia.primas[que]) valido.sinPrimas = true;
  return Object.keys(valido).length > 0 ? valido : null;
}

export interface CondicionesEnergia {
  /** Lo que se paga ahora a los dueños de las que se cierran (dólares). */
  indemniza: number;
  popularidad: number;
  /** Lo que se deja de pagar al año (dólares). */
  ahorra: number;
  /** Lo que cambia la confianza de las empresas (puntos). */
  confianza: number;
}
/** Lo que cuesta y lo que gusta un cambio. */
export function condicionesDeEnergia(
  estado: EstadoConEnergia,
  { que, cambio }: AccionCentral,
): CondicionesEnergia {
  const { energia, infraestructuras: i, economia } = estado;
  const gusta = config.tipos[que].opinion;
  let indemniza = 0;
  let popularidad = 0;
  let ahorra = 0;
  let confianza = 0;
  const mw = suma(i.redes[que].cap);
  const parte = energia.genera[que] / Math.max(1e-6, suma(Object.values(energia.genera)));
  if (typeof cambio.cierre === 'number') {
    const privada = 1 - (energiaDe2010(paisDe(estado, zonasDe(estado)))?.publica ?? 0);
    indemniza = Math.round(
      costeDeConstruir(estado, que, Math.max(0, mw - (energia.estatales[que] ?? 0))) *
        privada *
        Z.indemniza *
        Math.max(0, 1 - cambio.cierre / Z.justo),
    );
    // (Cerrar lo que no gusta, gusta; menos, cuanto más depende el país de ellas y menos tiempo hay.)
    popularidad += -2 * gusta - 6 * parte * (1 - cambio.cierre / 40);
  } else if (cambio.cierre === null) popularidad += gusta;
  if (cambio.permiso === false) popularidad += -0.8 * gusta;
  if (cambio.permiso === true) popularidad += 0.8 * gusta;
  if (cambio.ayuda !== undefined) {
    const antes = energia.politica[que]?.ayuda ?? 0;
    popularidad += A.popularidad * (cambio.ayuda - antes) * (gusta >= 0 ? 1 : 1.5 * gusta);
  }
  if (cambio.sinPrimas) {
    const [puntos, fe] = A.quitar as [number, number];
    ahorra = Math.round((energia.primas[que] ?? 0) * economia.nivelPrecios);
    // (Cuanto más se había prometido, más se pierde.)
    const peso = Math.min(1, (400 * ahorra) / Math.max(1, pibNominal(economia)));
    popularidad += decimas(puntos * (0.3 + 0.7 * peso));
    confianza = decimas(fe * (0.3 + 0.7 * peso));
  }
  return { indemniza, popularidad: decimas(popularidad), ahorra, confianza };
}

/** Pone un cambio (sin anotarlo ni pagarlo). */
function ponerCambio(energia: Energia, { que, cambio }: AccionCentral, fecha: string): void {
  const nueva: PoliticaCentral = { ...energia.politica[que] };
  if (cambio.permiso === true) delete nueva.sinPermiso;
  if (cambio.permiso === false) nueva.sinPermiso = true;
  if (cambio.cierre === null) delete nueva.cierre;
  else if (cambio.cierre) nueva.cierre = sumarMeses(fecha, 12 * cambio.cierre);
  if (cambio.ayuda) nueva.ayuda = cambio.ayuda;
  else if (cambio.ayuda === 0) delete nueva.ayuda;
  if (cambio.sinPrimas) {
    delete energia.primas[que];
    delete nueva.ayuda;
  }
  if (Object.keys(nueva).length > 0) energia.politica[que] = nueva;
  else delete energia.politica[que];
}

/** Decide sobre un tipo de central en un país; null si no cambia nada. */
export function decidirEnergia(
  partida: Partida,
  pais: string,
  accion: AccionEnergia,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  if ('precio' in accion) return decidirPrecio(partida, pais, accion.precio, fecha);
  if ('combustible' in accion) return decidirCombustible(partida, pais, accion, fecha);
  if ('residuos' in accion) return decidirResiduos(partida, pais, accion, fecha);
  const cambio = cambioDeEnergia(estado, accion);
  if (!cambio) return null;
  const { que } = accion;
  const { energia, economia } = estado;
  const c = condicionesDeEnergia(estado, { que, cambio });
  const antes = energia.politica[que]?.ayuda ?? 0;
  const primas = energia.primas[que];
  ponerCambio(energia, { que, cambio }, fecha);
  estado.tesoreria -= c.indemniza;
  if (c.confianza) {
    economia.confianzaEmpresas = Math.max(10, economia.confianzaEmpresas + c.confianza);
  }
  mirarEnergia(estado);
  const { cierre, ayuda = 0 } = energia.politica[que] ?? {};
  return anotarDecision(partida, pais, 'politicaEnergia', {
    fecha,
    coste: c.indemniza,
    popularidad: c.popularidad,
    energia: {
      que,
      ...(cambio.permiso !== undefined ? { permiso: cambio.permiso } : {}),
      ...(cambio.cierre !== undefined ? { cierre: cierre ?? '' } : {}),
      ...(ayuda !== antes ? { ayuda: [antes, ayuda] } : {}),
      ...(cambio.sinPrimas ? { primas: Math.round((primas ?? 0) * economia.nivelPrecios) } : {}),
    },
  });
}

/** El Estado inaugura una central: lo que produce es suyo. */
export function apuntarCentral({ energia }: InfraCompleta, tipo: TipoInfra, mw: number): void {
  if (!energia || !esCentral(tipo) || !(mw > 0)) return;
  energia.estatales[tipo] = Math.round(100 * ((energia.estatales[tipo] ?? 0) + mw)) / 100;
}

// ── Lo que se prevé ──

export interface PrevisionEnergia {
  /** La potencia (MW) y lo que produce (TWh) cada tipo. */
  mw: Record<TipoCentral, number>;
  genera: Record<TipoCentral, number>;
  demanda: number;
  compra: number;
  falta: number;
  coste: number;
  margen: number;
  /** Lo que cuestan las ayudas al año (dólares de hoy). */
  ayudas: number;
  /** Lo que pagan los hogares y las empresas, y lo que pone el Estado de más que en 2010 por el precio. */
  hogares: number;
  industria: number;
  paga: number;
}
const fotoDe = (estado: EstadoConEnergia): PrevisionEnergia => {
  const { energia, infraestructuras: i } = estado;
  return {
    mw: Object.fromEntries(CENTRALES.map((t) => [t, suma(i.redes[t].cap)])) as Record<
      TipoCentral,
      number
    >,
    genera: { ...energia.genera },
    demanda: energia.demanda,
    compra: energia.compra,
    falta: energia.falta,
    coste: energia.coste,
    margen: energia.margen,
    ayudas: costeDeLasAyudas(estado),
    hogares: energia.precio?.hogares ?? energia.coste,
    industria: energia.precio?.industria ?? energia.coste,
    paga: Math.round(pagaDeMas(energia) * estado.economia.nivelPrecios),
  };
};
/** Cómo estará dentro de unos años si se cambia algo y todo lo demás sigue igual (con las cuentas de la partida). */
export function preverEnergia(
  estado: EstadoConEnergia,
  accion: AccionCentral | { precio: CambioPrecio } | null,
  anios: readonly number[],
  fecha: string,
): PrevisionEnergia[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    territorio: estado.territorio,
    infraestructuras: estado.infraestructuras,
    energia: estado.energia,
    mercado: estado.mercado,
  }) as unknown as EstadoConEnergia;
  if (accion && 'precio' in accion) {
    copia.energia.precio = precioTras(copia.energia, accion.precio) ?? copia.energia.precio!;
  } else if (accion) {
    const cambio = cambioDeEnergia(copia, accion);
    if (cambio) ponerCambio(copia.energia, { que: accion.que, cambio }, fecha);
  }
  const crece = loQueCreceraLaDemanda(estado);
  const { base } = copia.energia;
  const salida: PrevisionEnergia[] = [];
  let hoy = fecha;
  for (let anio = 1; anio <= Math.max(...anios); anio++) {
    for (let mes = 0; mes < 12; mes++) {
      hoy = sumarMeses(hoy, 1);
      // (La producción y la gente crecen; aquí, a la inversa, lo de 2010 se hace más pequeño.)
      for (const k of ['industria', 'servicios', 'campo', 'pib'] as const) {
        base[k] /= 1 + crece / 12;
      }
      mesDeInfraestructuras(copia, false);
      // (Si no caben más residuos, las nucleares paran.)
      mesDeResiduos(copia, hoy);
      mesDeEnergia(copia, hoy, crece);
    }
    if (anios.includes(anio)) salida.push(fotoDe(copia));
  }
  return salida;
}
/** Lo que se espera que crezca al año lo que mueve la demanda. */
const loQueCreceraLaDemanda = (estado: EstadoConEnergia): number =>
  Math.min(0.09, Math.max(-0.02, crecimientoPotencial(estado.economia)));

// ── Cada mes ──

/** Falta electricidad: se avisa, y disgusta. */
function avisarDeLaFalta(partida: Partida, pais: string, estado: EstadoE, fecha: string): void {
  const { energia } = estado;
  const falta = energia.falta / Math.max(1e-6, energia.demanda);
  if (falta < V.desde) return;
  if (energia.aviso && fecha < sumarMeses(energia.aviso, V.meses)) return;
  const esDelJugador = pais === partida.jugador.paisId;
  energia.aviso = fecha;
  const hecho = anotarDecision(partida, pais, 'faltaLuz', {
    fecha,
    popularidad: -decimas(
      Math.min(V.maximo, 0.5 + V.popularidad * falta) * corteDe(energia).popularidad,
    ),
    intensidad: falta > 0.08 ? 3 : 2,
    energia: { falta: Math.round(1000 * falta) / 1000 },
  });
  notarElCorte(estado);
  if (esDelJugador) avisar(partida, hecho, false);
}

/** Sistema del motor: cada mes, la electricidad de cada país. Va después de las infraestructuras. */
export const sistemaEnergia: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    const mes = Number(fecha.slice(5, 7));
    if (mes % 3 === 1) avanzarLaTecnica(partida.paises);
    intercambiar(partida.paises);
    combustiblesDelMundo(partida, fecha, azar);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!completo(estado)) continue;
      const { energia } = estado;
      const esDelJugador = id === partida.jugador.paisId;
      if (esDelJugador && mes === 1) {
        (energia.serie ??= []).push(
          CENTRALES.map((t) => Math.round(100 * energia.genera[t]) / 100),
        );
      }
      if (energia.apagon && fecha > energia.apagon.hasta) delete energia.apagon;
      const { hogares = 1, industria = 1 } = energia.precio ?? {};
      mesDeCombustiblesDe(partida, id, fecha);
      mesDeResiduosDe(partida, id, fecha);
      mesDeEnergia(estado, fecha, loQueCreceraLaDemanda(estado));
      notarElPrecio(partida, id, estado, { hogares, industria }, fecha);
      avisarDeLaFalta(partida, id, estado, fecha);
      if (!esDelJugador && mes === 1) {
        comoIa(partida, id, estado, fecha, azar);
        precioDeLaIa(partida, id, estado, fecha, azar);
        residuosDeLaIa(partida, id, fecha, azar);
      }
    }
  }
};

// ── Qué hacen los demás países ──

/** Las que se pueden hacer hoy, de la más barata a la más cara. */
export function lasMasBaratas(estado: EstadoConEnergia): TipoCentral[] {
  const { energia } = estado;
  const pais = paisDe(estado, zonasDe(estado));
  const de2010 = energiaDe2010(pais);
  return CENTRALES.filter((tipo) => {
    const p = energia.politica[tipo];
    if (p?.sinPermiso || p?.cierre) return false;
    // (Sin gas que llegue, una central de gas no sirve.)
    if (!hayPara(energia, tipo)) return false;
    if (tipo === 'nuclear') return (de2010?.genera.nuclear ?? 0) > 0 || !!p?.ayuda;
    // (El viento y el sol solos no bastan si falta potencia.)
    return tipo !== 'eolica' && tipo !== 'solar';
  }).sort((a, b) => costeDeNueva(estado, a) - costeDeNueva(estado, b));
}

function comoIa(partida: Partida, pais: string, estado: EstadoE, fecha: string, azar: Azar): void {
  const { energia, economia, presupuesto, mercado, demografia } = estado;
  const pib = Math.max(1, pibNominal(economia));
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pib;
  if (mercado?.quiebra) return;
  if (
    saldo > configRed.ia.saldo &&
    !tutelado(mercado) &&
    hacerUnaLinea(partida, pais, estado, fecha, azar)
  )
    return;
  // Falta potencia: el Estado construye.
  if (energia.margen < I.justo && azar.probabilidad(I.alAnio)) {
    if (saldo > I.saldo && !tutelado(mercado)) {
      for (const que of lasMasBaratas(estado).slice(0, 3)) {
        const region = dondeCabe(estado, que);
        if (region === null) continue;
        const edificios = Math.min(3, maximoDeObra(estado, 'construir', que, region));
        const accion = { tipo: 'construir', que, region, edificios, ritmo: 'normal' } as const;
        if (decidirObra(partida, pais, accion, fecha)) return;
      }
    }
    const [barata] = lasMasBaratas(estado);
    const ayuda = barata && (energia.politica[barata]?.ayuda ?? 0);
    if (barata && ayuda === 0) {
      decidirEnergia(partida, pais, { que: barata, cambio: { ayuda: 1 } }, fecha);
    }
    return;
  }
  // Con dinero, las ayudas a la solar y la eólica; si salen caras, se recortan.
  const paga = costeDeLasAyudas(estado) / pib;
  const conAyuda = CENTRALES.filter((tipo) => energia.politica[tipo]?.ayuda);
  // (Las que ya salen a cuenta con menos.)
  const sobra = conAyuda.find(
    (tipo) =>
      loQueInteresa(estado, tipo, ((energia.politica[tipo]!.ayuda ?? 1) - 1) as NivelAyuda) > 0.9,
  );
  if (sobra && azar.probabilidad(I.sobran)) {
    const ayuda = ((energia.politica[sobra]!.ayuda ?? 1) - 1) as NivelAyuda;
    decidirEnergia(partida, pais, { que: sobra, cambio: { ayuda } }, fecha);
    return;
  }
  if ((paga > I.caras || saldo < 1.4 * I.saldo) && conAyuda.length > 0) {
    if (!azar.probabilidad(I.quita)) return;
    const [que] = [...conAyuda].sort((a, b) => (energia.primas[b] ?? 0) - (energia.primas[a] ?? 0));
    const ayuda = ((energia.politica[que!]!.ayuda ?? 1) - 1) as NivelAyuda;
    decidirEnergia(partida, pais, { que: que!, cambio: { ayuda } }, fecha);
    return;
  }
  const renta = pib / Math.max(1, habitantes(demografia)) / economia.nivelPrecios;
  if (renta > I.rica && saldo > I.saldo && azar.probabilidad(I.ayuda)) {
    const que = azar.probabilidad(0.5) ? 'solar' : 'eolica';
    const ayuda = Math.min(3, (energia.politica[que]?.ayuda ?? 0) + 1) as NivelAyuda;
    decidirEnergia(partida, pais, { que, cambio: { ayuda } }, fecha);
  }
}
/** Una línea nueva, si por las que hay no cabe más o si conviene unirse más a un vecino. */
function hacerUnaLinea(
  partida: Partida,
  pais: string,
  estado: EstadoE,
  fecha: string,
  azar: Azar,
): boolean {
  const { alAnio, fuera } = configRed.ia;
  const pedido =
    (azar.probabilidad(alAnio) ? laLineaQueFalta(estado) : null) ??
    (azar.probabilidad(fuera) ? elVecinoQueFalta(estado, partida.paises) : null);
  if (!pedido) return false;
  const { region, hasta, circuitos: edificios } = pedido;
  const accion = {
    tipo: 'construir',
    que: 'lineas',
    region,
    hasta,
    edificios,
    ritmo: 'normal',
  } as const;
  return !!decidirObra(partida, pais, accion, fecha);
}
/** La región con más gente donde cabe otra central. */
function dondeCabe(estado: EstadoConEnergia, que: TipoCentral): string | null {
  const recurso = recursoDe(paisDe(estado, zonasDe(estado)), que);
  const [mejor] = porRegiones(estado, que)
    .map((r, k) => ({ ...r, va: r.gente * (recurso?.[k] ?? 1) + (r.cap > 0 ? 0.3 : 0) }))
    .filter((r) => maximoDeObra(estado, 'construir', que, r.region) > 0)
    .sort((a, b) => b.va - a.va);
  return mejor?.region ?? null;
}
