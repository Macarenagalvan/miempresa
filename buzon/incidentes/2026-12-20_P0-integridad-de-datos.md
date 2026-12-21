# Incidente P0 · Integridad de datos · resumen semanal del 20/12/2026

- **Abierto por:** Maca, 21/12/2026 08:47 (hora de Italia).
- **Severidad:** P0 (crítico). Un informe operativo afirmó un hecho falso ("los robots no hicieron operaciones") y le dijo a Maca que no tenía nada que hacer, sin tener datos actuales.
- **Estado:** corrección estructural implementada y probada. Queda pendiente un bloqueo de permisos del Operador (ver "Pendiente").
- Horas en hora de Italia salvo que diga "servidor" (servidor de Vantage = Nueva York + 7 h = Italia + 1 h).

## 1. Qué pasó, en una línea

El Coordinador leyó una copia vieja del edificio (datos hasta el miércoles 16/12 a las 12:55, antes de que abriera Nueva York), no encontró operaciones en esa copia y escribió "esta semana no hizo operaciones" y "Te toca: nada". En realidad los tres robots hicieron 7 operaciones entre el miércoles 16 y el viernes 18.

## 2. Secuencia completa

| Cuándo (Italia) | Quién | Qué pasó | Fuente que usó |
|---|---|---|---|
| mar 15/12 10:20 | Operador (tarea vieja, antes de la mudanza al proyecto) | Última vez que el Operador leyó los logs de MT5. Bitácora `operador_2026-12-14.md`: ALERTA por 2 días sin datos (vie 11 y lun 14). | `MQL5\Files\RGM_*_log.csv` |
| mié 16/12 13:07 | Sesión manual | Se publica `torre.js` en el edificio. Su último dato es el arranque de los robots del 16/12 a las 13:55 servidor (12:55 Italia). Dice `generado: 16/12/2026`, que es la fecha en que se corrió el script, no la del último dato. | logs de MT5 de esa mañana |
| mié 16/12 13:44 | Mudanza al proyecto | Las tareas programadas se recrean. El Operador queda programado **solo los viernes 22:51**, aunque sus instrucciones dicen "cada día hábil". | — |
| mié 16 a vie 18/12 | Robots | 7 operaciones reales (detalle en la sección 5). | — |
| vie 18/12 22:51 | Operador | El modo automático bloquea el pedido de permiso para leer las carpetas. No puede leer MT5. Publica solo `equipo.js`, que muestra al Operador como **"ok"**, y le manda a Maca un aviso ⚠️. `torre.js` queda como estaba el 16/12. | ninguna (sin permiso) |
| dom 20/12 21:13 | Coordinador | Lee `torre.js` (única fuente de robots que tiene). Escribe que los datos llegan "solo hasta el miércoles 16/12" y, en la misma frase, que cada robot "esta semana no hizo operaciones", "No hubo errores" y "Te toca: nada". No lee el aviso del Operador del viernes: no está entre sus fuentes. | `torre.js` del edificio |
| lun 21/12 08:19 | Maca | "pero si hicieron operaciones". | — |
| lun 21/12 08:19–08:25 | Coordinador | Admite el error, pide conectar la compu, Maca toca "conectar", lee los logs y corrige: 7 operaciones. Pero vuelve a cerrar con "No hubo errores" y "No tenés nada que hacer", aunque el Operador sigue sin permiso y el diario de MT5 tiene un aviso `[invalid request]` del 16/12. | `MQL5\Files\RGM_*_log.csv` (solo lectura, con permiso dado en ese hilo) |
| lun 21/12 08:47 | Maca | Abre este incidente. | — |

## 3. Fuentes y su última actualización

| Fuente | Quién la usó | Última actualización real | Estado el 20/12 21:13 |
|---|---|---|---|
| Edificio, `torre.js` (artifact) | Coordinador | Publicado 16/12 13:07; último dato 16/12 13:55 servidor | 🟠 DESACTUALIZADO |
| Edificio, `equipo.js` (artifact) | Coordinador, Maca | 18/12 22:52 | 🟡 dice "ok" pero solo significa que la tarea arrancó |
| Logs de los robots `MQL5\Files\RGM_*_log.csv` | Operador (no pudo), Coordinador el 21/12 | 18/12 22:59 servidor (Zona de ruido, cierre del día) | 🔴 para el Operador (sin permiso); accesibles solo desde el hilo donde Maca tocó "conectar" |
| Diario del terminal MT5 `logs\AAAAMMDD.log` | Nadie (hasta esta auditoría) | 19/12 01:09 | no se consultaba |
| Memoria del Operador `estado_operador.json` | Operador | 15/12 10:20 | 🟠 |

## 4. Por qué la ausencia de datos se leyó como cero operaciones (causa raíz)

1. **No había ninguna regla que lo impidiera, solo una frase en las instrucciones.** El Coordinador tenía escrito "si `generado` es anterior al viernes, decí hasta qué fecha llegan los datos". Lo dijo, y aun así escribió "no hizo operaciones". Una instrucción en texto no alcanza: el modelo cumplió la letra y sacó la conclusión equivocada. Hacía falta un control automático que **bloquee** el informe.
2. **Los generadores escriben "cero" cuando no tienen datos.** `gen_torre.py` pone `resultado: "sin operaciones"` a cualquier robot sin operaciones en los logs que recibe, sin saber si esos logs están completos. Y `generado` es la fecha de hoy, no la del último dato, así que un edificio armado con logs viejos parece nuevo.
3. **Una sola fuente, secundaria y sin contraste.** El Coordinador trabaja 100 % en la nube y su única fuente de robots es una copia (`torre.js`). No tenía forma de ver los logs ni el diario de MT5, ni de comparar con lo que dijo el Operador.
4. **La falla del Operador no viajó.** El viernes el Operador no pudo leer MT5, pero el piso EQUIPO lo mostró como "ok" (el estado sale de "la tarea arrancó", no de "pudo leer sus datos") y `torre.js` no llevaba ningún sello que dijera "esto no se actualizó". Su aviso ⚠️ le llegó a Maca, no al Coordinador.
5. **El Operador corre una vez por semana.** Desde la mudanza del 16/12 corre solo los viernes. Si el viernes falla, la semana entera queda sin datos.
6. **Errores de lectura que habrían dado cero aunque los datos fueran nuevos.** `gen_torre.py` no entiende el formato de Barrido + FVG (`ORDEN_COMPRA` → `LLENADA` → `SALIDA`): con los logs al día igual muestra "sin operaciones" y la alerta "Sin operaciones todavía: Barrido + FVG". Y `gen_equipo.py` solo reconocía comentarios del auditor que empiezan con "Auditor RGM ALGO", no los que empiezan con "VEREDICTO DEL AUDITOR": por eso el piso EQUIPO decía "auditor: sin revisar" mientras el Coordinador informaba un veredicto 🟡. Es otra contradicción entre fuentes.

## 5. Las siete operaciones, verificadas contra MT5

Fuente del informe corregido: `MQL5\Files\RGM_*_log.csv` (lo que anota cada robot). Contraste: diario propio del terminal MT5 (`logs\20261216.log` a `20261218.log`), que es independiente del robot y registra cada ejecución con su número de deal. Las 7 operaciones coinciden en lado, lotes, precio y hora (14 ejecuciones, 0 diferencias). Los resultados del informe corregido eran correctos.

| Robot | Día | Lado | Lotes | Entrada (deal) | Salida (deal) | Puntos |
|---|---|---|---|---|---|---|
| Barrido + FVG | mié 16 | compra | 0,1 | 26063,02 (#2022454637) | 25922,26 stop (#2022767839) | −140,76 |
| Zona de ruido | mié 16 | compra | 0,1 | 26375,07 (#2023710564) | 26317,02 cierre (#2023801389) | −58,05 |
| Vela grande 15m | jue 17 | compra | 0,3 | 26927,57 (#2027401562) | 27269,77 cierre (#2028896713) | +342,20 |
| Zona de ruido | jue 17 | compra | 0,1 | 27035,82 (#2027495488) | 27425,72 cierre (#2028812801) | +389,90 |
| Vela grande 15m | vie 18 | compra | 0,3 | 27445,82 (#2032057751) | 27391,13 stop (#2032129206) | −54,69 |
| Barrido + FVG | vie 18 | venta | 0,3 | 27431,27 (#2032292355) | 27501,03 stop (#2032306015) | −69,76 |
| Zona de ruido | vie 18 | compra | 0,1 | 27699,82 (#2032579784) | 27853,02 cierre (#2033231044) | +153,20 |

Totales de la semana: Vela grande 2 op. (1 ganada) +287,51 · Zona de ruido 3 op. (2 ganadas) +485,05 · Barrido + FVG 2 op. (0 ganadas) −210,52.

Otros hallazgos de la verificación:
- **Lunes 14/12:** ningún robot ni el diario de MT5 tienen registros. MT5 no estuvo abierto; ese día no se puede verificar nada.
- **16/12 18:02 servidor:** el diario tiene `failed cancel order ... [Invalid request]` de Barrido + FVG. Fue el robot intentando cancelar la orden del stop justo cuando el stop se ejecutaba; la salida quedó bien. No es grave, pero "no hubo errores" no era cierto sin mirarlo.
- **Semanas anteriores (03–10/12):** los robots v1.00 anotaban el precio de la señal, no el de ejecución. Diferencias de hasta 12,35 puntos por operación (Vela grande del 07/12: robot 26527,8, MT5 26540,15). Los totales viejos del edificio son aproximados.
- **Filas repetidas:** el log de Vela grande tiene 4 salidas `SALIDA_STOP` (07, 09 y 10/12) escritas dos veces y fuera de orden: la versión 1.20 las volvió a anotar al arrancar. Si alguien cuenta filas, duplica operaciones.
- **09/12 21:37 servidor:** la salida por stop de la venta de 0,3 lotes de Vela grande no aparece en el diario porque MT5 ya estaba cerrado. El stop lo ejecutó el servidor. Esa salida no se puede contrastar con el diario; haría falta el historial de la cuenta.

## 6. Por qué el Operador sigue pidiendo acceso mientras el Coordinador informa resultados

El permiso para leer carpetas de la compu vale **para un hilo**, no para todo el proyecto. El lunes a las 08:24 Maca tocó "conectar" en el hilo del Coordinador, y esa conexión solo sirve ahí. La tarea programada del Operador corre sola, de noche, en su propio hilo y en modo automático. No tiene carpetas asignadas, y cuando pide permiso no hay nadie para aprobarlo, así que el pedido se bloquea. Por eso el viernes el Operador no pudo leer nada, y el lunes el Coordinador sí pudo.

## 7. ¿Otros informes tuvieron el mismo error?

- **Resumen del 13/12:** avisó que faltaban datos ("del viernes 11 no hay datos, porque el edificio no se actualizó desde el 10/12"), pero igual comparó con lo esperado: "Zona de ruido 2 operaciones, cuando se esperaban 5–6", y pidió dejar MT5 abierto porque "operó menos de lo esperado". Es el mismo error en versión leve, porque juzgó con una semana incompleta. Sus puntos salían de los precios de la señal (Zona +313; con precios de ejecución +323,1).
- **Bitácoras diarias del Operador (03–14/12):** manejaron bien la falta de datos (ALERTA cuando un día no había registros, "no se puede saber" cuando faltaba una salida). Usaban precios del log del robot, no de ejecución.
- **Corrección del 21/12 08:25:** los números estaban bien, pero repitió "No hubo errores" y "No tenés nada que hacer" sin verificarlo.
- **Piso EQUIPO del edificio:** mostró "Operador ok" el 18/12 sin datos, y "Auditor: sin revisar" con veredictos ya publicados.
- No pude leer el resumen del 06/12: no aparece entre las sesiones disponibles.

## 8. Corrección estructural

Protocolo obligatorio: [`buzon/PROTOCOLO-INTEGRIDAD.md`](../PROTOCOLO-INTEGRIDAD.md). Herramienta: [`herramientas/integridad/`](../../herramientas/integridad/).

1. **Estados 🟢 VERIFICADO / 🟡 PARCIAL / 🟠 DESACTUALIZADO / 🔴 NO VERIFICABLE**, calculados por código y no por criterio del agente. Un informe no puede tener un estado mejor que sus fuentes.
2. **La ausencia de datos nunca es cero.** Si la fuente no está 🟢 o 🟡, el conteo es `null` ("SIN DATO"). El validador rechaza "no hizo operaciones", "sin errores", "nada que hacer" y similares si los datos no están 🟢.
3. **Bloque de integridad obligatorio** al principio de todo informe operativo: fuente primaria, última actualización, período verificado, conexión, estado, evidencia (archivo + sha256 o número de deal) y limitaciones.
4. **Contraste con una segunda fuente:** cada operación del log del robot se busca en el diario del terminal MT5. Sin contraste, el estado es como máximo 🟡.
5. **Frescura por contenido, no por fecha de archivo:** la última actualización es el último evento escrito, no la hora en que se generó o copió el archivo.
6. **El edificio queda sellado:** `torre.js` lleva un bloque `integridad`. Si los datos no están verificados, cada robot dice "SIN DATO desde …" en vez de "sin operaciones". `generado` pasa a ser la hora del último dato.
7. **Semáforo visible en RGM Virtual Headquarters:** se calcula en el navegador, así que aunque el Operador no corra, el edificio se pone 🟠 solo cuando sus datos quedan viejos. Nunca muestra verde sin sello del Operador.
8. **Piso EQUIPO honesto:** el Operador aparece "sin datos" si no pudo verificar, y se reconocen los dos formatos de veredicto del auditor.

## 9. Pruebas

`python3 -m unittest discover -s herramientas/integridad/tests -v` (36 pruebas) y `node herramientas/integridad/tests/test_banner.js` (10 pruebas), con los logs y el diario reales de MT5 (número de cuenta anonimizado).

| Escenario | Qué se simula | Resultado esperado y obtenido |
|---|---|---|
| Reproducción del incidente | `torre.js` del 16/12 leído el domingo 20/12 | 🟠 DESACTUALIZADO, conteos SIN DATO; el texto del resumen del 20/12 es **rechazado** con 11 errores |
| Datos obsoletos | logs cortados el miércoles; sello verde visto una semana después | 🟠, sin números |
| Día sin registro | lunes 14/12 sin MT5 | 🟡 PARCIAL con la limitación "lun 14/12" |
| Permisos insuficientes | Operador sin permiso | 🔴, "sin operaciones" rechazado, no se puede declarar 🟢 |
| Desconexión | compu apagada, carpeta vacía, edificio ilegible | 🔴, nunca 0 |
| Discrepancias entre fuentes | precios v1.00 contra el diario de MT5 (semana 07–11/12) | 7 alertas de discrepancia, no 🟢 |
| Informe sin evidencia | fuentes sin evidencia, sin fuente, estado inflado, cada campo faltante | rechazado |
| Contradicciones entre agentes | Coordinador 0 vs Operador 2; "conectado" vs "sin permiso"; EQUIPO "ok" vs Operador 🔴 | alerta |
| Operaciones omitidas | MT5 ejecutó y el robot no anotó; el robot anotó y MT5 no ejecutó | alerta |
| Operaciones duplicadas | filas repetidas reales de Vela grande; deal repetido en el diario | se cuentan una vez + alerta |
| Contradicción del generador | `gen_torre.py` dice "sin operaciones" para Barrido + FVG | el sello lo corrige y deja la alerta |
| Control positivo | semana 15–18/12 completa y contrastada | 🟢 con 7 operaciones y sus 14 deals |

## 10. Pendiente

- **Permiso del Operador (bloqueo real).** Mientras la tarea programada del Operador no pueda leer `MQL5\Files`, `MQL5\Logs`, `logs` y `RGM-ALGO-work`, va a seguir en 🔴 cada viernes. Ahora el sistema lo dice en vez de esconderlo, pero para volver a tener datos hace falta que Maca apruebe ese acceso para la tarea. Lo puede hacer desde la app de escritorio en el hilo del Operador, o con una sesión de Control remoto.
- **Frecuencia del Operador:** sigue siendo solo los viernes. Con el semáforo ya no engaña, pero una falla deja la semana entera sin datos.
- `gen_torre.py` (en la compu de Maca, fuera del repo) sigue sin entender `ORDEN/LLENADA`. Lo compensa el sello (`sellar-torre`); conviene corregirlo en la próxima intervención en esa carpeta.
