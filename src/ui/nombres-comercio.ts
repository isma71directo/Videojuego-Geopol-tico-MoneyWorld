/** Cómo se cuentan las noticias del comercio con otros países (Fase 56): sus nombres y sus cifras. */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoComercio } from '../sim/decidir-comercio';
import { cambioPorCiento, porCiento } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { cifrasDeAranceles, datosDeAranceles, nombreAduana } from './nombres-aranceles';
import { cifrasDeTratados, datosDeTratados } from './nombres-tratados';
import { bienEnFrase, cantidadDeBien, precioDeBien } from './nombres-bienes';
import { cifrasDeEncargos, datosDeEncargos } from './nombres-encargos';
import { datosDeAduanas } from './nombres-aduanas';
import { cifrasDeMarcas, datosDeMarcas } from './nombres-marcas';
import { nombreRama } from './nombres-ramas';
import { causaDelCorte, elPaso } from './nombres-rutas';

const v = 'juego.comercio.noticia';

const c = 'juego.contratos.noticia';
/** Los datos de una noticia sobre un contrato (Fase 57). */
function datosDelContrato(pais: string, h: HechoComercio): Record<string, string> {
  const bien = h.contrato?.bien ?? h.bien;
  if (!bien) return {};
  const nivel = h.ahora === 2 ? 'prohibe' : 'limita';
  const { papel = 'vende', cantidad = 0, precio = 0, hasta = '' } = h.contrato ?? {};
  const de = {
    pais: nombrePais(pais),
    paisCon: h.con ? nombrePais(h.con) : '',
    bien: bienEnFrase(bien),
  };
  const quien = h.rompe === pais ? 'propio' : 'otro';
  return {
    bienContrato: de.bien,
    cantidadContrato: t(`${c}.alAnio`, { cantidad: cantidadDeBien(bien, cantidad) }),
    precioContrato: precioDeBien(bien, precio),
    anioContrato: hasta.slice(0, 4),
    quiereContrato: t(`${c}.quiere.${papel}`),
    vendeContrato: papel === 'vende' ? de.pais : de.paisCon,
    fallaContrato: t(`${c}.falla.${papel}`, de),
    fallaTexto: t(`${c}.fallaTexto.${papel}`),
    ofertaTitular: t(`${c}.oferta.${h.cambia ?? papel}.titular`, de),
    ofertaTexto: t(`${c}.oferta.${h.cambia ?? papel}.texto`),
    concursoTitular: t(`${c}.concurso.${papel}`, de),
    nOfertas: String(h.ofertas ?? 0),
    quienGana: h.quien ? nombrePais(h.quien) : t(`${c}.otroPais`),
    limiteHace: t(`${c}.limite.${nivel}`),
    cantidadReserva: cantidadDeBien(bien, h.cantidad ?? 0),
    ordenReserva: h.orden ? t('juego.reservas.noticia.orden') : '',
    parteMundo: porCiento(h.parte ?? 0),
    rompeContrato: t(`${c}.rompe.${quien}`, de),
    rompeTexto: t(`${c}.rompeTexto.${h.parte === undefined ? quien : 'cansado'}`, de),
  };
}
export function datosDeComercio({
  pais,
  comercio: h,
}: Pick<Acontecimiento, 'comercio' | 'pais'>): Record<string, string> {
  if (!h) return {};
  return {
    paisCon: h.con ? nombreAduana(h.con) : '',
    sectorComercio: h.rama ? nombreRama(h.rama).toLocaleLowerCase('es') : '',
    parteComercio: porCiento(h.parte ?? 0),
    cambioComercio: porCiento(Math.abs(h.cambio ?? 0)),
    comoSale: h.medias ? t(`${v}.medias`) : t(`${v}.bien`),
    seguroTitular: t(`${v}.seguro.${h.seguro ?? 0}.titular`),
    seguroTexto: t(`${v}.seguro.${h.seguro ?? 0}.texto`),
    ...datosDelContrato(pais, h),
    ...datosDeRutas(h),
    ...datosDeAranceles(pais, h),
    ...datosDeTratados(pais, h),
    ...datosDeMarcas({ comercio: h }),
    ...datosDeAduanas({ comercio: h }),
    ...(h.encargo
      ? {
          ...datosDeEncargos({ comercio: h }),
          quienGana: h.quien ? nombrePais(h.quien) : t(`${c}.otroPais`),
        }
      : {}),
  };
}
/** Un canal o un estrecho: por qué se corta, el peaje y lo que se decide. */
function datosDeRutas(h: NonNullable<Acontecimiento['comercio']>): Record<string, string> {
  if (!h.paso) return {};
  const r = 'juego.rutas.noticia';
  return {
    paso: elPaso(h.paso),
    pasoCausa: h.corte ? causaDelCorte(h.corte.por) : '',
    pasoDura: h.corte
      ? t(`${r}.${h.corte.cuanto > 0.99 ? 'cierra' : 'dura'}`, {
          fecha: formatearFechaLarga(h.corte.hasta),
          n: porCiento(h.corte.cuanto),
        })
      : '',
    pasoPais: t(`${r}.${h.parte ? 'pasa' : 'noPasa'}`, { n: porCiento(h.parte ?? 0) }),
    pasoPeligro:
      h.amenaza && h.con
        ? t(`${r}.amenaza`, { pais: nombrePais(h.con), paso: elPaso(h.paso) })
        : t(`${r}.peligro`, { paso: elPaso(h.paso) }),
    pasoProtege: t(`${r}.${h.gana ? 'protege' : 'retira'}`),
    pasoPeaje: t(`${r}.${(h.ahora ?? 0) > (h.antes ?? 0) ? 'sube' : 'baja'}`),
    pasoObra: h.fecha ? formatearFechaLarga(h.fecha) : '',
  };
}
export function cifrasDeComercio(
  h: Acontecimiento['comercio'],
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeComercio> = [];
  if (h.encargo) return cifrasDeEncargos(h);
  if (h.marca) return cifrasDeMarcas(h);
  if (h.contrato) {
    const { cantidad, precio } = h.contrato;
    cifras.push(['contratoVale', dolares(cantidad * precio), 'neutro']);
    if (h.parte !== undefined) cifras.push(['contratoLlega', porCiento(h.parte), 'mal']);
    if (h.ventas) cifras.push(['contratoCobra', dolares(h.ventas), 'bien']);
    if (h.dinero) {
      cifras.push(
        h.rompe
          ? ['contratoPierde', dolares(h.dinero), 'mal']
          : [
              'contratoAdelanto',
              dolares(h.dinero),
              h.contrato.papel === 'vende' ? 'bien' : 'neutro',
            ],
      );
    }
    return cifras;
  }
  if (h.paso) {
    if (h.parte && !h.peaje) cifras.push(['rutaParte', porCiento(h.parte), 'neutro']);
    if (h.corte) cifras.push(['rutaHasta', formatearFechaLarga(h.corte.hasta), 'neutro']);
    return cifras;
  }
  if (h.cantidad !== undefined) {
    const { dinero = 0, ventas, cambio } = h;
    if (dinero > 0) cifras.push(['reservaDinero', dolares(dinero), 'neutro']);
    if (ventas) cifras.push(['reservaGana', dineroConSigno(ventas), ventas > 0 ? 'bien' : 'mal']);
    if (cambio) cifras.push(['reservaMundo', cambioPorCiento(cambio), 'neutro']);
    return cifras;
  }
  if (h.grupo) return cifrasDeAranceles(h);
  if (h.tratado || h.sancion) return cifrasDeTratados(h);
  if (h.ventas)
    cifras.push([
      h.ventas > 0 ? 'comercioNuevas' : 'comercioPerdidas',
      dolares(Math.abs(h.ventas)),
      h.ventas > 0 ? 'bien' : 'mal',
    ]);
  if (h.parte) cifras.push(['comercioParte', porCiento(h.parte), 'neutro']);
  return cifras;
}
