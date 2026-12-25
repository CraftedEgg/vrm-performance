import test from 'node:test';
import assert from 'node:assert/strict';

import { expressionNames, readVrmExpressions } from '../dist/vrm-catalog.js';
import { vrm10Expressions } from '../dist/expression.js';

const vrm10 = {
  extensions: {
    VRMC_vrm: {
      meta: { name: 'Test' },
      expressions: {
        preset: {
          happy: { morphTargetBinds: [] },
          angry: { morphTargetBinds: [] },
          blink: { morphTargetBinds: [] },
          blinkLeft: { morphTargetBinds: [] },
        },
        custom: {
          winkShape: { morphTargetBinds: [] },
          Happy: { morphTargetBinds: [] },
        },
      },
    },
  },
};

const vrm0 = {
  extensions: {
    VRM: {
      blendShapeMaster: {
        blendShapeGroups: [
          { name: 'blink', presetName: 'blink', binds: [] },
          { name: 'joy', presetName: 'joy', binds: [] },
          { name: 'lookdown', presetName: 'lookdown', binds: [] },
          { name: 'Sorrow_Custom', presetName: 'unknown', binds: [] },
          { name: '', presetName: 'unknown', binds: [] },
        ],
      },
    },
  },
};

test('readVrmExpressions: VRM 1.0 presets and custom shapes', () => {
  const catalog = readVrmExpressions(vrm10);
  assert.equal(catalog.version, '1.0');
  assert.deepEqual(catalog.expressions.map((e) => e.name), [
    'happy',
    'angry',
    'blink',
    'blinkLeft',
    'winkShape',
  ]);
  const wink = catalog.expressions.find((e) => e.name === 'winkShape');
  assert.equal(wink.custom, true);
  assert.equal(wink.preset, null);
  const happy = catalog.expressions.find((e) => e.name === 'happy');
  assert.equal(happy.custom, false);
  assert.equal(happy.preset, 'happy');
});

test('readVrmExpressions: VRM 0.x presets are mapped to 1.0 names, unknown kept as custom', () => {
  const catalog = readVrmExpressions(vrm0);
  assert.equal(catalog.version, '0.x');
  assert.deepEqual(catalog.expressions.map((e) => e.name), ['blink', 'happy', 'lookDown', 'Sorrow_Custom']);
  const custom = catalog.expressions.find((e) => e.name === 'Sorrow_Custom');
  assert.equal(custom.custom, true);
  assert.equal(custom.preset, null);
});

test('readVrmExpressions: unknown input returns an empty catalog instead of throwing', () => {
  assert.deepEqual(readVrmExpressions(null), { version: null, expressions: [] });
  assert.deepEqual(readVrmExpressions([]), { version: null, expressions: [] });
  assert.deepEqual(readVrmExpressions({}), { version: null, expressions: [] });
  assert.deepEqual(readVrmExpressions({ extensions: {} }), { version: null, expressions: [] });
});

test('expressionNames: model list, or VRM 1.0 defaults when nothing was read', () => {
  assert.deepEqual(expressionNames(vrm10).slice(0, 2), ['happy', 'angry']);
  assert.deepEqual(expressionNames({}), [...vrm10Expressions]);
});

test('expressionNames: duplicates collapse after normalization', () => {
  const gltf = {
    extensions: {
      VRMC_vrm: {
        expressions: {
          preset: { happy: {}, Happy: {} },
          custom: { blinkLeft: {} },
        },
      },
    },
  };
  assert.deepEqual(expressionNames(gltf), ['happy', 'blinkLeft']);
});
