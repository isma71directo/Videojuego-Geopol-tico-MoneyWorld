/**
 * Un enlace entre dos regiones (tarea f44-t3): hacer una autopista, una vía o una línea de alta velocidad, que
 * paga el Estado o una empresa a cambio de peajes, con quién la usará y lo que cambia; y cerrar uno que ya está.
 */
import { formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import obras from '../sim/config/obras-publicas.json';
import transporte from '../sim/config/transporte.json';
import type { EstadoInfra } from '../sim/decidir-infraestructuras';
import { sumarMeses } from '../sim/efectos';
import {
  empleosDe,
  enlacesDe,
  fondosParaObras,
  type EnlaceDeHoy,
  type InfraCompleta,
  type TipoInfra,
} from '../sim/infraestructuras';
import { condicionesDeEnlace, riesgosDe } from '../sim/obras-publicas';
import type { TipoEnlace } from '../sim/red';
import {
  comparar,
  condicionesDeCerrarEnlace,
  conexionTras,
  impedimentoEnlace,
  quitarEnlace,
  type PedidoEnlace,
} from '../sim/transporte';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cifra, nota, porCiento, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { nombreInfra } from './nombres-infraestructuras';
import { deAa, eleccion, meses, nombreZona, redondo, type OpcionesObras } from './obras-piezas';

const v = 'juego.transporte';
const o = 'juego.obras';

/** Lo que se está preparando. */
let pedido: { ritmo: 'normal' | 'rapida'; paga: 'estado' | 'empresa'; con?: string } = {
  ritmo: 'normal',
  paga: 'estado',
};

/** Si una empresa puede hacerlo a cambio de peajes. */
export const puedeEmpresa = (tipo: TipoInfra): boolean => transporte.peajes.tipos.includes(tipo);

/** Quién lo paga: el Estado, o una empresa que cobra peajes. */
export const quienPaga = (
  actual: 'estado' | 'empresa',
  alElegir: (x: 'estado' | 'empresa') => void,
): HTMLElement =>
  eleccion(
    t(`${v}.quienPaga`),
    ['estado', 'empresa'] as const,
    actual,
    (x) => t(`${v}.pagan.${x}`),
    alElegir,
  );

/** Las vecinas de una región que todavía no tienen ese enlace, y su formulario. */
export function conUnaVecina(
  opciones: OpcionesObras,
  estado: EstadoInfra,
  tipo: TipoEnlace,
  region: string,
  repintar: () => void,
): HTMLElement[] {
  const libres = vecinasDe(estado, region).filter(({ enlace }) => !enlace.hay.includes(tipo));
  if (libres.length === 0) return [nota(t(`${v}.sinVecinas`))];
  const con = libres.find((x) => x.region === pedido.con)?.region ?? libres[0]!.region;
  return [
    eleccion(
      t(`${v}.con`),
      libres.map((x) => x.region),
      con,
      (x) => nombreZona(x, opciones.partida),
      (x) => {
        pedido = { ...pedido, con: x };
        repintar();
      },
    ),
    ...pedirEnlace(opciones, estado, { tipo, a: region, b: con }, repintar),
  ];
}
/** Las regiones con las que limita una, y lo que las une. */
export const vecinasDe = (
  estado: InfraCompleta,
  region: string,
): { region: string; enlace: EnlaceDeHoy }[] =>
  enlacesDe(estado)
    .filter((e) => e.a === region || e.b === region)
    .map((enlace) => ({ region: enlace.a === region ? enlace.b : enlace.a, enlace }));

/** Lo que cambia la conexión de las regiones que más lo notan. */
const cambios = (
  { partida }: OpcionesObras,
  lista: ReturnType<typeof conexionTras>,
): HTMLElement[] =>
  lista
    .slice(0, 2)
    .map((r) =>
      cifra(
        t(`${v}.conexionDe`, { region: nombreZona(r.region, partida) }),
        deAa(String(Math.round(r.antes)), String(Math.round(r.ahora))),
        tonoDe(r.ahora - r.antes),
      ),
    );

/** El formulario para hacer un enlace. */
export function pedirEnlace(
  opciones: OpcionesObras,
  estado: EstadoInfra,
  enlace: PedidoEnlace,
  repintar: () => void,
): HTMLElement[] {
  const { partida, decidir } = opciones;
  const { tipo, a, b } = enlace;
  const impide = impedimentoEnlace(estado, enlace);
  if (impide) return [nota(t(`${o}.impide.${impide}`, { n: String(obras.cola.maximo) }))];
  const cuerpo = el('div', { class: 'obras__pedido', 'data-enlace': tipo });
  const pintar = (): void => {
    const { ritmo } = pedido;
    const paga = pedido.paga === 'empresa' && puedeEmpresa(tipo) ? 'empresa' : undefined;
    const c = condicionesDeEnlace(estado, enlace, ritmo, paga);
    const dura = Math.ceil(c.meses / (obras.ritmos[ritmo].avanza * fondosParaObras(estado, tipo)));
    const riesgo = riesgosDe(estado, { tipo, ritmo }, partida.fecha);
    const alguna = (n: number): string => porCiento(1 - (1 - n) ** dura);
    const gusta = redondo(c.popularidad[0] + c.popularidad[1]);
    const falta = paga ? impedimentoEnlace(estado, enlace, 'empresa') : null;
    cuerpo.replaceChildren(
      ...(puedeEmpresa(tipo)
        ? [
            quienPaga(paga ?? 'estado', (x) => {
              pedido = { ...pedido, paga: x };
              pintar();
            }),
          ]
        : []),
      eleccion(
        t(`${o}.ritmo`),
        ['normal', 'rapida'] as const,
        ritmo,
        (x) => t(`${o}.ritmos.${x}`),
        (x) => {
          pedido = { ...pedido, ritmo: x };
          pintar();
        },
      ),
      nota(
        paga
          ? t(`${v}.notaEmpresa`, { n: String(transporte.peajes.anios) })
          : t(`${o}.notaRitmo.${ritmo}`),
      ),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${o}.coste`), paga ? t(`${v}.pagaEmpresa`) : dolares(c.coste)),
        cifra(t(`${o}.acaba`), `${formatearMes(sumarMeses(partida.fecha, dura))} · ${meses(dura)}`),
        cifra(t(`${v}.distancia`), t(`${v}.km`, { n: enteros(c.km) })),
        cifra(
          t(`${v}.usaran`),
          porCiento(c.usan),
          c.usan < 0.35 ? 'mal' : c.usan > 0.6 ? 'bien' : undefined,
        ),
        ...cambios(
          opciones,
          conexionTras(estado, {
            tipo,
            region: a,
            hasta: b,
            plazas: c.km,
            usan: c.usan,
            ...(paga ? { paga } : {}),
          }),
        ),
        cifra(t(`${o}.mantener`), t(`${o}.alAnio`, { n: dolares(c.mantener) })),
        cifra(t(`${o}.empleos`), enteros(empleosDe(estado, (12 * c.coste) / dura))),
        cifra(t(`${o}.popularidad`), conSigno(gusta), tonoDe(gusta)),
      ),
      el(
        'ul',
        { class: 'gob__cifras obras__riesgos' },
        cifra(t(`${o}.riesgos.retraso`), alguna(riesgo.retraso)),
        ...(paga ? [] : [cifra(t(`${o}.riesgos.sobrecoste`), alguna(riesgo.sobrecoste))]),
        cifra(t(`${o}.riesgos.corrupcion`), alguna(riesgo.corrupcion)),
      ),
      falta
        ? nota(t(`${o}.impide.${falta}`, { n: String(obras.cola.maximo) }))
        : el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`${o}.empezar`),
              () => {
                sonar('obraEmpieza');
                decidir({
                  tipo: 'infraestructuras',
                  accion: {
                    tipo: 'construir',
                    que: tipo,
                    region: a,
                    hasta: b,
                    edificios: 1,
                    ritmo,
                    ...(paga ? { paga } : {}),
                  },
                });
                repintar();
              },
              { class: 'boton boton--principal', 'data-foco': 'enlace-empezar' },
            ),
          ),
    );
  };
  pintar();
  return [cuerpo];
}

/** Lo que pasa si se cierra un enlace que ya está. */
export function cerrarEnlace(
  opciones: OpcionesObras,
  estado: EstadoInfra,
  enlace: PedidoEnlace,
  repintar: () => void,
): HTMLElement[] {
  const { tipo, a, b } = enlace;
  const c = condicionesDeCerrarEnlace(estado, enlace);
  if (!c) return [];
  const copia = { ...estado, infraestructuras: structuredClone(estado.infraestructuras) };
  quitarEnlace(copia, enlace, c.km);
  return [
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.distancia`), t(`${v}.km`, { n: enteros(c.km) })),
      cifra(t(`${o}.ahorro`), t(`${o}.alAnio`, { n: dolares(c.ahorra) }), 'bien'),
      ...cambios(opciones, comparar(estado, copia)),
      cifra(t(`${o}.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
    ),
    nota(t(`${v}.notaCerrar`)),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.cerrar`, { tipo: nombreInfra(tipo).toLowerCase() }),
        () => {
          sonar('accionRetirada');
          opciones.decidir({
            tipo: 'infraestructuras',
            accion: { tipo: 'cerrar', que: tipo, region: a, hasta: b, edificios: 1 },
          });
          repintar();
        },
        { class: 'boton', 'data-foco': 'enlace-cerrar' },
      ),
    ),
  ];
}
