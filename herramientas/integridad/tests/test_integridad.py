"""Pruebas del protocolo de integridad (incidente P0 del 20/12/2026).

Cada prueba simula un escenario y verifica que el sistema emita una ALERTA o un estado
honesto en lugar de una conclusión incorrecta. Correr con:
    python3 -m unittest discover -s herramientas/integridad/tests -v
"""
import copy
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(AQUI))
import rgm_integridad as ri  # noqa: E402

REAL = os.path.join(AQUI, "fixtures", "real")
LOGS, DIARIO = os.path.join(REAL, "logs"), os.path.join(REAL, "diario")
TORRE_16 = os.path.join(REAL, "torre_publicada_20261216.js")
SEMANA = (dt.date(2026, 12, 14), dt.date(2026, 12, 18))
DOMINGO = dt.datetime(2026, 12, 20, 21, 13)  # hora del servidor cuando corrió el Coordinador

# Texto real del resumen del 20/12 (la parte de robots), que originó el incidente.
TEXTO_20_12 = ("📋 RGM · semana del 14/12\n\nTe toca: nada esta semana.\n\nRobots (demo, plata ficticia). Los datos del edificio "
               "llegan solo hasta el miércoles 16/12.\n- Vela grande 15m: esta semana no hizo operaciones.\n- Zona de ruido: esta "
               "semana no hizo operaciones.\n- No hubo errores.")


def informe_desde(integ, agente, texto, afirmaciones=None):
    return {"agente": agente, "periodo_requerido": integ["periodo_requerido"], "fuentes": integ["fuentes"],
            "estado_integridad": integ["estado_integridad"], "robots": integ["robots"], "texto": texto,
            "afirmaciones": afirmaciones or []}


class Tmp(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def copia_logs(self, filtro=None):
        d = os.path.join(self.tmp, "logs")
        os.makedirs(d, exist_ok=True)
        for n in os.listdir(LOGS):
            lineas = open(os.path.join(LOGS, n), encoding="cp1252").read().splitlines()
            if filtro:
                lineas = [lineas[0]] + [l for l in lineas[1:] if filtro(n, l)]
            open(os.path.join(d, n), "w", encoding="cp1252").write("\n".join(lineas) + "\n")
        return d


class T0_ReproduccionDelIncidente(Tmp):
    """El mismo error del 20/12 tiene que ser imposible de reproducir."""

    def test_edificio_viejo_queda_desactualizado_y_sin_numeros(self):
        r = ri.auditar_torre(TORRE_16, *SEMANA, DOMINGO)
        self.assertEqual(r["estado_integridad"], ri.DESACTUALIZADO)
        for rid, v in r["robots"].items():
            self.assertIsNone(v["operaciones"], f"{rid}: con datos viejos el conteo tiene que ser SIN DATO, no 0")
        self.assertTrue(any(a["control"] == "obsoletos" for a in r["alertas"]))

    def test_la_fecha_de_generado_no_engana(self):
        # torre.js dice generado=16/12, pero lo que importa es el último dato (16/12 13:55, antes de la sesión de NY)
        r = ri.auditar_torre(TORRE_16, *SEMANA, DOMINGO)
        self.assertTrue(r["fuentes"][0]["ultima_actualizacion"].startswith("2026-12-16 13:55"))

    def test_el_resumen_del_20_12_es_rechazado(self):
        r = ri.auditar_torre(TORRE_16, *SEMANA, DOMINGO)
        inf = informe_desde(r, "Coordinador", TEXTO_20_12, [
            {"tipo": "operaciones", "robot": "VELA", "valor": 0}, {"tipo": "operaciones", "robot": "ZONA", "valor": 0},
            {"tipo": "errores", "valor": 0}, {"tipo": "sin_acciones"}])
        errores = ri.validar_informe(inf)
        txt = " | ".join(errores)
        self.assertIn("no hizo operaciones", txt)
        self.assertIn("No hubo errores", txt)
        self.assertIn("Te toca: nada", txt)
        self.assertIn("nada que hacer", txt)
        self.assertIn("la ausencia de datos no es cero", txt)
        self.assertIn("no muestra el estado de integridad", txt)

    def test_version_correcta_del_resumen_pasa(self):
        r = ri.auditar_torre(TORRE_16, *SEMANA, DOMINGO)
        texto = ("🟠 Integridad: DESACTUALIZADO. Los datos de los robots llegan solo hasta el 16/12 13:55.\n"
                 "Te toca: dejar la compu prendida con la app de Claude para que el Operador lea MT5.\n"
                 "Robots: SIN DATO desde el 16/12 (no se pudo verificar).")
        inf = informe_desde(r, "Coordinador", texto, [{"tipo": "operaciones", "robot": "VELA", "valor": None}])
        self.assertEqual(ri.validar_informe(inf), [])


class T1_DatosObsoletos(Tmp):
    def test_logs_que_terminan_el_miercoles(self):
        d = self.copia_logs(lambda n, l: l[:10] <= "2026.12.16")
        r = ri.auditar(d, *SEMANA, DOMINGO, DIARIO)
        self.assertEqual(r["estado_integridad"], ri.DESACTUALIZADO)
        self.assertTrue(all(v["operaciones"] is None for v in r["robots"].values()))

    def test_auditoria_a_mitad_de_semana_pide_solo_hasta_hoy(self):
        r = ri.auditar(LOGS, dt.date(2026, 12, 15), dt.date(2026, 12, 18), dt.datetime(2026, 12, 17, 23, 30), DIARIO)
        self.assertIn(r["estado_integridad"], (ri.VERIFICADO, ri.PARCIAL))

    def test_dia_habil_sin_registro_es_parcial_no_cero(self):
        r = ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO)
        self.assertEqual(r["estado_integridad"], ri.PARCIAL)
        self.assertTrue(any("lun 14/12" in l for l in r["fuentes"][0]["limitaciones"]))


class T2_PermisosInsuficientes(Tmp):
    def test_sin_permiso_es_no_verificable(self):
        r = ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="sin_permiso", conexion_diario="sin_permiso")
        self.assertEqual(r["estado_integridad"], ri.NO_VERIFICABLE)
        self.assertTrue(all(v["operaciones"] is None for v in r["robots"].values()))
        self.assertIn("permiso insuficiente", " ".join(r["fuentes"][0]["limitaciones"]))

    def test_informe_sin_permiso_que_dice_sin_operaciones_es_rechazado(self):
        r = ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="sin_permiso")
        inf = informe_desde(r, "Operador", "🔴 NO VERIFICABLE. Hoy los robots: sin operaciones.")
        self.assertTrue(any("sin operaci" in e for e in ri.validar_informe(inf)))

    def test_no_se_puede_declarar_ok_una_fuente_sin_permiso(self):
        r = ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="sin_permiso")
        inf = informe_desde(r, "Operador", "🟢 VERIFICADO")
        inf["fuentes"] = copy.deepcopy(inf["fuentes"])
        inf["fuentes"][0]["estado"] = ri.VERIFICADO
        inf["estado_integridad"] = ri.VERIFICADO
        self.assertTrue(any("no puede dar" in e for e in ri.validar_informe(inf)))


class T3_Desconexion(Tmp):
    def test_compu_apagada(self):
        r = ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="desconectada", conexion_diario="desconectada")
        self.assertEqual(r["estado_integridad"], ri.NO_VERIFICABLE)
        self.assertIn("no respondió", " ".join(r["fuentes"][0]["limitaciones"]))

    def test_carpeta_vacia_no_es_cero(self):
        vacia = os.path.join(self.tmp, "vacia"); os.makedirs(vacia)
        r = ri.auditar(vacia, *SEMANA, DOMINGO, None)
        self.assertEqual(r["estado_integridad"], ri.NO_VERIFICABLE)
        self.assertTrue(all(v["operaciones"] is None for v in r["robots"].values()))

    def test_edificio_ilegible(self):
        r = ri.auditar_torre(os.path.join(self.tmp, "no_existe.js"), *SEMANA, DOMINGO)
        self.assertEqual(r["estado_integridad"], ri.NO_VERIFICABLE)


class T4_DiscrepanciasEntreFuentes(Tmp):
    def test_precios_del_robot_distintos_a_mt5(self):
        # Semana 07-11/12: los robots v1.00 anotaban el precio de la señal, no el de ejecución.
        r = ri.auditar(LOGS, dt.date(2026, 12, 7), dt.date(2026, 12, 11), dt.datetime(2026, 12, 13, 21, 13), DIARIO)
        disc = [a for a in r["alertas"] if a["control"] == "discrepancias"]
        self.assertGreaterEqual(len(disc), 5)
        self.assertTrue(any("26527.8" in a["detalle"] and "26540.15" in a["detalle"] for a in disc))
        self.assertNotEqual(r["estado_integridad"], ri.VERIFICADO)

    def test_sin_segunda_fuente_nunca_es_verde(self):
        r = ri.auditar(LOGS, dt.date(2026, 12, 15), dt.date(2026, 12, 18), DOMINGO, None)
        self.assertEqual(r["estado_integridad"], ri.PARCIAL)
        self.assertIn("sin contraste", " ".join(r["fuentes"][0]["limitaciones"]))


class T5_InformesSinEvidencia(Tmp):
    def test_fuente_sin_evidencia(self):
        r = ri.auditar(LOGS, dt.date(2026, 12, 15), dt.date(2026, 12, 18), DOMINGO, DIARIO)
        inf = informe_desde(r, "Operador", "🟢 VERIFICADO")
        inf["fuentes"] = copy.deepcopy(inf["fuentes"])
        for f in inf["fuentes"]:
            f["evidencia"] = []
        self.assertTrue(any("no trae evidencia" in e or "falta 'evidencia'" in e for e in ri.validar_informe(inf)))

    def test_informe_sin_fuentes_ni_estado(self):
        errores = ri.validar_informe({"agente": "Coordinador", "texto": "Esta semana todo normal."})
        self.assertTrue(any("fuente primaria" in e for e in errores))
        self.assertTrue(any("estado_integridad" in e for e in errores))

    def test_no_se_puede_subir_el_estado(self):
        r = ri.auditar_torre(TORRE_16, *SEMANA, DOMINGO)
        inf = informe_desde(r, "Coordinador", "🟢 todo verificado")
        inf["estado_integridad"] = ri.VERIFICADO
        self.assertTrue(any("no se puede subir" in e for e in ri.validar_informe(inf)))

    def test_cada_campo_obligatorio(self):
        r = ri.auditar(LOGS, dt.date(2026, 12, 15), dt.date(2026, 12, 18), DOMINGO, DIARIO)
        for campo in ri.CAMPOS_FUENTE:
            inf = informe_desde(r, "Operador", "🟡 PARCIAL")
            inf["fuentes"] = copy.deepcopy(inf["fuentes"])
            del inf["fuentes"][0][campo]
            self.assertTrue(any(campo in e for e in ri.validar_informe(inf)), campo)


class T6_ContradiccionesEntreAgentes(Tmp):
    def test_coordinador_vs_operador(self):
        op = informe_desde(ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO), "Operador", "🟡")
        co = informe_desde(ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO), "Coordinador", "🟡")
        co["robots"] = copy.deepcopy(co["robots"]); co["robots"]["VELA"]["operaciones"] = 0
        al = ri.contradicciones([op, co])
        self.assertTrue(any("VELA" in a["detalle"] for a in al))

    def test_operador_sin_acceso_mientras_otro_dice_conectado(self):
        op = informe_desde(ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="sin_permiso"), "Operador", "🔴")
        co = informe_desde(ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO), "Coordinador", "🟡")
        al = ri.contradicciones([op, co])
        self.assertTrue(any("mt5_ea_log" in a["detalle"] for a in al))

    def test_piso_equipo_dice_ok_pero_operador_sin_datos(self):
        equipo = {"agente": "Piso EQUIPO", "periodo_requerido": {"desde": "2026-12-14", "hasta": "2026-12-18"},
                  "estado_integridad": ri.VERIFICADO, "dice_ok": True, "fuentes": []}
        op = informe_desde(ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="sin_permiso"), "Operador", "🔴")
        self.assertTrue(ri.contradicciones([equipo, op]))

    def test_sin_contradiccion_no_hay_alerta(self):
        a = informe_desde(ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO), "Operador", "🟡")
        b = informe_desde(ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO), "Coordinador", "🟡")
        self.assertEqual(ri.contradicciones([a, b]), [])


class T7_OperacionesOmitidasODuplicadas(Tmp):
    def test_operacion_en_mt5_que_el_robot_no_anoto(self):
        d = self.copia_logs(lambda n, l: not (n.startswith("RGM_ZonaRuido") and l.startswith("2026.12.17")))
        r = ri.auditar(d, *SEMANA, DOMINGO, DIARIO)
        om = [a for a in r["alertas"] if a["control"] == "omitidas"]
        self.assertTrue(any("27035.82" in a["detalle"] for a in om))
        self.assertNotEqual(r["estado_integridad"], ri.VERIFICADO)

    def test_operacion_del_robot_que_mt5_no_ejecuto(self):
        d = self.copia_logs()
        with open(os.path.join(d, "RGM_ZonaRuido_log.csv"), "a", encoding="cp1252") as f:
            f.write("2026.12.17 20:00:00;NAS100;VENTA;27300.0;0.1;inventada\n2026.12.17 20:30:00;NAS100;SALIDA_VENTA;27250.0;0.1;\n")
        r = ri.auditar(d, *SEMANA, DOMINGO, DIARIO)
        self.assertTrue(any("entrada 2026-12-17 20:00" in a["detalle"] or "2026-12-17 20:00:00 venta" in a["detalle"]
                            for a in r["alertas"] if a["control"] == "omitidas"))

    def test_filas_duplicadas_se_cuentan_una_vez_y_avisan(self):
        r = ri.auditar(LOGS, dt.date(2026, 12, 7), dt.date(2026, 12, 11), dt.datetime(2026, 12, 13, 21, 13), DIARIO)
        dup = [a for a in r["alertas"] if a["control"] == "duplicadas"]
        self.assertEqual(len(dup), 4)
        self.assertEqual(r["robots"]["VELA"]["operaciones"], 4)

    def test_deal_duplicado_en_el_diario(self):
        dd = os.path.join(self.tmp, "diario"); shutil.copytree(DIARIO, dd)
        p = os.path.join(dd, "20261217.log")
        t = open(p, "rb").read().decode("utf-16")
        linea = [l for l in t.splitlines() if "deal #2027401562" in l][0]
        open(p, "wb").write(("\ufeff" + t.replace(linea, linea + "\r\n" + linea)).encode("utf-16-le"))
        r = ri.auditar(LOGS, *SEMANA, DOMINGO, dd)
        self.assertTrue(any("deal_duplicado" in a["detalle"] for a in r["alertas"]))

    def test_entrada_sin_salida_no_inventa_resultado(self):
        d = self.copia_logs(lambda n, l: not (n.startswith("RGM_VelaGrande") and "2026.12.18 16:55" in l))
        r = ri.auditar(d, *SEMANA, DOMINGO, DIARIO)
        self.assertEqual(r["robots"]["VELA"]["sin_resultado"], 1)
        self.assertEqual(r["robots"]["VELA"]["puntos"], 342.2)


class T8_ControlPositivo(Tmp):
    """Con datos completos y contrastados, el sistema da los números correctos (las 7 operaciones)."""

    def test_las_siete_operaciones_coinciden_con_mt5(self):
        r = ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO)
        rb = r["robots"]
        self.assertEqual((rb["VELA"]["operaciones"], rb["VELA"]["ganadas"], rb["VELA"]["puntos"]), (2, 1, 287.51))
        self.assertEqual((rb["ZONA"]["operaciones"], rb["ZONA"]["ganadas"], rb["ZONA"]["puntos"]), (3, 2, 485.05))
        self.assertEqual((rb["BFVG"]["operaciones"], rb["BFVG"]["ganadas"], rb["BFVG"]["puntos"]), (2, 0, -210.52))
        self.assertFalse([a for a in r["alertas"] if a["control"] in ("discrepancias", "omitidas")])
        for v in rb.values():
            for o in v["detalle"]:
                self.assertIn("deal_entrada", o); self.assertIn("deal_salida", o)
        self.assertEqual(r["ejecuciones_mt5"], 14)

    def test_semana_completa_y_contrastada_es_verde(self):
        r = ri.auditar(LOGS, dt.date(2026, 12, 15), dt.date(2026, 12, 18), DOMINGO, DIARIO)
        self.assertEqual(r["estado_integridad"], ri.VERIFICADO)
        inf = informe_desde(r, "Operador", "🟢 VERIFICADO. Vela grande: 2 operaciones.", [{"tipo": "errores", "valor": 0}])
        self.assertEqual(ri.validar_informe(inf), [])


class T9_EdificioSellado(Tmp):
    def test_sello_desactualizado_borra_el_sin_operaciones(self):
        t = os.path.join(self.tmp, "torre.js"); shutil.copy(TORRE_16, t)
        r = ri.auditar(None, *SEMANA, DOMINGO, None, conexion_logs="sin_permiso")
        data = ri.sellar_torre(t, r)
        self.assertEqual(data["integridad"]["estado_integridad"], ri.NO_VERIFICABLE)
        for rob in data["robots"]:
            self.assertNotIn("sin operaciones", rob["resultado"])
            self.assertIn("SIN DATO", rob["resultado"])
        self.assertTrue(data["alertas"][0].startswith("🔴"))

    def test_sello_viaja_al_coordinador(self):
        t = os.path.join(self.tmp, "torre.js"); shutil.copy(TORRE_16, t)
        ri.sellar_torre(t, ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO))
        r = ri.auditar_torre(t, *SEMANA, DOMINGO)
        self.assertEqual(r["estado_integridad"], ri.PARCIAL)
        self.assertEqual(r["robots"]["VELA"]["operaciones"], 2)

    def test_sello_viejo_sigue_siendo_viejo_la_semana_siguiente(self):
        t = os.path.join(self.tmp, "torre.js"); shutil.copy(TORRE_16, t)
        ri.sellar_torre(t, ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO))
        r = ri.auditar_torre(t, dt.date(2026, 12, 21), dt.date(2026, 12, 25), dt.datetime(2026, 12, 27, 21, 13))
        self.assertEqual(r["estado_integridad"], ri.DESACTUALIZADO)
        self.assertTrue(all(v["operaciones"] is None for v in r["robots"].values()))

    def test_sello_corrige_contradiccion_del_generador(self):
        # gen_torre.py no entiende ORDEN/LLENADA y decía "sin operaciones" para Barrido + FVG
        t = os.path.join(self.tmp, "torre.js"); shutil.copy(TORRE_16, t)
        data = ri.sellar_torre(t, ri.auditar(LOGS, *SEMANA, DOMINGO, DIARIO))
        bfvg = [r for r in data["robots"] if r["id"] == "BFVG"][0]
        self.assertTrue(bfvg["resultado"].startswith("2 op."))
        self.assertTrue(any("Contradicción corregida" in a and "Barrido" in a for a in data["alertas"]))
        self.assertFalse(any(a.startswith("Sin operaciones todavía") for a in data["alertas"]))


class T10_Cli(Tmp):
    def test_validar_sale_con_error(self):
        r = ri.auditar_torre(TORRE_16, *SEMANA, DOMINGO)
        p = os.path.join(self.tmp, "inf.json")
        json.dump(informe_desde(r, "Coordinador", TEXTO_20_12), open(p, "w"))
        self.assertEqual(ri.main(["validar", p]), 1)

    def test_auditar_escribe_json(self):
        out = os.path.join(self.tmp, "i.json")
        self.assertEqual(ri.main(["auditar", "--logs", LOGS, "--diario", DIARIO, "--desde", "2026-12-14", "--hasta", "2026-12-18",
                                  "--ahora", "2026-12-20 21:13", "--salida", out]), 0)
        self.assertEqual(json.load(open(out))["estado_integridad"], ri.PARCIAL)


if __name__ == "__main__":
    unittest.main(verbosity=2)
