/**
 * Mundo › Diplomacia › Conflictos (Fase 59): los Estados que no todos reconocen, los países enfrentados entre los que se puede
 * mediar y la tensión que hay en el mundo.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/tension.json';
import {
  conflictosDelMundo,
  preverMedia,
  preverPideReconocer,
  preverReconoce,
} from '../sim/decidir-tension';
import { pesoEnElMundo } from '../sim/imagen';
import type { Partida } from '../sim/partida';
import { duenoDe, esEstado, reconoce, type Estado } from '../sim/tension';
import { deQuienDepende } from '../sim/tratados';
import { MODOS_MEDIAR, type ModoMediar } from '../sim/viajes';
import { em, filaDeOpciones, opcion } from './acciones-diplomacia-vista';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import {
  bandera,
  crearDiplomacia,
  entero,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import {
  boton,
  cifra,
  cifras,
  desplegable,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/acciones-diplomacia.css';

const c = 'juego.diplomacia.conflictos';
const ESTADOS = Object.keys(config.estados) as Estado[];
let visto: { partida: string; estado?: Estado; par?: string; modo: ModoMediar; pide?: string } = {
  ...{ partida: '', modo: 'hablar' },
};
/** Deja a la vista un Estado en disputa (desde una noticia). */
export function mirarEstado(partida: Partida, estado: string): void {
  if (esEstado(estado)) visto = { partida: partida.id, modo: 'hablar', estado };
}

export const vistaConflictos = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--conflictos', (contexto) => {
    if (visto.partida !== contexto.partida.id)
      visto = { partida: contexto.partida.id, modo: 'hablar' };
    return [
      ...pedirReconocimiento(contexto),
      ...enMarcha(contexto),
      mediar(contexto),
      losEstados(contexto),
      laTension(contexto),
    ];
  });

/** Un país con su bandera y lo que cambia. */
const conPuntos = (pais: string, puntos: number): HTMLElement =>
  el(
    'li',
    { 'data-pais': pais },
    bandera(pais),
    el('span', {}, nombrePais(pais)),
    em(entero(puntos), puntos < 0 ? 'mal' : 'bien'),
  );

// ── Estados en disputa ──

function losEstados(contexto: Contexto): HTMLElement {
  const { partida, pais, hacer, repintar } = contexto;
  const e = `${c}.estados`;
  const lista = ESTADOS.filter((x) => x !== pais);
  const cual = visto.estado && lista.includes(visto.estado) ? visto.estado : lista[0]!;
  const si = !reconoce(partida, pais, cual);
  const p = preverReconoce(partida, pais, cual, si);
  const datos = { estado: nombrePais(cual), dueno: nombrePais(p.dueno) };
  const accion = si ? 'reconocer' : 'dejar';
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'estados' },
    titulo(t(`${e}.titulo`)),
    nota(t(`${e}.nota`)),
    el(
      'div',
      { class: 'contratos__tipos acciones-dip__pactos' },
      ...lista.map((x) => {
        const suyo = duenoDe(x) === pais;
        const ya = reconoce(partida, pais, x);
        return opcion(
          nombrePais(x),
          x === cual,
          () => {
            visto.estado = x;
            repintar();
          },
          `estado-${x}`,
          suyo ? em(t(`${e}.suyo`)) : em(t(`${e}.${ya ? 'si' : 'no'}`), ya ? 'bien' : undefined),
        );
      }),
    ),
    nota(t(`${e}.cuantos`, { ...datos, n: String(p.cuantos), parte: porCiento(p.parte) })),
    ...(p.no === 'suyo'
      ? []
      : [
          el(
            'ul',
            { class: 'acciones-dip__cambia' },
            ...p.con.map((x) => conPuntos(x.pais, x.puntos)),
          ),
          cifras(
            cifra(t(`${c}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)),
            cifra(t(`${c}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
          ),
          p.responde ? nota(t(`${e}.responde.${p.responde}`, datos)) : null,
          el(
            'div',
            { class: 'gob__acciones diplomacia__acciones' },
            boton(
              t(`${e}.${accion}.boton`, datos),
              () => {
                void pedirConfirmacion({
                  titulo: t(`${e}.${accion}.titulo`, datos),
                  texto: t(`${e}.${accion}.texto`, datos),
                  aceptar: t(`${e}.${accion}.aceptar`),
                  cancelar: t('juego.diplomacia.cancelar'),
                  peligro: true,
                }).then((va) => {
                  if (!va) return;
                  sonar(si ? 'banderaSube' : 'accionRetirada');
                  hacer({ reconoce: { estado: cual, si } });
                });
              },
              {
                class: 'boton boton--principal',
                'data-foco': 'reconocer',
                ...(p.no ? { disabled: '' } : {}),
              },
            ),
            p.no === 'pronto'
              ? el(
                  'small',
                  { class: 'diplomacia__prevision' },
                  t(`${c}.pronto`, { fecha: formatearFechaLarga(p.desde!) }),
                )
              : null,
          ),
        ]),
  );
}
/** El país del jugador es un Estado en disputa: pide a otros que lo reconozcan. */
function pedirReconocimiento({ partida, pais, hacer, repintar }: Contexto): HTMLElement[] {
  if (!esEstado(pais)) return [];
  const e = `${c}.pide`;
  const faltan = Object.keys(partida.paises)
    .filter((x) => {
      const { no } = preverPideReconocer(partida, pais, x);
      return deQuienDepende(x) === x && no !== 'suyo' && no !== 'ya';
    })
    .sort(
      (x, y) =>
        preverPideReconocer(partida, pais, y).acepta -
          preverPideReconocer(partida, pais, x).acepta ||
        pesoEnElMundo(partida, y) - pesoEnElMundo(partida, x),
    );
  const con = visto.pide && faltan.includes(visto.pide) ? visto.pide : faltan[0];
  const { cuantos, parte } = preverReconoce(partida, pais, pais, true);
  const p = con ? preverPideReconocer(partida, pais, con) : null;
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'pide' },
      titulo(t(`${e}.titulo`)),
      nota(t(`${e}.nota`, { n: String(cuantos), parte: porCiento(parte) })),
      ...(p && con
        ? [
            desplegable(
              t(`${e}.a`),
              'pide-pais',
              faltan.map((x): [string, string] => [x, nombrePais(x)]),
              con,
              (x) => {
                visto.pide = x;
                repintar();
              },
            ),
            cifras(
              cifra(t(`${c}.acepta`), porCiento(p.acepta), p.acepta >= 0.5 ? 'bien' : 'mal'),
              cifra(t(`${c}.relacion`), entero(p.puntos), 'bien'),
              cifra(t(`${c}.imagen`), conSigno(p.imagen), 'bien'),
            ),
            el(
              'div',
              { class: 'gob__acciones diplomacia__acciones' },
              boton(
                t(`${e}.pedir`),
                () => {
                  sonar('reunionPeticion');
                  hacer({ pideReconocer: con });
                },
                {
                  class: 'boton boton--principal',
                  'data-foco': 'pide-reconocer',
                  ...(p.no ? { disabled: '' } : {}),
                },
              ),
              p.no === 'pronto'
                ? el(
                    'small',
                    { class: 'diplomacia__prevision' },
                    p.desde
                      ? t(`${c}.pronto`, { fecha: formatearFechaLarga(p.desde) })
                      : t(`${e}.mes`, { n: String(config.reconoce.pide.mes) }),
                  )
                : null,
            ),
          ]
        : []),
    ),
  ];
}

// ── Mediar ──

const losDos = ([a, b]: readonly [string, string]): string =>
  t(`${c}.entre`, { a: nombrePais(a), b: nombrePais(b) });
function enMarcha({ partida, pais }: Contexto): HTMLElement[] {
  const lista = partida.paises[pais]!.diplomacia?.mediaciones ?? [];
  return lista.map((x) =>
    el(
      'section',
      { class: 'banco__panel acciones-dip__invita', 'data-parte': 'en-marcha' },
      el(
        'div',
        { class: 'diplomacia__cabeza' },
        bandera(x.entre[0]),
        bandera(x.entre[1]),
        el(
          'div',
          {},
          el('strong', {}, losDos(x.entre)),
          el('small', {}, t(`${c}.media.enMarcha`, { fecha: formatearFechaLarga(x.hasta) })),
        ),
      ),
    ),
  );
}
function mediar(contexto: Contexto): HTMLElement {
  const { partida, pais, hacer, repintar } = contexto;
  const e = `${c}.media`;
  const lista = conflictosDelMundo(partida, pais);
  const cual = lista.find((x) => x.entre.join(' ') === visto.par) ?? lista[0];
  const cabeza = [titulo(t(`${e}.titulo`)), nota(t(`${e}.nota`))];
  if (!cual)
    return el(
      'section',
      { class: 'banco__panel', 'data-parte': 'mediar' },
      ...cabeza,
      nota(t(`${e}.ninguno`)),
    );
  const p = preverMedia(partida, pais, cual.entre, visto.modo);
  const nunca = p.no === 'sinRelaciones' || p.no === 'noQuiere' || p.no === 'nadie';
  const porQueNo = p.no
    ? t(`${e}.no.${p.no}`, {
        ...{ pais: p.quien ? nombrePais(p.quien) : '', n: entero(p.pide) },
        fecha: p.desde ? formatearFechaLarga(p.desde) : '',
      })
    : '';
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'mediar' },
    ...cabeza,
    el(
      'div',
      { class: 'contratos__tipos acciones-dip__pactos' },
      ...lista.map((x) => {
        const q = preverMedia(partida, pais, x.entre, visto.modo);
        const no = q.no === 'sinRelaciones' || q.no === 'noQuiere';
        return opcion(
          losDos(x.entre),
          x === cual,
          () => {
            visto.par = x.entre.join(' ');
            repintar();
          },
          `conflicto-${x.entre.join('-')}`,
          no
            ? em(t(`${e}.no.${q.no}Corto`))
            : em(
                t(`${e}.acuerdoCorto`, { n: porCiento(q.suerte) }),
                q.suerte >= 0.4 ? 'bien' : 'mal',
              ),
        );
      }),
    ),
    nota(
      t(`${e}.porque`, {
        motivo: t(`juego.diplomacia.porque.${cual.motivo}`),
        n: entero(cual.relacion),
      }),
    ),
    ...(nunca
      ? [el('p', { class: 'gob__nota', 'data-no': p.no ?? undefined }, porQueNo)]
      : [
          filaDeOpciones(
            t(`${e}.modo`),
            MODOS_MEDIAR,
            visto.modo,
            (x) =>
              t(`${e}.modos.${x}`, {
                dinero: dolares(preverMedia(partida, pais, cual.entre, x).coste),
              }),
            (x) => {
              visto.modo = x;
              repintar();
            },
            'modo',
          ),
          cifras(
            cifra(t(`${e}.acuerdo`), porCiento(p.suerte), p.suerte >= 0.4 ? 'bien' : 'mal'),
            cifra(t(`${e}.calma`), porCiento(p.calma)),
            cifra(t(`${e}.nada`), porCiento(Math.max(0, 1 - p.suerte - p.calma)), 'mal'),
            cifra(t(`${e}.meses`), t(`${e}.deMeses`, { n: String(p.meses) })),
          ),
          nota(
            t(`${e}.gana`, {
              ...{
                puntos: entero(2 * config.media.bien[0]!),
                imagen: conSigno(config.media.bien[3]!),
              },
              ...{
                menos: conSigno(config.media.mal[3]!),
                popularidad: conSigno(config.media.bien[4]!),
              },
            }),
          ),
          el(
            'div',
            { class: 'gob__acciones diplomacia__acciones' },
            boton(
              t(`${e}.empezar`),
              () => {
                sonar('agendaPuesta');
                hacer({ media: { entre: cual.entre, modo: visto.modo } });
              },
              {
                class: 'boton boton--principal',
                'data-foco': 'mediar',
                ...(p.no ? { disabled: '' } : {}),
              },
            ),
            p.no
              ? el('small', { class: 'diplomacia__prevision', 'data-no': p.no }, porQueNo)
              : null,
          ),
        ]),
  );
}

// ── La tensión que hay ──

function laTension({ partida }: Contexto): HTMLElement {
  const e = `${c}.tension`;
  const lista = Object.entries(partida.tension ?? {})
    .map(([clave, x]) => ({ ...x, entre: clave.split('>') as [string, string] }))
    .sort(
      (x, y) =>
        y.nivel - x.nivel ||
        pesoEnElMundo(partida, y.entre[0]) - pesoEnElMundo(partida, x.entre[0]),
    )
    .slice(0, 12);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'en-el-mundo' },
    titulo(t(`${e}.titulo`), lista.length),
    lista.length
      ? el(
          'ul',
          { class: 'contratos__lista' },
          ...lista.map(({ entre: [de, a], nivel, desde }) =>
            el(
              'li',
              {},
              el(
                'div',
                { class: 'diplomacia__cabeza' },
                bandera(de),
                el(
                  'div',
                  {},
                  el('strong', {}, t(`${c}.contra`, { de: nombrePais(de), a: nombrePais(a) })),
                  el(
                    'small',
                    {},
                    `${t(`${e}.pasos.${nivel}`)} · ${t(`${e}.desde`, { fecha: formatearFechaLarga(desde) })}`,
                  ),
                ),
              ),
            ),
          ),
        )
      : nota(t(`${e}.nada`)),
  );
}
