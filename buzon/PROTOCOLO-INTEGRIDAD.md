# Protocolo obligatorio de integridad de datos · RGM ALGO

Vigente desde el 21/12/2026 (incidente P0, ver [`incidentes/2026-12-20_P0-integridad-de-datos.md`](incidentes/2026-12-20_P0-integridad-de-datos.md)).
Aplica a **todos los agentes** (Operador, Coordinador, Datos, Backtester, Investigador) y a cualquier chat que informe sobre los robots, los datos o el estado de RGM ALGO.

## Regla de oro

**La ausencia de datos jamás es cero.** Si una fuente no se pudo leer, está vieja o no tiene evidencia, se escribe **SIN DATO**. Nunca "sin operaciones", "0 operaciones", "no hubo errores", "sin incidentes", "todo normal" ni "no tenés nada que hacer".

## Estados

| Estado | Cuándo |
|---|---|
| 🟢 VERIFICADO | Datos actuales, completos para todo el período y contrastados con una segunda fuente independiente (logs del robot contra el diario de MT5), sin diferencias. |
| 🟡 PARCIAL | Hay datos actuales, pero falta algo: días hábiles sin registro, sin contraste, diferencias entre fuentes o filas duplicadas. |
| 🟠 DESACTUALIZADO | El último dato es anterior al final del período pedido. |
| 🔴 NO VERIFICABLE | Sin permiso, compu desconectada, fuente ilegible o sin evidencia. |

El estado lo calcula `herramientas/integridad/rgm_integridad.py`, no el agente. Un informe nunca puede tener un estado mejor que el peor de sus fuentes primarias.

## Qué tiene que tener todo informe operativo

Al principio, antes de cualquier número, el **bloque de integridad** (`rgm_integridad.py bloque integridad.json`):

1. **Fuente primaria:** de dónde salen los números.
2. **Última actualización:** hora del último dato escrito en la fuente, no la hora en que se generó o copió el archivo.
3. **Período efectivamente verificado:** desde y hasta.
4. **Estado de conexión:** `ok`, `sin_permiso`, `desconectada`, `error` o `no_consultada`.
5. **Estado de integridad:** 🟢 🟡 🟠 🔴.
6. **Evidencia verificable:** nombre de archivo + sha256, o números de deal de MT5.
7. **Limitaciones detectadas:** qué no se pudo ver y por qué.

## Qué se puede decir en cada estado

| | 🟢 | 🟡 | 🟠 | 🔴 |
|---|---|---|---|---|
| Números de operaciones y puntos | sí | sí, con la limitación al lado | **no: SIN DATO** | **no: SIN DATO** |
| "0 operaciones", "sin errores" | sí | solo "ninguna anotada en los días con registro" | no | no |
| "Te toca: nada" | sí | no | no | no |
| Qué tiene que hacer Maca | — | lo que falta para llegar a 🟢 | cómo volver a tener datos | cómo dar acceso o conectar |

## Cómo se aplica (paso a paso)

**Operador** (lee la compu):
1. Traer `MQL5\Files\RGM_*_log.csv` y el diario `Terminal\<id>\logs\AAAAMMDD.log` de los días del período.
2. `python3 rgm_integridad.py auditar --logs <logs> --diario <diario> --desde <lunes> --hasta <hoy> --salida integridad.json`. Si no hubo permiso o la compu no respondió: `--conexion-logs sin_permiso` (o `desconectada`), sin `--logs`.
3. `python3 gen_torre.py ...` y después `python3 rgm_integridad.py sellar-torre torre_data.js integridad.json`. **Siempre** se publica `torre.js` sellado, también cuando no hubo acceso (así el edificio muestra 🔴 en vez de quedarse con datos viejos).
4. `python3 gen_equipo.py triggers.json equipo.js integridad.json`.
5. Armar `informe.json` y correr `rgm_integridad.py validar informe.json`. Si falla, se corrige el texto; no se manda nada que no pase.

**Coordinador** (100 % en la nube):
1. Bajar `torre.js` del edificio y correr `rgm_integridad.py auditar-torre --torre torre.js --desde <lunes> --hasta <viernes> --salida integridad.json`.
2. Si sale 🟠 o 🔴: la sección de robots dice SIN DATO desde la fecha del último dato, y "Te toca" explica cómo recuperar los datos. Nunca "nada".
3. `rgm_integridad.py validar informe.json` antes de mandar. Si falla, se corrige.
4. Si dos agentes dicen cosas distintas (por ejemplo, el Operador avisó que no tuvo acceso y el edificio parece normal), se informa la contradicción: `rgm_integridad.py contradicciones a.json b.json`.

**Datos, Backtester e Investigador:** cualquier afirmación sobre datos (frescura, huecos, cantidad de velas, resultados) lleva fuente, última actualización y estado. "No encontré archivos" es 🔴 NO VERIFICABLE, nunca "no hay datos nuevos" ni "todo al día".

## RGM Virtual Headquarters

- Arriba del edificio hay un semáforo (`integridad-banner.js`) que se calcula en el navegador, con el último dato y el sello del Operador. Si el Operador no corre, el semáforo pasa solo a 🟠 cuando los datos quedan viejos.
- El edificio nunca muestra 🟢 sin sello del Operador contrastado con MT5.
- En el piso EQUIPO, "ok" significa que la tarea arrancó. Si el Operador no pudo verificar, aparece "sin datos".

## Controles automáticos

| Control | Dónde | Qué hace |
|---|---|---|
| Datos obsoletos | `estado_fuente`, banner | 🟠 si el último dato es anterior al fin del período |
| Permisos insuficientes | `auditar --conexion-*` | 🔴 y conteos `null` |
| Desconexiones | `auditar`, `auditar-torre` | 🔴 si la compu no responde, la carpeta está vacía o el archivo es ilegible |
| Discrepancias entre fuentes | `contrastar` | cada entrada y salida contra el diario de MT5 (±0,5 pts, ±10 min) |
| Informes sin evidencia | `validar_informe` | rechaza fuentes sin evidencia o sin campos obligatorios |
| Contradicciones entre agentes | `contradicciones` | compara conteos y estados de conexión entre informes |
| Operaciones omitidas | `contrastar`, `reconstruir_operaciones` | deal de MT5 sin robot, robot sin deal, entrada sin salida |
| Operaciones duplicadas | `leer_log_robot`, `leer_diario_mt5` | filas o deals repetidos se cuentan una vez y se avisan |
