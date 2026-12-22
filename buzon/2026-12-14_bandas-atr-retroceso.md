Estado: PROPUESTA

# Variante: Bandas ATR desde la apertura + entrada en retroceso de 5 min

> Es una **variante de ejecución** de una familia que RGM ya exploró (seguir el día cuando se aleja de la apertura; ver Zona de ruido, ronda 23). Lo nuevo es la banda ATR fija y el retroceso de 5 min.

## Nombre y fuente
- **Paper principal:** Carlo Zarattini y Alberto Pagani (Concretum Research), *"Improving Performance with Fast Alphas: A Tactical Overlay for Intraday Trend Trading"*, QuanTips #2, 16/02/2026.
  - Página: https://concretumgroup.com/quantip-improving-performance-with-fast-alphas-a-tactical-overlay-for-intraday-trend-trading/
  - PDF gratis: https://concretumgroup.com/wp-content/uploads/2026/02/Improving-Performance-with-Fast-Alphas-A-Tactical-Overlay-for-Intraday-Trend-Trading.pdf
  - SSRN 6391638 (no lo pude abrir desde acá): https://papers.ssrn.com/sol3/papers.cfm?abstract_id=6391638
- Contexto (misma familia, mismos autores): Zarattini, Aziz y Barbon, *"Beat the Market"* (2024) → https://alexandria.unisg.ch/server/api/core/bitstreams/a99aba00-f967-49b3-aceb-f544dc386e0b/content (es la "Zona de ruido" que RGM ya tiene en demo).

## Idea en 2 líneas
Si el precio se aleja de la apertura más de medio "rango diario normal" (0,5 × ATR), se sigue esa dirección hasta el cierre o hasta que vuelva a la apertura.
Pero no se entra en la ruptura: se espera una vela de 5 min en contra (un mini retroceso) para entrar a mejor precio, y lo mismo para salir.

## Reglas exactas para programar (parámetros del autor, sin optimizar)
**Mercado:** NAS100 (CFD Vantage) y MNQ. El paper usa SPY; esto es una adaptación (ver puntos débiles).
**Sesión:** 9:30–16:00 hora de Nueva York (calendario NY con cambio de horario incluido). **Hora de cierre forzado única: 15:55 NY** (en sesiones reducidas, 10 min antes del cierre real). Todo se cierra en el día.

**Cálculos (al abrir, 9:30 NY):**
1. `Apertura` = primer precio negociado de las 9:30 NY.
2. `ATR14` = ATR de 14 días con velas diarias de sesión NY (RTH), calculado con días completos anteriores (sin el día actual).
3. `Banda alta` = Apertura + 0,5 × ATR14. `Banda baja` = Apertura − 0,5 × ATR14. Fijas todo el día.

**Señal base (velas de 15 min):** solo se mira en los cierres de 15 min (HH:00, HH:15, HH:30, HH:45).
- Si una vela de 15 min **cierra por encima** de la Banda alta → señal de COMPRA.
- Si una vela de 15 min **cierra por debajo** de la Banda baja → señal de VENTA.

**Entrada con retroceso (el "fast alpha", velas de 5 min):**
- Señal de COMPRA: no se compra en el acto; se espera la **primera vela de 5 min que cierre en baja** (cierre < apertura de esa vela de 5 min) y se compra al primer precio disponible después de ese cierre.
- Señal de VENTA: se espera la primera vela de 5 min que **cierre en alza** y se vende después de ese cierre.
- Si el retroceso no aparece antes de las 15:55 NY, no hay operación.

**Stop (estructural):** se cierra si el precio **vuelve a la Apertura** del día (comprobado en los cierres de 15 min, igual que la señal).
- Salida con retroceso: cuando se activa el stop de una compra, no se vende en el acto; se espera la primera vela de 5 min **en alza** y se sale después de su cierre (al revés para ventas). Esto no cambia el nivel del stop, solo el momento de ejecutar.

**Objetivo:** no hay objetivo fijo. **Salida por tiempo:** todo cerrado a las 15:55 NY (al primer precio de la vela de 15:55).

**Tamaño (se juzga el del autor):**
- `vol14` = desvío estándar (muestral) de los 14 últimos retornos diarios cierre RTH → cierre RTH, en %, sin el día actual.
- `Exposición` (en USD de nocional) = capital al cierre del día anterior × min(4, 2 % / vol14).
- Unidades: lotes NAS100 = Exposición / (precio de entrada efectivo × valor por punto de 1 lote), **redondeado hacia abajo** al paso de 0,01 lote; MNQ = contratos enteros hacia abajo (si da 0, no se opera ese día y se cuenta como día sin operación).
- Capital inicial de la prueba: 10.000 USD (para que MNQ pueda dar al menos 1 contrato); el resultado se informa también en % y en puntos.
- El esquema que **se juzga** es este. El de "0,5 % hasta el stop" se informa solo como referencia y **no** limita la pérdida por la salida diferida.

**Ambigüedades que hay que cerrar antes de probar (las dejo decididas para no optimizar después; ajustes del auditor 16/12 incluidos):**
- Reentrada: el paper no lo dice. Regla RGM: **máximo 1 operación por día** (la primera señal). Es una adaptación RGM, no réplica literal.
- Si la vela de retroceso de 5 min tiene que coincidir con la grilla de 15 min: el paper no lo dice. Regla RGM: **no**, cualquier vela de 5 min sirve.
- Sin tiempo máximo de espera (el autor no lo usa), salvo el cierre forzado de las 15:55.
- **Vela de 5 min que empieza justo al cierre de la señal:** sí cuenta (ej.: señal con la vela de 15 min 10:00–10:15 → la primera vela de 5 min válida es la de 10:15–10:20).
- **Cancelación contra fill:** el fill ocurre al abrir el minuto siguiente al cierre de la vela de 5 min; la cancelación se evalúa en cierres de 15 min. Si los dos caen en el mismo instante, **gana la cancelación** (no se entra).
- **Nueva señal tras cancelar:** sí, mientras no se haya abierto ninguna operación ese día. Con la primera operación abierta, el día queda cerrado (máx. 1 operación).
- **ATR:** ATR de Wilder de 14 días sobre velas diarias RTH (9:30–16:00 NY); "cierre anterior" = último precio de la sesión RTH anterior (también si fue sesión reducida). Arranque: primer valor = promedio simple de los primeros 14 rangos verdaderos; se descartan los primeros 30 días de datos.
- **Vela de 5 min "en baja / en alza":** retorno apertura→cierre de esa misma vela de 5 min (cierre < apertura = en baja; cierre > apertura = en alza; igual = no cuenta).
- **Máquina de estados (entrada):** ESPERA → (cierre de 15 min fuera de banda) → SEÑAL → se mira la primera vela de 5 min **que empieza después** del cierre de la vela de 15 min de la señal → si es en contra, orden al primer precio disponible después de su cierre → POSICIÓN. Con una señal pendiente y sin entrar, se **cancela** si en un cierre de 15 min el precio vuelve a la Apertura o hay señal contraria. No se usa nunca el precio de la vela que dispara la orden.
- **Stop:** se activa cuando un cierre de 15 min **cruza** la Apertura (compra: cierre < Apertura; venta: cierre > Apertura). Igual exacto no lo activa.
- **Prioridad:** el cierre obligatorio (15:55 NY, o 10 min antes del cierre real en sesiones reducidas) le gana a todo: si no hubo vela de retroceso, se sale igual.
- **Ejecución y datos:** con M1 OHLC no hay primer tick ni bid/ask histórico real. Se declara **simulación aproximada conservadora**: fill al precio de apertura del minuto siguiente + spread variable del CFD (o 1,1 pts fijo si no hay datos) + deslizamiento de 0,5 pts por lado; MNQ con comisión real por lado y 1 tick de deslizamiento por lado.
- **Costos sin doble conteo:** NAS100: el spread se cobra una sola vez por operación (medio spread al entrar y medio al salir, usando bid/ask simulados) + 0,5 pts de deslizamiento por lado. MNQ: comisión por lado + 1 tick por lado; no hay spread aparte.
- **Rollover MNQ:** se usa el contrato del frente y se pasa al siguiente en la apertura del jueves 8 días antes del vencimiento (fecha conocida de antemano, no por volumen). Como todo cierra en el día, nunca hay posición durante el cambio. Antes de probar se verifica la hora de los datos Vantage contra NY con horario de verano y el cierre real de cada sesión.

**Riesgo del stop diferido (importante):** esperar una vela a favor para salir hace que la pérdida **no quede limitada** al riesgo previsto: puede seguir cayendo hasta el cierre. Por eso la prueba mide la excursión adversa y la pérdida máxima real por operación. El tamaño se calcula con el precio de entrada efectivo, la volatilidad solo de días anteriores, redondeando hacia abajo al lote/contrato permitido y comprobando el margen. **No** se agrega stop duro en esta propuesta; si se quisiera, sería una especificación distinta, congelada antes de probar.

## Qué evidencia hay
- **Resultados del autor (SPY, 2007–ene 2026, velas de 5 min, neto de comisiones):** la estrategia base da CAGR "por encima del 13 %" y Sharpe ~0,87; con el retroceso de entrada/salida, CAGR sube ~2 puntos y Sharpe pasa a ~0,99 (fuente: PDF de arriba, sección 4; el auditor leyó CAGR 13,3 % → 15,3 %). Solo comisiones: no incluye costos completos de NAS100/MNQ. Es una nota de investigación, sin revisión por pares conocida.
- La señal de retroceso sola (ir contra la última vela de 5 min) gana bruto pero **pierde después de costos**; por eso la usan solo para ejecutar mejor, no como estrategia (PDF, sección 2, fig. 2).
- **Familia con evidencia más amplia:** la "Zona de ruido" del mismo grupo (SPY 2007–2024, Sharpe 1,33 neto) y una adaptación independiente a futuros Nasdaq-100 (Justin Chuk, SSRN oct 2026, MNQ 2020–jul 2026: +10,26 USD/día neto con 1 micro, positiva los 7 años, todo dentro de la muestra) → https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7609644
- En RGM la Zona de ruido ya dio PF 1,20 en NAS100 2019–2026 (ronda 23).

**Puntos débiles (importantes):**
- **No hay réplica independiente** de esta versión exacta (bandas ATR + retroceso). Es una nota corta del propio grupo, una sola muestra, sin prueba fuera de muestra ni sensibilidad.
- El paper no publica caída máxima, cantidad de operaciones ni tasa de acierto de la versión con retroceso (solo gráficos).
- Es **SPY**, no Nasdaq. Y es **pariente cercana de la Zona de ruido** que ya corre en demo: si se aprueba, hay que medir cuánto se parecen sus operaciones (si se superponen mucho, no suma).
- La mejora del retroceso es chica (~0,1 de Sharpe); el spread del CFD (0,8–1,1 pts) y el deslizamiento en el stop pueden comérsela.
- Sin tiempo máximo de espera, en tendencias fuertes puede perderse el movimiento (el autor lo admite).
- El retroceso en la salida **puede aumentar el riesgo** (la pérdida no queda limitada al stop). Por eso se mide aparte.

## Por qué podría funcionar
- Del otro lado de la tendencia intradía están coberturas que se ajustan a lo largo del día (dealers de opciones con gamma negativa, ETFs apalancados que rebalancean al cierre) y traders que llegan tarde: eso hace que los días que se alejan mucho de la apertura tiendan a seguir. Es la explicación de Baltussen et al. (JFE 2021, https://doi.org/10.1016/j.jfineco.2021.04.029), que la familia "Beat the Market" usa como base.
- El retroceso aprovecha el ruido de muy corto plazo (las velas de 5 min tienden a revertir un poquito): no alcanza para ganar solo, pero mejora el precio de entrada y salida.
- No desapareció porque el efecto es chico por operación y tiene muchos días malos (acierto bajo: ~43 % en "Beat the Market"; esta nota no lo publica): es incómodo de operar y poco atractivo para fondos grandes.

## Criterios GO / NO-GO (fijados antes de probar)
- PF neto ≥ 1,10.
- Positiva en la mayoría de los años.
- Le gana a un control con dirección al azar (p < 0,05).
- Con costos ×2: PF ≥ 1,0.
- Sigue positiva sin las 10 mejores operaciones.
- Caída máxima dentro del 20 % con el riesgo que se usaría.
- Control al azar: se mantienen exactamente los mismos días, horas de entrada y horas de salida de D; solo se **permuta la dirección** (compra/venta) dentro de bloques de 20 días hábiles, así se conserva la proporción compra/venta y la dependencia en el tiempo. 10.000 repeticiones. Estadístico: P&L neto total. p = fracción de repeticiones con P&L ≥ el real.
- Mínimo 150 operaciones en el período de evaluación; si hay menos, no hay veredicto.

**Diagnóstico de la variante (fijado antes, sin elegir ganador después):** se corren 4 versiones con el mismo riesgo y los mismos costos: (A) base sin retroceso, (B) retroceso solo en la entrada, (C) solo en la salida, (D) en ambas (la propuesta). Se informa P&L diario emparejado, operaciones que se pierden por esperar y caída máxima. **La que se juzga es D**; las demás solo explican de dónde viene el resultado. Una mejora de Sharpe no es significancia: se pide que D le gane a A en P&L diario emparejado con p < 0,05.
- **Prueba emparejada D vs A:** serie diaria de diferencias (P&L neto D − P&L neto A), contando como 0 los días sin operación en cada versión. Bootstrap por bloques estacionario, largo medio de bloque 20 días hábiles, 10.000 repeticiones. Estadístico: diferencia media diaria. p de una cola (D > A).
- Todo (GO/NO-GO, costos ×2, sin las 10 mejores, correlación con Zona de ruido) se informa **por año** y para el período de evaluación completo. No se elige A, B o C después.

**Comparación con Zona de ruido:** coincidencia = % de días con operación de D en que la Zona de ruido también operó **en la misma dirección** (denominador: días con operación de D). Si supera 70 %, o la correlación del P&L diario es > 0,7, NO-GO como robot nuevo.

## Datos con los que se probaría
- NAS100 M1 Vantage: **2019–2022 = desarrollo** (solo para revisar que el código hace lo que dicen las reglas) y **2023–nov 2026 = evaluación** (ahí se aplican los GO/NO-GO). No se presenta 2019–2026 junto como prueba independiente.
- MNQ, 2024 – nov 2026, por separado.
- La reserva desde el 01/12/2026 **no se toca**.
- Aviso honesto: la evaluación histórica no es del todo ciega (RGM ya usó esos años con otras estrategias) y 2019–2026 se solapa con la muestra del autor.
