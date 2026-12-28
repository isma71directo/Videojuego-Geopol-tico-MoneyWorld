/**
 * Política › Infraestructuras › Transporte (tarea f44-t3): lo conectada que está cada región, la red que las une
 * y lo que se puede hacer en cada una: enlaces con sus vecinas, carreteras, metro, puertos y aeropuertos. Y lo
 * que explotan las empresas a cambio de peajes.
 */
import { icono } from '../av/iconos';
import { formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import transporte from '../sim/config/transporte.json';
import type { EstadoInfra } from '../sim/decidir-infraestructuras';
import {
  conInfraestructuras,
  INFRA,
  mismoEnlace,
  porRegiones,
  zonasDe,
  type Concesion,
  type TipoInfra,
} from '../sim/infraestructuras';
import { gustoDePeajes } from '../sim/obras-publicas';
import { TIPOS_ENLACE, type TipoEnlace } from '../sim/red';
import { sumarMeses } from '../sim/efectos';
import { conexiones, costeDeRescatar, esEnlace, mediaDelPais, usoDe } from '../sim/transporte';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { cerrarEnlace, pedirEnlace, vecinasDe } from './enlaces-vista';
import {
  boton,
  botonesDePartes,
  cifra,
  nota,
  porCiento,
  puntos,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { mapaDeRegiones } from './mapa-regiones';
import { ICONO_INFRA, nombreEnlace, nombreInfra } from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { nombreZona, redondo } from './obras-piezas';
import { pedirObra, tarjetaDeObra } from './obras-vista';
import { laLista, type OpcionesPanorama } from './panorama-infra';
import { trazosDe } from './redes-mapa';
import { elementoDeMinisterio } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';

const v = 'juego.transporte';
/** Lo que hay en una región sin unirla con otra. */
const DE_REGION = ['carreteras', 'metro', 'puertos', 'aeropuertos'] as const satisfies TipoInfra[];

/** La región elegida y lo que se mira en ella: un enlace con una vecina, o algo suyo. */
let mirada: { partida: string; region?: string; que?: TipoInfra; con?: string } = { partida: '' };

export function vistaTransporte(opciones: OpcionesPanorama): VistaRefrescable {
  const { partida, lugares: suministro, verEnElMapa } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista('banco poblacion infra transporte', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conInfraestructuras(estado) || !estado.infraestructuras.conexion) {
      elemento.replaceChildren(nota(t('juego.infraestructuras.sinDatos')));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const { conexion, concesiones = [] } = estado.infraestructuras;
    const zonas = zonasDe(estado);
    const hoy = conexiones(estado);
    const media = mediaDelPais(estado, hoy);
    const cambio = redondo(media - mediaDelPais(estado, conexion.de2010));
    const elegir = (region: string): void => {
      if (mirada.region === region) delete mirada.region;
      else mirada.region = region;
      delete mirada.con;
      delete mirada.que;
      repintar();
    };
    const { lugares } = suministro;
    if (!lugares) void suministro.pedir().then(repintar, () => undefined);
    const mapa =
      lugares &&
      mapaDeRegiones({
        lugares,
        que: 'conexion',
        valores: Object.fromEntries(zonas.map((id, k) => [id, hoy[k]!])),
        texto: (n) => t(`${v}.dato`, { n: String(Math.round(n)) }),
        elegida: mirada.region,
        alElegir: elegir,
        red: trazosDe(estado),
      });
    // (Un país de una sola región no tiene mapa: se enseña lo suyo.)
    const region = zonas.length === 1 ? zonas[0]! : mirada.region;
    const k = region === undefined ? -1 : zonas.indexOf(region);
    elemento.replaceChildren(
      el(
        'ul',
        { class: 'gob__cifras poblacion__cifras' },
        cifra(t(`${v}.conexionMedia`), t('juego.regiones.sobreCien', { n: Math.round(media) })),
        cifra(t(`${v}.desde2010`), conSigno(cambio), tonoDe(cambio)),
        cifra(
          t(`${v}.enLaProduccion`),
          `${conSigno(Math.round(10000 * conexion.puesto) / 100)} %`,
          tonoDe(Math.round(10000 * conexion.puesto)),
        ),
        cifra(t(`${v}.empresas`), String(concesiones.length)),
      ),
      el(
        'section',
        { class: 'banco__panel', 'aria-label': t(`${v}.red`) },
        titulo(t(`${v}.red`)),
        ...(zonas.length > 1
          ? [
              mapa?.elemento ?? nota(t('juego.regiones.mapa.cargando')),
              laLeyenda(),
              laLista(
                zonas.map((id) => ({ region: id })),
                opciones,
                mirada.region,
                elegir,
              ),
            ]
          : []),
        ...(region !== undefined && k >= 0
          ? deUnaRegion(opciones, estado, region, [hoy[k]!, conexion.de2010[k]!], repintar)
          : [nota(t(`${v}.elige`))]),
      ),
      ...(concesiones.length > 0 ? [lasEmpresas(opciones, estado, concesiones, repintar)] : []),
      nota(t(`${v}.comoFunciona`)),
      el(
        'div',
        { class: 'gob__acciones' },
        el(
          'button',
          {
            type: 'button',
            class: 'boton',
            'data-ir': `${elementoDeMinisterio('transportes')}/infraestructuras`,
          },
          t('juego.obras.panorama.alMinisterio', { ministerio: nombreMinisterio('transportes') }),
        ),
        ...(verEnElMapa ? [boton(t('juego.obras.panorama.enElMapa'), verEnElMapa)] : []),
      ),
    );
  });
  return vista;
}

const laLeyenda = (): HTMLElement =>
  el(
    'ul',
    { class: 'redes-leyenda' },
    ...TIPOS_ENLACE.map((tipo) => el('li', { 'data-tipo': tipo }, el('i', {}), nombreInfra(tipo))),
    el('li', { 'data-como': 'obras' }, el('i', {}), t(`${v}.enObras`)),
  );

/** Lo de una región: sus enlaces con cada vecina y lo que tiene. */
function deUnaRegion(
  opciones: OpcionesPanorama,
  estado: EstadoInfra,
  region: string,
  [ahora, de2010]: [number, number],
  repintar: () => void,
): HTMLElement[] {
  const { partida } = opciones;
  const vecinas = vecinasDe(estado, region).sort((a, b) =>
    nombreZona(a.region, partida).localeCompare(nombreZona(b.region, partida), 'es'),
  );
  const cambio = redondo(ahora - de2010);
  const mirar = (que: TipoInfra, con?: string): void => {
    sonar('pestana');
    if (mirada.que === que && mirada.con === con) delete mirada.que;
    else mirada = { ...mirada, que, con };
    repintar();
  };
  const suyos = DE_REGION.filter(
    (tipo) =>
      tipo !== 'puertos' ||
      (porRegiones(estado, tipo)[zonasDe(estado).indexOf(region)]?.cap ?? 0) > 0,
  );
  return [
    el(
      'h4',
      { class: 'infra__elegida' },
      icono('transportes'),
      nombreZona(region, partida),
      el(
        'span',
        { class: 'gob__cuantos' },
        `${t(`${v}.dato`, { n: String(Math.round(ahora)) })}${cambio ? ` (${conSigno(cambio)})` : ''}`,
      ),
    ),
    ...(vecinas.length > 0
      ? [
          el(
            'table',
            { class: 'banco__tabla infra__tabla transporte__tabla' },
            el(
              'thead',
              {},
              el(
                'tr',
                {},
                el('th', { scope: 'col' }, t(`${v}.vecina`)),
                ...TIPOS_ENLACE.map((tipo) => el('th', { scope: 'col' }, nombreInfra(tipo))),
              ),
            ),
            el(
              'tbody',
              {},
              ...vecinas.map(({ region: con, enlace }) =>
                el(
                  'tr',
                  { 'data-vecina': con },
                  el(
                    'th',
                    { scope: 'row' },
                    nombreZona(con, partida),
                    el('small', {}, t(`${v}.km`, { n: enteros(enlace.km) })),
                  ),
                  ...TIPOS_ENLACE.map((tipo) => {
                    const obra = laObra(estado, tipo, region, con);
                    const hay = enlace.hay.includes(tipo);
                    const como = obra
                      ? 'obras'
                      : !hay
                        ? 'no'
                        : enlace.peajes.includes(tipo)
                          ? 'peaje'
                          : 'si';
                    return el(
                      'td',
                      {},
                      boton(t(`${v}.celda.${como}`), () => mirar(tipo, con), {
                        class: 'boton',
                        'aria-pressed': String(mirada.que === tipo && mirada.con === con),
                        'aria-label': `${nombreEnlace(tipo, region, con)}: ${t(`${v}.celda.${como}`)}`,
                        'data-foco': `enlace-${tipo}-${con}`,
                        ...(hay ? { 'data-hay': '' } : {}),
                        ...(obra ? { 'data-obras': '' } : {}),
                      }),
                    );
                  }),
                ),
              ),
            ),
          ),
        ]
      : [nota(t(`${v}.sinTierra`))]),
    botonesDePartes(
      Object.fromEntries(suyos.map((x) => [x, ICONO_INFRA[x]])) as Record<
        (typeof DE_REGION)[number],
        (typeof ICONO_INFRA)[TipoInfra]
      >,
      mirada.con ? null : ((mirada.que as (typeof DE_REGION)[number] | undefined) ?? null),
      { etiqueta: t(`${v}.enLaRegion`), de: nombreInfra },
      (tipo) => mirar(tipo),
    ),
    ...loQueSeMira(opciones, estado, region, repintar),
  ];
}
const laObra = (estado: EstadoInfra, tipo: TipoEnlace, a: string, b: string) =>
  estado.infraestructuras.obras.find(
    (o) => o.hasta && mismoEnlace({ a: o.region, b: o.hasta, tipo: o.tipo }, a, b, tipo),
  );

/** El formulario de lo que se ha pulsado. */
function loQueSeMira(
  opciones: OpcionesPanorama,
  estado: EstadoInfra,
  region: string,
  repintar: () => void,
): HTMLElement[] {
  const { que, con } = mirada;
  if (!que) return [];
  if (!esEnlace(que) || !con) {
    const suya = porRegiones(estado, que).find((r) => r.region === region);
    if (!suya || INFRA[que].enlace) return [];
    return suya.obra
      ? [tarjetaDeObra(opciones, estado, suya.obra, repintar, { conRegion: false })]
      : pedirObra(opciones, estado, que, suya, repintar);
  }
  const enlace = { tipo: que, a: region, b: con };
  const cabecera = el(
    'h4',
    { class: 'infra__elegida' },
    icono(ICONO_INFRA[que]),
    nombreEnlace(que, region, con),
  );
  const obra = laObra(estado, que, region, con);
  if (obra) return [tarjetaDeObra(opciones, estado, obra, repintar)];
  const suyo = vecinasDe(estado, region).find((x) => x.region === con)?.enlace;
  if (suyo?.peajes.includes(que)) return [cabecera, nota(t(`${v}.deEmpresa`))];
  return [
    cabecera,
    ...(suyo?.hay.includes(que)
      ? cerrarEnlace(opciones, estado, enlace, repintar)
      : pedirEnlace(opciones, estado, enlace, repintar)),
  ];
}

/** Lo que explotan las empresas: quién lo usa, hasta cuándo y qué se puede hacer. */
function lasEmpresas(
  { partida, decidir }: OpcionesPanorama,
  estado: EstadoInfra,
  concesiones: readonly Concesion[],
  repintar: () => void,
): HTMLElement {
  const mandar = (id: string, orden: 'rescatar' | 'dejar'): void => {
    sonar(orden === 'rescatar' ? 'presupuestoAprobado' : 'accionRetirada');
    decidir({ tipo: 'infraestructuras', accion: { tipo: 'peajes', id, orden } });
    repintar();
  };
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.empresas`) },
    titulo(t(`${v}.empresas`), concesiones.length),
    el(
      'ul',
      { class: 'transporte__empresas' },
      ...concesiones.map((c) => {
        const usan = usoDe(estado, c);
        return el(
          'li',
          { 'data-empresa': c.id, ...(c.crisis ? { 'data-crisis': '' } : {}) },
          el(
            'h4',
            {},
            icono(ICONO_INFRA[c.tipo]),
            c.hasta
              ? nombreEnlace(c.tipo, c.region, c.hasta)
              : `${nombreInfra(c.tipo)} · ${nombreZona(c.region, partida)}`,
          ),
          el(
            'ul',
            { class: 'gob__cifras' },
            cifra(
              t(`${v}.usan`),
              porCiento(usan),
              usan < transporte.peajes.quiebra ? 'mal' : undefined,
            ),
            cifra(t(`${v}.hasta`), formatearMes(c.acaba)),
            cifra(t(`${v}.cuestaRescatar`), dolares(costeDeRescatar(c, partida.fecha))),
          ),
          ...(c.crisis
            ? [
                nota(
                  t(`${v}.crisis`, {
                    fecha: formatearMes(sumarMeses(c.crisis, transporte.peajes.espera)),
                  }),
                ),
              ]
            : []),
          el(
            'div',
            { class: 'gob__acciones' },
            ...(['rescatar', ...(c.crisis ? (['dejar'] as const) : [])] as const).map((orden) =>
              boton(
                t(`${v}.ordenes.${orden}`, { puntos: puntos(gustoDePeajes(estado, c, orden)) }),
                () => mandar(c.id, orden),
                { 'data-foco': `empresa-${c.id}-${orden}` },
              ),
            ),
          ),
        );
      }),
    ),
  );
}
