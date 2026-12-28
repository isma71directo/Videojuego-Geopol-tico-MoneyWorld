/**
 * Cómo se cuenta lo que pasa en el mundo (Fase 23): el titular con su ciudad, lo que ha pasado y
 * sus cifras. Lo usan los avisos, las noticias y el historial de cada país.
 */
import { dineroConSigno, dolares, enteros, textoTipo } from '../compartido/formato';
import { t } from '../i18n';
import { claseDe, type Acontecimiento } from '../sim/acontecimientos';
import type { Efecto } from '../av/sonido';
import type { NombreIcono } from '../av/iconos';
import type { TipoAccion } from '../sim/acciones-datos';
import { ICONO_ACCION } from './iconos-acciones';
import { datosDeLaEpidemia } from './nombres-epidemias';
import { INFRA } from '../sim/infraestructuras';
import {
  cantidadInfra,
  cifrasDelCombustible,
  cifrasDeLaNuclear,
  datosDeLasInfraestructuras,
  nombreInfra,
  porMwh,
} from './nombres-infraestructuras';
import { cifrasDeInternet, datosDeInternet } from './nombres-telecom';
import { cifrasDeAgua, datosDeAgua } from './nombres-agua';
import { cifrasDeComercio, datosDeComercio } from './nombres-comercio';
import { cifrasDeImagen, datosDeDiplomacia, datosDeImagen } from './nombres-diplomacia';
import { datosDeOrganizaciones } from './nombres-organizaciones';
import { datosDeGestos } from './nombres-grupos';
import { datosDeDiscurso } from './nombres-opinion';
import { datosDeSecretos } from './nombres-secretos';
import { cifrasDeEmpresas, datosDeEmpresas } from './nombres-empresas';
import { cifrasDeIndustria, datosDeIndustria } from './nombres-industria';
import { datosDeTiendas } from './nombres-tiendas';
import { cifrasDeRamas, datosDeRamas } from './nombres-ramas';
import { cifrasDeRecursos, datosDeRecursos } from './nombres-recursos';
import { cifrasDeVivienda, datosDeVivienda } from './nombres-vivienda';
import { lineasDeHuelga, titularDeHuelga } from './nombres-huelgas';
import { nombreRegion } from '../sim/regiones';
import { DECISIONES_HACIENDA, LEY, type TipoLey } from '../sim/decisiones-ia';
import type { ClaseHecho, TipoHecho } from '../sim/acontecimientos';
import type { LeyVotada } from '../sim/parlamento';
import { ICONO_MINISTERIO } from './presupuesto-en-vivo';
import { el } from './dom';
import { elBancoInicial } from './nombres-banco';
import { datosDelGobierno } from './nombres-gobierno';
import { nombreDelBanco } from './nombres-bancos';
import { datosDeLaReunion } from './nombres-reunion';
import { codigoDelBanco, nombreMoneda } from './nombres-moneda';

/** Lo que hace falta de una ciudad para poner un suceso en ella. */
export interface Lugar {
  nombre: string;
  pais: string;
  lat: number;
  lon: number;
  poblacion?: number | null;
}

interface Contexto {
  nombreDe: (pais: string) => string;
  ciudades: () => readonly Lugar[];
  /** La ciudad principal de una región: [longitud, latitud]. */
  sitioDeRegion?: (region: string) => readonly [number, number] | undefined;
  capitalDe?: (pais: string) => string | undefined;
}

let contexto: Contexto = { nombreDe: (pais) => pais, ciudades: () => [] };
let porPais: Map<string, Lugar[]> | null = null;

/** La pantalla dice cómo se llama cada país y qué ciudades hay. */
export function ponerContexto(nuevo: Contexto): void {
  contexto = nuevo;
  porPais = null;
}

/** La ciudad de un suceso: siempre la misma; las grandes salen más. */
export function lugarDe(
  hecho: Pick<Acontecimiento, 'pais' | 'lugar' | 'energia' | 'recursos' | 'industria' | 'empresa'>,
): Lugar | null {
  // (Un accidente nuclear, en la región de la central; un yacimiento, una mina o un plan industrial, en la suya.)
  const donde =
    hecho.energia?.accidente?.region ??
    hecho.recursos?.region ??
    hecho.industria?.region ??
    hecho.empresa?.region;
  if (donde) {
    const sitio = contexto.sitioDeRegion?.(donde);
    if (sitio)
      return { nombre: nombreRegion(donde), pais: hecho.pais, lon: sitio[0], lat: sitio[1] };
  }
  if (!porPais?.size) {
    porPais = new Map();
    for (const ciudad of contexto.ciudades()) {
      const suyas = porPais.get(ciudad.pais);
      if (suyas) suyas.push(ciudad);
      else porPais.set(ciudad.pais, [ciudad]);
    }
  }
  const ciudades = porPais.get(hecho.pais);
  if (!ciudades?.length) return null;
  const peso = (c: Lugar): number => Math.sqrt(Math.max(5000, c.poblacion ?? 0));
  let resto = hecho.lugar * ciudades.reduce((total, c) => total + peso(c), 0);
  for (const ciudad of ciudades) {
    resto -= peso(ciudad);
    if (resto <= 0) return ciudad;
  }
  return ciudades.at(-1)!;
}

/** Cómo se llama una ley y lo que hace. */
export const nombreDeLaLey = (ley: LeyVotada): string =>
  t(ley in LEY ? `juego.hechos.tipos.${ley}.nombre` : `juego.banco.ley.nombres.${ley}`);
export const textoDeLaLey = (ley: TipoLey): string => t(`juego.hechos.tipos.${ley}.texto`);

/** «Inundaciones en Valencia». */
const textoDeEmpresa = ({ tipo, empresa }: Acontecimiento): string =>
  tipo === 'traslado' && empresa ? 'textoEmpresa' : 'texto';
export function titularDe(hecho: Acontecimiento): string {
  const pais = contexto.nombreDe(hecho.pais);
  const deHuelga = titularDeHuelga(hecho, pais);
  if (deHuelga) return deHuelga;
  if (hecho.resultado && familiaDelResultado(hecho) === 'resultados') {
    return t(`juego.hechos.titularResultado.${hecho.resultado}`, {
      ley: t(`juego.hechos.tipos.${hecho.tipo}.nombre`),
      pais,
    });
  }
  if (hecho.accion && hecho.resultado) {
    return t(`juego.hechos.titularAccion.${hecho.resultado}`, { accion: accionDe(hecho), pais });
  }
  // (La gran empresa que amenaza con irse, por su nombre: Fase 55.)
  const cual = hecho.tipo === 'traslado' && hecho.empresa ? 'titularEmpresa' : 'titular';
  return t(`juego.hechos.tipos.${hecho.tipo}.${cual}`, {
    ...datosDeLaReunion(hecho, contexto.nombreDe),
    ...datosDeLosRefugiados(hecho),
    ...datosDeLaEpidemia(hecho),
    ...datosDeLasInfraestructuras(hecho),
    accion: accionDe(hecho),
    region: hecho.territorio?.region ? nombreRegion(hecho.territorio.region) : '',
    ...datosDeInternet(hecho, pais),
    ...datosDeVivienda(hecho, pais),
    ...datosDeAgua(hecho, pais),
    ...datosDeRecursos(hecho, pais),
    ...datosDeRamas(hecho),
    ...datosDeIndustria(hecho),
    ...datosDeTiendas(hecho),
    ...datosDeEmpresas(hecho),
    ...datosDeComercio(hecho),
    ...datosDeImagen(hecho),
    ...datosDeDiplomacia(hecho),
    ...datosDeSecretos(hecho),
    ...datosDeGestos(hecho),
    ...datosDeDiscurso(hecho),
    ...datosDeOrganizaciones(hecho),
    ...datosDelBanco(hecho),
    ...datosDeLaMoneda(hecho),
    ...datosDeLaRegulacion(hecho),
    ...datosDelGobierno(hecho.pais, hecho.ministros),
    ley: hecho.ley ? nombreDeLaLey(hecho.ley) : '',
    pais,
    lugar: lugarDe(hecho)?.nombre ?? pais,
    entidad: entidadDe(hecho),
    destino: destinoDe(hecho),
    sector: sectorDe(hecho),
    orden: hecho.orden ? t(`juego.bancos.socio.ordenes.${hecho.orden}.noticia`) : '',
    ofrece:
      hecho.nivel === undefined ? '' : t(`juego.bancos.centro.niveles.${hecho.nivel}.noticia`),
    cae: caeDe(hecho),
    acreedor: acreedorDe(hecho),
    queFin: hecho.fin ? t(`juego.prestamos.fines.${hecho.fin}.que`) : '',
    impuesto: hecho.votacion?.cambios[0]
      ? t(`juego.impuestos.nombres.${hecho.votacion.cambios[0].impuesto}`).toLowerCase()
      : '',
  });
}

/** Cómo se llama la acción de un ministerio (tarea f33-t1) y dónde se hace. */
export const nombreDeLaAccion = (accion: TipoAccion): string =>
  t(`juego.acciones.tipos.${accion}.nombre`);
export const textoDeLaAccion = (accion: TipoAccion): string =>
  t(`juego.acciones.tipos.${accion}.que`);
const accionDe = ({ accion, sitio }: Acontecimiento): string =>
  accion ? nombreDeLaAccion(accion) + (sitio ? ` (${sitio})` : '') : '';

/** El otro país de un hecho y, en la crisis de un banco, cómo se llama. */
const destinoDe = ({ para }: Acontecimiento): string => (para ? contexto.nombreDe(para.pais) : '');
const entidadDe = ({ pais, entidad }: Acontecimiento): string =>
  entidad === undefined ? contexto.nombreDe(pais) : nombreDelBanco(pais, entidad);

/** El país al que se le debe. */
const acreedorDe = ({ acreedor }: Acontecimiento): string =>
  acreedor ? contexto.nombreDe(acreedor.pais) : '';

/** El sector de un acuerdo de crédito. */
const sectorDe = ({ sector }: Acontecimiento): string =>
  sector ? t(`juego.bancos.acuerdos.elSector.${sector}`) : '';

/** Lo que ha caído la bolsa en un desplome. */
const caeDe = ({ bolsa }: Acontecimiento): string =>
  bolsa ? `${Math.round(100 * bolsa.cae)} %` : '';

/** Lo que hace falta para contar lo que decide un banco central (Fase 26). */
const datosDelBanco = ({ banco }: Acontecimiento): Record<string, string> =>
  banco
    ? {
        Banco: elBancoInicial(banco.id),
        tipo: banco.tipo === undefined ? '' : textoTipo(banco.tipo),
        perfil: banco.perfil ? t(`juego.banco.perfiles.${banco.perfil}.nombre`).toLowerCase() : '',
      }
    : {};

const sinSigno = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
/** Lo que hace falta para contar lo que le pasa a una moneda (Fase 27). */
const datosDeLaMoneda = ({ moneda }: Acontecimiento): Record<string, string> =>
  moneda
    ? {
        caida: `${sinSigno.format(Math.abs(moneda.caida ?? 0) * 100)} %`,
        ancla: moneda.ancla ? t(`juego.moneda.anclas.${moneda.ancla}`) : '',
        antigua: nombreMoneda(codigoDelBanco(moneda.de ?? moneda.id)),
        nueva: moneda.de ? nombreMoneda(codigoDelBanco(moneda.id)) : '',
      }
    : {};

/** Lo que hace falta para contar un cambio en la regulación de los bancos (Fase 28). */
const datosDeLaRegulacion = ({ regulacion }: Acontecimiento): Record<string, string> =>
  regulacion
    ? {
        medida: t(
          `juego.bancos.regulacion.${regulacion.que}.${regulacion.ahora > regulacion.antes ? 'sube' : 'baja'}`,
        ),
        que: t(`juego.bancos.regulacion.${regulacion.que}.cambio`, {
          antes: `${sinSigno.format(regulacion.antes)} %`,
          ahora: `${sinSigno.format(regulacion.ahora)} %`,
        }),
      }
    : {};

/** El nombre de un país y el de su capital, como los da la pantalla. */
export const nombrePais = (pais: string): string => contexto.nombreDe(pais);
/** «Galicia, Asturias y 3 más»; si son de un país sin regiones, el país. */
function nombresDeRegiones(regiones: readonly string[], pais: string): string {
  if (regiones.length === 1 && !regiones[0]) return nombrePais(pais);
  const nombres = regiones.slice(0, 2).map(nombreRegion);
  const mas = regiones.length - nombres.length;
  return mas > 0
    ? t('juego.energia.precio.yMas', { nombres: nombres.join(', '), n: String(mas) })
    : nombres.join(', ');
}
export const capitalDe = (pais: string): string =>
  contexto.capitalDe?.(pais) ?? contexto.nombreDe(pais);

const signo = new Intl.NumberFormat('es-ES', {
  signDisplay: 'exceptZero',
  maximumFractionDigits: 1,
});
export const conSigno = (n: number): string => signo.format(n).replace('-', '−');

export interface Cifra {
  id: string;
  nombre: string;
  valor: string;
  tono: 'bien' | 'mal' | 'neutro';
}

/** Cómo se llama el dinero de cada hecho (por defecto, el que crea un banco central). */
const DINERO: Partial<Record<TipoHecho, [string, Cifra['tono']]>> = {
  contagio: ['dineroPerdido', 'mal'],
  prestamoPerdido: ['dineroPerdido', 'mal'],
  exposicionReducida: ['dineroSacado', 'neutro'],
  prestamoBancos: ['dineroPrestado', 'neutro'],
  bancaPublica: ['dineroPublico', 'neutro'],
  bancaPublicaMenos: ['dineroPublico', 'neutro'],
  accionesCompradas: ['dineroInvertido', 'neutro'],
  accionesVendidas: ['dineroCobrado', 'neutro'],
  bancoVendido: ['dineroCobrado', 'neutro'],
  acuerdoCredito: ['prestanAlAnio', 'neutro'],
  parteComprada: ['dineroInvertido', 'neutro'],
  parteVendida: ['dineroCobrado', 'neutro'],
  // (Lo que tenía el Estado en el banco.)
  crisisBancaria: ['dineroPerdido', 'mal'],
  prestamoConFin: ['importePrestamo', 'neutro'],
  obraTerminada: ['importePrestamo', 'neutro'],
  obraAbandonada: ['importePrestamo', 'neutro'],
  ayudasAcabadas: ['importePrestamo', 'neutro'],
  bonosVendidos: ['bonosComprados', 'neutro'],
  presionAcreedor: ['deudaVendida', 'mal'],
  deudaAPais: ['importePrestamo', 'neutro'],
  deudaComprada: ['dineroInvertido', 'neutro'],
  deudaVendida: ['dineroCobrado', 'neutro'],
  deudaPerdida: ['dineroPerdido', 'mal'],
  presionHecha: ['compensacion', 'neutro'],
  acuerdoReunion: ['dineroRecibido', 'neutro'],
  pagoPublicado: ['dineroPagado', 'neutro'],
};

/** En lo que se vende, los «daños» son lo que se ha perdido. */
const VENTAS: readonly TipoHecho[] = [
  'accionesVendidas',
  'bancoVendido',
  'parteVendida',
  'deudaVendida',
];

/** Las cifras de un suceso (solo las que cuentan algo). */
export function cifrasDe(hecho: Acontecimiento): Cifra[] {
  const cifras: Cifra[] = [];
  const poner = (id: string, valor: string, tono: Cifra['tono']): void => {
    cifras.push({ id, nombre: t(`juego.hechos.datos.${id}`), valor, tono });
  };
  if (hecho.fallecidos > 0) poner('fallecidos', enteros(hecho.fallecidos), 'mal');
  if (hecho.danos >= 1e6) {
    const id = VENTAS.includes(hecho.tipo) ? 'perdida' : 'danos';
    poner(id, dolares(hecho.danos), 'mal');
  }
  if (hecho.danos <= -1e6) poner('ganancia', dolares(-hecho.danos), 'bien');
  if (hecho.coste >= 1e6) poner('coste', dolares(hecho.coste), 'mal');
  if (Math.abs(hecho.pib) >= 0.0005) {
    poner('pib', `${conSigno(hecho.pib * 100)} %`, hecho.pib < 0 ? 'mal' : 'bien');
  }
  const v = hecho.votacion;
  if (v && !v.decreto) {
    poner('votos', `${enteros(v.aFavor)} – ${enteros(v.enContra)}`, v.aprobada ? 'bien' : 'mal');
  }
  if (v?.aprobada && Math.abs(v.dinero) >= 1e6) {
    poner('recauda', dineroConSigno(v.dinero), v.dinero > 0 ? 'bien' : 'mal');
  }
  if (hecho.dinero) {
    const [id, tono] = DINERO[hecho.tipo] ?? ['dineroCreado', 'neutro'];
    poner(id, dolares(hecho.dinero), tono);
  }
  const { refugiados: r } = hecho;
  // (Cuántos llegan o huyen ya lo dice el titular.)
  if (r?.entran !== undefined) {
    const { personas, entran, sinPermiso = 0 } = r;
    poner('acogidos', enteros(entran), 'neutro');
    if (sinPermiso > 0) poner('sinPermiso', enteros(sinPermiso), 'mal');
    if (personas > entran + sinPermiso) {
      poner('enOtros', enteros(personas - entran - sinPermiso), 'neutro');
    }
  }
  const { territorio } = hecho;
  if (territorio?.renta !== undefined) {
    const { renta, personas = 0 } = territorio;
    poner('rentaRegion', `${conSigno(renta * 100)} %`, renta < 0 ? 'mal' : 'bien');
    poner(
      'habitantesRegion',
      `${personas > 0 ? '+' : ''}${enteros(personas)}`,
      personas < 0 ? 'mal' : 'bien',
    );
  }
  if (territorio?.reparto !== undefined) {
    poner(
      'reparto',
      `${conSigno(territorio.antes! * 100)} → ${conSigno(territorio.reparto * 100)}`,
      'neutro',
    );
  }
  const { infraestructuras: i } = hecho;
  if (i) {
    if (i.edificios && !(i.que && INFRA[i.que].red))
      poner('edificios', enteros(i.edificios), 'neutro');
    if (i.plazas && i.que && INFRA[i.que].red) {
      const mas = hecho.tipo !== 'cierreDecidido' && i.decision !== 'dejar';
      poner(
        'distancia',
        cantidadInfra(i.que, { edificios: 0, cap: i.plazas }),
        mas ? 'bien' : 'mal',
      );
    } else if (i.plazas) {
      const mas = hecho.tipo !== 'cierreDecidido';
      poner('plazasObra', `${mas ? '+' : '−'}${enteros(i.plazas)}`, mas ? 'bien' : 'mal');
    }
    if (i.meses) {
      poner('mesesObras', t('juego.infraestructuras.meses', { n: String(i.meses) }), 'neutro');
    }
    if (i.antes !== undefined && i.ahora !== undefined) {
      poner('estadoEdificios', `${i.antes} → ${i.ahora}`, i.ahora > i.antes ? 'bien' : 'mal');
    } else if (i.ahora !== undefined) poner('estadoEdificios', String(i.ahora), 'mal');
    for (const c of i.conserva ?? []) {
      cifras.push({
        id: `conserva-${c.que}`,
        nombre: nombreInfra(c.que),
        valor: `${Math.round(100 * c.antes)} % → ${Math.round(100 * c.ahora)} %`,
        tono: c.ahora > c.antes ? 'bien' : 'mal',
      });
    }
  }
  if (hecho.energia?.falta) {
    poner(
      'faltaElectricidad',
      `${Math.round(1000 * hecho.energia.falta) / 10} %`.replace('.', ','),
      'mal',
    );
  }
  const { precio, apagon, combustible } = hecho.energia ?? {};
  for (const c of cifrasDelCombustible(combustible, hecho.tipo)) poner(...c);
  for (const c of cifrasDeLaNuclear(hecho.energia ?? {})) poner(...c);
  for (const c of cifrasDeInternet(hecho.telecom)) poner(...c);
  for (const c of cifrasDeVivienda(hecho.vivienda)) poner(...c);
  for (const c of cifrasDeAgua(hecho.agua)) poner(...c);
  for (const c of cifrasDeRecursos(hecho.recursos, hecho.tipo)) poner(...c);
  for (const c of cifrasDeRamas(hecho.ramas)) poner(...c);
  for (const c of cifrasDeIndustria(hecho.industria, hecho.tipo)) poner(...c);
  for (const c of cifrasDeEmpresas(hecho.empresa, hecho.tipo)) poner(...c);
  for (const c of cifrasDeComercio(hecho.comercio)) poner(...c);
  for (const c of cifrasDeImagen(hecho.imagen)) poner(...c);
  for (const cual of ['hogares', 'industria'] as const) {
    const suyo = precio?.[cual];
    if (!suyo) continue;
    const [de, a] = suyo;
    poner(
      cual === 'hogares' ? 'luzHogares' : 'luzEmpresas',
      `${Math.round(de)} → ${porMwh(a)}`,
      a > de ? 'mal' : 'bien',
    );
  }
  if (precio?.estado) {
    poner(
      'luzEstado',
      `${precio.estado > 0 ? '+' : ''}${dolares(precio.estado)}`,
      precio.estado > 0 ? 'mal' : 'bien',
    );
  }
  if (apagon) {
    poner('sinLuzRegiones', nombresDeRegiones(apagon.regiones, hecho.pais), 'mal');
    poner(
      'sinLuzDias',
      t(apagon.dias === 1 ? 'juego.energia.precio.unDia' : 'juego.energia.precio.dias', {
        n: String(apagon.dias),
      }),
      'mal',
    );
  }
  if (hecho.empleos) poner('empleos', enteros(hecho.empleos), hecho.empleos > 0 ? 'bien' : 'mal');
  if (hecho.banco?.tipo !== undefined && hecho.banco.de !== undefined) {
    const { de, tipo } = hecho.banco;
    poner('tipo', `${textoTipo(de)} → ${textoTipo(tipo)}`, 'neutro');
  }
  if (Math.abs(hecho.popularidad) >= 0.05) {
    poner(
      'popularidad',
      t('juego.hechos.puntos', { puntos: conSigno(hecho.popularidad) }),
      hecho.popularidad < 0 ? 'mal' : 'bien',
    );
  }
  return cifras;
}

/** El icono de lo que pasa; las leyes llevan el de su ministerio. */
const ICONOS: Partial<Record<TipoHecho, NombreIcono>> = {
  terremoto: 'terremoto',
  tsunami: 'ola',
  huracan: 'huracan',
  inundacion: 'inundacion',
  sequia: 'sol',
  incendio: 'incendio',
  volcan: 'volcan',
  deslizamiento: 'deslizamiento',
  calor: 'sol',
  frio: 'nieve',
  epidemia: 'virus',
  plaga: 'plaga',
  accidenteTren: 'transportes',
  accidenteAereo: 'avion',
  accidenteIndustrial: 'industria',
  accidenteMinero: 'pico',
  accidenteNuclear: 'uranio',
  vertido: 'petroleo',
  apagon: 'apagon',
  ciberataque: 'telecomunicaciones',
  crisisBancaria: 'billete',
  crisisMoneda: 'divisas',
  crisisVivienda: 'vivienda',
  impagoProveedores: 'deuda',
  impagoSueldos: 'billete',
  presionAcreedor: 'diplomacia',
  bonosVendidos: 'poblacion',
  deudaAPais: 'deuda',
  deudaComprada: 'mundo',
  deudaVendida: 'mundo',
  deudaPerdida: 'mundo',
  presionHecha: 'diplomacia',
  estallidoSocial: 'incendio',
  caidaGobierno: 'gobierno',
  medidaQuiebra: 'deuda',
  prestamoConFin: 'deuda',
  obraTerminada: 'transportes',
  obraAbandonada: 'transportes',
  ayudasAcabadas: 'billete',
  crisisExportaciones: 'comercio',
  crisisAlimentaria: 'agricultura',
  cierreEmpresas: 'empresas',
  traslado: 'traslado',
  manifestaciones: 'megafono',
  huelga: 'megafono',
  disturbios: 'incendio',
  corrupcion: 'justicia',
  inversion: 'inversion',
  yacimiento: 'gema',
  cosecha: 'agricultura',
  turismo: 'maleta',
  deporte: 'trofeo',
  avance: 'ciencia',
  ayudaExterior: 'ayuda',
  rescate: 'deuda',
  impago: 'deuda',
  impuestosAprobados: 'parlamento',
  impuestosRechazados: 'parlamento',
  impuestosDecreto: 'impuestos',
  impuestoNuevo: 'impuestos',
  migracionAbierta: 'pasaporte',
  migracionCerrada: 'pasaporte',
  llegadaRefugiados: 'refugiados',
  huidaRefugiados: 'refugiados',
  migracionRechazada: 'parlamento',
  familiasAprobada: 'familia',
  familiasRecortada: 'familia',
  familiasRechazada: 'parlamento',
  laboralAprobada: 'convenio',
  laboralRecortada: 'contrato-temporal',
  laboralRechazada: 'parlamento',
  pensionesMejora: 'pensiones',
  pensionesReforma: 'pensiones',
  pensionesRechazada: 'parlamento',
  sanidadAmplia: 'tarjeta-sanitaria',
  sanidadReforma: 'hospital',
  sanidadRechazada: 'parlamento',
  personalSanitario: 'enfermera',
  leyEducacion: 'educacion',
  educacionRechazada: 'parlamento',
  medidasEducacion: 'pizarra',
  huelgaConvocada: 'megafono',
  epidemiaNueva: 'virus',
  epidemiaLlega: 'virus',
  epidemiaAcaba: 'virus',
  vacunaLista: 'jeringa',
  confinamiento: 'candado',
  huelgaDesconvocada: 'apreton',
  conservacion: 'mantenimiento',
  reparacion: 'grua',
  reparacionAcaba: 'grua',
  cierreEdificios: 'grieta',
  obraNueva: 'grua',
  inauguracion: 'infraestructuras',
  obraRetrasada: 'reloj-arena',
  obraEncarecida: 'billete',
  obraCorrupta: 'esposas',
  obraCaso: 'justicia',
  obraCancelada: 'grua',
  cierreDecidido: 'reducir',
  empresaQuiebra: 'peaje',
  peajesDecididos: 'peaje',
  peajesFin: 'peaje',
  politicaEnergia: 'energia',
  faltaLuz: 'bombilla',
  precioLuz: 'bombilla',
  subeLuz: 'bombilla',
  bajaLuz: 'bombilla',
  combustible: 'barril',
  cortaCombustible: 'gasoducto',
  vuelveCombustible: 'gasoducto',
  paroPozos: 'petroleo',
  busquedaAcaba: 'petroleo',
  residuos: 'almacen-nuclear',
  residuosCasi: 'uranio',
  residuosLlenos: 'uranio',
  telecom: 'telecomunicaciones',
  redMovil: 'antena',
  redMovilLista: 'antena',
  internetRegion: 'wifi',
  tribunalInternet: 'justicia',
  rescateDatos: 'escudo-digital',
  vivienda: 'vivienda',
  ventaViviendas: 'venta-casa',
  agua: 'grifo',
  trasvase: 'trasvase',
  trasvaseListo: 'trasvase',
  trasvaseCerrado: 'trasvase',
  faltaAgua: 'grifo',
  vuelveAgua: 'embalse',
  recursos: 'mina',
  mina: 'mina',
  minaLista: 'mina',
  minaCerrada: 'mina',
  minaAgotada: 'mina',
  protestaMina: 'megafono',
  accidenteMina: 'casco',
  busqueda: 'sondeo',
  busquedaNada: 'sondeo',
  yacimientoNuevo: 'gema',
  explotacion: 'empresas',
  nacionaliza: 'gobierno',
  privatiza: 'contrato',
  veto: 'barrera',
  finVeto: 'barco',
  reservaMineral: 'almacen',
  precioMineral: 'precio-mundial',
  faltaMineral: 'almacen',
  ayudaSector: 'industria',
  aceleraSector: 'maquina',
  piezasSector: 'almacen',
  paronSector: 'advertencia',
  faltanPiezas: 'chip',
  sectorCae: 'tipoBaja',
  sectorCrece: 'tipoSube',
  planIndustrial: 'plan-industrial',
  planIndustrialRechazado: 'plan-industrial',
  planIndustrialAcaba: 'plan-industrial',
  planIndustrialMal: 'advertencia',
  empresaComprada: 'empresa-publica',
  empresaQuitada: 'empresa-publica',
  empresaVendida: 'apreton',
  empresaRechazada: 'urna',
  ordenEmpresa: 'empresa-publica',
  empresaCreada: 'grua',
  empresaAbre: 'empresa-publica',
  empresaNace: 'empresas',
  empresaEnCrisis: 'advertencia',
  empresaRescatada: 'salvavidas',
  empresaConComprador: 'apreton',
  empresaSinComprador: 'empresas',
  empresaCierra: 'persiana',
  proyectoLlega: 'fabrica-fuera',
  proyectoOferta: 'contrato',
  proyectoRechazado: 'fabrica-fuera',
  proyectoGanado: 'grua',
  proyectoPerdido: 'empresa-se-va',
  inversionAbre: 'fabrica-fuera',
  campanaInversion: 'campana',
  sectorCerrado: 'candado',
  sectorAbierto: 'entrada',
  fusionPedida: 'fusion',
  compraPedida: 'fusion',
  fusionHecha: 'fusion',
  compraDeFuera: 'apreton',
  fusionBloqueada: 'barrera',
  compraBloqueada: 'barrera',
  operacionRota: 'fusion',
  empresaSeVa: 'empresa-se-va',
  misionComercial: 'maletin',
  misionLogra: 'exportar',
  misionFalla: 'maletin',
  seguroExportacion: 'paraguas',
  clienteCae: 'exportar',
  rivalGana: 'comercio',
  contratoOferta: 'contrato',
  contratoAcordado: 'apreton',
  contratoNo: 'contrato',
  contratoFirmado: 'contrato',
  contratoFalla: 'paquete',
  contratoRoto: 'red-cortada',
  contratoImpago: 'deuda',
  contratoAcaba: 'contrato',
  contratoCambia: 'apreton',
  concursoLlegan: 'concurso',
  concursoNadie: 'concurso',
  concursoAjeno: 'concurso',
  concursoGana: 'concurso',
  concursoPierde: 'concurso',
  leyTiendas: 'tienda',
  leyTiendasRechazada: 'parlamento',
  tiendasCierran: 'persiana',
  ayudaTiendas: 'tienda',
  cadenaPide: 'tienda',
  cadenaRespuesta: 'tienda',
  aduanaPlan: 'aduana',
  aduanaObras: 'inspeccion',
  aduanaLista: 'inspeccion',
  aduanaAlijo: 'aduana',
  aduanaSoborno: 'advertencia',
  aduanaSalida: 'aduana',
  aduanaColas: 'camion',
  marcaPlan: 'sello',
  marcaEscandalo: 'advertencia',
  marcaSalida: 'sello',
  marcaAjena: 'mundo',
  encargoAbre: 'grua',
  encargoGana: 'grua',
  encargoPierde: 'grua',
  encargoProblema: 'advertencia',
  encargoSalida: 'grua',
  encargoAcaba: 'grua',
  encargoDeja: 'grua',
  encargoImpago: 'deuda',
  limiteExportar: 'limite',
  limiteFuera: 'exportar',
  limiteResponde: 'limite',
  limiteAjeno: 'limite',
  reservaCompra: 'almacen',
  reservaVende: 'almacen',
  reservaSuelta: 'almacen',
  rutaCorta: 'ruta-mar',
  rutaAbre: 'ruta-mar',
  rutaPeligro: 'ruta-mar',
  rutaProtege: 'barco',
  rutaAyuda: 'barco',
  paisPrioritario: 'prioridad',
  pronunciamiento: 'microfono',
  campanaImagen: 'megafono',
  embajada: 'embajada',
  visitaOficial: 'visita-oficial',
  visitaPedida: 'visita-oficial',
  cumbre: 'cumbre',
  cumbreInvitacion: 'cumbre',
  pactoRespuesta: 'pacto',
  pactoFirmado: 'pacto',
  pactoRechazado: 'pacto',
  pactoRoto: 'pacto',
  pactoPide: 'pacto',
  pactoApoyo: 'mano-corazon',
  pactoExtradita: 'esposas',
  ayudaPais: 'ayuda-exterior',
  ayudaPedida: 'ayuda-exterior',
  deudaPerdonada: 'ayuda-exterior',
  tension: 'tension',
  tensionCede: 'mediacion',
  relacionesVuelven: 'embajada',
  reconoceEstado: 'reconocer',
  mediaConflicto: 'mediacion',
  propuestaOrg: 'organizaciones',
  votacionOrg: 'urna',
  miembroOrg: 'apreton',
  fondosUnion: 'ayuda-exterior',
  gastoUnion: 'presupuesto',
  defensaComun: 'ejercito',
  creditoMundial: 'banco',
  eleccionOrg: 'urna',
  misionPaz: 'casco',
  cedeOrg: 'mediacion',
  agentesDetenidos: 'esposas',
  operacionHecha: 'espia',
  gestoGrupo: 'mesa-redonda',
  discursoTema: 'discurso',
  operacionDescubierta: 'advertencia',
  casoCerrado: 'espia',
  gobiernoCae: 'gobierno',
  espionajeResponde: 'tension',
  redDescubierta: 'espia',
  redSalida: 'espia',
  redEscapa: 'espia',
  ataqueSecreto: 'advertencia',
  ataqueEvitado: 'espia',
  presosVuelven: 'esposas',
  espiasAjenos: 'esposas',
  ataqueAjeno: 'advertencia',
  criticaFuera: 'microfono',
  imagenBaja: 'imagen-mundo',
  imagenSube: 'imagen-mundo',
  canalPeaje: 'canal',
  canalObra: 'canal',
  canalAmplia: 'canal',
  arancelCambia: 'aduana',
  arancelRecibe: 'aduana',
  arancelFuera: 'aduana',
  primaExportar: 'exportar',
  unionPide: 'urna',
  unionPropone: 'urna',
  unionVoto: 'urna',
  unionVota: 'urna',
  omcDenuncia: 'ley',
  omcFallo: 'ley',
  omcCumple: 'ley',
  tratadoAbre: 'mesa-redonda',
  tratadoNo: 'mesa-redonda',
  tratadoOferta: 'mesa-redonda',
  tratadoPide: 'mesa-redonda',
  tratadoRonda: 'mesa-redonda',
  tratadoListo: 'apreton',
  tratadoDejado: 'salir',
  tratadoFracasa: 'red-cortada',
  tratadoFirmado: 'tratado',
  tratadoRechazado: 'urna',
  tratadoSinVotos: 'urna',
  tratadoRoto: 'red-cortada',
  propuestaPide: 'organizaciones',
  propuestaVoto: 'urna',
  propuestaVota: 'urna',
  sancionPuesta: 'sancion',
  sancionQuitada: 'sancion',
  sancionRecibe: 'sancion',
  sancionFuera: 'sancion',
  sancionCorta: 'barril',
  sancionCede: 'puno',
  planReforzado: 'maquina',
  planCancelado: 'candado',
  bosques: 'arbol',
  pesca: 'pez',
  pescaAgotada: 'pez',
  pescaVuelve: 'pez',
  faltaCombustible: 'barril',
  subeCombustible: 'carburantes',
  bajaCombustible: 'carburantes',
  repartoInversion: 'reparto',
  planRegional: 'plan-regional',
  planRetirado: 'plan-regional',
  planRegionalAcaba: 'plan-regional',
  tiposSuben: 'tipoSube',
  tiposBajan: 'tipoBaja',
  peticionLograda: 'banco',
  peticionRechazada: 'banco',
  dineroNuevo: 'billete',
  gobernadorNuevo: 'banco',
  gobernadorSustituido: 'banco',
  bancoIntervenido: 'banco',
  bancoIndependiente: 'banco',
  leyBancoRechazada: 'parlamento',
  monedaHundida: 'divisas',
  monedaDevaluada: 'divisas',
  monedaRevaluada: 'divisas',
  monedaFlota: 'divisas',
  monedaFija: 'divisas',
  controlesCapital: 'billete',
  corralito: 'billete',
  controlesFin: 'billete',
  salidaAprobada: 'parlamento',
  salidaRechazada: 'parlamento',
  salidaCancelada: 'divisas',
  salidaUnion: 'divisas',
  creditoFrenado: 'banco',
  creditoLiberado: 'banco',
  contagio: 'banco',
  exposicionReducida: 'banco',
  garantiaAhorros: 'banco',
  garantiaRetirada: 'banco',
  prestamoBancos: 'banco',
  prestamoPerdido: 'banco',
  bancaPublica: 'banco',
  bancaPublicaMenos: 'banco',
  bancoVendido: 'banco',
  acuerdoCredito: 'banco',
  acuerdoTerminado: 'banco',
  parteComprada: 'banco',
  parteVendida: 'banco',
  ordenBanco: 'banco',
  centroFinanciero: 'banco',
  centroHuye: 'banco',
  accionesCompradas: 'bolsa',
  accionesVendidas: 'bolsa',
  desplomeBolsa: 'bolsa',
  ministroNombrado: 'ministros',
  ministroCesado: 'ministros',
  ministroDimite: 'ministros',
  nombramientoRechazado: 'ministros',
  remodelacion: 'ministros',
  filtracion: 'megafono',
  escandaloMinistro: 'megafono',
  conspiracion: 'candado',
  leyRechazada: 'parlamento',
  leyRetirada: 'parlamento',
  decretoConfirmado: 'parlamento',
  decretoAnulado: 'parlamento',
  ordenSuspendida: 'justicia',
  propuesta: 'ministros',
  choque: 'ministros',
  choqueResuelto: 'ministros',
  ministeriosUnidos: 'ministros',
  ministerioSeparado: 'ministros',
  fusionRechazada: 'parlamento',
  campana: 'megafono',
  campanaFallida: 'megafono',
  acuerdoReunion: 'mesa-redonda',
  firmaComercial: 'contrato',
  firmaMigratoria: 'pasaporte',
  firmaRechazada: 'contrato',
  promesaCumplida: 'contrato',
  promesaRota: 'contrato',
  amenazaCumplida: 'mesa-redonda',
  pagoPublicado: 'microfono',
};

export function iconoDe(tipo: TipoHecho): NombreIcono {
  return (
    ICONOS[tipo] ??
    ICONO_MINISTERIO[
      LEY[tipo as TipoLey]?.ministerio ??
        DECISIONES_HACIENDA[tipo as keyof typeof DECISIONES_HACIENDA] ??
        'presidencia'
    ]
  );
}

/** El de un hecho: en la acción de un ministerio, el suyo. */
export const iconoDelHecho = ({
  tipo,
  accion,
}: Pick<Acontecimiento, 'tipo' | 'accion'>): NombreIcono =>
  accion ? ICONO_ACCION[accion] : iconoDe(tipo);

/** El sonido de cada clase de suceso propio. */
export const SONIDO_CLASE: Record<Exclude<ClaseHecho, 'decision'>, Efecto> = {
  catastrofe: 'alertaCatastrofe',
  accidente: 'alertaAccidente',
  crisis: 'alertaCrisis',
  protesta: 'alertaProtesta',
  oportunidad: 'alertaBuenaNoticia',
};

/** Los que suenan de otra manera que los de su clase (tarea f28-t4). */
export const SONIDO_TIPO: Partial<Record<TipoHecho, Efecto>> = {
  crisisBancaria: 'alertaBanco',
  desplomeBolsa: 'alertaBolsa',
  impagoProveedores: 'alertaImpago',
  impagoSueldos: 'alertaImpago',
  estallidoSocial: 'alertaEstallido',
  caidaGobierno: 'finPartida',
  presionAcreedor: 'presionAcreedor',
  bonosVendidos: 'bonosALaVenta',
  obraTerminada: 'obraInaugurada',
  accionTerminada: 'accionHecha',
  obraAbandonada: 'negociacionRechazo',
  deudaPerdida: 'deudaPerdida',
  propuesta: 'propuesta',
  choque: 'desacuerdo',
  filtracion: 'escandalo',
  escandaloMinistro: 'escandalo',
  ministroDimite: 'escandalo',
  promesaRota: 'escandalo',
  firmaComercial: 'firmaAcuerdo',
  firmaMigratoria: 'firmaAcuerdo',
  llegadaRefugiados: 'alertaRefugiados',
  huelga: 'alertaHuelga',
  huelgaConvocada: 'alertaConvocatoria',
  apagon: 'apagon',
  faltaLuz: 'corteLuz',
  cortaCombustible: 'corteSuministro',
  faltaCombustible: 'corteSuministro',
  vuelveCombustible: 'vuelveSuministro',
  paroPozos: 'alertaConvocatoria',
  residuosCasi: 'alertaConvocatoria',
  residuosLlenos: 'corteLuz',
  redMovilLista: 'alertaConvocatoria',
  internetRegion: 'redNueva',
  ciberataque: 'ciberataque',
  faltaAgua: 'cortesDeAgua',
  vuelveAgua: 'vuelveElAgua',
  trasvaseListo: 'llegaElTrasvase',
  trasvaseCerrado: 'cortesDeAgua',
  minaLista: 'minaAbierta',
  minaAgotada: 'minaSeApaga',
  yacimientoNuevo: 'yacimientoEncontrado',
  busquedaNada: 'sondeoVacio',
  veto: 'corteDeVentas',
  faltaMineral: 'corteDeVentas',
  paronSector: 'alertaAccidente',
  planIndustrialAcaba: 'fabricaNueva',
  planIndustrialMal: 'cambioDePrecio',
  empresaAbre: 'abreEmpresa',
  empresaNace: 'abreEmpresa',
  empresaEnCrisis: 'empresaApurada',
  empresaCierra: 'cierraEmpresa',
  proyectoLlega: 'propuesta',
  proyectoGanado: 'llegaInversion',
  proyectoPerdido: 'desacuerdo',
  inversionAbre: 'abreEmpresa',
  fusionPedida: 'propuesta',
  compraPedida: 'propuesta',
  empresaSeVa: 'seVaEmpresa',
  misionLogra: 'sirenaBarco',
  contratoFirmado: 'firmaAcuerdo',
  contratoNo: 'negociacionRechazo',
  contratoFalla: 'corteDeVentas',
  concursoLlegan: 'propuesta',
  concursoNadie: 'desacuerdo',
  concursoGana: 'firmaAcuerdo',
  concursoPierde: 'desacuerdo',
  cadenaPide: 'propuesta',
  aduanaAlijo: 'propuesta',
  aduanaSoborno: 'desacuerdo',
  marcaPlan: 'firmaAcuerdo',
  marcaEscandalo: 'desacuerdo',
  encargoAbre: 'propuesta',
  encargoGana: 'encargoGanado',
  encargoPierde: 'desacuerdo',
  encargoAcaba: 'encargoGanado',
  encargoDeja: 'desacuerdo',
  limiteResponde: 'corteDeVentas',
  limiteAjeno: 'corteDeVentas',
  reservaCompra: 'almacenEntra',
  reservaVende: 'almacenSale',
  reservaSuelta: 'almacenSale',
  rutaCorta: 'sirenaBarco',
  rutaAbre: 'sirenaBarco',
  canalAmplia: 'sirenaBarco',
  arancelRecibe: 'selloDeAduana',
  arancelFuera: 'fronteraAbre',
  tratadoListo: 'reunionAcuerdo',
  tratadoFirmado: 'firmaTratado',
  campanaImagen: 'sintoniaCampana',
  embajada: 'banderaSube',
  visitaOficial: 'llegaAvion',
  visitaPedida: 'reunionPeticion',
  cumbre: 'fanfarria',
  cumbreInvitacion: 'reunionPeticion',
  pactoFirmado: 'firmaTratado',
  pactoRechazado: 'firmaRechazada',
  pactoRoto: 'negociacionRuptura',
  pactoPide: 'reunionPeticion',
  tension: 'negociacionRuptura',
  tensionCede: 'negociacionAcuerdo',
  relacionesVuelven: 'banderaSube',
  mediaConflicto: 'firmaTratado',
  propuestaOrg: 'propuesta',
  votacionOrg: 'votoCuenta',
  miembroOrg: 'propuesta',
  fondosUnion: 'propuesta',
  gastoUnion: 'propuesta',
  defensaComun: 'propuesta',
  creditoMundial: 'propuesta',
  eleccionOrg: 'votoCuenta',
  misionPaz: 'sirenas',
  cedeOrg: 'negociacionAcuerdo',
  agentesDetenidos: 'celda',
  operacionHecha: 'operacionSale',
  operacionDescubierta: 'sirenas',
  redDescubierta: 'sirenas',
  ataqueEvitado: 'sirenas',
  presosVuelven: 'negociacionAcuerdo',
  gobiernoCae: 'finPartida',
  criticaFuera: 'relacionEmpeora',
  imagenBaja: 'relacionEmpeora',
  imagenSube: 'relacionMejora',
  tratadoRechazado: 'negociacionRechazo',
  tratadoSinVotos: 'negociacionRechazo',
  tratadoFracasa: 'negociacionRuptura',
  tratadoOferta: 'propuesta',
  propuestaVota: 'votoCuenta',
  sancionRecibe: 'fronteraCierra',
  sancionFuera: 'fronteraAbre',
  sancionCorta: 'corteDeVentas',
  sancionCede: 'alertaBuenaNoticia',
  unionVota: 'votoCuenta',
  contratoRoto: 'negociacionRuptura',
  contratoImpago: 'negociacionRuptura',
  misionFalla: 'desacuerdo',
  clienteCae: 'corteDeVentas',
  faltanPiezas: 'corteDeVentas',
  precioMineral: 'cambioDePrecio',
  pescaAgotada: 'marVacio',
  epidemiaNueva: 'avisoEpidemia',
  epidemiaLlega: 'alertaEpidemia',
  epidemiaAcaba: 'alertaBuenaNoticia',
  vacunaLista: 'vacunaLista',
  reparacionAcaba: 'accionHecha',
  cierreEdificios: 'alertaAccidente',
  empresaQuiebra: 'alertaAccidente',
  inauguracion: 'obraInaugurada',
  obraCorrupta: 'escandalo',
  firmaRechazada: 'firmaRechazada',
  pagoPublicado: 'escandalo',
};

/** Cómo suena un hecho; nada especial si no está en la lista. */
export const sonidoDelHecho = (hecho: Acontecimiento): Efecto | undefined =>
  (hecho.energia?.combustible?.encontrado ?? 0) > 0
    ? 'yacimientoEncontrado'
    : SONIDO_TIPO[hecho.tipo];

/** Lo que ha pasado, con palabras (sin cifras). */
export function lineasDe(hecho: Acontecimiento): string[] {
  const clase = claseDe(hecho.tipo);
  // (A quienes llegan huyendo no se les pone nota.)
  const conGravedad =
    clase !== 'oportunidad' && clase !== 'decision' && hecho.tipo !== 'llegadaRefugiados';
  return [
    ...(hecho.huelga
      ? lineasDeHuelga(hecho)
      : [
          t(`juego.hechos.tipos.${hecho.tipo}.${textoDeEmpresa(hecho)}`, {
            ...datosDeEmpresas(hecho),
            ...datosDeTiendas(hecho),
            ...datosDeComercio(hecho),
            ...datosDeImagen(hecho),
            ...datosDeDiplomacia(hecho),
            ...datosDeSecretos(hecho),
            ...datosDeGestos(hecho),
            ...datosDeDiscurso(hecho),
            ...datosDeOrganizaciones(hecho),
            ...datosDeLaReunion(hecho, contexto.nombreDe),
            ...datosDeLosRefugiados(hecho),
            ...datosDeLaEpidemia(hecho),
            ...datosDeLasInfraestructuras(hecho),
            ...datosDelBanco(hecho),
            ...datosDeLaMoneda(hecho),
            ...datosDeLaRegulacion(hecho),
            ...datosDelGobierno(hecho.pais, hecho.ministros),
            entidad: entidadDe(hecho),
            destino: destinoDe(hecho),
            sector: sectorDe(hecho),
            acreedor: acreedorDe(hecho),
            parte: hecho.parte ?? '',
            cae: caeDe(hecho),
            que: hecho.ley
              ? textoDeLaLey(hecho.ley)
              : hecho.accion
                ? textoDeLaAccion(hecho.accion)
                : '',
            motivo: hecho.tema ? t(`juego.consejo.choques.${hecho.tema}.motivo`) : '',
            resuelto: hecho.como
              ? t(
                  `juego.consejo.resuelto.${hecho.como}`,
                  datosDelGobierno(hecho.pais, hecho.ministros),
                )
              : '',
          }),
        ]),
    ...lineasDeLaPresion(hecho),
    ...lineasDeLaLlegada(hecho),
    // (Contra una quiebra, la medida que se ha tomado.)
    ...(hecho.medida
      ? [
          t(`juego.quiebra.medidas.${hecho.medida}.hecho`),
          ...(hecho.fallida ? [t(`juego.quiebra.medidas.${hecho.medida}.falla`)] : []),
        ]
      : []),
    // (Tras un desplome, la medida que se ha tomado.)
    ...(hecho.tipo === 'desplomeBolsa' && hecho.emergencia?.opcion
      ? [t(`juego.respuesta.bolsa.decidido.${hecho.emergencia.opcion}`)]
      : []),
    // (En la crisis de un banco, lo que se ha decidido.)
    ...(hecho.tipo === 'crisisBancaria' && hecho.emergencia?.cerrada
      ? [
          hecho.emergencia.prestamo
            ? t('juego.respuesta.banco.salvado', {
                pais: contexto.nombreDe(hecho.emergencia.prestamo),
              })
            : hecho.emergencia.opcion
              ? t(`juego.respuesta.banco.decidido.${hecho.emergencia.opcion}`)
              : t('juego.respuesta.banco.vencida'),
          ...(hecho.emergencia.panico ? [t('juego.respuesta.banco.panico')] : []),
        ]
      : []),
    ...(conGravedad
      ? [
          t('juego.hechos.gravedad', {
            nivel: t(`juego.hechos.intensidad.${hecho.intensidad}`),
          }),
        ]
      : []),
    ...(hecho.resultado
      ? [t(`juego.hechos.${familiaDelResultado(hecho)}.${hecho.resultado}`)]
      : hecho.resuelve
        ? [t('juego.hechos.resultados.espera')]
        : []),
  ];
}

/** De qué es el resultado de algo: unas obras, los bonos, una petición o una ley. */
const RESULTADO_DE: Partial<Record<TipoHecho, string>> = {
  bonosVendidos: 'bonos',
  presionHecha: 'peticion',
  accionTerminada: 'acciones',
};
const familiaDelResultado = ({ tipo, fin }: Acontecimiento): string =>
  fin ? 'obras' : (RESULTADO_DE[tipo] ?? 'resultados');

/** Lo que pide un acreedor y cómo ha acabado (tarea f32-t2). */
export function lineasDeLaPresion(hecho: Acontecimiento): string[] {
  const { acreedor, emergencia, dinero } = hecho;
  if (!acreedor?.pide || hecho.tipo !== 'presionAcreedor') return [];
  const pais = nombrePais(acreedor.pais);
  const opcion = emergencia?.opcion;
  return [
    t(`juego.presion.peticiones.${acreedor.pide}`, { pais }),
    ...(opcion
      ? [t(`juego.presion.opciones.${opcion}.${emergencia.falla ? 'falla' : 'hecho'}`, { pais })]
      : []),
    ...(opcion && dinero ? [t(`juego.presion.vendio`, { pais, dinero: dolares(dinero) })] : []),
  ];
}

/** Lo que hace falta para contar una huida o una llegada de refugiados (tarea f35-t4). */
function datosDeLosRefugiados({ refugiados }: Acontecimiento): Record<string, string> {
  if (!refugiados) return {};
  const { de, personas, por, llegan = [] } = refugiados;
  return {
    origen: contexto.nombreDe(de),
    personas: enteros(personas),
    causa: t(`juego.refugiados.causas.${por}`),
    destinos: enumerar.format(llegan.slice(0, 3).map(({ pais }) => contexto.nombreDe(pais))),
  };
}
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });

/** Lo que decidió el Gobierno ante una llegada. */
export function lineasDeLaLlegada({ tipo, refugiados, emergencia }: Acontecimiento): string[] {
  if (tipo !== 'llegadaRefugiados' || !refugiados || !emergencia?.cerrada) return [];
  const { opcion, falla } = emergencia;
  return [
    opcion
      ? t(`juego.refugiados.opciones.${opcion}.${falla ? 'falla' : 'hecho'}`, {
          cupo: `${Math.round(100 * (refugiados.cupo ?? 0))} %`,
          vecino: refugiados.vecino ? contexto.nombreDe(refugiados.vecino) : '',
        })
      : t('juego.refugiados.vencida'),
  ];
}

/** Lo que ha pasado, con palabras y con sus cifras. */
export function detalleDe(hecho: Acontecimiento): string {
  return [
    ...lineasDe(hecho),
    cifrasDe(hecho)
      .map((c) => `${c.nombre}: ${c.valor}`)
      .join(' · '),
  ]
    .filter(Boolean)
    .join('\n');
}

/** Las cifras, en fichas. */
export function fichasDe(hecho: Acontecimiento): HTMLElement {
  return el(
    'dl',
    { class: 'fichas hecho__cifras' },
    ...cifrasDe(hecho).map((c) =>
      el(
        'div',
        { class: 'fichas__dato', 'data-tono': c.tono },
        el('dt', {}, c.nombre),
        el('dd', {}, el('strong', {}, c.valor)),
      ),
    ),
  );
}
