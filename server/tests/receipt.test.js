/**
 * Tests du lecteur de tickets : normalisation de la réponse du modèle de
 * vision (jamais d'invention, quantités valides, champs douteux signalés).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReceiptItems } from '../src/services/ai.js';

test('receipt : article valide conservé tel quel', () => {
  const out = normalizeReceiptItems({
    items: [{ name: 'Lait demi-écrémé', quantity: 2, unit_price: 1.09, line_total: 2.18, uncertain: [] }],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'Lait demi-écrémé');
  assert.equal(out[0].quantity, 2);
  assert.equal(out[0].unit_price, 1.09);
  assert.equal(out[0].line_total, 2.18);
});

test('receipt : jamais d\'invention — prix illisible → null + uncertain', () => {
  const out = normalizeReceiptItems({
    items: [{ name: 'Pain complet', quantity: null, unit_price: 'abc', line_total: undefined, uncertain: ['quantity', 'unit_price'] }],
  });
  assert.equal(out[0].quantity, 1); // défaut défensif
  assert.equal(out[0].unit_price, null);
  assert.equal(out[0].line_total, null);
  assert.deepEqual(out[0].uncertain, ['quantity', 'unit_price']);
});

test('receipt : nom vide ignoré, tableau brut accepté, uncertain non-array toléré', () => {
  const out = normalizeReceiptItems([
    { name: '  ', quantity: 1 },
    { label: 'Tomates grappe', quantity: 1.5 },
    { name: 'X' }, // trop court
    { name: 'Yaourt', quantity: -2, uncertain: 'quantity' },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].name, 'Tomates grappe');
  assert.equal(out[0].quantity, 1.5);
  assert.equal(out[1].quantity, 1); // négatif → 1
  assert.deepEqual(out[1].uncertain, []); // non-array → []
});

test('receipt : réponse illisible (pas d\'items) → liste vide', () => {
  assert.deepEqual(normalizeReceiptItems({ foo: 'bar' }), []);
  assert.deepEqual(normalizeReceiptItems(null), []);
});

test('receipt : quantité arrondie à 2 décimales max', () => {
  const out = normalizeReceiptItems({ items: [{ name: 'Fromage', quantity: 0.333 }] });
  assert.equal(out[0].quantity, 0.33);
});
