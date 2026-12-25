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
/**
 * 读出一个 VRM 模型的表情清单。认不出 VRM 扩展时返回空清单和 version null，
 * 而不是抛错——宿主可以继续用 VRM 1.0 的默认预设名。
 */
export declare function readVrmExpressions(gltf: unknown): VrmExpressionCatalog;
/**
 * 直接给 ExpressionStage 用的表情名列表。
 * 模型里一个都没读到（例如还没加载）时返回 VRM 1.0 的标准预设名。
 */
export declare function expressionNames(gltf: unknown): string[];
