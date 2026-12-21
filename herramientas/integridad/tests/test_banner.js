// Pruebas del semáforo del edificio. Correr con: node herramientas/integridad/tests/test_banner.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const B = require('../edificio/integridad-banner.js');

const leer = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^window\.TORRE=/, '').trim().replace(/;$/, ''));
const T16 = leer(path.join(__dirname, 'fixtures/real/torre_publicada_20261216.js'));
const EQ = { generado: '18/12/2026 22:52' };
const DOM_20 = Date.UTC(2026, 11, 20, 20, 13); // domingo 20/12 21:13 Italia, cuando corrió el Coordinador
let n = 0; const t = (nombre, fn) => { fn(); n++; console.log('ok -', nombre); };

t('incidente: torre del 16/12 vista el domingo 20/12 es DESACTUALIZADO', () => {
  const r = B.evaluar(T16, EQ, DOM_20);
  assert.strictEqual(r.robots, 'DESACTUALIZADO');
  assert.match(r.fuentes[0].lim.join(' '), /último dato 16\/12 13:55/);
});
t('día requerido = viernes 18/12', () => {
  const r = B.evaluar(T16, EQ, DOM_20);
  assert.strictEqual(r.requerido.toISOString().slice(0, 10), '2026-12-18');
});
t('sin torre.js = NO VERIFICABLE', () => assert.strictEqual(B.evaluar(null, EQ, DOM_20).robots, 'NO_VERIFICABLE'));
t('sin equipo.js = NO VERIFICABLE en el total', () => assert.strictEqual(B.evaluar(T16, null, DOM_20).estado, 'NO_VERIFICABLE'));
t('sello del Operador NO_VERIFICABLE se respeta aunque haya eventos recientes', () => {
  const T = JSON.parse(JSON.stringify(T16));
  T.integridad = { estado_integridad: 'NO_VERIFICABLE', datos_hasta: '2026-12-18 22:59', fuentes: [{ limitaciones: ['permiso insuficiente'] }], alertas: [] };
  const r = B.evaluar(T, EQ, DOM_20);
  assert.strictEqual(r.robots, 'NO_VERIFICABLE');
  assert.match(r.fuentes[0].lim.join(' '), /permiso insuficiente/);
});
t('sello PARCIAL al día se muestra PARCIAL, no verde', () => {
  const T = JSON.parse(JSON.stringify(T16));
  T.integridad = { estado_integridad: 'PARCIAL', datos_hasta: '2026-12-18 22:59', fuentes: [], alertas: [] };
  assert.strictEqual(B.evaluar(T, EQ, DOM_20).robots, 'PARCIAL');
});
t('sello VERIFICADO al día es verde', () => {
  const T = JSON.parse(JSON.stringify(T16));
  T.integridad = { estado_integridad: 'VERIFICADO', datos_hasta: '2026-12-18 22:59', fuentes: [], alertas: [] };
  assert.strictEqual(B.evaluar(T, EQ, DOM_20).robots, 'VERIFICADO');
});
t('el mismo sello verde, una semana después, pasa a DESACTUALIZADO', () => {
  const T = JSON.parse(JSON.stringify(T16));
  T.integridad = { estado_integridad: 'VERIFICADO', datos_hasta: '2026-12-18 22:59', fuentes: [], alertas: [] };
  assert.strictEqual(B.evaluar(T, EQ, Date.UTC(2026, 11, 27, 20, 0)).robots, 'DESACTUALIZADO');
});
t('equipo.js de hace 10 días es DESACTUALIZADO', () => {
  const r = B.evaluar(T16, { generado: '08/12/2026 22:52' }, DOM_20);
  assert.strictEqual(r.fuentes[1].estado, 'DESACTUALIZADO');
});
t('martes antes del cierre de NY pide hasta el lunes', () => {
  const r = B.evaluar(T16, EQ, Date.UTC(2026, 11, 22, 14, 0));
  assert.strictEqual(r.requerido.toISOString().slice(0, 10), '2026-12-21');
});
console.log(`\n${n} pruebas del semáforo OK`);
