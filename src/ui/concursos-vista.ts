/** Los concursos de comercio: los que ha convocado el país, las ofertas que llegan, y los de otros países. */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { precioDeHoy } from '../sim/bienes';
import { preverPresentarse } from '../sim/concursos';
import type { Concurso, ConcursoAjeno, OfertaDeContrato } from '../sim/contratos';
import { CAMBIO_DE_PRECIO, impideAceptar, preverContrato } from '../sim/decidir-contratos';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import {
  avisoDeMas,
  bandera,
  cifraDeGana,
  comoSePaga,
  frenteAlDeHoy,
  loPactado,
  textoDelNo,
  type Contexto,
} from './contratos-comun';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { bienEnFrase, cantidadDeBien, iconoBien, precioDeBien } from './nombres-bienes';

const v = 'juego.contratos';
const c = `${v}.concurso`;

/** Lo que se ha pensado ofrecer a cada concurso de otro país (frente al precio de hoy). */
const pensado = new Map<string, number>();

/** Las ofertas que han llegado a un concurso propio, para comparar. */
export function ofertasDeConcursos({ partida, pais, estado, mandar, mandarConcurso }: Contexto) {
  const todas = (estado.comercio.ofertas ?? []).filter((o) => o.concurso);
  const cuales = [...new Set(todas.map((o) => o.concurso!))];
  return cuales.map((id) => {
    const suyas = todas.filter((o) => o.concurso === id);
    const { bien, papel, hasta } = suyas[0]!;
    const hoy = precioDeHoy(partida, bien);
    const una = (x: OfertaDeContrato, i: number): HTMLElement => {
      const p = preverContrato(partida, pais, x);
      return el(
        'tr',
        { 'data-oferta': x.id, 'data-mejor': i === 0 ? '' : undefined },
        el('th', { scope: 'row' }, bandera(x.con), ' ', nombrePais(x.con)),
        el('td', {}, cantidadDeBien(bien, x.cantidad)),
        el('td', {}, frenteAlDeHoy(x.precio / hoy - 1)),
        el('td', {}, dolares(x.cantidad * x.precio)),
        el(
          'td',
          {},
          boton(
            t(`${c}.elegir`),
            () => {
              sonar('firmaAcuerdo');
              mandar({ acepta: x.id });
            },
            {
              class: 'boton boton--pequeno',
              'data-foco': `acepta-${x.id}`,
              ...(impideAceptar(p) ? { disabled: '', title: textoDelNo(p) } : {}),
            },
          ),
        ),
      );
    };
    return el(
      'section',
      { class: 'banco__panel contratos__concurso', 'data-parte': 'llegan', 'data-concurso': id },
      titulo(t(`${c}.llegan`, { bien: bienEnFrase(bien) }), suyas.length),
      el(
        'table',
        { class: 'contratos__comparar' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ...(['pais', 'cantidad', 'precio', 'vale'] as const).map((x) =>
              el('th', { scope: 'col' }, t(`${c}.columnas.${x}`)),
            ),
            el('td', {}),
          ),
        ),
        el('tbody', {}, ...suyas.map(una)),
      ),
      ...avisoDeMas(papel, suyas[0]!.cantidad, preverContrato(partida, pais, suyas[0]!)),
      nota(t(`${c}.hasta`, { fecha: formatearFechaLarga(hasta) })),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${c}.ninguna`),
          () => {
            sonar('pestana');
            mandarConcurso({ retira: id });
          },
          { class: 'boton boton--pequeno', 'data-foco': `ninguna-${id}` },
        ),
      ),
    );
  });
}
/** Los que están abiertos: los propios, a la espera de ofertas, y los de otros países. */
export function losConcursos(contexto: Contexto): HTMLElement[] {
  const { partida, estado, mandarConcurso } = contexto;
  const { concursos = [], ajenos = [] } = estado.comercio;
  const abiertos = ajenos.filter((x) => x.hasta > partida.fecha);
  if (!concursos.length && !abiertos.length) return [];
  const cabeza = (x: Concurso, texto: string, debajo: string, quien?: string): HTMLElement =>
    el(
      'div',
      { class: 'contratos__que' },
      icono(iconoBien(x.bien)),
      el(
        'p',
        {},
        ...(quien ? [bandera(quien), ' '] : []),
        el('strong', {}, texto),
        el(
          'small',
          {},
          [
            t(`${v}.cuanto`, { cantidad: cantidadDeBien(x.bien, x.cantidad), n: x.anios }),
            ...loPactado(x),
          ].join(' · '),
        ),
        el('small', {}, debajo),
      ),
    );
  const propio = (x: Concurso): HTMLElement =>
    el(
      'li',
      { 'data-concurso': x.id },
      cabeza(
        x,
        t(`${c}.propio.${x.papel}`, { bien: bienEnFrase(x.bien) }),
        t(`${c}.espera`, { fecha: formatearFechaLarga(x.hasta) }),
      ),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(t(`${c}.retirar`), () => mandarConcurso({ retira: x.id }), {
          class: 'boton boton--pequeno',
          'data-foco': `retira-${x.id}`,
        }),
      ),
    );
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'concursos' },
      titulo(t(`${c}.titulo`), concursos.length + abiertos.length),
      el(
        'ul',
        { class: 'contratos__lista' },
        ...abiertos.map((x) =>
          unoAjeno(
            contexto,
            x,
            cabeza(
              x,
              t(`${c}.ajeno.${x.papel}`, { pais: nombrePais(x.con), bien: bienEnFrase(x.bien) }),
              t(`${c}.decide`, {
                fecha: formatearFechaLarga(x.hasta),
                paises: x.rivales.map(nombrePais).join(', '),
              }),
              x.con,
            ),
          ),
        ),
        ...concursos.map(propio),
      ),
    ),
  ];
}
/** Uno de otro país: el precio que se ofrece y la probabilidad de ganar. */
function unoAjeno(
  { partida, pais, mandarConcurso }: Contexto,
  x: ConcursoAjeno,
  cabeza: HTMLElement,
): HTMLElement {
  const hoy = precioDeHoy(partida, x.bien);
  const enviada = x.precio !== undefined;
  const inicial = pensado.get(x.id) ?? (enviada ? x.precio! / hoy - 1 : 0);
  const previsto = el('div', { class: 'contratos__probable', 'aria-live': 'polite' });
  const pintar = (): void => {
    const precio = hoy * (1 + (pensado.get(x.id) ?? inicial));
    const { no, gana, p } = preverPresentarse(partida, pais, x, precio);
    const barra = el(
      'div',
      { class: 'contratos__interes contratos__interes--gana', 'aria-hidden': 'true' },
      el('i', {}),
    );
    barra.style.setProperty('--n', String(gana));
    previsto.replaceChildren(
      cifras(
        cifra(
          t(`${c}.gana`),
          porCiento(gana),
          gana > 0.5 ? 'bien' : gana < 0.1 ? 'mal' : undefined,
        ),
        cifra(t(`${v}.vale`), dolares(x.cantidad * precio)),
        cifra(t(`${v}.tipos.titulo`), comoSePaga({ ...x, precio, prima: precio / hoy - 1 }, hoy)),
        cifraDeGana((x.papel === 'vende' ? 1 : -1) * p.frente),
      ),
      barra,
      ...avisoDeMas(x.papel, x.cantidad, p),
      ...(no ? [nota(textoDelNo(p))] : []),
      nota(
        enviada ? t(`${c}.enviada`, { precio: precioDeBien(x.bien, x.precio!) }) : t(`${c}.obliga`),
      ),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${c}.${enviada ? 'cambiar' : 'presentar'}`),
          () => {
            sonar('propuesta');
            mandarConcurso({ presenta: { id: x.id, precio } });
          },
          {
            class: 'boton boton--pequeno',
            'data-foco': `presenta-${x.id}`,
            ...(no ? { disabled: '' } : {}),
          },
        ),
        enviada
          ? boton(t(`${c}.quitar`), () => mandarConcurso({ presenta: { id: x.id, precio: 0 } }), {
              class: 'boton boton--pequeno',
              'data-foco': `quita-${x.id}`,
            })
          : null,
      ),
    );
  };
  const [min, max] = CAMBIO_DE_PRECIO;
  const precio = crearDeslizador({
    etiqueta: t(`${c}.precio`),
    min: 100 * min,
    max: 100 * max,
    paso: 0.5,
    valor: Math.round(200 * inicial) / 2,
    formato: (n) => `${precioDeBien(x.bien, hoy * (1 + n / 100))} · ${frenteAlDeHoy(n / 100)}`,
    alCambiar: (n) => {
      pensado.set(x.id, n / 100);
      pintar();
    },
  });
  precio.control.dataset.foco = `concurso-precio-${x.id}`;
  pintar();
  return el(
    'li',
    { 'data-concurso': x.id, 'data-enviada': enviada ? '' : undefined },
    cabeza,
    precio.elemento,
    previsto,
  );
}
