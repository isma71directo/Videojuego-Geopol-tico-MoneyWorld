/**
 * Lo que se decide sobre las rutas por mar (mejora del comercio): el rumbo de los barcos en un paso con problemas, proteger un paso
 * con barcos de guerra, ayudar a abrirlo, y el peaje y las obras de un canal propio. Y lo que pasa cada día y cada mes, con los
 * avisos: solo si por ahí va una parte del comercio del país. Motor puro, sin interfaz.
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { conComercio } from './comercio';
import { anotar } from './decidir-contratos';
import type { HechoComercio } from './decidir-comercio';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { apuntarEntre } from './relaciones';
import {
  ajustesDeRutas as A,
  CANALES,
  canalDe,
  corteDe,
  duenosDe,
  loQuePasaEnLosPasos,
  losQueMasPasan,
  mesDeCanales,
  moverPeligro,
  notarRutas,
  obraDe,
  PASOS,
  PEAJES,
  peligroDe,
  ponerLoSuyo,
  porDondePasa,
  preverPaso,
  preverPeajes,
  protege,
  type CanalConPeaje,
  type Corte,
  type Paso,
  type Peaje,
  type Rumbo,
} from './rutas';

export type AccionRutas =
  | { rumbo: { paso: Paso; va: Rumbo | null } }
  | { protege: { paso: Paso; si: boolean } }
  | { ayuda: Paso }
  | { peaje: Peaje }
  | { obra: true };

const esPaso = (x: unknown): x is Paso => (PASOS as readonly unknown[]).includes(x);

// ── Lo que se puede hacer ──

/** Lo que cuesta ayudar a abrir un paso (dólares de hoy), o por qué no se puede. */
export function preverAyuda(
  partida: Partida,
  pais: string,
  paso: Paso,
): { no: 'abierto' | 'ya' | 'propio' | 'dinero' | null; cuesta: number; dias: number } {
  const c = corteDe(partida, paso);
  const { tesoreria = 0, economia } = partida.paises[pais] ?? {};
  const cuesta = A.ayuda.cuesta * (economia?.nivelPrecios ?? 1);
  const quedan = c ? Math.round((Date.parse(c.hasta) - Date.parse(partida.fecha)) / 864e5) : 0;
  const no =
    !c || c.por === 'tension' || c.por === 'sequia'
      ? 'abierto'
      : c.ayudan?.includes(pais)
        ? 'ya'
        : tesoreria < cuesta
          ? 'dinero'
          : null;
  return { no, cuesta, dias: Math.round(quedan * A.ayuda.acorta) };
}
/** Desde cuándo se puede cambiar el peaje, si aún no se puede. */
export function esperaDelPeaje(partida: Partida, canal: CanalConPeaje): string | null {
  const x = partida.rutas!.canales[canal];
  const desde = x.desde && sumarMeses(x.desde, A.cadaPeaje);
  return desde && desde > partida.fecha ? desde : null;
}

export function decidirRutas(
  partida: Partida,
  pais: string,
  accion: AccionRutas,
): Acontecimiento | true | null {
  const { rutas } = partida;
  const estado = partida.paises[pais];
  if (!rutas || !conComercio(estado)) return null;
  if ('rumbo' in accion) {
    const { paso, va } = accion.rumbo;
    if (!esPaso(paso) || !(va === null || va === 'seguir' || va === 'rodeo')) return null;
    const rumbo = { ...estado.comercio.rutas?.rumbo };
    if (va) rumbo[paso] = va;
    else delete rumbo[paso];
    ponerLoSuyo(estado, { rumbo });
    return true;
  }
  if ('protege' in accion) {
    const { paso, si } = accion.protege;
    if (!esPaso(paso) || typeof si !== 'boolean' || protege(partida, pais, paso) === si)
      return null;
    // (Solo donde hay un peligro del que proteger.)
    if (si && !(paso in rutas.peligro)) return null;
    const suyos = (rutas.protegen[paso] ?? []).filter((x) => x !== pais);
    if (si) suyos.push(pais);
    if (suyos.length) rutas.protegen[paso] = suyos;
    else delete rutas.protegen[paso];
    return anotar(partida, pais, 'rutaProtege', { paso, gana: si });
  }
  if ('ayuda' in accion) {
    const paso = accion.ayuda;
    if (!esPaso(paso)) return null;
    const p = preverAyuda(partida, pais, paso);
    if (p.no) return null;
    const c = corteDe(partida, paso)!;
    estado.tesoreria -= p.cuesta;
    c.ayudan = [...(c.ayudan ?? []), pais];
    c.hasta = new Date(Date.parse(c.hasta) - p.dias * 864e5).toISOString().slice(0, 10);
    const [dueno] = duenosDe(paso) as [string];
    const [puntos, meses] = A.ayuda.puntos as [number, number];
    if (dueno !== pais) apuntarEntre(partida, dueno, pais, { tipo: 'ayudaPaso', puntos, meses });
    return anotar(
      partida,
      pais,
      'rutaAyuda',
      { paso, con: dueno, corte: datosDe(c) },
      { coste: p.cuesta },
    );
  }
  const canal = canalDe(pais);
  if (!canal) return null;
  const x = rutas.canales[canal];
  if ('obra' in accion) {
    if (x.obra) return null;
    x.obra = { hasta: sumarMeses(partida.fecha, obraDe(canal).meses) };
    return anotar(partida, pais, 'canalObra', { paso: canal, fecha: x.obra.hasta });
  }
  const { peaje } = accion;
  if (!PEAJES.includes(peaje) || peaje === x.peaje || esperaDelPeaje(partida, canal)) return null;
  const antes = x.peaje;
  x.peaje = peaje;
  x.desde = partida.fecha;
  // Los que más pasan lo recuerdan: mal si sube, bien si baja.
  const cambio = clientesDelPeaje(antes, peaje);
  if (Math.abs(cambio) >= 1) {
    for (const otro of losQueMasPasan(partida, canal, 8)) {
      if (otro !== pais)
        apuntarEntre(partida, pais, otro, { tipo: 'peaje', puntos: cambio, meses: 24 });
    }
  }
  return anotar(partida, pais, 'canalPeaje', { paso: canal, peaje, antes, ahora: peaje });
}
/** Los puntos con los países que más pasan, al cambiar de un peaje a otro. */
export const clientesDelPeaje = (antes: Peaje, ahora: Peaje): number =>
  A.clientes[ahora + 1]! - A.clientes[antes + 1]!;

// ── Cada día y cada mes ──

const datosDe = ({ por, hasta, cuanto }: Corte): NonNullable<HechoComercio['corte']> => ({
  por,
  hasta,
  cuanto,
});
/** Lo cuenta el país del jugador si por ahí pasa una parte de su comercio; si no, su dueño, sin avisar. */
function contar(
  partida: Partida,
  tipo: 'rutaCorta' | 'rutaAbre' | 'rutaPeligro',
  paso: Paso,
  datos: HechoComercio,
): void {
  const yo = partida.jugador.paisId;
  const [dueno] = duenosDe(paso) as [string];
  const parte = preverPaso(partida, yo, paso)?.parte ?? 0;
  const importa = parte >= A.avisa || dueno === yo;
  const c = datos.corte;
  const largo = c ? Date.parse(c.hasta) - Date.parse(partida.fecha) > 20 * 864e5 : false;
  anotar(
    partida,
    importa ? yo : partida.paises[dueno] ? dueno : yo,
    tipo,
    { ...datos, paso, parte, ...(dueno === yo ? {} : { con: dueno }) },
    { aviso: importa, importante: importa && tipo === 'rutaCorta' && (largo || parte > 0.12) },
  );
}
/** Si ha habido una revuelta seria en un país hace poco. */
const hayRevuelta =
  (partida: Partida) =>
  (pais: string): boolean => {
    const desde = new Date(Date.parse(partida.fecha) - A.mira * 864e5).toISOString().slice(0, 10);
    return (partida.paises[pais]?.historial ?? []).some(
      ({ tipo, fecha, intensidad }) =>
        (tipo === 'estallidoSocial' || tipo === 'disturbios') &&
        fecha >= desde &&
        (intensidad ?? 0) >= A.fuerza,
    );
  };
/** Los dueños de los canales que no lleva el jugador: suben el peaje si sale a cuenta, y los amplían si se quedan pequeños. */
function losDuenos(partida: Partida, azar: Azar): void {
  for (const canal of CANALES) {
    const [dueno] = duenosDe(canal) as [string];
    if (dueno === partida.jugador.paisId || !conComercio(partida.paises[dueno])) continue;
    const x = partida.rutas!.canales[canal];
    if (azar.probabilidad(A.ia.peaje)) {
      const hoy = preverPeajes(partida, canal);
      const mejor = hoy.filter((p) => p.peaje <= 1).sort((a, b) => b.cobra - a.cobra)[0]!;
      if (mejor.peaje !== x.peaje) decidirRutas(partida, dueno, { peaje: mejor.peaje });
    }
    if (!x.obra && !x.ancho && partida.fecha >= A.ia.obraDesde && azar.probabilidad(A.ia.obra))
      decidirRutas(partida, dueno, { obra: true });
  }
}
export const sistemaRutas: Sistema = (pasos, partida, azar) => {
  const { rutas } = partida;
  if (!rutas) return;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      for (const c of rutas.cortes) {
        if (c.desde === fecha) contar(partida, 'rutaCorta', c.paso, { corte: datosDe(c) });
        if (c.hasta === fecha && Date.parse(c.hasta) - Date.parse(c.desde) > 9 * 864e5)
          contar(partida, 'rutaAbre', c.paso, {});
      }
    } else if (ritmo === 'mensual') {
      for (const canal of mesDeCanales(partida)) {
        const [dueno] = duenosDe(canal) as [string];
        if (partida.paises[dueno])
          anotar(
            partida,
            dueno,
            'canalAmplia',
            { paso: canal, parte: obraDe(canal).mas },
            { aviso: true },
          );
      }
      notarRutas(partida);
      const suben = moverPeligro(partida, azar);
      const { amenaza } = loQuePasaEnLosPasos(partida, azar, hayRevuelta(partida));
      if (amenaza) contar(partida, 'rutaPeligro', amenaza, { amenaza: true });
      for (const paso of suben) {
        if (paso !== rutas.amenaza?.paso) contar(partida, 'rutaPeligro', paso, {});
      }
      losDuenos(partida, azar);
    }
  }
};
/** Los pasos que hay que mirar: los que tienen problemas y los que más usa el país. */
export function pasosDe(partida: Partida, pais: string): Paso[] {
  const parte = (paso: Paso): number => {
    const x = porDondePasa(pais)[paso];
    return x ? x.vende + x.compra : 0;
  };
  const mal = (paso: Paso): number => (corteDe(partida, paso) ? 1 : 0) + peligroDe(partida, paso);
  return [...PASOS]
    .filter((x) => parte(x) > 0.002 || duenosDe(x).includes(pais) || corteDe(partida, x))
    .sort((a, b) => parte(b) * (1 + 3 * mal(b)) - parte(a) * (1 + 3 * mal(a)));
}
