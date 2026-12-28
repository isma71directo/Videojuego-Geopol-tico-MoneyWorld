/**
 * Las alianzas en el mapa (Fase 62, tarea f62-t3): la capa «Alianzas» pinta los miembros de una organización, los que no pueden
 * votar, los que quieren entrar y los que se van; o quién se defendería junto al país que se mira. Se escoge en la leyenda.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { yaAliados } from '../sim/alianzas';
import { esAlianzaMilitar } from '../sim/defensa-comun';
import { cuandoEntra, cuandoSale } from '../sim/miembros-organizaciones';
import { esMiembro, miembrosDe, ORGS, suspendido, type Org } from '../sim/organizaciones';
import { pactoEntre } from '../sim/pactos-paises';
import type { Partida } from '../sim/partida';
import { deQuienDepende } from '../sim/tratados';
import { emblemaOrg } from './componentes/emblema-org';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { enMayuscula, laOrg, siglasDe } from './nombres-organizaciones';

const v = 'juego.organizaciones.enElMapa';
/** Lo que puede ser un país: su número es el tramo que pinta la capa (config/capas.json). */
const CLASES = [
  'fuera',
  'entra',
  'sale',
  'suspendido',
  'miembro',
  'noAgresion',
  'pacto',
  'alianza',
] as const;
type Clase = (typeof CLASES)[number];
const DE_DEFENSA: readonly Clase[] = ['fuera', 'noAgresion', 'pacto', 'alianza'];

export type LoQueSeMira = Org | 'defensa';
let mirado: LoQueSeMira = 'otan';
/** Deja escogido lo que se ve antes de poner la capa. */
export const mirarAlianza = (que: LoQueSeMira): void => void (mirado = que);
/** ¿Se mira la defensa de un país, y no una organización? */
export const deDefensa = (): boolean => mirado === 'defensa';

const deLaOrg = (partida: Partida, org: Org, pais: string): Clase =>
  suspendido(partida, org, pais) && esMiembro(partida, org, pais)
    ? 'suspendido'
    : cuandoSale(partida, org, pais)
      ? 'sale'
      : esMiembro(partida, org, pais)
        ? 'miembro'
        : cuandoEntra(partida, org, pais) ||
            partida.propuestasOrg?.some((x) => x.org === org && x.tipo === 'entra' && x.a === pais)
          ? 'entra'
          : 'fuera';
const deLaDefensa = (partida: Partida, de: string, pais: string): Clase =>
  yaAliados(partida, de, pais)
    ? 'alianza'
    : pactoEntre(partida, de, pais, 'defensa')
      ? 'pacto'
      : pactoEntre(partida, de, pais, 'noAgresion')
        ? 'noAgresion'
        : 'fuera';
/** Lo que es un país en lo que se mira (`de`: de quién es la defensa que se mira). */
export function claseEnElMapa(partida: Partida, de: string, pais: string): number {
  // (A un territorio lo defienden los aliados de su país.)
  const suyo = deQuienDepende(pais);
  return CLASES.indexOf(
    mirado === 'defensa'
      ? deLaDefensa(partida, deQuienDepende(de), suyo)
      : deLaOrg(partida, mirado, esAlianzaMilitar(mirado) ? suyo : pais),
  );
}
export const textoDeClase = (clase: number): string =>
  t(`${v}.clases.${clase === 0 && deDefensa() ? 'nada' : CLASES[clase]!}`);
/** ¿Sale en la leyenda? (Cada cosa que se mira tiene sus colores.) */
export const seVeLaClase = (clase: number): boolean =>
  clase === 0 || DE_DEFENSA.includes(CLASES[clase]!) === deDefensa();

/** En la leyenda: la organización que se mira, o la defensa del país. */
export function elegirAlianza(
  alCambiar: () => void,
  abrir: (que: LoQueSeMira) => void,
): HTMLElement {
  const lista = el(
    'select',
    { class: 'leyenda__recurso', 'aria-label': t(`${v}.escoger`) },
    ...(['defensa', ...ORGS] as const).map((que) =>
      el(
        'option',
        { value: que, ...(que === mirado ? { selected: '' } : {}) },
        que === 'defensa' ? t(`${v}.defensa`) : siglasDe(que),
      ),
    ),
  );
  lista.addEventListener('change', () => {
    mirado = lista.value as LoQueSeMira;
    sonar('capa');
    alCambiar();
  });
  const ver = el(
    'button',
    { type: 'button', class: 'boton' },
    t(`${v}.${deDefensa() ? 'verPactos' : 'verOrg'}`),
  );
  ver.addEventListener('click', () => abrir(mirado));
  return el(
    'div',
    { class: 'leyenda__elegir' },
    el(
      'span',
      { class: 'leyenda__icono' },
      mirado === 'defensa' ? icono('paraguas') : emblemaOrg(mirado, 26),
    ),
    lista,
    el('div', { class: 'leyenda__mirar leyenda__mirar--una' }, ver),
  );
}
/** Lo que se está viendo, al pie de la leyenda. */
export const pieDeAlianzas = (partida: Partida, pais: string): string =>
  mirado === 'defensa'
    ? t(`${v}.pie.defensa`, { pais })
    : t(`${v}.pie.org`, {
        org: enMayuscula(laOrg(mirado)),
        n: miembrosDe(partida, mirado).length,
      });
