/**
 * Los deslizadores de un impuesto (tareas f21-t3 y f25-t2): uno por cada tipo y, en el IRPF, un ajuste
 * general y sus tramos. Los usan la ventana de impuestos y el simulador.
 */
import { dolaresPorPersona } from '../compartido/formato';
import { t } from '../i18n';
import {
  conImpuesto,
  DEFINICIONES,
  MAXIMO_TRAMOS,
  type Impuesto,
  type ImpuestosPais,
  type TramoIrpf,
  type ValorImpuesto,
} from '../sim/impuestos';
import { textoTipo } from './cambios-presupuesto';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';

/** Hasta dónde llega el ajuste general del IRPF (en %). */
export const LIMITES_IRPF = [-30, 30] as const;

export interface OpcionesMandos {
  k: Impuesto;
  /** El valor del que se parte. */
  valor: ValorImpuesto;
  impuestos: ImpuestosPais;
  /** El sueldo medio al año, para los tramos del IRPF. */
  sueldo: number;
  /** Al mover algo, con el valor nuevo. */
  alCambiar: (valor: ValorImpuesto) => void;
  /** Al soltar un mando. */
  alSoltar?: () => void;
  /** Cuando cambian los tramos (o se suelta el ajuste general): hay que volver a crear los mandos. */
  repintar: () => void;
}

/** Los mandos de un impuesto. */
export function mandosDeImpuesto(o: OpcionesMandos): HTMLElement[] {
  const { k, valor: deAhora, alCambiar } = o;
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
      alSoltar: (v) => {
        sonar(v >= valor ? 'impuestoSube' : 'impuestoBaja');
        o.alSoltar?.();
      },
    }).elemento;
  const valor = deAhora;
  if (typeof valor === 'number') {
    return [uno(t('juego.impuestos.tipo'), valor, (v) => alCambiar(v))];
  }
  if (Array.isArray(valor)) return mandosIrpf(o, valor, uno);
  const tipos = { ...valor } as Record<string, number>;
  return Object.keys(tipos).map((parte) =>
    uno(t(`juego.impuestos.partes.${parte}`), tipos[parte]!, (v) => {
      tipos[parte] = v;
      alCambiar({ ...tipos } as ValorImpuesto);
    }),
  );
}

/** El IRPF: un ajuste general y cada tramo, con desde qué sueldo se aplica. */
function mandosIrpf(
  { impuestos, sueldo, alCambiar, alSoltar, repintar }: OpcionesMandos,
  tramos: readonly TramoIrpf[],
  uno: (etiqueta: string, valor: number, poner: (v: number) => void) => HTMLElement,
): HTMLElement[] {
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
      repintar();
      alSoltar?.();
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
      repintar();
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
      repintar();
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
    alCambiar([...copia, { desde: ultimo.desde * 1.6, tipo: Math.min(maximo, ultimo.tipo + 3) }]);
    repintar();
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
}
