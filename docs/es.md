# Orizo Avignon

## Presentación

Esta integración trae la **red Orizo** a Gladys: el tranvía y los autobuses del Grand Avignon. Da las **próximas salidas, corregidas en tiempo real, con su retraso**, en las paradas que elijas (tres en el formulario, hasta 10 más con un botón), filtradas por línea y por dirección. Cada parada se convierte en un dispositivo para mostrar en un panel y usar en escenas.

Los datos proceden de los **datos abiertos oficiales de Orizo** (publicados por el Grand Avignon) bajo la Licence Ouverte 2.0 (Etalab): sin cuenta ni clave que crear. El **horario** (GTFS) se comprueba una vez al día, solo se vuelve a descargar cuando se publica un archivo nuevo, y la integración lo guarda. El **tiempo real** (GTFS-RT) de toda la red se lee en **una sola petición para todas las paradas seguidas**, cada minuto por defecto (cada 10 minutos cuando ninguna parada anuncia nada en la próxima media hora, de noche).

Orizo da la **hora estimada de sus servicios para aproximadamente la próxima hora**: una hora estimada con un retraso para las paradas que el vehículo ya ha alcanzado; las paradas siguientes llegan a su hora teórica sin retraso, y la integración les traslada el último retraso conocido. Un servicio que aún no ha empezado conserva su **horario teórico**, marcado «(teórico)». Los **servicios suprimidos** y las **paradas no servidas** se indican cuando Orizo los envía; un tranvía o autobús que ya pasó deja de anunciarse, aunque fuera adelantado.

Orizo **no publica avisos de tráfico** en sus datos abiertos: por eso la integración no muestra ninguno. Los mensajes de incidencias siguen en [orizo.fr](https://www.orizo.fr/).

Es una integración **cloud**: solo contacta `data.gouv.fr` y `api.maas-fr.cityway.fr` (horario y tiempo real). Nada más sale de tu red.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Nada más: los datos abiertos de Orizo no piden cuenta.

## Configuración

| Campo                   | Qué escribir                                                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Parada 1, 2, 3          | El nombre de la parada tal como aparece en ella («Gare Centre», «Porte de l'Oulle») o el identificador de un andén («1932»). |
| Línea                   | Solo esta línea: «T1», «C2», «4», «CZI», «BAL». Vacío: todas las líneas de la parada.                                        |
| Dirección               | Solo los destinos que contienen estas palabras: «St Roch», «Hôpital \| Buld'Air». Vacío: ambos sentidos.                     |
| Lectura del tiempo real | Cada 30 segundos, cada minuto, cada 2 minutos o cada 5 minutos.                                                              |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas. Los nombres de paradas y los destinos quedan en francés.    |

Una parada reúne los andenes de un mismo nombre a menos de 500 m: «Gare Centre» da el tranvía y los autobuses de ambos sentidos. Un mismo nombre en varios lugares da varias paradas («Centre» existe en varios pueblos): sus líneas las distinguen. El botón **Buscar una parada** da las paradas que contienen unas palabras, con los identificadores de sus andenes y sus líneas («Gare Centre [1932, 1933, 9017, 9018] → T1, C2, 4, 9, 11, CZR»). Unas palabras bastan cuando una sola parada las contiene. **Probar la conexión** vuelve a pedir el horario y lee al momento cada parada.

Una línea se escribe como en el vehículo: «T1» (o simplemente «tram»), «C2» y «C3» (los Chron’hop), «4» a «30», «BAL» (la Baladine), «CZI» y «CZR» (las lanzaderas Cityzen), «P1», «NM», las escolares («A2», «E1», «S1»…). La línea 4 está escrita «04» en el horario: «4», «04» o «ligne 4» la encuentran. Orizo no publica ninguna línea a demanda en sus datos abiertos.

Más paradas que las tres del formulario (casa, trabajo, colegio…): **Añadir una parada** usa los mismos tres campos — parada, línea, dirección — y sigue hasta 10 paradas más. **Listar las paradas** muestra todas las paradas seguidas, numeradas; **Quitar una parada** usa ese número (o el nombre). Las paradas añadidas se guardan en la configuración de Gladys, y por tanto en sus copias de seguridad.

## Uso

### Dispositivos

En la pestaña **Descubrir**, crea los dispositivos que quieras: **Orizo \<parada\>**, por ejemplo «Orizo Gare Centre (T1 → St Roch)», con la próxima salida en texto («T1 → St Roch · 3 min (+1 min de retraso)»), la espera de la próxima salida y de la siguiente (minutos), y el retraso de la próxima (minutos, publicado solo cuando se sigue en tiempo real).

De noche, sin salida en las tres próximas horas, el dispositivo da la primera salida de la mañana.

### Widget del panel

![El widget de las salidas Orizo en Gare Centre (ilustración generada, no una captura de pantalla)](https://raw.githubusercontent.com/William-De71/gladys-orizo-avignon/main/docs/assets/widgets.es.png)

**Salidas en Aviñón**: las próximas salidas de una parada, en compacto. Una fila por línea y destino, con sus dos próximas salidas, cada una con su unidad («2 min · 17 min»; la hora a partir de una hora de espera: «23:55 · 00:05»). Una salida de otro día indica su día («mañana 05:59») y se muestra entonces sola. Los servicios suprimidos en la hora y las paradas no servidas se muestran («7 min · suprimido 18:58 · 22 min») y ponen la fila en naranja, como un retraso de 5 minutos o más. Cuando una fila es demasiado larga, primero se quita la salida siguiente a la próxima, luego las supresiones: la próxima salida siempre queda. El ajuste **Trayectos mostrados** fija el número de filas. Elige una parada seguida, o escribe cualquier parada (y una línea) en los ajustes del widget. Con **Varias paradas**, un widget muestra varios dispositivos de parada: los de una misma parada se reúnen bajo su nombre; para paradas distintas, cada parada empieza con una fila con su nombre.

### Escenas

Disparadores, una vez por cambio (la primera lectura sirve solo de referencia):

- **Orizo: salida próxima**: una salida de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, contados sobre su estimación en tiempo real.
- **Orizo: salida suprimida**: un servicio de la próxima hora en una parada seguida se suprime, o no sirve la parada (desvío).

Cada uno da una frase lista, `{{triggerEvent.data.summary}}`, y sus valores (línea, destino, hora, retraso…). La acción **Orizo: próximas salidas** devuelve el mismo tipo de valores, para ponerlos en un mensaje o probarlos en una condición.

Ejemplos:

- Cuando el T1 hacia St Roch sale de Gare Centre dentro de 10 minutos → poner en verde la lámpara de la entrada.
- Cuando se suprime una salida de tu parada → enviar el resumen a tu teléfono antes de salir.
- Cada día laborable a las 7:30 → leer las próximas salidas de tu parada y hacer que las anuncie el altavoz de la cocina.

### Transporte

Solo cloud: los datos vienen de internet. El horario una vez al día, el tiempo real de toda la red en una petición.

## Solución de problemas

- **«Desconocido o ambiguo»**: usa **Buscar una parada** y copia el nombre exacto o un identificador de andén; para una línea, su nombre como en el vehículo («T1», «C2», «4», «CZI»).
- **«(teórico)» tras una salida**: el servicio aún no se sigue en tiempo real (Orizo envía aproximadamente la próxima hora, y un servicio que aún no ha empezado conserva su horario teórico); la hora es la del horario.
- **Ninguna salida en la dirección escrita**: los destinos son las últimas paradas de los servicios («St Roch», «St Chamand», «Hôpital», «Buld'Air», «P+R Agroparc», «Avignon TGV»); vacía la dirección para verlos todos.
- **Sin avisos de tráfico**: Orizo no los publica en sus datos abiertos; consulta orizo.fr.
- **«Los datos abiertos de Orizo no responden»**: la integración lo vuelve a intentar en cada lectura; mientras tanto, las salidas vienen del horario guardado.
- **Para avisar de un problema**: pulsa **Diagnóstico** y copia las líneas que empiezan por «Orizo diagnostic» de la pestaña Registros en una issue de GitHub o una respuesta en el foro, con las versiones de Gladys y de la integración.
