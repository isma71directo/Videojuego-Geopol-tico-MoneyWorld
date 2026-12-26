/** Lo que cambia una obra de vivienda o de agua: el alquiler, lo que aguanta la región sin lluvia y el agua que se
 *  limpia (Fase 49). Se enseña al pedirla, en lugar de la ocupación. */
import { t } from '../i18n';
import { conAgua, esDeAgua, trasObraDeAgua, type Agua } from '../sim/agua';
import type { InfraCompleta, TipoInfra } from '../sim/infraestructuras';
import { conVivienda, trasViviendasPublicas, type Vivienda } from '../sim/vivienda';
import { cifra, porCiento, tonoDe } from './gobierno-piezas';
import { deAa, meses, redondo } from './obras-piezas';

const conDecimal = (n: number): string => `${redondo(100 * n)} %`.replace('.', ',');
/** En meses, y «más de 5 años» si aguanta mucho. */
export const loQueAguanta = (n: number): string =>
  n >= 60 ? t('juego.agua.masDeCinco') : meses(Math.round(n));

/** Las cifras; null si la obra no es de estas. */
export function loQueNota(
  estado: InfraCompleta & { agua?: Agua; vivienda?: Vivienda },
  tipo: TipoInfra,
  region: string,
  plazas: number,
  fecha: string,
): HTMLElement[] | null {
  if (tipo === 'viviendas') {
    if (!conVivienda(estado)) return [];
    const [antes, despues] = trasViviendasPublicas(estado, region, plazas);
    return [
      cifra(
        t('juego.vivienda.alquilerPrevisto'),
        deAa(conDecimal(antes), conDecimal(despues)),
        tonoDe(redondo(1000 * (antes - despues))),
      ),
    ];
  }
  if (!esDeAgua(tipo)) return null;
  if (!conAgua(estado)) return [];
  const { aguanta, depurada } = trasObraDeAgua(estado, tipo, region, plazas, fecha);
  return tipo === 'depuradoras'
    ? [
        cifra(
          t('juego.agua.depurada'),
          deAa(porCiento(depurada[0]), porCiento(depurada[1])),
          tonoDe(redondo(100 * (depurada[1] - depurada[0]))),
        ),
      ]
    : [
        cifra(
          t('juego.agua.aguanta'),
          deAa(loQueAguanta(aguanta[0]), loQueAguanta(aguanta[1])),
          tonoDe(aguanta[1] - aguanta[0]),
        ),
      ];
}
