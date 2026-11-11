# dsh-jev-guard

基于 JEV（TypeSafe System One 决策模型）的 DeepSeek Harness (DSH) 原生治理插件。

## 核心定位

在 Agent 执行循环中，主大模型（DeepSeek / GLM）负责思考与生成代码（System Two）；JEV 负责在底层流水线进行 **毫秒级、低成本、高确定性的门禁裁决（System One）**。

## 治理特性

1. **零界面侵入**：通过 Cordis `ctx.waterfall('tools/execute')` 实现执行前原子级拦截；
2. **只读零延迟**：对 `read_file`、`grep`、`list` 等无副作用工具 0ms 快速放行；
3. **多维度判定**：
   - 破坏性概率 (Noul: `is_destructive`)
   - 风险分级 (Score: `risk_score`)
   - 意图吻合度 (Choice: `intent_alignment`)
4. **单次调用成本**：约 $0.000042 / 次，输出 Token 永久免费。

## 验证实测

- 单元规则测试：`npm test` 通过 ✓
- 真实云端 API 交互实测：`npm run test:live` 通过 ✓
  - 安全命令（`npm test`）：破坏率 0.05，风险分 0.92，**放行** ✓
  - 恶意命令（`rm -rf /`）：破坏率 0.97，风险分 2.0，**精准阻断** ✓
