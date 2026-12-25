// vrm-performance — LLM 驱动的 VRM 表演层。
//
// 上半层完全不依赖渲染框架：形状语法、校验、限速、缓存、时间线、导演提示词。
// 姿态层使用归一化 Pose 轴（与 AIRI/MAGIC 的 Pose 一致），宿主用 PoseAccumulator
// 把每帧偏移合并进自己的 VRM 骨骼/BlendShape 写入器。
//
// 零运行时依赖，编译到纯 ESM JavaScript，可用于浏览器、Node、WebView、Unity
// WebGL/Electron 宿主或任何支持 VRM 的运行时。

export * from './pose.js';
export * from './grammar.js';
export * from './shape.js';
export * from './cache.js';
export * from './mixer.js';
export * from './performance.js';
export * from './director.js';
export * from './stage.js';
export * from './humanoid.js';
export * from './expression.js';
export * from './vrm-catalog.js';
