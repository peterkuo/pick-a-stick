import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const StickCore = createRequire(import.meta.url)('../stick-core.js');

test('createCryptoPrng & randomBelowInt unbiased rejection sampling', () => {
  assert.throws(() => StickCore.createCryptoPrng({}), { code: 'ERR_NO_WEB_CRYPTO' });
  const seq = [0xffffffff, 0xfffffffe];
  let idx = 0;
  assert.equal(StickCore.randomBelowInt(3, () => seq[idx++]), 2);
  assert.equal(idx, 2);
});

test('buildStickPool validates text lists and 1..N number pools', () => {
  assert.equal(StickCore.buildStickPool({ mode: 'list', listText: 'Solo' }).code, 'ERR_MIN_TWO_STICKS');
  const listRes = StickCore.buildStickPool({ mode: 'list', listText: ' Alice \n\n Bob \n Carol ' });
  assert.equal(listRes.ok, true);
  assert.deepEqual(listRes.pool.map(s => s.label), ['Alice', 'Bob', 'Carol']);

  assert.equal(StickCore.buildStickPool({ mode: 'numbers', countText: '1' }).code, 'ERR_COUNT_RANGE');
  assert.equal(StickCore.buildStickPool({ mode: 'numbers', countText: 'abc' }).code, 'ERR_COUNT_INVALID');
  const numRes = StickCore.buildStickPool({ mode: 'numbers', countText: '１２' });
  assert.equal(numRes.ok, true);
  assert.equal(numRes.pool.length, 12);
  assert.equal(numRes.pool[0].label, '1');
  assert.equal(numRes.pool[11].label, '12');
});

test('drawOneStick without replacement exhausts every stick exactly once before ERR_CYLINDER_EMPTY', () => {
  const next = StickCore.createCryptoPrng();
  const { pool } = StickCore.buildStickPool({ mode: 'numbers', countText: '15' });
  const drawn = new Set();
  const order = [];

  for (let i = 0; i < 15; i++) {
    const res = StickCore.drawOneStick(pool, drawn, true, next);
    assert.equal(res.ok, true);
    assert.equal(res.remainingAfter, 14 - i);
    assert.equal(drawn.has(res.stick.id), false);
    drawn.add(res.stick.id);
    order.push(res.stick.label);
  }

  assert.equal(order.length, 15);
  assert.equal(new Set(order).size, 15);
  assert.equal(StickCore.drawOneStick(pool, drawn, true, next).code, 'ERR_CYLINDER_EMPTY');
});

test('drawOneStick with replacement keeps full pool available indefinitely', () => {
  const next = StickCore.createCryptoPrng();
  const { pool } = StickCore.buildStickPool({ mode: 'list', listText: 'Red\nBlue\nGreen' });
  const drawn = new Set([0, 1, 2]);
  for (let i = 0; i < 20; i++) {
    const res = StickCore.drawOneStick(pool, drawn, false, next);
    assert.equal(res.ok, true);
    assert.equal(res.remainingAfter, 3);
  }
});

test('formatHistoryPlain & formatHistoryCsv guard formulas and include UTF-8 BOM', () => {
  const hist = [{ id: 0, label: '=CMD()' }, { id: 1, label: 'Prize, "A"' }];
  assert.equal(StickCore.formatHistoryPlain(hist), '1. =CMD()\n2. Prize, "A"');
  const csv = StickCore.formatHistoryCsv(hist);
  assert.ok(csv.startsWith('\uFEFFDraw,Stick\r\n'));
  assert.ok(csv.includes("1,'=CMD()\r\n"));
  assert.ok(csv.includes('2,"Prize, ""A"""\r\n'));
});
