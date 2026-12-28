/**
 * Economía › Comercio › Rutas: los canales y estrechos por los que pasa el comercio del país, cómo está cada uno, y qué hacen sus
 * barcos si hay un problema (seguir, dar un rodeo o ir protegidos). Quien tiene un canal decide su peaje y sus obras.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { conComercio, type ConComercio } from '../sim/comercio';
import {
  clientesDelPeaje,
  esperaDelPeaje,
  pasosDe,
  preverAyuda,
  type AccionRutas,
} from '../sim/decidir-rutas';
import type { Partida } from '../sim/partida';
import {
  canalDe,
  loQueCuestaProteger,
  obraDe,
  preverPaso,
  preverPeajes,
  type Paso,
  type PrevisionPaso,
  type Rumbo,
} from '../sim/rutas';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { causaDelCorte, nombrePaso } from './nombres-rutas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/rutas.css';

const v = 'juego.rutas';

export interface OpcionesRutas extends OpcionesGobierno {
  /** Enseñar las rutas en el mapa. */
  verEnElMapa?: (() => void) | undefined;
}
let mirada: { partida: string; abierto?: Paso | undefined } = { partida: '' };
/** Deja abierto un paso (desde una noticia o desde el resumen). */
export function mirarPaso(partida: Partida, abierto: Paso): void {
  mirada = { partida: partida.id, abierto };
}

interface Contexto {
  opciones: OpcionesRutas;
  partida: Partida;
  pais: string;
  estado: ConComercio;
  repintar: () => void;
  mandar: (accion: AccionRutas) => void;
}
export function vistaRutas(opciones: OpcionesRutas): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos rutas',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado) || !partida.rutas) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const contexto: Contexto = {
        ...{ opciones, partida, pais, estado, repintar },
        mandar: (accion) => {
          opciones.decidir({ tipo: 'rutas', accion });
          repintar();
        },
      };
      sitio.replaceChildren(...elCanal(contexto), losPasos(contexto));
    },
  );
  return vista;
}

// ── El canal propio ──

function elCanal({ partida, pais, estado, mandar }: Contexto): HTMLElement[] {
  const canal = canalDe(pais);
  if (!canal) return [];
  const c = `${v}.canal`;
  const x = partida.rutas!.canales[canal];
  const nivel = estado.economia.nivelPrecios;
  const espera = esperaDelPeaje(partida, canal);
  const obra = obraDe(canal);
  const uno = (p: ReturnType<typeof preverPeajes>[number]): HTMLElement => {
    const b = boton(
      '',
      () => {
        if (p.peaje === x.peaje) return;
        sonar('boton');
        mandar({ peaje: p.peaje });
      },
      {
        class: 'contratos__tipo',
        'aria-pressed': String(p.peaje === x.peaje),
        'data-foco': `peaje-${p.peaje}`,
        ...(espera && p.peaje !== x.peaje ? { disabled: '' } : {}),
      },
    );
    const gusta = clientesDelPeaje(x.peaje, p.peaje);
    b.append(
      el('strong', {}, t(`${c}.peajes.${p.peaje + 1}`)),
      el('em', {}, p.peaje === x.peaje ? '=' : cambioPorCiento(p.pasan - 1)),
      el('em', {}, dolares(p.cobra * nivel)),
      el(
        'em',
        { 'data-tono': gusta > 0 ? 'bien' : gusta < 0 ? 'mal' : undefined },
        gusta ? conSigno(gusta) : '=',
      ),
    );
    return b;
  };
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'canal' },
      titulo(nombrePaso(canal)),
      nota(t(`${c}.nota`)),
      cifras(
        cifra(t(`${c}.cobra`), dolares(x.cobra * nivel)),
        cifra(t(`${c}.pasan`), cambioPorCiento(x.pasan - 1)),
        x.ancho ? cifra(t(`${c}.ancho`), cambioPorCiento(x.ancho)) : null,
      ),
      el(
        'div',
        {
          class: 'contratos__tipos rutas__peajes',
          role: 'group',
          'aria-label': t(`${c}.peaje`),
        },
        el(
          'div',
          { class: 'contratos__cabecera' },
          ...(['peaje', 'barcos', 'alAnio', 'relacion'] as const).map((k) =>
            el('span', {}, t(`${c}.${k}`)),
          ),
        ),
        ...preverPeajes(partida, canal).map(uno),
      ),
      ...(espera ? [nota(t(`${c}.espera`, { fecha: formatearFechaLarga(espera) }))] : []),
      x.obra
        ? nota(t(`${c}.enObras`, { fecha: formatearFechaLarga(x.obra.hasta) }))
        : el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`${c}.ampliar`),
              () => {
                sonar('boton');
                mandar({ obra: true });
              },
              { class: 'boton boton--pequeno', 'data-foco': 'canal-obra' },
            ),
            el(
              'small',
              { class: 'rutas__obra' },
              t(`${c}.cuestaObra`, {
                dinero: dolares(obra.cuesta * nivel),
                meses: obra.meses,
                mas: porCiento(obra.mas),
              }),
            ),
          ),
    ),
  ];
}

// ── Los pasos ──

function losPasos(contexto: Contexto): HTMLElement {
  const { opciones, partida, pais } = contexto;
  const p = `${v}.pasos`;
  const lista = pasosDe(partida, pais).flatMap((paso) => preverPaso(partida, pais, paso) ?? []);
  const mayor = Math.max(0.01, ...lista.map((x) => x.parte));
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'pasos' },
    titulo(t(`${p}.titulo`)),
    nota(t(`${p}.nota`)),
    ...(opciones.verEnElMapa
      ? [
          el(
            'div',
            { class: 'gob__acciones' },
            boton(t(`${p}.mapa`), () => opciones.verEnElMapa!(), {
              class: 'boton boton--pequeno',
              'data-foco': 'rutas-mapa',
            }),
          ),
        ]
      : []),
    el(
      'ul',
      { class: 'contratos__lista rutas__lista' },
      ...lista.map((x) => unPaso(contexto, x, mayor)),
    ),
  );
}
function unPaso(contexto: Contexto, x: PrevisionPaso, mayor: number): HTMLElement {
  const { repintar } = contexto;
  const p = `${v}.pasos`;
  const abierto = mirada.abierto === x.paso;
  const b = boton(
    '',
    () => {
      mirada.abierto = abierto ? undefined : x.paso;
      repintar();
    },
    {
      class: 'contratos__que contratos__fila',
      'aria-expanded': String(abierto),
      'data-foco': `paso-${x.paso}`,
    },
  );
  const barra = el('i', { class: 'rutas__parte', 'aria-hidden': 'true' });
  barra.style.setProperty('--n', String(x.parte / mayor));
  b.append(
    icono('canal'),
    el(
      'span',
      {},
      el('strong', {}, nombrePaso(x.paso)),
      el(
        'small',
        {},
        x.parte > 0.0005 ? t(`${p}.pasa`, { n: porCiento(x.parte) }) : t(`${p}.noPasa`),
      ),
      barra,
    ),
    el(
      'em',
      { 'data-tono': x.estado === 'abierto' ? 'bien' : x.estado === 'cortado' ? 'mal' : 'medio' },
      t(`${v}.estado.${x.estado}`),
    ),
  );
  return el(
    'li',
    { 'data-paso': x.paso, 'data-falla': x.estado === 'cortado' ? '' : undefined },
    b,
    ...(abierto ? elDetalle(contexto, x) : []),
  );
}
function elDetalle(
  { partida, pais, estado, mandar }: Contexto,
  x: PrevisionPaso,
): (HTMLElement | null)[] {
  const d = `${v}.detalle`;
  const nivel = estado.economia.nivelPrecios;
  const { paso, corte } = x;
  const elegido = estado.comercio.rutas?.rumbo?.[paso];
  const conPeligro = paso in partida.rutas!.peligro;
  const importa = x.parte > 0.0005 && x.estado !== 'abierto';
  const ayuda = corte ? preverAyuda(partida, pais, paso) : null;
  const fila = (que: Rumbo | null): HTMLElement => {
    const n = que ? x.rumbos.find((r) => r.rumbo === que)! : null;
    const b = boton(
      '',
      () => {
        sonar('pestana');
        mandar({ rumbo: { paso, va: que } });
      },
      {
        class: 'contratos__tipo',
        'aria-pressed': String((elegido ?? null) === que),
        'data-foco': `rumbo-${que ?? 'libre'}`,
      },
    );
    b.append(
      el(
        'strong',
        {},
        que
          ? t(`${d}.rumbos.${que}`, { n: porCiento(x.pasa.rodeo) })
          : t(`${d}.rumbos.libre`, { que: t(`${d}.ahora.${elegido ? 'libre' : x.rumbo}`) }),
      ),
      ...(n
        ? [
            el('em', {}, dolares(n.cuesta * nivel)),
            el(
              'em',
              { 'data-tono': n.llega < 0.98 ? 'mal' : undefined },
              porCiento(Math.max(0, n.llega)),
            ),
          ]
        : []),
    );
    return b;
  };
  return [
    corte
      ? nota(
          t(`${d}.${corte.cuanto > 0.99 ? 'cerrado' : 'cortado'}`, {
            causa: causaDelCorte(corte.por),
            n: porCiento(corte.cuanto),
            fecha: formatearFechaLarga(corte.hasta),
          }),
        )
      : x.estado === 'peligroso'
        ? nota(t(partida.rutas!.amenaza?.paso === paso ? `${d}.amenaza` : `${d}.peligroso.${paso}`))
        : nota(t(`${d}.abierto`)),
    cifras(
      cifra(t(`${d}.vale`), dolares(x.vale * nivel)),
      cifra(
        t(`${d}.rodeo`),
        x.pasa.sinSalida > 0.95 ? t(`${d}.sinSalida`) : cambioPorCiento(x.pasa.rodeo),
      ),
      conPeligro
        ? cifra(
            t(`${d}.peligro`),
            porCiento(x.peligro),
            x.peligro > 0.4 ? 'mal' : x.peligro < 0.12 ? 'bien' : undefined,
          )
        : null,
    ),
    importa
      ? el(
          'div',
          { class: 'contratos__tipos', role: 'group', 'aria-label': t(`${d}.rumbo`) },
          el(
            'div',
            { class: 'contratos__cabecera' },
            el('span', {}, t(`${d}.rumbo`)),
            el('span', {}, t(`${d}.cuesta`)),
            el('span', {}, t(`${d}.llega`)),
          ),
          fila(null),
          fila('seguir'),
          x.pasa.sinSalida < 0.95 ? fila('rodeo') : null,
        )
      : null,
    conPeligro && (x.estado === 'peligroso' || x.protege)
      ? el(
          'div',
          { class: 'gob__acciones' },
          boton(
            t(`${d}.${x.protege ? 'retirar' : 'proteger'}`),
            () => {
              sonar('sirenaBarco');
              mandar({ protege: { paso, si: !x.protege } });
            },
            {
              class: 'boton boton--pequeno',
              'aria-pressed': String(x.protege),
              'data-foco': `protege-${paso}`,
            },
          ),
          el(
            'small',
            { class: 'rutas__obra' },
            t(`${d}.${x.protege ? 'conRetirada' : 'conEscolta'}`, {
              dinero: dolares(loQueCuestaProteger(partida, pais) * nivel),
              n: porCiento(x.peligroCon),
            }),
          ),
        )
      : null,
    ayuda && ayuda.no !== 'abierto'
      ? el(
          'div',
          { class: 'gob__acciones' },
          boton(
            t(`${d}.ayudar`),
            () => {
              sonar('sirenaBarco');
              mandar({ ayuda: paso });
            },
            {
              class: 'boton boton--pequeno',
              'data-foco': `ayuda-${paso}`,
              ...(ayuda.no ? { disabled: '' } : {}),
            },
          ),
          el(
            'small',
            { class: 'rutas__obra' },
            ayuda.no === 'ya'
              ? t(`${d}.yaAyuda`)
              : t(`${d}.conAyuda`, { dinero: dolares(ayuda.cuesta), dias: ayuda.dias }),
          ),
        )
      : null,
  ];
}
