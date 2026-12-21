Estado: PROPUESTA

# Reversión del viernes de vencimiento (Third Friday Price Spike)

## Nombre y fuente
- **Paper:** Guido Baltussen (Erasmus / Northern Trust AM), Julian Terstegge (Copenhagen Business School) y Paul Whelan (CUHK), *"The (Equity) Derivative Payoff Bias"*, versión enero 2024. Presentado en AFA y en la conferencia AEA/ASSA 2025.
  - Texto completo (AFA): https://afajof.org/management/viewp.php?n=98196
  - Ficha ASSA 2025: https://www.aeaweb.org/conference/2025/program/paper/N7rsBN2N
  - Nota de prensa (Bloomberg vía Advisor Perspectives, 28/09/2023): https://www.advisorperspectives.com/articles/2023/09/28/sandp-500-options-quirk-mints-billions-stirring-manipulation-talk

## Idea en 2 líneas
El tercer viernes de cada mes vencen las opciones del índice, y se liquidan con el **precio de apertura** de ese viernes. Ese precio sale "inflado": el índice sube de más la noche anterior y **devuelve esa suba durante el viernes** (sobre todo hasta el mediodía). Se vende en la apertura del viernes y se cierra en el día.

## Reglas exactas para programar (las del autor; nada para optimizar)
**Mercado:** NAS100 (CFD Vantage) y MNQ. El paper mide S&P 500 (E-mini) y también Nasdaq-100 (NDX) y Dow.
**Día de operación:** el día de vencimiento mensual de opciones de índice = **tercer viernes del mes**. Si ese viernes es feriado de bolsa en EE.UU. (ej. Viernes Santo 19/04/2019, Juneteenth 19/06/2026), el vencimiento pasa al **jueves anterior** y se opera ese jueves. Unas 12 operaciones por año. Ningún otro día opera.
**Horario:** hora de Nueva York, con cambio de horario incluido.

**Cálculos:**
1. `Cierre_ant` = último precio de la sesión regular anterior (cierre de la vela M1 de 15:59 NY del día hábil previo).
2. `Apertura` = precio de apertura de la vela M1 de 9:30 NY del día de vencimiento.
3. `Noche` = Apertura / Cierre_ant − 1 (solo se registra; ver diagnóstico).

**Entrada:** VENTA a las 9:30 NY (primer precio disponible de la vela de 9:30; en la simulación, apertura de esa vela + costos).
**Stop:** ninguno (el autor no usa). Se mide la excursión adversa y la pérdida máxima real.
**Objetivo:** ninguno.
**Salida por tiempo:** se cierra a las **16:00 NY** (cierre de la vela 15:59), igual que la estrategia del autor (venta apertura → cierre del viernes). En sesiones reducidas, 10 min antes del cierre real.
**Tamaño:** como no hay stop, exposición fija por volatilidad: tamaño tal que una pérdida de **1 × ATR14 diario** (ATR de Wilder sobre velas diarias RTH, solo días anteriores) = **0,5 % del capital**, con tope de apalancamiento 2×, redondeando hacia abajo al lote/contrato mínimo y comprobando margen.

**Especificación que se juzga (congelada):** la de arriba (venta 9:30 → 16:00 todos los días de vencimiento, sin filtro).
**Diagnósticos prefijados (se reportan, NO se elige ganador después):**
- B: igual pero solo si `Noche` > 0 (el paper muestra que la reversión aparece cuando la noche fue positiva).
- C: igual que A pero cierre a las 12:00 NY (el paper dice que la suba "se revierte completa hacia el mediodía").
- Control "otros viernes": la misma venta 9:30 → 16:00 en todos los viernes que **no** son de vencimiento (el paper la usa como comparación: debería dar ≈ 0 o negativo).
- Vencimientos trimestrales (marzo, junio, septiembre, diciembre) vs. el resto, por separado.

**Ejecución y datos:** M1 OHLC no tiene primer tick ni bid/ask real: simulación aproximada conservadora (fill a la apertura de la vela + spread variable del CFD, o 1,1 pts fijo si no hay datos, + 0,5 pts de deslizamiento por lado; la apertura de las 9:30 suele tener spread más ancho, así que también se reporta con 2 pts por lado). MNQ con comisión real y rollover (en marzo/junio/sept/dic el vencimiento cae en la semana del rollover: usar el contrato con más volumen ese día). Antes de probar, verificar que la vela de 9:30 de Vantage coincide con la apertura real de NY (horario de verano incluido).

## Qué evidencia hay
- **Resultados del autor (2003–2021):** el precio de liquidación del viernes queda en promedio **+18,5 pb** sobre el cierre del jueves (contra +2,3 pb en días normales). En el E-mini S&P la noche sube ~14 pb (t = 3,5) y el viernes de la apertura al cierre baja ~**−13 pb** (t = −2,4); en vencimientos trimestrales la bajada es ~−37 pb, en los otros meses ~−6 pb.
- **Estrategia del autor con costos:** comprar E-mini al cierre del jueves, darla vuelta a venta en la apertura del viernes y cerrar al cierre: **+24 pb netos por vencimiento (t = 3,5)**, Sharpe neto ~0,8, positiva en **16 de 19 años**; la misma operación en días que no son de vencimiento da −3 pb. (Ojo: RGM solo puede usar la **pata de venta del viernes**, porque no se dejan posiciones de noche.)
- **Nasdaq-100:** el paper encuentra lo mismo en NDX (noche ~+14 pb y reversión de tamaño parecido antes del mediodía), aunque NDX no usa el mismo precio de apertura que el S&P: eso descarta que sea un detalle técnico del S&P.
- La reversión aparece cuando la noche fue **positiva** (64 % de los casos); con noche negativa no hay reversión.
- **Explicación del autor:** cobertura de los creadores de mercado de opciones (el "charm", cambio del delta a medida que se acerca el vencimiento); la prensa también habló de posible manipulación de la apertura.

**Puntos débiles (importantes):**
- **Pocas operaciones:** ~12 por año → unas 95 en NAS100 2019–nov 2026 y ~35 en MNQ. La prueba de azar va a tener poco poder; un resultado flojo puede ser solo ruido.
- **No encontré réplica independiente** publicada (busqué en Quantpedia, QuantConnect, SSRN). Es un working paper, no lo encontré publicado en revista todavía.
- El paper termina en **2021**. Desde 2022 explotaron las opciones de vencimiento diario (0DTE) y los vencimientos de la tarde: el efecto podría haber cambiado. Lo bueno: 2022–2026 es una prueba fuera de muestra real para el autor.
- La pata del viernes sola (sin la noche) es **más chica** que la estrategia completa del autor: ~−13 pb de media en el S&P. En NAS100 (~26.000 pts) eso son ~35 pts de media por operación, contra ~2–3 pts de costos: alcanza en promedio, pero el día tiene mucho ruido (desvío de un día entero).
- Sin stop: un viernes con noticia fuerte puede dar una pérdida grande. Se mide aparte.
- Los meses "no trimestrales" casi no aportan (~−6 pb): la ganancia puede depender de 4 días por año.

## Por qué podría funcionar
- Del otro lado están los creadores de mercado de opciones que tienen que cubrirse antes de la liquidación (y quien empuja el precio de apertura para cobrar las opciones). Una vez fijado el precio de liquidación, esa presión desaparece y el precio vuelve.
- No desapareció porque se da pocas veces al año, en un horario puntual, y para un fondo grande el retorno total es chico; además el precio de liquidación lo fija una subasta que no es fácil de arbitrar.

## Criterios GO / NO-GO (fijados antes de probar)
- PF neto ≥ 1,10.
- Positiva en la mayoría de los años.
- Le gana a un control con dirección al azar en los mismos días y horarios (p < 0,05).
- Con costos ×2: PF ≥ 1,0.
- Sigue positiva sin las 10 mejores operaciones.
- Caída máxima dentro del 20 % con el riesgo que se usaría (0,5 % por ATR).
- Extra RGM por la poca muestra: con menos de 60 operaciones en NAS100 el resultado se informa como "muestra insuficiente", no como GO.

## Datos con los que se probaría
- NAS100 M1 Vantage 2019–nov 2026: 2019–2021 se solapa con el paper; **2022–nov 2026 es fuera de muestra** y se reporta aparte.
- MNQ 2024–nov 2026, por separado.
- La reserva desde el 01/12/2026 **no se toca**.

## Ya probado en RGM
No encontré nada igual en torre.js (rondas 1–27 y archivo) ni en el buzón: es una familia nueva (efecto de vencimiento de opciones). Lo más cercano es "Deriva antes de la Fed" (evento puntual del calendario), que es otra causa.
