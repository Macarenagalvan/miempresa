Estado: PROPUESTA

# Momentum de fin de día (última media hora)

## Nombre y fuente
- **Paper principal:** Guido Baltussen, Zhi Da, Sten Lammers y Martin Martens (2021), "Hedging Demand and Market Intraday Momentum", *Journal of Financial Economics* 142(1), 377–403.
  - PDF: https://academicweb.nd.edu/~zda/intramom.pdf
  - Ficha de la revista: https://econpapers.repec.org/RePEc:eee:jfinec:v:142:y:2021:i:1:p:377-403
  - Resumen de divulgación: https://alphaarchitect.com/hot-topic-does-gamma-hedging-actually-affect-stock-prices/
- **Trabajo relacionado (mismos autores, 2025):** Baltussen, Da y Soebhag, "End-of-Day Reversal": https://academicweb.nd.edu/~zda/EOD.pdf

## Idea en 2 líneas
Si el NASDAQ viene subiendo en el día (desde el cierre de ayer hasta las 15:30 NY), se compra la última media hora; si viene bajando, se vende.
Los que venden opciones tienen que cubrirse comprando cuando sube y vendiendo cuando baja, y lo hacen sobre todo al final del día: eso empuja el precio en la misma dirección.

## Reglas exactas para programar
- **Mercado:** NAS100 CFD (Vantage, MT5). Repetir igual en MNQ.
- **Horario (hora de Nueva York):** una sola decisión por día a las 15:30:00; salida a las 16:00:00.
- **Cálculo de la señal:**
  - `C_ayer` = cierre de la vela M1 de 15:59 del día hábil anterior (precio al cierre de la sesión de contado, 16:00 NY).
  - `P_1530` = cierre de la vela M1 de 15:29 de hoy (precio a las 15:30).
  - `r = P_1530 / C_ayer − 1`.
- **Entrada (15:30:00, a mercado):** si `r > 0` → COMPRA; si `r < 0` → VENTA; si `r = 0` → no opera.
- **Salida:** cierre a mercado a las 16:00:00 (cierre de la vela M1 de 15:59). Nada queda abierto.
- **Stop / objetivo:** el paper no usa stop ni objetivo. Se prueba así, sin stop (es la regla del autor). Solo salida por tiempo.
- **Días de media sesión (cierre 13:00 NY):** misma regla corrida: señal a las 12:30 (contra el cierre del día anterior), salida 13:00.
- **Feriados / día sin datos de ayer:** no opera.
- **Tamaño:** exposición fija 1 a 1 (nocional = saldo de la cuenta, como el robot Zona de ruido), sin apalancamiento extra. El paper mide el retorno de la posición sin apalancar.
- **Parámetros a optimizar:** ninguno. Ventanas fijas del paper (15:30 y 16:00).
- **Frecuencia:** 1 operación por día, siempre dentro de la sesión de NY.

## Evidencia
**Del autor (sin costos, futuros, 1974–mayo 2020):**
- Índices de acciones (16 mercados juntos): 6,86 % anual con volatilidad 3,96 %, Sharpe 1,73, acierta 55 % de los días. Comprar y mantener: Sharpe 0,51.
- **NASDAQ 100** es de los más fuertes: pendiente 6,69 (t = 8,96), R² 4,74 % (S&P 500: t = 5,58, R² 3,23 %).
- Sigue presente después de 2000 (t = 6,65), aunque más chico que antes.
- Es más fuerte los días en que los vendedores de opciones están "cortos de gamma" (por ejemplo, días de caída fuerte); los otros días casi no hay efecto.
- Costos: el paper NO los modela en detalle. Dice que con costo de 1 tick el S&P 500 futuro sigue dando Sharpe neto positivo, y advierte que para muchos inversores puede no ser aprovechable.

**Réplicas y avisos independientes (puntos débiles):**
- Análisis 2022–ago 2026 en SPX (1.085 sesiones), de un proveedor (FirmTape, sesgo comercial): el efecto **sin filtro casi desapareció** en la era de opciones 0DTE (pendiente +0,006, t = 0,6); solo aparece en los ~15 % de días con gamma corto. https://dev.to/firmtape/intraday-momentum-is-dead-in-the-0dte-era-we-measured-it-on-1085-spx-sessions-43g0
- La versión "primera media hora predice la última" (Gao et al. 2018), que RGM ya descartó, falló en la réplica de QuantConnect 2015–2020 (Sharpe −0,63): https://www.quantconnect.com/research/15348/intraday-etf-momentum/p1
- Estudio 2026 en MNQ (5 min, 2021–2025): 14 familias de momentum intradía con datos OHLCV no pasan costos (~2 puntos por operación). No prueba esta regla exacta, pero avisa que el margen es fino: https://arxiv.org/abs/2605.04004
- En acciones individuales, los mismos autores encuentran lo contrario (reversión al final del día). En índices el paper muestra momentum.
- Ganancia por operación chica frente al spread (~0,8–1,1 puntos): el riesgo principal es que el costo se coma todo.

## Por qué podría funcionar
Del otro lado hay coberturas obligatorias: vendedores de opciones (cortos de gamma) y ETFs apalancados (TQQQ/SQQQ) que tienen que comprar cuando el día sube y vender cuando baja, casi todo antes del cierre. No lo hacen por opinión sino por obligación, así que el empuje no desaparece fácil. Lo que sí pudo cambiar es la gamma de los 0DTE, que en muchos días hoy está del lado contrario (largo gamma) y frena el efecto. Por eso hay que mirar 2022–2026 por separado.

## Diferencia con lo ya probado en RGM
- "Momentum de la primera media hora" (ronda 1/16) usa solo los primeros 30 minutos como señal. Esta usa **todo el día hasta las 15:30** y es otro paper (JFE 2021). Es pariente cercano: si el auditor considera que es lo mismo, se descarta.
- No es ORB, ni VWAP, ni Zona de ruido (que entra en cualquier media hora cuando el precio sale de su rango normal).

## Criterios GO / NO-GO (fijados antes de probar)
- PF neto ≥ 1,10.
- Positiva en la mayoría de los años.
- Le gana a un control con dirección al azar (p < 0,05).
- Con costos ×2: PF ≥ 1,0.
- Sigue positiva sin las 10 mejores operaciones.
- Caída máxima dentro del 20 % con el riesgo que se usaría.
- Extra (por el aviso de 0DTE): mostrar el resultado de 2022–2026 por separado.

## Datos con los que se probaría
- NAS100 M1 Vantage, 2019–nov 2026.
- MNQ, 2024–nov 2026.
- La reserva desde el 01/12/2026 no se toca.
