import test from 'node:test';
import assert from 'node:assert/strict';

import { PerformanceStage, sampleNative } from '../dist/stage.js';
import { neutralPose, PoseAccumulator } from '../dist/pose.js';

test('sampleNative: smoothstep between keys and clamps at the ends', () => {
  const keys = [[0, 0], [0.5, 1], [1, 0]];
  assert.equal(sampleNative(keys, 0), 0);
  assert.equal(sampleNative(keys, 0.25), 0.5);
  assert.equal(sampleNative(keys, 0.5), 1);
  assert.equal(sampleNative(keys, 0.75), 0.5);
  assert.equal(sampleNative(keys, 1), 0);
  assert.equal(sampleNative(keys, 2), 0);
});

test('PerformanceStage: play, sample and finish a beat', () => {
  const calls = [];
  const stage = new PerformanceStage({ apply: (ch, off) => calls.push([ch, off]) });
  stage.play(
    {
      beats: [
        {
          at: 0,
          ms: 1000,
          tracks: { headX: [[0, 0], [0.5, -0.5], [1, 0]] },
        },
      ],
    },
    0,
  );
  assert.equal(stage.activeCount, 1);

  stage.update(250);
  assert.deepEqual(calls, [['headX', -0.25]]);
  calls.length = 0;

  stage.update(500);
  assert.deepEqual(calls, [['headX', -0.5]]);
  calls.length = 0;

  stage.update(1000);
  assert.deepEqual(calls, []);
  assert.equal(stage.activeCount, 0);
});

test('PerformanceStage: at delays a beat and new plays replace old beats', () => {
  const calls = [];
  const stage = new PerformanceStage({ apply: (ch, off) => calls.push([ch, off, 0]) });

  stage.play({ beats: [{ at: 0, ms: 500, tracks: { eyeX: [[0, 0], [0.5, 0.4], [1, 0]] } }] }, 0);
  stage.update(100);
  assert.equal(calls.length, 1);

  calls.length = 0;
  stage.play({ beats: [{ at: 200, ms: 400, tracks: { headY: [[0, 0], [0.5, 0.3], [1, 0]] } }] }, 0);
  stage.update(100);
  assert.deepEqual(calls, [], 'delayed beat must not fire before at');
  stage.update(400);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'headY');
});

test('PerformanceStage: malformed beats and tracks are dropped', () => {
  const calls = [];
  const stage = new PerformanceStage({ apply: (ch, off) => calls.push([ch, off]) });
  stage.play({
    beats: [
      null,
      { ms: 0, tracks: { headX: [[0, 0], [1, 0]] } },
      { ms: 500, tracks: { headX: [[0, 0]] } },
      { ms: 500, tracks: { headX: [[0, 0], [1, 'x']] } },
      { ms: 500, tracks: { headX: [[0, 0], [1, 0]] } },
    ],
  }, 0);
  assert.equal(stage.activeCount, 1);
  stage.update(10);
  assert.equal(calls.length, 1);
  stage.play({ beats: 'no' }, 0);
  assert.equal(stage.activeCount, 0);
  stage.play(null, 0);
  assert.equal(stage.activeCount, 0);
});

test('PerformanceStage: stop clears everything', () => {
  const stage = new PerformanceStage({ apply: () => {} });
  stage.play({ beats: [{ at: 0, ms: 1000, tracks: { headX: [[0, 0], [1, 0]] } }] }, 0);
  stage.stop();
  assert.equal(stage.activeCount, 0);
});

test('PerformanceStage: can add offsets to a base pose via PoseAccumulator', () => {
  const acc = new PoseAccumulator();
  const stage = new PerformanceStage({
    apply: (channel, offset) => acc.add(channel, offset),
  });
  const base = { ...neutralPose, headX: -0.8, mouthOpen: 0.8 };
  stage.play({ beats: [{ at: 0, ms: 1000, tracks: { headX: [[0, 0], [0.5, 0.4], [1, 0]], mouthOpen: [[0, 0], [0.5, 0.5], [1, 0]] } }] }, 0);

  acc.clear();
  stage.update(500);
  const pose = acc.applyTo(base);
  assert.equal(pose.headX, -0.4);
  assert.equal(pose.mouthOpen, 1);

  acc.clear();
  stage.update(1000);
  assert.deepEqual(acc.applyTo(base), base);
});

test('PerformanceStage: channel names can be checked', () => {
  assert.equal(PerformanceStage.isPoseChannel('headX'), true);
  assert.equal(PerformanceStage.isPoseChannel('ParamAngleX'), false);
});
