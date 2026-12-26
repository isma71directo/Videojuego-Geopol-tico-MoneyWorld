/**
 * El precio de la electricidad (Fase 46): lo que pagan los hogares y las empresas, quién lo fija, a quién se corta
 * antes si falta y el riesgo de un apagón. Es una parte de la pestaña «Energía».
 */
import { icono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { probabilidadAlMes } from '../sim/acontecimientos';
import config from '../sim/config/precio-luz.json';
import { preverEnergia, type PrevisionEnergia } from '../sim/decidir-energia';
import { condicionesDePrecio, precioTras, type CambioPrecio } from '../sim/decidir-precio';
import type { EstadoConEnergia } from '../sim/energia';
import { resumenDe } from '../sim/infraestructuras';
import type { EstadoPais } from '../sim/partida';
import {
  conPrecio,
  CORTES,
  encarecida,
  loQueCuestaDarla,
  pagaDeMas,
  REGIMENES,
  type RegimenLuz,
} from '../sim/precio-luz';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { porMwh, teravatios } from './nombres-infraestructuras';
import { eleccion, nombreZona, redondo } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';

const v = 'juego.energia.precio';
const ANIOS = [2, 5, 10] as const;
type EstadoE = EstadoPais & EstadoConEnergia;

/** Lo que se prueba antes de aplicarlo. */
let mirada: { partida: string; prueba: CambioPrecio } = { partida: '', prueba: {} };
/** Lo previsto sin cambiar nada: se guarda mientras no cambie el mes ni lo decidido. */
let previsto: { clave: string; anios: PrevisionEnergia[] } = { clave: '', anios: [] };

type Visto = Pick<PrevisionEnergia, 'hogares' | 'industria' | 'margen' | 'falta' | 'paga'>;
const conSignoDolares = (n: number): string => (n > 0 ? `+${dolares(n)}` : dolares(n));
/** (En la tabla, la unidad va en el nombre de la fila.) */
const soloDolares = (n: number): string => `${Math.round(n)} $`;
const FILAS: FilaDeAnios<Visto>[] = [
  ['hogares', (p) => p.hogares, soloDolares, -1, 1],
  ['industria', (p) => p.industria, soloDolares, -1, 1],
  ['margen', (p) => 100 * p.margen, (n) => `${Math.round(n)} %`, 1, 1],
  ['falta', (p) => p.falta, teravatios, -1, 0.05],
  ['paga', (p) => p.paga, conSignoDolares, -1, 1e6],
];

export function elPrecio(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  repintar: () => void,
): HTMLElement[] {
  const { partida } = opciones;
  const { energia } = estado;
  if (!conPrecio(energia)) return [];
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, prueba: {} };
  const { precio } = energia;
  const [casas, resto] = encarecida(energia);
  const conCambio = (n: number, veces: number): string =>
    Math.abs(veces - 1) < 0.005
      ? porMwh(n)
      : t(`${v}.desde2010`, { precio: porMwh(n), cambio: cambioPorCiento(veces - 1) });
  const diferencia = precio.estado * estado.economia.nivelPrecios;
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.titulo`) },
      titulo(t(`${v}.titulo`)),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${v}.mayor`), porMwh(precio.mayor)),
        cifra(
          t(`${v}.hogares`),
          conCambio(precio.hogares, casas),
          tonoDe(redondo(10 * (1 - casas))),
        ),
        cifra(
          t(`${v}.industria`),
          conCambio(precio.industria, resto),
          tonoDe(redondo(10 * (1 - resto))),
        ),
        ...(Math.abs(diferencia) >= 1e6
          ? [
              cifra(
                t(`${v}.${diferencia > 0 ? 'paga' : 'gana'}`),
                t('juego.obras.alAnio', { n: dolares(Math.abs(diferencia)) }),
                diferencia > 0 ? 'mal' : 'bien',
              ),
            ]
          : []),
      ),
      ...loQueSeDecide(opciones, estado, repintar),
    ),
    elApagon(opciones, estado),
  ];
}

function loQueSeDecide(
  { partida, decidir }: OpcionesPanorama,
  estado: EstadoE,
  repintar: () => void,
): HTMLElement[] {
  const { energia } = estado;
  if (!conPrecio(energia)) return [];
  const { precio } = energia;
  const cuerpo = el('div', { class: 'precio-luz__efecto', 'aria-live': 'polite' });
  const { prueba } = mirada;
  const regimen = prueba.regimen ?? precio.regimen;
  const probar = (cambio: CambioPrecio): void => {
    mirada.prueba = { ...mirada.prueba, ...cambio };
    repintar();
  };
  const pintar = (): void => {
    const nuevo = precioTras(energia, mirada.prueba);
    const c = nuevo && condicionesDePrecio(estado, mirada.prueba);
    const clave = `${partida.id}|${partida.fecha.slice(0, 7)}|${JSON.stringify([energia.politica, precio, estado.infraestructuras.obras.length])}`;
    if (previsto.clave !== clave) {
      previsto = { clave, anios: preverEnergia(estado, null, ANIOS, partida.fecha) };
    }
    const iguales = previsto.anios;
    const previstos = nuevo
      ? preverEnergia(estado, { precio: mirada.prueba }, ANIOS, partida.fecha)
      : iguales;
    cuerpo.replaceChildren(
      tablaDeAnios<Visto>({
        v: `${v}.prevision`,
        anios: ANIOS,
        filas: FILAS,
        hoy: {
          hogares: precio.hogares,
          industria: precio.industria,
          margen: energia.margen,
          falta: energia.falta,
          paga: pagaDeMas(energia) * estado.economia.nivelPrecios,
        },
        previstos,
        iguales: nuevo ? iguales : null,
      }),
      ...(c
        ? [
            el(
              'ul',
              { class: 'gob__cifras' },
              ...(['hogares', 'industria'] as const).flatMap((k) =>
                Math.abs(c[k][1] - c[k][0]) >= 0.5
                  ? [
                      cifra(
                        t(`${v}.${k}`),
                        `${Math.round(c[k][0])} → ${porMwh(c[k][1])}`,
                        tonoDe(c[k][0] - c[k][1]),
                      ),
                    ]
                  : [],
              ),
              ...(Math.abs(c.estado) >= 1e6
                ? [cifra(t(`${v}.cambioEstado`), conSignoDolares(c.estado), tonoDe(-c.estado))]
                : []),
              ...(Math.abs(c.precios) >= 0.0005
                ? [
                    cifra(
                      t(`${v}.precios`),
                      cambioPorCiento(c.precios),
                      tonoDe(-Math.round(1000 * c.precios)),
                    ),
                  ]
                : []),
              ...(c.confianza
                ? [cifra(t('juego.energia.confianza'), conSigno(c.confianza), tonoDe(c.confianza))]
                : []),
              cifra(t('juego.obras.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
            ),
            el(
              'div',
              { class: 'gob__acciones' },
              boton(
                t(`${v}.aplicar`),
                () => {
                  const precioNuevo = mirada.prueba;
                  mirada.prueba = {};
                  sonar('presupuestoAprobado');
                  decidir({ tipo: 'energia', accion: { precio: precioNuevo } });
                  repintar();
                },
                { class: 'boton boton--principal', 'data-foco': 'precio-aplicar' },
              ),
              boton(
                t('juego.leyPoblacion.deshacer'),
                () => {
                  mirada.prueba = {};
                  sonar('pestana');
                  repintar();
                },
                { 'data-foco': 'precio-deshacer' },
              ),
            ),
          ]
        : []),
    );
  };
  pintar();
  const cortes = prueba.cortes ?? precio.cortes ?? 'turnos';
  return [
    eleccion(
      t(`${v}.quien`),
      REGIMENES,
      regimen,
      (x) => t(`${v}.regimenes.${x}`),
      (x) => {
        const { cortes: suyos } = mirada.prueba;
        mirada.prueba = suyos ? { cortes: suyos } : {};
        if (x === precio.regimen) repintar();
        else probar({ regimen: x, ...(x === 'maximo' ? { tope: 0.9 } : {}) });
      },
    ),
    nota(t(`${v}.notas.${regimen}`)),
    ...losMandos(estado, regimen, pintar),
    eleccion(
      t(`${v}.cortes.titulo`),
      CORTES,
      cortes,
      (x) => t(`${v}.cortes.${x}`),
      (x) => probar({ cortes: x }),
    ),
    nota(t(`${v}.notasCortes.${cortes}`)),
    cuerpo,
  ];
}
/** Los mandos de cada forma de fijarlo: las dos tarifas, o el precio máximo. */
function losMandos({ energia }: EstadoE, regimen: RegimenLuz, pintar: () => void): HTMLElement[] {
  if (!conPrecio(energia) || regimen === 'mercado') return [];
  const { precio } = energia;
  const cien = (n: number): number => Math.round(100 * n);
  if (regimen === 'maximo') {
    const [min, max] = config.maximo.limites as [number, number];
    const suyo = mirada.prueba.tope ?? (precio.tope ?? precio.mayor) / precio.mayor;
    const { elemento, control } = crearDeslizador({
      etiqueta: t(`${v}.tope`),
      min: cien(min),
      max: cien(max),
      paso: config.tarifa.paso,
      valor: cien(suyo),
      formato: (n) =>
        t(`${v}.topeEs`, { precio: porMwh((n / 100) * precio.mayor), n: String(Math.round(n)) }),
      alCambiar: (n) => {
        mirada.prueba = { ...mirada.prueba, tope: n / 100 };
        pintar();
      },
    });
    control.dataset.foco = 'precio-tope';
    return [elemento];
  }
  // (Lo que costaría con el mercado, sin un precio máximo.)
  const cuesta = loQueCuestaDarla({ ...energia, precio: { ...precio, regimen: 'regulada' } });
  const hoy = [precio.hogares / cuesta[0], precio.industria / cuesta[1]] as [number, number];
  const [min, max] = config.tarifa.limites as [number, number];
  return (['hogares', 'industria'] as const).map((cual, k) => {
    const { elemento, control } = crearDeslizador({
      etiqueta: t(`${v}.tarifas.${cual}`),
      min: cien(min),
      max: cien(max),
      paso: 1,
      valor: cien(mirada.prueba.tarifas?.[k] ?? hoy[k]!),
      formato: (n) =>
        t(`${v}.tarifa`, { precio: porMwh((n / 100) * cuesta[k]!), n: String(Math.round(n)) }),
      alCambiar: (n) => {
        const tarifas = [...(mirada.prueba.tarifas ?? hoy)] as [number, number];
        tarifas[k] = n / 100;
        mirada.prueba = { ...mirada.prueba, tarifas };
        pintar();
      },
    });
    control.dataset.foco = `precio-${cual}`;
    return elemento;
  });
}

/** El riesgo de un apagón y de qué depende. */
function elApagon({ partida }: OpcionesPanorama, estado: EstadoE): HTMLElement {
  const { energia } = estado;
  const alMes = estado.economia
    ? probabilidadAlMes('apagon', partida.jugador.paisId, estado as never)
    : 0;
  const alAnio = 1 - (1 - alMes) ** 12;
  const lineas = resumenDe(estado, 'lineas');
  const atasco = energia.red.atasco / Math.max(1e-6, energia.demanda);
  const { apagon } = energia;
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.apagon.titulo`) },
    titulo(t(`${v}.apagon.titulo`)),
    ...(apagon && apagon.hasta >= partida.fecha
      ? [
          el(
            'p',
            { class: 'energia__falta', role: 'status' },
            icono('bombilla'),
            t(`${v}.apagon.enMarcha`, {
              regiones: apagon.regiones.map((id) => nombreZona(id, partida)).join(', '),
              fecha: formatearFecha(apagon.hasta),
            }),
          ),
        ]
      : []),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(
        t(`${v}.apagon.alAnio`),
        porCiento(alAnio),
        alAnio > 0.3 ? 'mal' : alAnio < 0.1 ? 'bien' : undefined,
      ),
      cifra(
        t(`${v}.apagon.estado`),
        t('juego.regiones.sobreCien', { n: Math.round(lineas.estado) }),
        tonoDe(redondo(lineas.estado - estado.infraestructuras.base.lineas.estado)),
      ),
      cifra(t(`${v}.apagon.llenas`), porCiento(atasco), atasco > 0.01 ? 'mal' : 'bien'),
      cifra(
        t(`${v}.apagon.margen`),
        porCiento(energia.margen),
        energia.margen < 1.1 ? 'mal' : 'bien',
      ),
    ),
    nota(t(`${v}.apagon.nota`)),
  );
}
