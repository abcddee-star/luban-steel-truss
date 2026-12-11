import {
  COMPONENT,
  PARTS,
  EDGES,
  COLUMNS,
  TOTAL_PARTS,
  PARTS_BY_CATEGORY,
  getPart,
  validateModel,
} from './data.js';
import { DisassemblyEngine } from './engine.js';
import { DependencyGraph } from './graph.js';
import { TrussScene } from './scene.js';

const $ = (sel) => document.querySelector(sel);

const STATE_LABEL = {
  active: '可拆',
  orphaned: '失稳 / 不可拆',
  removed: '已拆除',
};

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);

class App {
  constructor() {
    this.engine = new DisassemblyEngine(PARTS, EDGES);
    this.selectedId = null;
    this.hoveredId = null;
    this.history = [];
    this.autoRunning = false;
    this.autoTimer = null;
    this.autoToken = 0;
    this.toastTimer = null;
    this.statusTimer = null;
    this.graphRaf = null;
    this.pointer = { x: 0, y: 0 };
    this.showDeps = false;

    this.scene = new TrussScene($('#stage'), PARTS, EDGES, {
      onHover: (id, ev) => this.handleHover(id, ev),
      onPick: (id) => this.handlePick(id),
    });

    this.graph = new DependencyGraph($('#graph'), PARTS_BY_CATEGORY, EDGES, {
      onHover: (id, ev) => this.handleHover(id, ev),
      onSelect: (id) => this.select(id),
      onRemove: (id) => this.tryRemove(id),
    });

    this.highQuality = this.scene.usePost;
    this.bindUI();
    this.updateQualityButton();
    this.refresh();
    this.welcome();
    this.handleQuery();
  }

  /* ------------------------------------------------------------------ */
  /* UI wiring                                                          */
  /* ------------------------------------------------------------------ */

  bindUI() {
    $('#btnUndo').addEventListener('click', () => this.undo());
    $('#btnReset').addEventListener('click', () => this.reset());
    $('#btnAuto').addEventListener('click', () => this.autoDisassemble());
    $('#btnError').addEventListener('click', () => this.runErrorDemo());
    $('#btnHelp').addEventListener('click', () => this.openHelp());
    $('#btnCloseHelp').addEventListener('click', () => this.closeHelp());
    $('#btnCloseHelp2').addEventListener('click', () => this.closeHelp());
    $('#helpModal').addEventListener('click', (e) => {
      if (e.target === $('#helpModal')) this.closeHelp();
    });

    $('#btnQuality').addEventListener('click', () => this.toggleQuality());
    $('#btnView').addEventListener('click', () => this.scene.resetView());
    $('#btnDeps').addEventListener('click', () => this.toggleDeps());
    $('#btnFull').addEventListener('click', () => this.toggleFullscreen());
    $('#btnGraph').addEventListener('click', () => this.toggleGraph());

    $('#btnResultReset').addEventListener('click', () => {
      this.hideResult();
      this.reset();
    });
    $('#btnResultClose').addEventListener('click', () => this.hideResult());
    $('#btnResultUndo').addEventListener('click', () => {
      this.hideResult();
      this.undo();
    });

    $('#btnRemoveSel').addEventListener('click', () => {
      if (this.selectedId) this.tryRemove(this.selectedId);
    });
    $('#btnFocusSel').addEventListener('click', () => {
      if (this.selectedId) this.scene.focus(this.selectedId);
    });

    $('#selParents').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-id]');
      if (chip) this.select(chip.dataset.id);
    });
    $('#selChildren').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-id]');
      if (chip) this.select(chip.dataset.id);
    });
    $('#logList').addEventListener('click', (e) => {
      const item = e.target.closest('[data-id]');
      if (item) this.select(item.dataset.id);
    });

    document.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (!$('#resultOverlay').hidden) this.hideResult();
        else if (!$('#helpModal').hidden) this.closeHelp();
        else this.select(null);
      } else if (k === 'z') {
        this.undo();
      } else if (k === 'r') {
        this.reset();
      } else if (k === 'a') {
        this.autoDisassemble();
      } else if (k === 'g') {
        this.toggleGraph();
      } else if (k === 'h' || k === '?') {
        this.openHelp();
      } else if (k === 'f') {
        this.toggleFullscreen();
      }
    });

    document.addEventListener('fullscreenchange', () => {
      setTimeout(() => this.scene.resize(), 80);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Core actions                                                       */
  /* ------------------------------------------------------------------ */

  handlePick(id) {
    if (this.autoRunning) return;
    if (!id) return;
    const state = this.engine.getState(id);
    if (state === 'active') {
      this.tryRemove(id);
      return;
    }
    this.select(id);
    if (state === 'orphaned') {
      this.toast(
        `「${getPart(id).name}」已经失去支撑，不能再拆。先撤销上一步，或重置后按正确顺序来。`,
        'warn',
      );
    }
  }

  tryRemove(id) {
    if (this.autoRunning) return;
    if (!id) return;
    this.cancelAuto();
    this.hideResult();

    const part = getPart(id);
    const result = this.engine.remove(id);
    if (!result.ok) {
      this.select(id);
      if (result.reason === 'orphaned') {
        const by = result.by ? getPart(result.by)?.name : '上游构件';
        this.toast(
          `「${part.name}」已失去支撑（支撑它的「${by}」被拆了），不能再拆。`,
          'warn',
        );
      } else {
        this.toast(`「${part.name}」已经拆除过了。`, 'info');
      }
      return;
    }

    this.history.push({
      id,
      orphaned: result.newlyOrphaned.length,
      at: Date.now(),
    });
    this.selectedId = id;
    this.scene.setSelected(id);
    this.refresh();

    if (result.newlyOrphaned.length > 0) {
      const examples = result.newlyOrphaned
        .slice(0, 4)
        .map((pid) => getPart(pid)?.name)
        .filter(Boolean)
        .join('、');
      this.toast(
        `⚠ 拆掉「${part.name}」后，<b>${result.newlyOrphaned.length} 个构件</b>失去支撑：${examples}… 它们已变暗，不能再拆。`,
        'warn',
        5600,
      );
      this.showStatus(
        `错误顺序：${result.newlyOrphaned.length} 个构件失去支撑`,
        'fail',
        3200,
      );
    } else {
      this.toast(`已拆除「${part.name}」`, 'info', 2200);
    }

    this.checkEnd();
  }

  undo() {
    this.cancelAuto();
    this.hideResult();
    const id = this.engine.undo();
    if (!id) {
      this.toast('没有可撤销的操作。', 'info', 1800);
      return;
    }
    this.history.pop();
    this.selectedId = id;
    this.scene.setSelected(id);
    this.refresh();
    this.toast(`已撤销：${getPart(id).name}`, 'success', 2200);
    this.hideStatus();
  }

  reset(silent = false) {
    this.cancelAuto();
    this.hideResult();
    this.engine.reset();
    this.history = [];
    this.selectedId = null;
    this.scene.setSelected(null);
    this.hideStatus();
    this.refresh();
    if (!silent) this.toast(`已复原全部 ${TOTAL_PARTS} 个构件。`, 'success', 2200);
  }

  autoDisassemble() {
    this.cancelAuto();
    this.hideResult();
    const order = this.engine.autoOrder();
    if (!order.length) {
      this.toast('当前没有可以继续拆解的构件。', 'warn');
      return;
    }

    this.autoRunning = true;
    document.body.classList.add('auto-running');
    this.toast(
      `自动拆解：按“屋面板 → 横梁 → 上弦 → 上弦节点板 → 腹杆 → 下弦节点板 → 下弦 → 支座”的逆序走一遍。`,
      'info',
      4200,
    );

    let i = 0;
    const tick = () => {
      if (!this.autoRunning) return;
      if (i >= order.length) {
        this.autoRunning = false;
        document.body.classList.remove('auto-running');
        this.refresh();
        this.checkEnd();
        return;
      }
      const id = order[i];
      i += 1;
      const result = this.engine.remove(id);
      if (result.ok) {
        this.history.push({ id, orphaned: result.newlyOrphaned.length, at: Date.now() });
        this.selectedId = id;
        this.scene.setSelected(id);
      }
      this.refresh();
      this.autoTimer = setTimeout(tick, 220);
    };
    tick();
  }

  cancelAuto() {
    this.autoToken += 1;
    this.autoRunning = false;
    if (this.autoTimer) {
      clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    document.body.classList.remove('auto-running');
  }

  runErrorDemo() {
    this.cancelAuto();
    this.hideResult();
    this.reset(true);
    this.toast('错误示范：先拆一根下弦中段，看有多少构件会失去支撑。', 'warn', 3200);
    setTimeout(() => {
      const id = 'BC-F-1';
      const result = this.engine.remove(id);
      if (!result.ok) return;
      this.history.push({
        id,
        orphaned: result.newlyOrphaned.length,
        at: Date.now(),
      });
      this.selectedId = id;
      this.scene.setSelected(id);
      this.scene.focus(id);
      this.refresh();
      this.showStatus(
        `错误顺序：1 根下弦 → ${result.newlyOrphaned.length} 个构件失稳`,
        'fail',
        0,
      );
      this.toast(
        `拆掉「${getPart(id).name}」后，<b>${result.newlyOrphaned.length} 个构件</b>失去支撑并变暗。` +
          `这就是依赖图要表达的“传力路径”：拆承重构件，整片分支失效。`,
        'warn',
        7200,
      );
      this.checkEnd();
    }, 620);
  }

  checkEnd() {
    const s = this.engine.stats();
    if (s.removed === s.total) {
      this.showStatus(`拆解完成 · ${s.total} / ${s.total}`, 'success', 0);
      this.showResult('success', s);
      return true;
    }
    if (s.active === 0) {
      this.showStatus(`拆解中断 · ${s.orphaned} 个构件失去支撑`, 'fail', 0);
      this.showResult('fail', s);
      return true;
    }
    return false;
  }

  showResult(kind, s) {
    const overlay = $('#resultOverlay');
    overlay.hidden = false;
    overlay.classList.toggle('is-fail', kind === 'fail');
    $('#resultIcon').textContent = kind === 'success' ? '✓' : '!';
    $('#resultEyebrow').textContent =
      kind === 'success' ? 'Disassembly Complete' : 'Disassembly Interrupted';
    $('#resultTitle').textContent = kind === 'success' ? '拆解完成' : '拆解中断';
    $('#resultText').textContent =
      kind === 'success'
        ? `${s.total} 个构件按依赖顺序安全拆除，没有构件失稳。`
        : `还有 ${s.orphaned} 个构件失去支撑，无法继续拆除。撤销上一步，或重置后按正确顺序重来。`;
    $('#resultRemoved').textContent = s.removed;
    $('#resultOrphaned').textContent = s.orphaned;
    $('#resultSteps').textContent = s.removed;
    $('#btnResultUndo').hidden = kind === 'success';
    $('#btnResultReset').textContent = kind === 'success' ? '重新拆解' : '重置';
    $('#toast').classList.remove('show');
  }

  hideResult() {
    $('#resultOverlay').hidden = true;
  }

  select(id) {
    this.selectedId = id;
    this.scene.setSelected(id);
    this.refresh();
  }

  /* ------------------------------------------------------------------ */
  /* Hover / tooltip                                                    */
  /* ------------------------------------------------------------------ */

  handleHover(id, ev) {
    this.hoveredId = id;
    this.scene.setHover(id);

    if (id) {
      const part = getPart(id);
      const state = this.engine.getState(id);
      const tt = $('#tooltip');
      tt.innerHTML = `
        <div class="tt-name">${escapeHtml(part.name)}</div>
        <div class="tt-type">${escapeHtml(part.typeLabel)}</div>
        <div class="tt-state ${state === 'orphaned' ? 'is-bad' : ''}">
          ${state === 'active' ? '可拆 · 单击拆除' : STATE_LABEL[state]}
        </div>
      `;
      if (ev) this.pointer = { x: ev.clientX, y: ev.clientY };
      const x = Math.min(this.pointer.x + 16, window.innerWidth - 280);
      const y = Math.min(this.pointer.y + 16, window.innerHeight - 120);
      tt.style.left = `${x}px`;
      tt.style.top = `${y}px`;
      tt.classList.add('show');
    } else {
      $('#tooltip').classList.remove('show');
    }

    if (this.graphRaf) return;
    this.graphRaf = requestAnimationFrame(() => {
      this.graphRaf = null;
      this.graph.update(this.engine, this.selectedId, this.hoveredId);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Render                                                             */
  /* ------------------------------------------------------------------ */

  refresh() {
    this.scene.sync(this.engine);
    this.graph.update(this.engine, this.selectedId, this.hoveredId);
    this.renderStats();
    this.renderInfo();
    this.renderLog();
    this.renderButtons();
  }

  renderStats() {
    const s = this.engine.stats();
    $('#statTotal').textContent = s.total;
    $('#statRemoved').textContent = s.removed;
    $('#statOrphaned').textContent = s.orphaned;
    $('#statActive').textContent = s.active;
    $('#progressText').textContent = `${s.removed} / ${s.total}`;
    $('#progressBar').style.width = `${Math.round(s.progress * 100)}%`;
  }

  renderInfo() {
    const empty = $('#infoEmpty');
    const body = $('#infoBody');
    const badge = $('#selState');

    if (!this.selectedId) {
      empty.hidden = false;
      body.hidden = true;
      badge.textContent = '未选择';
      badge.className = 'state-badge';
      return;
    }

    const part = getPart(this.selectedId);
    if (!part) return;
    const state = this.engine.getState(part.id);

    empty.hidden = true;
    body.hidden = false;
    badge.textContent = STATE_LABEL[state];
    badge.className = `state-badge badge-${state}`;

    $('#selName').textContent = part.name;
    $('#selType').textContent = `${part.typeLabel} · ${part.id}`;
    $('#selDesc').textContent = part.desc;

    $('#selParents').innerHTML = this.renderChips(this.engine.getParents(part.id));
    $('#selChildren').innerHTML = this.renderChips(this.engine.getChildren(part.id));

    const reason = $('#selReason');
    if (state === 'orphaned') {
      const by = this.engine.orphanedBy.get(part.id);
      reason.hidden = false;
      reason.textContent = by
        ? `支撑它的「${getPart(by)?.name ?? by}」已经被拆除，整条分支失去支撑。`
        : '它依赖的上游构件已经被拆除，整条分支失去支撑。';
    } else if (state === 'removed') {
      reason.hidden = false;
      reason.textContent = '这个构件已经拆除。点“撤销”可以恢复它和它上面的分支。';
    } else {
      const activeKids = this.engine.activeChildren(part.id);
      reason.hidden = activeKids.length === 0;
      if (activeKids.length > 0) {
        reason.textContent = `注意：它还有 ${activeKids.length} 个下游构件。直接拆它，这些构件会失稳。`;
      }
    }

    const btn = $('#btnRemoveSel');
    btn.disabled = state !== 'active';
    btn.textContent =
      state === 'active' ? '拆除该构件' : state === 'orphaned' ? '已失稳，不可拆' : '已拆除';

    $('#btnFocusSel').disabled = state === 'removed';
  }

  renderChips(ids) {
    if (!ids.length) {
      return '<span style="color:#6f8498;font-size:10.5px">无</span>';
    }
    return ids
      .map((id) => {
        const p = getPart(id);
        const s = this.engine.getState(id);
        return `<button class="chip" data-id="${id}" title="${escapeHtml(p.name)} · ${STATE_LABEL[s]}">
          <i class="dot ${s}"></i>${escapeHtml(p.name)}
        </button>`;
      })
      .join('');
  }

  renderLog() {
    const el = $('#logList');
    if (!this.history.length) {
      el.innerHTML = '<p class="log-empty">还没有拆除任何构件。</p>';
      return;
    }
    el.innerHTML = this.history
      .map((h, i) => {
        const p = getPart(h.id);
        return `<button class="log-item" data-id="${h.id}">
          <span class="log-step">${String(i + 1).padStart(2, '0')}</span>
          <span class="log-name">${escapeHtml(p?.name ?? h.id)}</span>
          ${h.orphaned ? `<span class="log-orphan">−${h.orphaned}</span>` : ''}
        </button>`;
      })
      .join('');
    el.scrollTop = el.scrollHeight;
  }

  renderButtons() {
    const s = this.engine.stats();
    $('#btnUndo').disabled = this.history.length === 0 || this.autoRunning;
    $('#btnAuto').disabled = this.autoRunning || s.active === 0;
    $('#btnError').disabled = this.autoRunning;
    $('#btnReset').disabled = false; // 自动拆解中允许重置，reset 会 cancelAuto
    $('#btnDeps').classList.toggle('is-on', this.showDeps);
  }

  /* ------------------------------------------------------------------ */
  /* Status / toast / help                                              */
  /* ------------------------------------------------------------------ */

  showStatus(text, type = 'info', duration = 2600) {
    const el = $('#statusBanner');
    el.textContent = text;
    el.className = `status-banner show ${type}`;
    if (this.statusTimer) clearTimeout(this.statusTimer);
    if (duration > 0) {
      this.statusTimer = setTimeout(() => this.hideStatus(), duration);
    }
  }

  hideStatus() {
    if (this.statusTimer) clearTimeout(this.statusTimer);
    this.statusTimer = null;
    $('#statusBanner').classList.remove('show');
  }

  toast(html, type = 'info', duration = 4200) {
    const el = $('#toast');
    el.innerHTML = html;
    el.className = `toast show ${type}`;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), duration);
  }

  welcome() {
    setTimeout(() => {
      this.toast(
        `单击构件即可拆除。先试试直接拆一根<b>下弦</b>，看哪一片会变暗；再点“撤销”回到原位。`,
        'info',
        7200,
      );
    }, 500);
  }

  openHelp() {
    $('#toast').classList.remove('show');
    $('#helpModal').hidden = false;
  }

  closeHelp() {
    $('#helpModal').hidden = true;
  }

  /* ------------------------------------------------------------------ */
  /* View controls                                                      */
  /* ------------------------------------------------------------------ */

  toggleQuality() {
    this.highQuality = !this.highQuality;
    this.scene.setPostEnabled(this.highQuality);
    this.highQuality = this.scene.usePost;
    this.updateQualityButton();
    this.toast(
      this.highQuality
        ? '写实模式：HDRI 反射 + SSAO 接触阴影，画质优先。'
        : '流畅模式：关闭 SSAO，保证 65 个构件的拆解帧率。',
      'info',
      2600,
    );
  }

  updateQualityButton() {
    const btn = $('#btnQuality');
    if (!btn) return;
    btn.textContent = this.highQuality ? '写实' : '流畅';
    btn.classList.toggle('is-on', this.highQuality);
  }

  toggleDeps() {
    this.showDeps = !this.showDeps;
    this.scene.setDependencyLines(this.showDeps);
    $('#btnDeps').classList.toggle('is-on', this.showDeps);
    this.toast(
      this.showDeps ? '已显示 3D 依赖连线：蓝线为正常，红线为被切断的依赖。' : '已隐藏 3D 依赖连线。',
      'info',
      2400,
    );
  }

  toggleGraph() {
    const collapsed = document.body.classList.toggle('graph-collapsed');
    $('#btnGraph').textContent = collapsed ? '展开' : '收起';
    setTimeout(() => this.scene.resize(), 320);
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  /* ------------------------------------------------------------------ */
  /* URL demo hooks（用于截图/录屏）                                    */
  /* ------------------------------------------------------------------ */

  handleQuery() {
    const demo = new URLSearchParams(location.search).get('demo');
    if (!demo) return;
    if (demo === 'error') {
      setTimeout(() => this.runErrorDemo(), 1100);
    } else if (demo === 'auto') {
      setTimeout(() => this.autoDisassemble(), 1100);
    } else if (demo === 'help') {
      setTimeout(() => this.openHelp(), 500);
    } else if (demo === 'select') {
      setTimeout(() => this.select('BC-F-1'), 900);
    } else if (demo === 'deps') {
      setTimeout(() => this.toggleDeps(), 900);
    }
  }
}

const validation = validateModel();
if (!validation.ok) {
  console.error('模型校验失败', validation.errors);
}

const app = new App();
window.__app = app;
window.__modelValidation = validation;

