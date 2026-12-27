/**
 * Lo que se decide en las aduanas (0.60.3): cuánto se controla y qué se busca más, los escáneres nuevos, y qué se hace con un
 * alijo o con agentes que se dejan sobornar. Motor puro, sin interfaz; los parámetros, en config/aduanas.json.
 */
import type { Acontecimiento } from './acontecimientos';
import {
  conAduanas,
  cuestaModernizar,
  esperaDelControl,
  FOCOS,
  mesDeAduanas,
  mismoPlan,
  NIVELES_CONTROL,
  notarLaAduana,
  planDe,
  preverSalidaAduana,
  riesgosDeAduana,
  SALIDAS_ADUANA,
  tres,
  type ConAduanas,
  type PlanAduanas,
  type QueAlijo,
  type SalidaAduana,
  type SucesoAduana,
} from './aduanas';
import type { Azar } from './azar';
import config from './config/aduanas.json';
import { anotar } from './decidir-contratos';
import type { TipoDecision } from './decisiones-ia';
import { sumarDias, sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { enLaImagen } from './visitas';

const { modernas: M, colas: L, sucesos: S, salidas: A } = config;

export type AccionAduanas = { plan: PlanAduanas } | { modernizar: true } | { salida: SalidaAduana };
const contar = (
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  datos: Parameters<typeof anotar>[3],
  mas: Parameters<typeof anotar>[4] = {},
): Acontecimiento => anotar(partida, pais, tipo, datos, mas);

/** Lo resuelto con un alijo o con un caso de sobornos. */
function responder(
  partida: Partida,
  pais: string,
  estado: ConAduanas,
  salida: SalidaAduana,
  azar: Azar,
): Acontecimiento | null {
  const x = estado.comercio.aduanas;
  const { suceso } = x;
  if (!suceso || !SALIDAS_ADUANA[suceso.que].includes(salida)) return null;
  const p = preverSalidaAduana(x, salida);
  const sale = p.sale === undefined || azar.probabilidad(p.sale);
  // (Callar un caso de sobornos deja a los mismos agentes en su puesto, se sepa o no.)
  const cambia = sale || salida === 'callar' ? p.contrabando : undefined;
  for (const [que, c] of [
    ['contrabando', cambia],
    ['espera', p.espera],
  ] as const)
    if (c)
      x.cambia = [
        ...(x.cambia ?? []),
        { [que]: tres(1 + c.cambia), hasta: sumarMeses(partida.fecha, c.meses) },
      ];
  if (!sale && p.imagenSiNo)
    enLaImagen(partida, pais, p.imagenSiNo, A.callar.mal.imagen[1]!, 'diplomacia');
  delete x.suceso;
  return contar(
    partida,
    pais,
    'aduanaSalida',
    { aduanas: { suceso, salida, ...(p.sale === undefined ? {} : { sale }) } },
    { intensidad: 1, popularidad: sale ? p.popularidad : p.siNo! },
  );
}
export function decidirAduanas(
  partida: Partida,
  pais: string,
  accion: AccionAduanas,
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conAduanas(estado)) return null;
  const { fecha } = partida;
  const x = estado.comercio.aduanas;
  if ('salida' in accion) return responder(partida, pais, estado, accion.salida, azar);
  if ('modernizar' in accion) {
    if (x.modernas) return null;
    const cuesta = cuestaModernizar(partida, pais, estado);
    x.modernas = { hasta: sumarMeses(fecha, M.meses) };
    notarLaAduana(partida, pais, estado);
    return contar(
      partida,
      pais,
      'aduanaObras',
      { aduanas: {} },
      { coste: cuesta * estado.economia.nivelPrecios, intensidad: 1 },
    );
  }
  const plan = planDe(accion.plan);
  if (
    !NIVELES_CONTROL.includes(plan.nivel) ||
    (plan.foco && !FOCOS.includes(plan.foco)) ||
    mismoPlan(plan, x) ||
    esperaDelControl(estado, fecha)
  )
    return null;
  const antes = planDe(x);
  delete x.foco;
  delete x.rapida;
  Object.assign(x, plan, { desde: fecha });
  notarLaAduana(partida, pais, estado);
  return contar(partida, pais, 'aduanaPlan', { aduanas: { plan, antes } }, { intensidad: 1 });
}

/** Un alijo, o agentes que se dejan sobornar: hay que decidir qué se hace. */
export function llegaUnSuceso(
  partida: Partida,
  pais: string,
  que: SucesoAduana['que'],
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conAduanas(estado)) return null;
  const x = estado.comercio.aduanas;
  if (x.suceso) return null;
  const suceso: SucesoAduana = {
    que,
    ...(que === 'alijo'
      ? { de: x.foco && azar.probabilidad(0.6) ? x.foco : azar.elegir(S.alijo.que as QueAlijo[]) }
      : {}),
    hasta: sumarDias(partida.fecha, S.dias),
  };
  x.suceso = suceso;
  x.ultimo = partida.fecha;
  return contar(
    partida,
    pais,
    que === 'alijo' ? 'aduanaAlijo' : 'aduanaSoborno',
    { aduanas: { suceso } },
    { aviso: true, popularidad: que === 'soborno' ? S.soborno.popularidad : 0 },
  );
}
export const sistemaAduanas: Sistema = (pasos, partida, azar) => {
  const pais = partida.jugador.paisId;
  for (const { ritmo, fecha } of pasos) {
    const estado = partida.paises[pais];
    if (!conAduanas(estado)) return;
    const x = estado.comercio.aduanas;
    if (ritmo === 'diario') {
      // (Sin respuesta, el alijo sale en la prensa y los sobornos se callan.)
      if (x.suceso && x.suceso.hasta <= fecha)
        responder(partida, pais, estado, x.suceso.que === 'alijo' ? 'prensa' : 'callar', azar);
      if (x.modernas && !x.modernas.lista && x.modernas.hasta <= fecha) {
        x.modernas = { ...x.modernas, lista: true };
        contar(partida, pais, 'aduanaLista', { aduanas: {} }, { intensidad: 1, aviso: true });
      }
    }
    if (ritmo !== 'mensual') continue;
    mesDeAduanas(partida, pais, estado, fecha);
    if (
      x.espera >= L.horas &&
      x.espera > 1.4 * x.en2010.espera &&
      !(x.colas && sumarMeses(x.colas, L.cada) > fecha)
    ) {
      x.colas = fecha;
      contar(
        partida,
        pais,
        'aduanaColas',
        { aduanas: { horas: Math.round(x.espera) } },
        { aviso: true, popularidad: L.popularidad },
      );
    }
    if (x.suceso || (x.ultimo && sumarMeses(x.ultimo, S.cada) > fecha)) continue;
    const { alijo, soborno } = riesgosDeAduana(estado);
    if (azar.probabilidad(alijo)) llegaUnSuceso(partida, pais, 'alijo', azar);
    else if (azar.probabilidad(soborno)) llegaUnSuceso(partida, pais, 'soborno', azar);
  }
};
