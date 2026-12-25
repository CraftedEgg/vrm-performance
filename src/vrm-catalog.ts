// 从 VRM 模型文件（.vrm 的 glTF JSON）读表情清单。
//
// 这一层只吃 JSON，不需要 three.js 或任何 VRM 库：宿主把加载到的 glTF 文本
// 交给 expressionNames()，拿到的就是 ExpressionStage 需要的 `available` 列表，
// 也是提示词里可以直接列出来的表情菜单。
//
// VRM 1.0：extensions.VRMC_vrm.expressions.preset / .custom
// VRM 0.x：extensions.VRM.blendShapeMaster.blendShapeGroups[].presetName / .name

import { normalizeExpressionName, vrm10Expressions } from './expression.js';

export interface VrmExpressionInfo {
  /** 归一化后的名字（VRM 1.0 写法；自定义名原样）。 */
  name: string;
  /** 原始 presetName；VRM 0.x 的 unknown 视为 null。 */
  preset: string | null;
  /** 是否自定义 BlendShape（不是标准预设）。 */
  custom: boolean;
}

export interface VrmExpressionCatalog {
  version: '1.0' | '0.x' | null;
  expressions: VrmExpressionInfo[];
}

function isObject(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function presetOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text.length === 0 || text.toLowerCase() === 'unknown') return null;
  return text;
}

/**
 * 读出一个 VRM 模型的表情清单。认不出 VRM 扩展时返回空清单和 version null，
 * 而不是抛错——宿主可以继续用 VRM 1.0 的默认预设名。
 */
export function readVrmExpressions(gltf: unknown): VrmExpressionCatalog {
  if (!isObject(gltf)) return { version: null, expressions: [] };
  const extensions = isObject(gltf.extensions) ? gltf.extensions : null;
  if (extensions === null) return { version: null, expressions: [] };

  const expressions: VrmExpressionInfo[] = [];
  const seen = new Set<string>();

  const push = (rawName: string, preset: string | null, custom: boolean) => {
    const name = normalizeExpressionName(rawName);
    if (name === null) return;
    if (seen.has(name)) return;
    seen.add(name);
    expressions.push({ name, preset, custom });
  };

  // VRM 1.0
  const vrmc = extensions.VRMC_vrm;
  if (isObject(vrmc) && isObject(vrmc.expressions)) {
    const block = vrmc.expressions as Record<string, unknown>;
    if (isObject(block.preset)) {
      for (const key of Object.keys(block.preset)) push(key, key, false);
    }
    if (isObject(block.custom)) {
      for (const key of Object.keys(block.custom)) push(key, null, true);
    }
    return { version: '1.0', expressions };
  }

  // VRM 0.x
  const vrm0 = extensions.VRM;
  if (isObject(vrm0) && isObject(vrm0.blendShapeMaster)) {
    const groups = (vrm0.blendShapeMaster as Record<string, unknown>).blendShapeGroups;
    if (Array.isArray(groups)) {
      for (const group of groups) {
        if (!isObject(group)) continue;
        const preset = presetOf(group.presetName);
        const rawName = preset ?? (typeof group.name === 'string' ? group.name : null);
        if (rawName === null) continue;
        push(rawName, preset, preset === null);
      }
    }
    return { version: '0.x', expressions };
  }

  return { version: null, expressions };
}

/**
 * 直接给 ExpressionStage 用的表情名列表。
 * 模型里一个都没读到（例如还没加载）时返回 VRM 1.0 的标准预设名。
 */
export function expressionNames(gltf: unknown): string[] {
  const catalog = readVrmExpressions(gltf);
  if (catalog.expressions.length === 0) return [...vrm10Expressions];
  return catalog.expressions.map((entry) => entry.name);
}
