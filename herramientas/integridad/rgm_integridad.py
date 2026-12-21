#!/usr/bin/env python3
"""Protocolo de integridad de datos de RGM ALGO (incidente P0 del 20/12/2026).

Regla de oro: la AUSENCIA DE DATOS nunca es CERO. Si una fuente no se pudo leer,
está vieja o no tiene evidencia, el conteo es "SIN DATO" (None), nunca 0.

Estados (de mejor a peor):
  🟢 VERIFICADO      datos actuales, completos y contrastados con una segunda fuente
  🟡 PARCIAL         información incompleta (días sin registro, sin contraste, discrepancias)
  🟠 DESACTUALIZADO  última actualización anterior al final del período pedido
  🔴 NO VERIFICABLE  sin acceso, desconectado o sin evidencia

Solo usa la biblioteca estándar de Python (3.9+). Subcomandos:
  auditar        logs de los robots (+ diario de MT5) -> integridad.json
  auditar-torre  torre.js del edificio -> integridad.json (para agentes 100 % en la nube)
  sellar-torre   pone el estado de integridad dentro de torre_data.js y corrige "sin operaciones"
  validar        revisa un informe.json antes de mandarlo (sale con código 1 si está mal)
  contradicciones compara informes de distintos agentes
  bloque         imprime el bloque de integridad para pegar al principio de un informe
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import glob
import hashlib
import json
import os
import re
import sys

try:
    from zoneinfo import ZoneInfo
    ROMA, NY = ZoneInfo("Europe/Rome"), ZoneInfo("America/New_York")
except Exception:  # pragma: no cover - entorno sin tzdata
    ROMA = NY = None

VERIFICADO, PARCIAL, DESACTUALIZADO, NO_VERIFICABLE = "VERIFICADO", "PARCIAL", "DESACTUALIZADO", "NO_VERIFICABLE"
ORDEN = [VERIFICADO, PARCIAL, DESACTUALIZADO, NO_VERIFICABLE]
ICONO = {VERIFICADO: "🟢", PARCIAL: "🟡", DESACTUALIZADO: "🟠", NO_VERIFICABLE: "🔴"}
ETIQUETA = {VERIFICADO: "VERIFICADO", PARCIAL: "PARCIAL", DESACTUALIZADO: "DESACTUALIZADO", NO_VERIFICABLE: "NO VERIFICABLE"}
CONEXIONES = ("ok", "sin_permiso", "desconectada", "error", "no_consultada")

ROBOTS = {  # archivo de log -> (id, nombre)
    "RGM_VelaGrande15": ("VELA", "Vela grande 15m"),
    "RGM_BarridoFVG": ("BFVG", "Barrido + FVG"),
    "RGM_ZonaRuido": ("ZONA", "Zona de ruido"),
}
ENTRADAS = ("COMPRA", "VENTA")
SALIDAS_FIJAS = ("CIERRE", "CIERRE_DIA", "STOP", "OBJETIVO")
TOL_PRECIO = 0.5      # puntos de diferencia aceptados entre el log del robot y el diario de MT5
TOL_TIEMPO = 600      # segundos entre lo que anota el robot y la ejecución en MT5
SERVIDOR_MENOS_NY = 7  # hora del servidor Vantage = Nueva York + 7 h (comprobado 2019-2026)


DIAS_ES = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]


def peor(*estados):
    estados = [e for e in estados if e]
    return max(estados, key=ORDEN.index) if estados else NO_VERIFICABLE


def sha256(ruta):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for b in iter(lambda: f.read(65536), b""):
            h.update(b)
    return h.hexdigest()


def parse_ts(s):
    """Acepta '2026.12.18 16:45:23', ISO con o sin zona. Devuelve datetime (naive = hora del servidor)."""
    if s is None or s == "":
        return None
    if isinstance(s, dt.datetime):
        return s
    s = str(s).strip().replace("Z", "+00:00")
    for fmt in ("%Y.%m.%d %H:%M:%S", "%Y.%m.%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            return dt.datetime.strptime(s, fmt)
        except ValueError:
            pass
    return dt.datetime.fromisoformat(s)


def a_servidor(d):
    """datetime con zona -> hora del servidor (naive). Naive se toma como hora del servidor."""
    if d is None or d.tzinfo is None:
        return d
    if NY is None:
        return (d.astimezone(dt.timezone.utc) + dt.timedelta(hours=2)).replace(tzinfo=None)
    return (d.astimezone(NY) + dt.timedelta(hours=SERVIDOR_MENOS_NY)).replace(tzinfo=None)


def roma_a_servidor(d):
    """Hora local de la compu de Maca (Italia, naive) -> hora del servidor (naive)."""
    if ROMA is None:
        return d + dt.timedelta(hours=1)
    return a_servidor(d.replace(tzinfo=ROMA))


def dias_habiles(desde: dt.date, hasta: dt.date):
    d, out = desde, []
    while d <= hasta:
        if d.weekday() < 5:
            out.append(d)
        d += dt.timedelta(days=1)
    return out


# ---------------------------------------------------------------- lectura de fuentes

def leer_texto(ruta):
    with open(ruta, "rb") as fh:
        raw = fh.read()
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return raw.decode("utf-16")
    if len(raw) > 1 and raw[1:2] == b"\x00":
        return raw.decode("utf-16-le", errors="replace")
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return raw.decode("latin-1")


def leer_log_robot(ruta):
    """Lee un RGM_*_log.csv. Devuelve (eventos, problemas). Corrige el formato roto de Zona de ruido
    (datos pegados en la columna evento) y marca filas repetidas sin borrarlas del archivo."""
    filas = list(csv.DictReader(leer_texto(ruta).splitlines(), delimiter=";"))
    eventos, vistos, problemas = [], {}, []
    for i, f in enumerate(filas, start=2):
        ts = parse_ts(f.get("hora_servidor"))
        evento_raw = (f.get("evento") or "").strip()
        tipo = evento_raw.split(" ")[0]
        try:
            precio = float(f.get("precio") or "nan")
        except ValueError:
            precio = float("nan")
        try:
            lotes = round(float(f.get("lotes") or 0), 2)
        except ValueError:
            lotes = 0.0
        if ts is None or not tipo:
            problemas.append({"tipo": "fila_rota", "linea": i, "detalle": str(f)[:120]})
            continue
        clave = (ts, f.get("simbolo"), tipo, f.get("precio"), lotes)
        if clave in vistos:
            problemas.append({"tipo": "duplicada", "linea": i, "igual_a_linea": vistos[clave], "ts": ts,
                              "detalle": f"{f.get('hora_servidor')} {tipo} {f.get('precio')}"})
            continue
        vistos[clave] = i
        eventos.append({"ts": ts, "simbolo": f.get("simbolo"), "tipo": tipo, "precio": precio,
                        "lotes": lotes, "detalle": f.get("detalle") or "", "linea": i})
    desordenadas = sum(1 for a, b in zip(eventos, eventos[1:]) if b["ts"] < a["ts"])
    if desordenadas:
        problemas.append({"tipo": "fuera_de_orden", "cantidad": desordenadas,
                          "detalle": "el robot anotó eventos con fecha anterior a filas ya escritas"})
    eventos.sort(key=lambda e: e["ts"])
    return eventos, problemas


def es_salida(tipo):
    return tipo.startswith("SALIDA") or tipo in SALIDAS_FIJAS


def reconstruir_operaciones(eventos):
    """Empareja entradas y salidas (una posición por robot). Devuelve (operaciones, problemas)."""
    ops, abierta, pendiente, problemas = [], None, None, []
    for e in eventos:
        if e["tipo"] in ("ORDEN_COMPRA", "ORDEN_VENTA"):  # Barrido + FVG: orden límite que puede llenarse o cancelarse
            pendiente = e
            continue
        if e["tipo"] == "CANCELADA":
            pendiente = None
            continue
        if e["tipo"] == "LLENADA":
            if not pendiente:
                problemas.append({"tipo": "entrada_sin_salida", "detalle": f"{e['ts']} LLENADA sin orden previa"})
                continue
            e = dict(e, tipo="COMPRA" if pendiente["tipo"] == "ORDEN_COMPRA" else "VENTA")
            pendiente = None
        if e["tipo"] in ENTRADAS:
            if abierta:
                problemas.append({"tipo": "entrada_sin_salida", "detalle": f"{abierta['ts']} {abierta['tipo']} {abierta['precio']}"})
                ops.append(_op(abierta, None))
            abierta = e
        elif es_salida(e["tipo"]):
            if not abierta:
                problemas.append({"tipo": "salida_sin_entrada", "detalle": f"{e['ts']} {e['tipo']} {e['precio']}"})
                continue
            ops.append(_op(abierta, e))
            abierta = None
    if abierta:
        ops.append(_op(abierta, None))
    return ops, problemas


def _op(ent, sal):
    lado = "compra" if ent["tipo"] == "COMPRA" else "venta"
    pts = None
    if sal is not None:
        pts = round((sal["precio"] - ent["precio"]) if lado == "compra" else (ent["precio"] - sal["precio"]), 2)
    return {"lado": lado, "entrada_ts": ent["ts"].isoformat(sep=" "), "entrada": ent["precio"], "lotes": ent["lotes"],
            "salida_ts": sal["ts"].isoformat(sep=" ") if sal else None, "salida": sal["precio"] if sal else None,
            "salida_tipo": sal["tipo"] if sal else None, "puntos": pts}


DEAL_RE = re.compile(r"(\d{2}:\d{2}:\d{2})(?:\.\d+)?\s+Trades\s+'[^']*':\s+deal #(\d+)\s+(buy|sell)\s+([\d.]+)\s+(\S+)\s+at\s+([\d.]+)\s+done")


def leer_diario_mt5(ruta, simbolo="NAS100"):
    """Diario del terminal MT5 (logs/AAAAMMDD.log, UTF-16, hora local de Italia).
    Devuelve (deals, problemas). Cada deal: ts (hora del servidor), id, lado, lotes, precio."""
    base = os.path.basename(ruta)
    fecha = dt.datetime.strptime(base[:8], "%Y%m%d").date()
    deals, ids, problemas, ultima = [], set(), [], None
    for linea in leer_texto(ruta).splitlines():
        h = re.search(r"\t(\d{2}:\d{2}:\d{2})", linea)
        if h:
            t = roma_a_servidor(dt.datetime.combine(fecha, dt.time.fromisoformat(h.group(1))))
            ultima = t if ultima is None else max(ultima, t)
        m = DEAL_RE.search(linea)
        if not m or m.group(5) != simbolo:
            continue
        hh, did, lado, lot, _sym, precio = m.groups()
        local = dt.datetime.combine(fecha, dt.time.fromisoformat(hh))
        if did in ids:
            problemas.append({"tipo": "deal_duplicado", "detalle": f"deal #{did}"})
            continue
        ids.add(did)
        deals.append({"ts": roma_a_servidor(local), "id": did, "lado": "compra" if lado == "buy" else "venta",
                      "lotes": round(float(lot), 2), "precio": float(precio)})
    return deals, problemas, ultima


# ---------------------------------------------------------------- contraste entre fuentes

def contrastar(ops_por_robot, deals, desde, hasta):
    """Busca cada entrada/salida de los robots en el diario de MT5 (independiente del robot).
    Devuelve lista de discrepancias. Un deal sin robot = operación omitida en el log."""
    usados, disc = set(), []

    def buscar(ts, lado, lotes, precio):
        mejor = None
        for i, d in enumerate(deals):
            if i in usados or d["lado"] != lado or abs(d["lotes"] - lotes) > 0.001:
                continue
            seg = abs((d["ts"] - ts).total_seconds())
            if seg <= TOL_TIEMPO and (mejor is None or seg < mejor[1]):
                mejor = (i, seg)
        return mejor

    for rid, ops in ops_por_robot.items():
        for o in ops:
            ent_ts = parse_ts(o["entrada_ts"])
            if not (desde <= ent_ts.date() <= hasta):
                continue
            m = buscar(ent_ts, o["lado"], o["lotes"], o["entrada"])
            if m is None:
                disc.append({"tipo": "entrada_sin_ejecucion", "robot": rid, "detalle": f"{o['entrada_ts']} {o['lado']} {o['entrada']}"})
            else:
                usados.add(m[0]); d = deals[m[0]]; o["deal_entrada"] = d["id"]
                if abs(d["precio"] - o["entrada"]) > TOL_PRECIO:
                    disc.append({"tipo": "precio_distinto", "robot": rid, "detalle": f"entrada {o['entrada_ts']}: robot {o['entrada']} / MT5 {d['precio']} (deal #{d['id']})"})
            if o["salida"] is None:
                continue
            sal_ts = parse_ts(o["salida_ts"])
            contrario = "venta" if o["lado"] == "compra" else "compra"
            m = buscar(sal_ts, contrario, o["lotes"], o["salida"])
            if m is None:
                disc.append({"tipo": "salida_sin_ejecucion", "robot": rid, "detalle": f"{o['salida_ts']} {o['salida_tipo']} {o['salida']} (puede ser un stop ejecutado con la compu apagada)"})
            else:
                usados.add(m[0]); d = deals[m[0]]; o["deal_salida"] = d["id"]
                if abs(d["precio"] - o["salida"]) > TOL_PRECIO:
                    disc.append({"tipo": "precio_distinto", "robot": rid, "detalle": f"salida {o['salida_ts']}: robot {o['salida']} / MT5 {d['precio']} (deal #{d['id']})"})
    for i, d in enumerate(deals):
        if i not in usados and desde <= d["ts"].date() <= hasta:
            disc.append({"tipo": "operacion_omitida", "robot": "?", "detalle": f"MT5 ejecutó deal #{d['id']} {d['lado']} {d['lotes']} a {d['precio']} ({d['ts']}) y ningún robot lo anotó"})
    return disc


# ---------------------------------------------------------------- auditoría

def fuente(nombre, tipo, conexion, ultima=None, desde=None, hasta=None, evidencia=None, limitaciones=None, estado=None):
    return {"nombre": nombre, "tipo": tipo, "conexion": conexion,
            "ultima_actualizacion": ultima.isoformat(sep=" ") if isinstance(ultima, dt.datetime) else ultima,
            "periodo_verificado": {"desde": str(desde) if desde else None, "hasta": str(hasta) if hasta else None},
            "evidencia": evidencia if evidencia is not None else [],
            "limitaciones": limitaciones if limitaciones is not None else [], "estado": estado}


def estado_fuente(f, periodo_hasta: dt.date, ahora: dt.datetime):
    lim = f["limitaciones"]
    if f["conexion"] != "ok":
        motivo = {"sin_permiso": "permiso insuficiente para leer la fuente", "desconectada": "la compu o el servicio no respondió",
                  "error": "error al leer la fuente", "no_consultada": "la fuente no se consultó"}.get(f["conexion"], f["conexion"])
        lim.append(motivo)
        return NO_VERIFICABLE
    if not f["evidencia"]:
        lim.append("sin evidencia verificable (sin archivo, hash ni ejecuciones)")
        return NO_VERIFICABLE
    ultima = parse_ts(f["ultima_actualizacion"]) if f["ultima_actualizacion"] else None
    if ultima is None:
        lim.append("no se sabe cuándo se actualizó")
        return NO_VERIFICABLE
    ultima = a_servidor(ultima)
    fin = min(periodo_hasta, ahora.date())  # si se audita a mitad de semana, se pide hasta hoy
    hasta_cubierto = parse_ts(f["periodo_verificado"]["hasta"]) if f["periodo_verificado"]["hasta"] else None
    if hasta_cubierto is None or hasta_cubierto.date() < fin or ultima.date() < fin:
        lim.append(f"datos solo hasta {ultima:%d/%m %H:%M} (hora del servidor); el período pedido termina el {fin:%d/%m}")
        return DESACTUALIZADO
    return f.get("estado") or VERIFICADO


def auditar(logs_dir, desde: dt.date, hasta: dt.date, ahora: dt.datetime, diario_dir=None,
            conexion_logs="ok", conexion_diario="ok"):
    """Auditoría completa de los robots de la demo. Nunca devuelve 0 operaciones si no puede verificarlo."""
    alertas, fuentes, robots = [], [], {}
    ops_por_robot = {}
    # 1) logs de los robots
    archivos = sorted(glob.glob(os.path.join(logs_dir, "RGM_*_log.csv"))) if (logs_dir and conexion_logs == "ok") else []
    if conexion_logs == "ok" and not archivos:
        conexion_logs = "error"
    ultima_log, evid, lim_logs, dias_con_registro = None, [], [], set()
    for ruta in archivos:
        base = os.path.basename(ruta).replace("_log.csv", "")
        if base not in ROBOTS:
            continue
        rid, nombre = ROBOTS[base]
        eventos, prob = leer_log_robot(ruta)
        ops, prob2 = reconstruir_operaciones(eventos)
        ops_por_robot[rid] = ops
        evid.append({"archivo": os.path.basename(ruta), "sha256": sha256(ruta), "filas": len(eventos)})
        # frescura = último evento escrito por el robot (el mtime no sirve: cambia al copiar el archivo)
        u = eventos[-1]["ts"] if eventos else None
        if u is not None:
            ultima_log = u if ultima_log is None else max(ultima_log, u)
        for e in eventos:
            if desde <= e["ts"].date() <= hasta:
                dias_con_registro.add(e["ts"].date())
        for p in prob + prob2:
            p = dict(p, robot=rid)
            if p["tipo"] == "duplicada":
                en_periodo = desde <= p["ts"].date() <= hasta
                alertas.append({"control": "duplicadas", "nivel": "alerta" if en_periodo else "aviso", "robot": rid, "detalle": f"fila repetida en el log (línea {p['linea']} = línea {p['igual_a_linea']}): {p['detalle']}. Se contó una sola vez."})
            elif p["tipo"] in ("entrada_sin_salida", "salida_sin_entrada", "fila_rota", "fuera_de_orden"):
                alertas.append({"control": "omitidas" if "sin" in p["tipo"] else "formato",
                                "nivel": "aviso" if p["tipo"] == "fuera_de_orden" else "alerta", "robot": rid, "detalle": f"{p['tipo']}: {p.get('detalle', '')}"})
        semana = [o for o in ops if desde <= parse_ts(o["entrada_ts"]).date() <= hasta]
        cerr = [o for o in ops if o["puntos"] is not None]
        robots[rid] = {"nombre": nombre, "ops_periodo": semana, "ops_total": len(ops),
                       "ganadas_total": sum(1 for o in cerr if o["puntos"] > 0), "puntos_total": round(sum(o["puntos"] for o in cerr), 2)}
    f_logs = fuente("Logs de los robots (MQL5\\Files\\RGM_*_log.csv)", "mt5_ea_log", conexion_logs, ultima_log,
                    min(dias_con_registro) if dias_con_registro else None,
                    min(ultima_log.date(), hasta) if ultima_log else None, evid, lim_logs)
    est_logs = estado_fuente(f_logs, hasta, ahora)
    faltan = [d for d in dias_habiles(desde, hasta) if d not in dias_con_registro]
    if est_logs in (VERIFICADO, PARCIAL) and faltan:
        lim_logs.append("días hábiles sin ningún registro (MT5 probablemente cerrado; lo de esos días no se puede verificar): "
                        + ", ".join(DIAS_ES[d.weekday()] + d.strftime(" %d/%m") for d in faltan))
        est_logs = peor(est_logs, PARCIAL)
        alertas.append({"control": "obsoletos", "nivel": "aviso", "detalle": lim_logs[-1]})
    f_logs["estado"] = est_logs
    fuentes.append(f_logs)

    # 2) diario de MT5 (segunda fuente, independiente del robot)
    deals, ev_diario, ultima_diario = [], [], None
    if diario_dir and conexion_diario == "ok":
        rutas = [r for r in sorted(glob.glob(os.path.join(diario_dir, "2*.log")))
                 if desde <= dt.datetime.strptime(os.path.basename(r)[:8], "%Y%m%d").date() <= hasta + dt.timedelta(days=1)]
        for r in rutas:
            d, prob, ult = leer_diario_mt5(r)
            deals += d
            ev_diario.append({"archivo": os.path.basename(r), "sha256": sha256(r), "ejecuciones": len(d)})
            if ult is not None:
                ultima_diario = ult if ultima_diario is None else max(ultima_diario, ult)
            for p in prob:
                alertas.append({"control": "duplicadas", "nivel": "alerta", "detalle": f"{p['tipo']}: {p['detalle']}"})
        if not rutas:
            conexion_diario = "error"
    elif not diario_dir:
        conexion_diario = "no_consultada"
    f_diario = fuente("Diario del terminal MT5 (logs\\AAAAMMDD.log)", "mt5_journal", conexion_diario, ultima_diario,
                      desde if ev_diario else None, min(ultima_diario.date(), hasta) if ultima_diario else None, ev_diario, [])
    f_diario["estado"] = estado_fuente(f_diario, hasta, ahora)
    fuentes.append(f_diario)

    # 3) contraste
    contrastado = f_logs["estado"] in (VERIFICADO, PARCIAL) and f_diario["estado"] in (VERIFICADO, PARCIAL)
    disc = contrastar(ops_por_robot, deals, desde, hasta) if contrastado else []
    for x in disc:
        alertas.append({"control": "omitidas" if x["tipo"] in ("operacion_omitida", "entrada_sin_ejecucion") else "discrepancias",
                        "nivel": "alerta", "robot": x["robot"], "detalle": x["detalle"]})
    estado = peor(f_logs["estado"])
    if not contrastado:
        estado = peor(estado, PARCIAL)
        if f_logs["estado"] in (VERIFICADO, PARCIAL):
            lim_logs.append("sin contraste con el diario de MT5: los números salen solo del log del robot")
    if disc:
        estado = peor(estado, PARCIAL)
    if any(a["control"] == "duplicadas" and a["nivel"] == "alerta" for a in alertas):
        estado = peor(estado, PARCIAL)

    # 4) conteos: solo si la fuente cubre el período. Si no, None = SIN DATO (jamás 0)
    puede_contar = estado in (VERIFICADO, PARCIAL)
    resumen = {}
    for rid, (_, nombre) in {v[0]: v for v in ROBOTS.values()}.items():
        r = robots.get(rid)
        if not puede_contar or r is None:
            resumen[rid] = {"nombre": nombre, "operaciones": None, "ganadas": None, "puntos": None,
                            "texto": "SIN DATO (no se pudo verificar)"}
            continue
        cerradas = [o for o in r["ops_periodo"] if o["puntos"] is not None]
        abiertas = len(r["ops_periodo"]) - len(cerradas)
        resumen[rid] = {"nombre": nombre, "operaciones": len(r["ops_periodo"]),
                        "ganadas": sum(1 for o in cerradas if o["puntos"] > 0),
                        "puntos": round(sum(o["puntos"] for o in cerradas), 2) if cerradas else 0.0,
                        "sin_resultado": abiertas, "ops_total": r["ops_total"], "ganadas_total": r["ganadas_total"],
                        "puntos_total": r["puntos_total"], "detalle": r["ops_periodo"]}
    return {"generado": ahora.isoformat(sep=" ", timespec="minutes"),
            "periodo_requerido": {"desde": str(desde), "hasta": str(hasta)},
            "estado_integridad": estado, "fuentes": fuentes, "robots": resumen, "alertas": alertas,
            "contrastado": contrastado, "ejecuciones_mt5": len(deals)}


def auditar_torre(ruta_torre, desde: dt.date, hasta: dt.date, ahora: dt.datetime, conexion="ok"):
    """Para agentes que solo ven el edificio (Coordinador): el edificio es una fuente SECUNDARIA.
    Si su último dato es anterior al fin del período, todo lo de robots queda 🟠 y sin números."""
    alertas, data = [], None
    if conexion == "ok":
        try:
            with open(ruta_torre, encoding="utf-8") as fh:
                txt = fh.read()
            data = json.loads(txt[txt.index("{"):].rstrip().rstrip(";"))
        except Exception as e:  # noqa: BLE001
            conexion = "error"
            alertas.append({"control": "permisos", "nivel": "alerta", "detalle": f"no se pudo leer torre.js: {e}"})
    integ = (data or {}).get("integridad") or {}
    ultima = None
    if integ.get("datos_hasta"):
        ultima = parse_ts(integ["datos_hasta"])
    elif data:
        # torre.js viejo (sin sello): el mejor dato es el último evento anotado, NO la fecha en que se generó
        evs = [parse_ts(e["fecha"]) for r in data.get("robots", []) for e in r.get("eventos", []) if e.get("fecha")]
        ultima = max(evs) if evs else None
        alertas.append({"control": "sin_evidencia", "nivel": "aviso",
                        "detalle": "torre.js no trae sello de integridad: se usa la fecha del último evento anotado"})
    ev = [{"archivo": os.path.basename(ruta_torre), "sha256": sha256(ruta_torre)}] if data else []
    f = fuente("Edificio RGM Virtual Headquarters (torre.js)", "torre", conexion, ultima,
               None, ultima.date() if ultima else None, ev, [])
    est = estado_fuente(f, hasta, ahora)
    if integ.get("estado_integridad"):
        est = peor(est, integ["estado_integridad"])
        if integ["estado_integridad"] != VERIFICADO:
            f["limitaciones"].append(f"el Operador marcó sus propios datos como {ETIQUETA[integ['estado_integridad']]}")
    est = peor(est, PARCIAL)  # el edificio es una copia: nunca es 🟢 por sí solo
    if est == PARCIAL and not integ:
        f["limitaciones"].append("fuente secundaria (copia de los logs), sin contraste con MT5")
    f["estado"] = est
    puede = est in (VERIFICADO, PARCIAL) and integ.get("robots")
    robots = integ.get("robots") if puede else {v[0]: {"nombre": v[1], "operaciones": None, "texto": "SIN DATO (no se pudo verificar)"} for v in ROBOTS.values()}
    if est in (DESACTUALIZADO, NO_VERIFICABLE):
        alertas.append({"control": "obsoletos" if est == DESACTUALIZADO else "permisos", "nivel": "alerta",
                        "detalle": "; ".join(f["limitaciones"])})
    return {"generado": ahora.isoformat(sep=" ", timespec="minutes"), "periodo_requerido": {"desde": str(desde), "hasta": str(hasta)},
            "estado_integridad": est, "fuentes": [f], "robots": robots, "alertas": alertas, "contrastado": False}


# ---------------------------------------------------------------- informes

CAMPOS_FUENTE = ("nombre", "ultima_actualizacion", "periodo_verificado", "conexion", "estado", "evidencia", "limitaciones")
# Frases que afirman "cero" o "todo bien". Solo se permiten con 🟢 VERIFICADO.
FRASES_CERO = [
    r"\bno (hizo|hicieron|hubo|tuvo|tuvieron|registr\w+) (ninguna )?operaci\w*", r"\bsin operaci\w*", r"\b0 operaci\w*", r"\bcero operaci\w*",
    r"\bno operaron\b", r"\bno oper[oó]\b", r"\bno hubo errores\b", r"\bsin errores\b", r"\b0 errores\b", r"\bsin incidentes\b",
    r"\bno hubo incidentes\b", r"\bno ten[eé]s nada que hacer\b", r"\bnada que hacer\b", r"\bte toca:?\**\s*nada\b",
    r"\bno hace falta que (hagas|decidas) nada\b", r"\btodo (est[aá] )?normal\b", r"\btodo bien\b",
]


def validar_informe(inf):
    """Devuelve lista de errores. Lista vacía = el informe se puede mandar."""
    err = []
    for k in ("agente", "periodo_requerido", "fuentes", "estado_integridad", "texto"):
        if not inf.get(k):
            err.append(f"falta el campo obligatorio '{k}'")
    fuentes = inf.get("fuentes") or []
    if not fuentes:
        err.append("informe sin fuente primaria")
    for i, f in enumerate(fuentes):
        for k in CAMPOS_FUENTE:
            if k not in f or f[k] in (None, "") or (k == "periodo_verificado" and not (f[k] or {}).get("hasta") and f.get("estado") in (VERIFICADO, PARCIAL)):
                err.append(f"fuente {i + 1} ({f.get('nombre', '?')}): falta '{k}'")
        if f.get("estado") not in ORDEN:
            err.append(f"fuente {i + 1}: estado inválido {f.get('estado')!r}")
        if f.get("conexion") not in CONEXIONES:
            err.append(f"fuente {i + 1}: estado de conexión inválido {f.get('conexion')!r}")
        if f.get("estado") in (VERIFICADO, PARCIAL) and not f.get("evidencia"):
            err.append(f"fuente {i + 1}: dice {f.get('estado')} pero no trae evidencia verificable")
        if f.get("conexion") != "ok" and f.get("estado") in (VERIFICADO, PARCIAL):
            err.append(f"fuente {i + 1}: conexión '{f.get('conexion')}' no puede dar {f.get('estado')}")
    if fuentes and inf.get("estado_integridad") in ORDEN:
        minimo = peor(*[f.get("estado") for f in fuentes if f.get("primaria", True)])
        if ORDEN.index(inf["estado_integridad"]) < ORDEN.index(minimo):
            err.append(f"estado_integridad {inf['estado_integridad']} es mejor que el de sus fuentes ({minimo}): no se puede subir")
    est = inf.get("estado_integridad")
    for a in inf.get("afirmaciones") or []:
        v = a.get("valor")
        if a.get("tipo") in ("operaciones", "errores", "incidentes"):
            if est in (DESACTUALIZADO, NO_VERIFICABLE) and v is not None:
                err.append(f"afirma {a['tipo']}={v} ({a.get('robot', '')}) con datos {ETIQUETA[est]}: tiene que ser SIN DATO")
            parcial_ok = est == PARCIAL and a.get("alcance") == "dias_con_registro"
            if v == 0 and est != VERIFICADO and not parcial_ok:
                err.append(f"afirma cero {a['tipo']} ({a.get('robot', '')}) sin datos 🟢 VERIFICADOS: la ausencia de datos no es cero")
        if a.get("tipo") == "sin_acciones" and est != VERIFICADO:
            err.append("dice que Maca no tiene nada que hacer, pero los datos no están 🟢 VERIFICADOS")
    texto = inf.get("texto") or ""
    if est != VERIFICADO:
        for patron in FRASES_CERO:
            m = re.search(patron, texto, re.IGNORECASE)
            if m:
                err.append(f"el texto dice «{m.group(0)}» con datos {ICONO.get(est, '')} {ETIQUETA.get(est, est)}")
    if est in ICONO and ICONO[est] not in texto:
        err.append(f"el texto no muestra el estado de integridad ({ICONO[est]} {ETIQUETA[est]})")
    return err


def contradicciones(informes):
    """Compara informes de distintos agentes sobre el mismo período. Devuelve alertas."""
    alertas = []
    for i, a in enumerate(informes):
        for b in informes[i + 1:]:
            pa, pb = a.get("periodo_requerido", {}), b.get("periodo_requerido", {})
            if not pa or not pb or pa.get("hasta", "") < pb.get("desde", "") or pb.get("hasta", "") < pa.get("desde", ""):
                continue
            ra, rb = a.get("robots") or {}, b.get("robots") or {}
            for rid in set(ra) & set(rb):
                va, vb = (ra[rid] or {}).get("operaciones"), (rb[rid] or {}).get("operaciones")
                if va is not None and vb is not None and va != vb and pa == pb:
                    alertas.append({"control": "contradicciones", "nivel": "alerta",
                                    "detalle": f"{rid}: {a.get('agente')} dice {va} operaciones y {b.get('agente')} dice {vb}"})
            ca = {f.get("tipo"): f.get("conexion") for f in a.get("fuentes", [])}
            cb = {f.get("tipo"): f.get("conexion") for f in b.get("fuentes", [])}
            for t in set(ca) & set(cb):
                if (ca[t] == "ok") != (cb[t] == "ok"):
                    alertas.append({"control": "contradicciones", "nivel": "alerta",
                                    "detalle": f"fuente {t}: {a.get('agente')} dice conexión '{ca[t]}' y {b.get('agente')} dice '{cb[t]}'"})
            ea, eb = a.get("estado_integridad"), b.get("estado_integridad")
            if ea and eb and a.get("dice_ok") and eb in (DESACTUALIZADO, NO_VERIFICABLE):
                alertas.append({"control": "contradicciones", "nivel": "alerta",
                                "detalle": f"{a.get('agente')} muestra 'ok' pero {b.get('agente')} está {ICONO[eb]} {ETIQUETA[eb]}"})
    return alertas


def bloque(integ):
    """Bloque de integridad, obligatorio al principio de todo informe operativo."""
    est = integ["estado_integridad"]
    p = integ["periodo_requerido"]
    lineas = [f"{ICONO[est]} **Integridad: {ETIQUETA[est]}** · período pedido {p['desde']} a {p['hasta']}"]
    for f in integ["fuentes"]:
        pv = f["periodo_verificado"]
        ev = ", ".join(e.get("archivo", "") + (f" sha256 {e['sha256'][:12]}" if e.get("sha256") else "") for e in f["evidencia"][:4]) or "ninguna"
        lineas.append(f"- {ICONO[f['estado']]} {f['nombre']} · conexión: {f['conexion']} · última actualización: {f['ultima_actualizacion'] or 'desconocida'}"
                      f" · verificado: {pv.get('desde') or '—'} a {pv.get('hasta') or '—'} · evidencia: {ev}")
        for l in f["limitaciones"]:
            lineas.append(f"  - Limitación: {l}")
    for a in integ.get("alertas", []):
        if a.get("nivel") == "alerta":
            lineas.append(f"- ⚠️ {a['control']}: {a['detalle']}")
    return "\n".join(lineas)


def sellar_torre(ruta_torre, integ, salida=None):
    """Mete el estado de integridad en torre_data.js y quita los 'sin operaciones' que no estén verificados."""
    with open(ruta_torre, encoding="utf-8") as fh:
        txt = fh.read()
    data = json.loads(txt[txt.index("{"):].rstrip().rstrip(";"))
    f = integ["fuentes"][0]
    data["integridad"] = {"estado_integridad": integ["estado_integridad"], "icono": ICONO[integ["estado_integridad"]],
                          "etiqueta": ETIQUETA[integ["estado_integridad"]], "sellado": integ["generado"],
                          "datos_hasta": f["ultima_actualizacion"], "periodo_requerido": integ["periodo_requerido"],
                          "fuentes": [{k: x[k] for k in ("nombre", "conexion", "estado", "ultima_actualizacion", "limitaciones")} for x in integ["fuentes"]],
                          "alertas": [a["detalle"] for a in integ["alertas"] if a.get("nivel") == "alerta"][:12],
                          "robots": {k: {kk: vv for kk, vv in v.items() if kk != "detalle"} for k, v in integ["robots"].items()}}
    if f["ultima_actualizacion"]:
        data["generado"] = parse_ts(f["ultima_actualizacion"]).strftime("%d/%m/%Y %H:%M") + " (servidor)"
    if integ["estado_integridad"] in (DESACTUALIZADO, NO_VERIFICABLE):
        for r in data.get("robots", []):
            if r.get("activo"):
                r["resultado"] = f"SIN DATO desde {data['generado']} · {ICONO[integ['estado_integridad']]} {ETIQUETA[integ['estado_integridad']]}"
                r["esperado_ok"] = None
        data.setdefault("alertas", []).insert(0, f"{ICONO[integ['estado_integridad']]} Datos de los robots {ETIQUETA[integ['estado_integridad']]}: "
                                                 + "; ".join(f["limitaciones"]))
    else:
        for r in data.get("robots", []):
            if not r.get("activo"):
                continue
            iv = integ["robots"].get(r.get("id")) or {}
            tot = iv.get("ops_total")
            if tot is None:
                continue
            if (r.get("entradas") != tot) or ("sin operaciones" in (r.get("resultado") or "") and tot > 0):
                data.setdefault("alertas", []).insert(0, f"⚠️ Contradicción corregida: el edificio decía «{r.get('resultado')}» para {r.get('nombre')}, "
                                                         f"pero los logs contrastados con MT5 tienen {tot} operaciones.")
            pts = iv.get("puntos_total") or 0.0
            r["entradas"] = tot
            r["resultado"] = (f"{tot} op. · {iv.get('ganadas_total', 0)} ganadas · " + f"{pts:+.1f}".replace(".", ",").replace("-", "−") + " pts"
                              if tot else "ninguna operación anotada en los días con registro")
            r["resultado"] += f" · {ICONO[integ['estado_integridad']]}"
            data["alertas"] = [a for a in data.get("alertas", []) if not (tot and a.startswith("Sin operaciones todavía") and r.get("nombre", "#")[:8] in a)]
    out = "window.TORRE=" + json.dumps(data, ensure_ascii=False) + ";\n"
    with open(salida or ruta_torre, "w", encoding="utf-8") as fh:
        fh.write(out)
    return data


def _json_default(o):
    if isinstance(o, (dt.datetime, dt.date)):
        return o.isoformat()
    raise TypeError(o)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for n in ("auditar", "auditar-torre"):
        s = sub.add_parser(n)
        s.add_argument("--desde", required=True, type=dt.date.fromisoformat)
        s.add_argument("--hasta", required=True, type=dt.date.fromisoformat)
        s.add_argument("--ahora", type=parse_ts, default=None, help="hora del servidor; por defecto, ahora")
        s.add_argument("--salida", default="integridad.json")
        if n == "auditar":
            s.add_argument("--logs", help="carpeta con RGM_*_log.csv")
            s.add_argument("--diario", help="carpeta con el diario de MT5 (AAAAMMDD.log)")
            s.add_argument("--conexion-logs", default="ok", choices=CONEXIONES)
            s.add_argument("--conexion-diario", default="ok", choices=CONEXIONES)
        else:
            s.add_argument("--torre", required=True)
            s.add_argument("--conexion", default="ok", choices=CONEXIONES)
    s = sub.add_parser("sellar-torre"); s.add_argument("torre"); s.add_argument("integridad")
    s = sub.add_parser("validar"); s.add_argument("informe")
    s = sub.add_parser("contradicciones"); s.add_argument("informes", nargs="+")
    s = sub.add_parser("bloque"); s.add_argument("integridad")
    a = ap.parse_args(argv)

    if a.cmd in ("auditar", "auditar-torre"):
        ahora = a.ahora or a_servidor(dt.datetime.now(dt.timezone.utc))
        if a.cmd == "auditar":
            conex = a.conexion_logs if a.logs else "no_consultada"
            r = auditar(a.logs, a.desde, a.hasta, ahora, a.diario, conex, a.conexion_diario)
        else:
            r = auditar_torre(a.torre, a.desde, a.hasta, ahora, a.conexion)
        json.dump(r, open(a.salida, "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=_json_default)
        print(bloque(r))
        return 0
    if a.cmd == "sellar-torre":
        sellar_torre(a.torre, json.load(open(a.integridad, encoding="utf-8")))
        print("ok")
        return 0
    if a.cmd == "bloque":
        print(bloque(json.load(open(a.integridad, encoding="utf-8"))))
        return 0
    if a.cmd == "validar":
        errores = validar_informe(json.load(open(a.informe, encoding="utf-8")))
        if errores:
            print("❌ INFORME RECHAZADO: no se puede mandar así.")
            for e in errores:
                print(" -", e)
            return 1
        print("✅ informe válido")
        return 0
    if a.cmd == "contradicciones":
        al = contradicciones([json.load(open(p, encoding="utf-8")) for p in a.informes])
        for x in al:
            print("⚠️", x["detalle"])
        return 1 if al else 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
