import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { FileBoardStorage, createInitialBoard, CURRENT_SCHEMA_VERSION } from '../src/storage.js';

test('FileBoardStorage initializes new board.json with schema v2', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tb-test-'));
  try {
    const storage = new FileBoardStorage({ root: tmpDir });
    await storage.init();

    const raw = await fs.readFile(path.join(tmpDir, 'board.json'), 'utf8');
    const doc = JSON.parse(raw);
    assert.equal(doc.$schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.equal(doc.revision, 1);
    assert.equal(doc.board.columns.length, 7);
    assert.deepEqual(doc.tasks, []);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('FileBoardStorage mutate atomically updates revision, writes .bak, and updates board.json', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tb-test-'));
  try {
    const storage = new FileBoardStorage({ root: tmpDir, audit: true });
    await storage.init();

    const nextDoc = await storage.mutate(async (current) => {
      const copy = structuredClone(current);
      copy.tasks.push({
        id: 'task_001',
        title: 'Test task',
        status: 'todo',
        column: 'todo',
        version: 1,
        order: 1
      });
      return copy;
    }, { action: 'test_create' });

    assert.equal(nextDoc.revision, 2);
    assert.equal(nextDoc.tasks.length, 1);

    // 检查主文件
    const raw = await fs.readFile(path.join(tmpDir, 'board.json'), 'utf8');
    const diskDoc = JSON.parse(raw);
    assert.equal(diskDoc.revision, 2);
    assert.equal(diskDoc.tasks[0].id, 'task_001');

    // 检查备份文件
    const rawBak = await fs.readFile(path.join(tmpDir, 'board.json.bak'), 'utf8');
    const bakDoc = JSON.parse(rawBak);
    assert.equal(bakDoc.revision, 1);
    assert.equal(bakDoc.tasks.length, 0);

    // 检查审计流
    const rawAudit = await fs.readFile(path.join(tmpDir, 'events.ndjson'), 'utf8');
    const lines = rawAudit.trim().split('\n');
    assert.equal(lines.length, 1);
    const auditObj = JSON.parse(lines[0]);
    assert.equal(auditObj.revision, 2);
    assert.equal(auditObj.op.action, 'test_create');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('FileBoardStorage recovers from corrupt board.json using board.json.bak', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tb-test-'));
  try {
    const storage = new FileBoardStorage({ root: tmpDir });
    await storage.init();

    // 先做一次合法更新产生 .bak
    await storage.mutate(async (current) => {
      const copy = structuredClone(current);
      copy.tasks.push({ id: 'task_safe', title: 'Safe', status: 'todo', column: 'todo', version: 1, order: 1 });
      return copy;
    });

    // 破坏主文件 board.json
    await fs.writeFile(path.join(tmpDir, 'board.json'), '{ invalid json broken truncated');

    // 再次读取与突变，验证自愈机制生效
    const recoveredDoc = await storage.getBoard();
    assert.equal(recoveredDoc.revision, 1); // 还原到了 bak 的版本

    // 再次执行 mutate，主文件成功被修复并前进
    const nextDoc = await storage.mutate(async (current) => {
      const copy = structuredClone(current);
      copy.tasks.push({ id: 'task_after_heal', title: 'After Heal', status: 'todo', column: 'todo', version: 1, order: 2 });
      return copy;
    });

    assert.equal(nextDoc.revision, 2);
    const disk = JSON.parse(await fs.readFile(path.join(tmpDir, 'board.json'), 'utf8'));
    assert.equal(disk.revision, 2);
    assert.equal(disk.tasks.length, 1);
    assert.equal(disk.tasks[0].id, 'task_after_heal');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
