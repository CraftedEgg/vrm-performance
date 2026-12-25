import test from 'node:test';
import assert from 'node:assert/strict';

import { createFakeHost, runDemo } from '../examples/host.mjs';
import { parseShape } from '../dist/shape.js';
import { parseExpressionSpec } from '../dist/expression.js';

test('fake host: frames drive humanoid bones from a performance beat', () => {
  const host = createFakeHost();
  const shape = parseShape({
    ms: 1000,
    tracks: { headX: [[0, 0], [0.5, -0.6], [1, 0]], eyeX: [[0, 0], [0.4, 0.5], [1, 0]] },
  });
  assert.ok(shape);

  const tracks = {};
  for (const [name, keys] of Object.entries(shape.tracks)) {
    tracks[name] = keys.map((k) => [k.t, k.v * shape.amp[name]]);
  }
  host.performanceStage.play({ beats: [{ at: 0, ms: shape.ms, tracks }] }, 0);

  host.frame(500);
  const head = host.bones.head.quaternion;
  const neck = host.bones.neck.quaternion;
  assert.ok(Math.abs(head.y) > 0.01, 'head yaw applied');
  assert.ok(Math.abs(neck.y) > 0.01, 'neck yaw applied');
  assert.ok(Math.abs(head.y) > Math.abs(neck.y), 'head carries the larger share by default');

  host.frame(1000);
  assert.deepEqual(host.bones.head.quaternion, { x: 0, y: 0, z: 0, w: 1 }, 'returns to neutral');
});

test('fake host: expression stage writes BlendShape weights and holds them', () => {
  const host = createFakeHost();
  host.expressionStage.set(parseExpressionSpec({ happy: 0.5, in: 0 }), 0);
  host.frame(0);
  assert.equal(host.weights.happy, 0.5);

  host.frame(2000);
  assert.equal(host.weights.happy, 0.5, 'expression holds');

  host.expressionStage.set(parseExpressionSpec({ angry: 1, in: 100 }), 2000);
  host.frame(2050);
  assert.ok(host.weights.happy > 0 && host.weights.happy < 0.5, 'old weight fades');
  assert.ok(host.weights.angry > 0 && host.weights.angry < 1, 'new weight fades in');

  host.frame(2300);
  assert.equal(host.weights.happy, 0);
  assert.equal(host.weights.angry, 1);
});

test('fake host: unknown expressions are reported, not written', () => {
  const host = createFakeHost({ expressions: ['happy'] });
  host.expressionStage.set(parseExpressionSpec({ surprised: 1, in: 0 }), 0);
  host.frame(0);
  assert.deepEqual(host.missing, ['surprised']);
  assert.equal(host.weights.surprised, undefined);
});

test('runDemo: the reluctant_glance seed moves the head and settles back', () => {
  const demo = runDemo({ stepMs: 100 });
  assert.equal(demo.key, 'reluctant_glance');
  const yaws = demo.rows.map((r) => r.headY);
  assert.ok(Math.max(...yaws.map(Math.abs)) > 0.02, 'head moves');
  assert.equal(Math.abs(yaws[0]), 0, 'starts neutral');
  assert.equal(Math.abs(yaws.at(-1)), 0, 'ends neutral');
  assert.equal(demo.rows[0].happy, 0.4, 'expression holds during the beat');
});
