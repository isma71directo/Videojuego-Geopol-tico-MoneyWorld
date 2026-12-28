/**
 * Mundo › Diplomacia › Pactos (Fase 59): no agresión, defensa, tecnología, energía y extradición. Antes de proponer uno se ve lo
 * que da, lo que obliga, lo que cuesta y la probabilidad de que el otro acepte; debajo, los que se negocian y los que hay.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/pactos-paises.json';
import { preverPacto, type PrevisionPacto } from '../sim/decidir-pactos';
import {
  aprendeDe,
  elOtro,
  loQueRecupera,
  pactosDe,
  TIPOS_PACTO,
  type OfertaPacto,
  type TipoPacto,
} from '../sim/pactos-paises';
import { relacionesDe } from '../sim/relaciones';
import { elPais, em, filaDeOpciones, laInvitacion, opcion } from './acciones-diplomacia-vista';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import {
  bandera,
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
import { listaDePaises } from './nombres-diplomacia';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/acciones-diplomacia.css';

const c = 'juego.diplomacia.pactos';
const OFERTAS = ['0', '1', '2'] as const;
let plan: { tipo: TipoPacto; ofrece: OfertaPacto } = { tipo: 'tecnologia', ofrece: 0 };

export const vistaPactos = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--pactos', (contexto) => {
    const { partida, pais } = contexto;
    const con = elMirado(contexto, relacionesDe(partida, pais));
    return [
      ...loQuePiden(contexto, con),
      elPais(contexto, con),
      proponer(contexto, con),
      ...losTratos(contexto, con),
      losQueHay(contexto, con),
    ];
  });
/** Los de todos los países: lo que piden, lo que se negocia y lo que hay en vigor. */
export const vistaPactosEnVigor = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'diplomacia--pactos', (contexto) => [
    ...loQuePiden(contexto),
    ...losTratos(contexto),
    losQueHay(contexto),
    ...(opciones.verAlianza
      ? [
          el(
            'div',
            { class: 'gob__acciones' },
            boton(t('juego.organizaciones.enElMapa.quien'), () => opciones.verAlianza!('defensa'), {
              'data-foco': 'defensa-mapa',
            }),
          ),
        ]
      : []),
  ]);
function loQuePiden(contexto: Contexto, con?: string): HTMLElement[] {
  const pide = contexto.partida.paises[contexto.pais]!.diplomacia?.invitacion;
  const suya = pide && pide.clase !== 'visita' && pide.clase !== 'cumbre';
  return suya && (!con || pide.de === con) ? laInvitacion(contexto) : [];
}

/** Lo que da un pacto, en pocas palabras y con su cifra. */
function loQueDa(
  { partida, pais }: Contexto,
  con: string,
  tipo: TipoPacto,
  p: PrevisionPacto,
): string[] {
  const { economia } = partida.paises[pais]!;
  const alAno = (parte: number): string => dolares(parte * economia!.pib * economia!.nivelPrecios);
  const d = `${c}.da`;
  const quien = nombrePais(con);
  switch (tipo) {
    case 'noAgresion':
      return [t(`${d}.noAgresion`)];
    case 'defensa':
      return [t(`${d}.defensa`, { pais: quien })];
    case 'tecnologia':
      return p.aprende
        ? [t(`${d}.tecnologia`, { dinero: alAno(p.aprende), pais: quien })]
        : [t(`${d}.tope`)];
    case 'energia':
      return [
        ...(p.ahorra ? [t(`${d}.ahorra`, { dinero: alAno(p.ahorra), pais: quien })] : []),
        ...(p.vende ? [t(`${d}.vende`, { n: cambioPorCiento(p.vende), pais: quien })] : []),
      ];
    case 'extradicion':
      return [t(`${d}.extradicion`, { dinero: dolares(p.recupera) })];
  }
}
function loQueObliga(con: string, tipo: TipoPacto, p: PrevisionPacto): string[] {
  const o = `${c}.obliga`;
  return [
    t(`${o}.${tipo}`, { pais: nombrePais(con) }),
    ...(p.molesta.length
      ? [t(`${o}.molesta`, { lista: listaDePaises(p.molesta.slice(0, 8)) })]
      : []),
    ...(p.imagen ? [t(`${o}.imagen`, { pais: nombrePais(con) })] : []),
  ];
}

function proponer(contexto: Contexto, con: string): HTMLElement {
  const { partida, pais, hacer, repintar } = contexto;
  const { tipo, ofrece } = plan;
  const p = preverPacto(partida, pais, con, tipo, ofrece);
  const quien = nombrePais(con);
  const sinMas = p.no !== null && !['dinero', 'muchos', 'pronto', 'negociando'].includes(p.no);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'proponer' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    el(
      'div',
      { class: 'contratos__tipos acciones-dip__pactos' },
      ...TIPOS_PACTO.map((x) => {
        const q = preverPacto(partida, pais, con, x);
        return opcion(
          t(`${c}.tipos.${x}`),
          x === tipo,
          () => {
            plan = { tipo: x, ofrece: 0 };
            repintar();
          },
          `pacto-${x}`,
          q.no === 'ya'
            ? em(t(`${c}.enVigor`), 'bien')
            : q.no && q.acepta === 0
              ? em(t(`${c}.no.${q.no}Corto`))
              : em(t(`${c}.acepta`, { n: porCiento(q.acepta) }), q.acepta >= 0.5 ? 'bien' : 'mal'),
        );
      }),
    ),
    ...(sinMas
      ? [
          el(
            'p',
            { class: 'gob__nota', 'data-no': p.no ?? undefined },
            t(`${c}.no.${p.no}`, { pais: quien }),
          ),
        ]
      : [
          el(
            'dl',
            { class: 'acciones-dip__pacto' },
            el('dt', {}, t(`${c}.queDa`)),
            ...loQueDa(contexto, con, tipo, p).map((x) => el('dd', {}, x)),
            el('dt', {}, t(`${c}.queObliga`)),
            ...loQueObliga(con, tipo, p).map((x) => el('dd', {}, x)),
          ),
          filaDeOpciones(
            t(`${c}.ofrecer`),
            OFERTAS,
            String(ofrece) as (typeof OFERTAS)[number],
            (x) => {
              const { coste } = preverPacto(partida, pais, con, tipo, Number(x) as OfertaPacto);
              return x === '0' ? t(`${c}.sinDinero`) : t(`${c}.dinero`, { dinero: dolares(coste) });
            },
            (x) => {
              plan.ofrece = Number(x) as OfertaPacto;
              repintar();
            },
            'ofrece',
          ),
          cifras(
            cifra(
              t(`${c}.aceptaria`),
              porCiento(p.acepta),
              p.acepta >= 0.5 ? 'bien' : 'mal',
              t(`${c}.pide`, { pais: quien, pide: entero(p.pide), hay: entero(p.hay) }),
            ),
            p.voto
              ? cifra(
                  t(`${c}.votos`),
                  t(`${c}.deVotos`, {
                    si: String(p.voto.aFavor),
                    no: String(p.voto.enContra),
                    dudan: String(p.voto.dudan),
                  }),
                  p.voto.aFavor > p.voto.enContra ? 'bien' : 'mal',
                )
              : null,
            cifra(t(`${c}.relacion`), entero(p.puntos), tonoDe(p.puntos)),
            cifra(t(`${c}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            p.mes ? cifra(t(`${c}.alMes`), dolares(p.mes)) : null,
          ),
          p.facilita ? nota(t(`${c}.facilita`, { n: String(p.facilita) })) : null,
          p.secretos ? nota(t(`${c}.secretos`, { n: String(p.secretos) })) : null,
          el(
            'div',
            { class: 'gob__acciones diplomacia__acciones' },
            boton(
              t(`${c}.proponer`),
              () => {
                sonar('negociacionAcuerdo');
                hacer({ pacto: { con, tipo, ofrece } });
              },
              {
                class: 'boton boton--principal',
                'data-foco': 'proponer-pacto',
                ...(p.no ? { disabled: '' } : {}),
              },
            ),
            p.no
              ? el(
                  'small',
                  { class: 'diplomacia__prevision', 'data-no': p.no },
                  t(`${c}.no.${p.no}`, {
                    ...{ pais: quien, n: String(config.aLaVez) },
                    fecha: p.desde ? formatearFechaLarga(p.desde) : '',
                  }),
                )
              : null,
          ),
        ]),
  );
}

/** Una fila de un pacto: con quién, cuál y un botón. */
const fila = (con: string, tipo: TipoPacto, mas: string, b: HTMLElement, id: string): HTMLElement =>
  el(
    'li',
    { 'data-pacto': id },
    el(
      'div',
      { class: 'diplomacia__cabeza' },
      bandera(con),
      el(
        'div',
        {},
        el('strong', {}, `${t(`${c}.tipos.${tipo}`)} · ${nombrePais(con)}`),
        el('small', {}, mas),
      ),
      b,
    ),
  );
function losTratos({ partida, pais, hacer }: Contexto, solo?: string): HTMLElement[] {
  const suya = partida.paises[pais]!.diplomacia;
  const tratos = (suya?.tratos ?? []).filter((x) => !solo || x.con === solo);
  if (!tratos.length) return [];
  const vota = partida.paises[pais]!.camara?.vota;
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'tratos' },
      titulo(t(`${c}.negociando`), tratos.length),
      el(
        'ul',
        { class: 'contratos__lista' },
        ...tratos.map((x) =>
          fila(
            x.con,
            x.tipo,
            t(
              `${c}.${x.firma ? (vota && config.tipos[x.tipo].vota ? 'seVota' : 'seFirma') : 'contesta'}`,
              { fecha: formatearFechaLarga(x.firma ?? x.contesta) },
            ),
            boton(
              t(`${c}.dejar`),
              () => {
                sonar('boton');
                hacer({ dejaTrato: x.id });
              },
              { class: 'boton boton--pequeno', 'data-foco': `deja-${x.id}` },
            ),
            x.id,
          ),
        ),
      ),
    ),
  ];
}
function losQueHay(contexto: Contexto, solo?: string): HTMLElement {
  const { partida, pais, hacer } = contexto;
  const { economia } = partida.paises[pais]!;
  const suyos = pactosDe(partida, pais).filter((x) => !solo || elOtro(x, pais) === solo);
  const h = `${c}.da`;
  const da = (tipo: TipoPacto, con: string, ahorra: number): string => {
    const alAno = (parte: number): string =>
      dolares(parte * economia!.pib * economia!.nivelPrecios);
    if (tipo === 'tecnologia')
      return t(`${h}.tecnologiaCorto`, { dinero: alAno(aprendeDe(partida, pais, con)) });
    if (tipo === 'energia' && ahorra > 0) return t(`${h}.ahorraCorto`, { dinero: alAno(ahorra) });
    if (tipo === 'extradicion')
      return t(`${h}.extradicionCorto`, { dinero: dolares(loQueRecupera(partida, pais, con)) });
    return '';
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'pactos' },
    titulo(t(`${c}.enVigorTitulo`), suyos.length),
    suyos.length
      ? el(
          'ul',
          { class: 'contratos__lista' },
          ...suyos.map((x) => {
            const con = elOtro(x, pais);
            const mas = da(x.tipo, con, x.ahorra?.[pais] ?? 0);
            return fila(
              con,
              x.tipo,
              [t(`${c}.desde`, { fecha: formatearFechaLarga(x.desde) }), mas]
                .filter(Boolean)
                .join(' · '),
              boton(
                t(`${c}.romper.boton`),
                () => {
                  void pedirConfirmacion({
                    titulo: t(`${c}.romper.titulo`, { pais: nombrePais(con) }),
                    texto: t(`${c}.romper.texto`, {
                      n: String(-config.romper.recuerda[0]!),
                      pais: nombrePais(con),
                    }),
                    aceptar: t(`${c}.romper.aceptar`),
                    cancelar: t('juego.diplomacia.cancelar'),
                    peligro: true,
                  }).then((si) => {
                    if (!si) return;
                    sonar('negociacionRuptura');
                    hacer({ rompePacto: x.id });
                  });
                },
                { class: 'boton boton--pequeno', 'data-foco': `rompe-${x.id}` },
              ),
              x.id,
            );
          }),
        )
      : nota(t(`${c}.ninguno${solo ? 'Con' : ''}`, { pais: solo ? nombrePais(solo) : '' })),
  );
}
