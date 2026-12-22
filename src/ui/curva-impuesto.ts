/**
 * La curva de un impuesto (tarea f25-t3): lo que recaudaría con cada tipo. Sube hasta un máximo y a
 * partir de ahí baja, porque se evade más y se trabaja y se compra menos.
 *
 * Se dibuja al abrirse; el punto de «con esto» se desliza por ella mientras se mueve el mando y, si
 * se pasa del máximo, avisa. Con el ratón encima se lee cualquier otro tipo.
 */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  conImpuesto,
  DEFINICIONES,
  picoDe,
  rendimientoDe,
  rinde,
  tipoMedio,
  valorDelImpuesto,
  type Impuesto,
  type ImpuestosPais,
  type ValorImpuesto,
} from '../sim/impuestos';
import { textoTipo } from './cambios-presupuesto';
import { sonar } from './componentes/sonidos';
import { escalaLineal } from './componentes/escalas';
import { svg } from './componentes/graficos';
import { el } from './dom';
import './estilos/simulador.css';

const [ANCHO, ALTO] = [400, 132];
const MARGEN = { izq: 10, der: 10, arr: 22, aba: 20 };
const PUNTOS = 60;

export interface CurvaImpuesto {
  readonly elemento: HTMLElement;
  /** Lo que se prepara (null: quitarlo). */
  poner(valor: ValorImpuesto | null): void;
}

export function curvaImpuesto(k: Impuesto, impuestos: ImpuestosPais, base: number): CurvaImpuesto {
  const pico = picoDe(impuestos, k);
  const { maximo } = DEFINICIONES[k];
  const dinero = (tipo: number): number => rendimientoDe(impuestos, k) * rinde(tipo, pico) * base;
  const medioDe = (valor: ValorImpuesto): number =>
    tipoMedio(k, conImpuesto(impuestos, k, valor), impuestos.desigualdad);
  const hoy = impuestos.activos[k] ? medioDe(valorDelImpuesto(impuestos, k)) : null;
  const alcanzaElPico = pico < maximo;
  const texto = (tipo: number): string => textoTipo(k, Math.round(tipo * 100) / 100);

  const elemento = el('figure', { class: 'curva' });
  const consejo = el('figcaption', { class: 'curva__consejo' });
  let limite = 0;
  let pasado: boolean | null = null;
  let mover: ((valor: ValorImpuesto | null) => void) | null = null;

  /** Dibuja la curva hasta `hasta` y devuelve cómo mover el punto. */
  const dibujar = (hasta: number, animada: boolean): void => {
    limite = hasta;
    const cima = dinero(Math.min(hasta, pico)) || 1;
    const x = escalaLineal([0, hasta], [MARGEN.izq, ANCHO - MARGEN.der]);
    const y = escalaLineal([0, cima], [ALTO - MARGEN.aba, MARGEN.arr]);
    const trazo = (desde: number, fin: number): string =>
      Array.from({ length: PUNTOS + 1 }, (_, i) => desde + ((fin - desde) * i) / PUNTOS)
        .map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(1)},${y(dinero(v)).toFixed(1)}`)
        .join('');
    const zona = (desde: number, fin: number): string =>
      `${trazo(desde, fin)}L${x(fin).toFixed(1)},${y(0)}L${x(desde).toFixed(1)},${y(0)}Z`;
    const corte = Math.min(hasta, pico);
    const seVe = alcanzaElPico && pico < hasta;
    const punto = (clase: string) =>
      svg(
        'g',
        { class: `curva__punto ${clase}` },
        svg('circle', { r: clase.includes('hoy') ? 4 : 5.5 }),
      );
    const situar = (g: SVGElement, tipo: number): void => {
      g.style.transform = `translate(${x(tipo).toFixed(1)}px, ${y(dinero(tipo)).toFixed(1)}px)`;
    };
    const puntoHoy = punto('curva__punto--hoy');
    const puntoNuevo = punto('curva__punto--nuevo');
    if (hoy === null) puntoHoy.setAttribute('visibility', 'hidden');
    else situar(puntoHoy, hoy);
    const guia = svg('line', {
      class: 'grafico__guia',
      y1: MARGEN.arr,
      y2: ALTO - MARGEN.aba,
      visibility: 'hidden',
    });
    const lectura = svg('text', { class: 'curva__lectura', y: 13, 'text-anchor': 'middle' });
    const etiquetas = svg(
      'g',
      { class: 'curva__etiquetas' },
      svg('text', { x: MARGEN.izq, y: ALTO - 5 }, texto(0)),
      svg('text', { x: ANCHO - MARGEN.der, y: ALTO - 5, 'text-anchor': 'end' }, texto(hasta)),
      ...(seVe
        ? [
            svg(
              'text',
              { x: x(pico), y: ALTO - 5, 'text-anchor': 'middle', class: 'curva__maximo-texto' },
              `${t('juego.impuestos.curva.maximo')}: ${texto(pico)}`,
            ),
          ]
        : []),
    );
    const dibujo = svg(
      'svg',
      { class: 'curva__svg', viewBox: `0 0 ${ANCHO} ${ALTO}`, role: 'img' },
      svg('path', { class: 'curva__zona', d: zona(0, corte) }),
      seVe ? svg('path', { class: 'curva__zona curva__zona--pasada', d: zona(pico, hasta) }) : null,
      seVe
        ? svg('line', {
            class: 'curva__maximo',
            x1: x(pico),
            x2: x(pico),
            y1: y(cima),
            y2: y(0),
          })
        : null,
      svg('line', {
        class: 'grafico__rejilla',
        x1: MARGEN.izq,
        x2: ANCHO - MARGEN.der,
        y1: y(0),
        y2: y(0),
      }),
      svg('path', {
        class: animada ? 'curva__linea grafico__linea--dibujar' : 'curva__linea',
        ...(animada ? { pathLength: 1 } : {}),
        d: trazo(0, hasta),
      }),
      etiquetas,
      guia,
      puntoHoy,
      puntoNuevo,
      lectura,
    );
    dibujo.addEventListener('pointermove', (evento) => {
      const caja = dibujo.getBoundingClientRect();
      const px = ((evento.clientX - caja.left) / (caja.width || ANCHO)) * ANCHO;
      const parte = (px - MARGEN.izq) / (ANCHO - MARGEN.izq - MARGEN.der);
      const tipo = Math.min(1, Math.max(0, parte)) * hasta;
      for (const lado of ['x1', 'x2']) guia.setAttribute(lado, String(x(tipo)));
      guia.setAttribute('visibility', 'visible');
      lectura.setAttribute('x', String(Math.min(ANCHO - 110, Math.max(110, x(tipo)))));
      lectura.textContent = t('juego.impuestos.curva.punto', {
        tipo: texto(tipo),
        dinero: dolares(dinero(tipo)),
      });
    });
    dibujo.addEventListener('pointerleave', () => {
      guia.setAttribute('visibility', 'hidden');
      lectura.textContent = '';
    });
    mover = (valor) => {
      const tipo = valor === null ? 0 : medioDe(valor);
      situar(puntoNuevo, tipo);
      const sePasa = alcanzaElPico && tipo > pico;
      puntoNuevo.classList.toggle('curva__punto--pasado', sePasa);
      dibujo.setAttribute(
        'aria-label',
        t('juego.impuestos.curva.leer', {
          nombre: t(`juego.impuestos.nombres.${k}`),
          hoy: hoy === null ? '—' : texto(hoy),
          nuevo: texto(tipo),
          maximo: alcanzaElPico ? texto(pico) : '—',
        }),
      );
      consejo.dataset.pasado = String(sePasa);
      consejo.textContent = t(
        sePasa
          ? 'juego.impuestos.curva.pasado'
          : alcanzaElPico
            ? 'juego.impuestos.curva.consejo'
            : 'juego.impuestos.curva.sinMaximo',
        { tipo: texto(pico), dinero: dolares(dinero(pico)) },
      );
      // Al pasarse (no al abrirlo ya pasado), un aviso.
      if (pasado === false && sePasa) sonar('pasaMaximo');
      pasado = sePasa;
    };
    const muestra = (clase: string, nombre: string) =>
      el('span', { class: `curva__muestra ${clase}` }, nombre);
    elemento.replaceChildren(
      el(
        'p',
        { class: 'curva__leyenda' },
        el('strong', {}, t('juego.impuestos.curva.titulo')),
        ...(hoy === null ? [] : [muestra('curva__muestra--hoy', t('juego.impuestos.curva.hoy'))]),
        muestra('curva__muestra--nuevo', t('juego.impuestos.curva.nuevo')),
      ),
      dibujo,
      consejo,
    );
  };

  const hastaDonde = (tipo: number): number =>
    Math.min(maximo, Math.max(pico * 1.7, (hoy ?? 0) * 1.15, tipo * 1.15));

  return {
    elemento,
    poner(valor) {
      const tipo = valor === null ? 0 : medioDe(valor);
      // (Si se sale por la derecha, la curva se alarga.)
      if (!mover || tipo > limite) dibujar(hastaDonde(tipo), !mover);
      mover!(valor);
    },
  };
}
