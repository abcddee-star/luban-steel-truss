/**
 * 拆解依赖图（SVG）
 *
 * 采用“施工阶段列”布局，而不是通用 DAG 布局：
 *   支座 → 下弦 → 下弦节点板 → 竖腹杆 / 斜腹杆 → 上弦节点板 → 上弦 → 屋面横梁 → 屋面板
 * 这样答辩时一眼能看出“从屋面往支座拆”的逆序关系。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export class DependencyGraph {
  constructor(svg, columns, edges, callbacks = {}) {
    this.svg = svg;
    this.columns = columns;
    this.edges = edges;
    this.callbacks = callbacks;
    this.width = 1500;
    this.height = 330;
    this.margin = { left: 34, right: 34, top: 48, bottom: 26 };
    this.nodes = new Map();
    this.edgeEls = [];
    this.nodeEls = new Map();
    this.build();
  }

  build() {
    const { width, height, margin } = this;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.svg.innerHTML = '';

    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.innerHTML = `
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5"
        markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#37506a"></path>
      </marker>
      <marker id="arrowHot" viewBox="0 0 10 10" refX="8" refY="5"
        markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#f0a33c"></path>
      </marker>
    `;
    this.svg.appendChild(defs);

    // 背景分隔线 + 列标题
    const usableW = width - margin.left - margin.right;
    const gap = this.columns.length > 1 ? usableW / (this.columns.length - 1) : 0;
    const usableH = height - margin.top - margin.bottom;

    this.columns.forEach((col, ci) => {
      const x = margin.left + ci * gap;
      if (ci > 0) {
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', x - gap / 2);
        line.setAttribute('y1', margin.top - 10);
        line.setAttribute('x2', x - gap / 2);
        line.setAttribute('y2', height - margin.bottom + 4);
        line.setAttribute('class', 'graph-separator');
        this.svg.appendChild(line);
      }

      const title = document.createElementNS(SVG_NS, 'text');
      title.setAttribute('x', x);
      title.setAttribute('y', 22);
      title.setAttribute('class', 'graph-col-title');
      title.textContent = `${String(ci + 1).padStart(2, '0')} ${col.label}`;
      this.svg.appendChild(title);

      const count = document.createElementNS(SVG_NS, 'text');
      count.setAttribute('x', x);
      count.setAttribute('y', 34);
      count.setAttribute('class', 'graph-col-count');
      count.textContent = `${col.parts.length} 件`;
      this.svg.appendChild(count);

      col.parts.forEach((part, pi) => {
        const n = col.parts.length;
        const y = margin.top + ((pi + 0.5) * usableH) / n;
        this.nodes.set(part.id, { part, x, y, col: col.key });
      });
    });

    // 先画边，再画节点，避免边压住节点
    const edgeLayer = document.createElementNS(SVG_NS, 'g');
    edgeLayer.setAttribute('class', 'graph-edges');
    this.svg.appendChild(edgeLayer);

    for (const e of this.edges) {
      const a = this.nodes.get(e.from);
      const b = this.nodes.get(e.to);
      if (!a || !b) continue;
      const r = 7.2;
      const x1 = a.x + r;
      const y1 = a.y;
      const x2 = b.x - r;
      const y2 = b.y;
      const dx = Math.max(24, Math.abs(x2 - x1) * 0.42);
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute(
        'd',
        `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
      );
      path.setAttribute('class', 'graph-edge');
      path.setAttribute('marker-end', 'url(#arrow)');
      path.dataset.from = e.from;
      path.dataset.to = e.to;
      edgeLayer.appendChild(path);
      this.edgeEls.push(path);
    }

    // 节点
    const nodeLayer = document.createElementNS(SVG_NS, 'g');
    nodeLayer.setAttribute('class', 'graph-nodes');
    this.svg.appendChild(nodeLayer);

    for (const { part, x, y } of this.nodes.values()) {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'graph-node');
      g.dataset.id = part.id;
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', `${part.name}（${part.typeLabel}）`);

      const hit = document.createElementNS(SVG_NS, 'circle');
      hit.setAttribute('cx', x);
      hit.setAttribute('cy', y);
      hit.setAttribute('r', 12);
      hit.setAttribute('class', 'graph-node-hit');
      g.appendChild(hit);

      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', x);
      circle.setAttribute('cy', y);
      circle.setAttribute('r', 7.0);
      circle.setAttribute('class', 'graph-node-dot');
      circle.style.fill = `#${part.color.toString(16).padStart(6, '0')}`;
      g.appendChild(circle);

      const cross = document.createElementNS(SVG_NS, 'path');
      cross.setAttribute(
        'd',
        `M ${x - 3} ${y - 3} L ${x + 3} ${y + 3} M ${x + 3} ${y - 3} L ${x - 3} ${y + 3}`,
      );
      cross.setAttribute('class', 'graph-node-x');
      g.appendChild(cross);

      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', x);
      label.setAttribute('y', y + 17);
      label.setAttribute('class', 'graph-node-label');
      label.textContent = part.id;
      g.appendChild(label);

      g.addEventListener('mouseenter', (ev) => {
        this.callbacks.onHover?.(part.id, ev);
      });
      g.addEventListener('mouseleave', () => {
        this.callbacks.onHover?.(null);
      });
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.callbacks.onSelect?.(part.id);
      });
      g.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        this.callbacks.onRemove?.(part.id);
      });
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          this.callbacks.onSelect?.(part.id);
        }
      });

      nodeLayer.appendChild(g);
      this.nodeEls.set(part.id, g);
    }
  }

  update(engine, selectedId = null, hoveredId = null) {
    for (const [id, g] of this.nodeEls) {
      const state = engine.getState(id);
      g.classList.toggle('is-active', state === 'active');
      g.classList.toggle('is-orphaned', state === 'orphaned');
      g.classList.toggle('is-removed', state === 'removed');
      g.classList.toggle('is-selected', id === selectedId);
      g.classList.toggle('is-hovered', id === hoveredId);

      const part = this.nodes.get(id)?.part;
      const label = g.querySelector('.graph-node-label');
      if (label && part) {
        const suffix =
          state === 'orphaned' ? ' · 失稳' : state === 'removed' ? ' · 已拆' : '';
        g.setAttribute('aria-label', `${part.name}（${part.typeLabel}）${suffix}`);
        g.querySelector('title')?.remove();
        const title = document.createElementNS(SVG_NS, 'title');
        title.textContent = `${part.name} · ${part.typeLabel}${suffix}`;
        g.appendChild(title);
      }
    }

    const hot = new Set([selectedId, hoveredId].filter(Boolean));
    for (const path of this.edgeEls) {
      const from = path.dataset.from;
      const to = path.dataset.to;
      const fromState = engine.getState(from);
      const toState = engine.getState(to);

      path.classList.toggle('is-cut', fromState === 'removed');
      path.classList.toggle(
        'is-orphan',
        fromState === 'orphaned' || toState === 'orphaned',
      );
      path.classList.toggle('is-highlight', hot.has(from) || hot.has(to));
      path.setAttribute(
        'marker-end',
        hot.has(from) || hot.has(to) ? 'url(#arrowHot)' : 'url(#arrow)',
      );
    }
  }
}

