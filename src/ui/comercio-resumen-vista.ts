/**
 * Economía › Comercio › Resumen: lo que se vende y se compra fuera, qué conviene mirar, los productos que más pesan, con quién se
 * comercia y cómo ha cambiado. Cada cosa lleva a su pantalla.
 */
import { urlBandera } from '../av/banderas';
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { type Bien, type BienDeSector } from '../sim/bienes';
import { COMBUSTIBLES } from '../sim/combustibles-2010';
import type { BienGuardable } from '../sim/almacen';
import { conComercio, sociosDe, type ConComercio, type Socios } from '../sim/comercio';
import { consejosDeComercio, type ConsejoDeComercio } from '../sim/consejos-comercio';
import type { Grupo } from '../sim/aranceles';
import { lineasDelPais } from '../sim/mercado-mundial';
import type { Partida } from '../sim/partida';
import type { Paso } from '../sim/rutas';
import { laEvolucion, mirarComercio, type OpcionesComercio } from './comercio-vista';
import { sonar } from './componentes/sonidos';
import { mirarContrato } from './contratos-vista';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { nombreGrupo } from './nombres-aranceles';
import { bienEnFrase, cantidadDeBien, iconoBien, nombreBien } from './nombres-bienes';
import { encargoEnFrase } from './nombres-encargos';
import { elPaso } from './nombres-rutas';
import { nombreSuceso } from './nombres-aduanas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/comercio-resumen.css';

const v = 'juego.resumenComercio';

export interface OpcionesResumen extends OpcionesComercio {
  irAProducto: (bien: Bien) => void;
  irASocios: () => void;
  /** Abre la fama de un producto. */
  irAMarcas?: (bien: BienDeSector) => void;
  irAAduanas?: () => void;
  irATiendas?: () => void;
  /** Abre un gran encargo de otro país. */
  irAEncargos?: (cual: string) => void;
  /** Comprar para la reserva o vender lo guardado. */
  irAReservas?: (bien: BienGuardable, que: 'compra' | 'vende') => void;
  /** Abre un canal o un estrecho en «Rutas». */
  irARutas?: (paso: Paso) => void;
}
interface Contexto {
  opciones: OpcionesResumen;
  partida: Partida;
  pais: string;
  estado: ConComercio;
}
export function vistaResumenComercio(opciones: OpcionesResumen): VistaRefrescable {
  const { partida } = opciones;
  return crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio resumen-comercio',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const contexto: Contexto = { opciones, partida, pais, estado };
      const socios = sociosDe(partida, pais)!;
      sitio.replaceChildren(
        lasCifras(contexto, socios),
        losConsejos(contexto),
        losProductos(contexto, socios),
        losPaises(contexto, socios),
        ...laEvolucion(contexto),
      );
    },
  );
}

const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });
const conSigno = (n: number): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${dolares(Math.abs(n))}`;

function lasCifras({ estado }: Contexto, { vende, compra }: Socios): HTMLElement {
  // (La serie va por trimestres: el de hace un año.)
  const { serie = [] } = estado.comercio;
  const antes = serie.length > 4 ? serie[serie.length - 5]![0] : undefined;
  const cambia = antes ? serie.at(-1)![0] / antes - 1 : undefined;
  return el(
    'ul',
    { class: 'gob__cifras' },
    cifra(t(`${v}.cifras.vende`), dolares(vende)),
    cifra(t(`${v}.cifras.compra`), dolares(compra)),
    cifra(t(`${v}.cifras.saldo`), conSigno(vende - compra), tonoDe(vende - compra)),
    cambia === undefined
      ? null
      : cifra(
          t(`${v}.cifras.frente`),
          cambioPorCiento(cambia),
          Math.abs(cambia) < 0.005 ? undefined : tonoDe(cambia),
        ),
  );
}

// ── Qué conviene mirar ──

const ICONO: Readonly<Record<ConsejoDeComercio['que'], NombreIcono>> = {
  ofertas: 'contrato',
  falla: 'advertencia',
  acaba: 'calendario',
  concurso: 'concurso',
  encargo: 'grua',
  obra: 'advertencia',
  marca: 'advertencia',
  aduana: 'aduana',
  cadena: 'tienda',
  ruta: 'ruta-mar',
  vender: 'exportar',
  depende: 'advertencia',
  sube: 'precio-mundial',
  guardar: 'almacen',
  sacar: 'almacen',
};
function losConsejos(contexto: Contexto): HTMLElement {
  const { opciones, partida, pais } = contexto;
  const c = `${v}.consejos`;
  const consejos = consejosDeComercio(partida, pais);
  const uno = (x: ConsejoDeComercio): HTMLElement => {
    const datos: Record<string, string | number> = {
      ...('bien' in x && x.bien ? { bien: bienEnFrase(x.bien) } : {}),
      ...('con' in x ? { pais: nombrePais(x.con) } : {}),
      ...('hasta' in x ? { fecha: formatearFechaLarga(x.hasta) } : {}),
    };
    if (x.que === 'ofertas') datos.n = x.cuantas;
    if (x.que === 'aduana') datos.que = nombreSuceso(x.suceso);
    if (x.que === 'encargo' || x.que === 'obra') datos.encargo = encargoEnFrase(x.tipo);
    if (x.que === 'encargo') datos.n = porCiento(x.gana);
    if (x.que === 'falla') datos.n = porCiento(x.llega);
    if (x.que === 'ruta') Object.assign(datos, { n: porCiento(x.parte), paso: elPaso(x.paso) });
    if (x.que === 'sube' || x.que === 'guardar' || x.que === 'sacar')
      datos.n = porCiento(Math.abs(x.cambia));
    if (x.que === 'vender') {
      datos.n = Math.round(x.interes);
      datos.cantidad = cantidadDeBien(x.bien, x.cantidad);
    }
    if (x.que === 'depende') {
      datos.n = porCiento(x.parte);
      datos.bien = (COMBUSTIBLES as readonly string[]).includes(x.cosa)
        ? bienEnFrase(x.cosa as Bien)
        : nombreGrupo(x.cosa as Grupo).toLocaleLowerCase('es');
    }
    const ir = (): void => {
      sonar('boton');
      if (x.que === 'ruta') {
        opciones.irARutas?.(x.paso);
        return;
      }
      if (x.que === 'aduana') {
        opciones.irAAduanas?.();
        return;
      }
      if (x.que === 'cadena') {
        opciones.irATiendas?.();
        return;
      }
      if (x.que === 'marca') {
        opciones.irAMarcas?.(x.bien);
        return;
      }
      if (x.que === 'encargo' || x.que === 'obra') {
        opciones.irAEncargos?.(x.id);
        return;
      }
      if (x.que === 'guardar' || x.que === 'sacar') {
        opciones.irAReservas?.(x.bien, x.que === 'guardar' ? 'compra' : 'vende');
        return;
      }
      if (x.que === 'vender') {
        mirarContrato(partida, {
          papel: 'vende',
          bien: x.bien,
          con: x.con,
          cantidad: Number(x.cantidad.toPrecision(2)),
          precio: 0,
        });
      } else if (x.que === 'acaba') {
        mirarContrato(partida, { abierto: x.id });
      } else if (x.que === 'depende' || x.que === 'sube') {
        mirarContrato(partida, { papel: 'compra', bien: x.bien, con: undefined, precio: 0 });
      }
      opciones.irAContratos?.();
    };
    return el(
      'li',
      { 'data-consejo': x.que },
      icono(ICONO[x.que]),
      el(
        'p',
        {},
        el('strong', {}, t(`${c}.${x.que}.titulo`, datos)),
        el('small', {}, t(`${c}.${x.que}.texto`, datos)),
      ),
      boton(t(`${c}.${x.que}.boton`), ir, {
        class: 'boton boton--pequeno',
        'data-foco': `consejo-${x.que}`,
      }),
    );
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'consejos' },
    titulo(t(`${c}.titulo`)),
    consejos.length
      ? el('ul', { class: 'resumen-comercio__consejos' }, ...consejos.map(uno))
      : nota(t(`${c}.nada`)),
  );
}

// ── Qué ──

const CUANTOS = 6;
function losProductos({ opciones, partida, pais, estado }: Contexto, socios: Socios): HTMLElement {
  const p = `${v}.productos`;
  const lineas = lineasDelPais(partida, pais);
  const nivel = estado.economia.nivelPrecios;
  const lado = (que: 'vende' | 'compra'): HTMLElement => {
    const lista = [...lineas].sort((a, b) => b[que] - a[que]).slice(0, CUANTOS);
    const mayor = Math.max(1, lista[0]?.[que] ?? 1);
    return el(
      'div',
      { 'data-parte': que },
      el('h5', {}, t(`${p}.${que}`)),
      el(
        'ul',
        { class: 'resumen-comercio__productos' },
        ...lista.map((l) => {
          const barra = el('span', { class: 'comercio__barra', 'data-que': que }, el('i', {}));
          barra.style.setProperty('--n', String(l[que] / mayor));
          const b = boton(
            '',
            () => {
              sonar('pestana');
              opciones.irAProducto(l.bien);
            },
            { class: 'resumen-comercio__producto', 'data-foco': `${que}-${l.bien}` },
          );
          const parte = Math.min(1, (l[que] * nivel) / Math.max(1, socios[que]));
          b.append(
            icono(iconoBien(l.bien)),
            el('span', {}, nombreBien(l.bien)),
            el('strong', {}, dolares(l[que] * nivel)),
            barra,
            el(
              'small',
              {},
              parte >= 0.01 ? porCiento(parte) : t('juego.mercadoMundial.menosDeUno'),
            ),
          );
          return el('li', { 'data-bien': l.bien }, b);
        }),
      ),
    );
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'productos' },
    el('div', { class: 'comercio__dos' }, lado('vende'), lado('compra')),
    nota(t(`${p}.nota`)),
  );
}

// ── Con quién ──

function losPaises({ opciones, partida }: Contexto, socios: Socios): HTMLElement {
  const c = `${v}.paises`;
  const lado = (que: 'vende' | 'compra'): HTMLElement =>
    el(
      'div',
      {},
      el('h5', {}, t(`${c}.${que}`)),
      el(
        'ul',
        { class: 'resumen-comercio__paises' },
        ...[...socios.lista]
          .sort((a, b) => b[que] - a[que])
          .slice(0, 5)
          .map((s) => {
            const b = boton(
              '',
              () => {
                sonar('pestana');
                mirarComercio(partida, { socio: s.pais });
                (opciones.verSocio ?? opciones.irASocios)();
              },
              { class: 'resumen-comercio__pais', 'data-foco': `${que}-${s.pais}` },
            );
            b.append(
              bandera(s.pais),
              el('span', {}, nombrePais(s.pais)),
              el('strong', {}, porCiento(s[que] / Math.max(1, socios[que]))),
            );
            return el('li', { 'data-pais': s.pais }, b);
          }),
      ),
    );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'paises' },
    titulo(t(`${c}.titulo`)),
    el('div', { class: 'comercio__dos' }, lado('vende'), lado('compra')),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${c}.ver`), opciones.irASocios, { 'data-foco': 'ver-socios' }),
    ),
  );
}
