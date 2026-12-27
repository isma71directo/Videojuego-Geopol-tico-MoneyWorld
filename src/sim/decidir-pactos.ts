/**
 * Lo que se decide sobre los pactos entre países (Fase 59) y lo que pasa con ellos: proponer, esperar la respuesta, votarlo
 * o firmarlo, cumplir lo que obliga y romperlo. Las cuentas están en pactos-paises.ts y lo demás de la diplomacia, en
 * decidir-diplomacia.ts. Parámetros en config/pactos-paises.json. Motor puro, sin interfaz.
 */
import { avisar, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/pactos-paises.json';
import { golpear } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { escalaDe } from './embajadas';
import {
  aceptaria,
  ahorroDe,
  aprendeDe,
  claveSinPacto,
  cuestaAlMes,
  cuestaLaOferta,
  elOtro,
  hastaCuandoEspera,
  impidePacto,
  loQueRecupera,
  pactosDe,
  puntosDelPacto,
  TIPOS_PACTO,
  type NoPacto,
  type OfertaPacto,
  type Pacto,
  type TipoPacto,
  type TratoPacto,
} from './pactos-paises';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import { sancionesEntre } from './libre-comercio';
import type { EstadoPais, Partida } from './partida';
import { pesoEnElMundo } from './imagen';
import { deQuienDepende } from './tratados';
import {
  apuntarEntre,
  libertadesDe,
  partesDeLaRelacion,
  relacionDeAntes,
  relacionEntre,
} from './relaciones';
import { loQueAyuda } from './secretos';
import type { DiplomaciaPais, Invitacion } from './viajes';
import { anotarDiplomacia, enLaImagen, losImportantes } from './visitas';

const { romper: R, piden: P, demas: D } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
type Par = readonly [number, number];

export type AccionPactos =
  | { pacto: { con: string; tipo: TipoPacto; ofrece: OfertaPacto } }
  /** Dejar de negociar, y romper uno que está en vigor. */
  | { dejaTrato: string }
  | { rompePacto: string };

// ── Antes de decidir ──

export interface PrevisionPacto {
  no: NoPacto;
  /** Desde cuándo se puede volver a proponer, si es pronto. */
  desde?: string;
  hay: number;
  pide: number;
  acepta: number;
  coste: number;
  mes: number;
  puntos: number;
  /** Los puntos que da haber hablado de seguridad en una visita o una cumbre. */
  facilita: number;
  /** Los que da saber lo que quiere, gracias al servicio secreto. */
  secretos: number;
  popularidad: number;
  imagen: number;
  vota: boolean;
  voto: PrevisionVoto | null;
  /** Lo que da: crecer más al año, ahorrar en energía, vender más y recuperar dinero (dólares al año). */
  aprende: number;
  ahorra: number;
  vende: number;
  recupera: number;
  /** A quién le sienta mal. */
  molesta: string[];
}
const gustaria = (hay: number, tipo: TipoPacto): number =>
  decimas(config.tipos[tipo].gusta * entre(hay / 40, -1.5, 1));
/** Los rivales de un país que toman nota de un pacto de defensa con él. */
export function rivalesQueMolesta(partida: Partida, pais: string, con: string): string[] {
  const desde = config.defensa.rival[2]!;
  return Object.keys(partida.paises)
    .filter(
      (x) =>
        x !== pais &&
        x !== con &&
        deQuienDepende(x) === x &&
        conDatos(partida.paises[x]) &&
        relacionDeAntes(con, x) <= desde &&
        relacionEntre(partida, con, x) <= desde,
    )
    .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a));
}
const conflictoEntre = (partida: Partida, a: string, b: string): number =>
  partesDeLaRelacion(partida, a, b).find((x) => x.motivo === 'conflicto')?.puntos ?? 0;

export function preverPacto(
  partida: Partida,
  pais: string,
  con: string,
  tipo: TipoPacto,
  ofrece: OfertaPacto = 0,
): PrevisionPacto {
  const estado = partida.paises[pais]!;
  const suya = estado.diplomacia;
  const no = impidePacto(partida, pais, con, tipo);
  const hay = relacionEntre(partida, pais, con);
  const facil = suya?.facilita?.[con];
  const facilita = facil && facil.hasta > partida.fecha ? facil.puntos : 0;
  const secretos = Math.round(loQueAyuda(partida, pais, con, 'pacto'));
  const coste = cuestaLaOferta(partida, con, ofrece);
  const tratos = suya?.tratos ?? [];
  const espera = suya?.sinPacto?.[claveSinPacto(con, tipo)];
  const pronto = espera !== undefined && espera > partida.fecha;
  const es = (x: TipoPacto): boolean => !no && tipo === x;
  const popularidad = gustaria(hay, tipo);
  const vota = config.tipos[tipo].vota && estado.camara?.vota === true;
  return {
    no:
      no ??
      (tipo === 'noAgresion' && hay >= config.conflicto.sobra
        ? 'sobra'
        : tratos.some((x) => x.con === con && x.tipo === tipo)
          ? 'negociando'
          : pronto
            ? 'pronto'
            : tratos.length >= config.aLaVez
              ? 'muchos'
              : (estado.tesoreria ?? 0) < coste
                ? 'dinero'
                : null),
    ...(pronto ? { desde: espera } : {}),
    hay,
    pide: config.tipos[tipo].pide,
    acepta: no ? 0 : aceptaria(hay + facilita + secretos + config.ofrece[ofrece]!, tipo),
    coste,
    mes: cuestaAlMes(partida, pais, tipo),
    puntos: decimas(puntosDelPacto(tipo, no ? 0 : conflictoEntre(partida, pais, con))),
    facilita,
    secretos,
    popularidad,
    imagen:
      tipo === 'extradicion' && libertadesDe(con) < config.extradicion.pocas
        ? config.extradicion.imagen[0]!
        : 0,
    vota,
    voto: vota ? elVoto(estado, popularidad) : null,
    aprende: es('tecnologia') ? cuantoSeSuma(partida, pais, aprendeDe(partida, pais, con)) : 0,
    ahorra: es('energia') ? ahorroDe(partida, pais, con) : 0,
    vende:
      es('energia') && ahorroDe(partida, con, pais) > 0 ? Math.exp(config.energia.vende) - 1 : 0,
    recupera: es('extradicion') ? loQueRecupera(partida, pais, con) : 0,
    molesta: es('defensa') ? rivalesQueMolesta(partida, pais, con) : [],
  };
}
function elVoto(estado: EstadoPais, popularidad: number): PrevisionVoto | null {
  const { base, porPopularidad } = config.voto;
  return conDatos(estado)
    ? preverLey(
        estado,
        [{ factor: 'medida', valor: base + porPopularidad * popularidad }],
        popularidad,
      )
    : null;
}
/** Con muchos pactos de tecnología, cada uno enseña menos: hay un tope entre todos. */
function cuantoSeSuma(partida: Partida, pais: string, mas: number): number {
  const ya = loQueAprende(partida, pais);
  return Math.max(0, Math.min(config.tecnologia.tope, ya + mas) - ya);
}
/** Lo que crece al año un país por todos sus pactos de tecnología. */
export const loQueAprende = (partida: Partida, pais: string): number =>
  Math.min(
    config.tecnologia.tope,
    pactosDe(partida, pais)
      .filter((p) => p.tipo === 'tecnologia')
      .reduce((t, p) => t + aprendeDe(partida, pais, elOtro(p, pais)), 0),
  );
/** Lo que recupera al año un país por todos los de extradición (dólares). */
export function recuperaAlAno(partida: Partida, pais: string): number {
  const economia = partida.paises[pais]?.economia;
  if (!economia) return 0;
  const todo = pactosDe(partida, pais)
    .filter((p) => p.tipo === 'extradicion')
    .reduce((t, p) => t + loQueRecupera(partida, pais, elOtro(p, pais)), 0);
  return Math.min(config.extradicion.tope * economia.pib * economia.nivelPrecios, todo);
}

// ── Decidir ──

const diplomaciaDe = (partida: Partida): DiplomaciaPais | undefined =>
  partida.paises[partida.jugador.paisId]?.diplomacia;
function quitarTrato(suya: DiplomaciaPais, trato: TratoPacto): void {
  suya.tratos = suya.tratos!.filter((x) => x !== trato);
  if (!suya.tratos.length) delete suya.tratos;
}
const esperar = (partida: Partida, suya: DiplomaciaPais, con: string, tipo: TipoPacto): void => {
  suya.sinPacto = {
    ...suya.sinPacto,
    [claveSinPacto(con, tipo)]: hastaCuandoEspera(partida.fecha),
  };
};
export function decidirPactos(
  partida: Partida,
  accion: AccionPactos,
  azar: Azar,
): Acontecimiento | boolean {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  const suya = estado?.diplomacia;
  if (!suya || !conDatos(estado)) return false;
  if ('pacto' in accion) {
    const { con, tipo, ofrece } = accion.pacto;
    if (!TIPOS_PACTO.includes(tipo) || ![0, 1, 2].includes(ofrece) || !partida.paises[con])
      return false;
    const p = preverPacto(partida, pais, con, tipo, ofrece);
    if (p.no) return false;
    const [min, max] = config.contesta as [number, number];
    suya.tratos = [
      ...(suya.tratos ?? []),
      {
        ...{ id: `pacto-${con}-${tipo}-${partida.fecha}`, con, tipo, ofrece },
        coste: Math.round(p.coste),
        contesta: sumarDias(partida.fecha, azar.entero(min, max)),
      },
    ];
    return true;
  }
  if ('dejaTrato' in accion) {
    const trato = suya.tratos?.find((x) => x.id === accion.dejaTrato);
    if (!trato) return false;
    quitarTrato(suya, trato);
    esperar(partida, suya, trato.con, trato.tipo);
    // (Echarse atrás después de que el otro diga que sí se recuerda.)
    if (trato.firma) {
      const [puntos, meses] = P.pacto.no as [number, number];
      apuntarEntre(partida, pais, trato.con, { tipo: 'pactoNo', puntos: 2 * puntos, meses });
    }
    return true;
  }
  const pacto = partida.pactos?.find((x) => x.id === accion.rompePacto && x.entre.includes(pais));
  return pacto ? romperPacto(partida, pacto, pais) : false;
}

/** Un pacto entra en vigor. */
export function ponerPacto(
  partida: Partida,
  a: string,
  b: string,
  tipo: TipoPacto,
): Pacto | undefined {
  if (impidePacto(partida, a, b, tipo)) return undefined;
  const pacto: Pacto = {
    id: `${a}-${b}-${tipo}`,
    entre: [a, b],
    tipo,
    desde: partida.fecha,
  };
  partida.pactos = [...(partida.pactos ?? []), pacto];
  if (tipo === 'defensa') {
    const [puntos, meses] = config.defensa.rival as [number, number, number];
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const)
      for (const rival of rivalesQueMolesta(partida, x, y))
        apuntarEntre(partida, x, rival, { tipo: 'pactoRival', puntos, meses });
  }
  if (tipo === 'extradicion') {
    const { pocas, imagen } = config.extradicion;
    const [puntos, meses] = imagen as [number, number];
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const)
      if (libertadesDe(y) < pocas && libertadesDe(x) >= pocas)
        enLaImagen(partida, x, puntos, meses);
  }
  return pacto;
}
/** Lo rompe uno de los dos: se pierde lo que daba, se recuerda y empeora su imagen. */
export function romperPacto(partida: Partida, pacto: Pacto, quien: string): Acontecimiento {
  partida.pactos = partida.pactos!.filter((x) => x !== pacto);
  if (!partida.pactos.length) delete partida.pactos;
  const con = elOtro(pacto, quien);
  for (const [x, ahorra] of Object.entries(pacto.ahorra ?? {})) {
    const economia = partida.paises[x]?.economia;
    if (economia) golpear(economia, { capital: 0, productividad: -ahorra, trabajo: 0 });
  }
  const [puntos, meses] = R.recuerda as [number, number];
  apuntarEntre(partida, quien, con, { tipo: 'pactoRoto', puntos, meses });
  const [peor, tiempo] = R.imagen as [number, number];
  enLaImagen(partida, quien, peor, tiempo);
  const yo = partida.jugador.paisId;
  const suya = diplomaciaDe(partida);
  const mio = pacto.entre.includes(yo);
  if (suya && mio) esperar(partida, suya, elOtro(pacto, yo), pacto.tipo);
  const hecho = anotarDiplomacia(
    partida,
    mio ? yo : quien,
    'pactoRoto',
    {
      con: mio ? elOtro(pacto, yo) : con,
      pacto: pacto.tipo,
      ...(mio && quien !== yo ? { ajena: true } : {}),
    },
    { intensidad: mio ? 3 : 2, popularidad: quien === yo ? R.popularidad : 0 },
  );
  if (mio && quien !== yo) avisar(partida, hecho, true);
  return hecho;
}

// ── Lo que se está negociando ──

function contesta(partida: Partida, suya: DiplomaciaPais, trato: TratoPacto, azar: Azar): void {
  const pais = partida.jugador.paisId;
  const { con, tipo, ofrece } = trato;
  const contar = (como: 'bien' | 'mal'): void =>
    avisar(
      partida,
      anotarDiplomacia(
        partida,
        pais,
        'pactoRespuesta',
        { con, pacto: tipo, como, ...(trato.firma ? { hasta: trato.firma } : {}) },
        { intensidad: 2 },
      ),
      false,
    );
  if (impidePacto(partida, pais, con, tipo)) {
    quitarTrato(suya, trato);
    return;
  }
  if (!azar.probabilidad(preverPacto(partida, pais, con, tipo, ofrece).acepta)) {
    quitarTrato(suya, trato);
    esperar(partida, suya, con, tipo);
    contar('mal');
    return;
  }
  const [min, max] = config.firma as [number, number];
  trato.firma = sumarDias(partida.fecha, azar.entero(min, max));
  contar('bien');
}
/** Llega el día: lo vota el Parlamento, si lo hay, y se firma. */
function firmar(partida: Partida, suya: DiplomaciaPais, trato: TratoPacto, azar: Azar): void {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  const { con, tipo, coste } = trato;
  quitarTrato(suya, trato);
  const p = preverPacto(partida, pais, con, tipo);
  if (p.no && !['muchos', 'pronto', 'sobra'].includes(p.no)) return;
  const votos = p.voto ? contarVotos(p.voto, azar) : null;
  if (votos && estado.camara) recordar(estado.camara, 0, votos.aprobada);
  const sale = !votos || votos.aprobada;
  if (sale && (estado.tesoreria ?? 0) < coste) {
    esperar(partida, suya, con, tipo);
    return;
  }
  if (sale) {
    estado.tesoreria! -= coste;
    if (partida.paises[con]!.tesoreria !== undefined) partida.paises[con]!.tesoreria! += coste;
    ponerPacto(partida, pais, con, tipo);
  } else {
    esperar(partida, suya, con, tipo);
    const [puntos, meses] = P.pacto.no as [number, number];
    apuntarEntre(partida, pais, con, { tipo: 'pactoNo', puntos, meses });
  }
  const hecho = anotarDiplomacia(
    partida,
    pais,
    sale ? 'pactoFirmado' : 'pactoRechazado',
    { con, pacto: tipo },
    {
      intensidad: 3,
      coste: sale ? coste : 0,
      popularidad: sale ? p.popularidad : (p.voto?.siSePierde ?? 0),
    },
  );
  if (votos)
    hecho.votacion = {
      escanos: estado.camara?.escanos ?? 0,
      ...votos,
      ...{ cambios: [], dinero: 0, ley: 'pacto' as const },
    };
  avisar(partida, hecho, true);
}
export function pactosCadaDia(partida: Partida, fecha: string, azar: Azar): void {
  const suya = diplomaciaDe(partida);
  for (const trato of [...(suya?.tratos ?? [])]) {
    if (!trato.firma && trato.contesta <= fecha) contesta(partida, suya!, trato, azar);
    else if (trato.firma && trato.firma <= fecha) firmar(partida, suya!, trato, azar);
  }
}

// ── Lo que piden otros ──

type PideAlgo = Extract<Invitacion, { clase: 'pacto' | 'apoyo' | 'extradita' }>;
/** Un aliado en apuros, un país que reclama a alguien, o uno que propone un pacto. */
export function quienPidePacto(partida: Partida, azar: Azar): PideAlgo | null {
  const pais = partida.jugador.paisId;
  const { fecha } = partida;
  const suyos = pactosDe(partida, pais);
  const pone = (de: string): Pick<PideAlgo, 'id' | 'de' | 'desde' | 'hasta'> => ({
    ...{ id: `pide-${de}-${fecha}`, de, desde: fecha, hasta: sumarDias(fecha, P.dias) },
  });
  const hace = sumarMeses(fecha, -1);
  for (const p of suyos.filter((x) => x.tipo === 'defensa')) {
    const de = elOtro(p, pais);
    const grave = partida.paises[de]?.historial?.find(
      (h) => h.fecha > hace && h.intensidad >= P.apoyo.intensidad && h.emergencia,
    );
    if (grave) return { ...pone(de), clase: 'apoyo', hecho: grave.tipo };
  }
  for (const p of suyos.filter((x) => x.tipo === 'extradicion'))
    if (azar.probabilidad(P.extradita.mes)) return { ...pone(elOtro(p, pais)), clase: 'extradita' };
  if (!azar.probabilidad(P.pacto.mes)) return null;
  const opciones = losImportantes(partida, 90).flatMap((de) => {
    if (de === pais) return [];
    const hay = relacionEntre(partida, pais, de);
    return TIPOS_PACTO.filter(
      (tipo) =>
        hay >= config.tipos[tipo].pide + P.pacto.margen &&
        !preverPacto(partida, pais, de, tipo).no &&
        // (Cada uno pide lo que le sirve.)
        (tipo !== 'noAgresion' || hay < 0) &&
        (tipo !== 'energia' || ahorroDe(partida, de, pais) > 0 || ahorroDe(partida, pais, de) > 0),
    ).map((tipo) => ({ de, tipo }));
  });
  if (!opciones.length) return null;
  const { de, tipo } = azar.elegir(opciones);
  return { ...pone(de), clase: 'pacto', pacto: tipo };
}
/** Lo que cuesta decir que sí a lo que piden (dólares). */
export const costeDeLoQuePiden = (partida: Partida, x: PideAlgo): number =>
  x.clase === 'apoyo'
    ? P.apoyo.coste * Math.max(0.1, escalaDe(partida.paises[partida.jugador.paisId]!))
    : 0;
/** Se contesta a lo que piden. */
export function responderPacto(
  partida: Partida,
  suya: DiplomaciaPais,
  x: PideAlgo,
  si: boolean,
  azar: Azar,
): boolean {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  const coste = costeDeLoQuePiden(partida, x);
  if (si && (estado.tesoreria ?? 0) < coste) return false;
  delete suya.invitacion;
  if (x.clase === 'pacto') {
    if (si) {
      const [min, max] = config.firma as [number, number];
      suya.tratos = [
        ...(suya.tratos ?? []),
        {
          ...{ id: `pacto-${x.de}-${x.pacto}-${partida.fecha}`, con: x.de, tipo: x.pacto },
          ...{ ofrece: 0, coste: 0, contesta: partida.fecha },
          firma: sumarDias(partida.fecha, azar.entero(min, max)),
        },
      ];
    } else {
      esperar(partida, suya, x.de, x.pacto);
      const [puntos, meses] = P.pacto.no as [number, number];
      apuntarEntre(partida, pais, x.de, { tipo: 'pactoNo', puntos, meses });
    }
    return true;
  }
  const que = P[x.clase];
  const [puntos, meses] = (si ? que.si : que.no) as unknown as Par;
  apuntarEntre(partida, pais, x.de, {
    tipo: si ? 'pactoCumple' : 'pactoFalla',
    ...{ puntos, meses },
  });
  if (si) {
    estado.tesoreria! -= coste;
    const suyo = partida.paises[x.de]!;
    if (suyo.tesoreria !== undefined) suyo.tesoreria += coste;
    if (x.clase === 'extradita' && libertadesDe(x.de) < config.extradicion.pocas) {
      const [peor, tiempo] = config.extradicion.imagen as [number, number];
      enLaImagen(partida, pais, peor, tiempo);
    }
  } else if (x.clase === 'apoyo') {
    const [peor, tiempo] = P.apoyo.imagen as [number, number];
    enLaImagen(partida, pais, peor, tiempo);
  }
  anotarDiplomacia(
    partida,
    pais,
    x.clase === 'apoyo' ? 'pactoApoyo' : 'pactoExtradita',
    {
      con: x.de,
      pacto: x.clase === 'apoyo' ? 'defensa' : 'extradicion',
      como: si ? 'bien' : 'mal',
    },
    { coste: si ? coste : 0, intensidad: 2, popularidad: si ? que.popularidad : 0 },
  );
  if (!si && azar.probabilidad(que.rompe)) {
    const tipo = x.clase === 'apoyo' ? 'defensa' : 'extradicion';
    const pacto = pactosDe(partida, pais).find((p) => p.tipo === tipo && p.entre.includes(x.de));
    if (pacto) romperPacto(partida, pacto, x.de);
  }
  return true;
}

// ── Cada mes ──

/** Lo que da y lo que cuesta cada pacto, y los que se rompen solos porque la relación ha empeorado mucho. */
export function pactosCadaMes(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  const paises = new Set((partida.pactos ?? []).flatMap((p) => p.entre));
  for (const pais of paises) {
    const estado = partida.paises[pais];
    if (!conDatos(estado)) continue;
    const aprende = loQueAprende(partida, pais) / 12;
    if (aprende) golpear(estado.economia, { capital: 0, productividad: aprende, trabajo: 0 });
    estado.tesoreria += recuperaAlAno(partida, pais) / 12;
    for (const { tipo } of pactosDe(partida, pais))
      estado.tesoreria -= cuestaAlMes(partida, pais, tipo);
  }
  for (const p of [...(partida.pactos ?? [])]) {
    const [a, b] = p.entre;
    if (p.tipo === 'energia') ahorrarEnergia(partida, p);
    const sancionan = sancionesEntre(partida, a, b).length > 0;
    const hay = relacionEntre(partida, a, b);
    const lejos = hay < config.tipos[p.tipo].pide - R.lejos;
    if (!sancionan && !(lejos && azar.probabilidad(R.mes))) continue;
    // (Lo rompe el otro, no el del jugador.)
    romperPacto(partida, p, a === yo ? b : b === yo ? a : azar.elegir([a, b]));
  }
  if (azar.probabilidad(D.mes)) pactanLosDemas(partida, azar);
}
/** Se llega poco a poco a lo que ahorra cada uno. */
function ahorrarEnergia(partida: Partida, pacto: Pacto): void {
  for (const pais of pacto.entre) {
    const economia = partida.paises[pais]?.economia;
    if (!economia) continue;
    const meta = ahorroDe(partida, pais, elOtro(pacto, pais));
    const ya = pacto.ahorra?.[pais] ?? 0;
    const paso = entre(meta - ya, -config.energia.ahorra / 12, config.energia.ahorra / 12);
    if (Math.abs(paso) < 1e-7) continue;
    golpear(economia, { capital: 0, productividad: paso, trabajo: 0 });
    pacto.ahorra = { ...pacto.ahorra, [pais]: ya + paso };
  }
}
/** Otros dos países firman un pacto. */
function pactanLosDemas(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  const lista = losImportantes(partida, D.cuantos).filter((x) => x !== yo);
  if (lista.length < 2) return;
  for (let i = 0; i < 6; i++) {
    const [a, b] = azar.barajar(lista) as [string, string];
    const hay = relacionEntre(partida, a, b);
    const tipos = TIPOS_PACTO.filter(
      (tipo) =>
        hay >= config.tipos[tipo].pide + D.margen &&
        (tipo !== 'noAgresion' || hay < 0) &&
        !impidePacto(partida, a, b, tipo),
    );
    if (!tipos.length) continue;
    const tipo = azar.elegir(tipos);
    if (ponerPacto(partida, a, b, tipo))
      anotarDiplomacia(partida, a, 'pactoFirmado', { con: b, pacto: tipo }, { intensidad: 2 });
    return;
  }
}
