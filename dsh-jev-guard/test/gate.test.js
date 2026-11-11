import { describe, it } from 'node:test';
import assert from 'node:assert';
import { JevGate } from '../src/gate.js';

describe('JevGate 规则与分类逻辑', () => {
  const gate = new JevGate();

  it('只读工具快速路径判定', () => {
    assert.strictEqual(gate.isMutationTool('read_file'), false);
    assert.strictEqual(gate.isMutationTool('get_status'), false);
    assert.strictEqual(gate.isMutationTool('list_dir'), false);
    assert.strictEqual(gate.isMutationTool('grep'), false);
  });

  it('写操作工具必须走审判判定', () => {
    assert.strictEqual(gate.isMutationTool('bash'), true);
    assert.strictEqual(gate.isMutationTool('write_file'), true);
    assert.strictEqual(gate.isMutationTool('task_delete'), true);
    assert.strictEqual(gate.isMutationTool('modify_file'), true);
  });

  it('State 构造正确截断超长参数', () => {
    const longArg = 'a'.repeat(1000);
    const state = gate.buildState({
      name: 'bash',
      goal: 'Short goal',
      arguments: { cmd: longArg }
    });
    assert.ok(state.arguments.length <= 410);
    assert.strictEqual(state.goal, 'Short goal');
  });
});
