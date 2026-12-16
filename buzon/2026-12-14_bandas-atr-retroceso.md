Estado: PROPUESTA

# Bandas ATR desde la apertura + entrada en retroceso de 5 min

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
**Sesión:** 9:30–16:00 hora de Nueva York (calendario NY con cambio de horario incluido). Todo se cierra en el día.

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
- Si el retroceso no aparece antes de las 16:00, no hay operación.

**Stop (estructural):** se cierra si el precio **vuelve a la Apertura** del día (comprobado en los cierres de 15 min, igual que la señal).
- Salida con retroceso: cuando se activa el stop de una compra, no se vende en el acto; se espera la primera vela de 5 min **en alza** y se sale después de su cierre (al revés para ventas). Esto no cambia el nivel del stop, solo el momento de ejecutar.

**Objetivo:** no hay objetivo fijo. **Salida por tiempo:** todo cerrado a las 16:00 NY (última barra 15:55).

**Tamaño (del autor):** riesgo por volatilidad: exposición = capital × (2 % / volatilidad diaria realizada de 14 días), fijada al abrir. Para la prueba RGM se reporta también con riesgo fijo 0,5 % hasta el stop, para comparar con los otros robots (con tope de apalancamiento 4×, como en "Beat the Market").

**Ambigüedades que hay que cerrar antes de probar (las dejo decididas para no optimizar después):**
- Reentrada: el paper no lo dice. Regla RGM: **máximo 1 operación por día** (la primera señal).
- Si la vela de retroceso de 5 min tiene que coincidir con la grilla de 15 min: el paper no lo dice. Regla RGM: **no**, cualquier vela de 5 min sirve.
- Sin tiempo máximo de espera (el autor no lo usa), salvo el cierre de las 16:00.
- Ejecución: al primer tick posterior al cierre de la vela que da la señal, con bid/ask reales de cada lado.

## Qué evidencia hay
- **Resultados del autor (SPY, 2007–ene 2026, velas de 5 min, neto de comisiones):** la estrategia base da CAGR "por encima del 13 %" y Sharpe ~0,87; con el retroceso de entrada/salida, CAGR sube ~2 puntos y Sharpe pasa a ~0,99 (fuente: PDF de arriba, sección 4).
- La señal de retroceso sola (ir contra la última vela de 5 min) gana bruto pero **pierde después de costos**; por eso la usan solo para ejecutar mejor, no como estrategia (PDF, sección 2, fig. 2).
- **Familia con evidencia más amplia:** la "Zona de ruido" del mismo grupo (SPY 2007–2024, Sharpe 1,33 neto) y una adaptación independiente a futuros Nasdaq-100 (Justin Chuk, SSRN oct 2026, MNQ 2020–jul 2026: +10,26 USD/día neto con 1 micro, positiva los 7 años, todo dentro de la muestra) → https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7609644
- En RGM la Zona de ruido ya dio PF 1,20 en NAS100 2019–2026 (ronda 23).

**Puntos débiles (importantes):**
- **No hay réplica independiente** de esta versión exacta (bandas ATR + retroceso). Es una nota corta del propio grupo, una sola muestra, sin prueba fuera de muestra ni sensibilidad.
- El paper no publica caída máxima, cantidad de operaciones ni tasa de acierto de la versión con retroceso (solo gráficos).
- Es **SPY**, no Nasdaq. Y es **pariente cercana de la Zona de ruido** que ya corre en demo: si se aprueba, hay que medir cuánto se parecen sus operaciones (si se superponen mucho, no suma).
- La mejora del retroceso es chica (~0,1 de Sharpe); el spread del CFD (0,8–1,1 pts) y el deslizamiento en el stop pueden comérsela.
- Sin tiempo máximo de espera, en tendencias fuertes puede perderse el movimiento (el autor lo admite).

## Por qué podría funcionar
- Del otro lado de la tendencia intradía están coberturas que se ajustan a lo largo del día (dealers de opciones con gamma negativa, ETFs apalancados que rebalancean al cierre) y traders que llegan tarde: eso hace que los días que se alejan mucho de la apertura tiendan a seguir. Es la explicación que dan los autores de esta familia ("Beat the Market" y Baltussen et al., JFE 2021).
- El retroceso aprovecha el ruido de muy corto plazo (las velas de 5 min tienden a revertir un poquito): no alcanza para ganar solo, pero mejora el precio de entrada y salida.
- No desapareció porque el efecto es chico por operación y tiene muchos días malos (acierto bajo, ~40 %): es incómodo de operar y poco atractivo para fondos grandes.

## Criterios GO / NO-GO (fijados antes de probar)
- PF neto ≥ 1,10.
- Positiva en la mayoría de los años.
- Le gana a un control con dirección al azar (p < 0,05).
- Con costos ×2: PF ≥ 1,0.
- Sigue positiva sin las 10 mejores operaciones.
- Caída máxima dentro del 20 % con el riesgo que se usaría.
- Extra (por ser pariente): comparar contra la **misma base sin retroceso** y contra la **Zona de ruido**; si el retroceso no mejora la base o si se superpone >70 % con la Zona de ruido, NO-GO como robot nuevo.

## Datos con los que se probaría
- NAS100 M1 Vantage, 2019 – nov 2026.
- MNQ, 2024 – nov 2026.
- La reserva desde el 01/12/2026 **no se toca**.
