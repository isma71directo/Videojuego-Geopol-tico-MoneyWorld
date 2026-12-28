/** Un gasoducto nuevo con un país que vende gas (Fase 47): cuántos tubos, a qué ritmo, lo que cuesta y lo que cabrá. */
import { formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { conCombustibles, loQueCabe } from '../sim/combustibles';
import obras from '../sim/config/obras-publicas.json';
import { sumarMeses } from '../sim/efectos';
import { empleosDe, fondosParaObras, paisDe, zonasDe } from '../sim/infraestructuras';
import { riesgosDe } from '../sim/obras-publicas';
import {
  condicionesDeGasoducto,
  impedimentoGasoducto,
  sitiosDeGasoducto,
  TUBOS,
} from '../sim/obras-gas';
import type { EstadoInfra } from '../sim/decidir-infraestructuras';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cifra, nota, porCiento, tonoDe } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { teravatios } from './nombres-infraestructuras';
import { deAa, eleccion, meses, nombreZona, redondo, type OpcionesObras } from './obras-piezas';

const v = 'juego.energia.combustibles.gasoducto';
const o = 'juego.obras';

/** Lo que se está preparando, y con qué país. */
let pedido: { tubos: number; ritmo: 'normal' | 'rapida' } = { tubos: 1, ritmo: 'normal' };
let con: string | undefined;

/** El formulario: con un país, cuántos tubos, a qué ritmo y lo que cabrá. */
export function pedirGasoducto(
  { partida, decidir }: OpcionesObras,
  estado: EstadoInfra,
  hasta: string,
  repintar: () => void,
): HTMLElement[] {
  const impide = impedimentoGasoducto(estado, hasta, partida.paises[hasta]);
  if (impide) return [nota(t(`${o}.impide.${impide}`, { n: String(obras.cola.maximo) }))];
  const sitio = sitiosDeGasoducto(estado).find((s) => s.otro === hasta)!;
  const cuerpo = el('div', { class: 'obras__pedido', 'data-enlace': 'gasoductos' });
  const pintar = (): void => {
    const { ritmo, tubos } = pedido;
    const c = condicionesDeGasoducto(estado, { hasta, tubos }, ritmo);
    if (!c) return;
    const dura = Math.ceil(
      c.meses / (obras.ritmos[ritmo].avanza * fondosParaObras(estado, 'gasoductos')),
    );
    const riesgo = riesgosDe(estado, { tipo: 'gasoductos', ritmo }, partida.fecha);
    const alguna = (n: number): string => porCiento(1 - (1 - n) ** dura);
    const gusta = redondo(c.popularidad[0] + c.popularidad[1]);
    const cabe = conCombustibles(estado)
      ? (loQueCabe(estado, paisDe(estado, zonasDe(estado))).tubos[hasta] ?? 0)
      : 0;
    cuerpo.replaceChildren(
      eleccion(
        t(`${v}.tubos`),
        Array.from({ length: TUBOS }, (_, k) => String(k + 1)),
        String(tubos),
        (x) => x,
        (x) => {
          pedido = { ...pedido, tubos: Number(x) };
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
        cifra(t('juego.transporte.distancia'), t('juego.energia.red.km', { n: enteros(c.km) })),
        cifra(t(`${v}.entra`), nombreZona(sitio.region, partida)),
        cifra(t(`${v}.cabe`), deAa(teravatios(cabe), teravatios(cabe + c.twh)), 'bien'),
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
      nota(t(`${v}.nota`)),
      el(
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
                que: 'gasoductos',
                region: sitio.region,
                hasta,
                edificios: tubos,
                ritmo,
              },
            });
            repintar();
          },
          { class: 'boton boton--principal', 'data-foco': 'gasoducto-empezar' },
        ),
      ),
    );
  };
  pintar();
  return [cuerpo];
}

/** Con qué país se une, y su formulario. Si se dice una región, solo los que entran por ella. */
export function conUnPaisQueVende(
  opciones: OpcionesObras,
  estado: EstadoInfra,
  region: string | null,
  repintar: () => void,
): HTMLElement[] {
  const todos = sitiosDeGasoducto(estado)
    .filter((s) => region === null || s.region === region)
    .map((s) => s.otro);
  if (todos.length === 0) return [nota(t(`${v}.${region === null ? 'ninguno' : 'porAqui'}`))];
  const hasta = todos.includes(con ?? '') ? con! : todos[0]!;
  return [
    eleccion(t(`${v}.con`), todos, hasta, nombrePais, (x) => {
      con = x;
      repintar();
    }),
    ...pedirGasoducto(opciones, estado, hasta, repintar),
  ];
}
