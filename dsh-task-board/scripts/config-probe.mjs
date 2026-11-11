// M3 实现前探针：确认 cordis 把插件 config 传给 apply 的实际形态（只读实验，不留状态）。
import { Context } from '/Users/whilewon/.npm/_npx/1e7f6d9597241db0/node_modules/@deepseek-ai/cordis/lib/index.js'

const seen = []
const probe = {
  name: 'm3-config-probe',
  apply(c, cfg) { seen.push({ hasOn: typeof c?.on === 'function', cfg }); return () => {} },
}
const ctx = new Context()
try {
  ctx.plugin(probe, { myCfg: 42 })
  console.log('apply(ctx, config) 形态:', JSON.stringify(seen))
} catch (error) {
  console.log('ctx.plugin 报错:', error.message)
  console.log('seen:', JSON.stringify(seen))
}
