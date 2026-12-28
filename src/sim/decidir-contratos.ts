/**
 * Lo que se decide sobre los contratos con otros países (Fase 57): proponerlos, aceptar o rechazar lo que ofrecen, qué hacer si
 * no se puede entregar y romperlos. El otro país mira si le conviene: el precio, lo que necesita o lo que le sobra, la
 * distancia, su opinión del Gobierno y si se cumplieron los contratos anteriores. Si duda, pide otro precio.
 *
 * Lo que pasa cada mes está en contratos.ts. Motor puro, sin interfaz; los parámetros, en config/contratos.json.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import {
  BIENES,
  enSuMercado,
  faltaEnElMundo,
  grupoDe,
  loQueHay,
  loQueHayDe,
  loQueSePreve,
  pesaDe,
  precioDeHoy,
  tendenciaDe,
  type Bien,
  type LoQueHay,
} from './bienes';
import { conCombustibles, loQueCabe } from './combustibles';
import { enBarcos } from './combustibles-2010';
import { conComercio, kilometros, type ConComercio } from './comercio';
import config from './config/contratos.json';
import {
  alFinal,
  cambiarFama,
  comprometido,
  contratosDelPais,
  deMedia,
  desdeQueSeAcordo,
  enVigor,
  famaDe,
  frenteAHoy,
  loQuePaga,
  mesDeContratos,
  ventasNuevas,
  type ComoSePaga,
  type Condiciones,
  type Contrato,
  type OfertaDeContrato,
  type Papel,
} from './contratos';
import type { HechoComercio } from './decidir-comercio';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { sumarDias, sumarMeses } from './efectos';
import { mapaDe } from './libre-comercio';
import { loImpideUnLimite } from './limites';
import type { Sistema } from './motor';
import {
  apuroDe,
  dejarDePagar,
  interesDe,
  liquidar,
  loQueGustaElPago,
  mesDePago,
  pagarAlFirmar,
  preverPago,
  quienDebe,
  riesgoDelMes,
  type PrevisionPago,
} from './pagos-contratos';
import type { Partida } from './partida';
import { idDelLider, opinionDe, personajeDe } from './personajes';
import { apuntarEntre, opinionEntre } from './relaciones';
import { numeroDe } from './personas';
import { cambiaPorMarca } from './marcas';
import { loQueAyuda } from './secretos';

const { limites: L, interes: I, romper: R, ofertas: O, ia: A, revisar: V } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const ANIOS_DE_CONTRATO: readonly number[] = L.anios;
export const CAMBIO_DE_PRECIO = L.precio as [min: number, max: number];
export const CRECE_CADA_ANIO: readonly number[] = config.condiciones.crece;
export interface PideContrato extends Condiciones, ComoSePaga {
  con: string;
  bien: Bien;
  /** Lo que haría el país que lo propone. */
  papel: Papel;
  cantidad: number;
  precio: number;
  anios: number;
  /** El contrato en marcha que se renueva o se cambia. */
  cambia?: string | undefined;
}
export type AccionContratos =
  | { propone: PideContrato }
  /** Acepta o rechaza una oferta (o la respuesta a una propia). */
  | { acepta: string }
  | { rechaza: string }
  /** Qué hacer si no se puede entregar todo. */
  | { siFalta: { id: string; compra: boolean } }
  | { rompe: string };

// ── Lo que se prevé ──

/** Lo que le importa al otro país. */
export const INTERESES = [
  'base',
  'precio',
  'necesita',
  'cantidad',
  'lejos',
  'opinion',
  'fama',
  'secretos',
  'marca',
  'anios',
  'tendencia',
  'tipo',
  'exclusivo',
  'pago',
  'ahora',
  'historia',
] as const;
export type Interes = (typeof INTERESES)[number];
export interface PrevisionContrato {
  no:
    | 'imposible'
    | 'embargo'
    | 'ya'
    | 'muchos'
    | 'espera'
    | 'sinPaso'
    | 'noTiene'
    | 'pequeno'
    | 'exclusivo'
    | 'limite'
    | 'otros'
    | 'pronto'
    | 'sinDinero'
    | 'otroSinDinero'
    | 'cambio'
    | null;
  /** Desde cuándo se puede volver a proponer. */
  desde?: string;
  /** Lo que tienen los dos, y lo que tiene ya vendido quien vende. */
  vendedor: LoQueHay;
  comprador: LoQueHay;
  vendido: number;
  /** Lo que se prevé que haga de más al año quien vende, lo que sobra sin comprometer y lo más que se puede acordar. */
  preve: number;
  libre: number;
  maximo: number;
  /** Lo que se entregaría el último año. */
  ultima: number;
  /** Lo que le interesa al otro (0 a 100), los puntos que da cada 1 % de precio, por qué y lo que se espera que conteste. */
  interes: number;
  porPrecio: number;
  por: Record<Interes, number>;
  responde: 'si' | 'duda' | 'no';
  /** Lo que vale al año, y lo que se paga de más o de menos que al precio de hoy (dólares de 2010). */
  vale: number;
  frente: number;
  /** Lo que se vende de más gracias a él (dólares de 2010 al año) y la parte de lo que gasta quien compra. */
  nuevas: number;
  cubre: number;
  /** Lo que se mueve si no se paga al recibirlo, o lo que se da a cambio. */
  pago?: PrevisionPago | undefined;
  cambio?: { bien: Bien; cantidad: number; p: PrevisionContrato } | undefined;
}
const claveDe = (con: string, bien: Bien, papel: Papel): string => `${con}-${bien}-${papel}`;
/** Lo que cabe del gas que se quiere traer (en su unidad); lo demás se puede llevar siempre. */
function loQueCabeDe(partida: Partida, bien: Bien, vende: string, compra: string): number {
  if (bien !== 'gas') return Infinity;
  const estado = partida.paises[compra];
  if (!conCombustibles(estado)) return 0;
  const { tubos, barcos } = loQueCabe(estado, compra);
  const twh = (tubos[vende] ?? 0) + Math.min(barcos, Math.max(0, enBarcos(vende)));
  return twh / enSuMercado('gas', 1);
}
/** Lo que un país piensa de otro (0 a 100); del Gobierno del jugador, lo que piensa su líder. */
function opinionDeOtro(partida: Partida, pais: string, otro: string): number {
  if (pais !== partida.jugador.paisId) return opinionEntre(partida, pais, otro);
  const lider = personajeDe(partida, idDelLider(otro));
  return lider ? opinionDe(partida, lider) : 50;
}
export function preverContrato(
  partida: Partida,
  pais: string,
  pide: PideContrato,
): PrevisionContrato {
  const { con, bien, papel, cantidad, precio, anios, tipo, crece = 0, exclusivo, cambia } = pide;
  const { pago, aCambio } = pide;
  const [vende, compra] = papel === 'vende' ? [pais, con] : [con, pais];
  const [estado, otro] = [partida.paises[pais], partida.paises[con]];
  // El que se cambia no cuenta: el nuevo ocupa su sitio.
  const viejo = cambia
    ? partida.contratos?.find(
        (c) => c.id === cambia && c.bien === bien && c.vende === vende && c.compra === compra,
      )
    : undefined;
  const ultima = alFinal(cantidad, anios, crece);
  const media = deMedia(cantidad, anios, crece);
  const vendedor = loQueHay(partida, vende, bien);
  const comprador = loQueHay(partida, compra, bien);
  const suya = viejo?.cantidad ?? 0;
  const vendido = comprometido(partida, vende, bien, 'vende') - suya;
  const comprado = comprometido(partida, compra, bien, 'compra') - suya;
  const preve = loQueSePreve(partida, vende, bien, anios, vendedor);
  const libre = Math.max(0, vendedor.sobra - vendido);
  const cabe = loQueCabeDe(partida, bien, vende, compra);
  // Si se paga con otro producto, es otro contrato que vale lo mismo.
  const cambio =
    pago === 'trueque' && aCambio && aCambio !== bien
      ? laVuelta(partida, pais, { ...pide, aCambio })
      : undefined;
  const maximo = Math.max(
    0,
    Math.min(
      cambio ? (cambio.p.maximo * precioDeHoy(partida, cambio.bien)) / precio : Infinity,
      vendedor.hace + preve + vendedor.guarda / Math.max(1, anios) - vendido,
      comprador.gasta - comprado,
      cabe - comprado,
    ),
  );
  const por = Object.fromEntries(INTERESES.map((i) => [i, 0])) as Record<Interes, number>;
  const hoy = precioDeHoy(partida, bien);
  const nada = {
    vendedor,
    comprador,
    vendido,
    preve,
    libre,
    maximo,
    ultima,
    interes: 0,
    porPrecio: I.precio,
    por,
    responde: 'no' as const,
    vale: cantidad * precio,
    frente: 0,
    nuevas: 0,
    cubre: 0,
    cambio,
  };
  const [abajo, arriba] = CAMBIO_DE_PRECIO;
  if (
    !conComercio(estado) ||
    !conComercio(otro) ||
    con === pais ||
    !ANIOS_DE_CONTRATO.includes(anios) ||
    !CRECE_CADA_ANIO.includes(crece) ||
    (cambia !== undefined && (!viejo || viejo.pareja || pago)) ||
    (pago === 'trueque' && !cambio) ||
    !(cantidad > 0 && precio > 0) ||
    precio < hoy * (1 + abajo) - 1e-9 * hoy ||
    precio > hoy * (1 + arriba) + 1e-9 * hoy
  )
    return { ...nada, no: 'imposible' };
  if (mapaDe(partida).entre(pais, con).embargo) return { ...nada, no: 'embargo' };
  // Lo que le interesa al otro.
  por.base = I.base;
  const aFavor = papel === 'vende' ? 1 - precio / hoy : precio / hoy - 1;
  por.precio = 100 * I.precio * aFavor;
  if (papel === 'vende') {
    // Quien compra mira si lo necesita y cuánto es de lo que trae de fuera.
    const [si, no] = I.necesita as [number, number];
    const trae = comprador.compra;
    por.necesita =
      (trae > 0 ? si * Math.min(1, trae / Math.max(1e-9, comprador.gasta) / 0.5) : no) +
      I.falta * faltaEnElMundo(partida, bien);
    const [parte, resta] = I.mucho as [number, number];
    por.cantidad = -resta * Math.max(0, (media + comprado) / Math.max(1e-9, trae) - parte);
  } else {
    // Quien vende, si le sobra.
    const [si, no] = I.sobra as [number, number];
    por.necesita = media <= libre ? si : si + (no * (media - libre)) / Math.max(1e-9, media);
    por.necesita -= 0.6 * I.falta * faltaEnElMundo(partida, bien);
    // (Tampoco quiere atarse a un solo cliente.)
    const [parte, resta] = I.mucho as [number, number];
    const suyo = Math.max(1e-9, vendedor.sobra);
    por.cantidad = -0.5 * resta * entre(media / suyo - parte, 0, 1);
  }
  const [cuesta, km] = I.lejos as [number, number];
  por.lejos = entre(
    -cuesta * pesaDe(bien) * Math.log2(Math.max(500, kilometros(vende, compra)) / km),
    -12,
    8,
  );
  por.opinion = I.opinion * (opinionDeOtro(partida, pais, con) - 50);
  por.fama = -I.fama * (1 - famaDe(estado));
  // (Los agentes del servicio secreto saben lo que quiere: Fase 60.)
  por.secretos = loQueAyuda(partida, pais, con, 'contrato');
  // (Por un producto con más fama se paga más.)
  por.marca =
    100 * I.precio * cambiaPorMarca(partida, vende, bien).precio * (papel === 'vende' ? 1 : -1);
  por.anios = -I.anios * Math.max(0, anios - 3);
  // (Si el precio está subiendo, quien vende prefiere esperar, y quien compra se da prisa.)
  // Con un precio que sigue al del mundo, da igual; con un mínimo y un máximo, importa la mitad.
  const importa = tipo === 'mercado' ? 0 : tipo === 'tope' ? 0.5 : 1;
  por.tendencia =
    importa *
    entre(I.tendencia * tendenciaDe(partida, bien) * (papel === 'vende' ? 1 : -1), -10, 10);
  por.tipo = tipo ? I.tipo[tipo] : 0;
  if (exclusivo) {
    // Atarse a uno solo conviene si es quien compra (o quien vende) casi todo.
    const [si, no, desde] = I.exclusivo as [number, number, number];
    const todo = papel === 'vende' ? comprador.compra : vendedor.sobra;
    por.exclusivo = (si + no) * Math.min(1, media / Math.max(1e-9, todo) / desde) - no;
  }
  const { nivelPrecios } = estado.economia;
  const previsto = preverPago(partida, pais, {
    ...{ con, papel, pago, anios },
    vale: cantidad * precio * nivelPrecios,
  });
  por.pago = loQueGustaElPago(partida, pais, con, papel, pago);
  let porPrecio = I.precio;
  if (viejo) {
    const [cada, mas, menos] = V.historia as [number, number, number];
    por.historia = viejo.malos
      ? menos
      : Math.min(mas, cada * aniosEntre(viejo.firma, partida.fecha));
    // Mientras le quede tiempo, no quiere perder frente a lo que ya tiene.
    if (viejo.hasta > sumarMeses(partida.fecha, V.renueva)) {
      const queda = Math.min(1, aniosEntre(partida.fecha, viejo.hasta) / 2);
      const cambio = Math.abs(desdeQueSeAcordo(partida, viejo)) > V.mucho ? 0.5 : 1;
      const cada100 = V.ahora * queda * cambio;
      const gana = ((papel === 'vende' ? 1 : -1) * (loQuePaga(partida, viejo) - precio)) / hoy;
      por.ahora = 100 * cada100 * gana;
      porPrecio += cada100;
    }
  }
  if (cambio) {
    // (Mira los dos a la vez: lo que le sobra puede compensar lo que no le hace falta.)
    const solo = INTERESES.reduce((n, i) => n + por[i], 0);
    const [no, si] = config.pagos.trueque as [number, number];
    por.pago = (cambio.p.interes - solo) / 2 + no + si * apuroDe(partida, con);
  }
  for (const i of INTERESES) por[i] = entre(por[i], -80, 80);
  const interes = entre(
    INTERESES.reduce((n, i) => n + por[i], 0),
    0,
    100,
  );
  const rechazo = estado.comercio.rechazos?.[claveDe(con, bien, papel)];
  const suyos = (partida.contratos ?? []).filter((c) => c.vende === pais || c.compra === pais);
  // Los de ese producto que ya tienen los dos con otros.
  const conOtros = (partida.contratos ?? []).filter(
    (c) => c !== viejo && c.bien === bien && (c.vende === vende || c.compra === compra),
  );
  const no = ((): PrevisionContrato['no'] => {
    if (vendedor.hace + (papel === 'vende' ? preve : 0) <= 0) return 'noTiene';
    if (cabe < cantidad * 0.999 && cabe - comprado <= 0) return 'sinPaso';
    if (viejo) {
      if (viejo.firma > sumarMeses(partida.fecha, -V.antes)) return 'pronto';
    } else {
      if (conOtros.some((c) => c.vende === vende && c.compra === compra)) return 'ya';
      if (suyos.length >= L.cuantos) return 'muchos';
    }
    if (loImpideUnLimite(partida, vende, compra, bien)) return 'limite';
    if (conOtros.some((c) => c.exclusivo)) return 'exclusivo';
    if (exclusivo && conOtros.length) return 'otros';
    if (rechazo && rechazo > partida.fecha) return 'espera';
    if (cambio?.p.no && cambio.p.no !== 'espera' && cambio.p.no !== 'pequeno') return 'cambio';
    if (ultima > maximo * 1.0001) return 'imposible';
    if (previsto && previsto.alFirmar < 0 && estado.tesoreria < -previsto.alFirmar)
      return 'sinDinero';
    if (previsto && previsto.alFirmar > 0 && otro.tesoreria < previsto.alFirmar)
      return 'otroSinDinero';
    return cantidad * precio < L.minimo ? 'pequeno' : null;
  })();
  return {
    ...nada,
    no,
    ...(rechazo && rechazo > partida.fecha ? { desde: rechazo } : {}),
    interes,
    porPrecio,
    por,
    pago: previsto,
    responde: interes >= I.firma ? 'si' : interes >= I.duda ? 'duda' : 'no',
    frente: frenteAHoy(partida, pide),
    nuevas: ventasNuevas(partida, { bien, vende, compra, cantidad, exclusivo }),
    cubre: cantidad / Math.max(1e-9, comprador.gasta),
  };
}

/** Lo que se da a cambio de un producto: otro contrato al revés, que vale lo mismo al precio de hoy. */
function laVuelta(
  partida: Partida,
  pais: string,
  { con, papel, cantidad, precio, anios, crece, aCambio }: PideContrato & { aCambio: Bien },
): { bien: Bien; cantidad: number; p: PrevisionContrato; pide: PideContrato } {
  const hoy = precioDeHoy(partida, aCambio);
  const pide: PideContrato = {
    ...{ con, bien: aCambio, papel: papel === 'vende' ? 'compra' : 'vende' },
    ...{ cantidad: (cantidad * precio) / hoy, precio: hoy, anios, crece },
  };
  return { bien: aCambio, cantidad: pide.cantidad, p: preverContrato(partida, pais, pide), pide };
}
/** Con qué productos se podría pagar: lo que le sobra a uno y compra el otro, de más a menos conveniente. */
export function conQuePagar(partida: Partida, pais: string, pide: PideContrato, n = 5): Bien[] {
  const alReves: Papel = pide.papel === 'vende' ? 'compra' : 'vende';
  // (Los servicios no se cambian por productos.)
  if (grupoDe(pide.bien) === 'servicios') return [];
  return queContratar(partida, pais, alReves, 24)
    .filter(({ bien }) => bien !== pide.bien && grupoDe(bien) !== 'servicios')
    .map(({ bien }) => ({
      bien,
      ...laVuelta(partida, pais, { ...pide, aCambio: bien, cantidad: 0 }).p,
    }))
    .map((x) => ({ bien: x.bien, cabe: x.maximo * precioDeHoy(partida, x.bien) }))
    .filter(({ cabe }) => cabe >= L.minimo)
    .map(({ bien, cabe }) => {
      const cantidad = Math.min(pide.cantidad, (0.98 * cabe) / pide.precio);
      const { p } = laVuelta(partida, pais, { ...pide, aCambio: bien, cantidad });
      const parte = cantidad / Math.max(1e-9, pide.cantidad);
      return { bien, no: p.no, vale: p.interes * Math.min(1, 0.4 + parte) };
    })
    .filter(({ no }) => !no || no === 'espera' || no === 'pequeno')
    .sort((a, b) => b.vale - a.vale)
    .slice(0, n)
    .map(({ bien }) => bien);
}

// ── Decidir ──

const aniosEntre = (de: string, a: string): number =>
  Math.max(0, (Date.parse(a) - Date.parse(de)) / (365.25 * 864e5));
/** Lo que cambia la respuesta según el día (puntos). */
export const humorDe = (partida: Partida, con: string, bien: Bien): number =>
  I.humor *
  ((numeroDe(`${partida.semilla}-${con}-${bien}-${partida.fecha.slice(0, 7)}`) % 201) / 100 - 1);
export const conDatos = (partida: Partida, pais: string): ConComercio | null => {
  const estado = partida.paises[pais];
  return conComercio(estado) && estado.presupuesto ? estado : null;
};
export const datosDelContrato = (
  c: Pick<Contrato, 'id' | 'bien' | 'vende' | 'compra' | 'cantidad' | 'precio' | 'hasta'>,
  pais: string,
): HechoComercio => ({
  con: c.vende === pais ? c.compra : c.vende,
  contrato: {
    id: c.id,
    bien: c.bien,
    papel: c.vende === pais ? 'vende' : 'compra',
    cantidad: c.cantidad,
    precio: c.precio,
    hasta: c.hasta,
  },
});
export function anotar(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  comercio: HechoComercio,
  { coste = 0, intensidad = 2, aviso = false, importante = false, popularidad = 0 } = {},
): Acontecimiento {
  const hecho = anotarDecision(partida, pais, tipo, {
    fecha: partida.fecha,
    coste,
    intensidad,
    comercio,
    ...(popularidad ? { popularidad } : {}),
  });
  if (aviso && pais === partida.jugador.paisId) avisar(partida, hecho, importante);
  return hecho;
}
/** El contrato queda acordado: se firma unas semanas después. Si cambia uno que ya hay, vale desde hoy. */
export function acordar(
  partida: Partida,
  pais: string,
  pide: PideContrato,
  dias?: number,
): Contrato {
  const { con, bien, papel, cantidad, precio, anios, tipo, crece, exclusivo, cambia } = pide;
  const mundo = precioDeHoy(partida, bien);
  const pactado = {
    cantidad: Number(cantidad.toPrecision(6)),
    precio: Number(precio.toPrecision(6)),
    mundo: Number(mundo.toPrecision(6)),
    ...(tipo ? { tipo, prima: Number((precio / mundo - 1).toFixed(5)) } : {}),
    ...(crece ? { crece } : {}),
    ...(exclusivo ? { exclusivo } : {}),
  };
  const viejo = cambia ? partida.contratos?.find((c) => c.id === cambia) : undefined;
  if (viejo) {
    const { id, vende, compra, firma, siFalta, pago, debe, interes } = viejo;
    const c: Contrato = {
      id,
      bien,
      vende,
      compra,
      ...pactado,
      // (Se sigue sabiendo desde cuándo se cumple; la cantidad crece en el aniversario de la firma.)
      firma,
      hasta: sumarMeses(partida.fecha, 12 * anios),
      ...(siFalta ? { siFalta } : {}),
      // (Lo que se debía se sigue pagando hasta el nuevo final.)
      ...(pago ? { pago } : {}),
      ...(debe ? { debe } : {}),
      ...(interes ? { interes } : {}),
    };
    partida.contratos = partida.contratos!.map((x) => (x === viejo ? c : x));
    return c;
  }
  const [vende, compra] = papel === 'vende' ? [pais, con] : [con, pais];
  const [min, max] = L.firma as [number, number];
  const n = numeroDe(`${partida.semilla}-${vende}-${compra}-${bien}-${partida.fecha}`);
  const espera = dias ?? min + (n % (max - min));
  const firma = sumarDias(partida.fecha, espera);
  const c: Contrato = {
    id: `t${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    bien,
    vende,
    compra,
    ...pactado,
    firma,
    hasta: sumarMeses(firma, 12 * anios),
    ...(pide.pago ? { pago: pide.pago } : {}),
    ...(pide.pago === 'credito' ? { interes: interesDe(partida, compra) } : {}),
  };
  partida.contratos = [...(partida.contratos ?? []), c];
  if (pide.pago === 'trueque' && pide.aCambio) {
    const vuelta = laVuelta(partida, pais, { ...pide, aCambio: pide.aCambio });
    const otro = acordar(partida, pais, vuelta.pide, espera);
    Object.assign(otro, { pago: 'trueque', pareja: c.id });
    c.pareja = otro.id;
  }
  return c;
}
/** Lo que se da a cambio en un trueque se cuenta una sola vez. */
const esLaVuelta = (c: Contrato): boolean =>
  c.pareja !== undefined && Number(c.pareja.slice(1)) < Number(c.id.slice(1));
/** Con qué se paga, si es con otro producto. */
export const aCambioDe = (
  partida: Pick<Partida, 'contratos'>,
  c: Contrato,
): Contrato | undefined =>
  c.pareja ? partida.contratos?.find((x) => x.id === c.pareja) : undefined;
/** Quita un contrato, y el que va con él. */
function quitar(partida: Partida, c: Contrato): void {
  partida.contratos = (partida.contratos ?? []).filter((y) => y !== c && y.id !== c.pareja);
  if (!partida.contratos.length) delete partida.contratos;
}
const recordar = (
  partida: Partida,
  pais: string,
  con: string,
  tipo: 'contrato' | 'contratoRoto' | 'revisionNo',
  parte = 1,
): void => {
  const { puntos, meses } = config.recuerdos[tipo];
  apuntarEntre(partida, pais, con, { tipo, puntos: puntos * parte, meses });
};
/** El precio con el que el otro aceptaría, si lo hay. */
export function precioQueAcepta(
  partida: Partida,
  pide: PideContrato,
  interes: number,
  porPrecio = I.precio,
): number | null {
  const hoy = precioDeHoy(partida, pide.bien);
  const falta = (I.firma + 1.5 - interes) / (100 * porPrecio);
  const signo = pide.papel === 'vende' ? -1 : 1;
  const precio = Math.round(200 * (pide.precio / hoy + signo * falta)) / 200;
  const [min, max] = CAMBIO_DE_PRECIO;
  return precio >= 1 + min && precio <= 1 + max ? precio * hoy : null;
}

export function decidirContratos(
  partida: Partida,
  pais: string,
  accion: AccionContratos,
): Acontecimiento | Contrato | OfertaDeContrato | true | null {
  const estado = conDatos(partida, pais);
  if (!estado) return null;
  const { comercio: x } = estado;
  if ('propone' in accion) return proponer(partida, pais, estado, accion.propone);
  if ('acepta' in accion || 'rechaza' in accion) {
    const id = 'acepta' in accion ? accion.acepta : accion.rechaza;
    const oferta = x.ofertas?.find((o) => o.id === id);
    if (!oferta || oferta.hasta <= partida.fecha) return null;
    const acepta = 'acepta' in accion;
    if (acepta) {
      const p = preverContrato(partida, pais, oferta);
      if (impideAceptar(p)) return null;
      if (oferta.cantidad > Math.max(p.maximo, 0) * 1.2) return null;
    }
    quitarOferta(estado, id);
    if (!acepta) {
      decirQueNo(partida, pais, oferta, true);
      return true;
    }
    // (Al elegir una de las que llegan a un concurso, las demás se retiran.)
    if (oferta.concurso) {
      for (const o of x.ofertas ?? [])
        if (o.concurso === oferta.concurso) quitarOferta(estado, o.id);
    }
    const c = acordar(partida, pais, oferta);
    anotar(
      partida,
      pais,
      oferta.cambia ? 'contratoCambia' : 'contratoAcordado',
      datosDelContrato(c, pais),
    );
    return c;
  }
  const id = 'rompe' in accion ? accion.rompe : accion.siFalta.id;
  const c = partida.contratos?.find((y) => y.id === id && (y.vende === pais || y.compra === pais));
  if (!c) return null;
  if ('siFalta' in accion) {
    if (c.vende !== pais || (c.siFalta === 'comprar') === accion.siFalta.compra) return null;
    if (accion.siFalta.compra) c.siFalta = 'comprar';
    else delete c.siFalta;
    return true;
  }
  return romper(partida, pais, estado, c);
}
/** Lo que ofrecieron se respeta aunque ya no les convenga tanto o el precio haya cambiado. */
export const impideAceptar = ({ no }: Pick<PrevisionContrato, 'no'>): boolean =>
  no !== null && no !== 'espera' && no !== 'imposible' && no !== 'pronto';
/** Lo que pierde el otro al año con el precio acordado, frente al del mundo (tanto por uno). */
function loQuePierdeElOtro(partida: Partida, c: Contrato, pais: string): number {
  const frente = loQuePaga(partida, c) / precioDeHoy(partida, c.bien) - 1;
  return c.vende === pais ? frente : -frente;
}
/** Si se rechaza revisar un contrato, el otro lo recuerda y, si pierde mucho, puede romperlo. */
function decirQueNo(
  partida: Partida,
  pais: string,
  { cambia, con }: OfertaDeContrato,
  rompe: boolean,
): void {
  const c = cambia ? partida.contratos?.find((x) => x.id === cambia) : undefined;
  if (!c || c.hasta <= sumarMeses(partida.fecha, V.avisa)) return;
  recordar(partida, pais, con, 'revisionNo');
  const [desde, parte] = V.rompe as [number, number];
  const otro = conDatos(partida, con);
  const suerte = (numeroDe(`${partida.semilla}-${c.id}-${partida.fecha}`) % 100) / 100;
  if (rompe && otro && loQuePierdeElOtro(partida, c, pais) > desde && suerte < parte)
    romper(partida, con, otro, c);
}
const quitarOferta = ({ comercio: x }: ConComercio, id: string): void => {
  x.ofertas = x.ofertas!.filter((o) => o.id !== id);
  if (!x.ofertas.length) delete x.ofertas;
};
function proponer(
  partida: Partida,
  pais: string,
  estado: ConComercio,
  pide: PideContrato,
): Contrato | OfertaDeContrato | true | null {
  if (!BIENES.includes(pide.bien)) return null;
  const p = preverContrato(partida, pais, pide);
  if (p.no) return null;
  const { comercio: x } = estado;
  const interes = p.interes + humorDe(partida, pide.con, pide.bien);
  if (interes >= I.firma) {
    const c = acordar(partida, pais, pide);
    // (Lo que pedían sobre ese contrato ya no vale.)
    for (const o of x.ofertas ?? [])
      if (pide.cambia && o.cambia === pide.cambia) quitarOferta(estado, o.id);
    anotar(
      partida,
      pais,
      pide.cambia ? 'contratoCambia' : 'contratoAcordado',
      datosDelContrato(c, pais),
    );
    return c;
  }
  (x.rechazos ??= {})[claveDe(pide.con, pide.bien, pide.papel)] = sumarMeses(
    partida.fecha,
    I.espera,
  );
  const precio = interes >= I.duda ? precioQueAcepta(partida, pide, interes, p.porPrecio) : null;
  if (precio === null) {
    anotar(partida, pais, 'contratoNo', { con: pide.con, bien: pide.bien });
    return true;
  }
  const { cambia, ...lo } = pide;
  const contra: OfertaDeContrato = {
    ...lo,
    ...(cambia ? { cambia } : {}),
    id: `o${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    precio,
    hasta: sumarDias(partida.fecha, O.dias),
  };
  x.ofertas = [...(x.ofertas ?? []), contra];
  return contra;
}
/** Lo que se paga por romper un contrato (dólares de 2010). */
export function loQueCuestaRomper(c: Contrato, fecha: string): number {
  if (c.firma > fecha) return 0;
  const quedan = (Date.parse(c.hasta) - Date.parse(fecha)) / (365.25 * 864e5);
  return R.paga * c.cantidad * c.precio * Math.min(1, Math.max(0, quedan));
}
function romper(partida: Partida, pais: string, estado: ConComercio, c: Contrato): Acontecimiento {
  const con = c.vende === pais ? c.compra : c.vende;
  const paga = loQueCuestaRomper(c, partida.fecha) * estado.economia.nivelPrecios;
  const firmado = c.firma <= partida.fecha;
  // (Lo que se debía se paga entero.)
  liquidar(partida, c);
  quitar(partida, c);
  estado.tesoreria -= paga;
  const otro = partida.paises[con];
  if (otro) otro.tesoreria += paga;
  cambiarFama(estado, -(firmado ? R.fama : R.fama / 3));
  // (Si lo rompe el otro, el país del jugador no tiene la culpa: su relación baja menos.)
  const culpa = con === partida.jugador.paisId ? 0.3 : 1;
  recordar(partida, pais, con, 'contratoRoto', (firmado ? 1 : 0.4) * culpa);
  const hecho = anotar(
    partida,
    pais,
    'contratoRoto',
    { ...datosDelContrato(c, pais), rompe: pais },
    { coste: paga, intensidad: 3 },
  );
  // (Si lo rompe el otro, el jugador se entera.)
  if (con === partida.jugador.paisId) {
    anotar(
      partida,
      con,
      'contratoRoto',
      { ...datosDelContrato(c, con), rompe: pais, ventas: paga },
      { intensidad: 3, aviso: true, importante: true },
    );
  }
  return hecho;
}

// ── Lo que se propone primero ──

export interface Sugerencia {
  bien: Bien;
  papel: Papel;
  /** Lo que vale al año lo que sobra o lo que se trae de fuera, sin lo que ya está en un contrato (dólares de 2010). */
  vale: number;
}
/** Lo que más le conviene vender o comprar a un país, por lo que vale. */
export function queContratar(partida: Partida, pais: string, papel: Papel, n = 5): Sugerencia[] {
  return [...loQueHayDe(partida, pais)]
    .map(([bien, hay]) => ({
      bien,
      papel,
      vale:
        precioDeHoy(partida, bien) *
        Math.max(
          0,
          (papel === 'vende' ? hay.sobra : hay.compra) - comprometido(partida, pais, bien, papel),
        ),
    }))
    .filter(({ vale }) => vale > 10 * L.minimo)
    .sort((a, b) => b.vale - a.vale)
    .slice(0, n);
}
export interface Candidato {
  con: string;
  cantidad: number;
  p: PrevisionContrato;
}
/** Los países con los que más conviene, y una cantidad razonable: al precio de hoy y por esos años. */
export function conQuienContratar(
  partida: Partida,
  pais: string,
  { bien, papel, anios = 3, ...lo }: { bien: Bien; papel: Papel; anios?: number } & Condiciones,
  n = 6,
): Candidato[] {
  const suyo = loQueHay(partida, pais, bien);
  const ya = comprometido(partida, pais, bien, papel);
  const quiere = Math.max(0, (papel === 'vende' ? suyo.sobra || suyo.hace : suyo.compra) - ya);
  const precio = precioDeHoy(partida, bien);
  if (!(quiere > 0)) return [];
  // Los que más compran (o a los que más les sobra), y entre ellos los que más interés tienen.
  return Object.keys(partida.paises)
    .filter((con) => con !== pais)
    .map((con) => {
      const hay = loQueHay(partida, con, bien);
      const suya = papel === 'vende' ? hay.compra : hay.sobra;
      return { con, suya, cantidad: 0.98 * Math.min(0.3 * quiere, I.mucho[0]! * suya) };
    })
    .filter(({ cantidad }) => cantidad * precio >= L.minimo)
    .sort((a, b) => b.suya - a.suya)
    .slice(0, 24)
    .map(({ con, suya, cantidad }) => {
      const p = preverContrato(partida, pais, {
        ...lo,
        con,
        bien,
        papel,
        cantidad: cantidad / (1 + (lo.crece ?? 0)) ** (anios - 1),
        precio,
        anios,
      });
      return { con, suya, cantidad: Math.min(cantidad, 0.98 * p.maximo), p };
    })
    .filter(({ p, cantidad }) => p.no === null && cantidad * precio >= L.minimo)
    .sort((a, b) => valor(b) - valor(a))
    .slice(0, n)
    .map(({ con, cantidad, p }) => ({ con, cantidad, p }));
}
/** Lo que conviene cada uno: el interés que tiene, lo que vale y lo grande que es allí ese mercado. */
const valor = ({ p, suya }: Candidato & { suya: number }): number =>
  p.interes ** 2 * Math.sqrt(p.vale) * suya ** 0.2;

// ── Cada día y cada mes ──

/** Lo que ofrece otro país al jugador: comprarle lo que le sobra o venderle lo que necesita. */
function nuevaOferta(partida: Partida, pais: string, estado: ConComercio, azar: Azar): void {
  const { comercio: x } = estado;
  if ((x.ofertas ?? []).filter((o) => !o.cambia && !o.concurso).length >= O.aLaVez) return;
  const papel: Papel = azar.probabilidad(0.55) ? 'vende' : 'compra';
  const posibles = queContratar(partida, pais, papel, 8);
  const elegido = posibles[Math.floor(azar.siguiente() * posibles.length)];
  if (!elegido) return;
  const anios = azar.elegir([2, 3, 3, 5, 5, 8]);
  const suyos = conQuienContratar(partida, pais, { bien: elegido.bien, papel, anios }, 8);
  const con = suyos[Math.floor(azar.siguiente() * suyos.length)];
  if (!con || x.ofertas?.some((o) => o.con === con.con && o.bien === elegido.bien)) return;
  // Piden un poco para ellos; más, si no se llevan bien con el Gobierno.
  const [min, max] = O.parte as [number, number];
  const hay = loQueHay(partida, pais, elegido.bien);
  const base = papel === 'vende' ? hay.sobra : hay.compra;
  const cantidad = Math.min(con.cantidad, base * (min + (max - min) * azar.siguiente()));
  const comoPaga = pagoAlAzar(partida, con.con, papel, azar);
  const pide = O.precio * (2 * azar.siguiente() - 0.7) - con.p.por.opinion / 400 + comoPaga.precio;
  const precio =
    precioDeHoy(partida, elegido.bien) *
    (1 + (papel === 'vende' ? -1 : 1) * entre(pide, -0.1, 0.15));
  const redonda = Number(cantidad.toPrecision(2));
  if (redonda * precio < 5 * L.minimo) return;
  const oferta: OfertaDeContrato = {
    id: `o${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    con: con.con,
    bien: elegido.bien,
    papel,
    cantidad: redonda,
    precio,
    anios,
    ...condicionesAlAzar(azar),
    ...(comoPaga.pago ? { pago: comoPaga.pago } : {}),
    hasta: sumarDias(partida.fecha, O.dias),
  };
  if (oferta.pago && preverContrato(partida, pais, oferta).no === 'otroSinDinero')
    delete oferta.pago;
  x.ofertas = [...(x.ofertas ?? []), oferta];
  anotar(
    partida,
    pais,
    'contratoOferta',
    {
      con: oferta.con,
      contrato: {
        id: oferta.id,
        bien: oferta.bien,
        papel,
        cantidad: redonda,
        precio,
        hasta: sumarMeses(oferta.hasta, 12 * anios),
      },
    },
    { aviso: true },
  );
}
/**
 * Cómo quieren pagar (o cobrar) los demás, y lo que cambia el precio que piden (más de 0, a su favor): quien va mal de dinero
 * busca tiempo y lo compensa; quien va bien lo da a cambio de un precio mejor.
 */
function pagoAlAzar(
  partida: Partida,
  con: string,
  papel: Papel,
  azar: Azar,
): { pago?: 'adelantado' | 'credito'; precio: number } {
  if (!azar.probabilidad(config.pagos.ofrecen)) return { precio: 0 };
  const mal = apuroDe(partida, con) > 0.35;
  return (papel === 'vende') === mal
    ? { pago: 'credito', precio: mal ? -0.03 : 0.03 }
    : { pago: 'adelantado', precio: mal ? -0.06 : 0.04 };
}
/** Cómo se fija el precio en lo que ofrecen los demás: casi siempre, fijo. */
export function condicionesAlAzar(azar: Azar): Pick<Condiciones, 'tipo'> {
  const n = azar.siguiente();
  return n < 0.6 ? {} : { tipo: n < 0.8 ? 'mercado' : 'tope' };
}
/** El otro país ofrece renovar el que se acaba, o pide revisar el precio si pierde mucho con él. */
function pedirCambios(partida: Partida, pais: string, estado: ConComercio, azar: Azar): void {
  const { fecha } = partida;
  const { comercio: x } = estado;
  const [mes, desde, cada] = V.pide as [number, number, number];
  for (const c of contratosDelPais(partida, pais)) {
    if (c.firma > fecha || c.pareja || x.ofertas?.some((o) => o.cambia === c.id)) continue;
    const papel: Papel = c.vende === pais ? 'vende' : 'compra';
    const con = papel === 'vende' ? c.compra : c.vende;
    const acaba = c.hasta <= sumarMeses(fecha, V.avisa);
    if (c.pidio && c.pidio > sumarMeses(fecha, acaba ? -V.avisa : -cada)) continue;
    const hoy = precioDeHoy(partida, c.bien);
    let precio = hoy * (1 + (papel === 'vende' ? -0.02 : 0.02));
    if (!acaba) {
      if (loQuePierdeElOtro(partida, c, pais) < desde || !azar.probabilidad(mes)) continue;
      precio = (loQuePaga(partida, c) + hoy) / 2;
    }
    const quedan = acaba ? aniosEntre(c.firma, c.hasta) : aniosEntre(fecha, c.hasta);
    const anios = ANIOS_DE_CONTRATO.find((n) => n >= quedan - 0.6) ?? L.anios.at(-1)!;
    const { bien, tipo, exclusivo } = c;
    const pide: PideContrato = {
      ...{ con, bien, papel, cantidad: c.cantidad, precio, anios: Math.min(5, anios) },
      ...(tipo ? { tipo } : {}),
      ...(exclusivo ? { exclusivo } : {}),
      cambia: c.id,
    };
    const p = preverContrato(partida, pais, pide);
    if (acaba) {
      c.pidio = fecha;
      if ((p.no && p.no !== 'espera') || p.interes < I.firma) continue;
    } else if (p.no && p.no !== 'imposible' && p.no !== 'espera') continue;
    else c.pidio = fecha;
    const { cambia, ...lo } = pide;
    const oferta: OfertaDeContrato = {
      ...lo,
      id: `o${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
      cantidad: Math.min(c.cantidad, Number((0.98 * p.maximo).toPrecision(4))),
      hasta: sumarDias(fecha, O.dias),
      cambia: cambia!,
    };
    if (!(oferta.cantidad > 0)) continue;
    x.ofertas = [...(x.ofertas ?? []), oferta];
    const { cantidad } = oferta;
    anotar(
      partida,
      pais,
      'contratoOferta',
      {
        con,
        cambia: acaba ? 'renueva' : 'revisa',
        contrato: {
          ...{ id: oferta.id, bien, papel, cantidad, precio },
          hasta: sumarMeses(fecha, 12 * oferta.anios),
        },
      },
      { aviso: true },
    );
  }
}
/** Dos de los demás países firman uno. */
function entreOtros(partida: Partida, pais: string, azar: Azar): void {
  const yo = partida.jugador.paisId;
  const posibles = queContratar(partida, pais, 'vende', 4);
  const elegido = posibles[Math.floor(azar.siguiente() * posibles.length)];
  if (!elegido) return;
  const suyos = conQuienContratar(partida, pais, { bien: elegido.bien, papel: 'vende' }, 5).filter(
    ({ con, p }) => con !== yo && p.responde !== 'no',
  );
  const otro = suyos[Math.floor(azar.siguiente() * suyos.length)];
  if (!otro) return;
  const precio = precioDeHoy(partida, elegido.bien) * (0.96 + 0.08 * azar.siguiente());
  const cantidad = otro.cantidad * (0.3 + 0.5 * azar.siguiente());
  if (cantidad * precio < A.minimo) return;
  const anios = azar.elegir([2, 3, 5]);
  const c = acordar(
    partida,
    pais,
    {
      ...{ con: otro.con, bien: elegido.bien, papel: 'vende', cantidad, precio, anios },
      ...condicionesAlAzar(azar),
    },
    0,
  );
  anotar(partida, pais, 'contratoFirmado', datosDelContrato(c, pais), {
    intensidad: cantidad * precio > 2e9 ? 2 : 1,
  });
}
const aniversarioDe = (firma: string, fecha: string): string =>
  sumarMeses(firma, 12 * (Number(fecha.slice(0, 4)) - Number(firma.slice(0, 4))));
/** El día de la firma y el día en que acaban los del jugador. */
function diaDeContratos(partida: Partida, fecha: string): void {
  const yo = partida.jugador.paisId;
  const estado = conDatos(partida, yo);
  for (const c of partida.contratos ?? []) {
    // (La cantidad crece en cada aniversario de la firma.)
    if (c.crece && c.firma < fecha && fecha === aniversarioDe(c.firma, fecha))
      c.cantidad = Number((c.cantidad * (1 + c.crece)).toPrecision(6));
    if (c.firma !== fecha) continue;
    if (esLaVuelta(c)) continue;
    recordar(partida, c.vende, c.compra, 'contrato');
    const dinero = pagarAlFirmar(partida, c);
    if (c.vende === yo || c.compra === yo) {
      const hecho = { ...datosDelContrato(c, yo), ...(dinero ? { dinero } : {}) };
      anotar(partida, yo, 'contratoFirmado', hecho, { aviso: true });
    }
  }
  const acaban = (partida.contratos ?? []).filter((c) => c.hasta <= fecha);
  if (acaban.length) {
    partida.contratos = partida.contratos!.filter((c) => c.hasta > fecha);
    if (!partida.contratos.length) delete partida.contratos;
    for (const c of acaban) {
      liquidar(partida, c);
      if ((c.vende !== yo && c.compra !== yo) || esLaVuelta(c)) continue;
      anotar(partida, yo, 'contratoAcaba', datosDelContrato(c, yo), { aviso: true });
    }
  }
  if (!estado) return;
  const { comercio: x } = estado;
  for (const o of x.ofertas ?? []) {
    const sigue = !o.cambia || partida.contratos?.some((c) => c.id === o.cambia);
    if (sigue && o.hasta > fecha) continue;
    quitarOferta(estado, o.id);
    if (sigue) decirQueNo(partida, yo, o, false);
  }
}

export const sistemaContratos: Sistema = (pasos, partida, azar) => {
  const yo = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      diaDeContratos(partida, fecha);
      continue;
    }
    if (ritmo !== 'mensual') continue;
    const { fallan, rompen } = mesDeContratos(partida);
    for (const c of fallan) {
      const suyo = c.vende === yo ? yo : c.compra === yo ? yo : null;
      // (Los demás países, si tienen dinero, lo compran fuera.)
      if (c.vende !== yo && (partida.paises[c.vende]?.tesoreria ?? 0) > 6 * c.cantidad * c.precio) {
        c.siFalta = 'comprar';
        continue;
      }
      if (!suyo) continue;
      anotar(
        partida,
        yo,
        'contratoFalla',
        { ...datosDelContrato(c, yo), parte: c.llega ?? 0 },
        { intensidad: 3, aviso: true, importante: c.vende === yo },
      );
    }
    for (const c of rompen) romperPorNoLlegar(partida, c);
    losPagos(partida, azar);
    const mes = Number(fecha.slice(5, 7));
    const estado = conDatos(partida, yo);
    if (estado) {
      const { rechazos } = estado.comercio;
      for (const [clave, hasta] of Object.entries(rechazos ?? {})) {
        if (hasta <= fecha) delete rechazos![clave];
      }
      if (rechazos && !Object.keys(rechazos).length) delete estado.comercio.rechazos;
      pedirCambios(partida, yo, estado, azar);
      if (azar.probabilidad(O.mes)) nuevaOferta(partida, yo, estado, azar);
    }
    for (const pais of Object.keys(partida.paises)) {
      if (pais === yo || numeroDe(`${pais}-contratos`) % 12 !== mes % 12) continue;
      if (conDatos(partida, pais) && azar.probabilidad(A.anio)) entreOtros(partida, pais, azar);
    }
  }
};
/** Lo que se paga antes o después de recibirlo; y si el otro país va muy mal de dinero, puede dejar de pagar. */
function losPagos(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  for (const c of [...(partida.contratos ?? [])]) {
    if (!c.pago || !enVigor(c, partida.fecha)) continue;
    mesDePago(partida, c);
    const riesgo = riesgoDelMes(partida, c);
    if (!(riesgo > 0) || !azar.probabilidad(riesgo)) continue;
    const { debe: quien } = quienDebe(c);
    const dinero = dejarDePagar(partida, c);
    quitar(partida, c);
    const otro = conDatos(partida, quien);
    if (otro) cambiarFama(otro, -R.fama);
    recordar(partida, yo, quien, 'contratoRoto', 0.4);
    anotar(
      partida,
      yo,
      'contratoImpago',
      { ...datosDelContrato(c, yo), rompe: quien, dinero },
      { intensidad: 3, aviso: true, importante: true },
    );
  }
}
/** Quien compra se cansa de esperar y busca a otro. */
function romperPorNoLlegar(partida: Partida, c: Contrato): void {
  if (!partida.contratos?.includes(c)) return;
  liquidar(partida, c);
  quitar(partida, c);
  const vende = conDatos(partida, c.vende);
  if (vende) cambiarFama(vende, -R.fama / 2);
  recordar(partida, c.vende, c.compra, 'contratoRoto');
  const yo = partida.jugador.paisId;
  if (c.vende !== yo && c.compra !== yo) return;
  anotar(
    partida,
    yo,
    'contratoRoto',
    { ...datosDelContrato(c, yo), rompe: c.compra, parte: c.llega ?? 0 },
    { intensidad: 3, aviso: true, importante: true },
  );
}
