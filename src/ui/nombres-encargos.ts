/** Los nombres y los dibujos de los grandes encargos de otros países (0.60.2), y cómo se cuentan en las noticias. */
import type { NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { ProblemaObra, TipoEncargo } from '../sim/encargos';
import { porCiento } from './gobierno-piezas';

const v = 'juego.encargos';

export const ICONO_ENCARGO: Readonly<Record<TipoEncargo, NombreIcono>> = {
  tren: 'alta-velocidad',
  metro: 'metro',
  aviones: 'avion',
  barcos: 'barco',
  presa: 'embalse',
  nuclear: 'central-nuclear',
  autopista: 'autopista',
  puerto: 'puerto',
  desaladora: 'desaladora',
  satelite: 'satelite',
  parque: 'central-eolica',
  telefonia: 'antena',
  hospitales: 'hospital',
};
/** «Tren de alta velocidad». */
export const nombreEncargo = (tipo: TipoEncargo): string => t(`${v}.tipos.${tipo}.nombre`);
/** «un tren de alta velocidad». */
export const encargoEnFrase = (tipo: TipoEncargo): string => t(`${v}.tipos.${tipo}.frase`);
export const nombreProblema = (que: ProblemaObra['que']): string =>
  t(`${v}.problemas.${que}.nombre`);
/** «6 meses», «un mes». */
export const enMeses = (n: number): string =>
  n === 1 ? t(`${v}.unMes`) : t(`${v}.meses`, { n: String(Math.round(n)) });

export function datosDeEncargos({
  comercio: h,
}: Pick<Acontecimiento, 'comercio'>): Record<string, string> {
  const e = h?.encargo;
  if (!e) return {};
  const n = `${v}.noticia`;
  const { salida, sale, meses = 0 } = e;
  const como = salida === 'negociar' ? `negociar.${sale ? 'bien' : 'mal'}` : (salida ?? 'pagar');
  return {
    encargo: encargoEnFrase(e.tipo),
    encargoVale: dolares(e.vale),
    encargoFecha: e.hasta ? formatearFechaLarga(e.hasta) : '',
    encargoAnios: String(e.anios),
    encargoProblema: e.que ? nombreProblema(e.que) : '',
    encargoProblemaTexto: e.que ? t(`${v}.problemas.${e.que}.texto`) : '',
    encargoSalida: t(`${n}.salida.${como}`, { meses: enMeses(meses) }),
    encargoFin: t(`${n}.fin.${meses > 9 ? 'mal' : meses ? 'tarde' : 'bien'}`, {
      meses: enMeses(meses),
    }),
    encargoAprende: e.aprende ? t(`${n}.aprende`) : '',
    encargoPorQue: t(`${n}.deja.${e.embargo ? 'embargo' : 'propio'}`),
  };
}
export function cifrasDeEncargos({
  encargo: e,
  ofertas,
}: NonNullable<Acontecimiento['comercio']>): [
  id: string,
  valor: string,
  tono: 'bien' | 'mal' | 'neutro',
][] {
  if (!e) return [];
  const cifras: ReturnType<typeof cifrasDeEncargos> = [['encargoVale', dolares(e.vale), 'neutro']];
  if (ofertas) cifras.push(['encargoCompiten', String(ofertas), 'neutro']);
  if (e.probabilidad !== undefined)
    cifras.push(['encargoHabia', porCiento(e.probabilidad), 'neutro']);
  if (e.cuesta) cifras.push(['encargoArreglo', dolares(e.cuesta), 'mal']);
  if (e.meses) cifras.push(['encargoRetraso', enMeses(e.meses), 'mal']);
  if (e.pierde) cifras.push(['encargoPierde', dolares(e.pierde), 'mal']);
  return cifras;
}
