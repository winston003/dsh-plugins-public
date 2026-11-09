/**
 * 视角记忆：每层机位（campus + floor:<tower>:<floor>）的服务端持久化。
 *
 * 为什么放在 Host 而不是只放 localStorage：
 *  1) 浏览器存储按源隔离，4173 (127.0.0.1:4173) 与 3092 (127.0.0.1:3092) 不同源，无法自动搬运；
 *  2) DSH 重启、换浏览器 profile、换机器后仍要能恢复；
 *  3) 迁移需要留下 provenance（从哪个源导入、什么时候导入），便于回退。
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

const KEY_RE = /^(campus|floor:[a-z0-9-]+:[0-9]{1,2})$/;
const LIMITS = {
  campus: { yaw: [0.13, 1.13], pitch: [0.28, 0.95], zoom: [0.58, 1.8] },
  floor: { yaw: [-0.1, 0.53], pitch: [0.28, 0.95], zoom: [0.58, 1.8] },
};
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function sanitizeCamera(key, camera) {
  if (!KEY_RE.test(key)) throw Object.assign(new Error('机位键不合法'), { code: 'invalid_key', status: 400 });
  if (!camera || typeof camera !== 'object' || Array.isArray(camera)) throw Object.assign(new Error('机位数据不合法'), { code: 'invalid_camera', status: 400 });
  const limits = key === 'campus' ? LIMITS.campus : LIMITS.floor;
  const out = {};
  for (const field of ['yaw', 'pitch', 'zoom']) {
    const value = Number(camera[field]);
    if (!Number.isFinite(value)) throw Object.assign(new Error(`机位字段 ${field} 不是有限数字`), { code: 'invalid_camera', status: 400 });
    out[field] = clamp(value, limits[field][0], limits[field][1]);
  }
  return out;
}

const DEFAULTS = { campus: { yaw: 0.62, pitch: 0.6, zoom: 1 }, floor: { yaw: 0.22, pitch: 0.7, zoom: 1 } };

export function createCameraStore(dataRoot) {
  const file = path.join(dataRoot, 'camera.json');
  let cache = null;
  let writing = Promise.resolve();

  async function load() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!parsed || parsed.unit !== 'agent-tower-camera' || typeof parsed.memories !== 'object') throw new Error('bad camera store');
      cache = parsed;
    } catch (error) {
      if (error.code === 'ENOENT' || error.message === 'bad camera store') {
        cache = { unit: 'agent-tower-camera', version: 1, updatedAt: null, memories: {}, origins: {}, imports: [], defaults: DEFAULTS };
      } else throw error;
    }
    return cache;
  }

  async function persist(next) {
    writing = writing.then(async () => {
      await fs.mkdir(dataRoot, { recursive: true, mode: 0o700 });
      const real = await fs.realpath(dataRoot);
      if (real !== path.resolve(dataRoot)) throw new Error('数据目录被链接替换，拒绝写入');
      const tmp = `${file}.tmp-${process.pid}`;
      await fs.writeFile(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
      await fs.rename(tmp, file);
    });
    await writing;
  }

  async function read() {
    const doc = await load();
    return {
      storage: 'host-json',
      file,
      memories: doc.memories,
      origins: doc.origins || {},
      imports: doc.imports || [],
      defaults: DEFAULTS,
      updatedAt: doc.updatedAt || null,
      note: '服务端持久化：DSH 重启后仍在；浏览器 localStorage 只是同源缓存',
    };
  }

  async function save(key, camera, source = 'dsh-3092') {
    const clean = sanitizeCamera(key, camera);
    const doc = await load();
    doc.memories[key] = clean;
    doc.origins[key] = source;
    doc.updatedAt = new Date().toISOString();
    await persist(doc);
    return { key, camera: clean, origin: source, updatedAt: doc.updatedAt };
  }

  /** 从 4173 浏览器导出的 localStorage 文本/对象导入。 */
  async function importLegacy(payload, meta = {}) {
    let data = payload;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { throw Object.assign(new Error('导入内容不是合法 JSON'), { code: 'invalid_import', status: 400 }); }
    }
    // 允许直接粘贴 localStorage 的原始值（{"campus":{...}}）或带外层 key 的对象。
    if (data && typeof data === 'object' && !Array.isArray(data) && data['agent-tower.camera.v1'] && typeof data['agent-tower.camera.v1'] === 'object') {
      data = data['agent-tower.camera.v1'];
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Object.assign(new Error('导入内容不是机位对象'), { code: 'invalid_import', status: 400 });
    const doc = await load();
    const imported = [];
    const skipped = [];
    for (const [key, camera] of Object.entries(data)) {
      try {
        const clean = sanitizeCamera(key, camera);
        doc.memories[key] = clean;
        doc.origins[key] = meta.source || 'imported-4173';
        imported.push(key);
      } catch (error) { skipped.push({ key, reason: error.message }); }
    }
    doc.imports = [...(doc.imports || []), { source: meta.source || 'imported-4173', importedAt: new Date().toISOString(), keys: imported, skipped }];
    doc.updatedAt = new Date().toISOString();
    await persist(doc);
    return { imported: imported.length, keys: imported, skipped, provenance: { source: meta.source || 'imported-4173', importedAt: doc.updatedAt, note: meta.note || null } };
  }

  async function exportDoc() {
    const doc = await load();
    return doc;
  }

  async function reset() {
    const doc = await load();
    doc.memories = {};
    doc.origins = {};
    doc.updatedAt = new Date().toISOString();
    doc.imports = [...(doc.imports || []), { source: 'reset', importedAt: doc.updatedAt, keys: [] }];
    await persist(doc);
    return { reset: true, updatedAt: doc.updatedAt };
  }

  return { read, save, importLegacy, exportDoc, reset, file };
}

export { sanitizeCamera };
