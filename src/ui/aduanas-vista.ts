/**
 * Economía › Rutas y aduanas › Aduanas: lo que entra de contrabando y lo que se espera en la frontera, cuánto se controla y qué se
 * busca más, los escáneres nuevos, y qué se hace con un alijo o con agentes que se dejan sobornar.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  conAduanas,
  cuestaModernizar,
  esperaDelControl,
  FOCOS,
  loQueSupone,
  mismoPlan,
  MESES_MODERNIZAR,
  NIVELES_CONTROL,
  planDe,
  preverAduanas,
  preverSalidaAduana,
  SALIDAS_ADUANA,
  type ConAduanas,
  type LoDeLaAduana,
  type PlanAduanas,
  type SalidaAduana,
} from '../sim/aduanas';
import type { AccionAduanas } from '../sim/decidir-aduanas';
import type { Partida } from '../sim/partida';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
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
import { horas, nombreControl, nombreFoco, nombreSuceso } from './nombres-aduanas';
import { nombreRama } from './nombres-ramas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/tiendas.css';
import './estilos/aduanas.css';

const v = 'juego.aduanas';
let mirada: { partida: string; plan?: PlanAduanas | undefined } = { partida: '' };
interface Contexto {
  partida: Partida;
  pais: string;
  estado: ConAduanas;
  hoy: LoDeLaAduana;
  elige: (plan: PlanAduanas | undefined) => void;
  mandar: (accion: AccionAduanas) => void;
}
export function vistaAduanas(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio aduanas',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conAduanas(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const contexto: Contexto = {
        ...{ partida, pais, estado },
        hoy: loQueSupone(partida, pais, estado, estado.comercio.aduanas),
        elige: (plan) => {
          sonar('pestana');
          mirada.plan = plan;
          vista.actualizar();
        },
        mandar: (accion) => {
          opciones.decidir({ tipo: 'aduanas', accion });
          mirada.plan = undefined;
          vista.actualizar();
        },
      };
      sitio.replaceChildren(
        ...(estado.comercio.aduanas.suceso ? [elSuceso(contexto)] : []),
        comoEstan(contexto),
        elPlan(contexto),
        losEscaneres(contexto),
      );
    },
  );
  return vista;
}
const contrabando = (n: number): string => `${n.toFixed(1).replace('.', ',')} %`;

// ── Cómo están ──

function comoEstan({ partida, pais, estado, hoy }: Contexto): HTMLElement {
  const { economia, comercio } = estado;
  const { en2010 } = comercio.aduanas;
  const nivel = economia.nivelPrecios;
  const antes = loQueSupone(partida, pais, estado, { nivel: 1, ...en2010 }, hoy.pasa);
  const c = `${v}.cifras`;
  const de2010 = (texto: string): string => t(`${v}.en2010`, { n: texto });
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'como' },
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`)),
    cifras(
      cifra(
        t(`${c}.contrabando`),
        contrabando(hoy.contrabando),
        Math.abs(hoy.contrabando - en2010.contrabando) < 0.05
          ? undefined
          : tonoDe(en2010.contrabando - hoy.contrabando),
        de2010(contrabando(en2010.contrabando)),
      ),
      cifra(
        t(`${c}.espera`),
        horas(hoy.espera),
        Math.abs(hoy.espera - en2010.espera) < 0.1 ? undefined : tonoDe(en2010.espera - hoy.espera),
        de2010(horas(en2010.espera)),
      ),
      cifra(
        t(`${c}.pierde`),
        dolares(hoy.pierde * nivel),
        undefined,
        de2010(dolares(antes.pierde * nivel)),
      ),
      cifra(t(`${c}.pasa`), porCiento(hoy.pasa), undefined, t(`${c}.pasaQue`)),
    ),
    ...(hoy.pasa < 0.995 ? [nota(t(`${v}.union`))] : []),
  );
}

// ── Cuánto se controla ──

function elPlan(contexto: Contexto): HTMLElement {
  const { partida, pais, estado, elige, mandar } = contexto;
  const x = estado.comercio.aduanas;
  const suyo = planDe(x);
  const plan = mirada.plan ?? suyo;
  const espera = esperaDelControl(estado, partida.fecha);
  const una = (
    texto: string,
    mas: string | null,
    otro: PlanAduanas,
    marcado: boolean,
    foco: string,
  ): HTMLElement => {
    const b = boton('', () => elige(otro), {
      class: 'industria__candidato',
      'aria-pressed': String(marcado),
      'data-foco': foco,
    });
    b.append(el('span', {}, texto), ...(mas ? [el('small', {}, mas)] : []));
    return b;
  };
  const grupo = (nombre: string, que: string, botones: HTMLElement[]): HTMLElement =>
    el(
      'div',
      { class: 'tiendas__ley', role: 'group', 'aria-label': nombre },
      el('h5', {}, nombre),
      el('div', { class: 'industria__candidatos' }, ...botones),
      nota(que),
    );
  const sinFoco = ({ nivel, rapida }: PlanAduanas): PlanAduanas =>
    planDe({ nivel, ...(rapida ? { rapida } : {}) });
  const p = mismoPlan(plan, suyo) ? null : preverAduanas(partida, pais, plan);
  return el(
    'section',
    { class: 'banco__panel tiendas__leyes', 'data-parte': 'plan' },
    titulo(t(`${v}.plan.titulo`)),
    grupo(
      t(`${v}.plan.nivel`),
      t(`${v}.plan.nivelQue`),
      NIVELES_CONTROL.map((nivel) => {
        const otro = { ...plan, nivel };
        const va = preverAduanas(partida, pais, otro)!;
        return una(
          nombreControl(nivel),
          `${contrabando(va.contrabando)} · ${horas(va.espera)}`,
          otro,
          plan.nivel === nivel,
          `control-${nivel}`,
        );
      }),
    ),
    grupo(t(`${v}.plan.foco`), t(`${v}.plan.focoQue.${plan.foco ?? 'nada'}`), [
      una(nombreFoco(undefined), null, sinFoco(plan), !plan.foco, 'busca-nada'),
      ...FOCOS.map((foco) =>
        una(nombreFoco(foco), null, { ...plan, foco }, plan.foco === foco, `busca-${foco}`),
      ),
    ]),
    grupo(
      t(`${v}.plan.rapida`),
      t(`${v}.plan.rapidaQue`),
      ([false, true] as const).map((si) => {
        const { nivel, foco } = plan;
        return una(
          t(`${v}.plan.${si ? 'si' : 'no'}`),
          null,
          { nivel, ...(foco ? { foco } : {}), ...(si ? { rapida: true as const } : {}) },
          !!plan.rapida === si,
          `rapida-${si ? 'si' : 'no'}`,
        );
      }),
    ),
    ...(p ? [loQueCambiara(contexto, p)] : []),
    ...(espera
      ? [nota(t(`${v}.plan.espera`, { fecha: formatearFechaLarga(espera) }))]
      : p
        ? [
            el(
              'div',
              { class: 'gob__acciones' },
              boton(
                t(`${v}.plan.aprobar`),
                () => {
                  sonar('presupuestoAprobado');
                  mandar({ plan });
                },
                { class: 'boton boton--principal', 'data-foco': 'aduana-aprobar' },
              ),
              boton(t(`${v}.plan.deshacer`), () => elige(undefined), {
                class: 'boton boton--pequeno',
                'data-foco': 'aduana-deshacer',
              }),
            ),
          ]
        : []),
  );
}
/** Cómo quedará todo, frente a dejarlo como está. */
function loQueCambiara(
  { partida, pais, estado }: Pick<Contexto, 'partida' | 'pais' | 'estado'>,
  p: LoDeLaAduana,
  sigue = preverAduanas(partida, pais, planDe(estado.comercio.aduanas))!,
): HTMLElement {
  const c = `${v}.cifras`;
  const nivel = estado.economia.nivelPrecios;
  const pasa = (de: string, a: string): string => (de === a ? a : `${de} → ${a}`);
  const { pib, demanda } = estado.economia;
  const ventas = (p.vende - sigue.vende) * pib * demanda.exportaciones * nivel;
  const saldo = (sigue.pierde - p.pierde + sigue.cuesta - p.cuesta) * nivel;
  const opinan = Math.round(10 * (p.popularidad - sigue.popularidad)) / 10 || 0;
  const precios = p.precios - sigue.precios;
  const ramas = (Object.keys({ ...p.sectores, ...sigue.sectores }) as (keyof typeof p.sectores)[])
    .map((r) => ({ r, n: (p.sectores[r] ?? 0) - (sigue.sectores[r] ?? 0) }))
    .filter(({ n }) => Math.abs(n) >= 0.002)
    .slice(0, 2);
  return el(
    'div',
    { class: 'industria__previsto', 'aria-live': 'polite' },
    el('h5', {}, t(`${v}.cambiara`)),
    cifras(
      cifra(
        t(`${c}.contrabando`),
        pasa(contrabando(sigue.contrabando), contrabando(p.contrabando)),
        Math.abs(sigue.contrabando - p.contrabando) < 0.05
          ? undefined
          : tonoDe(sigue.contrabando - p.contrabando),
      ),
      cifra(
        t(`${c}.espera`),
        pasa(horas(sigue.espera), horas(p.espera)),
        Math.abs(sigue.espera - p.espera) < 0.1 ? undefined : tonoDe(sigue.espera - p.espera),
      ),
      cifra(
        t(`${c}.saldo`),
        dineroConSigno(saldo),
        Math.abs(saldo) < 1e5 ? undefined : tonoDe(saldo),
        t(`${c}.saldoQue`),
      ),
      Math.abs(ventas) >= 1e6
        ? cifra(t(`${c}.ventas`), dineroConSigno(ventas), tonoDe(ventas))
        : null,
      Math.abs(precios) >= 0.0005
        ? cifra(t(`${c}.precios`), cambioPorCiento(precios), tonoDe(-precios))
        : null,
      cifra(
        t(`${c}.popularidad`),
        opinan ? conSigno(opinan) : '0',
        opinan ? tonoDe(opinan) : undefined,
        t(`${c}.popularidadQue`),
      ),
      ...ramas.map(({ r, n }) => cifra(nombreRama(r), cambioPorCiento(n), tonoDe(n))),
    ),
  );
}

// ── Los escáneres ──

function losEscaneres(contexto: Contexto): HTMLElement {
  const { partida, pais, estado, mandar } = contexto;
  const { modernas } = estado.comercio.aduanas;
  const m = `${v}.modernas`;
  const cuesta = cuestaModernizar(partida, pais, estado) * estado.economia.nivelPrecios;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'modernas' },
    titulo(t(`${m}.titulo`)),
    ...(modernas
      ? [
          nota(
            modernas.lista
              ? t(`${m}.lista`)
              : t(`${m}.enObras`, { fecha: formatearFechaLarga(modernas.hasta) }),
          ),
        ]
      : [
          nota(t(`${m}.nota`, { meses: String(MESES_MODERNIZAR), dinero: dolares(cuesta) })),
          loQueCambiara(
            contexto,
            preverAduanas(partida, pais, planDe(estado.comercio.aduanas), { modernas: true })!,
          ),
          el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`${m}.comprar`, { dinero: dolares(cuesta) }),
              () => {
                sonar('firmaAcuerdo');
                mandar({ modernizar: true });
              },
              { 'data-foco': 'aduana-modernizar' },
            ),
          ),
        ]),
  );
}

// ── Un alijo o un caso de sobornos ──

function elSuceso({ estado, mandar }: Contexto): HTMLElement {
  const { suceso, ...x } = estado.comercio.aduanas;
  const s = `${v}.suceso`;
  const una = (salida: SalidaAduana): HTMLElement => {
    const p = preverSalidaAduana(x, salida);
    const b = boton(
      '',
      () => {
        sonar(salida === 'callar' ? 'boton' : 'firmaAcuerdo');
        mandar({ salida });
      },
      { class: 'tiendas__salida', 'data-foco': `aduana-${salida}` },
    );
    const cambia = (que: 'contrabando' | 'espera'): string[] => {
      const c = p[que];
      return c ? [t(`${s}.${que}`, { n: cambioPorCiento(c.cambia), meses: String(c.meses) })] : [];
    };
    b.append(
      el('strong', {}, t(`${s}.salidas.${salida}.nombre`)),
      el('small', {}, t(`${s}.salidas.${salida}.que`)),
      ...[...cambia('contrabando'), ...cambia('espera')].map((texto) => el('small', {}, texto)),
      el(
        'small',
        { 'data-tono': tonoDe(p.popularidad) },
        t(`${s}.popularidad`, { n: p.popularidad ? conSigno(p.popularidad) : '0' }),
      ),
      ...(p.sale === undefined
        ? []
        : [
            el(
              'small',
              { 'data-tono': 'mal' },
              t(`${s}.siNo.${salida}`, { riesgo: porCiento(1 - p.sale), n: conSigno(p.siNo!) }),
            ),
          ]),
    );
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'suceso' },
    titulo(nombreSuceso(suceso!)),
    nota(t(`${s}.nota.${suceso!.que}`, { fecha: formatearFechaLarga(suceso!.hasta) })),
    el('div', { class: 'tiendas__salidas' }, ...SALIDAS_ADUANA[suceso!.que].map(una)),
  );
}
