/**
 * Mundo › Organizaciones › Obligaciones (Fase 62): lo que da y lo que pide cada organización a sus miembros, con lo que se puede
 * decidir: los fondos de la Unión Europea (fondos-vista.ts), el gasto en defensa de las alianzas y los préstamos del Banco Mundial.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { conDatos, type PaisConDatos } from '../sim/acontecimientos';
import {
  DESTINOS_CREDITO,
  loQueDebeAlBanco,
  porHabitante,
  preverCredito,
  RENTA_MAXIMA,
  TAMANOS_CREDITO,
  type DestinoCredito,
  type TamanoCredito,
} from '../sim/banco-mundial';
import banco from '../sim/config/banco-mundial.json';
import defensa from '../sim/config/defensa-comun.json';
import {
  aportaDe,
  esAlianzaMilitar,
  MINIMO_DEFENSA,
  preverPromesa,
  protegeA,
  quienesMiran,
  type AlianzaMilitar,
} from '../sim/defensa-comun';
import { obligacionesDe, type Compromiso, type Punto, type Ventaja } from '../sim/obligaciones';
import { esMiembro, type Org } from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { sonar } from './componentes/sonidos';
import type { OpcionesDiplomacia } from './diplomacia-vista';
import { el } from './dom';
import { deLaUnion, panel, salida } from './fondos-vista';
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
import { enMayuscula, laMirada, laOrg } from './nombres-organizaciones';
import type { VistaRefrescable } from './vista-refrescable';
import { crearVistaOrg, pastilla, type ConVotos } from './votaciones-vista';

const o = 'juego.organizaciones.obligaciones';

export const vistaObligaciones = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearVistaOrg(opciones, 'organizaciones--obligaciones', (contexto) => {
    const { partida, pais } = contexto;
    const org = laMirada(partida);
    const dentro = esMiembro(partida, org, pais);
    return [
      loQueDaYPide(partida, org, pais, dentro),
      ...(!dentro
        ? []
        : org === 'ue'
          ? deLaUnion(contexto)
          : esAlianzaMilitar(org)
            ? [laDefensa(contexto, org)]
            : org === 'bancoMundial'
              ? losCreditos(contexto)
              : []),
    ];
  });

// ── Lo que da y lo que pide ──

const ICONO: Record<Ventaja | Compromiso, NombreIcono> = {
  protege: 'paraguas',
  mercado: 'comercio',
  fondos: 'ayuda-exterior',
  creditos: 'grua',
  ayuda: 'salvavidas',
  tribunal: 'ley',
  precio: 'barril',
  misiones: 'casco',
  acuerdos: 'contrato',
  voto: 'urna',
  minimo: 'ejercito',
  limite: 'presupuesto',
  aduana: 'aduana',
  produccion: 'petroleo',
  barreras: 'contenedor',
  castigos: 'sancion',
  normas: 'libro',
  recorte: 'reducir',
  cuota: 'billete',
};
function loQueDaYPide(partida: Partida, org: Org, pais: string, dentro: boolean): HTMLElement {
  const { da, pide } = obligacionesDe(partida, org, pais);
  const una = (clase: 'da' | 'pide', x: Punto<Ventaja | Compromiso>): HTMLElement => {
    const p = `${o}.${clase}.${x.id}`;
    const vale =
      x.vale === undefined || !dentro
        ? null
        : x.id === 'cuota' || x.id === 'ayuda'
          ? dolares(x.vale)
          : porCiento(x.vale);
    // (Lo que da se tiene o no; lo que pide se cumple o no.)
    const como = x.si === undefined || !dentro ? null : x.si ? 'si' : 'no';
    return el(
      'li',
      { 'data-que': x.id, ...(como ? { 'data-si': como } : {}) },
      icono(ICONO[x.id]),
      el(
        'div',
        { class: 'obligaciones__que' },
        el('strong', {}, t(`${p}.nombre`)),
        el('small', {}, t(`${p}.que`)),
      ),
      el(
        'div',
        { class: 'obligaciones__como' },
        vale ? el('b', {}, vale) : null,
        como && (clase === 'pide' || como === 'no')
          ? el('span', { class: 'obligaciones__estado' }, t(`${o}.${clase}.${como}`))
          : null,
        x.ir && dentro
          ? el(
              'button',
              { type: 'button', class: 'boton boton--pequeno', 'data-ir': x.ir },
              t(`${o}.ver`),
            )
          : null,
      ),
    );
  };
  const columna = (clase: 'da' | 'pide', lista: Punto<Ventaja | Compromiso>[]): HTMLElement =>
    el(
      'div',
      { 'data-clase': clase },
      el('h5', {}, t(`${o}.${clase}.titulo`)),
      lista.length
        ? el('ul', { class: 'obligaciones__lista' }, ...lista.map((x) => una(clase, x)))
        : nota(t(`${o}.nada`)),
    );
  return panel(
    'puntos',
    titulo(t(`${o}.titulo`)),
    nota(t(`${o}.${dentro ? 'nota' : 'fuera'}`, { org: laOrg(org) })),
    el('div', { class: 'obligaciones__columnas' }, columna('da', da), columna('pide', pide)),
  );
}

// ── La defensa común ──

function laDefensa({ partida, pais, decide }: ConVotos, org: AlianzaMilitar): HTMLElement {
  const d = `${o}.defensa`;
  const a = aportaDe(partida, org, pais);
  const p = preverPromesa(partida, pais, org);
  const { promete, falla } = partida.paises[pais]?.defensaComun ?? {};
  const { promete: P, revisa: R } = defensa;
  const [guia] = quienesMiran(partida, org, pais);
  const bien = a.cumple >= R.bien;
  const sitio = (n: number): string => `${Math.min(100, Math.max(0, (100 * n) / 1.5))}%`;
  const como = bien ? 'bien' : promete ? 'promete' : 'mal';
  const mision = partida.misionesPaz?.find((m) => m.org === org && m.en !== pais);
  return panel(
    'defensa',
    titulo(t(`${d}.titulo`)),
    nota(t(`${d}.nota`, { org: enMayuscula(laOrg(org)) })),
    el(
      'div',
      {
        class: 'obligaciones__limite',
        'data-tono': bien ? 'bien' : 'mal',
        role: 'img',
        'aria-label': t(`${d}.barra`, { n: porCiento(a.cumple) }),
      },
      el('i', { style: `inline-size:${sitio(a.cumple)}` }),
      el(
        'b',
        { style: `inset-inline-start:${sitio(1)}` },
        el('span', {}, t(`${d}.minimo`, { dinero: dolares(a.pide) })),
      ),
    ),
    cifras(
      cifra(t(`${d}.gasta`), dolares(a.gasta)),
      cifra(t(`${d}.falta`), p.falta ? dolares(p.falta) : t(`${d}.nada`), p.falta ? 'mal' : 'bien'),
      ...(mision || a.misiones
        ? [
            cifra(
              t(`${d}.misiones`),
              cambioPorCiento(a.misiones),
              tonoDe(a.misiones),
              t(`${d}.misionesQue`),
            ),
          ]
        : []),
      cifra(t(`${d}.cumple`), porCiento(a.cumple), bien ? 'bien' : 'mal'),
      cifra(
        t(`${d}.protege`),
        `−${porCiento(protegeA(partida, org, pais))}`,
        'bien',
        t(`${d}.protegeQue`, { n: porCiento(defensa.alianzas[org].protege) }),
      ),
    ),
    nota(
      t(`${d}.como.${como}`, {
        n: conSigno(bien ? R.cumple : Math.round(10 * R.falta * (1 - a.cumple)) / 10),
        guia: guia ? nombrePais(guia) : '',
        fecha: promete ? formatearFechaLarga(promete.hasta) : '',
        minimo: porCiento(MINIMO_DEFENSA[org]),
      }),
      bien ? {} : { clase: 'obligaciones__aviso' },
    ),
    falla && falla > partida.fecha
      ? nota(t(`${d}.falla`, { fecha: formatearFechaLarga(falla) }), {
          clase: 'obligaciones__aviso',
        })
      : null,
    el(
      'div',
      { class: 'tiendas__salidas' },
      ...(p.no === 'cumple' || p.no === 'ya'
        ? []
        : [
            salida(
              t(`${d}.promete.nombre`),
              [
                [t(`${d}.promete.hasta`, { fecha: formatearFechaLarga(p.hasta) })],
                [
                  t(`${d}.promete.gana`, {
                    n: conSigno(P.relacion),
                    pais: guia ? nombrePais(guia) : '',
                  }),
                  'bien',
                ],
                [t(`${d}.promete.popularidad`, { n: conSigno(P.popularidad) }), 'mal'],
                [
                  t(`${d}.promete.falla`, {
                    n: conSigno(P.falla.relacion),
                    imagen: conSigno(P.falla.imagen),
                  }),
                  'mal',
                ],
              ],
              'promete-defensa',
              () => decide({ promete: org }),
              !p.no,
            ),
          ]),
      enlace('defensa/presupuesto', t(`${d}.presupuesto.nombre`), t(`${d}.presupuesto.que`)),
      ...(mision
        ? [enlace('organizaciones/vigor', t(`${d}.mision.nombre`), t(`${d}.mision.que`))]
        : []),
    ),
  );
}
/** Una salida que lleva a otra pantalla. */
const enlace = (ir: string, nombre: string, que: string): HTMLElement =>
  el(
    'button',
    { type: 'button', class: 'tiendas__salida', 'data-ir': ir },
    el('strong', {}, nombre),
    el('small', {}, que),
  );

// ── Los préstamos del Banco Mundial ──

let pedido: { partida: string; para: DestinoCredito; cuanto: TamanoCredito } | undefined;
const ICONO_DESTINO: Record<DestinoCredito, NombreIcono> = {
  obras: 'grua',
  escuelas: 'colegio',
  salud: 'hospital',
  campo: 'agricultura',
};
function losCreditos(contexto: ConVotos): HTMLElement[] {
  const { partida, pais, decide, repintar } = contexto;
  const c = `${o}.credito`;
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return [];
  const suyos = estado.bancoMundial?.creditos ?? [];
  const lista = suyos.length ? [losQueYaTiene(estado, partida.fecha)] : [];
  if (porHabitante(estado) > RENTA_MAXIMA)
    return [panel('credito', titulo(t(`${c}.titulo`)), nota(t(`${c}.rico`))), ...lista];
  if (pedido?.partida !== partida.id) pedido = { partida: partida.id, para: 'obras', cuanto: 0 };
  const { para, cuanto } = pedido;
  const p = preverCredito(partida, pais, { para, cuanto })!;
  const cambiar = (que: Partial<{ para: DestinoCredito; cuanto: TamanoCredito }>) => () => {
    sonar('pestana');
    pedido = { ...pedido!, ...que };
    repintar();
  };
  return [
    panel(
      'credito',
      titulo(t(`${c}.titulo`)),
      nota(t(`${c}.nota`, { meses: enteros(banco.entrega), anios: enteros(banco.plazo / 12) })),
      el(
        'div',
        { class: 'industria__candidatos' },
        el('span', {}, t(`${c}.paraQue`)),
        ...DESTINOS_CREDITO.map((x) =>
          pastilla(
            t(`${c}.para.${x}.nombre`),
            x === para,
            cambiar({ para: x }),
            `credito-${x}`,
            icono(ICONO_DESTINO[x]),
          ),
        ),
      ),
      el(
        'div',
        { class: 'industria__candidatos' },
        el('span', {}, t(`${c}.cuanto`)),
        ...TAMANOS_CREDITO.map((x) =>
          pastilla(
            dolares(preverCredito(partida, pais, { para, cuanto: x })!.importe),
            x === cuanto,
            cambiar({ cuanto: x }),
            `credito-${x}`,
          ),
        ),
      ),
      cifras(
        cifra(
          t(`${c}.probabilidad`),
          porCiento(p.probabilidad),
          p.probabilidad >= 0.5 ? 'bien' : 'mal',
        ),
        cifra(
          t(`${c}.intereses`),
          dolares(p.intereses),
          undefined,
          t(`${c}.interesesQue`, { tipo: decima(p.tipo), mercado: decima(p.mercado) }),
        ),
        cifra(
          t(`${c}.aprovecha`),
          porCiento(p.aprovecha),
          p.aprovecha >= 0.75 ? 'bien' : 'mal',
          t(`${c}.aprovechaQue`),
        ),
        ...(p.produccion ? [cifra(t(`${c}.produccion`), `+${decima(p.produccion)}`, 'bien')] : []),
        ...(p.campo ? [cifra(t(`${c}.campo`), `+${decima(p.campo)}`, 'bien')] : []),
        ...(p.paro > 0.00005 ? [cifra(t(`${c}.paro`), `−${decima(p.paro)}`, 'bien')] : []),
        cifra(t(`${c}.popularidad`), conSigno(Math.round(10 * p.popularidad) / 10), 'bien'),
      ),
      nota(t(`${c}.para.${para}.que`)),
      p.no
        ? nota(
            t(`${c}.no.${p.no}`, {
              fecha: estado.bancoMundial?.hasta
                ? formatearFechaLarga(estado.bancoMundial.hasta)
                : '',
            }),
            { clase: 'obligaciones__aviso' },
          )
        : null,
      el(
        'div',
        { class: 'organizaciones__botones' },
        boton(
          t(`${c}.pedir`),
          () => {
            sonar('boton');
            decide({ credito: { para, cuanto } });
          },
          {
            class: 'boton boton--principal',
            'data-foco': 'pedir-credito',
            ...(p.no ? { disabled: '' } : {}),
          },
        ),
      ),
    ),
    ...lista,
  ];
}
const decima = (n: number): string =>
  `${(100 * n).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`;
function losQueYaTiene({ bancoMundial }: PaisConDatos, fecha: string): HTMLElement {
  const c = `${o}.credito`;
  const suyos = bancoMundial!.creditos;
  return panel(
    'creditos',
    titulo(t(`${c}.tiene`), suyos.length),
    cifras(cifra(t(`${c}.debe`), dolares(loQueDebeAlBanco(bancoMundial, fecha)))),
    el(
      'ul',
      { class: 'obligaciones__lista' },
      ...suyos.map((x) =>
        el(
          'li',
          {},
          icono(ICONO_DESTINO[x.para]),
          el(
            'div',
            { class: 'obligaciones__que' },
            el('strong', {}, t(`${c}.para.${x.para}.nombre`)),
            el(
              'small',
              {},
              x.quedan
                ? t(`${c}.llega`, { meses: enteros(x.quedan) })
                : t(`${c}.entregado`, { fecha: formatearFechaLarga(x.desde) }),
            ),
          ),
          el('div', { class: 'obligaciones__como' }, el('b', {}, dolares(x.importe))),
        ),
      ),
    ),
  );
}
