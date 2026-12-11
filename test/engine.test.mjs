import assert from 'node:assert/strict';
import {
  PARTS,
  EDGES,
  TOTAL_PARTS,
  validateModel,
  getPart,
} from '../src/data.js';
import { DisassemblyEngine } from '../src/engine.js';

const check = validateModel();
console.log('model:', check.ok ? 'OK' : 'FAIL', 'parts=', TOTAL_PARTS, 'edges=', EDGES.length);
if (!check.ok) {
  console.error(check.errors);
  process.exit(1);
}
assert.equal(PARTS.length, 65);
assert.equal(check.roots.length, 2);

const engine = new DisassemblyEngine(PARTS, EDGES);
assert.equal(engine.stats().total, 65);
assert.equal(engine.stats().active, 65);

// 安全叶子：屋面板与上弦杆
const leaves = engine.safeLeaves();
console.log('safe leaves:', leaves.length, leaves.slice(0, 8));
assert.ok(leaves.includes('DP-0'));
assert.ok(leaves.includes('TC-F-0'));

// 错误拆除一根下弦，应该造成一片失稳
const preview = engine.previewRemove('BC-F-1');
console.log('preview remove BC-F-1 -> orphan', preview.newlyOrphaned.length);
assert.ok(preview.newlyOrphaned.length > 10);
assert.ok(preview.newlyOrphaned.includes('BG-F-1'));

const result = engine.remove('BC-F-1');
assert.ok(result.ok);
console.log('after remove: removed=', engine.stats().removed, 'orphaned=', engine.stats().orphaned);
assert.ok(engine.stats().orphaned > 10);
assert.equal(engine.getState('BC-F-2'), 'orphaned');
assert.equal(engine.getState('BC-B-0'), 'active');

// 失稳构件不可再拆
const denied = engine.remove('BC-F-2');
assert.equal(denied.ok, false);
assert.equal(denied.reason, 'orphaned');

// 撤销后恢复
engine.undo();
assert.equal(engine.stats().orphaned, 0);
assert.equal(engine.stats().removed, 0);
assert.equal(engine.getState('BC-F-2'), 'active');

// 完整自动拆解顺序
const order = engine.autoOrder();
console.log('auto order length:', order.length);
assert.equal(order.length, 65);

const auto = new DisassemblyEngine(PARTS, EDGES);
for (const id of order) {
  const r = auto.remove(id);
  assert.ok(r.ok, `auto remove failed: ${id} ${r.reason}`);
  assert.equal(r.newlyOrphaned.length, 0, `auto remove orphaned at ${id}`);
}
assert.equal(auto.stats().removed, 65);
assert.equal(auto.stats().orphaned, 0);

// 顺序首尾：先屋面板，最后支座
console.log('first 6:', order.slice(0, 6).map((id) => getPart(id).name));
console.log('last 4:', order.slice(-4).map((id) => getPart(id).name));
assert.ok(order[0].startsWith('DP-'));
assert.ok(order.at(-1).startsWith('BRG-'));

// 支座是根
assert.deepEqual(engine.getParents('BRG-L'), []);

console.log('ALL TESTS PASSED');
