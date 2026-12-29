// State-machine & without-replacement draw conservation invariants for pick-a-stick (Silent-on-Pass)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const StickCore = createRequire(import.meta.url)('../stick-core.js');

function main() {
  const next = StickCore.createCryptoPrng();

  assert.equal(StickCore.buildStickPool({ mode: 'list', listText: '' }).code, 'ERR_MIN_TWO_STICKS');
  assert.equal(StickCore.buildStickPool({ mode: 'numbers', countText: '0' }).code, 'ERR_COUNT_RANGE');

  // 60-round simulation of draw -> undo -> draw to completion -> refill
  for (let r = 0; r < 60; r++) {
    const n = 2 + StickCore.randomBelowInt(50, next);
    const { ok, pool } = StickCore.buildStickPool(
      r % 2 === 0
        ? { mode: 'numbers', countText: String(n) }
        : { mode: 'list', listText: Array.from({ length: n }, (_, i) => `Stick_${i}`).join('\n') }
    );
    assert.equal(ok, true);

    const drawnSet = new Set();
    const history = [];

    // Draw half, undo one, then draw until empty
    const half = Math.floor(n / 2);
    for (let i = 0; i < half; i++) {
      const res = StickCore.drawOneStick(pool, drawnSet, true, next);
      assert.equal(res.ok, true);
      drawnSet.add(res.stick.id);
      history.push(res.stick);
    }
    if (history.length > 0) {
      const popped = history.pop();
      drawnSet.delete(popped.id);
    }

    while (StickCore.getRemainingSticks(pool, drawnSet, true).length > 0) {
      const res = StickCore.drawOneStick(pool, drawnSet, true, next);
      assert.equal(res.ok, true);
      assert.equal(drawnSet.has(res.stick.id), false);
      drawnSet.add(res.stick.id);
      history.push(res.stick);
    }

    assert.equal(history.length, n);
    assert.equal(new Set(history.map(s => s.id)).size, n);
    assert.equal(StickCore.drawOneStick(pool, drawnSet, true, next).code, 'ERR_CYLINDER_EMPTY');
  }

  console.log('PASS state-test: validation transitions & 60 draw/undo exhaustion invariants green');
}

main();
