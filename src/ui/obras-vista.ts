/**
 * Las obras (Fase 43): pedir una en una región (reparar, construir, ampliar o cerrar), con lo que cuesta, lo que
 * tarda y lo que cambia; y la cola de cada ministerio, con su maqueta, sus retrasos y sus sobrecostes.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { maquetaObra, type MomentoObra } from '../av/maqueta-obra';
import { formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/infraestructuras.json';
import obras from '../sim/config/obras-publicas.json';
import { gustoDeReparar, type EstadoInfra } from '../sim/decidir-infraestructuras';
import type { AccionGobierno } from '../sim/gobierno';
import {
  colaDe,
  conInfraestructuras,
  costeAlAnio,
  costeDeLasObras,
  costeDeReparar,
  empleosDe,
  fondosParaObras,
  impedimentoObra,
  impedimentoReparar,
  INFRA,
  mesesQueFaltan,
  obrasEnMarcha,
  parteHecha,
  tiposDe,
  type InfraRegional,
  type ObraInfra,
  type TipoInfra,
} from '../sim/infraestructuras';
import { sumarMeses } from '../sim/efectos';
import {
  condicionesDeCierre,
  condicionesDeObra,
  disgustoDeCancelar,
  maximoDeCierre,
  maximoDeObra,
  mesesDeRetraso,
  plazasDeUno,
  riesgosDe,
  trasLaObra,
  type AccionObra,
  type OrdenObra,
  type PedidoObra,
} from '../sim/obras-publicas';
import type { Partida } from '../sim/partida';
import { MINISTERIOS, type Ministerio } from '../sim/presupuesto';
import { nombreRegion } from '../sim/regiones';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, botonesDePartes, cifra, nota, porCiento, puntos, tonoDe } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { cuantasInfra, ICONO_INFRA, unidadInfra } from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { elementoDeMinisterio, iconoElemento } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/deuda-tesoro.css';
import './estilos/gobierno.css';
import './estilos/poblacion.css';
import './estilos/regiones.css';
import './estilos/infraestructuras.css';
import './estilos/obras.css';

const v = 'juego.obras';

export interface OpcionesObras {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** El nombre de una región; sin regiones, el del país. */
export const nombreZona = (region: string, partida: Partida): string =>
  region ? nombreRegion(region) : nombrePais(partida.jugador.paisId);

// ── Pedir una obra ──

const QUE_HACER = {
  reparar: 'mantenimiento',
  construir: 'grua',
  ampliar: 'ampliar',
  cerrar: 'reducir',
} as const satisfies Record<string, NombreIcono>;
type QueHacer = keyof typeof QUE_HACER;

/** Lo que se está preparando. */
interface Pedido {
  hacer: QueHacer;
  edificios: number;
  ritmo: PedidoObra['ritmo'];
}
let pedido: Pedido = { hacer: 'reparar', edificios: 1, ritmo: 'normal' };

const meses = (n: number): string =>
  n === 1 ? t(`${v}.unMes`) : t('juego.infraestructuras.meses', { n: String(n) });

/** Dos o tres opciones en una fila. */
function eleccion<P extends string>(
  nombre: string,
  opciones: readonly P[],
  actual: P,
  de: (p: P) => string,
  alElegir: (p: P) => void,
): HTMLElement {
  return el(
    'div',
    { class: 'obras__eleccion', role: 'group', 'aria-label': nombre },
    el('span', {}, nombre),
    ...opciones.map((p) =>
      boton(
        de(p),
        () => {
          sonar('pestana');
          alElegir(p);
        },
        { 'aria-pressed': String(p === actual), 'data-foco': `obra-${p}` },
      ),
    ),
  );
}

/** El formulario para pedir una obra (o un cierre) en una región. */
export function pedirObra(
  { partida, decidir }: OpcionesObras,
  estado: EstadoInfra,
  tipo: TipoInfra,
  suya: InfraRegional,
  repintar: () => void,
): HTMLElement[] {
  const { region } = suya;
  const { hacer } = pedido;
  const cuerpo = el('div', { class: 'obras__pedido' });
  const mandar = (accion: AccionObra | { tipo: 'reparar'; que: TipoInfra; region: string }) => {
    sonar(accion.tipo === 'cerrar' ? 'accionRetirada' : 'obraEmpieza');
    decidir({ tipo: 'infraestructuras', accion });
    pedido = { ...pedido, edificios: 1 };
    repintar();
  };
  const empezar = (accion: Parameters<typeof mandar>[0], texto: string): HTMLElement =>
    el(
      'div',
      { class: 'gob__acciones' },
      boton(texto, () => mandar(accion), {
        class: 'boton boton--principal',
        'data-foco': 'obra-empezar',
      }),
    );

  const pintar = (): void => {
    if (hacer === 'reparar') {
      const impide = impedimentoReparar(estado, tipo, region);
      if (impide) {
        cuerpo.replaceChildren(nota(t(`${v}.impide.${impide}`, { n: String(obras.cola.maximo) })));
        return;
      }
      const { coste, meses: dura } = costeDeReparar(estado, tipo, region);
      const [alEmpezar, alAcabar] = gustoDeReparar(estado, tipo, region);
      cuerpo.replaceChildren(
        el(
          'ul',
          { class: 'gob__cifras' },
          cifra(t(`${v}.coste`), dolares(coste)),
          cifra(t(`${v}.dura`), meses(dura)),
          cifra(t(`${v}.estado`), `${Math.round(suya.estado)} → ${config.reparar.deja}`, 'bien'),
          cifra(t(`${v}.empleos`), enteros(empleosDe(estado, (12 * coste) / dura))),
          cifra(t(`${v}.popularidad`), conSigno(redondo(alEmpezar + alAcabar)), 'bien'),
        ),
        nota(t(`${v}.cierraMientras`, { parte: porCiento(config.reparar.cierra) })),
        empezar({ tipo: 'reparar', que: tipo, region }, t(`${v}.empezar`)),
      );
      return;
    }
    if (hacer === 'cerrar') {
      const c = condicionesDeCierre(estado, tipo, region, pedido.edificios);
      const tras = trasLaObra(estado, 'cerrar', tipo, region, c.plazas);
      cuerpo.replaceChildren(
        el(
          'ul',
          { class: 'gob__cifras' },
          cifra(t(`${v}.ahorro`), t(`${v}.alAnio`, { n: dolares(c.ahorra) }), 'bien'),
          ...loQueCambia(suya, tras, tipo),
          cifra(t(`${v}.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
        ),
        nota(t(`${v}.notaCerrar`)),
        empezar(
          { tipo: 'cerrar', que: tipo, region, edificios: c.edificios },
          t(`${v}.cerrar`, { cuantos: cuantasInfra(tipo, c.edificios) }),
        ),
      );
      return;
    }
    const p: PedidoObra = {
      que: tipo,
      region,
      edificios: pedido.edificios,
      ritmo: pedido.ritmo,
    };
    const c = condicionesDeObra(estado, hacer, p);
    const tras = trasLaObra(estado, hacer, tipo, region, c.plazas, p.ritmo);
    const dura = Math.ceil(
      c.meses / (obras.ritmos[p.ritmo].avanza * fondosParaObras(estado, tipo)),
    );
    const riesgo = riesgosDe(estado, { tipo, ritmo: p.ritmo }, partida.fecha);
    // (La probabilidad de que pase alguna vez mientras dura.)
    const alguna = (n: number): number => 1 - (1 - n) ** dura;
    cuerpo.replaceChildren(
      eleccion(
        t(`${v}.ritmo`),
        ['normal', 'rapida'] as const,
        p.ritmo,
        (x) => t(`${v}.ritmos.${x}`),
        (x) => {
          pedido = { ...pedido, ritmo: x };
          pintar();
        },
      ),
      nota(t(`${v}.notaRitmo.${p.ritmo}`)),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${v}.coste`), dolares(c.coste)),
        cifra(t(`${v}.acaba`), formatearMes(sumarMeses(partida.fecha, dura))),
        cifra(t(`${v}.plazas`, { unidad: unidadInfra(tipo) }), `+${enteros(c.plazas)}`, 'bien'),
        ...loQueCambia(suya, tras, tipo),
        cifra(t(`${v}.mantener`), t(`${v}.alAnio`, { n: dolares(c.mantener) })),
        cifra(t(`${v}.empleos`), enteros(empleosDe(estado, (12 * c.coste) / dura))),
        cifra(
          t(`${v}.popularidad`),
          conSigno(redondo(c.popularidad[0] + c.popularidad[1])),
          tonoDe(c.popularidad[0] + c.popularidad[1]),
        ),
      ),
      el(
        'ul',
        { class: 'gob__cifras obras__riesgos' },
        cifra(t(`${v}.riesgos.retraso`), porCiento(alguna(riesgo.retraso))),
        cifra(t(`${v}.riesgos.sobrecoste`), porCiento(alguna(riesgo.sobrecoste))),
        cifra(t(`${v}.riesgos.corrupcion`), porCiento(alguna(riesgo.corrupcion))),
      ),
      empezar({ tipo: hacer, ...p }, t(`${v}.empezar`)),
    );
  };

  const alElegir = (nuevo: QueHacer): void => {
    sonar('pestana');
    pedido = { ...pedido, hacer: nuevo, edificios: 1 };
    repintar();
  };
  const partes = botonesDePartes(
    QUE_HACER,
    hacer,
    { etiqueta: t(`${v}.queHacer`), de: (x) => t(`${v}.hacer.${x}`) },
    alElegir,
  );
  if (hacer === 'reparar') {
    pintar();
    return [partes, cuerpo];
  }
  const impide = impedimentoObra(estado, tipo, region);
  if (impide) return [partes, nota(t(`${v}.impide.${impide}`, { n: String(obras.cola.maximo) }))];
  const maximo =
    hacer === 'cerrar'
      ? maximoDeCierre(estado, tipo, region)
      : maximoDeObra(estado, hacer, tipo, region);
  if (maximo < 1) return [partes, nota(t(`${v}.impide.pocos`))];
  pedido.edificios = Math.min(pedido.edificios, maximo);
  pintar();
  if (maximo === 1) return [partes, cuerpo];
  const cuantos = crearDeslizador({
    etiqueta: t(`${v}.cuantos.${hacer}`),
    ayuda: t(`${v}.cuantos.ayuda`, {
      n: enteros(plazasDeUno(estado, tipo)),
      unidad: unidadInfra(tipo),
    }),
    min: 1,
    max: maximo,
    paso: maximo > 200 ? 10 : 1,
    valor: pedido.edificios,
    formato: enteros,
    alCambiar: (n) => {
      pedido = { ...pedido, edificios: n };
      pintar();
    },
  });
  cuantos.control.dataset.foco = 'obra-cuantos';
  return [partes, cuantos.elemento, cuerpo];
}
const redondo = (n: number): number => Math.round(10 * n) / 10;

/** La ocupación, el estado y la calidad: antes y después. */
function loQueCambia(
  antes: InfraRegional,
  { region: despues, servicio }: ReturnType<typeof trasLaObra>,
  tipo: TipoInfra,
): HTMLElement[] {
  const deAa = (a: string, b: string): string => (a === b ? a : `${a} → ${b}`);
  return [
    cifra(
      t('juego.infraestructuras.cifras.uso'),
      deAa(porCiento(antes.llenas), porCiento(despues.llenas)),
      Math.max(1, despues.llenas) > Math.max(1, antes.llenas) + 0.005 ? 'mal' : undefined,
    ),
    cifra(
      t(`${v}.estado`),
      deAa(String(Math.round(antes.estado)), String(Math.round(despues.estado))),
      tonoDe(Math.round(despues.estado) - Math.round(antes.estado)),
    ),
    ...(servicio
      ? [
          cifra(
            t('juego.infraestructuras.cifras.servicio', {
              ministerio: nombreMinisterio(INFRA[tipo].ministerio),
            }),
            conSigno(servicio),
            tonoDe(servicio),
          ),
        ]
      : []),
  ];
}

// ── Una obra ──

export type SituacionObra = 'caso' | 'parada' | 'espera' | 'contrata' | 'obras';
/** En qué está una obra. */
export function situacionDe(estado: EstadoInfra, o: ObraInfra): SituacionObra {
  if (o.caso) return 'caso';
  if (o.ritmo === 'parada') return 'parada';
  if (!obrasEnMarcha(estado.infraestructuras).has(o)) return 'espera';
  return (o.tramite ?? 0) > 0 ? 'contrata' : 'obras';
}
const MOMENTO: Readonly<Record<SituacionObra, MomentoObra>> = {
  caso: 'parada',
  parada: 'parada',
  espera: 'solar',
  contrata: 'parada',
  obras: 'obras',
};
export const tituloDeObra = (o: ObraInfra): string =>
  t(`${v}.titulos.${o.clase}`, { cuantos: cuantasInfra(o.tipo, o.edificios) });

/** Una obra con su maqueta, su avance, lo que ha salido mal y lo que se puede ordenar. */
export function tarjetaDeObra(
  { partida, decidir }: OpcionesObras,
  estado: EstadoInfra,
  o: ObraInfra,
  repintar: () => void,
  { conRegion = true }: { conRegion?: boolean } = {},
): HTMLElement {
  const situacion = situacionDe(estado, o);
  const faltan = mesesQueFaltan(estado, o);
  const acaba = faltan === null ? null : sumarMeses(partida.fecha, faltan);
  const tarde = acaba && o.prevista ? mesesDeRetraso(o.prevista, acaba) : 0;
  const hecho = parteHecha(o);
  const deMas = (o.problemas ?? []).reduce((n, x) => n + (x.coste ?? 0), 0);
  const cola = colaDe(estado.infraestructuras, INFRA[o.tipo].ministerio);
  const mandar = (orden: OrdenObra): void => {
    sonar(
      orden === 'cancelar'
        ? 'accionRetirada'
        : orden === 'cambiar'
          ? 'accionIntervencion'
          : 'pestana',
    );
    decidir({ tipo: 'infraestructuras', accion: { tipo: 'obra', id: o.id, orden } });
    repintar();
  };
  const orden = (cual: OrdenObra, texto: string = cual, datos = {}): HTMLElement =>
    boton(t(`${v}.ordenes.${texto}`, datos), () => mandar(cual), {
      class: 'boton obras__orden',
      'data-foco': `${o.id}-${cual}`,
    });
  const ritmo = o.ritmo ?? 'normal';
  const barra = el('span', { class: 'regiones__avance' }, el('i', {}));
  barra.style.setProperty('--parte', String(hecho));
  return el(
    'article',
    { class: 'obras__obra', 'data-obra': o.id, 'data-situacion': situacion },
    maquetaObra(o.tipo, hecho, MOMENTO[situacion]),
    el(
      'div',
      { class: 'obras__datos' },
      el(
        'h4',
        {},
        icono(ICONO_INFRA[o.tipo]),
        conRegion
          ? t(`${v}.enRegion`, {
              obra: tituloDeObra(o),
              region: nombreZona(o.region, partida),
            })
          : tituloDeObra(o),
      ),
      el(
        'p',
        { class: 'obras__situacion' },
        el('strong', {}, t(`${v}.situaciones.${situacion}`)),
        el('span', {}, porCiento(hecho)),
      ),
      barra,
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(
          t(`${v}.acaba`),
          acaba ? formatearMes(acaba) : t(`${v}.sinFecha`),
          tarde > 0 ? 'mal' : undefined,
        ),
        ...(tarde > 0 ? [cifra(t(`${v}.retraso`), meses(tarde), 'mal')] : []),
        cifra(t(`${v}.gastado`), `${dolares(o.gastado)} / ${dolares(o.coste)}`),
        ...(deMas > 0 ? [cifra(t(`${v}.deMas`), `+${dolares(deMas)}`, 'mal')] : []),
        cifra(
          t(`${v}.empleos`),
          enteros(empleosDe(estado, situacion === 'obras' ? costeAlAnio(estado, o) : 0)),
        ),
      ),
      ...(o.problemas?.length
        ? [
            el(
              'ul',
              { class: 'obras__problemas' },
              ...o.problemas.map((x) =>
                el(
                  'li',
                  { 'data-problema': x.tipo },
                  t(`${v}.problemas.${x.tipo}`, {
                    fecha: formatearMes(x.fecha),
                    meses: meses(x.meses ?? 0),
                    dinero: dolares(x.coste ?? 0),
                  }),
                ),
              ),
            ),
          ]
        : []),
      ...(situacion === 'caso' ? [elCaso(o, orden)] : []),
      el(
        'div',
        { class: 'gob__acciones' },
        ...(cola[0] !== o && cola.length > 1 ? [orden('primera')] : []),
        ...(situacion === 'caso'
          ? []
          : ritmo === 'parada'
            ? [orden('normal', 'reanudar')]
            : [ritmo === 'rapida' ? orden('normal') : orden('rapida'), orden('parada')]),
        orden('cancelar', 'cancelar', { puntos: puntos(disgustoDeCancelar(estado, o)) }),
      ),
    ),
  );
}
/** Un caso de corrupción: seguir con la misma empresa o volver a contratar. */
const elCaso = (o: ObraInfra, orden: (cual: OrdenObra, texto?: string) => HTMLElement) => {
  const caso = o.problemas?.findLast((x) => x.tipo === 'corrupcion');
  return el(
    'div',
    { class: 'obras__caso' },
    nota(
      t(`${v}.caso`, {
        dinero: dolares(obras.corrupcion.recupera * (caso?.coste ?? 0)),
        meses: meses(obras.corrupcion.tramite),
        espera: meses(obras.corrupcion.espera),
      }),
    ),
    el('div', { class: 'gob__acciones' }, orden('seguir'), orden('cambiar')),
  );
};

// ── Todas las obras ──

export function vistaObras(opciones: OpcionesObras): VistaRefrescable {
  const { partida } = opciones;
  const vista = crearVista('banco poblacion obras', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conInfraestructuras(estado)) {
      elemento.replaceChildren(nota(t('juego.infraestructuras.sinDatos')));
      return;
    }
    const { infraestructuras: i } = estado;
    const repintar = (): void => vista.actualizar();
    const marchan = obrasEnMarcha(i);
    const alAnio = costeDeLasObras(estado);
    const conObras = MINISTERIOS.filter((m) => colaDe(i, m).length > 0);
    elemento.replaceChildren(
      el(
        'ul',
        { class: 'gob__cifras poblacion__cifras' },
        cifra(t(`${v}.cifras.marchan`), String(marchan.size)),
        cifra(t(`${v}.cifras.esperan`), String(i.obras.length - marchan.size)),
        cifra(t(`${v}.cifras.gasto`), dolares(alAnio)),
        cifra(t(`${v}.empleos`), enteros(empleosDe(estado, alAnio))),
      ),
      ...(conObras.length === 0 ? [nota(t(`${v}.ninguna`))] : []),
      ...conObras.map((m) => deUnMinisterio(opciones, estado, m, repintar)),
      nota(t(`${v}.comoFunciona`, { n: String(obras.cola.aLaVez) })),
    );
  });
  return vista;
}
function deUnMinisterio(
  opciones: OpcionesObras,
  estado: EstadoInfra,
  ministerio: Ministerio,
  repintar: () => void,
): HTMLElement {
  const cola = colaDe(estado.infraestructuras, ministerio);
  const fondos = fondosParaObras(estado, tiposDe(ministerio)[0]!);
  return el(
    'section',
    { class: 'banco__panel', 'data-ministerio': ministerio },
    el(
      'h3',
      { class: 'panel-pais__apartado gob__titulo' },
      icono(iconoElemento(elementoDeMinisterio(ministerio)) ?? 'infraestructuras'),
      nombreMinisterio(ministerio),
      el('span', { class: 'gob__cuantos' }, String(cola.length)),
    ),
    ...(fondos < 0.95 ? [nota(t(`${v}.faltaDinero`, { parte: porCiento(fondos) }))] : []),
    ...cola.map((o) => tarjetaDeObra(opciones, estado, o, repintar)),
  );
}
