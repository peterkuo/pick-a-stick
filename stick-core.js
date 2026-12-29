'use strict';

(function (root) {
  const MAX_STICKS = 2000;

  function createCryptoPrng(cryptoApi) {
    const api = cryptoApi || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!api || typeof api.getRandomValues !== 'function') {
      const err = new Error('Web Crypto API unavailable');
      err.code = 'ERR_NO_WEB_CRYPTO';
      throw err;
    }
    const buf = new Uint32Array(256);
    let idx = buf.length;
    return function nextU32() {
      if (idx >= buf.length) {
        api.getRandomValues(buf);
        idx = 0;
      }
      return buf[idx++] >>> 0;
    };
  }

  function randomBelowInt(limit, nextU32) {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 0x100000000) {
      throw new RangeError('limit must be an integer in 1..2^32');
    }
    if (limit === 1) return 0;
    const TWO32 = 0x100000000;
    const maxValid = TWO32 - (TWO32 % limit);
    while (true) {
      const r = nextU32() >>> 0;
      if (r < maxValid) return r % limit;
    }
  }

  function buildStickPool(params) {
    const mode = params?.mode === 'numbers' ? 'numbers' : 'list';

    if (mode === 'numbers') {
      const raw = String(params?.countText ?? '').trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
      if (!/^\d+$/.test(raw)) {
        return { ok: false, field: 'count', code: 'ERR_COUNT_INVALID' };
      }
      const n = Number(raw);
      if (n < 2 || n > MAX_STICKS) {
        return { ok: false, field: 'count', code: 'ERR_COUNT_RANGE', max: MAX_STICKS };
      }
      const pool = Array.from({ length: n }, (_, i) => ({
        id: i,
        label: String(i + 1),
        isNumber: true
      }));
      return { ok: true, mode, pool };
    }

    const lines = String(params?.listText ?? '').split(/\r?\n/);
    const pool = [];
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].trim();
      if (!text) continue;
      pool.push({
        id: pool.length,
        label: text,
        isNumber: false
      });
    }

    if (pool.length > MAX_STICKS) {
      return { ok: false, field: 'list', code: 'ERR_TOO_MANY_STICKS', max: MAX_STICKS, count: pool.length };
    }
    if (pool.length < 2) {
      return { ok: false, field: 'list', code: 'ERR_MIN_TWO_STICKS', count: pool.length };
    }
    return { ok: true, mode, pool };
  }

  function getRemainingSticks(pool, drawnIdSet, noRepeat) {
    if (!Array.isArray(pool) || pool.length === 0) return [];
    if (!noRepeat || !drawnIdSet || drawnIdSet.size === 0) return pool.slice();
    return pool.filter(s => !drawnIdSet.has(s.id));
  }

  function drawOneStick(pool, drawnIdSet, noRepeat, nextU32) {
    const candidates = getRemainingSticks(pool, drawnIdSet, noRepeat);
    if (candidates.length === 0) {
      return { ok: false, code: 'ERR_CYLINDER_EMPTY' };
    }
    const idx = randomBelowInt(candidates.length, nextU32);
    const stick = candidates[idx];
    const remainingAfter = noRepeat ? candidates.length - 1 : pool.length;
    return {
      ok: true,
      stick,
      remainingAfter
    };
  }

  function formatHistoryPlain(drawHistory) {
    if (!Array.isArray(drawHistory) || drawHistory.length === 0) return '';
    return drawHistory.map((entry, idx) => `${idx + 1}. ${entry.label}`).join('\n');
  }

  function csvSafeCell(val) {
    const s = String(val ?? '');
    const guarded = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    if (/[",\r\n]/.test(guarded)) {
      return '"' + guarded.replace(/"/g, '""') + '"';
    }
    return guarded;
  }

  function formatHistoryCsv(drawHistory, headers = { draw: 'Draw', stick: 'Stick' }) {
    const lines = [
      [headers.draw, headers.stick].map(csvSafeCell).join(',')
    ];
    for (let i = 0; i < (drawHistory?.length || 0); i++) {
      lines.push([
        String(i + 1),
        csvSafeCell(drawHistory[i].label)
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  const api = {
    MAX_STICKS,
    createCryptoPrng,
    randomBelowInt,
    buildStickPool,
    getRemainingSticks,
    drawOneStick,
    formatHistoryPlain,
    csvSafeCell,
    formatHistoryCsv
  };

  root.StickCore = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
