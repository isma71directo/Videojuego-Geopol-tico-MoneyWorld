/**
 * Economía › Comercio › Contratos (Fase 57): vender o comprar un producto a otro país, tanto al año, a un precio fijo y durante
 * unos años. Lo que ofrecen los demás, los que hay en marcha y uno nuevo, con lo que contestará el otro país y por qué.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { precioDeHoy } from '../sim/bienes';
import { conComercio } from '../sim/comercio';
import config from '../sim/config/contratos.json';
import {
  contratosDelPais,
  famaDe,
  loQuePaga,
  type Contrato,
  type OfertaDeContrato,
  type Papel,
} from '../sim/contratos';
import {
  aCambioDe,
  ANIOS_DE_CONTRATO,
  impideAceptar,
  loQueCuestaRomper,
  preverContrato,
} from '../sim/decidir-contratos';
import { sumarMeses } from '../sim/efectos';
import { loQueSeDebe, quienDebe, riesgoDelMes } from '../sim/pagos-contratos';
import { pedirConfirmacion } from './componentes/confirmacion';
import { sonar } from './componentes/sonidos';
import { losConcursos, ofertasDeConcursos } from './concursos-vista';
import type { OpcionesGobierno } from './consejo-vista';
import { elNuevo } from './contrato-nuevo-vista';
import {
  alDia,
  avisoDeMas,
  bandera,
  cifraDeGana,
  cifrasDelPago,
  comoSePaga,
  conSignoDinero,
  frenteAlDeHoy,
  loPactado,
  loQueGana,
  mirada,
  mirarContrato,
  textoDelNo,
  type Contexto,
} from './contratos-comun';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { bienEnFrase, cantidadDeBien, iconoBien, precioDeBien } from './nombres-bienes';
import { elPaso } from './nombres-rutas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/empresas.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';

export { mirarContrato } from './contratos-comun';

const v = 'juego.contratos';

export function vistaContratos(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  alDia(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const contexto: Contexto = {
        partida,
        pais,
        estado,
        repintar,
        mandar: (accion) => {
          opciones.decidir({ tipo: 'contratos', accion });
          repintar();
        },
        mandarConcurso: (accion) => {
          opciones.decidir({ tipo: 'concursos', accion });
          repintar();
        },
      };
      sitio.replaceChildren(
        ...lasOfertas(contexto),
        ...ofertasDeConcursos(contexto),
        ...losConcursos(contexto),
        losQueHay(contexto),
        elNuevo(contexto),
      );
    },
  );
  return vista;
}

// ── Lo que ofrecen ──

function lasOfertas(contexto: Contexto): HTMLElement[] {
  const { partida, pais, estado, repintar, mandar } = contexto;
  const ofertas = (estado.comercio.ofertas ?? []).filter(
    (o) => o.hasta > partida.fecha && !o.concurso,
  );
  if (!ofertas.length) return [];
  const o = `${v}.oferta`;
  const una = (x: OfertaDeContrato): HTMLElement => {
    const hoy = precioDeHoy(partida, x.bien);
    const p = preverContrato(partida, pais, x);
    const imposible = impideAceptar(p);
    const viejo = x.cambia ? partida.contratos?.find((c) => c.id === x.cambia) : undefined;
    const renueva = viejo && viejo.hasta <= sumarMeses(partida.fecha, config.revisar.renueva);
    const que = viejo ? (renueva ? 'renueva' : 'revisa') : x.papel;
    return el(
      'li',
      { class: 'contratos__oferta', 'data-oferta': x.id },
      el(
        'div',
        { class: 'contratos__que' },
        icono(iconoBien(x.bien)),
        el(
          'p',
          {},
          bandera(x.con),
          ' ',
          el(
            'strong',
            {},
            t(`${o}.${que}`, { pais: nombrePais(x.con), bien: bienEnFrase(x.bien) }),
          ),
          el(
            'small',
            {},
            [
              t(`${v}.cuanto`, { cantidad: cantidadDeBien(x.bien, x.cantidad), n: x.anios }),
              ...loPactado(x),
            ].join(' · '),
          ),
        ),
      ),
      cifras(
        cifra(t(`${v}.precio`), precioDeBien(x.bien, x.precio)),
        ...(viejo ? [cifra(t(`${o}.antes`), precioDeBien(x.bien, loQuePaga(partida, viejo)))] : []),
        cifra(t(`${v}.frente`), frenteAlDeHoy(x.precio / hoy - 1)),
        cifra(t(`${v}.tipos.titulo`), comoSePaga(x, hoy)),
        cifra(t(`${v}.vale`), dolares(x.cantidad * x.precio)),
        cifraDeGana(loQueGana(partida, x, x.papel)),
        ...cifrasDelPago(p, x.papel),
        cifra(t(`${o}.hasta`), formatearFechaLarga(x.hasta)),
      ),
      ...(imposible ? [nota(textoDelNo(p))] : []),
      ...(que === 'revisa' ? [nota(t(`${o}.revisaAyuda`))] : []),
      ...avisoDeMas(x.papel, x.cantidad, p),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          t(`${o}.aceptar`),
          () => {
            sonar('firmaAcuerdo');
            mandar({ acepta: x.id });
          },
          {
            class: 'boton boton--pequeno',
            'data-foco': `acepta-${x.id}`,
            ...(imposible ? { disabled: '' } : {}),
          },
        ),
        boton(
          t(`${o}.rechazar`),
          () => {
            sonar('pestana');
            mandar({ rechaza: x.id });
          },
          { class: 'boton boton--pequeno', 'data-foco': `rechaza-${x.id}` },
        ),
        boton(
          t(`${o}.cambiar`),
          () => {
            sonar('pestana');
            const { papel, bien, con, anios, cantidad, tipo, crece, exclusivo, cambia } = x;
            const { pago, aCambio } = x;
            mirarContrato(partida, {
              papel,
              bien,
              con,
              anios,
              cantidad,
              ...{ tipo, crece, exclusivo, cambia, pago, aCambio },
              precio: Math.round(200 * (x.precio / hoy - 1)) / 200,
            });
            repintar();
          },
          { class: 'boton boton--pequeno', 'data-foco': `cambia-${x.id}` },
        ),
      ),
    );
  };
  return [
    el(
      'section',
      { class: 'banco__panel contratos__ofertas', 'data-parte': 'ofertas' },
      titulo(t(`${o}.titulo`), ofertas.length),
      el('ul', { class: 'contratos__lista' }, ...ofertas.map(una)),
    ),
  ];
}

// ── Los que hay ──

function losQueHay(contexto: Contexto): HTMLElement {
  const { partida, pais, estado } = contexto;
  const m = `${v}.marcha`;
  const suyos = contratosDelPais(partida, pais).filter((c) => c.hasta > partida.fecha);
  const fama = famaDe(estado);
  const { cuesta = 0 } = estado.comercio;
  const { cobrara, debe } = loQueSeDebe(partida, pais);
  const suma = (papel: Papel): number =>
    suyos.reduce((n, c) => n + (c[papel] === pais ? c.cantidad * loQuePaga(partida, c) : 0), 0);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'marcha' },
    titulo(t(`${m}.titulo`), suyos.length || undefined),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${m}.vende`), dolares(suma('vende'))),
      cifra(t(`${m}.compra`), dolares(suma('compra'))),
      cifra(
        t(`${m}.fama`),
        porCiento(fama),
        fama > 0.9 ? 'bien' : fama < 0.7 ? 'mal' : undefined,
        t(`${m}.famaAyuda`),
      ),
      ...(Math.abs(cuesta) >= 1e5
        ? [
            cifra(
              t(`${m}.${cuesta > 0 ? 'cuesta' : 'cobra'}`),
              dolares(Math.abs(cuesta) * estado.economia.nivelPrecios),
              cuesta > 0 ? 'mal' : 'bien',
              t(`${m}.cuestaAyuda`),
            ),
          ]
        : []),
      ...(cobrara ? [cifra(t(`${m}.cobrara`), dolares(cobrara))] : []),
      ...(debe ? [cifra(t(`${m}.debe`), dolares(debe), 'mal')] : []),
    ),
    ...(suyos.length
      ? [el('ul', { class: 'contratos__lista' }, ...suyos.map((c) => unoEnMarcha(contexto, c)))]
      : [nota(t(`${m}.ninguno`))]),
  );
}
function unoEnMarcha({ partida, pais, mandar, repintar }: Contexto, c: Contrato): HTMLElement {
  const m = `${v}.marcha`;
  const papel: Papel = c.vende === pais ? 'vende' : 'compra';
  const con = papel === 'vende' ? c.compra : c.vende;
  const firmado = c.firma <= partida.fecha;
  const llega = c.llega ?? 1;
  const paga = loQueCuestaRomper(c, partida.fecha) * partida.paises[pais]!.economia!.nivelPrecios;
  // (Lo que se debe por haber cobrado antes o por pagar después, y a quién.)
  const { debe = 0 } = c;
  const loDebe = debe > 0 && quienDebe(c).debe === pais;
  const cambio = aCambioDe(partida, c);
  const rompe = async (): Promise<void> => {
    const seguro = await pedirConfirmacion({
      titulo: t(`${m}.romper`),
      texto: [
        t(`${m}.${firmado ? 'romperTexto' : 'romperAntes'}`, {
          pais: nombrePais(con),
          dinero: dolares(paga),
        }),
        ...(debe
          ? [
              t(`${m}.${loDebe ? 'romperDebe' : 'romperCobra'}`, {
                pais: nombrePais(con),
                dinero: dolares(debe),
              }),
            ]
          : []),
        ...(cambio ? [t(`${m}.romperCambio`, { bien: bienEnFrase(cambio.bien) })] : []),
      ].join(' '),
      aceptar: t(`${m}.romperSi`),
      cancelar: t(`${m}.romperNo`),
      peligro: true,
    });
    if (!seguro) return;
    sonar('negociacionRuptura');
    mandar({ rompe: c.id });
  };
  const [de, a, hoy] = [c.firma, c.hasta, partida.fecha].map(Date.parse) as [
    number,
    number,
    number,
  ];
  const barra = el('div', { class: 'industria__progreso' }, el('i', {}));
  barra.style.setProperty('--avance', String(Math.min(1, Math.max(0, (hoy - de) / (a - de)))));
  const gana = loQueGana(partida, c, papel);
  const abierto = mirada.abierto === c.id;
  const cabeza = el(
    'button',
    {
      type: 'button',
      class: 'contratos__que contratos__fila',
      'aria-expanded': String(abierto),
      'data-foco': `abre-${c.id}`,
    },
    icono(iconoBien(c.bien)),
    el(
      'span',
      {},
      bandera(con),
      ' ',
      el(
        'strong',
        {},
        t(`${m}.uno.${papel}`, { pais: nombrePais(con), bien: bienEnFrase(c.bien) }),
      ),
      el(
        'small',
        {},
        `${t('juego.contratos.noticia.alAnio', { cantidad: cantidadDeBien(c.bien, c.cantidad) })} · ${
          firmado
            ? t(`${m}.hasta`, { fecha: formatearFechaLarga(c.hasta) })
            : t(`${m}.firma`, { fecha: formatearFechaLarga(c.firma) })
        }`,
      ),
    ),
    firmado && llega < 1
      ? el('em', { 'data-tono': 'mal' }, t(`${m}.entrega`, { n: porCiento(llega) }))
      : Math.abs(gana) >= 1e6
        ? el('em', { 'data-tono': gana > 0 ? 'bien' : 'mal' }, conSignoDinero(gana))
        : null,
  );
  cabeza.addEventListener('click', () => {
    sonar('pestana');
    mirada.abierto = abierto ? undefined : c.id;
    repintar();
  });
  return el(
    'li',
    { 'data-contrato': c.id, 'data-falla': llega < 1 ? '' : undefined },
    cabeza,
    ...(abierto ? [...(firmado ? [barra] : []), ...elResto()] : []),
  );

  function elResto(): HTMLElement[] {
    const hoyVale = precioDeHoy(partida, c.bien);
    const paga = loQuePaga(partida, c);
    // Desde los seis meses se puede cambiar; cerca del final, renovar.
    const sePuede = !c.pareja && c.firma <= sumarMeses(partida.fecha, -config.revisar.antes);
    const acaba = c.hasta <= sumarMeses(partida.fecha, config.revisar.renueva);
    const cambiar = (): void => {
      sonar('pestana');
      const { bien, tipo, crece, exclusivo, cantidad } = c;
      const anios = (Date.parse(c.hasta) - Date.parse(c.firma)) / (365.25 * 864e5);
      const [min, max] = config.limites.precio as [number, number];
      mirarContrato(partida, {
        ...{ papel, bien, con, cantidad, tipo, crece, exclusivo, cambia: c.id },
        anios: ANIOS_DE_CONTRATO.find((n) => n >= anios - 0.2) ?? 3,
        // (Para renovarlo, al precio de hoy; para cambiarlo, desde lo que se paga.)
        precio: acaba
          ? 0
          : Math.min(max, Math.max(min, Math.round(200 * (paga / hoyVale - 1)) / 200)),
        abierto: c.id,
      });
      repintar();
      document
        .querySelector(`[data-cambia="${c.id}"]`)
        ?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    };
    return [
      cifras(
        cifra(t(`${v}.precio`), precioDeBien(c.bien, paga)),
        cifra(t(`${v}.frente`), frenteAlDeHoy(paga / hoyVale - 1)),
        cifra(t(`${v}.tipos.titulo`), comoSePaga(c, hoyVale)),
        ...(c.crece
          ? [cifra(t(`${v}.crece.titulo`), t(`${v}.crece.cada`, { n: porCiento(c.crece) }))]
          : []),
        ...(c.exclusivo ? [cifra(t(`${v}.exclusivo.titulo`), t(`${v}.exclusivo.si`))] : []),
        cifraDeGana(gana),
        ...(c.pago ? [cifra(t(`${v}.pagos.titulo`), t(`${v}.pagos.${c.pago}.nombre`))] : []),
        ...(cambio
          ? [
              cifra(
                t(`${v}.pagos.cifras.${cambio.vende === pais ? 'seEntrega' : 'aCambio'}`),
                t(`${v}.pagos.cifras.deQue`, {
                  cantidad: cantidadDeBien(cambio.bien, cambio.cantidad),
                  bien: bienEnFrase(cambio.bien),
                }),
              ),
            ]
          : []),
        ...(debe
          ? [
              cifra(
                t(`${m}.${loDebe ? 'debeUno' : 'cobraraUno'}`),
                dolares(debe),
                loDebe ? 'mal' : undefined,
              ),
            ]
          : []),
        ...(debe && !loDebe
          ? [
              cifra(
                t(`${m}.riesgo`),
                porCiento(1 - (1 - riesgoDelMes(partida, c)) ** 12),
                undefined,
                t(`${m}.riesgoQue`),
              ),
            ]
          : []),
        ...(firmado ? [cifra(t(`${m}.llega`), porCiento(llega), llega < 1 ? 'mal' : 'bien')] : []),
      ),
      ...(c.retiene ? [nota(t(`${m}.retiene`, { paso: elPaso(c.retiene) }))] : []),
      ...(llega < 1 && (c.malos || !c.retiene)
        ? [
            nota(
              t(`${m}.${papel === 'compra' ? 'noLlega' : c.siFalta ? 'compraFuera' : 'faltan'}`, {
                pais: nombrePais(con),
                n: Math.max(0, config.falla.aguanta - (c.malos ?? 0)),
              }),
            ),
          ]
        : []),
      el(
        'div',
        { class: 'gob__acciones contratos__opciones' },
        ...(papel === 'vende'
          ? [
              el('span', {}, t(`${m}.siFalta`)),
              ...([false, true] as const).map((compra) =>
                boton(
                  t(`${m}.${compra ? 'comprar' : 'multa'}`),
                  () => {
                    sonar('pestana');
                    mandar({ siFalta: { id: c.id, compra } });
                  },
                  {
                    class: 'boton boton--pequeno',
                    'aria-pressed': String((c.siFalta === 'comprar') === compra),
                    title: t(`${m}.${compra ? 'comprarAyuda' : 'multaAyuda'}`),
                    'data-foco': `falta-${c.id}-${compra}`,
                  },
                ),
              ),
            ]
          : []),
        ...(sePuede
          ? [
              boton(t(`${m}.${acaba ? 'renovar' : 'cambiar'}`), cambiar, {
                class: 'boton boton--pequeno',
                'data-foco': `cambia-${c.id}`,
              }),
            ]
          : []),
        boton(t(`${m}.romper`), () => void rompe(), {
          class: 'boton boton--pequeno contratos__romper',
          'data-foco': `rompe-${c.id}`,
        }),
      ),
    ];
  }
}
