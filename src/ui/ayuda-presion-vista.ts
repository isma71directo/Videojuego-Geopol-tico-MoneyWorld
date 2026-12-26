/**
 * Mundo › Diplomacia › Ayuda y presión (Fase 59): lo que se puede hacer por un país (dinero, alimentos, perdonar su deuda) o
 * contra él (llamar al embajador, expulsar diplomáticos, romper relaciones), con lo que cambia antes de decidir.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  CLASES_AYUDA,
  NIVELES_AYUDA,
  preverAyudaPais,
  preverPedirAyuda,
  preverPerdon,
  preverTension,
  preverVuelve,
  type ClaseAyuda,
  type NivelAyuda,
} from '../sim/decidir-tension';
import { relacionesDe } from '../sim/relaciones';
import { NIVELES_TENSION, tensionDe, type NivelTension } from '../sim/tension';
import { elPais, em, filaDeOpciones } from './acciones-diplomacia-vista';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import {
  crearDiplomacia,
  elMirado,
  entero,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/acciones-diplomacia.css';

const c = 'juego.diplomacia.presion';
const plan: { que: ClaseAyuda; nivel: NivelAyuda } = { que: 'dinero', nivel: 1 };

export const vistaPresion = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--presion', (contexto) => {
    const con = elMirado(contexto, relacionesDe(contexto.partida, contexto.pais));
    return [
      elPais(contexto, con),
      ...volverATener(contexto, con),
      ...laAyuda(contexto, con),
      ...pedirAyuda(contexto, con),
      ...laDeuda(contexto, con),
      ...laPresion(contexto, con),
    ];
  });

/** Un botón con lo que falta para poder pulsarlo. */
function accion(
  texto: string,
  foco: string,
  no: string | null,
  porQueNo: string,
  alPulsar: () => void,
  clase = 'boton--principal',
): HTMLElement {
  return el(
    'div',
    { class: 'gob__acciones diplomacia__acciones' },
    boton(texto, alPulsar, {
      class: `boton ${clase}`,
      'data-foco': foco,
      ...(no ? { disabled: '' } : {}),
    }),
    no ? el('small', { class: 'diplomacia__prevision', 'data-no': no }, porQueNo) : null,
  );
}
const cuando = (desde: string | undefined): string => (desde ? formatearFechaLarga(desde) : '');

// ── Ayudar ──

function laAyuda({ partida, pais, hacer, repintar }: Contexto, con: string): HTMLElement[] {
  const a = `${c}.ayuda`;
  const p = preverAyudaPais(partida, pais, { a: con, ...plan });
  // (Se dice arriba, donde se propone volver a tenerlas.)
  if (p.no === 'sinRelaciones') return [];
  const quien = nombrePais(con);
  const nunca = p.no === 'suya' || p.no === 'territorio' || p.no === 'rico';
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'ayuda' },
      titulo(t(`${a}.titulo`)),
      ...(nunca
        ? [nota(t(`${c}.no.${p.no}`, { pais: quien }))]
        : [
            nota(t(`${a}.nota`)),
            filaDeOpciones(
              t(`${a}.que`),
              CLASES_AYUDA,
              plan.que,
              (x) => t(`${a}.clases.${x}`),
              (x) => {
                plan.que = x;
                repintar();
              },
              'ayuda',
            ),
            filaDeOpciones(
              t(`${a}.cuanto`),
              NIVELES_AYUDA.map((n) => `${n}` as const),
              `${plan.nivel}` as const,
              (x) =>
                dolares(
                  preverAyudaPais(partida, pais, {
                    ...{ a: con, que: plan.que },
                    nivel: Number(x) as NivelAyuda,
                  }).coste,
                ),
              (x) => {
                plan.nivel = Number(x) as NivelAyuda;
                repintar();
              },
              'cuanto',
            ),
            cifras(
              cifra(t(`${c}.relacion`), entero(p.puntos), tonoDe(p.puntos)),
              cifra(t(`${c}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)),
              cifra(t(`${c}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
              p.pierde ? cifra(t(`${a}.pierde`), porCiento(p.pierde), 'mal') : null,
            ),
            p.pierde ? nota(t(`${a}.pierdeTexto`, { pais: quien })) : nota(t(`${a}.${plan.que}`)),
            accion(
              t(`${a}.mandar`),
              'mandar-ayuda',
              p.no,
              p.no ? t(`${c}.no.${p.no}`, { pais: quien, fecha: cuando(p.desde) }) : '',
              () => {
                sonar('ayudaEnviada');
                hacer({ ayuda: { a: con, ...plan } });
              },
            ),
          ]),
    ),
  ];
}
function pedirAyuda({ partida, pais, hacer }: Contexto, con: string): HTMLElement[] {
  const p = preverPedirAyuda(partida, pais, con);
  // (Solo la piden los países con poco dinero, y a los que tienen más.)
  if (p.no && p.no !== 'pronto') return [];
  const a = `${c}.pide`;
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'pide' },
      titulo(t(`${a}.titulo`)),
      nota(t(`${a}.nota`)),
      cifras(
        cifra(t(`${c}.acepta`), porCiento(p.acepta), p.acepta >= 0.5 ? 'bien' : 'mal'),
        cifra(t(`${a}.da`), dolares(p.da), 'bien'),
        cifra(t(`${c}.relacion`), entero(p.puntos), 'mal'),
        cifra(t(`${c}.imagen`), conSigno(p.imagen), 'mal'),
      ),
      accion(
        t(`${a}.pedir`),
        'pedir-ayuda',
        p.no,
        t(`${c}.no.pronto`, { fecha: cuando(p.desde) }),
        () => {
          sonar('reunionPeticion');
          hacer({ pideAyuda: con });
        },
        '',
      ),
    ),
  ];
}
function laDeuda({ partida, pais, hacer }: Contexto, con: string): HTMLElement[] {
  const p = preverPerdon(partida, pais, con);
  if (p.no) return [];
  const a = `${c}.deuda`;
  const datos = { pais: nombrePais(con), dinero: dolares(p.valor) };
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'deuda' },
      titulo(t(`${a}.titulo`)),
      nota(t(`${a}.nota`, datos)),
      cifras(
        cifra(t(`${c}.relacion`), entero(p.puntos), tonoDe(p.puntos)),
        cifra(t(`${c}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)),
        cifra(t(`${c}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
      ),
      accion(t(`${a}.perdonar`), 'perdonar', null, '', () => {
        void pedirConfirmacion({
          titulo: t(`${a}.confirmar.titulo`, datos),
          texto: t(`${a}.confirmar.texto`, datos),
          aceptar: t(`${a}.perdonar`),
          cancelar: t('juego.diplomacia.cancelar'),
          peligro: true,
        }).then((si) => {
          if (!si) return;
          sonar('ayudaEnviada');
          hacer({ perdona: con });
        });
      }),
    ),
  ];
}

// ── Presionar ──

function laPresion({ partida, pais, hacer }: Contexto, con: string): HTMLElement[] {
  const a = `${c}.tension`;
  const quien = nombrePais(con);
  const previsiones = NIVELES_TENSION.map((nivel) => ({
    nivel,
    p: preverTension(partida, pais, con, nivel),
  }));
  const { hoy, motivo, no } = previsiones[3]!.p;
  const suya = tensionDe(partida, con, pais);
  const imposible = no === 'suya' || no === 'territorio' || no === 'noReconocido';
  const cambiar = (nivel: NivelTension): void => {
    const { p } = previsiones[nivel]!;
    void pedirConfirmacion({
      titulo: t(`${a}.confirmar.${nivel}.titulo`, { pais: quien }),
      texto: t(`${a}.confirmar.${nivel}.texto`, { pais: quien, n: porCiento(p.responde) }),
      aceptar: t(`${a}.confirmar.${nivel}.aceptar`),
      cancelar: t('juego.diplomacia.cancelar'),
      peligro: nivel > p.hoy,
    }).then((si) => {
      if (!si) return;
      sonar(nivel > p.hoy ? 'negociacionRuptura' : 'accionRetirada');
      hacer({ presiona: { a: con, nivel } });
    });
  };
  const espera = previsiones.find(({ p }) => p.no === 'pronto')?.p.desde;
  if (no === 'sinRelaciones' && !suya) return [];
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'tension' },
      titulo(t(`${a}.titulo`)),
      suya
        ? el(
            'p',
            { class: 'gob__nota', 'data-tono': 'mal', 'data-suya': String(suya.nivel) },
            t(`${a}.suya.${suya.nivel}`, { pais: quien, fecha: formatearFechaLarga(suya.desde) }),
          )
        : null,
      ...(no === 'sinRelaciones'
        ? []
        : imposible
          ? [nota(t(`${c}.no.${no}`, { pais: quien }))]
          : [
              nota(t(`${a}.${motivo ? `motivo.${motivo}` : 'sinMotivo'}`, { pais: quien })),
              el(
                'div',
                { class: 'contratos__tipos acciones-dip__presion' },
                el(
                  'div',
                  { class: 'contratos__cabecera' },
                  ...(['paso', 'responde', 'relacion', 'ventas', 'imagen'] as const).map((k) =>
                    el('span', {}, t(`${a}.${k}`)),
                  ),
                ),
                ...previsiones.map(({ nivel, p }) => {
                  const es = nivel === hoy;
                  const b = boton('', () => cambiar(nivel), {
                    class: 'contratos__tipo',
                    'aria-pressed': String(es),
                    'data-foco': `presion-${nivel}`,
                    ...(p.no ? { disabled: '' } : {}),
                  });
                  const valor = (texto: string, n: number): HTMLElement =>
                    es || !n ? em('—') : em(texto, tonoDe(n));
                  b.append(
                    el(
                      'strong',
                      {},
                      t(`${a}.pasos.${nivel}`),
                      es ? el('small', {}, t(`${a}.hoy`)) : null,
                    ),
                    valor(porCiento(p.responde), -p.responde),
                    valor(entero(p.puntos), p.puntos),
                    valor(cambioPorCiento(p.vende), p.vende),
                    valor(conSigno(p.imagen), p.imagen),
                  );
                  return b;
                }),
              ),
              motivo
                ? nota(t(`${a}.cede`, { n: porCiento(1 - (1 - previsiones[2]!.p.cede) ** 12) }))
                : null,
              espera ? nota(t(`${a}.espera`, { fecha: formatearFechaLarga(espera) })) : null,
            ]),
    ),
  ];
}
function volverATener({ partida, pais, hacer }: Contexto, con: string): HTMLElement[] {
  const p = preverVuelve(partida, pais, con);
  if (p.no && p.no !== 'pronto' && p.no !== 'taiwan') return [];
  const a = `${c}.vuelve`;
  const quien = nombrePais(con);
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'vuelve' },
      titulo(t(`${a}.titulo`)),
      nota(t(`${a}.${p.no === 'taiwan' ? 'taiwan' : 'nota'}`, { pais: quien })),
      ...(p.no === 'taiwan'
        ? []
        : [
            cifras(
              cifra(t(`${c}.acepta`), porCiento(p.acepta), p.acepta >= 0.5 ? 'bien' : 'mal'),
              cifra(t(`${c}.relacion`), entero(p.puntos), tonoDe(p.puntos)),
              cifra(t(`${c}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)),
            ),
            accion(
              t(`${a}.proponer`),
              'restablecer',
              p.no,
              t(`${c}.no.pronto`, { fecha: cuando(p.desde) }),
              () => {
                sonar('negociacionAcuerdo');
                hacer({ restablece: con });
              },
            ),
          ]),
    ),
  ];
}
