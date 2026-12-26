/**
 * Gobierno › Consejo de Ministros › Asesores (tarea f30-t1): los problemas que han visto, con sus
 * soluciones para aplicarlas aquí mismo, y el equipo, para contratar o relevar a cada uno. Lo decide el
 * jugador y lo aplica el motor (src/sim/asesores.ts).
 */
import { formatearFecha, formatearFechaLarga } from '../compartido/fechas';
import { dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import {
  aciertoDe,
  AREAS,
  cambioDe,
  candidatosAsesor,
  costeAlAnio,
  costeDelEquipo,
  CUANTO,
  dineroDe,
  equipoCaro,
  preparacionDe,
  preverContrato,
  preverMedidaDelAsesor,
  recienLlegado,
  sePuedeAplicar,
  sustitutoPara,
  type Area,
  type Asesor,
  type AvisoAsesor,
  type Equipo,
  type Problema,
  type Solucion,
} from '../sim/asesores';
import { preverMision } from '../sim/decidir-comercio';
import { competenciaDe, preverCambios } from '../sim/ministros';
import { preverVotacion, type CambioImpuesto } from '../sim/parlamento';
import type { Partida } from '../sim/partida';
import { personaDe } from '../sim/personas';
import { preverExposicion } from '../sim/politica-bancaria';
import { preverCampana } from '../sim/presidencia';
import { costeDeRegular } from '../sim/regulacion';
import { sonar } from './componentes/sonidos';
import { decidirMedida, propio, type OpcionesGobierno } from './consejo-vista';
import { el, type Hijo } from './dom';
import {
  boton,
  cifra,
  cifras,
  medidorDe,
  nota,
  porCiento,
  puntos,
  retratoDe,
  titulo,
  tonoDe,
  type ConGabinete,
} from './gobierno-piezas';
import { nombreDeLaLey, nombrePais, textoDeLaLey } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { nombreRama } from './nombres-ramas';
import { previsionVoto } from './parlamento-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';

const c = 'juego.asesores';

/** El equipo del jugador, si ya se conoce. */
export const equipoDe = (partida: Partida): Equipo | null =>
  propio(partida)?.gabinete.asesores ?? null;

/** El retrato de un asesor. */
const retrato = (pais: string, { semilla }: Pick<Asesor, 'semilla'>, clase = ''): HTMLElement =>
  retratoDe(pais, { semilla, perfil: 'tecnico' }, clase);

/** «Asesora de economía». */
export function cargoDelAsesor(pais: string, area: Area, semilla: number): string {
  return t(`${c}.cargo.${personaDe(pais, semilla).sexo}`, { area: t(`${c}.cargoDe.${area}`) });
}

// ── Los problemas ──

/** Cómo se escribe el dato de cada problema. */
const EN_DINERO: ReadonlySet<Problema> = new Set([
  'deficit',
  'intereses',
  'quiebra',
  'ahorro',
  'comercio',
  'exposicion',
]);
const EN_TANTO: ReadonlySet<Problema> = new Set([
  'paro',
  'recesion',
  'estancamiento',
  'inflacion',
  'protestas',
  'vivienda',
  'clientes',
]);
function datosDelProblema({ problema, valor, ministerio, pais }: AvisoAsesor) {
  const cifra = EN_DINERO.has(problema)
    ? dolares(Math.abs(valor))
    : EN_TANTO.has(problema)
      ? porcentaje(valor * 100)
      : problema === 'credito'
        ? puntos(valor)
        : problema === 'popularidad'
          ? `${Math.round(valor)} %`
          : String(Math.round(valor));
  return {
    valor: cifra,
    ministerio: ministerio ? nombreMinisterio(ministerio) : '',
    pais: pais ? nombrePais(pais) : '',
  };
}
export const tituloDelAviso = (aviso: AvisoAsesor): string =>
  t(`${c}.problemas.${aviso.problema}.titulo`, datosDelProblema(aviso));
export const textoDelAviso = (aviso: AvisoAsesor): string =>
  t(`${c}.problemas.${aviso.problema}.texto`, datosDelProblema(aviso));

// ── Las soluciones ──

/** Qué se haría, y qué pasa con ello. */
function contarSolucion(partida: Partida, solucion: Solucion): { titulo: string; texto: string } {
  if (solucion.tipo === 'medida') {
    return { titulo: nombreDeLaLey(solucion.ley), texto: textoDeLaLey(solucion.ley) };
  }
  const { paisId } = partida.jugador;
  const clave = solucion.tipo === 'regular' ? solucion.que : solucion.tipo;
  const datos: Record<string, string> = {};
  if ('ministerio' in solucion) datos.ministerio = nombreMinisterio(solucion.ministerio);
  switch (solucion.tipo) {
    case 'gasto':
      datos.n = porCiento(CUANTO.gasto);
      break;
    case 'recorte':
      datos.n = porCiento(-CUANTO.recorte);
      break;
    case 'iva':
      datos.n = String(CUANTO.iva);
      break;
    case 'sustituir': {
      const nuevo = sustitutoPara(partida, solucion.ministerio);
      datos.nombre = nuevo ? personaDe(paisId, nuevo.semilla).nombre : '';
      break;
    }
    case 'prioridades':
      datos.ministerios = solucion.ministerios.map(nombreMinisterio).join(' · ');
      break;
    case 'regular':
      datos.n = `${solucion.valor} %`;
      break;
    case 'sacar':
      datos.pais = nombrePais(solucion.pais);
      break;
    case 'recompra':
      datos.n = dolares(solucion.importe);
      break;
    case 'mision':
      datos.pais = nombrePais(solucion.con);
      datos.sector = nombreRama(solucion.rama).toLocaleLowerCase('es');
      break;
  }
  return {
    titulo: t(`${c}.soluciones.${clave}.titulo`, datos),
    texto: t(`${c}.soluciones.${clave}.texto`, datos),
  };
}

/** Las cifras de una solución que no es una medida, y su votación si la hay. */
function cifrasDeLaSolucion(
  partida: Partida,
  estado: ConGabinete,
  solucion: Solucion,
): (HTMLElement | null)[] {
  const { paisId } = partida.jugador;
  const n = `${c}.cifras`;
  switch (solucion.tipo) {
    case 'gasto':
      return [cifra(t(`${n}.cuesta`), dolares(dineroDe(estado, solucion)), 'mal')];
    case 'recorte':
      return [cifra(t(`${n}.ahorra`), dolares(-dineroDe(estado, solucion)), 'bien')];
    case 'recompra':
      return [cifra(t(`${n}.coste`), dolares(solucion.importe), 'mal')];
    case 'mision': {
      const p = preverMision(partida, paisId, solucion);
      return [
        cifra(t(`${n}.coste`), dolares(p.coste), 'mal'),
        cifra(t(`${n}.ventas`), dolares(p.vende), 'bien'),
        cifra(t(`${n}.probabilidad`), porCiento(p.bien)),
      ];
    }
    case 'iva': {
      const voto = preverVotacion(estado, [cambioDe(partida, solucion) as CambioImpuesto]);
      return voto
        ? [
            cifra(t(`${n}.recauda`), dolares(voto.dinero), 'bien'),
            cifra(t(`${c}.popularidad`), puntos(voto.siSale), tonoDe(voto.siSale)),
          ]
        : [];
    }
    case 'campana': {
      const p = preverCampana(estado, solucion.ministerio);
      return p
        ? [
            cifra(t(`${n}.coste`), dolares(p.coste), 'mal'),
            cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad)),
          ]
        : [];
    }
    case 'sustituir': {
      const nuevo = sustitutoPara(partida, solucion.ministerio);
      if (!nuevo) return [];
      const p = preverCambios(partida, paisId, [
        { ministerio: solucion.ministerio, ministro: { ...nuevo, desde: partida.fecha } },
      ]);
      const antes = competenciaDe(estado.gabinete.ministros[solucion.ministerio], partida.fecha);
      return [
        cifra(
          t(`${n}.competencia`),
          `${Math.round(antes)} → ${nuevo.competencia}`,
          tonoDe(nuevo.competencia - antes),
        ),
        p ? cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad)) : null,
      ];
    }
    case 'regular': {
      const cambio = solucion.valor - (estado.banca?.regulacion[solucion.que] ?? 0);
      const p = costeDeRegular(solucion.que, cambio);
      return [
        p.popularidad
          ? cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad))
          : null,
        p.confianza ? cifra(t(`${n}.confianza`), puntos(p.confianza), tonoDe(p.confianza)) : null,
      ];
    }
    case 'sacar': {
      const p = preverExposicion(partida, paisId, solucion.pais);
      return p
        ? [
            cifra(t(`${n}.saca`), dolares(p.saca)),
            cifra(t(`${n}.pierde`), dolares(p.pierde), 'mal'),
          ]
        : [];
    }
    default:
      return [];
  }
}

/** El problema abierto (undefined, el primero; null, ninguno) y la solución que se mira de cada uno. */
let abierto: string | null | undefined;
const mirada = new Map<string, number>();
/** El área del equipo que se está mirando y el candidato elegido. */
let areaMirada: Area = 'economia';
let elegido: number | null = null;

/** Olvida lo que se estaba preparando (al empezar otra partida). */
export function olvidarAsesores(): void {
  abierto = undefined;
  mirada.clear();
  areaMirada = 'economia';
  elegido = null;
}

/** Un problema con sus soluciones. */
function tarjetaAviso(
  opciones: OpcionesGobierno,
  estado: ConGabinete,
  asesor: Asesor | undefined,
  aviso: AvisoAsesor,
  { visible, alternar, repintar }: { visible: boolean; alternar: () => void; repintar: () => void },
): HTMLElement {
  const { partida, decidir } = opciones;
  const { pais } = estado.gabinete;
  const cabeza = el(
    'button',
    {
      type: 'button',
      class: 'gob__cabecera',
      'aria-expanded': String(visible),
      'data-foco': `aviso-${aviso.id}`,
    },
    asesor ? retrato(pais, asesor) : null,
    el(
      'span',
      { class: 'gob__quien' },
      el('strong', {}, tituloDelAviso(aviso)),
      el(
        'span',
        { class: 'gob__detalle' },
        asesor
          ? `${personaDe(pais, asesor.semilla).nombre} · ${cargoDelAsesor(pais, aviso.area, asesor.semilla)}`
          : t(`${c}.areas.${aviso.area}`),
      ),
    ),
    el(
      'span',
      { class: 'gob__plazo' },
      aviso.grave
        ? el(
            'span',
            { class: 'gob__aviso', 'data-tono': 'mal', title: t(`${c}.graveNota`) },
            t(`${c}.grave`),
          )
        : t(`${c}.desde`, { fecha: formatearFecha(aviso.fecha) }),
      visible
        ? null
        : el(
            'span',
            {},
            t(`${c}.propuestas.${aviso.soluciones.length === 1 ? 'una' : 'varias'}`, {
              n: aviso.soluciones.length,
            }),
          ),
    ),
  );
  cabeza.addEventListener('click', alternar);
  const tarjeta = el(
    'article',
    { class: 'gob__propuesta', 'data-aviso': aviso.id, 'data-grave': String(aviso.grave) },
    cabeza,
  );
  if (!visible) return tarjeta;

  const posibles = aviso.soluciones.map((solucion) => sePuedeAplicar(partida, solucion));
  const guardada = mirada.get(aviso.id);
  const cual =
    guardada !== undefined && posibles[guardada] ? guardada : Math.max(0, posibles.indexOf(true));
  const solucion = aviso.soluciones[cual]!;
  const descartar = (): HTMLElement =>
    boton(
      t(`${c}.descartar`),
      () => {
        sonar('deseleccionar');
        decidir({ tipo: 'descartarAviso', aviso: aviso.id });
      },
      { 'data-foco': `no-${aviso.id}`, title: t(`${c}.descartarNota`) },
    );
  const aplicar = (via?: Parameters<typeof preverMedidaDelAsesor>[3]): void =>
    decidir({ tipo: 'aplicarAviso', aviso: aviso.id, solucion: cual, ...(via ? { via } : {}) });

  let cuerpo: Hijo[];
  if (!posibles[cual]) {
    cuerpo = [nota(t(`${c}.noSePuede`)), el('div', { class: 'gob__pie' }, descartar())];
  } else if (solucion.tipo === 'medida') {
    const medida = decidirMedida({
      id: `${aviso.id}-${cual}`,
      ley: solucion.ley,
      estado,
      prever: (via) => preverMedidaDelAsesor(partida, aviso.area, solucion.ley, via)!,
      aprobar: aplicar,
      otros: () => [descartar()],
    });
    medida.pintar();
    cuerpo = [medida.elemento];
  } else {
    const suyas = cifrasDeLaSolucion(partida, estado, solucion);
    const voto =
      solucion.tipo === 'iva' && estado.camara
        ? preverVotacion(estado, [cambioDe(partida, solucion) as CambioImpuesto])
        : null;
    cuerpo = [
      suyas.some(Boolean) ? cifras(...suyas) : null,
      voto && estado.camara?.vota ? previsionVoto(voto, estado.camara) : null,
      el(
        'div',
        { class: 'gob__pie' },
        boton(
          t(`${c}.aplicar`),
          () => {
            sonar('presupuestoAprobado');
            aplicar();
          },
          { class: 'boton boton--principal', 'data-foco': `si-${aviso.id}` },
        ),
        descartar(),
      ),
    ];
  }
  const detalle = contarSolucion(partida, solucion);
  tarjeta.append(
    el('p', { class: 'gob__que' }, textoDelAviso(aviso)),
    el('h5', {}, t(`${c}.propone`)),
    el(
      'div',
      { class: 'gob__vias', role: 'group', 'aria-label': t(`${c}.propone`) },
      ...aviso.soluciones.map((otra, i) => {
        const b = boton(
          '',
          () => {
            mirada.set(aviso.id, i);
            sonar('seleccionar');
            repintar();
          },
          {
            class: 'gob__via',
            'aria-pressed': String(i === cual),
            'data-foco': `solucion-${aviso.id}-${i}`,
            disabled: !posibles[i],
          },
        );
        b.append(el('strong', {}, contarSolucion(partida, otra).titulo));
        return b;
      }),
    ),
    nota(detalle.texto),
    ...cuerpo.filter((x): x is HTMLElement => x instanceof Node),
  );
  return tarjeta;
}

// ── El equipo ──

const medidores = (asesor: Asesor, fecha: string): HTMLElement =>
  el(
    'ul',
    { class: 'gob__medidores' },
    medidorDe('acierto', aciertoDe(asesor, fecha)),
    medidorDe('preparacion', preparacionDe(asesor, fecha)),
  );

/** «Catedrática · 52 años · centroizquierda». */
function quienEs(pais: string, { semilla, perfil }: Asesor, fecha: string): string {
  const persona = personaDe(pais, semilla);
  return [
    t(`${c}.perfiles.${perfil}.${persona.sexo}`),
    t('juego.gobierno.edad', { n: Number(fecha.slice(0, 4)) - persona.nacimiento }),
    t(`juego.gobierno.ideas.${persona.ideologia + 2}`),
  ].join(' · ');
}

/** Los cuatro puestos: se elige uno para verlo o cambiarlo. */
function puestos(
  estado: ConGabinete,
  equipo: Equipo,
  fecha: string,
  elegir: (area: Area) => void,
): HTMLElement {
  const { pais } = estado.gabinete;
  return el(
    'div',
    { class: 'asesores__puestos', role: 'group', 'aria-label': t(`${c}.equipo`) },
    ...AREAS.map((area) => {
      const asesor = equipo.asesores[area];
      const b = el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(area === areaMirada),
          'data-area': area,
          'data-foco': `area-${area}`,
        },
        el('span', { class: 'asesores__area' }, t(`${c}.areas.${area}`)),
        asesor ? retrato(pais, asesor) : retratoDe(pais, { semilla: 0, perfil: 'interino' }),
        el('strong', {}, asesor ? personaDe(pais, asesor.semilla).nombre : t(`${c}.puestoVacio`)),
        asesor
          ? medidores(asesor, fecha)
          : el('span', { class: 'gob__detalle' }, t(`${c}.puestoVacioNota`)),
      );
      b.addEventListener('click', () => elegir(area));
      return b;
    }),
  );
}

/** El puesto elegido: quién lo ocupa, los candidatos y lo que pasaría al contratar a uno. */
function puestoElegido(
  { partida, decidir }: OpcionesGobierno,
  estado: ConGabinete,
  equipo: Equipo,
  repintar: () => void,
): HTMLElement {
  const { pais } = estado.gabinete;
  const { fecha } = partida;
  const area = areaMirada;
  const actual = equipo.asesores[area];
  const candidatos = candidatosAsesor(partida, area);
  const candidato = candidatos.find(({ semilla }) => semilla === elegido) ?? null;
  const contratar = (semilla: number | null): void => {
    elegido = null;
    decidir({ tipo: 'contratar', area, semilla });
  };
  const p = candidato && preverContrato(partida, area, candidato);
  return el(
    'div',
    { class: 'gob__elegido' },
    nota(t(`${c}.vigila.${area}`)),
    actual
      ? el(
          'div',
          { class: 'gob__ficha' },
          retrato(pais, actual, 'gob__retrato--grande'),
          el(
            'div',
            { class: 'gob__quien' },
            el('strong', {}, personaDe(pais, actual.semilla).nombre),
            el('span', { class: 'gob__cargo' }, cargoDelAsesor(pais, area, actual.semilla)),
            el('span', { class: 'gob__detalle' }, quienEs(pais, actual, fecha)),
            el(
              'span',
              { class: 'gob__detalle' },
              t(`${c}.desdeCuando`, { fecha: formatearFechaLarga(actual.desde) }),
            ),
          ),
          medidores(actual, fecha),
          el(
            'div',
            { class: 'gob__acciones' },
            el(
              'span',
              { class: 'gob__detalle' },
              t(`${c}.alAnio`, { dinero: dolares(costeAlAnio(actual, estado)) }),
            ),
            boton(
              t(`${c}.vaciar`),
              () => {
                sonar('deseleccionar');
                contratar(null);
              },
              { 'data-foco': 'vaciar' },
            ),
          ),
        )
      : nota(t(`${c}.puestoVacioNota`)),
    actual && recienLlegado(actual, fecha) ? nota(t(`${c}.llegando`)) : null,
    titulo(t(`${c}.candidatos`)),
    nota(t(`${c}.candidatosNota`)),
    el(
      'ul',
      { class: 'gob__candidatos' },
      ...candidatos.map((x) => {
        const b = el(
          'button',
          {
            type: 'button',
            'aria-pressed': String(x === candidato),
            'data-asesor': x.semilla,
            'data-foco': `asesor-${x.semilla}`,
          },
          retrato(pais, x),
          el(
            'span',
            { class: 'gob__quien' },
            el('strong', {}, personaDe(pais, x.semilla).nombre),
            el('span', { class: 'gob__detalle' }, quienEs(pais, x, fecha)),
          ),
          medidores(x, fecha),
          el(
            'span',
            { class: 'gob__extras' },
            el('span', {}, t(`${c}.alAnio`, { dinero: dolares(costeAlAnio(x, estado)) })),
            el('span', {}, t(`${c}.perfiles.${x.perfil}.nota`)),
          ),
        );
        b.addEventListener('click', () => {
          elegido = x === candidato ? null : x.semilla;
          sonar(elegido === null ? 'deseleccionar' : 'seleccionar');
          repintar();
        });
        return el('li', {}, b);
      }),
    ),
    candidato && p
      ? el(
          'div',
          { class: 'gob__prevision' },
          cifras(
            p.indemnizacion > 0
              ? cifra(t(`${c}.indemnizacion`), dolares(p.indemnizacion), 'mal')
              : null,
            cifra(
              t(`${c}.gastoAnual`),
              `${p.alAnio >= 0 ? '+' : '−'}${dolares(Math.abs(p.alAnio))}`,
              tonoDe(-p.alAnio),
            ),
            p.popularidad
              ? cifra(t(`${c}.popularidad`), puntos(p.popularidad), tonoDe(p.popularidad))
              : null,
            p.lealtad ? cifra(t(`${c}.lealtad`), puntos(p.lealtad), tonoDe(p.lealtad)) : null,
          ),
          el(
            'div',
            { class: 'gob__pie' },
            boton(
              t(`${c}.contratarA`, { nombre: personaDe(pais, candidato.semilla).nombre }),
              () => {
                sonar('nombramiento');
                contratar(candidato.semilla);
              },
              { class: 'boton boton--principal', 'data-foco': 'contratar' },
            ),
          ),
        )
      : null,
  );
}

/** Los avisos, cada uno con sus soluciones: también los enseña el informe del mes. */
export function avisosDelEquipo(opciones: OpcionesGobierno, repintar: () => void): HTMLElement[] {
  const estado = propio(opciones.partida);
  const equipo = estado?.gabinete.asesores;
  if (!estado || !equipo) return [];
  // (Lo grave, primero; y si el que estaba abierto ya se ha decidido, se abre el siguiente.)
  const avisos = [...equipo.avisos].sort(
    (a, b) => Number(b.grave) - Number(a.grave) || b.fecha.localeCompare(a.fecha),
  );
  const suyo = abierto === null ? null : (avisos.find((x) => x.id === abierto) ?? avisos[0])?.id;
  return avisos.map((aviso) => {
    const visible = aviso.id === suyo;
    return tarjetaAviso(opciones, estado, equipo.asesores[aviso.area], aviso, {
      visible,
      alternar: () => {
        abierto = visible ? null : aviso.id;
        sonar(visible ? 'deseleccionar' : 'seleccionar');
        repintar();
      },
      repintar,
    });
  });
}

/** La pestaña: lo que han visto y quiénes son. */
export function vistaAsesores(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  const vista = crearVista('gob', (elemento) => {
    const estado = propio(partida);
    const equipo = estado?.gabinete.asesores;
    if (!estado || !equipo) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const avisos = avisosDelEquipo(opciones, repintar);
    elemento.replaceChildren(
      titulo(t(`${c}.pendientes`), avisos.length),
      ...(avisos.length > 0 ? avisos : [nota(t(`${c}.ninguno`)), nota(t(`${c}.ningunoNota`))]),
      titulo(t(`${c}.equipo`)),
      nota(t(`${c}.costeEquipo`, { dinero: dolares(costeDelEquipo(equipo, estado)) })),
      ...(equipoCaro(equipo, estado)
        ? [el('p', { class: 'gob__nota', 'data-tono': 'mal' }, t(`${c}.caro`))]
        : []),
      puestos(estado, equipo, partida.fecha, (area) => {
        areaMirada = area;
        elegido = null;
        sonar('seleccionar');
        repintar();
      }),
      puestoElegido(opciones, estado, equipo, repintar),
    );
  });
  return vista;
}

/** Cuántos avisos caben en el lateral. */
const EN_EL_LATERAL = 3;

/** El lateral del despacho: lo que han visto los asesores. */
export function panelDeAsesores(partida: Partida): HTMLElement | null {
  const avisos = [...(equipoDe(partida)?.avisos ?? [])].sort(
    (a, b) => Number(b.grave) - Number(a.grave) || b.fecha.localeCompare(a.fecha),
  );
  if (avisos.length === 0) return null;
  return el(
    'section',
    { class: 'mando mando--asesores' },
    el(
      'h3',
      { class: 'mando__titulo' },
      t(`${c}.lateral`),
      el('span', { class: 'mando__cuenta' }, String(avisos.length)),
    ),
    el(
      'ul',
      { class: 'mando__consejo' },
      ...avisos.slice(0, EN_EL_LATERAL).map((aviso) => {
        const b = el(
          'button',
          {
            type: 'button',
            'data-ir': 'consejo/asesores',
            'data-grave': String(aviso.grave),
          },
          el('strong', {}, tituloDelAviso(aviso)),
          el('span', {}, t(`${c}.areas.${aviso.area}`)),
        );
        b.addEventListener('click', () => abrirAvisoDeAsesor(aviso.id));
        return el('li', {}, b);
      }),
    ),
    avisos.length > EN_EL_LATERAL
      ? el(
          'p',
          { class: 'mando__vacio' },
          t(`${c}.lateralMas`, { n: avisos.length - EN_EL_LATERAL }),
        )
      : null,
  );
}

/** El que se verá abierto al entrar en la pestaña. */
export function abrirAvisoDeAsesor(id: string): void {
  abierto = id;
}
