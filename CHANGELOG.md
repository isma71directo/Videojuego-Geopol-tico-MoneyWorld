# Registro de cambios

Aquí se anota lo nuevo de cada versión del juego. El formato sigue
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones,
[SemVer](https://semver.org/lang/es/): se sube de versión al cerrar cada fase de la hoja de ruta.

La versión tiene una sola fuente, `package.json`. `roadmap.json` (`versionActual` e `historial`)
y este archivo deben coincidir con ella; los tests lo comprueban.

## 0.65.0 - 2026-12-28

Fase 64: opinión pública.

### Añadido

- **Política › Sociedad › Opinión pública:** los temas que más preocupan, con la parte de la población que nombra cada uno y lo que ha cambiado. El botón «Ver cómo ha cambiado» pasa los meses uno a uno.
- **Cada tema, en la lista de la izquierda:** cómo va, de qué depende, qué grupos lo nombran más, la nota del ministro que lo lleva y dónde se decide.
- **Preocupa más** lo que va mal, lo que empeora, lo que sale en las noticias y aquello de lo que habla el Gobierno. Lo que más preocupa cuenta más: arreglarlo da más y descuidarlo quita más.
- **Popularidad del líder:** cada uno tiene su carisma. Si gusta más de lo normal frente a su Gobierno, tira de él; si gusta menos, le resta. También facilita o complica las reuniones y las campañas con los grupos sociales.
- **Nota de los ministros:** de 0 a 10, según cómo va lo que llevan. Cuentan más los que llevan lo que más preocupa.
- **Qué mueve la popularidad:** los grupos, los servicios, los ministros, el líder y cada decisión o noticia que aún se recuerda, con sus puntos.
- **Hablar de un tema:** un discurso para destacarlo, defender lo hecho o quitarle importancia. Va en la agenda, puede salir mal y antes se ve qué grupos ganan y cuáles pierden. Los líderes de otros países también lo hacen.

### Cambiado

- La ayuda de la popularidad de la barra explica de qué depende.

## 0.64.0 - 2026-12-28

Fase 63: grupos sociales.

### Añadido

- **Política › Sociedad:** los 17 grupos sociales del país (trabajadores, jubilados, jóvenes, agricultores…). En la lista se ve lo contento que está cada uno, de 0 a 100, y en su ficha, cuántos son, por qué está así, qué quiere y dónde se decide.
- **Lo que hacen:** si están muy descontentos, los trabajadores producen menos, los empresarios invierten menos, los jóvenes se van del país y suben las protestas. Si están muy contentos, pasa lo contrario, aunque se nota menos.
- **Popularidad:** una parte sale de lo que piensan los grupos. Cuenta cuántos son y su capacidad para movilizarse.
- **Cambian de tamaño:** con el paro, los estudios, la edad de jubilación, la inmigración o la desigualdad.
- **Quién gana y quién pierde:** en los impuestos, en el presupuesto y en las leyes de trabajo, pensiones, familias, migración, sanidad y educación se ve qué grupos ganan y cuáles pierden antes de decidir.
- **Qué hacer por un grupo:** reunirse con sus representantes (va en la agenda y puede salir mal), pactar una mejora con fecha, darle una ayuda en dinero o hacer una campaña. Los grupos de ideas contrarias se molestan, y un pacto sin cumplir hace más daño que no haberlo firmado.
- **Los demás países** también dan ayudas, hacen campañas y firman pactos con sus grupos más descontentos, y no siempre los cumplen.
- **Agenda y noticias:** las reuniones con los grupos y el fin de plazo de cada pacto.
- **17 iconos**, uno para cada grupo.

### Corregido

- La ayuda del presupuesto de cada ministerio todavía anunciaba las obras como algo futuro.

## 0.63.0 - 2026-12-28

Fase 62: beneficios y obligaciones de las organizaciones.

### Añadido

- **Mundo › Organizaciones › Obligaciones:** lo que da y lo que pide cada organización, con cifras, y si el país cumple.
- **Fondos de la Unión Europea:** cada miembro paga su parte y recibe dinero para el campo, las regiones, las obras y la formación. Se escoge el reparto y cuánto dinero propio se pone: sin poner bastante, una parte se pierde. Si se usa mal, la Unión lo reclama, y se puede devolver o recurrir.
- **Límite de gasto en la Unión:** quien gasta mucho más de lo que ingresa tiene un plazo para arreglarlo. Se puede pedir más tiempo; si no se cumple, hay multa y fondos retenidos.
- **Defensa común:** la OTAN y la OTSC piden gastar un mínimo en defensa. Cuanto más se cumple, menos se atreven otros países a presionar. Se puede prometer que se llegará al mínimo, y no cumplirlo tiene consecuencias.
- **Misión de Afganistán:** los soldados que cada país tenía allí en 2010 se pueden aumentar, reducir o retirar.
- **Préstamos del Banco Mundial:** los países con menos renta piden dinero barato para obras, escuelas, salud o el campo. Con mucha corrupción, una parte se pierde.
- **Mapa:** la capa «Alianzas» enseña los miembros de cada organización, los suspendidos, los que quieren entrar y los que se van, y también los aliados de cada país. Cuando un país entra o sale, se ve en el mapa.

### Cambiado

- Al entrar en una unión aduanera o salir de ella cambian de verdad los aranceles, los tratados y las ventas.
- Las alianzas que cuentan para la relación y la defensa entre dos países siguen a los miembros de cada momento.
- El FMI solo presta a los países que son miembros.

### Corregido

- Lo que se calculaba antes de firmar un tratado no tenía en cuenta las sanciones ni los acuerdos de las organizaciones.

## 0.62.0 - 2026-12-28

Fase 61: organizaciones internacionales.

### Añadido

- **Mundo › Organizaciones:** la ONU, la Unión Europea, la OTAN, la OTSC, la Unión Africana, la ASEAN, Mercosur, la OEA, la Liga Árabe, la OPEP, la OCS, el G8, el G20, los BRIC, el FMI, el Banco Mundial y la OMC, con sus miembros de 2010.
- **Votaciones:** cada propuesta tiene su fecha en la agenda. Antes se ve qué votaría cada país y por qué, y se le puede convencer con dinero, con acuerdos o por la buena relación.
- **Qué se propone:** sanciones, condenas, misiones de paz, ayuda, la producción de petróleo y acuerdos económicos, según la organización.
- **Consejo de Seguridad:** quince países, cinco con veto. Los otros diez cambian cada dos años y se puede presentar la candidatura del país.
- **Lo que se aprueba:** se puede cumplir o no. No cumplirlo baja la imagen y la relación con los demás.
- **Entrar y salir:** cada organización tiene sus requisitos y sus miembros votan. También se puede salir, y a quien reprime a su población, rompe relaciones sin motivo o se salta lo pactado en la OPEP lo pueden suspender o expulsar.
- **Cargos:** se vota quién dirige cada organización, con candidato propio y campaña.
- **Audiovisual:** un emblema propio para cada organización y una sala de votación donde se encienden los votos. Las votaciones pasadas se pueden volver a ver.

### Cambiado

- Las normas de la Organización Mundial del Comercio sobre los aranceles se aplican solo mientras el país es miembro.

## 0.61.1 - 2026-12-28

Desplegables en la lista de la izquierda, a petición del jugador.

### Añadido

- **Escoger en la lista:** al abrir una sección se despliegan debajo las organizaciones, los países, las regiones, los sectores, los recursos, los personajes o los socios comerciales. Las pestañas de la derecha son las de lo escogido, y la cabecera lo dice: «Organizaciones › Unión Europea».
- **Mundo › Organizaciones:** primero las del país, y recogidas las demás. Cada una tiene su resumen, sus miembros, sus votaciones y lo que está en vigor.
- **Diplomacia, Pactos y conflictos y Servicios secretos:** los países prioritarios, los más cercanos, los más alejados, los que tienen pactos o tensión y los que tienen agentes. Los demás se escogen en una lista.
- **Regiones, Sectores, Recursos, Reuniones y Comercio:** lo mismo, con la cifra más útil de cada uno.
- **«General»:** la primera línea reúne lo que es de todos a la vez.
- Un punto naranja señala la línea que espera una decisión: un voto, una respuesta o una operación descubierta.

### Cambiado

- El plan de cada región tiene su propia pestaña.
- Las visitas, los pactos en vigor, los países con agentes y las operaciones en marcha tienen su propia pestaña en «General».

## 0.61.0 - 2026-12-27

Fase 60: servicios secretos y juego sucio.

### Añadido

- **Ejército › Servicios secretos:** nueva entrada del menú con cuatro pestañas.
- **El servicio:** se escogen sus medios y cuántos agentes tiene, y se reparten. Con más dinero es mejor, poco a poco.
- **Agentes en otros países:** consiguen contactos, y con ellos se sabe lo que el otro país esconde. Ayuda a negociar contratos, pactos y tratados.
- **Informe secreto:** una carpeta de cada país, con tachado lo que todavía no se sabe.
- **Operaciones:** sobornar, desacreditar, pagar protestas, copiar tecnología, sabotear y atacar por internet. Dentro del país: vigilar o desacreditar a la oposición y callar a la prensa. Antes de empezar se ven el coste, la probabilidad y el riesgo.
- **Escándalos:** si se descubre una operación, hay un mes para negarlo, reconocerlo o cesar al jefe del servicio.
- **Contraespionaje:** otros países espían y atacan. A los agentes descubiertos se los expulsa, se los detiene o se los vigila.
- **Presos:** los agentes de los dos lados se pueden cambiar, soltar o traer pagando.
- **Audiovisual:** cinco escenas nocturnas en las noticias, la carpeta secreta, iconos y sonidos nuevos.

### Cambiado

- Las noticias que tienen su propia pantalla llevan un botón que va directo a ella.
- Un ataque con autor conocido es un motivo para presionar a ese país.

## 0.60.3 - 2026-12-27

Segunda ronda de mejora del comercio, última parte.

### Añadido

- **Economía › Política comercial, pestaña «Marcas»:** la fama de los productos del país frente a la de otros. Se invierte en unos pocos, se exige un sello de calidad y se decide qué hacer con un escándalo.
- **Economía › Comercio interior:** cuánto se compra en tiendas de barrio, en grandes superficies y por internet. Leyes de horarios, permisos y venta por internet que vota el Parlamento, con lo que cambiará en cinco años y qué opina cada grupo.
- **Ayudas a las tiendas de barrio** y **cadenas de otros países** que quieren abrir: permitirlo, poner condiciones o negarse.
- **Economía › Rutas y aduanas, pestaña «Aduanas»:** cuánto se controla y qué se busca más. Con más control entra menos contrabando, pero se espera más y se vende menos fuera.
- **Escáneres, paso rápido, alijos y sobornos** en las aduanas, con el riesgo de cada salida a la vista.
- Los plazos nuevos están en la agenda y en «Qué conviene mirar».

## 0.60.2 - 2026-12-27

Segunda ronda de mejora del comercio, segunda parte.

### Añadido

- **Economía › Comercio, pestaña «Encargos»:** otros países piden trenes, metros, aviones, barcos, presas, puertos o satélites, y las empresas del país compiten con las de otros. Se ve la probabilidad de cada uno y de dónde sale.
- **Lo que ofrece el Gobierno:** una rebaja, un crédito, enseñar cómo se hace o un viaje para presentar la oferta. Cada cosa sube la probabilidad y tiene su precio.
- **Las obras:** duran años, dan ventas y empleo, y a veces surgen problemas que decide el Gobierno. Acabarlas bien da fama; dejarlas a medias la quita.
- **Lo que saben hacer las empresas del país,** en trece tipos de encargo.
- Los encargos y los plazos están en la agenda y en «Qué conviene mirar».

### Cambiado

- «Rutas» pasa a un apartado propio de Economía, «Rutas y aduanas».

## 0.60.1 - 2026-12-27

Segunda ronda de mejora del comercio, primera parte.

### Añadido

- **Economía › Comercio, pestaña «Reservas»:** el Estado compra un producto cuando está barato, lo guarda pagando el almacén y lo vende cuando está caro, lo saca al país si falta o lo usa para cumplir un contrato.
- **Órdenes:** comprar si baja de un precio o vender si sube de otro. Se cumplen solas.
- **Cómo se paga un contrato:** al recibirlo, por adelantado, a crédito o con otro producto. Antes de firmar se ve lo que se cobra, cuándo, los intereses y la probabilidad de que el otro país no pague.
- **Consejos nuevos** en el resumen del comercio: un producto barato que conviene guardar, y lo guardado que ya vale más.
- **Ejército › Servicios secretos:** primera parte de la Fase 60, con los medios del servicio, los agentes en otros países y lo que se sabe de cada uno.

### Cambiado

- El arancel se puede ajustar con un decimal, y se lee igual en el control y en el botón.

### Corregido

- La popularidad de las visitas, las cumbres y los pactos se contaba dos veces.

## 0.60.0 - 2026-12-26

Fase 59: acciones diplomáticas.

### Añadido

- **Embajadas:** se abren, se amplían o se cierran una por una. Mejoran la relación y las ventas, y cuestan dinero todos los meses.
- **Visitas oficiales:** van en la agenda, con su día y su motivo (comercio, seguridad, cultura o acercarse a un país). Pueden salir bien, regular o mal, y también se reciben.
- **Cumbres:** se escogen el tema y los invitados, y cada país decide si va. Otros países también invitan.
- **Pactos entre países:** no agresión, defensa mutua, tecnología, energía y extradición. Cada uno da algo y obliga a algo; los importantes los vota el Parlamento.
- **Ayudar y perdonar deuda:** en dinero o en alimentos. Los países con menos dinero también pueden pedir ayuda.
- **Presionar:** llamar al embajador, expulsar diplomáticos o romper relaciones. El otro país puede hacer lo mismo o ceder.
- **Reconocer Estados en disputa y mediar** entre dos países enfrentados.
- **Mundo › Pactos y conflictos:** nueva entrada del menú con los pactos, la presión y los conflictos.
- **Audiovisual:** escenas del recibimiento en el aeropuerto, de la mesa de una cumbre y de la firma de un pacto, que se abren al pulsar la noticia; iconos y sonidos nuevos.

### Cambiado

- Dos países que no se reconocen no pueden tener embajadas, visitas ni pactos.
- Sin relaciones diplomáticas se vende menos y no se firma nada.

## 0.59.0 - 2026-12-26

Fase 58: relaciones internacionales.

### Añadido

- **Mundo › Diplomacia, pestaña «Relaciones»:** los países más cercanos y los más alejados, y de dónde sale cada punto de la relación con cualquiera. Se ve también con quién se lleva bien y mal cada uno.
- **Países prioritarios:** hasta tres. La relación mejora poco a poco, cuesta dinero todos los meses y molesta a sus rivales.
- **Lo que pasa en el mundo:** cuando ocurre algo grave en otro país, se puede apoyar o criticar a su Gobierno, viendo antes lo que cambia.
- **Pestaña «Imagen»:** cómo se ve al país en el mundo, de 0 a 100, por qué cambia y para qué sirve. Atrae o aleja empresas de fuera, ventas y turistas, y cambia la relación con todos.
- **Campañas de imagen** de un año, que convencen menos si lo que se hace las desmiente.
- **Capa del mapa «Relaciones»:** cómo se lleva cada país con el que se escoja.
- **Audiovisual:** una línea une a los dos países en el mapa cuando su relación cambia de golpe, con los puntos y su sonido; iconos nuevos y sintonía de las campañas.
- En la ficha de cada país, un botón lleva a su relación con el propio.

### Cambiado

- Lo que se le hace a un país lo notan también sus aliados y sus rivales.
- Si el Gobierno reprime una protesta, los países con más libertades lo critican.

### Corregido

- Las partidas guardadas antes de la 0.58.1 reciben al cargarse los precios del mercado mundial y las rutas por mar.

## 0.58.3 - 2026-12-26

Mejora del comercio, tercera y última parte.

### Añadido

- **Economía › Comercio, pestaña «Rutas»:** los ocho canales y estrechos por los que va el comercio, la parte del país que pasa por cada uno y si está abierto, es peligroso o está cortado.
- **Con un paso cortado** se escoge esperar o dar un rodeo, con lo que cuesta y lo que llega de cada forma, y se puede ayudar a abrirlo.
- **Barcos de guerra** para proteger las zonas peligrosas. Si nadie las protege, el peligro crece y sube el seguro.
- **Egipto y Panamá** deciden el peaje de su canal y si lo amplían.
- **En el mapa,** los barcos van por sus rutas, dan el rodeo o esperan delante del paso cortado, que se ve con cualquier capa.
- **Capa «Mercado de un producto»:** qué países venden o compran más de cada uno. Se abre también desde «Mercado mundial».

### Cambiado

- Lo de un contrato que se queda parado en un paso llega tarde, sin multa ni pérdida de confianza.
- Estados Unidos, Brasil, Australia, Italia y España venden más de lo que mejor hacen (cereales, soja, carne y vino), y quien hace mucho de un producto compra menos fuera.

## 0.58.2 - 2026-12-26

Mejora del comercio, segunda parte.

### Añadido

- **Condiciones de los contratos:** tipo de precio (fijo, el del mundo, o con mínimo y máximo), cantidad que crece cada año y exclusividad. Antes de proponer se ve lo que se ganaría con cada tipo de precio si el del mundo baja o sube un 20 %.
- **Renovar y cambiar contratos:** se proponen otras condiciones con el contrato en marcha. El otro país también ofrece renovar, o pide revisar el precio si pierde mucho.
- **Concursos:** se pide oferta a varios países a la vez, se comparan y se escoge una. También se puede competir en los concursos de otros países, con la probabilidad de ganar a la vista.
- **Economía › Política comercial, pestaña «Exportaciones»:** vender fuera un producto sin límite, a la mitad o nada, con lo que se gana y se pierde antes de decidir. Los demás países también limitan la comida básica tras una mala cosecha.
- Las fechas de los concursos en la agenda, y dos iconos nuevos.

### Cambiado

- Egipto, Argelia, Arabia Saudí y otros países compran fuera los cereales que gastan, y Rusia y Ucrania venden más.
- En «Mercado mundial» se puede limitar la exportación de un producto desde su ficha, y se ve qué países la limitan.

## 0.58.1 - 2026-12-26

Mejora del comercio, primera parte.

### Añadido

- **59 productos** en lugar de 28, en ocho grupos, y cada país vende los suyos: vino, café, chips, barcos, viajes de turistas…
- **Economía › Comercio, pestaña «Mercado mundial»:** el precio de cada producto y su historia, por qué cambia, quién lo vende, quién lo compra, el puesto del país y lo que produce, gasta y guarda. Desde ahí se prepara un contrato.
- **Precios que cambian con las cosechas:** una sequía, una plaga o unas inundaciones en un gran productor encarecen el producto en todo el mundo. Los demás productores salen ganando.
- **Pestaña «Resumen»:** lo que se vende y se compra, los productos y países que más pesan y hasta cuatro cosas que conviene mirar, cada una con su botón.
- Iconos de los productos nuevos.

### Cambiado

- El menú de Economía separa «Comercio» (Resumen, Mercado mundial, Contratos y Socios) de «Política comercial» (Abrir mercados, Aranceles y Tratados).
- En «Socios», lo que se vende y se compra a cada país se ve por productos.

## 0.58.0 - 2026-12-26

Fase 57: política comercial.

### Añadido

- **Economía › Comercio, pestaña «Contratos»:** se vende o se compra un producto, una cantidad, a un precio y durante unos años. El otro país acepta, rechaza o hace una contraoferta, y también propone los suyos. Solo se vende lo que hay almacenado, lo que se produce o lo que se prevé producir; si después falta, se compra fuera o se paga una multa y se pierde confianza.
- **Pestaña «Aranceles»:** por grupos de productos, para todos los países o contra uno, con cuotas y ayudas a la exportación. Antes de decidir se ve el efecto en los precios, la recaudación, los sectores y la economía. Los demás países pueden responder, y se puede denunciar ante la OMC.
- **Pestaña «Tratados»:** se negocia el libre comercio por capítulos (alimentos, industria, servicios, inversión y normas), por rondas, y lo vota el Parlamento. También se pueden romper los que hay.
- **Sanciones** de tres niveles, hasta el embargo. Cuestan a los dos países; el sancionado puede ceder o responder, también sin vender petróleo o gas.
- **Uniones aduaneras:** en la Unión Europea, los aranceles, los tratados y las sanciones se piden y se votan entre todos.
- **Pestaña «Socios»:** de qué país se depende para cada grupo de productos, el petróleo y el gas.
- **Agenda:** las rondas, las votaciones, los plazos y el fin de los contratos.
- **Audiovisual:** iconos de los productos, los tratados y las sanciones, el sello de la aduana y la firma de los tratados.

### Cambiado

- Hablar de comercio con el líder de otro país abre la negociación de un tratado. Antes daba una mejora fija de la producción; los acuerdos ya firmados en partidas guardadas se mantienen hasta que terminan.
- Los demás países también firman contratos, suben aranceles, negocian tratados y ponen sanciones.

## 0.57.0 - 2026-12-26

Fase 56: flujos de comercio entre países.

### Añadido

- **Economía › Comercio, pestaña «Socios»:** lo que se vende y se compra a cada país, de qué sectores, qué parte del total es y por qué cambia.
- **Los clientes cuentan:** si un país entra en crisis, compra menos a todos los que le venden, y se nota en la producción y en el empleo. Vender casi todo a un solo país es un riesgo, y los asesores avisan.
- **Pestaña «Abrir mercados»:** misiones comerciales a un país para un sector, con la probabilidad de que salgan bien, a medias o mal, y de qué depende. Cuestan dinero aunque salgan mal.
- **Seguro para los exportadores,** con tres niveles.
- **Los demás países** también envían misiones, ponen seguros y quitan clientes.
- **Mapa:** capa «Comercio», con líneas en movimiento hacia los mayores clientes y proveedores del país seleccionado.
- **Ficha de cada país:** lo que se comercia con él.
- **Un icono y un sonido nuevos.**

### Corregido

- Tres pruebas automáticas tardaban demasiado en el servidor de GitHub y daban error sin que fallara nada: ahora tardan menos.

## 0.56.0 - 2026-12-26

Fase 55: inversión extranjera y fusiones.

### Añadido

- **Pestaña «Inversión»** en Economía › Sectores y empresas: el atractivo del país (de 0 a 100), con nueve motivos que suman o restan, comparado con el de cualquier otro país.
- **Empresas de fuera que buscan dónde abrir:** se ve la probabilidad de cada país que comparan y se les puede ofrecer suelo preparado, una rebaja de impuestos o dinero. Solo se paga si vienen.
- **Campañas** de un año para traer empresas de un sector a una región.
- **Más motivos para irse:** energía cara, sueldos, desorden, falta de formación, malas comunicaciones o empresas quitadas a sus dueños sin pagar. La que amenaza con irse tiene nombre y destino.
- **Fusiones y compras desde fuera:** autorizarlas, poner condiciones o impedirlas.
- **Cerrar sectores** a las empresas de fuera.
- **Mapa:** el emblema de la empresa viaja de un país a otro cuando llega, se va o elige otro sitio, y un anillo la rodea si cambia de dueños.
- **Tres iconos y dos sonidos nuevos.**

## 0.55.0 - 2026-12-26

Fase 54: empresas.

### Añadido

- **Pestaña «Empresas»** en Economía › Sectores y empresas: las mayores empresas del país, con un nombre y un emblema inventados, lo que ganan, sus empleos, cómo están y la parte del Estado.
- **Por qué gana o pierde cada una:** el sector, lo que tiene el país, los costes, la orden del Gobierno, la gestión del Estado y sus propios aciertos y errores.
- **Comprar y vender** el 25, el 51 o el 100 %, o pasarla al Estado sin pagar, con más intereses de la deuda y menos confianza de las empresas.
- **Órdenes** a las empresas del Estado: ganar más, dar más empleo, bajar precios o invertir.
- **Empresas sin dinero:** dos meses para prestarle, comprar una parte, buscarle comprador o dejar que cierre.
- **Crear empresas públicas** en el sector y la región que se elijan.
- **El Parlamento** vota las operaciones grandes, con fecha.
- **Los demás países** también compran, venden, rescatan y dejan caer empresas.
- **Tres iconos y cuatro sonidos nuevos:** una empresa que abre, que cierra, que se queda sin dinero o que cambia de dueño.

## 0.54.0 - 2026-12-26

Fase 53: política industrial.

### Añadido

- **Planes industriales** en Economía › Sectores y empresas: modernizar un sector, crearlo casi desde cero o reconvertirlo, durante 4, 6 u 8 años y en la región que se elija.
- **Lo que se prevé antes de aprobarlo:** el coste, la probabilidad de que salga bien, a medias o mal, lo que produciría el sector, los empleos y lo que ayuda o perjudica.
- **Seguimiento:** al cabo de un año se sabe cómo va, y se puede reforzar una vez, seguir igual o cancelarlo.
- **Los planes grandes** se votan en el Parlamento, con fecha.
- **Cierre de fábricas:** si un sector se hunde sin ayuda ni plan, sube el paro donde más hay.
- **Pestaña «Relaciones»:** los 28 sectores en un diagrama animado, con lo que usa cada uno de los demás y dónde hay problemas.
- **Los demás países** también lanzan planes, y no siempre aciertan.
- **Dos iconos nuevos** y el sonido de una fábrica que abre.

## 0.53.0 - 2026-12-26

Fase 52: sectores productivos.

### Añadido

- **Los 28 sectores de cada país,** con lo que producen, sus empleos, el sueldo medio, la producción por trabajador, la inversión y su puesto en el mundo.
- **Pestaña «Sectores»** en Economía › Sectores y empresas: un mosaico con lo que produce cualquier país, y todo lo de cada sector.
- **Unos sectores necesitan a otros,** además de materias primas y energía. Si se encarece lo que gastan, pierden peso.
- **Qué necesita cada sector para crecer** y por qué ha cambiado desde 2010.
- **Ayudar a un sector o cobrarle un impuesto especial,** con el coste, los empleos y la producción antes de decidir.
- **Fábricas paradas** por un accidente o una catástrofe: si es un gran productor, falta en todo el mundo lo que hacía. Se puede pagar para que vuelva antes o comprar a cualquier precio.
- **Los demás países** también deciden sobre sus sectores.
- **Los seis sectores más grandes** en la ficha de cada país.

## 0.52.0 - 2026-12-26

Fase 51: precios mundiales de los recursos.

### Añadido

- **Un precio mundial para cada uno de los doce minerales,** que cambia con lo que sacan y gastan todos los países. Ganan los que venden y pierden los que compran, o al revés.
- **Pestaña «Empresas»** en Recursos naturales: de quién son las empresas de cada recurso y la parte que cobra el Estado, con lo que se ingresa y lo que se deja de sacar.
- **Pasar empresas al Estado,** pagando a plazos o sin pagar, y venderlas a empresas del país o de otros países.
- **Pestaña «Precios»:** los precios en movimiento, el gráfico desde 2010 y los países que más venden y compran.
- **Prohibir la venta a otros países** de un mineral y **guardar una reserva** para cuando falte o se encarezca.
- **Los demás países** también toman estas decisiones, y se nota en el precio.
- **Yacimientos nuevos** señalados en el mapa, y sonidos del mercado.

### Corregido

- El precio mundial del petróleo y del gas no se ponía al día en la pantalla.
- La ficha de un país enseñaba el PIB y el PIB por habitante de 2010 aunque pasaran los años.

## 0.51.0 - 2026-12-26

Fase 50: recursos naturales.

### Añadido

- **Los dieciocho recursos de cada país,** en una lista con lo que se produce, lo que vale, la parte del mundo y los años que durará.
- **Doce minerales en regiones concretas.** Las reservas se agotan: al final la mina produce menos cada año y la región pierde los empleos.
- **Ritmo de cada mineral:** parar, reducir, normal o forzar.
- **Minas nuevas** en las regiones con reservas, con su coste, su empleo y sus protestas, y cierre de las que hay.
- **Búsqueda de yacimientos:** se elige la región y cuánto gastar; puede salir bien, regular o nada.
- **Bosques, pesca, criaderos y tierra de cultivo,** con normas que se notan a los años.
- **Sección «Recursos naturales»** en Economía y en el Ministerio de Industria.
- **Capa «Recursos naturales»** en el mapa, con un selector y los yacimientos de cada región.

### Cambiado

- En una partida, las capas de petróleo, gas y carbón están dentro de «Recursos naturales».

### Corregido

- Con el juego en pausa, lo que se decidía en energía, internet, vivienda y agua no se veía en su pantalla hasta el mes siguiente.
- Las cantidades de dinero negativas de algunas previsiones se escribían sin abreviar.

## 0.50.0 - 2026-12-26

Fase 49: vivienda y agua.

### Añadido

- **El alquiler de cada región,** según los hogares que llegan, los ingresos y lo que se construye. Si pesa más, baja la popularidad, nacen menos hijos y más personas se quedan sin hogar.
- **Vivienda pública por regiones:** se construye, se repara y se vende.
- **Medidas sobre el alquiler:** límite al precio, ayudas, pisos turísticos y permisos para construir, con su previsión a 2, 5, 10 y 20 años.
- **Personas sin hogar:** sin programa propio, albergues o una vivienda para cada persona.
- **El agua de cada región:** lluvia, embalses, pozos y gasto. Hay años secos y años lluviosos.
- **Obras de agua:** embalses, desaladoras y depuradoras, y trasvases entre regiones vecinas.
- **Cortes de agua,** que empiezan por el campo, la industria, los hogares o todos por igual.
- **Regadío y pozos:** modernizarlo, cambiar la tierra que se riega y limitar los pozos.
- **Pestañas «Vivienda» y «Agua»** y capas **«Alquiler»** y **«Agua que se gasta»** en el mapa, con los embalses de las regiones secas y los trasvases.

### Cambiado

- Las sequías salen de la lluvia de cada región, y las presas producen menos electricidad cuando se vacían.

### Corregido

- Después de una huelga en los pozos, las centrales de gas de los países productores se quedaban paradas para siempre.

## 0.49.0 - 2026-12-26

Fase 48: telecomunicaciones.

### Añadido

- **Internet por regiones:** hogares con fibra y población con la red móvil más nueva. Las empresas llegan antes a las ciudades.
- **Despliegues del Estado:** fibra o antenas en una región, hasta el 80, el 95 o el 100 %.
- **Propiedad de la red:** varias empresas, una sola o una empresa pública, con ayudas o cobertura obligatoria.
- **Redes 4G, 5G y 6G:** se instalan cuando el Estado reparte las frecuencias. Hay tres maneras de hacerlo.
- **Control de internet:** libre, vigilado, censurado o cortado.
- **Ciberseguridad y rescates:** un ciberataque fuerte bloquea un servicio, y se paga o se recuperan los datos.
- **Centros de datos,** con las ayudas y lo que los atrae.
- **Pestaña «Internet»** y capa **«Conexión a internet»** en el mapa, con antenas en las regiones a las que llega la red.

### Cambiado

- La producción y la educación notan la conexión del país frente a otros de renta parecida.
- Los ciberataques aumentan cada año y dependen de la ciberseguridad.
- La electricidad que se gasta incluye los centros de datos.

## 0.48.0 - 2026-12-25

Fase 47: combustibles y pantalla de Energía.

### Añadido

- **Petróleo y gas:** cada país gasta, saca, compra y vende. El precio mundial sube si faltan vendedores.
- **Contratos con otros países:** se elige a quién se compra y qué parte. Si un vendedor corta, falta esa parte.
- **Gasoductos** con los países vecinos y **plantas para descargar gas** de los barcos.
- **Reserva de emergencia** en días de consumo, que cubre lo que falta o se vende para bajar el precio.
- **Sacar más o menos** petróleo y gas, y **buscar yacimientos nuevos.**
- **Residuos nucleares:** se acumulan y, si no caben, las centrales paran. Hay cuatro maneras de guardarlos.
- **Almacenes de residuos** por regiones, con sus maquetas de obra.
- **Capa «Energía que compra fuera»** en el mapa, con los recorridos en movimiento.

### Cambiado

- Las centrales de gas y de petróleo dependen de lo que llega de combustible y de su precio.
- Un accidente nuclear cierra parte de las centrales de una región y para las demás unos meses.
- Donde no hay nada construido, la ficha de obras ofrece solo «Construir».

## 0.47.0 - 2026-12-25

Fase 46: red eléctrica, precios y apagones.

### Añadido

- **Red eléctrica** entre regiones y con los países vecinos. Si una línea va llena, hay que producir en otro sitio más
  caro o se pierde lo que no cabe.
- **Líneas de alta tensión** que se construyen y se amplían entre dos regiones o con otro país.
- **Precio de la electricidad:** el mercado, una tarifa del Gobierno (el Estado paga lo que falta) o un precio máximo
  (las empresas construyen menos). Antes de aplicarlo se ve el coste y la previsión a 2, 5 y 10 años.
- **Cortes** si falta electricidad: por turnos, primero a la industria o primero a los hogares.
- **Riesgo de apagón,** con sus motivos a la vista.
- **Capa «Electricidad»** en el mapa del mundo, con las líneas en movimiento.
- **Apagones** que oscurecen el mapa, con su sonido.

### Cambiado

- Los apagones ya no son solo mala suerte: dependen de las líneas y del margen, y se extienden por las regiones unidas.
- Las compras y ventas de electricidad con otros países dependen de las líneas que cruzan la frontera.

## 0.46.0 - 2026-12-25

Fase 45: energía, centrales y demanda.

### Añadido

- **Centrales eléctricas** de cada región en 2010: carbón, gas, petróleo, nuclear, hidráulica, eólica, solar y biomasa.
- **Consumo** por usos, que crece con la producción, la población y la renta.
- **Normas para las empresas** en cada tipo de central: permitir o prohibir las nuevas, ayudas en tres niveles y cierre en
  5, 10 o 20 años. Antes de aplicarlas se ve lo que cuestan y la previsión a 5, 10 y 20 años.
- **Centrales del Estado,** por regiones, con el viento, el sol o los ríos de cada una. Su electricidad se vende.
- **Consecuencias:** si falta electricidad o se encarece, el país produce menos.
- **La solar y la eólica se abaratan** cuanta más hay en el mundo.
- **Pestaña «Energía»** en Política › Infraestructuras y en el Ministerio de Energía, con el mix eléctrico por años.

### Cambiado

- Los accidentes nucleares solo ocurren donde hay centrales nucleares.
- Los cálculos de las infraestructuras son un tercio más rápidos.

## 0.45.0 - 2026-12-25

Fase 44: transporte.

### Añadido

- **Redes de transporte** de cada región: carreteras, autopistas, trenes, alta velocidad, metro, puertos y aeropuertos.
  Se conservan, se reparan, se amplían y se cierran como los demás edificios.
- **Enlaces entre regiones vecinas,** con el uso previsto antes de empezar. El real se conoce al inaugurar.
- **Peajes:** una empresa construye y conserva a cambio de cobrar durante 25 años. Se puede rescatar; si pasa poca
  gente, puede quebrar.
- **Conexión de cada región,** de 0 a 100, con efecto en la producción, las ventas al exterior, la renta y la población.
- **Pestaña «Transporte»** en Política › Infraestructuras y capa «Red de transporte» en el mapa, con tráfico animado.
- Las líneas de alta velocidad que estaban en obras en 2010 continúan.

## 0.44.0 - 2026-12-25

Fase 43: construcción y gestión de obras.

### Añadido

- **Construir, ampliar y cerrar** hospitales, colegios, universidades, prisiones y comisarías en cada región, además de
  repararlos. La obra se pide y empieza ese mismo mes.
- **Cola de obras** de cada ministerio: cinco a la vez y el resto en espera. Se cambia el orden, se aceleran, se paran o se
  cancelan.
- **Retrasos, sobrecostes y corrupción,** según el ministro, el ritmo y la justicia. Un caso de corrupción para la obra
  hasta decidir si continúa la misma empresa o se contrata otra.
- **Política › Infraestructuras,** con las obras de todos los ministerios y la situación de los edificios en el mapa de las
  regiones.
- Maquetas de las obras que crecen por plantas, grúas en el mapa del mundo y la capa «Estado de las infraestructuras».

### Cambiado

- Las obras dan empleo mientras duran y suben la renta de su región.
- Las regiones con mejores servicios que en 2010 atraen a más gente.
- Los demás países construyen donde no caben, si sus cuentas lo permiten.

## 0.43.0 - 2026-12-25

Fase 42: infraestructuras.

### Añadido

- **Hospitales, colegios, universidades, prisiones y comisarías** en cada región de cada país, con lo que cabe en ellos, su
  ocupación y su estado de conservación.
- **Pestaña «Infraestructuras»** en los ministerios de Sanidad, Educación, Justicia e Interior.
- **Conservación:** de nada al doble de la de 2010 para cada tipo, con lo que se prevé a 5, 10 y 20 años.
- **Reparaciones por región,** con su coste, su duración, los empleos y la popularidad. Un botón repara las que están peor.
- **Envejecen:** por debajo de 45 se cierran plantas y aulas y, si se dejan caer, hay cierres de urgencia. El asesor de
  sociedad avisa antes.
- Las infraestructuras de cada región se ven también en Política › Regiones.
- Iconos de colegio, prisión, comisaría, grúa y edificio en mal estado.

### Cambiado

- Las camas de la sanidad son las de los hospitales de cada región. Cerrarlas alarga las listas de espera.
- El estado de los edificios y la ocupación por encima del 100 % cambian la calidad de cada ministerio.

## 0.42.0 - 2026-12-25

Fase 41: educación.

### Añadido

- **Política › Educación › Situación:** de cada 100 jóvenes, cuántos pasan por cada nivel; abandono, nota, alumnos por
  profesor e investigadores; las causas del abandono y lo que pasaría a 5, 10 y 20 años con más o menos dinero.
- **Ley de educación:** edad obligatoria y centros concertados. Se vota a los 60 días y puede traer una huelga de
  profesores.
- **Profesores y plazas,** sin votación: profesores, sueldos, plazas de formación profesional y de universidad.
- **Efectos con retraso:** los trabajadores se renuevan poco a poco, y la producción, el paro y los investigadores tardan
  décadas en notar del todo una reforma o un recorte.
- El asesor de sociedad avisa cuando crece el abandono.
- **Capa «Nivel de los alumnos» del mapa** e iconos de cada nivel educativo.

### Cambiado

- El gasto en educación ya no mejora el crecimiento de un año para otro: lo hace con los años, al llegar los jóvenes al
  trabajo.
- Las tasas universitarias y las acciones del Ministerio (becas, refuerzo, comedores, profesores y matrículas) cambian el
  abandono y los universitarios.

### Corregido

- Si una reforma dejaba sin pensión a todos los mayores, las cuentas del Estado se rompían.

## 0.41.0 - 2026-12-25

Fase 40: epidemias.

### Añadido

- **Epidemias que se extienden entre países:** cinco enfermedades distintas que pasan antes a los vecinos y a los países
  que más viajan y comercian. Llenan los hospitales, paran parte de la producción y se acaban con el tiempo, las medidas
  o las vacunas.
- **Política › Sanidad › Epidemias:** restricciones en cuatro niveles, fronteras, pruebas y rastreo, campaña, refuerzo de
  los hospitales y ayudas. Se aplican sin votación y se ve antes lo que cambiarían en un año.
- **Vacunas:** pagar la investigación, decidir a cuánta gente se vacuna, pagar más para recibirlas antes y elegir a quién
  primero.
- Al terminar, el país se compara con los demás, y queda en «Epidemias anteriores».
- Los demás países toman sus propias medidas, cada uno con su rigor.
- **Capa «Contagios» del mapa,** con la propagación animada, y cuatro sonidos nuevos.
- Una partida de prueba con una epidemia: `?prueba=epidemia` en la dirección.

### Cambiado

- Los hospitales llenos por una epidemia alargan las listas de espera.
- El suceso «Epidemia» se llama ahora «Brote infeccioso»: es una emergencia local.

## 0.40.0 - 2026-12-25

Fase 39: sanidad.

### Añadido

- **Política › Sanidad,** con tres pestañas. «Situación» enseña la espera para una operación, la esperanza de vida, la
  mortalidad infantil, el personal, las camas y lo que gastan las familias, con las causas de la espera y una previsión
  a 1, 5 y 10 años según el dinero.
- **Ley del modelo sanitario:** qué parte de la población tiene sanidad pública y cuánta atención dan los centros
  concertados. Hay tres sistemas de partida (público, mixto y privado).
- **Medidas para el personal,** sin votación: plazas para estudiar (tardan seis años), incentivo salarial y
  contratación en otros países.
- El asesor de sociedad avisa cuando la espera crece un tercio.
- Los demás países cambian su sanidad según sus cuentas.
- Una ilustración animada de la sala de espera y tres iconos nuevos.

### Cambiado

- La calidad de la sanidad depende también del personal, del modelo y del copago, no solo del dinero.
- El plan de choque contra las listas de espera las acorta mientras dura.

## 0.39.0 - 2026-12-25

Fase 38: pensiones y huelgas.

### Añadido

- **Reforma de las pensiones,** en «Economía › Trabajo › Pensiones», con cinco medidas: edad de jubilación, pensión al
  jubilarse, mayores con pensión, cuentas de los trabajadores (capitalización) y fondo de reserva. Cada país empieza con
  su sistema.
- **Proyección a veinte años** de pensionistas, gasto, cotizaciones y fondo, con la reforma y sin ella.
- **Satisfacción de los mayores:** depende de lo que se compra con la pensión, de la edad de jubilación, de cuántos la
  cobran y de la sanidad, y mueve la popularidad.
- **Huelgas convocadas con fecha,** generales o de un sector, en «Economía › Trabajo › Huelgas» y en la agenda. Antes de
  ese día se puede ceder, reunirse con los sindicatos, fijar los servicios mínimos, hacer una campaña de opinión o
  prohibirla.
- **Pacto de las pensiones** con los sindicatos o los empresarios, como el de la ley laboral.
- Una ilustración animada para cada huelga y dos sonidos nuevos.

### Cambiado

- En el país del jugador las huelgas ya no ocurren sin aviso: se convocan entre dos semanas y un mes antes.
- Una ley que molesta a los sindicatos provoca la huelga antes de la votación, y una huelga muy seguida le quita votos.
- Con las cuentas mal, los demás países congelan las pensiones un año, no muchos seguidos.

## 0.38.0 - 2026-12-25

Fase 37: mercado laboral.

### Añadido

- **Ley laboral** con nueve medidas: salario mínimo, jornada, indemnización por despido, contratos temporales, convenios,
  cuantía y duración de la prestación por desempleo, renta mínima y atención a la dependencia. Cada país empieza con la suya.
- **Pantalla «Economía › Trabajo»,** también desde el Ministerio de Trabajo: salarios, parados, fuerza de los sindicatos,
  efecto previsto en dos años y votación.
- **Pacto previo:** la ley preparada se lleva a una reunión con los sindicatos o los empresarios. Pactada, tiene más votos
  y más apoyo; con los sindicatos, además, no hay huelga. Si después se presenta otra peor para ellos, el pacto se rompe.
- **Huelga general** si se aprueba sin pactar una reforma que molesta a los sindicatos.
- **Los demás países** cambian su ley según su situación, y a veces se equivocan.
- Siete iconos nuevos y una escala con el salario mínimo, los salarios bajos y el medio.

## 0.37.0 - 2026-12-25

Fase 36: población por región.

### Añadido

- **Población, renta y paro por regiones** en 203 países. La gente se muda dentro del país a donde hay más renta y empleo,
  y las ciudades crecen.
- **Pantalla «Política › Regiones»:** mapa por población, renta o paro, la ficha de cada región y la tabla de todas.
- **Destino de la inversión:** llevarla a las grandes ciudades hace crecer más la economía, pero aumenta las diferencias;
  repartirla sube la cohesión y frena un poco el crecimiento.
- **Planes para una región:** dan empleo y frenan la salida de gente. Cuestan dinero, y las demás regiones los critican.
- **Cohesión territorial:** mueve la popularidad, la desigualdad y la opinión de los presidentes de las regiones.
- **Capa «Cambio de población»** en el mapa, por regiones. Las de riqueza, población y densidad usan los datos de ahora.
- Los movimientos entre regiones, animados en el mapa; «Ver diez años», que hace pasar los años; e iconos y sonidos nuevos.

### Corregido

- El reparto de la población en unas 570 regiones de países con datos poco fiables, como Nepal, Fiyi, Guinea o Kosovo.

## 0.36.0 - 2026-12-24

Fase 35: demografía.

### Añadido

- **Población por edades** en cada país: nacimientos, fallecimientos y envejecimiento, a su ritmo real. La edad de la
  población cambia los trabajadores, las pensiones, los alumnos y el gasto en sanidad.
- **Pantalla «Política › Población»:** la pirámide de edades de hoy y la prevista hasta 2050, que también se puede ver
  cambiar año a año.
- **Migración entre países** según la renta, el paro, la seguridad y las leyes. Quien cierra la frontera desvía llegadas a
  los demás.
- **Ley de migración:** entradas, visados de trabajo, asilo, integración, expulsiones y regularización.
- **Ley de familias:** ayuda por hijo, permiso de nacimiento, guarderías, planificación familiar y ayuda para volver.
- **Convivencia:** baja si llega mucha gente en poco tiempo o con mucho paro, y sube con la integración.
- **Refugiados:** ante una llegada grande se decide si acoger a todos, fijar un cupo, cerrar la frontera o pagar a otro
  país para que los acoja. El aviso no para la partida y hay doce días para responder.
- **Acuerdos migratorios** en las reuniones con otros líderes: vigilar sus fronteras o enviar trabajadores.
- Los que huyen, en el mapa; el puesto fronterizo, que cambia con lo que se decide; e iconos y sonidos nuevos.

### Corregido

- Un aviso que pide una respuesta se retira cuando ya se ha decidido o acaba el plazo.

## 0.35.1 - 2026-12-24

La agenda, como un calendario con todas las fechas importantes.

### Añadido

- **Calendario:** las reuniones se programan en cualquier día, hasta 120 días por delante. Se escoge un día y a quién
  convocar, o al revés. El día de la cita la partida se para y empieza la reunión.
- **Cambiar de día o cancelar** una cita, con un coste para la relación si es a última hora.
- **Votaciones con fecha:** una ley de impuestos se registra y se vota un mes después. Hasta entonces se ve cómo se votaría,
  se puede buscar apoyo o se puede retirar.
- **Firmas con fecha:** un acuerdo comercial se firma un mes después de acordarse. Si la relación empeora mucho antes, la
  otra parte no firma. También se puede anular.
- **Fechas importantes:** votaciones, firmas, decisiones del banco central, entrada en vigor de cambios, vencimientos de
  deuda, fin de medidas y plazos. Las tres próximas salen al pasar el ratón por la fecha.
- La ventana de la firma, con el documento y las dos firmas, y dos sonidos nuevos.

### Cambiado

- Ya no hay un cupo de diez días al mes para reuniones: cada una ocupa sus días en el calendario.
- Cada acuerdo comercial en vigor reduce lo que aporta el siguiente.

## 0.35.0 - 2026-12-24

Fase 34: reuniones con personajes.

### Añadido

- **Personajes:** sindicatos, empresarios, oposición, prensa, regiones, ministros y líderes de otros países. Cada uno
  tiene su carácter, lo que le importa y una opinión del Gobierno, que cuenta también sin reunirse.
- **Reuniones** en dos partes:
  - **Conversación:** hasta tres temas y cuatro formas de responder, con la probabilidad de que siente bien o mal.
  - **Mesa de negociación:** qué se pide y qué se da a cambio (dinero, una promesa o una amenaza). Antes de proponer se
    ven la probabilidad de que acepte, de dónde sale y lo que cambiaría. Puede aceptar, rechazar o poner condiciones.
- **Promesas y amenazas:** tienen plazo y se comprueban con las cifras del país. Cumplirlas o no cambia lo que vale la
  palabra del Gobierno en las siguientes reuniones.
- **Agenda:** diez días al mes. Un ministro ocupa dos; un personaje del país, tres; un líder de otro país, cinco. Como
  mucho, uno al mes pide una reunión, y solo si tiene un motivo.
- El botón «Reunirse» está también en los ministerios, en el Parlamento y en la ficha de los demás países.
- **La sala**, distinta para cada tipo de personaje, con gestos que cambian según cómo va, siete sonidos y cuatro iconos.

### Corregido

- Una ventana que crece al cambiar su contenido ya no se sale por debajo de la pantalla.
- «1 meses de gasto» en la tesorería.

## 0.34.1 - 2026-12-23

Revisión de fallos y de equilibrio tras la Fase 33.

### Cambiado

- **Lo que pesan los servicios:** si empeoran frente a 2010, quitan popularidad y crecimiento poco a poco. Mejorarlos da
  algo a cambio. Antes, un país que no tocaba su presupuesto acumulaba varios años de ingresos sin consecuencias.
- El resumen de cada ministerio muestra ese efecto, y el informe del mes lo separa de las demás causas.

## 0.34.0 - 2026-12-23

Fase 33: acciones de cada ministerio.

### Añadido

- **Pestaña «Acciones»** en los 19 ministerios y en la Presidencia: 124 decisiones que se ordenan en cualquier momento.
  El único límite es el dinero. Hay cuatro clases:
  - **Operaciones:** se pagan una vez y su resultado se conoce en días o semanas.
  - **Programas:** se pagan cada año y su resultado tarda meses. Se amplían, se reducen o se cancelan.
  - **Intervenciones** en un sector: alivian enseguida, pero cuestan más cuanto más duran, y retirarlas también se nota.
  - **Emergencias:** solo se pueden ordenar ante una catástrofe, una crisis u otro suceso grave.
- **Tamaño, duración y lugar:** al cambiarlos se ven en cifras el coste, la probabilidad de cada resultado y sus efectos.
  Muchas acciones se aplican en una ciudad o en una región, que se señala en un mapa pequeño del país.
- **La opinión del ministro**, con sus motivos. Siempre obedece.
- Las acciones aparecen en el **buscador** y, si sirven, al **responder a un suceso grave**.
- **La IA** también ordena acciones, con las mismas reglas: depende de su situación, de su dinero y de lo competente que sea.
- Un icono para cada acción y siete sonidos nuevos.

### Cambiado

- Repetir una acción o encadenar anuncios da cada vez menos popularidad.

### Corregido

- La población de las regiones de Portugal: Azores y Madeira tenían más habitantes que Lisboa.

## 0.33.0 - 2026-12-23

Fase 32: jugar con la deuda.

### Añadido

- **Préstamos para invertir** (Economía y Hacienda › Deuda y Tesoro): siete destinos con su coste, su plazo, lo que
  pueden dar y su riesgo. Las obras pueden salir bien, regular o mal; el gasto corriente solo da popularidad mientras
  dura y la quita al acabar.
- **A quién se debe**: bancos del país, fondos, otros países, familias y organismos, con un gráfico. Se decide a quién
  se ofrece la deuda nueva, se lanzan bonos para la población y se vende deuda a otro país.
- **Presiones de los países acreedores**: piden algo a cambio de no vender la deuda. Se puede negociar, aceptar,
  rechazar o no responder, con las cifras de cada opción.
- **Comprar deuda de otros países** con la tesorería: da intereses, y se puede perder con un impago o si cae su
  moneda. Con el 4 % de la deuda de un país se le puede pedir que abra su mercado, apoyo político o una compensación.
- Una escena de la sala de reuniones y cinco sonidos nuevos.

### Cambiado

- «Negociar con los acreedores» y «Pedir ayuda» están ahora en «A quién se debe».
- La IA también pide préstamos para obras, lanza bonos, compra deuda y presiona, con las mismas reglas.

## 0.32.0 - 2026-12-23

Fase 31: deuda con consecuencias.

### Añadido

- **Lo que pesa la deuda** (Economía y Hacienda › Deuda y Tesoro): cuánto se debe frente a lo que se ingresa en
  un año, en 2010, ahora y dentro de un año, con un gráfico mes a mes. Cuanto más se debe, más intereses, menos
  crecimiento y menos popularidad, poco a poco y también con moneda propia. Deber menos ayuda.
- **La quiebra por fases**: proveedores sin cobrar, sueldos y pensiones sin pagar, huelgas y disturbios, y caída
  del Gobierno. Se ve lo que se debe, cuánto falta cada mes y cuándo llegaría la fase siguiente.
- **Nueve medidas contra la quiebra**, con su ahorro, su coste en popularidad, su riesgo y lo que aguantaría el
  Gobierno con cada una. El Ministerio de Economía señala la que recomienda.
- **Fin de la partida** si cae el Gobierno, con un resumen de cómo se llegó hasta ahí. Se puede desactivar al
  crear la partida: entonces llega otro Gobierno.
- Dos avisos nuevos de los asesores: el crédito que se puede cerrar y lo que el Estado debe sin pagar.
- Ilustraciones de cada fase y tres sonidos.

### Cambiado

- En un impago, los recortes del país del jugador ya no son automáticos: los decide el jugador.
- Dejar de pagar la deuda y pedir el rescate del FMI bajan la popularidad.
- Tras un impago, el crédito vuelve poco a poco en cuatro años.
- El informe del mes dice cuánta popularidad quita la deuda.

## 0.31.1 - 2026-12-23

Ajuste de la Fase 30: los ministros y los asesores también proponen recortes.

### Añadido

- **Veinte recortes**, uno por ministerio (aplazar obras ambientales, cerrar embajadas, ajuste sanitario…). Bajan
  el gasto de su ministerio todos los años; a cambio, su servicio empeora y algunos cuestan popularidad.
- **Pedir un recorte** a un ministro, desde el Consejo de Ministros o desde su ministerio. Le quita lealtad.

### Cambiado

- Los ministros miran las cuentas del Estado: si falta dinero, los competentes proponen sobre todo ahorrar; los
  poco competentes siguen pidiendo gasto. Llegan las mismas propuestas que antes.
- Los asesores, ante un déficit, siempre dan primero una solución que lo mejora todos los años.
- Cada propuesta dice cómo están las cuentas, si el dinero es de una sola vez o de todos los años, y la
  competencia de quien la trae.

## 0.31.0 - 2026-12-23

Fase 30: asesores, notificaciones e informe del mes.

### Añadido

- **Asesores** (Gobierno › Consejo de Ministros › Asesores): un equipo contratado de economía, sociedad,
  política y mundo. Vigilan el país, avisan de los problemas y proponen soluciones que se aplican con un
  clic, con sus efectos a la vista. Se eligen entre varios candidatos: los que más aciertan cobran más, y
  los que menos, se equivocan o exageran.
- **Centro de notificaciones** (campana de la barra e Informes › Noticias): guarda los avisos y señala los
  que no se han leído. Para cada tipo de aviso se decide si detiene la partida, muestra una tarjeta, solo se
  guarda o no hace nada; hay tres modelos ya preparados.
- **Informe del mes** (botón de la barra e Informes › Informe del mes): el titular, la situación del país,
  nueve cifras con su cambio en el mes y hace un año, por qué ha cambiado la popularidad, lo ocurrido en el
  país y en el mundo, lo que proponen los asesores y lo que espera una respuesta. Se pueden releer los
  meses anteriores y pedir que se abra solo cada mes.
- **Ilustración y sonidos:** la capital y la sede del Gobierno, distintas en cada país y según su situación,
  y sonidos propios para los avisos de los asesores y el informe nuevo.

### Cambiado

- La barra superior cabe entera en pantallas de 1280 píxeles: la fecha es más corta y el menú, un icono.

## 0.30.1 - 2026-12-23

Ajuste de la Fase 29: menos propuestas de los ministros.

### Cambiado

- Los ministros proponen mucho menos: entre dos y ocho veces al año, y con dos propuestas pendientes como
  máximo. Solo siguen llegando una o dos al mes en la dificultad fácil o si el país va muy mal (recesión
  fuerte, mucho paro o precios, muy poca popularidad, un rescate o un impago).

## 0.30.0 - 2026-12-22

Fase 29: Consejo de Ministros.

### Añadido

- **Ministros** (Gobierno › Consejo de Ministros › Ministros): cada ministerio tiene uno, con nombre,
  retrato, perfil, ideología, competencia, lealtad e imagen. Con uno competente, el dinero de su
  ministerio rinde más y sus leyes salen mejor; con poca lealtad, filtra información o dimite.
- **Nombrar y cesar:** ocho candidatos por ministerio, que se renuevan cada trimestre. Se pueden preparar
  varios cambios y ver antes lo que pasaría con la popularidad, la lealtad de los demás, los votos y el
  rendimiento. Los recién llegados rinden menos durante seis meses. Con cuatro cambios o más es una
  remodelación del Gobierno.
- **Orden del día:** los ministros traen propuestas (62 medidas, 40 nuevas), con su coste, la popularidad
  que dan o quitan y la probabilidad de que salgan bien, a medias o mal. Se aprueban o se rechazan, se
  puede pedir una a un ministerio y hay desacuerdos entre ministros que resolver.
- **Cada sistema, sus reglas:** acuerdos del Consejo, decretos leyes que el Parlamento confirma después
  (en 30 días en España, en 60 en Italia), vía de urgencia (Reino Unido, Alemania), órdenes ejecutivas que los tribunales pueden
  suspender (Estados Unidos), decretos (China) y proyectos de ley. El Senado de Estados Unidos confirma a
  los ministros; en Suiza no se les puede cesar.
- **Presidencia › Acciones:** uno o dos ministerios prioritarios, campañas para explicar lo que hace un
  ministerio o una ley que se va a votar, y unir o separar ministerios.
- **Resumen de cada ministerio:** su ministro y sus propuestas.
- La IA nombra, cesa, propone y se equivoca con las mismas reglas.
- Retratos de los ministros y sonidos de propuesta, desacuerdo, nombramiento, campaña y escándalo.

### Corregido

- Los retratos genéricos de Asia oriental ya no salen con el pelo rubio o pelirrojo.

## 0.29.1 - 2026-12-22

Ajustes de la Fase 28: los bancos también sirven para ganar.

### Añadido

- **Acuerdos de crédito** (Economía › Bancos): los bancos prestan barato a un sector durante dos años. El
  sector produce y contrata más; el Estado paga parte de los intereses y lo avalado que no se devuelva.
  Con poco paro, los demás sectores pierden trabajadores.
- **Socio de los bancos:** el Estado puede comprar hasta el 49 % de un banco sólido, cobrar su parte de los
  beneficios y vender después. Con un 30 % o más, o si el banco es del Estado, decide si presta más o
  guarda capital. Si el banco se hunde, pierde lo que puso.
- **Centro financiero:** ofrecer ventajas a los bancos de otros países. Tardan años en llegar y traen
  empleo, pero cuestan impuestos y popularidad, encarecen la vivienda y se van en meses si se pierde la
  confianza. Los países compiten por atraerlos.
- La IA usa las tres con las mismas reglas.

## 0.29.0 - 2026-12-22

Fase 28: bancos, bolsa y crisis.

### Añadido

- **De tres a cinco bancos en cada país**, con nombre y emblema propios. Prestan a empresas y familias,
  sufren impagos y tienen dinero en otros países. El precio de la vivienda puede formar una burbuja.
- **Economía › Bancos**, con lo que cambiaría en dos años antes de decidir:
  - Capital mínimo de los bancos y límite de las hipotecas: con menos exigencia hay más crédito, pero las
    crisis son peores.
  - Banca pública, que presta cuando los demás no lo hacen, pero cuesta dinero.
  - Retirar dinero de un país, garantizar los ahorros y prestar a un país con sus bancos en crisis.
- **Crisis banco a banco**, con plazo y cinco salidas (aportar dinero, nacionalizar, vender, que paguen
  accionistas y grandes depositantes o dejar que caiga). Ninguna es gratis.
- **Contagio:** los bancos de otros países pierden lo que tenían allí. Se ve en el mapa, con líneas
  animadas y la cifra de cada país.
- **Economía › Bolsa:** el índice de cada país y las bolsas del mundo.
  - En un desplome se puede comprar acciones, prohibir las apuestas a la baja, suspender la sesión o no
    intervenir.
  - El Estado puede invertir en la bolsa de cualquier país y ganar o perder dinero, también por el cambio
    de moneda.
  - Los bancos nacionalizados se venden en bolsa, con ganancia o con pérdida.
- La IA usa las mismas reglas y herramientas.
- **Emblemas de los bancos**, gráficos de la bolsa, del crédito y de la vivienda, 4 sonidos y 1 icono nuevos.

### Cambiado

- Las partidas guardadas pasan al formato 17. Las anteriores se convierten solas al abrirlas.
- Empezar una partida es algo más rápido.

## 0.28.0 - 2026-12-22

Fase 27: moneda y divisas.

### Añadido

- **Una moneda para cada país**, con su tipo de cambio, su régimen (flotante o fija al dólar o al euro) y
  sus reservas. Que se abarate ayuda a exportar, pero sube los precios y encarece la deuda en divisas.
- **Economía › Moneda**, con lo que cambiaría en un año y lo que cuesta antes de decidir:
  - Devaluar o revaluar, cambiar de régimen, comprar o vender reservas y limitar la salida de dinero,
    hasta el corralito.
  - Mantener una moneda más cara de lo que indica el mercado gasta reservas y acaba en crisis.
- **Crisis de divisas:** un suceso con plazo y cinco salidas (subir los tipos, devaluar, limitar la salida
  de dinero, pedir ayuda al FMI o defender el cambio), cada una con su coste y su riesgo. Sin una
  decisión, la moneda se hunde.
- **Dejar el euro u otra moneda compartida:** pactada, con votación en el Parlamento y un año de
  preparación, o inmediata, con corralito y peor relación con los socios.
- La IA usa las mismas reglas: unos gobiernos devalúan a tiempo y otros se quedan sin reservas.
- **Monedas dibujadas** con su símbolo, gráficos del valor de la moneda y de las reservas, 3 sonidos y un
  icono nuevos.
- La ficha de cada país muestra su moneda y su tipo de cambio.

### Cambiado

- Las partidas guardadas pasan al formato 16. Las anteriores se convierten solas al abrirlas.

## 0.27.0 - 2026-12-22

Fase 26: el banco central y la pantalla de Economía.

### Añadido

- **Bancos centrales** en todos los países con datos económicos, y uno por cada unión monetaria (el
  BCE, para los 16 miembros del euro). Se reúnen el día 1 de cada mes y deciden los tipos de interés.
  Subirlos frena los precios, la inversión y el empleo, y encarece la deuda nueva; bajarlos hace lo
  contrario. El efecto tarda meses. Los gobiernos de la IA deciden con las mismas reglas y se equivocan.
- **Economía › Banco central**, con decisiones según el país:
  - En la zona euro, pedir al BCE que suba, mantenga o baje los tipos y buscar el apoyo de otros
    miembros. Cada país vota según su economía. Pedir sin éxito resta popularidad.
  - Con un banco independiente, presionarlo, nombrar al gobernador cuando acaba su mandato o
    sustituirlo antes, y cambiar su ley en el Parlamento.
  - Con un banco que depende del Gobierno, fijar los tipos y el objetivo de inflación, y crear dinero.
- **Economía › Indicadores:** seis gráficos con un valor por mes (PIB, paro, inflación, tipos, deuda y
  saldo), a 1 año, 5 años o desde 2010, que se amplían y se comparan con los de otro país.
- **Capa de tipos de interés** en el mapa.
- **Medidor de los tipos** con aguja y tipo recomendado, tarjeta y sonidos propios cuando suben o bajan,
  y sonido al crear dinero.

### Cambiado

- Las capas de crecimiento, paro, inflación y deuda enseñan los datos de la partida y no los de 2010.
- Al empezar un mes, los gráficos dibujan solo el último tramo.
- Las partidas guardadas pasan al formato 15. Las anteriores se convierten solas al abrirlas.

## 0.26.1 - 2026-12-22

Versión de corrección de la Fase 25: el ritmo del tiempo y el lenguaje.

### Cambiado

- **Tres velocidades con flechas** en lugar de las seis de ×1 a ×64. Un día dura unos 5, 1,4 o 0,5
  segundos, y un año, unos 29, 9 o 3 minutos. Teclas 1, 2 y 3; el espacio pausa y continúa.
- **Lenguaje más correcto y menos coloquial** en todo el juego, con trato impersonal (ni «tú» ni
  «usted»): menús, Gobierno, ministerios, impuestos, Parlamento, deuda, sucesos, noticias, respuestas,
  alertas y ayudas. La galería y la Hoja de ruta, también. La guía está en el GDD, sección 7.2.
- A la velocidad más rápida no se dibuja la noche en el mapa: pasaría demasiado deprisa.

### Corregido

- A 1280 × 720, la última columna de la previsión del presupuesto se cortaba.
- A 1280 × 720, la calidad del servicio de Telecomunicaciones y Digital no se veía en la lista.

### Planificado

- Las votaciones del Parlamento llevarán su tiempo (registro, debate y fecha de votación) en la Fase 64.

## 0.26.0 - 2026-12-22

Fase 25: lo que hacen los impuestos y el simulador.

### Añadido

- **Simulador** en Gobierno › Impuestos: se prueban cambios sin aprobarlos y se comparan con no tocar
  nada, a 6 meses, un año o dos (recaudación, saldo, deuda, economía, paro, precios, desigualdad,
  empresas y protestas, con su gráfico). Lo mismo que se prueba se lleva al Parlamento o se descarta.
- Botón **«Simular»** en la ventana de impuestos y en la pestaña de cada ministerio.
- **Lo que previste y lo que ha pasado:** al aprobar unos impuestos, el simulador compara cada mes la
  previsión con la realidad.
- **Precios:** el IVA, los especiales y las tasas acaban en los precios. Subirlos los empuja; bajarlos
  los baja, pero menos.
- **Desigualdad:** cada país tiene su índice de Gini. Sube si pagan más los que menos tienen, con más
  paro o con menos ayudas; con más desigualdad hay más protestas.
- **Empresas que se van** con su capital y sus empleos si pagan mucho más que antes, y que llegan, más
  despacio, si pagan menos.
- Suceso con decisión: **una gran empresa amenaza con irse**. La IA decide igual.
- **La curva de cada impuesto:** lo que recaudaría con cada tipo y dónde está su máximo.
- 3 sonidos y 2 iconos nuevos.

### Corregido

- Los filtros de la ventana de impuestos quedaban medio tapados por las pestañas al bajar.
- La galería se salía de la pantalla en el móvil.

### Cambiado

- Las partidas guardadas pasan al formato 14.

## 0.25.0 - 2026-12-22

Fase 24: impuestos de cada ministerio y Parlamento (decisión del jugador: muchísimos más impuestos, que
se vean desde cada ministerio y desde el Parlamento).

### Añadido

- **De 17 a 79 impuestos**, tasas, recargos y copagos, cada uno con su ministerio, quién lo paga y lo
  que recauda: turismo, plásticos, peajes, tasas universitarias, copago sanitario, multas…
- Pestaña **«Impuestos y tasas» en cada ministerio**, con lo que recauda y qué parte de su gasto cubre;
  y buscador y filtros en Gobierno › Impuestos.
- **Votación en el Parlamento:** antes de votar se ve cuántos están a favor, en contra y dudando, la
  probabilidad de que salga y la popularidad que se juega. Si se pierde, no cambia nada y baja la
  popularidad.
- **Decretos** en los regímenes de partido único, monarquías absolutas, juntas y teocracias: siempre
  salen, pero molestan casi el doble.
- **Política › Parlamento:** el hemiciclo, por qué votan así, las últimas votaciones y todos los
  impuestos.
- **La IA vota sus subidas**, a veces las pierde, y crea impuestos nuevos.
- Recuento escaño a escaño, 4 sonidos y 24 iconos nuevos.

### Corregido

- Nueve capitales de provincia (Juneau, Conwy, Vigan…) salían en el mapa con un código en lugar de su
  nombre.

### Cambiado

- Las partidas guardadas pasan al formato 13.

## 0.24.0 - 2026-12-22

Fase 23: catástrofes, crisis y decisiones (decisión del jugador: que a un país le vaya mal por lo que
decide y lo que le pasa, no porque el juego lo diga).

### Añadido

- **36 sucesos** en todos los países, también en el del jugador: catástrofes, accidentes, crisis,
  protestas y buenas noticias. Dependen de la geografía, del servicio que los previene y del
  malestar, y hacen más daño con malos servicios.
- **Responder:** gastar más en una catástrofe, viendo antes lo que se consigue, y pedir ayuda a
  otros países; negociar, ceder, no hacer nada o mandar a la policía ante una protesta; investigar o
  tapar la corrupción.
- **Ayudar a otros países** con dinero, policías y bomberos, que mientras tanto faltan en casa.
- **Decisiones de la IA:** 22 leyes que a los meses salen bien, a medias o mal; presupuestos
  prudentes, laxos o electoralistas; y las mismas respuestas que el jugador.
- **Noticias:** franja abajo, Informes › Noticias con filtros, chinchetas en el mapa, historial en la
  ficha de cada país, 15 iconos y 7 sonidos nuevos.
- Con `?prueba` en la dirección, en enero de 2010 pasan un terremoto, una protesta y una catástrofe
  en otro país.

### Cambiado

- Desaparece la «gestión» fija de cada gobierno: ahora cuentan sus decisiones.
- El crecimiento del primer año es el que se lleva desde enero, sin estirarlo a un año.
- Las partidas guardadas pasan al formato 12.

## 0.23.0 - 2026-12-22

Fase 22: despacho central (decisión del jugador: una interfaz más de simulador de PC).

### Añadido

- **Despacho central:** todo el gobierno en una sola ventana grande. A la izquierda, los 8 apartados
  siempre a la vista y la lista de ministerios; en el centro, lo elegido con sus pestañas; a la
  derecha, el cuadro de mando del país, lo que está en camino y los accesos directos.
- **Cifras del país en la barra superior:** crecimiento, paro, precios, saldo, deuda, tesorería y
  popularidad, con cómo va cada una.
- **Calidad de los servicios** de cada ministerio, de 0 a 100. Depende de lo que se gasta y de con
  cuánta gente; recortar se nota antes que gastar más.
- **Resumen de cada ministerio** y **Consejo de Ministros** con todos.

### Cambiado

- La barra de apartados de abajo pasa a un carril a la izquierda, y las ventanas de cada sección, al
  despacho. Las teclas son las mismas.
- El mapa deja el país a la vista fuera de lo que tapa el despacho.
- Las partidas guardadas pasan al formato 11.

## 0.22.0 - 2026-12-22

Fase 21: impuestos (decisiones del jugador: ventana propia; IRPF por tramos editables; cada cambio
vale según su impuesto; crear y quitar impuestos con un plazo).

### Añadido

- **Ventana Gobierno › Impuestos**, con 17 impuestos: lo que recauda cada uno, en dinero y en % del
  total, y sus tipos. Al moverlos se ve al momento cuánto dinero entraría y desde qué día.
- **IRPF por tramos:** el tipo de cada uno, desde qué sueldo se aplica, añadir y quitar tramos, y un
  ajuste para subirlos o bajarlos todos a la vez.
- **Cuándo vale cada cambio:** el IVA, los especiales y las tasas, el mes siguiente; la renta,
  sociedades y las cotizaciones, el 1 de enero.
- **Crear impuestos** que el país no tiene, que tardan 6 meses en ponerse en marcha y al principio
  recaudan menos, y quitar los que sí.
- **Subir un impuesto recauda más hasta un punto y luego menos.** La ventana avisa al acercarse.
- **Economía sumergida**, que crece con la presión de los impuestos.
- **La IA** sube sus impuestos con un déficit alto o los baja, según cómo gobierne.
- Un icono para cada impuesto y sonidos al subirlos, bajarlos y aprobarlos.

### Cambiado

- Cada país empieza con sus impuestos de 2010 y recauda lo mismo que aquel año.
- El ajuste de un rescate del FMI sube los impuestos de verdad.
- Las partidas guardadas pasan al formato 10. Las de la v0.21 reciben sus impuestos al cargar.

## 0.21.2 - 2026-12-22

Dos decisiones del jugador: es un videojuego, así que no hace falta decir qué datos son reales; y
la IA no tiene por qué mejorar siempre.

### Añadido

- **Cada gobierno de la IA gestiona bien, regular o mal.** Depende de las instituciones del país y
  del azar de la partida, y cambia cada pocos años.
  - Los buenos corrigen su déficit y avanzan; los regulares lo dejan pasar; los malos derrochan y su
    economía se desgasta.
  - Los tutelados por el FMI o por el fondo de rescate del euro mejoran algo mientras dura la ayuda.
  - En diez años, uno de cada cinco países empobrece, y cada partida es distinta.
- **«Gestión del gobierno»** en la ficha de cada país (pestaña Economía).
- Enlace a los créditos en el menú.

### Cambiado

- **El juego ya no dice qué datos son reales, cuáles se inventan ni de dónde salen:** sin asteriscos,
  pestañas «Fuentes», rayado del mapa ni notas.
- Todas las ciudades tienen población y todas las regiones, superficie.

## 0.21.1 - 2026-12-21

Ajustes de la Fase 20: los déficits de los países que lleva la IA.

### Corregido

- **Los gobiernos de la IA ya no dejan que un déficit muy alto crezca año tras año.** Desde el 7 %
  del PIB recortan hasta que el gasto baje un 5 % descontados los precios, y congelan las pensiones.
  Donde la inflación ya pasa del 5 %, basta con congelar el gasto. Del 5 % al 7 % siguen congelando,
  como antes.
  - España, Irlanda, Portugal y EE. UU. bajan su déficit en lugar de acercarse a otra crisis.
  - No es gratis: recortar frena el crecimiento y sube el paro.
- **El rescate de los bancos irlandeses de 2010 (21,4 % del PIB) ya no se repite cada año.** Irlanda
  empieza con el déficit de un año normal, un 10,8 % del PIB; la deuda de 2010 ya incluye el rescate.

### Añadido

- Dato de 2010: gasto público extraordinario (Eurostat, 24 países), con su script.

### Notas

- En las partidas guardadas, los recortes de la IA valen desde el siguiente enero. Irlanda conserva
  el presupuesto con el que empezó: para verla corregida hay que empezar una partida nueva.

## 0.21.0 - 2026-11-18

Fase 20: deuda y Tesoro jugables (decisiones del jugador: en el Ministerio de Economía y Hacienda;
Tesoro automático que se puede apagar; negociación por rondas de oferta y contraoferta; ayuda del
FMI, del fondo de la zona euro y de países con superávit).

### Añadido

- **La deuda por emisiones:**
  - letras a 1 año y bonos a 5 y a 10 años, cada plazo con su tipo (las letras, más baratas, hay
    que renovarlas antes);
  - calendario de vencimientos de 10 años, mes a mes (la deuda de 2010 vence con una vida media de
    unos 5 años, estimada);
  - cada mes el saldo pasa por la tesorería y se paga lo que vence.
- **El Tesoro automático** emite lo que falta para un mes de gasto, con el reparto de plazos que se
  elija, y paga antes si sobra. Se puede apagar: si la tesorería se acaba, el país deja de pagar.
- **Emitir y recomprar a mano.** La recompra, al precio de la deuda en el mercado (por encima de su
  valor si el mercado pide menos de lo que paga).
- **Pestaña «Deuda y Tesoro» en la ventana del Ministerio de Economía y Hacienda:**
  - la deuda, su tipo medio, la vida media, la tesorería, el rating y la prima;
  - lo que pide hoy el mercado por cada plazo;
  - el calendario de vencimientos, que crece barra a barra;
  - el Tesoro automático y su reparto, emitir y recomprar, y los cambios pendientes.
- **Negociar con los acreedores por rondas:** más plazo, menos interés o una quita. Aceptan,
  contraofertan o rechazan según el riesgo de impago que ven; tres rondas en el mes. Un acuerdo
  sube la prima de después; romper, también. No se repite en 12 meses.
- **Pedir ayuda antes de la crisis:**
  - la línea preventiva del FMI;
  - el fondo de rescate del euro, para sus miembros desde mayo de 2010;
  - préstamos de los países con más superávit.

  Cada una llega en tramos, baja la prima mientras llega y, si pide bajar el déficit y no se cumple,
  se retira.

- **La IA** pide ayuda, recorta hasta cumplir su objetivo de déficit y negocia más plazo cuando la
  prima se acerca al cierre.
- **Alertas** «Sin dinero en la tesorería» (grave), «Queda poca tesorería» y «Retiran la ayuda»,
  con icono y sonido.
- **Sonidos** de la subasta del Tesoro y de la negociación (acuerdo, contraoferta, rechazo y
  ruptura).

### Cambiado

- Las partidas guardadas pasan al formato 9. Las de la v0.20 se completan al cargar: la deuda vence
  como la de 2010 y el Tesoro empieza automático.
- Gobierno › Presupuesto ya no anuncia una pestaña de deuda: está en Economía y Hacienda.

## 0.20.1 - 2026-11-18

Ajustes de la Fase 19 (decisiones del jugador tras ver la v0.20.0): el presupuesto de cada
ministerio, en su ministerio, como en Power & Revolution.

### Añadido

- **Pestaña «Presupuesto» en la ventana de cada ministerio** (y en Presidencia):
  - su gasto, sus empleados públicos (estimados) y su sueldo medio;
  - puestos nuevos o despidos, en número, con su coste, la indemnización y el día en que valen;
  - la subida de los sueldos;
  - inversión, compras y mantenimiento, y programas y ayudas, en % y en dinero;
  - en Trabajo y Seguridad Social, la subida de las pensiones y la prestación por parado.
- **Cada cambio vale cuando le toca:**
  - las subidas para el año que viene, el 1 de enero;
  - las extraordinarias, el mes siguiente;
  - los puestos nuevos, cuando acaba la oposición (de 3 a 9 meses según el país, estimado);
  - los despidos, el mes siguiente, con indemnización.
- **Los puestos públicos nuevos sacan gente del paro** (la mitad los ocupan parados); los despidos
  la devuelven.
- **Cambios pendientes**, cada uno con su fecha, en la vista general y en cada ministerio.

### Cambiado

- **Gobierno › Presupuesto es la vista general**, con dos pestañas:
  - «General»: el resumen, la previsión a 12 meses, un único ajuste general de todo el gasto
    (para el año que viene o extraordinario) y la lista de ministerios, que abre la ventana de cada
    uno;
  - «Cuentas y gráficos».
- Ya no hay un deslizador por ministerio en la ventana general.

## 0.20.0 - 2026-11-18

Fase 19: presupuesto jugable. Primera fase con el nuevo orden de la hoja de ruta (decisión del
jugador: desde la Fase 19, cada fase trae decisiones del jugador).

### Añadido

- **Pantalla «Presupuesto» editable** (Gobierno › Presupuesto, pestaña «Nuevo presupuesto»):
  - un deslizador por ministerio y, desplegado, uno por cada partida (personal, inversión,
    mantenimiento y programas), del 0 % al 200 % de lo que gasta ahora, con su dinero;
  - la subida de las pensiones de cada enero o «con el IPC, como dice la ley», y la prestación de
    cada parado;
  - atajos: subir todo con el IPC, dejarlo como está y recortar un 5 %;
  - un resumen que cambia al momento (gasto, ingresos y déficit);
  - **previsión a 12 meses**: hace un año, ahora, sin cambios y con este presupuesto (ingresos,
    gastos, saldo, deuda y prima). Usa las reglas de la partida: si no cambia nada más, coincide con
    lo que pasa;
  - «Aprobar el presupuesto»: vale desde el día 1 del mes siguiente, con un sello y su sonido.
- **El presupuesto es anual** (decisión del jugador): si llega enero sin presupuesto nuevo, se
  prorroga el anterior.
- **Los gobiernos de la IA aprueban su presupuesto cada enero**, según su situación:
  - con la prima cerca del cierre de los mercados, recortan;
  - con un déficit alto, congelan; con uno moderado, suben con la inflación;
  - con margen, suben con la economía; con superávit, algo más.
- **Población activa** (estimada) y prestación por parado en dinero.
- Sonidos de los deslizadores (suben o bajan) y del presupuesto aprobado. El editor también está
  en la galería (Economía de un país).

### Cambiado

- **El presupuesto se ve en dinero**, no en % del PIB (decisión del jugador):
  - ingresos, gastos, deuda e intereses en dólares; el déficit y los intereses, también como parte
    de los ingresos;
  - los ingresos, en % de lo recaudado; los gastos, en % de lo gastado;
  - los gráficos, en miles de millones de dólares;
  - el % del PIB, solo en las ayudas.
- **El gasto de los ministerios queda fijo en dinero hasta que se decide otro** (decisión del
  jugador): ya no crece solo con la economía, y con la inflación compra menos. Las pensiones crecen
  con el envejecimiento y suben cada enero lo decidido (por defecto, el IPC; no bajan por ley).
- **Lo que se decide en el presupuesto llega a la economía**: consumo público, inversión y consumo
  de los hogares. Los recortes de una crisis de deuda llegan por el mismo camino.
- **Nuevo orden de la hoja de ruta:**
  - Fase 20: deuda y Tesoro jugables;
  - Fases 21 y 22: impuestos;
  - Fase 23: banco central y pantalla de Economía;
  - Fase 24: moneda;
  - Fase 25: bancos.
- Formato de partida 8: las partidas guardadas reciben el presupuesto en dinero al cargarlas, sin
  saltos.

## 0.19.0 - 2026-11-17

Fase 18: deuda, prima de riesgo y rating.

### Añadido

- **Tipos reales de 2010** (OCDE: bono a 10 años de 40 países; script
  `scripts/datos/27-riesgo-pais.ts`, con la estabilidad política del Banco Mundial) y una
  **fórmula pública de la prima de riesgo y el rating** calibrada con ellos (decisión del
  jugador). Tiene en cuenta la deuda, el déficit, el déficit exterior, la renta, la inflación, el
  crecimiento, la estabilidad y si el país tiene moneda propia. Error medio: 0,8 puntos. Los
  demás países, estimados y marcados.
- **Mercado de la deuda cada mes:**
  - la prima va hacia la que pide la fórmula;
  - la deuda que vence y la nueva se pagan al tipo de ahora, así que el tipo medio sube poco a
    poco (vida media de 6,5 años; decisión del jugador);
  - rating de AAA a D, revisado cada trimestre;
  - una prima alta encarece el crédito: se invierte menos y cae la confianza;
  - contagio a los países que se parecen (misma moneda o región y deuda alta).
- **Crisis de deuda** (decisión del jugador: elegir entre el FMI y el impago):
  - con la prima por encima de 15 puntos, los mercados se cierran;
  - el jugador elige en una ventana (la partida se para) y la IA según su situación;
  - **rescate del FMI:** deuda al 3,5 % durante 3 años a cambio de un ajuste proporcional al
    déficit (recortes y subidas de impuestos). Hace de cortafuegos del contagio;
  - **impago:** quita del 50 %, rating D, 4 años sin mercados ni intereses, recortes de
    ministerios y pensiones hasta cerrar el déficit, confianza hundida y un recargo en la prima al
    volver. Contagia.
  - Sin intervención, Grecia deja de pagar en 2011 (PIB −26 % y paro del 27 % en 2013), e
    Irlanda, Portugal y España la siguen entre 2012 y 2014.
- **En pantalla** (ficha de cada país y Gobierno › Presupuesto):
  - el rating con un distintivo animado del color de su escalón;
  - la prima de riesgo y la crisis de deuda;
  - el gráfico de la prima con la línea del cierre de los mercados.
- **Alertas** «Crisis de deuda», «Bajan el rating» y «Suben el rating», con su icono y su sonido.
  Iconos nuevos de rating y prima, y sección del rating en la galería.

### Cambiado

- Desaparece el **ajuste forzoso provisional** de la v0.16.1 (y su fila en la ficha). Sin
  decisiones, los recortes ya no son automáticos: llegan con el rescate del FMI o con el impago.
- Formato de partida 7: las partidas guardadas reciben el mercado de su deuda al cargarlas.

## 0.18.0 - 2026-11-17

Fase 17: presupuesto, ingresos y gastos.

### Añadido

- **Datos del presupuesto de 2010** (Banco Mundial, a partir de las estadísticas de finanzas
  públicas del FMI; script `scripts/datos/26-bm-presupuesto.ts`): de dónde salen los ingresos
  (renta, IVA y consumos, cotizaciones, aranceles y otros) y en qué se va el gasto (sueldos,
  compras, intereses, transferencias e inversión pública), gasto sanitario público y población
  de 65 años o más. Lo que falta se estima con la mediana de la región y el nivel de renta.
- **Presupuesto de cada país** (decisiones del jugador: cada ministerio por dentro; datos del
  Banco Mundial y el FMI):
  - Ingresos: 7 tipos (renta de las personas y de las sociedades, IVA y consumos, cotizaciones,
    aranceles, otros impuestos y otros ingresos).
  - Gastos: los 20 ministerios, cada uno con personal, inversión, mantenimiento y programas;
    pensiones, desempleo e intereses de la deuda.
  - Cuadra con los totales del FMI (España: ingresos 36,4 % del PIB, gastos 45,8 %, déficit
    −9,5 %; pensiones 10,1 %, desempleo 3 %). Sanidad, educación y defensa, reales; el reparto
    del resto de ministerios y sus partidas, estimado y marcado con un asterisco.
- **Responde a la economía cada mes** (estabilizadores automáticos): la recaudación sigue a su
  base (cae en una recesión), las prestaciones por desempleo siguen al paro, las pensiones suben
  con los precios y el envejecimiento, y los intereses, con la deuda.
- **El déficit se cubre con deuda:** el saldo de cada mes pasa por la tesorería; si baja de un
  mes de gastos, el Estado emite deuda (al tipo de 2010; los mercados llegan en la Fase 18), y
  con superávit la paga. Más deuda, más intereses: nada se arregla solo.
- **En pantalla:** el «Presupuesto del Estado» en la pestaña Economía de la ficha de cada país
  y en Gobierno › Presupuesto (solo para ver hasta la Fase 23), con barras de ingresos y gastos
  con iconos, gráficos de ingresos, gastos y deuda desde 2010 y los ministerios desplegables.
  La tesorería de la barra superior ya se mueve. **Iconos nuevos:** renta, IVA, personal,
  mantenimiento, programas y pensiones. El presupuesto también en la galería.

### Cambiado

- Formato de la partida 6, con el presupuesto; las partidas guardadas antes lo reciben al
  cargarse, con los datos de 2010 sobre su economía de ese momento.
- La descarga del Banco Mundial usa `curl` con tiempo límite y, si su API no responde, la
  descarga en CSV del mismo indicador.

## 0.17.0 - 2026-11-17

Fase 16: economía, inflación y paro.

### Añadido

- **Paro** de cada país desde el de 2010 (Banco Mundial), con las decisiones del jugador:
  - **Ley de Okun:** sube cuando la economía produce por debajo de lo que podría y baja cuando
    produce por encima. Es más sensible en los países ricos y en los mercados laborales rígidos
    o con mucho empleo temporal (estimado y marcado).
  - **Histéresis:** si se queda alto mucho tiempo, parte se vuelve estructural y ya no baja solo;
    esos parados dejan de producir. El mercado de trabajo asume la caída poco a poco, con
    salarios más bajos.
  - Los parados gastan menos y el paro hunde la confianza de los consumidores.
  - Sin intervención, Grecia pasa del 12,7 % al 24 % en cuatro años y baja hacia el 19 %;
    España, del 19,9 % al 25 %. Alemania, China o México apenas cambian.
- **Inflación persistente** desde la de 2010 (decisión del jugador): cada país arrastra la suya
  por las expectativas; baja con mucho paro y sube cuando falta (curva de Phillips), sin ancla
  hasta el banco central (Fase 20). Por encima del 10 % resta inversión y confianza de las
  empresas; la deflación frena el consumo. Gastar de más recalienta: baja el paro, pero sube la
  inflación. **PIB nominal** (a precios de cada momento).
- **En pantalla:** PIB nominal, paro (con lo que ha cambiado en 12 meses) e inflación en la ficha
  de cada país y en Economía › Economía, y un gráfico del paro y la inflación desde 2010.
- **Test de credibilidad del GDD:** en 5 años sin intervención, los 20 mayores países crecen entre
  −10 % y +15 % al año, con inflación entre −5 % y +30 % (solo Macao y Zimbabue se salen el
  primer año, por su crecimiento real de 2010).
- **Alertas económicas** de tu país: recesión, paro que se dispara, inflación alta o desbocada y
  deflación. Las graves paran la partida (si la pausa automática está activada) y salen en el
  aviso del centro; las demás, en una tarjeta arriba a la derecha que se va sola. Cada una con
  su icono (nuevos: recesión y deflación) y un **sonido sintetizado propio**. Sección «Alertas
  económicas» en la galería.

### Cambiado

- Formato de la partida 5, con el paro y la inflación; las partidas guardadas antes los reciben
  al cargarse, con los datos de 2010.
- El crecimiento de 2010 por encima del potencial (rebote tras 2009 o auge) se toma como
  capacidad nueva; por debajo, abre una brecha de producción.

## 0.16.1 - 2026-11-17

Ajuste de la Fase 15 tras la consulta del jugador («la economía no siempre va a crecer»).

### Cambiado

- **Nada mejora solo** (ajuste f15-a1, decisión del jugador; pilar 9 del GDD). Sin
  intervención, cada país sigue sus datos de 2010:
  - La productividad solo se acerca a la de los países más avanzados si el país tiene base para
    ello (alfabetización, acceso a la electricidad, uso de internet y gasto en educación); sin
    esa base, apenas crece.
  - Los **desequilibrios de 2010** (deuda y déficit públicos altos, déficit exterior, paro)
    fuerzan un ajuste a los seis meses: el Estado recorta su gasto hasta dejar el déficit en el
    3 % del PIB, los mercados cierran el crédito (baja la inversión) y cae la confianza. Grecia
    cae cuatro años seguidos y en diez no recupera su PIB de 2010; Portugal, España, Islandia y
    Letonia también encogen. Es provisional hasta la deuda y la prima de riesgo de la Fase 18.
  - **Dureza según la dificultad:** en «realista», el ajuste pesa por completo; en «normal», un
    75 %, y en «fácil», la mitad. Dura lo mismo en todas.
- Formato de la partida 4: las partidas guardadas con la v0.16.0 reciben los desequilibrios de
  2010 al cargarse.

### Añadido

- Fila **«Ajuste forzoso»** en la economía en vivo (ficha y Economía › Economía): cuánto gasto
  falta por recortar mientras dura el ajuste.
- Tests de «si se hace mal, empeora» (regla 20): menos inversión da menos capital y menos PIB,
  recortar el gasto hunde el PIB a corto plazo, sin base la productividad apenas crece, y
  «realista» es más duro que «fácil».

## 0.16.0 - 2026-11-17

Fase 15: economía, producción y demanda.

### Añadido

- **Datos de 2010 por sector y demanda** (ONU, _National Accounts – Analysis of Main
  Aggregates_; script `scripts/datos/25-onu-cuentas.ts`): el peso en la economía de siete
  sectores (agricultura y pesca; minería y energía; industria; construcción; comercio y turismo;
  transporte; otros servicios) y el reparto de la demanda (consumo de los hogares, consumo
  público, inversión, exportaciones e importaciones). 206 países con datos reales; 17
  territorios, entre ellos Taiwán, estimados y marcados.
- **Economía de cada país, mes a mes y sin azar** (decisiones del jugador):
  - Cada sector produce con su productividad, su capital y su trabajo; la inversión se suma al
    capital, que se desgasta; el trabajo crece con la población; la productividad crece más en
    los países con menos renta (convergencia).
  - Cada país arranca con su crecimiento real de 2010 y se acerca poco a poco a su crecimiento
    potencial (China: 9,7 %, 7,7 %, 6,6 %…; Grecia cae en 2010–2012 y se recupera).
  - Sin azar: cambiará con las decisiones (inversión, gasto, impuestos, servicios…) cuando
    lleguen el presupuesto y los impuestos.
- **Confianza de consumidores y empresas** (índice, 100 = normal; estimada al empezar): sube o
  baja según el crecimiento frente al potencial y mueve el consumo, la inversión y el PIB.
  **Ahorro nacional.**
- **La economía en vivo** en la pestaña Economía de la ficha de cada país y en Economía ›
  Economía: PIB real, crecimiento, potencial, confianzas, consumo, inversión, ahorro, producción
  por sectores y gráfico del PIB desde 2010, al día cada mes.
- **Iconos nuevos** (consumo, inversión, ahorro, confianza, empresas, construcción, servicios y
  crecimiento potencial) y **gráfico animado**: se dibuja al aparecer y su último punto late con
  cada mes. Sección «Economía de un país» en la galería.

### Cambiado

- Formato de la partida 3, con la economía de cada país; las partidas guardadas antes la reciben
  al cargarse, con los datos de 2010.
- Los gráficos de líneas pueden ajustar el eje a los valores y elegir sus marcas.

## 0.15.1 - 2026-11-17

Ajustes de la Fase 14 tras probar la v0.15.0.

### Añadido

- **Nombre de los guardados manuales** (ajuste f14-a1, petición del jugador): campo «Nombre del
  guardado (opcional)» en la ventana «Guardar partida», de hasta 60 caracteres. Se ve en las
  ranuras («Ranura 2 · Antes de las elecciones»), en «Cargar partida» y en «Continuar». Empieza
  con el nombre de la ranura de la partida; Ctrl+S lo conserva y dejarlo vacío lo quita.

### Cambiado

- El juego pide al navegador que no borre las partidas la primera vez que se guarda a mano, y no
  al abrirse: en Firefox salía un aviso de permiso nada más entrar (ajuste f14-a2).

## 0.15.0 - 2026-11-17

Fase 14: guardar y cargar partidas.

### Añadido

- **Guardar en el navegador** (IndexedDB; decisiones del jugador):
  - Cinco ranuras manuales, compartidas por todas las partidas. Guardar en una ocupada pregunta
    antes de sobrescribirla.
  - Guardado automático al empezar cada mes (el día 1 a las 00:00 en punto), del que se conservan
    los tres más recientes, y además el del 1 de enero de cada año, que no se borra solo.
  - Se pide al navegador que no borre los datos por falta de espacio. Si el navegador no deja
    guardar (algunas ventanas privadas), se avisa: las partidas duran mientras la página esté
    abierta.
- **Menú de la partida** (botón «Menú»): Guardar (Ctrl+S, en la ranura de la partida), Guardar
  en…, Cargar…, Ajustes, Exportar a un archivo y Salir al menú. El tiempo se para mientras sus
  ventanas están abiertas.
  - Salir con algo jugado sin guardar pregunta «¿Guardar antes de salir?»: Seguir jugando, Salir
    sin guardar o Guardar y salir.
  - Ajustes se abre también en la partida y lo que se cambia se nota al momento. La ayuda de la
    pausa automática dice ya que vale para cualquier suceso importante (recordatorio del jugador).
- **Ventanas Guardar y Cargar partida** con la bandera, el país, la fecha y la hora de cada
  guardado y cuándo se guardó.
- **Exportar e importar** la partida como archivo .json, con el juego, el formato y la versión.
  Al importar se comprueba y se migra; lo que no es una partida de este juego, está dañado o es de
  una versión más nueva se rechaza con su aviso.
- **Inicio:** «Continuar» abre la partida guardada más reciente (y dice cuál es); «Cargar
  partida» abre la lista y deja importar un archivo.
- **Indicador de guardado** arriba en el centro («Guardando…», lo guardado o el error), con un
  sonido propio al guardar a mano o exportar; los automáticos no suenan.
- **Iconos nuevos** (guardar, cargar, ajustes, exportar, importar y hecho) y sección «Guardar y
  cargar» en la galería.

### Cambiado

- Formato de la partida 2 (identificador de la partida, efectos y agenda), con su migración desde
  el formato 1 (v0.11 a v0.13). Al cargar, el azar se vuelve a sembrar (decisión de la Fase 12).
- Al cerrar o recargar la pestaña, el navegador solo pregunta si hay algo jugado sin guardar.

## 0.14.0 - 2026-11-17

Fase 13: efectos y pausa automática.

### Añadido

- **Motor de efectos** (sección 8 del GDD):
  - Un efecto cambia un dato de un país (de momento, la tesorería o la popularidad): suma, multiplica
    o fija un valor, con un retraso antes de empezar y una duración.
  - Se aplican y caducan solos en el motor; se combinan en orden (fijar, multiplicar, sumar) y
    respetan los límites de cada dato (la popularidad, entre 0 y 100).
  - Son la base de las leyes, tecnologías y eventos de las próximas fases. Todavía no hay efectos
    de verdad: la luna de miel de la popularidad espera a la opinión pública (Fase 56), por
    decisión del jugador.
- **Efectos en curso a la vista** (decisión del jugador: en los dos sitios):
  - En la explicación de la tesorería y de la popularidad de la barra superior: qué los cambia y
    hasta cuándo. El valor que se ve ya lleva los efectos.
  - Ventana nueva **Informes › Efectos en curso**, con su icono: qué cambia cada efecto, su origen,
    sus fechas y si ya actúa o cuándo empieza. Se repinta sola al cambiar el día.
- **Pausa automática ante sucesos importantes** (decisión del jugador):
  - La partida se para sola justo a la hora de un suceso importante (una guerra, una moción de
    censura, un referéndum, una crisis…), aunque vaya a ×64.
  - El aviso es una ventana en el centro con qué ha pasado y cuándo, «Seguir» (Intro) y «Quedarse
    en pausa» (Escape); las teclas del mapa no actúan detrás de ella.
  - Opción «Pausar ante sucesos importantes» en Ajustes, activada por defecto.
- **Aviso visual y sonoro**: una campanada propia (más aguda que la de la pausa), el fondo
  oscurecido y dos latidos de un anillo dorado. En la galería, la sección «Aviso de la pausa
  automática» y la campanada en «Sonidos de la interfaz».
- **Modo de prueba «?prueba»** al final de la dirección: la partida empieza con un efecto de prueba
  (+3 de popularidad del 2 al 12 de enero) y un suceso de prueba el 3 de enero a las 08:00,
  marcados como «prueba».

## 0.13.0 - 2026-11-17

Fase 12: motor en segundo plano, azar de la partida y música.

### Añadido

- **Motor en un Web Worker** (otro hilo del navegador):
  - La partida y el reloj viven en el worker; la pantalla le manda la velocidad y recibe el estado.
  - La pantalla nunca se bloquea: si calcular un paso tarda, el tiempo del juego va más despacio.
  - Para comprobarlo, «?carga=200» al final de la dirección añade 200 ms de cálculo a cada día.
  - El reloj de manecillas y la noche se siguen moviendo sin saltos entre mensaje y mensaje.
- **Azar de la partida** (decisión del jugador):
  - Generador propio, sembrado con una semilla de verdad al azar en cada partida nueva (y de nuevo
    al cargar, cuando lleguen las partidas guardadas).
  - La IA puede repetir alguna decisión, pero el conjunto de lo que pasa en todos los países hace
    prácticamente imposible que dos partidas sean iguales. De momento no se nota: es la base de la
    economía, la IA y los eventos de las próximas fases.
- **Música ambiental compuesta con código** (decisiones del jugador: tranquila y tensa según la
  situación, en piezas fijas pero abundantes, en el menú y en la partida):
  - Doce piezas tranquilas (media hora), cada una con su tonalidad, modo, tempo, compás y acordes,
    con colchón de acordes, bajo, arpegios, melodía y campanas sintetizados y una reverberación.
  - Suenan desde el primer clic en el inicio y siguen en la partida, en orden al azar sin repetir
    hasta que han sonado todas. En pausa bajan un poco.
  - Volumen de la música en Ajustes.
  - Ocho piezas tensas (más de un cuarto de hora) para las crisis, guerras y elecciones, con cambio
    de ambiente con fundido; sonarán cuando lleguen esos sistemas.
  - Galería: sección «Música ambiental» para escuchar cada pieza y el cambio de ambiente.

## 0.12.4 - 2026-11-17

Ajustes pedidos por el jugador al probar la v0.12.3 y al comentar el plan de la Fase 12.

### Cambiado

- **Velocidades ×1, ×2, ×8, ×16, ×32 y ×64** (ajuste f11-a4): se quita ×4 y se añaden ×32 (un
  día en 1,5 s, un año en unos 9 min) y ×64 (un día en 0,75 s, un año en unos 4,6 min). Las
  teclas 1 a 6 eligen cada una, en orden. El minutero del reloj se mueve a ×1 y ×2.

### Quitado

- **Semilla de «Nueva partida»** (ajuste f11-a5): cada partida tiene su propio azar, que no se
  elige; por dentro se anota solo para poder reproducir un fallo. La Fase 12 ya no busca partidas
  repetibles: la IA de los otros países no repetirá sus decisiones ni las del jugador tendrán
  siempre la misma consecuencia (decisión del jugador, anotada en el GDD).

## 0.12.3 - 2026-11-17

Último ajuste de la Fase 11, pedido por el jugador al probar la v0.12.2.

### Añadido

- **Velocidad ×16** (ajuste f11-a3): un día en 3 s y un año en unos 18 min, con su botón en la
  barra superior y la tecla 5.

## 0.12.2 - 2026-11-17

Ajuste de la Fase 11 pedido por el jugador al probar la v0.12.1: un año tiene que ser mucho
tiempo, porque guerras, manifestaciones o campañas durarán días o semanas.

### Cambiado

- **Reloj cuatro veces más lento** (ajuste f11-a2):
  - ×1: una hora cada 2 s (un día en 48 s, una semana en unos 5,6 min).
  - ×2: un día en 24 s.
  - ×4: un día en 12 s y una semana en 84 s.
  - ×8: un día en 6 s y un año en unos 36 min (una legislatura, unas 2,4 h).
- El minutero del reloj se mueve hasta ×4.

## 0.12.1 - 2026-11-17

Ajuste de la Fase 11 pedido por el jugador al probar la v0.12.0.

### Cambiado

- **Noche de las 20:00 a las 7:00** (ajuste f11-a1): la sombra de la noche ya no sigue al Sol real
  (en enero anochecía hacia las 18:00). En la capital del jugador anochece a las 20:00 y amanece a
  las 7:00 todo el año, con un crepúsculo de unos 20 minutos; el resto del mundo se oscurece según
  su longitud. La esfera del reloj usa el mismo horario.
- El reloj se queda como está: sin horario de verano ni diferencias horarias entre países, que no
  son parte del juego (decisión del jugador).

## 0.12.0 - 2026-11-16

Fase 11: reloj del juego. Atiende la idea de la issue n.º 3 (que el juego corra por horas, como en
Power & Revolution).

### Añadido

- **Reloj por horas** (decisión del jugador):
  - La partida empieza el 1 de enero de 2010 a medianoche y en pausa, y avanza hora a hora.
  - Marca la hora local de la capital del jugador, con su huso horario de 2010 (Madrid, UTC+1;
    Caracas, UTC−4:30…).
  - Al cambiar de día se dan los pasos de la simulación: diario cada medianoche, semanal cada
    lunes, mensual cada día 1 y anual cada 1 de enero (un año: 365, 52, 12 y 1). Los sistemas de
    las próximas fases los irán usando.
  - Motor puro en `src/sim/reloj.ts`, con el ritmo en `src/sim/config/tiempo.json`.
- **Controles del tiempo** en la barra superior: pausa y ×1 (una hora cada 0,5 s, un día en 12 s),
  ×2, ×4 y ×8 (un día en 1,5 s), con el ratón, la barra espaciadora y las teclas 1 a 4. Al seguir,
  vuelve a la última velocidad; al pedir salir, el tiempo se para.
- **Husos horarios de 2010** de los 223 países y territorios (`scripts/datos/24-husos.ts`, base
  de datos IANA, dominio público); «Nueva partida» enseña el del país elegido.
- **Audiovisual:**
  - Reloj de manecillas junto a la hora, que se mueve sin saltos; de noche, la esfera se oscurece,
    y en pausa la hora parpadea despacio.
  - Noche y día en el mapa: una sombra suave con su crepúsculo, calculada con la posición real del
    Sol para la hora de la partida (en enero, noche polar en el Ártico). Avanza con las horas y se
    puede quitar en Ajustes.
  - Sonidos de pausa, seguir y cambio de velocidad (también en la galería).
  - Iconos de pausa y seguir.

### Cambiado

- En la partida, las herramientas del mapa (sonido, capas y buscador) pasan a una fila bajo la
  barra superior, para que quepa todo a 1280 px.

## 0.11.0 - 2026-11-16

Fase 10: nueva partida. Con ella termina la Etapa A (prealfa).

### Añadido

- **Nueva partida** (decisión del jugador: mapa grande y panel):
  - Lista de los 221 países jugables a la izquierda, con filtro (con y sin tildes) y orden por
    nombre, población, PIB, PIB por habitante o región; se maneja también con las flechas.
  - Un clic en el mapa (en un país, una de sus regiones o una ciudad) o en la lista elige el país.
  - A la derecha, el país elegido con su bandera, su capital, su líder con su retrato, el régimen,
    la población y el PIB, y las opciones: dificultad (Fácil, Normal o Realista), eventos
    históricos y semilla (un número o una palabra; botón para otra al azar).
  - La partida se crea en el motor (`src/sim/partida.ts`) el 1 de enero de 2010.
- **Tesorería y popularidad iniciales** (decisión del jugador: estimadas con fórmula, provisionales
  hasta el presupuesto y la opinión pública; parámetros en `src/sim/config/inicio.json`):
  - Tesorería: los ingresos públicos de un mes.
  - Popularidad: parte de 50 y cambia con el crecimiento, el paro, la inflación, los años del líder
    en el cargo y el régimen, entre 15 y 85.
  - «Nueva partida» enseña las dos, marcadas como estimación, con el desglose de la popularidad.
- **Ingresos y gasto públicos de 2010** del FMI (Monitor Fiscal, `scripts/datos/23-fmi-fiscal.ts`):
  190 países con dato real y el resto estimados con la mediana de su grupo; también en la ficha
  del país.
- **Pantalla de partida:**
  - Barra superior con «Menú», el país del jugador (un clic lleva el mapa a él), la fecha, la
    tesorería y la popularidad con un medidor, cada dato con su explicación; las herramientas del
    mapa, a la derecha.
  - El país del jugador lleva siempre un contorno azul claro en el mapa.
  - Salir al menú pide confirmación, también con el botón «atrás» del navegador, y recargar avisa:
    la partida aún no se guarda (llega en la Fase 14).
- **Audiovisual:**
  - Al elegir un país, su resumen entra con una animación y la bandera «salta».
  - Transición al empezar: la bandera del país con un brillo, su nombre y la fecha, y una fanfarria
    corta nueva; se salta con un clic o una tecla.
  - Iconos de fecha, popularidad y salir.
  - Galería: la ventana de confirmación, la transición y el sonido nuevo.

## 0.10.0 - 2026-11-16

Fase 9: buscador y ficha de región.

### Añadido

- **Buscador** (decisión del jugador: lupa y ventana en el centro):
  - Se abre con la lupa de arriba o con la tecla B.
  - Encuentra los 223 países (también por su nombre en inglés o su código), unas 2.700 regiones y
    unas 4.200 ciudades, con y sin tildes, por cualquier palabra, con varias palabras o con una
    errata.
  - Resalta lo que coincide y dice de qué país es cada resultado y cuántos habitantes tiene.
  - Se maneja con las flechas, Intro y Esc, o con el ratón.
  - Al elegir, la cámara viaja hasta el resultado (alejándose a mitad de camino si está lejos) y
    abre su ficha.
- **Ficha de región** con pestañas, como la de país:
  - **Resumen:** país, capital (o ciudad principal si no es segura), población, PIB, PIB por
    habitante, superficie, densidad, actividad principal y el sector en el que destaca frente a su
    país (Texas, la industria).
  - **Economía:** reparto del valor añadido por sectores y recursos agrupados por tipo, con el
    número de yacimientos y algunos ejemplos.
  - **Ciudades:** las principales con su población y sus capitales; un clic lleva el mapa a ellas.
  - **Fuentes:** de dónde sale cada dato.
- **Datos de cada región** (`scripts/datos/21-regiones-economia.ts`):
  - Peso de la agricultura, la industria y los servicios en 2010 (DOSE, 954 regiones); donde no
    hay, la ficha muestra el del país y lo dice.
  - Recursos de 994 regiones: 3.139 grandes yacimientos minerales del USGS («Major Mineral
    Deposits of the World», dominio público) y 5.588 campos de petróleo, 293 de gas y 1.826 minas
    de carbón de Wikidata activos en 2010. Se descartan los que la fuente sitúa en otro país.
  - Superficie (Wikidata), capital solo cuando es segura (Natural Earth o Wikidata) y ciudades
    principales.
- Índice ligero de las regiones para el buscador (`scripts/datos/22-buscador.ts`).
- **Audiovisual:**
  - Al llegar a un resultado, su contorno late tres veces y suena un tintineo.
  - Iconos de los recursos (uranio, lingote, gema, pico, batería y cristales).
  - Iconos de la lupa y de las ciudades.
  - Galería: sección «Recursos de las regiones» y el sonido nuevo.

## 0.9.1 - 2026-11-16

Ajustes de la Fase 8 pedidos por el jugador al probar la v0.9.0: que ningún retrato parezca ya
visto ni se parezca a otro.

### Cambiado

- **Cada retrato tiene su cara** (ajuste f8-a1):
  - Forma de la cara (ovalada, redonda, cuadrada, afilada, larga) y proporciones.
  - Ojos con blanco, iris de color y 5 formas.
  - Nariz (6 tipos), labios con color (finos, medios, gruesos), orejas (4) y cejas (6).
  - Gesto (neutro, leve sonrisa, sonrisa, serio).
  - Arrugas según la edad, lunar y piel con tonos intermedios y matices.
  - Los genéricos los reparten según la región, sin exagerar rasgos.
- **Genéricos que se peinan y visten según su zona** (ajuste f8-a2):
  - África:
    - pelo afro corto y alto, rapado, trenzas y canas en las sienes;
    - agbada con gorro fila (Nigeria, Benín) y kente (Ghana);
    - dashiki y gele (golfo de Guinea), boubou con kufi (Sahel);
    - kanzu (África oriental) y chaqueta abacost (África central).
  - Resto del mundo:
    - guayabera (Caribe y Centroamérica), barong (Filipinas), batik con songkok (Indonesia, Malasia);
    - camisa de flores (Pacífico), kameez (Pakistán, Afganistán), topi (Nepal);
    - sari, hiyab, kufiya en el Golfo y turbante en Omán.
  - Trajes de 11 colores con camisa de color, corbata lisa, de rayas o de lunares, pañuelo e
    insignia con el color del país.
  - Barbas (bigote grueso y fino, chivo, cerrada, de tres días), tupé, flequillo lateral, gafas
    de pasta, doradas y sin montura, y pendientes.
- **217 homenajes** (ajuste f8-a3):
  - Los 97 anteriores, con su cara propia.
  - 120 nuevos de todas las regiones, con detalles como la pajarita de Ilves, el monóculo de
    Jorge Tupou V, el chal de Rajapaksa, el turbante de Qabús, el kente de Atta Mills o la agbada
    de Boni Yayi.
- Un test exige que dos personas cualesquiera se diferencien al menos en 5 de 22 rasgos.

### Corregido

- Un homenaje ya no puede heredar al azar la barba, las gafas ni el tocado del retrato genérico:
  solo los lleva si se le ponen a propósito.

## 0.9.0 - 2026-11-16

Fase 8: ficha de país.

### Añadido

- **Ficha de país** en el panel de la derecha, con cuatro pestañas:
  - **Resumen:** régimen político con su icono, jefe de Estado y jefe de Gobierno con su retrato,
    cargo y año de llegada; capital, región, nivel de renta, población, PIB y PIB por habitante.
  - **Economía:** PIB, crecimiento, paro, inflación, deuda, saldo fiscal, cuenta corriente y
    comercio; PIB por sectores y electricidad por fuente, con sus barras.
  - **Sociedad:** población, superficie, densidad, esperanza de vida, alfabetización, acceso a la
    electricidad, internet, gasto en sanidad, educación y defensa, efectivos militares y CO₂.
  - **Fuentes:** de dónde sale cada dato, los cargos y el régimen.
  - Cada dato explica qué es al pasar el ratón y los estimados llevan asterisco y aviso.
  - La pestaña elegida se recuerda al cambiar de país.
- **Gobiernos de 2010** (`scripts/datos/20-gobiernos.ts`, Wikidata):
  - Régimen (uno de los 8 del GDD) y jefes de Estado y de Gobierno de los 223 países a 1 de enero
    de 2010.
  - Correcciones a mano en `scripts/datos/manual/gobiernos-2010.json`, cada una con su motivo:
    regímenes que han cambiado desde 2010, cargos que faltan, erratas de Wikidata y nombres de país
    de 2010.
  - Los cargos van en femenino cuando los ocupa una mujer.
  - Los territorios dependientes muestran el jefe de Estado de su soberano.
- **Retratos ilustrados** (`src/av/retratos.ts`): bustos dibujados con código en SVG, nunca
  fotografías, sobre el color del país en el mapa.
  - **97 homenajes** a los líderes de 2010 de los países y figuras importantes: todos los del G20,
    el papa, Jameneí, Kim Jong-il, Gadafi, Chávez, Raúl Castro…
  - Cada homenaje es reconocible por su pelo, barba, gafas, ropa, tocado o gesto: la media melena
    de Merkel, la trenza de Timoshenko, el sombrero y las perlas de Isabel II, la boina de Chávez,
    el gorro karakul de Karzai, el turbante de Manmohan Singh…
  - El resto lleva un retrato genérico, respetuoso y siempre igual para la misma persona, según la
    región del país, el estilo de su régimen (uniforme en las juntas, túnica y kufiya en las
    monarquías del Golfo, boubou en el Sahel), el sexo y la edad.
- **Iconos de los 8 regímenes.**
- **Galería:** los iconos de los regímenes y los 326 retratos, primero los homenajes.

## 0.8.2 - 2026-11-16

Ajustes de la Fase 7 pedidos por el jugador al probar la v0.8.1.

### Cambiado

- **Colores de país rehechos:**
  - Cada país lleva su color representativo, el que se le asocia al pensar en él y no solo el
    principal de su bandera: España y Rumanía amarillo, Portugal y Reino Unido rojo, Italia verde
    azulado, Países Bajos naranja, Francia azul, Brasil verde, Argentina celeste…
  - Está en una tabla revisable de 185 países (`src/map/config/colores-pais.json`), con nombres
    de color en español. Los territorios pequeños usan los colores de su bandera.
  - Ya no hay paleta cerrada: cada país lleva una variante de su color (más clara, más oscura o
    algo girada) para no parecerse a los de alrededor.
  - Vecinos siempre claramente distintos. Ningún color casi igual a menos de 1.500 km, ni
    repetido dentro de la misma zona del mapa. 212 de 223 países llevan su propio tono.
  - Los colores se calculan una vez con un script nuevo (`19-colores-pais.ts`) y el mapa solo los
    lee, así que abre igual de rápido.
- **Barra de secciones como en los simuladores geopolíticos de PC:**
  - Barra grande abajo con 8 apartados y sin «Más»: Gobierno, Ministerios, Política, Economía,
    Mundo, Ejército, Investigación e Informes.
  - Cada apartado abre encima una sub-barra con sus elementos, y cada elemento abre su ventana.
  - Teclas: G, I, P, E, U, J, V y N. En la sub-barra, flechas, Intro y Escape.
- **Gobierno y Ministerios, separados:**
  - Gobierno: Presidencia, Consejo de Ministros, Presupuesto e Impuestos.
  - Ministerios: los 19 ministerios. Cada uno tiene su ventana con resumen, presupuesto, leyes
    del departamento, acciones e infraestructuras (si las tiene). Todo está vacío hasta su fase,
    con el aviso de cuándo llega.
  - El Consejo de Ministros enlaza con la ventana de cada ministerio.
- La leyenda y la ficha del país quedan por encima de la barra.

### Añadido

- 23 iconos nuevos para los ministerios y las ventanas.
- Galería:
  - «Color de cada país» enseña el color pedido y el que lleva en el mapa.
  - Nueva sección con los colores de referencia de la tabla.

## 0.8.1 - 2026-11-16

Ajustes de la Fase 7 pedidos por el jugador al probar la v0.8.0 (opción B en los dos casos).

### Añadido

- **Barra de secciones** abajo en el centro del mapa: Gobierno · Economía · Política · Mundo ·
  Ejército · Más. Cada botón tiene su letra subrayada como atajo (G, E, P, U, J y S; la M sigue
  siendo silenciar) y abre un menú con sus secciones.
- **Ventanas de las 17 secciones del juego**, con sus pestañas, hechas con los componentes de
  la Fase 7:
  - Consejo de Ministros, con los 20 ministerios del GDD.
  - Presupuesto, Impuestos y Parlamento y leyes, con historial de leyes.
  - Economía, Energía, Infraestructuras, Partidos y elecciones, Sociedad, Población y
    Regiones.
  - Comercio, Diplomacia, Ejército, Investigación, Informes y noticias y Comparador.

  Por ahora están vacías: cada pestaña dice qué tendrá y en qué fase se llena. Se pueden abrir
  varias a la vez y moverlas.

- **17 iconos nuevos** para las secciones, dibujados con código.
- **Galería: «Color de cada país»**, con la bandera y el color de los 223 países y territorios,
  para revisarlos.

### Cambiado

- **Color de cada país según el que se le asocia**, dentro de la paleta:
  - El de su bandera (un script nuevo saca sus colores principales) o el de una lista
    revisable de colores tradicionales: España amarillo, Reino Unido rojo, Marruecos rojo y
    verde, Italia verde azulado, Países Bajos naranja, Francia azul, Irlanda y Portugal verde…
  - Dos vecinos siguen sin llevar nunca colores parecidos, así que algunos países llevan su
    segundo color o uno cercano.
  - 178 de 223 llevan su color o uno muy cercano. Ningún color se repite a menos de 1.500 km
    ni más de 10 veces en el mundo.
- Las ventanas se abren enteras a la vista aunque sean altas.

## 0.8.0 - 2026-11-16

Fase 7 · Componentes de interfaz.

### Añadido

- **Tipografía Inter** (licencia SIL Open Font License) en toda la interfaz y en los nombres del
  mapa, con cifras de ancho fijo en las tablas.
- **Ventanas flotantes** (decisión del jugador: movibles):
  - Se mueven arrastrando el título o con Alt + flechas (con Mayúsculas, más deprisa) y nunca
    se salen de la pantalla.
  - Recuerdan dónde se dejaron, puede haber varias abiertas y la que se toca pasa delante.
  - Escape cierra la que tiene el foco.
- **Paneles laterales**, uno por lado, y **pestañas** que se recorren con las flechas, Inicio y
  Fin.
- **Componentes de datos:**
  - Tablas ordenables con el ratón y el teclado.
  - Deslizadores con su valor a la vista.
  - Información al pasar el ratón o al llevar el foco a un indicador.
  - Menú contextual.
- **Clic derecho en el mapa** (también Mayús + F10 o la tecla de menú sobre lo seleccionado):
  ver la ficha del país, centrar el mapa, acercar y ver el mundo entero.
- **Gráficos en SVG propio:**
  - Líneas con guía y valores al pasar el ratón, barras, minigráficos y una «barra de partes»
    en lugar de los gráficos de sectores.
  - Colores de serie comprobados para daltonismo y una vista «Ver como tabla» en todos.
- **Muestrario en la galería** con todos los componentes. Usa datos reales de 2010 (población,
  PIB y mix eléctrico); los ejemplos inventados van marcados como tales.
- **Animaciones cortas** al abrir y cerrar ventanas, paneles y menús. Al cambiar de pestaña, la
  raya se desliza y el contenido entra desde el lado. Con «reducir movimiento» activado en el
  sistema, todo es instantáneo.
- **Sonidos de navegación** sintetizados: abrir una ventana, cerrar, cambiar de pestaña y abrir
  el menú. Nunca suenan al pasar el ratón.

### Cambiado

- En los paneles estrechos, las pestañas se compactan para que se vean todas.
- El menú del mapa ya no suena dos veces al abrirse.

## 0.7.1 - 2026-11-16

Ajuste de la Fase 6 pedido por el jugador tras probar la v0.7.0.

### Cambiado

- **Mapa político con 45 colores** en lugar de 12: 15 tonos del círculo cromático con tres
  luminosidades, creados con código en OKLCH.
- **Reparto por parecido a la vista**, no solo por color idéntico:
  - Dos vecinos nunca llevan colores parecidos.
  - Con el mundo entero a la vista, ningún color se repite entre países a menos de 1.500 km
    (antes había 55 pares).
  - Los países muy grandes (Rusia, Canadá, Estados Unidos, China, Brasil, Australia…) llevan
    colores distintos entre sí y evitan los tonos más claros y los azules, que sobre el terreno
    parecían hielo o agua.
- La capa política deja ver algo menos el terreno, para que los colores se distingan mejor.

## 0.7.0 - 2026-11-12

Fase 6 · Capas del mapa.

### Añadido

- **Capas del mapa** en un desplegable de la barra superior, que se abre con un clic o con la
  tecla C (decisión del jugador: sin un atajo por capa); se maneja también con las flechas,
  Intro y Escape, y se recuerda la última capa elegida:
  - Política (la de siempre), riqueza (PIB por habitante), población total, densidad de
    población, crecimiento, paro, deuda pública, inflación y reservas de petróleo, gas natural
    y carbón.
  - Leyenda abajo a la izquierda con tramos redondos («1.000 a 2.500 $»), gris para los países
    sin dato y rayado para los datos estimados. La ficha de cada país muestra primero el dato
    de la capa.
  - Riqueza, población y densidad también por regiones al acercarse; en las demás capas, la
    ficha de una región da el dato de su país.
- **Rampas de color accesibles**, creadas con código en OKLCH: dos tramos seguidos se
  distinguen también con protanopia, deuteranopia y tritanopia (lo comprueban los tests).
- **Densidad de población** con la superficie terrestre real de 2010 (FAO, vía Banco Mundial,
  servida por Our World in Data; `scripts/datos/16-superficie.ts`). Los 10 territorios sin
  dato usan la superficie medida en el mapa, marcada como estimación.
- **Mapa más realista** (opciones A y C elegidas por el jugador):
  - Colores del terreno de Natural Earth II (bosques, desiertos, hielo) bajo los colores de los
    países y mar más oscuro cuanto más profundo (`scripts/datos/17-terreno.ts`).
  - Deslizador «Intensidad del terreno» en Ajustes (0 % deja los colores lisos).
  - Volumen sin 3D: luz y sombra en los bordes de los países, sombra de la costa sobre el mar,
    país seleccionado levantado con su sombra y brillo suave del agua (se apaga con «reducir
    movimiento» y en Ajustes).
- **Audiovisual:** seis iconos nuevos (capas, política, densidad, petróleo, gas y carbón),
  cambio de capa con fundido de colores y leyenda animada, sonido «capa» y rampas de las capas
  en la galería.

## 0.6.1 - 2026-11-12

Ajuste de la Fase 5 pedido por el jugador tras probar la v0.6.0.

### Añadido

- Capitales de provincia en todos los países (`scripts/datos/13-ciudades.ts`): la capital de
  cada unidad de primer nivel de Natural Earth según Wikidata (la vigente en 2010) y las capitales
  de región de Natural Earth. Si la ciudad ya estaba, solo se marca como capital de provincia.
  - 2035 ciudades nuevas y 1443 ya existentes marcadas, en 198 países (4246 ciudades en total).
  - España: las 50 capitales de provincia (Cáceres, Teruel, Soria…), Ceuta, Melilla, Mérida y
    Santiago de Compostela.
  - Eslovenia, Macedonia, Letonia, Malta y Azerbaiyán se quedan sin ellas: sus unidades de
    primer nivel son municipios.
  - La población, como en el resto de ciudades: la de 2010 o la más cercana; 393 de las nuevas
    no tienen dato en Wikidata.

### Cambiado

- Las capitales de provincia aparecen antes al acercarse (como muy tarde con el zoom con el que
  se ven todas), con un punto algo mayor que el de las demás ciudades.
- La ficha y el panel de una capital de provincia dicen de qué provincia es: «Capital de
  Cáceres (España)».

## 0.6.0 - 2026-11-12

Fase 5 · Regiones del mundo.

### Añadido

- 2974 regiones como eran en 2010, a partir de las divisiones de Natural Earth
  (`scripts/datos/14-regiones.ts`):
  - España por comunidades autónomas, con Ceuta y Melilla.
  - Francia con sus 22 regiones de 2010 y Kenia con sus 8 provincias.
  - Italia por regiones, Reino Unido por naciones y regiones inglesas y Rusia por regiones
    económicas.
  - Cambios posteriores deshechos: Telangana, Alborz, Sejong, las Darfur nuevas…
  - Hasta unas 30 por país; Estados Unidos (51) y Argelia (48), como excepciones.
- Población y PIB de 2010 de cada región (`scripts/datos/15-regiones-datos.ts`), con su fuente:
  DOSE (Wenz y otros, CC BY 4.0) en 66 países y Wikidata. Lo que falta, estimado y marcado con
  asterisco. Todo se ajusta para que las regiones sumen el total del país.
- Al acercarse a un país, aparecen sus regiones con fronteras discontinuas, nombres en cursiva
  y un tono algo distinto en cada una. Al pasar el ratón, ficha de la región (población y PIB
  por habitante); con un clic, panel con población, PIB, PIB por habitante, la fuente de cada
  dato y un botón para ver la ficha del país.
- Transición animada: las regiones aparecen poco a poco según crece el país en pantalla y, la
  primera vez, con un fundido.
- Hoja de ruta: la idea del mapa más realista (opciones A y C) queda en la Fase 6.

### Cambiado

- La población de las ciudades se elige ahora de forma determinista cuando Wikidata tiene
  varios datos del mismo año (cambian 31 ciudades).

## 0.5.2 - 2026-11-12

Ajuste de la Fase 4 pedido por el jugador tras probar la v0.5.1.

### Corregido

- Nombres de ciudades mal traducidos en Natural Earth: «Señorío de Tlaxcala» → Tlaxcala,
  «El higo luperon» → Puerto Plata, «San Borja» → Santa Ana del Yacuma, «Condado de Kilju» →
  Kilju, «Mineápolis» → Minneapolis, entre otros.
- Ciudades renombradas después de 2010, con su nombre de entonces: Dnipropetrovsk,
  Kirovogrado, Xiangfan, Jessore y Almatý.
- Transliteraciones con signos poco usados en español (Kunduz, Herat, Ludhiana…) y nombres
  oficiales largos en lugar del habitual (Puebla, Acapulco, Querétaro, Davao, Cebú…).
- Quitados dos lugares erróneos de Natural Earth que tenían la población de otra ciudad del
  mismo nombre («Arak» en Argelia y «Al Ḥilla» en Arabia Saudí).

## 0.5.1 - 2026-11-12

Ajustes de la Fase 4 pedidos por el jugador tras probar la v0.5.0.

### Cambiado

- **Más colores:** 12 tonos en lugar de 8. Además de que dos vecinos nunca coinciden, se evita
  repetir color entre los vecinos de un país y entre países cercanos sin frontera (islas,
  estrechos): ningún país comparte color con dos de sus vecinos a la vez.
- **Nombres de países:** aparecen siempre que no se pisen con otro, aunque el nombre sea más
  ancho que el país (Marruecos se ve con el mundo entero a la vista). Si el sitio está ocupado,
  el nombre prueba un poco más arriba, abajo o a un lado y, si aun así no cabe, su forma corta
  («Rep. Checa»). Solo los países diminutos, como Hong Kong, esperan al zoom.
- **Orden de las ciudades:** aparecen al acercarse según su población (Zaragoza antes que
  Córdoba y esta antes que Oviedo). Las capitales, algo antes que una ciudad del mismo tamaño.
  Ahora hay 2214 ciudades: todas las de más de 100 000 habitantes (hasta 50 por país).

### Añadido

- Población de cada ciudad, de Wikidata: la de 2010 o, si no la hay, la de la fecha más
  cercana, con su año. Si Wikidata no tiene ninguna con fecha, la de 2010 de la ONU.
- Ficha de la ciudad al pasar el ratón por su punto o su nombre, y panel al hacer clic, con su
  población, el año y la fuente del dato y un botón para ver la ficha de su país.
- Hoja de ruta: apartado «Ajustes tras la prueba» en cada fase, para lo que el jugador pide
  cambiar después de probarla.

## 0.5.0 - 2026-11-12

Fase 4 · Mapa: selección, nombres y sonido.

### Añadido

- Al pasar el ratón, el país se resalta y aparece una ficha con su bandera, su capital, su
  población y su PIB por habitante. Con un clic queda seleccionado y se abre un panel a la
  derecha con sus datos clave de 2010 (los estimados, con asterisco). Escape o un clic en el mar
  quitan la selección. Los microestados (Vaticano, Mónaco, Singapur…) se señalan por su punto.
- Cada país tiene siempre el mismo color y nunca el de un vecino, con una paleta nueva de ocho
  tonos bien distintos.
- Nombres de los países que aparecen según el zoom (primero los grandes) sin pisarse; los de
  las islas y países pequeños, debajo de su contorno al acercarse.
- Capitales de 2010 (Buyumbura en Burundi, Sujumi en Abjasia…) y ciudades principales al
  acercarse, con un script nuevo (`scripts/datos/13-ciudades.ts`) que usa Natural Earth y,
  para las capitales que faltan, Wikidata.
- Motor de sonido con Web Audio y efectos de interfaz sintetizados: seleccionar, quitar la
  selección, abrir un panel y pulsar un botón. Empieza con el primer clic o la primera tecla.
- Botón de silencio junto a «Volver» y tecla M en el mapa; silencio y volumen de los efectos en
  Ajustes.
- Pulso dorado al seleccionar un país (sin animación si el dispositivo pide reducir el
  movimiento).
- Galería audiovisual: paleta del mapa político y botones para escuchar los sonidos.

## 0.4.1 - 2026-11-12

### Corregido

- El medidor de rendimiento del mapa no se veía si no se añadía `?fps` a la dirección, y en
  algunos navegadores quedaba tapado por la barra inferior. Ahora se activa en Ajustes o con la
  tecla F en el mapa, se recuerda en el navegador y está arriba a la derecha.

## 0.4.0 - 2026-11-12

Fase 3 · Mapa: dibujo, relieve y navegación.

### Añadido

- Mapa del mundo de 2010 a pantalla completa en Canvas con la proyección Miller, abierto desde
  «Explorar el mapa» en la pantalla de inicio.
- Navegación: arrastrar, pellizcar y doble toque en el móvil; rueda y doble clic en el PC;
  flechas y +/− en el teclado. Límites arriba y abajo y vuelta continua este-oeste.
- Relieve sombreado y fondo oceánico de Natural Earth reproyectados a Miller, en teselas que se
  descargan según el zoom (1,8 MB en total).
- Ríos y lagos de Natural Earth: los grandes desde lejos y los demás al acercarse.
- Paleta de colores de mapa político, zoom animado e inercia al soltar (se desactivan si el
  dispositivo pide reducir el movimiento).
- Medidor de rendimiento con `?fps` al final de la dirección.

### Diseño

- Decisiones del jugador: mapa grande, plano y rectangular (proyección Miller), con vuelta
  este-oeste, vivo (relieve, ríos, detalle) y con modos de mapa con leyenda.

## 0.3.0 - 2026-11-12

Fase 2 · Mapa: fronteras y territorios de 2010.

### Añadido

- Fronteras del 1 de enero de 2010 a partir de Natural Earth 1:10m (`scripts/datos/09-fronteras.ts`),
  con las correcciones de `scripts/datos/manual/mapa-2010.json`: Sudán unido, Crimea dentro de
  Ucrania, Abjasia, Osetia del Sur, Transnistria y el Sáhara Occidental como territorios propios,
  Antillas Neerlandesas e Islas del Canal unidas.
- Mapa en TopoJSON en dos niveles: «mundo» (340 KB) para el móvil y «detalle» (926 KB) para
  acercarse. Los microestados conservan su forma.
- 21 territorios dependientes jugables (Hong Kong, Macao, Puerto Rico, Groenlandia, Islas Feroe…),
  cada uno con su país soberano, y las Antillas Neerlandesas tal como eran en 2010.
- Vista previa del mapa de 2010 en la galería audiovisual y banderas de los territorios nuevos.

### Cambiado

- Jugables también Abjasia, Osetia del Sur, Transnistria, Somalilandia y Chipre del Norte.
- Hoja de ruta dividida en 108 fases cortas de 2 a 4 tareas, una versión cada una.
- 3D solo donde sea posible y necesario para el juego (sin globo 3D).

## 0.2.0 - 2026-11-11

Fase 1 · Datos reales de 2010.

### Añadido

- Datos reales de partida de 202 países y territorios a 1 de enero de 2010 (193 Estados y 9
  territorios de estatus especial) en `public/data/paises-2010.json`: 62 campos de demografía,
  economía, Estado, sociedad, energía, emisiones y recursos naturales.
- Scripts reproducibles en `scripts/datos/` que descargan el Banco Mundial, el FMI, Our World in
  Data y Wikidata, unen las fuentes y validan el resultado (`npm run datos`).
- Cada valor indica su fuente y su año. Los que faltan se estiman por región y nivel de renta y
  quedan marcados como estimados.
- Informe de cobertura (`docs/datos-cobertura.md`) y créditos (`docs/creditos.md`).
- Banderas de todos los países tal como eran en 2010 e iconos de los indicadores.
- Galería audiovisual (`/galeria/`), enlazada desde la Hoja de ruta.

### Diseño

- Contenido audiovisual en todas las fases (GDD, sección 7.1, y regla 19). El 3D se permite en
  componentes complementarios; el mapa de juego sigue en 2D.

## 0.1.1 - 2026-11-11

### Corregido

- Los avisos enviados con «Reportar fallo / sugerencia» llegaban sin la versión del juego: GitHub
  cargaba la plantilla e ignoraba el texto ya rellenado (issue n.º 3).
- Las plantillas de issue llevaban una pista oculta que, al escribir desde el móvil, podía esconder
  el resto del aviso. Se ha quitado.

### Añadido

- La hoja de reporte muestra los datos del juego que se añaden al aviso y permite copiarlos, por si
  GitHub abre el formulario sin ellos.

## 0.1.0 - 2026-11-11

Fase 0 · Cimientos del proyecto.

### Añadido

- Proyecto con Vite, TypeScript y Vitest, con ESLint y Prettier.
- Estructura de carpetas del documento de diseño y `CLAUDE.md` con las reglas de trabajo.
- `roadmap.json` con las 9 etapas, las 51 fases, el lanzamiento y las ampliaciones, y su esquema.
- Publicación automática en GitHub Pages con GitHub Actions en cada cambio en `main`.
- Web independiente de la Hoja de ruta (`/hoja-de-ruta/`): etapas y fases desplegables, estado de
  cada tarea, última sesión, ideas pendientes e historial. Se actualiza sola cada 2 minutos.
- Pantalla de inicio del juego con la versión, el acceso a la Hoja de ruta y los Ajustes.
- Botón «Reportar fallo / sugerencia» y plantillas de issue (`fallo`, `idea`, `datos`).
- Aviso de «versión nueva disponible» compartido entre el juego y la Hoja de ruta.
