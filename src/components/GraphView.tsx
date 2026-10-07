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

// 知识星图：sigma.js + 领域着色 + hover 明度渐变压暗 + 渐进力导向入场 + 节点拖拽 + 点击下钻 + 搜索聚焦
// height 可注入（星图改进实验页嵌入小窗用），默认占满视口
export default function GraphView({ height = "calc(100vh - 60px)" }: { height?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState<string | null>(null); // 搜索命中并聚焦的节点
  const focusedRef = useRef<string | null>(null);
  useEffect(() => { focusedRef.current = focused; rendererRef.current?.refresh(); }, [focused]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return data.nodes.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 8);
  }, [query]);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    // 星图配色走主题 token（定义见 global.css 夜色集与 study+map 子空间，两处保持同步）：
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

    // 主题切换跟随：token 调整后重取色（GraphNext 验证过的模式；当前两主题子空间恒暗，此为兜底）
    const themeObs = new MutationObserver(() => {
      pal = cssPal();
      graph.forEachEdge((e) => graph.setEdgeAttribute(e, "color", pal.line));
      renderer.setSetting("labelColor", { color: pal.ink2 });
      renderer.refresh();
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    return () => {
      layoutDone = true;
      cancelAnimationFrame(animHandle);
      themeObs.disconnect();
      renderer.kill();
      rendererRef.current = null;
      graphRef.current = null;
    };
  }, []);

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
      <div ref={ref} style={{ width: "100%", height: "100%" }} />
      {/* 悬浮控制条：搜索 / 缩放 / 复位 */}
      <div className="graph-ctrl">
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
