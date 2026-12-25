import test from 'node:test';
import assert from 'node:assert/strict';

import {
  defaultHumanoidPoseOptions,
  humanoidPoseTargets,
  multiplyQuaternions,
  poseRotationQuaternion,
} from '../dist/humanoid.js';
import { neutralPose } from '../dist/pose.js';

const DEG = Math.PI / 180;

function close(actual, expected, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} != ${expected}`);
}

test('quaternion helpers: norm stays 1 and multiplication matches identity', () => {
  const id = { x: 0, y: 0, z: 0, w: 1 };
  const q = poseRotationQuaternion(20, -10, 15);
  const norm = Math.sqrt(q.x ** 2 + q.y ** 2 + q.z ** 2 + q.w ** 2);
  close(norm, 1);
  assert.deepEqual(multiplyQuaternions(id, q), q);
  assert.deepEqual(multiplyQuaternions(q, id), q);
});

test('humanoidPoseTargets: neutral pose gives identity rotations and zero root offset', () => {
  const targets = humanoidPoseTargets(neutralPose);
  assert.deepEqual(targets.rootOffset, { x: 0, y: 0, z: 0 });
  for (const name of ['neck', 'head', 'spine', 'chest', 'upperChest']) {
    assert.deepEqual(targets.bones[name], { x: 0, y: 0, z: 0, w: 1 });
  }
});

test('humanoidPoseTargets: head yaw splits between neck and head', () => {
  const pose = { ...neutralPose, headX: 0.5 };
  const targets = humanoidPoseTargets(pose);
  const yawDeg = 0.5 * defaultHumanoidPoseOptions.headYawDeg;
  const neck = targets.bones.neck;
  const head = targets.bones.head;

  const neckAngle = 2 * Math.asin(neck.y) / DEG;
  const headAngle = 2 * Math.asin(head.y) / DEG;
  close(neckAngle, yawDeg * defaultHumanoidPoseOptions.neckShare, 1e-7);
  close(headAngle, yawDeg * (1 - defaultHumanoidPoseOptions.neckShare), 1e-7);
  assert.equal(neck.x, 0);
  assert.equal(neck.z, 0);
});

test('humanoidPoseTargets: head pitch up is negative X rotation, roll right is positive Z', () => {
  const up = humanoidPoseTargets({ ...neutralPose, headY: 0.5 }).bones.neck;
  assert.ok(up.x < 0);
  assert.equal(up.y, 0);
  assert.equal(up.z, 0);

  const right = humanoidPoseTargets({ ...neutralPose, headZ: 0.5 }).bones.head;
  assert.ok(right.z > 0);
  assert.equal(right.y, 0);
  assert.equal(right.x, 0);
});

test('humanoidPoseTargets: body splits across spine / chest / upperChest', () => {
  const pose = { ...neutralPose, bodyX: 0.6, bodyY: -0.2, bodyZ: 0.4 };
  const targets = humanoidPoseTargets(pose);
  const full = poseRotationQuaternion(
    0.6 * defaultHumanoidPoseOptions.bodyYawDeg,
    -0.2 * defaultHumanoidPoseOptions.bodyPitchDeg,
    0.4 * defaultHumanoidPoseOptions.bodyRollDeg,
  );
  for (const bone of defaultHumanoidPoseOptions.bodyBones) {
    const q = targets.bones[bone.name];
    const expected = poseRotationQuaternion(
      0.6 * defaultHumanoidPoseOptions.bodyYawDeg * bone.share,
      -0.2 * defaultHumanoidPoseOptions.bodyPitchDeg * bone.share,
      0.4 * defaultHumanoidPoseOptions.bodyRollDeg * bone.share,
    );
    assert.ok(q, bone.name);
    close(q.x, expected.x, 1e-9);
    close(q.y, expected.y, 1e-9);
    close(q.z, expected.z, 1e-9);
    close(q.w, expected.w, 1e-9);
  }
  assert.ok(full);
});

test('humanoidPoseTargets: signs flip one axis at a time', () => {
  const yaw = humanoidPoseTargets({ ...neutralPose, headX: 0.5 });
  const yawFlipped = humanoidPoseTargets({ ...neutralPose, headX: 0.5 }, { signs: { headX: -1 } });
  close(yawFlipped.bones.neck.y, -yaw.bones.neck.y, 1e-9);
  close(yawFlipped.bones.neck.w, yaw.bones.neck.w, 1e-9);

  const pitch = humanoidPoseTargets({ ...neutralPose, headY: 0.5 });
  const pitchFlipped = humanoidPoseTargets({ ...neutralPose, headY: 0.5 }, { signs: { headY: -1 } });
  close(pitchFlipped.bones.neck.x, -pitch.bones.neck.x, 1e-9);
  close(pitchFlipped.bones.neck.w, pitch.bones.neck.w, 1e-9);

  const roll = humanoidPoseTargets({ ...neutralPose, headZ: 0.5 });
  const rollFlipped = humanoidPoseTargets({ ...neutralPose, headZ: 0.5 }, { signs: { headZ: -1 } });
  close(rollFlipped.bones.neck.z, -roll.bones.neck.z, 1e-9);
  close(rollFlipped.bones.neck.w, roll.bones.neck.w, 1e-9);
});

test('humanoidPoseTargets: custom body split and neck share are respected', () => {
  const targets = humanoidPoseTargets(
    { ...neutralPose, headX: 0.5, bodyX: 0.5 },
    {
      neckShare: 0.2,
      bodyBones: [
        { name: 'spine', share: 1 },
        { name: 'chest', share: 3 },
      ],
    },
  );
  assert.equal(targets.bones.upperChest, undefined);
  const neckYaw = 2 * Math.asin(targets.bones.neck.y) / DEG;
  close(neckYaw, 0.5 * defaultHumanoidPoseOptions.headYawDeg * 0.2, 1e-7);
  const spineYaw = 2 * Math.asin(targets.bones.spine.y) / DEG;
  const chestYaw = 2 * Math.asin(targets.bones.chest.y) / DEG;
  close(spineYaw / chestYaw, 1 / 3, 1e-7);
});

test('humanoidPoseTargets: root offset scales normalized offset and exposes face axes', () => {
  const pose = {
    ...neutralPose,
    offsetX: 0.5,
    offsetY: -0.5,
    eyeX: 0.25,
    eyeY: -0.75,
    eyeSquint: 2,
    mouthForm: -0.4,
    mouthOpen: -1,
  };
  const targets = humanoidPoseTargets(pose, { offsetMeters: 0.2 });
  assert.deepEqual(targets.rootOffset, { x: 0.1, y: -0.1, z: 0 });
  assert.deepEqual(targets.face, {
    eyeX: 0.25,
    eyeY: -0.75,
    eyeSquint: 1,
    mouthForm: -0.4,
    mouthOpen: 0,
  });
});

test('humanoidPoseTargets: non-finite and out-of-range inputs are clamped', () => {
  const targets = humanoidPoseTargets({
    ...neutralPose,
    headX: 5,
    headY: Number.NaN,
    bodyZ: -5,
    offsetX: Number.POSITIVE_INFINITY,
  });
  const yaw = 2 * Math.asin(targets.bones.head.y) / DEG;
  close(yaw, defaultHumanoidPoseOptions.headYawDeg * 0.65, 1e-7);
  assert.equal(targets.bones.neck.x, 0);
  assert.equal(targets.rootOffset.x, 0);
});
