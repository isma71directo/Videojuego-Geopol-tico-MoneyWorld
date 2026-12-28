/**
 * Lo que se decide sobre el comercio (Fase 56): enviar una misión comercial a un país para que compre lo de un sector, y el
 * seguro a la exportación, que paga a las empresas cuando un buen cliente deja de comprar. Los demás países hacen lo mismo, y
 * quitan clientes. A quién vende cada uno está en comercio.ts. Parámetros en config/comercio.json. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { ClaseMedida, Grupo } from './aranceles';
import type { Azar } from './azar';
import type { Bien, BienDeSector } from './bienes';
import { bancoDelPais } from './uniones';
import {
  aparteDeLoQueCompra,
  conComercio,
  kilometros,
  loQueLeFalta,
  mesDeComercio,
  mirarElMundo,
  NIVELES_SEGURO,
  parteDe,
  pesaFuera,
  porQueCambia,
  sociosDe,
  type ConComercio,
  type MundoComercio,
  type NivelSeguro,
} from './comercio';
import config from './config/comercio.json';
import type { Contrato, Papel } from './contratos';
import type { Encargo, ProblemaObra, SalidaObra } from './encargos';
import type { HechoAduanas } from './aduanas';
import type { NivelMarca, QuePasa, SalidaEscandalo } from './marcas';
import vecinos from './config/vecinos.json';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import type { CausaDeCorte, Paso, Peaje } from './rutas';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Capitulo, MotivoSancion, NivelSancion } from './libre-comercio';
import type { Partida } from './partida';
import { numeroDe } from './personas';
import { conRamas, encajeDe, FICHAS, RAMAS, sitioDeRama, type Rama } from './ramas';

const { mision: M, seguro: S, lazos: Z, cliente: C, rival: R, ia: I, demanda: D } = config;
const T = M.suerte;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const VECINOS = vecinos as unknown as Readonly<Record<string, string>>;

export type AccionComercio = { mision: { con: string; rama: Rama } } | { seguro: NivelSeguro };

/** Lo que cuenta una noticia del comercio. */
export interface HechoComercio {
  con?: string;
  rama?: Rama;
  /** Lo que se gana o se pierde al año (dólares corrientes). */
  ventas?: number;
  /** La parte de lo que se vende fuera (0 a 1). */
  parte?: number;
  /** Lo que ha cambiado lo que compra el cliente en un año (tanto por uno). */
  cambio?: number;
  /** Si una misión ha salido a medias. */
  medias?: true;
  seguro?: NivelSeguro;
  /** Un contrato (Fase 57), visto desde el país del hecho, o el producto que no se ha querido, y quién lo rompe. */
  contrato?: Pick<Contrato, 'id' | 'bien' | 'cantidad' | 'precio' | 'hasta'> & { papel: Papel };
  bien?: Bien;
  /** Lo que se guarda, se vende o se saca de la reserva, lo que cuesta (dólares corrientes), y si es por una orden. */
  cantidad?: number;
  dinero?: number;
  orden?: true;
  rompe?: string;
  /** Lo que pide el otro sobre un contrato en marcha. */
  cambia?: 'renueva' | 'revisa';
  /** Un canal o un estrecho: por qué se corta, hasta cuándo, si es una amenaza y el peaje. */
  paso?: Paso;
  corte?: { por: CausaDeCorte; hasta: string; cuanto: number };
  amenaza?: true;
  peaje?: Peaje;
  /** Las ofertas que llegan a un concurso (o cuántos se presentan). */
  ofertas?: number;
  /** Quién gana un concurso. */
  quien?: string;
  /** Un arancel, una cuota o una ayuda a la exportación (Fase 57): de qué productos, cómo estaba y cómo queda. */
  grupo?: Grupo;
  medida?: ClaseMedida;
  antes?: number;
  ahora?: number;
  /** La unión aduanera que lo decide, quién lo pide, los votos a favor (y de cuántos) y si sale. */
  union?: string;
  pide?: string;
  votos?: [favor: number, todos: number];
  gana?: boolean;
  /** Un tratado de libre comercio: lo que se propone a la unión, los capítulos cerrados y la ronda. */
  tratado?: true;
  /** Por qué ha cedido un sancionado. */
  motivo?: MotivoSancion;
  hace?: 'abrir' | 'firmar' | 'romper' | 'sancionar';
  capitulos?: Capitulo[];
  ronda?: number;
  /** Una sanción (nivel 0: se quita). */
  sancion?: { de: string; a: string; nivel: 0 | NivelSancion; motivo?: MotivoSancion };
  /** Quién ha denunciado a quién ante la OMC, y el día que cuenta. */
  denuncia?: string;
  fecha?: string;
  /** La fama de un producto (src/sim/marcas.ts): lo que se decide, o el escándalo y cómo acaba. */
  marca?: {
    bien: BienDeSector;
    nivel?: NivelMarca;
    sello?: boolean;
    que?: QuePasa;
    hasta?: string;
    fama?: number;
    salida?: SalidaEscandalo | 'nada';
    cree?: boolean;
  };
  /** Las aduanas (src/sim/aduanas.ts): lo que se decide, un alijo o un caso de sobornos. */
  aduanas?: HechoAduanas;
  /** Un gran encargo de otro país (src/sim/encargos.ts): qué es y lo que vale (dólares de 2010). */
  encargo?: Pick<Encargo, 'id' | 'tipo' | 'vale' | 'anios'> & {
    hasta?: string;
    /** La probabilidad que había de ganarlo. */
    probabilidad?: number;
    /** El problema, lo que cuesta (dólares corrientes), los meses de retraso, lo que se decide y si sale bien. */
    que?: ProblemaObra['que'];
    cuesta?: number;
    meses?: number;
    salida?: SalidaObra | 'nada';
    sale?: boolean;
    /** Lo prestado que no se recupera, si es por un embargo, y si el otro país ha aprendido a hacerlo. */
    pierde?: number;
    embargo?: boolean;
    aprende?: boolean;
  };
}
/** Los sectores que se pueden vender fuera con una misión (el petróleo, el gas y las minas ya tienen su mercado). */
export const RAMAS_QUE_SALEN: readonly Rama[] = RAMAS.filter(
  (r) => FICHAS[r].vende >= 0.2 && r !== 'petroleoGas' && r !== 'mineria',
);
/** Lo que se vende fuera al año (dólares de 2010). */
export const ventasFuera = ({ economia }: Pick<ConComercio, 'economia'>): number =>
  economia.pib * economia.demanda.exportaciones;

// ── Una misión comercial ──

/** De qué depende que salga bien. */
export const SUERTES = [
  'base',
  'encaje',
  'falta',
  'cerca',
  'acuerdo',
  'moneda',
  'saturado',
  'seguida',
  'crisis',
] as const;
export type Suerte = (typeof SUERTES)[number];
export interface PrevisionMision {
  no: 'ya' | 'muchas' | 'pronto' | 'imposible' | null;
  /** Desde cuándo se puede, si es pronto. */
  desde?: string;
  coste: number;
  meses: number;
  /** La probabilidad de que salga bien, y de que salga a medias (0 a 1). */
  bien: number;
  medias: number;
  /** Lo que se vendería de más al año (dólares corrientes) si sale bien. */
  vende: number;
  /** Lo que suma o resta cada cosa a la probabilidad (puntos de 0 a 1). */
  por: Record<Suerte, number>;
}
/** Si hay un acuerdo comercial en vigor entre los dos (el del jugador: Fase 34). */
const hayAcuerdo = (partida: Partida, a: string, b: string): boolean => {
  const yo = partida.jugador.paisId;
  if (a !== yo && b !== yo) return false;
  const otro = a === yo ? b : a;
  return (partida.paises[yo]?.reuniones?.acuerdos ?? []).some(
    (x) => x.pide === 'comercio' && x.con.endsWith(otro) && x.hasta > partida.fecha,
  );
};
export function preverMision(
  partida: Partida,
  pais: string,
  { con, rama }: { con: string; rama: Rama },
  mundo: MundoComercio = mirarElMundo(partida),
): PrevisionMision {
  const estado = partida.paises[pais];
  const otro = partida.paises[con];
  const por = Object.fromEntries(SUERTES.map((s) => [s, 0])) as Record<Suerte, number>;
  const nada = { coste: 0, meses: M.meses, bien: 0, medias: 0, vende: 0, por };
  if (!conComercio(estado) || !conComercio(otro) || con === pais || !RAMAS_QUE_SALEN.includes(rama))
    return { ...nada, no: 'imposible' };
  const { economia, comercio: x } = estado;
  const fuera = ventasFuera(estado);
  const [min, max] = M.limites as [number, number];
  const coste = entre(M.coste * fuera, min, max) * economia.nivelPrecios;
  // Lo que suma y lo que resta.
  const encaje = conRamas(estado) ? encajeDe(pais, estado, rama).nota : 0.5;
  const falta = loQueLeFalta(partida, con, otro)[sitioDeRama(rama)]!;
  const va = porQueCambia(estado, con, mundo);
  const parte =
    (parteDe(pais, con) / 100) * Math.exp(va.compra + aparteDeLoQueCompra(va) - x.piden);
  por.base = T.base;
  por.encaje = T.encaje * (encaje - 0.5);
  por.falta = T.falta * Math.log(falta);
  const [resta, km, menos, mas] = T.lejos as [number, number, number, number];
  por.cerca =
    entre(-resta * Math.log(Math.max(300, kilometros(pais, con)) / km), menos, mas) +
    (VECINOS[pais]?.includes(con) ? T.vecino : 0) +
    (bancoDelPais(pais, partida) === bancoDelPais(con, partida) ? T.moneda : 0);
  por.acuerdo = hayAcuerdo(partida, pais, con) ? T.acuerdo : 0;
  por.moneda = entre(-T.barata * (economia.exterior?.notado ?? 0), -0.15, 0.15);
  por.saturado = -T.saturado * Math.max(0, parte - 0.1);
  por.seguida = -T.seguida * Math.min(3, va.lazos / 0.25);
  por.crisis = entre(T.crisis * (va.compra - mundo.media), -0.2, 0.08);
  const [poco, mucho] = T.limites as [number, number];
  const bien = entre(
    Object.values(por).reduce((n, p) => n + p, 0),
    poco,
    mucho,
  );
  // Cuánto se vendería: más, a quien compra mucho.
  const razon = Math.sqrt(
    (otro.economia.pib * otro.economia.demanda.importaciones) / Math.max(1, fuera),
  );
  const tam = (M.tamano * razon) / (razon + M.tamano - 1);
  // (Donde casi no se vende nada, se empieza por poco.)
  const [veces, algo] = M.nuevo as [number, number];
  const vende = Math.min(
    M.vende * fuera * tam * entre(0.6 + 0.5 * (falta - 0.5), 0.5, 1.3),
    fuera * (veces * parte + algo),
  );
  const pasada = x.pasadas?.[con];
  const desde = pasada && sumarMeses(pasada, M.descanso);
  const no = x.misiones?.some((m) => m.con === con)
    ? 'ya'
    : (x.misiones?.length ?? 0) >= M.aLaVez
      ? 'muchas'
      : desde && desde > partida.fecha
        ? 'pronto'
        : null;
  return {
    no,
    ...(no === 'pronto' ? { desde } : {}),
    coste,
    meses: M.meses,
    bien,
    medias: (1 - bien) * M.medias.sale,
    vende: vende * (pibNominal(economia) / Math.max(1, economia.pib)),
    por,
  };
}
/** Suma unas ventas nuevas (dólares de 2010) a lo que se vende a un país. */
function ganarClientes(
  pais: string,
  estado: ConComercio,
  con: string,
  ventas: number,
  mundo: MundoComercio,
): void {
  const { comercio: x } = estado;
  const por = porQueCambia(estado, con, mundo);
  const tenia =
    ventasFuera(estado) *
    (parteDe(pais, con) / 100) *
    Math.exp(por.compra + aparteDeLoQueCompra(por) - x.piden - x.gana);
  const sube = Math.log(1 + ventas / Math.max(1, tenia));
  // (A quien se vendía muy poco se le puede vender muchas veces más.)
  const tope = Math.max(Z.maximo, parteDe(pais, con) < 0.5 ? 3 * Z.maximo : 0);
  (x.lazos ??= {})[con] = Math.round(1e5 * Math.min(tope, por.lazos + sube)) / 1e5;
}
/** Los países a los que más conviene enviar una misión para un sector: por lo que se espera vender. */
export function mejoresDestinos(
  partida: Partida,
  pais: string,
  rama: Rama,
  cuantos = 5,
  mundo = mirarElMundo(partida),
): { con: string; p: PrevisionMision }[] {
  return Object.keys(partida.paises)
    .map((con) => ({ con, p: preverMision(partida, pais, { con, rama }, mundo) }))
    .filter(({ p }) => p.no === null || p.no === 'muchas')
    .sort((a, b) => espera(b.p) - espera(a.p))
    .slice(0, cuantos);
}
const espera = (p: PrevisionMision): number => p.vende * (p.bien + M.medias.parte * p.medias);
/** Los sectores de un país que mejor se venderían fuera. */
export function mejoresSectores(
  partida: Partida,
  pais: string,
  estado: ConComercio,
  cuantos = 5,
): Rama[] {
  return [...RAMAS_QUE_SALEN]
    .map((rama) => {
      const nota = conRamas(estado) ? encajeDe(pais, estado, rama).nota : 0.5;
      return { rama, n: nota + 0.6 * Math.sqrt(pesaFuera(partida, pais, estado, rama)) };
    })
    .sort((a, b) => b.n - a.n)
    .slice(0, cuantos)
    .map(({ rama }) => rama);
}

// ── El seguro ──

export interface PrevisionSeguro {
  nivel: NivelSeguro;
  /** Lo que cuesta al año aunque no pase nada (dólares corrientes). */
  prima: number;
  /** La parte de una caída que no llega a las empresas. */
  cubre: number;
  /** Si los clientes compran un 10 % menos: lo que se deja de vender y lo que paga el Estado al año (dólares corrientes). */
  pierde: number;
  paga: number;
}
export function preverSeguro(estado: ConComercio): PrevisionSeguro[] {
  const fuera = ventasFuera(estado) * (pibNominal(estado.economia) / estado.economia.pib);
  return NIVELES_SEGURO.map((nivel) => ({
    nivel,
    prima: S.prima[nivel]! * fuera,
    cubre: S.cubre[nivel]!,
    pierde: 0.1 * D.pasa * (1 - S.cubre[nivel]!) * fuera,
    paga: 0.1 * D.pasa * S.cubre[nivel]! * S.paga * fuera,
  }));
}
/** Desde cuándo se puede cambiar el seguro, si aún no se puede. */
export function esperaDelSeguro({ comercio }: ConComercio, fecha: string): string | null {
  const desde = comercio.seguroDesde && sumarMeses(comercio.seguroDesde, S.cada);
  return desde && desde > fecha ? desde : null;
}
/** Lo que cuesta al año el comercio: el seguro y lo que paga cuando los clientes compran menos (dólares de 2010). */
function apuntarGasto(estado: ConComercio): void {
  const { comercio: x, economia, presupuesto } = estado;
  const nivel = x.seguro ?? 0;
  const cae = Math.max(0, -D.pasa * (x.piden - x.normal));
  // (Y lo que cuestan, o dan, los contratos, las ayudas a la exportación y los aranceles especiales: Fase 57.)
  const gasto =
    ventasFuera(estado) * (S.prima[nivel]! + S.cubre[nivel]! * S.paga * cae) +
    (x.cuesta ?? 0) +
    (x.prestigio?.paga ?? 0) +
    (x.aduanas?.paga ?? 0) +
    (x.ayuda ?? 0) -
    (x.recauda ?? 0) -
    (x.rutas?.paga ?? 0);
  if (gasto) {
    x.gasto = Math.round(gasto);
    presupuesto!.transversales.comercio = gasto * economia.nivelPrecios;
  } else {
    delete x.gasto;
    if (presupuesto) delete presupuesto.transversales.comercio;
  }
}

// ── Decidir ──

function anotar(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  comercio: HechoComercio,
  { coste = 0, intensidad = 2, aviso = false } = {},
): Acontecimiento {
  const hecho = anotarDecision(partida, pais, tipo, {
    fecha: partida.fecha,
    coste,
    intensidad,
    comercio,
  });
  if (aviso && pais === partida.jugador.paisId) avisar(partida, hecho, false);
  return hecho;
}
export function decidirComercio(
  partida: Partida,
  pais: string,
  accion: AccionComercio,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !estado.presupuesto) return null;
  const { comercio: x } = estado;
  if ('mision' in accion) {
    const { con, rama } = accion.mision;
    const p = preverMision(partida, pais, { con, rama });
    if (p.no) return null;
    estado.tesoreria -= p.coste;
    const hecho = anotar(partida, pais, 'misionComercial', { con, rama }, { coste: p.coste });
    (x.misiones ??= []).push({
      id: hecho.id,
      con,
      rama,
      desde: partida.fecha,
      hasta: sumarMeses(partida.fecha, M.meses),
      coste: Math.round(p.coste),
    });
    return hecho;
  }
  const { seguro } = accion;
  if (!NIVELES_SEGURO.includes(seguro) || seguro === (x.seguro ?? 0)) return null;
  if (esperaDelSeguro(estado, partida.fecha)) return null;
  if (seguro) x.seguro = seguro;
  else delete x.seguro;
  x.seguroDesde = partida.fecha;
  apuntarGasto(estado);
  return anotar(partida, pais, 'seguroExportacion', { seguro });
}

// ── Cada mes ──

/** Acaban las misiones: bien, a medias o mal. */
function acabarMisiones(
  partida: Partida,
  pais: string,
  estado: ConComercio,
  mundo: MundoComercio,
  azar: Azar,
): void {
  const { comercio: x, economia } = estado;
  const acaban = (x.misiones ?? []).filter((m) => m.hasta <= partida.fecha);
  if (!acaban.length) return;
  x.misiones = x.misiones!.filter((m) => m.hasta > partida.fecha);
  if (!x.misiones.length) delete x.misiones;
  for (const { con, rama } of acaban) {
    const p = preverMision(partida, pais, { con, rama }, mundo);
    (x.pasadas ??= {})[con] = partida.fecha;
    const sale = azar.siguiente();
    const parte = sale < p.bien ? 1 : sale < p.bien + p.medias ? M.medias.parte : 0;
    if (!parte) {
      anotar(partida, pais, 'misionFalla', { con, rama }, { aviso: true });
      continue;
    }
    const ventas = p.vende * parte;
    const precios = pibNominal(economia) / Math.max(1, economia.pib);
    ganarClientes(pais, estado, con, ventas / precios, mundo);
    anotar(
      partida,
      pais,
      'misionLogra',
      { con, rama, ventas, ...(parte < 1 ? { medias: true as const } : {}) },
      { aviso: true },
    );
  }
}
/** Avisa si un buen cliente compra bastante menos que hace un año. */
function mirarACada(partida: Partida, pais: string, estado: ConComercio, mundo: MundoComercio) {
  const { comercio: x } = estado;
  const { fecha } = partida;
  const socios = sociosDe(partida, pais, mundo)!;
  x.serieDesde ??= fecha;
  (x.serie ??= []).push([Math.round(socios.vende / 1e6), Math.round(socios.compra / 1e6)]);
  const antes = x.hace ?? {};
  const grandes = socios.lista.filter((s) => s.vende >= C.pesa * socios.vende);
  for (const { pais: con, vende } of grandes) {
    const cambio = Math.exp((mundo.compra[con] ?? 0) - (antes[con] ?? mundo.compra[con] ?? 0)) - 1;
    const ultimo = x.avisos?.[con];
    if (cambio > -C.cae || (ultimo && sumarMeses(ultimo, C.cada) > fecha)) continue;
    (x.avisos ??= {})[con] = fecha;
    anotar(
      partida,
      pais,
      'clienteCae',
      { con, cambio, parte: vende / socios.vende, ventas: vende * (cambio / (1 + cambio)) },
      { intensidad: 3, aviso: true },
    );
    break;
  }
  // (Cada trimestre se acerca un cuarto a lo de ahora: es, más o menos, lo de hace un año.)
  x.hace = Object.fromEntries(
    grandes.map(({ pais: con }) => {
      const hoy = mundo.compra[con] ?? 0;
      const era = antes[con] ?? hoy;
      return [con, Math.round(1e4 * (era + (hoy - era) / 4)) / 1e4];
    }),
  );
}
/** Los demás países también buscan clientes: una vez al año, algunos. */
function buscarClientes(
  partida: Partida,
  pais: string,
  estado: ConComercio,
  mundo: MundoComercio,
  azar: Azar,
): void {
  const { comercio: x } = estado;
  // El seguro, los países a los que les va bien y venden mucho fuera.
  const cubre: NivelSeguro =
    numeroDe(`${pais}-seguro`) % 100 < 100 * I.seguro && estado.economia.demanda.exportaciones > 0.2
      ? 1
      : 0;
  if (cubre) x.seguro = cubre;
  if (!azar.probabilidad(I.mision)) return;
  const [rama] = azar.barajar([...mejoresSectores(partida, pais, estado, 4)]);
  const socios = sociosDe(partida, pais, mundo)!.lista.slice(0, 12);
  const con = socios[Math.floor(azar.siguiente() * socios.length)]?.pais;
  if (!rama || !con) return;
  const p = preverMision(partida, pais, { con, rama }, mundo);
  if (p.no || estado.tesoreria < 4 * p.coste) return;
  estado.tesoreria -= p.coste;
  (x.pasadas ??= {})[con] = partida.fecha;
  if (azar.siguiente() >= p.bien) return;
  const yo = partida.jugador.paisId;
  const propio = partida.paises[yo];
  const precios = pibNominal(estado.economia) / Math.max(1, estado.economia.pib);
  ganarClientes(pais, estado, con, p.vende / precios, mundo);
  if (!conComercio(propio) || con === yo) return;
  // Si es un buen cliente del jugador, se entera.
  const suyos = sociosDe(partida, yo, mundo)!;
  const vendia = suyos.lista.find((s) => s.pais === con)?.vende ?? 0;
  const despues = sociosDe(partida, yo)!.lista.find((s) => s.pais === con)?.vende ?? 0;
  const quita = vendia - despues;
  const clave = `rival-${con}`;
  const ultimo = propio.comercio.avisos?.[clave];
  if (quita < R.quita * suyos.vende || (ultimo && sumarMeses(ultimo, R.cada) > partida.fecha))
    return;
  (propio.comercio.avisos ??= {})[clave] = partida.fecha;
  anotar(partida, pais, 'rivalGana', { con, rama, ventas: -quita });
}

export const sistemaComercio: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    const mundo = mirarElMundo(partida);
    const mes = Number(fecha.slice(5, 7));
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conComercio(estado)) continue;
      acabarMisiones(partida, pais, estado, mundo, azar);
      const suyo = pais === partida.jugador.paisId;
      if (suyo && mes % 3 === 1) mirarACada(partida, pais, estado, mundo);
      if (!suyo && numeroDe(pais) % 12 === mes % 12) {
        buscarClientes(partida, pais, estado, mundo, azar);
      }
      mesDeComercio(pais, estado, mundo);
      apuntarGasto(estado);
    }
  }
};
