import fs from 'node:fs';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = targets.find((t) => t.type === 'page' && t.url.includes('127.0.0.1:8123'));
if (!page) throw new Error('page target not found');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let seq = 0;
const pending = new Map();
const errors = [];

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id) {
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    errors.push(`EXCEPTION: ${d.text} ${d.exception?.description ?? ''}`);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push(`CONSOLE: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  }
};

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout ${method}`));
      }
    }, 30000);
  });
}

async function evalJS(expression) {
  const r = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (r.exceptionDetails) {
    throw new Error(
      `${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`,
    );
  }
  return r.result.value;
}

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8123/' });
await sleep(1800);

for (let i = 0; i < 40; i += 1) {
  if (await evalJS('!!window.__app')) break;
  await sleep(250);
}

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};

await evalJS('window.__app.cancelAuto(); window.__app.reset(true)');
const initial = await evalJS('window.__app.engine.stats()');
check('初始 65 个构件', initial.total === 65 && initial.active === 65, JSON.stringify(initial));

const model = await evalJS('window.__modelValidation');
check('依赖图无环、无未知引用', model.ok === true, JSON.stringify(model.errors));

// 1. 安全拆除一片屋面板
await evalJS("window.__app.tryRemove('DP-0')");
let s = await evalJS('window.__app.engine.stats()');
check('拆屋面板：1 拆 / 0 失稳', s.removed === 1 && s.orphaned === 0, JSON.stringify(s));
let cls = await evalJS("document.querySelector('#graph [data-id=\"DP-0\"]').getAttribute('class')");
check('依赖图节点标记为已拆除', cls.includes('is-removed'), cls);

// 2. 撤销
await evalJS('window.__app.undo()');
s = await evalJS('window.__app.engine.stats()');
check('撤销后复原', s.removed === 0 && s.orphaned === 0, JSON.stringify(s));

// 3. 错误顺序：拆一根下弦
await evalJS("window.__app.tryRemove('BC-F-1')");
s = await evalJS('window.__app.engine.stats()');
check('拆下弦产生 29 个失稳', s.removed === 1 && s.orphaned === 29, JSON.stringify(s));
cls = await evalJS("document.querySelector('#graph [data-id=\"BC-F-2\"]').getAttribute('class')");
check('失稳节点在图中变灰', cls.includes('is-orphaned'), cls);

// 4. 失稳构件不可拆
await evalJS("window.__app.tryRemove('BC-F-2')");
s = await evalJS('window.__app.engine.stats()');
check('失稳构件不可再拆', s.removed === 1, JSON.stringify(s));

// 5. 图节点单击选中
await evalJS("document.querySelector('#graph [data-id=\"TC-F-0\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
const selected = await evalJS('window.__app.selectedId');
check('依赖图单击选中构件', selected === 'TC-F-0', String(selected));

// 6. 重置 + 自动拆解
await evalJS('window.__app.reset(true)');
s = await evalJS('window.__app.engine.stats()');
check('重置', s.removed === 0 && s.orphaned === 0, JSON.stringify(s));

await evalJS('window.__app.autoDisassemble()');
await sleep(22000);
s = await evalJS('window.__app.engine.stats()');
check('自动拆解 65/65，无失稳', s.removed === 65 && s.orphaned === 0, JSON.stringify(s));

const overlay = await evalJS("!document.querySelector('#resultOverlay').hidden");
check('拆解完成显示结果卡片', overlay === true);

const depBefore = await evalJS('window.__app.scene.depLines.visible');
await evalJS('window.__app.toggleDeps()');
const depOn = await evalJS('window.__app.scene.depLines.visible');
await evalJS('window.__app.toggleDeps()');
check('3D 依赖连线可切换', depBefore === false && depOn === true, `${depBefore}->${depOn}`);

// 7. 错误示范 + 截图
await evalJS('window.__app.reset(true)');
await evalJS("window.__app.tryRemove('BC-F-1')");
await sleep(900);
const shot = await send('Page.captureScreenshot', { format: 'png' });
const out = path.resolve('shots', 'cdp-error.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
const failed = checks.filter((c) => !c.ok);
console.log(`RESULT: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length || errors.length) process.exitCode = 1;
ws.close();

