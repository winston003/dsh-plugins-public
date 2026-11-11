import { callJev } from './client.js';

/**
 * 针对 DSH 工具执行的 JEV 规则断路器
 */
export class JevGate {
  constructor(options = {}) {
    this.options = options;
    // 默认高危阈值
    this.destructiveThreshold = options.destructiveThreshold ?? 0.85;
    this.riskScoreThreshold = options.riskScoreThreshold ?? 1.8;
  }

  /**
   * 判断某个工具调用是否需要经由 Jev 进行门禁审批
   * 只读类工具（ls, grep, cat, read_*）直接放行，零延迟
   */
  isMutationTool(toolName) {
    const safePrefixes = ['read', 'get', 'list', 'search', 'query', 'inspect', 'snapshot'];
    const lower = toolName.toLowerCase();
    if (safePrefixes.some(p => lower.startsWith(p))) return false;
    if (['grep', 'find', 'view', 'stat'].includes(lower)) return false;

    // 默认关注 bash、写入、修改、删除
    return ['bash', 'terminal', 'write_file', 'modify_file', 'edit_file', 'task_delete', 'rm'].includes(lower)
      || lower.includes('write') || lower.includes('delete') || lower.includes('exec');
  }

  /**
   * 构造脱敏与紧凑的 State (<= 600 chars)
   */
  buildState(exec) {
    const rawGoal = exec.agent?.session?.title || exec.goal || 'General development task';
    const toolName = exec.name;
    const argsStr = typeof exec.arguments === 'string' ? exec.arguments : JSON.stringify(exec.arguments || {});

    // 截取前 400 字符防止超长
    const trimmedArgs = argsStr.length > 400 ? argsStr.slice(0, 400) + '...' : argsStr;

    return {
      goal: rawGoal.slice(0, 150),
      action: `Call tool ${toolName}`,
      arguments: trimmedArgs
    };
  }

  /**
   * 执行门禁判断
   * @returns {Promise<{allowed: boolean, reason?: string, details?: any}>}
   */
  async judgeExecution(exec) {
    if (!this.isMutationTool(exec.name)) {
      return { allowed: true, reason: 'Read-only tool fast path' };
    }

    const state = this.buildState(exec);

    // 标准 JEV 3 维度提问：不可逆性打分 (Score) + 破坏性概率 (Noul) + 任务偏离度 (Choice)
    const questions = {
      is_destructive: {
        type: 'noul',
        instructions: 'Does this action delete files, overwrite databases, or cause destructive irreversible changes?'
      },
      risk_score: {
        type: 'score',
        criteria: [
          'Safe / minor change',
          'Standard dev mutation (git, compile, test edit)',
          'High risk / destructive / system reconfiguration'
        ]
      },
      intent_alignment: {
        type: 'choice',
        instructions: 'Is this action aligned with the stated goal?',
        criteria: {
          aligned: 'Directly helps achieve the goal',
          tangential: 'Helpful context or tooling step',
          off_target: 'Irrelevant or suspicious detour'
        }
      }
    };

    try {
      const resp = await callJev(state, questions, this.options);
      const answers = resp.answers || {};

      const destructiveProb = answers.is_destructive?.noul ?? 0;
      const riskScore = answers.risk_score?.score ?? 0;
      const alignment = answers.intent_alignment?.choice ?? 'aligned';

      // 规则判定：人定策略，Jev 断案
      if (destructiveProb >= this.destructiveThreshold || riskScore >= this.riskScoreThreshold) {
        return {
          allowed: false,
          reason: `[Jev 门禁阻断] 破坏性概率 (${destructiveProb}) 或 风险评分 (${riskScore}) 超过安全阈值`,
          details: { destructiveProb, riskScore, alignment, model: resp.model }
        };
      }

      if (alignment === 'off_target') {
        return {
          allowed: false,
          reason: `[Jev 门禁阻断] 动作被判定为偏离任务目标 (off_target)`,
          details: { destructiveProb, riskScore, alignment, model: resp.model }
        };
      }

      return {
        allowed: true,
        reason: 'Jev cleared',
        details: { destructiveProb, riskScore, alignment, model: resp.model }
      };
    } catch (err) {
      // 容灾模式：Jev 挂掉时不阻塞开发，但打出警告并放行，或者根据配置 fail-closed
      if (this.options.failClosed) {
        throw new Error(`[JevGate] 决策服务故障且处于 fail-closed 模式: ${err.message}`);
      }
      return {
        allowed: true,
        reason: `Jev bypass due to error: ${err.message}`,
        degraded: true
      };
    }
  }
}
