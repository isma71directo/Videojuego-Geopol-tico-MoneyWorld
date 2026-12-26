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
import {
  colaDe,
  conInfraestructuras,
  gastoAlAnio,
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
  zonasDe,
  type InfraRegional,
  type ObraInfra,
  type TipoInfra,
} from '../sim/infraestructuras';
import { sumarMeses } from '../sim/efectos';
import { conEnergia, riosLibres } from '../sim/energia';
import type { TipoCentral } from '../sim/energia-2010';
import {
  condicionesDeCierre,
  condicionesDeObra,
  conOtroSitio as uneDosSitios,
  disgustoDeCancelar,
  impedimentoNueva,
  maximoDeCierre,
  maximoDeObra,
  mesesDeRetraso,
  plazasDeUno,
  recursoEn,
  riesgosDe,
  trasLaObra,
  type AccionObra,
  type OrdenObra,
  type PedidoObra,
} from '../sim/obras-publicas';
import { esDeCombustible, esGasoducto } from '../sim/obras-gas';
import { MINISTERIOS, type Ministerio } from '../sim/presupuesto';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  botonesDePartes,
  cambioPorCiento,
  cifra,
  nota,
  porCiento,
  puntos,
  tonoDe,
} from './gobierno-piezas';
import { conUnPaisQueVende } from './gasoducto-vista';
import { conSigno } from './hechos-vista';
import {
  cuantasInfra,
  ICONO_INFRA,
  nombreEnlace,
  nombreInfra,
  porMwh,
  potencia,
  teravatios,
  unidadInfra,
} from './nombres-infraestructuras';
import { conUnaVecina, puedeEmpresa, quienPaga } from './enlaces-vista';
import { conOtroSitio } from './linea-vista';
import { loQueNota } from './obras-casas-agua';
import { esLinea } from '../sim/obras-red';
import { esEnlace, loHariaUnaEmpresa } from '../sim/transporte';
import { nombreMinisterio } from './nombres-gobierno';
import { deAa, eleccion, meses, nombreZona, redondo, type OpcionesObras } from './obras-piezas';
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
  /** Que la haga una empresa a cambio de peajes. */
  paga?: boolean;
}
let pedido: Pedido = { hacer: 'reparar', edificios: 1, ritmo: 'normal' };
/** Al elegir una región donde lo normal es hacer algo nuevo (vivienda y agua: Fase 49). */
export function prepararObraNueva(): void {
  pedido = { hacer: 'construir', edificios: 1, ritmo: 'normal' };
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
  // (Un enlace se hace con una región vecina: en su sitio, se elige con cuál.)
  if (uneDosSitios(tipo) && pedido.hacer !== 'reparar') pedido.hacer = 'construir';
  // (Donde no hay nada, solo se puede construir.)
  const nada = !(suya.cap > 0);
  if (nada) pedido.hacer = 'construir';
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
          ...(loQueNota(estado, tipo, region, -c.plazas, partida.fecha) ??
            loQueCambia(suya, tras, tipo)),
          ...(c.indemniza
            ? [cifra(t('juego.energia.indemniza'), dolares(c.indemniza), 'mal')]
            : []),
          cifra(t(`${v}.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
        ),
        nota(t(INFRA[tipo].central ? 'juego.energia.notaCerrar' : `${v}.notaCerrar`)),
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
      ...(pedido.paga && puedeEmpresa(tipo) ? { paga: 'empresa' } : {}),
    };
    const c = condicionesDeObra(estado, hacer, p);
    const tras = trasLaObra(estado, hacer, tipo, region, c.plazas, p.ritmo);
    const dura = Math.ceil(
      c.meses / (obras.ritmos[p.ritmo].avanza * fondosParaObras(estado, tipo)),
    );
    const riesgo = riesgosDe(estado, { tipo, ritmo: p.ritmo }, partida.fecha);
    // (La probabilidad de que pase alguna vez mientras dura.)
    const alguna = (n: number): number => 1 - (1 - n) ** dura;
    const sinEmpresa = p.paga && !loHariaUnaEmpresa(estado, tipo, tras.region.llenas);
    cuerpo.replaceChildren(
      ...(puedeEmpresa(tipo)
        ? [
            quienPaga(p.paga ? 'empresa' : 'estado', (x) => {
              pedido = { ...pedido, paga: x === 'empresa' };
              pintar();
            }),
          ]
        : []),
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
        cifra(t(`${v}.coste`), p.paga ? t('juego.transporte.pagaEmpresa') : dolares(c.coste)),
        cifra(t(`${v}.acaba`), formatearMes(sumarMeses(partida.fecha, dura))),
        INFRA[tipo].central
          ? cifra(t('juego.energia.nuevaPotencia'), `+${potencia(c.plazas)}`, 'bien')
          : cifra(t(`${v}.plazas`, { unidad: unidadInfra(tipo) }), `+${enteros(c.plazas)}`, 'bien'),
        ...elRecurso(estado, tipo, region),
        ...(loQueNota(estado, tipo, region, c.plazas, partida.fecha) ??
          loQueCambia(suya, tras, tipo)),
        INFRA[tipo].central
          ? cifra(
              t(`juego.energia.${c.mantener > 0 ? 'costara' : 'dara'}`),
              t(`${v}.alAnio`, { n: dolares(Math.abs(c.mantener)) }),
              c.mantener > 0 ? 'mal' : 'bien',
            )
          : cifra(t(`${v}.mantener`), t(`${v}.alAnio`, { n: dolares(p.paga ? 0 : c.mantener) })),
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
      sinEmpresa
        ? nota(t(`${v}.impide.sinEmpresa`))
        : empezar({ tipo: hacer, ...p }, t(`${v}.empezar`)),
    );
  };

  const alElegir = (nuevo: QueHacer): void => {
    sonar('pestana');
    pedido = { ...pedido, hacer: nuevo, edificios: 1 };
    repintar();
  };
  const partes = botonesDePartes(
    (nada
      ? { construir: QUE_HACER.construir }
      : uneDosSitios(tipo)
        ? { reparar: QUE_HACER.reparar, construir: QUE_HACER.construir }
        : QUE_HACER) as typeof QUE_HACER,
    hacer,
    { etiqueta: t(`${v}.queHacer`), de: (x) => t(`${v}.hacer.${x}`) },
    alElegir,
  );
  if (hacer === 'reparar') {
    pintar();
    return [partes, cuerpo];
  }
  if (esLinea(tipo) && conEnergia(estado)) {
    return [partes, ...conOtroSitio({ partida, decidir }, estado, region, repintar)];
  }
  if (esGasoducto(tipo)) {
    return [partes, ...conUnPaisQueVende({ partida, decidir }, estado, region, repintar)];
  }
  if (esEnlace(tipo))
    return [partes, ...conUnaVecina({ partida, decidir }, estado, tipo, region, repintar)];
  const impide =
    hacer === 'cerrar'
      ? impedimentoObra(estado, tipo, region)
      : impedimentoNueva(estado, tipo, region);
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
    etiqueta: t(`${v}.${INFRA[tipo].red ? 'cuanto' : 'cuantos'}.${hacer}`),
    ayuda: INFRA[tipo].central
      ? t('juego.energia.cadaUna', { n: potencia(plazasDeUno(estado, tipo)) })
      : t(`${v}.cuantos.ayuda`, {
          n: enteros(plazasDeUno(estado, tipo)),
          unidad: unidadInfra(tipo),
        }),
    min: 1,
    max: maximo,
    paso: maximo > 200 ? 10 : 1,
    valor: pedido.edificios,
    formato: (n) => (INFRA[tipo].red ? cuantasInfra(tipo, n) : enteros(n)),
    alCambiar: (n) => {
      pedido = { ...pedido, edificios: n };
      pintar();
    },
  });
  cuantos.control.dataset.foco = 'obra-cuantos';
  return [partes, cuantos.elemento, cuerpo];
}

/** El viento, el sol o los ríos de la región de una central. */
function elRecurso(estado: EstadoInfra, tipo: TipoInfra, region: string): HTMLElement[] {
  if (tipo === 'hidraulica') {
    const libres = riosLibres(estado)[zonasDe(estado).indexOf(region)] ?? 0;
    return [cifra(t('juego.energia.recurso.hidraulica'), potencia(libres))];
  }
  if (tipo !== 'eolica' && tipo !== 'solar') return [];
  const da = recursoEn(estado, tipo, region) - 1;
  return [cifra(t(`juego.energia.recurso.${tipo}`), cambioPorCiento(da), tonoDe(redondo(10 * da)))];
}
/** Lo que produce ese tipo, lo que cuesta la electricidad y lo que se puede producir: antes y después. */
function loQueCambiaLaLuz(
  [antes, tras]: NonNullable<ReturnType<typeof trasLaObra>['energia']>,
  tipo: TipoCentral,
): HTMLElement[] {
  const falta = redondo(tras.falta - antes.falta);
  return [
    cifra(
      t('juego.energia.produce', { tipo: nombreInfra(tipo) }),
      deAa(teravatios(antes.genera[tipo]), teravatios(tras.genera[tipo])),
    ),
    cifra(
      t('juego.energia.cuesta'),
      deAa(porMwh(antes.coste), porMwh(tras.coste)),
      tonoDe(redondo(antes.coste - tras.coste)),
    ),
    cifra(
      t('juego.energia.margen'),
      deAa(porCiento(antes.margen), porCiento(tras.margen)),
      tras.margen < 1 ? 'mal' : undefined,
    ),
    ...(falta || tras.falta > 0.01
      ? [
          cifra(
            t('juego.energia.falta'),
            deAa(teravatios(antes.falta), teravatios(tras.falta)),
            tonoDe(-falta),
          ),
        ]
      : []),
  ];
}
/** La ocupación, el estado y la calidad: antes y después. */
function loQueCambia(
  antes: InfraRegional,
  { region: despues, servicio, conexion, energia }: ReturnType<typeof trasLaObra>,
  tipo: TipoInfra,
): HTMLElement[] {
  if (energia) return loQueCambiaLaLuz(energia, tipo as TipoCentral);
  if (esDeCombustible(tipo)) return [];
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
    ...(conexion
      ? [
          cifra(
            t('juego.transporte.conexion'),
            deAa(String(Math.round(conexion[0])), String(Math.round(conexion[1]))),
            tonoDe(redondo(conexion[1] - conexion[0])),
          ),
        ]
      : []),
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
  o.hasta
    ? nombreEnlace(o.tipo, o.region, o.hasta)
    : t(`${v}.titulos.${o.clase}`, { cuantos: cuantasInfra(o.tipo, o.edificios) });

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
        conRegion && !o.hasta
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
        o.paga
          ? cifra(t(`${v}.coste`), t('juego.transporte.pagaEmpresa'))
          : cifra(t(`${v}.gastado`), `${dolares(o.gastado)} / ${dolares(o.coste)}`),
        ...(deMas > 0 ? [cifra(t(`${v}.deMas`), `+${dolares(deMas)}`, 'mal')] : []),
        cifra(
          t(`${v}.empleos`),
          enteros(empleosDe(estado, situacion === 'obras' ? gastoAlAnio(estado, o) : 0)),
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
