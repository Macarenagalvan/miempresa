#!/usr/bin/env python3
"""Genera equipo.js (window.TORRE_EQUIPO) para el piso EQUIPO de RGM Virtual Headquarters.

Uso: python3 gen_equipo.py triggers.json equipo.js [integridad.json]
  integridad.json (opcional): salida de integridad/rgm_integridad.py auditar. Si el Operador no pudo
  leer o verificar los datos, su piso dice "sin datos" en vez de "ok" (protocolo P0 del 20/12/2026).
  triggers.json: lista (o {"data":[...]}) de tareas programadas con name, cron_expression,
  next_run_at y last_run {status, fired_at}. Sale de list_triggers.
Lee el buzón (pull requests hacia rgm-buzon y sus comentarios) con `gh api`.
Si gh falla, el piso se arma igual, sin la parte del buzón.
"""
import json, re, subprocess, sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

REPO = "macarenagalvan/miempresa"
ROMA = ZoneInfo("Europe/Rome")
DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
CRON_DIAS = {"0": "dom", "1": "lun", "2": "mar", "3": "mié", "4": "jue", "5": "vie", "6": "sáb", "7": "dom"}

# Equipo fijo: nombre de la tarea programada -> (agente, quién, qué hace)
EQUIPO = [
    ("Parte Nasdaq · antes de Londres", "Parte AM", "Claude", "Parte del Nasdaq antes de Londres"),
    ("Parte Nasdaq · antes de NY", "Parte PM", "Claude", "Parte del Nasdaq antes de Nueva York"),
    ("Parte Nasdaq · antes de Asia", "Parte Asia", "Claude", "Parte del Nasdaq a la noche"),
    ("Agente Operador demo + Riesgo (RGM)", "Operador + Riesgo", "Claude", "Revisa los robots de la demo y actualiza el edificio"),
    ("Agente Investigador (RGM)", "Investigador", "Claude", "Trae una estrategia publicada al buzón"),
    ("AUDITOR", "Auditor externo", "ChatGPT", "Revisa propuestas y backtests del buzón"),
    ("Agente Datos (RGM)", "Datos", "Claude", "Revisa que los datos de NAS100 y MNQ estén al día"),
    ("Agente Backtester (RGM)", "Backtester", "Claude", "Prueba lo que aprobaste"),
    ("Noticias USD de carpeta roja en Google Calendar", "Noticias", "Claude", "Carga las noticias fuertes en tu calendario"),
    ("Agente Coordinador (RGM)", "Coordinador", "Claude", "Te manda el resumen del domingo"),
]


def roma(iso):
    if not iso:
        return None
    d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return d.astimezone(ROMA)


def fmt(d):
    return f"{DIAS[d.weekday()]} {d:%d/%m %H:%M}" if d else "—"


def cuando(cron):
    m = re.match(r"(?:CRON_TZ=\S+\s+)?(\d+)\s+(\d+)\s+\S+\s+\S+\s+(\S+)", cron or "")
    if not m:
        return "—"
    mi, h, dw = m.groups()
    if dw == "*":
        dias = "todos los días"
    elif "-" in dw:
        a, b = dw.split("-")
        dias = f"{CRON_DIAS[a]}–{CRON_DIAS[b]}"
    else:
        dias = " y ".join(CRON_DIAS[x] for x in dw.split(","))
    return f"{dias} {int(h):02d}:{int(mi):02d}"


def gh(path):
    try:
        out = subprocess.run(["gh", "api", path], capture_output=True, text=True, timeout=60)
        return json.loads(out.stdout) if out.returncode == 0 else None
    except Exception:
        return None


def veredicto(texto):
    t = texto.upper()
    if "RECHAZO" in t or "🔴" in texto:
        return "RECHAZO"
    if "CON OBSERVACIONES" in t or "🟡" in texto:
        return "CON OBSERVACIONES"
    if "APRUEBO" in t or "🟢" in texto:
        return "APRUEBO"
    return "COMENTÓ"


def es_auditor(c):
    """Comentario del auditor: lo pega Maca (el repo es público) y empieza con 'Auditor RGM ALGO'
    o con 'VEREDICTO DEL AUDITOR' (a veces en negrita). Antes solo se reconocía el primero."""
    if (c.get("user") or {}).get("login", "").lower() != "macarenagalvan":
        return False
    t = re.sub(r"^[\s*#_>]+", "", c.get("body", "")).upper()
    return t.startswith("AUDITOR RGM ALGO") or t.startswith("VEREDICTO DEL AUDITOR")


def main():
    raw = json.load(open(sys.argv[1]))
    trig = raw.get("data", raw) if isinstance(raw, dict) else raw
    por_nombre = {t["name"]: t for t in trig}
    integ = None
    if len(sys.argv) > 3:
        try:
            integ = json.load(open(sys.argv[3], encoding="utf-8"))
        except Exception:
            integ = {"estado_integridad": "NO_VERIFICABLE", "fuentes": [{"limitaciones": ["no se pudo leer integridad.json"]}]}

    # Buzón y auditor
    buzon, ult_aud, ult_prop, ult_res = [], None, None, None
    prs = gh(f"repos/{REPO}/pulls?base=rgm-buzon&state=all&per_page=50")
    hay_buzon = prs is not None
    for pr in sorted(prs or [], key=lambda p: p["created_at"]):
        titulo = pr["title"]
        if titulo.startswith("[PRUEBA]"):
            continue
        aud = None
        for c in gh(f"repos/{REPO}/issues/{pr['number']}/comments") or []:
            if es_auditor(c):
                aud = {"v": veredicto(c["body"]), "fecha": roma(c["created_at"])}
        estado = "abierto" if pr["state"] == "open" else ("aceptado" if pr.get("merged_at") else "cerrado")
        fila = {"n": pr["number"], "fecha": f"{roma(pr['created_at']):%d/%m}", "titulo": titulo,
                "estado": estado, "auditor": aud["v"] if aud else "sin revisar", "url": pr["html_url"]}
        buzon.append(fila)
        if aud and (not ult_aud or aud["fecha"] > ult_aud["fecha"]):
            ult_aud = {**aud, "titulo": titulo}
        if titulo.startswith("[PROPUESTA]"):
            ult_prop = fila
        if titulo.startswith("[RESULTADO]"):
            ult_res = fila

    agentes = []
    for clave, nombre, quien, rol in EQUIPO:
        if clave == "AUDITOR":
            agentes.append({"nombre": nombre, "quien": quien, "rol": rol, "cuando": "lun 13:00 y mié 18:00",
                            "ultimo": fmt(ult_aud["fecha"]) if ult_aud else "—", "proximo": "—",
                            "estado": "ok" if ult_aud else "espera",
                            "hizo": (f"{ult_aud['v']} · {ult_aud['titulo']}" if ult_aud else "Todavía no revisó nada del buzón.")})
            continue
        t = por_nombre.get(clave)
        if not t:
            continue
        lr = t.get("last_run") or {}
        st = lr.get("status", "")
        estado = "ok" if st.endswith("SUCCEEDED") else ("falló" if st.endswith("FAILED") else ("espera" if not st else "revisar"))
        hizo = rol
        if nombre == "Operador + Riesgo":
            if integ is None:
                estado, hizo = ("sin datos" if estado == "ok" else estado), "Corrió, pero no dejó estado de integridad: no se sabe si pudo leer MT5."
            elif integ.get("estado_integridad") in ("NO_VERIFICABLE", "DESACTUALIZADO"):
                lim = "; ".join(l for f in integ.get("fuentes", []) for l in f.get("limitaciones", []))[:200]
                estado, hizo = "sin datos", f"Corrió, pero no pudo verificar los robots: {lim}"
            else:
                hizo = f"Revisó los robots · integridad {integ.get('estado_integridad')}"
        if nombre == "Investigador":
            hizo = f"Última propuesta: {ult_prop['titulo'][12:].strip()} · auditor: {ult_prop['auditor']}" if ult_prop else "Todavía no trajo propuestas."
        elif nombre == "Backtester":
            hizo = f"Último resultado: {ult_res['titulo'][12:].strip()} · auditor: {ult_res['auditor']}" if ult_res else "Todavía no probó nada (espera tu 'apruebo')."
        agentes.append({"nombre": nombre, "quien": quien, "rol": rol, "cuando": cuando(t.get("cron_expression")),
                        "ultimo": fmt(roma(lr.get("fired_at"))), "proximo": fmt(roma(t.get("next_run_at"))),
                        "estado": estado, "hizo": hizo})

    ahora = datetime.now(timezone.utc).astimezone(ROMA)
    data = {"generado": f"{ahora:%d/%m/%Y %H:%M}", "agentes": agentes, "buzon": buzon[-12:],
            "buzon_ok": hay_buzon,
            "pendientes": [b for b in buzon if b["estado"] == "abierto" and b["titulo"].startswith("[PROPUESTA]")]}
    with open(sys.argv[2], "w") as f:
        f.write("window.TORRE_EQUIPO=" + json.dumps(data, ensure_ascii=False) + ";\n")


if __name__ == "__main__":
    main()
