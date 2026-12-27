/** Un contrato nuevo, un concurso para varios países o el cambio de uno que ya hay (Economía › Comercio › Contratos). */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { BIENES, grupoDe as grupoDeBien, loQueHay, precioDeHoy, type Bien } from '../sim/bienes';
import { conComercio } from '../sim/comercio';
import { loMasQueSePide, preverConcurso, type PideConcurso } from '../sim/concursos';
import config from '../sim/config/contratos.json';
import {
  famaDe,
  FORMAS_DE_PAGO,
  loQuePaga,
  siCambiaElPrecio,
  TIPOS_DE_PRECIO,
  type Condiciones,
  type Contrato,
  type Papel,
  type TipoDePrecio,
} from '../sim/contratos';
import {
  ANIOS_DE_CONTRATO,
  CAMBIO_DE_PRECIO,
  conQuePagar,
  conQuienContratar,
  CRECE_CADA_ANIO,
  INTERESES,
  preverContrato,
  queContratar,
  type Candidato,
  type PideContrato,
  type PrevisionContrato,
} from '../sim/decidir-contratos';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import {
  avisoDeMas,
  bandera,
  cifraDeGana,
  cifrasDelPago,
  conSignoDinero,
  frenteAlDeHoy,
  mirada,
  SIN_CONDICIONES,
  textoDelNo,
  type Contexto,
  type Mirada,
} from './contratos-comun';
import { el } from './dom';
import { boton, cifra, cifras, desplegable, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { bienEnFrase, cantidadDeBien, iconoBien, nombreBien, precioDeBien } from './nombres-bienes';

const v = 'juego.contratos';
const PAPELES: readonly Papel[] = ['vende', 'compra'];

export function elNuevo(contexto: Contexto): HTMLElement {
  const { partida, pais, repintar } = contexto;
  const n = `${v}.nuevo`;
  const m = mirada;
  // (Si el que se quería cambiar ya no está, se empieza de nuevo.)
  const viejo = m.cambia ? partida.contratos?.find((c) => c.id === m.cambia) : undefined;
  if (m.cambia && !viejo) Object.assign(m, SIN_CONDICIONES, { con: undefined });
  if (viejo) return elCambio(contexto, viejo);
  const buenos = queContratar(partida, pais, m.papel, 6);
  const bien =
    m.bien ??
    (buenos.find((x) => grupoDeBien(x.bien) !== 'servicios') ?? buenos[0])?.bien ??
    (m.papel === 'vende' ? 'alimentos' : 'petroleo');
  const suyos = conQuienContratar(
    partida,
    pais,
    { bien, papel: m.papel, anios: m.anios, ...condicionesDe(m) },
    6,
  );
  const con = m.con ?? suyos[0]?.con ?? '';
  const elige = (cambios: Partial<Mirada>): void => {
    sonar('pestana');
    Object.assign(m, cambios);
    repintar();
  };
  const candidato = (
    que: string,
    dibujo: HTMLElement | SVGElement,
    texto: string,
    es: boolean,
    cambios: Partial<Mirada>,
    aparte?: string,
  ): HTMLElement => {
    const b = boton('', () => elige(cambios), {
      class: 'industria__candidato',
      'aria-pressed': String(es),
      'data-foco': que,
    });
    b.append(dibujo, el('span', {}, texto), ...(aparte ? [el('small', {}, aparte)] : []));
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nuevo' },
    titulo(t(`${n}.titulo`)),
    nota(t(`${n}.nota`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.papel`) },
      ...PAPELES.map((papel) =>
        candidato(
          `papel-${papel}`,
          icono(papel === 'vende' ? 'exportar' : 'importar'),
          t(`${n}.${papel}`),
          papel === m.papel,
          { papel, bien: undefined, con: undefined, cantidad: undefined, precio: 0 },
        ),
      ),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.producto`) },
      el('span', {}, t(`${n}.${m.papel === 'vende' ? 'sobra' : 'falta'}`)),
      ...buenos.map((x) =>
        candidato(
          `bien-${x.bien}`,
          icono(iconoBien(x.bien)),
          nombreBien(x.bien),
          x.bien === bien,
          { bien: x.bien, con: undefined, cantidad: undefined },
          dolares(x.vale),
        ),
      ),
    ),
    desplegable(
      t(`${n}.otroProducto`),
      'contrato-bien',
      BIENES.map((x): [string, string] => [x, nombreBien(x)]).sort((a, b) =>
        a[1].localeCompare(b[1], 'es'),
      ),
      bien,
      (x) => elige({ bien: x as Bien, con: undefined, cantidad: undefined }),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.como`) },
      el('span', {}, t(`${n}.como`)),
      ...([false, true] as const).map((concurso) =>
        candidato(
          `como-${concurso ? 'concurso' : 'pais'}`,
          icono(concurso ? 'concurso' : 'apreton'),
          t(`${n}.${concurso ? 'conVarios' : 'conUno'}`),
          concurso === Boolean(m.concurso),
          { concurso: concurso || undefined, cantidad: undefined },
        ),
      ),
    ),
    ...(m.concurso
      ? elConcurso(contexto, bien, elige)
      : [
          el(
            'div',
            { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.pais`) },
            el('span', {}, t(`${n}.paises.${m.papel}`)),
            ...(suyos.length ? [] : [el('small', {}, t(`${n}.nadie`))]),
            ...suyos.map((x) =>
              candidato(
                `con-${x.con}`,
                bandera(x.con),
                nombrePais(x.con),
                x.con === con,
                { con: x.con, cantidad: undefined },
                t(`${n}.interes`, { n: Math.round(x.p.interes) }),
              ),
            ),
          ),
          desplegable(
            t(`${n}.otroPais`),
            'contrato-pais',
            Object.keys(partida.paises)
              .filter((id) => id !== pais && conComercio(partida.paises[id]))
              .map((id): [string, string] => [id, nombrePais(id)])
              .sort((a, b) => a[1].localeCompare(b[1], 'es')),
            con,
            (id) => elige({ con: id, cantidad: undefined }),
          ),
          ...(con ? lasCondiciones(contexto, { con, bien, suyos, elige }) : []),
        ]),
  );
}
/** Renovar un contrato o cambiar sus condiciones, con el mismo país y el mismo producto. */
function elCambio(contexto: Contexto, c: Contrato): HTMLElement {
  const { partida, pais, repintar } = contexto;
  const n = `${v}.cambio`;
  const m = mirada;
  const con = c.vende === pais ? c.compra : c.vende;
  const elige = (cambios: Partial<Mirada>): void => {
    sonar('pestana');
    Object.assign(m, cambios);
    repintar();
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nuevo', 'data-cambia': c.id },
    titulo(t(`${n}.titulo`)),
    el(
      'p',
      { class: 'contratos__que' },
      icono(iconoBien(c.bien)),
      el(
        'span',
        {},
        bandera(con),
        ' ',
        el(
          'strong',
          {},
          t(`${v}.marcha.uno.${m.papel}`, { pais: nombrePais(con), bien: bienEnFrase(c.bien) }),
        ),
        el(
          'small',
          {},
          t(`${n}.ahora`, {
            cantidad: cantidadDeBien(c.bien, c.cantidad),
            precio: precioDeBien(c.bien, loQuePaga(partida, c)),
            fecha: formatearFechaLarga(c.hasta),
          }),
        ),
      ),
    ),
    nota(t(`${n}.nota`)),
    ...lasCondiciones(contexto, { con, bien: c.bien, suyos: [], elige }),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${n}.dejar`),
        () => elige({ ...SIN_CONDICIONES, con: undefined, cantidad: undefined, precio: 0 }),
        { class: 'boton boton--pequeno', 'data-foco': 'cambio-dejar' },
      ),
    ),
  );
}
const condicionesDe = ({ tipo, crece, exclusivo }: Mirada): Condiciones => ({
  ...(tipo ? { tipo } : {}),
  ...(crece ? { crece } : {}),
  ...(exclusivo ? { exclusivo } : {}),
});
/** Cómo se fija el precio, y lo que se ganaría con cada uno si cambia el del mundo; lo que crece y la exclusividad. */
function loDemas(
  { partida }: Contexto,
  pide: () => PideContrato,
  elige: (cambios: Partial<Mirada>) => void,
): { elemento: HTMLElement; pintar: () => void } {
  const n = `${v}.tipos`;
  const m = mirada;
  const { simula } = config.condiciones;
  const tabla = el('div', {
    class: 'contratos__tipos',
    role: 'group',
    'aria-label': t(`${n}.titulo`),
  });
  const pintar = (): void => {
    const fila = (tipo: TipoDePrecio): HTMLElement => {
      const b = boton('', () => elige({ tipo: tipo === 'fijo' ? undefined : tipo }), {
        class: 'contratos__tipo',
        'aria-pressed': String((m.tipo ?? 'fijo') === tipo),
        'data-foco': `tipo-${tipo}`,
        title: t(`${n}.${tipo}.ayuda`, { n: porCiento(config.condiciones.tope) }),
      });
      const c = { ...pide(), tipo: tipo === 'fijo' ? undefined : tipo };
      b.append(
        el('strong', {}, t(`${n}.${tipo}.nombre`)),
        ...[-simula, simula].map((cambia) => {
          const gana = siCambiaElPrecio(partida, c, m.papel, cambia);
          const nada = Math.abs(gana) < 5e5;
          return el(
            'em',
            { 'data-tono': nada ? undefined : gana > 0 ? 'bien' : 'mal' },
            nada ? '0' : conSignoDinero(gana),
          );
        }),
      );
      return b;
    };
    tabla.replaceChildren(
      el(
        'div',
        { class: 'contratos__cabecera' },
        el('span', {}, t(`${n}.titulo`)),
        el('span', {}, t(`${n}.baja`, { n: porCiento(simula) })),
        el('span', {}, t(`${n}.sube`, { n: porCiento(simula) })),
      ),
      ...TIPOS_DE_PRECIO.map(fila),
    );
  };
  const ficha = (que: string, texto: string, es: boolean, cambios: Partial<Mirada>): HTMLElement =>
    boton(texto, () => elige(cambios), {
      class: 'industria__candidato',
      'aria-pressed': String(es),
      'data-foco': que,
    });
  const elemento = el(
    'div',
    { class: 'contratos__demas' },
    tabla,
    ...(m.anios > 1
      ? [
          el(
            'div',
            { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.crece.titulo`) },
            el('span', {}, t(`${v}.crece.titulo`)),
            ...CRECE_CADA_ANIO.map((x) =>
              ficha(
                `crece-${x}`,
                x ? t(`${v}.crece.cada`, { n: porCiento(x) }) : t(`${v}.crece.nada`),
                (m.crece ?? 0) === x,
                { crece: x || undefined, cantidad: undefined },
              ),
            ),
          ),
        ]
      : []),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.exclusivo.titulo`) },
      el('span', { title: t(`${v}.exclusivo.ayuda`) }, t(`${v}.exclusivo.titulo`)),
      ficha('exclusivo-no', t(`${v}.exclusivo.no`), !m.exclusivo, { exclusivo: undefined }),
      ficha('exclusivo-si', t(`${v}.exclusivo.si`), Boolean(m.exclusivo), { exclusivo: true }),
    ),
    ...(m.exclusivo ? [nota(t(`${v}.exclusivo.ayuda`))] : []),
  );
  return { elemento, pintar };
}
/** Un concurso: lo que se pide y quién se presentaría. */
function elConcurso(
  contexto: Contexto,
  bien: Bien,
  elige: (cambios: Partial<Mirada>) => void,
): HTMLElement[] {
  const { partida, pais, estado, mandarConcurso } = contexto;
  const n = `${v}.concurso`;
  const m = mirada;
  if (m.anios === 1) m.crece = undefined;
  const lo = { bien, papel: m.papel, anios: m.anios };
  const maximo = loMasQueSePide(partida, pais, lo) / (1 + (m.crece ?? 0)) ** (m.anios - 1);
  if (!(maximo > 0)) return [nota(t(`${n}.sinNada`))];
  if (m.cantidad === undefined || m.cantidad > maximo) {
    const hay = loQueHay(partida, pais, bien);
    const quiere = 0.2 * (m.papel === 'vende' ? hay.sobra || hay.hace : hay.compra || hay.gasta);
    m.cantidad = redonda(Math.min(quiere, maximo), maximo);
  }
  const hoy = precioDeHoy(partida, bien);
  const pide = (): PideConcurso => ({ ...lo, cantidad: m.cantidad ?? 0, ...condicionesDe(m) });
  const previsto = el('div', { class: 'industria__previsto', 'aria-live': 'polite' });
  const demas = loDemas(contexto, () => ({ ...pide(), con: '', precio: hoy }), elige);
  const pintar = (): void => {
    const p = preverConcurso(partida, pais, pide());
    const coste = p.cuesta * estado.economia.nivelPrecios;
    demas.pintar();
    previsto.replaceChildren(
      cifras(
        cifra(t(`${v}.vale`), dolares(m.cantidad! * hoy)),
        cifra(t(`${n}.cuesta`), dolares(coste)),
        cifra(t(`${n}.dias`), t(`${n}.diasN`, { n: config.concurso.dias[0]! })),
      ),
      ...(p.vienen.length
        ? [
            el('h5', {}, t(`${n}.vendrian`)),
            el(
              'ul',
              { class: 'contratos__vienen' },
              ...p.vienen.map((x) =>
                el(
                  'li',
                  { 'data-pais': x.con },
                  bandera(x.con),
                  el('span', {}, nombrePais(x.con)),
                  el('small', {}, cantidadDeBien(bien, x.cantidad)),
                  el('strong', {}, frenteAlDeHoy(x.precio / hoy - 1)),
                ),
              ),
            ),
          ]
        : []),
      p.no
        ? nota(t(`${n}.no.${p.no}`, { max: config.concurso.cuantos }))
        : boton(
            t(`${n}.convocar`),
            () => {
              sonar('propuesta');
              mandarConcurso({ convoca: pide() });
            },
            { 'data-foco': 'concurso-convocar' },
          ),
    );
  };
  const cantidad = crearDeslizador({
    etiqueta: t(`${v}.nuevo.cantidad`),
    min: 1,
    max: 200,
    valor: Math.max(1, Math.round((200 * m.cantidad) / maximo)),
    formato: (x) => cantidadDeBien(bien, (maximo * x) / 200),
    alCambiar: (x) => {
      m.cantidad = Math.min(maximo, Number(((maximo * x) / 200).toPrecision(3)));
      pintar();
    },
  });
  cantidad.control.dataset.foco = 'concurso-cantidad';
  pintar();
  return [nota(t(`${n}.nota`)), cantidad.elemento, losAnios(elige), demas.elemento, previsto];
}
const losAnios = (elige: (cambios: Partial<Mirada>) => void): HTMLElement =>
  el(
    'div',
    { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.nuevo.anios`) },
    el('span', {}, t(`${v}.nuevo.anios`)),
    ...ANIOS_DE_CONTRATO.map((x) =>
      boton(String(x), () => elige({ anios: x }), {
        class: 'industria__candidato',
        'aria-pressed': String(x === mirada.anios),
        'data-foco': `anios-${x}`,
      }),
    ),
  );
/** Tres cifras, y nunca más de lo que se puede. */
const redonda = (n: number, maximo: number): number => {
  const x = Number(n.toPrecision(2));
  return x > maximo ? Math.max(0, Number((0.95 * maximo).toPrecision(2))) : x;
};
function lasCondiciones(
  contexto: Contexto,
  {
    con,
    bien,
    suyos,
    elige,
  }: { con: string; bien: Bien; suyos: Candidato[]; elige: (cambios: Partial<Mirada>) => void },
): HTMLElement[] {
  const { partida, pais, mandar } = contexto;
  const n = `${v}.nuevo`;
  const m = mirada;
  const hoy = precioDeHoy(partida, bien);
  const pide = (): PideContrato => ({
    con,
    bien,
    papel: m.papel,
    cantidad: m.cantidad ?? 0,
    precio: hoy * (1 + m.precio),
    anios: m.anios,
    ...condicionesDe(m),
    ...(m.cambia ? { cambia: m.cambia } : {}),
    ...(m.pago && !m.cambia ? { pago: m.pago } : {}),
    ...(m.pago === 'trueque' && m.aCambio ? { aCambio: m.aCambio } : {}),
  });
  if (m.anios === 1) m.crece = undefined;
  // Con qué se puede pagar, si es con otro producto (según lo que cabría sin él).
  const conQue =
    m.pago === 'trueque' && !m.cambia
      ? conQuePagar(partida, pais, { ...pide(), pago: undefined, cantidad: m.cantidad ?? 0 })
      : [];
  if (m.pago === 'trueque' && !(m.aCambio && conQue.includes(m.aCambio))) m.aCambio = conQue[0];
  const sinCambio = m.pago === 'trueque' && !m.aCambio;
  if (sinCambio) m.pago = undefined;
  // (Si crece cada año, el límite es lo que se entrega el último.)
  const antes = preverContrato(partida, pais, pide());
  const maximo = antes.maximo / (1 + (m.crece ?? 0)) ** (m.anios - 1);
  if (m.cantidad === undefined || m.cantidad > maximo) {
    const suya = suyos.find((x) => x.con === con)?.cantidad;
    m.cantidad = redonda(suya ?? 0.1 * maximo, maximo);
  }
  const previsto = el('div', { class: 'industria__previsto', 'aria-live': 'polite' });
  const reparto = el('div', { class: 'contratos__reparto' });
  const demas = loDemas(contexto, pide, elige);
  const pintar = (): void => {
    const p = preverContrato(partida, pais, pide());
    demas.pintar();
    reparto.replaceChildren(...deDondeSale(p, m.papel, m.cantidad!, bien, con, pais));
    previsto.replaceChildren(...loPrevisto(contexto, pide(), p, mandar));
  };
  const cantidad = crearDeslizador({
    etiqueta: t(`${n}.cantidad`),
    min: 0,
    max: 200,
    valor: maximo > 0 ? Math.round((200 * m.cantidad) / maximo) : 0,
    formato: (x) => cantidadDeBien(bien, (maximo * x) / 200),
    alCambiar: (x) => {
      m.cantidad = Number(((maximo * x) / 200).toPrecision(3));
      if (m.cantidad > maximo) m.cantidad = maximo;
      pintar();
    },
  });
  const [min, max] = CAMBIO_DE_PRECIO;
  const precio = crearDeslizador({
    etiqueta: t(`${n}.precio`),
    min: 100 * min,
    max: 100 * max,
    paso: 0.5,
    valor: 100 * m.precio,
    formato: (x) => `${precioDeBien(bien, hoy * (1 + x / 100))} · ${frenteAlDeHoy(x / 100)}`,
    alCambiar: (x) => {
      m.precio = x / 100;
      pintar();
    },
  });
  cantidad.control.dataset.foco = 'contrato-cantidad';
  precio.control.dataset.foco = 'contrato-precio';
  pintar();
  return [
    ...(maximo > 0 ? [cantidad.elemento, reparto, precio.elemento] : []),
    losAnios(elige),
    ...(maximo > 0 ? [demas.elemento] : []),
    ...(maximo > 0 && !m.cambia ? elPago(conQue, sinCambio, elige) : []),
    previsto,
  ];
}
/** Cómo se paga: al recibirlo, por adelantado, a crédito o con otro producto. */
function elPago(
  conQue: readonly Bien[],
  sinCambio: boolean,
  elige: (cambios: Partial<Mirada>) => void,
): HTMLElement[] {
  const n = `${v}.pagos`;
  const m = mirada;
  const forma = m.pago ?? 'recibirlo';
  const ficha = (que: string, texto: string, es: boolean, cambios: Partial<Mirada>): HTMLElement =>
    boton(texto, () => elige(cambios), {
      class: 'industria__candidato',
      'aria-pressed': String(es),
      'data-foco': que,
    });
  return [
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.titulo`) },
      el('span', {}, t(`${n}.titulo`)),
      ...FORMAS_DE_PAGO.map((x) =>
        ficha(`pago-${x}`, t(`${n}.${x}.nombre`), x === forma, {
          pago: x === 'recibirlo' ? undefined : x,
          aCambio: undefined,
        }),
      ),
    ),
    ...(sinCambio ? [nota(t(`${n}.sinNada`))] : []),
    ...(m.pago ? [nota(t(`${n}.${m.pago}.${m.papel}`))] : []),
    ...(conQue.length
      ? [
          el(
            'div',
            { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${n}.conQue`) },
            el('span', {}, t(`${n}.conQue`)),
            ...conQue.map((x) => {
              const b = ficha(`cambio-${x}`, '', x === m.aCambio, { aCambio: x });
              b.append(icono(iconoBien(x)), el('span', {}, nombreBien(x)));
              return b;
            }),
          ),
        ]
      : []),
  ];
}
/** De dónde sale lo que se vende: de lo que sobra, de lo que se gasta en casa o de lo que aún no se produce. */
function deDondeSale(
  p: PrevisionContrato,
  papel: Papel,
  cantidad: number,
  bien: Bien,
  con: string,
  pais: string,
): HTMLElement[] {
  const n = `${v}.nuevo.reparto`;
  const enCasa = Math.max(0, p.vendedor.hace - p.vendido - p.libre);
  const partes = [
    ['libre', p.libre],
    ['casa', enCasa],
    ['previsto', Math.max(0, p.maximo - p.libre - enCasa)],
  ] as const;
  const total = Math.max(1e-9, p.maximo);
  let resta = p.maximo;
  const barra = el(
    'div',
    { class: 'contratos__zonas', 'aria-hidden': 'true' },
    ...partes.map(([zona, x]) => {
      const ancho = Math.min(resta, x);
      resta -= ancho;
      const i = el('i', { 'data-zona': zona });
      i.style.setProperty('--n', String(ancho / total));
      return i;
    }),
    el('b', {}),
  );
  barra.style.setProperty('--en', String(Math.min(1, cantidad / total)));
  const suyo = { pais: nombrePais(papel === 'vende' ? pais : con) };
  return [
    barra,
    el(
      'ul',
      { class: 'contratos__leyenda' },
      ...partes
        .filter(([, x]) => x > 1e-6 * total)
        .map(([zona, x]) =>
          el(
            'li',
            { 'data-zona': zona, title: t(`${n}.${zona}Ayuda`, suyo) },
            t(`${n}.${zona}`),
            ' ',
            el('strong', {}, cantidadDeBien(bien, x)),
          ),
        ),
      ...(p.vendido > 0
        ? [
            el(
              'li',
              { 'data-zona': 'vendido' },
              t(`${n}.vendido`),
              ' ',
              el('strong', {}, cantidadDeBien(bien, p.vendido)),
            ),
          ]
        : []),
    ),
  ];
}
function loPrevisto(
  { partida, estado }: Contexto,
  pide: PideContrato,
  p: PrevisionContrato,
  mandar: Contexto['mandar'],
): HTMLElement[] {
  const n = `${v}.nuevo`;
  const { con, bien, papel } = pide;
  const acordado =
    p.no === 'ya' && partida.contratos?.some((c) => c.firma > partida.fecha && esDe(c, con, bien));
  const contesta =
    p.no === 'espera' && estado.comercio.ofertas?.some((o) => o.con === con && o.bien === bien);
  const barra = el(
    'div',
    {
      class: 'contratos__interes',
      'data-responde': p.responde,
      role: 'img',
      'aria-label': t(`${n}.interes`, { n: Math.round(p.interes) }),
    },
    el('i', {}),
  );
  barra.style.setProperty('--n', String(p.interes / 100));
  barra.style.setProperty('--firma', String(config.interes.firma / 100));
  return [
    el(
      'p',
      { class: 'inversores__quien' },
      bandera(con),
      ' ',
      el('strong', {}, nombrePais(con)),
      ' · ',
      t(`${v}.cuanto`, { cantidad: cantidadDeBien(bien, pide.cantidad), n: pide.anios }),
    ),
    cifras(
      cifra(t(`${v}.vale`), dolares(p.vale)),
      pide.crece ? cifra(t(`${v}.crece.final`), cantidadDeBien(bien, p.ultima)) : null,
      cifraDeGana((papel === 'vende' ? 1 : -1) * p.frente),
      papel === 'vende'
        ? cifra(t(`${n}.nuevas`), `+${dolares(p.nuevas)}`, 'bien', t(`${n}.nuevasAyuda`))
        : cifra(t(`${n}.cubre`), porCiento(p.cubre), 'bien', t(`${n}.cubreAyuda`)),
    ),
    ...elPagoPrevisto(p, papel),
    ...avisoDeMas(papel, pide.cantidad, p),
    ...(famaDe(estado) < 0.9 ? [nota(t(`${n}.famaBaja`))] : []),
    el(
      'div',
      { class: 'contratos__respuesta', 'data-responde': p.responde },
      el('h5', {}, t(`${n}.responde`)),
      el('strong', {}, t(`${n}.respuestas.${p.responde}`)),
    ),
    barra,
    losMotivos(p),
    p.no
      ? nota(acordado ? t(`${n}.acordado`) : contesta ? t(`${n}.contraoferta`) : textoDelNo(p))
      : boton(
          t(pide.cambia ? `${v}.cambio.proponer` : `${n}.proponer`),
          () => {
            sonar(p.responde === 'si' ? 'firmaAcuerdo' : 'pestana');
            // (Se queda con ese país y ese producto a la vista, para ver lo que contesta.)
            Object.assign(mirada, { con, bien, ...(pide.cambia ? SIN_CONDICIONES : {}) });
            mandar({ propone: pide });
          },
          { 'data-foco': 'contrato-proponer' },
        ),
  ];
}
function elPagoPrevisto(p: PrevisionContrato, papel: Papel): HTMLElement[] {
  const suyas = cifrasDelPago(p, papel);
  return suyas.length ? [el('h5', {}, t(`${v}.pagos.titulo`)), cifras(...suyas)] : [];
}
const esDe = (c: Contrato, con: string, bien: Bien): boolean =>
  c.bien === bien && (c.vende === con || c.compra === con);
/** Lo que le interesa y lo que no. */
function losMotivos({ por }: PrevisionContrato): HTMLElement {
  return el(
    'ul',
    { class: 'empresas__factores comercio__razones' },
    ...INTERESES.filter((i) => i !== 'base' && Math.abs(por[i]) >= 0.5).map((i) => {
      const tono = por[i] < 0 ? 'mal' : 'bien';
      const barra = el('span', { class: 'empresas__barra', 'data-tono': tono }, el('i', {}));
      barra.style.setProperty('--n', String(Math.min(1, Math.abs(por[i]) / 30)));
      return el(
        'li',
        { 'data-razon': i, 'data-tono': tono },
        el('span', {}, t(`${v}.razones.${i}`)),
        barra,
        el('strong', {}, conSigno(Math.round(por[i]))),
      );
    }),
  );
}
