/**
 * Dejar de compartir la moneda (tarea f27-t3; decisiones del jugador, 22/12/2026, GDD 6.1): salir del
 * euro o de otra unión, o dejar de usar la moneda de otro país.
 *
 * - *Pactada:* la vota el Parlamento y se prepara durante un año. Mientras tanto se va dinero del
 *   país cada mes, y aún se puede dar marcha atrás.
 * - *Inmediata:* de un día para otro, por decreto. Los bancos cierran, hay más pánico y los socios
 *   compran menos durante años.
 *
 * En las dos, la moneda nueva pierde valor, los precios suben y la parte de la deuda que sigue en la
 * moneda antigua pesa más. A cambio, el país recupera los tipos de interés y la devaluación. La IA
 * sigue las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/moneda.json («salida»).
 */
import { conDatos, servicioDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import { pesosDe, type BancoCentral } from './banco-central';
import configBanco from './config/banco-central.json';
import config from './config/moneda.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, durezaDe, golpear } from './economia';
import { sumarMeses } from './efectos';
import {
  cambioPara,
  empujeDe,
  importacionesAlMes,
  mundoDe,
  valorDeMercado,
  type Moneda,
  type Mundo,
  type NivelControles,
} from './moneda';
import { contarVotos, preverLey, recordar, type PrevisionVoto, type Votacion } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { simular, type MesPrevisto } from './prevision';
import { bancoDelPais, esUnion, miembrosDe, papelDe } from './uniones';

export type ModoSalida = 'pactada' | 'inmediata';
export const MODOS_SALIDA: readonly ModoSalida[] = ['pactada', 'inmediata'];

/** En qué punto está la salida de un país. */
export interface SalidaEnCurso {
  /** El Parlamento aún no la ha votado, se está preparando, o no se puede volver a proponer. */
  fase: 'tramite' | 'transicion' | 'espera';
  /** Cuándo se vota, cuándo se sale o desde cuándo se puede volver a proponer. */
  fecha: string;
}
export type Salidas = Record<string, SalidaEnCurso>;

export type AccionUnion =
  | { tipo: 'salir'; modo: ModoSalida }
  /** Retirar la ley o dar marcha atrás durante la transición. */
  | { tipo: 'quedarse' };

/** Por qué no se puede: ya tiene moneda propia, ya está en marcha, hay que esperar o no hay nada que parar. */
export type ImpedimentoUnion = 'propia' | 'enCurso' | 'espera' | 'nada';

const s = config.salida;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Por qué no se puede hacer algo, o null si se puede. */
export function impedimentoUnion(
  partida: Partida,
  pais: string,
  accion: AccionUnion,
): ImpedimentoUnion | null {
  if (papelDe(pais, partida) === 'propio' || !conDatos(partida.paises[pais])) return 'propia';
  const actual = partida.salidas?.[pais];
  const enMarcha = actual?.fase === 'tramite' || actual?.fase === 'transicion';
  if (accion.tipo === 'quedarse') return enMarcha ? null : 'nada';
  // (La inmediata no espera a nada: es por decreto.)
  if (accion.modo === 'inmediata') return null;
  if (enMarcha) return 'enCurso';
  return actual && partida.fecha < actual.fecha ? 'espera' : null;
}

// ── El día de la salida ──

/** Lo que hace falta saber de la moneda que se deja. */
interface LoQueSeDeja {
  banco: BancoCentral;
  moneda: Moneda;
  mundo: Mundo;
  /** Las reservas que le tocarían al país (dólares). */
  reservas: number;
}

/**
 * El país estrena moneda (una por cada una de la antigua) y banco central, y su economía lo nota.
 * Cambia el estado que se le da, el de la partida o el de una previsión.
 */
function estrenarMoneda(
  estado: Pick<EstadoPais, 'economia' | 'mercado'>,
  deja: LoQueSeDeja,
  modo: ModoSalida,
  fecha: string,
): { banco: BancoCentral; moneda: Moneda } {
  const que = s.modos[modo];
  const economia = estado.economia!;
  const deficit = estado.mercado?.deficitExterior ?? economia.exterior?.deficit2010 ?? 0;
  const { porDeficit, maximo } = s.equilibrio;
  const moneda: Moneda = {
    ...structuredClone(deja.moneda),
    regimen: 'flotante',
    ancla: null,
    equilibrio: 0 - entre(porDeficit * deficit, -maximo, maximo),
    reservas: Math.round(que.reservas * deja.reservas),
    // (Lo que valía la antigua sigue contando, porque se cambia una por una; sus reservas, no.)
    serieReservas: [Math.round(que.reservas * deja.reservas)],
    flujo: 0,
    controles: que.controles as NivelControles,
    intervenido: 0,
    desde: { controles: sumarMeses(fecha, config.controles.meses) },
  };
  const banco: BancoCentral = {
    ...structuredClone(deja.banco),
    // (Depende del Gobierno: es quien lo pone en marcha. Puede darle la independencia después.)
    independiente: false,
    credibilidad: que.credibilidad,
    gobernador: {
      perfil: 'equilibrado',
      hasta: sumarMeses(fecha, 12 * configBanco.mandatoAnios),
    },
    ajuste: 0,
    desvio: 0,
    ultimo: null,
    creado: [],
  };
  delete banco.reunion;
  cambiarConfianza(economia, -que.confianza);
  // (Nadie sabe cuánto valdrá la moneda nueva: todos suben sus precios por si acaso.)
  economia.inflacionEsperada += que.esperada;
  golpear(economia, { capital: 0, productividad: -que.golpe, trabajo: 0 });
  if (economia.monetaria) {
    economia.monetaria.propia = true;
    economia.monetaria.credibilidad = banco.credibilidad;
  }
  if (economia.exterior) {
    economia.exterior.deudaDivisas = que.deudaDivisas;
    economia.exterior.roces = que.roces;
  }
  if (estado.mercado) estado.mercado.recargo += que.recargo;
  const dentro = { precios: Math.log(economia.nivelPrecios), empuje: empujeDe(economia) };
  moneda.mercado = valorDeMercado(moneda, dentro, deja.mundo);
  moneda.valor = moneda.mercado - que.exceso;
  return { banco, moneda };
}

/** Lo que un país deja atrás al salir. */
function loQueDeja(partida: Partida, pais: string): LoQueSeDeja {
  const de = bancoDelPais(pais, partida);
  const suya = partida.monedas![de]!;
  return {
    banco: partida.bancos![de]!,
    moneda: suya,
    mundo: mundoDe(partida),
    // (Quien usa la moneda de otro no tiene parte en sus reservas: solo las que haya ahorrado.)
    reservas: esUnion(de)
      ? suya.reservas * (pesosDe(partida, de)[pais] ?? 0)
      : config.mesesPorDefecto * 0.5 * importacionesDe(partida, pais),
  };
}

/** Lo que importa un país al mes (dólares). */
function importacionesDe(partida: Partida, pais: string): number {
  const banco = bancoDelPais(pais, partida);
  const economia = partida.paises[pais]!.economia!;
  if (!esUnion(banco)) return (economia.pib * economia.demanda.importaciones) / 12;
  return importacionesAlMes(partida, banco) * (pesosDe(partida, banco)[pais] ?? 0);
}

/** Un país deja de compartir la moneda, hoy. */
export function salirDeLaUnion(
  partida: Partida,
  pais: string,
  modo: ModoSalida,
  fecha: string,
): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || papelDe(pais, partida) === 'propio') return;
  const de = bancoDelPais(pais, partida);
  const que = s.modos[modo];
  const peso = esUnion(de) ? (pesosDe(partida, de)[pais] ?? 0) : 0;
  const deja = loQueDeja(partida, pais);
  const antes = deja.moneda.valor;
  const { banco, moneda } = estrenarMoneda(estado, deja, modo, fecha);
  if (esUnion(de)) {
    const union = partida.monedas![de]!;
    union.reservas = Math.max(0, union.reservas - moneda.reservas);
    // Los que se quedan se preguntan quién será el siguiente.
    const parte = que.contagio * Math.sqrt(peso);
    for (const id of miembrosDe(de, partida)) {
      const socio = partida.paises[id];
      if (id === pais || !socio?.economia) continue;
      cambiarConfianza(socio.economia, -s.contagio.confianza * parte);
      if (socio.mercado) socio.mercado.recargo += s.contagio.recargo * parte;
    }
  }
  partida.bancos![pais] = banco;
  partida.monedas![pais] = moneda;
  partida.monedasPropias = { ...partida.monedasPropias, [pais]: { de, fecha } };
  if (partida.salidas) delete partida.salidas[pais];
  // Lo que se le hubiera pedido al banco de la unión ya no cuenta.
  if (pais === partida.jugador.paisId) delete partida.politicaMonetaria;
  const hecho = anotarDecision(partida, pais, 'salidaUnion', {
    fecha,
    popularidad: que.popularidad,
    moneda: { id: pais, de, caida: 1 - Math.exp(moneda.valor - antes) },
  });
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    {
      de: hecho.id,
      meses: que.mesesGolpe,
      productividad: que.golpe / que.mesesGolpe,
      capital: 0,
      popularidad: 0,
    },
  ];
}

// ── La ley ──

/** Lo que se sabe antes de votar la salida. */
export function preverLeySalida(estado: EstadoPais): PrevisionVoto | null {
  const { ley } = s;
  const paro = estado.economia?.paro ?? 0;
  const prima = estado.mercado?.prima ?? 0;
  return preverLey(
    estado,
    [
      { factor: 'union', valor: ley.postura },
      {
        factor: 'crisis',
        valor:
          entre(ley.porPrima * (prima - ley.primaNormal), 0, ley.primaMaximo) +
          entre(ley.porParo * (paro - ley.paroNormal), 0, ley.paroMaximo),
      },
    ],
    ley.popularidad,
  );
}

/** Se vota la salida pactada: si sale, empieza el año de transición. */
function votarSalida(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais]!;
  const prevision = preverLeySalida(estado);
  const { camara } = estado;
  if (!prevision || !camara) return;
  const decreto = !camara.vota;
  const votos = decreto
    ? { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true }
    : contarVotos(prevision, azar);
  if (!votos.aprobada) recordar(camara, 0, false);
  const votacion: Votacion = {
    escanos: camara.escanos,
    ...votos,
    ...(decreto ? { decreto } : {}),
    cambios: [],
    dinero: 0,
    ley: 'salidaUnion',
  };
  const sale = sumarMeses(fecha, s.transicion.meses);
  partida.salidas![pais] = votos.aprobada
    ? { fase: 'transicion', fecha: sale }
    : { fase: 'espera', fecha: sumarMeses(fecha, s.ley.espera) };
  anotarDecision(partida, pais, votos.aprobada ? 'salidaAprobada' : 'salidaRechazada', {
    fecha,
    popularidad: votos.aprobada ? prevision.siSale : prevision.siSePierde,
    votacion,
    moneda: { id: bancoDelPais(pais, partida) },
  });
}

/** Un mes de la transición: hogares y empresas sacan su dinero del país antes de que valga menos. */
function mesDeFuga({ economia, mercado }: Pick<EstadoPais, 'economia' | 'mercado'>): void {
  if (economia) cambiarConfianza(economia, -s.transicion.confianza);
  if (mercado) mercado.recargo += s.transicion.recargo;
}

// ── Las decisiones ──

/** Atiende lo que decide un Gobierno sobre seguir en su unión. Devuelve si ha hecho algo. */
export function decidirSalida(partida: Partida, pais: string, accion: AccionUnion): boolean {
  if (accion.tipo === 'salir' && !MODOS_SALIDA.includes(accion.modo)) return false;
  if (impedimentoUnion(partida, pais, accion)) return false;
  const { fecha } = partida;
  const estado = partida.paises[pais] as PaisConDatos;
  if (accion.tipo === 'quedarse') {
    const { fase } = partida.salidas![pais]!;
    partida.salidas![pais] = { fase: 'espera', fecha: sumarMeses(fecha, s.ley.espera) };
    // Retirar la ley antes de votarla no cuesta nada; dar marcha atrás, sí.
    if (fase === 'transicion') {
      cambiarConfianza(estado.economia, s.quedarse.confianza);
      anotarDecision(partida, pais, 'salidaCancelada', {
        fecha,
        popularidad: s.quedarse.popularidad,
        moneda: { id: bancoDelPais(pais, partida) },
      });
    }
    return true;
  }
  if (accion.modo === 'inmediata') {
    salirDeLaUnion(partida, pais, 'inmediata', fecha);
    return true;
  }
  partida.salidas = {
    ...partida.salidas,
    [pais]: { fase: 'tramite', fecha: sumarMeses(fecha, s.ley.meses) },
  };
  return true;
}

/** Cada día, las leyes que se votan y las salidas que llegan a su fecha. */
export function avanzarSalidas(partida: Partida, fecha: string, azar: Azar): void {
  for (const [pais, salida] of Object.entries(partida.salidas ?? {})) {
    if (fecha < salida.fecha) continue;
    if (salida.fase === 'tramite') votarSalida(partida, pais, fecha, azar);
    else if (salida.fase === 'transicion') salirDeLaUnion(partida, pais, 'pactada', fecha);
    else delete partida.salidas![pais];
  }
}

/** Cada mes, la fuga de dinero de quien prepara su salida, y lo que decide la IA. */
export function mesDeLasSalidas(partida: Partida, azar: Azar): void {
  for (const [pais, { fase }] of Object.entries(partida.salidas ?? {})) {
    if (fase === 'transicion') mesDeFuga(partida.paises[pais]!);
  }
  const { ia } = s;
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (pais === partida.jugador.paisId || papelDe(pais, partida) !== 'union') continue;
    if (!conDatos(estado) || !estado.mercado || estado.popularidad > ia.popularidad) continue;
    // Solo en una crisis larga y con el Gobierno contra las cuerdas.
    if (estado.mercado.prima < ia.prima || estado.economia.paro < ia.paro) continue;
    if (!azar.probabilidad(ia.alMes)) continue;
    const pactada = servicioDe(estado, 'economia') >= ia.servicioPactada;
    decidirSalida(partida, pais, { tipo: 'salir', modo: pactada ? 'pactada' : 'inmediata' });
  }
}

// ── La previsión ──

/** Lo que tarda en salir desde hoy (meses). */
export const mesesHastaSalir = (modo: ModoSalida): number =>
  modo === 'inmediata' ? 0 : s.ley.meses + s.transicion.meses;

/** Lo que pasaría si se sale (o si no: null), mes a mes. */
export function preverSalida(
  partida: Partida,
  pais: string,
  modo: ModoSalida | null,
  meses: number,
): MesPrevisto[] {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !partida.monedas) return [];
  const { economia, presupuesto, mercado, tesoreria, popularidad } = estado;
  const actual = partida.salidas?.[pais];
  // (Si ya está en marcha, lo que queda.)
  const enCurso = actual?.fase === 'transicion' ? actual : null;
  const faltan = !modo
    ? null
    : modo === 'pactada' && enCurso
      ? mesesEntre(partida.fecha, enCurso.fecha)
      : mesesHastaSalir(modo);
  const tramite = modo === 'pactada' && !enCurso ? s.ley.meses : 0;
  const deja = loQueDeja(partida, pais);
  const que = modo && s.modos[modo];
  return simular(
    pais,
    { economia, presupuesto, mercado: mercado ?? null, tesoreria },
    {
      fecha: partida.fecha,
      meses,
      dureza: durezaDe(partida.opciones.dificultad),
      popularidad,
      banco: deja.banco,
      cambio: cambioPara(partida, pais),
      banca: estado.banca,
      cadaMes: (k, suyo, usa) => {
        if (faltan === null || !que) return undefined;
        if (k < faltan) {
          if (k >= tramite) mesDeFuga(suyo as EstadoPais);
          return undefined;
        }
        if (k > faltan) {
          if (k - faltan <= que.mesesGolpe) {
            golpear(suyo.economia, {
              capital: 0,
              productividad: que.golpe / que.mesesGolpe,
              trabajo: 0,
            });
          }
          return undefined;
        }
        const nueva = estrenarMoneda(
          suyo as EstadoPais,
          { ...deja, moneda: usa.cambio!.moneda },
          modo!,
          partida.fecha,
        );
        return {
          banco: nueva.banco,
          cambio: { ...usa.cambio!, moneda: nueva.moneda, propia: true, baja: 0 },
        };
      },
    },
  ).meses;
}

/** Los meses que van de una fecha a otra. */
const mesesEntre = (de: string, a: string): number =>
  Math.max(
    0,
    12 * (Number(a.slice(0, 4)) - Number(de.slice(0, 4))) +
      Number(a.slice(5, 7)) -
      Number(de.slice(5, 7)),
  );

/** Lo que vale la moneda nueva el primer día, frente a la que se deja (tanto por uno que pierde). */
export function caidaAlSalir(partida: Partida, pais: string, modo: ModoSalida): number {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return 0;
  const deja = loQueDeja(partida, pais);
  const copia = structuredClone({ economia: estado.economia, mercado: estado.mercado });
  const { moneda } = estrenarMoneda(copia, deja, modo, partida.fecha);
  return 1 - Math.exp(moneda.valor - deja.moneda.valor);
}
