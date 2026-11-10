import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const clientJs = readFileSync(join(here, '..', 'client.js'), 'utf8');

test('客户端样式作用域：确保无未前缀的全局 reset 规则（* / button / input）泄漏到宿主', () => {
  // 提取 APP_CSS 常量内容
  const cssMatch = clientJs.match(/const APP_CSS = "(.*?)(?<!\\)";/s);
  assert.ok(cssMatch, 'client.js 必须包含 APP_CSS 常量定义');
  const css = JSON.parse('"' + cssMatch[1] + '"');

  // 不得包含未作用域化的全局 button / * / input 选择器
  assert.equal(css.includes('\nbutton {'), false, '不得存在全局 button { 选择器');
  assert.equal(css.includes('\n* {'), false, '不得存在全局 * { 选择器');
  assert.equal(css.includes('\nhtml, body {'), false, '不得存在全局 html, body { 选择器');
  assert.equal(css.includes(':host {'), false, 'Light DOM 容器不得使用 :host 选择器');

  // 所有规则必须以 .dsh-at-host 开头
  assert.ok(css.includes('.dsh-at-host {'), '必须包含 .dsh-at-host 容器规则');
  assert.ok(css.includes('.dsh-at-host button'), '按钮样式必须限定在 .dsh-at-host 内');
  assert.ok(css.includes('.dsh-at-host #world'), '画布样式必须限定在 .dsh-at-host 内');
});

test('交互与坐标保真：热点测距必须减去 canvas 边界偏移，工位与标签使用统一 seatSlot', () => {
  // 热点点击必须做坐标转换
  assert.ok(clientJs.includes('e.clientX - rect.left'), '必须包含减去 canvas.getBoundingClientRect().left 的局部坐标转换');
  assert.ok(clientJs.includes('e.clientY - rect.top'), '必须包含减去 canvas.getBoundingClientRect().top 的局部坐标转换');

  // 工位与气泡统一使用 seatSlot
  assert.ok(clientJs.includes('function seatSlot(index)'), '必须存在统一的 seatSlot 几何函数');
  assert.ok(clientJs.includes('seatSlot(index)'), 'floor-pills 必须根据 seatSlot 摆放');

  // 模态弹窗必须支持 Escape 与请求号防竞态
  assert.ok(clientJs.includes("e.key === 'Escape'"), '必须支持 Escape 快捷键收起弹窗');
  assert.ok(clientJs.includes('activeDocRequestId'), '文件异步预览必须具备 requestId 防竞态');
});
