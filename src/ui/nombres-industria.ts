/** Cómo se llaman los planes industriales (Fase 53) y lo que se cuenta de ellos en las noticias. */
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoIndustria } from '../sim/decidir-industria';
import type { ClasePlan, PidePlan } from '../sim/industria';
import { nombreRegion, type TamanoPlan } from '../sim/regiones';
import { elSector } from './nombres-ramas';

const v = 'juego.industria';

export const nombreClase = (clase: ClasePlan): string => t(`${v}.clases.${clase}`);
export const nombreTamano = (tamano: TamanoPlan): string => t(`${v}.tamanos.${tamano}`);
/** «modernizar la industria del automóvil». */
export const loQueQuiere = ({ clase, rama }: Pick<PidePlan, 'clase' | 'rama'>): string =>
  t(`${v}.verbo.${clase}`, { elSector: elSector(rama) });

/** Lo que hace falta para el titular. */
export function datosDeIndustria({
  industria: h,
}: Pick<Acontecimiento, 'industria'>): Record<string, string> {
  if (!h) return {};
  return {
    verboPlan: loQueQuiere(h),
    comoAcaba: h.resultado ? t(`${v}.acaba.${h.resultado}`) : '',
    ...(h.region ? { region: nombreRegion(h.region) } : {}),
  };
}
/** Las cifras de un hecho sobre un plan industrial. */
export function cifrasDeIndustria(
  h: HechoIndustria | undefined,
  tipo: Acontecimiento['tipo'],
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const gastado = ['planIndustrialAcaba', 'planIndustrialMal', 'planCancelado'].includes(tipo);
  const cifras: ReturnType<typeof cifrasDeIndustria> = [];
  if (h.resultado) {
    const tono = { bien: 'bien', regular: 'neutro', mal: 'mal' } as const;
    cifras.push(['planResultado', t(`${v}.resultado.${h.resultado}`), tono[h.resultado]]);
  }
  cifras.push(['planTamano', nombreTamano(h.tamano), 'neutro']);
  if (h.anios) cifras.push(['planAnios', t(`${v}.anios`, { n: String(h.anios) }), 'neutro']);
  if (h.coste) cifras.push([gastado ? 'planGastado' : 'planCoste', dolares(h.coste), 'mal']);
  if (h.empleos) {
    const cierra = h.clase === 'reconvierte';
    cifras.push([
      cierra ? 'planCambian' : 'planEmpleos',
      enteros(Math.abs(h.empleos)),
      cierra ? 'neutro' : 'bien',
    ]);
  }
  return cifras;
}
/** «Modernizar la industria del automóvil en Galicia (mediano)», para un plan que se va a votar. */
export const describirPlan = (p: PidePlan): string =>
  [
    loQueQuiere(p).replace(/^./, (x) => x.toLocaleUpperCase('es')),
    ...(p.region ? [nombreRegion(p.region)] : []),
    nombreTamano(p.tamano),
  ].join(' · ');
