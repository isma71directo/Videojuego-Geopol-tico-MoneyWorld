/**
 * Mundo › Organizaciones › En vigor (Fase 61, tarea f61-t2): lo que han decidido las organizaciones y sigue en marcha (sanciones,
 * misiones de paz, acuerdos económicos y el petróleo de la OPEP), y qué hace el país con ello: cumplir, no cumplir o ceder.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { parteDe } from '../sim/comercio';
import config from '../sim/config/votos-organizaciones.json';
import {
  loQueCuestaLaMision,
  loQueDaElConvenio,
  type Convenio,
  type MisionPaz,
} from '../sim/decidir-propuestas';
import { bajasEnUnMes, soldadosDeLaMision } from '../sim/mision-2010';
import { esMiembro, type Org } from '../sim/organizaciones';
import type { Castigo } from '../sim/votos-organizaciones';
import { bandera, type OpcionesDiplomacia } from './diplomacia-vista';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import {
  ICONO_PROPUESTA,
  laMirada,
  laOrg,
  nombreMotivoGrave,
  propuestaEnFrase,
} from './nombres-organizaciones';
import type { VistaRefrescable } from './vista-refrescable';
import { crearVistaOrg, pastilla } from './votaciones-vista';

const v = 'juego.organizaciones.vigor';
const { deja: D, petroleo: O } = config;
type Contexto = Parameters<Parameters<typeof crearVistaOrg>[2]>[0];

export const vistaEnVigor = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearVistaOrg(opciones, 'organizaciones--vigor', (contexto) => {
    const { partida, pais } = contexto;
    const org = laMirada(partida);
    const deElla = <T extends { org: Org }>(lista?: readonly T[]): T[] =>
      (lista ?? []).filter((x) => x.org === org);
    const castigos = deElla(partida.castigos);
    const misiones = deElla(partida.misionesPaz);
    const acuerdos = deElla(partida.convenios);
    // (Un favor se puede devolver en cualquiera en la que estén los dos.)
    const favores = Object.entries(partida.favores ?? {}).filter(
      ([id]) => esMiembro(partida, org, id) && esMiembro(partida, org, pais),
    );
    const partes = [
      ...(castigos.length ? [losCastigos(contexto, castigos)] : []),
      ...(misiones.length ? [lasMisiones(contexto, misiones)] : []),
      ...(org === 'opep' && partida.opep ? [elPetroleo(contexto)] : []),
      ...(acuerdos.length ? [losAcuerdos(contexto, acuerdos)] : []),
      ...(favores.length ? [losFavores(favores)] : []),
    ];
    return partes.length
      ? partes
      : [
          el(
            'section',
            { class: 'banco__panel', 'data-parte': 'nada' },
            titulo(t(`${v}.titulo`)),
            nota(t(`${v}.nada`, { org: laOrg(org) })),
          ),
        ];
  });

/** «2,5 %». */
const decima = (n: number): string =>
  `${n.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
/** Una ficha con su icono, su bandera y lo que se puede hacer. */
const ficha = (
  tipo: keyof typeof ICONO_PROPUESTA,
  pais: string | null,
  nombre: string,
  datos: string[],
  ...hijos: (HTMLElement | null)[]
): HTMLElement =>
  el(
    'li',
    { 'data-tipo': tipo, ...(pais ? { 'data-pais': pais } : {}) },
    el(
      'div',
      { class: 'organizaciones__cabeza' },
      icono(ICONO_PROPUESTA[tipo]),
      pais ? bandera(pais) : null,
      el('strong', {}, nombre),
    ),
    el('small', {}, datos.filter(Boolean).join(' · ')),
    ...hijos,
  );
const seccion = (parte: string, ...fichas: HTMLElement[]): HTMLElement =>
  el(
    'section',
    { class: 'banco__panel', 'data-parte': parte },
    titulo(t(`${v}.${parte}.titulo`), fichas.length),
    nota(t(`${v}.${parte}.nota`)),
    el('ul', { class: 'organizaciones__vigor' }, ...fichas),
  );

function losCastigos(
  { partida, pais, decide }: Contexto,
  castigos: readonly Castigo[],
): HTMLElement {
  const c = `${v}.castigos`;
  const una = (x: Castigo): HTMLElement => {
    const yo = x.a === pais;
    const aplica = x.quienes.includes(pais);
    const datos = [
      t(`${c}.desde`, { fecha: formatearFechaLarga(x.desde) }),
      t(`${c}.quienes`, { n: enteros(x.quienes.length) }),
      x.motivo ? t(`${c}.motivo`, { motivo: nombreMotivoGrave(x.motivo) }) : t(`${c}.cedio`),
    ];
    const que = propuestaEnFrase({ org: x.org, tipo: 'sancion', a: x.a, nivel: x.nivel });
    const { relacion, imagen, cuantos } = D.incumple;
    return ficha(
      'sancion',
      x.a,
      t(`${c}.niveles.${x.nivel}`, { pais: nombrePais(x.a) }),
      datos,
      yo
        ? x.motivo
          ? el(
              'div',
              { class: 'tiendas__salidas' },
              opcion(
                t(`${c}.ceder.nombre`),
                [
                  t(`${c}.ceder.${x.motivo}`),
                  t(`${c}.ceder.cambia`, {
                    n: conSigno(config.cede.popularidad),
                    imagen: conSigno(config.cede.imagen),
                  }),
                ],
                `ceder-${x.id}`,
                () => decide({ cede: x.motivo! }),
              ),
            )
          : nota(t(`${c}.cederYa`))
        : esMiembro(partida, x.org, pais)
          ? el(
              'div',
              { class: 'tiendas__salidas' },
              opcion(
                t(`${c}.aplicar.nombre`),
                [
                  t(`${c}.aplicar.vende`, {
                    n: decima(parteDe(pais, x.a)),
                    pais: nombrePais(x.a),
                  }),
                  t(`${c}.aplicar.relacion`, {
                    n: conSigno(D.sancion.vota[0]!),
                    pais: nombrePais(x.a),
                  }),
                ],
                `aplicar-${x.id}`,
                () => decide({ cumple: { castigo: x.id, si: true } }),
                aplica,
              ),
              opcion(
                t(`${c}.saltar.nombre`),
                [
                  t(`${c}.saltar.imagen`, { n: conSigno(imagen) }),
                  t(`${c}.saltar.relacion`, { n: conSigno(relacion), cuantos: String(cuantos) }),
                ],
                `saltar-${x.id}`,
                () => decide({ cumple: { castigo: x.id, si: false } }),
                !aplica,
              ),
            )
          : nota(t(`${c}.fuera`, { org: laOrg(x.org), que })),
    );
  };
  // (Primero las que tocan al país.)
  const toca = (x: Castigo): number => (x.a === pais ? 0 : esMiembro(partida, x.org, pais) ? 1 : 2);
  return seccion('castigos', ...[...castigos].sort((a, b) => toca(a) - toca(b)).map(una));
}
/** Una de las maneras de actuar, marcada si es la de ahora. */
function opcion(
  nombre: string,
  detalles: string[],
  foco: string,
  alPulsar: () => void,
  puesta?: boolean,
): HTMLElement {
  const b = boton('', alPulsar, {
    class: 'tiendas__salida',
    'data-foco': foco,
    ...(puesta === undefined ? {} : { 'aria-pressed': String(puesta) }),
    ...(puesta ? { disabled: '' } : {}),
  });
  b.append(el('strong', {}, nombre), ...detalles.map((x) => el('small', {}, x)));
  return b;
}

function lasMisiones(
  { partida, pais, decide }: Contexto,
  misiones: readonly MisionPaz[],
): HTMLElement {
  const m = `${v}.misiones`;
  const una = (x: MisionPaz): HTMLElement => {
    const suya = esMiembro(partida, x.org, pais) && x.en !== pais;
    const lleva = x.soldados ?? 0;
    const soldados = soldadosDeLaMision(x);
    return ficha(
      'mision',
      x.en,
      t(`${m}.en`, { pais: nombrePais(x.en) }),
      [
        t(`juego.organizaciones.tipos.mision.niveles.${x.nivel}`),
        t(`${m}.hasta`, { fecha: formatearFechaLarga(x.hasta) }),
      ],
      suya
        ? cifras(
            cifra(t(`${m}.cuesta`), dolares(loQueCuestaLaMision(partida, x, pais)), 'mal'),
            cifra(t(`${m}.soldados`), enteros(soldados[lleva]!)),
            cifra(
              t(`${m}.bajas`),
              porCiento(bajasEnUnMes(x)),
              lleva ? 'mal' : undefined,
              t(`${m}.bajasQue`),
            ),
          )
        : null,
      suya
        ? el(
            'div',
            { class: 'industria__candidatos' },
            el('span', {}, t(`${m}.enviar`)),
            ...soldados.map((n, i) =>
              pastilla(
                n ? enteros(n) : t(`${m}.ninguno`),
                i === lleva,
                () => decide({ soldados: { mision: x.id, nivel: i } }),
                `soldados-${x.id}-${i}`,
              ),
            ),
          )
        : null,
      suya ? nota(t(`${m}.${x.tenia === undefined ? 'que' : 'antes'}`)) : null,
    );
  };
  const toca = (x: MisionPaz): number =>
    x.en === pais ? 0 : esMiembro(partida, x.org, pais) ? 1 : 2;
  return seccion('misiones', ...[...misiones].sort((a, b) => toca(a) - toca(b)).map(una));
}

function elPetroleo({ partida, pais, decide }: Contexto): HTMLElement {
  const p = `${v}.petroleo`;
  const { ritmo, desde, trampa = [] } = partida.opep!;
  const como = ritmo < 0 ? 'menos' : String(ritmo);
  const mio = esMiembro(partida, 'opep', pais);
  const hago = trampa.includes(pais);
  const otros = trampa.filter((x) => x !== pais);
  return seccion(
    'petroleo',
    ficha(
      'petroleo',
      null,
      t(`${p}.ritmo.${como}`, { n: porCiento(Math.abs(O.saca[ritmo + 1]! - 1)) }),
      [
        t(`${p}.desde`, { fecha: formatearFechaLarga(desde) }),
        otros.length
          ? t(`${p}.trampa`, {
              paises: new Intl.ListFormat('es').format(otros.map((x) => nombrePais(x))),
            })
          : t(`${p}.cumplen`),
      ],
      mio && ritmo
        ? el(
            'div',
            { class: 'tiendas__salidas' },
            opcion(
              t(`${p}.cumplir.nombre`),
              [t(`${p}.cumplir.que`)],
              'opep-cumplir',
              () => decide({ sacaMas: false }),
              !hago,
            ),
            opcion(
              t(`${p}.saltar.nombre`),
              [
                t(`${p}.saltar.que`),
                t(`${p}.saltar.cambia`, { n: conSigno(O.relacion), imagen: conSigno(O.imagen) }),
              ],
              'opep-saltar',
              () => decide({ sacaMas: true }),
              hago,
            ),
          )
        : null,
    ),
  );
}

function losAcuerdos({ partida, pais }: Contexto, acuerdos: readonly Convenio[]): HTMLElement {
  const a = `${v}.acuerdos`;
  const suyos = acuerdos.filter(
    (x) => x.quienes.includes(pais) || loQueDaElConvenio(partida, x, pais).dinero,
  );
  const otros = acuerdos.filter((x) => !suyos.includes(x));
  return seccion(
    'acuerdos',
    ...[...suyos, ...otros].map((x) => {
      const mio = suyos.includes(x);
      const { dinero, crece } = loQueDaElConvenio(partida, x, pais);
      const alAno = Math.round(1000 * ((1 + crece) ** 12 - 1)) / 10;
      return ficha(
        'acuerdo',
        null,
        t(`juego.organizaciones.acuerdos.${x.acuerdo}`),
        [
          t(`${a}.quienes`, { n: enteros(x.quienes.length) }),
          t(`${a}.hasta`, { fecha: formatearFechaLarga(x.hasta) }),
          ...(mio ? [] : [t(`${a}.ajeno`)]),
        ],
        mio
          ? cifras(
              ...(dinero
                ? [cifra(t(`${a}.dinero`), dineroConSigno(dinero), dinero > 0 ? 'bien' : 'mal')]
                : []),
              ...(alAno
                ? [cifra(t(`${a}.crece`), `${conSigno(alAno)} %`, alAno > 0 ? 'bien' : 'mal')]
                : []),
              ...(x.acuerdo === 'banca'
                ? [
                    cifra(
                      t(`${a}.bancos`),
                      `−${porCiento(1 - config.acuerdos.banca.crisis)}`,
                      'bien',
                    ),
                  ]
                : []),
              ...(x.acuerdo === 'comercio'
                ? [
                    cifra(
                      t(`${a}.comercio`),
                      `−${decima(100 * (1 - Math.exp(-config.acuerdos.comercio.acerca)))}`,
                      'bien',
                    ),
                  ]
                : []),
            )
          : null,
      );
    }),
  );
}

function losFavores(favores: readonly (readonly [string, string])[]): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'favores' },
    titulo(t(`${v}.favores.titulo`)),
    nota(t(`${v}.favores.nota`)),
    el(
      'ul',
      { class: 'organizaciones__sillas' },
      ...favores.map(([id, hasta]) =>
        el(
          'li',
          { 'data-pais': id },
          bandera(id),
          el('span', {}, nombrePais(id)),
          el('small', {}, t(`${v}.favores.hasta`, { fecha: formatearFechaLarga(hasta) })),
        ),
      ),
    ),
  );
}
