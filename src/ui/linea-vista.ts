/** Una línea eléctrica nueva (Fase 46): cuántos circuitos, a qué ritmo, lo que cuesta y lo que cambia. */
import { formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import obras from '../sim/config/obras-publicas.json';
import { sumarMeses } from '../sim/efectos';
import { producirCon, type EstadoConEnergia } from '../sim/energia';
import { empleosDe, fondosParaObras } from '../sim/infraestructuras';
import {
  CIRCUITOS,
  condicionesDeLinea,
  impedimentoLinea,
  type PedidoLinea,
} from '../sim/obras-red';
import { riesgosDe } from '../sim/obras-publicas';
import type { EstadoPais } from '../sim/partida';
import { fronterasDeHoy, lineasDeHoy } from '../sim/red-electrica';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cifra, nota, porCiento, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { nombreSitio, porMwh, potencia, teravatios } from './nombres-infraestructuras';
import { deAa, eleccion, meses, redondo, type OpcionesObras } from './obras-piezas';

const v = 'juego.energia.red';
const o = 'juego.obras';

/** Lo que se está preparando, y con qué sitio se une una región. */
let pedido: { circuitos: number; ritmo: 'normal' | 'rapida' } = { circuitos: 1, ritmo: 'normal' };
let con: string | undefined;
type EstadoE = EstadoPais & EstadoConEnergia;

/** El formulario de una línea: cuántos circuitos, a qué ritmo y lo que cambia. */
export function pedirLinea(
  opciones: OpcionesObras,
  estado: EstadoE,
  cual: Pick<PedidoLinea, 'region' | 'hasta'>,
  repintar: () => void,
): HTMLElement[] {
  const { partida, decidir } = opciones;
  const impide = impedimentoLinea(estado, cual, partida.paises[cual.hasta]);
  if (impide) return [nota(t(`${o}.impide.${impide}`, { n: String(obras.cola.maximo) }))];
  const cuerpo = el('div', { class: 'obras__pedido', 'data-enlace': 'lineas' });
  const pintar = (): void => {
    const { ritmo, circuitos } = pedido;
    const c = condicionesDeLinea(estado, { ...cual, circuitos }, ritmo);
    if (!c) return;
    const dura = Math.ceil(
      c.meses / (obras.ritmos[ritmo].avanza * fondosParaObras(estado, 'lineas')),
    );
    const riesgo = riesgosDe(estado, { tipo: 'lineas', ritmo }, partida.fecha);
    const alguna = (n: number): string => porCiento(1 - (1 - n) ** dura);
    const gusta = redondo(c.popularidad[0] + c.popularidad[1]);
    const [antes, tras] = c.tras;
    const cambia = (nombre: string, a: number, b: number): HTMLElement[] =>
      a > 0.05 || b > 0.05
        ? [cifra(nombre, deAa(teravatios(a), teravatios(b)), tonoDe(redondo(a - b)))]
        : [];
    cuerpo.replaceChildren(
      eleccion(
        t(`${v}.circuitos`),
        Array.from({ length: CIRCUITOS }, (_, k) => String(k + 1)),
        String(circuitos),
        (x) => x,
        (x) => {
          pedido = { ...pedido, circuitos: Number(x) };
          pintar();
        },
      ),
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
      nota(t(`${o}.notaRitmo.${ritmo}`)),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${o}.coste`), dolares(c.coste)),
        cifra(t(`${o}.acaba`), `${formatearMes(sumarMeses(partida.fecha, dura))} · ${meses(dura)}`),
        cifra(t('juego.transporte.distancia'), t(`${v}.km`, { n: enteros(c.km) })),
        cifra(t(`${v}.mas`), `+${potencia(c.mw)}`, 'bien'),
        cifra(
          t(`${v}.carga`),
          deAa(porCiento(c.llena[0]), porCiento(c.llena[1])),
          tonoDe(redondo(10 * (c.llena[0] - c.llena[1]))),
        ),
        ...cambia(t('juego.energia.falta'), antes.falta, tras.falta),
        ...cambia(t(`${v}.atasco`), antes.red?.atasco ?? 0, tras.red?.atasco ?? 0),
        ...cambia(t(`${v}.pierde`), antes.red?.pierde ?? 0, tras.red?.pierde ?? 0),
        ...(Math.abs(antes.coste - tras.coste) >= 0.5
          ? [
              cifra(
                t('juego.energia.cuesta'),
                deAa(porMwh(antes.coste), porMwh(tras.coste)),
                tonoDe(antes.coste - tras.coste),
              ),
            ]
          : []),
        cifra(t(`${o}.mantener`), t(`${o}.alAnio`, { n: dolares(c.mantener) })),
        cifra(t(`${o}.empleos`), enteros(empleosDe(estado, (12 * c.coste) / dura))),
        cifra(t(`${o}.popularidad`), conSigno(gusta), tonoDe(gusta)),
      ),
      el(
        'ul',
        { class: 'gob__cifras obras__riesgos' },
        cifra(t(`${o}.riesgos.retraso`), alguna(riesgo.retraso)),
        cifra(t(`${o}.riesgos.sobrecoste`), alguna(riesgo.sobrecoste)),
        cifra(t(`${o}.riesgos.corrupcion`), alguna(riesgo.corrupcion)),
      ),
      ...(cual.hasta.length === 3
        ? [nota(t(`${v}.mitad`, { pais: nombreSitio(cual.hasta) }))]
        : []),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${o}.empezar`),
          () => {
            sonar('obraEmpieza');
            decidir({
              tipo: 'infraestructuras',
              accion: { tipo: 'construir', que: 'lineas', ...cual, edificios: circuitos, ritmo },
            });
            repintar();
          },
          { class: 'boton boton--principal', 'data-foco': 'linea-empezar' },
        ),
      ),
    );
  };
  pintar();
  return [cuerpo];
}

/** En las obras de una región: con qué otra región (o país) se une, y su formulario. */
export function conOtroSitio(
  opciones: OpcionesObras,
  estado: EstadoE,
  region: string,
  repintar: () => void,
): HTMLElement[] {
  const lineas = lineasDeHoy(estado, producirCon(estado).red?.reparto ?? null)
    .filter((l) => l.a === region || l.b === region)
    .map((l) => (l.a === region ? l.b : l.a));
  const fuera = fronterasDeHoy(estado)
    .filter((f) => f.region === region)
    .map((f) => f.otro);
  const todos = [...lineas, ...fuera];
  if (todos.length === 0) return [nota(t(`${v}.aislada`))];
  const hasta = todos.includes(con ?? '') ? con! : todos[0]!;
  return [
    eleccion(t('juego.transporte.con'), todos, hasta, nombreSitio, (x) => {
      con = x;
      repintar();
    }),
    ...pedirLinea(opciones, estado, { region, hasta }, repintar),
  ];
}
