import { useEffect, useMemo, useRef, useState } from "react";
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import Sigma from "sigma";
import { navigate } from "astro:transitions/client";
import data from "../data/graph.json";
import previewsRaw from "../data/previews.json";
import { domainColor } from "../lib/domains";
import { noteHref } from "../lib/noteHref";

const previews = previewsRaw as Record<string, { title?: string; domain?: string; created?: string; excerpt?: string }>;

// hex/rgb 颜色插值（hover 明度渐变用，避免瞬变闪眼）
const toRgb = (c: string): [number, number, number] => {
  const s = c.startsWith("rgb") ? (c.match(/\d+/g) ?? ["0", "0", "0"]).map(Number) : [0, 2, 4].map((i) => parseInt(c.replace("#", "").slice(i, i + 2), 16));
  return [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
};
const mix = (a: string, b: string, t: number) => {
  const A = toRgb(a), B = toRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`;
};
const rgba = (c: string, a: number) => `rgba(${toRgb(c).join(",")},${a})`;

// ── 布局缓存（星链 2.0 §8.5-1）：FA2 坐标落 localStorage，键含节点/边数；
// 30 天过期；命中后新节点随机落位 + 60 tick 热身收敛，全库坐标跨会话稳定
//（「同一篇二次进图，坐标一致」的验收由此成立——视图只调光与对焦，不再重布）。──
const LAYOUT_KEY = "kb-graph-layout-v2";
const layoutKey = "g2";
type Coords = Record<string, [number, number]>;
function loadLayout(): { coords: Coords; fresh: boolean } {
  try {
    const raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "null") as
      | { n: number; ts: number; coords: Coords }
      | null;
    // 过期（§8.5-1）：规模漂移 >5% 或 30 天 → 全量重算；小增量 → 部分命中，新节点热身收敛
    if (
      raw?.coords &&
      Date.now() - raw.ts < 30 * 24 * 3600e3 &&
      Math.abs(raw.n - data.nodes.length) / Math.max(1, raw.n) <= 0.05
    )
      return { coords: raw.coords, fresh: false };
  } catch { /* 存储不可用：当场重算 */ }
  return { coords: {}, fresh: true };
}
function saveLayout(coords: Coords) {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ n: data.nodes.length, ts: Date.now(), coords })); } catch { /* 私隐模式：本会话内仍一致 */ }
}

// ── 走过的节点（§8.2 visited）：从星图打开过的笔记换亮色。只记事实，不做统计话术。──
const VISITED_KEY = "kb-graph-visited";
function loadVisited(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(VISITED_KEY) ?? "[]") as string[]); } catch { return new Set(); }
}
function markVisited(id: string) {
  try {
    const a = [...loadVisited()];
    if (!a.includes(id)) localStorage.setItem(VISITED_KEY, JSON.stringify([...a, id].slice(-100)));
  } catch { /* 忽略 */ }
}

type NodeDatum = (typeof data.nodes)[number];

// 知识星图 2.0（期 8）：单一全局缓存布局，视图=调光+相机——局部优先（默认=最近沉淀 12 篇
// 的 1 跳邻域，其余淡到 15% 保留空间感）、hover 邻域点亮、点击选中浮摘要面板、双击/Enter
// 打开、Tab 环形遍历、方向键平移；领域枢纽图与全库图谱降为二级按钮。sigma 不换（§8.5-8）。
export default function GraphView({ height = "calc(100vh - 60px)" }: { height?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const kbRef = useRef<HTMLDivElement>(null); // 键盘层容器（Tab/Enter/方向键）
  const rendererRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const membersRef = useRef<Set<string> | null>(null); // 当前视图的点亮集合（键盘遍历/重置对焦用）
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null); // 点击选中的节点（面板）
  const selectedRef = useRef<string | null>(null);
  useEffect(() => { selectedRef.current = selected; rendererRef.current?.refresh(); }, [selected]);

  // ── 视图模式：URL 参数决定初始态；无参数=最近邻域（不再是静态领域环）──
  type ViewMode = "recent" | "hubs" | "full" | "domain" | "focus";
  const search = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const domainParam = search.get("domain") ?? "";
  const focusParam = search.get("focus") ?? "";
  const [view, setView] = useState<ViewMode>(() =>
    search.get("focus") ? "focus" : search.get("domain") ? "domain" : "recent",
  );

  // 最近沉淀（§8.2「用最近沉淀数据算」；窄屏 6 篇防密）
  const recentIds = useMemo(() => {
    const k = typeof window !== "undefined" && window.innerWidth < 720 ? 6 : 12;
    return [...data.nodes]
      .filter((n) => n.created)
      .sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""))
      .slice(0, k)
      .map((n) => n.id);
  }, []);

  // 领域枢纽图数据（二级视图，一屏可读）
  const hubs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of data.nodes) counts.set(n.domain, (counts.get(n.domain) ?? 0) + 1);
    return [...counts.entries()]
      .map(([domain, count]) => ({ domain, count, color: domainColor(domain) }))
      .sort((a, b) => b.count - a.count);
  }, []);
  const hubLinks = useMemo(() => {
    const dOf = new Map(data.nodes.map((n) => [n.id, n.domain] as const));
    const m = new Map<string, number>();
    for (const e of data.edges) {
      const a = dOf.get(e.source);
      const b = dOf.get(e.target);
      if (!a || !b || a === b) continue;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].map(([k, n]) => ({ a: k.split("|")[0], b: k.split("|")[1], n }));
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return data.nodes.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 8);
  }, [query]);

  // 供面板消费的选中节点数据
  const selectedNode: NodeDatum | null = useMemo(
    () => (selected ? data.nodes.find((n) => n.id === selected) ?? null : null),
    [selected],
  );

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    // 星图舞台恒暗（§8.4）：色值对齐 tokens.css 夜读族（--canvas #12151B 等），不再另起一套黑
    const cssPal = () => {
      const s = getComputedStyle(container);
      return {
        ink2: s.getPropertyValue("--ink-2").trim() || "#AAB3C2",
        line: s.getPropertyValue("--line").trim() || "#2B323D",
        dim: s.getPropertyValue("--graph-dim").trim() || "#12151B",
      };
    };
    let pal = cssPal();
    const visited = loadVisited();

    const graph = new Graph({ multi: false, type: "undirected" });
    const deg: Record<string, number> = {};
    for (const e of data.edges) {
      deg[e.source] = (deg[e.source] ?? 0) + 1;
      deg[e.target] = (deg[e.target] ?? 0) + 1;
    }

    for (const n of data.nodes) {
      const angle = Math.random() * Math.PI * 2; // 仅布局初始散布，非加密用途
      const c = domainColor(n.domain);
      graph.addNode(n.id, {
        label: n.title,
        size: 4 + Math.min((deg[n.id] ?? 0) * 1.2, 10), // 4–14 按度数（§8.4）
        color: visited.has(n.id) ? mix(c, "#E8ECF3", 0.35) : c, // 走过的换亮色
        x: Math.cos(angle),
        y: Math.sin(angle),
        domain: n.domain,
      });
    }
    for (const e of data.edges) if (!graph.hasEdge(e.source, e.target)) graph.addEdge(e.source, e.target, { size: 1 });

    // 布局：缓存命中→旧节点原位冻结；仅当有新节点时热身 60 tick（fixed 属性不挪旧点，
    // 「同一篇二次进图坐标一致」由此成立）。未命中→预跑 300 tick 再首帧
    //（§8.5-3：不做「逐帧生长」的布局表演，一进图就是定型的图）
    const { coords: cached, fresh } = loadLayout();
    if (!fresh) {
      let missing = 0;
      graph.forEachNode((n) => {
        const c = cached[n];
        if (c) {
          graph.setNodeAttribute(n, "x", c[0]);
          graph.setNodeAttribute(n, "y", c[1]);
          graph.setNodeAttribute(n, "fixed", true);
        } else missing++;
      });
      if (missing) forceAtlas2.assign(graph, { iterations: 60, settings: forceAtlas2.inferSettings(graph) });
      graph.forEachNode((n) => graph.removeNodeAttribute(n, "fixed"));
    } else {
      forceAtlas2.assign(graph, { iterations: 300, settings: forceAtlas2.inferSettings(graph) });
    }
    const dump: Coords = {};
    graph.forEachNode((n) => {
      dump[n] = [+(graph.getNodeAttribute(n, "x") as number).toFixed(3), +(graph.getNodeAttribute(n, "y") as number).toFixed(3)];
    });
    saveLayout(dump);

    const renderer = new Sigma(graph, container, {
      allowInvalidContainer: true,
      minCameraRatio: 0.1,
      maxCameraRatio: 10,
      labelFont: '"Noto Sans SC", sans-serif',
      labelWeight: "400",
      labelSize: 12,
      labelColor: { color: pal.ink2 },
      defaultEdgeType: "line",
      labelRenderedSizeThreshold: 11,
      labelDensity: 0.5,
      labelGridCellSize: 22,
    });
    rendererRef.current = renderer;
    graphRef.current = graph;

    // ── 节点拖拽（松手不弹回；位置随布局缓存跨会话保持）──
    let draggedNode: string | null = null;
    let suppressClick = false;
    renderer.on("downNode", ({ node }) => {
      draggedNode = node;
      suppressClick = false;
      graph.setNodeAttribute(node, "highlighted", true);
    });
    renderer.on("mousemovebody" as any, (e: any) => {
      if (!draggedNode) return;
      const pos = renderer.viewportToGraph(e);
      graph.setNodeAttribute(draggedNode, "x", pos.x);
      graph.setNodeAttribute(draggedNode, "y", pos.y);
      suppressClick = true;
      e.preventSigmaDefault();
      e.original?.preventDefault();
    });
    const endDrag = () => {
      if (draggedNode) graph.removeNodeAttribute(draggedNode, "highlighted");
      draggedNode = null;
    };
    renderer.on("mouseup" as any, endDrag);

    // ── 点击=选中（相机飞过去+面板）；同节点 320ms 内二连击=打开（§8.3）──
    let lastClick: { node: string; t: number } | null = null;
    const openNote = (id: string) => {
      markVisited(id);
      navigate(noteHref(id));
    };
    renderer.on("clickNode", ({ node }) => {
      if (suppressClick) { suppressClick = false; return; }
      const now = performance.now();
      if (lastClick && lastClick.node === node && now - lastClick.t < 320) { openNote(node); return; }
      lastClick = { node, t: now };
      selectNode(node);
    });

    const selectNode = (id: string) => {
      const r = rendererRef.current;
      const g = graphRef.current;
      if (!r || !g || !g.hasNode(id)) return;
      if (selectedRef.current && g.hasNode(selectedRef.current)) g.removeNodeAttribute(selectedRef.current, "highlighted");
      g.setNodeAttribute(id, "highlighted", true);
      setSelected(id);
      selectedRef.current = id;
      const gx = g.getNodeAttribute(id, "x") as number;
      const gy = g.getNodeAttribute(id, "y") as number;
      // sigma v3 相机 ratio：值越小越放大；目标=该节点放大到 0.5 档（不动比只收比）
      r.getCamera().animate({ x: gx, y: gy, ratio: Math.min(r.getCamera().getState().ratio, 0.5) }, { duration: 360 });
    };
    const openSelected = () => { if (selectedRef.current) openNote(selectedRef.current); };
    // 暴露给键盘层（React 事件与 sigma 实例不同轴，这里走 ref 桥）
    (container as HTMLDivElement & { __select?: typeof selectNode; __open?: typeof openSelected }).__select = selectNode;
    (container as HTMLDivElement & { __open?: typeof openSelected }).__open = openSelected;

    // ── 调光：视图基础调光（非成员 0.85=15% 可见，§8.2「不要 0：保留空间感」）
    //    与 hover 邻域调光共用一条渐变通道，只重绘不重算（§8.5-5）──
    let hovered: string | null = null;
    let hoveredNeighbors: Set<string> | null = null;
    let animHandle = 0;
    const dim = new Map<string, number>();
    const baseDim = new Map<string, number>(); // 视图级：局部视图的非成员
    const targetDim = (node: string) => {
      const h = hovered && node !== hovered && !hoveredNeighbors?.has(node) ? 1 : 0;
      return Math.max(h, baseDim.get(node) ?? 0);
    };
    const startAnim = (instant = false) => {
      cancelAnimationFrame(animHandle);
      if (instant) {
        for (const n of graph.nodes()) dim.set(n, targetDim(n));
        renderer.refresh();
        return;
      }
      const step = () => {
        let settled = true;
        for (const n of graph.nodes()) {
          const t = targetDim(n);
          const cur = dim.get(n) ?? 0;
          const next = Math.abs(t - cur) < 0.03 ? t : cur + (t - cur) * 0.16;
          if (next !== cur) {
            dim.set(n, next);
            if (Math.abs(t - next) >= 0.03) settled = false;
          }
        }
        renderer.refresh();
        if (!settled) animHandle = requestAnimationFrame(step);
      };
      animHandle = requestAnimationFrame(step);
    };
    const shortLabel = (l: string) => (l.length > 9 ? `${l.slice(0, 9)}…` : l);

    // 边：常态 45% 暗；hover 邻域边提亮（line→ink 混 50% + 85% 透明，§8.4）
    const edgeHi = rgba(mix(pal.line, "#AAB3C2", 0.5), 0.85);
    const ratioRef = { current: renderer.getCamera().getState().ratio };
    renderer.on("cameraUpdated" as any, (e: any) => {
      ratioRef.current = e.state?.ratio ?? ratioRef.current;
      // LOD（§8.5-6）：拉远只留大节点标签（全库视图下小字不再糊成一片）
      const want = ratioRef.current > 2 ? 16 : 11;
      if (renderer.getSetting("labelRenderedSizeThreshold") !== want) renderer.setSetting("labelRenderedSizeThreshold", want);
    });

    renderer.setSetting("nodeReducer", (node, attrs) => {
      const isSel = node === selectedRef.current;
      const isHub = (hovered && node === hovered) || isSel;
      const d = dim.get(node) ?? 0;
      const degN = deg[node] ?? 0;
      // LOD：全库视图拉远时，度数 <3 的节点不出标签（§8.2）
      const lodCut = viewRef.current === "full" && ratioRef.current > 1.3 && degN < 3;
      const out: Record<string, unknown> = { ...attrs };
      if (lodCut || (!isHub && d > 0.01)) out.label = shortLabel(attrs.label as string);
      if (lodCut) out.label = "";
      if (isHub) {
        out.size = (attrs.size as number) * 1.3;
        out.zIndex = 1;
        out.labelWeight = "600";
        out.label = attrs.label as string; // 交互态显示全名
      }
      if (d > 0.01) {
        out.color = mix(attrs.color as string, pal.dim, d);
        out.labelColor = mix(pal.ink2, pal.dim, d);
      }
      return out;
    });
    renderer.setSetting("edgeReducer", (edge, attrs) => {
      // 局部视图里非成员的边同步压淡（两端都淡出的边只剩 16% 透），背景网退后、成员浮起
      const [a, b] = graph.extremities(edge);
      const dimmed = Math.max(baseDim.get(a) ?? 0, baseDim.get(b) ?? 0);
      const base = rgba(pal.line, 0.45 * (1 - Math.min(1, dimmed * 0.75)));
      if (!hovered) return { ...attrs, color: base };
      const touches = a === hovered || b === hovered;
      return { ...attrs, color: touches ? edgeHi : base };
    });
    renderer.on("enterNode", ({ node }) => {
      hovered = node;
      hoveredNeighbors = new Set(graph.neighbors(node));
      startAnim();
    });
    renderer.on("leaveNode", () => {
      hovered = null;
      hoveredNeighbors = null;
      startAnim();
    });

    // 视图级基础调光入口（视图 effect 经容器桥调用——两个 effect 不同闭包）
    (container as HTMLDivElement & { __applyBase?: (b: Record<string, number>) => void }).__applyBase = (b) => {
      graph.forEachNode((n) => baseDim.set(n, b[n] ?? 0));
      startAnim();
    };

    // 首帧即定型（预跑布局），可交互计时暴露给验收脚本
    (window as unknown as Record<string, unknown>).__graphReady = performance.now();
    (window as unknown as Record<string, unknown>).__graphFromCache = !fresh;

    return () => {
      cancelAnimationFrame(animHandle);
      // 拖拽过的位置随布局缓存跨会话保持（松手不弹回、下次进图还在这里）
      const dump: Coords = {};
      graph.forEachNode((n) => {
        dump[n] = [+(graph.getNodeAttribute(n, "x") as number).toFixed(3), +(graph.getNodeAttribute(n, "y") as number).toFixed(3)];
      });
      saveLayout(dump);
      renderer.kill();
      rendererRef.current = null;
      graphRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 视图应用：成员点亮 + 其余 15% 调光 + 相机对焦成员包围盒（不再重布，坐标系恒定）──
  const viewRef = useRef<ViewMode>(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => {
    const graph = graphRef.current;
    const renderer = rendererRef.current;
    if (!graph || !renderer) return;
    let members: Set<string> | null = null;
    if (view === "domain" && domainParam) {
      members = new Set(graph.filterNodes((_, a) => a.domain === domainParam));
    } else if (view === "focus" && focusParam && graph.hasNode(focusParam)) {
      members = new Set([focusParam, ...graph.neighbors(focusParam)]);
    } else if (view === "recent") {
      members = new Set(recentIds.flatMap((id) => (graph.hasNode(id) ? [id, ...graph.neighbors(id)] : [])));
    }
    membersRef.current = members;
    const base: Record<string, number> = {};
    graph.forEachNode((n) => {
      base[n] = members && !members.has(n) ? 0.85 : 0;
    });
    (ref.current as (HTMLDivElement & { __applyBase?: (b: Record<string, number>) => void }) | null)?.__applyBase?.(base);
    setSelected(null);
    selectedRef.current = null;
    graph.forEachNode((n) => graph.removeNodeAttribute(n, "highlighted"));
    if (members) fitMembers(members);
    else if (view === "full") fitMembers(new Set(graph.nodes()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // 相机对焦节点集合：图坐标包围盒 → 中心（图坐标）+ 缩放比（留 28% 呼吸边距）。
  // 相机 state.x/y 是图坐标（sigma v3），不能拿视口像素除宽度当中心（旧式写法的偏心来源）。
  const fitMembers = (members: Set<string>) => {
    const renderer = rendererRef.current;
    const graph = graphRef.current;
    if (!renderer || !graph) return;
    const { width, height } = renderer.getDimensions();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    graph.forEachNode((n, a) => {
      if (!members.has(n)) return;
      const x = a.x as number, y = a.y as number;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    });
    if (!isFinite(minX)) return;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    // 当前视口像素跨度（两角换算），用于按目标占比推 ratio
    const p1 = renderer.graphToViewport({ x: minX, y: minY });
    const p2 = renderer.graphToViewport({ x: maxX, y: maxY });
    const spanPx = Math.max(Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y), 90);
    const cam = renderer.getCamera();
    const ratio = Math.min(60, Math.max(0.15, cam.getState().ratio * (Math.min(width, height) * 0.72) / spanPx));
    cam.animate({ x: cx, y: cy, ratio }, { duration: 360 });
  };

  const goHub = (d: string) =>
    navigate(`${document.documentElement.dataset.base ?? ""}/graph/?domain=${encodeURIComponent(d)}`);

  const zoom = (dir: 1 | -1) => {
    const camera = rendererRef.current?.getCamera();
    if (!camera) return;
    camera.animate({ ratio: camera.getState().ratio * (dir === 1 ? 0.7 : 1 / 0.7) }, { duration: 200 });
  };

  // 键盘层（§8.3）：Tab 环形遍历节点、Enter 打开、方向键平移、Esc 取消选中
  const onKbKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const graph = graphRef.current;
    const container = ref.current;
    if (!graph || !container) return;
    const bridge = container as HTMLDivElement & { __select?: (id: string) => void; __open?: () => void };
    const pool = (membersRef.current ? graph.nodes().filter((n) => membersRef.current!.has(n)) : graph.nodes());
    if (e.key === "Tab") {
      e.preventDefault();
      if (!pool.length) return;
      const i = selectedRef.current ? pool.indexOf(selectedRef.current) : -1;
      const next = e.shiftKey ? pool[(i - 1 + pool.length) % pool.length] : pool[(i + 1) % pool.length];
      bridge.__select?.(next);
    } else if (e.key === "Enter") {
      e.preventDefault();
      bridge.__open?.();
    } else if (e.key === "Escape") {
      if (selectedRef.current && graph.hasNode(selectedRef.current)) graph.removeNodeAttribute(selectedRef.current, "highlighted");
      setSelected(null);
      selectedRef.current = null;
      rendererRef.current?.refresh();
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const cam = rendererRef.current?.getCamera();
      if (!cam) return;
      const step = 60 * cam.getState().ratio;
      const { x, y } = cam.getState();
      const d = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : [0, step];
      cam.animate({ x: x + d[0], y: y + d[1] }, { duration: 200 });
    }
  };

  const modeLabel =
    view === "domain" ? `${domainParam} · 领域子图`
    : view === "focus" ? "1 跳邻域"
    : view === "full" ? "全库图谱"
    : "最近邻域";

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      <div
        ref={kbRef}
        className="graph-kb"
        tabIndex={0}
        role="application"
        aria-label="知识星图画布：Tab 遍历节点，Enter 打开当前选中，方向键平移，双击节点直接打开"
        onKeyDown={onKbKeyDown}
        style={{ position: "absolute", inset: 0, outline: "none" }}
      >
        {/* 领域枢纽图（二级视图）：环形布局 + 跨领域连线，点击枢纽进领域子图 */}
        <div style={{ position: "absolute", inset: 0, display: view === "hubs" ? "grid" : "none", placeItems: "center" }}>
          <svg viewBox="0 0 800 620" style={{ width: "min(100%, 860px)", height: "auto", maxHeight: "100%" }} role="img" aria-label="领域枢纽图：每个圆是一座领域，连线表示领域之间有笔记互链">
            {hubLinks.map((l) => {
              const ia = hubs.findIndex((h) => h.domain === l.a);
              const ib = hubs.findIndex((h) => h.domain === l.b);
              if (ia < 0 || ib < 0) return null;
              const n = hubs.length;
              const pa = { x: 400 + 210 * Math.cos(-Math.PI / 2 + (ia * 2 * Math.PI) / n), y: 310 + 210 * Math.sin(-Math.PI / 2 + (ia * 2 * Math.PI) / n) };
              const pb = { x: 400 + 210 * Math.cos(-Math.PI / 2 + (ib * 2 * Math.PI) / n), y: 310 + 210 * Math.sin(-Math.PI / 2 + (ib * 2 * Math.PI) / n) };
              return <line key={l.a + l.b} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="rgba(231,235,242,.13)" strokeWidth={1 + Math.min(l.n * 0.5, 3)} />;
            })}
            {hubs.map((h, i) => {
              const n = hubs.length;
              const p = { x: 400 + 210 * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n), y: 310 + 210 * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / n) };
              const r = 16 + h.count * 1.1;
              return (
                <g key={h.domain} className="hub-node" style={{ cursor: "pointer" }} onClick={() => goHub(h.domain)}>
                  <circle cx={p.x} cy={p.y} r={r} fill={h.color} fillOpacity={0.88} stroke="rgba(231,235,242,.25)" strokeWidth={1.4} />
                  <text x={p.x} y={p.y + 5} textAnchor="middle" fill="#12151B" style={{ font: "600 13px 'Noto Sans SC',sans-serif", pointerEvents: "none" }}>{h.count}</text>
                  <text x={p.x} y={p.y + r + 18} textAnchor="middle" fill="#AAB3C2" style={{ font: "500 12.5px 'Noto Sans SC',sans-serif", pointerEvents: "none" }}>{h.domain}</text>
                </g>
              );
            })}
          </svg>
          <p style={{ position: "absolute", bottom: 10, left: 0, right: 0, textAlign: "center", margin: 0, font: "500 12px var(--font-body)", color: "#AAB3C2" }}>
            一圈 = 一座领域 · 圆径 = 篇数 · 连线 = 领域间互链 · 点枢纽进入领域子图
          </p>
        </div>
        <div ref={ref} style={{ width: "100%", height: "100%", display: view === "hubs" ? "none" : "block" }} />
      </div>

      {/* 节点面板（§8.3 点击=选中）：摘要 + 三向出口 */}
      {selectedNode && view !== "hubs" && (
        <aside className="gp-panel" aria-label="节点详情">
          <button type="button" className="gp-close" aria-label="关闭面板" onClick={() => {
            const g = graphRef.current;
            if (selectedRef.current && g?.hasNode(selectedRef.current)) g.removeNodeAttribute(selectedRef.current, "highlighted");
            setSelected(null);
            selectedRef.current = null;
          }}>×</button>
          <p className="gp-domain"><i style={{ background: domainColor(selectedNode.domain) }} />{selectedNode.domain}</p>
          <h3>{selectedNode.title}</h3>
          {previews[selectedNode.id]?.excerpt && <p className="gp-ex">{previews[selectedNode.id]?.excerpt}</p>}
          <div className="gp-actions">
            <button type="button" className="gp-go" onClick={() => { markVisited(selectedNode.id); navigate(noteHref(selectedNode.id)); }}>打开笔记 →</button>
            <button type="button" className="gp-sub" onClick={() => navigate(`${document.documentElement.dataset.base ?? ""}/domains/${encodeURIComponent(selectedNode.domain)}/`)}>看这本书</button>
          </div>
        </aside>
      )}

      {/* 模式切换 + 悬浮控制条 */}
      <div className="gc-tabs">
        {view !== "hubs" && <button type="button" onClick={() => setView("hubs")}>← 领域视图</button>}
        {view === "hubs" && <button type="button" onClick={() => setView("recent")}>← 最近邻域</button>}
        {view !== "full" && view !== "hubs" && <button type="button" onClick={() => setView("full")}>全库图谱</button>}
        {view === "hubs" && <button type="button" onClick={() => setView("full")}>全库图谱</button>}
        <span className="gc-mode">{modeLabel}</span>
      </div>
      <div className="graph-ctrl" style={{ top: view === "hubs" ? -44 : 12 }}>
        <div className="gc-search">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索节点…"
            aria-label="搜索图谱节点"
          />
          {matches.length > 0 && (
            <ul className="gc-results">
              {matches.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => {
                    const bridge = ref.current as (HTMLDivElement & { __select?: (id: string) => void }) | null;
                    if (view === "hubs") setView("recent");
                    setTimeout(() => bridge?.__select?.(n.id), view === "hubs" ? 350 : 0);
                    setQuery("");
                  }}>
                    <span className="gc-dot" style={{ background: domainColor(n.domain) }} />
                    {n.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" onClick={() => zoom(1)} aria-label="放大" title="放大">＋</button>
        <button type="button" onClick={() => zoom(-1)} aria-label="缩小" title="缩小">－</button>
        <button type="button" onClick={() => {
          setSelected(null);
          selectedRef.current = null;
          const g = graphRef.current;
          if (g) g.forEachNode((n) => g.removeNodeAttribute(n, "highlighted"));
          const members = membersRef.current;
          if (members && graphRef.current) fitMembers(members.size ? members : new Set(graphRef.current.nodes()));
          else rendererRef.current?.getCamera().animate({ x: 0, y: 0, ratio: 1, angle: 0 }, { duration: 360 });
        }} aria-label="重置视图" title="重置视图">⌂</button>
      </div>
    </div>
  );
}
