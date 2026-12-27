/**
 * Ejército › Servicios secretos (Fase 60): lo bueno que es el servicio y sus medios, cuántos agentes tiene y dónde están, y lo que
 * se sabe de cada país.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros } from '../compartido/formato';
import { icono, type NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import type { ConImagen } from '../sim/imagen';
import {
  cuantosALaVez,
  preverAgentes,
  preverRed,
  type AccionSecretos,
} from '../sim/decidir-secretos';
import { informeSecreto } from '../sim/informe-secreto';
import {
  agentesFuera,
  agentesLibres,
  contactosEn,
  contactosPara,
  haciaDonde,
  hastaDonde,
  loQueCuestaElServicio,
  MEDIOS,
  QUE_SE_SABE,
  type Medios,
  type QueSeSabe,
  type Secretos,
} from '../sim/secretos';
import { relacionesDe } from '../sim/relaciones';
import config from '../sim/config/secretos.json';
import { escalaDe } from '../sim/embajadas';
import { elPais } from './acciones-diplomacia-vista';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import {
  bandera,
  crearDiplomacia,
  elMirado,
  mirarRelacion,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/acciones-diplomacia.css';
import './estilos/secretos.css';

const s = 'juego.secretos';
export type ContextoSecreto = Contexto & {
  estado: ConImagen & { secretos: Secretos };
  suyo: Secretos;
  ordenar: (accion: AccionSecretos) => void;
};
/** Una pantalla del servicio secreto. */
export const crearSecretos = (
  opciones: OpcionesDiplomacia,
  clase: string,
  partes: (contexto: ContextoSecreto) => HTMLElement[],
): VistaRefrescable =>
  crearDiplomacia(opciones, `secretos secretos--${clase}`, (contexto) => {
    const { estado, repintar } = contexto;
    if (!estado.secretos) return [nota(t('juego.diplomacia.sinDatos'))];
    return partes({
      ...contexto,
      estado: estado as ContextoSecreto['estado'],
      suyo: estado.secretos,
      ordenar: (accion) => {
        opciones.decidir({ tipo: 'secretos', accion });
        repintar();
      },
    });
  });

export const vistaServicio = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearSecretos(opciones, 'servicio', (contexto) => [
    elServicio(contexto),
    losMedios(contexto),
    losAgentes(contexto),
  ]);
export const vistaRedes = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearSecretos(opciones, 'redes', (contexto) => {
    const con = elMirado(contexto, relacionesDe(contexto.partida, contexto.pais));
    return [
      dondeHay(contexto, con),
      elPais(contexto, con),
      losDeAlli(contexto, con),
      elInforme(contexto, con),
    ];
  });

/** Una barra de 0 a 100, con la marca de hasta dónde llegaría. */
export function barraSecreta(n: number, hasta?: number): HTMLElement {
  const b = el(
    'span',
    { class: 'secretos__barra', 'aria-hidden': 'true' },
    el('i', {}),
    hasta === undefined ? null : el('b', {}),
  );
  b.style.setProperty('--n', String(Math.min(1, n / 100)));
  if (hasta !== undefined) b.style.setProperty('--hasta', String(Math.min(1, hasta / 100)));
  return b;
}
const conIcono = (que: NombreIcono, ...hijos: (HTMLElement | string)[]): HTMLElement => {
  const e = el('span', { class: 'secretos__icono' }, ...hijos);
  e.prepend(icono(que));
  return e;
};

// ── El servicio ──

function elServicio({ partida, pais, suyo }: ContextoSecreto): HTMLElement {
  const v = `${s}.servicio`;
  const mes = loQueCuestaElServicio(partida, pais);
  const va = Math.round(haciaDonde(suyo));
  const hoy = Math.round(suyo.nivel);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'servicio' },
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`)),
    cifras(
      cifra(t(`${v}.nivel`), `${hoy} / 100`, hoy >= suyo.base ? 'bien' : 'mal', t(`${v}.nivelQue`)),
      cifra(t(`${v}.agentes`), enteros(suyo.agentes)),
      cifra(t(`${v}.libres`), enteros(agentesLibres(suyo))),
      cifra(
        t(`${v}.mes`),
        mes ? dineroConSigno(mes) : t(`${v}.igual`),
        mes > 0 ? 'mal' : mes < 0 ? 'bien' : undefined,
        t(`${v}.mesQue`),
      ),
    ),
    barraSecreta(suyo.nivel, va),
    va === hoy
      ? null
      : el('p', { class: 'gob__nota' }, t(`${v}.va`, { hoy: String(hoy), va: String(va) })),
  );
}
function losMedios({ estado, suyo, ordenar }: ContextoSecreto): HTMLElement {
  const v = `${s}.medios`;
  const escala = escalaDe(estado);
  const poner = (medios: Medios): void => {
    sonar('seleccionar');
    ordenar({ medios });
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'medios' },
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`, { meses: String(config.medios.tarda) })),
    el(
      'div',
      { class: 'contratos__tipos secretos__medios' },
      ...MEDIOS.map((x) => {
        const b = boton('', () => poner(x), {
          class: 'contratos__tipo',
          'aria-pressed': String(x === suyo.medios),
          'data-foco': `medios-${x}`,
        });
        const mes = config.medios.mes[x]! * escala;
        const puntos = config.medios.puntos[x]!;
        b.append(
          el('strong', {}, t(`${v}.niveles.${x}`)),
          el(
            'em',
            { 'data-tono': mes > 0 ? 'mal' : mes < 0 ? 'bien' : 'neutro' },
            mes ? t(`${s}.alMes`, { dinero: dineroConSigno(mes) }) : t(`${s}.servicio.igual`),
          ),
          el(
            'em',
            { 'data-tono': puntos > 0 ? 'bien' : puntos < 0 ? 'mal' : 'neutro' },
            t(`${v}.puntos`, { n: puntos ? conSigno(puntos) : '0' }),
          ),
        );
        return b;
      }),
    ),
  );
}
function losAgentes(contexto: ContextoSecreto): HTMLElement {
  const { partida, pais, suyo, ordenar } = contexto;
  const v = `${s}.agentes`;
  const muchos = cuantosALaVez(suyo);
  const libres = agentesLibres(suyo);
  const contratar = [...new Set([Math.ceil(muchos / 2), muchos])].map((n) => {
    const p = preverAgentes(partida, pais, n);
    return boton(
      t(`${v}.formar`, { n: String(n), coste: dolares(p.coste) }),
      () => {
        sonar('seleccionar');
        ordenar({ agentes: n });
      },
      {
        class: 'boton',
        'data-foco': `formar-${n}`,
        ...(p.no ? { disabled: '', title: t(`${v}.no.${p.no}`) } : {}),
      },
    );
  });
  const quitar = Math.min(libres, muchos);
  const q = preverAgentes(partida, pais, -Math.max(1, quitar));
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'agentes' },
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`, { meses: String(config.plaza.meses) })),
    el(
      'ul',
      { class: 'secretos__reparto' },
      filaDeReparto(t(`${v}.casa`), suyo.casa, suyo.agentes, {
        icono: 'interior',
        cambia: (n) => ordenar({ casa: n }),
        maximo: suyo.casa + libres,
        foco: 'casa',
      }),
      filaDeReparto(t(`${v}.fuera`), agentesFuera(suyo), suyo.agentes, { icono: 'mundo' }),
      filaDeReparto(t(`${v}.libres`), libres, suyo.agentes, { icono: 'poblacion' }),
    ),
    suyo.nuevos
      ? nota(
          t(`${v}.llegan`, {
            n: String(suyo.nuevos.cuantos),
            fecha: formatearFechaLarga(suyo.nuevos.llegan),
          }),
        )
      : null,
    el(
      'div',
      { class: 'gob__acciones' },
      ...contratar,
      boton(
        t(`${v}.despedir`, { n: String(Math.max(1, quitar)) }),
        () =>
          void pedirConfirmacion({
            titulo: t(`${v}.despedir`, { n: String(quitar) }),
            texto: t(`${v}.despedirTexto`, {
              ahorra: dolares(-q.mes),
              puntos: conSigno(q.puntos),
            }),
            aceptar: t(`${v}.despedirSi`),
            cancelar: t(`${s}.cancelar`),
            peligro: true,
          }).then((si) => si && ordenar({ agentes: -quitar })),
        {
          class: 'boton boton--peligro',
          'data-foco': 'despedir',
          ...(quitar < 1 ? { disabled: '', title: t(`${v}.no.ocupados`) } : {}),
        },
      ),
    ),
  );
}
interface OpcionesReparto {
  icono: NombreIcono;
  cambia?: (n: number) => void;
  maximo?: number;
  foco?: string;
}
/** Cuántos agentes hay en un sitio, con su barra; y los botones de quitar y poner, si se pueden mover. */
function filaDeReparto(
  nombre: string,
  n: number,
  total: number,
  { icono: que, cambia, maximo = 0, foco = '' }: OpcionesReparto,
): HTMLElement {
  return el(
    'li',
    {},
    conIcono(que, el('span', {}, nombre)),
    barraSecreta((100 * n) / Math.max(1, total)),
    cambia ? contador(n, maximo, cambia, foco) : el('strong', {}, enteros(n)),
  );
}
export function contador(
  n: number,
  maximo: number,
  cambia: (n: number) => void,
  foco: string,
): HTMLElement {
  const paso = (cuanto: number): HTMLElement => {
    const nuevo = Math.max(0, Math.min(maximo, n + cuanto));
    return boton(
      cuanto > 0 ? `+${cuanto}` : `−${-cuanto}`,
      () => {
        sonar('seleccionar');
        cambia(nuevo);
      },
      {
        class: 'boton boton--pequeno',
        'data-foco': `${foco}${cuanto > 0 ? '+' : ''}${cuanto}`,
        'aria-label': t(`${s}.${cuanto > 0 ? 'mas' : 'menos'}`, { n: String(Math.abs(cuanto)) }),
        ...(nuevo === n ? { disabled: '' } : {}),
      },
    );
  };
  return el(
    'span',
    { class: 'secretos__contador' },
    paso(-5),
    paso(-1),
    el('strong', {}, enteros(n)),
    paso(1),
    paso(5),
  );
}

// ── En otros países ──

function dondeHay(contexto: ContextoSecreto, mirado: string): HTMLElement {
  const { partida, suyo, repintar } = contexto;
  const v = `${s}.redes`;
  const redes = Object.entries(suyo.redes).sort((a, b) => b[1].contactos - a[1].contactos);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'donde' },
    titulo(t(`${v}.titulo`), redes.length),
    nota(t(`${v}.nota`)),
    redes.length
      ? el(
          'div',
          { class: 'secretos__redes' },
          ...redes.map(([id, red]) => {
            const b = boton(
              '',
              () => {
                sonar('pestana');
                mirarRelacion(partida, id);
                repintar();
              },
              {
                class: 'secretos__red',
                'aria-pressed': String(id === mirado),
                'data-foco': `red-${id}`,
                title: t(`${v}.cuantos`, {
                  n: String(red.agentes),
                  contactos: enteros(red.contactos),
                }),
              },
            );
            b.append(
              bandera(id),
              el('span', {}, nombrePais(id)),
              barraSecreta(red.contactos),
              el('strong', {}, porCiento(red.contactos / 100)),
            );
            return b;
          }),
        )
      : nota(t(`${v}.ninguno`)),
  );
}
function losDeAlli(contexto: ContextoSecreto, en: string): HTMLElement {
  const { partida, pais, suyo, ordenar } = contexto;
  const v = `${s}.red`;
  const n = suyo.redes[en]?.agentes ?? 0;
  const p = preverRed(partida, pais, en, Math.max(1, n));
  const nunca = p.no === 'suya' || p.no === 'territorio';
  const maximo = Math.min(config.red.maximo, n + agentesLibres(suyo));
  const cambia = (agentes: number): void => ordenar({ red: { en, agentes } });
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'agentesAlli' },
    titulo(t(`${v}.titulo`)),
    ...(nunca
      ? [nota(t(`${v}.no.${p.no}`))]
      : [
          el(
            'div',
            { class: 'secretos__mandar' },
            contador(n, maximo, cambia, 'agentes'),
            el('span', {}, t(`${v}.libres`, { n: String(agentesLibres(suyo)) })),
          ),
          cifras(
            cifra(t(`${v}.contactos`), porCiento(contactosEn(partida, pais, en) / 100)),
            cifra(t(`${v}.hasta`), porCiento(n ? p.hasta / 100 : 0), undefined, t(`${v}.hastaQue`)),
            cifra(
              t(`${v}.riesgo`),
              porCiento(n ? p.riesgo : 0),
              n && p.riesgo >= 0.2 ? 'mal' : undefined,
              t(`${v}.riesgoQue`),
            ),
          ),
          n
            ? barraSecreta(contactosEn(partida, pais, en), p.hasta)
            : nota(
                t(`${v}.sin`, {
                  cinco: porCiento(hastaDonde(partida, pais, en, 5) / 100),
                }),
              ),
        ]),
  );
}
const ICONO_DE: Record<QueSeSabe, NombreIcono> = {
  dinero: 'presupuesto',
  gobierno: 'gobierno',
  negocia: 'mesa-redonda',
  planes: 'tension',
  tecnologia: 'investigacion',
};
function elInforme({ partida, pais }: ContextoSecreto, en: string): HTMLElement {
  const v = `${s}.informe`;
  const contactos = contactosEn(partida, pais, en);
  const x = informeSecreto(partida, pais, en);
  const datos: Partial<Record<QueSeSabe, [string, string, ('bien' | 'mal')?][]>> = {
    ...(x.dinero
      ? {
          dinero: [
            ['caja', dolares(x.dinero.caja)],
            ['saldo', dineroConSigno(x.dinero.saldo), x.dinero.saldo < 0 ? 'mal' : 'bien'],
            ['deuda', porCiento(x.dinero.deuda)],
          ],
        }
      : {}),
    ...(x.gobierno
      ? {
          gobierno: [
            ['popularidad', porCiento(x.gobierno.popularidad / 100)],
            ['protestas', porCiento(x.gobierno.protestas)],
          ],
        }
      : {}),
    ...(x.negocia
      ? {
          negocia: [
            ['contrato', conSigno(Math.round(x.negocia.contrato)), 'bien'],
            ['pacto', conSigno(Math.round(x.negocia.pacto)), 'bien'],
            ['tratado', cambioPorCiento(x.negocia.tratado), 'bien'],
          ],
        }
      : {}),
    ...(x.planes
      ? {
          planes: [
            ['presion', porCiento(x.planes.presion), x.planes.presion >= 0.2 ? 'mal' : undefined],
          ],
        }
      : {}),
    ...(x.tecnologia ? { tecnologia: [['vale', dolares(x.tecnologia.vale), 'bien']] } : {}),
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'informe' },
    titulo(t(`${v}.titulo`, { pais: nombrePais(en) })),
    nota(t(`${v}.nota`)),
    el(
      'ul',
      { class: 'secretos__informe' },
      ...QUE_SE_SABE.map((que) => {
        const suyos = datos[que];
        const falta = contactosPara(que);
        return el(
          'li',
          { 'data-sabe': String(!!suyos), 'data-que': que },
          conIcono(ICONO_DE[que], el('strong', {}, t(`${v}.que.${que}`))),
          suyos
            ? el(
                'dl',
                { class: 'secretos__datos' },
                ...suyos.flatMap(([id, valor, tono]) => [
                  el('dt', {}, t(`${v}.${que}.${id}`)),
                  el('dd', tono ? { 'data-tono': tono } : {}, valor),
                ]),
              )
            : el(
                'span',
                { class: 'secretos__falta' },
                barraSecreta((100 * contactos) / falta),
                t(`${v}.falta`, { hay: enteros(contactos), falta: String(falta) }),
              ),
          suyos ? el('small', {}, t(`${v}.${que}.sirve`)) : null,
        );
      }),
    ),
  );
}
