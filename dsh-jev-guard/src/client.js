import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';

// 动态兼容或内置 fallback agent，优先使用本机已有的 https-proxy-agent
let HttpsProxyAgent = null;
try {
  const p = '/Users/whilewon/.npm/_npx/1e7f6d9597241db0/node_modules/https-proxy-agent/dist/index.js';
  if (fs.existsSync(p)) {
    const mod = await import(`file://${p}`);
    HttpsProxyAgent = mod.HttpsProxyAgent;
  }
} catch (e) {
  // ignore
}

/**
 * 获取本地配置的 Typesafe Key
 */
export function getTypesafeKey() {
  if (process.env.TYPESAFE_API_KEY) return process.env.TYPESAFE_API_KEY;
  const envPath = path.join(process.env.HOME, '.config/typesafe/env');
  if (fs.existsSync(envPath)) {
    const line = fs.readFileSync(envPath, 'utf8').trim();
    if (line.includes('=')) {
      return line.split('=')[1].trim();
    }
    return line;
  }
  return null;
}

/**
 * 调用 Jev System One 决策 API
 * @param {Object} state - 上下文状态（任务目标、待执行命令、文件路径等，<=800 字符）
 * @param {Object} questions - 封闭问题组（Choice/Score/Noul）
 * @param {Object} options - 超时、代理等选项
 */
export async function callJev(state, questions, options = {}) {
  const apiKey = options.apiKey || getTypesafeKey();
  if (!apiKey) {
    throw new Error('[JevClient] 未找到 TYPESAFE_API_KEY');
  }

  const payload = JSON.stringify({
    model: options.model || 'jev-latest',
    state,
    questions
  });

  const proxyUrl = options.proxy || process.env.https_proxy || process.env.all_proxy || 'http://127.0.0.1:1082';
  let agent = null;
  if (HttpsProxyAgent && proxyUrl) {
    agent = new HttpsProxyAgent(proxyUrl);
  }

  return new Promise((resolve, reject) => {
    const req = https.request('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      agent: agent,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: options.timeout || 3000 // 默认 3 秒超时
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            const data = JSON.parse(body);
            resolve(data);
          } catch (err) {
            reject(new Error(`[JevClient] JSON 解析失败: ${err.message}`));
          }
        } else {
          reject(new Error(`[JevClient] HTTP ${res.statusCode}: ${body.slice(0, 300)}`));
        }
      });
    });

    req.on('error', (err) => {
      reject(new Error(`[JevClient] 网络请求失败: ${err.message}`));
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('[JevClient] 请求超时 (3000ms)'));
    });

    req.write(payload);
    req.end();
  });
}
