/**
 * Quién entra y quién sale de las organizaciones internacionales (Fase 61, tarea f61-t3): lo que se aprueba en una votación, avisar
 * de que se sale (y dar marcha atrás), y lo que hacen los demás países. Lo que hace falta para entrar, en
 * miembros-organizaciones.ts.
 *
 * Nada es gratis: entrar tarda y hay que seguir cumpliendo; quien está suspendido no vota; salir molesta a los demás miembros y se
 * pierde lo que se tenía. Parámetros en config/miembros-organizaciones.json. Motor puro, sin interfaz.
 */
import { avisar, cambiarPopularidad, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { cambiarDeUnion } from './cambio-de-aduana';
import config from './config/miembros-organizaciones.json';
import relaciones from './config/relaciones.json';
import { sumarDias, sumarMeses } from './efectos';
import {
  cumpleParaEntrar,
  cuandoEntra,
  cuandoSale,
  losQueMasPesan,
  mesesParaEntrar,
  preverSalida,
} from './miembros-organizaciones';
import {
  esMiembro,
  esOrg,
  FICHAS_ORG,
  miembrosDe,
  ORGS,
  quienDirige,
  suspendido,
  type EstadoOrg,
  type Org,
  type TipoMiembro,
} from './organizaciones';
import type { Partida } from './partida';
import { apuntarEntre } from './relaciones';
import { anotarDiplomacia, enLaImagen } from './visitas';
import { loQueHaHecho, type QueSePide } from './votos-organizaciones';

const { deja: D, ia: I } = config;
/** Lo que ha pasado con un país en una organización (lo que se vota se cuenta en su votación). */
export type PasoMiembro = 'entra' | 'retrasa' | 'avisa' | 'seQueda' | 'sale';
export interface HechoMiembro {
  org: Org;
  paso: PasoMiembro;
  /** El día en que vale. */
  fecha?: string;
}
/** Lo mismo, sin una de sus claves. */
const sin = <T>(todo: Readonly<Record<string, T>> = {}, clave: string): Record<string, T> =>
  Object.fromEntries(Object.entries(todo).filter(([k]) => k !== clave));

/** Cambia algo de una organización (siempre con un objeto nuevo: así se sabe que ha cambiado). */
export function cambiarOrg(partida: Partida, org: Org, cambio: Partial<EstadoOrg>): void {
  const todo = { ...partida.organizaciones?.[org], ...cambio };
  // (Lo que se queda vacío no se guarda.)
  const queda = Object.entries(todo).filter(
    ([, x]) => x !== undefined && (typeof x !== 'object' || Object.keys(x).length),
  );
  partida.organizaciones = {
    ...partida.organizaciones,
    [org]: Object.fromEntries(queda) as EstadoOrg,
  };
}
const suya = (partida: Partida, org: Org): EstadoOrg => partida.organizaciones?.[org] ?? {};

/** Lo que cambian la imagen y la popularidad de un país al entrar, al suspenderse, al salir… */
function seNota(
  partida: Partida,
  org: Org,
  pais: string,
  que: TipoMiembro | 'seQueda' | 'sale',
): void {
  const { peso } = FICHAS_ORG[org];
  const estado = partida.paises[pais];
  enLaImagen(partida, pais, D[que].imagen * peso, D.meses);
  if (estado) cambiarPopularidad(estado, `org-${org}-${partida.fecha}`, D[que].popularidad * peso);
  loRecuerdan(partida, org, pais, D[que].relacion * peso);
}
/** Los miembros más grandes se acuerdan de lo que ha hecho el país. */
function loRecuerdan(partida: Partida, org: Org, pais: string, puntos: number): void {
  if (!puntos) return;
  const veces = relaciones.partes.recuerdos.veces;
  const tipo = puntos > 0 ? 'entraOrg' : 'saleOrg';
  for (const id of losQueMasPesan(partida, org, pais))
    apuntarEntre(partida, pais, id, { tipo, puntos: puntos / veces, meses: D.meses });
}
/** Se cuenta en el país; y al del jugador, si es suyo o de una organización en la que está. */
function contar(partida: Partida, pais: string, miembro: HechoMiembro): Acontecimiento {
  const yo = partida.jugador.paisId;
  const mio = pais === yo;
  const hecho = anotarDiplomacia(
    partida,
    pais,
    'miembroOrg',
    { miembro },
    { intensidad: mio ? 3 : 1 },
  );
  if (mio || esMiembro(partida, miembro.org, yo)) avisar(partida, hecho, false);
  return hecho;
}

// ── Entrar, suspender, expulsar ──

function entrar(partida: Partida, org: Org, pais: string): void {
  const { entran, salen, vienen } = suya(partida, org);
  const de2010 = FICHAS_ORG[org].miembros.includes(pais);
  cambiarOrg(partida, org, {
    salen: sin(salen, pais),
    vienen: sin(vienen, pais),
    ...(de2010 ? {} : { entran: { ...entran, [pais]: partida.fecha } }),
  });
  cambiarDeUnion(partida, pais, true, org);
  seNota(partida, org, pais, 'entra');
  contar(partida, pais, { org, paso: 'entra' });
}
/** Deja de ser miembro: se va también de lo que tenía en ella. */
function sacar(partida: Partida, org: Org, pais: string): void {
  dejarElCargo(partida, org, pais);
  const { entran, salen, van, vienen, suspendidos } = suya(partida, org);
  const de2010 = FICHAS_ORG[org].miembros.includes(pais);
  cambiarOrg(partida, org, {
    ...{ entran: sin(entran, pais), van: sin(van, pais), vienen: sin(vienen, pais) },
    suspendidos: {
      ...sin(suspendidos, pais),
      ...(FICHAS_ORG[org].suspendidos.includes(pais) ? { [pais]: '' } : {}),
    },
    ...(de2010 ? { salen: { ...salen, [pais]: partida.fecha } } : {}),
  });
  cambiarDeUnion(partida, pais, false, org);
  partida.castigos = partida.castigos?.map((x) =>
    x.org === org && x.quienes.includes(pais)
      ? { ...x, quienes: x.quienes.filter((id) => id !== pais) }
      : x,
  );
  partida.convenios = partida.convenios?.map((x) =>
    x.org === org && x.quienes.includes(pais)
      ? { ...x, quienes: x.quienes.filter((id) => id !== pais) }
      : x,
  );
  partida.propuestasOrg = partida.propuestasOrg?.filter((x) => x.org !== org || x.de !== pais);
  if (pais === partida.jugador.paisId)
    partida.misionesPaz = partida.misionesPaz?.map((x) =>
      x.org === org && x.soldados ? { ...x, soldados: 0 } : x,
    );
  if (org === 'onu' && partida.consejo?.[pais]) partida.consejo = sin(partida.consejo, pais);
  if (org === 'opep' && partida.opep?.trampa)
    partida.opep = { ...partida.opep, trampa: partida.opep.trampa.filter((x) => x !== pais) };
  for (const c of ['castigos', 'convenios', 'propuestasOrg', 'misionesPaz'] as const)
    if (!partida[c]?.length) delete partida[c];
}
/** Quien ya no puede dirigirla lo deja: se escoge a otro. */
function dejarElCargo(partida: Partida, org: Org, pais: string): void {
  const { pais: dirige, hasta } = quienDirige(partida, org);
  const ayer = sumarDias(partida.fecha, -1);
  if (dirige === pais && hasta > ayer) cambiarOrg(partida, org, { dirige: { pais, hasta: ayer } });
  if (suya(partida, org).sigue === pais) cambiarOrg(partida, org, { sigue: undefined });
  const quedan = partida.eleccionesOrg?.map((e) =>
    e.org === org && e.candidatos.includes(pais)
      ? { ...e, candidatos: e.candidatos.filter((id) => id !== pais) }
      : e,
  );
  if (quedan) partida.eleccionesOrg = quedan;
}
/** Se ha aprobado que entre un país, o que se lo suspenda, vuelva o se vaya. */
export function aplicarMiembro(partida: Partida, { org, tipo, a }: QueSePide): void {
  const pais = a!;
  const { vienen, suspendidos } = suya(partida, org);
  if (tipo === 'entra') {
    const meses = mesesParaEntrar(org);
    if (!meses) entrar(partida, org, pais);
    else
      cambiarOrg(partida, org, { vienen: { ...vienen, [pais]: sumarMeses(partida.fecha, meses) } });
    return;
  }
  if (tipo === 'expulsa') sacar(partida, org, pais);
  else {
    if (tipo === 'suspende') dejarElCargo(partida, org, pais);
    const desde = tipo === 'suspende' ? partida.fecha : '';
    cambiarOrg(partida, org, { suspendidos: { ...suspendidos, [pais]: desde } });
  }
  seNota(partida, org, pais, tipo as TipoMiembro);
}

// ── Salir, por decisión propia ──

/** Se avisa de que se sale: vale cuando pasa el plazo, y hasta entonces se puede dar marcha atrás. */
export function avisarDeLaSalida(partida: Partida, pais: string, org: Org): Acontecimiento | false {
  if (!esOrg(org)) return false;
  const x = preverSalida(partida, org, pais);
  if (x.no) return false;
  cambiarOrg(partida, org, { van: { ...suya(partida, org).van, [pais]: x.fecha } });
  enLaImagen(partida, pais, x.imagen, D.meses);
  cambiarPopularidad(partida.paises[pais]!, `org-${org}-${partida.fecha}`, x.popularidad);
  loRecuerdan(partida, org, pais, x.relacion);
  return contar(partida, pais, { org, paso: 'avisa', fecha: x.fecha });
}
export function quedarse(partida: Partida, pais: string, org: Org): Acontecimiento | false {
  if (!esOrg(org) || !cuandoSale(partida, org, pais)) return false;
  cambiarOrg(partida, org, { van: sin(suya(partida, org).van, pais) });
  seNota(partida, org, pais, 'seQueda');
  return contar(partida, pais, { org, paso: 'seQueda' });
}

// ── Cada día y cada mes ──

export function miembrosCadaDia(partida: Partida, fecha: string): void {
  if (partida.opciones.eventosHistoricos)
    for (const x of config.historia) {
      if (x.fecha !== fecha || !esOrg(x.org) || x.pais === partida.jugador.paisId) continue;
      if (esMiembro(partida, x.org, x.pais)) irse(partida, x.org, x.pais);
    }
  if (!partida.organizaciones) return;
  for (const org of ORGS) {
    const { vienen, van } = suya(partida, org);
    for (const [pais, dia] of Object.entries(vienen ?? {})) {
      if (dia > fecha) continue;
      // (Hay que seguir cumpliendo lo que se pedía el día que se entra.)
      if (cumpleParaEntrar(partida, org, pais)) entrar(partida, org, pais);
      else {
        const otro = sumarMeses(fecha, config.retrasa);
        cambiarOrg(partida, org, { vienen: { ...suya(partida, org).vienen, [pais]: otro } });
        if (pais === partida.jugador.paisId)
          contar(partida, pais, { org, paso: 'retrasa', fecha: otro });
      }
    }
    for (const [pais, dia] of Object.entries(van ?? {})) if (dia <= fecha) irse(partida, org, pais);
  }
}
function irse(partida: Partida, org: Org, pais: string): void {
  const estaba = esMiembro(partida, org, partida.jugador.paisId);
  sacar(partida, org, pais);
  seNota(partida, org, pais, 'sale');
  const hecho = anotarDiplomacia(
    partida,
    pais,
    'miembroOrg',
    { miembro: { org, paso: 'sale' } },
    { intensidad: pais === partida.jugador.paisId ? 4 : 2 },
  );
  if (estaba) avisar(partida, hecho, pais === partida.jugador.paisId);
}
/** Lo que podrían proponer los demás sobre los miembros de una organización, si hay motivo. */
export function candidatasDeMiembros(
  partida: Partida,
  org: Org,
  azar: Azar,
): (QueSePide & { amigo: boolean; de?: string })[] {
  const { propone, clase } = FICHAS_ORG[org];
  const yo = partida.jugador.paisId;
  const van: (QueSePide & { amigo: boolean; de?: string })[] = [];
  const alguno = (ids: readonly string[]): string | null => (ids.length ? azar.elegir(ids) : null);
  const grave = (id: string): boolean =>
    loQueHaHecho(partida, id, undefined, org).some((h) =>
      ['represion', 'presiona', 'trampa'].includes(h.motivo),
    );
  if (propone.entra && azar.probabilidad(I.entra)) {
    const quieren = (I.aspirantes as Partial<Record<Org, string>>)[org]?.split(' ') ?? [];
    const a = alguno(
      quieren.filter(
        (id) =>
          id !== yo &&
          conDatos(partida.paises[id]) &&
          !esMiembro(partida, org, id) &&
          !cuandoEntra(partida, org, id) &&
          cumpleParaEntrar(partida, org, id),
      ),
    );
    if (a) van.push({ org, tipo: 'entra', a, de: a, amigo: true });
  }
  const miembros = miembrosDe(partida, org).filter((id) => conDatos(partida.paises[id]));
  const desde = (id: string): string => suya(partida, org).suspendidos?.[id] ?? '2009-09-01';
  const suspendidos = miembros.filter(
    (id) => id !== yo && suspendido(partida, org, id) && !I.noQuieren.split(' ').includes(id),
  );
  if (
    propone.suspende &&
    (clase !== 'economia' || org === 'opep') &&
    azar.probabilidad(I.suspende)
  ) {
    const a = alguno(miembros.filter((id) => !suspendido(partida, org, id) && grave(id)));
    if (a) van.push({ org, tipo: 'suspende', a, amigo: false });
  }
  if (propone.readmite && azar.probabilidad(I.readmite)) {
    const antes = sumarMeses(partida.fecha, -I.espera);
    const a = alguno(suspendidos.filter((id) => desde(id) <= antes && !grave(id)));
    if (a) van.push({ org, tipo: 'readmite', a, amigo: true });
  }
  if (propone.expulsa && azar.probabilidad(I.expulsa)) {
    const antes = sumarMeses(partida.fecha, -I.aguanta);
    const a = alguno(suspendidos.filter((id) => desde(id) <= antes && grave(id)));
    if (a) van.push({ org, tipo: 'expulsa', a, amigo: false });
  }
  return van;
}
