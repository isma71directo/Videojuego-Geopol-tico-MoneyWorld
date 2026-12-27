/**
 * Economía › Comercio › Encargos: los trenes, metros, presas o barcos que piden otros países, contra quién se compite, lo que se
 * ofrece para ganarlos, cómo van las obras y lo que saben hacer las empresas del país.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { conComercio, type ConComercio } from '../sim/comercio';
import {
  preverDejar,
  preverSalida,
  type AccionEncargos,
  type PrevisionSalida,
} from '../sim/decidir-encargos';
import { conEmpresas } from '../sim/empresas';
import {
  encargosDe,
  FICHAS_ENCARGO,
  loHecho,
  loQueSabe,
  PARTES_DEL_CREDITO,
  preverEncargo,
  PUNTOS_ENCARGO,
  quienGanaria,
  REBAJA_MAXIMA,
  SALIDAS_OBRA,
  sePuedePresentar,
  SIN_APOYO,
  TIPOS_ENCARGO,
  type Apoyo,
  type Encargo,
  type ObraFuera,
  type PrevisionEncargo,
  type SalidaObra,
} from '../sim/encargos';
import type { Partida } from '../sim/partida';
import { crearDeslizador } from './componentes/deslizador';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { bandera } from './contratos-comun';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { nombreEmpresa } from './nombres-empresas';
import { nombreRama } from './nombres-ramas';
import { enMeses, ICONO_ENCARGO, nombreEncargo, nombreProblema } from './nombres-encargos';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/encargos.css';

const v = 'juego.encargos';
const ICONO_SALIDA: Readonly<Record<SalidaObra, NombreIcono>> = {
  pagar: 'billete',
  empresa: 'empresas',
  negociar: 'mesa-redonda',
};

/** Lo que se está mirando y lo que se piensa ofrecer a cada uno. */
let mirada: { partida: string; cual?: string | undefined; piensa: Map<string, Apoyo> } = {
  partida: '',
  piensa: new Map(),
};
const alDia = (partida: Partida): typeof mirada => {
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, piensa: new Map() };
  return mirada;
};
/** Deja un encargo elegido (desde la agenda, el resumen o una noticia). */
export function mirarEncargo(partida: Partida, cual: string): void {
  alDia(partida).cual = cual;
}

interface Contexto {
  partida: Partida;
  pais: string;
  estado: ConComercio;
  mandar: (accion: AccionEncargos) => void;
  elige: (cual: string) => void;
}
export function vistaEncargos(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  alDia(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos encargos',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const contexto: Contexto = {
        ...{ partida, pais, estado },
        mandar: (accion) => {
          opciones.decidir({ tipo: 'encargos', accion });
          vista.actualizar();
        },
        elige: (cual) => {
          sonar('pestana');
          alDia(partida).cual = cual;
          vista.actualizar();
        },
      };
      const { obras = [] } = encargosDe(estado);
      const partes = [losAbiertos(contexto), lasObras(contexto, obras), loQueSaben(contexto)];
      // (Si hay algo que decidir en una obra, va delante.)
      if (obras.some((o) => o.problema)) partes.unshift(...partes.splice(1, 1));
      sitio.replaceChildren(...partes);
    },
  );
  return vista;
}

// ── Los que se pueden ganar ──

function losAbiertos(contexto: Contexto): HTMLElement {
  const { partida, estado, elige } = contexto;
  const nivel = estado.economia.nivelPrecios;
  const { abiertos = [] } = encargosDe(estado);
  const m = alDia(partida);
  const elegido = abiertos.find((e) => e.id === m.cual) ?? abiertos[0];
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'abiertos' },
    titulo(t(`${v}.abiertos`), abiertos.length || undefined),
    nota(t(`${v}.${abiertos.length ? 'nota' : 'ninguno'}`)),
    abiertos.length > 1
      ? el(
          'div',
          { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.abiertos`) },
          ...abiertos.map((e) => {
            const b = boton('', () => elige(e.id), {
              class: 'industria__candidato',
              'aria-pressed': String(e === elegido),
              'data-foco': `encargo-${e.id}`,
            });
            b.append(
              icono(ICONO_ENCARGO[e.tipo]),
              el('span', {}, `${nombreEncargo(e.tipo)} · ${nombrePais(e.de)}`),
              el('small', {}, e.apoyo ? t(`${v}.presentado`) : dolares(e.vale * nivel)),
            );
            return b;
          }),
        )
      : null,
    ...(elegido ? elEncargo(contexto, elegido) : []),
  );
}
function elEncargo(contexto: Contexto, e: Encargo): HTMLElement[] {
  const { partida, mandar } = contexto;
  const { piensa } = alDia(partida);
  const nivel = contexto.estado.economia.nivelPrecios;
  const apoyo = (): Apoyo => piensa.get(e.id) ?? e.apoyo ?? SIN_APOYO;
  const previsto = el('div', { class: 'encargos__previsto', 'aria-live': 'polite' });
  const pintar = (): void => previsto.replaceChildren(...loPrevisto(contexto, e, apoyo()));
  const cambia = (cambios: Partial<Apoyo>): void => {
    piensa.set(e.id, { ...apoyo(), ...cambios });
    pintar();
  };
  const rebaja = crearDeslizador({
    etiqueta: t(`${v}.apoyo.rebaja`),
    min: 0,
    max: 100 * REBAJA_MAXIMA,
    valor: Math.round(100 * apoyo().rebaja),
    formato: (n) => porCiento(n / 100),
    ayuda: t(`${v}.apoyo.rebajaQue`),
    alCambiar: (n) => cambia({ rebaja: n / 100 }),
  });
  rebaja.control.dataset.foco = 'encargo-rebaja';
  // Los botones se marcan sin volver a pintar todo: así no se pierde el sitio.
  const credito = el(
    'div',
    { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.apoyo.credito`) },
    el('span', { title: t(`${v}.apoyo.creditoQue`) }, t(`${v}.apoyo.credito`)),
    ...PARTES_DEL_CREDITO.map((n) => {
      const b = boton(
        t(`${v}.apoyo.partes.${n * 100}`),
        () => {
          sonar('boton');
          cambia({ credito: n });
          for (const x of credito.querySelectorAll('button'))
            x.setAttribute('aria-pressed', String(x === b));
        },
        {
          class: 'industria__candidato',
          'aria-pressed': String(apoyo().credito === n),
          'data-foco': `encargo-credito-${n * 100}`,
        },
      );
      return b;
    }),
  );
  const marca = (que: 'tecnologia' | 'delegacion', dibujo: NombreIcono): HTMLElement => {
    const fijo = que === 'delegacion' && !!e.apoyo?.delegacion;
    const b = boton(
      '',
      () => {
        sonar('boton');
        const ahora = !apoyo()[que];
        cambia({ [que]: ahora });
        b.setAttribute('aria-pressed', String(ahora));
      },
      {
        class: 'industria__candidato encargos__marca',
        'aria-pressed': String(!!apoyo()[que] || fijo),
        'data-foco': `encargo-${que}`,
        title: t(`${v}.apoyo.${que}Que`),
        ...(fijo ? { disabled: '' } : {}),
      },
    );
    b.append(
      icono(dibujo),
      el('span', {}, t(`${v}.apoyo.${que}`)),
      el('small', {}, t(`${v}.apoyo.${que}Corto`)),
    );
    return b;
  };
  pintar();
  return [
    el(
      'header',
      { class: 'encargos__cabecera' },
      el('span', { class: 'encargos__icono' }, icono(ICONO_ENCARGO[e.tipo])),
      el(
        'div',
        {},
        el('strong', {}, nombreEncargo(e.tipo)),
        el('span', {}, bandera(e.de), ' ', nombrePais(e.de)),
      ),
      cifras(
        cifra(t(`${v}.vale`), dolares(e.vale * nivel)),
        cifra(t(`${v}.dura`), t(`${v}.anios`, { n: e.anios })),
        cifra(t(`${v}.seDecide`), formatearFechaLarga(e.hasta)),
      ),
    ),
    el(
      'div',
      { class: 'encargos__dos' },
      el(
        'div',
        { class: 'encargos__apoyo' },
        el('h5', {}, t(`${v}.apoyo.titulo`)),
        rebaja.elemento,
        credito,
        el(
          'div',
          { class: 'industria__candidatos' },
          marca('tecnologia', 'matraz'),
          marca('delegacion', 'maletin'),
        ),
      ),
      previsto,
    ),
    ...(e.apoyo
      ? [
          el(
            'p',
            { class: 'encargos__enviada' },
            icono('hecho'),
            t(`${v}.enviada`),
            ' ',
            boton(t(`${v}.retirar`), () => mandar({ retira: e.id }), {
              class: 'boton boton--pequeno',
              'data-foco': 'encargo-retirar',
            }),
          ),
        ]
      : []),
  ];
}
const igual = (a: Apoyo | undefined, b: Apoyo): boolean =>
  !!a &&
  Math.abs(a.rebaja - b.rebaja) < 1e-6 &&
  a.credito === b.credito &&
  !!a.tecnologia === !!b.tecnologia &&
  (!!a.delegacion || !b.delegacion);
function loPrevisto(contexto: Contexto, e: Encargo, apoyo: Apoyo): HTMLElement[] {
  const { partida, pais, mandar } = contexto;
  const f = `${v}.previsto`;
  const p = preverEncargo(partida, pais, e, apoyo);
  const lista = quienGanaria(partida, pais, e, apoyo);
  const mayor = Math.max(...lista.map((x) => x.gana));
  return [
    el('h5', {}, t(`${f}.titulo`)),
    el(
      'ol',
      { class: 'encargos__rivales' },
      ...lista.map((x) => {
        const barra = el('i', {});
        barra.style.setProperty('--n', String(x.gana / mayor));
        return el(
          'li',
          { 'data-propio': x.pais === pais ? '' : undefined },
          el('span', {}, bandera(x.pais), ' ', nombrePais(x.pais)),
          el('span', { class: 'encargos__barra' }, barra),
          el('strong', {}, porCiento(x.gana)),
        );
      }),
    ),
    cifras(
      cifra(t(`${f}.ventas`), t(`${f}.alAnio`, { n: dolares(p.ventas) }), 'bien'),
      cifra(t(`${f}.empleos`), conSigno(p.empleos), 'bien', t(`${f}.empleosQue`)),
      p.rebaja ? cifra(t(`${f}.rebaja`), dolares(p.rebaja), 'mal', t(`${f}.rebajaQue`)) : null,
      p.delegacion ? cifra(t(`${f}.delegacion`), dolares(p.delegacion), 'mal') : null,
      p.presta ? cifra(t(`${f}.presta`), dolares(p.presta), undefined, t(`${f}.prestaQue`)) : null,
      p.presta ? cifra(t(`${f}.interes`), porCiento(p.interes)) : null,
      p.presta
        ? cifra(t(`${f}.riesgo`), porCiento(p.riesgo), p.riesgo > 0.25 ? 'mal' : undefined)
        : null,
      cifra(
        t(`${f}.problemas`),
        porCiento(p.problemas),
        p.problemas > 0.6 ? 'mal' : undefined,
        t(`${f}.problemasQue`),
      ),
    ),
    porQue(p),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.${e.apoyo ? 'cambiar' : 'presentarse'}`),
        () => {
          sonar('firmaAcuerdo');
          mandar({ presenta: e.id, apoyo });
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'encargo-presentar',
          ...(p.no
            ? { disabled: '', title: t(`${v}.no.${p.no}`) }
            : igual(e.apoyo, apoyo)
              ? { disabled: '', title: t(`${v}.sinCambios`) }
              : {}),
        },
      ),
    ),
    p.no ? nota(t(`${v}.no.${p.no}`)) : null,
  ].filter((x): x is HTMLElement => x !== null);
}
/** De dónde salen los puntos del país. */
function porQue(p: PrevisionEncargo): HTMLElement {
  return el(
    'details',
    { class: 'encargos__porque' },
    el('summary', {}, t(`${v}.puntos.titulo`)),
    el(
      'ul',
      {},
      ...PUNTOS_ENCARGO.filter((i) => Math.abs(p.por[i]) >= 0.5).map((i) =>
        el(
          'li',
          {},
          el('span', {}, t(`${v}.puntos.${i}`)),
          el('strong', { 'data-tono': tonoDe(p.por[i]) }, conSigno(Math.round(p.por[i]))),
        ),
      ),
    ),
  );
}

// ── Las obras ──

function lasObras(contexto: Contexto, obras: readonly ObraFuera[]): HTMLElement {
  const vivas = [...obras].sort(
    (a, b) =>
      Number(!!b.problema) - Number(!!a.problema) ||
      Number(!!a.hecho) - Number(!!b.hecho) ||
      a.acaba.localeCompare(b.acaba),
  );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'obras' },
    titulo(t(`${v}.obras.titulo`), vivas.filter((o) => !o.hecho).length || undefined),
    vivas.length
      ? el('ul', { class: 'encargos__obras' }, ...vivas.map((o) => unaObra(contexto, o)))
      : nota(t(`${v}.obras.ninguna`)),
  );
}
function unaObra(contexto: Contexto, o: ObraFuera): HTMLElement {
  const { partida, pais, estado, mandar } = contexto;
  const g = `${v}.obras`;
  const hecho = loHecho(o, partida.fecha);
  const lleva = conEmpresas(estado) && estado.empresas.lista.find((e) => e.id === o.empresa);
  const dibujo = el(
    'span',
    {
      class: 'encargos__dibujo',
      role: 'img',
      'aria-label': t(`${g}.lleva`, { n: porCiento(hecho) }),
    },
    icono(ICONO_ENCARGO[o.tipo]),
    icono(ICONO_ENCARGO[o.tipo]),
  );
  dibujo.style.setProperty('--hecho', `${100 * (1 - hecho)}%`);
  const dejar = (): void => {
    const { multa, pierde } = preverDejar(partida, pais, o);
    void pedirConfirmacion({
      titulo: t(`${g}.dejar.titulo`, { que: nombreEncargo(o.tipo), pais: nombrePais(o.de) }),
      texto: t(`${g}.dejar.${pierde ? 'textoDebe' : 'texto'}`, {
        multa: dolares(multa),
        pierde: dolares(pierde),
      }),
      aceptar: t(`${g}.dejar.aceptar`),
      cancelar: t(`${g}.dejar.cancelar`),
      peligro: true,
    }).then((si) => {
      if (si) mandar({ deja: o.id });
    });
  };
  return el(
    'li',
    {
      'data-obra': o.id,
      'data-estado': o.problema ? 'problema' : o.hecho ? 'hecha' : 'marcha',
    },
    dibujo,
    el(
      'div',
      { class: 'encargos__obra' },
      el('strong', {}, nombreEncargo(o.tipo)),
      el('span', {}, bandera(o.de), ' ', nombrePais(o.de)),
      el(
        'small',
        {},
        o.hecho
          ? t(`${g}.acabada`, { fecha: formatearFechaLarga(o.hecho) })
          : t(`${g}.acaba`, { fecha: formatearFechaLarga(o.acaba) }),
        lleva ? ` · ${t(`${g}.empresa`, { empresa: nombreEmpresa(lleva) })}` : '',
      ),
      el(
        'span',
        { class: 'encargos__barra', 'aria-hidden': 'true' },
        ((): HTMLElement => {
          const i = el('i', {});
          i.style.setProperty('--n', String(hecho));
          return i;
        })(),
      ),
    ),
    cifras(
      cifra(t(`${v}.vale`), dolares(o.vale * estado.economia.nivelPrecios)),
      o.retraso ? cifra(t(`${g}.retraso`), enMeses(o.retraso), 'mal') : null,
      o.puesto ? cifra(t(`${g}.puesto`), dolares(o.puesto), 'mal') : null,
      o.debe ? cifra(t(`${g}.debe`), dolares(o.debe), undefined, t(`${g}.debeQue`)) : null,
    ),
    o.problema ? elProblema(contexto, o) : null,
    o.hecho
      ? null
      : boton(t(`${g}.dejar.boton`), dejar, {
          class: 'boton boton--pequeno encargos__dejar',
          'data-foco': `dejar-${o.id}`,
        }),
  );
}
function elProblema(contexto: Contexto, o: ObraFuera): HTMLElement {
  const { partida, pais, mandar } = contexto;
  const g = `${v}.problemas`;
  const { que, hasta } = o.problema!;
  return el(
    'div',
    { class: 'encargos__problema', role: 'group', 'aria-label': nombreProblema(que) },
    el(
      'p',
      {},
      icono('advertencia'),
      el('strong', {}, nombreProblema(que)),
      ' ',
      t(`${g}.${que}.texto`),
      ' ',
      el('em', {}, t(`${g}.hasta`, { fecha: formatearFechaLarga(hasta) })),
    ),
    el(
      'div',
      { class: 'encargos__salidas' },
      ...SALIDAS_OBRA.map((salida) => {
        const p = preverSalida(partida, pais, o, salida)!;
        const b = boton(
          '',
          () => {
            sonar('firmaAcuerdo');
            mandar({ obra: o.id, salida });
          },
          {
            class: 'encargos__salida',
            'data-foco': `salida-${salida}`,
            ...(p.no ? { disabled: '', title: t(`${v}.no.${p.no}`) } : {}),
          },
        );
        b.append(
          icono(ICONO_SALIDA[salida]),
          el('strong', {}, t(`${v}.salidas.${salida}.nombre`)),
          ...loQuePasa(p).map(([texto, tono]) => el('small', { 'data-tono': tono }, texto)),
        );
        return b;
      }),
    ),
  );
}
function loQuePasa(p: PrevisionSalida): [texto: string, tono: string][] {
  const s = `${v}.salidas`;
  const lista: [string, string][] = [];
  const fama = (n: number): string => conSigno(Math.round(100 * n));
  if (p.probabilidad !== undefined) {
    lista.push([t(`${s}.sale`, { n: porCiento(p.probabilidad) }), 'neutro']);
    if (p.siFalla)
      lista.push([
        t(`${s}.siFalla`, { meses: enMeses(p.siFalla.meses), fama: fama(p.siFalla.fama) }),
        'mal',
      ]);
    return lista;
  }
  if (p.paga) lista.push([t(`${s}.paga`, { n: dolares(p.paga) }), 'mal']);
  if (p.empresa) lista.push([t(`${s}.empresaPierde`, { n: conSigno(-p.empresa) }), 'mal']);
  lista.push(
    p.meses
      ? [t(`${s}.retraso`, { meses: enMeses(p.meses), fama: fama(p.fama) }), 'mal']
      : [t(`${s}.aTiempo`), 'bien'],
  );
  return lista;
}

// ── Lo que saben hacer ──

function loQueSaben({ partida, pais, estado }: Contexto): HTMLElement {
  const g = `${v}.saben`;
  const { fama = 0, acabadas = 0 } = encargosDe(estado);
  const lista = TIPOS_ENCARGO.map((tipo) => ({ tipo, nota: loQueSabe(partida, pais, tipo) })).sort(
    (a, b) => b.nota - a.nota,
  );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'saben' },
    titulo(t(`${g}.titulo`)),
    nota(t(`${g}.nota`)),
    cifras(
      cifra(
        t(`${g}.fama`),
        fama ? conSigno(Math.round(100 * fama)) : t(`${g}.sinFama`),
        fama ? tonoDe(fama) : undefined,
        t(`${g}.famaQue`),
      ),
      acabadas ? cifra(t(`${g}.acabadas`), String(acabadas)) : null,
    ),
    el(
      'ul',
      { class: 'encargos__saben' },
      ...lista.map(({ tipo, nota: n }) => {
        const puede = sePuedePresentar(partida, pais, tipo);
        const barra = el('i', {});
        barra.style.setProperty('--n', String(n / 10));
        return el(
          'li',
          { 'data-tipo': tipo, 'data-puede': puede ? '' : undefined },
          icono(ICONO_ENCARGO[tipo]),
          el('span', {}, nombreEncargo(tipo)),
          el('span', { class: 'encargos__barra' }, barra),
          el('strong', {}, String(Math.round(10 * n))),
          puede
            ? null
            : el(
                'small',
                {},
                t(`${g}.${n ? 'poco' : 'nada'}`, {
                  sector: nombreRama(FICHAS_ENCARGO[tipo].rama).toLocaleLowerCase('es'),
                }),
              ),
        );
      }),
    ),
  );
}
