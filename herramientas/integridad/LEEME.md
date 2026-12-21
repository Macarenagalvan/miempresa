# Integridad de datos de RGM ALGO

Herramienta del protocolo obligatorio ([`buzon/PROTOCOLO-INTEGRIDAD.md`](../../buzon/PROTOCOLO-INTEGRIDAD.md)). Usa solo Python 3.9+ estándar, sin dependencias.

```bash
# Operador: logs de los robots + diario de MT5 → integridad.json + bloque para el informe
python3 rgm_integridad.py auditar --logs logs/ --diario diario/ --desde 2026-12-14 --hasta 2026-12-18 --salida integridad.json
# sin permiso o con la compu apagada (nunca se inventa un cero)
python3 rgm_integridad.py auditar --conexion-logs sin_permiso --desde 2026-12-14 --hasta 2026-12-18
# sellar el edificio después de gen_torre.py
python3 rgm_integridad.py sellar-torre torre_data.js integridad.json
# Coordinador: solo con el edificio
python3 rgm_integridad.py auditar-torre --torre torre.js --desde 2026-12-14 --hasta 2026-12-18
# antes de mandar cualquier informe (sale con código 1 si está mal)
python3 rgm_integridad.py validar informe.json
python3 rgm_integridad.py contradicciones operador.json coordinador.json
```

`informe.json`: `{"agente", "periodo_requerido": {"desde","hasta"}, "fuentes": [...], "estado_integridad", "robots", "texto", "afirmaciones": [{"tipo": "operaciones"|"errores"|"incidentes"|"sin_acciones", "robot", "valor", "alcance"}]}`. Lo más simple es copiar `fuentes`, `estado_integridad` y `robots` de `integridad.json` y agregar `agente` y `texto`.

`edificio/integridad-banner.js` es el semáforo de RGM Virtual Headquarters (se carga desde `index.html`).

Pruebas:

```bash
python3 -m unittest discover -s herramientas/integridad/tests -v
node herramientas/integridad/tests/test_banner.js
```

`tests/fixtures/real/` tiene los logs reales de los robots y el diario de MT5 del 03 al 19/12/2026 (solo las líneas de órdenes y robots, con el número de cuenta anonimizado), y el `torre.js` que se publicó el 16/12.
