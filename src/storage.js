import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write';
import { DEFAULT_COLUMNS } from './board-constants.js';
import { PARALLELISM } from './constants.js';
import { TaskBoardError } from './errors.js';

export const CURRENT_SCHEMA_VERSION = 2;

export function createInitialBoard(id = 'default') {
  return {
    $schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 1,
    board: {
      id,
      columns: DEFAULT_COLUMNS
    },
    tasks: [],
    updatedAt: new Date().toISOString()
  };
}

export function validateBoardDoc(doc) {
  if (!doc || typeof doc !== 'object') {
    throw new TaskBoardError('BOARD_FILE_CORRUPT', { reason: 'Doc is not an object' });
  }
  if (doc.$schemaVersion !== CURRENT_SCHEMA_VERSION) {
    throw new TaskBoardError('BOARD_SCHEMA_MISMATCH', {
      expected: CURRENT_SCHEMA_VERSION,
      actual: doc.$schemaVersion
    });
  }
  if (!doc.board || !Array.isArray(doc.board.columns) || !Array.isArray(doc.tasks)) {
    throw new TaskBoardError('BOARD_FILE_CORRUPT', { reason: 'Missing board.columns or tasks array' });
  }
  return true;
}

export async function readBoardDoc(boardPath) {
  try {
    const raw = await fs.readFile(boardPath, 'utf8');
    const doc = JSON.parse(raw);
    validateBoardDoc(doc);
    return doc;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function loadBoardOrRecover(boardPath) {
  try {
    const doc = await readBoardDoc(boardPath);
    if (doc) return { doc, recovered: false };
  } catch (primaryErr) {
    // 主文件损坏，尝试读候选备份 .bak
    const bakPath = boardPath + '.bak';
    try {
      const rawBak = await fs.readFile(bakPath, 'utf8');
      const bakDoc = JSON.parse(rawBak);
      validateBoardDoc(bakDoc);
      return { doc: bakDoc, recovered: true, source: 'bak' };
    } catch (bakErr) {
      throw new TaskBoardError('BOARD_FILE_UNRECOVERABLE', {
        primaryError: primaryErr.message,
        bakError: bakErr.message
      });
    }
  }

  // 如果主文件不存在，初始化新板
  const initial = createInitialBoard();
  return { doc: initial, recovered: false, isNew: true };
}

export class FileBoardStorage {
  constructor(options = {}) {
    this.root = options.root;
    this.audit = options.audit || false;
    this.waitMs = options.waitMs || 5000;
    if (!this.root) {
      throw new Error('FileBoardStorage requires root directory in options');
    }
    this.boardPath = path.join(this.root, 'board.json');
    this.bakPath = path.join(this.root, 'board.json.bak');
    this.auditPath = path.join(this.root, 'events.ndjson');
    this.lockPath = path.join(this.root, 'board.json.lock');
  }

  async init() {
    await fs.mkdir(this.root, { recursive: true });
    if (!fsSync.existsSync(this.boardPath)) {
      const initial = createInitialBoard();
      await writeFileAtomic(this.boardPath, JSON.stringify(initial, null, 2), { mode: 0o600 });
    }
  }

  async getBoard() {
    return await withFileLock(this.boardPath, async () => {
      const { doc } = await loadBoardOrRecover(this.boardPath);
      return doc;
    }, { waitMs: this.waitMs });
  }

  async mutate(mutatorFn, opMetadata = {}) {
    return await withFileLock(this.boardPath, async () => {
      // 1. 读当前主板或自愈
      const { doc: currentDoc, recovered } = await loadBoardOrRecover(this.boardPath);

      // 如果经历了自愈，且主文件仍然损坏，把自愈文档原子写回主文件
      if (recovered) {
        await writeFileAtomic(this.boardPath, JSON.stringify(currentDoc, null, 2), { mode: 0o600 });
      }

      // 2. 备份当前板到 .bak
      await writeFileAtomic(this.bakPath, JSON.stringify(currentDoc, null, 2), { mode: 0o600 });

      // 3. 执行业务状态突变函数 (通过校验链计算 nextDoc)
      const nextDoc = await mutatorFn(currentDoc);
      nextDoc.revision = (currentDoc.revision || 0) + 1;
      nextDoc.updatedAt = new Date().toISOString();
      validateBoardDoc(nextDoc);

      // 4. 原子写回主文件
      await writeFileAtomic(this.boardPath, JSON.stringify(nextDoc, null, 2), { mode: 0o600 });

      // 5. 可选审计追加
      if (this.audit) {
        try {
          const auditLine = JSON.stringify({
            revision: nextDoc.revision,
            time: nextDoc.updatedAt,
            op: opMetadata,
            tasksCount: nextDoc.tasks.length
          }) + '\n';
          await fs.appendFile(this.auditPath, auditLine, { mode: 0o600 });
        } catch (auditErr) {
          // 审计失败不阻塞提交，但记错误
          console.error('[dsh-task-board] audit log write failed:', auditErr.message);
        }
      }

      return nextDoc;
    }, { waitMs: this.waitMs });
  }
}
