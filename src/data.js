/**
 * 钢桁架 · 拆解依赖数据
 *
 * 坐标：1 单位 = 8 mm（1:20 模型尺度）
 * x：跨度方向 0..32；y：桁高 0..8；z：桁架宽度 ±4
 *
 * 依赖语义（重要）：
 *   边 A -> B 表示“B 依赖 A”：A 是 B 的支撑 / 安装基面。
 *   拆除 A 之后，B 以及 B 的下游构件全部失去支撑（orphaned），
 *   在三维和依赖图中变暗，并且不可再点击拆除。
 */

export const COMPONENT = {
  title: '钢桁架 · 拆解依赖图',
  subtitle: '1:20 装配式钢桁架 · 装配逆序拆解与失稳传播',
  scale: '1:20',
  prototype: '原型 5.12 m × 1.28 m × 1.28 m',
  panels: '4 节间 · 双榀空间桁架',
  summary:
    '以 1:20 缩尺的平行弦空间钢桁架梁为对象：下弦、节点板、腹杆、上弦、屋面横梁与屋面板逐级传力。' +
    '拆解必须按装配逆序进行；一旦先拆承重构件，依赖它的整条分支就会失去支撑并变暗。',
  rule:
    '箭头 A → B 表示 B 依赖 A。拆除 A 后，B 及其下游全部失去支撑，变暗且不可再拆。正确顺序是“从屋面往支座拆”。',
};

export const TYPE_LABELS = {
  bearing: '支座节点',
  bottomChord: '下弦杆',
  bottomGusset: '下弦节点板',
  vertical: '竖腹杆',
  diagonal: '斜腹杆',
  topGusset: '上弦节点板',
  topChord: '上弦杆',
  cross: '屋面横梁',
  deck: '屋面板',
};

export const TYPE_COLORS = {
  bearing: 0x5c7085,
  bottomChord: 0x3d7fc1,
  bottomGusset: 0xd8892c,
  vertical: 0x93a6b6,
  diagonal: 0xaab9c7,
  topGusset: 0xefa63a,
  topChord: 0x5b9bd5,
  cross: 0x3fa39a,
  deck: 0xc4d1db,
};

export const TYPE_DESC = {
  bearing:
    '支座节点：把整榀桁架的荷载传给基础，是拆解依赖链的根节点。先拆支座，整条传力路径都会失效。',
  bottomChord:
    '下弦杆：主要受拉，是下弦节点板的安装基面。它是整条依赖链的主干，一旦拆除，其上方节点板、腹杆、上弦与屋盖会整片失去支撑。',
  bottomGusset:
    '下弦节点板：多根腹杆与下弦杆在此交汇，按 4-M12 螺栓连接。它是拆解依赖的枢纽，必须先拆腹杆才能拆它。',
  vertical:
    '竖腹杆：传递剪力并支撑上弦节点板。拆除后，它上面的上弦节点板与屋盖分支会失去支撑。',
  diagonal:
    '斜腹杆：桁架的主要抗剪构件，两端分别连接下弦与上弦节点板。属于“先拆”的次构件。',
  topGusset:
    '上弦节点板：连接腹杆、上弦杆与屋面横梁，是屋盖分支的支座。上弦杆和横梁都依赖它。',
  topChord:
    '上弦杆：主要受压，安装在上弦节点板上。它是最外层杆件之一，可以优先拆除。',
  cross:
    '屋面横梁：连接前后两榀桁架，把屋面板荷载传给上弦节点板。拆它之前要先拆屋面板。',
  deck:
    '屋面板：最外层的维护构件，拆解顺序的第一层。拆它不会影响任何其他构件。',
};

const COLORS = TYPE_COLORS;
const PART_LIST = [];
const push = (p) => PART_LIST.push(p);

function beam(id, name, category, a, b, thickness, parents) {
  push({
    id,
    name,
    category,
    typeLabel: TYPE_LABELS[category],
    desc: TYPE_DESC[category],
    kind: 'beam',
    a,
    b,
    thickness,
    parents,
    color: COLORS[category],
  });
}

function gusset(id, name, category, pos, size, parents, side) {
  push({
    id,
    name,
    category,
    typeLabel: TYPE_LABELS[category],
    desc: TYPE_DESC[category],
    kind: 'gusset',
    pos,
    size,
    side,
    parents,
    color: COLORS[category],
  });
}

function box(id, name, category, kind, pos, size, parents) {
  push({
    id,
    name,
    category,
    typeLabel: TYPE_LABELS[category],
    desc: TYPE_DESC[category],
    kind,
    pos,
    size,
    parents,
    color: COLORS[category],
  });
}

/* ------------------------------------------------------------------ */
/* 1. 两榀平面桁架                                                     */
/* ------------------------------------------------------------------ */

const PLANES = [
  { code: 'F', z: 4, label: '前榀' },
  { code: 'B', z: -4, label: '后榀' },
];

for (const { code, z, label } of PLANES) {
  // 下弦：4 段，端部由支座支撑，其余逐段串联
  for (let i = 0; i < 4; i += 1) {
    let parents;
    if (i === 0) parents = ['BRG-L'];
    else if (i === 3) parents = [`BC-${code}-${i - 1}`, 'BRG-R'];
    else parents = [`BC-${code}-${i - 1}`];
    beam(
      `BC-${code}-${i}`,
      `下弦杆 ${label}-${i + 1}`,
      'bottomChord',
      [8 * i, 0, z],
      [8 * (i + 1), 0, z],
      1.35,
      parents,
    );
  }

  // 下弦节点板：中间节点同时依赖左右两段下弦
  for (let i = 0; i < 5; i += 1) {
    let parents;
    if (i === 0) parents = [`BC-${code}-0`];
    else if (i === 4) parents = [`BC-${code}-3`];
    else parents = [`BC-${code}-${i - 1}`, `BC-${code}-${i}`];
    gusset(
      `BG-${code}-${i}`,
      `下弦节点板 ${label}-${i + 1}`,
      'bottomGusset',
      [8 * i, 0, z],
      [3.4, 3.4, 0.52],
      parents,
      z > 0 ? 1 : -1,
    );
  }

  // 竖腹杆：5 根（含两端端竖杆）
  for (let i = 0; i < 5; i += 1) {
    beam(
      `V-${code}-${i}`,
      `竖腹杆 ${label}-${i + 1}`,
      'vertical',
      [8 * i, 0, z],
      [8 * i, 8, z],
      1.05,
      [`BG-${code}-${i}`],
    );
  }

  // 斜腹杆：Warren 布置，4 根
  const diagonals = [
    { a: [0, 0], b: [8, 8], bg: 0 },
    { a: [8, 8], b: [16, 0], bg: 2 },
    { a: [16, 0], b: [24, 8], bg: 2 },
    { a: [24, 8], b: [32, 0], bg: 4 },
  ];
  diagonals.forEach((d, i) => {
    beam(
      `D-${code}-${i}`,
      `斜腹杆 ${label}-${i + 1}`,
      'diagonal',
      [d.a[0], d.a[1], z],
      [d.b[0], d.b[1], z],
      1.0,
      [`BG-${code}-${d.bg}`],
    );
  });

  // 上弦节点板：由腹杆支撑
  const topGussetParents = [
    [`V-${code}-0`],
    [`V-${code}-1`, `D-${code}-0`],
    [`V-${code}-2`, `D-${code}-1`],
    [`V-${code}-3`, `D-${code}-2`],
    [`V-${code}-4`, `D-${code}-3`],
  ];
  for (let i = 0; i < 5; i += 1) {
    gusset(
      `TG-${code}-${i}`,
      `上弦节点板 ${label}-${i + 1}`,
      'topGusset',
      [8 * i, 8, z],
      [3.4, 3.4, 0.52],
      topGussetParents[i],
      z > 0 ? 1 : -1,
    );
  }

  // 上弦：4 段，两端节点板共同支撑
  for (let i = 0; i < 4; i += 1) {
    beam(
      `TC-${code}-${i}`,
      `上弦杆 ${label}-${i + 1}`,
      'topChord',
      [8 * i, 8, z],
      [8 * (i + 1), 8, z],
      1.35,
      [`TG-${code}-${i}`, `TG-${code}-${i + 1}`],
    );
  }
}

/* ------------------------------------------------------------------ */
/* 2. 屋面横梁 / 屋面板                                                */
/* ------------------------------------------------------------------ */

for (let i = 0; i < 5; i += 1) {
  box(
    `XB-${i}`,
    `屋面横梁 ${i + 1}`,
    'cross',
    'cross',
    [8 * i, 8.7, 0],
    [1.15, 1.15, 9.7],
    [`TG-F-${i}`, `TG-B-${i}`],
  );
}

for (let i = 0; i < 4; i += 1) {
  box(
    `DP-${i}`,
    `屋面板 ${i + 1}`,
    'deck',
    'deck',
    [8 * i + 4, 9.5, 0],
    [7.8, 0.5, 7.4],
    [`XB-${i}`, `XB-${i + 1}`],
  );
}

/* ------------------------------------------------------------------ */
/* 3. 支座                                                             */
/* ------------------------------------------------------------------ */

box('BRG-L', '支座节点 左', 'bearing', 'bearing', [0, -1.2, 0], [5.2, 2.4, 10.6], []);
box('BRG-R', '支座节点 右', 'bearing', 'bearing', [32, -1.2, 0], [5.2, 2.4, 10.6], []);

/* ------------------------------------------------------------------ */
/* 4. 导出                                                             */
/* ------------------------------------------------------------------ */

export const PARTS = PART_LIST;

export const PART_MAP = new Map(PARTS.map((p) => [p.id, p]));

export const EDGES = PARTS.flatMap((p) => p.parents.map((from) => ({ from, to: p.id })));

export const COLUMNS = [
  { key: 'bearing', label: '支座', categories: ['bearing'] },
  { key: 'bottomChord', label: '下弦', categories: ['bottomChord'] },
  { key: 'bottomGusset', label: '下弦节点板', categories: ['bottomGusset'] },
  { key: 'vertical', label: '竖腹杆', categories: ['vertical'] },
  { key: 'diagonal', label: '斜腹杆', categories: ['diagonal'] },
  { key: 'topGusset', label: '上弦节点板', categories: ['topGusset'] },
  { key: 'topChord', label: '上弦', categories: ['topChord'] },
  { key: 'cross', label: '屋面横梁', categories: ['cross'] },
  { key: 'deck', label: '屋面板', categories: ['deck'] },
];

const CATEGORY_ORDER = new Map(
  COLUMNS.flatMap((c, ci) => c.categories.map((cat) => [cat, ci])),
);

export function sortForColumn(parts) {
  return [...parts].sort((a, b) => {
    const ca = CATEGORY_ORDER.get(a.category) ?? 99;
    const cb = CATEGORY_ORDER.get(b.category) ?? 99;
    if (ca !== cb) return ca - cb;
    const pa = a.id.includes('-F-') ? 0 : a.id.includes('-B-') ? 1 : 0;
    const pb = b.id.includes('-F-') ? 0 : b.id.includes('-B-') ? 1 : 0;
    if (pa !== pb) return pa - pb;
    return a.id.localeCompare(b.id, 'en', { numeric: true });
  });
}

export const PARTS_BY_CATEGORY = COLUMNS.map((col) => ({
  ...col,
  parts: sortForColumn(PARTS.filter((p) => col.categories.includes(p.category))),
}));

export const TOTAL_PARTS = PARTS.length;

export function getPart(id) {
  return PART_MAP.get(id);
}

export function getChildren(id) {
  return EDGES.filter((e) => e.from === id).map((e) => e.to);
}

export function getParents(id) {
  return EDGES.filter((e) => e.to === id).map((e) => e.from);
}

export function validateModel() {
  const errors = [];
  const ids = new Set();
  for (const p of PARTS) {
    if (ids.has(p.id)) errors.push(`重复 id: ${p.id}`);
    ids.add(p.id);
  }
  for (const p of PARTS) {
    for (const parent of p.parents) {
      if (!ids.has(parent)) errors.push(`未知父节点 ${parent} -> ${p.id}`);
      if (parent === p.id) errors.push(`自依赖: ${p.id}`);
    }
  }

  // Kahn 拓扑排序，检查环
  const indeg = new Map(PARTS.map((p) => [p.id, p.parents.length]));
  const queue = PARTS.filter((p) => p.parents.length === 0).map((p) => p.id);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const child of getChildren(id)) {
      indeg.set(child, indeg.get(child) - 1);
      if (indeg.get(child) === 0) queue.push(child);
    }
  }
  if (order.length !== PARTS.length) errors.push('依赖图存在环');

  const roots = PARTS.filter((p) => p.parents.length === 0).map((p) => p.id);
  if (roots.length !== 2) errors.push(`根节点应为 2 个支座，实际 ${roots.length}`);

  return { ok: errors.length === 0, errors, roots, topo: order };
}
