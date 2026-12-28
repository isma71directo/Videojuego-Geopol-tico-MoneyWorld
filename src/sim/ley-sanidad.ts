/**
 * La ley del modelo sanitario (Fase 39): cómo se vota, qué se prevé, cuándo protesta el personal sanitario y lo
 * que hacen los países de la IA. También, las medidas para el personal, que no se votan.
 *
 * El registro de la ley y el día en que se vota están en medidas.ts. Motor puro; parámetros en
 * src/sim/config/sanidad.json.
 */
import { conDatos, servicioDe, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/sanidad.json';
import { anotarDecision } from './decisiones-ia';
import { proyectar, usuarios, type Demografia } from './demografia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { mesDeInfraestructuras } from './infraestructuras';
import type { Agente } from './laboral';
import type { Sistema } from './motor';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { PARTIDAS, totalGastos, totalIngresos } from './presupuesto';
import {
  cambioDePersonal,
  cambioDeSanidad,
  costeDelModelo,
  costeDelPersonal,
  mesDeSanidad,
  popularidadPorEspera,
  type CambioPersonal,
  type CambioSanidad,
  type ModeloSanitario,
  type Sanidad,
} from './sanidad';
import { avanzarServicios } from './servicios';

const { ley: W, ia: Q } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

export type EstadoSanidad = PaisConDatos & { sanidad: Sanidad; demografia: Demografia };
export const conSanidad = (estado: EstadoPais | undefined | null): estado is EstadoSanidad =>
  !!estado && conDatos(estado) && !!estado.sanidad && !!estado.demografia;

// ── Lo que piensan y lo que se vota ──

/** La popularidad que da o quita al aprobarse. */
export function gustoSanidad(
  { modelo }: Pick<Sanidad, 'modelo'>,
  { cobertura = modelo.cobertura, concertada = modelo.concertada }: CambioSanidad,
): number {
  const g = W.gusto;
  const cubre = g.cobertura * (cobertura - modelo.cobertura);
  const pasa = (x: number): number => Math.max(0, x - g.desde);
  const [min, max] = g.limites as [number, number];
  return redondo(
    entre(
      (cubre < 0 ? cubre * g.quitar : cubre) +
        g.concertada * (pasa(concertada) - pasa(modelo.concertada)),
      min,
      max,
    ),
  );
}

/** Los puntos de opinión que da o quita el modelo de ahora, frente al de 2010. */
export function opinionSanidad(
  quien: Agente,
  ahora: ModeloSanitario,
  antes: ModeloSanitario,
): number {
  const p = W[quien];
  return redondo(
    entre(
      p.cobertura * (ahora.cobertura - antes.cobertura) +
        p.concertada * (ahora.concertada - antes.concertada),
      -p.maximo,
      p.maximo,
    ),
  );
}

/** Lo que cuesta de más al año cuando ya funciona entero (dólares; negativo, lo que ahorra). */
export const costeDeLaLey = (estado: EstadoSanidad, cambio: CambioSanidad): number => {
  const { modelo } = estado.sanidad;
  return costeDelModelo(estado, { ...modelo, ...cambio }) - costeDelModelo(estado, modelo);
};

/** Lo que se prevé que voten los diputados. Null si no hay Parlamento. */
export function preverVotoSanidad(
  estado: EstadoPais,
  cambio: CambioSanidad,
  { campana = 0, huelga = 0 }: { campana?: number; huelga?: number } = {},
): PrevisionVoto | null {
  if (!conSanidad(estado)) return null;
  const { base, porPopularidad, porCoste, porDeficit } = W.voto;
  const gusto = gustoSanidad(estado.sanidad, cambio);
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const parte = costeDeLaLey(estado, cambio) / ingresos;
  const cuentas =
    parte > 0 ? -porCoste * parte * (1 + porDeficit * deficit) : -porCoste * parte * deficit;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: base + porPopularidad * gusto },
      { factor: 'coste', valor: entre(cuentas, -0.35, 0.15) },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
      ...(huelga ? [{ factor: 'huelga' as const, valor: huelga }] : []),
    ],
    gusto,
  );
}

/** ¿Hasta cuándo no se puede cambiar otra vez el modelo? Null si ya se puede. */
export function sanidadDesde(
  { sanidad }: Pick<EstadoPais, 'sanidad'>,
  fecha: string,
): string | null {
  const desde = sanidad?.desde ? sumarMeses(sanidad.desde, W.meses) : null;
  return desde && desde > fecha ? desde : null;
}
/** ¿Y las medidas para el personal? */
export function personalDesde(
  { sanidad }: Pick<EstadoPais, 'sanidad'>,
  fecha: string,
): string | null {
  const desde = sanidad?.personalDesde ? sumarMeses(sanidad.personalDesde, W.mesesPersonal) : null;
  return desde && desde > fecha ? desde : null;
}

/** La probabilidad de que el personal sanitario convoque una huelga por la ley. */
export function riesgoPorSanidad(
  { sanidad, laboral }: Pick<EstadoPais, 'sanidad' | 'laboral'>,
  { cobertura, concertada }: CambioSanidad,
): number {
  if (!sanidad) return 0;
  const p = W.protesta;
  const { modelo } = sanidad;
  const molesta =
    p.cobertura * Math.max(0, modelo.cobertura - (cobertura ?? modelo.cobertura)) +
    p.concertada * Math.max(0, (concertada ?? modelo.concertada) - modelo.concertada) -
    p.desde;
  return Math.round(100 * entre((molesta * (laboral?.sindical ?? 50)) / 50, 0, p.maxima)) / 100;
}

/** Se vota la ley (o se aprueba por decreto, donde no se vota) y queda anotada en el historial. */
export function votarSanidad(
  partida: Partida,
  pais: string,
  pide: CambioSanidad,
  azar: Azar,
  {
    fecha = partida.fecha,
    campana = 0,
    votosDeHuelga = 0,
  }: { fecha?: string; campana?: number; votosDeHuelga?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conSanidad(estado)) return null;
  const cambio = cambioDeSanidad(estado, pide);
  if (!cambio) return null;
  const { camara, sanidad } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota
    ? preverVotoSanidad(estado, cambio, { campana, huelga: votosDeHuelga })
    : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoSanidad(sanidad, cambio);
  const coste = costeDeLaLey(estado, cambio);
  const antes = { ...sanidad.modelo };
  const amplia = (cambio.cobertura ?? antes.cobertura) >= antes.cobertura;
  if (votos.aprobada) {
    Object.assign(sanidad.modelo, cambio);
    sanidad.desde = fecha;
  }
  return anotarDecision(
    partida,
    pais,
    !votos.aprobada
      ? 'sanidadRechazada'
      : amplia && cambio.cobertura !== undefined
        ? 'sanidadAmplia'
        : 'sanidadReforma',
    {
      fecha,
      intensidad: 2,
      popularidad: votos.aprobada ? gusto : (prevision?.siSePierde ?? 0),
      votacion: {
        escanos: camara?.escanos ?? 0,
        ...votos,
        ...(seVota ? {} : { decreto: true }),
        cambios: [],
        dinero: 0,
        ley: 'sanidad',
      },
      sanidad: { cambio, antes, coste },
    },
  );
}

/** Cambia las medidas para el personal: no se votan. Devuelve si se ha podido. */
export function decidirPersonal(
  partida: Partida,
  pais: string,
  pide: CambioPersonal,
  fecha = partida.fecha,
): boolean {
  const estado = partida.paises[pais];
  if (!conSanidad(estado) || personalDesde(estado, fecha)) return false;
  const cambio = cambioDePersonal(estado, pide);
  if (!cambio) return false;
  const { sanidad } = estado;
  const antes = costeDelPersonal(estado);
  Object.assign(sanidad.politica, cambio);
  sanidad.personalDesde = fecha;
  anotarDecision(partida, pais, 'personalSanitario', {
    fecha,
    intensidad: 1,
    popularidad: 0,
    personalSanitario: { cambio, coste: costeDelPersonal(estado) - antes },
  });
  return true;
}

// ── Lo que se prevé ──

export interface PrevisionSanidad {
  /** Días de espera, parte de los puestos sin cubrir y calidad (0 a 100). */
  espera: number;
  vacantes: number;
  calidad: number;
  personal: number;
  /** Lo que lleva la mortalidad (para la esperanza de vida) y lo que cuesta al año. */
  demografia: Demografia;
  coste: number;
  estado: EstadoSanidad;
}
/**
 * Cómo estará la sanidad dentro de unos años si se cambia algo y todo lo demás sigue igual. `gasto`: lo que se
 * gasta en el Ministerio frente a ahora (veces).
 */
export function preverSanidad(
  estado: EstadoSanidad,
  {
    modelo,
    politica,
    gasto = 1,
  }: { modelo?: CambioSanidad; politica?: CambioPersonal; gasto?: number },
  anios: number,
): PrevisionSanidad {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    sanidad: estado.sanidad,
    infraestructuras: estado.infraestructuras,
    territorio: estado.territorio,
  }) as unknown as EstadoSanidad;
  const { sanidad, presupuesto, economia } = copia;
  Object.assign(sanidad.modelo, modelo);
  Object.assign(sanidad.politica, politica);
  if (gasto !== 1) {
    // (Con más o menos dinero, también cambian los puestos.)
    const { sanidad: suyo } = presupuesto.ministerios;
    for (const p of PARTIDAS) suyo[p] *= gasto;
    presupuesto.empleados.sanidad *= gasto;
  }
  for (let mes = 0; mes < anios * 12; mes++) {
    mesDeInfraestructuras(copia);
    mesDeSanidad(copia);
    if (presupuesto.servicios) avanzarServicios(presupuesto.servicios, presupuesto, economia);
    if (mes % 12 === 11) {
      copia.demografia = proyectar(copia.demografia, 1, {
        ...(presupuesto.servicios ? { sanidad: presupuesto.servicios.calidad.sanidad } : {}),
      });
      // (Con más mayores, hay más enfermos para el mismo dinero.)
      if (presupuesto.usuarios) {
        presupuesto.usuarios.sanidad = usuarios(copia.demografia, 'sanidad');
      }
    }
  }
  return {
    espera: sanidad.espera,
    vacantes: sanidad.vacantes,
    calidad: presupuesto.servicios?.calidad.sanidad ?? 50,
    personal: sanidad.personal,
    demografia: copia.demografia,
    coste: costeDelModelo(copia) + costeDelPersonal(copia),
    estado: copia,
  };
}

// ── Qué hace la IA ──

/** Lo que cambiaría del modelo un Gobierno de la IA hoy; null si no ve motivo. */
export function loQueHariaConLaSanidad(estado: EstadoSanidad): CambioSanidad | null {
  const { economia, presupuesto, sanidad } = estado;
  const { modelo: m, espera, base } = sanidad;
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pibNominal(economia);
  const larga = espera > base.espera * Q.esperaLarga;
  if ((saldo < Q.cuentasMalas || larga) && m.concertada < Q.concertadaMaxima) {
    return { concertada: m.concertada + Q.concertada };
  }
  if (saldo < Q.cuentasMuyMalas && m.cobertura > 0.3) {
    return { cobertura: m.cobertura + Q.recorta };
  }
  if (saldo > Q.cuentasSanas && m.cobertura < 0.98) {
    return { cobertura: m.cobertura + Q.cobertura };
  }
  return null;
}
/** Y para el personal. */
export function loQueHariaConElPersonal(estado: EstadoSanidad): CambioPersonal | null {
  const { economia, presupuesto, sanidad } = estado;
  const { politica: p, vacantes } = sanidad;
  const saldo = (totalIngresos(presupuesto) - totalGastos(presupuesto)) / pibNominal(economia);
  if (vacantes > Q.vacantes && saldo > Q.cuentasMalas) {
    return p.plazas < 1.5
      ? { plazas: p.plazas + Q.plazas }
      : { incentivo: p.incentivo + Q.incentivo, fuera: Q.fuera };
  }
  if (saldo < Q.cuentasMuyMalas && p.incentivo + p.fuera > 0) return { incentivo: 0, fuera: 0 };
  // (Sin vacantes, no hacen falta tantas plazas.)
  return vacantes === 0 && p.plazas > 1 ? { plazas: 1, fuera: 0 } : null;
}

function comoIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conSanidad(estado)) return;
  // (Una mala Presidencia deja las reformas para más tarde.)
  if (azar.probabilidad(Math.max(0, 50 - servicioDe(estado, 'presidencia')) / 60)) return;
  const personal = loQueHariaConElPersonal(estado);
  if (personal) {
    decidirPersonal(partida, pais, personal, fecha);
    return;
  }
  const { desde } = estado.sanidad;
  if (desde && sumarMeses(desde, Q.espera) > fecha) return;
  const cambio = loQueHariaConLaSanidad(estado);
  if (cambio) votarSanidad(partida, pais, cambio, azar, { fecha });
}

/** Cada mes: el personal, las camas, las listas de espera y lo que se nota. */
export const sistemaSanidad: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conSanidad(estado)) continue;
      const propio = id === partida.jugador.paisId;
      if (!propio && azar.probabilidad(1 / Q.cadaMeses)) comoIa(partida, id, fecha, azar);
      mesDeSanidad(estado);
      const { sanidad } = estado;
      if (propio) (sanidad.serie ??= []).push(Math.round(sanidad.espera));
      estado.popularidad = entre(estado.popularidad + popularidadPorEspera(sanidad), 0, 100);
    }
  }
};
