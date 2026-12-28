# GDD — Simulador geopolítico (nombre provisional: «Geopolítica 2010»)

> **Documento de Diseño del Juego (GDD).** Este archivo es la referencia principal del proyecto.
> Claude Code debe leerlo al inicio de cada sesión, junto con `CLAUDE.md` y `roadmap.json`.
> Versión del documento: 1.4 · Fecha: 12/11/2026 · Idioma del proyecto: español.

---

## Índice

1. Visión y pilares de diseño
2. Plataforma y arquitectura técnica
3. Escenario inicial: 1 de enero de 2010
4. Fuentes de datos reales
5. Bucle de juego, tiempo y roles
6. Sistemas del juego
   - 6.1 Economía macro
   - 6.2 Presupuesto y deuda
   - 6.3 Impuestos
   - 6.4 Ministerios
   - 6.5 Infraestructuras
   - 6.6 Energía y electricidad
   - 6.7 Red y telecomunicaciones
   - 6.8 Recursos naturales
   - 6.9 Industria, sectores y empresas
   - 6.10 Comercio
   - 6.11 Sanidad
   - 6.12 Educación
   - 6.13 Trabajo, pensiones y Seguridad Social
   - 6.14 Sociedad, grupos sociales y opinión pública
   - 6.15 Partidos, parlamento y elecciones
   - 6.16 Leyes y constitución
   - 6.17 Independentismo y regiones
   - 6.18 Tecnología e investigación
   - 6.19 Diplomacia y organizaciones internacionales
   - 6.20 Ejército y guerras
   - 6.21 Interior, justicia y seguridad
   - 6.22 Medio ambiente y desastres
   - 6.23 Eventos
   - 6.24 IA de los demás países
7. Interfaz y experiencia en PC
   - 7.1 Contenido audiovisual
8. Modelo de datos
9. Hoja de ruta: etapas, fases y versiones (orden de trabajo)
10. Web de la Hoja de ruta y comunicación entre webs
11. Reglas de trabajo para Claude Code
12. Añadir contenido y cambios durante el desarrollo
13. Decisiones abiertas
14. Mensaje inicial para Claude Code

---

## 1. Visión y pilares de diseño

**Concepto.** Un simulador geopolítico en tiempo real con pausa, al estilo de *Power & Revolution / Geopolitical Simulator*. El jugador dirige un país real a partir del **1 de enero de 2010** y gestiona todo lo que hace funcionar un Estado: economía, presupuesto, impuestos, ministerios, infraestructuras, energía, recursos, empresas, comercio, leyes, partidos, elecciones, regiones e independentismo, tecnología, diplomacia y guerra.

**Pilares de diseño**

1. **Todo está conectado.** Ninguna decisión es aislada. Subir el IVA afecta a la inflación, al consumo, a la popularidad, a los votos de cada grupo social y a la recaudación.
2. **Datos reales de partida.** Cada país empieza con sus datos reales de 2010. A partir de ahí, la historia la escribe la simulación.
3. **Mapa 2D interactivo como centro del juego.** El mapa político es plano, con capas de información y zoom hasta las regiones. El mapa de juego no es un globo 3D; el 3D se reserva para componentes complementarios (sección 7.1).
4. **Profundidad accesible.** Hay mucha información, pero se organiza por ministerios, con resúmenes, alertas y consejos de asesores.
5. **Consecuencias, no guiones.** Hay eventos históricos opcionales, pero el mundo evoluciona por la simulación.
6. **Pensado para PC (decisión del jugador).** Se juega en el navegador del ordenador, con ratón y teclado, y aprovecha su potencia: más detalle en el mapa y en la simulación y una interfaz densa, con varios paneles a la vez. La Hoja de ruta y la galería siguen funcionando en el móvil para consultar el progreso.
7. **Largo plazo.** El juego no tiene fin. Las tecnologías permiten llegar a 2075 y más allá.
8. **Acabado audiovisual desde el principio.** Cada sistema llega con sus gráficos, sus animaciones y su sonido; no se deja para el final.
9. **Nada mejora solo y nada es gratis (decisión del jugador, 17/11/2026).** Si nadie hace nada, cada país sigue lo que dicen sus datos: con desequilibrios (deuda, déficit, déficit exterior, paro…) cae en crisis si no se corrigen; con buenos fundamentos crece. El crecimiento depende de cosas que se pueden estropear (capital, trabajo, productividad, energía, infraestructuras, instituciones), y la economía puede encogerse años seguidos. Cada palanca tiene su coste: subir impuestos frena el consumo y quita votos, gastar endeuda, imprimir dinero trae inflación, recortar hunde la demanda… Las consecuencias tienen siempre una razón económica realista. Su dureza depende de la dificultad: en «realista», tan duras como en la realidad (los errores tardan años en arreglarse y una crisis de deuda puede hundir el PIB un 20 %); en «normal» y «fácil», las mismas causas con golpes más suaves y recuperaciones más rápidas.

**Referencias:** Power & Revolution / Geopolitical Simulator (profundidad política y económica, mapa 2D), Geoplanetical (sistemas interconectados, energía y red eléctrica, árbol tecnológico largo), Democracy (grupos de votantes y políticas), Supreme Ruler (militar en mapa).

---

## 2. Plataforma y arquitectura técnica

| Aspecto | Decisión |
|---|---|
| Plataforma | Web, en el navegador del PC (Chrome, Edge, Firefox o Safari recientes), con ratón y teclado; pantalla de al menos 1280 × 720. Sin servidor: todo se ejecuta en el cliente. |
| Lenguaje | TypeScript |
| Herramientas | Vite (compilación), Vitest (tests) |
| Publicación | GitHub Pages mediante GitHub Actions. Cada fusión en `main` publica una versión nueva. |
| Mapa | `d3-geo` + TopoJSON simplificado, dibujado en Canvas (más rápido que SVG con ~200 países y miles de regiones) |
| Simulación | Motor puro que se ejecuta en un Web Worker para no bloquear la interfaz. El azar es distinto en cada partida y al cargar una partida guardada no tiene por qué repetirse (decisión del jugador, 17/11/2026); su semilla se anota por dentro solo para reproducir fallos |
| Guardado | IndexedDB (partidas) + exportar e importar partida como archivo `.json` |
| Datos | Archivos JSON en `/public/data`, generados con scripts reproducibles en `/scripts` |
| Idioma | Interfaz en español. Los textos van en `/src/i18n/es.json` para poder traducir en el futuro. |
| Audiovisual | Gráficos vectoriales (SVG) y Canvas, animaciones con CSS y Canvas, sonido sintetizado con Web Audio y 3D opcional con WebGL, cargado solo cuando se usa (sección 7.1) |

**Estructura de carpetas**

```
/                       → juego (página principal)
/hoja-de-ruta/          → web independiente de la hoja de ruta
/docs/GDD.md            → este documento
/CLAUDE.md              → reglas de trabajo para Claude Code
/roadmap.json           → estado de fases y tareas (lo leen las dos webs)
/scripts/               → descarga y procesado de datos reales (Node)
/fuentes/               → material original (p. ej. árboles tecnológicos .docx)
/public/data/           → datos ya procesados que carga el juego
/public/av/             → recursos audiovisuales (banderas, iconos, ilustraciones, sonidos)
/src/sim/               → motor de simulación (sin dependencias de interfaz)
/src/sim/systems/       → un archivo por sistema (economia.ts, energia.ts…)
/src/ui/                → pantallas y componentes
/src/map/               → mapa 2D y capas
/src/av/                → sonido, animaciones y escenas 3D (sin lógica de juego)
/tests/                 → tests del motor
```

**Rendimiento.** El juego debe moverse con fluidez en un PC de gama media con gráficos integrados: unos 220 países y territorios simulados mensualmente, regiones y un mapa a 60 fps al desplazar. Niveles de calidad (Bajo, Medio y Alto) permiten aprovechar los PC potentes sin dejar fuera a los modestos. Los países que no ve el jugador pueden simularse con menos detalle.

---

## 3. Escenario inicial: 1 de enero de 2010

**Fecha de inicio:** viernes, 1 de enero de 2010. El juego arranca en pausa.

**Contexto mundial que debe reflejar el estado inicial**

- Salida de la **crisis financiera de 2008**: mucho paro en varios países (España en torno al 19 %), déficits altos y deuda pública en aumento.
- Zona euro con **16 miembros** (Estonia entra en 2011) y tensión creciente sobre la deuda de Grecia, Irlanda, Portugal, España e Italia.
- **Unión Europea de 27 miembros** (Croacia entra en 2013) y **OTAN de 28 miembros**.
- Guerras en curso en **Afganistán** e **Irak**.
- **Sudán** sigue unido; Sudán del Sur no existe todavía como Estado (independencia en julio de 2011).
- **Crimea** pertenece a Ucrania.
- **Kosovo** declaró la independencia en 2008 y tiene un reconocimiento parcial.
- **Abjasia y Osetia del Sur**: reconocidas por Rusia tras la guerra de 2008.
- **BRIC** (Sudáfrica se une a finales de 2010) y **G20** como foro principal.
- China está a punto de superar a Japón como segunda economía mundial.
- El petróleo ronda los 75–80 $ por barril.
- Potencias nucleares: EE. UU., Rusia, China, Francia, Reino Unido, India, Pakistán, Corea del Norte e Israel (no declarado).

**Mapa de 2010.** Se usan las fronteras de Natural Earth corregidas a 2010: Sudán del Sur fusionado con Sudán, Crimea dentro de Ucrania, y Kosovo, Taiwán, Palestina, Sáhara Occidental, Somalilandia, Chipre del Norte, Transnistria, Abjasia y Osetia del Sur marcados como territorios de estatus especial o en disputa. Los territorios dependientes con datos propios (Hong Kong, Puerto Rico, Groenlandia…) son entidades jugables, cada una con su país soberano; las Antillas Neerlandesas aparecen unidas, como eran hasta octubre de 2010. Los territorios dependientes sin datos (Malvinas, Anguila, Santa Elena…) se dibujan como parte de su país soberano.

**Eventos históricos opcionales** (se activan o desactivan al crear la partida): rescate de Grecia (2010), Primavera Árabe (desde diciembre de 2010), Fukushima (2011), referéndum e independencia de Sudán del Sur (2011), crisis de Crimea (2014), etc. Si están activados, ocurren con una probabilidad que depende del estado real de la simulación, no de forma fija.

---

## 4. Fuentes de datos reales

Los datos los **descarga y procesa Claude Code** con scripts en `/scripts`. Cada script debe ser reproducible, indicar la fuente y el año, y aplicar **valores de respaldo** cuando falte un dato: estimación por región y nivel de renta, marcada como `"estimado": true`.

| Fuente | Datos | Uso |
|---|---|---|
| Banco Mundial (API WDI) | Población, PIB, PIB per cápita, PIB por sectores, paro, inflación, deuda, gasto en sanidad, educación y defensa (% PIB), esperanza de vida, alfabetización, acceso a electricidad, usuarios de internet, comercio (% PIB), efectivos militares | Estado inicial de cada país |
| FMI (WEO) | Deuda pública, déficit, tipos | Presupuesto y deuda |
| Our World in Data (`energy-data`, `co2-data` en GitHub) | Mix eléctrico, producción y consumo por fuente, emisiones | Energía y medio ambiente |
| Energy Institute / EIA / USGS | Reservas y producción de petróleo, gas, carbón, uranio y minerales | Recursos naturales |
| UN Comtrade / CEPII BACI / WITS | Comercio bilateral por productos | Comercio. Si no es accesible, se aproxima con un modelo de gravedad. |
| SIPRI (vía Banco Mundial) | Gasto militar | Ejército |
| Natural Earth | Fronteras de países y regiones (admin-1), capitales, ciudades | Mapa |
| FAO, vía Banco Mundial (servida por Our World in Data) | Superficie terrestre de cada país (la API del Banco Mundial no responde desde el entorno de trabajo; es el mismo indicador). Los territorios sin dato usan la superficie medida en el mapa, marcada como estimada | Densidad de población (Fase 6) |
| DOSE (Wenz y otros, Zenodo, CC BY 4.0) y Wikidata | PIB y población de 2010 por regiones | Datos de cada región (Fase 5); donde falten, se reparten los del país y se marcan como estimados |
| FMI, Fiscal Monitor (vía DataMapper) | Ingresos y gasto de las administraciones públicas de 2010 (% del PIB) | Tesorería inicial provisional (Fase 10) y, más adelante, presupuesto |
| Banco Mundial (API WDI y, si su servidor no responde, la descarga en CSV de cada indicador), a partir de las estadísticas de finanzas públicas del FMI | De qué se nutren los ingresos (renta, IVA y consumos, cotizaciones, aranceles, otros) y en qué se va el gasto (sueldos, compras, intereses, transferencias, inversión pública) de 2010, gasto sanitario público y población de 65 años o más (`scripts/datos/26-bm-presupuesto.ts`) | Presupuesto (Fase 17): las partes se reparten sobre los totales del FMI; lo que falta se estima con la mediana de la región y el nivel de renta |
| Banco Mundial (API WDI o, si no responde, su descarga en CSV) | Índice de Gini del año más cercano a 2010 en 170 países (`scripts/datos/30-desigualdad.ts`) | Desigualdad (Fase 25): los demás, la mediana de su región y su nivel de renta |
| Banco Mundial (API WDI) | Tipo de cambio oficial frente al dólar, reservas de divisas y oro y deuda pública exterior de 2010 (`scripts/datos/31-divisas.ts`) | Moneda y divisas (Fase 27); lo que falta, en `src/sim/config/moneda.json` |
| OCDE (Financial market, SDMX) y Banco Mundial (Worldwide Governance Indicators) | Tipo de interés del bono público a 10 años de 2010 (40 países) y estabilidad política y ausencia de violencia (`scripts/datos/27-riesgo-pais.ts`) | Deuda, prima de riesgo y rating (Fase 18): calibran la fórmula de la prima; esos 40 países empiezan con su tipo real |
| Eurostat (cuentas de las administraciones públicas, gov_10a_main, partida D99PAY) | Gasto público extraordinario de 2010: rescates bancarios y otras operaciones de una sola vez, en 24 países (`scripts/datos/28-eurostat-extraordinario.ts`) | Presupuesto (ajuste f20-a1): lo que no se repite cada año no cuenta en el presupuesto de partida. Solo Irlanda llega al mínimo del 5 % del PIB (21,4 %) |
| DOSE (sectores) | Peso de la agricultura, la industria y los servicios en la economía de cada región en 2010 | Actividad económica principal en la ficha de región (Fase 9); donde no hay dato, se dice |
| USGS, «Major Mineral Deposits of the World» (Open-File Report 2005-1294, dominio público) y Wikidata (CC0) | Grandes yacimientos minerales con su ubicación (USGS) y campos de petróleo, gas y carbón con coordenadas (Wikidata), asignados a la región en la que están | Recursos de cada región en la ficha de región (Fase 9); no es un inventario completo: solo los yacimientos registrados |
| Wikidata (CC0) | Jefes de Estado y de Gobierno el 1 de enero de 2010 (cargos con fechas) y forma de gobierno, con correcciones a mano anotadas donde el régimen cambió desde 2010 (`scripts/datos/20-gobiernos.ts`) | Ficha de país (Fase 8) |
| ParlGov / Wikipedia | Partidos, escaños, gobiernos y sistemas electorales en 2010 | Política (detallado en unos 40 países principales; plantilla genérica en el resto) |
| Listas Fortune Global 500 (2010) | Grandes empresas reales | Empresas con nombre (fase posterior) |

**Regla:** los valores de juego que no existen como dato (estabilidad, moral militar, influencia, etc.) se calculan con fórmulas documentadas en el código a partir de datos reales y se revisan con el jugador.

---

## 5. Bucle de juego, tiempo y roles

**Tiempo**
- Tiempo real con pausa. El reloj corre **por horas** (decisión del jugador, issue n.º 3, como en Power & Revolution) y marca la **hora local de la capital** del jugador; los días empiezan a su medianoche. La simulación sigue sus ritmos (abajo): lo diario se calcula al cambiar de día. Sin horario de verano ni diferencias horarias entre países: no son parte del juego (decisión del jugador, 17/11/2026).
- Noche y día en el mapa: en la capital del jugador anochece a las 20:00 y amanece a las 7:00 todo el año (decisión del jugador, 17/11/2026); el resto del mundo se oscurece según su longitud, sin estaciones.
- Velocidades (ajuste f25-a3, petición del jugador del 22/12/2026: más rápido y sin tantos botones): Pausa · ▶ normal (1 día ≈ 5 s; 1 semana ≈ 34 s; 1 año ≈ 29 min; una legislatura ≈ 2 h) · ▶▶ rápida (1 día ≈ 1,4 s; 1 año ≈ 9 min) · ▶▶▶ muy rápida (1 día ≈ 0,5 s; 1 año ≈ 3 min). Teclas: espacio (pausa) y 1 a 3 (velocidades). En pausa se marca la velocidad a la que se reanudará. A la más rápida no se dibuja la sombra de la noche, que cruzaría el mapa dos veces por segundo. La partida empieza en pausa y los sucesos importantes la detienen, así que ninguna decisión se pierde por ir deprisa. Antes había seis velocidades, de ×1 (1 día = 48 s) a ×64 (0,75 s). Cuando lleguen las guerras y las campañas, que durarán días o semanas, se revisará si la normal les deja tiempo suficiente.
- Ritmos de simulación:
  - **Diario:** movimiento militar, combates, construcción, eventos.
  - **Semanal:** encuestas y opinión pública.
  - **Mensual:** economía, presupuesto, comercio, energía y demografía.
  - **Anual:** cierre presupuestario, cuentas nacionales, investigación agregada y envejecimiento de infraestructuras.
- El juego se pausa automáticamente ante decisiones importantes (declaración de guerra, moción de censura, referéndum…), y es configurable. Decisión del jugador (17/11/2026): una opción en Ajustes, «Sucesos importantes» (activada por defecto); el aviso es una ventana en el centro con lo que ha pasado (título, fecha y hora, y texto), «Seguir» (Intro), «Quedarse en pausa» (Escape) y una campanada; cuando un suceso tenga algo que abrir (una ventana de su sistema), llevará además «Ver». Recordatorio del jugador (17/11/2026): el aviso vale para cualquier suceso importante que programe un sistema, no solo guerras, crisis o manifestaciones: elecciones y sus resultados, golpes de Estado, muerte o dimisión de un líder, catástrofes naturales, atentados, tratados y alianzas, sanciones, escándalos, quiebras, hitos de la investigación…

**Bucle básico:** observar (mapa, informes y alertas) → decidir (leyes, presupuesto, órdenes a ministerios, diplomacia, ejército) → ver las consecuencias (indicadores, encuestas, reacciones de otros países) → ajustar.

**Roles jugables**
1. **Jefe de Gobierno / Estado** (v1.0): control del ejecutivo según el régimen del país.
2. **Líder de la oposición** (post-1.0): ganar elecciones, presentar mociones de censura, movilizar, presionar.
3. **Líder independentista o revolucionario** (post-1.0).

**Condiciones de derrota** (opcionales): perder unas elecciones, moción de censura, golpe de Estado, revolución, derrota militar total o bancarrota con colapso social. Tras perder se puede seguir como oposición (post-1.0) o terminar la partida.

**Objetivos opcionales** (escenarios): reducir el paro por debajo de X %, lograr la independencia energética, ganar dos elecciones seguidas, convertirse en potencia regional, etc.

---

## 6. Sistemas del juego

> Todas las fórmulas son **orientativas**. Claude Code debe implementarlas con tests, parámetros en archivos de configuración (`/src/sim/config/*.json`) y ajustarlas para que el mundo se comporte de forma creíble entre 2010 y 2015 si el jugador no hace nada.

### 6.1 Economía macro

**Variables por país:** PIB nominal y real, PIB per cápita, crecimiento, inflación, paro, población activa, productividad, consumo, inversión, ahorro, tipo de interés oficial, tipo de cambio, reservas de divisas, balanza comercial, balanza por cuenta corriente, índice bursátil, precio de la vivienda, confianza de consumidores y empresas, economía sumergida (%).

**Funcionamiento**
- **Producción por sector:** producción = productividad × trabajo × capital. La productividad depende de la tecnología, la educación, las infraestructuras, la energía disponible y la corrupción.
- **Demanda:** consumo (renta disponible y confianza) + inversión (tipos, confianza, seguridad jurídica) + gasto público + exportaciones netas.
- **Inflación:** brecha de producción + masa monetaria + precios de la energía e importaciones + expectativas.
- **Paro:** ley de Okun (crecimiento frente a crecimiento potencial) + rigidez laboral (leyes) + desajuste educativo.
- **Banco central:** si es independiente, fija los tipos con una regla tipo Taylor; si no, los fija el jugador. En la zona euro, el BCE decide para todos los miembros.
- **Moneda:** tipo de cambio flotante, fijo o unión monetaria. Puede devaluarse.
- **Ciclos y crisis:** burbujas (vivienda, bolsa), crisis bancarias, de deuda o de divisas, con contagio entre países con mucho comercio o deuda cruzada.

**Decisiones del jugador (17/11/2026, plan de la Fase 15):**
- **Sectores:** siete ramas de actividad, con los datos reales de 2010 de la ONU (UNSD, *National Accounts – Analysis of Main Aggregates*): agricultura, ganadería y pesca; minería y energía; industria manufacturera; construcción; comercio, hostelería y turismo; transporte y comunicaciones; y otros servicios (finanzas, inmobiliaria, administración, educación, sanidad…). Cada una con su productividad, trabajo y capital.
- **Sin azar en la economía:** no hay variaciones al azar mes a mes (el azar decide cómo gobierna cada país de la IA: ajuste f20-a4); la economía cambia por las decisiones que se toman (del jugador y de la IA): inversión, gasto, impuestos, servicios… Mientras esas decisiones no existan (presupuesto y deuda, Fases 19 y 20; impuestos, Fases 21 y 25), evoluciona según el modelo y según sus desequilibrios de 2010 (ajuste f15-a1). El azar de la partida está en las decisiones de la IA y en los sucesos, no en el PIB.
- **Arranque:** cada país empieza creciendo como creció de verdad en 2010 (muchos salían de la crisis de 2009) y el modelo lo lleva poco a poco a su crecimiento potencial.
- **Dónde se ve:** en la pestaña Economía de la ficha de cada país (valores en vivo y gráfico desde el 1 de enero de 2010) y, para el país del jugador, en la ventana Economía › Economía (la pantalla completa de Economía llega en la Fase 26).

**Modelo de la Fase 15 (tarea f15-t2; parámetros en `src/sim/config/economia.json`):**
- Cada sector produce A · K^0,35 · L^0,65. Al empezar, el capital es el de equilibrio con la inversión de 2010 del país (entre 1,5 y 4 veces el PIB), repartido según lo intensivo de cada sector; el empleo, la población activa sin parados, repartida según la productividad de cada sector; y la productividad A sale de que cada sector produzca lo que dicen los datos.
- Cada mes: la inversión (su peso real en el PIB) se suma al capital, que se desgasta un 5 % al año; el trabajo crece con la población (desde la Fase 35, según las edades de cada país: 6.14 bis); y la productividad crece más en los países con menos renta por habitante, que se acercan a los más avanzados (convergencia), con un ajuste por sector.
- El PIB crece como el potencial más el impulso de 2010, que se apaga a la mitad cada 18 meses. Cada sector produce su parte del PIB según su producción potencial, así que su peso cambia con el tiempo.
- Confianza de consumidores y empresas (tarea f15-t3): índice con 100 = normal, estimado al empezar con el crecimiento de 2010 frente al potencial (no hay datos de todos los países). Cada mes se acerca a la que corresponde al crecimiento del país frente a su potencial (2 puntos por cada punto en los consumidores y 3 en las empresas). Con más confianza suben el consumo y, sobre todo, la inversión, y la demanda mueve el PIB (multiplicador 0,8); la inversión mayor también acumula más capital. El ahorro nacional es lo que no consumen los hogares ni el Estado.
- Se ve en vivo, y se pone al día cada mes, en la pestaña Economía de la ficha de cada país y en Economía › Economía para el del jugador: PIB real, crecimiento, crecimiento potencial, confianzas, consumo, inversión, ahorro, producción por sectores y gráfico del PIB desde 2010.
- Valores en dólares de 2010 (PIB real): la inflación, el PIB nominal y el paro llegan en la Fase 16; las decisiones que mueven la demanda, con el presupuesto y los impuestos.

**Ajuste f15-a1 (v0.16.1; decisiones del jugador del 17/11/2026: nada mejora solo, se corrige ya, dureza según la dificultad):**
- **El crecimiento deja de estar garantizado.** La productividad solo se acerca a la de los países más avanzados si el país tiene base para ello (alfabetización, acceso a la electricidad, uso de internet y gasto en educación de 2010); sin esa base, apenas crece. Cuando lleguen la educación, las infraestructuras y la energía, serán ellas las que la muevan, también hacia abajo.
- **Desequilibrios de 2010 (provisional: desde la Fase 18 lo sustituyen el mercado de la deuda y la crisis de deuda, sección 6.2; queda solo como diagnóstico).** Un país con deuda y déficit públicos altos, que además depende de financiarse fuera (déficit exterior), o con mucho paro, sufre un ajuste forzoso si nadie actúa: los mercados le cierran el crédito (baja la inversión) y tiene que recortar el gasto público hasta cerrar su déficit. Eso hunde la demanda, el PIB y la confianza durante años (Grecia, Portugal, Irlanda o España en 2010–2013). Pesa menos si el país se financia en casa (Japón) y casi nada si no tiene desequilibrios. Empieza a los seis meses (los mercados tardaron en reaccionar: con Grecia, en mayo de 2010). Cuando termina el ajuste, el crédito vuelve poco a poco; el gasto público queda más bajo, y parte de lo perdido no se recupera, porque con menos inversión hay menos capital (sin intervención, Grecia cae cuatro años seguidos y en diez no vuelve a su PIB de 2010).
- **Dureza según la dificultad:** los recortes, el crédito perdido y la caída de la confianza pesan por completo en «realista», un 75 % en «normal» y la mitad en «fácil»; el ajuste dura lo mismo.

**Decisiones del jugador (17/11/2026, plan de la Fase 16: inflación y paro):**
- **Paro con la ley de Okun e histéresis:** el paro sube cuando la economía crece por debajo de su potencial y baja cuando crece por encima, más deprisa en los mercados laborales rígidos o con mucho empleo temporal (sensibilidad estimada y marcada hasta que lleguen las leyes laborales). Si se queda alto mucho tiempo, parte se vuelve estructural y ya no baja sola. El paro estructural de cada país sale de su paro de 2010 y solo lo cambian las decisiones (leyes, educación) o la histéresis. Los parados no producen: menos ocupados, menos producción.
- **Inflación persistente:** cada país arrastra su inflación (expectativas); sube cuando la economía va por encima de su potencial y baja cuando va por debajo, sin un ancla que la arregle sola (Venezuela sigue alta y Japón, cerca de la deflación). El ancla es la credibilidad del banco central (Fase 26): sin ella, la inflación no vuelve al objetivo. Con ella, el PIB nominal (precios corrientes).
- **Consecuencias ya:** el paro alto, y sobre todo que suba, baja la confianza de los consumidores y el consumo; una inflación alta (más del 10 %) da incertidumbre y baja la inversión y la confianza de las empresas, y la deflación frena el consumo. La popularidad no cambia todavía (llega con la opinión pública).
- **Alertas económicas** solo para el país del jugador, con aviso visual y un sonido propio de cada tipo (recesión, paro que se dispara, inflación alta y deflación); las graves (recesión, inflación de más del 20 %) pausan la partida si la pausa automática está activada.

**Modelo del paro (tarea f16-t1; parámetros en `src/sim/config/economia.json`, «paro»):**
- Brecha de producción: cuánto se aparta el PIB de lo que podría producir. El potencial de 2010 es el PIB sin la brecha de la confianza de ese año. Si un país crecía en 2010 por encima de su potencial (rebote tras 2009 o auge), ese impulso se toma como capacidad nueva; si crecía por debajo, estaba en recesión y abre una brecha.
- Ley de Okun: cada mes, el paro se acerca (un 25 %) al estructural menos la sensibilidad × la brecha que el mercado de trabajo aún no ha asumido. La sensibilidad, estimada, es de 0,45 en los países de renta alta, 0,3 en los de renta media-alta, 0,2 en los de media-baja y 0,1 en los de baja (más economía informal), y crece un 5 % por cada punto de paro de 2010 por encima del 10 % (mercados rígidos o con mucho empleo temporal), hasta 1.
- El mercado de trabajo asume la brecha poco a poco (la mitad cada 84 meses): con salarios más bajos se vuelve a contratar aunque el PIB no se recupere.
- Histéresis: mientras el paro esté por encima del estructural, este sube un 0,8 % de la diferencia cada mes y no baja solo. Esos parados dejan de contar como trabajo para producir.
- Consecuencias: cada punto de paro por encima del estructural resta medio punto al consumo y un punto a la confianza de los consumidores; cada punto que sube en un año, dos puntos más de confianza.
- Sin intervención, Grecia pasa del 12,7 % de paro al 24 % en cuatro años y baja hacia el 19 % (real: 27,5 % en 2013 y 17 % en 2019); España, del 19,9 % al 25 %; Portugal, del 10,8 % al 15 % y vuelve al 11 %. Alemania, China o México apenas cambian. Estados Unidos sube al 10,6 % (real: bajó al 5 %; con el banco central de la Fase 26, depende de sus tipos y de lo que haga su Gobierno).

**Modelo de la inflación (tarea f16-t2; parámetros en `src/sim/config/economia.json`, «inflacion»):**
- Cada mes, la inflación (tasa anual) es la esperada menos 0,15 × el paro por encima del estructural (curva de Phillips: con paro de más, los salarios y los precios suben menos; con paro de menos, más). La esperada se acerca a la real, a la mitad cada 12 meses. Empieza en la de 2010 (Banco Mundial; un 3 % si no hay dato), entre −10 % y +100 %. No hay ancla hasta el banco central (Fase 20).
- PIB nominal: el real por el nivel de los precios (1 en enero de 2010), en dólares corrientes.
- Consecuencias: cada punto de inflación por encima del 10 % resta un 1 % a la inversión (hasta la mitad) y un punto a la confianza de las empresas; cada punto de deflación resta un 1 % al consumo. La demanda de 2010 ya trae el daño de la inflación de ese año: solo cuentan los cambios.
- Sin intervención: Venezuela sigue en torno al 26-28 %, la India en el 12 %, Japón en deflación (−1 %) y Alemania en el 1,1 %; Grecia baja del 4,7 % a casi el 0 % en cinco años y a −0,8 % en diez (real: −1,4 % en 2014) y España, del 1,8 % al −1 %. Gastar de más recalienta: baja el paro, pero sube la inflación.

**En pantalla (tarea f16-t3):** la pestaña Economía de la ficha de cada país y Economía › Economía muestran el PIB nominal, el paro (con lo que ha cambiado en 12 meses; en rojo si sube) y la inflación (en rojo por encima del 10 % o en deflación), y un segundo gráfico con el paro y la inflación desde enero de 2010. **Test de credibilidad:** en 5 años sin intervención, los 20 mayores países crecen entre −10 % y +15 % al año, con inflación entre −5 % y +30 %. Fuera de ese rango solo quedan Macao y Zimbabue, y solo el primer año, porque arrancan con su crecimiento real de 2010 (25 % y 19,7 %).

**Alertas económicas (tarea f16-t4; umbrales en `src/sim/config/economia.json`, «alertas»):**
- Cada mes se mira la economía del país del jugador. Las alertas son cuatro: recesión (dos trimestres seguidos cayendo), paro que se dispara (2 puntos o más en un año), inflación alta (más del 10 %; desbocada si pasa del 20 %) y deflación. Cada una tiene un margen para salir de ella, así que no se repite cada mes. Lo que ya pasaba al empezar la partida, o al cargarla, no salta: se ve en la ficha.
- Llegan como sucesos del motor una hora después del cambio de mes. Las graves (recesión e inflación desbocada) paran la partida y salen en el aviso del centro si la pausa automática está activada. Las demás salen en una tarjeta arriba a la derecha que se va sola a los 9 segundos (como mucho, tres a la vez).
- Cada alerta tiene su sonido sintetizado: notas graves que bajan (recesión), golpes sordos (paro), notas que suben (inflación; más rápidas y tensas si se desboca) y un tono que se desinfla (deflación). También tiene su icono; los de recesión y deflación son nuevos. Hay una sección para verlas y oírlas en la galería.

**Decisiones del jugador (22/12/2026, plan de la Fase 26: banco central):**
- **Los tipos se deciden en una reunión mensual** (el día 1, con la fecha a la vista), nunca al momento, y su efecto tarda meses en notarse. Subirlos frena los precios, la inversión y el empleo, y encarece la deuda nueva; bajarlos hace lo contrario.
- **Banco central independiente:** decide solo, según la inflación, el paro y el perfil de su gobernador. El Gobierno tiene tres vías:
  - *presionar en público:* a veces mueve los tipos un cuarto de punto, pero siempre resta credibilidad y confianza, y cada vez funciona peor;
  - *nombrar al gobernador* cuando acaba su mandato (estricto con los precios, equilibrado o favorable al crecimiento); sustituirlo antes de tiempo cuesta credibilidad y popularidad;
  - *reformar su ley* para quitarle o darle la independencia: tarda meses y se vota en el Parlamento en una fecha fijada (por decreto, en los regímenes sin votación). Al perderla suben la prima de riesgo y la inflación esperada.
- **Banco central en manos del Gobierno:** el jugador fija el tipo de interés y el objetivo de inflación, y puede **crear dinero** para pagar el déficit sin emitir deuda. El dinero nuevo llega al momento a la tesorería y después a los precios: poco, si el banco tiene credibilidad y se hace una vez; mucho, si se abusa.
- **Credibilidad (de 0 a 100):** sube si la inflación cumple el objetivo y baja si no, al crear dinero y con las presiones. Con credibilidad, la inflación esperada vuelve sola al objetivo; sin ella, no.
- **Zona euro:** el BCE fija un único tipo para los 16 miembros. Antes de cada reunión, el jugador puede pedir subir, mantener o bajar los tipos y buscar el apoyo de otros miembros. Cada país pesa según su economía y vota según lo que le conviene; el Comité Ejecutivo del BCE vota pensando en el conjunto. Pedir un cambio sin lograrlo cuesta popularidad y confianza. Lo mismo vale para las demás uniones monetarias (los dos francos CFA y el dólar del Caribe Oriental). Salir de la unión llega en la Fase 27.
- **Países sin política propia:** los que usan la moneda de otro (el dólar en Ecuador, Panamá o El Salvador) o están atados a ella siguen al banco central que la emite, sin voto.
- **La IA usa las mismas reglas:** sus gobiernos también se equivocan (tipos demasiado bajos si son impopulares, dinero nuevo cuando no pueden pagar) y sus bancos centrales cambian de gobernador.

**Cómo funciona el banco central (Fase 26; parámetros en `src/sim/config/banco-central.json`):**
- **Regla de los bancos independientes** (tipo Taylor): tipo = neutral + inflación esperada + a × (inflación − objetivo) − b × paro por encima del estructural. El gobernador estricto pesa más la inflación (0,8 y 0,25), el equilibrado las dos cosas igual (0,5 y 0,5) y el favorable al crecimiento, el paro (0,3 y 0,8). Se mueve de cuarto en cuarto de punto (medio, si va muy tarde; más, con tipos muy altos) y nunca baja de cero.
- **Efecto:** cuenta el tipo real (el oficial menos la inflación esperada) por encima del neutral, con un retraso de unos 9 meses. Cada punto resta un 2 % de la inversión y un 0,3 % del consumo, y baja la inflación esperada 0,2 puntos al año (más, si es alta). Un tipo por debajo de la inflación empuja los precios.
- **Credibilidad:** la inflación esperada recorre hacia el objetivo la mitad de la distancia cada 30 meses, multiplicada por la credibilidad. Con el banco en manos del Gobierno no pasa de 70 sobre 100.
- **Crear dinero:** hasta un 3 % del PIB al mes. Cada punto sube los precios entre 0,4 puntos (con toda la credibilidad) y 1,6 (sin ninguna), y más si se repite en el mismo año; la mitad pasa enseguida a la inflación esperada. Hasta que lleguen las divisas (Fase 27), la inflación se queda como mucho en el 100 %.
- **La IA:** cada enero, un Gobierno que controla su banco puede dejar los tipos por debajo de lo que toca, más a menudo si gestiona mal o es impopular; y crea dinero si no puede pagar.
- **Lo que cuesta cada decisión (Economía › Banco central, siempre a la vista antes de decidir):**
  - *Unión monetaria:* cada miembro vota según el tipo que le conviene (con más paro que la media, uno más bajo). La probabilidad de que otro apoye una petición parte del 40 %, sube 35 puntos por cada punto que le convenga ese cambio y baja 6 por cada favor reciente. No lograr el cambio pedido resta 1 punto de popularidad; lograrlo lo suma.
  - *Banco independiente:* presionar resta 2 de credibilidad y, si fracasa, 0,8 de popularidad; funciona peor cuanto más prestigio tiene el banco y cuanto más se repite. Sustituir al gobernador resta 10 de credibilidad y 2 de popularidad. La ley se vota a los 3 meses (el decreto vale al mes siguiente); quitar la independencia suma 1,2 puntos de prima y 0,7 de inflación esperada.
  - *Banco del Gobierno:* cada punto que suben los tipos resta 1,6 de popularidad; bajarlos suma 0,6. Cambiar el objetivo resta credibilidad y solo se puede hacer una vez al año.
- **Comprobado (tres mundos, de 2010 a 2020):** la inflación mediana pasa del 3 al 4,5 % y nueve de cada diez países no llegan al 10 %; India baja del 12 al 9 % en diez años, Pakistán sube del 13 al 15 o al 22 % y Venezuela acaba entre el 28 y el 39 %, según lo que decidan sus gobiernos.

**La pantalla de Economía (Fase 26, Economía › Indicadores):**
- Seis gráficos con un valor por mes desde enero de 2010: PIB, paro, inflación, tipos de interés, deuda y saldo. Cada uno lleva su cifra de ahora y lo que ha cambiado en 12 meses, se ve a 1 año, a 5 años o desde 2010 y se amplía con un clic.
- **Comparación con otro país**, desde la propia pantalla o desde la ficha de ese país («Comparar con…»). Para que no cuente el tamaño, el PIB se compara con enero de 2010 = 100, y la deuda y el saldo, en % de los ingresos del Estado (nunca en % del PIB).
- Debajo, el resto de los datos (crecimiento potencial, confianza, consumo, inversión y ahorro) y la producción por sectores, también lado a lado.
- **Capas del mapa al día:** crecimiento, paro, inflación, deuda y la nueva de tipos de interés enseñan los datos de la partida y no los de 2010; la leyenda dice de qué día son.
- **Cada mes que pasa, los gráficos avanzan:** se dibuja solo el último tramo y el punto final lo recorre.
- **Medidor de los tipos (Economía › Banco central):** un arco con una aguja que va del tipo anterior al nuevo, un triángulo en el tipo recomendado para la situación del país y, al probar otro, la sombra del que está en vigor. Cuando el banco cambia los tipos llega una tarjeta con su sonido, distinto si suben o si bajan.

**Decisiones del jugador (22/12/2026, plan de la Fase 27: moneda y divisas):**
- **Régimen, valor y reservas.** Cada país con moneda propia la tiene **flotante** (la mueve el mercado) o **fija** (al dólar o al euro). El Gobierno puede cambiar de régimen, devaluar o revaluar una moneda fija, y comprar o vender reservas para mover la suya.
- **Lo que mueve una moneda:** los precios frente a los de los demás países, los tipos de interés, la prima de riesgo y el comercio exterior. De ahí sale el *cambio de mercado*. Si un país la mantiene más cara de lo que dice el mercado, gasta reservas cada mes; si la mantiene más barata, las acumula.
- **Nada es gratis.** Una moneda más barata ayuda a exportar al cabo de unos meses, pero sube enseguida los precios de lo importado, encarece la deuda en divisas y resta popularidad. Una más cara hace lo contrario. Las reservas se ven en dinero y en meses de importaciones.
- **Controles de capital:** limitar la salida de dinero frena la pérdida de reservas, pero ahuyenta la inversión y daña la confianza. El caso extremo es el corralito, que limita también lo que se puede sacar del banco.
- **Crisis de divisas con decisiones.** Cuando las reservas se agotan y los inversores atacan la moneda, se abre un suceso con plazo: subir los tipos, devaluar, limitar la salida de dinero, pedir ayuda al FMI o aguantar. Cada salida tiene su coste, y si no se decide a tiempo, decide el mercado. La IA usa las mismas reglas y también se equivoca.
- **Salir del euro (y de las demás uniones monetarias)**, por dos vías: *pactada*, con votación en el Parlamento, un año de plazo y fuga de capitales mientras tanto; o *inmediata*, de un día para otro, con más pánico, los bancos cerrados y peor relación con los socios. En ambas la moneda nueva pierde valor y la deuda en euros se encarece, pero el país recupera los tipos y la devaluación.
- **Todo el dinero del juego sigue en dólares**, para comparar los países de un vistazo; el tipo de cambio y el símbolo de cada moneda se ven en Economía › Moneda y en la ficha del país. Las cuentas de cada país se llevan al cambio de enero de 2010, para que el presupuesto no baile cada mes con la moneda.

**Cómo funciona la moneda (Fase 27, f27-t1; motor en `src/sim/moneda.ts`, parámetros en `src/sim/config/moneda.json`):**

- **De quién es.** Cada banco central emite una moneda: la de su país o la de su unión (euro, francos CFA y dólar del Caribe Oriental). Los países que usan la moneda de otro la comparten.
- **Dos valores.** El *cambio* son las unidades por dólar. El *valor real* descuenta los precios: si dos países comparten moneda, el que más sube los precios se encarece frente al otro. Se mide siempre frente al conjunto del mundo, así que no pueden abaratarse todos a la vez.
- **El cambio de mercado** compensa la diferencia de precios con los demás, sube un 2 % por cada punto de tipo de interés real por encima de lo normal (hasta 6 puntos) y baja un 1,2 % por cada punto de prima de riesgo sobre la de 2010 (hasta 15).
- **Flotante:** recorre la mitad del camino hacia el cambio de mercado cada 4 meses. **Fija:** sigue al dólar o al euro. En 2010 hay 60 monedas fijas, algunas ya demasiado caras (Venezuela, Bielorrusia, Argentina, Egipto) o baratas (China, los países del Golfo).
- **Reservas.** Una moneda fija gasta (o acumula) al año un 35 % del PIB por cada unidad que se aparta del mercado: un 10 % de más cuesta casi un 3 % del PIB al año. Con menos de 3 meses de importaciones, los inversores huyen y se gastan más deprisa. Cuando quedan menos de unas tres semanas, la moneda cae hasta el mercado y un 8 % más, pasa a flotar, se pierde confianza, sube la prima y baja la popularidad.
- **Efectos en la economía.** Con la moneda un 10 % más barata, se exporta alrededor de un 5 % más y se importa un 3 % menos (descontando lo que se importa para producir), con la mitad del efecto a los 6 meses. Enseguida suben los precios de lo importado (el 40 % de la bajada, y hasta el 90 % si nadie cree al banco central), baja el consumo de los hogares y crece la parte de la deuda pública que está en divisas.
- **Las cuentas del Estado** se llevan al cambio de enero de 2010: la moneda se nota por sus efectos (precios, comercio, deuda en divisas), no porque el presupuesto cambie de unidad.
- **Lo que decide un Gobierno con moneda propia (f27-t2, Economía › Moneda; `src/sim/politica-cambiaria.ts`).** Se elige y, antes de aplicarlo, se ve lo que cambiaría en un año y lo que cuesta:
  - *Devaluar o revaluar* una moneda fija, entre −50 y +30 %, cada 3 meses como mínimo. Devaluar un 10 % cuesta 2,2 de popularidad, 3,5 de confianza y 4,5 de credibilidad; un 30 %, 4,6, 6,5 y 9,5. No puede quedar más de un 35 % por debajo del mercado.
  - *Cambiar de régimen*, una vez al año. Al dejarla flotar, recorre de golpe la mitad de lo que se aparta del mercado y cuesta 1 de popularidad, 3 de confianza y 5 de credibilidad. Atarla pide 3 meses de importaciones en reservas y suma 4 de credibilidad.
  - *Comprar o vender reservas*, hasta un 1,5 % del PIB al mes: mueve una moneda flotante un 1,2 % por punto, y comprar crea dinero que sube los precios. No es dinero para el presupuesto. Con una moneda fija más cara que el mercado no se puede: nadie vende dólares a ese precio.
  - *Limitar la salida de dinero:* sale la mitad, a cambio de un 4 % menos de inversión, 2 de popularidad y 4 de confianza. *Corralito:* sale el 15 %, a cambio de un 14 % menos de inversión, un 4 % menos de consumo, 12 de popularidad y 15 de confianza. Al levantarlos sale el dinero retenido y solo se recupera una parte de lo que costaron.
  - Quien comparte la moneda (el euro, los francos CFA, los países dolarizados) no decide sobre ella, pero puede dejar de compartirla. El dólar no se ata a ninguna.
- **La IA** usa las mismas reglas. Un buen Ministerio de Economía devalúa a tiempo; uno malo espera y se queda sin reservas. **Comprobado (tres mundos, de 2010 a 2020):** hay unas 80 devaluaciones, 30 monedas que se hunden y 5 corralitos; China revalúa, y Egipto, Argentina, Venezuela o Ucrania pierden buena parte del valor de su moneda. La popularidad, la deuda, el paro y la inflación medianos del mundo no cambian.
- **Crisis de divisas (f27-t3; `src/sim/crisis-divisas.ts`).** Empieza cuando a una moneda fija más cara que el mercado le quedan menos de 2 meses de importaciones en reservas, o se le acabarían en 4 meses. Es un suceso con plazo, como las catástrofes, y no se repite antes de 6 meses. Cada salida muestra lo que trae y el riesgo de que la moneda se hunda aun así, que sube cuanto más cara es:
  - *Subir los tipos*, entre 3 y 10 puntos: riesgo medio, a cambio de popularidad, confianza y actividad.
  - *Devaluar* hasta un poco por debajo del mercado: es lo más seguro (6 % de riesgo), con los costes de cualquier devaluación, aunque se haya devaluado hace poco.
  - *Limitar la salida de dinero*, y si ya está limitada, el *corralito*: menos riesgo cuanto más dura la medida.
  - *Pedir ayuda al FMI:* 3 meses de importaciones en reservas, que se deben, a cambio de reducir el déficit y de 4 de popularidad.
  - *Defender el cambio:* gasta un 35 % de las reservas y es lo que más falla.
  - Sin una decisión, al acabar el plazo la moneda se hunde, salvo que ya no esté cara. La IA elige con las mismas reglas: un buen Ministerio de Economía devalúa o acude al FMI; uno malo aguanta o cierra la salida de dinero.
- **Dejar el euro u otra moneda compartida (f27-t3, Economía › Moneda; `src/sim/salida-union.ts`).** Antes de decidirlo se ve la moneda nueva, lo que perdería el primer día, lo que cambiaría al año y a los tres años, los costes y los votos:
  - *Pactada:* la vota el Parlamento a los 2 meses y se prepara durante 12, con fuga de dinero cada mes (−2,2 de confianza y más prima de riesgo). Se puede retirar la ley o cancelar la salida (−4 de popularidad); la siguiente propuesta espera 24 meses. Un paro y una prima de riesgo altos le dan votos.
  - *Inmediata:* por decreto, ese mismo día. La moneda cae más, empieza un corralito, cuesta 9 de popularidad y 24 de confianza, y los antiguos socios compran menos durante años.
  - En las dos sube la inflación, una parte de la deuda sigue en la moneda antigua y pesa más, y se deja de tener acceso al fondo de la zona euro. A cambio, el Gobierno decide los tipos, puede devaluar y gestiona su parte de las reservas. Los demás miembros pierden confianza y pagan más prima, según lo que pesaba el que se va.
  - La IA solo la plantea en una crisis larga, con la prima de riesgo y el paro muy altos y un Gobierno impopular.
  - **Comprobado (2010, frente a seguir en el euro):** España pierde un 5 % del PIB al año de una salida pactada y un 2 % a los tres años; con la inmediata, un 10 y un 7 %, con unos 4,5 puntos más de paro al año y entre 5 y 6 más de inflación. Alemania pierde siempre. Grecia, que ya va camino del impago, empeora al principio y gana a partir del primer año (pactada) o del tercero (inmediata). En tres mundos de 2010 a 2020 hay unas 30 monedas hundidas por partida, y salir del euro es excepcional.
- **Audiovisual (f27-t4):** cada moneda está dibujada con su símbolo (la peseta, el dracma o el marco, si se vuelve a ellos). Gira y suena al devaluar, al revaluar, al hundirse y al estrenar otra. Economía › Moneda incluye dos gráficos mes a mes: el valor frente al dólar (enero de 2010 = 100) y las reservas, con la línea a partir de la que hay riesgo de crisis si la moneda es fija.
- **Partidas anteriores a la v0.28.0:** al cargarlas, cada moneda recibe sus reservas de 2010 y el valor que corresponde a los precios de ese momento; la economía no cambia.

**Decisiones del jugador (22/12/2026, plan de la Fase 28: bancos, bolsa y crisis):**
- **Banco a banco.** Cada país tiene de tres a cinco bancos con nombre propio, cada uno con su tamaño, su capital, sus créditos, sus hipotecas y su dinero en otros países. Los nombres son inventados: ningún banco de verdad aparece quebrando.
- **Las crisis tienen una causa.** Un banco se queda sin capital por lo que ha pasado: una burbuja que estalla, una recesión, un país que deja de pagar, una moneda que se hunde o demasiado riesgo con poca regulación. Las crisis bancaria y de la vivienda dejan de salir al azar.
- **Cinco salidas con plazo para cada banco en apuros:** inyectar dinero público, nacionalizarlo, venderlo a otro banco, que paguen sus accionistas y grandes depositantes, o dejarlo caer. Cada una muestra su coste en dinero, deuda, empleo, popularidad y riesgo de pánico en los demás bancos.
- **Regular el crédito.** El Gobierno fija cuánto capital guardan los bancos y qué parte de una vivienda se puede financiar. Ser estricto frena el crédito, la construcción y el crecimiento; ser permisivo los acelera, pero infla burbujas.
- **Banca pública.** Un banco del Estado puede dar crédito cuando los privados no lo dan. Sostiene la economía en una crisis, pero cuesta dinero y acumula pérdidas.
- **Bolsa.** Cada país tiene su índice. En una caída se pueden prohibir las apuestas a la baja, suspender la sesión o comprar acciones para sostenerla. El Estado puede invertir en la bolsa de cualquier país, con riesgo de perder dinero, y vender en ella los bancos nacionalizados.
- **Contagio.** Se ve qué parte del dinero de los bancos está en cada país. Cuando la crisis empieza fuera, se puede reducir esa exposición (con pérdidas y peor relación), garantizar los depósitos propios o prestar dinero al país en crisis.
- **La IA** usa las mismas reglas y también se equivoca.
- **Sin 3D en esta fase:** el contagio se ve animado sobre el mapa.

**Los bancos, el crédito y la vivienda en el motor (tarea f28-t1; parámetros en `src/sim/config/banca.json`):**
- **Cada banco** gana con los intereses y pierde con los impagos, que suben con el paro, los tipos y la caída del precio de la vivienda. Lo que gana o pierde cambia su capital y, con él, lo que se atreve a prestar.
- **Crédito y economía:** si los bancos prestan menos, se invierte y se compra menos, sube el paro y aumentan los impagos. La vivienda sube con el crédito; cuanto más por encima de su valor está, más probable es que la burbuja estalle.
- **Las normas:** el capital mínimo sube como mucho un punto al año, para que los bancos lo reúnan sin cortar el crédito de golpe. Bajar la parte de la vivienda que se puede financiar enfría los precios.

**La crisis de un banco (tarea f28-t2; parámetros en `src/sim/config/crisis-bancaria.json`):**
- **Empieza** cuando un banco se queda con menos de la mitad del capital que se le exige. Abre un suceso con plazo; sin una decisión, el banco cae.
- **Las cinco salidas**, con las mismas cinco cifras (dinero, deuda, empleos, popularidad y riesgo de pánico):
  - *Aportar dinero público:* el Estado cubre todas las pérdidas. Es lo que peor sienta de lo que cuesta dinero, y el banco arriesgará más en adelante.
  - *Nacionalizar:* cuesta lo mismo, pero el banco pasa al Estado, con sus beneficios y sus pérdidas.
  - *Vender a otro banco:* el Estado cubre alrededor de un tercio; se cierran oficinas y el comprador queda con menos capital. Hace falta un banco en condiciones de comprar.
  - *Que paguen accionistas y grandes depositantes:* no cuesta dinero público, pero el riesgo de pánico es alto.
  - *Dejar que caiga:* solo se pagan los ahorros garantizados. Se pierden crédito y empleos, arrastra a los bancos que le habían prestado y es lo que más pánico puede causar.
- **Pánico:** los clientes de los demás bancos retiran su dinero; todos pierden capital y prestan menos.
- **Contagio:** los bancos de otros países pierden una parte de lo que tenían en el país de la crisis (más si el banco cae). También cuando un país deja de pagar o se hunde su moneda.
- **Protegerse o ayudar (Economía › Bancos):** retirar la mitad del dinero de un país (con pérdidas, mayores si ya está en crisis; allí falta crédito, y se puede repetir a los tres meses); garantizar todos los ahorros (menos pánico, pero sube la prima de riesgo y se paga el doble si cae un banco); o prestar dinero a un país con sus bancos en crisis, que lo devuelve en cinco años con un 3 % de interés, salvo que deje de pagar.
- **Los demás gobiernos** eligen entre las mismas salidas. La crisis de un banco grande de otro país sigue abierta hasta su plazo: en ese tiempo se le puede prestar dinero o retirar el que se tenga allí.

**La bolsa y los bancos del Estado (tarea f28-t3; parámetros en `src/sim/config/bolsa.json`, `inversion.json` y `banca-publica.json`):**
- **El índice** de cada país empieza en 1.000 puntos en 2010 y sigue a su economía, a la confianza de las empresas, a los tipos de interés, a la prima de riesgo y a la solidez de los bancos. Se aparta de ese valor por la inercia y el azar: si está muy cara, puede desplomarse. Una caída grande arrastra a las demás bolsas. Los países sin bolsa no tienen índice, pero su Estado puede invertir en otros.
- **Un desplome** (una caída del 20 % en tres meses) abre un suceso con plazo. Los inversores siguen vendiendo cuatro meses más, y empresas y familias pierden confianza. Medidas, con lo que queda por caer y la probabilidad de que no sirvan:
  - *Comprar acciones:* es la que menos falla, pero cuesta dinero, que después se gana o se pierde con las acciones.
  - *Prohibir las apuestas a la baja:* seis meses; algunos inversores se marchan.
  - *Suspender la sesión:* un mes sin comprar ni vender; si no calma los ánimos, la caída es mayor.
  - *No intervenir:* la caída sigue entera.
- **Invertir dinero público (Economía › Bolsa):** el Estado compra y vende acciones de cualquier país (hasta un 30 % de la bolsa propia y un 10 % de cada una de las demás). Comprar sube el precio y vender lo baja. Da un 2,5 % al año, pero el valor cambia con el índice y con la moneda del otro país. Invertir fuera resta popularidad, y vender con pérdidas también.
- **Vender un banco nacionalizado:** el precio depende de su capital, de lo que gana y de cómo esté la bolsa. Vender deprisa suele salir mal; con el banco saneado se puede recuperar lo que costó.
- **Banca pública (Economía › Bancos):** el Gobierno decide qué parte del crédito del país da el Estado (hasta un 20 %). Si los bancos privados no prestan, es crédito de más; si prestan con normalidad, sobre todo les quita clientes. El Estado pone el capital y cubre las pérdidas, mayores que las de un banco privado porque presta a quien los demás rechazan.
- **En el mapa y en la pantalla (tarea f28-t4):** cuando una crisis se contagia, salen líneas desde el país en crisis hacia los que pierden dinero, más gruesas cuanto más pierden, con la cifra de cada uno; se ven unos veinte días o al pedirlo en la ventana de la crisis. Cada banco tiene su emblema (un símbolo relacionado con su nombre, sin repetir color ni forma en el país), que se agrieta durante una crisis. Sin 3D en esta fase.
- **Los demás gobiernos** usan las mismas herramientas: abren una banca pública cuando falta crédito, invierten lo que les sobra y venden acciones o bancos si les urge el dinero.

**Bancos que también ayudan (decisión del jugador, 22/12/2026, ajustes de la v0.29.1):** un banco sano tiene que dar algo que decidir, no solo problemas cuando va mal. Tres mecánicas nuevas en Economía › Bancos, todas con su coste y también para la IA:
- **Acuerdos de crédito:** el Gobierno acuerda con los bancos préstamos baratos para un sector (industria, campo, vivienda y obras, comercio y pequeñas empresas…). El sector gana maquinaria y empleo. El Estado paga parte de los intereses y avala una parte: lo que no se devuelva de ella lo paga el Estado.
  - *En el motor (f28-a1; `src/sim/config/credito-dirigido.json`):* dura dos años, con un máximo de dos sectores a la vez. Sin aval, los bancos prestan un 30 % de lo que se les pide; con más aval prestan más, pero a quien tiene más riesgo. Los bancos sin capital no participan. Con un buen Ministerio de Economía, más dinero acaba en proyectos que funcionan. Si hay mucho paro, los demás sectores no lo notan; si hay poco, pierden dinero y trabajadores. En una crisis, los avales cuestan mucho más. La IA lo usa cuando hay paro o crece poco.
- **Socio de los bancos:** el Estado compra una parte de un banco sano y cobra sus beneficios. Con una parte grande decide si el banco presta más o guarda más capital. Si el banco se hunde, se pierde lo invertido.
  - *En el motor (f28-a2; `src/sim/config/socio-bancos.json`):* se compra hasta el 49 % de un banco sólido; su precio depende de lo que gana y de cómo está la bolsa, y al comprar se paga más de lo que vale. Con un 30 % o más, o si el banco es del Estado, se le puede pedir que preste más (más crédito y empleo, pero menos capital y más impagos) o que guarde capital (lo contrario); no se cambia hasta pasados seis meses. En la crisis de ese banco, solo el rescate con dinero público conserva la parte. La IA compra si le sobra dinero y vende si le urge.
- **Centro financiero:** con bancos sólidos, cuentas creíbles e impuestos moderados, el país atrae dinero y empleo de la banca extranjera. A cambio, sus bancos tienen más dinero fuera, así que las crisis de otros países golpean más, y el dinero se marcha deprisa si se pierde la confianza.
  - *En el motor (f28-a3; `src/sim/config/centro-financiero.json`):* lo atractivo que es un país va de 0 a 100 y depende de sus bancos, su prima de riesgo, su estabilidad, su impuesto de sociedades, las condiciones que ofrece y los países que compiten. El Gobierno elige entre no ofrecer nada, ventajas o muchas ventajas; perdonan impuestos (también a los bancos del país) y restan popularidad. Con más de 55 puntos llegan bancos durante años; si se pierde la confianza o hay una crisis fuera, se van en meses, con sus empleos. Encarecen la vivienda. Los grandes centros de 2010 ya lo son al empezar. La IA compite, y los malos gobiernos lo intentan aunque no vaya a funcionar.

**Acciones del jugador:** fijar tipos (sin banco central independiente), devaluar o revaluar, controles de capital, rescatar bancos, planes de estímulo, cambiar el régimen de moneda, solicitar ayuda al FMI.

### 6.2 Presupuesto y deuda

**Ingresos:** impuestos (6.3), cotizaciones sociales, beneficios de empresas públicas, venta de recursos, aranceles, privatizaciones, ayudas recibidas.
**Gastos:** presupuesto de cada ministerio (6.4), pensiones, prestaciones, intereses de la deuda, subvenciones, transferencias a regiones, ayuda exterior.

- Presupuesto anual por ministerio, con partidas internas (personal, inversión, mantenimiento, programas).
- **Déficit/superávit → deuda.** Emisión de bonos con un interés que depende de la prima de riesgo (rating, deuda/PIB, déficit, estabilidad política, inflación).
- **Rating crediticio** (AAA → D), revisado periódicamente.
- **Impago:** posible, con consecuencias graves (acceso cerrado a los mercados, inflación, crisis bancaria, caída de popularidad).
- El presupuesto se aprueba en el parlamento si el régimen lo exige. Si no se aprueba, se **prorroga** el anterior.

**Pantalla:** tabla de ingresos y gastos con deslizadores por partida, previsión a 12 meses y comparación con el año anterior.

**Decisiones del jugador (17/11/2026, plan de la Fase 17):**
- **Cada ministerio por dentro:** los ingresos, por tipo (impuestos sobre la renta de las personas y de las sociedades, IVA y consumos, cotizaciones sociales, aranceles y otros: recursos naturales, empresas públicas y ayudas recibidas). Los gastos, por ministerio (los 20 del juego), cada uno con sus partidas internas: personal, inversión, mantenimiento (compras de bienes y servicios) y programas (transferencias y subvenciones). Aparte van las pensiones, las prestaciones por desempleo y los intereses de la deuda.
- **Datos:** Banco Mundial (composición real de los ingresos y del gasto por tipo, con sanidad, educación y defensa reales) y FMI (totales de ingresos, gasto, saldo y deuda de 2010). Lo que no tiene dato real (el reparto del resto de ministerios y sus partidas internas) se estima por nivel de renta y se marca.
- **Responde a la economía** hasta que el jugador pueda decidir (Pantalla de Presupuesto, Fase 19), con estabilizadores automáticos:
  - la recaudación sigue al PIB nominal y cae en una recesión;
  - las prestaciones por desempleo suben con el paro;
  - las pensiones suben con la inflación;
  - los intereses dependen de la deuda;
  - los recortes del ajuste forzoso (f15-a1) salen del presupuesto (hasta la v0.18.0; desde la Fase 18, los recortes llegan con la crisis de deuda).

  Nada se arregla solo: un déficit que no se corrige acumula deuda e intereses.
- **Déficit → deuda:** el saldo de cada mes pasa por la tesorería. Si baja de un mes de gastos, el Estado emite deuda automáticamente, al tipo medio que pagaba en 2010. La deuda empieza en su dato real de 2010 y sus intereses entran en el gasto (bola de nieve). En la Fase 18, el precio lo ponen los mercados (prima de riesgo y rating).
- **Dónde se ve:** en la pestaña Economía de la ficha de cada país y en Gobierno › Presupuesto (solo lectura hasta la Fase 19), con un gráfico de ingresos y gastos.

**Modelo del presupuesto de 2010 (tarea f17-t2; parámetros en `src/sim/config/presupuesto.json`):**
- **Totales:** los ingresos y el gasto de todas las administraciones del FMI (% del PIB de 2010). El saldo resultante es el déficit real; en unos pocos países no cuadra en la propia fuente.
- **Ingresos:** las partes del Banco Mundial (gobierno central) se reparten sobre el total. La renta se divide entre personas y sociedades según el nivel de renta (estimado: 70 % personas en los países ricos, 35 % en los pobres).
- **Fuera de los ministerios:**
  - pensiones: población de 65 años o más × un factor según el nivel de renta (estimado; España sale en el 10 % del PIB, como en la realidad);
  - desempleo: paro × un factor según el nivel de renta (estimado; España, el 3 %);
  - intereses: la deuda real de 2010 por su tipo implícito (lo que se pagó entre la deuda; entre el 0,5 % y el 15 %).
- **Ministerios:**
  - sanidad (gasto sanitario público), educación y defensa, con sus datos reales;
  - el resto, repartido entre los otros 17 con pesos estimados a partir de la clasificación por funciones COFOG (por ejemplo, Trabajo, con las demás prestaciones sociales, el 22 %; Transportes, el 12 %).
- **Partidas de cada ministerio:**
  - personal y mantenimiento suman el consumo público de todas las administraciones (ONU), repartido como los sueldos y las compras del gobierno central;
  - la inversión pública del gobierno central se corrige por lo descentralizado que esté el país;
  - los programas son el resto.
  - Cada ministerio parte de un perfil estimado (Educación, sobre todo personal; Transportes, sobre todo inversión). Se ajusta para que, entre todos, cada partida sume lo del país y cada ministerio, lo suyo.
- **Deuda:** la real de 2010 (FMI). La tesorería inicial sigue siendo un mes de ingresos.

**Evolución mes a mes (tarea f17-t3; responde a la economía, sin decisiones hasta la Fase 19):**
- **Ingresos:** cada uno es su tipo efectivo de 2010 por su base de ahora.
  - Renta de las personas: el PIB nominal, que cae la mitad de lo que cae la brecha de producción.
  - Renta de las sociedades (beneficios): cae el doble.
  - IVA y consumos: el consumo.
  - Cotizaciones: el empleo.
  - Aranceles: las importaciones.
  - El resto: el PIB nominal.
- **Gastos:**
  - Ministerios: hasta la v0.19.0 crecían con el PIB potencial nominal. Desde la Fase 19, quedan fijos en dinero hasta que se decide otro presupuesto (ver «El presupuesto en dinero», más abajo).
  - Pensiones: suben con los precios y con el envejecimiento (desde la Fase 35, con las personas de 65 años o más de cada país: 6.14 bis).
  - Desempleo: sigue al paro.
  - Intereses: la deuda por su tipo.
- **Déficit → deuda:** el saldo de cada mes pasa por la tesorería. Si baja de un mes de gastos, el Estado emite deuda hasta tenerlo; si pasa de tres, paga deuda hasta quedarse con dos.
- **Sin intervención, en 10 años:**
  - Grecia: del 148 % de deuda al 287 % en cinco años y al 367 % en diez (con su bola de nieve de intereses; en la Fase 18 llegará la crisis de deuda);
  - España: del 60 % al 189 %;
  - Japón: del 179 % al 245 % (real en 2019: 236 %);
  - Italia: del 119 % al 132 % (real: 134 %);
  - Alemania: del 81 % al 96 %; China, del 33 % al 13 %.
  - Noruega y Arabia Saudí pagan su deuda y ahorran.
  - Nada se arregla solo: los déficits que no se corrigen acumulan deuda e intereses.

**En pantalla (tarea f17-t4):**
- En la pestaña Economía de la ficha de cada país, debajo de la economía, va el bloque «Presupuesto del Estado»:
  - ingresos, gastos, déficit o superávit, deuda, intereses y tesorería (en % del PIB y en dinero al pasar el ratón);
  - de dónde salen los ingresos y en qué se gasta, en barras con iconos;
  - y el gráfico de ingresos y gastos desde 2010.
- En Gobierno › Presupuesto (el país del jugador, solo para ver hasta la Fase 19), lo mismo más el gráfico de la deuda y los 20 ministerios, cada uno desplegable con sus cuatro partidas; un asterisco marca lo estimado.
- Iconos nuevos: renta, IVA, personal, mantenimiento, programas y pensiones.
- La tesorería de la barra superior ya se mueve con el presupuesto.

**Decisiones del jugador (17/11/2026, plan de la Fase 18: deuda, prima de riesgo y rating):**
- **Rating y prima de 2010:** con una fórmula pública que tiene en cuenta la deuda, el déficit, la renta por habitante, la inflación, el crecimiento y la estabilidad política. Se calibra con los tipos reales del bono a 10 años de 2010 de la OCDE (40 países: Grecia 9,1 %, Letonia 10,3 %, Irlanda 5,7 %, Portugal 5,4 %, España 4,25 %, Alemania 2,7 %, Japón 1,1 %…). Esos 40 empiezan con su tipo real; los demás, estimados y marcados.
- **La prima encarece la deuda poco a poco:** cada país tiene una vida media de su deuda (unos 6-7 años). Cada mes vence una parte y se renueva al tipo de ahora, igual que la deuda nueva por el déficit.
- **Crisis de deuda (mercados cerrados): el país elige** entre dos opciones:
  - rescate del FMI: préstamo barato a cambio de un programa de ajuste de 3 años (recortes y subidas de impuestos, con recesión);
  - impago: se borra cerca de la mitad de la deuda, pero los mercados cierran 3-5 años (solo se gasta lo que se recauda), con rating D, recesión y caída de la confianza.

  Los países de la IA eligen según su situación.
- **Consecuencias de una prima alta:**
  - el crédito se encarece para bancos, empresas y familias: se invierte menos y cae la confianza de las empresas (sustituye al cierre del crédito del ajuste forzoso f15-a1);
  - contagio: cuando un país entra en crisis, sube la prima de los que se le parecen (misma región o moneda y deuda alta).
  - La huida de capitales queda para la moneda (Fase 27).
- **Sustituye al ajuste forzoso provisional** de la v0.16.1: los recortes ya no son automáticos. Llegan con el rescate del FMI, y el jugador los decidirá con la Pantalla de Presupuesto (Fase 19).

**La fórmula (tarea f18-t1; parámetros en `src/sim/config/deuda.json`):**
- **Tipo de mercado** = tipo base (2,5 %) + la mitad de lo que la inflación esperada pase del 2 % + 0,4 por cada punto que el tipo oficial haya subido desde 2010 (Fase 26) + la prima de riesgo.
- **Prima de riesgo** = e elevado al riesgo. El riesgo:
  - baja con la renta por habitante (por debajo de 12 000 $ pesa mucho menos), la estabilidad política (WGI del Banco Mundial) y el crecimiento;
  - sube con la inflación, la deuda por encima del 60 % del PIB, el déficit, el déficit exterior y lo que se lleven los intereses de los ingresos por encima del 15 %;
  - sin moneda propia (los 16 del euro de 2010 y las monedas atadas a él; provisional hasta la Fase 27), la deuda, el déficit y el déficit exterior pesan mucho más.
- **Calibración:** por mínimos cuadrados con los 40 tipos reales de la OCDE de 2010, con la deuda, el déficit y el déficit exterior obligados a sumar riesgo. Error medio: 0,8 puntos (Grecia 9,2 % frente al 9,1 % real; España 4,1 % frente al 4,25 %; EE. UU. 3,3 % frente al 3,2 %).
- **Rating:** según la prima, de AAA (hasta 0,8 puntos) a CC (hasta 22). Por encima, C (los mercados no prestan); D, el impago.
- **En 2010:**
  - los 40 países de la OCDE, con su tipo real: Alemania AAA, EE. UU. AA+, España A+, Portugal BBB+, Irlanda BBB, Grecia BB+;
  - los demás, con la fórmula: China BBB+, India BB−, Rusia BBB, Sudáfrica BBB+, Pakistán B.
  - **Límite:** no hay una fuente abierta del historial de impagos, así que Argentina (A−) o Zimbabue (BBB) salen mejor de lo que estaban.

**El mercado cada mes (tarea f18-t2):**
- **Prima:** se acerca un 30 % al mes a la que pide la fórmula, más el contagio. Los 40 países de la OCDE empiezan con su tipo real; su diferencia con la fórmula se apaga a la mitad cada 2 años.
- **Renovación de la deuda:** cada mes vence la deuda de 1 / (12 × 6,5 años) y se renueva al tipo de mercado, igual que la deuda nueva por el déficit. El tipo medio que paga el país se acerca así poco a poco al de mercado.
- **Rating:** se revisa cada trimestre y se mueve como mucho dos escalones. Con la prima por encima de 15 puntos, los mercados dejan de prestar (crisis de deuda, tarea f18-t3).
- **Crédito más caro:** por cada punto que la prima pasa de la de 2010, la inversión baja un 5 % (como mucho, hasta el 40 % de la que sería) y la confianza de las empresas y de los consumidores, 3 y 1,5 puntos. Lo que pesa depende de la dificultad. Sustituye al cierre del crédito y a la caída de la confianza del ajuste forzoso; sus recortes del gasto desaparecen con la crisis de deuda (f18-t3).
- **Contagio:** un país con la prima por encima de 8 puntos presiona a los que se le parecen: 0,6 si ninguno tiene moneda propia (el euro) y 0,3 si están en la misma región. Les sube el riesgo según lo vulnerables que sean (deuda por encima del 90 % del PIB y déficit por encima del 3 %).
- **Sin intervención:** Grecia entra en crisis de deuda en 2012 (prima de casi 50 puntos, rating C) y Portugal e Irlanda la siguen, con el contagio, en 2013. España baja a B+; Alemania, EE. UU., Japón y China siguen fuertes. (Antes de la crisis de deuda de la tarea f18-t3; con ella, ver abajo.)

**La crisis de deuda (tarea f18-t3; parámetros en `src/sim/config/deuda.json`):**
- **Mercados cerrados:** con la prima por encima de 15 puntos, nadie presta al país y hay que elegir una salida.
  - **El jugador** elige en una ventana: la partida se para siempre, aunque la pausa automática esté desactivada, y suena la alerta «Crisis de deuda». Si cierra sin elegir, se le vuelve a preguntar el mes siguiente; mientras, los mercados siguen cerrados.
  - **La IA** deja de pagar si su deuda es impagable (más del 150 % del PIB y los intereses se llevan más del 25 % de los ingresos); si no, pide el rescate.
- **Rescate del FMI:**
  - durante 3 años, la deuda que vence y la nueva se pagan al 3,5 % en lugar del tipo de mercado;
  - a cambio, un ajuste que cada mes cierra el 4 % de lo que el déficit pase del 3 % del PIB (al menos 4 puntos al año; menos en las dificultades fáciles): dos tercios en recortes de los ministerios y un tercio en subidas de impuestos;
  - los recortes quitan su gasto a la demanda: el personal y el mantenimiento, al consumo público; la inversión, a la inversión; los programas, en parte, al consumo de los hogares. Los impuestos también restan consumo. Hay recesión.
  - Si al acabar los mercados siguen cerrados, se vuelve a elegir: otro rescate o el impago (como Grecia en 2012).
  - Hace de cortafuegos: un país rescatado no contagia.
- **Impago:**
  - se borra la mitad de la deuda y, durante 4 años, no se pagan intereses (moratoria). Al acabar, la deuda que queda vuelve a pagar su tipo de antes;
  - el rating cae a D, los mercados se cierran y la confianza se hunde de golpe (30 puntos la de las empresas y 20 la de los consumidores);
  - el crédito de la economía, como con una prima de 12 puntos;
  - solo se puede gastar lo que se recauda: cada mes se recorta una cuarta parte del déficit que quede, en los ministerios y en las pensiones. Mientras, lo que falta se debe a proveedores y cuenta como deuda;
  - al volver a los mercados, la prima lleva un recargo de 4 puntos que se apaga a la mitad cada 3 años;
  - contagia a los que se le parecen, como una prima de al menos 12 puntos.
- **Si se hace mal, empeora:** con una deuda impagable, el rescate no basta. Grecia con el FMI acaba en 2015 con casi el triple de deuda y más paro que con el impago, y los mercados siguen cerrados.
- **Sin intervención (2010–2018), en la v0.19.0** (los resultados de ahora, con los presupuestos de la IA, más abajo)**:** Grecia deja de pagar en agosto de 2011, con una caída del PIB del 26 % y un paro del 27 % en 2013 (real: −23 % y 27,5 %), y vuelve a los mercados en 2015. Con el contagio, Irlanda deja de pagar en 2012 y Portugal en 2013, y España pide el rescate en 2014. Lo real fue más suave, porque esos países recortaron por su cuenta (los recortes de la IA llegan en fases posteriores).
- **Límite:** Irlanda empieza con el déficit de 2010 (32 % del PIB), que incluye el rescate de sus bancos, de una sola vez. El modelo lo trata como un gasto que se repite, así que su crisis es peor de lo que fue.

**En pantalla (tarea f18-t4):**
- En la ficha de cada país (pestaña Economía) y en Gobierno › Presupuesto:
  - el rating de la deuda con un distintivo del color de su escalón: verde de AAA a AA−, verde azulado la A, amarillo la BBB, naranja de BB a B (especulativo), rojo de CCC a C y rojo oscuro la D (impago). Cuando cambia, salta con una flecha hacia arriba o hacia abajo;
  - la prima de riesgo, con el tipo del bono a 10 años;
  - si la hay, la crisis de deuda: rescate del FMI o impago, con los meses que quedan.
- En Gobierno › Presupuesto, además, el gráfico de la prima desde 2010 con la línea discontinua del cierre de los mercados (15 puntos).
- Alertas del país del jugador, cada una con su icono y su sonido:
  - «Bajan el rating» y «Suben el rating»: con la nota nueva y la prima; no paran la partida;
  - «Crisis de deuda»: para la partida y abre la ventana de la decisión.
- Iconos nuevos: rating y prima. En la galería, la escala de notas y un distintivo de ejemplo que sube y baja con su sonido.


**Decisiones del jugador (23/12/2026, tras probar la v0.31.1: la deuda tiene que tener consecuencias; Fases 31 y 32):**
- **Una deuda alta es un castigo gradual, sin sustos:** cuanto más se debe, más intereses, menos crecimiento y menos popularidad, poco a poco y siempre a la vista. También con moneda propia.
- **La quiebra va por fases, y el Gobierno puede caer:** primero no se paga a los proveedores, luego los sueldos y las pensiones, después llegan las huelgas y los disturbios. En cada fase hay decisiones para salvar al país; si no se logra, cae el Gobierno y acaba la partida. Esto último se puede desactivar al crearla.
- **También se puede ganar con ella (Fase 32):** endeudarse para invertir, elegir a quién se debe, comprar deuda de otros países y vender bonos a la población.

**Lo que pesa la deuda (tarea f31-t1; parámetros en `src/sim/config/deuda.json`, «peso»):**
- **El problema:** hasta la v0.31.1, Estados Unidos podía gastar un 50 % más durante diez años, pasar su deuda del 96 % al 231 % del PIB y seguir con un rating AA, más producción y la misma popularidad que sin gastar.
- **La medida son los años de ingresos del Estado que se deben**, y en pantalla el % de lo que ingresa en un año. Cuenta el cambio frente a 2010, porque los datos de entonces ya llevan la deuda de entonces: ese año nadie nota nada. Por debajo de un año de ingresos, la deuda no pesa.
- **Por cada año de ingresos que se deba de más** (en realista; en normal, tres cuartas partes; en fácil, la mitad):
  - el crecimiento baja 0,35 puntos cada año, hasta 3;
  - la popularidad baja 3 puntos, hasta 20. Cada mes se nota un 8 % de lo que falta;
  - la prima sube alrededor de un 20 % con moneda propia (igual en todas las dificultades). Sin moneda propia, la prima ya castiga la deuda por su cuenta.
- **Deber menos que en 2010 se gana, a la mitad:** hasta 0,3 puntos de crecimiento al año y 4 de popularidad.
- **Vale para todos los países**, también para los de la IA, y las previsiones del presupuesto ya lo cuentan.
- **En pantalla:** en Deuda y Tesoro, «Lo que pesa la deuda»: lo que se debe en 2010, ahora y dentro de un año si no se decide nada; la parte de los ingresos que se va en intereses, y lo que hace a la prima, al crecimiento y a la popularidad. En el informe del mes, «Por el peso de la deuda» es una de las causas del cambio de popularidad.
- **Comprobado (de 2010 a 2020, en normal):** Estados Unidos con un 50 % más de gasto acaba con una deuda del 264 % del PIB, la mitad de sus ingresos en intereses, un rating BB+ y menos producción que sin gastar más (108 frente a 110). Los primeros años sí se crece más: es la tentación.

**La quiebra por fases (tarea f31-t2; parámetros en `src/sim/config/quiebra.json`):**
- **Cuándo empieza:** cuando un país ha dejado de pagar su deuda (o tiene los mercados cerrados y aún no ha elegido qué hacer) y no recauda lo que gasta. Con un rescate del FMI no hay quiebra: presta el FMI.
- **Los atrasos:** lo que falta cada mes se queda sin pagar y se acumula. Se cuentan en meses de gasto del Estado y son parte de la deuda. Con las cuentas cuadradas se van pagando (0,12 meses de gasto cada mes, o el superávit si es más).
- **Las fases:**

  | Fase | Empieza | Cada mes, mientras no cuadren las cuentas |
  | --- | --- | --- |
  | 1. Proveedores sin cobrar | Con el primer mes sin pagar | −0,3 de popularidad, algo menos de producción y de servicios |
  | 2. Sueldos y pensiones sin pagar | Con 1 mes de gasto sin pagar | −0,8 de popularidad, −0,1 % de producción |
  | 3. Huelgas y disturbios | Con 2,5 meses | −1,6 de popularidad, −0,25 % de producción |
  | 4. Caída del Gobierno | Con 6 meses, o tras 15 meses en la fase 3 (más, si cada mes falta menos dinero) | Acaba la partida, o llega otro Gobierno |

  Cada fase empieza con su suceso y su golpe (popularidad, confianza y producción), y se puede volver a la anterior si se paga.
- **Las medidas**, cada una con su precio y con un plazo para repetirla:
  - recorte de urgencia: un 10 % menos en todos los ministerios;
  - subida de todos los impuestos por decreto: un 7 %;
  - vender patrimonio público: hasta el 3 % del PIB, a cambio de peores transportes y energía;
  - quita a los proveedores: se deja de deber la mitad;
  - crear dinero, si el banco central es del país y obedece al Gobierno;
  - rebaja de sueldos públicos y pensiones: un 18 %;
  - rescate del FMI: termina la quiebra a cambio de tres años de ajuste, y se vuelven a pagar intereses;
  - pacto nacional (solo en la fase 3): recortes, impuestos y tregua, y suma popularidad. Con poca popularidad, es fácil que se rompa;
  - desplegar a la policía (solo en la fase 3): cuatro meses de tregua, con riesgo de avivar las protestas.
- **Antes de elegir** se ve lo que consigue cada medida y cuánto aguantaría el Gobierno con ella, al ritmo actual.
- **Dónde se decide (tarea f31-t3):** en la ventana de cada fase (tres o cuatro medidas) y, cuando se quiera, en Economía y Hacienda › Deuda y Tesoro, con todas. El Ministerio de Economía señala la que más tiempo da por la popularidad que cuesta. En el despacho queda a la vista cuánto falta para que caiga el Gobierno, y los asesores avisan antes (si la prima se acerca a los 15 puntos) y durante la quiebra.
- **El fin de la partida (tarea f31-t3):** una pantalla cuenta cuánto ha durado el Gobierno, cómo se llegó hasta ahí y cómo queda el país frente a 2010. Desde ella se carga otra partida, se vuelve al menú o se mira el país, que ya no avanza. Al crear la partida se puede quitar: entonces llega otro Gobierno.
- **El jugador decide qué recorta.** Hasta la v0.31.1, en un impago el gasto bajaba solo. Ahora eso solo lo hace la IA.
- **Si cae el Gobierno y la partida sigue** (o es un país de la IA), el nuevo recorta un 12 %, deja de deber la mitad de los atrasos, empieza con una popularidad de al menos 40 y no puede caer en dos años.
- **Dejar de pagar y pedir el rescate bajan la popularidad** (8 y 4 puntos). Al salir de la quiebra vuelve, en dos años, el 60 % de la que se perdió mes a mes.
- **El crédito vuelve poco a poco tras un impago:** al principio casi nadie presta (como con una prima de 12 puntos) y al final de los cuatro años, casi como antes (3 puntos). Sustituye a la prima sin límite de la Fase 18, que hacía inútil cualquier medida.
- **Comprobado:** si no se hace nada, el Gobierno de España cae a los 22 meses, más o menos. Con buenas medidas a tiempo, Italia y Portugal salen en unos tres años; España, con el déficit de 2010, necesita además el rescate. En el mundo (dos partidas de nueve años) hay unos diez impagos, seis o siete llegan a la segunda fase y como mucho cae un Gobierno.

**Préstamos para invertir (tarea f32-t1; parámetros en `src/sim/config/proyectos.json`):**
- **Qué son:** un préstamo a diez años para algo concreto, de entre el 1 % y el 10 % de lo que ingresa el Estado en un año. Como mucho, un 20 % en marcha a la vez y uno por destino.
- **Siete destinos:**

  | Destino | Obras | Se nota del todo en | Cómo es |
  | --- | --- | --- | --- |
  | Carreteras, trenes y puertos | 30 meses | 3 años | Seguro si el ministerio funciona |
  | Centrales y redes eléctricas | 36 meses | 2 años | Obras largas, efectos rápidos |
  | Fábricas y polígonos | 18 meses | 2 años | El más rápido y el más arriesgado |
  | Laboratorios y tecnología | 36 meses | 7 años | Lo que más da, y lo que más tarda |
  | Escuelas y universidades | 24 meses | 8 años | Casi siempre sale bien; caro de conservar |
  | Vivienda pública | 24 meses | 2 años | Da popularidad y poco crecimiento |
  | Sueldos y ayudas | 12 meses | — | Popularidad mientras dura; no deja nada, y el interés es mayor |

- **El dinero llega mientras duran las obras** y se gasta en ellas: la deuda sube y hay más trabajo. Si los mercados dejan de prestar, las obras se paran y, al año, se abandonan.
- **Al terminar se ve cómo han salido**, como una ley: depende del servicio de su ministerio, de quien lo lleva, de la suerte y de lo que se ha pedido (cuanto más, más difícil).
  - Bien: la economía crece, el Estado recauda más y el préstamo se paga solo en unos 13 a 20 años.
  - Regular: da la mitad y cuesta un 10 % más.
  - Mal: no da casi nada, cuesta un 35 % más y se pierden 3 puntos de popularidad.
- **Repetir lo mismo da cada vez menos**, y lo que se hace hay que conservarlo: su coste se suma al presupuesto de su ministerio.
- **Antes de pedirlo** se comparan todos los destinos con el mismo dinero, con sus probabilidades y lo que da cada resultado. Después, cada préstamo dice lo que ha dado y lo que ha costado hasta hoy.
- **La IA también los pide:** uno cada ocho años, más o menos, si le prestan barato; los gobiernos derrochadores, a menudo para sueldos y ayudas.
- **Comprobado (seis años, con los préstamos de la IA y sin ellos):** la deuda y el crecimiento del mundo casi no cambian.
- **En pantalla:** Economía y Hacienda › Deuda y Tesoro se divide en partes: «Situación» y «Préstamos para invertir».

**A quién se debe (tarea f32-t2; parámetros en `src/sim/config/tenedores.json`):**
- **Cinco acreedores.** Cada país empieza con su reparto (según su nivel de renta; Estados Unidos, Japón, Italia y otros, con el suyo). Cada mes vence una parte de la deuda de todos y la nueva va a quien se prefiere.

  | Acreedor | A favor | En contra |
  | --- | --- | --- |
  | Bancos del país | La prima sube menos en una crisis | Prestan menos a las empresas |
  | Fondos de inversión | Baratos con una prima baja | En una crisis se van los primeros: la prima sube más |
  | Otros países | 0,4 puntos menos de interés | Con más del 4 % de la deuda, pueden presionar |
  | Familias | Los bonos bien vendidos dan popularidad | En un impago se pierde más popularidad |
  | Organismos internacionales | Prestan en un rescate, a bajo interés | Con condiciones |

- **Los países que prestan** son los que tienen más reservas de divisas y más ahorro (China, Japón, Alemania, Arabia Saudí…). Prestan más a los de su región y a los de su moneda.
- **A quién se ofrece la deuda nueva:** reparto equilibrado, bancos, fondos u otros países. Se cambia cuando se quiera y se nota poco a poco.
- **Bonos para la población:** una campaña de tres meses, como mucho una al año, con interés bajo, de mercado o alto. Las familias compran más con un Gobierno popular. Si se vende todo, se ganan 1,5 puntos de popularidad; si se vende poco, se pierden 2.
- **Vender deuda a un país:** cada seis meses, a diez años y 0,6 puntos más barato que el mercado. Ese país gana influencia.
- **Las presiones:** un país acreedor pide abrir el mercado, comprar parte de una empresa pública, apoyo político o una compensación. Como mucho, una cada año y medio.
  - Aceptar: se paga lo que pide y no vuelve a pedir nada en cuatro años.
  - Negociar: la mitad, con un 25 % de riesgo de que no acepte y venda parte de la deuda.
  - Rechazar: da popularidad, pero vende casi toda la deuda (sube la prima) y no presta en cinco años.
  - No responder: vende una tercera parte.
- **La IA hace lo mismo** con las mismas reglas: responde a las presiones y, algunos eneros, cambia a quién ofrece su deuda, lanza bonos o la vende a otro país.
- **Sin decidir nada, el reparto y el interés no cambian.** Comprobado: el mundo acaba igual con este sistema y sin él.
- **En pantalla:** Deuda y Tesoro › «A quién se debe». Ahí están también negociar con los acreedores y pedir ayuda.

**Comprar deuda de otros países (tarea f32-t3; parámetros `ajena` y `pedir` de `src/sim/config/tenedores.json`):**

- **Comprar:** con la tesorería (hasta un 80 %) se compra deuda de cualquier país que no esté en un impago o un rescate, a los fondos que la tienen y al precio de hoy. Cobra sus intereses cada mes y, según vence, el dinero vuelve.
- **Qué se gana y qué se arriesga:** el interés, menos lo que se espera que pierda su moneda (la diferencia de inflación) y el riesgo de impago (sale de su prima de riesgo; se cuenta con recuperar la mitad). La pantalla enseña esa cuenta y lo que cuesta la deuda propia: endeudarse barato para comprar deuda cara puede salir bien o mal.
- **Vender:** la mitad o toda, al precio de hoy. Baja o sube según la prima y el tipo de interés de ese país. Vender sube su prima; comprar la baja un poco. Ganar o perder dinero cambia algo la popularidad.
- **Si el país no paga:** la quita se pierde en el acto, con aviso y coste en popularidad.
- **Presionar:** con el 4 % de su deuda (cuenta también la de los bancos y ahorradores nacionales) se le puede pedir que abra su mercado (la economía propia crece), apoyo político (popularidad) o una compensación (dinero). La probabilidad de que acepte se ve antes: crece con la parte de su deuda y con su prima. Un rechazo cuesta un punto de popularidad. Una petición por país y año.
- **La IA** hace lo mismo: en enero, los países a los que les sobra dinero compran, y venden la de quien está en apuros. Quien presiona y lo consigue, gana lo mismo que ganaría el jugador.
- **En pantalla:** Deuda y Tesoro › «Deuda de otros países».
- **Audiovisual (tarea f32-t4):** la sala donde se reúnen acreedor y deudor, con sus banderas (tres momentos: la petición, el acuerdo y la ruptura); el gráfico de los acreedores pasa de lo que había a lo de ahora; y cinco sonidos: el préstamo, los bonos, la presión, la obra inaugurada y la deuda perdida.

**Decisiones del jugador (18/11/2026, tras probar la v0.18.0: presupuesto en dinero y Hacienda jugable):**
- **El presupuesto se ve en dinero**, no en % del PIB:
  - cada ingreso, como parte de lo recaudado;
  - cada gasto, como parte de lo gastado;
  - el % del PIB queda en la ayuda, para comparar países;
  - hasta la moneda de la Fase 27, todo va en dólares.
- **El gasto de los ministerios queda fijo en dinero hasta que se decida otro** (el jugador o la IA). No crece solo con la economía, y con la inflación un gasto congelado compra menos.
  - Las pensiones suben con los precios, por ley. Las prestaciones por desempleo siguen a los parados y los intereses, a la deuda.
  - Los ingresos siguen saliendo de los impuestos sobre sus bases (rentas, consumo, salarios e importaciones), que se mueven con la economía.
  - Sustituye al crecimiento con el PIB potencial de la tarea f17-t3. Se hará en la Fase 19, junto con la Pantalla de Presupuesto editable.
- **Deuda jugable (Fase 20):** emitir a mano, amortizar y recomprar, negociar con los acreedores y pedir ayuda antes de la crisis.
- **Nuevo orden de la hoja de ruta:** desde la Fase 19, cada fase trae decisiones del jugador (regla 21; sección 9).

**El presupuesto en dinero (tarea f19-t1; parámetros en `src/sim/config/presupuesto.json`, «hacienda»):**
- **Gasto fijo:** el gasto de cada ministerio y partida queda en dinero hasta que se aprueba otro presupuesto.
- **Pensiones:** crecen cada mes con el envejecimiento (hay más pensionistas). Cada enero suben lo decidido o, por defecto, el IPC; por ley no bajan. En una crisis de deuda se congelan.
- **Desempleo:** la prestación media de cada parado, en dinero, por los parados.
  - Los parados salen de la población activa, que es ESTIMADA: no hay datos abiertos en el conjunto de 2010. Es la población por una tasa de actividad del 42 % al 50 % según el nivel de renta, y crece con la población.
  - España 2010: unos 23 millones de activos y unos 9 000 $ al año por parado.
- **Presupuesto anual:** el aprobado vale desde el mes siguiente. Si llega enero sin presupuesto nuevo, se prorroga el anterior (y se ve «prorrogado»).
- **Lo decidido llega a la economía cada mes.** Se compara con 2010 en proporción del PIB potencial nominal:
  - el personal y el mantenimiento mueven el consumo público, en proporción;
  - la inversión pública mueve la inversión;
  - los programas, las pensiones y la prestación por parado, y lo que han cambiado los impuestos de los hogares, mueven el consumo de los hogares, a la mitad (propensión a consumir de 0,5).
  - Así, un gasto congelado pesa menos con la inflación y el crecimiento, y un recorte o una subida de impuestos frenan la demanda. Los recortes del FMI y del impago también llegan así.
- **La IA aprueba su presupuesto cada enero**, salvo en una crisis de deuda:
  - con la prima por encima del 65 % del cierre de los mercados, recorta un 4 % y congela las pensiones;
  - con un déficit muy alto, del 7 % del PIB o más, recorta hasta que el gasto baje un 5 % descontados los precios, y congela las pensiones; si la inflación ya pasa del 5 %, basta con congelar el gasto (ajuste f20-a2);
  - con uno del 5 % al 7 %, congela el gasto;
  - con uno del 3 % al 5 %, lo sube con la inflación;
  - con menos (con margen), lo sube con la economía: inflación y crecimiento potencial, para que mantenga su peso;
  - con superávit, con la economía y un 2 % más.
- **Los gobiernos de la IA deciden, y no siempre aciertan (v0.24.0; decisión del jugador, 22/12/2026: que a un país le vaya mal por lo que decide y lo que le pasa, no porque el juego lo diga).** Sustituye a la «gestión» fija de la v0.21.2. Parámetros en `src/sim/config/decisiones-ia.json`.
  - **Leyes:** 22 tipos, cada uno de su ministerio, algo más de una al año por país. Cuestan dinero, gustan más o menos y a los 4–12 meses se ve cómo han salido: **bien** (el país produce más, el servicio mejora), **a medias** o **mal** (produce menos, el servicio empeora). Algunas acaban en huelga.
  - **De qué depende:** del servicio de su ministerio (que sube y baja con lo que se gasta), de lo arriesgada que sea (fijar precios o nacionalizar suele salir peor) y de la suerte. Con malos servicios acierta 1 de cada 5 y falla la mitad; con buenos, al revés. Nadie está condenado ni a salvo.
  - **Presupuesto de cada enero:** prudente (las reglas de arriba), laxo (deja pasar el déficit) o electoralista (gasta un 2 % más de lo que crece y baja impuestos). Con peor servicio de Economía, más años de los malos.
  - **La intervención de otros:** mientras dura un rescate del FMI o una ayuda con condiciones, el país se equivoca menos y su presupuesto es prudente.
  - Las instituciones de 2010 (riqueza, estabilidad y retoques a mano) solo dan los servicios del primer día.
  - En diez años, un 12 % de los países empobrece, un 8 % se queda igual y el resto mejora, y cuáles son cambia de una partida a otra.
  - En el país del jugador decide el jugador.
- **Sin intervención (2010–2018):**
  - con los presupuestos de la IA, si todos gobernaran bien (v0.21.1), los déficits de 2018 son creíbles: España 6 %, Irlanda 6 %, Portugal 6 %, EE. UU. 4 %, Reino Unido 3,5 %, Francia 3,5 %, Italia 2,5 % y Alemania con superávit;
  - Grecia deja de pagar en 2012 y Portugal pide el fondo de rescate del euro en 2015. Irlanda y España ya no caen: en la v0.20 lo hacían porque su déficit crecía sin freno.
  - Pendiente de calibrar: Letonia, con deflación y mucho paro, sigue sin salir de su crisis.

**Decisiones del jugador (18/11/2026, plan de la Fase 19: presupuesto jugable):**
- **Presupuesto anual con cambios a mitad de año:** se aprueba el del año y se puede modificar; cada cambio vale desde el mes siguiente. Si llega enero sin presupuesto nuevo, se prorroga el anterior.
- **Detalle:** cada ministerio con un deslizador y, desplegado, uno por cada una de sus 4 partidas.
- **Pensiones y paro también se deciden:** la subida anual de las pensiones (por defecto, el IPC) y la prestación de cada parado. Las reformas a fondo, con la Fase 38.
- **La IA, según su situación:** cada enero, con margen sube el gasto con la inflación; con un déficit alto, lo congela; con la prima cerca del cierre de los mercados, recorta; con superávit, gasta algo más. Copiar los presupuestos reales de 2011-2014 de los 190 países no es posible: no hay datos abiertos completos.

**En pantalla (tarea f19-t2):**
- En la ficha de cada país y en Gobierno › Presupuesto, todo en dinero:
  - ingresos, gastos, deuda e intereses en dólares; el déficit y los intereses, también como parte de los ingresos;
  - de dónde salen los ingresos, en % de lo recaudado; en qué se gasta, en % de lo gastado;
  - cada ministerio, en dinero y como parte del gasto;
  - los gráficos, en miles de millones de dólares, con el PIB nominal de cada mes (reconstruido con la inflación de cada mes);
  - el % del PIB, solo en las ayudas, para comparar países.
- **Gobierno › Presupuesto tiene dos pestañas:** «Nuevo presupuesto» (el editor) y «En vigor» (lo de antes).
- **El editor:**
  - un deslizador por ministerio (del 0 % al 200 % de lo que gasta ahora, con su dinero) y, desplegado, uno por cada partida; mover el ministerio mueve sus partidas en la misma proporción;
  - la subida de las pensiones del próximo enero (del −5 % al +10 %) o «con el IPC, como dice la ley»;
  - la prestación de cada parado (del 0 % al 200 %, en dólares al año);
  - atajos: subir todo con el IPC, dejarlo como está y recortar un 5 %;
  - un resumen que cambia al momento: gasto de los ministerios frente al que está en vigor, gasto total, ingresos al ritmo de ahora y saldo;
  - «Aprobar el presupuesto» lo manda al motor y avisa del día en que se aplica (el 1 del mes siguiente). A mitad de cambios, el paso de los meses no borra lo tocado.
- También en la galería (Economía de un país), donde lo aprobado se aplica al avanzar.

**Previsión a 12 meses (tarea f19-t3):**
- En el editor, una tabla con cuatro columnas: hace un año, ahora, en 12 meses sin cambios y en 12 meses con el presupuesto que se prepara. Las filas son ingresos, gastos, saldo, deuda y prima (con el rating).
- Se calcula con las mismas reglas que la partida (economía, presupuesto, mercado de la deuda y Hacienda) sobre una copia del país, sin el contagio de los demás. Si no cambia nada más, coincide con lo que pasa de verdad (hay un test que lo comprueba).
- La columna del presupuesto que se prepara se recalcula al soltar cada deslizador. Si con él los mercados dejaran de prestar en esos 12 meses, avisa.
- «Hace un año» sale de las series del presupuesto y del mercado. En el primer año, «—».

**Imagen y sonido (tarea f19-t4):**
- Al soltar un deslizador del presupuesto suena un tono corto que sube o baja, según se haya subido o bajado el gasto. Su cifra, la del ministerio y la del resumen destellan en verde (sube) o en rojo (baja).
- Al aprobar el presupuesto suena el golpe de un sello y un acorde mayor, y un sello «Aprobado» cae sobre el botón y se desvanece.
- Los tres sonidos, en la galería (Sonidos).

**Decisiones del jugador (18/11/2026, tras ver la v0.20.0: el presupuesto de cada ministerio, en su ministerio; ajustes f19-a1 a f19-a3, v0.20.1):**
- **Gobierno › Presupuesto es la vista general:**
  - el resumen, la previsión a 12 meses y la lista de ministerios con su presupuesto (solo para ver; un clic abre el ministerio);
  - un único ajuste general: subir o bajar todo el gasto de los ministerios en un %, con atajos (con el IPC, congelar y recortar).
- **Cada ministerio decide su presupuesto en su ventana** (pestaña «Presupuesto»), como en Power & Revolution, en porcentajes y en cifras:
  - empleados públicos y sueldo medio (estimados);
  - nuevos puestos o despidos;
  - subida de los sueldos;
  - inversión, compras y mantenimiento, y programas.
- **Cada cambio vale cuando le toca, según lo que sea:**
  - una subida anual, desde el 1 de enero;
  - una subida o un recorte extraordinarios, desde el mes siguiente;
  - los puestos nuevos, cuando acaba la oposición (unos meses después, según el país);
  - los despidos, desde el mes siguiente, con su indemnización;
  - una compra, el mes siguiente;
  - una obra, a medida que se construye. Las obras llegan con la Fase 43; hasta entonces, la inversión es una partida que se sube o se baja.
- **Puestos públicos y paro:** los puestos nuevos sacan gente del paro (parte de ellos los ocupan parados) cuando acaba la oposición. Los despidos la devuelven al paro. Mientras no existan las leyes (Fase 75), la duración de las oposiciones depende del nivel de renta: es ESTIMADA y provisional.
- **La subida de las pensiones y la prestación por desempleo** se deciden en Trabajo y Seguridad Social.

**Decisiones del jugador (18/11/2026, plan de la Fase 20: deuda y Tesoro jugables):**
- **Dónde:** en la ventana del Ministerio de Economía y Hacienda, pestaña «Deuda y Tesoro», como en Power & Revolution.
- **El Tesoro automático:**
  - por defecto, emite solo cuando falta dinero, con el reparto de plazos que se elija (letras a 1 año y bonos a 5 y a 10 años);
  - se puede emitir a mano cuando se quiera y apagarlo;
  - apagado, si se acaba la tesorería, el país deja de pagar.
- **Negociación con los acreedores por rondas:**
  - se propone más plazo, menos interés o una quita;
  - los acreedores aceptan, rechazan o hacen una contraoferta;
  - el jugador acepta, rechaza o vuelve a ofertar.
- **Ayuda antes de la crisis:**
  - la línea preventiva del FMI: barata, con un objetivo de déficit; si no se cumple, la retira;
  - el fondo de rescate de la zona euro, para sus miembros desde mayo de 2010;
  - préstamos de países con superávit (China, Alemania, Japón, Arabia Saudí…), con su interés.

**El Tesoro en el motor (tarea f20-t1; parámetros en `src/sim/config/presupuesto.json`, «tesoro», y en `src/sim/config/deuda.json`, «curva»):**
- **Plazos y tipos:** letras a 1 año, bonos a 5 y a 10 años. Cada mes el mercado pone el tipo de cada plazo: el suyo menos 1,5 puntos las letras y menos 0,5 los bonos a 5 años (nunca por debajo del 0,25 %). Con un rescate, al tipo del FMI; en un impago, sin intereses.
- **Calendario de vencimientos (10 años, mes a mes):** cada emisión vence en su plazo. La deuda de 2010 vence un 5 % en letras durante el primer año y el resto repartido en 10 años (vida media de unos 5 años, ESTIMADA: no hay datos abiertos por país en el conjunto de 2010).
- **Cada mes:** el saldo del presupuesto pasa por la tesorería y se paga lo que vence.
- **El Tesoro automático** (el de la IA, siempre):
  - emite lo que falte para tener un mes de gasto en la tesorería, con su reparto (al empezar, 10 % letras, 30 % bonos a 5 años y 60 % a 10);
  - si hay más de 3 meses de gasto, paga antes lo que vence antes hasta quedarse con 2.
- **Apagado:** solo se emite a mano. Si queda menos de un mes de gasto, aviso; si la tesorería se acaba, el país deja de pagar (el impago de la Fase 18, con su quita, que también rebaja el calendario).
- **Con los mercados cerrados** no se puede emitir, salvo con un rescate, mientras se decide la salida o en un impago (lo que falta se debe a proveedores, sin intereses).
- **Recomprar** gasta tesorería al precio de la deuda en el mercado: 1 + (tipo medio de la deuda − tipo del mercado) × vida media que le queda, entre 0,5 y 1,5. Si el mercado pide menos de lo que paga la deuda, se paga por encima de su valor. Con la prima alta la deuda está barata, pero recomprarla con dinero prestado sube los intereses.
- **Avisos al jugador:** «Sin dinero en la tesorería» (grave, para la partida) y «Queda poca tesorería».
- **Partidas guardadas:** formato 9; las de la v0.20 se completan al cargar con el calendario de 2010 y el Tesoro automático.

**La pestaña «Deuda y Tesoro» (tarea f20-t2):** en la ventana del Ministerio de Economía y Hacienda, detrás de «Presupuesto» (Gobierno › Presupuesto ya no anuncia una pestaña de deuda).
- Arriba: la deuda, su tipo medio y lo que cuesta al año, la vida media, la tesorería (en dinero y en meses de gasto), el rating y la prima.
- Lo que pide hoy el mercado por cada plazo y si los mercados prestan.
- El calendario de vencimientos: una barra por año, con lo que vence en los próximos 12 meses.
- El Tesoro automático (casilla, con el aviso del impago si se apaga) y su reparto entre plazos en %, con el tipo medio y la vida media de lo que emitiría.
- Emitir: cuánto (en millones de $, con botones de ± 1.000 M$), sus intereses al año y el día de la subasta (el mes siguiente).
- Recomprar: el precio de la deuda hoy y cuánto se retira y se ahorra (con aviso si se paga por encima de su valor); como mucho, lo que hay en la tesorería.
- Los cambios pendientes del Tesoro, con su día.

**Negociar con los acreedores (tarea f20-t3; parámetros en `src/sim/config/deuda.json`, «acreedores»):**
- **Qué se propone** (en la pestaña «Deuda y Tesoro»):
  - más plazo: de 1 a 10 años más para lo que vence en los próximos 5;
  - menos interés: de 0,25 a 5 puntos menos en el tipo medio;
  - una quita: del 5 % al 50 % de la deuda.
- **Lo que pierden los acreedores**, en «quita equivalente»:
  - la quita, tal cual;
  - el interés, los puntos por la vida media de la deuda;
  - el plazo, lo que se retrasa por los años y por lo que el mercado pide de más sobre el tipo medio.
- **Lo que aguantan:** nada con la prima por debajo de 3 puntos (no ven riesgo de impago); hasta un 40 % con la prima en el umbral del cierre.
- **Su respuesta:**
  - si les cuesta como mucho eso, aceptan;
  - hasta el doble, contraofertan lo que aguantan;
  - si no, rechazan.
- **Tres rondas en el mes.** La pantalla ve la respuesta al momento; el motor la calcula igual.
- **Un acuerdo** vale desde el mes siguiente. Sube la prima de después (15 puntos por cada unidad de quita equivalente, que se apagan con los años) y baja la confianza de las empresas.
- **Sin acuerdo** (tres rechazos, romper o acabar el mes con la negociación abierta), la prima sube 1 punto.
- No se vuelve a negociar en 12 meses, ni durante una crisis.

**Pedir ayuda (tarea f20-t3; «ayudas», cifras ESTIMADAS para el juego):**
- **Línea preventiva del FMI** (solo con los mercados abiertos):
  - el 5 % del PIB al 3 %, a 5 años, en 24 tramos mensuales;
  - pide bajar el déficit 1,5 puntos del PIB cada enero hasta el 3 %;
  - mientras llega, la prima baja un 25 %.
- **Fondo de rescate del euro**, para sus miembros (los 16 de 2010; Estonia desde 2011) desde el 9 de mayo de 2010:
  - el 15 % del PIB al 4,5 %, a 10 años, en 24 tramos;
  - pide bajar el déficit 2 puntos cada enero;
  - la prima baja un 35 %.
- **Préstamo de un país con superávit** (los 4 con más superávit y rating de A− o mejor):
  - lo menor entre el 5 % del PIB y la mitad de su superávit de un año, a su tipo de mercado más 2 puntos, a 5 años y en 12 tramos;
  - sin condiciones de déficit;
  - la prima baja un 10 %.
  - Su influencia política llegará con la diplomacia.
- **Si no se cumple el objetivo de déficit:**
  - se mira cada enero, con el presupuesto del año ya aprobado, y la primera vez al menos 6 meses después de pedirla;
  - se retira lo que falta y la prima sube 2 puntos;
  - quien la retira no vuelve a prestar en 2 años;
  - el jugador recibe la alerta «Retiran la ayuda».
- **La IA:**
  - con la prima por encima del 60 % del umbral del cierre, pide ayuda: el fondo del euro si puede; si no, el FMI; si no, el país más barato;
  - si tiene una ayuda con objetivo de déficit, recorta su presupuesto hasta cumplirlo;
  - por encima del 75 %, propone 5 años más de plazo (solo si no se lo van a rechazar) y acepta la contraoferta.

**El motor de los cambios (ajuste f19-a1; parámetros en `src/sim/config/presupuesto.json`, «hacienda»):**
- **Empleados públicos de cada ministerio, ESTIMADOS** (no hay datos abiertos en el conjunto de 2010):
  - su gasto de personal entre un sueldo medio de 1 vez (países ricos) a 3 veces (países pobres) el PIB por activo;
  - España sale con unos 3,5 millones (real: 3,1) y unos 62 000 $ de sueldo medio.
- **Cada cambio, cuando le toca:**
  - partidas y sueldos, con la subida anual (el 1 de enero) o extraordinaria (el mes siguiente);
  - los puestos nuevos, tras la oposición: 9 meses en los países ricos, 6, 4 y 3 en los demás (ESTIMADO, provisional hasta las leyes);
  - los despidos, el mes siguiente, con una indemnización de medio año de sueldo;
  - la subida de las pensiones y la prestación por parado, el mes siguiente.
- **Paro:** la mitad de los puestos nuevos los ocupan parados, que salen del paro. Los despedidos vuelven todos.
- **Si llega enero con alguna subida anual, ese es el presupuesto del año;** si no, se prorroga.
- **La previsión a 12 meses cuenta con los cambios ordenados hoy.**

**La vista general (ajuste f19-a2):** Gobierno › Presupuesto tiene dos pestañas, «General» y «Cuentas y gráficos».
- «General»:
  - el resumen y la previsión a 12 meses;
  - el ajuste general: todo el gasto de los ministerios del −20 % al +20 %, para el año que viene (desde el 1 de enero) o extraordinario (desde el mes siguiente), con atajos (con el IPC, recortar un 5 % y sin cambios);
  - los cambios pendientes, cada uno con el día en que vale;
  - la lista de los ministerios con su gasto, su parte del total y sus empleados (solo para ver): un clic abre su ventana.
- Sustituye al editor con un deslizador por ministerio de la tarea f19-t2.

**La pestaña «Presupuesto» de cada ministerio (ajuste f19-a3; también en Presidencia):**
- Arriba, su gasto al año y su parte del gasto del Estado, sus empleados públicos (estimados) y su sueldo medio.
- **Personal:**
  - puestos nuevos o despidos, en número, con botones de 1 000 en 1 000. Dice lo que cuestan o ahorran al año, la indemnización de los despidos y el día en que valen (los puestos nuevos, cuando acaba la oposición);
  - la subida de los sueldos, del −10 % al +10 %, con el sueldo medio que quedaría.
- **Inversión, compras y mantenimiento, y programas y ayudas:** del −50 % al +50 %, cada uno con su dinero.
- **Cuándo:** para el año que viene (desde el 1 de enero) o extraordinario (desde el mes siguiente).
- **En Trabajo y Seguridad Social, además:** la subida de las pensiones de cada enero (o con el IPC) y la prestación de cada parado.
- El gasto con los cambios, «Aplicar los cambios» (con el sello y su sonido) y los cambios pendientes del ministerio, con su día.
- En la galería, la de Trabajo y Seguridad Social.


### 6.3 Impuestos

| Impuesto | Parámetros |
|---|---|
| IRPF (renta) | Hasta 6 tramos con tipo, mínimo exento y deducciones principales |
| Sociedades | Tipo general, reducido para pymes, deducciones por I+D |
| IVA | General, reducido y superreducido |
| Cotizaciones sociales | Parte de la empresa y parte del trabajador |
| Patrimonio y sucesiones | Activado o no, tipo y mínimo |
| Plusvalías y rentas del capital | Tipo |
| Especiales | Carburantes, electricidad, tabaco, alcohol, bebidas azucaradas, lujo |
| Medioambientales | Tasa de carbono, emisiones, residuos |
| Aranceles | Por categoría de producto (ver comercio) |
| Tasas | Turística, financiera, sobre tecnologías (IA y robótica en el futuro) |

**Efectos:** recaudación (con curva de Laffer suave y economía sumergida), consumo, inversión, deslocalización de empresas, satisfacción de cada grupo social y desigualdad (índice de Gini).

**Decisiones del jugador (21/12/2026, plan de la Fase 21):**
- **Dónde:** una ventana propia, Gobierno › Impuestos. Gobierno › Presupuesto queda para el gasto, y el Ministerio de Economía y Hacienda tiene un botón que la abre.
- **IRPF por tramos editables:** hasta 6 tramos, con su tipo y desde qué sueldo se aplica, y el mínimo exento; y un ajuste general para subirlos o bajarlos todos a la vez.
- **Cuándo vale cada cambio, según el impuesto:** el IVA, los especiales y las tasas, el mes siguiente; el IRPF, sociedades y patrimonio, el 1 de enero.
- **Crear y quitar impuestos, con un plazo:** se puede desde esta fase, pero uno nuevo tarda unos 6 meses en ponerse en marcha y al principio recauda menos. Cuando llegue el parlamento, habrá que aprobarlos.

**Del plan, sin preguntar:**
- lo que recauda cada impuesto se enseña en dinero y en % del total, como el presupuesto;
- la IA también sube impuestos para bajar un déficit alto, además de recortar.

**Los impuestos en el motor (tarea f21-t1; parámetros en `src/sim/config/impuestos.json`):**
- **17 impuestos (79 desde la Fase 24):** IRPF, rentas del capital, patrimonio y sucesiones, sociedades (general y pymes), cotizaciones (empresa y trabajador), IVA (general, reducido y superreducido), carburantes, electricidad, tabaco, alcohol, bebidas azucaradas, lujo, tasa de carbono, residuos, aranceles, tasa turística y tasa financiera. La tasa sobre tecnologías llega con ellas.
- **Los tipos de 2010:** los de sociedades, de la OCDE (146 países); el IVA y el tipo máximo del IRPF, a mano en unos 100 países; lo demás, según el nivel de renta. Con ellos, cada país recauda justo lo que recaudó en 2010.
- **IRPF por tramos:** cada tramo empieza en unas veces el sueldo medio, así que se actualiza solo con los sueldos. El tipo medio sale de cómo se reparten los sueldos en el país.
- **Curva de Laffer suave:** cada impuesto tiene un tipo medio con el que más recauda (más bajo en los países pobres); por encima se evade más y se trabaja y se compra menos, y recauda menos. En 2010, ningún país lo ha pasado.
- **Los ingresos del presupuesto** siguen en siete categorías, que ahora salen de sus impuestos: la economía, la deuda y las crisis no cambian. El ajuste de un rescate sube los tipos de verdad.
- **Cambiarlos (tarea f21-t2):** el IVA, los especiales, los verdes, los aranceles y las tasas valen el mes siguiente; el IRPF, el capital, el patrimonio, sociedades y las cotizaciones, el 1 de enero. Crear uno tarda 6 meses y al estrenarse recauda el 40 % de lo suyo, hasta cobrarlo todo al año. Quitarlo vale cuando le toque.
- **Subir los que pagan los hogares frena el consumo** y, con él, la economía (el resto de los efectos, más abajo).
- **Economía sumergida:** la de cada nivel de renta (13 % del PIB en los ricos, 40 % en los pobres), más si se aprieta con los impuestos y menos con un buen gobierno.
- **La IA, cada enero:** con un déficit del 5 % del PIB o más, un buen gobierno sube todos sus impuestos un 2 % (salvo los que ya rozan su máximo); con superávit los baja un 1 %; uno malo los baja un 1 % cada año, tenga el déficit que tenga.
- **La ventana Gobierno › Impuestos (tarea f21-t3):**
  - arriba, lo que se recauda en total (en dinero y en % de los ingresos) y la economía sumergida;
  - cada impuesto con lo que recauda y sus tipos; al abrirlo, sus deslizadores, lo que cambiaría la recaudación, desde qué día vale y un aviso si está cerca de su máximo o lo ha pasado;
  - el IRPF, con un ajuste de todos los tramos a la vez (del −30 % al +30 %) y, en cada tramo, su tipo y el sueldo desde el que se aplica (hasta 6 tramos);
  - los impuestos que el país no tiene, para crearlos, y un botón para quitar cada uno;
  - abajo, siempre a la vista, lo que cambia en total y «Aprobar los cambios»;
  - se abre también desde el Presupuesto del Ministerio de Economía y Hacienda.
- **Partidas guardadas:** formato 10; las de la v0.21 reciben sus impuestos al cargar y recaudan lo mismo.

**Los impuestos de cada ministerio (Fase 24; decisión del jugador del 22/12/2026: «muchísimos más impuestos», con tasas e impuestos especiales en cada ministerio, que se vean desde el propio ministerio y desde el Parlamento):**
- **79 en total (tarea f24-t1),** cada uno de un ministerio y de una clase: impuesto, tasa, recargo, copago, canon o multa. Todos los ministerios tienen al menos dos. Ejemplos: copago sanitario y comida basura (Sanidad); tasas universitarias, comedor y recargo para la formación (Educación); multas de tráfico y pasaportes (Interior); tasas judiciales y multas a grandes empresas (Justicia); peajes, matriculación y billetes de avión (Transportes); bienes inmuebles, compraventa y viviendas vacías (Vivienda); canon del petróleo y beneficios extra de las energéticas (Energía); agua y plásticos (Medio Ambiente).
- **En 2010** cada país ya cobra los suyos (unos 40 en los ricos), y recauda lo mismo que recaudó. El canon del petróleo solo lo tiene quien tiene petróleo.
- **Cada uno sabe quién lo paga** (trabajadores, familias, conductores, jubilados, empresas, bancos, extranjeros…). Nada es gratis: lo que pagan de más los hogares sale de su consumo; lo que pagan las empresas, de su inversión.
- **Algunos cambian el servicio de su ministerio:** un copago más caro deja a gente sin ir al médico (Sanidad baja); los del tabaco y el alcohol evitan enfermos; unas multas serias bajan los accidentes. Se cuenta lo que cambia desde 2010, hasta 20 puntos por ministerio.
- **Partidas guardadas:** formato 13; las anteriores reciben las tasas al cargar y recaudan lo mismo.
- **Dónde se ven (tarea f24-t2):** en la pestaña «Impuestos y tasas» de cada ministerio, solo los suyos, con lo que recaudan y qué parte de su gasto cubren; y en Gobierno › Impuestos, todos, con filtros por nombre, ministerio, clase, quién los paga y los que se tienen o se pueden crear. Al mover uno se ve quién lo paga, cuánto dinero cambia y lo que le hace al servicio de su ministerio. El resumen de cada ministerio dice lo que recauda.
- **Un mínimo de «otros impuestos»** (viviendas, coches, seguros, herencias): entre el 2,5 % de los ingresos en los países pobres y el 7 % en los ricos, porque muchos los cobran los ayuntamientos y las regiones. Lo que falte sale de las demás categorías y el total de cada país no cambia.
- **Se votan en el Parlamento (tarea f24-t3; decisión del jugador: votación sencilla ya):** crear, quitar o cambiar un impuesto se lleva al Parlamento desde cualquier ventana de impuestos. Desde la v0.35.1 la ley se registra y se vota en su fecha (Fase 34, «Votaciones con fecha»).
  - **Antes de votar** se ve cuántos diputados están a favor, en contra y dudando, la probabilidad de que salga y los puntos de popularidad que se juegan. Cuentan la mayoría del Gobierno en 2010, la popularidad, cuánto dinero se sube y a quién (molesta más lo que pagan todos que lo que pagan los bancos), cómo están las cuentas (con mucho déficit una subida se entiende y una bajada, no) y las subidas y derrotas de los últimos meses.
  - **Los que dudan** (8 de cada 100) deciden el día de la votación, casi todos en el mismo sentido.
  - **Si sale**, cada cambio vale en su fecha y una subida quita popularidad (una bajada da algo). **Si se pierde**, no cambia nada, se pierde popularidad y durante unos meses cuesta más ganar otra. Subir a trocitos tampoco sale gratis: la cámara lo recuerda.
  - **Sin votación:** en los regímenes de partido único, las monarquías absolutas, las juntas militares y las teocracias se gobierna por decreto. Siempre sale, pero la misma subida molesta casi el doble.
  - **La IA también vota:** cada enero, la subida de un gobierno prudente con déficit pasa por su Parlamento y a veces la pierde; otros años crea un impuesto nuevo. Las dos cosas son noticia.
  - **Política › Parlamento** tiene el hemiciclo (cómo votarían hoy y por qué, y las últimas votaciones) y todos los impuestos. Los partidos, las dos cámaras, las leyes y la negociación llegan con las fases 68 a 70.

**Lo que hacen los impuestos además de recaudar (tarea f25-t1; parámetros en `src/sim/config/efectos-impuestos.json`).** Del plan, sin preguntar, con el criterio del jugador de que a un país le vaya mal por sus decisiones. Todo se mide frente a como era al empezar: si nadie decide nada, los impuestos no cambian nada.
- **Precios:** lo que se paga al comprar (IVA, especiales, energía, peajes, tasas) acaba en los precios. Subirlo los empuja una vez, repartido en unos 8 meses, y una cuarta parte se queda en lo que la gente espera que suban. Bajarlo los baja, pero solo un 60 % de eso.
- **Desigualdad:** cada país empieza con su índice de Gini de 2010 (0: todos igual; 100: todo para uno). Sube si pagan más los que menos tienen (IVA, copagos, un IRPF con los tramos planos), con más paro y si las ayudas pierden peso; baja si pagan más los que más tienen (patrimonio, rentas altas, tramos altos). Cuanta más desigualdad que al empezar, más protestas.
- **Empresas que se van:** si pagan mucho más que al empezar, se marchan poco a poco con su capital y sus empleos: baja el PIB y sube el paro. Si pagan menos, llegan, pero menos y más despacio, y mientras tanto se recauda menos.
- **Decisión del jugador, «una gran empresa amenaza con irse»:** pasa de vez en cuando y mucho más si las empresas pagan más que antes. Se elige entre negociar ayudas a cambio de que se quede, darle todo lo que pide (cara, y otras lo intentan), dejar que se vaya o exigirle que devuelva las ayudas (gusta, pero casi seguro que cierra). Tiene el plazo y las reglas de las protestas, y la IA decide igual.
- **Dónde se ve:** en Gobierno › Impuestos, arriba, la desigualdad y las empresas de ahora; y al mover cualquier impuesto, lo que hará a los precios, a la desigualdad y a las empresas cuando se note del todo, junto a los votos y el dinero.
- **Partidas guardadas:** formato 14; las anteriores empiezan a contar desde que se cargan.

**El simulador (tarea f25-t2): Gobierno › Impuestos › Simulador.** Para probar cambios sin aprobarlos.
- **Se prueban** ideas de un clic (IVA +1 punto, IRPF +10 %…) o cualquier impuesto, con los mismos mandos que en su ventana; también crearlo o quitarlo. Lo que se prepara en la pestaña «Impuestos» aparece en el simulador y al revés, y el botón «Simular» de cada ministerio lleva los suyos.
- **El resultado** compara no tocar nada con hacerlo, a 6 meses, un año o dos: recaudación, saldo, deuda, economía, paro, precios, desigualdad, empresas y riesgo de protestas. Cada fila enseña su gráfico mes a mes. Lo que se recaudaría queda siempre a la vista, y avisa si aún no se notaría (el IRPF vale desde enero).
- **Después,** esos mismos cambios se llevan al Parlamento (con los votos a la vista) o se descartan.
- **Usa las reglas de la partida** sobre una copia del país, suponiendo que no pasa nada más. En cuatro países y tres partidas cada uno, la recaudación a 6 meses se desvió un 0,4 % de media y un 2,1 % como mucho; a dos años, un 4 % en el peor caso.
- **Se ve moverse (tarea f25-t3):** cada impuesto enseña su curva, lo que recaudaría con cada tipo y dónde está su máximo; el punto la recorre al mover el mando y suena un aviso al pasarse. Unas monedas entran en la caja o salen de ella, y unas barras dicen de qué impuestos saldría el dinero.
- **Lo que se previó y lo que ha pasado:** al aprobar unos impuestos se guarda la previsión, y el simulador la compara cada mes con lo que pasa de verdad, durante dos años.

### 6.4 Ministerios

Cada ministerio tiene **ministro** (con competencia, ideología, partido y lealtad), **presupuesto**, **indicadores clave**, **infraestructuras propias** y **acciones**. El jugador puede nombrar y cesar ministros, crear, fusionar o suprimir ministerios y dar órdenes concretas.

| Ministerio | Indicadores clave | Ejemplos de acciones |
|---|---|---|
| Presidencia | Popularidad, estabilidad, cohesión del gobierno | Remodelar el gobierno, comunicación, cuestión de confianza |
| Economía y Hacienda | Crecimiento, déficit, deuda, recaudación | Presupuesto, impuestos, emisión de deuda |
| Exteriores | Relaciones, tratados, imagen internacional | Embajadas, visitas, tratados, sanciones |
| Defensa | Fuerza militar, preparación, moral | Reclutamiento, compras, despliegues |
| Interior | Criminalidad, terrorismo, orden público | Policía, control fronterizo, gestión de protestas |
| Justicia | Independencia judicial, corrupción, prisiones | Reformas judiciales, indultos, lucha anticorrupción |
| Sanidad | Esperanza de vida, listas de espera, camas | Hospitales, personal, vacunación, epidemias |
| Educación | Alfabetización, nivel educativo, abandono | Colegios, universidades, becas, profesorado |
| Ciencia e Investigación | Puntos de investigación, patentes | Centros de I+D, prioridades, cooperación |
| Trabajo y Seguridad Social | Paro, pensiones, salario mínimo | Reformas laborales, edad de jubilación, prestaciones |
| Industria y Comercio | Producción industrial, exportaciones | Subvenciones, aranceles, tratados comerciales |
| Energía | Mix, precio de la electricidad, apagones, dependencia | Centrales, red, interconexiones, reservas |
| Transportes e Infraestructuras | Calidad de la red de transporte | Carreteras, ferrocarril, puertos, aeropuertos |
| Telecomunicaciones y Digital | Cobertura, velocidad, ciberseguridad | Fibra, 4G/5G, ciberdefensa |
| Agricultura, Pesca y Alimentación | Producción agraria, autosuficiencia | Ayudas, regadíos, cuotas |
| Medio Ambiente | Emisiones, contaminación, espacios protegidos | Normativa, energías limpias, reforestación |
| Vivienda | Precio de la vivienda, sinhogarismo | Vivienda pública, regulación del alquiler |
| Cultura y Deporte | Satisfacción cultural, turismo | Eventos, patrimonio, candidaturas olímpicas |
| Igualdad y Asuntos Sociales | Pobreza, Gini, dependencia | Rentas mínimas, ayudas |
| Administraciones Territoriales | Tensión territorial, nivel de autonomía | Competencias, financiación regional, diálogo |

**Decisiones del jugador (22/12/2026, plan de la Fase 29: Consejo de Ministros):**
- **Los ministros influyen y traen propuestas.** La competencia de un ministro cambia lo que rinde el dinero de su ministerio; su lealtad, el riesgo de filtraciones o de dimisión. Cada cierto tiempo propone una medida, con su coste y sus efectos, que se acepta o se rechaza. Rechazarle muchas baja su lealtad. Todas las decisiones siguen siendo del jugador.
- **Nombrar entre candidatos.** Unos ocho por ministerio, con perfiles distintos: expertos, personas de confianza, figuras populares y gente de otros partidos, cada uno con ventajas e inconvenientes a la vista. Cesar tiene un coste según el caso: a un buen ministro, resta popularidad; al responsable de una crisis, la recupera. El ministerio rinde menos los primeros meses.
- **Lo que puede hacer el Consejo depende del sistema de cada país y de sus leyes:**
  - *Parlamentario o monarquía parlamentaria (España, Alemania, Italia…):* el Consejo decide en grupo. Aprueba decretos leyes para lo urgente, que valen desde el primer día y que el Parlamento tiene que confirmar en un plazo; si no, se anulan. Remodela el Gobierno y sus ministerios.
  - *Presidencial (Estados Unidos, Brasil, México…):* decide el presidente y los ministros le asesoran. En algunos países, el Senado confirma los nombramientos. Hay órdenes ejecutivas, con menos alcance que una ley.
  - *Semipresidencial (Francia, Rusia…):* el presidente y el primer ministro se reparten las decisiones.
  - *Partido único, monarquía absoluta, junta o teocracia:* se gobierna por decreto y sin votación, pero los ministros salen de un grupo cerrado (el partido, la familia real, el ejército o el clero) y su lealtad pesa mucho más.
  - Los países con reglas propias las tienen: en Suiza, por ejemplo, el Parlamento elige a los siete miembros del Gobierno y no se les puede cesar.
- **Desde Presidencia**, si el sistema lo permite: remodelar varios ministerios a la vez, fusionarlos o suprimirlos, hacer campañas para explicar una medida y marcar uno o dos ministerios prioritarios. Ninguna es gratis.

**Cómo funciona (Fase 29, `src/sim/ministros.ts`, `personas.ts` y `sistema-politico.ts`):**
- **Cada ministro** tiene un perfil (experto, persona de confianza, figura popular, peso del partido, de otro partido o de la empresa; en los regímenes cerrados, cuadro del partido, familia real, militar o clérigo), y de 0 a 100 su competencia, su lealtad y su imagen, además de sus ideas. El nombre, el sexo, la edad y el retrato salen de un número, siempre los mismos, con los nombres propios de cada país.
- **Competencia:** el dinero de su ministerio rinde hasta un 15 % más o un 15 % menos, y las leyes de su ministerio salen mejor o peor. Los primeros seis meses en el puesto rinde menos y con los años aprende. En 2010 nadie nota el cambio: la calidad de entonces ya cuenta los ministros de entonces.
- **Lealtad:** depende del perfil, de lo popular que sea el Gobierno y de los recortes en su ministerio. Uno poco leal filtra lo que se habla o dimite. En los regímenes cerrados, un Gobierno poco leal conspira.
- **Imagen:** baja cuando algo sale mal en su ministerio (menos si es bueno) y sube cuando funciona. Cualquiera puede verse en un escándalo, más si viene de la empresa o si la Justicia funciona mal: mientras siga en el puesto, el Gobierno pierde popularidad cada mes.
- **Cesar y nombrar:** cesar a uno con buena imagen cuesta popularidad y lealtad de los demás; al que se culpa de algo o está en un escándalo, la recupera. Más de cuatro cambios en un año cuestan más. Los candidatos cambian cada trimestre, no por volver a mirar. Los ministros de otros partidos dan votos en el Parlamento; los expertos, no.
- **Confirmación:** en Estados Unidos, Nigeria o Liberia vota el Senado, y en Filipinas, Ghana o Sierra Leona, el Parlamento. Si lo rechazan, el puesto queda en manos de un interino.
- **La IA** hace lo mismo: cubre los puestos vacíos, cesa a quien le perjudica y remodela de vez en cuando. Cuanto mejor funciona su Presidencia, más elige por competencia y menos por lealtad.

**Propuestas y formas de aprobarlas (Fase 29, `src/sim/medidas.ts`):**
- **Medidas:** cada ministerio tiene al menos cuatro: las reformas grandes que ya usaba la IA, dos más pequeñas y un recorte (82 en total). Cada ministro propone la que más va con sus ideas y con lo que hace falta. Antes de decidir se ve lo que cuesta, la popularidad de hoy y la probabilidad de que salga bien, a medias o mal, que depende del ministerio y de quién lo lleva. El resultado se conoce unos meses después.
- **Cuántas llegan (decisión del jugador, 23/12/2026):** pocas, entre dos y ocho al año. Solo llegan a menudo (una o dos al mes) en la dificultad fácil o si el país va muy mal: el PIB cae más de un 3 % en un año, el paro pasa del 27 % o sube más de cuatro puntos en un año, la inflación pasa del 20 %, la popularidad baja de 20 o el país está en un rescate o en un impago. El ministro de un servicio que funciona muy mal también insiste más.
- **Miran las cuentas del Estado (petición del jugador, 23/12/2026):** si el Estado gasta más de lo que ingresa, unas dos de cada tres propuestas de los ministros competentes son recortes de su propio ministerio o medidas que traen dinero. Un ministro con poca competencia no mira las cuentas y sigue pidiendo gasto: conviene rechazarlo, o cambiar de ministro. Con las cuentas en orden casi nadie propone recortar, y nadie propone quitar dinero a un servicio que funciona mal. Los recortes sustituyen a otras propuestas: no llegan más que antes.
- **Recortes:** cada ministerio tiene uno (aplazar obras ambientales, cerrar embajadas, ajuste sanitario…). Baja una de sus partidas entre un 5 y un 20 %, todos los años, y no solo una vez como las medidas que traen dinero. A cambio, su servicio empeora y, en Sanidad, Educación o las ayudas, cuesta popularidad y puede haber protestas. En la tarjeta se ve el ahorro de cada año, lo que baja el servicio, qué parte del déficit cubre y la competencia de quien lo propone.
- **Responder:** aceptar gana la lealtad del ministro; rechazar o dejar pasar los dos meses de plazo la quita. También se puede pedir a un ministro una propuesta o un recorte (dos al mes como mucho); pedir un recorte le quita lealtad, y rechazar algo que se ha pedido sienta el doble de mal.
- **Acuerdo del Gobierno:** en todos los países, para lo que no necesita una ley.
- **Decreto ley** (España, Italia, Francia, Brasil y otros veinte): vale desde el primer día, y el Parlamento lo confirma o lo anula cuando vence el plazo de cada país (30 días en España, 60 en Italia). Si lo anula, lo gastado no vuelve.
- **Vía de urgencia** (Alemania, Reino Unido y otros sin decreto ley): se vota hoy mismo, con algo menos de apoyo y peor preparada.
- **Proyecto de ley:** se vota a los 60 días y sale mejor preparado.
- **Orden ejecutiva** (Estados Unidos y otros presidenciales): sin votación, pero hace un 60 % de lo que haría la ley y los tribunales pueden suspenderla.
- **Decreto** (regímenes cerrados, y el presidente en lo suyo en los semipresidenciales): sin votación; lo que molesta, molesta más.
- **Abusar** de decretos leyes, órdenes y urgencias quita apoyos en el Parlamento durante unos meses.
- **Desacuerdos entre ministros:** de vez en cuando dos chocan (14 motivos, como Economía y Sanidad por el gasto). Apoyar a uno pierde al otro; mediar puede dejar contentos a los dos o acabar en la prensa, y sale mejor en un Gobierno unido.
- **La IA** también lleva sus leyes al Parlamento: a veces las pierde, a veces desiste, y un presidente sin votos firma una orden.

**Desde Presidencia (Fase 29, `src/sim/presidencia.ts`):**
- **Prioridades:** uno o dos ministerios rinden un 8 % más y cada uno de los demás, un 0,8 % menos por cada prioridad. Se cambian cada seis meses, y al que deja de serlo le sienta mal. Lo que sale bien o mal en un ministerio prioritario cuenta un 50 % más en la popularidad.
- **Unir ministerios:** uno pasa a depender de otro afín, con el mismo ministro (uno muy bueno puede llevar dos). Se ahorra el 8 % de su plantilla, que pierde el empleo, y los dos rinden un 8 % menos al principio y un 2 % menos después del primer año. Por decreto, con una ley en los sistemas presidenciales, y nunca en Suiza. Al año se puede volver atrás, contratando otra vez.
- **Campañas:** explicar lo que hace un ministerio da popularidad e imagen al ministro si funciona bien, y se vuelve en contra si funciona mal. Una campaña por una ley que se va a votar suma apoyos. Cada una cansa y resta efecto a las siguientes.
- **Remodelar el Gobierno:** cambiar cuatro ministros o más a la vez da un impulso, salvo que haya habido otra remodelación en los últimos 18 meses.
- **Primer ministro:** en los países semipresidenciales (Francia, Rusia…) lo es quien lleva Presidencia. Cambiarlo alivia a un presidente impopular, a costa de la lealtad de los demás.
- **La IA** hace todo esto también: fija prioridades en enero, hace campaña cuando es impopular y une ministerios cuando le falta dinero.

**Acciones de cada ministerio (Fase 33, decisión del jugador, 23/12/2026, `src/sim/acciones.ts`):**
- **124 acciones**, entre cinco y siete por ministerio, que se ordenan en cualquier momento, sin esperar a que nadie las proponga y sin votación. El único límite es el dinero: lo que hay en la tesorería y, mientras los mercados presten, algo de deuda.
- **Operaciones:** duran días o semanas y al acabar se ve cómo han salido (una redada, una campaña de vacunación, una inspección de trabajo, unas maniobras).
- **Programas:** duran meses o años y se pagan cada mes con el presupuesto del ministerio (contratar médicos, becas, un plan contra incendios, promoción turística). Tardan en ponerse en marcha y se pueden ampliar, reducir y cancelar; cancelarlos cuesta popularidad.
- **Intervenciones:** cambian unas reglas mientras duran (tope al precio de la luz, prohibir la exportación de cereales, ayudas al alquiler). Gustan enseguida y desgastan con los años: menos producción, peor servicio o menos confianza. Al retirarlas se pierde lo que gustaba y los precios rebotan.
- **Emergencias:** solo se pueden ordenar hasta 45 días después de que pase algo (servicios mínimos en una huelga, una cuarentena, un toque de queda). Recuperan antes parte de lo perdido, y algunas paran parte del país mientras duran.
- **Lo que se decide:** el tamaño (de la mitad al doble), la duración y el lugar. Muchas se pueden hacer en todo el país o en una región, y otras se hacen en una ciudad. Más grande cuesta más de lo que da y arriesga más; más deprisa, también. En una región rica cuesta más y gana más la economía; en una pobre, lo nota más la gente.
- **Lo que se ve antes de ordenar:** el coste en dinero y en % de los ingresos, la probabilidad de cada resultado, lo que cambia con cada uno, lo que evita y lo que opina el ministro.
- **Cómo salen:** bien, a medias o mal, según el servicio de su ministerio, quien lo lleva, lo que se pide y la suerte. Lo que sale mal empeora algo.
- **Protegen:** muchas bajan la frecuencia de otros sucesos (incendios, epidemias, vertidos, accidentes…) mientras duran y un año después; algunas la suben.
- **Repetir cansa:** lo mismo en el mismo sitio en menos de un año hace menos, y cuantos más anuncios seguidos, menos gusta cada uno.
- **El ministro solo da su opinión:** a favor, con dudas o en contra, por sus ideas, las cuentas, lo que hace falta o lo que cree que va a pasar. Uno poco competente se equivoca al calcularlo. Siempre obedece.
- **Icono y sonido:** cada acción tiene su icono (`src/ui/iconos-acciones.ts`), distinto de los demás de su ministerio, que la acompaña en la lista, el buscador, el historial y las noticias. Cada clase suena de una manera al ordenarla, y el resultado, según haya salido bien o mal.
- **La IA también las ordena** (`src/sim/acciones-ia.ts`), con el mismo coste, el mismo riesgo y los mismos límites. Uno o dos intentos al año: mira unas cuantas acciones y elige la que más le atrae, por lo que opina el ministro, por la popularidad que le falta y por los precios o el paro. Un Gobierno poco competente se equivoca más al elegir y tarda más en retirar lo que desgasta. Con las cuentas mal, no ordena nada y va cancelando programas. Ante algo grave responde con alguna emergencia. Lo que hace se ve en el historial de cada país y en las noticias de su región, no en la franja de lo importante.
- **Dónde se ordenan** (`src/ui/acciones-vista.ts`): en la pestaña «Acciones» de cada ministerio. A la izquierda, la lista por clases, con el coste y la probabilidad de que salga bien; a la derecha (o debajo de la acción, si hay poco sitio), lo que se prepara. La región o la ciudad se elige en un mapa pequeño del país, más claro donde la renta es mayor, o en una lista. Arriba, lo que está en marcha, con lo que falta, y los botones para ampliar, reducir, cancelar o retirar.
- **A un paso:** las acciones se encuentran en el buscador (tecla B), por su nombre o por el de su ministerio, y la ventana de una catástrofe, una crisis o una protesta propia lleva a las acciones de emergencia que sirven ante ella. En Presidencia, la pestaña tiene dos partes: las acciones y la dirección del Gobierno (Fase 29).

### 6.5 Infraestructuras

Las infraestructuras se ubican **por región** del mapa y tienen: tipo, nivel o capacidad, estado de conservación (0–100 %, se degrada si no se mantiene), coste de construcción, plazo, coste anual de mantenimiento y empleo generado.

| Categoría | Tipos |
|---|---|
| Sanidad | Hospitales (camas), centros de salud, hospitales militares |
| Educación | Colegios, institutos, universidades, centros de FP |
| Transporte | Carreteras, autopistas, ferrocarril convencional, alta velocidad, metro, puertos, aeropuertos |
| Energía | Centrales (por tipo), líneas de alta tensión, subestaciones, interconexiones, almacenamiento |
| Telecomunicaciones | Fibra, antenas 3G/4G/5G, centros de datos, cables submarinos |
| Agua | Presas, depuradoras, desaladoras, regadíos |
| Seguridad | Comisarías, prisiones, bases militares, puestos fronterizos |
| Vivienda | Vivienda pública |
| Investigación | Centros de I+D, laboratorios, bases de lanzamiento espacial |

**Cola de construcción** por ministerio, con prioridades. Las obras pueden retrasarse por falta de presupuesto, corrupción o conflicto. Dentro de cada región se aplican **rendimientos decrecientes**: el décimo hospital aporta menos que el primero.

### 6.5 bis Cómo funcionan las infraestructuras (Fase 42)

**Qué hay.** Cinco tipos en cada región: hospitales (camas), colegios e institutos (plazas), universidades (plazas), prisiones (plazas) y comisarías (agentes). Cada uno lo lleva su ministerio. De cada región se guarda lo que cabe y el estado de conservación, de 0 a 100; de ahí salen los edificios (lo que cabe entre el tamaño de uno normal) y la ocupación.

**En 2010.** Las camas son las de la sanidad del país; las plazas, las que hacen falta para sus alumnos, presos y habitantes. El estado depende de la calidad del ministerio, y unas regiones están mejor que otras.

**Cada mes:**

- **Envejecen.** El estado va, un 7 % al año, hacia el que da lo que se cuidan: lo que se decide para ese tipo × el mantenimiento y la inversión del ministerio por persona que las usa, sin los precios. Con lo mismo que en 2010 bajan unos pocos puntos en veinte años; a la mitad, en diez años quedan por debajo de 45.
- **En mal estado, cierran.** Por debajo de 45 se cierran plantas y aulas: a 0, queda un tercio de la capacidad.
- **Se llenan o se vacían.** Los usuarios siguen a la población de cada región. Con la inversión se hacen plazas donde faltan; las que sobran se dejan poco a poco.

**Qué cambian.** El estado y la ocupación por encima del 100 %, frente a 2010, suman o quitan puntos a la calidad del ministerio (de −14 a +7). Las camas abiertas son las de la sanidad y mueven las listas de espera.

**Qué se decide** (pestaña «Infraestructuras» del ministerio, sin votación):

- **La conservación de cada tipo,** de nada al doble de la de 2010, con lo que se prevé a 5, 10 y 20 años.
- **Reparar las de una región.** Cuesta dinero, tarda entre medio año y dos años y, mientras, se cierra un 10 %. Quedan en 93 y gana popularidad, más cuanto peor estaban. Como mucho, cinco obras a la vez en cada ministerio.

**Si se dejan caer** (peor que 40 y diez puntos por debajo de 2010), hay cierres de urgencia: se pierden plazas y popularidad. El asesor de sociedad avisa antes.

**Los demás países** conservan menos cuando les faltan ingresos y, si les sobran, reparan lo que está peor.

Los parámetros están en `src/sim/config/infraestructuras.json`.

### 6.5 ter Cómo funcionan las obras (Fase 43)

**Qué se puede hacer** en cada región, desde la pestaña «Infraestructuras» de cada ministerio o desde Política › Infraestructuras › Situación: reparar, construir edificios nuevos, ampliar los que hay y cerrar. Solo cabe una obra de cada tipo en cada región.

- **Construir** es lo más caro y lo más lento, y deja lo nuevo en perfecto estado. **Ampliar** cuesta menos y tarda menos, pero cierra un 5 % mientras dura.
- **Cerrar** ahorra personal y conservación cada año. Los demás edificios se llenan más y se pierde popularidad. Lo cerrado hay que volver a construirlo.
- **Sin concurso:** la obra se pide y empieza ese mismo mes. No se elige contrato. Se decide todo obra a obra; el ministro no hace ninguna por su cuenta.
- **Ritmo.** Normal o acelerado: acaba antes, pero cuesta un 20 % más, falla más a menudo y el resultado envejece antes.

**La cola.** Cada ministerio hace hasta cinco obras a la vez y guarda catorce. Las demás esperan su turno, en el orden que se decida. Una obra se puede parar, reanudar, acelerar o cancelar; al cancelarla se pierde lo gastado y algo de popularidad.

**El dinero.** Se paga mes a mes, según avanza. Si el ministerio invierte menos que en 2010, las obras van más despacio, y en una quiebra casi se paran. Al terminar, lo nuevo cuesta dinero cada año.

**Lo que puede salir mal.** Antes de empezar se ve el riesgo de cada cosa. Depende del ministro, del ritmo y de la calidad de la justicia:

- **Retraso:** más meses, con su coste.
- **Sobrecoste:** más dinero.
- **Corrupción:** la obra se para. Se decide si continúa la misma empresa (se pierde popularidad) o se contrata otra (se recupera dinero, pero se tardan seis meses más). Sin decisión, a los cuatro meses continúa la misma.

**Qué se gana.** La inauguración da popularidad, más cuanta más falta hacía y menos si llega tarde. Las obras dan empleo mientras duran y suben la renta de su región, y una región con mejores servicios que en 2010 atrae a más gente.

**Dónde se ven.** En Política › Infraestructuras, con una maqueta de cada obra que crece por plantas, y en el mapa del mundo, con una grúa en cada región. La capa «Estado de las infraestructuras» compara los países.

**Los demás países** construyen donde no caben, si sus cuentas lo permiten.

Los parámetros están en `src/sim/config/obras-publicas.json`.

### 6.5 quater Cómo funciona el transporte (Fase 44)

**Qué hay en cada región.** Carreteras, autopistas, vías de tren, alta velocidad y metro (en kilómetros), puertos (en toneladas) y aeropuertos (en viajeros). Se conservan, envejecen, se reparan, se amplían y se cierran como las demás infraestructuras (6.5 bis y 6.5 ter), desde el Ministerio de Transportes.

**Los enlaces.** Las autopistas, los trenes y la alta velocidad unen dos regiones vecinas. Se construyen entre las dos: cuestan según los kilómetros y tardan más cuanto más largos son. Las líneas que en 2010 ya estaban en obras continúan y no son un gasto nuevo.

- **Quién los usa.** Antes de empezar se ve el uso previsto: depende de la gente y de la producción que une, de la distancia y de lo que ya llega a cada lado. El uso real se conoce al inaugurar y puede quedar por debajo. Una línea casi vacía cuesta lo mismo y une poco.
- **Cerrar** uno ahorra su conservación, pero aísla y se pierde popularidad.

**Quién paga.** El Estado, o una empresa que cobra peajes durante 25 años:

- La empresa construye y conserva; al Estado no le cuesta nada. A cambio lo usa menos gente, conecta menos y gusta la mitad.
- Solo lo hace si cuenta con usuarios suficientes.
- El Estado puede rescatarlo cuando quiera: paga lo que a la empresa le falta por cobrar, quita los peajes y se queda con la conservación.
- Si pasa muy poca gente, la empresa puede dejar de cubrir gastos. Se decide si se rescata (más barato) o se permite que cierre; sin decisión, cierra a los cuatro meses.
- Al terminar el plazo pasa al Estado sin coste y sin peajes.

**La conexión de cada región,** de 0 a 100. Suman sus enlaces (más si la vecina produce mucho), sus carreteras, su metro, sus puertos, sus aeropuertos y sus pasos de frontera, según el estado y la ocupación de cada uno. De ella dependen:

- **La producción del país,** que se nota en unos dos años y medio, y las ventas al exterior.
- **La renta de la región** frente a las demás.
- **La gente que atrae** la región.

Si las redes se dejan caer, todo eso baja.

**Dónde se ve.** En Política › Infraestructuras › Transporte, con la red de cada país dibujada y el tráfico en movimiento, y en el mapa del mundo con la capa «Red de transporte».

**Los demás países** hacen el enlace que más falta les hace, si sus cuentas lo permiten, y más a menudo cuanto más crecen.

Los parámetros están en `src/sim/config/transporte.json` y las redes de 2010, en `src/sim/config/red-2010.json`.

### 6.6 Energía y electricidad

**Generación por tipo:** carbón, gas, fuel, nuclear, hidráulica, eólica terrestre y marina, solar fotovoltaica y térmica, biomasa, geotérmica y, en el futuro, fusión y otras (según tecnología).

**Variables:** capacidad instalada (MW), factor de carga, producción (GWh), demanda, precio mayorista y minorista, emisiones, dependencia exterior, reservas estratégicas de petróleo y gas.

**Red eléctrica**
- La capacidad de transporte entre regiones limita adónde llega la energía.
- **Interconexiones internacionales** para importar y exportar electricidad.
- **Apagones** si la demanda supera a la oferta o falla la red. Afectan a la industria, a la popularidad y a la sanidad.
- El almacenamiento (baterías, bombeo) suaviza la intermitencia de las renovables.

**Combustibles:** petróleo y gas producidos o importados (oleoductos, gasoductos, gas natural licuado). Una subida del precio mundial encarece la electricidad y el transporte.

**Acciones:** construir o cerrar centrales, primas a las renovables, impuestos sobre la energía, precio regulado o libre, nacionalizar eléctricas, acuerdos de suministro, construir gasoductos o interconexiones, reservas estratégicas, plan de ahorro energético.

### 6.6 bis Cómo funciona la electricidad (Fase 45)

**Las centrales.** Cada región empieza con las suyas de 2010, de ocho tipos: carbón, gas, petróleo, nuclear, hidráulica, eólica, solar y biomasa. Cada tipo tiene su potencia, la parte del año que trabaja, lo que cuesta construirla y producir con ella, el CO₂ que emite, los años que dura y lo que gusta o disgusta.

**El consumo** se reparte entre industria, comercios y oficinas, hogares, transporte y agricultura. Crece con la producción, la población y la renta, y baja algo si la electricidad se encarece.

**Cada mes** se cubre el consumo con lo que produce lo renovable y lo nuclear, y después con las centrales que queman combustible. Si sobra, se vende algo a los vecinos; si falta, se compra; y si no basta, falta electricidad.

- **La capacidad frente al consumo** dice si hay margen. Por debajo del 100 % hay que comprar fuera.
- **El coste de producirla** cuenta el combustible y lo que se debe de las centrales. Si sube, el país produce menos; si baja, un poco más.
- **Si falta,** baja la producción (cuatro décimas por cada punto que falta), empeora el servicio del Ministerio de Energía y se pierde popularidad.

**Quién construye**

- **Las empresas,** lo que les sale a cuenta: cuando falta margen, donde ya hay centrales de ese tipo y donde hay más viento, sol o ríos. Las centrales viejas cierran con los años.
- **El Estado,** por regiones, como las demás obras. La electricidad de sus centrales se vende: pueden dar dinero o perderlo. Antes de empezar se ve lo que producirán, lo que dejarán al año y cómo queda el país.

**Lo que se decide de cada tipo**

- **Permitir o prohibir** las nuevas.
- **Ayudas** en tres niveles, que se pagan durante 15 años por cada central nueva. Se puede dejar de pagar lo prometido, pero las empresas pierden confianza y la popularidad baja.
- **Cerrar** todas en 5, 10 o 20 años. Cuanto menos plazo, más se paga a sus dueños.

La pantalla enseña lo que se prevé a 5, 10 y 20 años con cada cambio, junto a lo que pasaría sin él.

**La técnica.** La solar es muy cara en 2010 y se abarata cuanta más hay en el mundo; la eólica también, menos.

**El riesgo nuclear.** Solo hay accidentes nucleares donde hay centrales nucleares, y el riesgo crece si son muchas o están en mal estado.

**Los demás países** construyen o dan ayudas si les falta margen, apoyan la solar y la eólica si tienen dinero y recortan las ayudas si salen caras. Empiezan con sus normas de 2010.

**Dónde se ve.** En Política › Infraestructuras › Energía y en el Ministerio de Energía: el mix eléctrico, su evolución con la previsión, el consumo y las centrales.

Los parámetros están en `src/sim/config/energia.json` y las centrales de 2010, en `src/sim/config/energia-2010.json`.

### 6.6 ter Cómo funcionan la red, el precio y los apagones (Fase 46)

**La red eléctrica.** Las líneas de alta tensión unen las regiones de cada país y a unos países con otros. La electricidad va por ellas desde donde sobra hasta donde falta, y cada línea tiene un máximo.

- **Si una línea va llena,** hay que producir en otro sitio con centrales más caras, o se pierde lo que no cabe. Por eso no basta con construir donde hay más sol o más viento: también hace falta línea.
- **Con otros países** se compra y se vende lo que cabe por las líneas que cruzan la frontera, según el precio de cada uno. Un vecino sin margen no puede vender.
- **Se construyen y se amplían** como las demás obras, entre dos regiones vecinas o con un país vecino. Las empresas refuerzan poco a poco las líneas que van llenas.

**Quién fija el precio.** Los hogares y las empresas pagan producirla, llevarla y los impuestos que ya tiene. Cada país empieza con su precio de 2010.

- **El mercado:** se paga lo que cuesta. Si se encarece, suben los precios y baja la popularidad; el Estado no paga nada.
- **Una tarifa del Gobierno,** aparte para hogares y empresas. Si no cubre lo que cuesta, el Estado paga la diferencia todos los años, y con una tarifa baja se gasta más. Si lo supera, el Estado lo ingresa. Bajarla gusta menos de lo que disgusta volver a subirla.
- **Un precio máximo para las centrales.** Al Estado no le cuesta nada, pero si queda por debajo de lo que cuesta producirla las empresas construyen menos y cierran antes las centrales viejas: en unos años falta margen.

**Si falta electricidad** se elige a quién se corta antes: por turnos, a la industria (se produce menos) o a los hogares (se pierde más popularidad).

**Los apagones.** El riesgo es mayor con las líneas mal conservadas o llenas, con poco margen y si falta electricidad; se ve en pantalla con sus motivos. Un apagón empieza en una de las regiones con las líneas peor conservadas y se extiende por las líneas a las vecinas: a una región sin línea con las demás no le llega. Los más graves dejan a oscuras el país varios días.

**Los demás países** empiezan con su forma de fijar el precio. Suben la tarifa si les cuesta demasiado y tienen poco dinero, y ponen un precio máximo si se encarece mucho y el Gobierno tiene poco apoyo.

**Dónde se ve.** En «Red eléctrica» y «Precio y cortes», dentro de la pestaña «Energía», y en el mapa del mundo con la capa «Electricidad»: las líneas, con puntos que van hacia donde se gasta y color según lo llenas que van. En un apagón, el mapa parpadea y las regiones sin electricidad quedan a oscuras hasta que vuelve.

Los parámetros están en `src/sim/config/red-electrica.json` y `src/sim/config/precio-luz.json`.

### 6.6 quater Cómo funcionan el petróleo, el gas y los residuos nucleares (Fase 47)

**El petróleo y el gas.** Cada país gasta, saca, compra y vende. Lo que gasta crece con su producción y baja si se encarece; lo que saca sigue al precio y se acaba cuando se agotan sus yacimientos.

- **Contratos con otros países:** se elige a quién se compra y qué parte. Es más barato que el mercado, pero si ese país corta el suministro, falta esa parte. Romper un contrato cuesta dinero.
- **El mercado mundial:** lo que no se compra con contrato se paga al precio del momento, que sube si faltan vendedores y baja si sobran.
- **El gas necesita camino:** gasoducto con un país vecino, o plantas que descarguen los barcos. Se construyen como las demás obras.
- **La reserva de emergencia** se mide en días de consumo. Se llena y se vacía poco a poco, cuesta dinero al año y cubre lo que falta. También se puede vender para bajar el precio un tiempo.
- **Sacar más o menos,** y **buscar yacimientos nuevos:** cuesta dinero, tarda dos años y puede no encontrarse nada.
- **Quien vende también gana:** si sube el precio, ingresa más el Estado y crece el país; si baja, lo contrario.

**Los residuos nucleares.** Las centrales nucleares producen residuos todos los años y los guardan en sus piscinas. Si se llenan y no hay otro sitio, tienen que parar. Hay cuatro salidas, y se pueden combinar:

| Salida                         | A favor                                     | En contra                                              |
| ------------------------------ | ------------------------------------------- | ------------------------------------------------------ |
| Más sitio en las centrales     | Barato y en un año                          | Sube el riesgo de accidente                            |
| Almacén en una región          | Las centrales quedan más libres             | La región protesta: menos, si vive poca gente en ella  |
| Almacén profundo               | Es para siempre y baja el riesgo            | Muy caro y tarda ocho años                             |
| Tratarlos en otro país (o en casa, si se sabe) | No hay que construir nada   | Se paga todos los años, y dejarlo tiene multa          |

**Los accidentes nucleares** son raros. Cierran para siempre parte de las centrales de una región y paran las demás del país unos meses para revisarlas. Hay más riesgo con centrales en mal estado o con los residuos amontonados en ellas.

**Los demás países** cambian de vendedor si les cortan, llenan su reserva, buscan yacimientos y hacen sitio para sus residuos. No siempre llegan a tiempo.

**Dónde se ve.** En «Petróleo y gas» y en «Centrales › Nuclear», dentro de la pestaña «Energía», y en el mapa del mundo con la capa «Energía que compra fuera», que enseña de dónde viene.

Los parámetros están en `src/sim/config/combustibles.json` y `src/sim/config/residuos.json`.

### 6.7 Red y telecomunicaciones

- **Cobertura y velocidad:** banda ancha fija (cobre → fibra) y móvil (3G → 4G → 5G → futuras, según tecnología).
- **Efectos:** productividad de los servicios, sector TIC, educación, satisfacción de los jóvenes.
- **Ciberseguridad:** nivel de protección frente a ciberataques de otros países (relacionado con espionaje y guerra).
- **Control de internet:** de libre a censurado (ley); afecta a libertades, estabilidad y opinión pública.

### 6.7 bis Cómo funciona internet (Fase 48)

**La red de cada región.** Cada región tiene hogares con fibra y población con la red móvil más nueva. Las empresas llegan primero a las ciudades y a las regiones con más renta; en el campo se quedan cortas. El Estado puede llevar la fibra o las antenas a una región hasta el 80, el 95 o el 100 %: se paga mientras dura el despliegue y después las empresas pagan un alquiler. Caben tres despliegues a la vez.

**La conexión del país** va de 0 a 100 y reúne el internet fijo, el móvil y la parte de la población que lo usa. Lo que cuenta es la distancia con los países de renta parecida: quien se queda atrás pierde producción y calidad de la educación, y quien se adelanta las gana. En los servicios se nota más que en el campo.

**De quién es la red:**

| Propiedad           | A favor                                | En contra                                            |
| ------------------- | -------------------------------------- | ---------------------------------------------------- |
| Varias empresas     | Buen precio y ritmo rápido             | Al campo llegan tarde                                |
| Una sola empresa    | El Estado ingresa dinero al concederla | Más cara y más lenta: menos personas usan internet   |
| Empresa pública     | Llega a más sitios y cobra menos       | Comprarla es caro, va más despacio y se paga al año  |

Entre un cambio y otro tienen que pasar dos años. Con empresas se pueden dar **ayudas** (el Estado paga del 20 al 60 % de la red) o exigir una **cobertura obligatoria** (no cuesta dinero, pero sube el precio).

**Las redes móviles nuevas** (4G desde julio de 2011, 5G desde julio de 2019, 6G desde julio de 2030) no se instalan hasta que el Estado reparte las frecuencias: a la mejor oferta (más ingresos, más lento y más caro), a precio moderado o con cobertura obligatoria (pocos ingresos y llega al campo). No repartirlas deja atrás al país.

**El control de internet** tiene cuatro niveles: libre, vigilado, censurado y cortado. Cuanto más control, menos protestas y menos efecto de las malas noticias, y también menos producción, popularidad, confianza y centros de datos. Donde hay elecciones, la justicia puede anular la censura o el corte.

**La ciberseguridad.** Los ciberataques aumentan cada año: con el mismo gasto, el riesgo sube. Un ataque fuerte bloquea un servicio (hospitales, impuestos, transporte, energía, universidades o policía) y hay doce días para decidir:

- **Pagar el rescate:** se resuelve antes, pero una de cada cinco veces no devuelven los datos y durante dos años hay más ataques.
- **Recuperar los datos:** el servicio funciona peor de uno a cinco meses. Es lo que ocurre si no se decide nada.

Atacar a otros países llega con los servicios secretos (Fase 60).

**Los centros de datos** se instalan donde la electricidad es barata, la conexión es buena e internet es libre, o donde hay ayudas. Dan producción y empleo, y gastan mucha electricidad.

**Los demás países** reparten las frecuencias a distinto ritmo, ayudan u obligan a las empresas si se quedan atrás, refuerzan la ciberseguridad después de un ataque y, si tienen poco apoyo, controlan más internet.

**Dónde se ve.** En Política › Infraestructuras › Internet y en el Ministerio de Telecomunicaciones: cobertura, red y empresas, control y seguridad, y centros de datos. En el mapa del mundo, la capa «Conexión a internet» y una antena con ondas en cada región a la que el Estado está llevando la red.

Los parámetros están en `src/sim/config/telecom.json` y lo de 2010, en `src/sim/config/telecom-2010.json`.

### 6.7 ter Cómo funcionan la vivienda y el agua (Fase 49)

**El alquiler de cada región** se mide como la parte de los ingresos que se va en él. Sube cuando llegan más hogares que viviendas nuevas, cuando sube el precio de compra y cuando aumenta el paro, que recorta los ingresos. Las empresas construyen más donde faltan viviendas y hay crédito. Si el alquiler pesa más que en 2010, baja la popularidad, nacen menos hijos, se compra menos y más personas se quedan sin hogar; si pesa menos, ocurre lo contrario.

**Lo que se puede hacer:**

| Medida                        | A favor                                        | En contra                                                              |
| ----------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------- |
| Construir vivienda pública    | Baja el alquiler de la región y da techo       | Cuesta dinero y años, y las empresas construyen algo menos             |
| Vender vivienda pública       | El dinero llega de una vez                     | Se vende barata y queda menos para el futuro                           |
| Limitar el precio             | Baja enseguida y gusta                         | Con los años se retiran viviendas, se construye menos y baja la confianza |
| Ayudar a los inquilinos       | Alivia a quien menos gana                      | Se paga cada año y los dueños suben el precio                          |
| Limitar los pisos turísticos  | Vuelven viviendas al alquiler                  | El comercio y la hostelería venden menos                               |
| Dar permisos más rápidos      | Se construye más                               | Empeora el medio ambiente                                              |

**Las personas sin hogar** aumentan con el alquiler y el paro. Hay tres maneras de atenderlas: sin programa propio, con albergues (baratos, se nota pronto y pocos salen de esa situación) o con una vivienda para cada persona (más caro, y cada año una parte deja de estar sin hogar).

**El agua de cada región.** La lluvia cambia cada mes y tiene rachas: hay años secos y años lluviosos, y donde es seco llueve algo menos cada año. Lo que sobra se guarda en los embalses; cuando no llega, se saca de ellos y, después, de los pozos. Si se saca más de lo que se recupera, el agua subterránea se agota. Si aun así falta, hay cortes.

**A quién se corta primero:** al campo (menos cosechas y alimentos más caros), a la industria (menos producción), a los hogares (la popularidad se hunde y empeora la sanidad) o a todos por igual.

**Lo que se puede hacer:**

- **Embalses:** guardan el agua de los años lluviosos. No dan más agua.
- **Desaladoras:** dan agua llueva o no, y cuestan mucho cada año.
- **Depuradoras:** mejoran el medio ambiente y la sanidad, y una parte del agua se vuelve a usar.
- **Trasvases** entre regiones vecinas: la que recibe el agua lo celebra y la que la da protesta. Se cierran solos si a la que da no le sobra.
- **El campo:** modernizar el regadío (ahorra agua y se paga cada año) o cambiar la tierra que se riega (más cosechas y más gasto, o al revés).
- **Los pozos:** sin límite, con control o limitados. Limitarlos recupera el agua subterránea y deja menos para los años secos.

**Los demás países** limitan el alquiler, dan ayudas o abren albergues si la situación empeora, y hacen obras de agua, modernizan el regadío o limitan los pozos cuando les falta. No siempre aciertan.

**Dónde se ve.** En Política › Infraestructuras › Vivienda y › Agua, y en los ministerios de Vivienda y de Medio Ambiente. En el mapa del mundo, las capas «Alquiler» y «Agua que se gasta», un depósito con lo que queda en las regiones a las que les falta agua y los trasvases.

Los parámetros están en `src/sim/config/vivienda.json` y `src/sim/config/agua.json`, y lo de 2010, en `vivienda-2010.json` y `agua-2010.json`.

### 6.8 Recursos naturales

**Recursos:** petróleo, gas natural, carbón, uranio, hierro, cobre, aluminio (bauxita), níquel, litio, cobalto, tierras raras, oro, plata, fosfatos, madera, agua dulce, tierra cultivable, pesca.

**Por país y región:** reservas probadas, producción anual, coste de extracción y empresa explotadora (pública, privada o extranjera).

- Las reservas **se agotan** con la producción y pueden **descubrirse nuevas** (exploración, tecnología).
- **Precios mundiales** por recurso según la oferta y la demanda global, con volatilidad y efecto de las guerras y sanciones.
- **Acciones:** conceder licencias, nacionalizar, cambiar regalías, prohibir exportaciones, crear reservas estratégicas, explorar.
- Los recursos son **insumos** de la industria (6.9), de la energía (6.6), de la investigación y de la fabricación militar.

### 6.8 bis Cómo funcionan los recursos naturales (Fase 50)

**Los dieciocho recursos** están en una sola lista (Economía › Recursos naturales): lo que se produce al año, lo que vale, la parte del mundo y los años que durará. El petróleo y el gas se deciden en Energía (6.6 quater) y el agua, en Infraestructuras (6.7 ter); los demás, aquí.

**Los doce minerales** están en regiones concretas, con lo que se saca y lo que queda en cada una. Lo que se saca se resta de las reservas: cuando quedan pocas, la mina produce menos cada año hasta que se agota, y la región pierde los empleos.

| Decisión | Qué pasa |
| --- | --- |
| Parar, reducir, dejar normal o forzar la producción de un mineral | Forzar da más empleo e ingresos ahora, se agota antes y hay más accidentes. Reducir alarga las reservas y ensucia menos. |
| Abrir una mina (pequeña, mediana o grande) en una región con reservas | Las empresas pagan la mina y el Estado, las carreteras, la electricidad y los permisos. Tarda entre 20 y 42 meses. En los países ricos hay protestas que la retrasan. |
| Buscar yacimientos en una región con poco, bastante o mucho dinero | Puede salir bien, regular o nada. Es más probable donde ya hay ese mineral, y menos cada vez que se repite en el mismo sitio. |
| Cerrar las minas de una región | Se paga la limpieza y se pierden los empleos. Lo que queda bajo tierra se puede volver a explotar. |
| Bosques: proteger, replantar, como en 2010, talar más o talar para cultivar | Talar da madera y tierra de cultivo ahora; después hay menos bosque, menos madera y peor medio ambiente. |
| Pesca: proteger, reducir, como en 2010 o sin límites | Sin límites se pesca más unos años y luego se agotan los peces. Proteger cuesta empleos en los puertos hasta que se recuperan. |
| Criaderos de pescado: sin ayuda, con ayuda o con mucha ayuda | Crecen según lo que paga el Estado. |

**Se nota en** la minería y el campo de la economía, el paro de las regiones con minas, puertos o bosques, los ingresos del Estado, el medio ambiente y la popularidad. Nada mejora solo: con las normas de 2010 se pesca algo más de lo que se recupera y las minas se van agotando.

**Los demás países** abren minas, buscan, talan o protegen según su situación, y a veces se equivocan.

**En el mapa,** la capa «Recursos naturales» enseña la parte del mundo que tiene cada país (reservas o producción) del recurso que se elija y, de cerca, la de cada región con sus yacimientos. En una partida sustituye a las capas de petróleo, gas y carbón. Las minas en obras y las búsquedas del jugador se ven siempre. El precio mundial, las empresas y la venta a otros países, en 6.8 ter.

### 6.8 ter Cómo funcionan los precios mundiales y las empresas (Fase 51)

**El precio** de los doce minerales es uno para todo el mundo. Sube si se gasta más de lo que se saca y baja si sobra; además se mueve algo al azar, y más en los mercados pequeños (litio, cobalto, tierras raras). Las empresas tardan unos años en abrir o cerrar minas, así que un precio alto suele acabar en uno bajo. El petróleo y el gas ya tenían el suyo (6.6 quater).

**Lo que gasta cada país** depende de su industria, sus centrales, sus obras y su campo. Con el precio alto ganan los países que venden y pierden los que compran; con el precio bajo, al contrario. Se nota en la producción, los ingresos del Estado y la inflación. El carbón y el uranio cambian también lo que cuesta la electricidad.

| Decisión | Qué pasa |
| --- | --- |
| Que las empresas sean del país, de otros países o del Estado | Las de otros países sacan más cada año, pero se llevan parte de las ganancias. Las del Estado dan más ingresos, invierten menos y le pasan el riesgo del precio. |
| Pasarlas al Estado pagando o sin pagar | Pagando, cuesta varios años de presupuesto. Sin pagar, sube la prima de riesgo, durante cuatro años cuesta vender lo que se saca y los países de los que eran las empresas compran menos de lo demás. |
| Venderlas | Se cobra de una vez y se pierden los ingresos de cada año. No suele gustar a la población. |
| La parte que cobra el Estado, de 5 en 5 puntos | Cobrar más da ingresos hoy y menos producción cada año. Cobrar menos atrae inversión. |
| Prohibir la venta fuera de un mineral | Se pierden las ventas y empleos en las minas, y el precio sube en el mundo. Con los años se instalan fábricas en el país que lo usan. Los países que compraban se enfadan y buscan otros vendedores. |
| Guardar una reserva de 3, 6, 12 o 24 meses | Cuesta llenarla y mantenerla. Si el mineral falta o se encarece de golpe, cubre parte del consumo. Al reducirla, se vende. |

**Si falta un mineral** en el mundo, la industria de los países que lo compran produce menos. **Los demás países** también cambian de manos sus empresas, prohíben ventas y guardan reservas, y a veces se equivocan.

**Dónde se ve:** Economía › Recursos naturales, pestañas «Empresas» y «Precios», con los precios en movimiento, el gráfico desde 2010 y los países que más venden y compran. Un yacimiento recién encontrado se señala en el mapa. Los contratos entre países llegan en la Fase 57.

### 6.9 Industria, sectores y empresas

**Sectores económicos** (unos 28, versión simplificada de los ~130 de Power & Revolution):
Agricultura · Ganadería · Pesca · Silvicultura · Minería · Petróleo y gas · Electricidad · Agua y residuos · Construcción · Alimentación y bebidas · Textil y calzado · Química · Farmacéutica · Siderurgia y metalurgia · Automoción · Aeroespacial · Defensa y armamento · Electrónica · Maquinaria · Software y TIC · Telecomunicaciones · Comercio · Transporte y logística · Turismo y hostelería · Finanzas y seguros · Inmobiliario · Servicios públicos · Ocio y cultura.

**Cada sector tiene:** producción, empleo, productividad, salarios, inversión, exportaciones e importaciones, insumos que necesita (recursos, energía, otros sectores) y peso en el PIB.

**Empresas**
- **Fase 1:** empresas agregadas por sector y país (públicas y privadas).
- **Fase 2:** grandes empresas reales con nombre (2010) con sede, sector, facturación, beneficios, empleados y presencia internacional.
- **Acciones:** nacionalizar o privatizar, subvencionar, rescatar, atraer inversión extranjera (incentivos fiscales), crear empresas públicas, autorizar o bloquear fusiones, sancionar a empresas extranjeras.
- **Deslocalización:** las empresas se van si los costes (impuestos, salarios, energía) o el riesgo político suben demasiado. Por los impuestos, desde la Fase 25 (sección 6.3); por lo demás, desde la 55 (6.9 bis).

### 6.9 bis Cómo funcionan los sectores (Fase 52)

Están en **Economía › Sectores y empresas › Sectores**, para cualquier país; los seis más grandes salen también en la ficha de cada país.

- **Veintiocho sectores** repartidos en los siete grupos de la economía. Siempre suman lo mismo que ella: lo que gana uno lo hace crecer a él y al país. De cada uno se ve lo que produce, su parte del total, los empleos, el sueldo medio, la producción por trabajador, la inversión, el cambio en un año y desde 2010, y el puesto en el mundo.
- **Mosaico:** cada cuadro ocupa lo que produce el sector, en verde si crece y en rojo si cae. Los cuadros se mueven al cambiar de país.
- **Se necesitan unos a otros:** cada sector gasta lo que hacen los demás, materias primas (6.8) y energía (6.6). Si se encarece la electricidad, el petróleo o el cobre, sube el coste de quien los usa y pierde peso frente a los demás países.
- **Lo que necesita cada uno para crecer:** universidad e investigación, formación, electricidad barata y sin cortes, internet, transporte, sueldos bajos, materias primas propias, confianza, un país grande donde vender, agua o seguridad. Sale de los demás sistemas del juego: mejorar la enseñanza o la red eléctrica hace crecer los sectores que dependen de ellas, y descuidarlas los hunde.
- **Por qué cambia:** la pantalla separa lo que se debe a esas necesidades, a los costes, a la moneda, a lo que se compra en el país, al precio mundial, a la ayuda del Estado y al conjunto de la economía.
- **Ayudar a un sector o cobrarle un impuesto especial:** tres niveles de ayuda y dos de impuesto, en seis sectores como mucho y sin volver a cambiar el mismo en seis meses. Antes de aplicarlo se ve el coste, lo que producirá, los empleos y la popularidad.
  - La ayuda tarda unos dos años en notarse. Se aprovecha si el país tiene lo que el sector necesita; si no, casi todo el dinero se pierde. Al quitarla queda menos de la mitad de lo ganado, y solo si duró varios años.
  - El impuesto especial da dinero todos los años, pero el sector mengua, sobre todo si es fácil llevárselo a otro país.
  - Los servicios públicos no entran aquí: dependen del presupuesto de cada ministerio.
- **Fábricas paradas:** un accidente o una catástrofe puede parar durante meses una industria de un país. Si es un gran productor, falta en todo el mundo lo que hacía y lo notan los sectores que lo usan. Se puede pagar para que vuelva antes (en el país propio) o comprar a cualquier precio lo que falta.
- **Los demás países** ayudan a sus sectores o les cobran una vez al año, con más o menos acierto; sin dinero, quitan antes las ayudas.

**Los planes industriales (Fase 53)** están en la pestaña **Planes industriales**. Son dinero durante varios años para un sector, en la región que se elija; cuatro a la vez como mucho y uno por sector.

- **Tres clases:** _modernizar_ un sector que ya existe, _crear_ casi desde cero uno que apenas hay (es lo que más veces fracasa) o _reconvertir_ uno sin futuro: cerrar poco a poco, con formación y jubilaciones anticipadas, para que sus trabajadores pasen a otros sectores.
- **Tres tamaños:** pequeño (4 años), mediano (6) y grande (8). Los grandes necesitan el voto del Parlamento, con fecha y con lo que se prevé que voten; los demás los aprueba el Gobierno.
- **Pueden salir bien, a medias o mal.** Depende de lo que el país tiene para ese sector, de la región (sus comunicaciones, su nivel y, si el sector ya existe, cuánto hay allí), del Ministerio de Industria y de quien lo dirige. Antes de aprobarlo se ve la probabilidad de cada resultado, lo que produciría el sector, los empleos y lo que ayuda o perjudica.
- **Se sabe cómo va al cabo de un año.** Entonces se puede reforzar una vez (cuesta un 35 % más al año), seguir igual o cancelarlo: se pierde popularidad y más de la mitad de lo conseguido.
- **Los empleos nuevos** aparecen en la región del plan: baja su paro y llega población. Lo que ha crecido el sector se mantiene si el país tiene lo que necesita; si no, se va perdiendo.
- **Si un sector se hunde y no se hace nada,** cierran fábricas donde más hay: sube el paro de esas regiones y baja la popularidad. Con un plan o una ayuda en marcha, no.
- **Reconvertir tampoco sale gratis:** si va mal, el país pierde lo que producían esas fábricas; y cerrar un sector con futuro no compensa.
- **Los demás países** también lanzan planes, a veces equivocados, y los cancelan cuando les falta dinero o van mal.
- **Pestaña «Relaciones»:** los veintiocho sectores en un círculo, unidos por líneas que dicen quién usa lo que hace otro y cuánto pesa en sus costes. Por las líneas van puntos; si algo no llega, la línea se corta, y si cuesta más, se ve en ámbar.

**Las grandes empresas (Fase 54)** están en la pestaña **Empresas**: las mayores de cada país, de una a doce según el tamaño de su economía, con nombre y emblema inventados. Las demás van dentro de su sector. Las de petróleo, gas, minas, electricidad, bancos e internet se llevan en sus propias pantallas, enlazadas desde esta.

- **De cada una se ve** lo que vende, lo que gana o pierde, sus empleos, lo que vale, la parte del Estado y cómo está: fuerte, estable, débil o sin dinero. Un gráfico enseña lo que ha ganado y unas barras dicen por qué: lo normal en su sector, lo que el país tiene para él, la marcha del sector, lo que cuesta producir, la orden del Gobierno, la gestión del Estado y los aciertos y errores propios.
- **Comprar y vender.** El Estado puede tener el 25, el 51 o el 100 %. Se paga lo que vale (con una prima) durante dos años y se cobra cada año la parte de los beneficios. Al vender se cobra hoy un poco menos de lo que vale, se dejan de cobrar los beneficios y los nuevos dueños recortan plantilla.
- **Pasarla al Estado sin pagar** no cuesta dinero, pero suben los intereses de la deuda, baja la confianza de las empresas y los dueños reclaman durante cuatro años, en los que la empresa gana menos.
- **Órdenes.** Con el 51 % o más manda el Gobierno y puede pedirle que gane más, que dé más empleo, que baje los precios o que invierta. Cada una mejora algo y empeora otra cosa. Se puede cambiar cada seis meses.
- **La gestión del Estado** depende del Ministerio de Industria y de quien lo dirige: si van mal, sus empresas ganan menos. Si una empresa es toda del Estado, no quiebra: paga él lo que pierde.
- **Una gran empresa se puede quedar sin dinero.** Hay dos meses para elegir: prestarle dinero (lo devuelve si se salva), comprar una parte, buscarle comprador (puede que nadie la quiera) o dejar que cierre. Se ve la probabilidad de que se salve y los empleos que dependen de ello. Si no se decide nada, cierra; sus clientes pasan con los años a otras. Cada rescate de una privada anima a las demás a arriesgar más.
- **Crear una empresa pública:** se eligen el sector, la región y el tamaño. Tarda de dos a cuatro años en abrir, pierde dinero los tres primeros y puede salir bien, a medias o mal, como un plan industrial. Dos a la vez como mucho.
- **El Parlamento** vota, con fecha, las operaciones grandes, crear una empresa grande y quitar una a sus dueños sin pagar. Las demás las decide el Gobierno.
- **Los demás países** también compran, venden, crean, rescatan y dejan caer empresas, más o menos según lo que pesa el Estado en su economía y el dinero que tienen.

**La inversión de otros países (Fase 55)** está en la pestaña **Inversión**.

- **El atractivo del país** va de 0 a 100, con 50 para un país normal. Suma o resta por nueve cosas: impuestos a las empresas, sueldos, energía, formación, comunicaciones, tamaño del mercado, orden, confianza y trato a las empresas (quitarlas sin pagar o cerrar sectores). Se ve punto a punto y se compara con cualquier otro país. Lo que ya había en 2010 no trae ni echa a nadie: solo cuentan los cambios.
- **Si el atractivo baja,** llegan menos empresas, se cierran algunas de las pequeñas y las grandes amenazan más con irse. Si sube, al revés, pero más despacio.
- **Una empresa de fuera busca dónde abrir.** Compara varios países y se ve la probabilidad de cada uno. Se le puede ofrecer suelo preparado, una rebaja de impuestos durante ocho años o dinero; cada empresa valora más una de las tres. Solo se paga si viene. También se puede rechazar. Si viene, tarda entre uno y dos años en abrir.
- **Salir a buscarlas:** una campaña de un año para un sector y una región. Cuesta dinero, venga alguna o no.
- **Una gran empresa que amenaza con irse** tiene nombre, un motivo y un país al que se iría. Si se le da lo que pide, promete quedarse cinco años. Si se va, cierra aquí, su sector pierde lo que hacía y abre allí.
- **Fusiones y compras.** Dos empresas del país quieren unirse, o una de fuera quiere comprar una de aquí. Se puede autorizar (ganan más, pero sobran empleos y suben los precios), autorizar con condiciones (cuatro años sin despedir, sin subir precios y sin irse; puede que renuncien) o impedir (las empresas confían menos). Sin decisión en dos meses, queda autorizada.
- **Cerrar un sector a los de fuera** gusta, sobre todo en defensa, agua, farmacia, transporte y aeronáutica, pero baja la confianza y el atractivo. No se puede cambiar hasta pasado un año.
- **Los demás países** compiten por las mismas empresas, hacen ofertas y autorizan o impiden compras con las mismas reglas.
- **En el mapa,** el emblema de la empresa viaja de un país a otro: en verde si llega, en rojo si se va, en gris si elige otro país. Si pasa al Estado sin pagar o la compra alguien de fuera, se cierra un anillo a su alrededor.

### 6.10 Comercio

- **Bienes comerciables:** recursos (6.8) y productos de cada sector (6.9).
- **Flujos bilaterales** entre países, calculados a partir de los datos de 2010 y, después, de la demanda, los precios, la distancia, los aranceles y las relaciones.
- **Tratados:** libre comercio, unión aduanera, mercado común, unión monetaria (euro), acuerdos de inversión.
- **Herramientas:** aranceles por categoría, cuotas, subvenciones a la exportación, embargos y sanciones (individuales o mediante organizaciones).
- **OMC:** pertenencia y litigios por aranceles abusivos.
- **Indicadores:** balanza comercial, principales socios, dependencia de un proveedor (riesgo).

### 6.10 bis Cómo funcionan los flujos comerciales (Fase 56)

Está en **Economía › Comercio**, en dos pestañas; también se llega desde la ficha de cada país.

- **Socios:** lo que se vende y lo que se compra fuera, y la lista de países, que se ordena por lo que se les vende, por lo que se les compra o por la diferencia. Al elegir un país se ve qué sectores le venden, cuáles se le compran y por qué han cambiado las ventas.
- **De qué depende lo que se vende.** De lo que compran los clientes: si un país entra en crisis, compra menos a todos los que le venden, cada uno según lo que pesa en sus ventas. También de los precios, los costes y la moneda (6.1), y de lo que se haya hecho en cada mercado. Lo que ya es normal deja de contar con los años: solo mueven las cuentas los cambios.
- **Depender de un solo país** (más del 30 % de las ventas) es un riesgo. Se avisa en la pantalla y, cuando un cliente importante compra menos, los asesores lo cuentan y proponen abrir otros mercados.
- **Abrir mercados:** una misión comercial a un país para un sector. Dura un año y puede haber dos a la vez; al mismo país no se vuelve hasta pasados dos años. Se ve antes la probabilidad de que salga bien, a medias o mal, y de qué depende: lo bueno que es el sector propio, si allí hace falta, la distancia, la moneda, los acuerdos, los precios y si ese país está en crisis. Cuesta dinero, salga bien o mal.
- **Lo que se gana en un mercado lo pierden los demás** que venden allí, y se va perdiendo si no se cuida (la mitad en unos ocho años).
- **Seguro para los exportadores,** con tres niveles: ninguno, básico y amplio. El Estado paga una parte de lo que se pierde si los clientes compran menos. Cuesta dinero aunque no pase nada, y solo se cambia cada seis meses.
- **Los demás países** envían misiones, ponen seguros y quitan clientes con las mismas reglas.
- **En el mapa,** la capa «Comercio» une al país seleccionado con sus mayores clientes (azul) y proveedores (ámbar). La línea es más gruesa cuanto más dinero pasa por ella, y las marcas avanzan hacia quien compra. Los demás países se colorean por lo que pesan en su comercio.

### 6.10 ter Contratos, aranceles, tratados y sanciones (Fase 57)

Está en **Economía › Comercio**, en las pestañas «Contratos», «Aranceles» y «Tratados». En todas se ve, antes de decidir, lo que cambiará en las ventas, las compras, la recaudación, los precios, la economía, la popularidad y los sectores que ganan o pierden.

**Contratos de exportación e importación**

- Se elige **un producto, una cantidad al año, un precio fijo y los años que dura.** El otro país acepta, rechaza o hace una contraoferta; también propone los suyos.
- **Solo se vende** lo que hay almacenado, lo que se produce o lo que se prevé producir con las obras y los planes en marcha.
- **El precio queda fijo.** Si el del mundo sube, quien vende deja de ganar y quien compra ahorra; si baja, al revés.
- **Si no hay bastante para cumplir,** se compra fuera lo que falta, más caro, o se paga una multa y baja la confianza de los demás países. Con poca confianza se consiguen menos contratos. Vender lo que hace falta en casa sube los precios.

**Aranceles, cuotas y ayudas a la exportación**

- Se deciden para **seis grupos de productos:** para todos los países, contra uno solo, con una cuota que limita lo que entra o con una ayuda a lo que se vende fuera.
- **Nada es gratis:** un arancel protege a quien produce en casa y da ingresos, pero sube los precios, encarece lo que usan otros sectores y frena la economía con los años. Una cuota protege más y no recauda. Una ayuda cuesta dinero.
- **Los demás responden** con sus propios aranceles, según lo que pierden y la opinión que tienen del país. También se puede denunciar una medida ante la **OMC**: el fallo tarda entre 9 y 15 meses, y quien pierde la retira o acepta un arancel sin poder responder.
- **En una unión aduanera** (la Unión Europea, el Mercosur…) cobran todos lo mismo a los de fuera. Para cambiarlo hay que pedirlo, y se vota a los tres meses: hacen falta el 55 % de los países y el 65 % de la población. Los demás países también proponen.

**Tratados de libre comercio**

- La partida empieza con los que había en 2010. Para uno nuevo se propone **negociar** y se ve la probabilidad de que el otro acepte; también llegan propuestas de otros países, y se puede abrir desde una reunión con su líder.
- **Cinco capítulos:** alimentos, industria, servicios, inversión y normas. Cada uno se abre del todo, en parte o nada, y cada país pide abrir lo que vende bien y cerrar lo que protege.
- **Por rondas,** cada dos meses. Se cierra un capítulo cuando los dos piden lo mismo; si no, el otro puede ceder o no. Si pasan rondas sin avanzar baja su interés y puede levantarse. Aceptar lo que pide lo cierra todo antes, con menos ventajas.
- **Lo vota el Parlamento** a los 45 días, en los países donde se vota; el del otro país también puede rechazarlo. En una unión, el país pide que se negocie y después vota si se firma.
- **Un tratado también tiene perdedores:** los sectores que compiten con el otro país pierden ventas y se deja de recaudar. Romperlo se puede, pero cuesta comercio y opinión durante años.

**Sanciones**

- **Tres niveles:** limitadas (se comercia un 13 % menos), amplias (un 55 % menos) y embargo (casi nada). El embargo corta también el petróleo, el gas y los contratos.
- **Cuestan a los dos.** Se pueden poner por un motivo (sus aranceles, la represión de las protestas) o sin él; sin motivo no se pide nada concreto y no son populares.
- **El sancionado puede ceder,** con más probabilidad cuanto más pierde, o responder con aranceles o sin vender energía. Los demás países y las uniones también sancionan, y pueden sancionar al jugador.

**De quién se depende.** En «Socios» se ve, para cada grupo de productos y para el petróleo y el gas, el país al que más se le compra y qué parte es.

**Lo audiovisual:** iconos de los productos, de los tratados, de las sanciones y del embargo; el sello de la aduana; y la firma del tratado, con las banderas, lo que abre y los votos.

### 6.10 quater El mercado mundial (mejora del comercio, 0.58.1 a 0.58.3)

Está en **Economía › Comercio** (Resumen, Mercado, Contratos, Encargos, Reservas y Socios), **Economía › Política comercial** (Mercados,
Marcas, Aranceles, Exportaciones y Tratados), **Economía › Comercio interior** y **Economía › Rutas y aduanas**.

- **Productos:** 59, en ocho grupos (energía, minerales, alimentos y campo, materiales, industria, tecnología, transporte y
  servicios). Cada sector reparte sus ventas entre sus productos, y cada país es fuerte en los suyos: Brasil en café y soja,
  Francia en vino y aviones, Corea del Sur en barcos y chips.
- **Precio de cada producto:** es el mismo en todo el mundo. Cambia con lo que cuesta producir en su sector, con lo que falta o
  sobra y, un poco, por azar; siempre tiende a volver a lo normal. Se guardan diez años de precios para ver su historia.
- **Cosechas:** una sequía, una ola de calor o de frío, una plaga, unas inundaciones, un huracán o una erupción quitan durante
  meses una parte de la cosecha de un país. Si vende mucho, sube el precio en todo el mundo. En agosto de 2010, la sequía de
  Rusia encarece los cereales.
- **A quién beneficia:** si sube lo que un país vende, gana dinero; si sube lo que compra, paga más y los precios suben dentro. La
  misma mala cosecha es buena para los demás productores.
- **Mercado mundial:** cada producto con su precio, el cambio en un año, su historia, por qué cambia, quién lo vende, quién lo
  compra, el puesto del país, lo que produce, gasta y guarda, y los contratos que tiene. Desde ahí se prepara un contrato.
- **Resumen:** lo que se vende y se compra, los productos y países que más pesan y, como mucho, cuatro cosas que conviene mirar
  (ofertas sin contestar, contratos que acaban o no se cumplen, lo que otro país compraría, lo que llega casi todo de un solo
  país y lo que sube de precio), cada una con su botón. No manda avisos: solo se ve al abrirlo.

**Contratos más completos (0.58.2).** Además del producto, la cantidad, el precio y los años, se acuerda:

- **El tipo de precio:** fijo; el del mundo, con lo que se pacte por encima o por debajo; o con un mínimo y un máximo (10 %).
  Antes de proponer se ve lo que se ganaría con cada uno si el precio del mundo baja o sube un 20 %. Un precio fijo es una
  apuesta: si se equivoca, pierde.
- **La cantidad** puede crecer cada año un 5, un 10 o un 20 %. Se cuenta lo que habrá que entregar el último año.
- **La exclusividad:** mientras dura, ninguno de los dos puede contratar ese producto con otros. Se vende más, pero se depende de
  uno solo.
- **Renovar y cambiar:** desde los seis meses se pueden proponer otras condiciones; si el otro país dice que no, el contrato
  sigue igual. Pesa cómo se ha cumplido hasta entonces. El otro país también ofrece renovar cuando se acerca el final, o pide
  revisar el precio si pierde mucho; si se le dice que no, lo recuerda y puede romper el contrato.

**Concursos (0.58.2).** Se publica lo que se quiere vender o comprar a varios países a la vez. Cuesta dinero y tarda un mes.
Cuantos más se presentan, mejor es el precio; cada país puede ofrecer solo por una parte. Se comparan las ofertas y se escoge una,
o ninguna. Los demás países también convocan los suyos: se ofrece un precio, se ve la probabilidad de ganar, y ganar obliga a
cumplir. Las fechas salen en la agenda.

**Límites a la exportación (0.58.2), en Política comercial › Exportaciones.** Cada producto, menos los servicios y lo que se saca del
subsuelo, se puede vender fuera sin límite, a la mitad o nada.

- A favor: lo que no sale se queda y baja de precio (sobre todo la comida), y gusta si la comida ha subido mucho.
- En contra: se vende menos, el sector produce menos, los productores protestan y los países que más compran lo recuerdan dos
  años; alguno puede responder con otro límite.
- Si el país vende mucho de ese producto, sube en todo el mundo hasta que los demás producen lo que falta (cerca de dos años).
- Los contratos firmados se respetan, y dentro de una unión aduanera se sigue vendiendo.
- Los demás países lo hacen con la comida básica tras una mala cosecha o si sube mucho. En agosto de 2010, Rusia prohíbe vender
  cereales.

**Rutas por mar (0.58.3), en Rutas y aduanas › Rutas.** Lo que se vende y se compra lejos va en barco por el camino más corto; con los
vecinos, casi todo va por tierra. Hay ocho pasos: Suez, Panamá, Ormuz, el golfo de Adén, Malaca, Gibraltar, el Bósforo y los
estrechos daneses. De cada uno se ve qué parte del comercio del país pasa por él y si está abierto, es peligroso o está cortado.

- **Por qué se cortan:** el accidente de un barco (días), la falta de agua en Panamá (meses, y solo en parte), disturbios serios
  en el país dueño, o Irán, que amenaza con cerrar Ormuz si tiene muchas sanciones.
- **Qué hacen los barcos del país:** seguir por ahí y esperar, o dar un rodeo, más largo y más caro. Se ve lo que cuesta y lo que
  llega con cada opción. Si no se decide nada, lo hacen las empresas: rodean cuando el corte va para largo.
- **Lo que se nota:** se vende menos, lo que se compra sube de precio, y lo de los contratos que pasa por ahí llega tarde, sin
  multa. Con Ormuz cerrado falta petróleo y gas en todo el mundo.
- **Peligro:** los piratas del golfo de Adén y los robos en Malaca encarecen el seguro. Los barcos de guerra lo bajan para todos,
  y más para quien los envía; cuestan dinero cada mes. Si se retiran, el peligro vuelve.
- **Ayudar a abrir un paso** cuesta dinero, lo adelanta y mejora la relación con su dueño.
- **Egipto y Panamá** deciden el peaje de su canal, una vez cada seis meses, y si lo amplían. Un peaje más alto cobra más por
  cada barco, pero algunos se van por otro camino y los países que más pasan lo recuerdan. Ampliar cuesta mucho mientras dura la
  obra; después caben más barcos y hay menos accidentes. Panamá ya estaba en obras en 2010.
- Solo se avisa si por el paso va una parte importante del comercio del país; si no, sale en las noticias.

En el mapa, con la capa «Comercio», los barcos van por sus rutas, dan el rodeo o esperan delante del paso cortado. Los pasos cortados
se ven con cualquier capa. La capa «Mercado de un producto» enseña qué países venden o compran más de cada uno.

Los parámetros están en `src/sim/config/rutas.json`.

### 6.10 quinquies Segunda ronda del comercio (0.60.1 a 0.60.3)

**Reservas del Estado (0.60.1), en Comercio › Reservas.** El Estado puede comprar y guardar 17 productos: comida, materias primas para
las fábricas, medicinas, carburantes y chips. El petróleo, el gas y los minerales tienen ya sus propias reservas.

- **Guardar cuesta:** el almacén se paga todos los meses y una parte se estropea, más en lo que dura menos (carne, leche, medicinas).
  Los intermediarios se quedan una parte al comprar y otra al vender, y comprar o vender mucho de una vez mueve el precio del mundo.
- **Se gana** si se compra barato y se vende caro. Al revés, o si el precio no se mueve, se pierde dinero.
- **Se puede sacar al país,** repartido en unos meses y más barato que en el mercado mundial: los precios suben menos mientras dura. Si
  es comida y está cara, gusta; si no ha subido, molesta a quienes la producen.
- **Sirve para cumplir contratos:** lo que falta sale de la reserva, sin quitárselo al país.
- **Órdenes:** comprar si baja de un precio o vender si sube de otro. Se cumplen solas y se avisa.
- Otros países con reservas también compran barato y venden caro.

**Cómo se paga un contrato (0.60.1).** Además de al recibirlo:

- **Por adelantado:** quien compra paga al firmar lo de un año, y lo recupera según llega. Quien vende tiene antes el dinero, pero le
  piden un precio más bajo.
- **A crédito:** quien vende espera un año y después lo cobra todo con intereses, más altos si quien compra va mal de dinero.
- **Con otro producto:** no se mueve dinero. Son dos contratos que valen lo mismo y acaban a la vez. Interesa a los países que van mal
  de dinero; los demás prefieren cobrar.
- **Riesgo:** quien espera ve antes de decidir la probabilidad de que el otro no pague, según la prima de riesgo de ese país, y lo que
  se perdería. Si se rompe el contrato, lo que se debe se paga entero.
- Los demás países también ofrecen contratos de estas formas.

**Grandes encargos (0.60.2), en Comercio › Encargos.** Otros países piden trenes, metros, aviones, barcos, presas, centrales, puertos,
satélites o hospitales, y se presentan empresas de varios países.

- **Quién se puede presentar:** cada país tiene una nota de 0 a 100 en cada tipo, según lo que ya sabían hacer sus empresas en 2010, el
  tamaño de su sector y si tiene una gran empresa. Con 40 basta. Si el sector crece, la nota sube; si se hunde, baja.
- **Quién gana:** cuenta lo que se sabe hacer, la relación entre los dos países, la distancia, el libre comercio, la fama y lo que ayuda
  cada Gobierno. Antes de presentarse se ve la probabilidad de cada país.
- **Lo que puede ofrecer el Gobierno:** una rebaja que paga el Estado, un crédito para el otro país (que puede no devolverse), enseñar
  cómo se hace (gusta, pero crea un rival para siempre) y viajar a presentar la oferta.
- **La obra** dura años. Da ventas y empleo, y mejora a la empresa que la hace. Pueden surgir problemas: los paga el Estado, los paga la
  empresa (pierde solidez y se retrasa) o se pide al otro país que los pague, y puede negarse. Sin decidir a tiempo, sale peor.
- **Fama:** sube al acabar bien y baja con los retrasos o al dejar una obra a medias. Pesa en los encargos siguientes.
- Un embargo para la obra. Los demás países también ganan encargos y venden más con ellos. Con acontecimientos históricos salen algunos de
  la época.

**Marcas (0.60.3), en Política comercial › Marcas.** Cada país tiene una fama de 0 a 100 en los productos que pueden tenerla: vino, ropa,
coches, relojes, turismo… El acero o el cemento no tienen marca.

- **Con más fama** se vende más y más caro, y quien compra acepta mejor los contratos. La fama de 2010 es la de cada país.
- **Se invierte** en tres productos como máximo, con tres niveles. La fama tarda años en subir y baja si se deja de pagar.
- **Sello de calidad:** sube la fama y evita parte de los escándalos, pero encarece el producto.
- **Escándalos:** una intoxicación, un fallo de seguridad o trabajo infantil hunden la fama. Hay que decidir en un plazo si se retira el
  producto, se investiga o se niega. Negarlo es gratis, pero puede no creerlo nadie. Quien vende lo mismo en otro país gana ventas.

**Comercio interior (0.60.3), en Economía › Comercio interior.** De cada 100 dólares que se compran, cuántos se gastan en tiendas de
barrio, en grandes superficies y por internet, comparado con otros países.

- **Si no se cambia nada,** internet crece cada año y quita clientes a las tiendas. Los efectos se miden frente a eso.
- **Tres leyes,** que vota el Parlamento y solo se pueden cambiar una vez al año: horarios, permisos para grandes superficies y normas
  de la venta por internet, con una tasa a los repartos. Abrir más baja los precios y hace crecer el sector, pero cierran tiendas de
  barrio, hay personas que se quedan sin una cerca y sus dueños pueden protestar. Protegerlas hace lo contrario.
- **Antes de votar** se ve dónde se comprará dentro de cinco años, los precios, el empleo y qué opinan quienes compran, las tiendas de
  barrio y sus trabajadores.
- **Ayudas** a las tiendas de barrio, en tres niveles que se pagan cada año.
- **Cadenas de otros países** quieren abrir: se permite, se ponen condiciones (y puede irse) o no se permite, y molesta a su país.

**Aduanas (0.60.3), en Rutas y aduanas › Aduanas.** Solo pasa por ellas lo que se compra fuera de la unión aduanera del país.

- **Contrabando:** no paga impuestos, quita ventas a las fábricas del país y trae inseguridad. Crece con los aranceles y con unos malos
  servicios de Interior.
- **Cuánto se revisa,** en cuatro niveles: más control encuentra más contrabando, pero cuesta dinero, alarga la espera en la frontera y
  se vende menos fuera. Con esperas muy largas hay quejas.
- **Qué se busca más:** drogas (inseguridad), tabaco y alcohol (impuestos) o copias falsas (fábricas). Evita un daño y agrava los otros.
- **Paso rápido** para empresas de confianza: menos espera y algo más de contrabando. **Escáneres:** tardan y cuestan, y mejoran las dos
  cosas.
- **Alijos:** contarlo a la prensa o seguir la pista, que puede perderse. **Sobornos:** investigar, cambiar a toda la plantilla o no
  decir nada, con el riesgo de que se sepa.

Los parámetros están en `src/sim/config/almacen.json`, `src/sim/config/contratos.json` («pagos»), `src/sim/config/encargos.json`,
`src/sim/config/marcas.json`, `src/sim/config/tiendas.json` y `src/sim/config/aduanas.json`.

### 6.11 Sanidad

- **Indicadores:** esperanza de vida, mortalidad infantil, médicos y enfermeros por cada 1.000 habitantes, camas por cada 1.000 habitantes, listas de espera, gasto sanitario (% PIB), cobertura (pública universal / mixta / privada).
- **Personal sanitario:** se forma en las universidades (educación) y puede emigrar si los salarios son bajos.
- **Epidemias y pandemias:** brotes con contagio entre países según el comercio y los viajes. Medidas: vacunación, cuarentenas, cierre de fronteras.
- **Leyes relacionadas:** modelo sanitario, copago, aborto, eutanasia, drogas, tabaco.
- **Efectos:** productividad, población, satisfacción de jubilados y familias, gasto público.

### 6.11 bis Cómo funciona la sanidad (Fase 39)

Está en **Política › Sanidad**, en tres pestañas; también se llega desde el resumen del Ministerio de Sanidad.

- **Situación:** la espera para una operación, la esperanza de vida, la mortalidad infantil, el personal, las camas, los puestos sin cubrir y lo que gastan las familias. Se ve qué alarga o acorta la espera frente a 2010 (calidad, vacantes, camas, cobertura, centros concertados, copago, plan de choque) y una previsión a 1, 5 y 10 años con más o menos dinero, sin tocar el presupuesto.
- **Retrasos:** las listas de espera cambian en meses; el personal y las camas, en años; la esperanza de vida, en muchos años. Con el mismo dinero, la espera crece poco a poco porque la población envejece.
- **Modelo sanitario (ley, con votación a los sesenta días):** qué parte de la población tiene sanidad pública y qué parte de esa atención dan centros concertados. Tres sistemas de partida: público, mixto y privado.
  - Ampliar la cobertura cuesta dinero todos los años, ahorra gastos a las familias, baja la mortalidad y exige más médicos. Quitarla ahorra, empeora la salud y gusta mucho menos de lo que gustó darla.
  - Los centros concertados acortan la espera. Hasta un 30 % ahorran algo; por encima, cuestan más y baja la calidad. Gustan a los empresarios y no a los sindicatos, que pueden convocar una huelga de la sanidad antes de la votación.
  - El copago sigue siendo una tasa del ministerio: frena las visitas y empeora algo la salud.
- **Personal (sin votación, cada tres meses como mucho):** plazas para estudiar, que tardan seis años en dar médicos; incentivo salarial, que evita que el personal se marche; y contratación en otros países, que se nota en meses. Si los sueldos bajan frente a los precios, el personal emigra y quedan puestos sin cubrir. Subir el gasto de golpe también deja puestos vacíos: no hay médicos suficientes.
- **Avisos:** el asesor de sociedad avisa cuando la espera crece un 35 % (antes si es bueno) y propone el plan de choque.
- **Los demás países** amplían la cobertura si les sobra dinero, recurren a los centros concertados o recortan cobertura si les falta, y toman medidas si tienen muchas vacantes.

### 6.11 ter Cómo funcionan las epidemias (Fase 40)

Están en **Política › Sanidad › Epidemias** y en la capa «Contagios» del mapa. El motor las calcula por semanas, por separado para cada país.

- **Cinco enfermedades:** gripe nueva, neumonía vírica, cólera, fiebre hemorrágica y sarampión. Cada una tiene su facilidad de contagio, su letalidad, la gente a la que afecta más y el tiempo que tarda su vacuna (el cólera y el sarampión ya la tienen). Hay brotes pequeños casi todos los años y una pandemia cada bastantes años.
- **Contagio entre países:** pasa antes a los vecinos y a los países que más viajan y comercian. Empieza con más facilidad donde hay más población, peor sanidad y menos prevención.
- **En cada país:** los enfermos crecen mientras cada uno contagia a más de una persona. Quien la pasa o se vacuna queda protegido durante un tiempo. Si los hospitales se llenan, muere más gente y crecen las listas de espera. Los enfermos, el miedo y las restricciones reducen la producción, que se recupera al terminar.
- **Medidas (sin votación, se cambian cuando convenga):**
  - Frenar: restricciones en cuatro niveles (hasta el confinamiento), fronteras en tres, pruebas y rastreo, y campaña de información. Las fronteras cerradas retrasan la llegada, pero apenas sirven con la epidemia dentro; el rastreo solo funciona con pocos enfermos.
  - Hospitales y economía: refuerzo de camas y personal, y ayudas a empresas y trabajadores.
  - Vacunas: pagar la investigación (la adelanta y reserva dosis), parte de la población que se quiere vacunar, pagar más para recibirlas antes y a quién se vacuna primero: mayores (menos muertes), personal sanitario (más camas) o trabajadores (menos contagios).
- **Nada es gratis:** las restricciones cuestan producción y popularidad, y cansan: con los meses se cumplen menos. Cerrar sin contagios molesta; no hacer nada, cuando la gente muere, molesta más.
- **Al terminar** se compara el número de muertes por habitante con el de los demás países: hacerlo mejor que ellos da popularidad y hacerlo peor la quita. Queda en «Epidemias anteriores».
- **Previsión:** antes de aplicar unas medidas se ve lo que cambiaría en un año: enfermos, muertes, hospitales, producción, coste, popularidad y vacunados.
- **Los demás países** deciden según sus hospitales, su riqueza y su rigor, que es distinto en cada uno: unos cierran pronto y otros tarde o nunca.
- **Otros ministerios:** los programas de salud pública, la vacunación, el comité de expertos, la cuarentena y los hospitales de campaña de la Fase 33 también cuentan.
- **Prueba:** con `?prueba=epidemia` en la dirección, la partida empieza con una neumonía en otro continente.

### 6.12 Educación

- **Indicadores:** alfabetización, tasa de escolarización por nivel, abandono escolar, nivel educativo medio, calidad (tipo PISA), universitarios, investigadores.
- **Niveles:** infantil, primaria, secundaria, formación profesional, universidad y posgrado.
- **Recursos:** profesorado, centros, becas, presupuesto.
- **Efectos (con retraso de años):** productividad, investigación, innovación, menor paro estructural, valores sociales y voto.
- **Leyes:** educación obligatoria hasta X años, tasas universitarias, educación religiosa, idioma vehicular (relacionado con las regiones), educación privada y concertada.

### 6.12 bis Cómo funciona la educación (Fase 41)

Está en **Política › Educación**, con tres pestañas, y en la capa «Nivel de los alumnos» del mapa. El motor la calcula cada mes.

- **Situación:** nota de los alumnos (500 es la media de los países ricos), abandono de los estudios, alumnos por profesor, estudios de los adultos e investigadores. Un gráfico enseña, de cada 100 jóvenes, cuántos pasan por cada nivel (infantil, primaria, secundaria, formación profesional y universidad), frente a 2010. Se ven las causas del abandono y lo que pasaría a 5, 10 y 20 años con más o menos dinero.
- **Sistema educativo (ley, se vota a los 60 días):** edad obligatoria (de 10 a 18 años) y parte de los alumnos en centros concertados. Más años en clase bajan el abandono y el paro, pero cuestan dinero y, sin más medios, llenan las aulas. La concertada ahorra hasta un 40 %; por encima cuesta más, baja la calidad y sube la desigualdad. Puede haber huelga de profesores antes de la votación.
- **Profesores y plazas (sin votación, cada tres meses):** profesores de más o de menos, su sueldo, plazas de formación profesional y plazas de universidad. Recortar ahorra dinero, empeora la enseñanza y puede traer una huelga.
- **Tasas universitarias:** siguen siendo una tasa del Ministerio; si suben, menos jóvenes van a la universidad.
- **Acciones del Ministerio:** becas, clases de refuerzo, comedores, contratación de profesores y matrículas congeladas reducen el abandono o llevan a más jóvenes a la universidad mientras están en marcha.
- **Todo tarda.** El abandono cambia en unos tres años y la nota, en siete. Cada año se renueva solo una pequeña parte de los trabajadores (del 2 % al 5 %, según la edad de la población): por eso una reforma apenas se nota en la economía a los cinco años y se nota mucho a los veinte. Un recorte funciona igual: ahorra ahora y se paga después.
- **Efectos a largo plazo:** los años de estudio de los trabajadores cambian la producción; los jóvenes sin secundaria, el paro y la desigualdad; los titulados y la calidad de la ciencia, los investigadores, que mejoran el servicio del Ministerio de Ciencia.
- **Los demás países** recortan profesores o amplían la concertada con malas cuentas, y suben la edad obligatoria, abren plazas o contratan con buenas.

### 6.13 Trabajo, pensiones y Seguridad Social

- **Mercado laboral:** salario mínimo, salario medio, jornada máxima, tipo de despido (indemnización), contratación temporal, convenios colectivos y poder sindical.
- **Prestaciones:** desempleo (cuantía y duración), renta mínima, dependencia, maternidad y paternidad.
- **Pensiones:** sistema de reparto o capitalización, edad de jubilación, cálculo de la pensión y fondo de reserva. Sostenibilidad según la pirámide de edad.
- **Huelgas:** generales o sectoriales, convocadas por sindicatos según la satisfacción y las reformas; paralizan sectores durante días.

### 6.13 bis Mercado laboral (Fase 37)
Motor en `src/sim/laboral.ts` y `ley-laboral.ts`; parámetros en `config/laboral.json`.

- **Cada país empieza con su ley de 2010:** nueve medidas, según su nivel de renta y con las suyas propias en unos cincuenta países. Solo cuenta lo que se cambia: con la ley de 2010 no pasa nada.
- **Contratos y salarios:** salario mínimo (frente al medio), jornada máxima, indemnización por despido, contratos temporales permitidos y trabajadores con convenio.
- **Prestaciones:** cuantía y duración de la prestación por desempleo, renta mínima y atención a la dependencia (las plazas se abren poco a poco).
- **Nada es gratis:**
  - **Salario mínimo:** sube los salarios bajos y baja la desigualdad. Hasta un 42 % del salario medio no destruye empleo; desde ahí, el paro sube cada vez más. Parte del coste pasa a los precios y parte la pagan las empresas.
  - **Jornada más corta:** reparte algo de empleo y se produce menos.
  - **Despido barato y contratos temporales:** baja el paro en épocas normales, pero una crisis lo sube más, se forma menos a los trabajadores y baja la fuerza de los sindicatos.
  - **Convenios:** suben los salarios y la fuerza de los sindicatos; cuestan a las empresas y algo de empleo.
  - **Prestaciones:** bajan la desigualdad y sostienen a los hogares; se pagan cada año y suben un poco el paro.
  - Donde mucho empleo es informal, la ley llega a menos trabajadores y hace menos.
- **La ley:** se preparan los cambios, se ve lo que harían en dos años y cómo se votaría, y se presenta: se vota a los 45 días (o se aprueba por decreto). Hay que esperar seis meses entre una y otra.
- **Sindicatos y empresarios:** su opinión del Gobierno cambia mientras dura la ley, y casi nunca en el mismo sentido. Una reforma que molesta a los sindicatos puede acabar en huelga general.
- **Pactarla (decisión del jugador):** la ley preparada se puede llevar a una reunión con los sindicatos o con los empresarios. Pactada, tiene más votos y más apoyo; con los sindicatos, además, no hay huelga por ella. El pacto vale seis meses; si se presenta otra ley que les gusta menos, se rompe, y cuesta su opinión y la palabra del Gobierno.
- **Pantalla «Economía › Trabajo › Ley laboral»** (con acceso desde el Ministerio de Trabajo): salarios, parados y fuerza de los sindicatos; las nueve medidas; el efecto previsto en dos años, y, con una ley preparada, la opinión de los sindicatos y los empresarios, la probabilidad de pactarla y el riesgo de huelga.
- **Audiovisual:** siete iconos de las medidas laborales y una escala con el salario mínimo, los bajos y el medio, con la zona en la que subir el mínimo destruye empleo; con una ley preparada, las marcas se mueven a donde llegarían.
- **La IA** reforma según su situación (paro alto, cuentas malas, poca popularidad o cuentas sanas), rara vez presenta leyes sin votos y, con una mala Presidencia, a veces se equivoca.

### 6.13 ter Pensiones y huelgas (Fase 38)
**Pensiones (tarea f38-t1; motor en `src/sim/pensiones.ts` y `ley-pensiones.ts`, parámetros en `config/pensiones.json`):**

- **Cada país empieza con su sistema de 2010:** edad de jubilación, pensión frente al último salario, mayores con pensión, parte de las cotizaciones que va a cuentas de los trabajadores y fondo de reserva. Sin reformas no cambia nada: el gasto sigue a la población y a lo que suban las pensiones cada enero.
- **Una reforma con cinco medidas,** que se vota a los 60 días (o se aprueba por decreto; una al año):
  - *edad de jubilación:* cambia unos cuatro meses cada año. Más tarde, hay menos pensionistas y más trabajadores, pero con mucho paro no todos encuentran empleo;
  - *pensión al jubilarse:* solo para quienes se jubilen desde ahora, así que el ahorro o el gasto llegan despacio;
  - *mayores con pensión:* la cobran más personas, baja la desigualdad y se paga cada año. Cuenta sobre todo en los países pobres;
  - *cuentas de los trabajadores (capitalización):* esa parte de las cotizaciones deja de pagar las pensiones de hoy, y la pone el Estado. Con los años, el Estado paga menos y las empresas tienen más ahorro para invertir, pero la pensión depende de la bolsa;
  - *fondo de reserva:* se llena con una parte de los ingresos y se saca hasta que se acaba. Rinde un 2 % al año por encima de los precios.
- **Satisfacción de los mayores (de 0 a 100; 50 en 2010):** depende de lo que se puede comprar con la pensión, de la edad de jubilación, de cuántos la cobran y de la sanidad. Da o quita popularidad cada mes, según la parte de la población que son.
- **Sindicatos y empresarios** no opinan lo mismo, y la reforma se puede pactar con ellos como la ley laboral (6.13 bis). Sin pacto, una que molesta a los sindicatos puede acabar en huelga general.
- **Pantalla «Economía › Trabajo › Pensiones»:** pensionistas, pensión media, trabajadores por pensionista, satisfacción de los mayores, fondo y saldo; las cinco medidas, y los próximos veinte años con la reforma y sin ella (gráfico y tabla).
- **La IA** retrasa la jubilación si las pensiones pesan mucho y las cuentas no salen, las sube si ha perdido el apoyo y ahorra si le sobra. Con las cuentas mal las congela un año; si ya lo hizo el anterior, suben la mitad que los precios.

**Huelgas (tarea f38-t2; motor en `src/sim/huelgas.ts`, parámetros en `config/huelgas.json`):**

- **Se convocan con fecha,** entre dos semanas y un mes antes, y salen en la agenda. Son generales o de un sector: transportes, sanidad, educación, industria, energía o campo. Como mucho hay dos convocadas a la vez y, entre dos que no son por una ley, pasan al menos dos meses y medio.
- **Por qué:** una ley laboral, una reforma de las pensiones u otra medida que molesta a los sindicatos; sueldos que pierden frente a los precios; recortes en un servicio público; mucho paro, o una mala relación con el Gobierno. Las que son contra una ley se hacen antes de que se vote y, si la siguen muchos, le quitan votos.
- **Seguimiento:** depende de la fuerza de los sindicatos, del malestar del país y del motivo. De quienes la siguen se descuentan los servicios mínimos, y lo que queda es la actividad que para: daña la economía, quita popularidad y empeora el servicio de ese sector.
- **Antes del día se puede (decisiones del jugador, 25/12/2026):**
  - *ceder:* retirar la ley, subir los sueldos del sector para siempre o dar ayudas una vez. Se desconvoca, y molesta a los empresarios;
  - *reunirse con los sindicatos:* un acuerdo de paz social desconvoca todas; el pacto de una ley, la suya;
  - *servicios mínimos:* con más, para menos el país y los sindicatos se molestan. Donde hay Parlamento, por encima del 50 % un tribunal los puede anular;
  - *campaña de opinión:* cuesta dinero y puede salir bien o mal, sobre todo según la popularidad;
  - *prohibirla:* cuesta popularidad (más donde hay Parlamento) y la relación con los sindicatos. A veces se hace igual, con menos seguimiento y riesgo de disturbios.
- **El día de la huelga** se puede responder como a cualquier protesta (negociar, ceder, reprimir o esperar).
- **Pantalla «Economía › Trabajo › Huelgas»:** fuerza y opinión de los sindicatos, riesgo de huelga en un año, las convocadas con lo que pararían y sus opciones, y las últimas.
- En los demás países las huelgas ocurren sin convocatoria, según las mismas causas.

### 6.14 Sociedad, grupos sociales y opinión pública

**Demografía:** población por grupos de edad (pirámide), natalidad, mortalidad, migración (entrada y salida, según la renta, la seguridad y las leyes), urbanización y población por región.

**Grupos sociales** (cada ciudadano pertenece a varios, con un peso estimado según los datos del país):
Trabajadores · Clase media · Empresarios · Funcionarios · Jubilados · Jóvenes · Estudiantes · Parados · Agricultores · Religiosos · Laicos · Ecologistas · Militares y fuerzas de seguridad · Inmigrantes · Minorías étnicas o lingüísticas · Regionalistas o nacionalistas · Clase alta.

**Cada grupo tiene:** tamaño, satisfacción (0–100), prioridades (qué temas le importan y cuánto), ideología media y capacidad de movilización.

**Opinión pública**
- Popularidad del gobierno y del líder, valoración de cada ministro.
- **Temas de preocupación** (paro, economía, corrupción, sanidad, inmigración, seguridad, vivienda, territorio…), con un peso cambiante según la situación.
- **Medios de comunicación:** libertad de prensa, medios públicos y privados, propaganda (en regímenes autoritarios).
- **Protestas:** manifestaciones, huelgas, disturbios y revueltas, según la satisfacción y la movilización. Gestión: diálogo, concesiones, policía, represión (con consecuencias internas e internacionales).
- **Estabilidad del régimen:** combina legitimidad, apoyo del ejército, satisfacción, economía y represión. Si es muy baja: golpe de Estado, revolución o guerra civil.

**Cómo funcionan los grupos (v0.64.0), en Política › Sociedad.**

- **Lo contentos que están (0–100):** se parte de 50 y cada tema que les importa suma o quita, por cómo va (la «nota» del tema, de −50 a
  50) y por lo que ha cambiado hace poco. Los 34 temas se miden con lo que ya hay en el juego: paro, sueldos, precios, impuestos,
  servicios, pensiones, vivienda, leyes, corrupción, cuentas del Estado… A lo que dura mucho, el grupo se acostumbra.
- **Cuántos son:** salen de la población, el empleo, los estudios, la edad de jubilación, la inmigración, la desigualdad y la cohesión
  entre regiones. Una persona puede estar en varios grupos.
- **Lo que hacen:** por debajo de 42 puntos están descontentos y por encima de 60, contentos. Trabajan mejor o peor, consumen o invierten
  más o menos, dan mejor o peor servicio, se van del país o suman malestar a las protestas y huelgas. Lo malo se nota más que lo bueno.
- **Popularidad:** la media de los grupos, según cuántos son y su capacidad para movilizarse, mueve la popularidad hasta 14 puntos.
- **Quién gana y quién pierde:** se ve antes de decidir en los impuestos, los presupuestos y las leyes de trabajo, pensiones, familias,
  migración, sanidad y educación.
- **Qué hacer por un grupo:** una **reunión** (ocupa un día y puede salir mal), un **pacto** (mejorar un tema antes de una fecha, con tres
  niveles; no cuesta dinero, pero si no se cumple el grupo lo recuerda dos años), una **ayuda** en dinero (cuesta según cuántos son; gusta
  enseguida y se olvida; repetida cuenta la mitad) o una **campaña** (barata, y con un grupo muy descontento puede sentar peor). A los
  grupos de ideas contrarias les molesta. Los demás países también lo hacen, y no siempre cumplen.

Los parámetros están en `src/sim/config/grupos.json` y `temas-sociales.json`.

**Cómo funciona la opinión pública (v0.65.0), en Política › Sociedad.**

- **Lo que preocupa:** 20 temas que juntan los 34 que miran los grupos. Cada persona nombra tres. Un tema se nombra más si va mal, si
  empeora, si sale en las noticias (escándalos, epidemias, cierres de empresas, huelgas…) o si el Gobierno habla de él; lo que ya preocupa
  a muchos se contagia.
- **Para qué sirve:** lo que más preocupa pesa más en lo contentos que están los grupos (entre la mitad y algo más del doble que en 2010),
  y lo demás, menos.
- **El líder:** tiene su popularidad y su carisma. Si gusta más de lo normal frente a su Gobierno, tira de él (hasta 6 puntos); también
  cambia la probabilidad de que salgan bien las reuniones, las campañas y los discursos.
- **Los ministros:** la nota de 0 a 10 es su imagen. Cambia con lo que llevan, su preparación y los escándalos. La media, que cuenta más a
  quien lleva lo que más preocupa, mueve la popularidad hasta 5 puntos.
- **Hablar de un tema:** un discurso para destacarlo, defender lo hecho o quitarle importancia. Va en la agenda, ocupa un día y hay que
  esperar dos meses para otro. Es más difícil cuanto peor va el tema. Se nota cinco meses.

Los parámetros están en `src/sim/config/opinion.json`.

### 6.14 bis Población y migraciones (Fase 35)
**Población (tarea f35-t1; motor en `src/sim/demografia.ts` y `poblacion.ts`, parámetros en `config/demografia.json`):**
- Cada país tiene su población por sexo y grupos de cinco años (0–4 a 75–79, y 80 o más), con los datos de 2010 de la ONU: edades, hijos por mujer, nacimientos, muertes, esperanza de vida, migración y de dónde proceden los inmigrantes.
- **Cada mes:** nacen según las mujeres de 15 a 49 años y los hijos por mujer; mueren según la edad; una parte de cada grupo cumple años y pasa al siguiente; y llegan o se van, sobre todo, personas jóvenes.
- **Hijos por mujer:** bajan poco a poco, deprisa donde son muchos (hacia 1,15). Cada punto de paro por encima del de 2010 los baja un 0,8 %. Se notan con retraso: la mitad del cambio llega en año y medio.
- **Mortalidad:** con la sanidad de 2010 baja un 1,4 % al año; por cada punto de calidad que se pierde, 0,12 puntos menos (con mala sanidad, sube y se vive menos).
- **Qué cambia:** los trabajadores disponibles (con ellos, lo que la economía puede producir), los pensionistas (el gasto en pensiones) y los usuarios de la sanidad (sobre todo, mayores) y de la educación (jóvenes): con más usuarios, el mismo dinero da peor servicio. Sustituye al crecimiento fijo de cada nivel de renta.
- **Comprobado:** diez años simulados dan la población de 2020 con menos de un 5 % de diferencia en los países de más de 40 millones de habitantes (salvo en Turquía, Pakistán y Tanzania, entre un 6 y un 7 %; en Turquía, por los refugiados de Siria, que en la partida pueden no llegar).
- **Pantalla «Política › Población»:** cifras del año, pirámide de edades de ahora, de 2030 y de 2050 (con la de ahora marcada), una tabla de lo que habrá si todo sigue igual (habitantes, trabajadores, mayores, pensiones, uso de la sanidad y alumnos), lo que cambia en un año y su evolución.

**Migración (tarea f35-t2; motor en `src/sim/migracion.ts` y `ley-migracion.ts`, parámetros en `config/migracion.json`):**
- **Quién se mueve:** cada mes, de cada país se va más gente si sube el paro, baja la renta o empeora la seguridad, y llega más a donde se vive mejor y hay empleo. Lo que llega a unos países sale de otros: el mundo cuadra siempre. En enero de 2010 las cifras son las reales de cada país.
- **Cómo entran:** con visado de trabajo (hasta donde las empresas ofrezcan empleos), por familia y estudios, con asilo o sin permiso. Si un país cierra, una parte prueba en los demás y otra entra sin permiso.
- **Ley de migración, con cinco palancas y una medida única:** entradas al año, parte con visado de trabajo, asilo aceptado, dinero para la integración, expulsiones al año y regularización (del 25 %, el 50 % o todas las personas sin permiso). Donde hay Parlamento se vota a los 45 días; donde no, se aprueba por decreto. Entre una ley y la siguiente pasan seis meses.
- **Efecto previsto en dos años,** calculado con las mismas reglas de la partida: llegadas, trabajadores, paro, economía, ingresos, gasto, saldo, sanidad, personas sin permiso, convivencia y popularidad, con la ley y sin ella.
- **Ninguna opción es gratis:** abrir da trabajadores e ingresos donde hay empleo, y paro donde no lo hay; cerrar gusta con mucho paro, pero deja menos trabajadores y más personas sin permiso; regularizar da cotizaciones y atrae más entradas sin permiso; expulsar e integrar cuestan dinero.
- **Convivencia (de 0 a 100):** baja con llegadas muy rápidas, paro, muchas personas sin permiso, poco dinero para la integración y expulsiones masivas, y se recupera cuando la población se acostumbra. Si es mala, quita popularidad cada mes y da motivos para protestar.
- **La IA** cierra con una crisis o mala convivencia, abre si le faltan trabajadores y a veces se equivoca, sobre todo con una mala Presidencia.
- **Pantalla «Política › Población › Migración»:** cifras del año, palancas con su efecto al lado, probabilidad de la votación, cómo entran y de dónde proceden.

**Medidas de población (tarea f35-t3; motor en `src/sim/familias.ts` y `ley-familias.ts`, parámetros en `config/familias.json`):**
- **Una ley de familias con cinco medidas,** que se vota como la de migración (a los 45 días, o por decreto donde no hay Parlamento; una cada seis meses):
  - *ayuda por hijo:* un pago al mes por cada menor de 15 años. Los nacimientos suben despacio, el gasto crece con ellos y, con la inflación, la misma cantidad vale menos;
  - *permiso de nacimiento:* semanas pagadas. Más nacimientos; hasta unas 30 semanas más madres siguen en su empleo, y a partir de ahí faltan trabajadores. Baja la confianza de las empresas;
  - *plazas de guardería:* se abren poco a poco (0,75 puntos al mes). Más nacimientos y más padres y madres que trabajan;
  - *planificación familiar:* solo en los países con más de 2,3 hijos por mujer. Bajan los nacimientos, los alumnos y, con los años, los que buscan trabajo; una parte de la población se opone;
  - *ayuda para volver:* un pago a cada emigrado que regresa. Vuelven con formación, pero solo si hay empleo; con mucho paro, la medida molesta.
- **Lo de 2010 ya está en los presupuestos:** sin decisiones no cambia nada. Solo se paga lo que se añade; quitar ahorra dinero, pero nacen menos niños y molesta más de lo que gustó dar.
- **El Parlamento mira las cuentas:** cuanto más cuesta la ley frente a los ingresos, y más déficit hay, menos votos.
- **Efecto previsto** en dos años (con las reglas de la partida) y en 2030 y 2050 (nacimientos, habitantes, alumnos, trabajadores, pensiones y coste).
- **La IA** da ayudas si nacen pocos niños y tiene las cuentas sanas, amplía la planificación familiar si nacen muchos y recorta con un déficit alto; una mala Presidencia recorta a veces sin motivo.
- **Pantalla «Política › Población › Familias»,** con el mismo diseño que la de Migración.

**Refugiados (tarea f35-t4; motor en `src/sim/refugiados.ts`, parámetros en `config/refugiados.json`; fronteras de cada país en `config/vecinos.json`, sacadas del mapa del juego):**
- **Quién huye:** cada mes, tras una catástrofe, una crisis alimentaria, un estallido o unos disturbios de intensidad 4 o 5, o donde la seguridad es muy baja. Más cuanto más pobre e inseguro es el país; en los muy grandes, casi todos van a otra región. Son unas 25 oleadas al año en todo el mundo.
- **A dónde van:** la mitad a los países vecinos; un tercio a donde ya viven compatriotas suyos; el resto, a donde más asilo se pide. Lo que un país no acepta va a los demás: nadie aparece ni desaparece.
- **La decisión:** si llegan muchos al país del jugador (más cuanto más grande es, y como mucho una vez cada nueve meses) sale un aviso que no para la partida, con doce días para decidir y las cifras de cada opción:
  - *acoger a todos:* trabajadores dentro de dos años y mejor opinión de los países que reciben a los demás; cuesta más y baja la convivencia;
  - *fijar un cupo,* del 10 al 90 %: un término medio, el que mejor suele aceptarse;
  - *cerrar la frontera:* cuesta poco, pero parte entra sin permiso y los otros países lo recuerdan dos años;
  - *pagar a un país más pobre para que los acoja:* se ve la probabilidad de que acepte, según la opinión de su líder; si se niega, se aplica la ley de migración.
- **Sin decidir a tiempo,** o si llegan pocos, se aplica la ley de migración: se acepta la parte del asilo y otra entra sin permiso.
- **Después:** la acogida cuesta cada mes menos durante tres años; encuentran trabajo poco a poco (más con integración) y cada mes vuelve una parte.
- **La IA** acoge, fija un cupo o cierra según lo que moleste en el país; los países pobres casi nunca pueden cerrar.

**Acuerdos migratorios (tarea f35-t4; motor en `src/sim/acuerdos-migratorios.ts`, parámetros en «migratorios», en `config/reuniones.json`):**
- Se piden en una reunión con el líder de un país del que viene gente, a cambio de dinero, de otra promesa o de **más visados** (subir un 10 % las entradas con permiso en un año: hay que aprobar la ley). Se firman unas semanas después, como los comerciales, y duran dos años.
- **Vigilar sus fronteras:** entran menos personas sin permiso, según cuántas vienen de allí; si hay una huida, ese país retiene a la mitad.
- **Enviar trabajadores:** llegan con contrato, además de los que permite la ley, hasta los empleos que ofrecen las empresas. Con mucho paro no hay nada que pedir.
- Entre los países europeos con libre circulación no hay nada que acordar.
- **Pantalla:** en «Migración», los refugiados que se acogen, lo que cuestan y, de cada país con el que se puede acordar algo, lo que traería, la probabilidad sin nada a cambio y el botón para reunirse.

**Audiovisual (tarea f35-t4):** «Ver cómo cambia» pasa la pirámide de edades por todos los años hasta 2050; los que huyen se ven en el mapa con una línea hacia cada país y la cifra; el puesto fronterizo de la ventana cambia con lo que se decide; iconos de refugiados, familia y nacimientos, y cuatro sonidos.

### 6.14 ter Las regiones de cada país (Fase 36)

Los 203 países con regiones reparten entre ellas su población. De cada región se sabe cuántos viven en ella, su renta frente a la media del país y la parte que vive en ciudades. **La suma de las regiones es siempre la población del país.**

**Cada mes:**
- Lo que nace y muere se reparte según los habitantes; los que llegan de otros países van más a las regiones con más renta.
- La gente cambia de región hacia las que tienen más renta y más ciudad, más deprisa en los países con menos renta. Una región que ya ha crecido mucho atrae menos (vivienda, servicios llenos).
- Las ciudades crecen, y más deprisa cuanto más crece la economía.
- El paro de cada región depende de su renta; la media es la del país.

**A dónde va la inversión pública.** Una palanca de −100 (concentrar en las grandes ciudades) a +100 (repartir por las regiones con menos renta). Cambia poco a poco, un 8 % al mes.
- **Concentrar:** la economía crece algo más hasta que la diferencia entre regiones ha subido un tercio; a cambio, las regiones con menos renta se vacían, la vivienda se encarece, hay más desigualdad y baja la cohesión.
- **Repartir:** las rentas se acercan, se va menos gente y sube la cohesión; a cambio, la economía crece algo menos.
- Lo critican las regiones que salen perdiendo, según cuánta gente vive en ellas.

**Plan para una región.** Empresas, ayudas y obras durante cuatro años, en tres tamaños (1,2 %, 2,5 % y 4,5 % al año de lo que produce la región), tres a la vez como mucho.
- Da empleos mientras dura, sube la renta de la región y se va menos gente (o vuelve).
- Lo que se aprovecha depende de la administración territorial: con una mala, dos tercios del dinero se pierden.
- Gusta en la región y se critica en las demás, más si la región ya tiene una renta alta.
- Al acabar se van los empleos que pagaba el Estado y queda lo que la región ha crecido. Retirarlo antes cuesta popularidad.

**Cohesión territorial** (de 0 a 100; 50, como en 2010): sube si las rentas se acercan, si las regiones pierden menos gente, si se reparte la inversión y con los planes. Mueve la popularidad cada mes, la desigualdad y la opinión de los presidentes de las regiones.

**Pantalla (Política › Regiones):** cifras del territorio; mapa de las regiones por población, renta o paro; la región elegida, con su plan y lo que cambiaría en cuatro años; la palanca de la inversión, con su efecto en ocho; y la tabla de todas. En el mapa del mundo hay una capa de cambio de población desde 2010, y las de riqueza, población y densidad usan los habitantes de ahora, también en la ficha de cada región.

**Audiovisual (tarea f36-t3):** los movimientos entre regiones se ven en el mapa con líneas de puntos que van de la que pierde gente a la que la gana, más gruesas cuanta más gente se mueve: en el mapa pequeño de la pantalla y, con la capa de cambio de población, en el mapa del mundo, con lo que gana cada región al año. «Ver diez años» hace pasar los años en el mapa pequeño con la inversión como está en la palanca. Iconos del reparto, de los planes y del movimiento, y tres sonidos.

**La IA** cambia el reparto si las regiones están descontentas o si la economía no crece, y ayuda a la región que más gente pierde si sus cuentas lo permiten.

### 6.15 Partidos, parlamento y elecciones

**Ideología en 4 ejes** (de −100 a +100):
1. **Económico:** intervencionismo ↔ libre mercado
2. **Social:** progresista ↔ conservador
3. **Autoridad:** libertario ↔ autoritario
4. **Territorial:** centralista ↔ descentralizador/independentista

**Partidos:** nombre real (en unos 40 países con datos detallados; genéricos en el resto), siglas, color, líder (carisma, competencia, edad), ideología, base social (qué grupos les votan), financiación, militantes, escaños, ámbito (nacional o regional). Pueden fundarse, fusionarse, dividirse o ilegalizarse.

**Regímenes políticos:** parlamentario, presidencial, semipresidencial, monarquía parlamentaria, monarquía absoluta, partido único, junta militar, teocracia. Cada uno define quién gobierna, si hay elecciones y qué poderes tiene el jugador.

**Parlamento**
- Desde la v0.25.0 (Fase 24) vota los impuestos, sin partidos todavía: una sola cámara con los escaños de 2010 (sección 6.3).
- Una o dos cámaras, con escaños por partido.
- **Tramitación con plazos (petición del jugador del 22/12/2026; Fase 69):** nada se vota al momento. Una propuesta se registra, se debate y se vota en una fecha fijada, que se ve en «Decisiones pendientes». Hasta ese día los apoyos pueden cambiar por lo que pase en el país y el Gobierno puede retirarla. Cuánto dura cada paso, si hay vía de urgencia y qué ocurre con los decretos se decide con el jugador en el plan de la fase. Hasta entonces, los impuestos se votan al momento (v0.25.0).
- **Votaciones de leyes y presupuestos:** cada diputado vota según su partido, su ideología, la presión de su base y los acuerdos. El jugador negocia apoyos (concesiones, cargos, inversiones en regiones).
- **Coaliciones:** gobierno en coalición o en minoría con apoyos puntuales.
- **Moción de censura** (incluida la constructiva), **cuestión de confianza**, **disolución** y elecciones anticipadas.

**Elecciones**
- Sistemas: proporcional (D'Hondt, Sainte-Laguë), mayoritario uninominal, a dos vueltas, mixto y presidencial. Barrera electoral y circunscripciones (por región).
- **Voto:** cercanía ideológica a cada grupo + gestión del gobierno (economía, paro, escándalos) + carisma del líder + campaña + voto útil.
- **Campaña:** presupuesto, mítines por región, debates televisados, promesas (que luego se recuerdan).
- **Encuestas** semanales con margen de error.
- Elecciones **regionales** en los países con regiones autónomas, que afectan al poder territorial.

### 6.16 Leyes y constitución

**Cada ley tiene:** identificador, nombre, categoría, opciones o niveles (p. ej. "pena de muerte: abolida / solo delitos militares / vigente"), mayoría necesaria (simple, absoluta, constitucional, referéndum), coste de aplicación, efectos (modificadores en variables), reacción de cada grupo social y de otros países, y requisitos.

**Categorías y ejemplos** (objetivo: unas 150 leyes al llegar a la v1.0):

| Categoría | Ejemplos |
|---|---|
| Constitución y Estado | Forma de Estado, sistema electoral, límite de mandatos, modelo territorial (unitario / autonómico / federal), referéndums, independencia judicial |
| Derechos y libertades | Libertad de prensa, de reunión, de culto, control de internet, matrimonio igualitario, aborto, eutanasia, pena de muerte |
| Economía | Independencia del banco central, régimen de moneda, regulación bancaria, control de precios, regla de gasto |
| Trabajo | Salario mínimo, jornada, despido, sindicatos, huelga |
| Social | Pensiones, prestaciones, renta básica, vivienda, alquiler |
| Sanidad y consumo | Modelo sanitario, drogas, tabaco, alcohol |
| Educación | Escolarización obligatoria, tasas, lengua vehicular |
| Interior y justicia | Policía, prisiones, armas, inmigración, asilo, antiterrorismo, estado de excepción |
| Defensa | Servicio militar, presupuesto mínimo, armas nucleares, exportación de armas |
| Medio ambiente | Emisiones, energía nuclear sí o no, protección de espacios |
| Territorial | Lenguas cooficiales, competencias regionales, financiación regional, derecho de autodeterminación |

**Constitución:** algunas leyes son constitucionales y requieren mayorías reforzadas o referéndum. En regímenes autoritarios, el jugador puede gobernar por decreto, con más riesgo de inestabilidad e imagen internacional negativa.

### 6.17 Independentismo y regiones

**Regiones:** cada país se divide en regiones (admin-1 de Natural Earth, agrupadas si son demasiadas). Cada región tiene población, economía, infraestructuras, partidos regionales e indicadores propios.

**Variables territoriales por región**
- **Identidad propia** (0–100): lengua, historia, cultura diferenciada.
- **Apoyo a la independencia** (% de la población).
- **Nivel de autonomía:** centralizada → descentralizada → autonomía amplia → federal → confederal.
- **Agravios:** inversión pública recibida frente a impuestos pagados, represión, desprecio a su lengua, sentencias judiciales.
- **Partidos regionalistas e independentistas** y su fuerza en las elecciones regionales.
- **Apoyo exterior:** países que apoyan o rechazan la secesión.

**Acciones del gobierno central:** transferir competencias, mejorar la financiación, reconocer la lengua, diálogo y negociación, autorizar un referéndum pactado, intervenir la autonomía (suspensión temporal), ilegalizar partidos, represión policial.

**Evolución posible**
1. Aumento de tensión → manifestaciones y victorias independentistas en elecciones regionales.
2. Referéndum (pactado o unilateral).
3. **Independencia pactada:** se crea un **nuevo país en el mapa**, que hereda su parte de población, deuda, ejército, infraestructuras y recursos.
4. **Declaración unilateral:** crisis constitucional, reconocimiento internacional parcial, posible intervención o conflicto.
5. **Insurgencia o guerra de secesión** en casos extremos.

El jugador también puede **apoyar movimientos independentistas en otros países** para desestabilizarlos.

**Movimientos activos en 2010 (lista inicial):** Cataluña, País Vasco, Escocia, Flandes, Quebec, Córcega, Padania, Tirol del Sur, Groenlandia, Nueva Caledonia, Kurdistán (Irak, Turquía, Siria, Irán), Sudán del Sur, Tíbet, Xinjiang, Chechenia, Cachemira, Mindanao, Papúa Occidental, Bougainville, Sáhara Occidental, Somalilandia, Transnistria, Abjasia, Osetia del Sur, Nagorno Karabaj, Kosovo (reconocimiento parcial), Chipre del Norte, Palestina, Taiwán (estatus especial), Biafra, Cabinda, Santa Cruz (Bolivia).

### 6.18 Tecnología e investigación

**Integración con los árboles tecnológicos del jugador**
- **10 ramas:** Energía · Espacio · Biotecnología y Medicina · Redes y Computación · Industria y Robótica · Recursos y Extracción · Transporte e Infraestructura · Militar · Agricultura · Medio Ambiente. *(Confirmar si Agricultura y Medio Ambiente son dos ramas o una.)*
- Unas **2.500 tecnologías** con niveles 1–12, cada una con: prerrequisitos, recursos, dinero, personal, instalaciones o infraestructura necesarias y tiempo.
- **Origen:** documentos `.docx` del jugador (formato de `01_Energia.docx`) en `/fuentes/arboles/`. Un script los convierte a `/public/data/tecnologias/*.json` y valida que no haya prerrequisitos rotos ni ciclos.
- **Árbol con fecha de 2006 y partida en 2010:** cada país empieza con las tecnologías de 2006–2010 ya investigadas según su nivel tecnológico real (estimado a partir de I+D, patentes y PIB per cápita). Los países punteros tienen todo lo de 2010; los menos avanzados, solo una parte.

**Investigación**
- **Puntos de investigación** por rama, según gasto en I+D (público y privado), investigadores (educación), centros de I+D, universidades y cooperación internacional.
- El jugador elige **prioridades por rama** y una **cola de proyectos**. Los proyectos consumen dinero, personal y recursos y exigen las instalaciones necesarias.
- **Difusión:** las tecnologías se abaratan cuando otros países ya las tienen. Se pueden comprar licencias, cooperar o conseguir por espionaje.
- **Efectos:** desbloquean edificios, unidades militares, leyes, sectores y mejoras de productividad, eficiencia energética, sanidad, etc.

### 6.19 Diplomacia y organizaciones internacionales

- **Relaciones bilaterales** de −100 a +100, según ideología, comercio, historia, alianzas, incidentes y ayudas (hechas: v0.59.0).
- **Acciones:** abrir o cerrar embajadas, visitas oficiales, cumbres, tratados (comercio, defensa mutua, no agresión, cooperación tecnológica o energética, extradición), ayuda al desarrollo, préstamos, sanciones, expulsión de diplomáticos, reconocer o no a un Estado, mediar en conflictos (hechas: v0.60.0).
- **Organizaciones (estado de 2010):** ONU (Asamblea y Consejo de Seguridad con veto), UE, OTAN, OTSC, Unión Africana, ASEAN, Mercosur, OEA, Liga Árabe, OPEP, OCS, G8, G20, BRIC, FMI, Banco Mundial, OMC.
  - Votaciones (resoluciones de la ONU, sanciones, adhesiones) y requisitos de entrada (hechos: v0.62.0), y beneficios u obligaciones (fondos de la UE, defensa colectiva de la OTAN, cuotas de la OPEP…; hechos: v0.63.0).
- **Imagen internacional:** derechos humanos, democracia, fiabilidad. Afecta a la inversión, el turismo y los apoyos.

**Relaciones e imagen (v0.59.0), en Mundo › Diplomacia.** La relación entre dos países es una suma, y cada punto tiene su motivo:

- **Lo de 2010:** lo que votan en las Naciones Unidas, las libertades de cada uno, sus alianzas, las amistades y los conflictos
  conocidos, lo que comercian y si son de la misma región.
- **Lo que pasa en la partida:** tratados, sanciones, ayuda en las emergencias, préstamos, la imagen de los dos y lo que cada uno
  recuerda. Lo que se le hace a un país también lo notan sus aliados y sus rivales.
- **Para qué sirve:** contratos, tratados, préstamos, inversión, ayuda en las emergencias y votos en la Unión.

**Imagen internacional**, de 0 a 100. Empieza en la de 2010 (Canadá, 85; España, 77; Rusia, 47; Corea del Norte, 8) y se mueve
despacio hacia lo que sale de sumar los motivos:

- **La bajan** los impagos, la represión, los disturbios, la corrupción, quitar empresas sin pagar, romper contratos y tratados,
  cerrar la frontera a quien huye y las sanciones de otros, sobre todo si pesan mucho en el mundo.
- **La suben** ayudar a otros países, acoger refugiados, las leyes contra la corrupción, cumplir lo que se firma y los logros. Lo
  que se repite mucho cuenta hasta un límite. Todo se va olvidando, y si no pasa nada no mejora sola.
- **Para qué sirve:** frente a la de 2010, atrae o aleja a las empresas de fuera (hasta 7 puntos), cambia lo que se vende y los
  turistas que llegan, y mejora o empeora la relación con todos, más con los países con más libertades.

**Decisiones**

- **Países prioritarios,** hasta tres: hasta 16 puntos más en dos años y medio. Cuestan dinero cada mes y bajan la relación con sus
  rivales. Si se dejan, se pierde lo ganado y lo recuerdan.
- **Pronunciarse** cuando pasa algo grave en otro país, una vez por asunto y en 50 días: 7 puntos más o menos con él, y algo con
  sus aliados y sus rivales. Apoyar a quien reprime cuesta imagen; criticarlo da un poco. Se ve antes de decidir.
- **Campañas de imagen** de un año, de tres tamaños. Con una mala situación, dan mucho menos.
- Si el Gobierno del jugador reprime una protesta, los países con más peso y más libertades lo critican.

Se avisa de la imagen solo si cambia 5 puntos en medio año. Los demás países se mueven por las mismas reglas y a veces pagan una
campaña. La capa «Relaciones» del mapa enseña cómo se lleva cada país con el que se escoja. Los parámetros están en
`src/sim/config/relaciones.json` e `imagen.json`.

**Acciones diplomáticas (v0.60.0), en Mundo › Diplomacia y Mundo › Pactos y conflictos**

- **Embajadas:** ninguna, pequeña, mediana o grande en cada país. Empiezan como en 2010. Cada tamaño de más suma 3,5 puntos a la
  relación y un 1,8 % a las ventas, poco a poco; hacen falta diplomáticos y cuestan dinero cada mes. Cerrarlas se recuerda.
- **Visitas oficiales:** en la agenda, con su día y un motivo: comercio (más ventas), seguridad (facilita un pacto), cultura (más
  imagen) o acercarse (se olvidan problemas). Antes de proponerlas se ven la probabilidad de que acepten y la de que salga bien.
  Viajar demasiado quita popularidad.
- **Cumbres:** de 3 a 24 invitados y cuatro temas. Cada país va según su relación con quien invita y según si va un rival suyo. Con
  un acuerdo, mejora la relación con todos y la imagen; si fracasa, baja.
- **Pactos:** no agresión, defensa mutua, tecnología, energía y extradición. El otro país contesta en un mes; los importantes los
  vota el Parlamento. La defensa molesta a los rivales del aliado y obliga a ayudarle; romper un pacto se recuerda y baja la imagen.
- **Ayuda:** dinero o alimentos a países más pobres, y perdonarles deuda. Con mucho paro sienta peor, y donde hay pocas libertades
  una parte se puede perder. Los países con menos dinero también la pueden pedir, a cambio de algo de imagen.
- **Presión, en tres pasos:** llamar al embajador, expulsar diplomáticos y romper relaciones. El otro país puede hacer lo mismo o
  ceder si hay un motivo. Sin relaciones se vende un 10 % menos y no se firma nada.
- **Estados en disputa:** siete. Reconocer uno mejora la relación con él y con quienes lo apoyan, y el país que lo considera suyo
  responde.
- **Mediar** entre dos países enfrentados: tarda, cuesta dinero y puede fracasar. Si sale bien, baja la tensión y sube la imagen.

Los demás países hacen lo mismo entre ellos, con poca frecuencia. Las visitas, las cumbres y las firmas tienen su escena, que se abre
al pulsar la noticia. Los parámetros están en `src/sim/config/diplomacia.json`, `pactos-paises.json` y `tension.json`.

**Organizaciones internacionales (v0.62.0), en Mundo › Organizaciones**

- **Son 17,** con sus miembros de 2010, su sede, su cuota, sus reuniones (salen en la agenda) y quién las dirige.
- **Propuestas:** según la organización, condenar, poner o quitar sanciones, enviar una misión de paz, dar ayuda, cambiar la producción
  de petróleo, firmar un acuerdo económico, y dejar entrar, suspender, readmitir o expulsar a un país. Se votan en la siguiente reunión.
- **Cómo se vota:** mayoría, dos tercios, unanimidad, según el peso de cada uno o en el Consejo de Seguridad (nueve de quince y ningún
  veto). Cada país suma motivos: su relación con cada parte, lo que ha hecho el acusado, lo que le vende, sus libertades, quién lo
  propone y quién dirige la organización. Se ven todos antes de votar, con la probabilidad de cada voto.
- **Convencer a otros:** con la buena relación, con dinero o con un acuerdo; cada medio tiene su coste y puede fallar. Votar a favor o
  en contra cambia la relación con quien propone y con el país del que se habla.
- **Lo aprobado:** las sanciones, el petróleo y los acuerdos obligan. No cumplirlos baja la imagen y la relación con los demás, y puede
  acabar en una suspensión. Proponer mucho en un año cansa a los demás.
- **Consejo de Seguridad:** cinco países con veto y diez que se escogen por dos años, cinco cada año y por zonas.
- **Entrar:** requisitos de lugar, libertades, cuentas, calma y otros; después votan los miembros y hay un plazo. Se mira otra vez al
  acabar. **Salir** tiene un aviso previo, durante el que se puede dar marcha atrás.
- **Suspender o expulsar:** por reprimir a la población, romper relaciones sin motivo o saltarse lo pactado en la OPEP (los golpes de
  Estado se sumarán cuando existan en el juego). El país suspendido no vota ni propone.
- **Quién dirige cada organización** se vota al acabar cada mandato. Se puede presentar un candidato y pagarle una campaña de tres
  tamaños; si gana, las propuestas del país tienen más apoyo.

Los demás países proponen, votan, entran, salen y se presentan con las mismas reglas. Cada organización tiene un emblema propio y las
votaciones, una sala donde se encienden los votos uno a uno. Los parámetros están en `src/sim/config/organizaciones.json`,
`votos-organizaciones.json`, `miembros-organizaciones.json` y `elecciones-organizaciones.json`.

**Beneficios y obligaciones (v0.63.0), en Mundo › Organizaciones › Obligaciones.** Cada organización dice lo que da, lo que pide y si
el país cumple. Además:

- **Fondos de la Unión Europea:** cada miembro paga según lo que produce y recibe según su campo y lo que produce por habitante; el
  reparto entre países se vuelve a hacer en 2014, 2021 y 2028, y el año antes se puede negociar. El país escoge cuánto va al campo, a
  las regiones, a las obras y a la formación, y cuánto dinero propio pone (tres niveles): con menos, una parte se queda sin usar; con
  más, sube el riesgo de que se use mal. Entonces la Unión reclama dinero, y se devuelve, se recurre o se dejan retener los fondos.
- **Límite de gasto:** no se puede gastar más de un 10 % por encima de lo que se ingresa. Tras un año así, la Unión da un plazo; en 2010
  ya lo tienen casi todos. Se puede pedir más tiempo (cuenta lo que ya se ha mejorado y el paro). Sin cumplir: multa y fondos retenidos.
- **Defensa común (OTAN y OTSC):** cuenta lo que se gasta en defensa frente al mínimo de la alianza y los soldados en sus misiones. Lo
  que se cumple baja la probabilidad de que otro país presione. Cada junio la relación con los aliados mejora o empeora. Se puede
  prometer que se llegará al mínimo en tres años; si se falla, la alianza protege la mitad durante dos.
- **Misión de Afganistán:** ya está en marcha en 2010, con los soldados de cada país. Solo se nota en las cuentas lo que se cambia.
- **Banco Mundial:** los países con poca renta piden préstamos baratos a veinte años para obras, escuelas, salud o el campo. El dinero
  llega en tres años; con mucha corrupción, una parte no se aprovecha. **FMI:** solo presta a sus miembros.
- **Uniones aduaneras y alianzas:** siguen a los miembros. Al entrar en la Unión o en Mercosur se quitan los aranceles de dentro y se
  aplican los comunes; al salir, vuelven, y se ve antes de decidir.
- **En el mapa:** la capa «Alianzas» (una organización o los aliados de un país) y una animación cuando un país entra, sale o pierde el
  voto.

Los demás países siguen las mismas reglas en los fondos y el límite de gasto, y también piden préstamos; la revisión de la defensa se
hace solo con el país del jugador. Los parámetros están en `src/sim/config/fondos-union.json`, `limite-gasto.json`,
`defensa-comun.json` y `banco-mundial.json`.

### 6.20 Ejército y guerras

**Fuerzas armadas por país:** Tierra, Armada, Aire, fuerzas especiales, fuerzas de misiles y arsenal nuclear (si lo hay). Efectivos (profesionales, reclutas, reservistas), presupuesto, preparación, moral, experiencia, nivel tecnológico e industria de defensa propia.

**Equipamiento:** carros de combate, vehículos blindados, artillería, defensa antiaérea, cazas, bombarderos, helicópteros, drones (según tecnología), fragatas, destructores, submarinos, portaaviones, misiles. Se compra a otros países o se fabrica (con la tecnología y la industria necesarias).

**Unidades en el mapa:** agrupaciones (brigadas o divisiones, flotas, escuadrones) con posición, movimiento por regiones, suministro y logística. Bases en el propio país y en el extranjero (por acuerdo).

**Guerra**
1. **Causa:** disputa territorial, independentismo, alianza, terrorismo, recursos, cambio de régimen.
2. **Declaración:** necesita apoyo parlamentario y popular según el régimen, con reacción de la ONU y las alianzas.
3. **Combate:** resolución por región con modelo tipo Lanchester, modificado por terreno, tecnología, superioridad aérea, suministro, moral y defensa.
4. **Ocupación:** control de regiones, resistencia o insurgencia, coste de mantenerla.
5. **Fin:** alto el fuego, armisticio o tratado de paz (anexión, retirada, reparaciones, cambio de régimen, independencia de una región).
- **Costes:** gasto, bajas, destrucción de infraestructuras, caída del comercio, refugiados, sanciones y popularidad (efecto "unión ante la bandera" al principio, cansancio después).
- **Nuclear (fase posterior):** doctrina, disuasión, ataque con represalia prevista y consecuencias catastróficas (víctimas, invierno nuclear, sanciones globales).

### 6.21 Interior, justicia y seguridad

- **Indicadores:** criminalidad, tasa de homicidios, terrorismo, población penitenciaria, corrupción (0–100), independencia judicial, confianza en la policía.
- **Terrorismo:** grupos activos en 2010 con su capacidad y objetivos. Atentados con impacto en la opinión pública y la economía.
- **Corrupción:** reduce la eficacia del gasto (una parte se pierde), provoca escándalos que afectan a ministros y partidos, y se combate con fiscalía, tribunales y transparencia.
- **Servicios de inteligencia (hechos en la v0.61.0; el resto, en la v1.3):** espionaje, contraespionaje, operaciones encubiertas, robo de tecnología, desestabilización y ciberataques.

**Servicios secretos (v0.61.0), en Ejército › Servicios secretos**

- **El servicio:** un nivel de 0 a 100 que tiende poco a poco a lo que se gasta en él, con cinco escalones de medios y su coste al
  mes. Tiene agentes: se forman en unos meses, cuestan dinero y se reparten entre proteger el país, trabajar en otros y las
  operaciones. Cada país empieza con su servicio de 2010.
- **En otros países:** los agentes consiguen contactos (0–100 %), poco a poco y más despacio donde es difícil. Con más contactos se
  sabe más: su dinero, cómo está su Gobierno, lo que quiere al negociar (ayuda en contratos, pactos y tratados), lo que prepara
  contra el país y su tecnología. También los pueden detener. El informe de cada país se abre como una carpeta, con tachado lo que
  no se sabe.
- **Operaciones en otro país:** sobornar a cargos, desacreditar a su Gobierno, dar dinero a sus protestas, copiar su tecnología,
  sabotear y atacar por internet. **Dentro del país:** vigilar o desacreditar a la oposición y callar a la prensa, con más riesgo
  cuanto más libre es el país. Antes de empezar se ven el coste, los meses, la probabilidad de que salga bien, la de que se
  descubra y lo que pasaría; se puede ir con prisa o con cuidado. Cada una da algo que se nota: votos, contratos, clientes,
  productividad, un Gobierno que cede antes u otro nuevo.
- **Si se descubre:** un mes para negarlo (se cree o no), reconocerlo o cesar al jefe del servicio. Baja la relación, la imagen y la
  popularidad, y el otro país puede aumentar la presión. Sin respuesta, es peor.
- **Contraespionaje:** los demás también espían, más los rivales y los que tienen mejor servicio, y no se avisa de ello. Pueden
  robar tecnología, desacreditar al Gobierno, pagar protestas, sabotear o atacar por internet. Con más agentes que protejan el
  país se los descubre antes, sus ataques salen peor y se sabe quién ha sido. A los descubiertos se los expulsa, se los detiene o
  se los vigila (dan contactos en su país, pero se pueden dar cuenta).
- **Presos:** los agentes detenidos de los dos lados se pueden cambiar, soltar o traer pagando. Un ataque con autor conocido es un
  motivo para presionar a ese país, que puede ceder y prometer que no volverá a espiar en tres años.
- **Los demás países** también se espían entre ellos, con poca frecuencia. En junio de 2010 Estados Unidos detiene a diez agentes de
  Rusia, y en septiembre Irán sufre un ataque por internet.

Las noticias tienen su escena nocturna (una farola, una sala de ordenadores, las torres de la luz, una furgoneta que escucha o un
puente) y un botón que lleva a donde se decide. Los parámetros están en `src/sim/config/secretos.json`,
`operaciones-secretas.json` y `contraespionaje.json`.

### 6.21 bis Calidad de los servicios (v0.23.0)

- Cada ministerio tiene un servicio de **0 a 100**. Empieza en el que dan las instituciones del país en 2010 (de unos 20 a unos 85).
- **Va hacia el que da su gasto:** puestos (cuentan más que los sueldos), mantenimiento, programas e inversión, por trabajador y sin los precios. Con un 30 % menos, pierde más de 5 puntos el primer año; con un 30 % más, gana menos y más despacio.
- **Lo que hoy es bueno, mañana es normal:** si el gasto no sube con los precios y con parte del crecimiento de la renta, empeora.
- **Lo que pesa (v0.34.1):** si los servicios empeoran frente a 2010, quitan popularidad (hasta 18 puntos; sobre todo Sanidad, Educación e Interior) y crecimiento (hasta un 1,4 % al año; sobre todo Educación, Ciencia, Transportes y Energía), poco a poco. Mejorarlos hace lo contrario, a la mitad. Así, no gastar nunca más ahorra dinero, pero no sale gratis (pilar 9). Se ve en el resumen de cada ministerio y en el informe del mes. `src/sim/peso-servicios.ts`.
- Con él se responde a las catástrofes (sección 6.23): bomberos y policía (Interior), hospitales (Sanidad), carreteras (Transportes)…

### 6.22 Medio ambiente y desastres

- **Emisiones de CO₂** por país (energía, industria, transporte, agricultura) y **contaminación local** (afecta a la sanidad).
- **Cambio climático global** simplificado: las emisiones acumuladas suben la temperatura y aumentan la frecuencia de sequías, inundaciones y olas de calor.
- **Desastres naturales:** terremotos, tsunamis, huracanes, inundaciones, sequías, incendios y erupciones, con probabilidades según la geografía real. Afectan a la población, las infraestructuras y la economía, y permiten pedir o enviar ayuda internacional.
- **Acuerdos climáticos:** compromisos de reducción (estilo Kioto o París) con presión internacional.

### 6.23 Eventos

- **Eventos aleatorios:** crisis bancarias, escándalos de corrupción, accidentes industriales, epidemias, descubrimientos de recursos, avances tecnológicos, atentados, muerte o enfermedad de líderes, filtraciones.
- **Eventos históricos opcionales** desde 2010 (ver sección 3), condicionados al estado real del mundo.
- **Formato:** título, descripción, imagen o icono, condiciones de activación, probabilidad, opciones de respuesta y efectos de cada opción.
- **Noticias (v0.24.0):** una franja abajo con lo importante (todo lo propio; de los demás, lo muy grave, lo grave de su región o de las 15 mayores economías y los impagos), Informes › Noticias con filtros por ámbito y por clase, chinchetas en el mapa que laten mientras se puede responder, y en la ficha de cada país su historial y lo que le han cambiado el último año sus sucesos y sus decisiones.

**Lo que les pasa a los países (v0.24.0, decisión del jugador, 22/12/2026)**
- **A ningún país le va mal porque sí:** cada subida o bajada viene de algo que ha pasado o que ha decidido su gobierno, y queda en su historial. Le pasa a todos, también al jugador.
- **36 sucesos en cinco clases:** catástrofes (terremotos, huracanes, inundaciones, sequías, incendios, epidemias…), accidentes (trenes, fábricas, minas, centrales nucleares, apagones…), crisis (bancaria, de la vivienda, de exportaciones, alimentaria…), protestas (manifestaciones, huelgas, disturbios, corrupción) y buenas noticias (inversiones, yacimientos, cosechas, avances…). Unos 3 o 4 al año por país.
- **Qué pasa depende de** la geografía y lo que produce el país (terremotos en Japón, huracanes en Cuba), su tamaño, el servicio del ministerio que lo previene y, en las protestas, el malestar: paro, precios, popularidad y recortes que se notan.
- **El daño** va de leve a histórico (1 a 5) y crece con peores servicios: destruye capital (y baja el PIB), para la producción unos meses, causa víctimas, cuesta dinero al Estado y popularidad. Lo destruido se rehace solo en parte.

**Responder y ayudar (v0.24.0, decisión del jugador, 22/12/2026)**
- **Lo leve lo atiende cada servicio** con su presupuesto. Desde una gravedad moderada, el gobierno tiene 30 días para decidir (12 en una protesta); si no decide, se cierra solo y la gente lo juzga.
- **Gastar más:** se elige cuánto de lo que hace falta. Con más dinero se rehace antes lo destruido, vuelve antes la producción, se salva a más gente y gusta más; sin él, se pierde popularidad. Antes de aprobarlo se ve qué se consigue. Un mal servicio lo aprovecha peor, y ni con todo el dinero queda como si no hubiera pasado.
- **Pedir ayuda a otros países:** responden unos cuantos, más los vecinos y quienes la recibieron antes, con dinero y efectivos que pagan ellos. Entre todos cubren como mucho un 45 %.
- **Protestas:** negociar, ceder, no hacer nada o mandar a la policía; ante la corrupción, investigar, destituir, no hacer nada o taparla. Cada una tiene su coste, su popularidad y su riesgo de acabar peor, y se ven antes de elegir.
- **Ayudar a otros:** los países con algo muy grave piden ayuda. El jugador manda dinero de su tesorería y policías y bomberos de Interior, que faltan en casa. Gusta según lo que cubra (igual de una vez que en trozos), salvo con mucho déficit o con una emergencia propia abierta: entonces enfada.
- **La IA hace lo mismo** con las mismas reglas: gasta según la calidad de su servicio y sus cuentas (con mucho déficit o rescatada, la cuarta parte), y en las protestas acierta más con buenos servicios.
- Con `?prueba` en la dirección, en enero de 2010 pasan un terremoto, una protesta y la amenaza de una gran empresa en el país del jugador y una catástrofe en otro.

### 6.24 IA de los demás países

- Cada país no jugador tiene una **personalidad** (agresiva, pacifista, comercial, aislacionista, expansionista…) derivada de su régimen, ideología e historia.
- **Toma decisiones mensuales** con prioridades: estabilidad interna → economía → seguridad → influencia exterior.
- Ajusta presupuesto e impuestos, aprueba leyes coherentes con su gobierno, celebra elecciones, firma o rompe tratados, reacciona a las acciones del jugador y puede iniciar guerras si tiene motivo, capacidad y apoyo.
- Debe ser **creíble y no tramposa**: usa las mismas reglas que el jugador.

---

## 7. Interfaz y experiencia en PC

**Principio (decisión del jugador, 22/12/2026, Fase 22):** el mapa ocupa toda la pantalla y el gobierno se lleva desde el **despacho central**, una sola ventana grande:
- a la izquierda, un carril con los 8 apartados (siempre a la vista) y la lista de ministerios y secciones del apartado abierto;
- en el centro, la sección elegida, con sus pestañas, datos y mandos;
- a la derecha, los indicadores del país y las acciones y cambios pendientes;
- detrás y al lado, el mapa. Abajo, las noticias (Fase 23).

Las ventanas flotantes quedan para lo que no es gobernar (guardar, cargar, avisos). El diseño es propio: se toma del género la densidad de datos y el estar todo a un clic, no sus gráficos.

**El despacho (v0.23.0)**
- El carril abre el despacho en un apartado (clic o letra: G, I, P, E, U, J, V y N); otro clic o Escape lo cierra. En la partida lleva abajo el sonido, las capas y el buscador.
- Cada sección se abre por la primera pestaña que ya tiene contenido y recuerda la última que se miró; las vacías se ven apagadas.
- En la lista, cada ministerio lleva la calidad de su servicio. A la derecha: las cifras del país con su tendencia, lo decidido que aún no vale con su día y los accesos a Presupuesto, Impuestos, Deuda, Economía y Efectos.
- La barra superior enseña las mismas cifras con el despacho cerrado.
- **Desplegables (v0.61.1, petición del jugador, 27/12/2026):** cuando una sección trata de varias cosas iguales (organizaciones, países, regiones, sectores, recursos, personajes, socios…), se escogen en la lista de la izquierda, debajo de su sección, y las pestañas del centro son **solo las de lo escogido**. La cabecera lo dice («Organizaciones › Unión Europea»). Reglas para todas las pantallas que vengan:
  - Primero va lo del país (sus organizaciones, sus regiones) o lo más útil; lo demás, en grupos recogidos o en una lista.
  - Lo que es de todos a la vez va en la primera línea, «General», con sus propias pestañas.
  - Cada línea lleva una cifra (la relación, lo que pesa, la opinión…) y un punto naranja si espera una decisión.
  - Los enlaces de noticias, avisos, agenda y mapa abren directamente la línea y la pestaña que tocan.

**Pantallas**
1. **Inicio:** nueva partida, cargar, ajustes, enlace a la Hoja de ruta, versión del juego.
2. **Nueva partida:** elegir país en el mapa, dificultad y eventos históricos sí o no. Sin semilla: cada partida tiene su propio azar (ajuste f11-a5, decisión del jugador).
3. **Mapa principal:**
   - **Mapa de juego (decisión del jugador, 12/11/2026):** un mapa grande, plano y rectangular a pantalla completa, como el modo plano de los simuladores geopolíticos del género, sin 3D. Se mueve con el dedo o el ratón, con zoom continuo desde el mundo entero hasta las regiones y las ciudades. Todo lo que se ve es clicable: países, regiones, capitales y ciudades y, más adelante, infraestructuras y unidades. Proyección Miller, con desplazamiento continuo este-oeste (sección 13).
   - **Mapa vivo:** relieve sombreado y fondo oceánico, ríos y lagos, ciudades y, según avance el juego, infraestructuras, unidades, rutas comerciales y efectos (crisis, protestas, combates, desastres). Más detalle cuanto más se acerca el jugador.
   - **Modos de mapa:** el mismo mapa con distintas capas, cada una con su leyenda. Riqueza (de más rico a más pobre), población (total o densidad), crecimiento, paro, deuda, inflación y recursos llegan con el sistema de capas (Fase 6); la capa se elige en un desplegable que se abre con un clic o con la tecla C, y al acercarse, las de riqueza y población colorean también las regiones; relaciones, organizaciones y alianzas, comercio, energía, independentismo, conflictos, militar y elecciones llegan con su sistema.
   - Barra superior: fecha, controles de tiempo, tesorería, popularidad, alertas.
   - Barra de menú: Gobierno · Economía · Política · Mundo · Ejército · Más, con atajo de teclado para cada sección. **Decisión del jugador (16/11/2026, ajuste f7-a4 de la v0.8.2, sustituye a la de la v0.8.1):** barra grande abajo, como en los simuladores geopolíticos de PC, con 8 apartados y sin «Más»: **Gobierno** (Presidencia, Consejo de Ministros, Presupuesto, Impuestos), **Ministerios** (los 19 ministerios de la sección 6.4; Presidencia va en Gobierno), **Política** (Parlamento, Leyes, Partidos y elecciones, Sociedad, Población, Regiones), **Economía** (Economía, Sectores y empresas, Comercio), **Mundo** (Diplomacia, Organizaciones), **Ejército** (Servicios secretos —desde la v0.61.0—, Fuerzas armadas, Equipamiento, Bases, Guerras), **Investigación** e **Informes** (Noticias, Informe del mes, Historial de la partida, Comparador). Cada apartado abre una sub-barra encima con sus elementos y cada elemento abre su ventana (Investigación, directamente). Cada ministerio tiene su ventana con resumen, presupuesto, leyes del departamento, acciones e infraestructuras. Todo está vacío hasta su fase, con el aviso de en qué fase se llena cada pestaña. Atajos: la letra subrayada (G, I, P, E, U, J, V y N; la M sigue siendo silenciar y la C, elegir la capa).
   - **Capas del mapa:** político, alianzas, relaciones con mi país, PIB per cápita, crecimiento, paro, deuda, energía (mix y apagones), recursos, independentismo por región, conflictos, militar y elecciones.
   - Al pasar el ratón por un país se ve su nombre y sus datos clave; un clic abre su ficha y el clic derecho, un menú de acciones (diplomacia, comercio, ejército).
4. **Consejo de Ministros** (Fase 29): el orden del día (propuestas, desacuerdos y lo que está pendiente de una votación), los ministros (retratos con su competencia, ocho candidatos y la previsión de los cambios) y la tabla de ministerios con su indicador principal y sus alertas. Las prioridades, las campañas y las uniones de ministerios están en Presidencia › Acciones.
5. **Presupuesto** e **Impuestos** con deslizadores y previsión.
6. **Parlamento y leyes:** hemiciclo, votaciones, catálogo de leyes, negociación.
7. **Partidos y encuestas:** intención de voto, valoración de líderes, grupos sociales.
8. **Economía:** gráficos históricos (PIB, paro, inflación, deuda), sectores, empresas.
9. **Energía:** mix, demanda, red, precios.
10. **Infraestructuras:** mapa por región y cola de obras.
11. **Comercio y diplomacia:** socios, tratados, organizaciones, relaciones.
12. **Ejército:** fuerzas, unidades en el mapa, compras, guerras activas.
13. **Investigación:** árbol por ramas (con zoom), cola y prioridades.
14. **Regiones:** ficha de cada región (economía, autonomía, independentismo).
15. **Informes y noticias:** teletipo, resúmenes mensuales y asesores.
16. **Ajustes:** velocidad, pausa automática, sonido (música y efectos), gráficos (animaciones y 3D), accesibilidad, idioma.

**Experiencia de uso**
- Ratón y teclado: rueda para el zoom, arrastre, clic derecho para acciones y atajos (espacio para pausar, 1 a 3 para la velocidad, F para el medidor de rendimiento, C para elegir la capa del mapa…). Se adapta desde 1280 × 720 hasta pantallas grandes. El mapa conserva los gestos táctiles para los portátiles con pantalla táctil.
- **Asesores (decisión del jugador, 23/12/2026; Fase 30, `src/sim/asesores.ts`):** un equipo contratado de cuatro personas, con nombre y retrato: economía, sociedad, política y mundo. No son los ministros: los ministros traen leyes y los asesores detectan problemas ("El paro alcanza el 20 %") y dan soluciones que se aplican con un clic.
  - **Elegir y pagar:** en cada área hay cinco candidatos, que cambian cada trimestre: catedrático (acierta mucho), consultor (sus medidas salen mejor, pero es caro y mal visto), veterano, persona del partido (acierta poco, pero une al Gobierno) y joven (barato y aprende). Se paga su sueldo y el de su equipo; al relevar a uno se le indemniza y el nuevo tarda dos meses en ponerse al día. Un puesto puede quedar vacío: se ahorra, pero nadie vigila esa área. Con el país muy mal, un equipo caro se critica cada mes.
  - **Acierto y preparación:** con mucho acierto se ven antes los problemas; con poco, se dan falsas alarmas (algo pequeño contado como grave) y lo grave se cuenta tarde. Con mucha preparación, las medidas que proponen salen mejor; con poca, peor. Cada uno propone según sus ideas.
  - **Soluciones:** dos o tres por aviso, y siempre hay al menos una que se puede aplicar: una ley (con las formas de aprobar de cada país), más gasto en un ministerio, recortar en todos, subir el IVA, una campaña, sustituir a un ministro, fijar prioridades, regular el crédito, sacar dinero de los bancos de un país en crisis o recomprar deuda.
  - **Miran las cuentas del Estado (petición del jugador, 23/12/2026):** ante un déficit o unos intereses altos, la primera solución siempre lo mejora todos los años (recortar en todos los ministerios, el recorte de uno que funcione bien o subir el IVA), no solo una vez. En los demás problemas, si falta dinero, los asesores preparados evitan las soluciones caras. Nunca proponen el recorte de un ministerio que funciona mal.
  - **Cuántos avisos:** pocos, como las propuestas de los ministros: un asunto pendiente por asesor como mucho (dos en la dificultad fácil o si el país va muy mal), y el mismo problema no se repite en diez meses salvo que empeore.
- **Avisos y centro de notificaciones (decisión del jugador, 23/12/2026; `src/sim/avisos.ts`):** los asesores avisan sin interrumpir; solo lo grave sale en una tarjeta. Para cada tipo de aviso se elige si para la partida, sale en una tarjeta, solo se guarda o no se cuenta, con tres modelos preparados (todo, lo importante y lo mínimo).
  - **Tipos:** catástrofes y accidentes, protestas, economía y deuda, bancos, moneda, Parlamento y leyes, ministros, asesores, buenas noticias, otros países e informe del mes. En casi todos se distingue entre los graves y los demás.
  - **Dónde se leen:** una campana en la barra dice cuántos quedan sin leer y abre Informes › Noticias › Notificaciones, con los últimos 150; cada uno lleva a su pantalla. Se guardan con la partida.
  - **Las decisiones paran siempre:** una crisis de deuda o de divisas no se puede dejar para luego.
- **Informe del mes (decisión del jugador, 23/12/2026; `src/sim/informe.ts`):** un botón de la barra dice cuándo hay uno nuevo, sin parar el tiempo. Se puede pedir que se abra solo y pare la partida.
  - **Qué trae:** el titular del mes, cómo está el país (buena, estable, difícil o crítica), nueve cifras con su cambio en el mes y hace un año, por qué ha cambiado la popularidad (lo ocurrido, las decisiones, y la economía y los servicios), lo que ha pasado en el país y en el mundo, lo que proponen los asesores (se aplica sin salir del informe) y lo que espera una respuesta.
  - **Meses anteriores:** se pueden volver a leer los de los dos últimos años.
  - **Ilustración y sonidos (`src/av/escena-informe.ts`):** la capital y la sede del Gobierno, con su bandera. Cada país tiene su perfil de edificios; el cielo, las luces y el humo cambian con la situación. Suenan distinto el aviso de un asesor, el aviso grave y el informe nuevo (este, solo si se ha pedido una tarjeta o que se abra solo).
- Tooltips que explican cada indicador y qué lo afecta.
- Tema oscuro por defecto, con colores accesibles.

### 7.1 Contenido audiovisual

**Principio:** cada fase entrega el contenido audiovisual de lo que construye (gráficos, animaciones, sonido y, si procede, 3D). Es la última tarea de cada fase en la sección 9.

**Qué incluye**
- **Gráficos:** iconos e ilustraciones vectoriales, banderas y emblemas, visualización de datos (gráficos, leyendas, capas del mapa).
- **Animación:** transiciones de la interfaz, efectos en el mapa (flujos, crisis, combates, desastres) y secuencias de los momentos importantes (noche electoral, firma de un tratado, nacimiento de un país).
- **Sonido:** efectos de interfaz, alertas y eventos, y música ambiental según la situación.
- **3D:** componentes complementarios cuando aporten algo que el 2D no da.

**Cómo se produce**
- Claude Code lo crea **con código**: SVG, Canvas y CSS para los gráficos y las animaciones, síntesis con Web Audio para el sonido y WebGL para el 3D. No hace falta ningún programa externo.
- **Material real de licencia libre** cuando exista (por ejemplo, banderas): se descarga con un script reproducible y se anota la fuente y la licencia en `/docs/creditos.md`.
- **Lo que no se puede crear con código** (fotografías, vídeo grabado, música grabada, voces): se sustituye por una alternativa generada (ilustración, música sintetizada) o lo aporta el jugador en `/fuentes/av/`. Nunca se usa material sin una licencia clara.
- **Personas, partidos y empresas reales:** no se usan fotografías ni logotipos registrados; se representan con ilustraciones y emblemas propios (color y siglas). **Decisión del jugador (16/11/2026):** los líderes de 2010 de los países y figuras importantes llevan un retrato propio (busto, del torso hacia arriba) dibujado con código como homenaje e interpretación del personaje, reconocible por sus rasgos y su vestimenta; el resto, un retrato genérico según la región del país y el estilo de su régimen, siempre respetuoso y sin rasgos exagerados. **Decisión del jugador (16/11/2026, ajustes f8-a1 a f8-a3 de la v0.9.1):** ningún retrato debe parecer ya visto ni parecerse a otro: caras distintas (forma de la cara, ojos, nariz, boca, orejas, cejas y arrugas) en todos, más peinados, barbas, ropa y complementos propios de cada región en los genéricos (con especial atención a África) y más homenajes.

**Reglas del 3D**
- **Donde sea posible y necesario:** el 3D se usa cuando muestra algo que el 2D no muestra igual de bien. No hay 3D solo decorativo: ni globo 3D ni salas ambientadas.
- El **mapa de juego es 2D**. Usos previstos del 3D: maquetas de edificios y centrales en sus fichas, modelos del equipamiento militar y vista de un combate.
- Cada uso de 3D figura en la sección 9 como **propuesta** y se confirma con el jugador al planificar esa fase.
- Se carga **solo cuando se usa**, siempre hay una **alternativa en 2D** y se puede desactivar en Ajustes. Nunca es necesario para jugar.
- Rendimiento en un PC de gama media: el mapa mantiene sus 60 fps y una escena 3D no baja de unos 30 fps; si no se consigue, se muestra la alternativa en 2D.

**Reglas del sonido**
- Empieza tras la primera interacción del jugador, un clic o una tecla (los navegadores no permiten otra cosa), con un botón de silencio siempre a mano y volúmenes separados de música y efectos.
- Ninguna información se da solo con sonido o solo con color: todo aviso sonoro tiene su equivalente visual.
- Con «reducir movimiento» activado en el dispositivo, las animaciones se simplifican.

### 7.2 Redacción de los textos

Decisión del jugador (22/12/2026): un lenguaje correcto y claro, menos coloquial, sin llegar a ser técnico. Se aplica a todos los textos de `src/i18n/es.json` y a los que se añadan.

- **Trato impersonal:** ni «tú» ni «usted». «Se puede elegir en el mapa», «Al pulsar un país se abre su ficha»; los botones, en infinitivo («Aprobar el gasto»). Se dice «el país» y «el Gobierno», no «tu país».
- **Correcto y claro:** «la población» o «la ciudadanía», no «la gente»; «enviar», no «mandar»; «gasto adicional», no «dinero de más»; «el Parlamento rechaza», no «tumba». Sin frases hechas ni exclamaciones.
- **Sin tecnicismos innecesarios:** si un término económico hace falta (prima de riesgo, amortización, índice de Gini), su ayuda lo explica con palabras corrientes.
- **Primero la cifra, después la consecuencia:** «Los precios suben un 12 % al año. La inversión y la confianza de las empresas caen».
- **Noticias con tono de prensa:** titular en presente, con el país o el lugar, y una frase que explica lo ocurrido.
- **Breve:** debe caber a 1280 × 720. Ante la duda, la frase corta.
- Un test (`tests/i18n.test.ts`) impide que vuelvan el tuteo y las expresiones coloquiales más comunes.

---

## 8. Modelo de datos (resumen)

Tipos principales en TypeScript (orientativo; Claude Code lo detalla en `/src/sim/types.ts`):

```ts
interface Pais {
  id: string;               // ISO3, p. ej. "ESP"
  nombre: string;
  regimen: Regimen;
  capital: string;
  regiones: string[];       // ids de Region
  poblacion: Demografia;
  economia: Economia;       // PIB, inflación, paro, tipos, moneda…
  presupuesto: Presupuesto; // ingresos y gastos por partida
  impuestos: Impuestos;
  ministerios: Record<MinisterioId, Ministerio>;
  energia: Energia;
  recursos: Record<RecursoId, Yacimiento>;
  sectores: Record<SectorId, Sector>;
  leyes: Record<LeyId, string>;            // ley → opción vigente
  parlamento: Parlamento;
  partidos: string[];                      // ids de Partido
  gruposSociales: Record<GrupoId, GrupoSocial>;
  tecnologias: { investigadas: string[]; cola: ProyectoInvestigacion[] };
  relaciones: Record<string, number>;      // ISO3 → −100..100
  tratados: string[];
  ejercito: Ejercito;
  estabilidad: number;
  datosEstimados: string[];                // campos sin dato real
}

interface Region {
  id: string; paisId: string; nombre: string;
  poblacion: number; pib: number;
  infraestructuras: Infraestructura[];
  identidad: number; apoyoIndependencia: number;
  autonomia: NivelAutonomia; agravios: number;
}

interface Partido {
  id: string; paisId: string; nombre: string; siglas: string; color: string;
  ideologia: { economico: number; social: number; autoridad: number; territorial: number };
  lider: Personaje; escanos: number; ambito: "nacional" | "regional";
}

interface Ley {
  id: string; nombre: string; categoria: string;
  opciones: { id: string; nombre: string; efectos: Efecto[]; reacciones: Record<GrupoId, number> }[];
  mayoria: "simple" | "absoluta" | "constitucional" | "referendum";
  requisitos?: Condicion[];
}

interface Tecnologia {
  id: string; rama: RamaId; nivel: number; nombre: string; anioReferencia?: number;
  prerrequisitos: string[];
  coste: { dinero: number; personal: number; recursos: Record<RecursoId, number>; tiempoMeses: number };
  instalaciones: string[];
  desbloquea: Efecto[];
}

interface EstadoPartida {
  version: string; semilla: number; fecha: string; // "2010-01-01"
  jugador: { paisId: string; rol: "gobierno" | "oposicion" };
  paises: Record<string, Pais>; regiones: Record<string, Region>;
  partidos: Record<string, Partido>; tratados: Record<string, Tratado>;
  unidades: Record<string, Unidad>; guerras: Guerra[];
  preciosMundiales: Record<RecursoId, number>;
  noticias: Noticia[]; historico: Serie[];
}
```

**Efectos:** un sistema genérico de modificadores (`{ variable, operacion, valor, duracion, retrasoMeses }`) que comparten leyes, tecnologías, eventos y edificios. Así se pueden añadir contenidos sin tocar el motor.

---

## 9. Hoja de ruta: etapas, fases y versiones (orden de trabajo)

> **Orden obligatorio.** Cada fase se apoya en las anteriores. Claude Code trabaja por **tareas pequeñas** dentro de la fase activa, actualiza `roadmap.json` y no empieza una fase nueva hasta cumplir el "Hecho cuando" de la anterior, salvo que el jugador lo autorice.
>
> **Fases cortas.** Cada fase tiene de 2 a 4 tareas, es una versión del juego y se cierra con su propio PR. Cada tarea debe caber en una sesión corta de Claude Code; si al empezarla resulta grande, se divide en `roadmap.json` antes de seguir.
>
> **Cómo leer cada fase**
> - **Objetivo:** qué se consigue.
> - **Depende de:** cada fase depende de la anterior (no se repite en cada fase).
> - **Tareas:** lista ordenada de trabajo.
> - **Tests:** pruebas automáticas obligatorias.
> - **Prueba en el PC:** qué debe comprobar el jugador al publicarse la versión.
> - **Hecho cuando:** condición para cerrar la fase y subir de versión.
> - **Audiovisual:** la última tarea de cada fase es su contenido gráfico, sonoro y, si procede, 3D (sección 7.1). Las propuestas de 3D se confirman con el jugador al planificar la fase.

### Resumen de etapas

| Etapa | Versiones | Fases | Resultado |
|---|---|---|---|
| A · Prealfa: cimientos y mundo | 0.1 – 0.11 | 0 – 10 | Proyecto publicado, datos reales de 2010 y mapa 2D navegable |
| B · Alfa 1: el país funciona | 0.12 – 0.37 | 11 – 36 | **Primera versión jugable:** gestionar la economía de un país en el tiempo |
| C · Alfa 2: servicios e infraestructuras | 0.38 – 0.50 | 37 – 49 | Ministerios sociales, obras, transporte, energía y telecomunicaciones |
| D · Alfa 3: economía real y mundo conectado | 0.51 – 0.63 | 50 – 62 | Recursos, industria, empresas, comercio, diplomacia, servicios secretos y organizaciones |
| E · Beta 1: política | 0.64 – 0.82 | 63 – 81 | Sociedad, partidos, parlamento, elecciones, leyes, regímenes, regiones e independentismo |
| F · Beta 2: tecnología y poder | 0.83 – 0.98 | 82 – 97 | Árboles tecnológicos, ejército, guerra, seguridad y medio ambiente |
| G · Beta 3: mundo vivo | 0.99 – 0.108 | 98 – 107 | IA de países, eventos, noticias y estadísticas |
| H · Versión candidata | 0.109 – 0.116 | 108 – 115 | Tutorial, equilibrado, rendimiento y contenido completo |
| **Lanzamiento** | **1.0** | — | Juego completo como Jefe de Gobierno |
| I · Ampliaciones | 1.1 – 2.0 | — | Oposición, espionaje, nuclear, espacio, mods, multijugador… |

---

### ETAPA A · Prealfa: cimientos y mundo

#### Fase 0 — v0.1.0 · Cimientos del proyecto
**Objetivo:** proyecto creado, publicado automáticamente y con la Hoja de ruta funcionando.
**Depende de:** nada.
**Tareas**
1. Crear el proyecto con Vite + TypeScript + Vitest, ESLint y Prettier.
2. Crear la estructura de carpetas de la sección 2 y mover este documento a `docs/GDD.md` si no está ahí.
3. Crear `CLAUDE.md` con las reglas de la sección 11.
4. Crear `roadmap.json` con **todas** las etapas, fases y tareas de esta sección (formato de la sección 10).
5. Configurar GitHub Actions: instalar, pasar tests, compilar y publicar en GitHub Pages en cada cambio en `main`.
6. Crear la web independiente `/hoja-de-ruta/` (sección 10).
7. Crear la pantalla de inicio del juego: título provisional, versión, botones (Nueva partida, desactivado por ahora; Hoja de ruta; Ajustes).
8. Crear el botón "Reportar fallo / sugerencia" con *issue* de GitHub prerrellenada y plantillas de *issue* (`fallo`, `idea`, `datos`).
9. Crear `CHANGELOG.md` y la gestión de versión (una sola fuente: `package.json`).

**Tests:** el proyecto compila; un test de ejemplo pasa; `roadmap.json` es válido según su esquema.
**Prueba en el móvil:** abrir la dirección pública, ver la pantalla de inicio, entrar en la Hoja de ruta, desplegar fases y enviar una *issue* de prueba.
**Hecho cuando:** la publicación automática funciona y las dos webs muestran la misma versión.
*Acción del jugador:* en GitHub, Settings → Pages → Source: **GitHub Actions**.

#### Fase 1 — v0.2.0 · Datos reales de 2010
**Objetivo:** todos los países con sus datos reales de partida, descargados con scripts reproducibles.
**Depende de:** Fase 0.
**Tareas**
1. Script de descarga del Banco Mundial (indicadores de la sección 4) con años 2008–2010; usar 2009 o 2010 según disponibilidad.
2. Script de Our World in Data: energía (mix y consumo) y emisiones.
3. Script de recursos: reservas y producción (petróleo, gas, carbón, minerales principales).
4. Tabla de equivalencias de países (ISO3, nombres en español, países y territorios especiales de 2010).
5. **Valores de respaldo** para datos que falten (por región y nivel de renta), marcados como estimados.
6. Validación: rangos lógicos, sumas coherentes (sectores ≈ 100 % del PIB) y ausencia de duplicados.
7. **Informe de cobertura** (`/docs/datos-cobertura.md`): qué porcentaje de datos es real o estimado por país.
8. Salida final: `/public/data/paises-2010.json`.
9. **Audiovisual:** banderas de todos los países y territorios vigentes el 1 de enero de 2010 (SVG de licencia libre, descargadas con un script reproducible; ojo con las que han cambiado después, como Libia, Birmania, Siria, Mauritania o Afganistán) e iconos vectoriales de los indicadores básicos (población, PIB, paro, inflación, deuda, energía). Créditos en `/docs/creditos.md`.

**Tests:** validación del esquema de datos; ningún país jugable sin población, PIB o capital.
**Prueba en el móvil:** abrir el informe de cobertura en GitHub y revisar 3 países conocidos.
**Hecho cuando:** existen datos de al menos 190 países y el informe de cobertura está publicado.

#### Fase 2 — v0.3.0 · Mapa: fronteras y territorios de 2010
**Objetivo:** las fronteras de todos los países y territorios tal como eran el 1 de enero de 2010, y todos ellos jugables.
**Tareas**
1. Territorios jugables (decisión del jugador): añadir a los datos los territorios dependientes con datos del Banco Mundial (Hong Kong, Puerto Rico, Groenlandia…), con las Antillas Neerlandesas tal como eran en 2010, y hacer jugables los cinco territorios con independencia de hecho (Abjasia, Osetia del Sur, Transnistria, Somalilandia y Chipre del Norte).
2. Script que procesa Natural Earth (admin-0) y aplica las correcciones de 2010 (sección 3): Sudán unido, Crimea dentro de Ucrania, Abjasia, Osetia del Sur y Transnistria separadas, y Antillas Neerlandesas e Islas del Canal unidas.
3. Simplificar las geometrías a varios niveles de detalle (TopoJSON) para móvil.
4. **Audiovisual:** banderas de los territorios nuevos y vista previa del mapa del mundo de 2010 en la galería audiovisual.

**Tests:** cada país de los datos tiene geometría y viceversa (salvo excepciones documentadas); el nivel de detalle para móvil pesa menos de 1 MB.
**Prueba en el móvil:** abrir la galería y ver el mapa de 2010: Sudán unido, Crimea dentro de Ucrania y Hong Kong y Puerto Rico como territorios propios.
**Hecho cuando:** todos los países y territorios de los datos tienen su frontera de 2010.

#### Fase 3 — v0.4.0 · Mapa: dibujo, relieve y navegación
**Objetivo:** un mapa del mundo grande y vivo, a pantalla completa, por el que moverse con fluidez.
**Tareas**
1. Mapa a pantalla completa en Canvas con la proyección Miller, con el nivel de detalle que toque según el zoom, abierto desde la pantalla de inicio.
2. Navegación: pellizco, rueda, arrastre y doble toque para acercar, límites norte-sur y desplazamiento continuo este-oeste; medidor de fps en modo desarrollo.
3. Relieve: imagen de relieve sombreado y fondo oceánico de Natural Earth reproyectada a Miller, en teselas por nivel de zoom.
4. **Audiovisual:** ríos y lagos, colores de países y bordes, y animación suave del zoom.

**Tests:** la proyección sitúa ciudades conocidas donde corresponde; el zoom no sale de sus límites; al dar la vuelta al mundo se vuelve al mismo sitio; las teselas cubren todo el mapa.
**Prueba en el móvil:** abrir el mapa desde la pantalla de inicio, moverlo y acercarlo con los dedos desde el mundo entero hasta un país pequeño, cruzar el Pacífico sin chocar con un borde y ver el relieve y los ríos.
**Hecho cuando:** el mapa llena la pantalla, se ve vivo y va a unos 60 fps en un móvil de gama media.

#### Fase 4 — v0.5.0 · Mapa: selección, nombres y sonido
**Objetivo:** señalar y elegir países con el ratón y reconocer el mapa por sus nombres.
**Tareas**
1. Selección de país con clic y resaltado al pasar el ratón, con su nombre y sus datos clave (también los países pequeños, por su punto de etiqueta).
2. Colores por país estables y distintos de los de sus vecinos, y nombres de países que aparecen según el zoom.
3. Capitales y ciudades principales al acercar.
4. **Audiovisual:** motor de sonido (Web Audio), primeros efectos de interfaz, botón de silencio y animación de la selección.

**Tests:** hacer clic en cualquier punto del interior de un país lo selecciona; dos países vecinos nunca tienen el mismo color.
**Prueba en el PC:** pasar el ratón por varios países y ver su nombre; hacer clic en Luxemburgo y Singapur y que se seleccionen; oír el sonido de selección y silenciarlo.
**Hecho cuando:** todos los países se pueden señalar y seleccionar con el ratón y el sonido se puede activar y silenciar.

#### Fase 5 — v0.6.0 · Regiones del mundo
**Objetivo:** las regiones de cada país, visibles y seleccionables al acercar.
**Tareas**
1. Procesar las regiones como eran en 2010 (admin-1) y agruparlas cuando un país tenga demasiadas (máximo orientativo: 30 por país): España con sus 17 comunidades autónomas, Ceuta y Melilla; Francia con sus 22 regiones de 2010; Kenia con sus 8 provincias de 2010. Excepciones al máximo: Estados Unidos (50 estados y el Distrito de Columbia) y Argelia (48 wilayas, sin agrupación oficial).
2. Datos básicos por región: población (Wikidata, la de 2010 o la más cercana, ajustada al total del país) y PIB de 2010 donde haya fuente abierta (Eurostat, OCDE, DOSE); si no, reparto proporcional del dato del país, marcado como estimado.
3. Mostrar y seleccionar las regiones a partir de cierto zoom.
4. **Audiovisual:** transición animada entre la vista de países y la de regiones.

**Tests:** cada región pertenece a un país existente; la suma de población de las regiones ≈ la del país.
**Prueba en el PC:** acercarse a España y hacer clic en Cataluña y en Andalucía.
**Hecho cuando:** las regiones se ven y se seleccionan al acercar.

#### Fase 6 — v0.7.0 · Capas del mapa
**Objetivo:** ver la información del mundo sobre el mapa, con capas y leyenda.
**Tareas**
1. Sistema genérico de capas con leyenda y rampas de color accesibles (aptas para daltónicos): cada capa da a cada país un color según su dato, con tramos redondos; gris neutro para los países sin dato y rayado fino para los datos estimados; la ficha al pasar el ratón muestra el dato de la capa.
2. Capas de política, riqueza (PIB per cápita), población (total o densidad), crecimiento, paro, deuda, inflación y recursos (reservas de 2010 de petróleo, gas y carbón). Se eligen en un desplegable con iconos que se abre con un clic o con la tecla C (decisión del jugador: sin un atajo por capa). Al acercarse, las capas de riqueza y población colorean también las regiones.
3. Mapa más realista (opción A): colores del terreno de Natural Earth II (vegetación: bosques, desiertos, hielo; elegido por el jugador) bajo los colores de los países, con un deslizador de intensidad del terreno en Ajustes, y el mar más oscuro donde es más profundo.
4. **Audiovisual:** efecto de volumen sin pasar a 3D (opción C): luz y sombra en los bordes de los países, sombra de la costa sobre el mar, país seleccionado levantado y brillo suave del agua (se apaga con «reducir movimiento» y en Ajustes), manteniendo los 60 fps; transición animada y sonido suave al cambiar de capa, y su muestra en la galería.

**Tests:** cada capa da color a todos los países con dato y un color neutro a los que no lo tienen.
**Prueba en el PC:** cambiar de capa con el desplegable (clic y tecla C) y leer la leyenda; acercarse con la capa de riqueza y ver las regiones; ver el relieve con los colores del terreno, el mar más oscuro en las zonas profundas y el efecto de volumen al seleccionar un país.
**Hecho cuando:** las capas funcionan con su leyenda.

#### Fase 7 — v0.8.0 · Componentes de interfaz
**Objetivo:** las piezas de interfaz que usarán todas las pantallas.
**Tareas**
1. Base de interfaz para PC: tema oscuro, tipografía Inter (letra libre, licencia OFL, incluida en el juego; decisión del jugador), paneles laterales, ventanas flotantes que se mueven arrastrando el título y recuerdan su sitio (decisión del jugador), con varias abiertas a la vez, y pestañas.
2. Componentes de datos: tablas ordenables, deslizadores, menú contextual (también con clic derecho en el mapa, con lo que ya se puede hacer: ver la ficha, centrar y acercar; decisión del jugador), información al pasar el ratón y gráficos básicos (líneas, barras, barra de partes en lugar de sectores y minigráficos).
3. Muestrario de los componentes en la galería audiovisual.
4. **Audiovisual:** animaciones de ventanas, hojas y pestañas y sonidos de navegación (sin sonido al pasar el ratón).

La ficha y el panel del país pasan a los componentes nuevos en la Fase 8, que rehace la ficha de país.

**Tests:** cada componente se dibuja sin errores a 1280 × 720 y a 1920 × 1080 y se puede usar con el teclado.
**Prueba en el PC:** abrir el muestrario de la galería y probar cada componente con el ratón y el teclado.
**Hecho cuando:** los componentes funcionan con ratón y teclado y se adaptan a pantallas grandes.

#### Fase 8 — v0.9.0 · Ficha de país
**Objetivo:** consultar los datos de cualquier país.
**Tareas**
1. Datos de 2010 de régimen político y jefes de Estado y de Gobierno (script con fuente: Wikidata, con los cargos a 1 de enero de 2010; el régimen se corrige a mano, con fuente anotada, donde cambió desde 2010; decisión del jugador).
2. Ficha de país (panel lateral con pestañas: Resumen, Economía, Sociedad y Fuentes; decisión del jugador): bandera, régimen, cargos, población, PIB e indicadores, con fuente y aviso de estimados, hecha con los componentes de la Fase 7.
3. **Audiovisual:** iconos de los 8 regímenes y generador de retratos ilustrados (busto, del torso hacia arriba) dibujados con código; retratos genéricos de los cargos de los países menores según su región y el estilo de su régimen.
4. **Audiovisual:** retratos homenaje de los líderes de 2010 de los países y figuras importantes: interpretaciones ilustradas propias, nunca fotografías (decisión del jugador).

**Tests:** la ficha muestra datos de todos los países sin errores.
**Prueba en el PC:** hacer clic en España, Japón y Somalilandia y revisar sus fichas.
**Hecho cuando:** todos los países tienen una ficha completa.

#### Fase 9 — v0.10.0 · Buscador y ficha de región
**Objetivo:** encontrar cualquier país o región y consultar sus datos.
**Tareas** (concretadas con el jugador el 16/11/2026)
1. Datos de cada región: capital regional, superficie, peso de cada sector (DOSE 2010) con su actividad económica principal y recursos (grandes yacimientos minerales del USGS y campos de petróleo, gas y carbón de Wikidata, asignados por su ubicación), con fuente.
2. Buscador de países, regiones y ciudades con autocompletado, con y sin tildes: lupa arriba y tecla B, que abren una ventana de búsqueda en el centro (decisión del jugador). Al elegir un resultado, el mapa va hasta él y abre su ficha.
3. Ficha de región en el panel lateral con pestañas, como la de país (decisión del jugador): Resumen (país, capital, población, PIB, PIB por habitante, superficie, densidad y actividad principal), Economía (sectores y recursos), Ciudades (las principales, con su población) y Fuentes.
4. **Audiovisual:** resaltado animado del resultado en el mapa (la cámara viaja hasta él y su contorno late unos segundos, con un sonido suave) e iconos de los recursos en la ficha y en la galería.

**Tests:** el buscador encuentra países y regiones escritos con y sin tildes.
**Prueba en el PC:** buscar «Cataluña» y «Texas» y abrir sus fichas.
**Hecho cuando:** cualquier país o región se encuentra en pocos clics.

#### Fase 10 — v0.11.0 · Nueva partida
**Objetivo:** empezar una partida eligiendo cualquier país.
**Tareas** (concretadas con el jugador el 16/11/2026)
1. Pantalla «Nueva partida» (decisión del jugador: mapa grande y panel): el mapa a pantalla completa y, a la izquierda, un panel con la lista de países jugables ordenable (nombre, población, PIB, PIB por habitante, región), el resumen del país elegido (bandera, líder con su retrato y datos clave), la dificultad (Fácil, Normal o Realista; sus efectos llegan en la Fase 111), los eventos históricos (activados por defecto) y la semilla (al azar, se puede cambiar; quitada en el ajuste f11-a5: cada partida tiene su propio azar, sin elegirlo). La partida se crea en el motor (`/src/sim`).
2. Datos y valores iniciales provisionales (decisión del jugador: estimados con fórmula): ingresos y gasto de las administraciones públicas de 2010 (FMI); **tesorería inicial** estimada con los ingresos del Estado y **popularidad inicial** estimada con el crecimiento, el paro, la inflación y los años del líder en el cargo. Fórmulas documentadas en `/src/sim/config`, marcadas como provisionales hasta las fases de economía y opinión pública.
3. Pantalla principal de partida con barra superior (fecha 1 de enero de 2010, tesorería y popularidad), el país del jugador destacado y salida al menú con confirmación (aún no se guarda: llega en la Fase 14). La barra de secciones con sus ventanas vacías ya llegó en la v0.8.1 (ajuste f7-a2, decisión del jugador).
4. **Audiovisual:** animación de la elección de país y transición al comienzo de la partida.

**Tests:** se puede crear una partida con cualquier país jugable.
**Prueba en el PC:** crear una partida con España y otra con otro país; navegar por las secciones vacías.
**Hecho cuando:** se puede empezar una partida con cualquier país jugable.

---

### ETAPA B · Alfa 1: el país funciona

#### Fase 11 — v0.12.0 · Reloj del juego
**Objetivo:** el tiempo del juego avanza, se pausa y cambia de velocidad.
**Tareas** (concretadas con el jugador el 16/11/2026: reloj por horas, ×1 = una hora cada 0,5 s, hora de la capital y noche y día en el mapa)
1. Motor del reloj (`src/sim/reloj.ts`): la partida guarda la hora; al avanzar hora a hora salen los pasos diarios (cada medianoche), semanales (cada lunes), mensuales (cada día 1) y anuales (cada 1 de enero); pausa y velocidades ×1, ×2, ×4 y ×8 con el ritmo en `src/sim/config/tiempo.json`.
2. Hora de la capital: huso horario de cada país el 1 de enero de 2010 (script con la base de datos IANA de husos horarios, dominio público); el reloj marca la hora local de la capital del jugador.
3. Controles del tiempo en la barra superior: pausa y ×1, ×2, ×4 y ×8 con el ratón y con el teclado (espacio y 1 a 4); la fecha y la hora avanzan en pantalla; la partida empieza en pausa.
4. **Audiovisual:** reloj animado con manecillas, sombra de la noche en el mapa que avanza con las horas (se puede quitar en Ajustes) y sonidos de pausa y de cambio de velocidad.

**Tests:** un año de juego produce 365 pasos diarios, 52 semanales, 12 mensuales y 1 anual; un día, 24 horas; la hora de cada capital sale de su huso de 2010.
**Prueba en el PC:** pausar, cambiar de velocidad y ver cómo avanzan la fecha, la hora y la noche sobre el mapa.
**Hecho cuando:** el tiempo avanza a cada velocidad y se detiene al pausar.

#### Fase 12 — v0.13.0 · Motor en segundo plano
**Objetivo:** la simulación calcula sin bloquear la pantalla, con un azar distinto en cada partida.
**Tareas** (concretadas con el jugador el 17/11/2026: azar distinto en cada partida; música tranquila y tensa según la situación, en piezas fijas abundantes, en el menú y en la partida)
1. Motor en un Web Worker: la partida y el reloj viven en el worker; la pantalla le manda órdenes (pausa, velocidad) y recibe el estado. Si un paso tarda en calcularse, el tiempo va más despacio en lugar de bloquear la pantalla (carga de prueba en desarrollo para comprobarlo a ×64).
2. Azar de la partida (decisión del jugador, 17/11/2026): distinto en cada partida. La IA puede repetir alguna decisión, pero el conjunto de lo que pasa en todos los países (acuerdos, alianzas, economías, partidos, guerras…) hace prácticamente imposible que dos partidas sean iguales, y las decisiones del jugador no tienen siempre la misma consecuencia. Al cargar una partida guardada en un punto anterior, el azar se vuelve a sembrar: repetir lo mismo puede dar el mismo resultado o no. Generador propio con su semilla anotada por dentro, solo para reproducir fallos y para los tests.
3. **Audiovisual:** motor de música (piezas fijas compuestas con código, con su propio volumen) y las piezas tranquilas, en el menú y en la partida; en pausa la música baja un poco.
4. **Audiovisual:** piezas tensas para crisis, guerras y elecciones (sonarán cuando lleguen esos sistemas), cambio de ambiente con un fundido y muestrario en la galería. Piezas abundantes que se reparten sin repetirse hasta haber sonado todas.

**Tests:** dos partidas nuevas dan azares distintos; con la semilla fija de un test, el motor da siempre lo mismo (para poder comprobarlo); el worker responde a las órdenes; la lista de piezas no repite ninguna hasta haber sonado todas.
**Prueba en el PC:** jugar a ×64 y comprobar que los menús y el mapa siguen respondiendo al instante; escuchar la música en el menú y en la partida y cambiar su volumen en Ajustes. El azar aún no se nota: es la base de la economía, la IA y los eventos de las próximas fases.
**Hecho cuando:** el tiempo avanza sin bloquear la interfaz.

#### Fase 13 — v0.14.0 · Efectos y pausa automática
**Objetivo:** una forma común de aplicar consecuencias y de avisar de lo importante.
**Tareas** (concretadas con el jugador el 17/11/2026: pausa ante sucesos importantes, aviso en una ventana central, efectos visibles en cada dato y en una ventana de Informes; la popularidad no cambia hasta la opinión pública)
1. Sistema genérico de efectos y modificadores (sección 8) en el motor: variable, operación (sumar, multiplicar o fijar), valor, retraso y duración; se aplican y caducan solos.
2. Ver los efectos en curso: en la explicación de cada dato (qué lo cambia y hasta cuándo) y en la ventana «Efectos en curso» de Informes.
3. Pausa automática configurable ante sucesos importantes (opción en Ajustes): el motor se para en el momento exacto del suceso. Modo de prueba («?prueba» en la dirección): un efecto y un suceso importante de prueba, marcados como tales.
4. **Audiovisual:** aviso visual (ventana en el centro) y sonoro de la pausa automática, también en la galería.

**Tests:** un modificador con retraso y duración empieza y termina en las fechas correctas; un suceso importante para el motor si la opción está activada y no lo para si no.
**Prueba en el PC:** con «?prueba», ver el efecto de prueba en la popularidad y en «Efectos en curso» y cómo la partida se para el 3 de enero con su aviso; desactivar la pausa automática en Ajustes y comprobar que ya no se para.
**Hecho cuando:** los efectos se aplican y caducan solos, y la pausa automática funciona.

#### Fase 14 — v0.15.0 · Guardar y cargar partidas
**Objetivo:** la partida no se pierde nunca.
**Tareas** (concretadas con el jugador el 17/11/2026: cinco ranuras manuales; guardado automático al empezar cada mes, del que se conservan los tres últimos, más uno por año; guardar y cargar desde el menú de la partida y con Ctrl+S; «Continuar» y «Cargar partida» en el inicio)
1. Almacén de partidas en IndexedDB: cinco ranuras manuales y los guardados automáticos (los tres últimos meses, que rotan, y el del 1 de enero de cada año), con número de formato y migraciones. Al cargar, el azar se vuelve a sembrar (decisión de la Fase 12) y la partida empieza en pausa.
2. Menú de la partida (botón «Menú» de la barra): Guardar (eligiendo ranura; pregunta antes de sobrescribir), Cargar, Ajustes, Exportar a un archivo (tarea 3) y Salir (pregunta «¿Guardar antes de salir?»); Ctrl+S guarda en la última ranura usada; guardado automático al empezar cada mes. La ayuda de la pausa automática en Ajustes dice que vale para cualquier suceso importante (recordatorio del jugador).
3. Exportar e importar la partida como archivo .json, con número de versión y migraciones.
4. **Audiovisual:** indicador de guardado (con sonido al guardar a mano o exportar; los automáticos, que llegan cada mes, no suenan), pantalla de cargar partida con la bandera, el país, la fecha y la hora de cada ranura, y «Continuar» (la partida más reciente) y «Cargar partida» en el inicio.

**Tests:** guardar y cargar no altera el estado; una partida de una versión anterior se migra; los guardados automáticos rotan y se conserva el de cada año.
**Prueba en el PC:** avanzar un año a ×8, guardar, cerrar el navegador, volver y cargar (también con «Continuar»); ver los guardados automáticos de los últimos meses y el del año.
**Hecho cuando:** las partidas se recuperan siempre.

#### Fase 15 — v0.16.0 · Economía: producción y demanda
**Objetivo:** cada país produce, consume e invierte mes a mes.
**Tareas** (concretadas con el jugador el 17/11/2026: siete sectores con datos reales de la ONU, sin azar en la economía, arranque con el crecimiento real de 2010 y evolución visible en la ficha y en Economía › Economía)
1. Datos de 2010 por país (script en /scripts, fuente ONU y Banco Mundial): valor añadido de las siete ramas, consumo de los hogares, gasto público, inversión, exportaciones e importaciones; lo que falte, estimado y marcado.
2. Estado económico de cada país en la partida (PIB real y nominal, por sectores, y su demanda), con el formato de la partida 3 y su migración; modelo mensual de producción (productividad × trabajo × capital por sector) y demanda (consumo + inversión + gasto público + exportaciones netas), sin azar, que arranca con el crecimiento real de 2010 y converge al potencial. Parámetros en /src/sim/config.
3. Ahorro y confianza de consumidores y empresas, y su efecto en el consumo y la inversión; la ficha de cada país y la ventana Economía › Economía muestran los valores en vivo.
4. **Audiovisual:** iconos de los indicadores macroeconómicos y de los sectores que falten, y gráfico animado de la evolución del PIB desde 2010.

**Tests:** sin intervención, el PIB de los 20 mayores países evoluciona en rangos creíbles durante 5 años; sin azar, la misma partida da la misma economía; una partida del formato 2 se migra.
**Prueba en el PC:** avanzar un año y ver cambiar el PIB y sus sectores en la ficha de varios países y en Economía › Economía.
**Hecho cuando:** el PIB de todos los países evoluciona mes a mes.

#### Fase 16 — v0.17.0 · Economía: inflación y paro
**Objetivo:** los precios y el empleo responden a la economía.
**Tareas** (concretadas con el jugador el 17/11/2026: Okun con histéresis, inflación persistente, consecuencias en el consumo y la inversión, alertas del país del jugador con aviso y sonido; la fase pasa a 4 tareas)
1. Paro: ley de Okun, paro estructural e histéresis; los ocupados producen y el paro baja la confianza y el consumo.
2. Inflación persistente (expectativas y brecha de producción) y PIB nominal; la inflación alta baja la inversión y la deflación, el consumo.
3. Paro, inflación y PIB nominal en vivo (ficha y Economía › Economía) con su gráfico; test de credibilidad: 5 años sin intervención en los 20 mayores países.
4. **Audiovisual:** alertas económicas del país del jugador con aviso, iconos y un sonido propio de cada una.

**Tests:** en 5 años sin intervención, crecimiento entre −10 % y +15 % e inflación entre −5 % y +30 %, salvo casos justificados.
**Prueba en el PC:** jugar un año y revisar el paro y la inflación de España.
**Hecho cuando:** pasa el test de credibilidad.

#### Fase 17 — v0.18.0 · Presupuesto: ingresos y gastos
**Objetivo:** el Estado tiene ingresos y gastos por partida. (Adelantada el 17/11/2026, decisión del jugador: el presupuesto y la deuda son la palanca principal y la causa más habitual de que la economía vaya mal; antes eran las Fases 21 y 25.)
**Tareas** (concretadas con el jugador el 17/11/2026: cada ministerio por dentro; datos del Banco Mundial y el FMI; responde a la economía; déficit → deuda; la fase pasa a 4 tareas)
1. Datos de 2010 (Banco Mundial, con su script): ingresos por tipo, gasto por tipo y función (sanidad, educación, defensa e intereses) y deuda real; lo que falte, estimado y marcado.
2. El presupuesto en el motor: ingresos por tipo y gastos por ministerio con sus partidas internas (personal, inversión, mantenimiento y programas), pensiones, prestaciones e intereses; cuadra con los totales del FMI; deuda y tesorería.
3. Evolución mes a mes sin decisiones: estabilizadores automáticos, déficit → deuda con sus intereses, recortes del ajuste forzoso; tests de «si se hace mal, empeora».
4. **Audiovisual:** gráfico de ingresos y gastos en la ficha y en Gobierno › Presupuesto, con iconos de las partidas.

**Tests:** la suma de las partidas es el total y el saldo coincide con el déficit.
**Prueba en el PC:** ver el presupuesto inicial de España y compararlo con el de Alemania.
**Hecho cuando:** todos los países tienen su presupuesto de 2010.

#### Fase 18 — v0.19.0 · Deuda, prima de riesgo y rating
**Objetivo:** el déficit se convierte en deuda y los mercados reaccionan.
**Tareas** (concretadas con el jugador el 17/11/2026: fórmula calibrada con los tipos reales de la OCDE; la prima encarece la deuda poco a poco; en una crisis se elige entre el FMI y el impago; crédito más caro y contagio; la fase pasa a 4 tareas)
1. Datos de 2010: tipos reales a 10 años de la OCDE (40 países) y fórmula de rating y prima calibrada con ellos (los demás países, estimados y marcados).
2. El mercado de deuda en el motor: rating (AAA → D) revisado cada trimestre, prima de riesgo sobre un tipo base provisional, renovación de la deuda con su vida media, crédito más caro y contagio; sustituye al ajuste forzoso provisional (f15-a1).
3. Crisis de deuda: mercados cerrados, rescate del FMI (programa de ajuste) o impago (quita y mercados cerrados), para el jugador y para la IA.
4. **Audiovisual:** distintivo animado del rating, gráfico de la prima y alertas de rating y de crisis con su sonido.

**Notas:** hasta el banco central (Fase 26), el tipo de interés de base de cada país es provisional. La crisis de deuda (tarea 3) se concretó en la sección 6.2: moratoria de intereses y recortes también de las pensiones en el impago, ajuste del FMI proporcional al déficit, nueva elección al acabar un rescate, y contagio del impago (el rescate hace de cortafuegos). Sustituye al desequilibrio provisional del ajuste f15-a1 (la deuda, el déficit y el déficit exterior de 2010 pasan a ser los de verdad, que cambian con el presupuesto).

**Tests:** gastar más sin ingresos sube la deuda y, a partir de cierto umbral, la prima de riesgo; sin intervención, Grecia entra en crisis de deuda en 2010–2012.
**Prueba en el PC:** ver la prima de riesgo de Grecia durante 2010.
**Hecho cuando:** la deuda y el rating responden al déficit.

> **Nuevo orden (18/11/2026, decisión del jugador tras probar la v0.18.0):** «falta jugabilidad: solo se abre una pestaña y se pasa el tiempo». Desde la Fase 19, cada fase trae decisiones del jugador antes que más sistemas automáticos (regla 21). El presupuesto editable (antes Fase 26) y una deuda jugable nueva pasan a las Fases 19 y 20. Los impuestos (antes 24 y 25) se adelantan a las 21 y 22. El banco central (antes 20) se junta con la pantalla de Economía (antes 19) en la 23. La moneda (antes 21) pasa a la 24 y los bancos (antes 22), a la 25.

#### Fase 19 — v0.20.0 · Presupuesto jugable
**Objetivo:** el jugador decide el presupuesto, en dinero.
**Tareas** (decisiones del jugador del 18/11/2026: en dinero y en % del total; el gasto, fijo hasta que se decida; presupuesto anual con cambios a mitad de año; cada ministerio con sus 4 partidas; pensiones y paro también; la IA, según su situación)
1. El presupuesto en dinero, en el motor:
   - el gasto de los ministerios queda fijo en dinero hasta que se decida otro (ya no crece solo con la economía; con la inflación, compra menos);
   - las pensiones suben cada año lo que se decida (por defecto, el IPC) y cada parado cobra su prestación;
   - presupuesto anual con modificaciones durante el año, que valen desde el mes siguiente; si llega enero sin presupuesto nuevo, se prorroga el anterior (preparado para cuando exista el parlamento);
   - los gobiernos de la IA aprueban el suyo cada enero, según su situación: con margen, suben el gasto con la inflación; con un déficit alto, lo congelan; si la prima se acerca al cierre de los mercados, recortan; con superávit, gastan algo más.
2. Pantalla «Presupuesto» editable, y todo en dinero:
   - un deslizador por ministerio y, al desplegarlo, uno por cada una de sus 4 partidas (la inversión crea capital; el personal y el mantenimiento son consumo público; los programas llegan a los hogares);
   - la subida anual de las pensiones y la prestación de cada parado;
   - en la pantalla, en la ficha y en Gobierno › Presupuesto, todo en dinero y en % del total (cada ingreso, de lo recaudado; cada gasto, de lo gastado). El % del PIB, en la ayuda, para comparar países.
3. Previsión a 12 meses (déficit, deuda y prima si no cambia nada más) y comparación con el año anterior.
4. **Audiovisual:** deslizadores con respuesta visual y sonora; animación y sonido al aprobar el presupuesto.

**Tests:**
- La previsión a 12 meses coincide con lo que pasa si no cambia nada más.
- Recortar baja la demanda y sube el paro.
- Gastar más sin ingresos sube la deuda y la prima.
- Con la inflación, un gasto congelado compra menos.
- Subir las pensiones por encima del IPC sube el consumo y el déficit.

**Prueba en el PC:** con España, recortar y subir partidas y ver en 12 meses el déficit, la deuda y la prima.
**Hecho cuando:** el presupuesto se decide en dinero y sus efectos son coherentes.

#### Fase 20 — v0.21.0 · Deuda y Tesoro jugables
**Objetivo:** gestionar la deuda: emitir, pagar, negociar y pedir ayuda.
**Tareas** (decisiones del jugador del 18/11/2026: las cuatro acciones; en el Ministerio de Economía y Hacienda; Tesoro automático que se puede apagar; negociación por rondas de oferta y contraoferta; ayuda del FMI, del fondo de la zona euro y de países con superávit)
1. La deuda por emisiones, en el motor:
   - letras a 1 año y bonos a 5 y a 10 años, cada uno con su tipo según la prima y el plazo;
   - calendario de vencimientos;
   - el Tesoro automático emite cuando falta dinero, con el reparto de plazos que se elija, y se puede apagar;
   - emitir a mano y recomprar deuda;
   - si se acaba la tesorería, el país deja de pagar. La IA, con el Tesoro automático.
2. Pestaña «Deuda y Tesoro» en la ventana del Ministerio de Economía y Hacienda: tesorería, calendario de vencimientos, emitir, recomprar y el Tesoro automático.
3. Negociar y pedir ayuda (también la IA):
   - negociar con los acreedores por rondas de oferta y contraoferta: más plazo, menos interés o una quita;
   - pedir ayuda antes de la crisis: la línea preventiva del FMI, el fondo de rescate de la zona euro (para sus miembros, desde mayo de 2010) o un préstamo de un país con superávit, cada uno con sus condiciones.
4. **Audiovisual:** calendario de vencimientos animado y sonidos de la subasta y de la negociación.

**Tests:**
- Emitir a corto plazo sale más barato, pero obliga a renovar antes.
- Recomprar deuda sale caro si el mercado pide menos de lo que paga (se paga por encima de su valor); con la prima alta está barata, pero recomprarla con dinero prestado sube los intereses.
- Una quita negociada baja la deuda, pero sube la prima de después.
- Si la tesorería se acaba, el país deja de pagar.

**Prueba en el PC:** con Grecia en 2010, alargar los plazos, pedir la línea preventiva y ver si evita la crisis.
**Hecho cuando:** la deuda se gestiona a mano y la IA también lo hace.

#### Fase 21 — v0.22.0 · Impuestos: modelo y tipos
**Objetivo:** sistema fiscal completo, con los tipos en manos del jugador.
**Tareas** (decisiones del jugador del 21/12/2026: ventana Gobierno › Impuestos; IRPF por tramos editables; cada cambio vale según su impuesto; crear y quitar impuestos con un plazo)
1. Los impuestos de la sección 6.3 en el motor, con sus parámetros y los tipos de 2010 (reales de la OCDE donde los haya; el resto, estimados y marcados), y el IRPF por tramos.
2. Recaudación con curva de Laffer suave, economía sumergida y evasión; cuándo vale cada cambio; crear y quitar impuestos con su plazo; la IA también los usa.
3. Ventana Gobierno › Impuestos: subir y bajar cada uno viendo al momento lo que recauda, en dinero y en % del total; los tramos del IRPF; crear y quitar; cambios pendientes.
4. **Audiovisual:** iconos de cada impuesto y sus sonidos.

**Tests:**
- Subir un impuesto aumenta la recaudación hasta un punto y después la reduce.
- Un impuesto nuevo no recauda hasta que acaba su plazo, y al principio recauda menos.
- El IVA cambia el mes siguiente; el IRPF, el 1 de enero.
**Prueba en el PC:** revisar los impuestos de España en 2010 y subir el IVA.
**Hecho cuando:** todos los impuestos recaudan y se pueden cambiar.

#### Fase 22 — v0.23.0 · Despacho central
**Objetivo:** llevar el gobierno desde una sola ventana grande, con más datos a la vista y menos clics (sección 7).
**Tareas** (decisión del jugador del 22/12/2026: «quiero que sea más Power & Revolution»; elige el despacho central)
1. El despacho: a la izquierda, los apartados y ministerios; en el centro, sus pestañas y mandos; a la derecha, indicadores y acciones; el mapa, detrás.
2. Barra superior con las cifras del país (PIB, paro, precios, déficit y deuda) y cómo van; el resumen de cada ministerio: lo que gasta, su personal y su servicio.
3. **Audiovisual:** estilo de despacho (paneles, medidores, cifras), animaciones y sonidos.

**Tests:**
- Todos los elementos se abren en el mismo despacho y ninguno se queda sin forma de llegar a él, con ratón y con teclado.
- El resumen de un ministerio empeora si se recorta su presupuesto.
**Prueba en el PC:** abrir el despacho, pasar de un ministerio a otro y cambiar un presupuesto sin cerrar nada.
**Hecho cuando:** todo el gobierno se lleva desde el despacho.

#### Fase 23 — v0.24.0 · Catástrofes, crisis y decisiones
**Objetivo:** que a los países les vaya bien o mal por lo que pasa y por lo que deciden, no porque sí (secciones 6.22 y 6.23).
**Tareas** (decisiones del jugador del 22/12/2026: pasan a todos, también a su país; ver la sección 13)
1. Sucesos en el motor: catástrofes según la geografía, crisis, protestas y accidentes. El daño (población, infraestructuras y economía) depende de los servicios de cada país.
2. Decisiones y leyes de la IA que pueden salir bien o mal; adiós a la gestión fija de cada gobierno.
3. Responder a una catástrofe (gastar más, pedir ayuda) y ayudar a otros países con dinero o efectivos; la IA hace lo mismo.
4. **Audiovisual:** noticias en una franja, marcas en el mapa, historial de cada país e iconos y sonidos de cada suceso.

**Tests:**
- La misma catástrofe hace más daño en un país con malos servicios de emergencia y sanidad.
- Responder con poco dinero sale peor que responder bien, y siempre se pierde algo.
- Sin sucesos ni decisiones, ningún país tiene un destino escrito.
**Prueba en el PC:** vivir una catástrofe, gastar más en ella, mandar ayuda a otro país y ver en la ficha de otros por qué les va bien o mal.
**Hecho cuando:** cada subida o bajada de un país se explica por sus sucesos y decisiones.

#### Fase 24 — v0.25.0 · Impuestos de cada ministerio y Parlamento
**Objetivo:** muchos más impuestos y tasas, repartidos por ministerios y votados en el Parlamento (secciones 6.3 y 6.9).
**Tareas** (decisiones del jugador del 22/12/2026)
1. Muchos más impuestos, tasas y recargos en el motor, cada uno con su ministerio.
2. Pestaña «Impuestos y tasas» en cada ministerio y filtros en Gobierno › Impuestos.
3. Votación sencilla en el Parlamento: cuenta la popularidad, cuánto sube y a quién afecta. Si sale que no, no se aplica y se pierde popularidad. Los partidos y la negociación llegan con las fases del Parlamento.
4. **Audiovisual:** el hemiciclo con los votos, iconos de los impuestos nuevos y sonidos de la votación.

**Tests:**
- Cada ministerio con tasas las enseña, y cambiarlas ahí o en Impuestos es lo mismo.
- Con poca popularidad y una subida grande, la votación se pierde y el impuesto no cambia.
**Prueba en el PC:** subir una tasa desde Sanidad, ver el impuesto en el Parlamento y ganar o perder la votación.
**Hecho cuando:** cada ministerio tiene sus impuestos y tasas, y los cambios se votan.

#### Fase 25 — v0.26.0 · Impuestos: efectos y simulador
**Objetivo:** ver qué pasa al cambiar los impuestos.
**Tareas**
1. Efectos en la inflación, la desigualdad (Gini) y la deslocalización (el consumo y la inversión ya los notan desde la Fase 24).
2. Simulador en Gobierno › Impuestos («si subes el IVA un punto, recaudarás X»), que después compara lo previsto con lo que pasa.
3. **Audiovisual:** curva de Laffer animada y simulador visual de la recaudación.

**Tests:** el simulador acierta la recaudación real a 6 meses con un margen razonable.
**Prueba en el PC:** subir el IVA y el IRPF y comparar la previsión con el resultado real a 6 meses.
**Hecho cuando:** todos los impuestos funcionan y el simulador acierta de forma aproximada.

#### Fase 26 — v0.27.0 · Banco central y pantalla de Economía
**Objetivo:** política monetaria, y ver la economía con gráficos para decidirla.
**Tareas**
1. Banco central de cada país y de cada unión monetaria (el BCE, para los 16 miembros de 2010): deciden los tipos cada mes, con efecto retrasado en los precios, la inversión, el paro y la deuda. La IA decide y se equivoca con las mismas reglas.
2. Lo que decide el jugador, en Economía › Banco central: influir en el BCE; presionar, nombrar al gobernador y reformar el banco; o fijar los tipos y el objetivo de inflación y crear dinero.
3. Pantalla «Economía» con el historial mensual de indicadores, gráficos con comparación con otro país y capas del mapa con el crecimiento, la inflación y los tipos en tiempo real.
4. **Audiovisual:** visualización de los tipos de interés, gráficos históricos animados y sonidos de las decisiones del banco central.

(Concretada con el jugador el 22/12/2026: sección 6.1.)

**Tests:**
- Subir los tipos reduce la inflación y el crecimiento con retraso.
- El historial guarda un valor por mes de cada indicador, sin huecos.

**Prueba en el PC:** con España, pedir al BCE una bajada de tipos; en un país sin banco central independiente, subir los tipos y ver el efecto en 12 meses en la pantalla de Economía.
**Hecho cuando:** la política monetaria funciona y se ve en los gráficos.

#### Fase 27 — v0.28.0 · Moneda y divisas
**Objetivo:** tipos de cambio y regímenes de moneda, con decisiones y consecuencias.
**Tareas**
1. Motor de las monedas: régimen de 2010 de cada país, cambio de mercado y reservas, con efecto en el comercio, los precios y la deuda en divisas.
2. Lo que decide el jugador, en Economía › Moneda: régimen, devaluar o revaluar, comprar y vender reservas y controles de capital. La IA decide con las mismas reglas.
3. Crisis de divisas: un suceso con plazo cuando se agotan las reservas (subir los tipos, devaluar, limitar la salida de dinero, pedir ayuda al FMI o aguantar). Y salir del euro o de otra unión monetaria, de forma pactada o inmediata.
4. **Audiovisual:** símbolos de las monedas, gráfico del tipo de cambio y sonidos.

(Concretada con el jugador el 22/12/2026: sección 6.1.)

**Tests:**
- Devaluar abarata las exportaciones y encarece las importaciones, los precios y la deuda en divisas.
- Mantener una moneda más cara de lo que dice el mercado agota las reservas y acaba en crisis.
- Salir del euro empeora la economía al principio.

**Prueba en el PC:** devaluar la moneda de un país y ver sus exportaciones al cabo de 6 meses; con España, salir del euro y seguir los precios, la prima de riesgo y el paro.
**Hecho cuando:** cada país tiene su régimen de moneda y se puede cambiar.

#### Fase 28 — v0.29.0 · Bancos, bolsa y crisis
**Objetivo:** crisis financieras con causa, decisiones y contagio.
**Tareas**
1. Motor de los bancos: de tres a cinco por país, con capital, créditos, hipotecas y dinero en otros países; precio de la vivienda y burbujas; regular el capital y las hipotecas, también la IA.
2. Crisis banco a banco, un suceso con plazo y cinco salidas; contagio según la exposición, y protegerse o ayudar al país en crisis.
3. Banca pública y bolsa: el índice de cada país, las medidas en una caída, el dinero del Estado en bolsa y la venta de los bancos nacionalizados.
4. **Audiovisual:** contagio animado en el mapa, emblemas de los bancos, gráficos de la bolsa y de la vivienda y sonidos.

(Concretada con el jugador el 22/12/2026: sección 6.1.)

**Tests:**
- Una crisis bancaria se contagia a los socios con mucha exposición.
- Con poca regulación el crédito crece más y las crisis son peores; con mucha, se crece menos.
- Ninguna salida es gratis: dejar caer un banco grande arrastra a otros, y rescatarlo sube la deuda.
- Comprar en bolsa puede hacer perder dinero al Estado.

**Prueba en el PC:** seguir en el mapa el contagio de una crisis en una partida de prueba, decidir qué hacer con cada banco en apuros e invertir en la bolsa de otro país.
**Hecho cuando:** puede producirse una crisis financiera y contagiarse.

**Ajustes (v0.29.1, petición del jugador tras fusionar la v0.29.0: que los bancos no solo perjudiquen):** acuerdos de crédito con un sector, participar en un banco y centro financiero (sección 6.1).

#### Fase 29 — v0.30.0 · Consejo de Ministros
**Objetivo:** gobernar desde los ministerios.
**Tareas**
1. Motor de los ministros: competencia, lealtad, ideología y perfil; ocho candidatos por ministerio según el sistema del país; nombrar y cesar con sus consecuencias, y lo que cambian en su ministerio. También la IA.
2. Propuestas de los ministros y cómo se aprueban según el sistema y las leyes de cada país (acuerdo del Consejo, decreto ley, vía de urgencia, orden ejecutiva, decreto o proyecto de ley); choques entre ministros.
3. Lo que se hace desde Presidencia, si el sistema lo permite: remodelar el Gobierno, fusionar o suprimir ministerios, campañas y ministerios prioritarios.
4. Pantalla del Consejo de Ministros: el orden del día con las propuestas, los ministerios de la sección 6.4 con su ministro, su presupuesto y sus alertas, y Presidencia. **Audiovisual:** retratos genéricos de los ministros y sonidos (los iconos de los ministerios llegaron antes, en la v0.8.2).

(Concretada con el jugador el 22/12/2026: sección 6.4.)

**Tests:**
- Cada ministerio tiene datos para todos los países.
- Con un mal ministro, el mismo dinero rinde menos; cambiar de ministro a menudo empeora el ministerio.
- Lo que el sistema de un país no permite no se puede hacer.

**Prueba en el PC:** abrir el Consejo de Ministros, cesar a un ministro, elegir a otro y aceptar o rechazar una propuesta; comparar lo que se puede hacer con España y con Estados Unidos.
**Hecho cuando:** todo lo construido hasta ahora se maneja desde los ministerios.

#### Fase 30 — v0.31.0 · Asesores, noticias e informe del mes
**Objetivo:** estar informado sin tener que buscar.
**Tareas**
1. Asesores: avisos con propuestas de medidas.
2. Centro de notificaciones (las noticias ya están desde la Fase 23).
3. Panel «Informe del mes».
4. **Audiovisual:** sonidos de notificación e ilustración del informe del mes.

**Tests:** cada aviso de un asesor trae al menos una propuesta que se puede aplicar.
**Prueba en el PC:** leer el informe del mes y aplicar la propuesta de un asesor.
**Hecho cuando:** el jugador se entera de lo importante sin buscarlo.

#### Fase 31 — v0.32.0 · Deuda con consecuencias
**Objetivo:** que endeudarse tenga un precio y que quebrar se note.
**Tareas**
1. Castigo gradual: con más deuda, más intereses, menos crecimiento y menos popularidad, también con moneda propia, y siempre a la vista.
2. Quiebra por fases: proveedores, sueldos y pensiones, disturbios y caída del Gobierno, con decisiones en cada una.
3. Pantalla de la quiebra, fin de la partida (se puede desactivar al crearla) y avisos de ministros y asesores.
4. **Audiovisual:** el peso de la deuda en gráficos, ilustración de la quiebra y sonidos.

**Tests:** Estados Unidos con un 50 % más de gasto acaba peor que sin él; Japón, con su deuda de 2010, no quiebra por eso solo; dejar de pagar resta popularidad y, si no se actúa, cae el Gobierno.
**Prueba en el PC:** subir mucho el gasto con Estados Unidos y ver qué hace la deuda; llevar a España a la quiebra y tratar de salvarla.
**Hecho cuando:** la deuda alta empeora un país poco a poco, y una quiebra puede acabar con el Gobierno.

#### Fase 32 — v0.33.0 · Jugar con la deuda
**Objetivo:** que la deuda también sirva para ganar algo.
**Tareas**
1. Deuda para invertir: préstamos con un fin concreto, que dan crecimiento si el fin es bueno.
2. A quién se debe: bancos, población (con sus bonos), fondos y otros países, que piden distinto interés y pueden presionar.
3. Comprar deuda de otros países: intereses, influencia y el riesgo de que no paguen.
4. **Audiovisual:** el reparto de la deuda en un gráfico, iconos de los acreedores y sonidos.

**Tests:** una inversión bien elegida paga su deuda y una mala, no; un país acreedor puede presionar; prestar a quien quiebra cuesta dinero.
**Prueba en el PC:** pedir un préstamo para obras y otro para gasto corriente, y comparar; vender deuda a otro país y comprar la suya.
**Hecho cuando:** la deuda bien usada se paga sola y deber a otro país tiene consecuencias.

#### Fase 33 — v0.34.0 · Acciones de cada ministerio
**Objetivo:** decidir en cualquier momento, sin esperar a que alguien lo proponga.
**Tareas**
1. Catálogo de acciones: varias por ministerio, con su coste, su plazo, su riesgo y sus efectos.
   - Respuestas del jugador (23/12/2026): las cuatro clases (operaciones rápidas, programas, intervenir en un sector y emergencias); el único límite es el dinero; se decide el tamaño, la duración y **también el lugar**; el ministro solo da su opinión.
2. Pestaña «Acciones» de cada ministerio y buscador de acciones, con la mecánica de Power & Revolution y el estilo del juego.
3. La IA también las usa.
4. **Audiovisual:** iconos de las acciones y sonidos al ordenarlas.

**Tests:** cada ministerio tiene varias acciones; hechas mal, empeoran algo.
**Prueba en el PC:** abrir tres ministerios distintos y ordenar una acción en cada uno.
**Hecho cuando:** cada ministerio ofrece decisiones propias con sus consecuencias.

#### Fase 34 — v0.35.0 · Reuniones con personajes
**Objetivo:** hablar con quienes tienen poder y negociar con ellos.
**Tareas**
1. Personajes: ministros, sindicatos, empresarios, oposición, prensa y líderes de otros países, con su carácter, sus intereses y lo que piensan del jugador.
2. Reuniones: pedir, ofrecer, prometer o amenazar; recuerdan lo que se les dijo y si se cumplió.
3. Agenda: convocar reuniones y recibir a quien las pide.
4. **Audiovisual:** escena de la reunión con los retratos y sus gestos.

**Tests:** una promesa incumplida se recuerda y perjudica; una cumplida ayuda.
**Prueba en el PC:** reunirse con un sindicato antes de un recorte y con el líder de otro país.
**Hecho cuando:** lo que se dice en una reunión cambia lo que pasa después.

**Plan aprobado por el jugador (23/12/2026):**

- **Cómo es una reunión:** las dos cosas. Una conversación corta por turnos cambia la actitud del personaje; después, una mesa con cifras: qué se pide y qué se da a cambio (dinero, una promesa, una amenaza). Antes de proponer se ve la probabilidad de que acepte y lo que cambia. Puede aceptar, rechazar o hacer una contraoferta.
- **Con quién:** sindicatos, empresarios, oposición, prensa, regiones, ministros y líderes de otros países.
- **Quién la pide:** casi siempre el jugador. Un personaje, como mucho una vez al mes y solo con un motivo; sale en la agenda con un aviso discreto y caduca con una pequeña consecuencia.
- **Límite:** una agenda con días. Cada reunión ocupa unos cuantos; la de un líder extranjero, más.

**Ajuste de la agenda (v0.35.1; decisión del jugador, 24/12/2026: «como en Power & Revolution, se puede programar en cualquier día» y que avise de las fechas importantes):**

- **Días reales:** desaparece el cupo de diez días al mes. Cada cita ocupa sus días en el calendario, no puede haber dos a la vez y un líder de otro país necesita unos días de antelación.
- **El día de la cita:** la partida se para y se abre la reunión. Las demás fechas (una votación, una firma…) avisan con una tarjeta que no la para.
- **Votaciones con fecha:** una ley de impuestos se registra y se vota unas semanas después; hasta entonces se puede negociar o retirar. Las leyes, los partidos y los debates completos siguen en la Fase 69.
- **Organismos:** en la agenda salen las reuniones que ya cambian algo (los tipos del banco central o del BCE); las demás llegarán con sus votaciones en la Fase 61.

**Personajes (f34-t1, `src/sim/personajes.ts`):** cada uno tiene un carácter (dialogante, duro, interesado, idealista, orgulloso o prudente), unos intereses y una opinión del Gobierno de 0 a 100. La opinión se calcula sumando motivos, y en pantalla se ve cada uno con sus puntos: el paro, los precios, los impuestos, los servicios que le importan, el dinero que recibe, los escándalos y lo que recuerda. Cuenta también sin reuniones, frente a la que tenía en 2010: los sindicatos descontentos convocan más huelgas, las empresas cierran o se trasladan más, la oposición quita votos, la prensa resta popularidad y en las regiones hay más manifestaciones. Parámetros en `src/sim/config/personajes.json`.

**Reuniones (f34-t2, `src/sim/reuniones.ts`):** al convocar una, el tiempo se para y se abre su ventana.

- **Conversación (`conversacion.ts`):** tres temas, casi siempre lo que peor va para él. Se responde escuchando, con datos, reconociendo su labor o con firmeza. Cada respuesta enseña su probabilidad de sentar bien, y lo que suma o resta a su actitud (de −30 a 30). Los datos convencen si el país va bien en ese tema y se vuelven en contra si va mal; repetir un tono convence menos; el carácter cambia lo que funciona. Se puede pasar directamente a la mesa.
- **Mesa (`negociacion.ts`):** hay tres intentos. La probabilidad se enseña sumada por partes: lo que se pide, su opinión, la conversación, el dinero, la promesa, la amenaza, la fuerza del Gobierno y lo que resta repetir lo mismo, tener promesas pendientes con él o haberse visto hace poco. Si le falta poco, hace una contraoferta, y aceptarla es seguro.
- **Peticiones:** los sindicatos pueden frenar las huelgas, no protestar por un recorte o moderar los salarios; la patronal, evitar despidos, invertir, contener los precios o apoyar los impuestos; la oposición, dar votos o una tregua; la prensa, suavizar las noticias o explicar los recortes; las regiones, ahorrar o reforzar los servicios; un ministro, rendir más, ahorrar o no dimitir; un líder, comercio, apoyo, un préstamo o una ayuda si el país está en apuros.
- **Promesas (`promesas.ts`):** todas se comprueban con las cifras del país y tienen un plazo. Cumplirla mejora su opinión y la «palabra del Gobierno» (de 0 a 100, multiplica lo que valen las promesas y las amenazas). Romperla anula el acuerdo, quita popularidad y palabra, la recuerdan todos y trae represalias durante meses.
- **Amenazas:** suben la probabilidad con unos caracteres y la bajan con otros. Si no hay acuerdo, hay que cumplirla (tiene un coste) o retirarla (la palabra vale menos).
- **Nada es gratis:** ceder sin recibir nada baja su opinión; pagar a los sindicatos, la patronal, la oposición o la prensa puede acabar publicándose, y volver a conseguir lo mismo hace cada vez menos.

**Agenda (f34-t3 y f34-a1; `src/sim/citas.ts` y `src/sim/agenda-reuniones.ts`):** un calendario en el que se programan las reuniones, hasta 120 días por delante. Un ministro ocupa 2 días; un personaje del país, 3; un líder de otro país, 5, con 7 de antelación. No puede haber dos citas a la vez, ni dos con la misma persona en un mes. Con los demás también se puede hablar hoy mismo.

- **El día de la cita,** a las 10:00, la partida se para y empieza la reunión con quien ocupe el cargo entonces.
- **Cambiarla o cancelarla:** cancelar baja la opinión de la otra parte 1 punto, y 4 si falta menos de una semana. Cambiarla de día no cuesta nada con tiempo, y 2 puntos a última hora.
- **Peticiones:** el primer día del mes, como mucho un personaje pide una reunión, y solo si tiene un motivo: algo que le importa va mal y su opinión es baja, un ministro con poca lealtad o un líder con muy buena o muy mala relación. Llega con una propuesta ya hecha, ocupa un día menos y viene con mejor actitud. Sin respuesta en el mes, su opinión baja 4 puntos; si se rechaza, 2. El mismo no insiste en seis meses. El aviso es una tarjeta que no para la partida, de un tipo propio («Reuniones») en los ajustes de avisos.
- **En pantalla:** la agenda se abre también con un clic en la fecha de la barra. Se escoge un día y a quién convocar, o al revés: el botón «Reunirse» (en los personajes, los ministros, cada ministerio, el Parlamento y la ficha de los demás países) abre el calendario con los días disponibles. La pestaña «Compromisos» enseña la palabra del Gobierno, las promesas pendientes con lo que falta y los acuerdos, represalias y amenazas en vigor.

**Votaciones con fecha (f34-a2; `registrarImpuestos` y `retirarTramite` en `src/sim/medidas.ts`):**

- **Registrar:** una ley de impuestos se vota a los 30 días (el lunes siguiente si cae en fin de semana). Hasta entonces no cambia nada, y ese impuesto no se puede llevar en otra ley. Por decreto, donde no se vota, sigue valiendo en el momento.
- **Mientras tanto:** en Política › Parlamento, en el Consejo de Ministros y en «Decisiones pendientes» sale con su fecha y con cómo se votaría hoy. Se puede hacer una campaña para explicarla, reunirse con la oposición o retirarla (−0,6 de popularidad, siempre menos que perder la votación).
- **El día de la votación** cuenta el apoyo que haya entonces: si ha bajado la popularidad o se ha roto un acuerdo, una ley que se ganaba puede perderse. El resultado llega en una tarjeta que no para la partida y abre el recuento; en Ajustes se puede pedir que la pare.

**Firmas (f34-a3; `src/sim/firmas.ts`):**

- **Con fecha:** un acuerdo migratorio se acuerda en la reunión y se firma a los 30 días, en día laborable. Hablar de comercio abre, desde la Fase 57, la negociación de un tratado (6.10 ter). Hasta entonces no cambia nada y no se puede pedir otro al mismo país. Los demás acuerdos valen desde la reunión.
- **Puede no firmarse:** si la opinión de la otra parte baja más de 8 puntos antes de ese día (una amenaza, una promesa rota…), no firma y se pierden 0,8 puntos de popularidad. En «Compromisos» se ve la opinión de hoy y la mínima.
- **Anularla** baja su opinión 6 puntos durante un año y la palabra del Gobierno, 4.
- **El día de la firma** no para la partida: llega una tarjeta con «Ver la firma», que enseña el documento con las dos banderas, las dos firmas (cada persona tiene la suya) y lo que cambia en cada país. Dos sonidos propios: se firma y no se firma.

**Fechas importantes (f34-a3; `src/sim/fechas-senaladas.ts`):** la agenda enseña también, cada una con su icono y un botón que lleva a donde se decide: votaciones, decisiones de los tribunales, firmas, reuniones del banco central sobre los tipos de interés (solo las que influyen en el país), fin del mandato de su gobernador, entrada en vigor de cambios del presupuesto y de los impuestos, vencimientos de deuda, fin de las medidas de los ministerios, plazos de las promesas, de las peticiones y de las respuestas a una emergencia, y fin de los acuerdos. Las votaciones y las firmas pasadas se quedan seis meses en el calendario. Al pasar el ratón por la fecha de la barra salen las tres próximas. Las reuniones de los demás organismos llegan con ellos (Fase 61).

**La sala (f34-t4, `src/av/escena-reunion.ts`):** la ventana enseña la sala desde el sitio de quien gobierna, con el personaje al otro lado de la mesa. Cada tipo de personaje tiene la suya: carteles y pancarta (sindicatos), una ciudad tras el ventanal (patronal), las columnas de la cámara (oposición), portadas (prensa), un mapa (regiones), una estantería (ministros) y las dos banderas (líderes). La cara y los brazos cambian con la actitud: neutral, receptivo, molesto, la mano tendida si hay acuerdo y la silla vacía si se levanta. Asiente o niega al responder. Siete sonidos propios (empieza, sienta bien, sienta mal, contraoferta, acuerdo, sin acuerdo y petición) y cuatro iconos.

Parámetros en `src/sim/config/reuniones.json`.

#### Fase 35 — v0.36.0 · Demografía
**Objetivo:** población viva.
**Tareas**
1. Pirámide de edades, natalidad, mortalidad y envejecimiento, con la pantalla de población y su proyección.
2. Migración entre países según la renta, el paro, la seguridad y las leyes, y política migratoria con palancas.
3. Medidas de población: ayudas por hijo, permisos y guarderías, planificación familiar y retorno de emigrados.
4. **Audiovisual:** pirámide de población animada, iconos y sonidos, con los refugiados y los acuerdos migratorios con otros países.

**Decisiones del jugador (24/12/2026):** la migración se decide con palancas con cifras y con acuerdos con otros países; hay cuatro medidas de población; ante una llegada grande de refugiados se decide con un aviso que no para la partida; y el ritmo es el real, con una proyección a 2030 y 2050 que enseña qué cambia cada decisión.

**Tests:** 10 años de simulación dan cifras de población cercanas a las reales de 2020 (±5 % en los países grandes).
**Prueba en el PC:** ver la pirámide de Japón y la de Nigeria.
**Hecho cuando:** la demografía evoluciona de forma creíble.

#### Fase 36 — v0.37.0 · Población por región
**Objetivo:** la población se reparte y se mueve dentro de cada país (6.14 ter).
**Tareas**
1. Población por región y urbanización, con el reparto de la inversión y los planes para una región.
2. Pantalla de las regiones, ficha de cada región y capa del mapa.
3. **Audiovisual:** flujos migratorios animados en el mapa.

**Decisiones del jugador (25/12/2026):** se puede ayudar a una región que pierde habitantes (cuesta dinero y las demás lo critican) y repartir la inversión pública entre las grandes ciudades y las regiones con menos renta.

**Tests:** la suma de la población de las regiones es igual a la del país en todo momento.
**Prueba en el PC:** ver en la capa de población cómo crecen las capitales en 5 años.
**Hecho cuando:** la población de cada región evoluciona.

> 🎮 **HITO ALFA 1:** ya se puede jugar a gestionar la economía de un país en el tiempo. Partida de prueba recomendada: España 2010–2014.

---

### ETAPA C · Alfa 2: servicios e infraestructuras

#### Fase 37 — v0.38.0 · Mercado laboral
**Objetivo:** salarios, contratos y protección por desempleo (6.13).
**Tareas**
1. Salario mínimo y medio, jornada, despido, temporalidad, convenios colectivos y poder sindical.
2. Prestación por desempleo, renta mínima y dependencia.
3. **Audiovisual:** iconos del mercado laboral y de las prestaciones.

**Tests:** subir mucho el salario mínimo sube los salarios bajos y, por encima de cierto nivel, el paro.
**Prueba en el PC:** subir el salario mínimo y ver el paro al cabo de un año.
**Hecho cuando:** el mercado laboral responde a las leyes y al salario mínimo.

#### Fase 38 — v0.39.0 · Pensiones y huelgas
**Objetivo:** sistema de pensiones y primeros conflictos laborales.
**Tareas**
1. Pensiones: reparto o capitalización, edad de jubilación, fondo de reserva y sostenibilidad según la demografía.
2. Huelgas sectoriales y generales (versión básica; se amplía en la Fase 66) y acciones del Ministerio de Trabajo.
3. **Audiovisual:** gráfico de la proyección de las pensiones y animación y sonido de las huelgas.

**Tests:** subir la edad de jubilación mejora el saldo de las pensiones y empeora la satisfacción de los mayores.
**Prueba en el PC:** reformar las pensiones y ver la proyección a 20 años.
**Hecho cuando:** el sistema de pensiones responde a la demografía y a las reformas.

#### Fase 39 — v0.40.0 · Sanidad
**Objetivo:** sistema sanitario (6.11).
**Tareas**
1. Indicadores: esperanza de vida, mortalidad infantil, personal, camas y listas de espera.
2. Modelos público universal, mixto y privado; copago.
3. Personal sanitario: formación (se enlaza con la educación en la Fase 41) y emigración.
4. **Audiovisual:** iconos sanitarios.

**Tests:** recortar el gasto sanitario empeora las listas de espera en meses y la esperanza de vida en años.
**Prueba en el PC:** recortar la sanidad un 20 % y observar los avisos del asesor.
**Hecho cuando:** la sanidad responde al gasto con retrasos realistas.

#### Fase 40 — v0.41.0 · Epidemias
**Objetivo:** brotes que se extienden entre países.
**Tareas**
1. Epidemias básicas con contagio entre países según el comercio y los viajes.
2. Acciones: contratar personal, vacunación, cuarentenas y campañas de prevención.
3. **Audiovisual:** animación de la propagación en el mapa y sonidos de alerta sanitaria.

**Tests:** una epidemia se extiende más rápido entre países muy relacionados y la vacunación la frena.
**Prueba en el PC:** en una partida de prueba con una epidemia, seguirla en el mapa y vacunar.
**Hecho cuando:** las epidemias se propagan y se pueden contener.

#### Fase 41 — v0.42.0 · Educación
**Objetivo:** sistema educativo (6.12).
**Tareas**
1. Niveles educativos, escolarización, abandono, calidad y universitarios.
2. Profesorado, becas, tasas y acciones del Ministerio de Educación.
3. Efectos con retraso en la productividad, el paro estructural y los investigadores.
4. **Audiovisual:** iconos de los niveles educativos y gráficos de los efectos con retraso.

**Tests:** más gasto en educación mejora la productividad a 10–15 años, no antes.
**Prueba en el PC:** comparar la calidad educativa de varios países en una capa del mapa.
**Hecho cuando:** la educación alimenta la economía a largo plazo.

#### Fase 42 — v0.43.0 · Infraestructuras
**Objetivo:** infraestructuras por región que envejecen (6.5).
**Tareas**
1. Modelo genérico de infraestructura: tipo, capacidad, estado, coste, plazo, mantenimiento y empleo.
2. Infraestructuras iniciales de 2010 estimadas por región (hospitales, colegios, universidades, prisiones y comisarías).
3. Degradación sin mantenimiento.
4. **Audiovisual:** iconos de cada tipo de infraestructura.

**Tests:** una infraestructura sin mantenimiento pierde capacidad.
**Prueba en el PC:** ver los hospitales y colegios de varias regiones de España.
**Hecho cuando:** cada región tiene sus infraestructuras de 2010.

#### Fase 43 — v0.44.0 · Obras
**Objetivo:** construir y mantener infraestructuras.
**Tareas**
1. Cola de obras por ministerio, prioridades y retrasos por falta de presupuesto o corrupción.
2. Pantalla «Infraestructuras» y capa del mapa.
3. **Audiovisual:** animación de la obra en curso y de la inauguración, sonidos de construcción y, si aporta al juego, maquetas 3D sencillas de los edificios en la ficha de región.

**Tests:** una obra sin presupuesto se retrasa.
**Prueba en el PC:** construir un hospital en una región y seguirlo hasta su inauguración.
**Hecho cuando:** las obras se construyen, cuestan y afectan a los indicadores regionales.

#### Fase 44 — v0.45.0 · Transporte
**Objetivo:** redes de transporte.
**Tareas**
1. Carreteras, autopistas, ferrocarril convencional y de alta velocidad, metro, puertos y aeropuertos por región.
2. Índice de conectividad regional (productividad, turismo y comercio) y conexiones entre regiones y con otros países.
3. **Audiovisual:** trazado de las redes en el mapa con tráfico animado, iconos de cada medio y capa de transporte.

**Tests:** mejorar la conectividad de una región aumenta su producción.
**Prueba en el PC:** ver la red de alta velocidad de España en 2010 en la capa de transporte.
**Hecho cuando:** el transporte influye en la economía regional.

#### Fase 45 — v0.46.0 · Energía: centrales y demanda
**Objetivo:** producir la electricidad que se consume (6.6).
**Tareas**
1. Centrales por tipo y región con su capacidad y su factor de carga (datos de 2010).
2. Demanda eléctrica por sectores y hogares.
3. **Audiovisual:** iconos de las centrales por tipo y gráfico del mix eléctrico.

**Tests:** la generación inicial de cada país cuadra con sus datos de 2010 (±5 %).
**Prueba en el PC:** ver el mix eléctrico de Francia y el de Polonia.
**Hecho cuando:** cada país produce su electricidad de 2010.

#### Fase 46 — v0.47.0 · Red eléctrica, precios y apagones
**Objetivo:** la electricidad llega o no llega.
**Tareas**
1. Red de transporte entre regiones e interconexiones internacionales.
2. Precios mayorista y minorista; apagones.
3. **Audiovisual:** animación del flujo eléctrico en la red y efecto visual y sonoro de los apagones.

**Tests:** cerrar centrales sin reponer capacidad provoca subida de precios y apagones.
**Prueba en el PC:** cerrar todas las nucleares y observar la previsión y el resultado con los años.
**Hecho cuando:** la energía limita y encarece la economía de forma realista.

#### Fase 47 — v0.48.0 · Combustibles y pantalla de Energía
**Objetivo:** petróleo y gas, y gestión desde el Ministerio de Energía.
**Tareas**
1. Combustibles: petróleo y gas producidos o importados, gasoductos, gas natural licuado y reservas estratégicas.
2. Pantalla «Energía» (mix, demanda, red y precios), capa del mapa y acciones del Ministerio de Energía.
3. **Audiovisual:** gráficos animados de la pantalla de Energía y, si aporta al juego, maqueta 3D de cada tipo de central.

**Tests:** cortar el gas importado sube el precio de la electricidad.
**Prueba en el PC:** construir una central y ver el cambio en el mix y en el precio.
**Hecho cuando:** la energía se gestiona por completo desde su ministerio.

#### Fase 48 — v0.49.0 · Telecomunicaciones
**Objetivo:** red y telecomunicaciones (6.7).
**Tareas**
1. Fibra, 3G/4G, centros de datos, ciberseguridad y control de internet.
2. Efectos en la productividad de los servicios, el sector TIC, la educación y los jóvenes.
3. **Audiovisual:** iconos de telecomunicaciones y animación del despliegue de cobertura en el mapa.

**Tests:** más cobertura de banda ancha mejora la productividad de los servicios.
**Prueba en el PC:** desplegar fibra en una región y comprobar el efecto.
**Hecho cuando:** las telecomunicaciones influyen en la economía.

#### Fase 49 — v0.50.0 · Vivienda y agua
**Objetivo:** completar los servicios básicos.
**Tareas**
1. Vivienda: precio, vivienda pública, regulación del alquiler y sinhogarismo.
2. Agua: presas, depuradoras, desaladoras, regadíos y estrés hídrico.
3. **Audiovisual:** iconos de vivienda y agua.

**Tests:** más vivienda pública reduce el sinhogarismo; sin agua suficiente baja la producción agraria.
**Prueba en el PC:** construir vivienda pública y ver el precio del alquiler.
**Hecho cuando:** todos los ministerios de servicios tienen contenido real.

> 🎮 **HITO ALFA 2:** el país completo funciona por dentro: servicios, obras, transporte y energía.

---

### ETAPA D · Alfa 3: economía real y mundo conectado

#### Fase 50 — v0.51.0 · Recursos naturales
**Objetivo:** recursos con reservas y producción (6.8).
**Tareas**
1. Reservas y producción por país y región (datos de 2010), completando la producción de hierro, níquel y tierras raras que faltó en la Fase 1.
2. Agotamiento, exploración y descubrimientos.
3. **Audiovisual:** iconos de los 18 recursos y capa de recursos en el mapa.
4. Pantalla «Recursos»: minas, búsquedas, bosques y pesca.

**Tests:** producir agota las reservas; ningún país produce un recurso del que no tiene reservas.
**Prueba en el PC:** ver en la capa de recursos dónde están el petróleo y el litio.
**Hecho cuando:** cada país tiene sus recursos de 2010.

#### Fase 51 — v0.52.0 · Precios mundiales de los recursos
**Objetivo:** mercado mundial de recursos.
**Tareas**
1. Precios mundiales por oferta y demanda, con volatilidad.
2. Acciones: licencias, regalías, nacionalización, prohibición de exportar y reservas estratégicas.
3. **Audiovisual:** gráfico de precios mundiales en movimiento y animación de los descubrimientos.

**Tests:** cortar la producción de un gran exportador sube el precio mundial.
**Prueba en el PC:** como Arabia Saudí, reducir la producción de petróleo y ver el precio.
**Hecho cuando:** los recursos generan ingresos y dependencias reales.

#### Fase 52 — v0.53.0 · Sectores productivos
**Objetivo:** la economía dividida en unos 28 sectores (6.9).
**Tareas**
1. Sectores con producción, empleo, salarios, productividad e inversión.
2. Insumos entre sectores (tabla simplificada), de recursos y de energía.
3. **Audiovisual:** iconos de los 28 sectores.

**Tests:** el PIB es la suma de los sectores; una subida del petróleo encarece la energía, frena la industria y beneficia a los productores.
**Prueba en el PC:** ver los sectores más grandes de Alemania y de Arabia Saudí.
**Hecho cuando:** el PIB es la suma de sectores interconectados.

#### Fase 53 — v0.54.0 · Política industrial
**Objetivo:** actuar sobre cada sector.
**Tareas**
1. Subvenciones y planes industriales por sector.
2. Pantalla de sectores dentro de «Economía».
3. **Audiovisual:** diagrama animado de los insumos entre sectores.

**Tests:** subvencionar un sector aumenta su empleo y cuesta lo previsto.
**Prueba en el PC:** lanzar un plan para el sector automoción y seguir su empleo.
**Hecho cuando:** el jugador puede impulsar cualquier sector.

#### Fase 54 — v0.55.0 · Empresas
**Objetivo:** empresas agregadas, públicas y privadas.
**Tareas**
1. Las grandes empresas de cada país, públicas y privadas; las demás, agregadas en su sector.
2. Nacionalizar, privatizar, dar órdenes, rescatar y crear empresas públicas.
3. **Audiovisual:** emblemas genéricos de empresas por sector (sin logotipos reales).

**Tests:** nacionalizar pasa los beneficios de la empresa al presupuesto.
**Prueba en el PC:** comprar una empresa, pedirle que baje los precios y ver el impacto en el presupuesto y en lo que gana.
**Hecho cuando:** el Estado puede ser empresario.

#### Fase 55 — v0.56.0 · Inversión extranjera y fusiones
**Objetivo:** las empresas responden al entorno.
**Tareas**
1. Inversión extranjera directa y más motivos para que las empresas se vayan: salarios, energía y riesgo político (por los impuestos ya se van desde la Fase 25). Ofertas a las que buscan sitio y campañas para traerlas.
2. Autorizar, condicionar o bloquear fusiones y compras desde fuera, y cerrar sectores.
3. **Audiovisual:** animación en el mapa de inversiones, nacionalizaciones y deslocalizaciones.

**Tests:** con la energía cara o con riesgo político, se van más empresas.
**Prueba en el PC:** bajar el impuesto de sociedades y ver llegar inversión extranjera.
**Hecho cuando:** las empresas responden al entorno y al gobierno.

#### Fase 56 — v0.57.0 · Comercio: flujos
**Objetivo:** flujos comerciales entre países (6.10).
**Tareas**
1. Matriz de comercio bilateral inicial (datos de 2010 o modelo de gravedad).
2. Evolución según la demanda, los precios, la distancia, los aranceles y las relaciones. Misiones comerciales para abrir mercados y seguro para los exportadores (decisión de esta fase).
3. **Audiovisual:** líneas animadas de los flujos comerciales en el mapa.

**Tests:** el comercio inicial de cada país cuadra con su comercio de 2010 en % del PIB; si un gran cliente entra en crisis, bajan las ventas y la producción; una misión puede salir mal y se paga igual.
**Prueba en el PC:** ver en el mapa los principales socios de España.
**Hecho cuando:** el comercio conecta las economías del mundo.

#### Fase 57 — v0.58.0 · Comercio: política comercial
**Objetivo:** aranceles, tratados y sanciones.
**Tareas**
1. Contratos de exportación e importación, como en Power & Revolution (decisión del jugador, 24/12/2026): se negocia un producto, una cantidad, un precio y una duración, y solo se puede vender lo que se tiene almacenado, lo que se produce o lo que se prevé producir. Si después no se produce lo vendido, hay que comprarlo fuera o incumplir. Sustituyen al acuerdo comercial general de la Fase 34.
2. Aranceles por categoría, cuotas y subvenciones a la exportación; respuestas de los demás y denuncias ante la OMC; en las uniones aduaneras, con votación.
3. Tratados de libre comercio y uniones aduaneras, embargos y sanciones, y pantalla «Comercio» con los socios principales y las dependencias.
4. **Audiovisual:** iconos de los bienes comerciados.

**Tests:** sancionar a un socio reduce el comercio de ambos; no se puede vender más de lo que se tiene y se prevé producir, y vender de más obliga a comprar o a incumplir.
**Prueba en el PC:** poner aranceles a China y ver los precios, las exportaciones y su reacción.
**Hecho cuando:** la política comercial tiene efectos visibles.

#### Fase 58 — v0.59.0 · Relaciones internacionales
**Objetivo:** relaciones entre países (6.19).
**Tareas**
1. Relaciones bilaterales iniciales de 2010 (afinidad, alianzas y conflictos conocidos).
2. Imagen internacional.
3. Pantalla «Diplomacia» y capa de relaciones en el mapa.
4. **Audiovisual:** animación de los cambios de relación en el mapa.

**Tests:** las relaciones iniciales reflejan las alianzas y los conflictos conocidos de 2010.
**Prueba en el PC:** ver en la capa de relaciones los aliados de EE. UU. y los de Rusia.
**Hecho cuando:** las relaciones de 2010 son reconocibles.

#### Fase 59 — v0.60.0 · Acciones diplomáticas
**Objetivo:** hacer diplomacia.
**Tareas**
1. Embajadas, visitas oficiales y cumbres.
2. Tratados, ayuda, préstamos, sanciones, expulsión de diplomáticos y reconocimiento de Estados.
3. **Audiovisual:** iconos de las acciones, escenas ilustradas de visitas y cumbres y sonidos de firma de tratados.

**Tests:** las acciones hostiles bajan las relaciones y los aliados del afectado reaccionan.
**Prueba en el PC:** mejorar las relaciones con un país mediante visitas y un tratado.
**Hecho cuando:** la diplomacia tiene consecuencias económicas y políticas.

#### Fase 60 — v0.61.0 · Servicios secretos y juego sucio
**Objetivo:** conseguir por debajo de la mesa lo que no se consigue por las buenas.
**Tareas**
1. Servicio secreto: presupuesto, agentes y espiar a otros países.
2. Operaciones: sobornar, desacreditar a un rival o financiar a la oposición de otro país, con su probabilidad y su riesgo de escándalo.
3. Contraespionaje, y la IA también lo hace.
4. **Audiovisual:** informes secretos, iconos y sonidos.

**Tests:** una operación descubierta empeora las relaciones y la popularidad.
**Prueba en el PC:** espiar a un país y tratar de desacreditar a un rival.
**Hecho cuando:** una operación puede dar ventaja o acabar en un escándalo.

#### Fase 61 — v0.62.0 · Organizaciones internacionales
**Objetivo:** el orden internacional de 2010.
**Tareas**
1. ONU (Asamblea y Consejo de Seguridad con veto), UE, OTAN, OTSC, UA, ASEAN, Mercosur, OEA, Liga Árabe, OPEP, OCS, G8, G20, BRIC, FMI, Banco Mundial y OMC con sus miembros de 2010.
2. Propuestas y votaciones, con lo que votaría cada país y cómo convencerlo; las reuniones salen en la agenda.
3. Entrar, salir, suspender y expulsar; elección del Consejo de Seguridad y de quien dirige cada organización.
4. **Audiovisual:** un emblema propio para cada organización (ninguno es el oficial) y sala de votación animada.

**Tests:** los miembros de cada organización coinciden con los de 2010.
**Prueba en el PC:** proponer sanciones en el Consejo de Seguridad y ver el veto.
**Hecho cuando:** las organizaciones existen y votan.

#### Fase 62 — v0.63.0 · Organizaciones: beneficios y obligaciones
**Objetivo:** pertenecer a una organización tiene consecuencias.
**Tareas**
1. Uniones aduaneras que siguen a los miembros, fondos de la Unión Europea y límite de gasto.
2. Defensa común (gasto mínimo y misiones), préstamos del FMI y del Banco Mundial solo a sus miembros, y las obligaciones de cada organización.
3. Capa de alianzas en el mapa.
4. **Audiovisual:** animación de adhesiones y salidas en el mapa.

**Tests:** solicitar la entrada en la UE comprueba los requisitos y requiere unanimidad.
**Prueba en el PC:** con un país de la Unión Europea, cambiar en qué se gastan los fondos y ver el límite de gasto; y mirar la capa de alianzas en el mapa.
**Hecho cuando:** las organizaciones influyen en las decisiones de los países.

> 🎮 **HITO ALFA 3:** el mundo está conectado por la economía, el comercio y la diplomacia.

---

### ETAPA E · Beta 1: política

#### Fase 63 — v0.64.0 · Grupos sociales
**Objetivo:** la población se divide en grupos con intereses (6.14).
**Tareas**
1. Los 17 grupos sociales: tamaño por país, ideología, lo que les importa y lo contentos que están según todo el juego.
2. Pantalla Política › Sociedad con un desplegable de grupos, y lo que hacen: popularidad, trabajo, inversión, emigración y protestas.
3. Quién gana y quién pierde antes de decidir, y lo que se puede hacer por un grupo: reunirse, pactar, ayudar o hacer una campaña.
4. **Audiovisual:** iconos de los 17 grupos sociales.

**Tests:** una reforma impopular baja la satisfacción de los grupos afectados y no la de los demás.
**Prueba en el PC:** subir el salario mínimo y ver qué grupos mejoran y cuáles empeoran.
**Hecho cuando:** cada decisión tiene ganadores y perdedores visibles.

#### Fase 64 — v0.65.0 · Opinión pública
**Objetivo:** popularidad y temas de preocupación.
**Tareas**
1. Lo que preocupa: cuántos nombran cada tema y lo que pesa en cada grupo.
2. Popularidad del Gobierno y del líder, nota de los ministros y discursos sobre un tema.
3. Pantallas «Opinión pública» y «Popularidad», y cada preocupación en la lista de Sociedad.
4. **Audiovisual:** gráfico animado de lo que preocupa, mes a mes, e iconos de discurso y de opinión pública.

**Tests:** si el paro sube, el paro gana peso entre los temas de preocupación.
**Prueba en el PC:** ver cómo cambia la popularidad tras una medida impopular.
**Hecho cuando:** el gobierno tiene una popularidad que responde a su gestión.

#### Fase 65 — v0.66.0 · Medios de comunicación
**Objetivo:** lo que se cuenta influye en lo que se piensa.
**Tareas**
1. Libertad de prensa, medios públicos y privados y propaganda en los regímenes autoritarios.
2. Efecto de los medios en la opinión pública.
3. **Audiovisual:** portadas de prensa y cabeceras de televisión generadas.

**Tests:** con menos libertad de prensa, los escándalos afectan menos a la popularidad y más a la imagen internacional.
**Prueba en el PC:** leer las portadas del día tras una decisión importante.
**Hecho cuando:** los medios reflejan y amplifican lo que pasa.

#### Fase 66 — v0.67.0 · Protestas y estabilidad
**Objetivo:** la sociedad puede presionar al gobierno.
**Tareas**
1. Manifestaciones, huelgas (ampliación de la Fase 38), disturbios y revueltas.
2. Gestión de las protestas (diálogo, concesiones, policía y represión, con consecuencias) y estabilidad del régimen (6.14).
3. **Audiovisual:** animación de las protestas en el mapa y ambiente sonoro sintetizado de manifestación.

**Tests:** una baja satisfacción prolongada desencadena protestas; la represión baja la imagen internacional.
**Prueba en el PC:** provocar una huelga general y negociar su fin.
**Hecho cuando:** la sociedad puede presionar al gobierno.

#### Fase 67 — v0.68.0 · Partidos políticos
**Objetivo:** los partidos de 2010 (6.15).
**Tareas**
1. Ideología en 4 ejes.
2. Partidos reales de 2010 en unos 40 países (datos con fuente) y plantilla genérica para el resto.
3. **Audiovisual:** emblemas de los partidos a partir de su color y sus siglas (sin logotipos registrados).

**Tests:** todos los países tienen al menos un partido o una fuerza política coherente con su régimen.
**Prueba en el PC:** revisar los partidos de España, Reino Unido y Alemania en 2010.
**Hecho cuando:** el panorama político de 2010 es reconocible.

#### Fase 68 — v0.69.0 · Líderes y vida de los partidos
**Objetivo:** personajes políticos.
**Tareas**
1. Líderes y personajes con carisma, competencia, edad, ideología y escándalos.
2. Fundar, fusionar, dividir e ilegalizar partidos; pantalla «Partidos».
3. **Audiovisual:** retratos genéricos de los líderes y brújula ideológica animada.

**Tests:** fusionar dos partidos suma sus militantes y mezcla su ideología.
**Prueba en el PC:** abrir la pantalla de partidos y comparar a sus líderes.
**Hecho cuando:** los partidos tienen líderes y pueden cambiar.

#### Fase 69 — v0.70.0 · Parlamento: votaciones
**Objetivo:** el parlamento vota.
**Tareas**
1. Una o dos cámaras con los escaños de cada partido (desde la Fase 24 hay una, sin partidos).
2. Tramitación con plazos: los impuestos, las leyes y los presupuestos se registran, se debaten y se votan en una fecha fijada; hasta entonces los apoyos pueden cambiar y el Gobierno puede retirar la propuesta (sección 6.15).
3. Votación de leyes y presupuestos: disciplina de partido, ideología, presión y acuerdos.
4. **Audiovisual:** el hemiciclo por partidos (el recuento escaño a escaño ya está desde la Fase 24).

**Tests:** un gobierno en minoría no aprueba los presupuestos sin apoyos; ninguna propuesta se vota antes de su fecha.
**Prueba en el PC:** presentar los presupuestos en España, seguir su tramitación y ver la votación en el hemiciclo.
**Hecho cuando:** el presupuesto y las leyes dependen del parlamento.

#### Fase 70 — v0.71.0 · Parlamento: negociación y confianza
**Objetivo:** negociar y sobrevivir en el parlamento.
**Tareas**
1. Negociación de apoyos (concesiones, inversiones regionales y cargos).
2. Coaliciones, gobiernos en minoría, moción de censura, cuestión de confianza y disolución.
3. **Audiovisual:** escena ilustrada de la negociación y animación de la moción de censura.

**Tests:** una moción de censura con mayoría cambia el gobierno.
**Prueba en el PC:** negociar los presupuestos con un partido regional.
**Hecho cuando:** se puede gobernar en minoría negociando.

#### Fase 71 — v0.72.0 · Sistemas electorales
**Objetivo:** cómo se reparten los escaños.
**Tareas**
1. Sistemas D'Hondt, Sainte-Laguë, mayoritario, a dos vueltas, mixto y presidencial; barreras y circunscripciones.
2. Calendario electoral real (próximas elecciones desde 2010).
3. **Audiovisual:** capa de circunscripciones en el mapa.

**Tests:** con los votos reales de unas elecciones conocidas, el reparto da los escaños reales.
**Prueba en el PC:** ver la fecha de las próximas elecciones de varios países.
**Hecho cuando:** cada país tiene su sistema y su calendario electoral.

#### Fase 72 — v0.73.0 · Voto y encuestas
**Objetivo:** saber cómo votaría la gente.
**Tareas**
1. Modelo de voto (6.15).
2. Encuestas semanales con margen de error.
3. **Audiovisual:** gráfico animado de las encuestas.

**Tests:** con la misma situación, la intención de voto varía poco entre semillas.
**Prueba en el PC:** seguir las encuestas durante 6 meses de gestión.
**Hecho cuando:** las encuestas reflejan la gestión.

#### Fase 73 — v0.74.0 · Campaña y noche electoral
**Objetivo:** ganar o perder el poder en las urnas.
**Tareas**
1. Campaña: presupuesto, mítines por región, debates y promesas.
2. Noche electoral con resultados en el mapa por circunscripción; derrota del jugador al perder (de momento, fin de partida).
3. **Audiovisual:** recuento animado, sintonía y sonidos propios y carteles de campaña generados.

**Tests:** con una mala gestión, el gobierno pierde.
**Prueba en el PC:** jugar hasta las elecciones generales españolas de 2011.
**Hecho cuando:** se pueden ganar y perder elecciones en España y en 3 países más de prueba.

#### Fase 74 — v0.75.0 · Leyes: catálogo
**Objetivo:** catálogo de leyes (6.16).
**Tareas**
1. Formato de ley con opciones, efectos y reacciones.
2. Situación legal inicial de cada país en 2010 (leyes clave, con fuente cuando se pueda).
3. Catálogo inicial de unas 60 leyes de todas las categorías.
4. **Audiovisual:** iconos de las categorías de leyes.

**Tests:** cada ley tiene efectos y reacciones definidos.
**Prueba en el PC:** buscar las leyes vigentes en España en 2010.
**Hecho cuando:** cada país tiene su situación legal de 2010.

#### Fase 75 — v0.76.0 · Leyes: aprobación
**Objetivo:** cambiar las leyes.
**Tareas**
1. Mayorías y referéndums; leyes constitucionales.
2. Gobierno por decreto en los regímenes autoritarios.
3. Pantalla «Leyes» con buscador, filtros y previsión de votos, e historial de las leyes aprobadas y derogadas en la partida (petición del jugador).
4. **Audiovisual:** animación de la aprobación y la derogación de una ley.

**Tests:** cada ley se puede aprobar o derogar con la mayoría que le corresponde.
**Prueba en el PC:** aprobar una reforma laboral y ver sus efectos en 6 meses.
**Hecho cuando:** las leyes cambian el país de forma visible.

#### Fase 76 — v0.77.0 · Regímenes políticos
**Objetivo:** distintos sistemas políticos.
**Tareas**
1. Regímenes de 2010 (parlamentario, presidencial, monarquías, partido único, junta y teocracia) con los poderes del jugador en cada uno.
2. Lealtad del ejército y de las élites.
3. **Audiovisual:** iconos de los regímenes en la ficha y en la interfaz.

**Tests:** en cada régimen, el jugador solo tiene los poderes que le corresponden.
**Prueba en el PC:** jugar con un régimen autoritario y gobernar por decreto.
**Hecho cuando:** cada régimen funciona con sus reglas.

#### Fase 77 — v0.78.0 · Cambios de régimen
**Objetivo:** los regímenes pueden caer y transformarse.
**Tareas**
1. Golpes de Estado, revoluciones y transiciones democráticas.
2. Cambio de régimen por reforma constitucional.
3. **Audiovisual:** secuencias ilustradas, con sonido, de golpe de Estado, revolución y transición.

**Tests:** una estabilidad muy baja durante meses puede producir un golpe o una revolución.
**Prueba en el PC:** como un régimen autoritario, reprimir protestas y vigilar la lealtad del ejército.
**Hecho cuando:** los regímenes pueden caer y transformarse.

#### Fase 78 — v0.79.0 · Autonomía regional
**Objetivo:** el país por dentro (6.17, parte 1).
**Tareas**
1. Nivel de autonomía por región y competencias transferidas.
2. Financiación regional y agravios.
3. **Audiovisual:** banderas de las principales regiones (licencia libre y script reproducible).

**Tests:** transferir competencias cambia quién gestiona el gasto y la satisfacción regional.
**Prueba en el PC:** revisar las comunidades autónomas españolas y negociar su financiación.
**Hecho cuando:** cada región tiene su nivel de autonomía y su financiación.

#### Fase 79 — v0.80.0 · Gobiernos y elecciones regionales
**Objetivo:** las regiones tienen vida política propia.
**Tareas**
1. Gobiernos y parlamentos regionales en los países descentralizados.
2. Elecciones regionales; pantalla «Regiones».
3. **Audiovisual:** mapa animado de los resultados regionales.

**Tests:** unas elecciones regionales cambian el gobierno de la región y no el nacional.
**Prueba en el PC:** seguir unas elecciones autonómicas en España.
**Hecho cuando:** las regiones tienen vida política propia.

#### Fase 80 — v0.81.0 · Independentismo
**Objetivo:** movimientos de secesión (6.17, parte 2).
**Tareas**
1. Identidad, apoyo a la independencia y apoyo exterior por región, con los movimientos de 2010.
2. Acciones del gobierno central (diálogo, referéndum, intervención de la autonomía, ilegalización y represión) y capa de independentismo.
3. **Audiovisual:** banderas de los movimientos de 2010.

**Tests:** los agravios y la represión aumentan el apoyo a la independencia.
**Prueba en el PC:** ver Escocia, Cataluña y Quebec en la capa de independentismo.
**Hecho cuando:** los movimientos de 2010 existen y reaccionan.

#### Fase 81 — v0.82.0 · Referéndums y nuevos países
**Objetivo:** pueden nacer países nuevos.
**Tareas**
1. Referéndum pactado o unilateral, declaración unilateral y reconocimiento internacional.
2. Creación de un país nuevo en el mapa con su parte de población, deuda, ejército, infraestructuras, recursos y partidos; apoyar movimientos en otros países.
3. **Audiovisual:** animación del nacimiento de un país en el mapa (nueva frontera y bandera) y secuencia del referéndum.

**Tests:** una independencia pactada crea un país válido y jugable; la población total se conserva.
**Prueba en el PC:** autorizar un referéndum en Escocia y seguir el proceso.
**Hecho cuando:** pueden nacer países nuevos en la partida.

> 🎮 **HITO BETA 1:** el juego político completo: gobernar, negociar, ganar elecciones y gestionar el territorio.

---

### ETAPA F · Beta 2: tecnología y poder

#### Fase 82 — v0.83.0 · Árboles tecnológicos: importación
**Objetivo:** cargar las ~2.500 tecnologías del jugador (6.18).
**Tareas**
1. Script que lee los .docx de /fuentes/arboles/ (formato de 01_Energia.docx) y genera un JSON por rama.
2. Validación (identificadores únicos, prerrequisitos existentes, sin ciclos y costes completos) e informe de errores en /docs/tecnologias-informe.md.
3. **Audiovisual:** iconos de las 10 ramas.

**Tests:** las 10 ramas cargan sin errores; ninguna tecnología es inalcanzable.
**Prueba en el PC:** revisar el informe y corregir los errores que señale en los documentos.
**Hecho cuando:** todo el árbol está cargado y validado.

#### Fase 83 — v0.84.0 · Tecnologías: efectos y punto de partida
**Objetivo:** cada tecnología hace algo y cada país empieza con las suyas.
**Tareas**
1. Asignación de efectos a cada tecnología (propuesta automática por categoría, revisable por el jugador).
2. Estado inicial de 2010 de cada país según su nivel tecnológico.
3. **Audiovisual:** iconos de las categorías de tecnología, generados de forma sistemática.

**Tests:** cada tecnología tiene al menos un efecto; los países punteros empiezan con todo lo de 2010.
**Prueba en el PC:** comparar las tecnologías iniciales de EE. UU. y de Chad.
**Hecho cuando:** todas las tecnologías tienen efectos y estado inicial.

#### Fase 84 — v0.85.0 · Investigación
**Objetivo:** investigar.
**Tareas**
1. Puntos de investigación por rama (I+D público y privado, investigadores, centros y universidades).
2. Cola de proyectos y prioridades; consumo de dinero, personal, recursos e instalaciones.
3. Difusión, licencias y cooperación.
4. **Audiovisual:** efecto visual y sonoro al completar una tecnología.

**Tests:** sin las instalaciones necesarias no se puede investigar.
**Prueba en el PC:** poner tres tecnologías en cola y ver avanzar la primera.
**Hecho cuando:** se investiga con recursos reales.

#### Fase 85 — v0.86.0 · Árbol de investigación
**Objetivo:** ver y notar la tecnología.
**Tareas**
1. Aplicación de los efectos (desbloqueos y mejoras).
2. Pantalla «Investigación» con el árbol navegable y zoom.
3. **Audiovisual:** árbol tecnológico animado.

**Tests:** cada tecnología investigada aplica sus efectos.
**Prueba en el PC:** investigar una tecnología energética y ver el efecto en el mix.
**Hecho cuando:** la tecnología transforma la economía y desbloquea contenido.

#### Fase 86 — v0.87.0 · Fuerzas armadas
**Objetivo:** ejércitos de 2010 (6.20, parte 1).
**Tareas**
1. Efectivos, presupuesto, preparación, moral y experiencia por país (datos reales y estimaciones).
2. Reclutamiento: profesional, servicio obligatorio y reservistas.
3. **Audiovisual:** insignias de cada rama de las fuerzas armadas.

**Tests:** la potencia militar inicial ordena a los países de forma creíble (EE. UU., Rusia y China en cabeza).
**Prueba en el PC:** ver las fuerzas armadas de varios países.
**Hecho cuando:** cada país tiene sus fuerzas armadas de 2010.

#### Fase 87 — v0.88.0 · Equipamiento militar
**Objetivo:** comprar y fabricar armamento.
**Tareas**
1. Catálogo de equipamiento por tipo y generación tecnológica.
2. Compra a otros países y fabricación propia; pantalla «Ejército».
3. **Audiovisual:** siluetas vectoriales del equipamiento y, si aporta al juego, modelos 3D en su ficha.

**Tests:** sin la tecnología y la industria necesarias no se puede fabricar.
**Prueba en el PC:** comprar aviones a un aliado y ver el coste y el plazo.
**Hecho cuando:** cada país tiene un ejército gestionable.

#### Fase 88 — v0.89.0 · Unidades en el mapa
**Objetivo:** fuerzas visibles y desplegables.
**Tareas**
1. Agrupaciones (brigadas o divisiones, flotas y escuadrones) en el mapa.
2. Movimiento por regiones y rutas marítimas y aéreas.
3. **Audiovisual:** símbolos militares estándar y animación de movimientos y rutas.

**Tests:** una unidad tarda en llegar lo que marcan la distancia y el terreno.
**Prueba en el PC:** desplegar una flota y mover tropas entre regiones.
**Hecho cuando:** las fuerzas se mueven por el mapa.

#### Fase 89 — v0.90.0 · Bases y logística
**Objetivo:** abastecer a las tropas.
**Tareas**
1. Bases propias y en el extranjero por acuerdo.
2. Suministro y logística según el transporte (Fase 44); capa militar del mapa.
3. **Audiovisual:** sonidos de despliegue e indicadores de suministro.

**Tests:** una unidad sin suministro pierde preparación.
**Prueba en el PC:** abrir una base en un país aliado.
**Hecho cuando:** las fuerzas se mueven por el mapa con lógica.

#### Fase 90 — v0.91.0 · Guerra: declaración y frentes
**Objetivo:** empezar y seguir una guerra.
**Tareas**
1. Causas de guerra y declaración (parlamento, opinión pública, ONU y alianzas).
2. Guerras en curso en 2010 (Afganistán e Irak).
3. **Audiovisual:** pantalla de guerra con frentes y bajas.

**Tests:** no se puede declarar una guerra sin el apoyo parlamentario que exija el régimen.
**Prueba en el PC:** ver la guerra de Afganistán en curso al empezar.
**Hecho cuando:** se puede declarar la guerra cumpliendo sus requisitos.

#### Fase 91 — v0.92.0 · Combate
**Objetivo:** conflictos armados (6.20, parte 2).
**Tareas**
1. Combate por región: modelo tipo Lanchester con terreno, tecnología, aire, suministro y moral.
2. Bombardeos e impacto en infraestructuras y población.
3. **Audiovisual:** animaciones de combate y bombardeo, líneas de frente, sonido de combate sintetizado y, si aporta al juego, vista 3D de un combate.

**Tests:** el bando superior gana con más frecuencia, pero no siempre.
**Prueba en el PC:** iniciar un conflicto limitado y seguirlo en el mapa.
**Hecho cuando:** se puede librar una guerra completa.

#### Fase 92 — v0.93.0 · Ocupación e insurgencia
**Objetivo:** lo que pasa después de ganar.
**Tareas**
1. Ocupación de regiones, resistencia e insurgencia.
2. Refugiados y reconstrucción.
3. **Audiovisual:** flujos de refugiados en el mapa.

**Tests:** ocupar una región hostil cuesta dinero y bajas cada mes.
**Prueba en el PC:** ocupar una región y ver la resistencia.
**Hecho cuando:** la ocupación tiene costes.

#### Fase 93 — v0.94.0 · Paz y fronteras
**Objetivo:** cerrar los conflictos.
**Tareas**
1. Alto el fuego, armisticio, negociación y tratados de paz (anexión, retirada, reparaciones, cambio de régimen o independencia).
2. Cambio de fronteras en el mapa.
3. **Audiovisual:** animación del cambio de fronteras y escena ilustrada de la firma de la paz.

**Tests:** un tratado de paz con anexión mueve la región al nuevo país y conserva sus datos.
**Prueba en el PC:** firmar una paz con cesión territorial.
**Hecho cuando:** las guerras terminan y cambian el mapa.

#### Fase 94 — v0.95.0 · Interior y justicia
**Objetivo:** seguridad interior (6.21, parte 1).
**Tareas**
1. Criminalidad, policía y prisiones.
2. Independencia judicial y acciones de Interior y Justicia.
3. **Audiovisual:** iconos de seguridad y justicia.

**Tests:** más policía reduce la criminalidad con rendimientos decrecientes.
**Prueba en el PC:** aumentar la policía y ver la criminalidad al cabo de un año.
**Hecho cuando:** la seguridad interior responde a las decisiones.

#### Fase 95 — v0.96.0 · Corrupción y terrorismo
**Objetivo:** seguridad interior (6.21, parte 2).
**Tareas**
1. Corrupción: pérdidas de gasto, escándalos y lucha anticorrupción.
2. Grupos terroristas activos en 2010 y atentados.
3. **Audiovisual:** tratamiento visual y sonoro sobrio de atentados y escándalos.

**Tests:** más corrupción reduce la eficacia del gasto en todos los ministerios.
**Prueba en el PC:** lanzar un plan anticorrupción y ver los escándalos que destapa.
**Hecho cuando:** la seguridad interior influye en la política y la economía.

#### Fase 96 — v0.97.0 · Emisiones y clima
**Objetivo:** el planeta reacciona (6.22, parte 1).
**Tareas**
1. Emisiones por sector y país; contaminación local y su efecto en la salud.
2. Clima global simplificado.
3. **Audiovisual:** capa ambiental y de temperatura global.

**Tests:** más emisiones globales suben la temperatura con los años.
**Prueba en el PC:** ver la capa de emisiones y la temperatura al cabo de 10 años.
**Hecho cuando:** las emisiones calientan el planeta.

#### Fase 97 — v0.98.0 · Desastres y acuerdos climáticos
**Objetivo:** el planeta reacciona (6.22, parte 2).
**Tareas**
1. El clima cambia la frecuencia de las catástrofes de la Fase 23 (sequías, inundaciones, olas de calor).
2. Acuerdos climáticos.
3. **Audiovisual:** animaciones de cada tipo de desastre en el mapa y sonidos de desastre.

**Tests:** más emisiones globales aumentan con los años la frecuencia de desastres climáticos.
**Prueba en el PC:** sufrir un desastre y gestionar la reconstrucción.
**Hecho cuando:** el medio ambiente es un factor más del juego.

> 🎮 **HITO BETA 2:** todos los sistemas del GDD existen.

---

### ETAPA G · Beta 3: mundo vivo

#### Fase 98 — v0.99.0 · IA: personalidad y economía
**Objetivo:** los países no jugadores se gobiernan solos (6.24, parte 1).
**Tareas**
1. Personalidad de cada país (régimen, ideología e historia).
2. Decisiones mensuales: presupuesto, impuestos, obras y energía.
3. **Audiovisual:** iconos de las personalidades de los países y resumen visual de sus decisiones.

**Tests:** 10 años sin jugador: ningún país entra en una bancarrota absurda.
**Prueba en el PC:** observar cómo gestiona Francia su presupuesto durante 2 años.
**Hecho cuando:** los países no jugadores gestionan su economía.

#### Fase 99 — v0.100.0 · IA: leyes y crisis
**Objetivo:** los países no jugadores hacen política.
**Tareas**
1. Leyes coherentes con su gobierno.
2. Reacción a las crisis (paro, deuda y protestas).
3. **Audiovisual:** noticias ilustradas de las decisiones de otros gobiernos.

**Tests:** ningún país hace cambios incoherentes con su ideología.
**Prueba en el PC:** observar cómo gestiona Francia una crisis.
**Hecho cuando:** los países no jugadores se gobiernan de forma creíble.

#### Fase 100 — v0.101.0 · IA: diplomacia y comercio
**Objetivo:** los países actúan en el mundo (6.24, parte 2).
**Tareas**
1. Diplomacia, comercio y tratados según sus intereses.
2. Reacción a las acciones del jugador.
3. **Audiovisual:** animaciones en el mapa de las reacciones diplomáticas.

**Tests:** un país responde a una acción hostil del jugador.
**Prueba en el PC:** sancionar a un país y ver su respuesta.
**Hecho cuando:** el mundo responde con lógica al jugador.

#### Fase 101 — v0.102.0 · IA: ejército y organizaciones
**Objetivo:** los países se defienden y se alían.
**Tareas**
1. Decisiones militares: rearme, alianzas, intervenciones y guerras con motivo, capacidad y apoyo.
2. Uso de las organizaciones internacionales.
3. **Audiovisual:** animaciones en el mapa de los movimientos militares de los demás países.

**Tests:** la IA no declara guerras sin motivo ni capacidad, y responde a las amenazas.
**Prueba en el PC:** amenazar a un vecino y ver la reacción de sus aliados.
**Hecho cuando:** los demás países usan el ejército y las organizaciones con lógica.

#### Fase 102 — v0.103.0 · Motor de eventos
**Objetivo:** imprevistos (6.23).
**Tareas**
1. Motor de eventos: condiciones, probabilidad, opciones y efectos.
2. Teletipo de noticias mundial filtrable por país y tema.
3. **Audiovisual:** sintonía de noticias y sonidos según la gravedad.

**Tests:** cada evento se puede disparar en pruebas y sus opciones aplican efectos.
**Prueba en el PC:** filtrar el teletipo por un país.
**Hecho cuando:** los eventos ocurren y se pueden responder.

#### Fase 103 — v0.104.0 · Catálogo de eventos
**Objetivo:** partidas con sorpresas.
**Tareas**
1. Unos 50 eventos económicos y sociales.
2. Unos 50 eventos políticos, militares y naturales.
3. **Audiovisual:** ilustración o icono propio para cada evento.

**Tests:** cada evento del catálogo tiene condiciones, opciones y efectos válidos.
**Prueba en el PC:** jugar un año y responder a varios eventos.
**Hecho cuando:** las partidas tienen sorpresas variadas.

#### Fase 104 — v0.105.0 · Eventos históricos
**Objetivo:** historia opcional desde 2010.
**Tareas**
1. Eventos históricos condicionados: rescates del euro, Primavera Árabe, Fukushima, Sudán del Sur, Crimea, etc.
2. Opción de activarlos o desactivarlos al crear la partida.
3. **Audiovisual:** ilustraciones propias de los eventos históricos (sin fotografías reales) y secuencias especiales para los más importantes.

**Tests:** un evento histórico no ocurre si no se dan sus condiciones.
**Prueba en el PC:** jugar con y sin eventos históricos y comparar.
**Hecho cuando:** los eventos históricos ocurren sin forzar resultados.

#### Fase 105 — v0.106.0 · Credibilidad histórica
**Objetivo:** el periodo 2010–2015 se parece a la realidad.
**Tareas**
1. Tests de credibilidad 2010–2015 frente al histórico real.
2. Ajuste de parámetros en /src/sim/config/.
3. **Audiovisual:** gráfico que compara la partida con la historia real.

**Tests:** con los eventos activados y sin jugador, 2010–2015 se parece a la realidad en las grandes cifras.
**Prueba en el PC:** ver el gráfico de la partida frente a la realidad para España.
**Hecho cuando:** el modo histórico funciona sin forzar resultados.

#### Fase 106 — v0.107.0 · Comparador y clasificaciones
**Objetivo:** entender el mundo de un vistazo.
**Tareas**
1. Comparador de países con gráficos.
2. Clasificaciones mundiales (PIB, potencia militar, felicidad, tecnología…).
3. **Audiovisual:** gráficos comparativos animados y opción de guardar un gráfico como imagen.

**Tests:** las clasificaciones ordenan correctamente con datos de prueba.
**Prueba en el PC:** comparar España con Italia en 10 indicadores.
**Hecho cuando:** el jugador puede comparar países con facilidad.

#### Fase 107 — v0.108.0 · Informes e historial de la partida
**Objetivo:** recordar lo que ha pasado.
**Tareas**
1. Informe anual del país.
2. Historial de la partida (línea de tiempo con los hechos clave).
3. **Audiovisual:** línea de tiempo ilustrada de la partida.

**Tests:** la línea de tiempo recoge todos los hechos marcados como clave.
**Prueba en el PC:** revisar el informe anual y la línea de tiempo al cabo de 3 años.
**Hecho cuando:** el jugador puede analizar el mundo con facilidad.

> 🎮 **HITO BETA 3:** el mundo está vivo; el juego está completo en contenido base.

---

### ETAPA H · Versión candidata

#### Fase 108 — v0.109.0 · Tutorial
**Objetivo:** aprender a jugar jugando.
**Tareas**
1. Guion del tutorial: primeros pasos y conceptos clave.
2. Tutorial interactivo por pasos.
3. **Audiovisual:** animaciones guiadas y resaltados del tutorial.

**Tests:** cada paso del tutorial se puede completar y saltar.
**Prueba en el PC:** hacer el tutorial completo.
**Hecho cuando:** un jugador nuevo entiende lo básico en 15 minutos.

#### Fase 109 — v0.110.0 · Ayuda y enciclopedia
**Objetivo:** resolver dudas sin salir del juego.
**Tareas**
1. Tooltips en todos los indicadores («qué es» y «qué lo afecta»).
2. Enciclopedia del juego.
3. **Audiovisual:** ilustraciones de la enciclopedia.

**Tests:** todos los indicadores tienen su explicación.
**Prueba en el PC:** consultar qué afecta al paro desde su tooltip.
**Hecho cuando:** todo indicador se explica en el propio juego.

#### Fase 110 — v0.111.0 · Equilibrado
**Objetivo:** un mundo estable y creíble a largo plazo.
**Tareas**
1. Partidas automáticas de 20 años con distintas semillas.
2. Ajuste de parámetros en /src/sim/config/.
3. **Audiovisual:** mezcla y niveles de sonido y ritmo de las animaciones.

**Tests:** ningún país diverge de forma absurda en 20 años.
**Prueba en el PC:** jugar 10 años a la velocidad más rápida y revisar el mundo.
**Hecho cuando:** ningún país diverge de forma absurda.

#### Fase 111 — v0.112.0 · Dificultad y revisión final
**Objetivo:** elegir el reto y comprobarlo todo.
**Tareas**
1. Niveles de dificultad.
2. Revisión de todos los «Hecho cuando» anteriores.
3. **Audiovisual:** revisión de la coherencia visual de todo el juego.

**Tests:** la dificultad cambia la tolerancia de los votantes, los mercados y la IA.
**Prueba en el PC:** jugar el mismo año en Fácil y en Realista.
**Hecho cuando:** la dificultad se nota y todo lo anterior se sigue cumpliendo.

#### Fase 112 — v0.113.0 · Rendimiento
**Objetivo:** fluido en un PC de gama media.
**Tareas**
1. Optimización para PC de gama media (gráficos integrados) y niveles de calidad Bajo, Medio y Alto.
2. Pruebas automáticas de rendimiento con tiempos máximos.
3. **Audiovisual:** optimización del peso y de la carga de los recursos audiovisuales y modo sin animaciones.

**Tests:** las pruebas de rendimiento no superan los tiempos fijados.
**Prueba en el PC:** jugar 10 años a la velocidad más rápida sin tirones.
**Hecho cuando:** una partida de 10 años va fluida.

#### Fase 113 — v0.114.0 · App instalable y accesibilidad
**Objetivo:** instalar el juego y que todo el mundo pueda jugarlo.
**Tareas**
1. PWA: instalable en el PC como una aplicación y jugable sin conexión.
2. Accesibilidad: contraste, tamaño de texto y lectores de pantalla en los menús.
3. **Audiovisual:** alternativa visual para todo sonido, iconos y pantalla de arranque de la app instalada.

**Tests:** el juego carga sin conexión tras la primera visita.
**Prueba en el PC:** instalar el juego en el PC y abrirlo sin conexión.
**Hecho cuando:** se instala en el PC y funciona sin conexión.

#### Fase 114 — v0.115.0 · Más leyes
**Objetivo:** contenido completo: leyes.
**Tareas**
1. Ampliar el catálogo a unas 150 leyes.
2. Revisar el equilibrio de las leyes nuevas.
3. **Audiovisual:** iconos e ilustraciones que falten de las leyes nuevas.

**Tests:** cada ley nueva tiene efectos y reacciones definidos.
**Prueba en el PC:** buscar leyes de varias categorías y aprobar alguna nueva.
**Hecho cuando:** hay unas 150 leyes.

#### Fase 115 — v0.116.0 · Más partidos, eventos y textos
**Objetivo:** contenido completo.
**Tareas**
1. Partidos reales en más países.
2. Más eventos y revisión de textos.
3. **Audiovisual:** música ambiental según la situación (paz, crisis o guerra) y pantalla de créditos.

**Tests:** todos los textos están en es.json y no quedan claves sin texto.
**Prueba en el PC:** escuchar cómo cambia la música en una crisis.
**Hecho cuando:** se cumplen los objetivos de contenido del GDD.

### v1.0.0 · Lanzamiento
**Lista de comprobación:** todos los tests en verde · partida completa con 5 países distintos sin errores · Hoja de ruta y CHANGELOG al día · guardados compatibles · tutorial completo · contenido audiovisual completo y créditos al día.

---

### ETAPA I · Ampliaciones después de la 1.0 (orden orientativo)

| Versión | Contenido |
|---|---|
| v1.1 | Grandes empresas reales con nombre (2010) y mercado bursátil por empresa |
| v1.2 | Oposición jugable: liderar un partido, ganar elecciones, mociones, movilizaciones |
| v1.3 | Servicios de inteligencia avanzados: redes de agentes, robo de tecnología y operaciones encubiertas |
| v1.4 | Ciberguerra y robo de tecnología |
| v1.5 | Armas nucleares completas: doctrina, disuasión, ataque, invierno nuclear |
| v1.6 | Espacio: satélites, estaciones, base lunar y más allá (según la rama Espacio) |
| v1.7 | Multinacionales jugables (rol de empresario) |
| v1.8 | Escenarios con objetivos y desafíos |
| v1.9 | Editor y soporte de mods |
| v1.10 | Más idiomas |
| v2.0 | Multijugador (requiere servidor; ver decisiones abiertas) |

---

## 10. Web de la Hoja de ruta y comunicación entre webs

**Dos webs independientes en el mismo repositorio:**
- Juego: `https://<usuario>.github.io/<repo>/`
- Hoja de ruta: `https://<usuario>.github.io/<repo>/hoja-de-ruta/`

**Hoja de ruta**
- Desplegables por fase, con versión, objetivo, porcentaje completado y "Hecho cuando".
- Cada tarea con estado (**pendiente / en curso / hecha**), fecha y enlace al cambio (commit o PR).
- **Historial de versiones** (changelog) con lo nuevo en cada versión.
- Se **refresca sola** cada pocos minutos leyendo `roadmap.json`.
- Botón "Jugar esta versión".

**Comunicación**
- Las dos webs leen `roadmap.json` y muestran la misma versión actual.
- Si están abiertas en el mismo navegador, se avisan al instante (BroadcastChannel) de eventos como "nueva versión disponible".
- El juego tiene un botón "Reportar fallo / sugerencia" que abre una *issue* de GitHub con versión, fecha de la partida, país y descripción. Claude Code revisa las *issues* al empezar cada sesión, las añade a la Hoja de ruta y las resuelve.

**Formato de `roadmap.json`**
```json
{
  "versionActual": "0.1.0",
  "actualizado": "2026-11-11T15:00:00Z",
  "faseActiva": "fase-0",
  "ultimaSesion": {
    "fecha": "2026-11-11",
    "resumen": "Creado el proyecto y la publicación automática.",
    "siguientePaso": "Terminar la web de la Hoja de ruta (tarea f0-t6).",
    "pendienteDelJugador": ["Cambiar Settings → Pages → Source a GitHub Actions"]
  },
  "etapas": [
    { "id": "A", "nombre": "Prealfa: cimientos y mundo", "hito": null },
    { "id": "B", "nombre": "Alfa 1: el país funciona", "hito": "Primera versión jugable" }
  ],
  "fases": [
    {
      "id": "fase-0",
      "etapa": "A",
      "version": "0.1.0",
      "nombre": "Cimientos del proyecto",
      "objetivo": "Proyecto creado, publicado y con la Hoja de ruta funcionando",
      "dependeDe": [],
      "hechoCuando": "La publicación automática funciona y las dos webs muestran la misma versión",
      "pruebaJugador": "Abrir la web, entrar en la Hoja de ruta y enviar una issue de prueba",
      "estado": "en-curso",
      "tareas": [
        { "id": "f0-t1", "titulo": "Proyecto Vite + TypeScript + Vitest", "estado": "hecha", "fecha": "2026-11-11", "enlace": "" },
        { "id": "f0-t5", "titulo": "Publicación con GitHub Actions", "estado": "en-curso", "fecha": "2026-11-11", "enlace": "" }
      ]
    }
  ],
  "ideasPendientes": [
    { "id": "idea-1", "titulo": "Ejemplo: modo de juego histórico", "origen": "issue #3", "faseAsignada": null }
  ],
  "historial": [
    { "version": "0.1.0", "fecha": "2026-11-11", "cambios": ["Primera versión pública"] }
  ]
}
```

**Notas del formato** (el esquema completo está en `roadmap.schema.json`):
- Estados posibles de fases y tareas: `pendiente`, `en-curso` y `hecha`.
- En una tarea pendiente, `fecha` es `null` y `enlace` es `""`.
- El lanzamiento (`lanzamiento`, v1.0.0) figura como una fase más de la etapa H, con su lista de comprobación como tareas. Las ampliaciones de la etapa I figuran como fases (`v1-1` … `v2-0`) sin tareas hasta que se detallen.
- `versionActual` debe coincidir con la versión de `package.json` (única fuente de la versión).
- Una fase puede tener `ajustes`: lo que el jugador pide cambiar al probarla. Cada ajuste es como una tarea, con dos campos más: `version` (la versión de corrección en la que sale, p. ej. `0.5.1` en la fase `0.5.0`) y `origen` (mensaje del jugador, *issue*…). No cuentan para el porcentaje de la fase y la Hoja de ruta los muestra aparte, como «Ajustes tras la prueba».

La Hoja de ruta muestra también el bloque **"Última sesión"** (qué se hizo, siguiente paso y qué tiene pendiente el jugador) y la lista de **ideas pendientes** aún sin fase asignada.

---

## 11. Reglas de trabajo para Claude Code (copiar a `CLAUDE.md`)

1. **Leer al empezar:** `CLAUDE.md`, `docs/GDD.md`, `roadmap.json` y las *issues* abiertas.
2. **Idioma:** código, comentarios, textos, commits y documentación en español (los nombres de variables pueden ir en español sin tildes).
3. **Orden:** trabajar solo en la fase activa de `roadmap.json`, en tareas pequeñas. Si una tarea no cabe en una sesión corta, dividirla en `roadmap.json` antes de empezarla.
4. **Hoja de ruta siempre al día:** marcar la tarea "en curso" al empezar y "hecha" al terminar, con fecha y enlace; añadir al historial lo nuevo de cada versión.
5. **Motor puro y probado:** toda la lógica de simulación en `/src/sim`, sin dependencias de la interfaz, con tests en Vitest. No se fusiona nada con tests en rojo.
6. **Parámetros fuera del código:** constantes de equilibrado en `/src/sim/config/*.json`.
7. **Datos al servicio del juego (decisión del jugador, 22/12/2026):** es un videojuego. Se usan datos reales para que sea lo más realista posible (con un script en `/scripts` que los descarga) y lo que falte o no encaje se inventa con un valor creíble. En el juego no se indica qué es real y qué es inventado, ni de dónde sale. Las fuentes y sus licencias van en `docs/creditos.md`, con un enlace en el menú.
8. **Pensado para PC:** probar cada pantalla en el navegador del PC a 1280 × 720 y a 1920 × 1080, con ratón y teclado. La Hoja de ruta y la galería siguen siendo usables en el móvil.
9. **Compatibilidad de partidas:** si cambia el formato de guardado, incluir migración.
10. **Versiones:** subir la versión (semver) al cerrar cada fase y actualizar `versionActual`.
11. **Dudas de diseño:** si algo no está en el GDD, proponer opciones al jugador en lugar de inventar; anotar la decisión en el GDD.
12. **No romper el GDD:** cualquier cambio de diseño se refleja también en `docs/GDD.md` y en el registro de cambios de diseño (sección 12).
13. **Guardar el trabajo a menudo:** hacer commit y push al terminar **cada tarea**, sin acumular cambios. Si la sesión se detiene (límite de uso, inactividad o cierre), lo subido a GitHub no se pierde.
14. **Dejar la sesión lista para retomar:** al terminar cada tarea, actualizar `ultimaSesion` en `roadmap.json` (qué se hizo, siguiente paso y qué tiene pendiente el jugador). Al empezar una sesión nueva o retomar una, leer ese bloque y continuar desde ahí.
15. **Una fase, una rama y un PR:** trabajar cada fase en su rama. Al cerrarla, abrir el PR con un resumen en español de lo nuevo y la "Prueba en el PC" para que el jugador sepa qué comprobar.
16. **Peticiones nuevas del jugador:** toda idea o corrección (mensaje o *issue*) se añade a `roadmap.json`: a la fase activa si es pequeña o un fallo; a los `ajustes` de una fase ya probada si cambia lo que esa fase entregó (sale en una versión de corrección, x.y.Z); a la fase que corresponda si es un sistema; o a `ideasPendientes` si no encaja. Avisar al jugador de dónde ha ido.
17. **Prioridad de los fallos:** un fallo que rompa el juego publicado se corrige antes que cualquier tarea nueva.
18. **Limitaciones de red:** si el entorno no puede acceder a una fuente de datos, buscar otra o inventar valores creíbles (regla 7), sin parar el trabajo por ello.
19. **Audiovisual en cada fase:** cada fase entrega su contenido audiovisual (gráficos, animación, sonido y, si procede, 3D) según la sección 7.1. Se crea con código o con material de licencia libre anotado en `/docs/creditos.md`; nunca se usa material sin licencia clara. El 3D se propone al jugador en el plan de la fase y siempre tiene alternativa en 2D.
20. **Consecuencias probadas (pilar 9):** cada sistema llega con al menos un test de «si se hace mal, empeora» (p. ej. recortar la inversión hace caer el PIB; gastar sin ingresos dispara la deuda y los intereses) y ningún modelo da mejoras gratis por defecto.
21. **Jugable en cada fase:** desde la Fase 19, cada fase entrega al menos una decisión del jugador con consecuencias que se ven. Si una fase solo trae un sistema automático, se junta con la que trae su decisión o se reordena; se revisa al preparar el plan de cada fase.

---

## 12. Añadir contenido y cambios durante el desarrollo

El GDD es un **documento vivo**: el jugador puede añadir, quitar o corregir cualquier cosa en cualquier momento.

**Formas de pedir cambios**
1. **En la sesión abierta de Code:** escribir el cambio aunque Claude esté trabajando; el mensaje queda en cola hasta que lo lea.
2. **En una sesión nueva:** para trabajos independientes (p. ej. "revisa los partidos de Italia"). Puede haber varias sesiones a la vez.
3. **Con una *issue*:** desde el botón del juego o desde GitHub, con las etiquetas `fallo`, `idea` o `datos`. Claude las revisa al empezar cada sesión.
4. **Editando el GDD:** el jugador cambia `docs/GDD.md` y avisa a Claude para que adapte el código y la Hoja de ruta.

**Ajustes tras la prueba:** si al probar una fase el jugador pide cambiar algo de lo que esa fase entregó (colores, cuándo aparece algo, un dato que falta…), se apunta en los `ajustes` de esa fase y sale en una versión de corrección (p. ej. 0.5.1) antes de seguir con la fase siguiente. Si la versión de esa fase ya se ha superado, el ajuste va a la fase activa y sale en su siguiente versión de corrección (p. ej. un cambio de colores del mapa pedido al probar la v0.8.0 sale en la 0.8.1).

**Registro de cambios de diseño**

| Fecha | Cambio | Motivo | Secciones afectadas |
|---|---|---|---|
| 11/11/2026 | GDD v1.0 inicial | — | Todas |
| 11/11/2026 | Hoja de ruta ampliada a 51 fases en 9 etapas | Más detalle y orden | 9, 10, 11 |
| 11/11/2026 | Precisado el formato de `roadmap.json`: estados, `fecha` nula en tareas pendientes, lanzamiento y ampliaciones como fases, versión ligada a `package.json` | Necesario para validar el archivo con un esquema (Fase 0) | 10 |
| 11/11/2026 | Contenido audiovisual en todas las fases: nueva sección 7.1, tarea «Audiovisual» en las fases 1–50, 3D permitido en componentes complementarios (el mapa sigue en 2D) y regla 19 | Petición del jugador | 1, 2, 7, 9, 11, 13 |
| 12/11/2026 | Hoja de ruta dividida en fases cortas: de 51 a 108 fases numeradas (0–107), de 2 a 4 tareas cada una, una versión por fase (v0.1 a v0.108) | Petición del jugador: sesiones de Code y actualizaciones más cortas | 9, 10, 11 |
| 12/11/2026 | 3D solo donde sea posible y necesario; sin 3D decorativo (no hay globo 3D) | Decisión del jugador | 7.1, 9, 13 |
| 12/11/2026 | Territorios con independencia de hecho jugables | Decisión del jugador | 3, 9, 13 |
| 12/11/2026 | Territorios dependientes con datos (Hong Kong, Puerto Rico…) jugables; Antillas Neerlandesas como en 2010 | Decisión del jugador | 3, 9, 13 |
| 12/11/2026 | Mapa de juego grande, plano y rectangular a pantalla completa, con zoom y elementos clicables; Equal Earth descartada | Decisión del jugador | 7, 9, 13 |
| 12/11/2026 | Proyección Miller con desplazamiento continuo este-oeste; mapa vivo (relieve, ríos, lagos) y modos de mapa con leyenda | Decisión del jugador | 7, 9, 13 |
| 12/11/2026 | Juego solo para PC (ratón y teclado, interfaz densa, más detalle); «Prueba en el móvil» pasa a «Prueba en el PC» en las fases pendientes | Decisión del jugador | 1, 2, 7, 9, 11, 13 |
| 12/11/2026 | Fase 5 concretada con el jugador: regiones como eran en 2010 (España por comunidades autónomas, Francia con sus 22 regiones de 2010, Kenia con sus 8 provincias) y datos de población y PIB de fuentes abiertas, ajustados al total del país | Plan de la Fase 5 aprobado por el jugador | 9, 13 |
| 12/11/2026 | Mapa más realista (idea-3): relieve con los colores del terreno, profundidad del mar y efecto de volumen sin pasar a 3D, en la Fase 6 (nueva tarea 3). La vista inclinada en 3D real queda para más adelante, como opción | Decisión del jugador (opciones A y C) | 7, 9, 13 |
| 12/11/2026 | «Ajustes tras la prueba» en `roadmap.json`: lo que el jugador pide cambiar de una fase ya probada sale en una versión de corrección (x.y.Z). Primeros ajustes de la Fase 4 (v0.5.1): más colores, nombres de países y ciudades por tamaño y población de las ciudades con su ficha | Petición del jugador tras probar la v0.5.0 | 10, 11, 12 |
| 12/11/2026 | Fase 6 concretada con el jugador: terreno de Natural Earth II (A1), capas en un desplegable con la tecla C (sin atajo por capa), población total o densidad, capas de riqueza y población también por región; las rampas van con el sistema de capas, los iconos con el desplegable y el efecto de volumen (C) con la tarea audiovisual | Plan de la Fase 6 aprobado por el jugador | 7, 9, 13 |
| 12/11/2026 | Densidad de población con la superficie terrestre real (FAO, vía Banco Mundial) en lugar de la medida en el mapa, que falla en los archipiélagos (Feroe, Polinesia, Maldivas); el mapa solo se usa para los territorios sin dato y para las regiones | Mejora de la propuesta aprobada por el jugador (no inventar datos) | 4, 9 |
| 16/11/2026 | Mapa político con 45 colores (15 tonos × 3 luminosidades) en lugar de 12, repartidos según lo que se parecen a la vista: nunca parecidos entre vecinos, ningún color repetido a menos de 1.500 km y colores distintos para los países muy grandes; la capa política deja ver algo menos el terreno | Petición del jugador tras probar la v0.7.0 (ajuste f6-a1) | 7, 9 |
| 16/11/2026 | Fase 7 concretada con el jugador: tipografía Inter (OFL), ventanas movibles que recuerdan su sitio, menú contextual con clic derecho en el mapa desde esta fase; la ficha y el panel del país pasan a los componentes nuevos en la Fase 8; la tarea 1 se divide en dos (base y ventanas; componentes de datos) | Plan de la Fase 7 aprobado por el jugador | 7, 9, 13 |
| 16/11/2026 | Los gráficos de sectores se sustituyen por una «barra de partes» (una barra dividida en tramos con su porcentaje y leyenda): se comparan mejor los tamaños y se lee igual con daltonismo; todos los gráficos tienen vista de tabla | Buenas prácticas de visualización de datos (f7-t2) | 7, 9 |
| 16/11/2026 | Un ajuste de una fase cuya versión ya se ha superado va a la fase activa y sale en su siguiente versión de corrección | Petición del jugador sobre los colores del mapa al probar la v0.8.0 | 10, 12 |
| 16/11/2026 | Color de cada país en el mapa político según el que se le asocia: el de su bandera (script `18-colores-banderas.ts`) corregido por una lista revisable de colores tradicionales (España amarillo, Reino Unido rojo, Marruecos rojo y verde, Italia verde azulado…), dentro de la paleta y sin colores parecidos entre vecinos; los países más grandes conservan antes su color (ajuste f7-a1) | Petición del jugador (opción B) | 7, 9, 13 |
| 16/11/2026 | Barra de secciones y ventanas de todas las secciones adelantadas de la Fase 10 a la v0.8.1, vacías hasta su fase; historial de leyes en la pantalla «Leyes» (Fase 75) (ajuste f7-a2) | Petición del jugador (opción B): esperaba la base de las ventanas en la Fase 7 | 7, 9, 13 |
| 16/11/2026 | Colores de país rehechos: tabla completa de colores representativos (el que se asocia a cada país, no solo el principal de su bandera: Rumanía amarillo, Portugal rojo…), revisable por el jugador, y colores libres alrededor de ese tono en lugar de una paleta cerrada, para que vecinos y países cercanos lleven siempre colores claramente distintos (ajuste f7-a3) | Petición del jugador: los colores de la v0.8.1 no eran los representativos y volvía a notarse la repetición | 7, 13 |
| 16/11/2026 | Barra de 8 apartados con sub-barra, sin «Más», y Gobierno separado de Ministerios: cada ministerio con su ventana (resumen, presupuesto, leyes, acciones e infraestructuras); los iconos de los ministerios se adelantan de la Fase 29 (ajuste f7-a4) | Petición del jugador (referencia: Power & Revolution) | 7, 9, 13 |
| 16/11/2026 | Fase 8 concretada con el jugador: régimen y cargos de Wikidata a 1 de enero de 2010 (con correcciones anotadas), ficha con pestañas y retratos ilustrados propios: homenajes de los líderes reales de los países importantes y genéricos para el resto; la tarea audiovisual se divide en dos | Plan de la Fase 8 aprobado por el jugador | 7.1, 9, 13 |
| 16/11/2026 | Retratos más variados: caras distintas en todos (forma, ojos, nariz, boca, orejas, cejas, arrugas y más tonos de piel), genéricos con peinados, barbas, ropa y complementos de cada región (sobre todo de África) y más de 170 homenajes (ajustes f8-a1 a f8-a3 de la v0.9.1) | Petición del jugador al probar la v0.9.0: que ningún retrato parezca ya visto ni se parezca a otro | 7.1, 13 |
| 16/11/2026 | Fase 9 concretada con el jugador: el buscador encuentra países, regiones y ciudades; se abre con una lupa o la tecla B en una ventana central; la ficha de región, con pestañas como la de país, añade la actividad económica principal (DOSE) y los recursos de cada región (USGS y Wikidata); la fase pasa a 4 tareas | Plan de la Fase 9 aprobado por el jugador | 4, 9, 13 |
| 16/11/2026 | Fase 10 concretada con el jugador: pantalla de nueva partida con mapa grande y panel; tesorería y popularidad iniciales provisionales estimadas con fórmulas documentadas (ingresos públicos del FMI; crecimiento, paro, inflación y años en el cargo); la fase pasa a 4 tareas | Plan de la Fase 10 aprobado por el jugador | 4, 9, 13 |
| 16/11/2026 | Fase 11 concretada con el jugador (issue n.º 3): el reloj corre por horas y marca la hora local de la capital; ×1 = una hora cada 0,5 s; la partida empieza en pausa; noche y día en el mapa; la fase pasa a 4 tareas | Plan de la Fase 11 aprobado por el jugador | 5, 9, 13 |
| 17/11/2026 | Noche y día en el mapa: anochece a las 20:00 y amanece a las 7:00 en la capital del jugador todo el año, sin estaciones; el reloj no tendrá horario de verano ni diferencias horarias entre países | Mensaje del jugador tras probar la v0.12.0 (ajuste f11-a1) | 5, 13 |
| 17/11/2026 | Reloj más lento: ×1 = una hora cada 2 s (un día en 48 s); a ×8, un año en unos 36 min. Un año debe ser mucho tiempo: guerras, manifestaciones o campañas durarán días o semanas | Mensaje del jugador tras probar la v0.12.1 (ajuste f11-a2) | 5, 13 |
| 17/11/2026 | Velocidad ×16 (un día en 3 s, un año en unos 18 min), con la tecla 5 | Petición del jugador tras probar la v0.12.2 (ajuste f11-a3) | 5, 13 |
| 17/11/2026 | Velocidades ×1, ×2, ×8, ×16, ×32 y ×64 (sin ×4), con las teclas 1 a 6 | Petición del jugador tras probar la v0.12.3 (ajuste f11-a4) | 5, 13 |
| 17/11/2026 | Azar distinto en cada partida: se quita la semilla de «Nueva partida» (ajuste f11-a5) y la Fase 12 deja de buscar partidas repetibles; al cargar, repetir lo mismo puede dar otro resultado | Decisión del jugador al comentar el plan de la Fase 12 | 2, 7, 9, 13 |
| 17/11/2026 | Fase 12 concretada con el jugador: motor en un Web Worker; azar distinto en cada partida (el conjunto de decisiones de todos los países hace prácticamente imposible repetir una partida); música tranquila y tensa según la situación, en piezas fijas abundantes, en el menú y en la partida; la fase pasa a 4 tareas | Plan de la Fase 12 aprobado por el jugador | 9, 13 |
| 17/11/2026 | Fase 13 concretada con el jugador: pausa automática ante sucesos importantes (opción en Ajustes) con aviso en una ventana central; efectos visibles en cada dato y en «Efectos en curso»; sin efectos reales todavía (la popularidad espera a la opinión pública); modo de prueba «?prueba»; la fase pasa a 4 tareas | Plan de la Fase 13 aprobado por el jugador | 5, 9, 13 |
| 17/11/2026 | La pausa automática y su aviso valen para cualquier suceso importante (elecciones, golpes de Estado, catástrofes, tratados, escándalos…), no solo guerras, crisis o manifestaciones | Recordatorio del jugador al probar la v0.14.0 | 5, 13 |
| 17/11/2026 | Fase 14 concretada con el jugador: cinco ranuras manuales; guardado automático mensual (se conservan los tres últimos) y uno por año; menú de la partida con Guardar, Cargar, Ajustes y Salir, y Ctrl+S; «Continuar» y «Cargar partida» en el inicio; la fase pasa a 4 tareas | Plan de la Fase 14 aprobado por el jugador | 9, 13 |
| 17/11/2026 | Los guardados manuales pueden llevar un nombre (opcional, hasta 60 caracteres), que se ve en las ranuras, en «Cargar partida» y en «Continuar»; Ctrl+S conserva el de la ranura. El almacenamiento persistente se pide al guardar por primera vez | Petición y duda del jugador tras probar la v0.15.0 (ajustes f14-a1 y f14-a2) | 13 |
| 17/11/2026 | Fase 15 concretada con el jugador: siete sectores con datos reales de la ONU; sin azar en la economía (cambia por las decisiones: inversión, gasto, impuestos, servicios…); arranque con el crecimiento real de 2010; evolución en la ficha y en Economía › Economía; la fase pasa a 4 tareas | Plan de la Fase 15 aprobado por el jugador | 6.1, 9, 13 |
| 17/11/2026 | Nada mejora solo y nada es gratis: sin decisiones, cada país sigue sus datos (con desequilibrios, cae en crisis si no se corrigen); cada palanca tiene su coste; dureza según la dificultad. Ajuste f15-a1 (v0.16.1): productividad que solo converge con base, desequilibrios de 2010 que fuerzan un ajuste. Presupuesto y deuda adelantados a las Fases 17 y 18 (la pantalla de Economía, el banco central, la moneda y los bancos pasan a las 19 a 22). Regla 20: tests de «si se hace mal, empeora» | Consulta del jugador tras la v0.16.0 («la economía no siempre va a crecer») | 1, 6.1, 9, 11, 13 |
| 17/11/2026 | Fase 16 concretada con el jugador: paro con la ley de Okun e histéresis; inflación persistente (sin ancla hasta el banco central); el paro baja el consumo y la inflación alta, la inversión (la popularidad aún no cambia); alertas económicas del país del jugador con aviso y sonido; la fase pasa a 4 tareas | Plan de la Fase 16 aprobado por el jugador | 6.1, 9, 13 |
| 17/11/2026 | Fase 17 concretada con el jugador: presupuesto con cada ministerio por dentro (personal, inversión, mantenimiento y programas); datos del Banco Mundial y el FMI; responde a la economía con estabilizadores automáticos; el déficit se cubre con deuda al tipo de 2010, con sus intereses en el gasto; la fase pasa a 4 tareas | Plan de la Fase 17 aprobado por el jugador | 6.2, 9, 13 |
| 17/11/2026 | Fase 18 concretada con el jugador: rating y prima con fórmula calibrada con los tipos reales de 2010 de la OCDE; la prima encarece la deuda poco a poco (vida media); en una crisis de deuda se elige entre el rescate del FMI y el impago; una prima alta encarece el crédito y se contagia; sustituye al ajuste forzoso provisional; la fase pasa a 4 tareas | Plan de la Fase 18 aprobado por el jugador | 6.2, 9, 13 |
| 17/11/2026 | Crisis de deuda concretada al programarla (tarea f18-t3): en el impago, moratoria de intereses durante 4 años y recortes también de las pensiones hasta cerrar el déficit; el ajuste del FMI es proporcional al déficit que sobra; si un rescate acaba con los mercados cerrados, se vuelve a elegir; el impago contagia y el rescate hace de cortafuegos; si el jugador cierra la ventana sin elegir, se le pregunta el mes siguiente; desaparece la fila «Ajuste forzoso» de la ficha | Calibración de la tarea f18-t3 (con el diseño aprobado por el jugador) | 6.2, 9 |
| 18/11/2026 | Hacienda jugable y nuevo orden: el presupuesto se ve en dinero y en % del total (el % del PIB, en la ayuda); el gasto de los ministerios queda fijo en dinero hasta que se decida; deuda jugable (emitir, amortizar y recomprar, negociar y pedir ayuda preventiva); la Fase 19 pasa a ser el presupuesto jugable y la 20 la deuda jugable, los impuestos se adelantan a las 21 y 22, el banco central se junta con la pantalla de Economía en la 23, la moneda pasa a la 24 y los bancos a la 25; regla 21 (jugable en cada fase) | Prueba de la v0.18.0 por el jugador («falta jugabilidad»; «el presupuesto no es un % del PIB») | 6.2, 9, 11, 13 |
| 18/11/2026 | Fase 19 concretada con el jugador: presupuesto anual con cambios a mitad de año y prórroga; cada ministerio con sus 4 partidas; la subida de las pensiones y la prestación por parado también se deciden; la IA aprueba su presupuesto según su situación; la fase sigue con 4 tareas | Plan de la Fase 19 aprobado por el jugador | 6.2, 9, 13 |
| 18/11/2026 | Presupuesto de cada ministerio en su ventana (ajustes f19-a1 a f19-a3, v0.20.1): Gobierno › Presupuesto queda para ver y para un ajuste general; cada ministerio decide el suyo en su pestaña «Presupuesto», como en Power & Revolution, con cifras (empleados, sueldos, puestos nuevos) y porcentajes; cada cambio vale cuando le toca (anual en enero, extraordinario el mes siguiente, puestos tras la oposición, despidos con indemnización, obras según se construyen desde la Fase 43); los puestos nuevos sacan gente del paro; pensiones y prestación por desempleo, en Trabajo y Seguridad Social | Mensaje del jugador tras ver la v0.20.0 (PR #39) | 6.2, 9, 13 |
| 18/11/2026 | Fase 20 concretada con el jugador: la deuda y el Tesoro, en el Ministerio de Economía y Hacienda; Tesoro automático que se puede apagar; negociación por rondas de oferta y contraoferta; ayuda del FMI, del fondo de la zona euro y de países con superávit | Plan de la Fase 20 aprobado por el jugador | 6.2, 9, 13 |
| 18/11/2026 | El Tesoro en el motor (tarea f20-t1): curva de tipos por plazo, calendario de vencimientos de 10 años, colchón de un mes de gasto y avisos de tesorería. El test de la recompra se precisa: con la prima alta la deuda está barata (cotiza por debajo de su valor), así que lo caro es recomprarla con dinero prestado (sube los intereses) o recomprar cuando el mercado pide menos de lo que paga la deuda | Al programarlo: el plan decía «recomprar con la prima alta sale caro», que no es lo que pasa en los mercados | 6.2, 9 |
| 21/12/2026 | El rescate de los bancos irlandeses de 2010 (21,4 % del PIB, Eurostat) cuenta como gasto de una sola vez: Irlanda empieza con el déficit de cada año (un 10,8 % del PIB) y no con el 32,2 % de aquel año; la deuda de 2010 ya lo incluye (ajuste f20-a1, v0.21.1) | Al simular el mundo hasta 2018: el gasto del rescate se repetía todos los años | 4, 6.2 |
| 21/12/2026 | Un escalón más en los presupuestos de la IA (ajuste f20-a2, v0.21.1): con un déficit del 7 % del PIB o más, recorta un 5 % en términos reales y congela las pensiones. Del 5 % al 7 % sigue congelando, como decidió el jugador en la Fase 19. Bajar el déficit cuesta crecimiento y empleo (España, un 3 % menos de PIB en 2018) | Aviso al cerrar la v0.21.0, con el visto bueno del jugador: congelar no bastaba en los países sin inflación y su déficit crecía cada año | 6.2 |
| 21/12/2026 | Fase 21 concretada con el jugador: los impuestos, en su ventana Gobierno › Impuestos (no en Presupuesto, como decía el plan); IRPF por tramos editables con un ajuste general; cada cambio vale según su impuesto (IVA, especiales y tasas, el mes siguiente; IRPF, sociedades y patrimonio, en enero); se pueden crear y quitar impuestos con un plazo de unos 6 meses | Plan de la Fase 21 aprobado por el jugador | 6.3, 9, 13 |
| 22/12/2026 | Los datos, al servicio del juego: se usan datos reales para que sea realista, pero lo que falte se puede inventar, y en el juego no se indica qué es real, qué es inventado ni de dónde sale. Se quitan los asteriscos, las pestañas «Fuentes», el rayado del mapa, el año de cada población y las notas; las 489 ciudades sin población y las 55 regiones sin superficie reciben un valor creíble (ajuste f20-a3, v0.21.2). Los créditos, que piden las licencias, quedan enlazados en el menú | Decisión del jugador: «es un videojuego» | 4, 11 (reglas 7 y 18) |
| 22/12/2026 | No todos los países mejoran (ajuste f20-a4, v0.21.2): cada gobierno de la IA tiene una gestión buena, regular o mala, que sale de sus instituciones y del azar de la partida y cambia cada pocos años. Los mal gobernados se endeudan y se desgastan, y solo mejoran algo mientras los tutelan el FMI o el fondo del euro | Decisión del jugador: «la IA no tiene por qué mejorar siempre»; cómo hacerlo lo dejó en manos del proyecto | 5, 6.2 |
| 22/12/2026 | Tres fases nuevas y las demás, tres números más adelante: 22, despacho central; 23, catástrofes, crisis y decisiones; 24, impuestos de cada ministerio y Parlamento. Los desastres naturales, que iban con el clima, se adelantan | Mensaje del jugador tras fusionar la v0.22.0: que a los países les vaya mal por decisiones, catástrofes, crisis, manifestaciones o leyes y no porque lo decida el juego; muchos más impuestos, también en cada ministerio y en el Parlamento; interfaz más Power & Revolution | 6.3, 6.22, 6.23, 7, 9, 13 |
| 22/12/2026 | Catástrofes, crisis y decisiones (v0.24.0): la «gestión» fija de la v0.21.2 desaparece. A cada país le va según lo que le pasa (36 sucesos) y lo que decide su gobierno (22 leyes, presupuestos y respuestas), y queda en su historial. El jugador responde gastando más, pidiendo ayuda o negociando, y ayuda a otros con dinero y efectivos. | 6.22, 6.23, 7, 9 |
| 22/12/2026 | Impuestos de cada ministerio y Parlamento (v0.25.0): de 17 a 79 impuestos, tasas, recargos y copagos, cada uno con su ministerio. Se cambian desde el ministerio, desde Gobierno › Impuestos o desde Política › Parlamento, y se votan: cuentan la popularidad, cuánto suben y a quién. Sin partidos ni negociación hasta las fases 68 a 70. | Decisión del jugador |
| 22/12/2026 | Efectos de los impuestos y simulador (v0.26.0): los impuestos mueven los precios, la desigualdad (Gini) y las empresas, que se van si pagan mucho más que al empezar; suceso con decisión «una gran empresa amenaza con irse»; el simulador compara hacerlo con no hacerlo y, después, lo previsto con lo que pasa. La Fase 55 añade los demás motivos para que una empresa se vaya (salarios, energía y riesgo político) | Plan de la Fase 25, con el criterio del jugador de que a un país le vaya mal por sus decisiones | 6.3, 6.9, 9 |
| 22/12/2026 | Las votaciones del Parlamento llevan su tiempo: tramitación con plazos y fecha de votación para impuestos, leyes y presupuestos, en la Fase 69 | Mensaje del jugador tras fusionar la v0.26.0 | 6.15, 9 |
| 22/12/2026 | Tres velocidades con una, dos y tres flechas (un año en unos 29, 9 y 3 minutos) en lugar de las seis de ×1 a ×64: más rápido y más fácil de elegir | Mensaje del jugador: acelerar el tiempo y quitar ×8, o tres velocidades con flechas | 5, 7, 13 |
| 22/12/2026 | Lenguaje más correcto y con trato impersonal en todo el juego: guía de redacción (7.2), unos 600 textos reescritos y un test que la vigila | Mensaje del jugador tras fusionar la v0.26.0: más correcto y menos coloquial, sin llegar a ser técnico | 7.2, 13 |
| 22/12/2026 | Fase 26 concretada con el jugador: en la zona euro se influye en el BCE (petición y apoyos, con votos según la economía); con un banco independiente se presiona, se nombra al gobernador o se reforma su ley en el Parlamento; si lo controla el Gobierno, tipos, objetivo de inflación y crear dinero. Reunión mensual con fecha; salir del euro, en la Fase 27 | Plan de la Fase 26 aprobado por el jugador | 6.1, 9, 13 |
| 22/12/2026 | Fase 27 concretada con el jugador: régimen de moneda, valor y reservas en manos del Gobierno; controles de capital; crisis de divisas como suceso con plazo y decisiones; salida del euro pactada o inmediata; el dinero del juego sigue en dólares, con el tipo de cambio aparte. La fase pasa a 4 tareas | Plan de la Fase 27 aprobado por el jugador | 6.1, 9, 13 |
| 22/12/2026 | Fase 28 concretada con el jugador: bancos con nombre propio, con cinco salidas con plazo para cada uno; regulación del capital y de las hipotecas y banca pública; dinero del Estado en bolsa y medidas en las caídas; protegerse del contagio o ayudar. Las crisis bancaria y de la vivienda dejan de salir al azar. La fase pasa a 4 tareas | Plan de la Fase 28 aprobado por el jugador | 6.1, 9, 13 |
| 22/12/2026 | Bancos que también ayudan: acuerdos de crédito con un sector, participar en un banco sano y centro financiero, en la v0.29.1 | Pregunta del jugador tras fusionar la v0.29.0: si los bancos solo pueden perjudicar | 6.1, 9, 13 |
| 22/12/2026 | Fase 29 concretada con el jugador: los ministros influyen en su ministerio y traen propuestas; ocho candidatos por ministerio y un coste de cesar según el caso; lo que puede hacer el Consejo depende del sistema y las leyes de cada país. La fase pasa a 4 tareas | Respuestas del jugador al plan de la Fase 29 | 6.4, 9, 13 |
| 22/12/2026 | Mecánicas añadidas en la Fase 29: votación por la vía de urgencia en los países sin decretos leyes (Reino Unido, Alemania); tribunales que suspenden órdenes ejecutivas; desacuerdos entre dos ministros; pedir una propuesta a un ministerio; campañas para explicar una ley; cansancio de las campañas | «Si crees que se pueden añadir más mecánicas, puedes añadirlas» | 6.4 |
| 23/12/2026 | Fase 30: equipo de cuatro asesores contratados, con acierto y coste; avisan sin interrumpir; informe del mes con un aviso discreto; centro de notificaciones que se configura por tipo de aviso | Respuestas del jugador al plan de la Fase 30 | 7 |
| 23/12/2026 | Menos propuestas de los ministros (v0.30.1): solo llegan a menudo en la dificultad fácil o si el país va muy mal | Mensaje del jugador tras fusionar la v0.30.0 | 6.4 |
| 23/12/2026 | Ministros y asesores miran las cuentas del Estado y también proponen recortes, uno por ministerio, que ahorran todos los años (v0.31.1). Los ministros poco competentes siguen pidiendo gasto | Mensaje del jugador al probar los presupuestos: con España en déficit, todos los ministros pedían más dinero | 6.4, 7 |
| 23/12/2026 | Cinco fases nuevas y las demás, renumeradas: 31, deuda con consecuencias; 32, jugar con la deuda; 33, acciones de cada ministerio; 34, reuniones con personajes; 60, servicios secretos y juego sucio (antes, en la v1.3) | Mensaje del jugador: endeudarse casi no tenía consecuencias, y el juego debe parecerse más a Power & Revolution | 6.2, 7, 9, 13 |
| 23/12/2026 | Deuda: el castigo es gradual (más intereses, menos crecimiento y menos popularidad), también con moneda propia; la quiebra va por fases con decisiones y puede acabar con el Gobierno (el fin de la partida se puede desactivar). Con la deuda también se gana: invertir con ella, bonos para la población, elegir a quién se debe y comprar la de otros países | Respuestas del jugador al plan de la Fase 31 | 6.2, 9, 13 |
| 23/12/2026 | El aspecto del juego se mantiene; lo que se acerca a Power & Revolution es la mecánica de la interfaz (listas de acciones, cifras que se cambian en el sitio, fichas de personajes) | Respuesta del jugador al plan de la Fase 31 | 7 |
| 23/12/2026 | Préstamos con siete destinos: seis inversiones que pueden salir bien o mal y el gasto corriente, que solo da popularidad mientras dura (Fase 32) | La deuda también sirve para ganar algo, si se usa bien |
| 23/12/2026 | La deuda tiene acreedores: bancos, fondos, otros países, familias y organismos. Se decide a quién se ofrece, se lanzan bonos para la población y los países acreedores pueden presionar (Fase 32) | Elegir a quién se debe cambia lo que cuesta y lo que se arriesga |
| 23/12/2026 | Con la tesorería se compra deuda de otros países: da intereses, se puede perder con un impago o con su moneda y, con el 4 % de su deuda, permite presionarlos (Fase 32) | Respuesta del jugador al plan de la fase: «Comprar deuda de otros» |
| 23/12/2026 | 124 acciones de los ministerios en cuatro clases: operaciones, programas, intervenciones y emergencias, con su tamaño, su duración y su lugar (Fase 33) | Respuestas del jugador al plan de la fase |
| 23/12/2026 | Repetir una acción o encadenar anuncios da cada vez menos popularidad y menos crecimiento (Fase 33) | Con el dinero como único límite, sin esto bastaría con ordenarlo todo |
| 23/12/2026 | La IA ordena acciones de los ministerios con las mismas reglas que el jugador: según su situación, su dinero y la competencia de su Gobierno (Fase 33) | Los demás países también deciden, y pueden equivocarse |
| 23/12/2026 | Los servicios que empeoran quitan popularidad y crecimiento, y los que mejoran, dan algo (v0.34.1) | Sin tocar el presupuesto, un país acumulaba varios años de ingresos sin que nadie notara el deterioro |
| 23/12/2026 | Reuniones con conversación por turnos y mesa de negociación, con siete clases de personajes, pocas peticiones y una agenda con días (Fase 34) | Respuestas del jugador al plan de la fase |
| 23/12/2026 | Lo que piensan los sindicatos, los empresarios, la oposición, la prensa y las regiones cuenta también sin reunirse (Fase 34) | Gobernar mal para un grupo tiene consecuencias, aunque no se hable con él (pilar 9) |
| 24/12/2026 | La agenda pasa a ser un calendario: las reuniones se programan en cualquier día y ocupan los suyos, sin cupo mensual; las votaciones de impuestos y las firmas de acuerdos comerciales tienen fecha, y las fechas importantes salen en la agenda (v0.35.1). | Petición del jugador: como en Power & Revolution. |
| 24/12/2026 | Los acuerdos de exportación e importación serán contratos por producto: se vende lo que se tiene, lo que se produce o lo que se prevé producir (Fase 57; usa la producción de las fases 50 y 52). | Petición del jugador: como en Power & Revolution. |
| 24/12/2026 | Demografía (Fase 35): política migratoria con palancas y acuerdos con otros países, cuatro medidas de población, decisión ante cada llegada grande de refugiados y ritmo real con proyección. | Respuestas del jugador al plan de la fase. |
| 24/12/2026 | La migración cuadra en todo el mundo (quien cierra desvía llegadas a los demás) y hay un índice de convivencia que mueve la popularidad y las protestas (Fase 35). | Que cada palanca tenga ventajas y costes, y que lo que decide un país se note en los otros (pilar 9). |
| 24/12/2026 | Los refugiados van sobre todo a los países vecinos, y lo que un país no acepta va a los demás. Se añade el acuerdo de enviar trabajadores, que solo sirve si hay empleos sin cubrir, y la promesa de dar más visados (Fase 35). | Que ninguna opción sea gratis y que también haya algo que ganar. |
| 25/12/2026 | Regiones (Fase 36): planes para una región que pierde habitantes y palanca para repartir o concentrar la inversión, con un índice de cohesión territorial. | Respuestas del jugador al plan de la fase. |
| 25/12/2026 | Mercado laboral (Fase 37): una ley con nueve medidas y sus consecuencias, que se puede pactar antes con los sindicatos o los empresarios para tener más votos y evitar huelgas. | Respuestas del jugador al plan de la fase. |
| 25/12/2026 | Pensiones (Fase 38): una reforma con cinco medidas, votada y que se puede pactar, con la proyección a veinte años y la satisfacción de los mayores. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Huelgas (Fase 38): se convocan con fecha y, antes, se puede negociar o ceder, fijar los servicios mínimos, prohibirlas o hacer una campaña de opinión. | Respuestas del jugador al plan de la fase. |
| 25/12/2026 | En las fases siguientes, las preguntas de diseño se escriben al terminar cada fase, pero el trabajo sigue con la opción recomendada; si el jugador responde otra cosa, se cambia. | Petición del jugador: «Lanzar estas preguntas pero sin parar». |
| 25/12/2026 | Sanidad (Fase 39): el modelo sanitario se cambia con una ley de dos palancas (cobertura y centros concertados), con tres sistemas de partida; el copago sigue entre las tasas del ministerio. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Personal sanitario (Fase 39): plazas para estudiar, incentivo salarial y contratación en otros países, sin votación. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Listas de espera (Fase 39): dependen de la calidad, el personal, las camas y el modelo, y se acortan con el plan de choque que ya existía entre las acciones del ministerio. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Epidemias (Fase 40): se combaten con niveles de restricciones, fronteras y rastreo, que frenan los contagios, cuestan producción y cansan. Se aplican sin votación. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Vacunas (Fase 40): se paga la investigación, se compran dosis (al precio normal o pagando más) y se elige a quién se vacuna primero. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Frecuencia de las epidemias (Fase 40): brotes pequeños casi todos los años y una pandemia cada bastantes años. El suceso «Epidemia» de la Fase 23 pasa a llamarse «Brote infeccioso»: es una emergencia local. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Educación (Fase 41): la edad obligatoria y los centros concertados se cambian con una ley que se vota; los profesores, sus sueldos y las plazas, sin votación. Las tasas y las becas siguen en el Ministerio. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Efectos de la educación (Fase 41): con tiempos reales. El gasto en educación deja de mejorar el crecimiento de un año para otro y pasa a hacerlo durante décadas, según se renuevan los trabajadores. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Infraestructuras (Fase 42): se decide cuánto se conserva cada tipo y qué se repara en cada región, desde la pestaña «Infraestructuras» de su ministerio y sin votación. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Falta de conservación (Fase 42): envejecen durante años, en mal estado se cierra una parte y, si se dejan caer, hay cierres de urgencia que quitan popularidad. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Encargo de las obras (Fase 43): no se elige contrato ni hay concurso; la obra se pide y empieza ese mismo mes. | Decisión del jugador. |
| 25/12/2026 | Corrupción en una obra (Fase 43): la obra se para y se decide si continúa la misma empresa o se contrata otra. | Decisión del jugador. |
| 25/12/2026 | Quién lleva las obras (Fase 43): el jugador, una a una; el ministro no las hace por su cuenta. | Decisión del jugador. |
| 25/12/2026 | Transporte (Fase 44): se construyen conexiones entre dos regiones, que se ven en el mapa, y puertos, aeropuertos y metro en cada región. | Decisión del jugador. |
| 25/12/2026 | Pago del transporte (Fase 44): lo paga el Estado o lo hace una empresa a cambio de cobrar peajes durante años. | Decisión del jugador. |
| 25/12/2026 | Centrales eléctricas (Fase 45): el Estado construye las suyas y da permisos, ayudas o prohibiciones a las empresas. | Decisión del jugador. |
| 25/12/2026 | Conexión de cada región (Fase 44): un índice de 0 a 100 con sus enlaces, carreteras, metro, puertos, aeropuertos y pasos de frontera. Cambia la producción, las ventas al exterior, la renta y la gente que atrae. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Uso de los enlaces (Fase 44): se ve el previsto antes de empezar, y el real se conoce al inaugurar. Un enlace que usa poca gente une poco y cuesta lo mismo. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Peajes (Fase 44): 25 años; el Estado puede rescatarlos en cualquier momento, y la empresa puede quebrar si pasa poca gente. También valen para el metro, los puertos y los aeropuertos. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Obras heredadas (Fase 44): las líneas de alta velocidad que estaban en obras en 2010 continúan y no son un gasto nuevo. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Maquetas de las obras (Fase 43): en perspectiva isométrica y en dos dimensiones, dibujadas con código, en lugar de 3D. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Sección nueva Política › Infraestructuras (Fase 43): junta las obras y los edificios de todos los ministerios. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Electricidad (Fase 45): si falta, primero se compra a los vecinos; lo que no se cubre baja la producción y quita popularidad. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Ayudas a las centrales (Fase 45): tres niveles que se pagan durante 15 años por cada central nueva. Dejar de pagar lo prometido ahorra dinero y quita confianza y popularidad. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Cierre de un tipo de central (Fase 45): en 5, 10 o 20 años, con una compensación mayor cuanto menor es el plazo. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Pantalla de la electricidad (Fase 45): pestaña «Energía» en Política › Infraestructuras, la misma que en el Ministerio de Energía. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Accidentes nucleares (Fase 45): solo donde hay centrales nucleares, con más riesgo si son muchas o están en mal estado. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Precio de la electricidad (Fase 46): el Gobierno elige entre el mercado, una tarifa o un precio máximo. Con una tarifa por debajo de lo que cuesta, el Estado paga la diferencia. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Cortes de electricidad (Fase 46): si falta, se elige si se corta por turnos, primero a la industria o primero a los hogares. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Red eléctrica (Fase 46): las líneas entre regiones y con otros países tienen un máximo; se construyen y se amplían como las demás obras. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Apagones (Fase 46): dejan de ser solo mala suerte. Dependen del estado de las líneas, de lo llenas que van y del margen, y se extienden por las regiones unidas. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Petróleo y gas (Fase 47): cada país gasta, saca, compra y vende. Se elige a quién se compra; si un vendedor corta, falta su parte. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Reserva de emergencia (Fase 47): se mide en días de consumo, cuesta dinero al año, cubre lo que falta y se puede vender para bajar el precio. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Búsqueda de yacimientos (Fase 47): cuesta dinero, tarda dos años y puede no encontrarse nada. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Residuos nucleares (Fase 47): se acumulan. Si no caben, las centrales paran. Se guardan en las centrales, en un almacén, bajo tierra o se envían a tratar. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 25/12/2026 | Accidentes nucleares (Fase 47): raros. Cierran parte de las centrales de una región y paran las demás unos meses. Los residuos amontonados suben el riesgo. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Internet por regiones (Fase 48): las empresas llegan a las ciudades y el Estado puede llevar la fibra o las antenas a una región. Cuenta la distancia con los países de renta parecida. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Propiedad de la red (Fase 48): varias empresas, una sola o una empresa pública, con dos años entre un cambio y otro. Ayudas o cobertura obligatoria para las empresas. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Redes 4G, 5G y 6G (Fase 48): no se instalan hasta que el Estado reparte las frecuencias, de tres maneras. No repartirlas deja atrás al país. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Control de internet (Fase 48): cuatro niveles. Menos protestas a cambio de producción, popularidad y confianza. La justicia puede anularlo donde hay elecciones. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Ciberataques (Fase 48): aumentan cada año. Un ataque fuerte bloquea un servicio, y se paga el rescate o se recuperan los datos. Atacar a otros llega en la Fase 60. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Centros de datos (Fase 48): van donde hay electricidad barata, buena conexión, internet libre o ayudas. Dan producción y gastan electricidad. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Precio de la vivienda (Fase 49): cada región tiene su alquiler y su precio de compra, según los hogares que llegan, los ingresos y lo que se construye. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Contra el alquiler caro (Fase 49): vivienda pública por regiones, límite al precio, ayudas a los inquilinos, límite a los pisos turísticos y permisos para construir, cada uno con ventajas e inconvenientes. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Personas sin hogar (Fase 49): tres maneras de atenderlas, sin programa, con albergues o con una vivienda para cada persona. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | El agua (Fase 49): cada región tiene sus ríos, sus embalses, sus pozos y su gasto. Las sequías los vacían. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Si falta agua (Fase 49): se decide a quién se corta primero, y se construyen embalses, desaladoras y depuradoras. También se decide sobre el regadío y los pozos. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Trasvases (Fase 49): entre regiones vecinas del mismo país. La región que da el agua protesta. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Recursos naturales (Fase 50): los dieciocho del diseño, con los minerales en regiones concretas y reservas que se agotan. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Producir más (Fase 50): se decide el ritmo de cada mineral y se abren o se cierran minas en las regiones que lo tienen, con empleo, ingresos, contaminación y protestas. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Buscar yacimientos (Fase 50): se elige la región y cuánto gastar; puede salir bien, regular o nada. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Bosques y pesca (Fase 50): se recuperan si no se abusa; si se abusa, se agotan y hay paro en esas regiones. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Mapa (Fase 50): una capa para todos los recursos, con un selector; en una partida sustituye a las tres de petróleo, gas y carbón. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Quién explota los recursos (Fase 51): empresas del país, de otros países o del Estado, con la parte que cobra el Estado. Pasarlas al Estado se paga a plazos o, sin pagar, trae conflicto. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | El precio de cada recurso (Fase 51): uno mundial, que cambia con lo que sacan y gastan todos los países, y con algo de azar. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | Prohibir la venta fuera y guardar reservas (Fase 51): sí; los países que compraban se enfadan y compran menos de lo demás. | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. |
| 26/12/2026 | La ficha de un país enseña el PIB y el PIB por habitante de ahora, no los de 2010. | Fallo encontrado al revisar las pantallas. |
| 26/12/2026 | Los sectores (v0.53.0): 28 agrupados en los siete de la economía; cada uno gasta lo que hacen los demás, materias primas y energía, y crece si el país tiene lo que necesita | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Ayudar a un sector o cobrarle un impuesto especial se adelanta de la Fase 53 a la 52, para que la fase tenga su decisión (regla 21). La 53 añade los planes de varios años y la reconversión | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Si se para un gran productor, falta en todo el mundo lo que hacía: se avisa, y se puede comprar a cualquier precio o esperar | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Los planes industriales (v0.54.0): modernizar, crear o reconvertir un sector durante 4, 6 u 8 años, en la región que se elija. Pueden salir bien, a medias o mal; al cabo de un año se sabe y se pueden reforzar o cancelar | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Los planes grandes se votan en el Parlamento, con fecha; los pequeños y medianos los aprueba el Gobierno | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Si un sector se hunde y no tiene ayuda ni plan, cierran fábricas donde más hay: más paro en esas regiones y menos popularidad | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Las relaciones entre sectores se ven en su propia pestaña, con un diagrama animado | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Quedan confirmadas las opciones recomendadas de energía, telecomunicaciones, vivienda, agua, recursos naturales, sectores y planes industriales (preguntas 7 a 38) | Decisión del jugador. | 6.6 a 6.9 bis |

| 26/12/2026 | Las grandes empresas (v0.55.0): las mayores de cada país, con nombre y emblema inventados; las demás, dentro de su sector. Se ve lo que ganan y por qué | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | El Estado puede comprar o vender el 25, el 51 o el 100 % de una empresa, o quedársela sin pagar, con un conflicto. Desde el 51 % decide lo que hace: ganar más, dar empleo, bajar precios o invertir | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Una gran empresa sin dinero da dos meses para decidir: prestarle, comprar una parte, buscarle comprador o dejar que cierre. La que es toda del Estado no quiebra, pero cuesta dinero todos los años | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Se pueden crear empresas públicas en el sector y la región que se elijan. Las operaciones grandes se votan en el Parlamento, con fecha | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Las empresas de otros países llegan como proyectos concretos: comparan varios países y se les puede ofrecer suelo, dinero o una rebaja de impuestos; se ve la probabilidad de cada país y solo se paga si vienen | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Se puede salir a buscarlas con una campaña de un año para un sector y una región | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | El atractivo del país (de 0 a 100, con nueve motivos) decide cuántas llegan y cuántas se van. Lo que había en 2010 no mueve nada por sí solo: solo los cambios | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Las grandes empresas que amenazan con irse tienen nombre, motivo y destino; si se van, cierran aquí y abren en el otro país | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | Las fusiones y las compras desde fuera se autorizan, se autorizan con condiciones o se impiden. Se pueden cerrar sectores a los de fuera, con un coste en confianza y atractivo | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.9 bis, 9 |
| 26/12/2026 | El comercio se ve socio a socio: cuánto se le vende, cuánto se le compra, de qué sectores y qué parte del total es, con una capa del mapa que lo dibuja | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 bis, 9 |
| 26/12/2026 | Ya en esta fase se abren mercados: misiones comerciales a un país para un sector y un seguro para los exportadores. Los contratos, los aranceles y los tratados llegan en la Fase 57 | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 bis, 9 |
| 26/12/2026 | Vender casi todo a un solo país es un riesgo: si ese país compra menos, bajan las ventas, la producción y el empleo, y los asesores avisan | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 bis, 9 |
| 26/12/2026 | Los clientes se ganan y se pierden: lo que un país gana en un mercado lo pierden los demás que venden allí, y otros países también lo intentan | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 bis, 9 |
| 26/12/2026 | Los contratos de comercio se negocian: producto, cantidad, precio y años; el otro país acepta, rechaza o hace una contraoferta, y también propone. Solo se vende lo almacenado, lo que se produce o lo que se prevé producir | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 ter, 9 |
| 26/12/2026 | Si no hay bastante para cumplir un contrato, se compra fuera lo que falta o se paga una multa y se pierde confianza | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 ter, 9 |
| 26/12/2026 | Los aranceles se ponen por grupos de productos, para todos o para un país, con cuotas y ayudas a la exportación. Los demás pueden responder o denunciar ante la OMC | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 ter, 9 |
| 26/12/2026 | En una unión aduanera los aranceles, los tratados y las sanciones los decide la unión: cada país propone y vota; fuera de ella, decide cada país | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 ter, 9 |
| 26/12/2026 | Los tratados de libre comercio se negocian por capítulos y rondas y los vota el Parlamento. Las sanciones tienen tres niveles, hasta el embargo, y cuestan a los dos | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 ter, 9 |
| 26/12/2026 | Hablar de comercio con el líder de otro país (Fase 34) abre la negociación de un tratado; ya no da una mejora fija de la producción | Lo sustituyen los contratos y los tratados. | 6.24, 6.10 ter |
| 26/12/2026 | El comercio se cuenta por productos: de 28 a 59, y cada país vende los suyos (vino, café, chips, barcos, viajes de turistas…) | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 quater, 9 |
| 26/12/2026 | Cada producto tiene su precio en el mundo, que cambia con las cosechas, con lo que cuesta hacerlo y con lo que falta; a cada país le conviene o le perjudica según lo que venda y compre | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 quater, 9 |
| 26/12/2026 | Pantalla «Mercado mundial» con el precio de cada producto, quién lo vende, quién lo compra y el puesto del país, y resumen del comercio con lo que conviene mirar | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 quater, 9 |
| 26/12/2026 | El menú de Economía separa «Comercio» (resumen, mercado mundial, contratos y socios) de «Política comercial» (abrir mercados, aranceles y tratados) | Con todo junto no cabían las pestañas. | 6.10 bis, 6.10 ter, 6.10 quater, 7 |
| 26/12/2026 | Contratos más completos: precio fijo, según el del mundo o con mínimo y máximo; cantidad que crece cada año; exclusividad; se pueden renovar y cambiar, y el otro país también lo pide | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 ter, 6.10 quater, 9 |
| 26/12/2026 | Concursos: se publica lo que se quiere vender o comprar, llegan ofertas de varios países y se comparan; los demás países también los convocan y hay que competir en precio | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 quater, 9 |
| 26/12/2026 | Se puede limitar o prohibir la exportación de un producto: baja el precio en el país, pero se vende menos, los productores pierden y los clientes lo recuerdan; los demás países también lo hacen | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 quater, 9 |
| 26/12/2026 | Los límites de los demás países solo afectan a la comida básica y los ponen los países en los que comer pesa mucho en lo que gana cada familia | Así pasó con los cereales en 2010; un país rico no prohíbe vender vino por una mala cosecha. | 6.10 quater |
| 26/12/2026 | El comercio lejano va en barco por ocho canales y estrechos que se pueden cortar (accidentes, falta de agua, disturbios en el país dueño o un país muy sancionado que amenaza con cerrar el suyo); se escoge seguir o dar un rodeo | Petición del jugador: mejorar el comercio y hacerlo lo más completo posible. | 6.10 quater, 9 |
| 26/12/2026 | Las zonas peligrosas se protegen con barcos de guerra, que cuestan dinero cada mes; si nadie protege, el peligro crece. También se puede ayudar a abrir un paso cortado | Que las rutas tengan decisiones y no solo malas noticias. | 6.10 quater |
| 26/12/2026 | Egipto y Panamá deciden el peaje y las obras de su canal: un peaje más alto cobra más por barco, pero pierde barcos y relaciones | Que también haya algo que ganar con las rutas. | 6.10 quater |
| 26/12/2026 | Capa del mapa «Mercado de un producto» y barcos por las rutas en la capa del comercio, con los canales y estrechos marcados | Parte audiovisual de la mejora del comercio. | 6.10 quater, 7.1 |
| 26/12/2026 | La relación entre dos países es una nota de −100 a 100 que se suma por partes, cada una con su motivo; lo que se le hace a un país también lo notan sus aliados y sus rivales, y sirve para contratos, tratados, préstamos, inversión y votos | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 9 |
| 26/12/2026 | Imagen internacional de cada país, de 0 a 100: cambia con lo que se hace dentro y fuera, se va olvidando y atrae o aleja empresas, ventas y turistas. No sube sola | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Hasta tres países prioritarios: la relación mejora poco a poco, cuesta dinero cada mes y molesta a sus rivales; dejarlos se recuerda | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | El Gobierno puede apoyar o criticar al de otro país cuando pasa algo grave en él; apoyar a quien reprime cuesta imagen, y los países con más libertades critican al del jugador si reprime | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Campañas de imagen de un año, de tres tamaños, que convencen menos si lo que se hace las desmiente | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Pantalla Mundo › Diplomacia («Relaciones» e «Imagen»), capa del mapa con las relaciones del país que se escoja y una línea con los puntos cuando una relación cambia de golpe | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 7.1, 8 |
| 26/12/2026 | Embajadas una por una, de tres tamaños: mejoran la relación y las ventas con ese país, y cuestan dinero y diplomáticos; cerrarlas se recuerda | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Visitas oficiales en la agenda, con su motivo; se ve antes la probabilidad, y pueden salir bien, regular o mal | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 8 |
| 26/12/2026 | Cumbres con el tema y los invitados que se escojan; cada país decide si va, y pueden fracasar | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Cinco pactos entre países (no agresión, defensa mutua, tecnología, energía y extradición), cada uno con lo que da y lo que obliga; los importantes los vota el Parlamento | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 6.4 |
| 26/12/2026 | Ayuda en dinero o alimentos, deuda perdonada y presión en tres pasos (embajador, diplomáticos y ruptura), a la que el otro país responde | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Se decide si se reconoce a siete Estados en disputa y se puede mediar entre dos países enfrentados | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 26/12/2026 | Nueva entrada del menú, Mundo › Pactos y conflictos, y ventanas con escena para visitas, cumbres y firmas | Las pestañas no cabían en Diplomacia a 1280 × 720; parte audiovisual de la fase. | 6.19, 7.1, 8 |
| 27/12/2026 | El Estado puede guardar 17 productos: los compra, paga el almacén, los vende o los saca al país, y deja órdenes según el precio (pregunta 84) | Petición repetida del jugador: mejorar el comercio, lo más completo y mejor posible. Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 quinquies |
| 27/12/2026 | Un contrato se puede pagar al recibirlo, por adelantado, a crédito o con otro producto; quien espera puede quedarse sin cobrar (pregunta 85) | Petición repetida del jugador: mejorar el comercio, lo más completo y mejor posible. Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 quinquies |
| 27/12/2026 | Grandes encargos: otros países piden trenes, metros, barcos o presas y compiten las empresas del país; el Gobierno decide cuánto ayudar y qué hacer con los problemas de cada obra (pregunta 86) | Petición repetida del jugador: mejorar el comercio, lo más completo y mejor posible. Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 quinquies |
| 27/12/2026 | Las rutas por mar pasan a un apartado propio, «Rutas y aduanas», para que todas las pestañas de Comercio se vean en pantallas pequeñas | Mejora de la interfaz. | 6.10 quater |
| 27/12/2026 | Los productos tienen fama: se invierte en unos pocos, se exige un sello de calidad y se decide qué hacer con un escándalo; con más fama se venden más y más caros (pregunta 87) | Petición repetida del jugador: mejorar el comercio, lo más completo y mejor posible. Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 quinquies |
| 27/12/2026 | Comercio interior: dónde se compra, leyes de horarios, grandes superficies y venta por internet que vota el Parlamento, ayudas a las tiendas de barrio y cadenas de otros países que quieren abrir (pregunta 88) | Petición repetida del jugador: mejorar el comercio, lo más completo y mejor posible. Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 quinquies |
| 27/12/2026 | Aduanas: cuánto se controla y qué se busca más, con menos contrabando a cambio de más espera; escáneres, alijos y sobornos (pregunta 89) | Petición repetida del jugador: mejorar el comercio, lo más completo y mejor posible. Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.10 quinquies |
| 27/12/2026 | El servicio secreto tiene medios, un nivel y agentes, que se reparten entre proteger el país, otros países y las operaciones | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.21 |
| 27/12/2026 | Los contactos en un país enseñan lo que esconde: su dinero, su Gobierno, lo que quiere al negociar, lo que prepara y su tecnología; varios ayudan en contratos, pactos y tratados | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.21, 6.19 |
| 27/12/2026 | Seis operaciones en otros países y tres dentro del propio, con más riesgo cuanto más libre es el país | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.21 |
| 27/12/2026 | Antes de una operación se ven la probabilidad de que salga bien, la de que se descubra y lo que pasaría | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.21, 8 |
| 27/12/2026 | Una operación descubierta es un escándalo con un mes para negarlo, reconocerlo o cesar al jefe del servicio | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.21 |
| 27/12/2026 | Los demás países también espían y atacan; los agentes que protegen el país los descubren, y se los expulsa, detiene o vigila | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.21 |
| 27/12/2026 | Los agentes presos se pueden cambiar, soltar o traer pagando, y un ataque con autor conocido es motivo para presionar a ese país | Mecánica añadida: da una salida a los agentes perdidos y algo que ganar al detener a los de fuera. | 6.21, 6.19 |
| 27/12/2026 | La ventana de una noticia lleva un botón a la pantalla donde se decide | Algunas noticias pedían una respuesta y no decían dónde; el jugador quiere tenerlo todo a un clic. | 8 |
| 28/12/2026 | Desplegables en la lista del despacho: se escoge la organización, el país, la región, el sector… y las pestañas son las de lo escogido; lo común va en «General». Regla para todas las pantallas nuevas | Petición del jugador (27/12/2026): sin ellos no quedaba claro de qué se estaba viendo cada pestaña. | 7 |
| 28/12/2026 | Las propuestas de una organización tienen fecha en la agenda; antes se ve qué votaría cada país y por qué, y se le puede convencer (pregunta 90) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 8 |
| 28/12/2026 | Lo que se puede proponer depende de la organización: sanciones, condenas, misiones de paz, ayuda, petróleo, acuerdos y miembros (pregunta 91) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | Consejo de Seguridad con cinco países con veto y diez que cambian cada dos años; se puede presentar la candidatura (pregunta 92) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | Se puede entrar y salir de las organizaciones, con requisitos, votación y plazo; un país puede acabar suspendido o expulsado (pregunta 93) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | No cumplir lo votado es posible, pero baja la imagen y la relación con los demás (pregunta 94) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | Se vota quién dirige cada organización, con candidato propio (pregunta 95) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | Campañas de tres tamaños para las candidaturas, y marcha atrás antes de que acabe el plazo de una salida | Mecánicas añadidas: dan algo que decidir mientras se espera la votación. | 6.19 |
| 28/12/2026 | Emblemas propios para todas las organizaciones, en lugar de los oficiales; la sala de votación se puede volver a ver desde las últimas votaciones y desde la noticia | Los oficiales no tienen una licencia clara; parte audiovisual de la fase. | 6.19, 7.1, 9 |
| 28/12/2026 | Fondos de la Unión Europea: cada país paga y recibe, escoge en qué gasta y pone una parte propia (pregunta 96) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | Límite de gasto en la Unión, con plazo, multa y más tiempo si se negocia; se mide sobre lo que se ingresa, no sobre lo que se produce (pregunta 97) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 6.2 |
| 28/12/2026 | Las alianzas de defensa piden un gasto mínimo y soldados, y protegen más a quien cumple (pregunta 98) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19 |
| 28/12/2026 | Al entrar o salir de una unión aduanera cambian los aranceles de verdad (pregunta 99) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 6.10 |
| 28/12/2026 | Capa «Alianzas»: se escoge una organización, o los aliados de un país (pregunta 100) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 8 |
| 28/12/2026 | El FMI y el Banco Mundial solo ayudan a sus miembros; los países con menos renta piden préstamos baratos (pregunta 101) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.19, 6.2 |
| 28/12/2026 | La misión de Afganistán ya está en marcha al empezar, con los soldados de cada país | Mecánica añadida: da algo que decidir desde 2010 a los miembros de la OTAN. | 6.19 |
| 28/12/2026 | La animación de entradas y salidas va en el mapa y no en una pantalla aparte | Se ve dónde pasa sin cortar la partida. | 7.1, 9 |
| 28/12/2026 | Los grupos se ven uno por uno, con lo contentos que están, sus motivos y sus puntos (pregunta 102) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Cada grupo mira lo que le importa de todo el juego: 34 temas (pregunta 103) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Quién gana y quién pierde, antes de decidir, en impuestos, presupuestos y leyes (pregunta 104) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14, 6.3, 6.4 |
| 28/12/2026 | Reunirse con un grupo, pactar una mejora con fecha, darle una ayuda o hacer una campaña (pregunta 105) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | La popularidad depende en parte de los grupos, y los descontentos trabajan peor, se van o protestan (pregunta 106) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Los grupos cambian de tamaño (pregunta 107) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14, 6.14 bis |
| 28/12/2026 | Los demás países también dan ayudas y firman pactos con sus grupos; no salen en las noticias | Las mismas reglas para todos sin llenar los avisos. | 6.14 |
| 28/12/2026 | Lo que preocupa se ve como una lista de temas con la parte de la población que nombra cada uno (pregunta 108) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Preocupa más lo que va mal, lo que sale en las noticias y lo que dice el Gobierno (pregunta 109) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Lo que más preocupa pesa más en los grupos y en la popularidad (pregunta 110) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Dos popularidades, la del Gobierno y la del líder, y se ve qué las mueve (pregunta 111) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Los ministros tienen nota de 0 a 10; la suya es la imagen que ya tenían desde la Fase 29 (pregunta 112) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14, 6.4 |
| 28/12/2026 | El líder puede hablar de un tema, en la agenda y con riesgo (pregunta 113) | Propuesta con la opción recomendada; el jugador pidió seguir sin parar. | 6.14 |
| 28/12/2026 | Cada líder tiene un carisma inventado, siempre el mismo en cada país | Da personalidad hasta que lleguen los líderes de la Fase 68. | 6.14 |

---

## 13. Decisiones abiertas

| Tema | Opciones | Propuesta |
|---|---|---|
| Nombre del juego | Libre | Pendiente del jugador |
| Ramas tecnológicas | ¿Agricultura y Medio Ambiente son una o dos? | Dos, para llegar a 10 |
| Países con partidos reales | 20 / 40 / todos | 40 en la v1.0 y ampliar después |
| Eventos históricos | Activados o desactivados por defecto | Activados, con probabilidad |
| Velocidad del tiempo | Seis velocidades (×1 a ×64) / quitar ×8 / tres con flechas | **Decidido (22/12/2026):** tres con flechas: 1 día en 5, 1,4 y 0,5 s |
| Derrota al perder elecciones | Fin de partida / seguir como oposición | Fin de partida hasta la v1.2 |
| Multijugador | No / por turnos / tiempo real | No hasta la v2.0 (requiere servidor y coste) |
| Dificultad | Fácil / Normal / Realista | Las tres, cambiando la tolerancia de votantes, mercados e IA |
| Proyección del mapa | Miller / Mercator / Equirectangular / Equal Earth | **Decidido por el jugador (12/11/2026):** Miller, rectangular y a pantalla completa (Equal Earth descartada) |
| Desplazamiento este-oeste | Con borde / continuo (el mapa da la vuelta) | **Decidido por el jugador (12/11/2026):** continuo; al pasar el Pacífico se vuelve a América |
| Plataforma | Móvil y PC / solo PC | **Decidido por el jugador (12/11/2026):** solo PC, en el navegador, con ratón y teclado; los recursos y la jugabilidad están pensados para PC. Niveles de calidad para PC modestos y potentes |
| Tipografía | La del sistema / una letra libre incluida en el juego | **Decidido por el jugador (16/11/2026):** Inter (licencia OFL), igual en todos los PC y con cifras legibles en tablas |
| Ventanas | Fijas a los lados / movibles | **Decidido por el jugador (16/11/2026):** movibles, arrastrando el título; recuerdan su sitio y puede haber varias abiertas |
| Unidad de tiempo visible | 1 día (sección 5) / reloj por horas del día, como en Power & Revolution | **Decidido por el jugador (16/11/2026, issue n.º 3):** reloj por horas, con la hora local de la capital del jugador; ×1 = una hora cada 2 s (un día en 48 s; ajuste f11-a2, 17/11/2026, antes 0,5 s), ×2, ×8, ×16, ×32 y ×64 (ajustes f11-a3 y f11-a4, sin ×4), y desde el 22/12/2026 tres velocidades más rápidas (ajuste f25-a3); la simulación mantiene sus ritmos diario, semanal, mensual y anual. Noche y día en el mapa (ajuste f11-a1, 17/11/2026: la noche va de las 20:00 a las 7:00 en la capital del jugador todo el año; sin horario de verano ni diferencias horarias entre países) |
| Azar de la partida | Repetible con la misma semilla / distinto en cada partida | **Decidido por el jugador (17/11/2026):** distinto en cada partida, sin semilla que elegir (se quita de «Nueva partida», ajuste f11-a5); la IA de 200 países no debe repetir decisiones ni las del jugador tener siempre la misma consecuencia. Al cargar una partida guardada en un punto anterior, repetir lo mismo puede dar el mismo resultado o no |
| Música ambiental | Una pieza / tranquila / tensa / las dos según la situación; generativa / piezas fijas; solo en la partida / también en el menú | **Decidido por el jugador (17/11/2026):** las dos según la situación (la tensa, con crisis, guerras y elecciones); piezas fijas compuestas con código pero abundantes, para que no se repitan en poco tiempo; en el menú y en la partida |
| Pausa automática | Sucesos importantes / fin de efectos / cada mes / cada año; ventana central / franja bajo la barra | **Decidido por el jugador (17/11/2026):** una opción, «Sucesos importantes» (cualquier suceso importante: elecciones, guerras, golpes de Estado, catástrofes, tratados, crisis…), con aviso en una ventana en el centro y sonido. Los efectos en curso se ven en la explicación de cada dato y en la ventana «Efectos en curso» de Informes. La luna de miel de la popularidad no caduca todavía: espera a la opinión pública (Fase 64) |
| Guardar y cargar | Ranuras: 3 / 5 / sin límite; automáticos: el último / los 3 últimos / los 3 últimos y uno por año; botones en la barra / menú de la partida; en el inicio, «Continuar» y «Cargar» / solo «Cargar» | **Decidido por el jugador (17/11/2026):** cinco ranuras manuales (pregunta antes de sobrescribir); guardado automático al empezar cada mes, del que se conservan los tres últimos, más el del 1 de enero de cada año; se guarda y se carga desde el menú de la partida (botón «Menú»: Guardar, Cargar, Ajustes y Salir, que pregunta si guardar antes) y con Ctrl+S; en el inicio, «Continuar» (la partida más reciente) y «Cargar partida». Los guardados manuales pueden llevar un nombre (ajuste f14-a1, petición del jugador). Las partidas del navegador se conservan mientras no se borren los datos del sitio; para llevarlas a otro navegador u ordenador, o como copia de seguridad, se exportan a un archivo .json |
| Economía: sectores y azar | 3 sectores / uno / más sectores; variaciones al azar / sin azar; arranque real de 2010 / crecimiento normal | **Decidido por el jugador (17/11/2026):** siete sectores con datos reales de la ONU (sección 6.1); sin azar en la economía, que cambia por las decisiones del jugador y de la IA (inversión, gasto, impuestos, servicios…); arranque con el crecimiento real de 2010, que converge al potencial; se ve en la ficha de cada país y en Economía › Economía |
| Economía sin intervención y dureza | Según sus datos / casi quieta; corregir ya / en la Fase 16; adelantar presupuesto y deuda / mantener el orden; dureza según la dificultad / siempre realista / manejable | **Decidido por el jugador (17/11/2026):** sin intervención, cada país sigue sus datos (nada mejora solo; con desequilibrios cae en crisis); se corrige ya en la v0.16.1 (ajuste f15-a1); el presupuesto y la deuda pasan a las Fases 17 y 18; la dureza depende de la dificultad («realista», como la realidad) |
| Inflación y paro | Paro: Okun con histéresis / Okun simple; inflación: persistente / converge al 2 % / la de 2010 más la brecha; efectos: consumo, inversión, popularidad; alertas: mi país con aviso y sonido / también los grandes / solo en Informes | **Decidido por el jugador (17/11/2026):** Okun con histéresis; inflación persistente hasta el banco central; el paro baja el consumo y la inflación alta, la inversión (la popularidad, todavía no); alertas del país del jugador con aviso y sonido (las graves pausan) |
| Presupuesto | Detalle: ministerios y partidas / grandes bloques / cada ministerio por dentro; datos: Banco Mundial + FMI / COFOG; evolución: responde a la economía / fijo en % del PIB; tesorería: déficit → deuda / tesorería sin deuda | **Decidido por el jugador (17/11/2026):** cada ministerio por dentro; Banco Mundial + FMI (lo demás, estimado y marcado); responde a la economía (estabilizadores automáticos); el déficit se cubre con deuda al tipo de 2010, con sus intereses en el gasto |
| Deuda, prima y rating | Datos: fórmula + tipos reales / solo fórmula / ratings a mano; intereses: poco a poco / al momento; crisis: elegir FMI o impago / siempre FMI / siempre impago; efectos: crédito más caro, contagio, huida de capitales | **Decidido por el jugador (17/11/2026):** fórmula calibrada con los tipos reales de 2010 de la OCDE (40 países); la prima encarece la deuda poco a poco; en una crisis se elige entre el FMI y el impago (la IA, según su situación); crédito más caro y contagio |
| Hacienda jugable | Mostrar: dinero y % del total / dinero y % de los ingresos / solo dinero; gasto: fijo hasta que se decida / actualizado con el IPC / con la economía; deuda: emitir, amortizar y recomprar, negociar, ayuda preventiva; orden: ya y reordenar / ya sin reordenar / solo corregir el dinero | **Decidido por el jugador (18/11/2026):** dinero y % del total (el % del PIB, en la ayuda); gasto fijo en dinero hasta que se decida (pensiones con los precios); las cuatro acciones con la deuda; Fases 19 (presupuesto jugable) y 20 (deuda jugable) ya, y la hoja de ruta reordenada para que cada fase traiga decisiones (regla 21) |
| Presupuesto jugable | Cuándo: anual con cambios / en cualquier momento / solo en enero; detalle: ministerio y partidas / ministerio / bloques; pensiones y paro: sí / no; IA: según su situación / siempre prorrogan | **Decidido por el jugador (18/11/2026):** anual con cambios a mitad de año y prórroga; ministerio y sus 4 partidas; pensiones y paro también; la IA, según su situación |
| Presupuesto por ministerio | General: ver y ajuste general / solo ver; ministerio: total y reparto / solo total / total y partidas / como Power & Revolution con cifras; cuándo vale: mes siguiente / se aprueba junto / según la acción; pensiones: en Trabajo / en general; empleo público: puestos que salen del paro / solo por la economía | **Decidido por el jugador (18/11/2026):** Gobierno › Presupuesto, para ver y el ajuste general; cada ministerio, en su pestaña «Presupuesto», con cifras y porcentajes (empleados, sueldos, puestos nuevos…); cada cambio vale según la acción (anual en enero, extraordinario el mes siguiente, puestos tras la oposición, obras según se construyen); los puestos nuevos sacan gente del paro tras la oposición; pensiones y prestación, en Trabajo y Seguridad Social |
| Deuda y Tesoro | Dónde: pestaña en Presupuesto / en Economía y Hacienda; emitir: Tesoro automático que se apaga / todo a mano / siempre automático; negociar: propuesta y respuesta / rondas de oferta y contraoferta / siempre aceptan; ayuda: FMI, zona euro y países / FMI y países / solo FMI | **Decidido por el jugador (18/11/2026):** en Economía y Hacienda; Tesoro automático que se apaga; rondas de oferta y contraoferta; FMI, fondo de la zona euro y países con superávit |
| Impuestos | Dónde: Gobierno › Impuestos / en Economía y Hacienda / en Gobierno › Presupuesto; IRPF: tramos editables / solo el tipo de cada tramo / tipo medio y progresividad; cuándo vale: según el impuesto / todos el mes siguiente / todos en enero; crear y quitar: con un plazo / al momento / solo cambiar los que hay | **Decidido por el jugador (21/12/2026):** Gobierno › Impuestos; tramos editables; según el impuesto; crear y quitar con un plazo |
| Uso del 3D | Ninguno / solo componentes complementarios / también el mapa | **Decidido por el jugador (12/11/2026):** 3D donde sea posible y necesario para el juego; nada de 3D solo decorativo (no hay globo 3D). El mapa es 2D |
| Aspecto del mapa | A: relieve con colores del terreno y profundidad del mar / B: imagen de satélite / C: efecto de volumen en 2D / D: vista inclinada en 3D real | **Decidido por el jugador (12/11/2026):** A + C, en la Fase 6. D queda como opción para más adelante, siempre con alternativa plana |
| Regiones del mapa | Divisiones actuales / divisiones de 2010 | **Decidido por el jugador (12/11/2026):** las de 2010, agrupadas hasta unas 30 por país (Fase 5) |
| Colores del terreno | A1: Natural Earth II (vegetación) / A2: hipsométrico (altitud) | **Decidido por el jugador (12/11/2026):** A1, Natural Earth II |
| Elegir la capa del mapa | Un atajo por capa / Mayús + número / desplegable | **Decidido por el jugador (12/11/2026):** un desplegable que se abre con un clic o con la tecla C; sin atajo por capa |
| Color de cada país | Reparto automático / por bandera (A) / por bandera y colores tradicionales (B) | **Decidido por el jugador (16/11/2026):** B, y en la v0.8.2 con una tabla completa de colores representativos (España y Rumanía amarillo, Portugal y Reino Unido rojo, Marruecos rojo y verde…) y colores libres alrededor de cada tono, sin que se note la repetición |
| Ventanas de las secciones | En la Fase 10 (A) / ya, vacías hasta su fase (B) | **Decidido por el jugador (16/11/2026):** B, en la v0.8.1; en la v0.8.2, barra de 8 apartados con sub-barra y una ventana por ministerio |
| Elegir país en la nueva partida | Mapa grande y panel / menú con mapa pequeño | **Decidido por el jugador (16/11/2026):** mapa grande a pantalla completa y panel a la izquierda con la lista ordenable, el resumen del país y las opciones |
| Tesorería inicial (provisional) | 0 y el déficit real / estimada con fórmula | **Decidido por el jugador (16/11/2026):** estimada con fórmula a partir de los ingresos del Estado (FMI), marcada como provisional hasta la economía. **Fórmula (f10-t2, `src/sim/config/inicio.json`):** ingresos de las administraciones públicas de 2010 (% del PIB, FMI Monitor Fiscal) × PIB / 12, es decir, los ingresos de un mes, redondeados al millón de dólares. La sustituye el presupuesto (Fase 17) |
| Popularidad inicial (provisional) | Estimada con fórmula / 50 % para todos | **Decidido por el jugador (16/11/2026):** estimada con el crecimiento, el paro, la inflación y los años del líder en el cargo, marcada como provisional hasta la opinión pública. **Fórmula (f10-t2, `src/sim/config/inicio.json`):** 50 + crecimiento ((PIB % − 2) × 2, entre −10 y +10) + paro ((paro % − 7) × −0,6, entre −12 y +6) + inflación ((inflación % − 3) × −0,5, entre −10 y +3) − 1,2 por año del jefe de Gobierno en el cargo (máximo −12) + 6 en su primer año + 5 en los regímenes sin elecciones libres (partido único, monarquía absoluta, junta y teocracia); el resultado, redondeado y entre 15 y 85. La sustituye la opinión pública (Fase 64) |
| Buscador | Caja fija arriba / lupa y ventana central | **Decidido por el jugador (16/11/2026):** lupa arriba y tecla B, que abren una ventana de búsqueda en el centro; encuentra países, regiones y ciudades |
| Ficha de región | Solo datos que ya hay / con el líder regional de 2010 | **Decidido por el jugador (16/11/2026):** ficha con pestañas como la de país, con la actividad económica principal y los recursos de cada región |
| Retratos de los cargos | Silueta genérica / medallón con emblema / ilustración de los líderes reales | **Decidido por el jugador (16/11/2026):** bustos ilustrados propios, homenajes e interpretaciones de los líderes de 2010 en los países y figuras importantes; en los países menores, genéricos según su región y el estilo de su régimen. Nunca fotografías. En la v0.9.1, más homenajes y retratos que no se parezcan entre sí |
| Sonido al abrir el juego | Activado / desactivado por defecto | Activado tras el primer clic o tecla, con botón de silencio visible |
| Música, voces y fotografías | Solo material generado con código / también archivos aportados por el jugador | Generado con código; el jugador puede aportar archivos en `/fuentes/av/` |
| Territorios especiales jugables | Todos / solo los que tienen datos / ninguno | **Decidido por el jugador (12/11/2026):** jugables también los territorios con independencia de hecho (Abjasia, Osetia del Sur, Transnistria, Somalilandia y Chipre del Norte), con sus datos estimados marcados; se hace en la Fase 2. El Sáhara Occidental no es independiente de hecho y queda como territorio en disputa no jugable, salvo que el jugador diga otra cosa |
| Territorios dependientes (Hong Kong, Groenlandia, Puerto Rico…) | Países aparte / regiones de su país soberano | **Decidido por el jugador (12/11/2026):** jugables, como entidades propias con su país soberano, los que tienen datos del Banco Mundial; los demás, casi deshabitados, forman parte de su país soberano en el mapa. Se hace en la Fase 2 |
| Interfaz del gobierno | Despacho central / paneles fijos con el mapa en medio / como antes, más densa | **Decidido por el jugador (22/12/2026):** despacho central: una ventana grande con todo el gobierno, el mapa detrás y las noticias abajo |
| Catástrofes, crisis y protestas | A todos / solo a la IA de momento | **Decidido por el jugador (22/12/2026):** a todos. Cuentan los bomberos y servicios ya presupuestados y su calidad; se puede gastar más en cada catástrofe, pero siempre se pierden infraestructuras y población; se puede dar dinero y efectivos a otros países. La IA sufre lo mismo y toma las mismas decisiones |
| Impuestos en el Parlamento | Votación sencilla ya / solo verlos / votar o por decreto | **Decidido por el jugador (22/12/2026):** votación sencilla ya; los partidos y la negociación, en sus fases |
| Cómo se dirige el juego al jugador | Impersonal / de tú / de usted | **Decidido por el jugador (22/12/2026):** impersonal, con un lenguaje correcto y claro (sección 7.2) |
| Banco central | Zona euro: influir en el BCE / solo decide el BCE / influir y salir del euro ya; independiente: presionar, nombrar y reformar / solo la ley / decide siempre el jugador; del Gobierno: tipos, objetivo y crear dinero / tipos y objetivo / solo tipos | **Decidido por el jugador (22/12/2026):** influir en el BCE; presionar, nombrar y reformar; tipos, objetivo de inflación y crear dinero |
| Moneda y divisas | Moneda propia: régimen, valor y reservas / régimen y devaluar / solo devaluar; euro: salida pactada o inmediata / solo pactada / dejarla para la Unión Europea; sin reservas: crisis con decisiones / devaluación automática; cantidades: dólares y cambio aparte / elegir en Ajustes / moneda de cada país | **Decidido por el jugador (22/12/2026):** régimen, valor y reservas; salida pactada o inmediata; crisis con decisiones; dólares y cambio aparte |
| Bancos, bolsa y crisis | Rescate: cinco salidas con plazo / rescatar o no / banco a banco; prevención: regular / regular y banca pública / solo tipos e impuestos; bolsa: medidas y venta de lo rescatado / invertir dinero público / solo un indicador; contagio: protegerse o ayudar / solo protegerse / solo observarlo | **Decidido por el jugador (22/12/2026):** cinco salidas con plazo, banco a banco; regular y tener banca pública; invertir dinero público; protegerse o ayudar |
| Bancos que ayudan | Crédito dirigido / ser socio de los bancos / centro financiero / dejarlo como está | **Decidido por el jugador (22/12/2026):** las tres mecánicas, en la v0.29.1 |
| Consejo de Ministros | Ministros: influyen y se les delega / influyen / influyen y traen propuestas; nombrar: cuatro candidatos y coste según el caso / lista con filtros / cambio rápido; Presidencia: remodelar, fusionar, campañas, prioridades | **Decidido por el jugador (22/12/2026):** influyen y traen propuestas; coste según el caso, con más candidatos (ocho); lo que se puede hacer depende del sistema y las leyes de cada país |

---

## 14. Mensaje inicial para Claude Code

Copiar y enviar en la pestaña **Code**, con el repositorio seleccionado y en **modo Plan**:

```
Eres el desarrollador de mi videojuego de estrategia geopolítica. Lee completo docs/GDD.md: es el documento de diseño y la referencia principal del proyecto. Sigue sus reglas de trabajo (sección 11) desde ahora.

Tarea de esta sesión: la Fase 0 (v0.1.0 · Cimientos del proyecto) de la sección 9, nada más. En concreto:
1. Crea el proyecto (Vite + TypeScript + Vitest) con la estructura de la sección 2. Si el GDD no está en docs/GDD.md, muévelo ahí.
2. Crea CLAUDE.md con las reglas de la sección 11.
3. Crea roadmap.json con TODAS las etapas, fases y tareas de la sección 9 y el formato de la sección 10 (incluidos ultimaSesion e ideasPendientes).
4. Configura GitHub Actions para compilar, pasar los tests y publicar en GitHub Pages.
5. Crea la web independiente /hoja-de-ruta/ (sección 10): desplegables por etapa y fase, estado de cada tarea, última sesión, ideas pendientes e historial; que se refresque sola y enlace al juego.
6. Crea la pantalla de inicio del juego con la versión, el enlace a la Hoja de ruta y el botón "Reportar fallo / sugerencia" con plantillas de issue (fallo, idea, datos).

Todo en español. Haz commit y push al terminar cada tarea y mantén roadmap.json al día. Antes de programar, preséntame el plan. Al terminar, abre el PR y dime exactamente qué tengo que hacer yo (por ejemplo, el ajuste de GitHub Pages) y qué debo comprobar en el móvil.
```

**Mensaje para las siguientes sesiones** (después de cerrar cada fase):

```
Lee CLAUDE.md, docs/GDD.md, roadmap.json (sobre todo ultimaSesion) y las issues abiertas. Continúa con la fase activa siguiendo las reglas. Antes de programar, preséntame el plan.
```
