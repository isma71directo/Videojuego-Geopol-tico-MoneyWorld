/**
 * Los residuos nucleares (Fase 47): cuántos hay, el sitio que queda y las cuatro maneras de guardarlos. Es parte de
 * las centrales nucleares, en la pestaña «Energía».
 */
import { icono, type NombreIcono } from '../av/iconos';
import { dolares, enteros } from '../compartido/formato';
import { formatearMes } from '../compartido/fechas';
import { t } from '../i18n';
import {
  ANIOS_DE_SITIO,
  condicionesDeResiduos,
  type CambioResiduos,
} from '../sim/decidir-residuos';
import type { EstadoConEnergia } from '../sim/energia';
import { porRegiones } from '../sim/infraestructuras';
import type { EstadoPais } from '../sim/partida';
import {
  conResiduos,
  esAlmacen,
  quienLosTrata,
  riesgoPorResiduos,
  sitioDeResiduos,
  type SitioDeResiduos,
  type TipoAlmacen,
} from '../sim/residuos';
import { barraDePartes } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  botonesDePartes,
  cambioPorCiento,
  cifra,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { eleccion, nombreZona } from './obras-piezas';
import { pedirObra, tarjetaDeObra } from './obras-vista';
import type { OpcionesPanorama } from './panorama-infra';
import './estilos/residuos.css';

const v = 'juego.energia.residuos';
type EstadoE = EstadoPais & EstadoConEnergia;
type Salida = 'amplia' | TipoAlmacen | 'fuera';
const SALIDAS: Readonly<Record<Salida, NombreIcono>> = {
  amplia: 'uranio',
  almacenNuclear: 'almacen-nuclear',
  almacenProfundo: 'almacen-profundo',
  fuera: 'gasoducto',
};
let mirada: {
  partida: string;
  salida?: Salida;
  anios: number;
  fuera?: string;
  region?: string;
} = { partida: '', anios: 10 };

const toneladas = (n: number): string => t(`${v}.toneladas`, { n: enteros(n) });
/** «6 años», «menos de un año» o «no se llena». */
const enAnios = ({ anios }: SitioDeResiduos): string =>
  anios === null || anios > 200
    ? t(`${v}.nunca`)
    : anios < 1
      ? t(`${v}.unAnio`)
      : t(`${v}.variosAnios`, { n: enteros(anios) });

export function losResiduos(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  repintar: () => void,
): HTMLElement[] {
  const { partida } = opciones;
  if (!conResiduos(estado)) return [];
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, anios: 10 };
  const r = estado.energia.residuos;
  const s = sitioDeResiduos(estado);
  if (r.hay < 1 && s.alAnio < 0.1) return [];
  const riesgo = riesgoPorResiduos(estado) - 1;
  const obras = estado.infraestructuras.obras.filter((o) => esAlmacen(o.tipo));
  const { salida } = mirada;
  return [
    el(
      'section',
      { class: 'residuos', 'aria-label': t(`${v}.titulo`) },
      titulo(t(`${v}.titulo`)),
      ...(r.para
        ? [el('p', { class: 'energia__falta', role: 'status' }, icono('uranio'), t(`${v}.llenas`))]
        : []),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${v}.hay`), toneladas(r.hay)),
        cifra(t(`${v}.crece`), t(`${v}.alAnio`, { n: enteros(s.alAnio) })),
        cifra(
          t(`${v}.lleno`),
          porCiento(Math.min(1, s.lleno)),
          s.lleno > 0.9 ? 'mal' : s.lleno < 0.6 ? 'bien' : undefined,
        ),
        cifra(
          t(`${v}.anios`),
          enAnios(s),
          s.anios === null || s.anios > 25 ? 'bien' : s.anios < 5 ? 'mal' : undefined,
        ),
        ...(Math.abs(riesgo) >= 0.005
          ? [cifra(t(`${v}.riesgo`), cambioPorCiento(riesgo), tonoDe(-riesgo))]
          : []),
        ...(s.fondo > 0.5 ? [cifra(t(`${v}.enterrados`), toneladas(s.fondo), 'bien')] : []),
        ...(r.para ? [cifra(t(`${v}.para`), porCiento(r.para), 'mal')] : []),
        ...(r.revisa
          ? [
              cifra(
                t(`${v}.revisa`, { fecha: formatearMes(r.revisa.hasta) }),
                porCiento(r.revisa.parte),
                'mal',
              ),
            ]
          : []),
      ),
      laBarra(r.hay, s),
      nota(t(`${v}.nota`)),
      el('h4', {}, t(`${v}.opciones.titulo`)),
      ...(r.amplia
        ? [
            nota(
              t(`${v}.haciendo`, {
                n: enteros(r.amplia.t),
                fecha: formatearMes(r.amplia.hasta),
              }),
            ),
          ]
        : []),
      ...obras.map((o) => tarjetaDeObra(opciones, estado, o, repintar)),
      botonesDePartes(
        SALIDAS,
        salida as Salida,
        {
          etiqueta: t(`${v}.opciones.titulo`),
          de: (x) => nombreDeSalida(x, partida.jugador.paisId),
        },
        (x) => {
          sonar('pestana');
          mirada = {
            partida: partida.id,
            anios: mirada.anios,
            ...(x === salida ? {} : { salida: x }),
          };
          repintar();
        },
      ),
      ...(salida ? laSalida(opciones, estado, salida, repintar) : []),
    ),
  ];
}
const enCasa = (pais: string): boolean => quienLosTrata(pais)[0] === pais;
const nombreDeSalida = (x: Salida, pais: string): string =>
  t(`${v}.opciones.${x}.${x === 'fuera' && enCasa(pais) ? 'casa' : 'nombre'}`);

/** Lo guardado y lo que cabe, por sitios. */
function laBarra(hay: number, s: SitioDeResiduos): HTMLElement {
  // (Primero se llenan los almacenes; lo demás, en las centrales.)
  const almacen = Math.min(s.almacen, hay);
  const contenedores = Math.min(s.contenedores, hay - almacen);
  const centrales = hay - almacen - contenedores;
  const partes = [
    ['centrales', centrales, '#ffb454'],
    ['contenedores', contenedores, '#d98cff'],
    ['almacen', almacen, '#6fc6ff'],
    ['libre', Math.max(0, s.caben - hay), '#45526b'],
  ] as const;
  return barraDePartes({
    titulo: t(`${v}.caben`),
    partes: partes
      .filter(([, n]) => n >= 0.5)
      .map(([id, n, color]) => ({ etiqueta: t(`${v}.sitios.${id}`), valor: n, tinta: color })),
    formato: toneladas,
  });
}

function laSalida(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  salida: Salida,
  repintar: () => void,
): HTMLElement[] {
  const { partida } = opciones;
  const pais = partida.jugador.paisId;
  const r = estado.energia.residuos!;
  const o = `${v}.opciones.${salida}`;
  if (salida === 'amplia') {
    if (r.amplia) return [nota(t(`${o}.texto`))];
    return [
      nota(t(`${o}.texto`)),
      eleccion(
        t(`${v}.sitio`),
        ANIOS_DE_SITIO.map(String),
        String(mirada.anios),
        (n) => t(`${o}.anios`, { n }),
        (n) => {
          mirada.anios = Number(n);
          repintar();
        },
      ),
      ...loQueCambia(opciones, estado, { amplia: mirada.anios }, repintar, t(`${o}.sinSitio`)),
    ];
  }
  if (salida === 'fuera') {
    const quien = quienLosTrata(pais);
    const casa = enCasa(pais);
    const elegido = mirada.fuera ?? quien.find((x) => x !== r.fuera) ?? quien[0]!;
    return [
      nota(t(`${o}.${casa ? 'textoCasa' : 'texto'}`)),
      ...(r.fuera
        ? [nota(t(`${o}.${casa ? 'hoyCasa' : 'hoy'}`, { pais: nombrePais(r.fuera) }))]
        : []),
      ...(quien.length > 1
        ? [
            eleccion(t('juego.hechos.datos.residuosFuera'), quien, elegido, nombrePais, (x) => {
              mirada.fuera = x;
              repintar();
            }),
          ]
        : []),
      ...(elegido === r.fuera ? [] : loQueCambia(opciones, estado, { fuera: elegido }, repintar)),
      ...(r.fuera
        ? loQueCambia(opciones, estado, { fuera: null }, repintar, undefined, t(`${o}.deja`))
        : []),
    ];
  }
  // Un almacén: en qué región.
  const zonas = [...porRegiones(estado, salida)].sort((a, b) => a.gente - b.gente);
  const elegida = zonas.find((z) => z.region === mirada.region) ?? zonas[0]!;
  return [
    nota(t(`${o}.texto`)),
    ...(zonas.length > 1
      ? [
          eleccion(
            t('juego.energia.combustibles.entra.region'),
            zonas.map((z) => z.region),
            elegida.region,
            (id) => nombreZona(id, partida),
            (region) => {
              mirada.region = region;
              repintar();
            },
          ),
        ]
      : []),
    ...pedirObra(opciones, estado, salida, elegida, repintar),
  ];
}

/** Lo que cuesta y lo que cambia una decisión, y el botón para aplicarla. */
function loQueCambia(
  { partida, decidir }: OpcionesPanorama,
  estado: EstadoE,
  cambio: CambioResiduos,
  repintar: () => void,
  siNo?: string,
  texto = t(`${v}.aplicar`),
): HTMLElement[] {
  const c = condicionesDeResiduos(partida.jugador.paisId, estado, { residuos: cambio });
  if (!c) return siNo ? [nota(siNo)] : [];
  return [
    el(
      'ul',
      { class: 'gob__cifras' },
      ...(c.toneladas ? [cifra(t(`${v}.sitio`), `+${toneladas(c.toneladas)}`, 'bien')] : []),
      ...(c.meses ? [cifra(t(`${v}.listo`), t(`${v}.meses`, { n: String(c.meses) }))] : []),
      ...(c.coste
        ? [
            cifra(
              t(`${v}.${cambio.fuera === undefined ? 'coste' : 'multa'}`),
              dolares(c.coste),
              'mal',
            ),
          ]
        : []),
      ...(c.alAnio
        ? [
            cifra(
              t(`${v}.gasto`),
              `${c.alAnio > 0 ? '+' : '−'}${dolares(Math.abs(c.alAnio))}`,
              tonoDe(-c.alAnio),
            ),
          ]
        : []),
      ...(c.popularidad
        ? [cifra(t(`${v}.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad))]
        : []),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        texto,
        () => {
          sonar(cambio.amplia ? 'obraEmpieza' : 'presupuestoAprobado');
          decidir({ tipo: 'energia', accion: { residuos: cambio } });
          mirada = { partida: partida.id, anios: mirada.anios };
          repintar();
        },
        {
          class: cambio.fuera === null ? 'boton' : 'boton boton--principal',
          'data-foco': `residuos-${cambio.amplia ? 'amplia' : cambio.fuera ? 'fuera' : 'deja'}`,
        },
      ),
    ),
  ];
}
