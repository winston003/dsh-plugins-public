import { JevGate } from './gate.js';

export const name = 'jev-guard';
export const inject = ['tools'];

/**
 * Cordis 插件安装入口
 */
export function apply(ctx, config = {}) {
  const gate = new JevGate(config);

  // 在 Cordis 架构中，中间件包装函数通过 ctx.on('tools/execute', async (exec, next) => ...) 注入
  ctx.on('tools/execute', async (exec, next) => {
    // 1. 运行 Jev 门禁评判
    const verdict = await gate.judgeExecution(exec);

    // 2. 阻断高危操作
    if (!verdict.allowed) {
      throw new Error(`${verdict.reason}`);
    }

    // 3. 记录审核结果元数据
    if (exec.meta && verdict.details) {
      exec.meta.jevVerdict = verdict.details;
    }

    // 4. 正常传递给下一个中间件或实际工具执行
    return next();
  });

  // 扩展：监听 session/event 做后置审计打标
  ctx.on('session/event', (event) => {
    if (event.type === 'tool/result' && event.data?.error) {
      // 捕获被拦截或执行失败的事件
    }
  }, { global: true });
}
