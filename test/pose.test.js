import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addPoseOffsets,
  clampPoseValue,
  isPoseChannel,
  neutralPose,
  normalizePose,
  poseAxes,
  poseRanges,
  PoseAccumulator,
} from '../dist/pose.js';

test('poseAxes: the closed normalized-pose vocabulary', () => {
  assert.deepEqual(poseAxes, [
    'eyeX',
    'eyeY',
    'eyeSquint',
    'headX',
    'headY',
    'headZ',
    'bodyX',
    'bodyY',
    'bodyZ',
    'mouthForm',
    'mouthOpen',
    'offsetX',
    'offsetY',
  ]);
  assert.equal(Object.keys(neutralPose).length, 13);
  for (const axis of poseAxes) assert.equal(neutralPose[axis], 0);
});

test('poseRanges: eyeSquint and mouthOpen are unit, all other axes centered', () => {
  assert.deepEqual(poseRanges.eyeSquint, [0, 1]);
  assert.deepEqual(poseRanges.mouthOpen, [0, 1]);
  assert.deepEqual(poseRanges.headX, [-1, 1]);
  assert.deepEqual(poseRanges.mouthForm, [-1, 1]);
  assert.deepEqual(poseRanges.offsetY, [-1, 1]);
});

test('isPoseChannel / clampPoseValue', () => {
  assert.equal(isPoseChannel('headX'), true);
  assert.equal(isPoseChannel('ParamAngleX'), false);
  assert.equal(isPoseChannel('__proto__'), false);
  assert.equal(clampPoseValue('eyeSquint', -1), 0);
  assert.equal(clampPoseValue('eyeSquint', 2), 1);
  assert.equal(clampPoseValue('headX', -4), -1);
  assert.equal(clampPoseValue('headX', Number.NaN), 0);
});

test('normalizePose: fills missing axes, clamps values and ignores non-finite', () => {
  const pose = normalizePose({
    eyeSquint: -2,
    mouthOpen: 4,
    headX: 3,
    bodyZ: Number.NaN,
  });
  assert.equal(pose.eyeSquint, 0);
  assert.equal(pose.mouthOpen, 1);
  assert.equal(pose.headX, 1);
  assert.equal(pose.bodyZ, 0);
  assert.equal(pose.eyeX, 0);
  assert.equal(pose.offsetY, 0);
});

test('addPoseOffsets: additive, then clamped to each channel range', () => {
  const base = {
    ...neutralPose,
    headX: -0.8,
    eyeSquint: 0.2,
    mouthOpen: 0.8,
    mouthForm: -0.9,
  };
  const pose = addPoseOffsets(base, {
    headX: 0.4,
    eyeSquint: -0.5,
    mouthOpen: 0.5,
    mouthForm: -0.4,
    eyeX: 2,
  });
  assert.ok(Math.abs(pose.headX - -0.4) < 1e-12);
  assert.equal(pose.eyeSquint, 0);
  assert.equal(pose.mouthOpen, 1);
  assert.ok(Math.abs(pose.mouthForm - -1) < 1e-12);
  assert.equal(pose.eyeX, 1);
});

test('PoseAccumulator: sums repeated channels, clears, applies to base', () => {
  const acc = new PoseAccumulator();
  assert.equal(acc.active, false);
  acc.add('headY', -0.2);
  acc.add('headY', -0.1);
  acc.add('eyeX', 0.5);
  acc.add('mouthOpen', 1.5);
  acc.add('headY', Number.NaN);
  assert.equal(acc.active, true);
  assert.ok(Math.abs(acc.values.headY - -0.3) < 1e-12);
  assert.equal(acc.values.eyeX, 0.5);

  const pose = acc.applyTo({ ...neutralPose, eyeX: -0.9, headY: -0.8 });
  assert.equal(pose.eyeX, -0.4);
  assert.ok(Math.abs(pose.headY - -1) < 1e-12);
  assert.equal(pose.mouthOpen, 1);

  acc.clear();
  assert.equal(acc.active, false);
  assert.deepEqual(acc.values, {});
  assert.deepEqual(acc.applyTo(neutralPose), { ...neutralPose });
});
