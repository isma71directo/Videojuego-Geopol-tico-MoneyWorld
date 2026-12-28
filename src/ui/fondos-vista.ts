/**
 * Mundo › Organizaciones › Obligaciones, en la Unión Europea (Fase 62, tarea f62-t1): lo que se paga y se recibe, en qué se gastan
 * los fondos y con cuánto dinero propio, el límite de gasto con su plazo, y lo que se negocia antes de cada reparto nuevo.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/fondos-union.json';
import {
  conFondos,
  cuentasDe,
  LIMITES_REPARTO,
  NIVELES_PROPIA,
  PASO_REPARTO,
  preverFondos,
  preverMalUso,
  preverTrato,
  PROGRAMAS_UE,
  repartoEntrePaises,
  riesgoDeMalUso,
  TRATOS_UE,
  type FondosUe,
  type NivelPropia,
  type ProgramaUe,
  type RepartoUe,
} from '../sim/fondos-union';
import {
  excesoDe,
  LIMITE_GASTO,
  loQueSobra,
  mejoraDe,
  preverMasTiempo,
  preverMulta,
} from '../sim/limite-gasto';
import type { EstadoPais } from '../sim/partida';
import { totalIngresos, totalGastos } from '../sim/presupuesto';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import type { ConVotos } from './votaciones-vista';
import './estilos/tiendas.css';
import './estilos/obligaciones.css';

const f = 'juego.organizaciones.obligaciones.ue';
const ICONO_PROGRAMA: Record<ProgramaUe, NombreIcono> = {
  campo: 'agricultura',
  regiones: 'regiones',
  obras: 'grua',
  formacion: 'educacion',
};
type ConFondos = EstadoPais & { fondos: FondosUe };

/** El reparto que se está preparando (sin aplicar). */
let borrador: { partida: string; reparto?: RepartoUe; propia?: NivelPropia } = { partida: '' };

/** Una de las salidas: su nombre, lo que pasa y si se puede. */
export function salida(
  nombre: string,
  detalles: readonly (readonly [texto: string, tono?: 'bien' | 'mal' | undefined])[],
  foco: string,
  alPulsar: () => void,
  puede = true,
): HTMLElement {
  const b = boton(
    '',
    () => {
      sonar('boton');
      alPulsar();
    },
    { class: 'tiendas__salida', 'data-foco': foco, ...(puede ? {} : { disabled: '' }) },
  );
  b.append(
    el('strong', {}, nombre),
    ...detalles.map(([texto, tono]) => el('small', { 'data-tono': tono }, texto)),
  );
  return b;
}
export const panel = (parte: string, ...hijos: (HTMLElement | null)[]): HTMLElement =>
  el('section', { class: 'banco__panel', 'data-parte': parte }, ...hijos);

/** Lo que da y lo que pide la Unión Europea a un miembro. */
export function deLaUnion(contexto: ConVotos): HTMLElement[] {
  const estado = contexto.partida.paises[contexto.pais];
  if (!conFondos(estado)) return [];
  if (borrador.partida !== contexto.partida.id) borrador = { partida: contexto.partida.id };
  return [
    ...(estado.fondos.mal ? [elMalUso(contexto)] : []),
    lasCuentas(contexto, estado),
    elReparto(contexto, estado),
    elLimite(contexto, estado),
    ...elTrato(contexto, estado),
  ];
}

function lasCuentas({ partida, pais }: ConVotos, { fondos }: ConFondos): HTMLElement {
  const c = cuentasDe(partida, pais);
  const pierde = c.toca - c.recibe;
  return panel(
    'cuentas',
    titulo(t(`${f}.cuentas.titulo`)),
    nota(t(`${f}.cuentas.nota`)),
    cifras(
      cifra(t(`${f}.cuentas.aporta`), dolares(c.aporta)),
      cifra(t(`${f}.cuentas.recibe`), dolares(c.recibe)),
      cifra(t(`${f}.cuentas.neto`), dineroConSigno(c.neto), tonoDe(c.neto)),
      cifra(t(`${f}.cuentas.propio`), dolares(c.propio)),
      cifra(
        t(`${f}.cuentas.pierde`),
        dolares(pierde),
        pierde > c.toca / 5 ? 'mal' : undefined,
        t(`${f}.cuentas.pierdeQue`),
      ),
    ),
    fondos.retiene
      ? nota(
          t(`${f}.cuentas.retiene`, {
            parte: porCiento(fondos.retiene.parte),
            fecha: formatearFechaLarga(fondos.retiene.hasta),
          }),
          { clase: 'obligaciones__aviso' },
        )
      : null,
  );
}

function elReparto(contexto: ConVotos, estado: ConFondos): HTMLElement {
  const { partida, pais, decide, repintar } = contexto;
  const { fondos } = estado;
  const r = `${f}.reparto`;
  const reparto = borrador.reparto ?? fondos.reparto;
  const propia = borrador.propia ?? fondos.propia;
  const p = preverFondos(partida, pais, { reparto, propia });
  const suma = PROGRAMAS_UE.reduce((n, x) => n + reparto[x], 0);
  const cambia = p.no !== 'igual';
  const espera = (fondos.hasta ?? '') > partida.fecha;
  const mover = (x: ProgramaUe, n: number) => (): void => {
    sonar('pestana');
    borrador.reparto = { ...reparto, [x]: reparto[x] + n };
    repintar();
  };
  const fila = (x: ProgramaUe): HTMLElement => {
    const [min, max] = LIMITES_REPARTO[x];
    const nombre = t(`${r}.programas.${x}.nombre`);
    const paso = (signo: 1 | -1): HTMLElement => {
      const n = signo * PASO_REPARTO;
      const no = espera || reparto[x] + n < min || reparto[x] + n > max;
      return boton(signo > 0 ? '+' : '−', mover(x, n), {
        class: 'obligaciones__paso',
        'aria-label': t(`${r}.${signo > 0 ? 'sube' : 'baja'}`, { programa: nombre }),
        'data-foco': `${x}${signo}`,
        ...(no ? { disabled: '' } : {}),
      });
    };
    return el(
      'li',
      { 'data-programa': x },
      icono(ICONO_PROGRAMA[x]),
      el(
        'div',
        { class: 'obligaciones__que' },
        el('strong', {}, nombre),
        el('small', {}, t(`${r}.programas.${x}.que`)),
      ),
      el(
        'div',
        { class: 'obligaciones__mueve' },
        paso(-1),
        el('b', {}, `${reparto[x]} %`),
        paso(1),
      ),
      el(
        'div',
        { class: 'obligaciones__barra', 'aria-hidden': 'true' },
        el('i', { style: `inline-size:${reparto[x]}%` }),
      ),
      el(
        'span',
        { class: 'obligaciones__dinero' },
        dolares(((p.despues.recibe + p.despues.propio) * reparto[x]) / 100),
      ),
    );
  };
  const { produccion, campo, paro, brecha } = p.efectos;
  const alMenos = (n: number, que: number): number => (Math.abs(n) < que ? 0 : n);
  const nota2 = (n: number): string => cambioPorCiento(alMenos(n, 0.0005));
  return panel(
    'reparto',
    titulo(t(`${r}.titulo`)),
    nota(espera ? t(`${r}.espera`, { fecha: formatearFechaLarga(fondos.hasta!) }) : t(`${r}.nota`)),
    el('ul', { class: 'obligaciones__programas' }, ...PROGRAMAS_UE.map(fila)),
    suma === 100
      ? null
      : nota(t(`${r}.${suma < 100 ? 'falta' : 'sobra'}`, { n: enteros(Math.abs(100 - suma)) }), {
          clase: 'obligaciones__aviso',
        }),
    el(
      'div',
      { class: 'industria__candidatos' },
      el('span', {}, t(`${r}.propia.titulo`)),
      ...NIVELES_PROPIA.map((n) =>
        boton(
          t(`${r}.propia.niveles.${n}`, { usa: porCiento(config.propia.usa[n]!) }),
          () => {
            sonar('pestana');
            borrador.propia = n;
            repintar();
          },
          {
            class: 'industria__candidato',
            'aria-pressed': String(n === propia),
            'data-foco': `propia-${n}`,
          },
        ),
      ),
    ),
    nota(
      t(`${r}.propia.que`, {
        riesgo: porCiento(
          1 - (1 - riesgoDeMalUso(estado as Parameters<typeof riesgoDeMalUso>[0], propia)) ** 12,
        ),
      }),
    ),
    ...(cambia && suma === 100
      ? [
          cifras(
            cifra(
              t(`${r}.cambia.recibe`),
              dineroConSigno(p.despues.recibe - p.antes.recibe),
              tonoDe(p.despues.recibe - p.antes.recibe),
            ),
            cifra(t(`${r}.cambia.cuesta`), dineroConSigno(p.cuesta), tonoDe(-p.cuesta)),
            cifra(
              t(`${r}.cambia.produccion`),
              nota2(produccion),
              tonoDe(alMenos(produccion, 0.0005)),
              t(`${r}.cambia.anios`, { n: Math.round(config.efectos.tarda / 12) }),
            ),
            cifra(t(`${r}.cambia.campo`), nota2(campo), tonoDe(alMenos(campo, 0.0005))),
            cifra(t(`${r}.cambia.paro`), nota2(-paro), tonoDe(alMenos(paro, 0.0005))),
            cifra(
              t(`${r}.cambia.brecha`),
              t(`${r}.cambia.${brecha > 0.0004 ? 'acerca' : brecha < -0.0004 ? 'aleja' : 'igual'}`),
              tonoDe(alMenos(brecha, 0.0004)),
            ),
            cifra(t(`${r}.cambia.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
          ),
          nota(t(`${r}.cambia.nota`, { n: Math.round(config.efectos.tarda / 12) })),
        ]
      : []),
    ...(cambia
      ? [
          el(
            'div',
            { class: 'organizaciones__botones' },
            boton(
              t(`${r}.aplicar`),
              () => {
                sonar('boton');
                borrador = { partida: partida.id };
                decide({ fondos: { reparto, propia } });
              },
              {
                class: 'boton boton--principal',
                'data-foco': 'aplicar-fondos',
                ...(p.no ? { disabled: '' } : {}),
              },
            ),
            boton(
              t(`${r}.deshacer`),
              () => {
                borrador = { partida: partida.id };
                repintar();
              },
              { class: 'boton', 'data-foco': 'deshacer-fondos' },
            ),
          ),
        ]
      : []),
  );
}

function elMalUso({ partida, pais, decide }: ConVotos): HTMLElement {
  const m = `${f}.mal`;
  const p = preverMalUso(partida, pais)!;
  const { mal } = partida.paises[pais]!.fondos!;
  const { imagen, popularidad } = config.mal;
  return panel(
    'mal',
    titulo(t(`${m}.titulo`)),
    nota(t(`${m}.nota`, { dinero: dolares(mal!.dinero), fecha: formatearFechaLarga(mal!.hasta) }), {
      clase: 'obligaciones__aviso',
    }),
    el(
      'div',
      { class: 'tiendas__salidas' },
      salida(
        t(`${m}.devuelve.nombre`),
        [
          [t(`${m}.devuelve.cuesta`, { dinero: dolares(p.devuelve) }), 'mal'],
          [t(`${m}.devuelve.imagen`, { n: conSigno(imagen.devuelve) }), 'bien'],
          [t(`${m}.popularidad`, { n: conSigno(popularidad.devuelve) }), 'mal'],
        ],
        'mal-devuelve',
        () => decide({ malUso: 'devuelve' }),
      ),
      salida(
        t(`${m}.recurre.nombre`),
        [
          [t(`${m}.recurre.gana`, { n: porCiento(p.probabilidad) }), 'bien'],
          [
            t(`${m}.recurre.pierde`, {
              dinero: dolares(p.recurre),
              imagen: conSigno(imagen.pierde),
            }),
            'mal',
          ],
        ],
        'mal-recurre',
        () => decide({ malUso: 'recurre' }),
      ),
    ),
    nota(
      t(`${m}.nada`, {
        parte: porCiento(config.mal.retiene),
        meses: enteros(config.mal.castigo),
      }),
    ),
  );
}

function elLimite({ partida, pais, decide }: ConVotos, estado: ConFondos): HTMLElement {
  const l = `${f}.limite`;
  const g = estado.fondos.gasto ?? {};
  const exceso = excesoDe(estado);
  const ingresa = totalIngresos(estado.presupuesto!);
  const gasta = totalGastos(estado.presupuesto!);
  const pasa = exceso > LIMITE_GASTO;
  const p = preverMasTiempo(partida, pais);
  const multa = preverMulta(estado);
  // (La barra llega al doble de lo que se puede gastar de más, o a lo que haga falta.)
  const tope = Math.max(LIMITE_GASTO * 2.5, exceso * 1.15);
  const sitio = (n: number): string => `${Math.min(100, Math.max(0, (100 * n) / tope))}%`;
  const como = g.hasta ? (pasa ? 'plazo' : 'cumple') : pasa ? 'encima' : 'bien';
  return panel(
    'limite',
    titulo(t(`${l}.titulo`)),
    nota(t(`${l}.nota`, { n: porCiento(LIMITE_GASTO) })),
    el(
      'div',
      {
        class: 'obligaciones__limite',
        'data-tono': pasa ? 'mal' : 'bien',
        role: 'img',
        'aria-label': t(`${l}.barra`, {
          n: porCiento(Math.max(0, exceso)),
          limite: porCiento(LIMITE_GASTO),
        }),
      },
      el('i', { style: `inline-size:${sitio(exceso)}` }),
      el(
        'b',
        { style: `inset-inline-start:${sitio(LIMITE_GASTO)}` },
        el('span', {}, t(`${l}.tope`, { n: porCiento(LIMITE_GASTO) })),
      ),
    ),
    cifras(
      cifra(t(`${l}.ingresa`), dolares(ingresa)),
      cifra(t(`${l}.gasta`), dolares(gasta)),
      cifra(
        t(`${l}.exceso`),
        exceso > 0 ? cambioPorCiento(exceso) : t(`${l}.nada`),
        pasa ? 'mal' : 'bien',
      ),
      ...(pasa
        ? [cifra(t(`${l}.sobra`), dolares(loQueSobra(estado)), 'mal', t(`${l}.sobraQue`))]
        : []),
      ...(g.hasta
        ? [
            cifra(t(`${l}.plazo`), formatearFechaLarga(g.hasta)),
            cifra(
              t(`${l}.mejora`),
              porCiento(mejoraDe(exceso, g.de)),
              mejoraDe(exceso, g.de) >= 0.6 ? 'bien' : 'mal',
              t(`${l}.mejoraQue`),
            ),
          ]
        : []),
      ...(g.multas ? [cifra(t(`${l}.multas`), enteros(g.multas), 'mal')] : []),
    ),
    nota(
      t(`${l}.como.${como}`, {
        meses: enteros(Math.max(1, 12 - (g.encima ?? 0))),
        debajo: enteros(Math.max(1, 6 - (g.debajo ?? 0))),
        multa: dolares(multa.dinero),
        parte: porCiento(multa.retiene),
      }),
      pasa ? { clase: 'obligaciones__aviso' } : {},
    ),
    ...(p && p.no !== 'cumple'
      ? [
          el(
            'div',
            { class: 'tiendas__salidas' },
            salida(
              t(`${l}.pide.nombre`),
              p.no === 'negado'
                ? [[t(`${l}.pide.negado`), 'mal']]
                : p.no === 'pronto'
                  ? [[t(`${l}.pide.pronto`, { fecha: formatearFechaLarga(p.abre) })]]
                  : [
                      [t(`${l}.pide.probabilidad`, { n: porCiento(p.probabilidad) }), 'bien'],
                      [t(`${l}.pide.hasta`, { fecha: formatearFechaLarga(p.hasta) })],
                      [t(`${l}.pide.porque`)],
                    ],
              'mas-tiempo',
              () => decide({ masTiempo: true }),
              !p.no,
            ),
          ),
        ]
      : []),
  );
}

function elTrato({ partida, pais, decide }: ConVotos, { fondos }: ConFondos): HTMLElement[] {
  const n = `${f}.trato`;
  const p = preverTrato(partida, pais, 'recibe');
  if (!p) return [];
  const ahora = cuentasDe(partida, pais);
  const luego = cuentasDe(partida, pais, {}, repartoEntrePaises(partida, p.desde));
  const hecho = fondos.trato?.desde === p.desde ? fondos.trato : undefined;
  return [
    panel(
      'trato',
      titulo(t(`${n}.titulo`)),
      nota(t(`${n}.nota`, { fecha: formatearFechaLarga(p.desde) })),
      cifras(
        cifra(t(`${n}.recibe`), dolares(luego.recibe), tonoDe(luego.recibe - ahora.recibe)),
        cifra(
          t(`${n}.cambia`),
          dineroConSigno(luego.recibe - ahora.recibe),
          tonoDe(luego.recibe - ahora.recibe),
        ),
      ),
      hecho
        ? nota(t(`${n}.${hecho.si ? 'si' : 'no'}.${hecho.que}`))
        : el(
            'div',
            { class: 'tiendas__salidas' },
            ...TRATOS_UE.map((que) => {
              const x = preverTrato(partida, pais, que)!;
              return salida(
                t(`${n}.pide.${que}`),
                [
                  [t(`${n}.gana`, { dinero: dolares(x.dinero) }), 'bien'],
                  ...(x.no === 'pronto'
                    ? [[t(`${n}.pronto`, { fecha: formatearFechaLarga(x.abre) })] as const]
                    : [
                        [t(`${n}.probabilidad`, { n: porCiento(x.probabilidad) })] as const,
                        [t(`${n}.enfada`, { n: conSigno(config.trato.enfada) }), 'mal'] as const,
                      ]),
                ],
                `trato-${que}`,
                () => decide({ trato: que }),
                !x.no,
              );
            }),
          ),
    ),
  ];
}
