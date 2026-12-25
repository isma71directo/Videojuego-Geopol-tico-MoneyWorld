# /public/data

Datos ya procesados que carga el juego (JSON). Los generan los scripts de `/scripts`;
no se editan a mano. Los primeros datos llegan en la Fase 1.

| Archivo | Contenido | Script |
| --- | --- | --- |
| `paises-2010.json` | Datos de 2010 de cada país y territorio (con el origen de cada valor), incluidas la superficie terrestre y la densidad de población | `scripts/datos/10-construir.ts` |
| `mapa-2010-mundo.json`, `mapa-2010-detalle.json` | Fronteras del 1 de enero de 2010 en dos niveles de detalle | `scripts/datos/09-fronteras.ts` |
| `mapa-agua.json` | Ríos y lagos del mapa | `scripts/datos/12-agua.ts` |
| `ciudades-2010.json` | Capitales de 2010, capitales de provincia de 2010 y ciudades de más de 100 000 habitantes, con su población (la de 2010 o la más cercana, con su año) | `scripts/datos/13-ciudades.ts` |
| `husos-2010.json` | Huso horario de cada país y territorio el 1 de enero de 2010 (zona IANA y minutos al este de UTC), para la hora de la capital del jugador | `scripts/datos/24-husos.ts` |
| `regiones-2010.json` | Regiones de cada país como eran en 2010 (TopoJSON, objeto «regiones») | `scripts/datos/14-regiones.ts` |
| `regiones-2010-datos.json` | Población y PIB de 2010 de cada región, con su origen (DOSE, Wikidata o estimado) | `scripts/datos/15-regiones-datos.ts` |
| `regiones-2010-economia.json` | De cada región: superficie, capital (solo si es segura), ciudades principales, peso de cada sector en 2010 (DOSE) y recursos (yacimientos del USGS y de Wikidata), con su origen | `scripts/datos/21-regiones-economia.ts` |
| `centrales-2010.json` | Las mayores centrales eléctricas de 2010: país, tipo, posición, potencia (MW) y nombre, para el mapa | `scripts/datos/39-energia.ts` |
| `buscador-2010.json` | Índice ligero de las regiones para el buscador: nombre, país, población, punto de la etiqueta y caja en grados | `scripts/datos/22-buscador.ts` |
