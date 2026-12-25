# /scripts

Scripts de Node que descargan y procesan los datos reales del juego (GDD, sección 4).
Están escritos en TypeScript y Node 22 los ejecuta directamente.

Reglas:

- Cada script es **reproducible** e indica la **fuente** y el **año** de cada dato.
- Los datos que falten se rellenan con valores de respaldo marcados como estimados.
- La salida va a `/public/data/`. Nunca se editan a mano los archivos generados.

## Datos de países de 2010 (`scripts/datos/`)

```bash
npm run datos:descargar   # descarga todas las fuentes (necesita red) → fuentes/datos/
npm run datos:construir   # une, estima, valida y genera el resultado (sin red)
npm run datos             # las dos cosas seguidas
```

| Script                          | Qué hace                                                                                                                                                                                                        | Salida                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `01-paises.ts`                  | Tabla de países y territorios de 2010 (Banco Mundial, Wikidata, CLDR y tabla manual)                                                                                                                            | `fuentes/datos/paises.json`                                                       |
| `02-banco-mundial.ts`           | Indicadores WDI de 2008–2010                                                                                                                                                                                    | `fuentes/datos/banco-mundial.json`                                                |
| `03-fmi.ts`                     | Indicadores WEO de 2008–2010                                                                                                                                                                                    | `fuentes/datos/fmi.json`                                                          |
| `24-husos.ts`                   | Huso horario de cada país el 1 de enero de 2010 (base de datos IANA, dominio público; necesita `tar`)                                                                                                           | `public/data/husos-2010.json`                                                     |
| `23-fmi-fiscal.ts`              | Ingresos y gasto públicos de 2008–2010 (FMI, Monitor Fiscal)                                                                                                                                                    | `fuentes/datos/fmi-fiscal.json`                                                   |
| `28-eurostat-extraordinario.ts` | Gasto público extraordinario de 2010: rescates bancarios y otras operaciones de una sola vez (Eurostat)                                                                                                         | `fuentes/datos/eurostat-extraordinario.json`                                      |
| `29-rellenar-huecos.ts`         | Inventa la población de las ciudades y la superficie de las regiones que no tienen dato (sin red)                                                                                                               | `public/data/ciudades-2010.json` y `regiones-2010-economia.json`                  |
| `33-demografia.ts`              | Población por edades, nacimientos, muertes, migración y origen de los inmigrantes en 2010 (ONU; necesita `unzip`)                                                                                               | `fuentes/datos/onu-demografia.json`                                               |
| `34-vecinos.ts`                 | Países con los que comparte frontera cada uno, sacados del mapa del juego (en las islas, los más cercanos)                                                                                                      | `src/sim/config/vecinos.json`                                                     |
| `35-regiones-motor.ts`          | Habitantes, renta y población urbana de cada región al empezar; rehace los repartos poco fiables (Banco Mundial)                                                                                                | `src/sim/config/regiones-iniciales.json` y `public/data/regiones-2010-datos.json` |
| `36-sanidad.ts`                 | Médicos, enfermeros, camas y parte de la sanidad que pagan las familias en cada país (Banco Mundial)                                                                                                            | `src/sim/config/sanidad-inicial.json`                                             |
| `37-educacion.ts`               | Alumnos de cada nivel, abandono, alumnos por profesor, nota, estudios de los adultos e investigadores (Banco Mundial)                                                                                           | `src/sim/config/educacion-inicial.json`                                           |
| `38-transporte.ts`              | Red de cada región, regiones que limitan entre sí y lo que las une: autopistas, trenes, alta velocidad y pasos de frontera (Banco Mundial y `scripts/datos/manual/transporte.json`)                             | `src/sim/config/red-2010.json` y `public/data/nudos-2010.json`                    |
| `39-energia.ts`                 | Centrales eléctricas de cada región por tipo, con su potencia, lo que producen, el viento, el sol y los ríos, y los usos de la electricidad (Global Power Plant Database y `scripts/datos/manual/energia.json`) | `src/sim/config/energia-2010.json` y `public/data/centrales-2010.json`            |
| `40-red-electrica.ts`           | Líneas de alta tensión de cada región, cables submarinos e interconexiones entre países, con lo que cabe por ellas y lo que se compraban en 2010 (`scripts/datos/manual/red-electrica.json`)                    | `src/sim/config/red-electrica-2010.json`                                          |
| `04-owid.ts`                    | Energía y emisiones de Our World in Data                                                                                                                                                                        | `fuentes/datos/owid-*.json`                                                       |
| `05-recursos.ts`                | Reservas y producción de recursos naturales                                                                                                                                                                     | `fuentes/datos/recursos.json`                                                     |
| `06-territorios.ts`             | Población de los territorios sin datos oficiales (Wikidata)                                                                                                                                                     | `fuentes/datos/territorios.json`                                                  |
| `07-banderas.ts`                | Banderas de 2010 (flag-icons y Wikimedia Commons) con su licencia                                                                                                                                               | `public/av/banderas/`                                                             |
| `08-creditos.ts`                | Créditos de datos y banderas (sin red)                                                                                                                                                                          | `docs/creditos.md`                                                                |
| `09-fronteras.ts`               | Fronteras del 1 de enero de 2010 a partir de Natural Earth, con las correcciones de `manual/mapa-2010.json`                                                                                                     | `public/data/mapa-2010-*.json` (TopoJSON)                                         |
| `11-relieve.ts`                 | Relieve sombreado y fondo oceánico reproyectados a Miller, en teselas (necesita `unzip`)                                                                                                                        | `public/av/relieve/`                                                              |
| `12-agua.ts`                    | Ríos y lagos de Natural Earth con el zoom al que se muestran                                                                                                                                                    | `public/data/mapa-agua.json`                                                      |
| `10-construir.ts`               | Une las fuentes, aplica los valores de respaldo y valida                                                                                                                                                        | `public/data/paises-2010.json` y `docs/datos-cobertura.md`                        |

- `manual/mapa-2010.json` recoge las correcciones del mapa de 2010 (Crimea, Abjasia, Sudán unido…).
- `manual/paises-2010.json` es la tabla de países hecha a mano: territorios especiales, nombres y
  capitales de 2010, Sudán unido y niveles de renta sin dato.
- `lib/campos.ts` es el catálogo de campos: fuente, respaldo y límites de cada uno.
- Lo descargado se guarda ya reducido en `fuentes/datos/`, así que construir y pasar los tests no
  necesita red. Un test comprueba que `public/data/paises-2010.json` está al día con esas fuentes.
