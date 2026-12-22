/** Cómo se llama cada banco central (Fase 26): el suyo propio o «el banco central de Kenia». */
import { t } from '../i18n';
import { nombrePais } from './hechos-vista';

/** Un texto de los bancos que tienen nombre propio, o null. */
function propio(grupo: 'nombres' | 'articulos', id: string): string | null {
  const clave = `juego.banco.${grupo}.${id}`;
  const texto = t(clave);
  return texto === clave ? null : texto;
}

/** «Banco Central Europeo». */
export const nombreBanco = (id: string): string =>
  propio('nombres', id) ?? t('juego.banco.nombre', { pais: nombrePais(id) });

/** En medio de una frase: «el BCE», «la Reserva Federal». */
export const elBanco = (id: string): string =>
  propio('articulos', id) ?? t('juego.banco.conArticulo', { pais: nombrePais(id) });

/** Al empezar una frase: «El BCE». */
export function elBancoInicial(id: string): string {
  const texto = elBanco(id);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
