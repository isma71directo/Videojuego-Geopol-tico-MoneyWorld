/**
 * Qué conviene mirar en el comercio de un país (mejora del comercio): ofertas sin contestar, contratos que acaban o que fallan,
 * concursos de otros países, lo que sobra y alguien quiere comprar, lo que llega casi todo de un solo país y lo que sube de precio. Motor puro, sin interfaz.
 */
import { grupoDe } from './aranceles';
import {
  BIENES_QUE_SE_GUARDAN,
  frenteALoNormal,
  type BienGuardable,
  type Guardado,
} from './almacen';
import {
  grupoDe as grupoDeBien,
  precioDeHoy,
  ramaDe,
  type Bien,
  type BienDeSector,
} from './bienes';
import { COMBUSTIBLES } from './combustibles-2010';
import { conComercio } from './comercio';
import { comprometido, contratosDelPais } from './contratos';
import { conQuienContratar, queContratar } from './decidir-contratos';
import { dependenciasDe, riesgoDeDepender } from './dependencias';
import { sumarMeses } from './efectos';
import { cambiaEn, lineasDelPais } from './mercado-mundial';
import { encargosDe, preverEncargo, TODA_LA_AYUDA, type TipoEncargo } from './encargos';
import type { SucesoAduana } from './aduanas';
import type { Marca } from './marcas';
import type { Partida } from './partida';
import { PASOS, preverPaso, type Paso } from './rutas';

export type ConsejoDeComercio =
  | { que: 'ofertas'; cuantas: number; hasta: string }
  | { que: 'falla'; bien: Bien; con: string; llega: number }
  | { que: 'acaba'; id: string; bien: Bien; con: string; hasta: string }
  | { que: 'ruta'; paso: Paso; hasta: string; parte: number }
  | { que: 'concurso'; bien: Bien; con: string; hasta: string }
  /** Un gran encargo sin oferta (y con cuánta probabilidad se ganaría con toda la ayuda), o una obra con un problema. */
  | { que: 'encargo'; id: string; tipo: TipoEncargo; con: string; hasta: string; gana: number }
  | { que: 'obra'; id: string; tipo: TipoEncargo; con: string; hasta: string }
  /** Un escándalo con un producto del país, sin respuesta. */
  | { que: 'marca'; bien: BienDeSector; hasta: string }
  | { que: 'aduana'; suceso: SucesoAduana; hasta: string }
  | { que: 'cadena'; con: string; hasta: string }
  | { que: 'vender'; bien: Bien; con: string; cantidad: number; interes: number }
  | { que: 'depende'; cosa: string; bien?: Bien; con: string; parte: number }
  | { que: 'sube'; bien: Bien; cambia: number }
  /** Un producto barato que se puede guardar, y lo guardado que ya vale bastante más de lo que costó. */
  | { que: 'guardar'; bien: BienGuardable; cambia: number }
  | { que: 'sacar'; bien: BienGuardable; cambia: number };

/** Desde qué parte de lo que se compra fuera importa que un producto suba, y cuánto tiene que subir. */
const PESA = 0.012;
const SUBE = 0.08;
const AVISA_ANTES = 6;
/** Desde cuánto conviene guardar o vender lo guardado, frente a lo normal y a lo que se pagó. */
const [BARATO, GANA] = [-0.12, 0.15];

/** Lo que conviene mirar, de más a menos urgente: como mucho, `n` cosas. */
export function consejosDeComercio(partida: Partida, pais: string, n = 4): ConsejoDeComercio[] {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return [];
  const { fecha } = partida;
  const lista: ConsejoDeComercio[] = [];
  const ofertas = (estado.comercio.ofertas ?? []).filter((o) => o.hasta > fecha);
  if (ofertas.length) {
    const hasta = ofertas.map((o) => o.hasta).sort()[0]!;
    lista.push({ que: 'ofertas', cuantas: ofertas.length, hasta });
  }
  const pronto = sumarMeses(fecha, AVISA_ANTES);
  for (const c of contratosDelPais(partida, pais)) {
    const con = c.vende === pais ? c.compra : c.vende;
    if (c.llega !== undefined && c.llega < 0.98) {
      lista.push({ que: 'falla', bien: c.bien, con, llega: c.llega });
    } else if (c.firma <= fecha && c.hasta > fecha && c.hasta <= pronto) {
      lista.push({ que: 'acaba', id: c.id, bien: c.bien, con, hasta: c.hasta });
    }
  }
  // Un canal o un estrecho cortado por el que pasa una parte de lo que se vende y se compra.
  const cortado = PASOS.map((paso) => preverPaso(partida, pais, paso))
    .filter((p) => p?.corte && p.parte > 0.03)
    .sort((a, b) => b!.parte - a!.parte)[0];
  if (cortado) {
    const { paso, parte, corte } = cortado;
    lista.push({ que: 'ruta', paso, parte, hasta: corte!.hasta });
  }
  // Un escándalo con un producto del país.
  const mancha = (Object.entries(estado.comercio.marcas ?? {}) as [BienDeSector, Marca][]).find(
    ([, m]) => m.escandalo,
  );
  if (mancha) lista.push({ que: 'marca', bien: mancha[0], hasta: mancha[1].escandalo!.hasta });
  // Un alijo o unos sobornos en las aduanas, y una cadena de tiendas que espera respuesta.
  const { suceso } = estado.comercio.aduanas ?? {};
  if (suceso) lista.push({ que: 'aduana', suceso, hasta: suceso.hasta });
  const { cadena } = estado.tiendas ?? {};
  if (cadena) lista.push({ que: 'cadena', con: cadena.de, hasta: cadena.hasta });
  // Una gran obra parada por un problema, y un gran encargo al que aún no se ha presentado nadie.
  const { obras = [], abiertos = [] } = encargosDe(estado);
  const parada = obras.find((o) => o.problema);
  if (parada) {
    const { id, tipo, de, problema } = parada;
    lista.push({ que: 'obra', id, tipo, con: de, hasta: problema!.hasta });
  }
  const pedido = abiertos
    .filter((e) => !e.apoyo && e.hasta > fecha)
    .map((e) => ({ e, gana: preverEncargo(partida, pais, e, TODA_LA_AYUDA).gana }))
    .filter((x) => x.gana >= 0.2)
    .sort((a, b) => b.gana - a.gana)[0];
  if (pedido) {
    const { id, tipo, de, hasta } = pedido.e;
    lista.push({ que: 'encargo', id, tipo, con: de, hasta, gana: pedido.gana });
  }
  // El concurso de otro país al que aún no se ha enviado un precio.
  const abierto = estado.comercio.ajenos?.find((x) => x.precio === undefined && x.hasta > fecha);
  if (abierto) {
    const { bien, con, hasta } = abierto;
    lista.push({ que: 'concurso', bien, con, hasta });
  }
  // Lo guardado que ya se puede vender con ganancia.
  const guardado = Object.entries(estado.comercio.almacen?.hay ?? {}) as [
    BienGuardable,
    Guardado,
  ][];
  const gana = guardado
    .map(([bien, g]) => ({ bien, cambia: precioDeHoy(partida, bien) / g.pagado - 1 }))
    .filter((x) => x.cambia >= GANA && frenteALoNormal(partida, x.bien) > 0)
    .sort((a, b) => b.cambia - a.cambia)[0];
  if (gana) lista.push({ que: 'sacar', ...gana });
  if (lista.length >= n) return lista.slice(0, n);
  // Lo que sobra y alguien quiere: el primero que diría que sí.
  for (const { bien } of queContratar(partida, pais, 'vende', 6)) {
    if (grupoDeBien(bien) === 'servicios') continue;
    const quien = conQuienContratar(partida, pais, { bien, papel: 'vende' }, 3).find(
      ({ p }) => p.responde === 'si',
    );
    if (!quien) continue;
    const { con, cantidad, p } = quien;
    lista.push({ que: 'vender', bien, con, cantidad, interes: p.interes });
    break;
  }
  const lineas = lineasDelPais(partida, pais).sort((a, b) => b.compra - a.compra);
  const compra = Math.max(1, estado.economia.pib * estado.economia.demanda.importaciones);
  const riesgo = dependenciasDe(partida, pais)
    .filter((d) => d.de && riesgoDeDepender(d.parte) === 'alto')
    .sort((a, b) => b.parte - a.parte)[0];
  if (riesgo) {
    const suyo = (COMBUSTIBLES as readonly string[]).includes(riesgo.que)
      ? (riesgo.que as Bien)
      : lineas.find((l) => grupoDe(ramaDe(l.bien)) === riesgo.que)?.bien;
    lista.push({
      que: 'depende',
      cosa: riesgo.que,
      ...(suyo ? { bien: suyo } : {}),
      con: riesgo.de!,
      parte: riesgo.parte,
    });
  }
  const sube = lineas
    .filter((l) => l.compra > 1.2 * l.vende && l.compra / compra >= PESA)
    .map(({ bien, compra: vale }) => ({
      bien,
      cambia: cambiaEn(partida, bien),
      // (Lo que ya está en un contrato con precio fijo no sube.)
      queda:
        1 -
        Math.min(
          1,
          (comprometido(partida, pais, bien, 'compra') * precioDeHoy(partida, bien)) / vale,
        ),
    }))
    .filter((x) => x.cambia >= SUBE && x.queda > 0.5)
    .sort((a, b) => b.cambia - a.cambia)[0];
  if (sube) lista.push({ que: 'sube', bien: sube.bien, cambia: sube.cambia });
  const barato = BIENES_QUE_SE_GUARDAN.map((bien) => ({
    bien,
    cambia: frenteALoNormal(partida, bien),
  }))
    .filter((x) => x.cambia <= BARATO && !estado.comercio.almacen?.hay[x.bien])
    .sort((a, b) => a.cambia - b.cambia)[0];
  if (barato) lista.push({ que: 'guardar', ...barato });
  return lista.slice(0, n);
}
