import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ExpressionStage,
  describeExpressionMenu,
  expressionDefaultInMs,
  expressionDefaultOutMs,
  normalizeExpressionName,
  parseExpressionSpec,
  vrm0ToVrm10,
  vrm10Expressions,
} from '../dist/expression.js';

function recordingSink(available = null) {
  const calls = [];
  const missing = [];
  const stage = new ExpressionStage({
    apply: {
      set: (name, value) => calls.push([name, value]),
      missing: (name) => missing.push(name),
    },
    available,
  });
  return { calls, missing, stage };
}

test('vrm10Expressions / vrm0ToVrm10: standard preset coverage', () => {
  assert.ok(vrm10Expressions.includes('happy'));
  assert.ok(vrm10Expressions.includes('blinkLeft'));
  assert.equal(vrm10Expressions.length, 18);
  assert.equal(vrm0ToVrm10.joy, 'happy');
  assert.equal(vrm0ToVrm10.sorrow, 'sad');
  assert.equal(vrm0ToVrm10.fun, 'relaxed');
  assert.equal(vrm0ToVrm10.lookdown, 'lookDown');
});

test('normalizeExpressionName: case, VRM 0.x names and custom names', () => {
  assert.equal(normalizeExpressionName('HAPPY'), 'happy');
  assert.equal(normalizeExpressionName(' joy '), 'happy');
  assert.equal(normalizeExpressionName('Blink_L'), 'blinkLeft');
  assert.equal(normalizeExpressionName('MyCustomShape'), 'MyCustomShape');
  assert.equal(normalizeExpressionName(''), null);
  assert.equal(normalizeExpressionName(null), null);
  assert.equal(normalizeExpressionName(42), null);
});

test('parseExpressionSpec: weight map form', () => {
  const spec = parseExpressionSpec({ happy: 1, relaxed: 0.4 });
  assert.deepEqual(spec.weights, { happy: 1, relaxed: 0.4 });
  assert.equal(spec.in, expressionDefaultInMs);
  assert.equal(spec.out, expressionDefaultOutMs);
  assert.equal(spec.name, null);
});

test('parseExpressionSpec: single expression + intensity, VRM 0.x alias', () => {
  const spec = parseExpressionSpec({ expression: 'joy', intensity: 0.6 });
  assert.deepEqual(spec.weights, { happy: 0.6 });
  const full = parseExpressionSpec({ expression: 'sad' });
  assert.deepEqual(full.weights, { sad: 1 });
});

test('parseExpressionSpec: nested weights, clamps, drops zeros and bad entries', () => {
  const spec = parseExpressionSpec({
    weights: { happy: 2, angry: -1, relaxed: 0, surprise: 0.3 },
    in: 100,
    out: 300,
    name: 'mood',
  });
  assert.deepEqual(spec.weights, { happy: 1, surprise: 0.3 });
  assert.equal(spec.in, 100);
  assert.equal(spec.out, 300);
  assert.equal(spec.name, 'mood');
});

test('parseExpressionSpec: rejects unusable input', () => {
  assert.equal(parseExpressionSpec(null), null);
  assert.equal(parseExpressionSpec([]), null);
  assert.equal(parseExpressionSpec({}), null);
  assert.equal(parseExpressionSpec({ happy: 0 }), null);
  assert.equal(parseExpressionSpec({ expression: 'happy', intensity: 0 }), null);
  assert.equal(parseExpressionSpec({ happy: 1, in: -1 }), null);
  assert.equal(parseExpressionSpec({ happy: 1, out: 99999 }), null);
});

test('ExpressionStage: fades in, holds, then clears', () => {
  const { calls, stage } = recordingSink();
  stage.set(parseExpressionSpec({ happy: 1, in: 100, out: 100 }), 0);
  assert.equal(stage.current, null);

  stage.update(50);
  const mid = calls.at(-1)[1];
  assert.ok(mid > 0 && mid < 1, `half way in, got ${mid}`);

  calls.length = 0;
  stage.update(200);
  assert.deepEqual(calls, [['happy', 1]]);

  calls.length = 0;
  stage.clear(200);
  stage.update(250);
  const out = calls.at(-1)[1];
  assert.ok(out > 0 && out < 1, `half way out, got ${out}`);

  calls.length = 0;
  stage.update(300);
  assert.deepEqual(calls, [['happy', 0]]);
  assert.equal(stage.transitioning, false);
});

test('ExpressionStage: replacing cross-fades and writes each name once per frame', () => {
  const { calls, stage } = recordingSink();
  stage.set(parseExpressionSpec({ happy: 1, in: 100, out: 100 }), 0);
  stage.update(200);

  calls.length = 0;
  stage.set(parseExpressionSpec({ sad: 1, in: 100, out: 100 }), 200);
  assert.equal(stage.transitioning, true);
  stage.update(250);

  const names = calls.map((c) => c[0]).sort();
  assert.deepEqual(names, ['happy', 'sad'], 'each name written exactly once');
  const happy = calls.find((c) => c[0] === 'happy')[1];
  const sad = calls.find((c) => c[0] === 'sad')[1];
  assert.ok(happy > 0 && happy < 1, `happy fading out, got ${happy}`);
  assert.ok(sad > 0 && sad < 1, `sad fading in, got ${sad}`);
  assert.ok(Math.abs(happy - sad) < 1e-9, 'symmetric cross-fade');

  calls.length = 0;
  stage.update(320);
  const sadFinal = calls.find((c) => c[0] === 'sad')[1];
  const happyFinal = calls.find((c) => c[0] === 'happy')?.[1] ?? 0;
  assert.equal(sadFinal, 1, 'new expression is fully on');
  assert.equal(happyFinal, 0, 'old expression is written back to 0');
  assert.equal(stage.transitioning, false);
});

test('ExpressionStage: shared names are mixed, not summed', () => {
  const { calls, stage } = recordingSink();
  stage.set(parseExpressionSpec({ happy: 0.6, relaxed: 0.2, in: 100, out: 100 }), 0);
  stage.update(200);

  calls.length = 0;
  stage.set(parseExpressionSpec({ happy: 0.8, relaxed: 0.2, in: 100, out: 100 }), 200);
  stage.update(250);
  const happy = calls.find((c) => c[0] === 'happy')[1];
  assert.ok(happy > 0.6 && happy < 0.8, `mixed between the two targets, got ${happy}`);
  assert.ok(happy <= 1);
});

test('ExpressionStage: unavailable names are skipped and reported once', () => {
  const { calls, missing, stage } = recordingSink(['happy', 'sad']);
  stage.set(parseExpressionSpec({ happy: 1, surprised: 1, in: 0 }), 0);
  stage.update(10);
  assert.deepEqual(calls, [['happy', 1]]);
  assert.deepEqual(missing, ['surprised']);
  stage.update(20);
  assert.deepEqual(missing, ['surprised'], 'reported once');
  assert.equal(stage.missing.length, 1);
});

test('ExpressionStage: reset drops everything immediately', () => {
  const { calls, stage } = recordingSink();
  stage.set(parseExpressionSpec({ happy: 1, in: 0 }), 0);
  stage.reset();
  calls.length = 0;
  stage.update(100);
  assert.deepEqual(calls, []);
  assert.equal(stage.current, null);
  assert.deepEqual(stage.missing, []);
});

test('ExpressionStage: zero-duration transitions apply instantly', () => {
  const { calls, stage } = recordingSink();
  stage.set(parseExpressionSpec({ happy: 1, in: 0, out: 0 }), 0);
  stage.update(0);
  assert.deepEqual(calls, [['happy', 1]]);
  calls.length = 0;
  stage.clear(0);
  stage.update(0);
  assert.deepEqual(calls, [['happy', 0]]);
});

test('describeExpressionMenu: uses the model list or the VRM 1.0 defaults, with aliases', () => {
  const defaults = describeExpressionMenu(null);
  assert.equal(defaults.split('\n')[0], 'happy');
  assert.equal(defaults.split('\n').length, vrm10Expressions.length);

  const custom = describeExpressionMenu(['happy', 'sad'], { aliases: { happy: ['joy', 'cheer'] } });
  assert.equal(custom, 'happy [joy, cheer]\nsad');
});
