/** Los nombres de los canales y estrechos y por qué se cortan. */
import { t } from '../i18n';
import type { CausaDeCorte, Paso } from '../sim/rutas';

/** «Canal de Suez». */
export const nombrePaso = (paso: Paso): string => t(`juego.rutas.nombres.${paso}.nombre`);
/** «el canal de Suez». */
export const elPaso = (paso: Paso): string => t(`juego.rutas.nombres.${paso}.con`);
/** «un accidente». */
export const causaDelCorte = (por: CausaDeCorte): string => t(`juego.rutas.causas.${por}`);
