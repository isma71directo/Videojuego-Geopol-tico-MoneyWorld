/**
 * La ventana Gobierno › Impuestos (tarea f21-t3; decisiones del jugador: una ventana propia; IRPF por
 * tramos editables con un ajuste general; cada cambio vale según su impuesto; crear y quitar
 * impuestos con un plazo).
 *
 * - Arriba, lo que se recauda en total y lo que cambiaría con lo que se prepara, siempre a la vista.
 * - Cada impuesto: lo que recauda al año, en dinero y en % del total, y sus tipos. Al abrirlo, sus
 *   deslizadores y lo que recaudaría, con un aviso cuando subirlo más ya no compensa.
 * - Los que el país no tiene se pueden crear.
 * - Lo aprobado queda pendiente, cada cosa con el día en que vale.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, dolaresPorPersona, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import { fechaDeAplicacion } from '../sim/hacienda';
import {
  conImpuesto,
  DEFINICIONES,
  economiaSumergida,
  IMPUESTOS,
  MAXIMO_TRAMOS,
  picoDe,
  sePuedeCrear,
  tipoEfectivoDe,
  tipoMedio,
  tiposDeLosImpuestos,
  valorDelImpuesto,
  type Impuesto,
  type ImpuestosPais,
  type ParametrosImpuestos,
  type TramoIrpf,
  type ValorImpuesto,
} from '../sim/impuestos';
import {
  basesDeIngresos,
  INGRESOS,
  salarioMedio,
  type CambioPresupuesto,
  type Ingreso,
} from '../sim/presupuesto';
import {
  ES_DE_IMPUESTOS,
  listaDePendientes,
  textoTipo,
  textoValorImpuesto,
} from './cambios-presupuesto';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { anotarOrdenados, pendientesDe, sellar, type FuenteEditor } from './presupuesto-editable';
import './estilos/presupuesto.css';
import './estilos/impuestos.css';

/** El icono de cada impuesto (tarea f21-t4). */
export const ICONO_IMPUESTO: Record<Impuesto, NombreIcono> = {
  irpf: 'renta',
  capital: 'capital',
  patrimonio: 'patrimonio',
  sociedades: 'empresas',
  cotizaciones: 'trabajo',
  iva: 'iva',
  carburantes: 'carburantes',
  electricidad: 'energia',
  tabaco: 'tabaco',
  alcohol: 'alcohol',
  azucaradas: 'refresco',
  lujo: 'gema',
  carbono: 'emisiones',
  residuos: 'residuos',
  aranceles: 'aduana',
  turistica: 'maleta',
  financiera: 'billete',
  sucesiones: 'ahorro',
  solidaridad: 'igualdad',
  recargoRegional: 'regiones',
  recargoDefensa: 'ejercito',
  fichajes: 'trofeo',
  banca: 'hacienda',
  seguros: 'confianza',
  farmaceuticas: 'sanidad',
  grandesSuperficies: 'comercio',
  mineria: 'carbon',
  digitales: 'telecomunicaciones',
  espectro: 'telecomunicaciones',
  innovacion: 'investigacion',
  patentes: 'ciencia',
  multasEmpresas: 'ley',
  seguridadPrivada: 'interior',
  formacion: 'educacion',
  horasExtra: 'calendario',
  temporales: 'trabajo',
  brecha: 'igualdad',
  comidaBasura: 'consumo',
  juego: 'billete',
  loteria: 'estrella',
  espectaculos: 'cultura',
  copiaPrivada: 'cultura',
  telefonia: 'telecomunicaciones',
  gasNatural: 'gas',
  energeticas: 'energia',
  hidrocarburos: 'petroleo',
  bienesInmuebles: 'vivienda',
  transmisiones: 'vivienda',
  viviendasVacias: 'ciudad',
  plusvaliaSuelo: 'construccion',
  alquilerTuristico: 'maleta',
  matriculacion: 'transportes',
  circulacion: 'transportes',
  peajes: 'infraestructuras',
  aereo: 'avion',
  portuarias: 'exportar',
  multasTrafico: 'interior',
  cochesContaminantes: 'emisiones',
  plasticos: 'residuos',
  agua: 'ola',
  pesticidas: 'plaga',
  ganaderia: 'agricultura',
  tierras: 'agricultura',
  pesca: 'ola',
  exportaciones: 'exportar',
  exportacionArmas: 'equipamiento',
  remesas: 'billete',
  visados: 'mundo',
  consulares: 'diplomacia',
  copagoSanitario: 'sanidad',
  dependencia: 'pensiones',
  tasasUniversitarias: 'educacion',
  comedores: 'educacion',
  tasasJudiciales: 'justicia',
  actosJuridicos: 'informe',
  documentos: 'personal',
  museos: 'cultura',
  tasasMunicipales: 'ciudad',
  radiotelevision: 'sonido',
};

/** Con qué tipo se propone cada impuesto que se crea. */
const PROPUESTA: Partial<Record<Impuesto, ValorImpuesto>> = {
  irpf: [
    { desde: 0.4, tipo: 10 },
    { desde: 1.5, tipo: 20 },
  ],
  sociedades: { general: 15, pymes: 10 },
  iva: { general: 10, reducido: 5, superreducido: 0 },
  capital: 10,
  patrimonio: 0.5,
  azucaradas: 10,
  lujo: 10,
  carbono: 20,
  residuos: 5,
  turistica: 4,
  financiera: 0.1,
};
/** Cuánto hay que acercarse al máximo de un impuesto para avisar. */
const CERCA_DEL_PICO = 0.85;
/** Hasta dónde llega el ajuste general del IRPF (en %). */
export const LIMITES_IRPF = [-30, 30] as const;

export interface OpcionesImpuestos {
  fuente: FuenteEditor;
  /** Manda los cambios (al motor). */
  ordenar: (cambios: CambioPresupuesto[]) => void;
}
export interface VistaImpuestos {
  readonly elemento: HTMLElement;
  actualizar(): void;
}

const vistas = new Set<VistaImpuestos>();
/** Pone al día las ventanas a la vista (cada mes de la partida). */
export function refrescarImpuestos(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.actualizar();
    else vistas.delete(vista);
  }
}

/** Lo que se prepara: el valor nuevo de cada impuesto que se cambia, se crea o (null) se quita. */
type Borrador = Map<Impuesto, ValorImpuesto | null>;

/** «+19.334 M$» o «−2.100 M$». */
const conMas = (dinero: number): string => `${dinero > 0 ? '+' : ''}${dineroConSigno(dinero)}`;

const iguales = (a: ValorImpuesto, b: ValorImpuesto): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Los cambios de un borrador, para el motor. */
export function cambiosDelBorrador(
  borrador: ReadonlyMap<Impuesto, ValorImpuesto | null>,
  impuestos: ImpuestosPais,
): CambioPresupuesto[] {
  const cambios: CambioPresupuesto[] = [];
  for (const [impuesto, valor] of borrador) {
    if (valor === null) {
      if (impuestos.activos[impuesto]) cambios.push({ tipo: 'quitarImpuesto', impuesto });
    } else if (!impuestos.activos[impuesto]) {
      cambios.push({ tipo: 'crearImpuesto', impuesto, valor });
    } else if (!iguales(valor, valorDelImpuesto(impuestos, impuesto))) {
      cambios.push({ tipo: 'impuesto', impuesto, valor });
    }
  }
  return cambios;
}

/** Lo que recaudaría un impuesto al año con un valor, ya en marcha y con la economía de hoy. */
export function recaudacionCon(
  impuesto: Impuesto,
  valor: ValorImpuesto | null,
  impuestos: ImpuestosPais,
  bases: Record<Ingreso, number>,
): number {
  if (valor === null) return 0;
  const enMarcha: ImpuestosPais = {
    ...impuestos,
    activos: { ...impuestos.activos, [impuesto]: true },
    estreno: {},
  };
  return (
    tipoEfectivoDe(impuesto, enMarcha, conImpuesto(impuestos, impuesto, valor)) *
    bases[DEFINICIONES[impuesto].categoria]
  );
}

export function vistaImpuestos(opciones: OpcionesImpuestos): VistaImpuestos {
  const elemento = el('section', {
    class: 'impuestos',
    'aria-label': t('juego.impuestos.titulo'),
  });
  const borrador: Borrador = new Map();
  const abiertos = new Set<Impuesto>();
  const aviso = el('p', { class: 'presupuesto-editable__aviso', role: 'status' });

  const pintar = (): void => {
    const actual = opciones.fuente();
    const presupuesto = actual?.presupuesto ?? null;
    const economia = actual?.economia ?? null;
    if (!actual || !presupuesto || !economia) {
      elemento.replaceChildren(
        el('p', { class: 'economia__vacio' }, t('juego.presupuesto.sinDatos')),
      );
      return;
    }
    const { impuestos } = presupuesto;
    const bases = basesDeIngresos(economia);
    const nivel = economia.nivelRenta;
    // (Con los impuestos de hoy: los del presupuesto son los del mes pasado.)
    const tiposDeHoy = tiposDeLosImpuestos(impuestos);
    const ingresos = INGRESOS.reduce((total, i) => total + tiposDeHoy[i] * bases[i], 0);
    const sueldo = salarioMedio(presupuesto, economia);
    const ahora = (k: Impuesto): number =>
      tipoEfectivoDe(k, impuestos) * bases[DEFINICIONES[k].categoria];
    const valorDe = (k: Impuesto): ValorImpuesto | null =>
      borrador.has(k)
        ? borrador.get(k)!
        : impuestos.activos[k]
          ? valorDelImpuesto(impuestos, k)
          : null;
    const con = (k: Impuesto): number => recaudacionCon(k, valorDe(k), impuestos, bases);
    const fechaDe = (cambio: CambioPresupuesto): string =>
      formatearFechaLarga(fechaDeAplicacion(cambio, actual.fecha, nivel));

    // ── Resumen, siempre a la vista ──
    const enImpuestos = IMPUESTOS.reduce((total, k) => total + ahora(k), 0);
    const cambioTotal = el('strong', { class: 'impuestos__cambio' });
    const aprobar = el(
      'button',
      { class: 'boton boton--principal presupuesto-editable__aprobar', type: 'button' },
      t('juego.impuestos.aprobar'),
    );
    const pintarResumen = (): void => {
      const cambios = cambiosDelBorrador(borrador, impuestos);
      const diferencia = cambios.reduce((total, c) => {
        const k = (c as { impuesto: Impuesto }).impuesto;
        return total + con(k) - ahora(k);
      }, 0);
      cambioTotal.textContent =
        cambios.length === 0
          ? t('juego.impuestos.sinCambios')
          : t('juego.impuestos.conCambios', { dinero: conMas(diferencia) });
      cambioTotal.dataset.signo = diferencia > 0 ? 'mas' : diferencia < 0 ? 'menos' : 'igual';
      aprobar.disabled = cambios.length === 0;
    };
    aprobar.addEventListener('click', () => {
      const cambios = cambiosDelBorrador(borrador, impuestos);
      if (cambios.length === 0) return;
      opciones.ordenar(cambios);
      anotarOrdenados(actual.fecha, nivel, cambios);
      sellar(aprobar, 'impuestoAprobado');
      borrador.clear();
      pintar();
      aviso.textContent = t('juego.impuestos.ordenado');
    });

    /** Los mandos de un impuesto; `alCambiar`, con su valor nuevo. */
    const mandos = (k: Impuesto, alCambiar: (valor: ValorImpuesto) => void): HTMLElement[] => {
      const { maximo } = DEFINICIONES[k];
      const paso = maximo <= 2 ? 0.05 : maximo <= 10 ? 0.1 : maximo > 100 ? 5 : 0.5;
      const uno = (etiqueta: string, valor: number, poner: (v: number) => void): HTMLElement =>
        crearDeslizador({
          etiqueta,
          min: 0,
          max: maximo,
          paso,
          valor,
          formato: (v) => textoTipo(k, v),
          alCambiar: poner,
          alSoltar: (v) => sonar(v >= valor ? 'impuestoSube' : 'impuestoBaja'),
        }).elemento;
      const valor = valorDe(k)!;
      if (typeof valor === 'number') {
        return [uno(t('juego.impuestos.tipo'), valor, (v) => alCambiar(v))];
      }
      if (Array.isArray(valor)) return mandosIrpf(valor, uno, alCambiar);
      const tipos = { ...valor } as Record<string, number>;
      return Object.keys(tipos).map((parte) =>
        uno(t(`juego.impuestos.partes.${parte}`), tipos[parte]!, (v) => {
          tipos[parte] = v;
          alCambiar({ ...tipos } as ValorImpuesto);
        }),
      );
    };

    /** El IRPF: un ajuste general y cada tramo, con desde qué sueldo se aplica. */
    const mandosIrpf = (
      tramos: readonly TramoIrpf[],
      uno: (etiqueta: string, valor: number, poner: (v: number) => void) => HTMLElement,
      alCambiar: (valor: ValorImpuesto) => void,
    ): HTMLElement[] => {
      const copia = tramos.map((tramo) => ({ ...tramo }));
      const maximo = DEFINICIONES.irpf.maximo;
      const general = crearDeslizador({
        etiqueta: t('juego.impuestos.irpfGeneral'),
        min: LIMITES_IRPF[0],
        max: LIMITES_IRPF[1],
        valor: 0,
        formato: (v) => `${v > 0 ? '+' : ''}${v} %`,
        alCambiar: (v) =>
          alCambiar(
            tramos.map(({ desde, tipo }) => ({
              desde,
              tipo: Math.min(maximo, Math.round(tipo * (1 + v / 100) * 10) / 10),
            })),
          ),
        alSoltar: (v) => {
          sonar(v >= 0 ? 'impuestoSube' : 'impuestoBaja');
          pintar();
        },
      }).elemento;
      const filas = copia.map((tramo, i) => {
        const desde = el('input', {
          type: 'number',
          class: 'impuestos__desde',
          min: 0,
          step: 500,
          value: Math.round((tramo.desde * sueldo) / 100) * 100,
          'aria-label': t('juego.impuestos.desdeDe', { n: i + 1 }),
        });
        // (Al terminar de escribir: los tramos se ordenan solos.)
        desde.addEventListener('change', () => {
          tramo.desde = Math.max(0, Number(desde.value) || 0) / sueldo;
          alCambiar(conImpuesto(impuestos, 'irpf', copia).irpf);
          pintar();
        });
        const quitar = el(
          'button',
          {
            type: 'button',
            class: 'boton boton--pequeno',
            'aria-label': t('juego.impuestos.quitarTramo', { n: i + 1 }),
            disabled: copia.length === 1,
          },
          '×',
        );
        quitar.addEventListener('click', () => {
          sonar('impuestoBaja');
          alCambiar(copia.filter((_, n) => n !== i));
          pintar();
        });
        return el(
          'li',
          { class: 'impuestos__tramo' },
          el(
            'label',
            { class: 'impuestos__tramo-desde' },
            t('juego.impuestos.desde'),
            desde,
            t('juego.impuestos.alAnio'),
          ),
          uno(t('juego.impuestos.tramo', { n: i + 1 }), tramo.tipo, (v) => {
            tramo.tipo = v;
            alCambiar(copia.map((x) => ({ ...x })));
          }),
          quitar,
        );
      });
      const anadir = el(
        'button',
        { type: 'button', class: 'boton boton--pequeno', disabled: copia.length >= MAXIMO_TRAMOS },
        t('juego.impuestos.anadirTramo'),
      );
      anadir.addEventListener('click', () => {
        const ultimo = copia.at(-1)!;
        sonar('impuestoSube');
        alCambiar([
          ...copia,
          { desde: ultimo.desde * 1.6, tipo: Math.min(maximo, ultimo.tipo + 3) },
        ]);
        pintar();
      });
      return [
        el(
          'p',
          { class: 'presupuesto-ministerio__nota' },
          t('juego.impuestos.irpfNota', {
            minimo: dolaresPorPersona(Math.round((copia[0]!.desde * sueldo) / 100) * 100),
            sueldo: dolaresPorPersona(Math.round(sueldo / 100) * 100),
          }),
        ),
        general,
        el('ol', { class: 'impuestos__tramos' }, ...filas),
        anadir,
      ];
    };

    /** Una fila: cerrada, lo que recauda y sus tipos; abierta, sus mandos y qué pasaría. */
    const fila = (k: Impuesto): HTMLElement => {
      const existe = impuestos.activos[k];
      const cifra = el('span', { class: 'presupuesto__valor' });
      const tipos = el('span', { class: 'impuestos__tipos' });
      const efecto = el('p', { class: 'impuestos__efecto' });
      const consejo = el('p', { class: 'impuestos__consejo' });
      const cuerpo = el('div', { class: 'impuestos__cuerpo' });
      const pintarFila = (): void => {
        const valor = valorDe(k);
        const dinero = con(k);
        tipos.textContent =
          valor === null ? t('juego.impuestos.quitado') : textoValorImpuesto(k, valor);
        cifra.textContent = t('juego.impuestos.recauda', {
          dinero: dolares(borrador.has(k) ? dinero : ahora(k)),
          parte: porcentaje(
            ingresos > 0 ? ((borrador.has(k) ? dinero : ahora(k)) / ingresos) * 100 : 0,
          ),
        });
        const [cambio] = cambiosDelBorrador(new Map([[k, borrador.get(k) ?? null]]), impuestos);
        const cambia = borrador.has(k) && cambio !== undefined;
        efecto.textContent = cambia
          ? t('juego.impuestos.efecto', {
              dinero: conMas(dinero - ahora(k)),
              fecha: fechaDe(cambio),
            })
          : t('juego.impuestos.sinEfecto');
        const parametros: ParametrosImpuestos =
          valor === null ? impuestos : conImpuesto(impuestos, k, valor);
        const medio = valor === null ? 0 : tipoMedio(k, parametros, impuestos.desigualdad);
        const cerca = medio / picoDe(impuestos, k);
        consejo.hidden = cerca < CERCA_DEL_PICO;
        consejo.dataset.pasado = String(cerca >= 1);
        consejo.textContent = t(
          cerca >= 1 ? 'juego.impuestos.pasado' : 'juego.impuestos.cercaDelPico',
        );
      };
      const poner = (valor: ValorImpuesto | null): void => {
        borrador.set(k, valor);
        pintarFila();
        pintarResumen();
      };
      const montar = (): void => {
        const quitar = el(
          'button',
          { type: 'button', class: 'boton boton--pequeno' },
          t(
            valorDe(k) === null
              ? 'juego.impuestos.recuperar'
              : existe
                ? 'juego.impuestos.quitar'
                : 'juego.impuestos.noCrear',
          ),
        );
        quitar.addEventListener('click', () => {
          sonar(valorDe(k) === null ? 'impuestoSube' : 'impuestoBaja');
          if (!existe || valorDe(k) === null) borrador.delete(k);
          else borrador.set(k, null);
          if (!existe) abiertos.delete(k);
          pintar();
        });
        cuerpo.replaceChildren(
          el('p', { class: 'presupuesto-ministerio__nota' }, t(`juego.impuestos.ayudas.${k}`)),
          ...(valorDe(k) === null ? [] : mandos(k, poner)),
          efecto,
          consejo,
          el('div', { class: 'impuestos__acciones' }, quitar),
        );
      };
      const detalle = el(
        'details',
        { class: 'presupuesto__ministerio impuestos__impuesto', 'data-impuesto': k },
        el(
          'summary',
          { class: 'presupuesto__resumen' },
          icono(ICONO_IMPUESTO[k]),
          el('span', { class: 'presupuesto__nombre' }, t(`juego.impuestos.nombres.${k}`), tipos),
          cifra,
        ),
        cuerpo,
      );
      pintarFila();
      if (abiertos.has(k)) {
        detalle.open = true;
        montar();
      }
      // (Los mandos se crean al abrirlo.)
      detalle.addEventListener('toggle', () => {
        if (detalle.open && !abiertos.has(k)) {
          abiertos.add(k);
          montar();
        } else if (!detalle.open) abiertos.delete(k);
      });
      return detalle;
    };

    const tiene = (k: Impuesto): boolean => impuestos.activos[k] || borrador.has(k);
    const grupos = [...new Set(IMPUESTOS.map((k) => DEFINICIONES[k].grupo))].map((grupo) => {
      const suyos = IMPUESTOS.filter((k) => DEFINICIONES[k].grupo === grupo && tiene(k));
      return suyos.length === 0
        ? null
        : el(
            'section',
            { class: 'impuestos__grupo' },
            el('h3', { class: 'panel-pais__apartado' }, t(`juego.impuestos.grupos.${grupo}`)),
            ...suyos.map(fila),
          );
    });
    const pendientes = pendientesDe(presupuesto, actual.fecha).filter(({ cambio }) =>
      ES_DE_IMPUESTOS.has(cambio.tipo),
    );
    const enCamino = new Set(
      pendientes.flatMap(({ cambio }) =>
        cambio.tipo === 'crearImpuesto' ? [cambio.impuesto] : [],
      ),
    );
    const faltan = IMPUESTOS.filter(
      (k) => !tiene(k) && !enCamino.has(k) && sePuedeCrear(impuestos, k),
    );
    const crear = el(
      'ul',
      { class: 'impuestos__nuevos' },
      ...faltan.map((k) => {
        const boton = el(
          'button',
          { type: 'button', class: 'boton boton--pequeno' },
          icono(ICONO_IMPUESTO[k]),
          t(`juego.impuestos.nombres.${k}`),
        );
        boton.addEventListener('click', () => {
          sonar('impuestoSube');
          borrador.set(k, PROPUESTA[k] ?? DEFINICIONES[k].pico / 4);
          abiertos.add(k);
          pintar();
        });
        return el('li', {}, boton);
      }),
    );
    const lista = listaDePendientes(pendientes);
    const sumergida = economiaSumergida(
      impuestos,
      nivel,
      presupuesto.servicios?.calidad.economia ?? 50,
    );
    elemento.replaceChildren(
      el(
        'dl',
        { class: 'presupuesto-editable__resumen' },
        dato(
          t('juego.impuestos.total'),
          t('juego.impuestos.recauda', {
            dinero: dolares(enImpuestos),
            parte: porcentaje(ingresos > 0 ? (enImpuestos / ingresos) * 100 : 0),
          }),
        ),
        dato(t('juego.impuestos.sumergida'), porcentaje(sumergida * 100)),
      ),
      el('p', { class: 'presupuesto-ministerio__nota' }, t('juego.impuestos.sumergidaNota')),
      ...grupos.filter((g) => g !== null),
      ...(faltan.length > 0
        ? [
            el('h3', { class: 'panel-pais__apartado' }, t('juego.impuestos.crearTitulo')),
            el('p', { class: 'presupuesto-ministerio__nota' }, t('juego.impuestos.crearNota')),
            crear,
          ]
        : []),
      ...(lista ? [lista] : []),
      el('div', { class: 'presupuesto-editable__pie impuestos__pie' }, cambioTotal, aprobar, aviso),
    );
    pintarResumen();
  };

  const vista: VistaImpuestos = { elemento, actualizar: pintar };
  pintar();
  vistas.add(vista);
  return vista;
}

function dato(nombre: string, valor: string): HTMLElement {
  return el('div', { class: 'panel-pais__fila' }, el('dt', {}, nombre), el('dd', {}, valor));
}
