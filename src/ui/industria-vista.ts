/**
 * Economía › Sectores y empresas › Planes industriales (Fase 53): los que están en marcha, con lo que llevan gastado y conseguido, y
 * el formulario para lanzar otro. Antes de aprobarlo se ve lo que cuesta, cómo puede salir y por qué, y qué votaría el Parlamento.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga, formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/industria.json';
import medidas from '../sim/config/medidas.json';
import {
  costeDeReforzar,
  preverPlan,
  preverVotoIndustria,
  type AccionIndustria,
  type PrevisionPlan,
} from '../sim/decidir-industria';
import type { ResultadoLey } from '../sim/decisiones-ia';
import {
  avanceDe,
  candidatos,
  CLASES_PLAN,
  comoVa,
  dondeEsta,
  empleosDelPlan,
  enMarcha,
  impideIndustria,
  mejorRegion,
  notaDeRegion,
  RAMAS_CON_PLAN,
  resultadoDe,
  seSabe,
  type ClasePlan,
  type PidePlan,
  type PlanIndustrial,
} from '../sim/industria';
import { zonasDe } from '../sim/infraestructuras';
import { diaDeVotacion, industriaEnTramite } from '../sim/medidas';
import type { Partida } from '../sim/partida';
import { conRamas, sitioDeRama, valoresDeRamas, type ConRamas, type Rama } from '../sim/ramas';
import { TAMANOS_PLAN, type TamanoPlan } from '../sim/regiones';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  barraDeResultados,
  boton,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { loQueQuiere, nombreClase, nombreTamano } from './nombres-industria';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';
import { eleccion, nombreZona } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { previsionVoto } from './parlamento-vista';
import { elMapa } from './tabla-regional';
import { listaDeTramites } from './tramites-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/recursos.css';
import './estilos/sectores.css';
import './estilos/industria.css';

const v = 'juego.industria';
const RESULTADOS: readonly ResultadoLey[] = ['bien', 'regular', 'mal'];
const TONO = { bien: 'bien', regular: 'medio', mal: 'mal' } as const;
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });
export const ICONO_CLASE = {
  moderniza: 'maquina',
  crea: 'cohete',
  reconvierte: 'reconvertir',
} as const satisfies Record<ClasePlan, NombreIcono>;

interface Mirada {
  partida: string;
  clase: ClasePlan;
  tamano: TamanoPlan;
  rama?: Rama;
  region?: string;
  /** El plan que se está a punto de cancelar. */
  cancela?: string;
}
const alEmpezar = (partida: Partida): Mirada => ({
  partida: partida.id,
  clase: 'moderniza',
  tamano: 'mediano',
});
let mirada: Mirada = { partida: '', clase: 'moderniza', tamano: 'mediano' };
/** Deja preparado un plan para un sector (al llegar desde otra pantalla). */
export function pensarPlan(partida: Partida, rama: Rama, clase?: ClasePlan): void {
  const estado = partida.paises[partida.jugador.paisId];
  const parte = conRamas(estado)
    ? valoresDeRamas(partida.jugador.paisId, estado)[sitioDeRama(rama)]! / estado.economia.pib
    : 1;
  const suya = clase ?? (parte < config.clases.moderniza.desde ? 'crea' : 'moderniza');
  mirada = { ...alEmpezar(partida), rama, clase: suya };
}

interface Contexto {
  opciones: OpcionesPanorama;
  partida: Partida;
  pais: string;
  estado: ConRamas;
  repintar: () => void;
  mandar: (accion: AccionIndustria) => void;
}

export function vistaIndustria(opciones: OpcionesPanorama): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = alEmpezar(partida);
  const vista = crearVista('banco poblacion infra recursos sectores industria', (elemento) => {
    const pais = partida.jugador.paisId;
    const estado = partida.paises[pais];
    if (!conRamas(estado)) {
      elemento.replaceChildren(nota(t(`${v}.sinSectores`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const contexto: Contexto = {
      opciones,
      partida,
      pais,
      estado,
      repintar,
      mandar: (accion) => {
        opciones.decidir({ tipo: 'industria', accion });
        repintar();
      },
    };
    elemento.replaceChildren(
      lasCifras(contexto),
      losPlanes(contexto),
      ...elTramite(contexto),
      elNuevo(contexto),
      ...losCierres(contexto),
      ...losAcabados(contexto),
    );
  });
  return vista;
}

const lugarDelPlan = ({ region, tamano, hasta }: PlanIndustrial, partida: Partida): string =>
  t(`${v}.${region ? 'lugar' : 'lugarSin'}`, {
    region: region ? nombreZona(region, partida) : '',
    tamano: nombreTamano(tamano),
    fecha: formatearMes(hasta),
  });

// ── Los que hay ──

function lasCifras({ estado, pais }: Contexto): HTMLElement {
  const planes = enMarcha(estado);
  const { nivelPrecios } = estado.economia;
  const coste = planes.reduce((n, p) => n + p.anual, 0) * nivelPrecios;
  const empleos = (estado.ramas.planes ?? [])
    .filter((p) => p.clase !== 'reconvierte')
    .reduce((n, p) => n + empleosDelPlan(estado, pais, p), 0);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.cifras.marcha`), `${planes.length} / ${config.maximo}`),
    ...(coste ? [cifra(t(`${v}.cifras.coste`), dolares(coste))] : []),
    ...(empleos ? [cifra(t(`${v}.cifras.empleos`), enteros(empleos), 'bien')] : []),
  );
}

function losPlanes(contexto: Contexto): HTMLElement {
  const planes = enMarcha(contexto.estado);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'marcha' },
    titulo(t(`${v}.marcha`), planes.length),
    planes.length
      ? el('ul', { class: 'industria__planes' }, ...planes.map((p) => unPlan(contexto, p)))
      : nota(t(`${v}.ninguno`)),
  );
}
/** Lo que se ha avanzado (la barra) y lo que se ha conseguido de lo previsto (el relleno). */
function progreso(plan: PlanIndustrial, avance: number): HTMLElement {
  const barra = el(
    'div',
    {
      class: 'industria__progreso',
      role: 'img',
      'aria-label': t(`${v}.avance`, { n: porCiento(avance) }),
    },
    el('i', {}),
    ...Array.from({ length: config.tamanos[plan.tamano].anios - 1 }, () => el('b', {})),
  );
  barra.style.setProperty('--avance', String(avance));
  return barra;
}
function unPlan(
  { partida, pais, estado, repintar, mandar }: Contexto,
  plan: PlanIndustrial,
): HTMLElement {
  const { fecha } = partida;
  const { nivelPrecios } = estado.economia;
  const va = seSabe(plan, fecha) ? resultadoDe(comoVa(plan)) : 'pronto';
  const cierra = plan.clase === 'reconvierte';
  const valor = valoresDeRamas(pais, estado)[sitioDeRama(plan.rama)]!;
  const aporta = (valor * plan.lleva) / (1 + plan.lleva);
  const refuerzo = costeDeReforzar(estado, plan, fecha);
  const pregunta = mirada.cancela === plan.id;
  return el(
    'li',
    { class: 'industria__plan', 'data-plan': plan.rama, 'data-va': va, 'data-clase': plan.clase },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(ICONO_RAMA[plan.rama]),
      titulo(t(`${v}.titulo`, { clase: nombreClase(plan.clase), sector: nombreRama(plan.rama) })),
    ),
    nota(lugarDelPlan(plan, partida)),
    progreso(plan, avanceDe(plan, fecha)),
    el(
      'p',
      { class: 'industria__va', 'data-tono': va === 'pronto' ? undefined : TONO[va] },
      t(`${v}.va.${va}`),
    ),
    cifras(
      cifra(t(`${v}.porAnio`), dolares(plan.anual * nivelPrecios)),
      cifra(t(`${v}.gastado`), dolares(plan.gastado)),
      ...(Math.abs(aporta) >= 1e5
        ? [
            cifra(
              t(`${v}.${cierra ? 'deja' : 'aporta'}`),
              dolares(Math.abs(aporta)),
              cierra ? undefined : 'bien',
            ),
          ]
        : []),
      ...(plan.lleva
        ? [
            cifra(
              t(`${v}.${cierra ? 'cambian' : 'empleos'}`),
              enteros(Math.abs(empleosDelPlan(estado, pais, plan))),
              cierra ? undefined : 'bien',
            ),
          ]
        : []),
    ),
    pregunta
      ? el(
          'div',
          { class: 'gob__acciones', role: 'alert' },
          el('span', {}, t(`${v}.seguro`)),
          boton(
            t(`${v}.siCancelar`),
            () => {
              sonar('boton');
              delete mirada.cancela;
              mandar({ cancela: plan.id });
            },
            { class: 'boton boton--peligro', 'data-foco': `cancela-si-${plan.id}` },
          ),
          boton(
            t(`${v}.noCancelar`),
            () => {
              sonar('pestana');
              delete mirada.cancela;
              repintar();
            },
            { 'data-foco': `cancela-no-${plan.id}` },
          ),
        )
      : el(
          'div',
          { class: 'gob__acciones' },
          refuerzo
            ? boton(
                t(`${v}.reforzar`, { n: dolares(refuerzo) }),
                () => {
                  sonar('sectorEnMarcha');
                  mandar({ refuerza: plan.id });
                },
                { 'data-foco': `refuerza-${plan.id}` },
              )
            : null,
          boton(
            t(`${v}.cancelar`),
            () => {
              sonar('pestana');
              mirada.cancela = plan.id;
              repintar();
            },
            { 'data-foco': `cancela-${plan.id}` },
          ),
        ),
    plan.refuerzo ? nota(t(`${v}.reforzado`)) : null,
  );
}

function elTramite({ opciones, estado }: Contexto): HTMLElement[] {
  const tramite = industriaEnTramite(estado.gabinete);
  if (!tramite) return [];
  const suyo = listaDeTramites(opciones, { solo: tramite.id });
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'tramite' },
      titulo(t('juego.consejo.enTramite')),
      nota(t(`${v}.enTramite`, { fecha: formatearFechaLarga(tramite.vota) })),
      ...(suyo ? [suyo.lista] : []),
    ),
  ];
}

// ── Uno nuevo ──

/** Una lista para elegir, con su nombre. */
function lista(
  nombre: string,
  foco: string,
  opciones: readonly (readonly [valor: string, texto: string])[],
  actual: string,
  alElegir: (valor: string) => void,
): HTMLElement {
  const elegir = el(
    'select',
    { class: 'lugar__lista', 'aria-label': nombre, 'data-foco': foco },
    ...opciones.map(([valor, texto]) =>
      el('option', { value: valor, ...(valor === actual ? { selected: '' } : {}) }, texto),
    ),
  ) as HTMLSelectElement;
  elegir.addEventListener('change', () => {
    sonar('pestana');
    elegir.blur();
    alElegir(elegir.value);
  });
  return el('label', { class: 'sectores__pais' }, el('span', {}, nombre), elegir);
}

function elNuevo(contexto: Contexto): HTMLElement {
  const { partida, pais, estado, opciones, repintar } = contexto;
  const { clase, tamano } = mirada;
  const { fecha } = partida;
  const buenos = candidatos(estado, pais, clase, tamano, fecha);
  const rama = mirada.rama ?? buenos[0]?.rama ?? 'automocion';
  const region = mirada.region ?? mejorRegion(estado, clase, rama);
  const zonas = zonasDe(estado);
  const pide: PidePlan = { clase, rama, region, tamano };
  const poner = (cambio: Partial<Mirada>): void => {
    mirada = { ...mirada, ...cambio };
    repintar();
  };
  const valores = valoresDeRamas(pais, estado);
  // (Los que no pueden, o ya existen, no salen; el elegido, siempre.)
  const sirven = RAMAS_CON_PLAN.filter((r) => {
    const no = impideIndustria(estado, pais, { ...pide, rama: r }, fecha);
    return r === rama || (no !== 'pequeno' && no !== 'grande');
  }).sort((a, b) => nombreRama(a).localeCompare(nombreRama(b), 'es'));
  const donde = clase === 'crea' ? [] : dondeEsta(estado, rama).slice(0, 3);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nuevo' },
    titulo(t(`${v}.nuevo`)),
    el(
      'div',
      { class: 'industria__clases', role: 'group', 'aria-label': t(`${v}.clase`) },
      ...CLASES_PLAN.map((c) => {
        const b = boton(
          '',
          () => {
            sonar('pestana');
            mirada = { partida: partida.id, clase: c, tamano };
            repintar();
          },
          {
            class: 'industria__clase',
            'aria-pressed': String(c === clase),
            'data-foco': `clase-${c}`,
          },
        );
        b.append(icono(ICONO_CLASE[c]), el('b', {}, nombreClase(c)));
        return b;
      }),
    ),
    nota(t(`${v}.explica.${clase}`)),
    ...(buenos.length
      ? [
          el(
            'div',
            { class: 'industria__candidatos', role: 'group' },
            el(
              'span',
              {},
              t(`${v}.${clase === 'reconvierte' ? 'recomendadosReconvierte' : 'recomendados'}`),
            ),
            ...buenos.slice(0, 5).map((x) => {
              const b = boton(
                '',
                () => {
                  sonar('pestana');
                  poner({ rama: x.rama, region: x.region });
                },
                {
                  class: 'industria__candidato',
                  'aria-pressed': String(x.rama === rama),
                  'data-rama': x.rama,
                  'data-foco': `candidato-${x.rama}`,
                },
              );
              b.append(icono(ICONO_RAMA[x.rama]), el('span', {}, nombreRama(x.rama)));
              return b;
            }),
          ),
        ]
      : []),
    lista(
      t(`${v}.sector`),
      'plan-sector',
      sirven.map((r) => [
        r,
        t(`${v}.opcion`, { sector: nombreRama(r), n: dolares(valores[sitioDeRama(r)]!) }),
      ]),
      rama,
      (r) => {
        delete mirada.region;
        mirada.rama = r as Rama;
        repintar();
      },
    ),
    ...(zonas.length > 1
      ? [
          lista(
            t(`${v}.region`),
            'plan-region',
            [...zonas]
              .map((z): [string, string] => [z, nombreZona(z, partida)])
              .sort((a, b) => a[1].localeCompare(b[1], 'es')),
            region,
            (z) => poner({ region: z }),
          ),
          ...elMapa(opciones.lugares, repintar, {
            que: 'industria',
            reparte: 20,
            valores: Object.fromEntries(zonas.map((z) => [z, 100 * notaDeRegion(estado, z)])),
            texto: (n) => t(`${v}.notaRegion`, { n: String(Math.round(n)) }),
            elegida: region,
            alElegir: (z) => poner({ region: z }),
          }),
          nota(
            t(`${v}.mapaNota`, {
              donde: donde.length
                ? t(`${v}.masHay`, {
                    regiones: enumerar.format(donde.map(([z]) => nombreZona(z, partida))),
                  })
                : '',
            }).trim(),
          ),
        ]
      : []),
    eleccion(t(`${v}.tamano`), TAMANOS_PLAN, tamano, nombreTamano, (x) => poner({ tamano: x })),
    ...loPrevisto(contexto, pide),
  );
}

function loPrevisto(contexto: Contexto, pide: PidePlan): HTMLElement[] {
  const { partida, pais, estado, mandar, opciones } = contexto;
  const p = preverPlan(partida, pais, pide);
  if (!p) return [];
  const tramite = industriaEnTramite(estado.gabinete);
  const grande = pide.tamano === 'grande';
  const voto = p.seVota && !p.no && !tramite ? preverVotoIndustria(estado, pide) : null;
  const vota = formatearFechaLarga(diaDeVotacion(partida.fecha, medidas.vias.industria.dias));
  return [
    el(
      'div',
      { class: 'industria__previsto', 'aria-live': 'polite' },
      cifras(
        cifra(t(`${v}.previsto.anual`), dolares(p.anual), 'mal'),
        cifra(t(`${v}.previsto.anios`), t(`${v}.anios`, { n: String(p.anios) })),
        cifra(t(`${v}.previsto.total`), dolares(p.total), 'mal'),
        cifra(t(`${v}.gusta`), conSigno(p.popularidad), tonoDe(p.popularidad)),
      ),
      el('h5', {}, t(`${v}.comoSale`)),
      barraDeResultados(p.sale),
      tablaDeResultados(p),
      el('h5', {}, t(`${v}.porQue`)),
      el(
        'ul',
        { class: 'sectores__motivos' },
        ...p.factores.map(([f, n]) => {
          const puntos = Math.round(100 * n);
          return el(
            'li',
            { 'data-factor': f, 'data-tono': puntos > 0 ? 'bien' : puntos < 0 ? 'mal' : undefined },
            el('span', {}, t(`${v}.factores.${f}`)),
            el('strong', {}, puntos ? conSigno(puntos) : '0'),
          );
        }),
      ),
    ),
    ...(p.no
      ? [nota(t(`${v}.impide.${p.no}`))]
      : grande && tramite
        ? [nota(t(`${v}.enTramite`, { fecha: formatearFechaLarga(tramite.vota) }))]
        : [
            ...(p.seVota ? [nota(t(`${v}.seVota`))] : []),
            ...(voto && estado.camara ? [previsionVoto(voto, estado.camara)] : []),
            el(
              'div',
              { class: 'gob__acciones' },
              boton(
                p.seVota
                  ? t(`${v}.presentar`, { fecha: vota })
                  : t(`${v}.${grande ? 'decretar' : 'aprobar'}`),
                () => {
                  sonar(p.seVota ? 'presupuestoAprobado' : 'fabricaNueva');
                  mirada = alEmpezar(opciones.partida);
                  mandar({ plan: pide });
                },
                { class: 'boton boton--principal', 'data-foco': 'plan-aprobar' },
              ),
            ),
          ]),
  ];
}
/** Lo que pasaría si sale bien, a medias o mal. */
function tablaDeResultados(p: PrevisionPlan): HTMLElement {
  const conMas = (n: number, texto: string): string => (n > 0 ? '+' : n < 0 ? '−' : '') + texto;
  const fila = (id: string, de: (r: ResultadoLey) => string, tono?: (r: ResultadoLey) => number) =>
    el(
      'tr',
      { 'data-que': id },
      el(
        'th',
        { scope: 'row' },
        t(`${v}.previsto.${id}`),
        id === 'produce' ? el('small', {}, t(`${v}.previsto.hoy`, { n: dolares(p.valor) })) : null,
      ),
      ...RESULTADOS.map((r) => {
        const n = tono?.(r) ?? 0;
        return el('td', n ? { 'data-tono': n > 0 ? 'bien' : 'mal' } : {}, de(r));
      }),
    );
  return el(
    'table',
    { class: 'banco__tabla infra__tabla industria__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('td', {}, ''),
        ...(['siBien', 'siRegular', 'siMal'] as const).map((x) =>
          el('th', { scope: 'col' }, t(`${v}.previsto.${x}`)),
        ),
      ),
    ),
    el(
      'tbody',
      {},
      fila('produce', (r) => dolares(p.llega[r])),
      fila(
        'empleos',
        (r) => conMas(p.empleos[r], enteros(Math.abs(p.empleos[r]))),
        (r) => p.empleos[r],
      ),
      fila(
        'pib',
        (r) => conMas(p.pib[r], dolares(Math.abs(p.pib[r]))),
        (r) => p.pib[r],
      ),
    ),
  );
}

// ── Lo que ha pasado ──

function losCierres({ partida, estado }: Contexto): HTMLElement[] {
  const cierres = estado.ramas.cierres ?? [];
  if (!cierres.length) return [];
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'cierres' },
      titulo(t(`${v}.cierres`), cierres.length),
      el(
        'ul',
        { class: 'industria__lista' },
        ...cierres
          .toReversed()
          .slice(0, 6)
          .map((x) =>
            el(
              'li',
              {},
              icono(ICONO_RAMA[x.rama]),
              el(
                'span',
                {},
                t(`${v}.${x.region ? 'cierre' : 'cierreSin'}`, {
                  sector: nombreRama(x.rama),
                  region: x.region ? nombreZona(x.region, partida) : '',
                  n: enteros(x.personas),
                  fecha: formatearMes(x.fecha),
                }),
              ),
            ),
          ),
      ),
    ),
  ];
}
function losAcabados({ estado }: Contexto): HTMLElement[] {
  const suyos = (estado.ramas.planes ?? []).filter((p) => p.resultado);
  if (!suyos.length) return [];
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'acabados' },
      titulo(t(`${v}.acabados`), suyos.length),
      el(
        'ul',
        { class: 'industria__lista' },
        ...suyos
          .toReversed()
          .slice(0, 8)
          .map((p) =>
            el(
              'li',
              { 'data-tono': TONO[p.resultado!] },
              icono(ICONO_RAMA[p.rama]),
              el(
                'span',
                {},
                el(
                  'strong',
                  {},
                  loQueQuiere(p).replace(/^./, (x) => x.toLocaleUpperCase('es')),
                ),
                el('br', {}),
                t(`${v}.acabo`, {
                  resultado: t(`${v}.resultado.${p.resultado!}`),
                  fecha: formatearMes(p.acabo!),
                  dinero: dolares(p.gastado),
                }),
              ),
            ),
          ),
      ),
    ),
  ];
}
