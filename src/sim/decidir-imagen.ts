/**
 * Lo que se decide sobre las relaciones y la imagen del país (Fase 58): a qué tres países se dedica más atención, qué se dice de
 * lo que pasa fuera y las campañas de imagen. Las embajadas, las visitas y las cumbres llegan con la Fase 59.
 *
 * Nada es gratis: un país prioritario cuesta dinero y molesta a sus rivales; hablar gusta a unos y molesta a otros; y una
 * campaña convence poco si lo que se hace la desmiente. Motor puro, sin interfaz.
 */
import { avisar, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/imagen.json';
import relaciones from './config/relaciones.json';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { sumarDias, sumarMeses } from './efectos';
import {
  conImagen,
  decima,
  loQueDaLaCampana,
  mesDeImagen,
  partesDeLaImagen,
  pesoEnElMundo,
  recordarDe,
  type ConImagen,
  type MotivoImagen,
} from './imagen';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import {
  apuntarConEco,
  apuntarEntre,
  ecoDe,
  libertadesDe,
  relacionDeAntes,
  relacionEntre,
} from './relaciones';
import { deQuienDepende } from './tratados';

const { campana: C, prioritarios: Q, pronuncia: D, fuera: F, avisa: V, ia: I } = config;
const VECES = relaciones.partes.recuerdos.veces;
export type NivelCampana = 1 | 2 | 3;
export const NIVELES_CAMPANA: readonly NivelCampana[] = [1, 2, 3];

export type AccionImagen =
  | { prioritario: { pais: string; si: boolean } }
  | { pronuncia: { hecho: string; pais: string; favor: boolean } }
  | { campana: NivelCampana };

/** Lo que cuenta una noticia sobre la imagen o las relaciones. */
export interface HechoImagen {
  con?: string;
  antes?: number;
  nota?: number;
  motivo?: MotivoImagen;
  favor?: boolean;
  /** Si el Gobierno del que se habla ha reprimido. */
  reprime?: true;
  nivel?: NivelCampana;
  /** Si se empieza o se deja. */
  si?: boolean;
  /** Los países que critican. */
  quienes?: string[];
  /** Lo que pasa, de lo que se habla. */
  asunto?: string;
}
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

function anotar(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  imagen: HechoImagen,
  { coste = 0, intensidad = 2, aviso = false, importante = false } = {},
): Acontecimiento {
  const hecho = anotarDecision(partida, pais, tipo, {
    fecha: partida.fecha,
    coste,
    intensidad,
    imagen,
  });
  if (aviso && pais === partida.jugador.paisId) avisar(partida, hecho, importante);
  return hecho;
}

// ── Países prioritarios ──

/** Lo que cuesta al mes cada país prioritario (dólares de hoy). */
export function loQueCuestaPrioritario(partida: Partida, pais: string): number {
  const { economia } = partida.paises[pais] ?? {};
  if (!economia) return 0;
  return Q.cuesta * entre((economia.pib / 1e12) ** 0.5, 0.25, 3) * economia.nivelPrecios;
}
export const prioritariosDe = (partida: Pick<Partida, 'paises'>, pais: string): string[] =>
  Object.keys(partida.paises[pais]?.imagen?.prioritarios ?? {});
export type NoPrioritario = 'suyo' | 'llenos' | 'ya' | 'territorio' | null;
export function preverPrioritario(
  partida: Partida,
  pais: string,
  con: string,
): { no: NoPrioritario; cuesta: number; gana: number; meses: number; rivales: string[] } {
  const suyos = prioritariosDe(partida, pais);
  const no: NoPrioritario =
    deQuienDepende(con) === deQuienDepende(pais)
      ? 'suyo'
      : deQuienDepende(con) !== con || !partida.paises[con]?.economia
        ? 'territorio'
        : suyos.includes(con)
          ? 'ya'
          : suyos.length >= Q.cuantos
            ? 'llenos'
            : null;
  return {
    no,
    cuesta: loQueCuestaPrioritario(partida, pais),
    gana: Q.puntos,
    meses: Q.tarda,
    rivales: rivalesDe(partida, con)
      .filter((x) => x !== deQuienDepende(pais))
      .slice(0, 4),
  };
}
/** Los rivales de un país, empezando por los que más pesan. */
export const rivalesDe = (partida: Partida, pais: string): string[] =>
  Object.keys(partida.paises)
    .filter((x) => deQuienDepende(x) === x && x !== pais && relacionDeAntes(pais, x) <= Q.rival[0]!)
    .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a));

// ── Pronunciarse ──

export interface Asunto {
  hecho: string;
  pais: string;
  tipo: Acontecimiento['tipo'];
  fecha: string;
  hasta: string;
  /** Si su Gobierno lo ha reprimido. */
  reprime: boolean;
  /** Lo que ya se ha dicho. */
  dicho?: boolean;
}
const GRAVES = new Set(['estallidoSocial', 'caidaGobierno', 'disturbios', 'manifestaciones']);
/** Lo que pasa fuera y de lo que se puede hablar, de más a menos importante. */
export function asuntosDelMundo(partida: Partida, pais: string): Asunto[] {
  const desde = sumarDias(partida.fecha, -D.dias);
  const dichos = partida.paises[pais]?.imagen?.dichos ?? [];
  const lista: { asunto: Asunto; pesa: number }[] = [];
  for (const [id, { historial }] of Object.entries(partida.paises)) {
    const peso = pesoEnElMundo(partida, id);
    if (deQuienDepende(id) === deQuienDepende(pais) || peso < D.desde) continue;
    for (const h of historial ?? []) {
      if (h.fecha < desde || !GRAVES.has(h.tipo)) continue;
      const reprime = h.emergencia?.opcion === 'reprimir';
      // (Una protesta más no es un asunto del mundo; que se reprima, sí.)
      if (!reprime && (h.intensidad < D.fuerza || h.tipo === 'manifestaciones')) continue;
      const dicho = dichos.find((x) => x.hecho === h.id);
      lista.push({
        asunto: {
          ...{ hecho: h.id, pais: id, tipo: h.tipo, fecha: h.fecha, reprime },
          hasta: sumarDias(h.fecha, D.dias),
          ...(dicho ? { dicho: dicho.favor } : {}),
        },
        pesa: Math.sqrt(peso) * h.intensidad * (reprime ? 1.5 : 1),
      });
    }
  }
  // (De cada país, solo lo más grave.)
  lista.sort((a, b) => b.pesa - a.pesa);
  const vistos = new Set<string>();
  return lista
    .filter(({ asunto: x }) => !vistos.has(x.pais) && vistos.add(x.pais))
    .slice(0, D.cuantos)
    .map(({ asunto }) => asunto);
}
export interface PrevisionPronuncia {
  /** Los puntos con ese país, con los que más lo notan y en la imagen. */
  puntos: number;
  ecos: { pais: string; puntos: number }[];
  imagen: number;
}
/** Lo que cambiaría al apoyar a su Gobierno o al criticarlo. */
export function preverPronuncia(
  partida: Partida,
  pais: string,
  asunto: Pick<Asunto, 'pais' | 'reprime'>,
  favor: boolean,
): PrevisionPronuncia {
  // (Cada punto de lo que se recuerda vale por dos en la relación.)
  const puntos = favor ? D.puntos : -D.puntos;
  const [imagen] = (favor ? D.apoya : D.critica) as [number, number];
  return {
    puntos,
    ecos: ecoDe(partida, pais, asunto.pais, puntos / VECES).map((x) => ({
      ...x,
      puntos: decima(x.puntos * VECES),
    })),
    imagen: asunto.reprime ? imagen : 0,
  };
}

// ── Campañas ──

export interface PrevisionCampana {
  nivel: NivelCampana;
  cuesta: number;
  gana: number;
}
export function preverCampanas(partida: Partida, pais: string): PrevisionCampana[] {
  const estado = partida.paises[pais];
  if (!conImagen(estado) || !estado.economia) return [];
  const { pib, nivelPrecios } = estado.economia;
  const puntos = Object.fromEntries(
    partesDeLaImagen(partida, pais).map((x) => [x.motivo, x.puntos]),
  );
  return NIVELES_CAMPANA.map((nivel) => ({
    nivel,
    cuesta: Math.max(C.minimo * nivel, C.cuesta[nivel - 1]! * pib) * nivelPrecios,
    gana: decima(loQueDaLaCampana(nivel, puntos)),
  }));
}

// ── Decidir ──

export function decidirImagen(
  partida: Partida,
  pais: string,
  accion: AccionImagen,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conImagen(estado) || !conDatos(estado)) return null;
  const { imagen } = estado;
  const { fecha } = partida;
  if ('prioritario' in accion) {
    const { pais: con, si } = accion.prioritario;
    if (typeof si !== 'boolean') return null;
    if (si) {
      if (preverPrioritario(partida, pais, con).no) return null;
      imagen.prioritarios = { ...imagen.prioritarios, [con]: fecha };
    } else {
      if (!imagen.prioritarios?.[con]) return null;
      const { [con]: desde, ...quedan } = imagen.prioritarios;
      if (Object.keys(quedan).length) imagen.prioritarios = quedan;
      else delete imagen.prioritarios;
      // (Si se deja al poco de empezar, casi no se nota.)
      const [puntos, meses] = Q.deja as [number, number];
      if (desde! < sumarMeses(fecha, -3))
        apuntarEntre(partida, pais, con, { tipo: 'dejaPrioridad', puntos, meses });
    }
    return anotar(partida, pais, 'paisPrioritario', { con, si });
  }
  if ('pronuncia' in accion) {
    const { hecho, pais: otro, favor } = accion.pronuncia;
    const asunto = asuntosDelMundo(partida, pais).find((x) => x.hecho === hecho && x.pais === otro);
    if (!asunto || asunto.dicho !== undefined || typeof favor !== 'boolean') return null;
    const { puntos, imagen: cambia } = preverPronuncia(partida, pais, asunto, favor);
    apuntarConEco(partida, pais, otro, {
      tipo: favor ? 'apoyo' : 'critica',
      puntos: puntos / VECES,
      meses: D.meses,
    });
    if (cambia) {
      const [, meses] = (favor ? D.apoya : D.critica) as [number, number];
      recordarDe(
        estado,
        [{ tipo: 'declaraciones', puntos: cambia, fecha, hasta: sumarMeses(fecha, meses) }],
        fecha,
      );
    }
    imagen.dichos = [
      ...(imagen.dichos ?? []).filter((x) => x.fecha > sumarMeses(fecha, -6)),
      { hecho, favor, fecha },
    ];
    return anotar(partida, pais, 'pronunciamiento', {
      con: otro,
      favor,
      asunto: asunto.tipo,
      ...(asunto.reprime ? { reprime: true } : {}),
    });
  }
  const nivel = accion.campana;
  const p = preverCampanas(partida, pais).find((x) => x.nivel === nivel);
  if (!p || imagen.campana || estado.tesoreria < p.cuesta) return null;
  estado.tesoreria -= p.cuesta;
  imagen.campana = { nivel, hasta: sumarMeses(fecha, C.meses) };
  return anotar(partida, pais, 'campanaImagen', { nivel }, { coste: p.cuesta });
}

// ── Cada mes ──

/** Los países prioritarios cuestan dinero todos los meses; sin él, se dejan. */
function pagarPrioritarios(partida: Partida): void {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conImagen(estado) || !conDatos(estado)) return;
  for (const con of prioritariosDe(partida, pais)) {
    const cuesta = loQueCuestaPrioritario(partida, pais);
    if (estado.tesoreria < cuesta)
      decidirImagen(partida, pais, { prioritario: { pais: con, si: false } });
    else estado.tesoreria -= cuesta;
  }
}
/** Los países con más libertades critican al del jugador si ha reprimido una protesta. */
function losDeFuera(partida: Partida): void {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conImagen(estado)) return;
  const [desde, hasta] = [sumarMeses(partida.fecha, -2), sumarMeses(partida.fecha, -1)];
  const hecho = (estado.historial ?? []).find(
    (h) =>
      h.fecha >= desde &&
      h.fecha < hasta &&
      h.emergencia?.opcion === 'reprimir' &&
      h.intensidad >= D.fuerza,
  );
  if (!hecho) return;
  const quienes = Object.keys(partida.paises)
    .filter(
      (x) =>
        deQuienDepende(x) === x &&
        x !== pais &&
        libertadesDe(x) >= F.libertades &&
        relacionEntre(partida, pais, x) < F.relacion,
    )
    .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a))
    .slice(0, F.cuantos);
  if (!quienes.length) return;
  const [puntos, meses] = F.puntos as [number, number];
  for (const x of quienes) apuntarEntre(partida, x, pais, { tipo: 'critica', puntos, meses });
  anotar(
    partida,
    pais,
    'criticaFuera',
    { quienes, asunto: hecho.tipo, con: quienes[0] },
    { aviso: true, intensidad: hecho.intensidad },
  );
}
/** Un aviso, como mucho cada medio año, si la imagen del país del jugador ha cambiado bastante. */
function avisarDeLaImagen(partida: Partida): void {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conImagen(estado)) return;
  const { imagen } = estado;
  const antes = imagen.serie?.at(-1 - V.meses) ?? imagen.serie?.[0] ?? imagen.base;
  const cambia = imagen.nota - antes;
  if (Math.abs(cambia) < V.puntos) return;
  if (imagen.aviso && sumarMeses(imagen.aviso, V.calla) > partida.fecha) return;
  imagen.aviso = partida.fecha;
  const partes = partesDeLaImagen(partida, pais).filter((x) => x.puntos * cambia > 0);
  const [peor] = partes.sort((a, b) => Math.abs(b.puntos) - Math.abs(a.puntos));
  anotar(
    partida,
    pais,
    cambia < 0 ? 'imagenBaja' : 'imagenSube',
    { antes: decima(antes), nota: decima(imagen.nota), ...(peor ? { motivo: peor.motivo } : {}) },
    { aviso: true },
  );
}
/** Los demás países pagan una campaña de vez en cuando, si su imagen ha empeorado y pueden. */
function losDemas(partida: Partida, azar: Azar): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (pais === partida.jugador.paisId || !conImagen(estado) || !conDatos(estado)) continue;
    const { nota, base, campana } = (estado as ConImagen).imagen;
    if (campana || base - nota < I.baja || !azar.probabilidad(I.campana)) continue;
    const p = preverCampanas(partida, pais)[1]!;
    if (estado.tesoreria > 20 * p.cuesta) decidirImagen(partida, pais, { campana: 2 });
  }
}
export const sistemaImagen: Sistema = (pasos, partida, azar) => {
  for (const { ritmo } of pasos) {
    if (ritmo !== 'mensual') continue;
    pagarPrioritarios(partida);
    mesDeImagen(partida);
    losDeFuera(partida);
    losDemas(partida, azar);
    avisarDeLaImagen(partida);
  }
};
