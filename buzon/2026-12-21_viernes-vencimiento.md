Estado: PROPUESTA

# Reversión del viernes de vencimiento (Third Friday Price Spike)

## Nombre y fuente
- **Paper (versión vigente):** Guido Baltussen, Julian Terstegge y Paul Whelan, *"The Third Friday Price Spike"*, SSRN 4562800, **revisado el 31/08/2026**: https://ssrn.com/abstract=4562800. El resumen actual dice que el precio **abre ~10 pb más alto** en el tercer viernes y **se revierte del todo hacia el mediodía**; lo atribuyen a la cobertura de los dealers de opciones.
- Versión anterior que leí entera (*"The (Equity) Derivative Payoff Bias"*, ene 2024, presentada en AFA y ASSA 2025). Las cifras de abajo salen de esa versión; **no pude verificar** si cambiaron en la de 2026 (el resumen nuevo da 10 pb en vez de 18,5 pb).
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
**Salida por tiempo:** orden de cierre **preprogramada a las 15:59:00 NY** (no se espera a ver el cierre): en la simulación se llena a la **apertura de la vela M1 de 15:59** + costos. Es lo más cerca posible del cierre del autor (venta apertura → cierre del viernes) sin usar un precio conocido después. En sesiones reducidas, la orden va 10 min antes del cierre real.
**Tamaño:** como no hay stop, exposición fija por volatilidad: tamaño tal que una pérdida de **1 × ATR14 diario** (ATR de Wilder sobre velas diarias RTH, solo días anteriores) = **0,5 % del capital**, con tope de apalancamiento 2×, redondeando hacia abajo al lote/contrato mínimo y comprobando margen. **Ojo: 0,5 % por ATR NO es la pérdida máxima** (sin stop, un día puede moverse más de 1 ATR).
- Capital inicial de la prueba: **10.000 USD**; además se reporta la versión **500 USD** con lote mínimo (para ver si el tamaño mínimo ya supera el riesgo).
- Valor por punto: NAS100 según la especificación del símbolo en MT5 Vantage (leerla antes de probar, no suponerla); MNQ = 2 USD por punto.
- Margen: el de Vantage para NAS100 y el inicial de CME para MNQ; si el margen no alcanza, la operación no se hace (no se achica a mano). Se registra si en algún momento la pérdida flotante habría llevado a liquidación.

**Calendario (cerrado antes de probar):**
- **Denominador cerrado:** la lista de vencimientos se escribe completa antes de probar. Un vencimiento trasladado (feriado) cuenta en su nuevo día. Uno cancelado (bolsa cerrada sin vencimiento ese mes) no existe y se anota. Si faltan datos M1 entre 9:30 y 15:59 de un vencimiento, ese día **no se reemplaza ni se borra en silencio**: queda en la lista como "SIN DATO" y se informa cuántos hay. Si los SIN DATO superan el 5 % de la lista, la prueba se informa como incompleta.
- Día = vencimiento mensual de las opciones **NDX con liquidación AM** (tercer viernes). Se arma la lista de fechas 2019–nov 2026 de antemano con el calendario de bolsa de EE.UU.; si el viernes es feriado, el jueves anterior.
- `Cierre_ant` = cierre real de la sesión previa, también si fue sesión reducida.
- Hora: Vantage usa servidor NY+7. Se verifica vela por vela en las semanas de marzo y noviembre en que EE.UU. y Europa cambian de horario en fechas distintas, contra una apertura conocida de NY.

**MNQ (corrección del auditor):** en marzo, junio, septiembre y diciembre el contrato trimestral que vence **deja de negociarse a las 9:30 NY** de ese mismo viernes. Se opera siempre el **contrato siguiente (no vencido)**, elegido antes de entrar con el volumen del **día anterior** (nunca con el volumen total del día). Precios **sin ajuste retrospectivo** de rollover.

**Especificación que se juzga (congelada):** la de arriba (venta 9:30 → 16:00 todos los días de vencimiento, sin filtro).
- **Es una adaptación negociable, no el precio de liquidación** (auditor 28/12): el valor oficial de liquidación AM de NDX se calcula con las aperturas de cada acción; la apertura M1 del CFD Vantage o de MNQ **no es** ese mismo precio. La prueba registra, para cada vencimiento, la cotización de 9:30 y el primer fill ejecutable simulado, **con su fuente (archivo de datos) y su hora exacta**, y se juzga con ese fill.
- **A se juzga tal como está** (venta hasta 15:59), aunque el paper diga que la reversión termina hacia el mediodía: si la tarde diluye o revierte la ventaja, es parte del resultado. C (salida 12:00) es solo diagnóstico y **no puede reemplazar a A** después de ver los resultados.
**Diagnósticos prefijados (se reportan, NO se elige ganador después):**
- B: igual pero solo si `Noche` > 0 (el paper muestra que la reversión aparece cuando la noche fue positiva). Como `Noche` usa la apertura de 9:30, no se puede conocer y vender a ese mismo precio: en B la venta se hace a la **apertura de la vela de 9:31** (después de ver el dato). Para comparar justo, A también se reporta con entrada a 9:31.
- C: igual que A pero cierre a las 12:00 NY (el paper dice que la suba "se revierte completa hacia el mediodía").
- Control "otros viernes": la misma venta 9:30 → 16:00 en todos los viernes que **no** son de vencimiento (el paper la usa como comparación: debería dar ≈ 0 o negativo).
- Vencimientos trimestrales (marzo, junio, septiembre, diciembre) vs. el resto, por separado.

**Ejecución y datos:** M1 OHLC no tiene primer tick ni bid/ask real: simulación aproximada conservadora. Todas las órdenes (entrada y salida) son a mercado y a hora fija, y se llenan a la **apertura de la vela M1** de esa hora; nunca a un precio que se conoce después.
- **Costos base, por lado (entrada y salida cada una):** NAS100 = mitad del spread histórico de Vantage en ese minuto si existe, si no 0,55 pts (mitad de 1,1) + 0,5 pts de deslizamiento. MNQ = comisión real por lado + 0,5 pts de deslizamiento por lado (1 tick = 0,25 pts, así que son 2 ticks).
- **Estrés de apertura:** se repite todo con **2 pts por lado** y con **3 pts por lado** (spread + deslizamiento juntos) y se reportan los dos.
- **Costos ×2:** se duplica todo lo anterior (spread, deslizamiento y comisión).
- **MNQ:** vale solo la regla de la sección MNQ de arriba (contrato siguiente elegido con el volumen del día anterior). No se usa el volumen de ese mismo día para nada.
- Antes de probar, verificar que la vela de 9:30 de Vantage coincide con la apertura real de NY (horario de verano incluido).

## Qué evidencia hay
- **Resultados del autor (2003–2021):** el precio de liquidación del viernes queda en promedio **+18,5 pb** sobre el cierre del jueves (contra +2,3 pb en días normales). En el E-mini S&P la noche sube ~14 pb (t = 3,5) y el viernes de la apertura al cierre baja ~**−13 pb** (t = −2,4); en vencimientos trimestrales la bajada es ~−37 pb, en los otros meses ~−6 pb.
- **Estrategia del autor con costos:** comprar E-mini al cierre del jueves, darla vuelta a venta en la apertura del viernes y cerrar al cierre: **+24 pb netos por vencimiento (t = 3,5)**, Sharpe neto ~0,8, positiva en **16 de 19 años**; la misma operación en días que no son de vencimiento da −3 pb. (Ojo: RGM solo puede usar la **pata de venta del viernes**, porque no se dejan posiciones de noche. Los 24 pb son de la estrategia completa y **no prueban** que la pata del viernes sola alcance.)
- **Nasdaq-100:** el paper encuentra lo mismo en NDX (noche ~+14 pb y reversión de tamaño parecido antes del mediodía), aunque NDX no usa el mismo precio de apertura que el S&P: eso descarta que sea un detalle técnico del S&P.
- La reversión aparece cuando la noche fue **positiva** (64 % de los casos); con noche negativa no hay reversión.
- **Explicación del autor:** cobertura de los creadores de mercado de opciones (el "charm", cambio del delta a medida que se acerca el vencimiento); la prensa también habló de posible manipulación de la apertura.

**Puntos débiles (importantes):**
- **Pocas operaciones:** ~12 por año → unas 95 en NAS100 2019–nov 2026 y ~35 en MNQ. La prueba de azar va a tener poco poder; un resultado flojo puede ser solo ruido.
- **No encontré réplica independiente** publicada (busqué en Quantpedia, QuantConnect, SSRN). Es un working paper, no lo encontré publicado en revista todavía.
- El paper termina en **2021**. Desde 2022 explotaron las opciones de vencimiento diario (0DTE) y los vencimientos de la tarde: el efecto podría haber cambiado (también la liquidación PM de muchas opciones). No está claro si la versión revisada de 2026 ya incluye esos años.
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
- **Ajuste del auditor (21/12 y 23/12):** 2022–nov 2026 tiene como máximo **59 vencimientos**, así que esa parte sola no alcanza, y el total 2019–2026 incluye años del paper (la ventaja podría venir toda del tramo viejo). Por eso, con datos históricos, el mejor resultado posible es **"PASA EL FILTRO DE INVESTIGACIÓN"**, **no GO operativo**. Pasa el filtro solo si (1) el total NAS100 2019–nov 2026 cumple todos los criterios y (2) 2022–nov 2026 por separado tiene PF ≥ 1,0 y el mismo signo. Si no, DESCARTADA u OBSERVACIÓN.
- Al 28/12/2026 la reserva tiene como mucho **1 vencimiento** (diciembre): no valida nada. Mientras Maca no fije el mínimo prospectivo **antes de mirar**, no puede haber GO.
- El GO operativo solo puede salir de **evidencia prospectiva reservada**: los vencimientos desde el 01/12/2026 en adelante (reserva que no se toca en esta prueba), con un mínimo a fijar por Maca antes de mirarlos. MNQ (≤ 35 eventos) se reporta como descripción, **no confirma estadísticamente** nada por sí solo.
- Se reporta: resultado por año, trimestrales vs. no trimestrales, e intervalo de confianza del 95 % de la media por operación con **bootstrap estratificado** (estratos = trimestral / no trimestral; remuestreo de operaciones dentro de cada estrato, 10.000 repeticiones, semilla 20261221). B y C son diagnósticos: no se elige uno después de ver los resultados.
- **Control emparejado por calendario:** para cada vencimiento, los otros días de la misma semana-tipo del mismo mes (los demás viernes; si el vencimiento se trasladó a jueves, los demás jueves del mes), misma regla y horario. Se compara la media de vencimientos contra la de esos días.
- **Control de dirección al azar:** mismos días, mismos horarios y mismo tamaño, con dirección compra/venta al azar 50/50; 10.000 repeticiones, semilla 20261221; p = proporción de repeticiones con PF neto ≥ al real.
- Estrés extra: spread de apertura de 3 pts por lado, costos ×2 completos (spread + deslizamiento + comisión) y la peor pérdida intradía (excursión adversa) por operación.

## Datos con los que se probaría
- NAS100 M1 Vantage 2019–nov 2026: 2019–2021 se solapa con la versión 2024 del paper; 2022–nov 2026 se reporta aparte. **No se la llama "fuera de muestra"** hasta confirmar qué años usa la versión revisada de 2026 (puede incluir años recientes).
- MNQ 2024–nov 2026, por separado.
- La reserva desde el 01/12/2026 **no se toca**.

## Ya probado en RGM
No encontré nada igual en torre.js (rondas 1–27 y archivo) ni en el buzón: es una familia nueva (efecto de vencimiento de opciones). Lo más cercano es "Deriva antes de la Fed" (evento puntual del calendario), que es otra causa.
