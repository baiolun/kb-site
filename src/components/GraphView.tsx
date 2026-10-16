import { useEffect, useMemo, useRef, useState } from "react";
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import Sigma from "sigma";
import { navigate } from "astro:transitions/client";
import data from "../data/graph.json";
import { domainColor } from "../lib/domains";
import { noteHref } from "../lib/noteHref";

// hex/rgb 颜色插值（hover 明度渐变用，避免瞬变闪眼）
const toRgb = (c: string): [number, number, number] => {
  const s = c.startsWith("rgb") ? (c.match(/\d+/g) ?? ["0", "0", "0"]).map(Number) : [0, 2, 4].map((i) => parseInt(c.replace("#", "").slice(i, i + 2), 16));
  return [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
};
const mix = (a: string, b: string, t: number) => {
  const A = toRgb(a), B = toRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`;
};

// 知识星图：sigma.js + 领域着色 + hover 明度渐变压暗 + 渐进力导向入场 + 节点拖拽 + 点击下钻 + 搜索聚焦。
// 期 8 收敛（Quartz 惯例）：默认=领域枢纽图（SVG，一屏可读），领域子图 ?domain=X、当前篇 1 跳邻域
// ?focus=<noteId> 为 sigma 过滤视图，全库图谱折叠为二级按钮。
// height 可注入（星图改进实验页嵌入小窗用），默认占满视口
export default function GraphView({ height = "calc(100vh - 60px)" }: { height?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const stopLayoutRef = useRef<(() => void) | null>(null); // 期 8：子图重布前叫停渐进布局，防两个 FA2 驱动打架
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState<string | null>(null); // 搜索命中并聚焦的节点
  const focusedRef = useRef<string | null>(null);
  useEffect(() => { focusedRef.current = focused; rendererRef.current?.refresh(); }, [focused]);
  // ── 期 8 视图模式：URL 参数决定初始态（静态页无服务端参数，客户端读一次即可）──
  type ViewMode = "hubs" | "full" | "domain" | "focus";
  const search = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const domainParam = search.get("domain") ?? "";
  const focusParam = search.get("focus") ?? "";
  const [view, setView] = useState<ViewMode>(() => (search.get("focus") ? "focus" : search.get("domain") ? "domain" : "hubs"));

  // 领域枢纽图数据（构建数据现算：15 领域一屏；跨领域边=领域间连线）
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
    return [...m.entries()].map(([k, n]) => {
      const [a, b] = k.split("|");
      return { a, b, n };
    });
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return data.nodes.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 8);
  }, [query]);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    // 星图配色走所在舞台的局部暗色 token（graph.astro 的 .map-stage 注入）：
    // --ink-2 标签 / --line 边 / --graph-dim hover 压暗目标。fallback 仅作 token 缺失兜底。
    const cssPal = () => {
      const s = getComputedStyle(container);
      return {
        ink2: s.getPropertyValue("--ink-2").trim() || "#9a968e",
        line: s.getPropertyValue("--line").trim() || "#2d3138",
        dim: s.getPropertyValue("--graph-dim").trim() || "#14161b",
      };
    };
    let pal = cssPal();
    const graph = new Graph({ multi: false, type: "undirected" });
    const deg: Record<string, number> = {};
    for (const e of data.edges) {
      deg[e.source] = (deg[e.source] ?? 0) + 1;
      deg[e.target] = (deg[e.target] ?? 0) + 1;
    }

    for (const n of data.nodes) {
      const angle = Math.random() * Math.PI * 2; // 仅布局初始散布，非加密用途
      graph.addNode(n.id, {
        label: n.title,
        size: 4 + Math.min((deg[n.id] ?? 0) * 1.2, 10),
        color: domainColor(n.domain),
        x: Math.cos(angle),
        y: Math.sin(angle),
        domain: n.domain,
      });
    }
    for (const e of data.edges) if (!graph.hasEdge(e.source, e.target)) graph.addEdge(e.source, e.target, { size: 1, color: pal.line });

    const renderer = new Sigma(graph, container, {
      allowInvalidContainer: true,
      minCameraRatio: 0.1,
      maxCameraRatio: 10,
      labelFont: '"Noto Sans SC", sans-serif', // sigma 内部拼 ${size}px ${font}，weight 单独走 labelWeight
      labelWeight: '500',
      labelSize: 12,
      labelColor: { color: pal.ink2 },
      defaultEdgeType: "line",
      // 缩小视图时自动隐藏小节点标签；提高网格密度让标签相互避让（Obsidian 图谱惯例）
      labelRenderedSizeThreshold: 11, // 只有渲染尺寸足够的节点显示标签（缩放自适应）
      labelDensity: 0.5,              // 同屏标签更稀疏，网格避让防重叠
      labelGridCellSize: 22,
    });
    rendererRef.current = renderer;
    graphRef.current = graph;

    // ── 渐进力导向：节点从中心逐帧散开成簇（Obsidian 图谱的生成感），而非一次性算好 ──
    const settings = forceAtlas2.inferSettings(graph);
    let frames = 0;
    let layoutDone = false;
    stopLayoutRef.current = () => { layoutDone = true; };
    const tick = () => {
      if (layoutDone) return;
      forceAtlas2.assign(graph, { iterations: 2, settings });
      frames += 2;
      if (frames < 160) requestAnimationFrame(tick);
      else layoutDone = true;
    };
    requestAnimationFrame(tick);

    // ── 节点拖拽（Obsidian 惯例）：拖动节点改变坐标，拖过的节点抑制本次点击导航 ──
    let draggedNode: string | null = null;
    let suppressClick = false;
    renderer.on("downNode", ({ node }) => {
      draggedNode = node;
      suppressClick = false;
      graph.setNodeAttribute(node, "highlighted", true);
    });
    // mousemovebody/mouseup 运行时受支持，但 sigma 3.x 的 TS 事件类型表未收录，事件名处需 as any
    renderer.on("mousemovebody" as any, (e: any) => {
      if (!draggedNode) return;
      const pos = renderer.viewportToGraph(e);
      graph.setNodeAttribute(draggedNode, "x", pos.x);
      graph.setNodeAttribute(draggedNode, "y", pos.y);
      suppressClick = true;
      layoutDone = true; // 拖拽视为手动布局，停止自动收敛
      e.preventSigmaDefault();
      e.original?.preventDefault();
    });
    const endDrag = () => {
      if (draggedNode) graph.removeNodeAttribute(draggedNode, "highlighted");
      draggedNode = null;
    };
    renderer.on("mouseup" as any, endDrag);
    renderer.on("clickNode", ({ node }) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      // 客户端路由下钻（此前 window.location 整页刷新，是星图「卡」的体感来源之一）
      navigate(noteHref(node));
    });

    // ── hover 明度渐变压暗（维护者反馈：不要瞬变）：dim 0→1 逐帧插值，
    //    节点/标签/边都按 dim 与暗色插值，邻接与悬停节点保持原色 ──
    let hovered: string | null = null;
    let hoveredNeighbors: Set<string> | null = null;
    let animHandle = 0;
    const dim = new Map<string, number>();
    const targetDim = (node: string) => (hovered && node !== hovered && !hoveredNeighbors?.has(node) ? 1 : 0);
    const startAnim = () => {
      cancelAnimationFrame(animHandle);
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
    renderer.setSetting("nodeReducer", (node, attrs) => {
      const focusedNode = node === focusedRef.current;
      if ((hovered && node === hovered) || focusedNode)
        return { ...attrs, size: (attrs.size as number) * 1.3, zIndex: 1 }; // 交互态显示全名
      const d = dim.get(node) ?? 0;
      const cut = { label: shortLabel(attrs.label as string) };
      if (d <= 0.01) return focusedRef.current ? attrs : { ...attrs, ...cut };
      return {
        ...attrs,
        ...cut,
        color: mix(attrs.color as string, pal.dim, d),
        labelColor: mix(pal.ink2, pal.dim, d),
      };
    });
    renderer.setSetting("edgeReducer", (edge, attrs) => {
      if (!hovered) return attrs;
      const [a, b] = graph.extremities(edge);
      const d = Math.max(dim.get(a) ?? 0, dim.get(b) ?? 0);
      if (d <= 0.01) return attrs;
      return { ...attrs, color: mix(attrs.color as string, pal.dim, d) };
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

    return () => {
      layoutDone = true;
      cancelAnimationFrame(animHandle);
      renderer.kill();
      rendererRef.current = null;
      graphRef.current = null;
    };
  }, []);

  // ── 期 8 视图过滤：domain=领域子图 / focus=1 跳邻域（hidden 属性）；
  //    过滤后对可见子图重跑一次 FA2（整库布局下小子图必然挤成一团，重布才是根治），
  //    再相机对焦。hubs 模式 sigma 隐藏待命。 ──
  const subActiveRef = useRef(false);
  useEffect(() => {
    const graph = graphRef.current;
    const renderer = rendererRef.current;
    if (!graph || !renderer) return;
    if (view === "hubs") return;
    stopLayoutRef.current?.(); // 子图要重布：渐进布局先停手，别每帧覆写坐标
    let members: Set<string> | null = null;
    if (view === "domain" && domainParam) {
      members = new Set(graph.filterNodes((_, a) => a.domain === domainParam));
    } else if (view === "focus" && focusParam && graph.hasNode(focusParam)) {
      members = new Set([focusParam, ...graph.neighbors(focusParam)]);
    }
    graph.forEachNode((n) => {
      const hidden = members ? !members.has(n) : false;
      if (graph.getNodeAttribute(n, "hidden") !== hidden) graph.setNodeAttribute(n, "hidden", hidden);
    });
    // 需要重布的对象：子图，或从子图切回时的整库（否则混合坐标系）
    const wasSub = subActiveRef.current;
    subActiveRef.current = !!members;
    const relayoutSet = members ?? (wasSub ? new Set(graph.nodes()) : null);
    if (relayoutSet && relayoutSet.size > 1) {
      const sub = graph.copy();
      graph.forEachNode((n) => { if (!relayoutSet.has(n)) sub.dropNode(n); });
      forceAtlas2.assign(sub, { iterations: 200, settings: forceAtlas2.inferSettings(sub) });
      sub.forEachNode((n) => {
        graph.setNodeAttribute(n, "x", sub.getNodeAttribute(n, "x"));
        graph.setNodeAttribute(n, "y", sub.getNodeAttribute(n, "y"));
      });
    }
    renderer.refresh();
    const settle = setTimeout(() => {
      if (view === "focus" && focusParam && members?.has(focusParam)) focusNode(focusParam);
      else fitMembers(members ?? new Set(graph.nodes()));
    }, 500);
    return () => clearTimeout(settle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // 相机对焦可见节点集合：算可见节点视口包围盒 → 中心 + 缩放比（留 28% 呼吸边距）
  const fitMembers = (members: Set<string>) => {
    const renderer = rendererRef.current;
    const graph = graphRef.current;
    if (!renderer || !graph) return;
    const { width, height } = renderer.getDimensions();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    graph.forEachNode((n, a) => {
      if (!members.has(n)) return;
      const vp = renderer.graphToViewport({ x: a.x as number, y: a.y as number });
      minX = Math.min(minX, vp.x); maxX = Math.max(maxX, vp.x);
      minY = Math.min(minY, vp.y); maxY = Math.max(maxY, vp.y);
    });
    if (!isFinite(minX)) return;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const span = Math.max(maxX - minX, maxY - minY, 90);
    const cam = renderer.getCamera();
    const ratio = Math.min(60, Math.max(0.15, cam.getState().ratio * (Math.min(width, height) * 0.72) / span));
    cam.animate({ x: cx / width, y: cy / height, ratio }, { duration: 360 });
  };

  const goHub = (d: string) =>
    navigate(`${document.documentElement.dataset.base ?? ""}/graph/?domain=${encodeURIComponent(d)}`);

  // 搜索聚焦：相机飞到节点，并把选中态标出
  const focusNode = (id: string) => {
    const renderer = rendererRef.current;
    const graph = graphRef.current;
    if (!renderer || !graph || !graph.hasNode(id)) return;
    if (focused && graph.hasNode(focused)) graph.removeNodeAttribute(focused, "highlighted");
    graph.setNodeAttribute(id, "highlighted", true);
    setFocused(id);
    // sigma 相机是归一化坐标系（0.5,0.5 为中心），graph 坐标须经 graphToViewport 换算
    const gx = graph.getNodeAttribute(id, "x") as number;
    const gy = graph.getNodeAttribute(id, "y") as number;
    const vp = renderer.graphToViewport({ x: gx, y: gy });
    // sigma v3 移除了 getWidth/getHeight，尺寸一律走 getDimensions()
    const { width, height } = renderer.getDimensions();
    renderer.getCamera().animate(
      { x: vp.x / width, y: vp.y / height, ratio: 0.35 },
      { duration: 360 },
    );
  };

  const zoom = (dir: 1 | -1) => {
    const camera = rendererRef.current?.getCamera();
    if (!camera) return;
    camera.animate({ ratio: camera.getState().ratio * (dir === 1 ? 0.7 : 1 / 0.7) }, { duration: 200 });
  };
  const resetView = () => {
    const renderer = rendererRef.current;
    const graph = graphRef.current;
    if (focused && graph?.hasNode(focused)) {
      graph.removeNodeAttribute(focused, "highlighted");
      setFocused(null);
    }
    renderer?.getCamera().animate({ x: 0, y: 0, ratio: 1, angle: 0 }, { duration: 360 });
  };

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      {/* 领域枢纽图（期 8 默认视图）：环形布局 + 跨领域连线，点击枢纽进领域子图 */}
      <div style={{ position: "absolute", inset: 0, display: view === "hubs" ? "grid" : "none", placeItems: "center" }}>
        <svg viewBox="0 0 800 620" style={{ width: "min(100%, 860px)", height: "auto", maxHeight: "100%" }} role="img" aria-label="领域枢纽图：每个圆是一座领域，连线表示领域之间有笔记互链">
          {hubLinks.map((l) => {
            const ia = hubs.findIndex((h) => h.domain === l.a);
            const ib = hubs.findIndex((h) => h.domain === l.b);
            if (ia < 0 || ib < 0) return null;
            const n = hubs.length;
            const pa = { x: 400 + 210 * Math.cos(-Math.PI / 2 + (ia * 2 * Math.PI) / n), y: 310 + 210 * Math.sin(-Math.PI / 2 + (ia * 2 * Math.PI) / n) };
            const pb = { x: 400 + 210 * Math.cos(-Math.PI / 2 + (ib * 2 * Math.PI) / n), y: 310 + 210 * Math.sin(-Math.PI / 2 + (ib * 2 * Math.PI) / n) };
            return <line key={l.a + l.b} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="rgba(255,255,255,.13)" strokeWidth={1 + Math.min(l.n * 0.5, 3)} />;
          })}
          {hubs.map((h, i) => {
            const n = hubs.length;
            const p = { x: 400 + 210 * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n), y: 310 + 210 * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / n) };
            const r = 16 + h.count * 1.1;
            return (
              <g key={h.domain} className="hub-node" style={{ cursor: "pointer" }} onClick={() => goHub(h.domain)}>
                <circle cx={p.x} cy={p.y} r={r} fill={h.color} fillOpacity={0.88} stroke="rgba(255,255,255,.25)" strokeWidth={1.4} />
                <text x={p.x} y={p.y + 5} textAnchor="middle" fill="#16181d" style={{ font: "600 13px 'Noto Sans SC',sans-serif", pointerEvents: "none" }}>{h.count}</text>
                <text x={p.x} y={p.y + r + 18} textAnchor="middle" fill="#9a968e" style={{ font: "500 12.5px 'Noto Sans SC',sans-serif", pointerEvents: "none" }}>{h.domain}</text>
              </g>
            );
          })}
        </svg>
        <p style={{ position: "absolute", bottom: 10, left: 0, right: 0, textAlign: "center", margin: 0, font: "500 12px var(--font-body)", color: "#9a968e" }}>
          一圈 = 一座领域 · 圆径 = 篇数 · 连线 = 领域间互链 · 点枢纽进入领域子图
        </p>
      </div>
      <div ref={ref} style={{ width: "100%", height: "100%", display: view === "hubs" ? "none" : "block" }} />
      {/* 模式切换 + 悬浮控制条 */}
      <div className="gc-tabs">
        {view !== "hubs" && <button type="button" onClick={() => setView("hubs")}>← 领域视图</button>}
        {view === "hubs" && <button type="button" onClick={() => setView("full")}>全库图谱</button>}
        {view === "domain" && <span className="gc-mode">{domainParam} · 领域子图</span>}
        {view === "focus" && <span className="gc-mode">1 跳邻域</span>}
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
                  <button type="button" onClick={() => { focusNode(n.id); setQuery(""); }}>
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
        <button type="button" onClick={resetView} aria-label="重置视图" title="重置视图">⌂</button>
      </div>
    </div>
  );
}
