/**
 * 拆解依赖引擎
 *
 * 规则：
 *  - 依赖边 A -> B：B 依赖 A。
 *  - 拆除 A 后，任何“至少有一个父节点被拆除 / 已失稳”的构件都会失稳（orphaned）。
 *  - 失稳构件保留在场景里，但不可再拆。
 *  - 拆除本身不要求先拆子件；允许“错误顺序”，代价就是下游分支失稳。
 *    这样课堂/答辩时可以先演示错误拆法，再撤销、按正确顺序拆。
 */

const TYPE_PRIORITY = {
  deck: 0,
  cross: 1,
  topChord: 2,
  topGusset: 3,
  vertical: 4,
  diagonal: 4,
  bottomGusset: 5,
  bottomChord: 6,
  bearing: 7,
};

export class DisassemblyEngine {
  constructor(parts, edges) {
    this.parts = parts;
    this.byId = new Map(parts.map((p) => [p.id, p]));
    this.parents = new Map(parts.map((p) => [p.id, []]));
    this.children = new Map(parts.map((p) => [p.id, []]));
    for (const e of edges) {
      if (!this.byId.has(e.from) || !this.byId.has(e.to)) {
        throw new Error(`依赖边引用了未知构件: ${e.from} -> ${e.to}`);
      }
      this.parents.get(e.to).push(e.from);
      this.children.get(e.from).push(e.to);
    }
    this.topo = this.computeTopo();
    this.reset();
  }

  computeTopo() {
    const indeg = new Map(this.parts.map((p) => [p.id, this.parents.get(p.id).length]));
    const queue = this.parts.filter((p) => indeg.get(p.id) === 0).map((p) => p.id);
    const order = [];
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      for (const child of this.children.get(id)) {
        indeg.set(child, indeg.get(child) - 1);
        if (indeg.get(child) === 0) queue.push(child);
      }
    }
    if (order.length !== this.parts.length) {
      throw new Error('依赖图存在环，无法拆解');
    }
    return order;
  }

  reset() {
    this.removed = new Set();
    this.orphaned = new Set();
    this.orphanedBy = new Map();
    this.stack = [];
    this.step = 0;
    this.lastEvent = null;
  }

  recompute() {
    this.orphaned = new Set();
    this.orphanedBy = new Map();
    for (const id of this.topo) {
      if (this.removed.has(id)) continue;
      for (const parent of this.parents.get(id)) {
        if (this.removed.has(parent) || this.orphaned.has(parent)) {
          this.orphaned.add(id);
          this.orphanedBy.set(id, parent);
          break;
        }
      }
    }
  }

  getState(id) {
    if (this.removed.has(id)) return 'removed';
    if (this.orphaned.has(id)) return 'orphaned';
    return 'active';
  }

  getPart(id) {
    return this.byId.get(id);
  }

  getParents(id) {
    return [...this.parents.get(id)];
  }

  getChildren(id) {
    return [...this.children.get(id)];
  }

  activeChildren(id) {
    return this.children
      .get(id)
      .filter((child) => this.getState(child) === 'active');
  }

  /**
   * 当前状态下所有“可安全拆除”的构件：没有仍处于 active 的子件。
   * 注意：这只是“不会造成失稳”的构件，不是唯一可以点击的构件。
   */
  safeLeaves() {
    return this.topo.filter((id) => {
      if (this.getState(id) !== 'active') return false;
      return this.activeChildren(id).length === 0;
    });
  }

  /**
   * 预演：如果拆除 id，会有哪些当前仍然完好的构件失稳。
   */
  previewRemove(id) {
    if (this.getState(id) !== 'active') {
      return { ok: false, reason: this.getState(id), newlyOrphaned: [] };
    }
    const removed = new Set(this.removed);
    removed.add(id);
    const orphaned = new Set();
    const by = new Map();
    for (const pid of this.topo) {
      if (removed.has(pid)) continue;
      for (const parent of this.parents.get(pid)) {
        if (removed.has(parent) || orphaned.has(parent)) {
          orphaned.add(pid);
          by.set(pid, parent);
          break;
        }
      }
    }
    const newly = [...orphaned].filter((pid) => !this.orphaned.has(pid));
    return { ok: true, newlyOrphaned: newly, orphanedBy: by };
  }

  remove(id) {
    const state = this.getState(id);
    if (state === 'removed') {
      return { ok: false, reason: 'removed', newlyOrphaned: [] };
    }
    if (state === 'orphaned') {
      return {
        ok: false,
        reason: 'orphaned',
        by: this.orphanedBy.get(id) ?? null,
        newlyOrphaned: [],
      };
    }

    const preview = this.previewRemove(id);
    const before = new Set(this.orphaned);
    this.removed.add(id);
    this.stack.push(id);
    this.recompute();
    this.step += 1;
    const newlyOrphaned = [...this.orphaned].filter((pid) => !before.has(pid));
    this.lastEvent = { id, newlyOrphaned };
    return { ok: true, id, newlyOrphaned, preview: preview.newlyOrphaned };
  }

  undo() {
    const id = this.stack.pop();
    if (!id) return null;
    this.removed.delete(id);
    this.recompute();
    this.step = Math.max(0, this.step - 1);
    this.lastEvent = { id, undo: true };
    return id;
  }

  stats() {
    const removed = this.removed.size;
    const orphaned = this.orphaned.size;
    return {
      total: this.parts.length,
      removed,
      orphaned,
      active: this.parts.length - removed - orphaned,
      progress: this.parts.length ? removed / this.parts.length : 0,
    };
  }

  /**
   * 求一条不会造成任何失稳的拆解顺序（从当前状态出发）。
   * 反复取“没有 active 子件”的节点；按屋盖 → 上弦 → 腹杆 → 下弦 → 支座排序，
   * 让自动演示看起来像真实的逆序施工。
   */
  autoOrder() {
    const removed = new Set(this.removed);
    const order = [];
    const maxSteps = this.parts.length;

    for (let step = 0; step < maxSteps; step += 1) {
      const orphaned = new Set();
      for (const pid of this.topo) {
        if (removed.has(pid)) continue;
        for (const parent of this.parents.get(pid)) {
          if (removed.has(parent) || orphaned.has(parent)) {
            orphaned.add(pid);
            break;
          }
        }
      }

      const leaves = this.topo.filter((id) => {
        if (removed.has(id) || orphaned.has(id)) return false;
        return this.children
          .get(id)
          .every((child) => removed.has(child) || orphaned.has(child));
      });
      if (!leaves.length) break;

      leaves.sort((a, b) => {
        const pa = TYPE_PRIORITY[this.byId.get(a)?.category] ?? 99;
        const pb = TYPE_PRIORITY[this.byId.get(b)?.category] ?? 99;
        if (pa !== pb) return pa - pb;
        return a.localeCompare(b, 'en', { numeric: true });
      });

      const id = leaves[0];
      order.push(id);
      removed.add(id);
    }

    return order;
  }

  /**
   * 计算一条“错误示范”路径：先拆一个下弦中段，观察整片分支失稳。
   */
  describeFailure(id) {
    const part = this.byId.get(id);
    if (!part) return null;
    const preview = this.previewRemove(id);
    return {
      part,
      count: preview.newlyOrphaned.length,
      examples: preview.newlyOrphaned.slice(0, 4).map((pid) => this.byId.get(pid)?.name),
    };
  }
}
