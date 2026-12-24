/**
 * El simulador de impuestos (tarea f25-t2), en Gobierno › Impuestos › Simulador: probar cambios sin
 * aprobarlos («si subes el IVA un punto, recaudarás X»).
 *
 * - Se prueban ideas de un clic o cualquier impuesto, con los mismos mandos que en su ventana.
 * - El resultado compara no tocar nada con hacerlo, dentro de 6 meses, un año o dos: lo que se
 *   recauda, el saldo, la deuda, la economía, el paro, los precios, la desigualdad, las empresas y
 *   las protestas. Al elegir una fila, su gráfico mes a mes.
 * - Si convence, los mismos cambios se llevan al Parlamento; si no, se descartan.
 * - Al aprobarlos se recuerda lo previsto, para compararlo con lo que pasa de verdad.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { EconomiaPais } from '../sim/economia';
import type { PrevisionRecordada } from '../sim/efectos-impuestos';
import { fechaDeAplicacion } from '../sim/hacienda';
import {
  DEFINICIONES,
  IMPUESTOS,
  propuestaDe,
  recaudacionCon,
  sePuedeCrear,
  tipoEfectivoDe,
  valorDelImpuesto,
  type Impuesto,
  type ImpuestosPais,
  type ValorImpuesto,
} from '../sim/impuestos';
import { votaDeCada } from '../sim/medidas';
import { preverVotacion } from '../sim/parlamento';
import {
  basesDeIngresos,
  salarioMedio,
  type CambioPresupuesto,
  type PresupuestoPais,
} from '../sim/presupuesto';
import { simular, type MesPrevisto } from '../sim/prevision';
import { textoValorImpuesto } from './cambios-presupuesto';
import { reducirMovimiento } from './componentes/animacion';
import { COLORES_SERIES } from './componentes/escalas';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { textoMes } from './economia-en-vivo';
import {
  anadirVista,
  cambiosDelBorrador,
  conMas,
  ICONO_IMPUESTO,
  PROPUESTA,
  type BorradorImpuestos,
  type ImpuestosPresentados,
  type VistaImpuestos,
} from './impuestos-vista';
import { curvaImpuesto } from './curva-impuesto';
import { mandosDeImpuesto } from './mandos-impuesto';
import { cuandoSeVota, previsionVoto } from './parlamento-vista';
import { ordenadosEnElMes, sellar, type FuenteEditor } from './presupuesto-editable';
import './estilos/presupuesto.css';
import './estilos/impuestos.css';
import './estilos/simulador.css';

/** Hasta cuándo se puede mirar (meses). */
export const PLAZOS_SIMULADOR = [6, 12, 24] as const;
type PlazoSimulador = (typeof PLAZOS_SIMULADOR)[number];
/** Cada cuántos meses se escribe la fecha en el gráfico. */
const CADA_CUANTO: Record<PlazoSimulador, number> = { 6: 2, 12: 3, 24: 6 };

const con1 = (n: number, decimales = 1): string =>
  n.toLocaleString('es-ES', { maximumFractionDigits: decimales });
const signo = (n: number, unidad = '', decimales = 2): string => {
  const cifra = con1(Math.abs(n), decimales);
  return cifra === '0' ? '=' : `${n > 0 ? '+' : '−'}${cifra}${unidad}`;
};

/** Un cambio en %, con su signo («0 %» si no cambia). */
const enPorcentaje = (n: number): string => {
  const texto = signo(n, ' %', 1);
  return texto === '=' ? '0 %' : texto;
};

interface Medida {
  icono: NombreIcono;
  /** El valor de un mes (con el de hoy, por si se mide desde él). */
  valor: (mes: MesPrevisto, hoy: MesPrevisto) => number;
  texto: (valor: number) => string;
  /** Lo que cambia al hacerlo. */
  cambio: (con: number, sin: number) => string;
  /** ¿Más es mejor? */
  masEsMejor: boolean;
}

/** Todo lo que se compara, por orden. */
export const MEDIDAS = {
  recaudacion: {
    icono: 'hacienda',
    valor: (m) => m.recaudacion,
    texto: dolares,
    cambio: (con, sin) => conMas(con - sin),
    masEsMejor: true,
  },
  saldo: {
    icono: 'presupuesto',
    valor: (m) => m.saldo,
    texto: dineroConSigno,
    cambio: (con, sin) => conMas(con - sin),
    masEsMejor: true,
  },
  deuda: {
    icono: 'deuda',
    valor: (m) => m.deuda,
    texto: dolares,
    cambio: (con, sin) => conMas(con - sin),
    masEsMejor: false,
  },
  pib: {
    icono: 'pib',
    valor: (m, hoy) => (m.pib / hoy.pib - 1) * 100,
    texto: enPorcentaje,
    cambio: (con, sin) => signo(con - sin, ' %'),
    masEsMejor: true,
  },
  paro: {
    icono: 'paro',
    valor: (m) => m.paro * 100,
    texto: porcentaje,
    cambio: (con, sin) => signo(con - sin),
    masEsMejor: false,
  },
  precios: {
    icono: 'inflacion',
    valor: (m, hoy) => (m.precios / hoy.precios - 1) * 100,
    texto: enPorcentaje,
    cambio: (con, sin) => signo(con - sin),
    masEsMejor: false,
  },
  desigualdad: {
    icono: 'igualdad',
    valor: (m) => m.gini,
    texto: (v) => con1(v),
    cambio: (con, sin) => signo(con - sin),
    masEsMejor: false,
  },
  empresas: {
    icono: 'empresas',
    valor: (m, hoy) => (m.empresas / hoy.empresas - 1) * 100,
    texto: enPorcentaje,
    cambio: (con, sin) => signo(con - sin),
    masEsMejor: true,
  },
  protestas: {
    icono: 'megafono',
    valor: (m) => (m.protestas ?? 0) * 100,
    texto: (v) => porcentaje(v),
    cambio: (con, sin) => signo(con - sin, '', 1),
    masEsMejor: false,
  },
} as const satisfies Record<string, Medida>;
export type NombreMedida = keyof typeof MEDIDAS;
const NOMBRES = Object.keys(MEDIDAS) as NombreMedida[];

/** Las ideas de un clic: qué impuesto cambian y cómo (sobre lo que ya se esté probando). */
const sumar = (valor: number, puntos: number, k: Impuesto): number =>
  Math.min(DEFINICIONES[k].maximo, Math.max(0, Math.round((valor + puntos) * 100) / 100));
type Idea = { k: Impuesto; cambiar: (valor: ValorImpuesto) => ValorImpuesto };
const parte = (k: Impuesto, clave: string, puntos: number): Idea => ({
  k,
  cambiar: (valor) => {
    const tipos = valor as unknown as Record<string, number>;
    return { ...tipos, [clave]: sumar(tipos[clave]!, puntos, k) } as unknown as ValorImpuesto;
  },
});
export const IDEAS: Record<string, Idea> = {
  ivaSube: parte('iva', 'general', 1),
  ivaBaja: parte('iva', 'general', -1),
  irpfSube: {
    k: 'irpf',
    cambiar: (valor) =>
      (valor as { desde: number; tipo: number }[]).map(({ desde, tipo }) => ({
        desde,
        tipo: sumar(tipo, tipo * 0.1, 'irpf'),
      })),
  },
  sociedadesSube: parte('sociedades', 'general', 5),
  cotizacionesBaja: parte('cotizaciones', 'empresa', -2),
  patrimonioSube: {
    k: 'patrimonio',
    cambiar: (valor) => sumar(valor as number, 0.5, 'patrimonio'),
  },
};

/** Los meses desde enero de 2010. */
const mesDe = (fecha: string): number =>
  (Number(fecha.slice(0, 4)) - 2010) * 12 + Number(fecha.slice(5, 7)) - 1;

export interface OpcionesSimulador {
  fuente: FuenteEditor;
  /** Lleva los cambios al Parlamento. */
  ordenar: (cambios: CambioPresupuesto[]) => void;
  /** Lo que se prepara (el mismo que en la pestaña «Impuestos»). */
  borrador: BorradorImpuestos;
}

export function vistaSimulador(opciones: OpcionesSimulador): VistaImpuestos {
  const { borrador } = opciones;
  /** Los que están sobre la mesa, aunque aún no se hayan movido. */
  const elegidos = new Set<Impuesto>();
  const cerrados = new Set<Impuesto>();
  let plazo: PlazoSimulador = 12;
  let medida: NombreMedida = 'recaudacion';
  let animarGrafico = true;

  const elemento = el('section', {
    class: 'simulador',
    'aria-label': t('juego.simulador.titulo'),
  });
  const mesa = el('div', { class: 'simulador__mesa' });
  const resultado = el('div', { class: 'simulador__resultado' });
  const pie = el('div', { class: 'presupuesto-editable__pie impuestos__pie' });
  const aviso = el('p', { class: 'presupuesto-editable__aviso', role: 'status' });
  /** Arriba, siempre a la vista: dentro de cuánto y lo que se recaudaría. */
  const cabecera = el('div', { class: 'simulador__cabecera' });
  const cuerpo = el('div', { class: 'simulador__cuerpo' }, mesa, resultado);

  type Datos = NonNullable<ReturnType<FuenteEditor>> & {
    presupuesto: PresupuestoPais;
    economia: EconomiaPais;
  };
  const datos = (): Datos | null => {
    const actual = opciones.fuente();
    return actual?.presupuesto && actual.economia ? (actual as Datos) : null;
  };
  const simulacion = (d: Datos, cambios: readonly CambioPresupuesto[]): MesPrevisto[] =>
    simular(
      d.id ?? '',
      {
        economia: d.economia,
        presupuesto: d.presupuesto,
        mercado: d.mercado ?? null,
        tesoreria: d.tesoreria ?? 0,
      },
      {
        fecha: d.fecha,
        // (Con lo que ya se ha aprobado este mes, que el motor aún no ha aplicado.)
        cambios: [...ordenadosEnElMes(d.fecha), ...cambios],
        meses: PLAZOS_SIMULADOR.at(-1),
        dureza: d.dureza,
        banco: d.banco,
        cambio: d.cambio,
        banca: d.banca,
        popularidad: d.popularidad,
      },
    ).meses;
  const barras = barrasPorGrupo();
  /** Lo que se recaudaría de más (o de menos) y lo que ya se ha contado con monedas. */
  let ganancia = 0;
  let contada = 0;
  /** Al soltar un mando o elegir una idea: las monedas entran en la caja o salen de ella. */
  const moverLaCaja = (): void => {
    const cambio = ganancia - contada;
    contada = ganancia;
    if (Math.abs(cambio) < 1) return;
    sonar(cambio > 0 ? 'cajaSube' : 'cajaBaja');
    monedas(cabecera, cambio > 0);
  };
  /** No tocar nada: no cambia mientras se mueve un mando. */
  let sinTocar: MesPrevisto[] = [];

  const valorDe = (k: Impuesto, impuestos: ImpuestosPais): ValorImpuesto | null =>
    borrador.has(k)
      ? borrador.get(k)!
      : impuestos.activos[k]
        ? valorDelImpuesto(impuestos, k)
        : null;

  /** Pone un impuesto sobre la mesa. */
  const elegir = (k: Impuesto, impuestos: ImpuestosPais): void => {
    elegidos.add(k);
    cerrados.delete(k);
    if (valorDe(k, impuestos) === null && !impuestos.activos[k]) {
      borrador.set(k, PROPUESTA[k] ?? propuestaDe(k));
    }
  };

  const pintarMesa = (d: Datos): void => {
    const { impuestos } = d.presupuesto;
    const bases = basesDeIngresos(d.economia);
    const sueldo = salarioMedio(d.presupuesto, d.economia);
    // (Lo que ya está en trámite no se puede volver a llevar: tarea f34-a2.)
    const enTramite = votaDeCada(d.gabinete);
    const enMesa = [...new Set([...elegidos, ...borrador.keys()])];

    const ideas = Object.entries(IDEAS)
      .filter(
        ([, { k }]) => impuestos.activos[k] && !enTramite.has(k) && valorDe(k, impuestos) !== null,
      )
      .map(([nombre, { k, cambiar }]) => {
        const boton = el(
          'button',
          { type: 'button', class: 'boton boton--pequeno', 'data-idea': nombre },
          icono(ICONO_IMPUESTO[k]),
          t(`juego.simulador.ideas.${nombre}`),
        );
        boton.addEventListener('click', () => {
          const nuevo = cambiar(valorDe(k, impuestos)!);
          // (Plegado: la idea ya está puesta y así se ve antes lo que pasaría.)
          if (!enMesa.includes(k)) cerrados.add(k);
          elegidos.add(k);
          borrador.set(k, nuevo);
          pintar();
          moverLaCaja();
        });
        return el('li', {}, boton);
      });

    const libres = IMPUESTOS.filter(
      (k) =>
        !enMesa.includes(k) &&
        !enTramite.has(k) &&
        (impuestos.activos[k] || sePuedeCrear(impuestos, k)),
    );
    const lista = el(
      'select',
      { class: 'impuestos__elegir simulador__anadir', 'aria-label': t('juego.simulador.anadir') },
      el('option', { value: '' }, t('juego.simulador.anadir')),
      ...[...new Set(libres.map((k) => DEFINICIONES[k].grupo))].map((grupo) =>
        el(
          'optgroup',
          { label: t(`juego.impuestos.grupos.${grupo}`) },
          ...libres
            .filter((k) => DEFINICIONES[k].grupo === grupo)
            .map((k) =>
              el(
                'option',
                { value: k },
                impuestos.activos[k]
                  ? t(`juego.impuestos.nombres.${k}`)
                  : t('juego.simulador.crear', { nombre: t(`juego.impuestos.nombres.${k}`) }),
              ),
            ),
        ),
      ),
    );
    lista.addEventListener('change', () => {
      const k = lista.value as Impuesto;
      if (!k) return;
      sonar('impuestoSube');
      elegir(k, impuestos);
      pintar();
    });

    /** La tarjeta de un impuesto que se prueba. */
    const tarjeta = (k: Impuesto): HTMLElement => {
      const tipos = el('span', { class: 'impuestos__tipos' });
      const cifra = el('span', { class: 'presupuesto__valor' });
      const desde = el('p', { class: 'simulador__desde' });
      const curva = curvaImpuesto(k, impuestos, bases[DEFINICIONES[k].categoria]);
      const pintarTarjeta = (): void => {
        const valor = valorDe(k, impuestos);
        const antes = impuestos.activos[k] ? valorDelImpuesto(impuestos, k) : null;
        const texto = (v: ValorImpuesto | null) =>
          v === null ? t('juego.simulador.noHay') : textoValorImpuesto(k, v);
        const [cambio] = cambiosDelBorrador(new Map([[k, valor]]), impuestos);
        tipos.textContent = cambio
          ? t('juego.simulador.deA', { antes: texto(antes), despues: texto(valor) })
          : texto(valor);
        const dinero =
          recaudacionCon(k, valor, impuestos, bases) -
          tipoEfectivoDe(k, impuestos) * bases[DEFINICIONES[k].categoria];
        cifra.textContent = cambio ? conMas(dinero) : '';
        cifra.dataset.tono = dinero > 0 ? 'bien' : 'mal';
        curva.poner(valor);
        desde.textContent = cambio
          ? t('juego.simulador.desde', {
              fecha: formatearFechaLarga(fechaDeAplicacion(cambio, d.fecha, d.economia.nivelRenta)),
            })
          : t('juego.simulador.mueve');
      };
      const quitar = el(
        'button',
        {
          type: 'button',
          class: 'boton boton--pequeno',
          'aria-label': t('juego.simulador.dejarDe', { nombre: t(`juego.impuestos.nombres.${k}`) }),
        },
        t('juego.simulador.dejar'),
      );
      quitar.addEventListener('click', () => {
        sonar('impuestoBaja');
        elegidos.delete(k);
        borrador.delete(k);
        pintar();
      });
      const suprimir = el(
        'button',
        { type: 'button', class: 'boton boton--pequeno' },
        t(
          valorDe(k, impuestos) === null
            ? 'juego.simulador.noSuprimir'
            : 'juego.simulador.suprimir',
        ),
      );
      suprimir.addEventListener('click', () => {
        const estaba = valorDe(k, impuestos) === null;
        sonar(estaba ? 'impuestoSube' : 'impuestoBaja');
        elegidos.add(k);
        if (estaba) borrador.delete(k);
        else borrador.set(k, null);
        pintar();
      });
      const valor = valorDe(k, impuestos);
      const detalle = el(
        'details',
        { class: 'simulador__impuesto', 'data-impuesto': k },
        el(
          'summary',
          { class: 'presupuesto__resumen' },
          icono(ICONO_IMPUESTO[k]),
          el('span', { class: 'presupuesto__nombre' }, t(`juego.impuestos.nombres.${k}`), tipos),
          cifra,
        ),
        el(
          'div',
          { class: 'impuestos__cuerpo' },
          // (Encima de los mandos: se ve moverse el punto.)
          curva.elemento,
          ...(valor === null
            ? []
            : mandosDeImpuesto({
                k,
                valor,
                impuestos,
                sueldo,
                alCambiar: (nuevo) => {
                  borrador.set(k, nuevo);
                  pintarTarjeta();
                  pintarResultado(d);
                },
                alSoltar: moverLaCaja,
                repintar: () => pintar(),
              })),
          desde,
          el(
            'div',
            { class: 'impuestos__acciones simulador__acciones' },
            quitar,
            impuestos.activos[k] ? suprimir : null,
          ),
        ),
      );
      detalle.open = !cerrados.has(k);
      detalle.addEventListener('toggle', () => {
        if (detalle.open) cerrados.delete(k);
        else cerrados.add(k);
      });
      pintarTarjeta();
      return detalle;
    };

    mesa.replaceChildren(
      el('p', { class: 'simulador__nota' }, t('juego.simulador.nota')),
      el('ul', { class: 'simulador__ideas' }, ...ideas),
      lista,
      ...enMesa.map(tarjeta),
    );
  };

  const pintarResultado = (d: Datos): void => {
    const cambios = cambiosDelBorrador(borrador, d.presupuesto.impuestos);
    const hoy = sinTocar[0]!;
    const conEsto = cambios.length > 0 ? simulacion(d, cambios) : null;
    const sin = sinTocar[plazo]!;
    const con = conEsto?.[plazo] ?? null;

    const plazos = el(
      'div',
      { class: 'simulador__plazos', role: 'group', 'aria-label': t('juego.simulador.cuando') },
      ...PLAZOS_SIMULADOR.map((meses) => {
        const boton = el(
          'button',
          {
            type: 'button',
            class: 'boton boton--pequeno',
            'aria-pressed': String(meses === plazo),
            'data-plazo': meses,
          },
          t(`juego.simulador.plazos.${meses}`),
        );
        boton.addEventListener('click', () => {
          plazo = meses;
          sonar('pestana');
          pintarResultado(d);
          cabecera.querySelector<HTMLElement>(`[data-plazo="${meses}"]`)?.focus();
        });
        return boton;
      }),
    );

    // La frase: «Dentro de un año recaudarás X: Y más que sin tocar nada».
    const nivel = d.economia.nivelRenta;
    const fechas = cambios.map((c) => fechaDeAplicacion(c, d.fecha, nivel)).sort();
    const tarde = con !== null && fechas[0]! > con.fecha;
    const diferencia = con ? con.recaudacion - sin.recaudacion : 0;
    ganancia = diferencia;
    const frase = el(
      'p',
      { class: 'simulador__frase', role: 'status' },
      t(
        con === null
          ? 'juego.simulador.fraseSin'
          : tarde
            ? 'juego.simulador.fraseTarde'
            : diferencia >= 0
              ? 'juego.simulador.fraseMas'
              : 'juego.simulador.fraseMenos',
        {
          cuando: t(`juego.simulador.dentroDe.${plazo}`),
          dinero: dolares((con ?? sin).recaudacion),
          diferencia: dolares(Math.abs(diferencia)),
          fecha: tarde ? formatearFechaLarga(fechas[0]!) : '',
        },
      ),
    );

    const filas = NOMBRES.filter((n) => n !== 'protestas' || sin.protestas !== null).map((n) => {
      const m: Medida = MEDIDAS[n];
      const a = m.valor(sin, hoy);
      const b = con ? m.valor(con, hoy) : null;
      const cambio = b === null ? '' : m.cambio(b, a);
      const boton = el(
        'button',
        {
          type: 'button',
          class: 'simulador__fila',
          'aria-pressed': String(n === medida),
          'data-medida': n,
          title: t(`juego.simulador.medidas.${n}.ayuda`),
        },
        icono(m.icono),
        el('span', { class: 'simulador__nombre' }, t(`juego.simulador.medidas.${n}.nombre`)),
        el('span', {}, m.texto(a)),
        el('span', {}, b === null ? '—' : m.texto(b)),
        el(
          'strong',
          {
            'data-tono':
              b === null || cambio === '=' ? 'igual' : b > a === m.masEsMejor ? 'bien' : 'mal',
          },
          cambio === '=' ? t('juego.simulador.igual') : cambio,
        ),
      );
      boton.addEventListener('click', () => {
        medida = n;
        animarGrafico = true;
        sonar('pestana');
        pintarResultado(d);
        resultado.querySelector<HTMLElement>(`[data-medida="${n}"]`)?.focus();
      });
      return el('li', {}, boton);
    });

    const m: Medida = MEDIDAS[medida];
    const puntosDe = (meses: readonly MesPrevisto[]) =>
      meses
        .slice(0, plazo + 1)
        .map((mes) => [mesDe(mes.fecha), enElEje(medida, m.valor(mes, hoy))] as const);
    const grafico = graficoLineas({
      titulo: t(`juego.simulador.medidas.${medida}.nombre`),
      series: [
        { nombre: t('juego.simulador.sin'), puntos: puntosDe(sinTocar) },
        ...(conEsto ? [{ nombre: t('juego.simulador.con'), puntos: puntosDe(conEsto) }] : []),
      ],
      ancho: 460,
      alto: 170,
      desdeCero: false,
      animado: animarGrafico,
      formatoX: textoMes,
      marcasX: sinTocar
        .slice(0, plazo + 1)
        .map((mes) => mesDe(mes.fecha))
        .filter((_, i) => i % CADA_CUANTO[plazo] === 0),
      formatoY: (v) => (EN_DINERO.has(medida) ? dineroConSigno(v * 1e9) : m.texto(v)),
      nombreX: t('juego.economia.mes'),
    });
    animarGrafico = false;
    barras.poner(sin.grupos, con?.grupos ?? null);

    const { prevista } = d.presupuesto.efectos ?? {};
    cabecera.replaceChildren(
      el(
        'div',
        { class: 'simulador__cuando' },
        el('h3', { class: 'panel-pais__apartado' }, t('juego.simulador.resultado')),
        plazos,
      ),
      frase,
    );
    resultado.replaceChildren(
      el(
        'div',
        { class: 'simulador__fila simulador__fila--titulos', 'aria-hidden': 'true' },
        el('span', {}),
        el('span', {}),
        el('span', {}, t('juego.simulador.sin')),
        el('span', {}, t('juego.simulador.con')),
        el('span', {}, t('juego.simulador.cambia')),
      ),
      el('ul', { class: 'simulador__filas' }, ...filas),
      grafico,
      barras.elemento,
      ...(prevista ? [loQuePaso(prevista)] : []),
      el('p', { class: 'simulador__nota' }, t('juego.simulador.aviso')),
    );
    pintarPie(d, cambios);
  };

  const pintarPie = (d: Datos, cambios: CambioPresupuesto[]): void => {
    const { camara, popularidad, presupuesto, economia, gabinete, reuniones } = d;
    const votos =
      cambios.length > 0 && camara
        ? preverVotacion(
            { presupuesto, economia, camara, popularidad: popularidad ?? 50, gabinete, reuniones },
            cambios,
          )
        : null;
    const llevar = el(
      'button',
      {
        type: 'button',
        class: 'boton boton--principal presupuesto-editable__aprobar',
        disabled: cambios.length === 0,
      },
      t(camara && !camara.vota ? 'juego.parlamento.decretar' : 'juego.parlamento.llevar'),
    );
    llevar.addEventListener('click', () => {
      aviso.textContent = '';
      // (Hasta que se vote, no se puede volver a mandar.)
      llevar.disabled = true;
      opciones.ordenar(cambios);
    });
    const descartar = el(
      'button',
      { type: 'button', class: 'boton', disabled: borrador.size === 0 && elegidos.size === 0 },
      t('juego.simulador.descartar'),
    );
    descartar.addEventListener('click', () => {
      sonar('impuestoBaja');
      borrador.clear();
      elegidos.clear();
      contada = 0;
      aviso.textContent = '';
      pintar();
    });
    pie.replaceChildren(
      ...(votos && camara
        ? [
            el(
              'div',
              { class: 'impuestos__votos' },
              previsionVoto(votos, camara),
              camara.vota ? cuandoSeVota(d.fecha) : null,
            ),
          ]
        : []),
      descartar,
      llevar,
      aviso,
    );
  };

  const pintar = (): void => {
    const d = datos();
    if (!d) {
      elemento.replaceChildren(
        el('p', { class: 'economia__vacio' }, t('juego.presupuesto.sinDatos')),
      );
      return;
    }
    if (cuerpo.parentElement !== elemento) elemento.replaceChildren(cabecera, cuerpo, pie);
    for (const k of votaDeCada(d.gabinete).keys()) {
      borrador.delete(k);
      elegidos.delete(k);
    }
    sinTocar = simulacion(d, []);
    pintarMesa(d);
    pintarResultado(d);
  };

  const presentados = ({ cambios, vota }: ImpuestosPresentados): void => {
    const suyos = cambios.filter(({ impuesto }) => {
      elegidos.delete(impuesto);
      return borrador.delete(impuesto);
    });
    pintar();
    if (suyos.length === 0) return;
    aviso.textContent = vota
      ? t('juego.parlamento.registrada', { fecha: formatearFechaLarga(vota) })
      : t('juego.simulador.aprobado');
    const boton = pie.querySelector<HTMLElement>('.presupuesto-editable__aprobar');
    if (boton) sellar(boton, 'impuestoAprobado', vota && t('juego.parlamento.sello'));
  };
  const vista: VistaImpuestos = { elemento, actualizar: pintar, presentados };
  pintar();
  anadirVista(vista);
  return vista;
}

/** Unas monedas que caen en la frase del resultado (o que salen de ella). */
function monedas(caja: HTMLElement, entran: boolean): void {
  if (reducirMovimiento() || typeof caja.animate !== 'function') return;
  const lluvia = el('div', { class: 'simulador__monedas', 'aria-hidden': 'true' });
  caja.append(lluvia);
  const caidas = Array.from({ length: 9 }, (_, i) => {
    const moneda = el('span', { class: 'simulador__moneda' });
    moneda.style.left = `${8 + i * 10.5}%`;
    lluvia.append(moneda);
    const [lejos, cerca] = [
      { translate: '0 -34px', opacity: 0 },
      { translate: '0 0', opacity: 1 },
    ];
    return moneda.animate(
      entran
        ? [lejos, { ...cerca, offset: 0.7 }, { translate: '0 6px', opacity: 0 }]
        : [{ translate: '0 6px', opacity: 0 }, { ...cerca, offset: 0.3 }, lejos],
      { duration: 460, delay: ((i * 7) % 9) * 32, easing: 'ease-in', fill: 'both' },
    ).finished;
  });
  void Promise.allSettled(caidas).then(() => lluvia.remove());
}

/** Los grupos de impuestos que se enseñan con su nombre; los demás, juntos. */
const GRUPOS_VISIBLES = 5;
const RESTO = 'resto';

/**
 * De dónde sale el dinero (tarea f25-t3): cada grupo de impuestos, sin tocar nada y con esto. Las
 * barras se quedan y solo cambian de largo, para ver cómo crecen o encogen.
 */
export function barrasPorGrupo(): {
  elemento: HTMLElement;
  poner(sin: Record<string, number>, con: Record<string, number> | null): void;
} {
  const lista = el('ul', { class: 'simulador__grupos' });
  const [colorSin, colorCon] = COLORES_SERIES;
  const muestra = (color: string, nombre: string) => {
    const cuadro = el('span', { class: 'grafico__muestra grafico__muestra--cuadro' });
    cuadro.style.background = color;
    return el('li', {}, cuadro, nombre);
  };
  const elemento = el(
    'section',
    { class: 'simulador__reparto', 'aria-label': t('juego.simulador.grupos') },
    el('h3', { class: 'panel-pais__apartado' }, t('juego.simulador.grupos')),
    el(
      'ul',
      { class: 'grafico__leyenda' },
      muestra(colorSin, t('juego.simulador.sin')),
      muestra(colorCon, t('juego.simulador.con')),
    ),
    lista,
  );
  const filas = new Map<string, (sin: number, con: number | null, cima: number) => void>();
  const crear = (grupo: string): void => {
    const [barraSin, barraCon] = [colorSin, colorCon].map((color) => {
      const barra = el('span', { class: 'simulador__barra' });
      barra.style.background = color;
      return barra;
    }) as [HTMLElement, HTMLElement];
    const cifra = el('span', { class: 'simulador__cifra' });
    const cambio = el('strong', {});
    lista.append(
      el(
        'li',
        { class: 'simulador__grupo', 'data-grupo': grupo },
        el(
          'span',
          { class: 'simulador__nombre' },
          t(grupo === RESTO ? 'juego.simulador.gruposResto' : `juego.impuestos.grupos.${grupo}`),
        ),
        cifra,
        cambio,
        el('span', { class: 'simulador__barras', 'aria-hidden': 'true' }, barraSin, barraCon),
      ),
    );
    filas.set(grupo, (sin, con, cima) => {
      barraSin.style.width = `${(sin / cima) * 100}%`;
      barraCon.style.width = `${((con ?? 0) / cima) * 100}%`;
      barraCon.hidden = con === null;
      cifra.textContent = dolares(con ?? sin);
      const diferencia = con === null ? 0 : con - sin;
      const visible = Math.abs(diferencia) >= 0.5e6;
      cambio.textContent = visible ? conMas(diferencia) : '';
      cambio.dataset.tono = diferencia > 0 ? 'bien' : 'mal';
    });
  };
  let orden: string[] = [];
  return {
    elemento,
    poner(sin, con) {
      // (Los que más recaudan sin tocar nada: al mover un mando no cambian de sitio.)
      const grandes = Object.entries(sin)
        .sort(([, a], [, b]) => b - a)
        .slice(0, GRUPOS_VISIBLES)
        .map(([grupo]) => grupo);
      const nuevo = [...grandes, RESTO];
      if (nuevo.join() !== orden.join()) {
        orden = nuevo;
        lista.replaceChildren();
        filas.clear();
        for (const grupo of orden) crear(grupo);
      }
      const de = (origen: Record<string, number>, grupo: string): number =>
        grupo === RESTO
          ? Object.entries(origen).reduce((t, [g, n]) => t + (grandes.includes(g) ? 0 : n), 0)
          : (origen[grupo] ?? 0);
      const cima = Math.max(1, ...orden.map((g) => Math.max(de(sin, g), con ? de(con, g) : 0)));
      for (const grupo of orden) {
        filas.get(grupo)!(de(sin, grupo), con ? de(con, grupo) : null, cima);
      }
    },
  };
}
/** Las que se miden en dinero: en el gráfico, en miles de millones. */
const EN_DINERO = new Set<NombreMedida>(['recaudacion', 'saldo', 'deuda']);
const enElEje = (medida: NombreMedida, valor: number): number =>
  EN_DINERO.has(medida) ? valor / 1e9 : valor;

/** Lo que se previó con los últimos impuestos aprobados, frente a lo que ha pasado. */
export function loQuePaso({ fecha, previsto, real }: PrevisionRecordada): HTMLElement {
  const meses = real.length - 1;
  const [a, b] = [previsto[meses]!, real[meses]!];
  const fila = (nombre: string, antes: string, ahora: string, error: string) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row' }, nombre),
      el('td', {}, antes),
      el('td', {}, ahora),
      el('td', {}, error === '=' ? t('juego.simulador.igual') : error),
    );
  const pct = (v: number): string => porcentaje(v * 100);
  const subida = (v: number, inicio: number): string => signo((v / inicio - 1) * 100, ' %', 1);
  return el(
    'section',
    { class: 'simulador__paso', 'aria-label': t('juego.simulador.paso.titulo') },
    el('h3', { class: 'panel-pais__apartado' }, t('juego.simulador.paso.titulo')),
    el(
      'p',
      { class: 'simulador__nota' },
      t(meses === 0 ? 'juego.simulador.paso.espera' : 'juego.simulador.paso.van', {
        fecha: formatearFechaLarga(fecha),
        meses:
          meses === 1
            ? t('juego.simulador.paso.unMes')
            : t('juego.simulador.paso.meses', { n: meses }),
      }),
    ),
    ...(meses === 0
      ? []
      : [
          el(
            'table',
            { class: 'simulador__tabla' },
            el(
              'thead',
              {},
              el(
                'tr',
                {},
                el('td', {}),
                el('th', { scope: 'col' }, t('juego.simulador.paso.previsto')),
                el('th', { scope: 'col' }, t('juego.simulador.paso.real')),
                el('th', { scope: 'col' }, t('juego.simulador.paso.diferencia')),
              ),
            ),
            el(
              'tbody',
              {},
              fila(
                t('juego.simulador.medidas.recaudacion.nombre'),
                dolares(a.recaudacion),
                dolares(b.recaudacion),
                signo((b.recaudacion / a.recaudacion - 1) * 100, ' %', 1),
              ),
              fila(
                t('juego.simulador.medidas.precios.nombre'),
                subida(a.precios, previsto[0]!.precios),
                subida(b.precios, previsto[0]!.precios),
                signo((b.precios / a.precios - 1) * 100, '', 1),
              ),
              fila(
                t('juego.simulador.medidas.paro.nombre'),
                pct(a.paro),
                pct(b.paro),
                signo((b.paro - a.paro) * 100, '', 1),
              ),
              fila(
                t('juego.simulador.medidas.desigualdad.nombre'),
                con1(a.gini),
                con1(b.gini),
                signo(b.gini - a.gini, '', 1),
              ),
            ),
          ),
          el('p', { class: 'simulador__nota' }, t('juego.simulador.paso.porQue')),
        ]),
  );
}
