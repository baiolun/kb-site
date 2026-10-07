import { useEffect, useRef, useState } from "react";
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import Sigma from "sigma";
import { navigate } from "astro:transitions/client";
import data from "../../data/graph.json";
import { domainColor } from "../../lib/domains";
import { noteHref } from "../../lib/noteHref";

// 星图改进提案（实验页用，未上正式 /graph/）。引擎不变（sigma.js WebGL），对齐 Obsidian 图谱的手感：
// ① 常驻物理：FA2 每帧 1 次迭代，能量低于阈值自动休眠、拖拽唤醒（现状：入场 160 帧后彻底冻结）
// ② 拖拽弹性：拖起的节点钉在光标上，其余节点照常受力 —— 邻居跟手回弹（现状：拖拽即冻结布局）
// ③ hover：邻接边向节点领域色提亮、邻接节点微放大，非邻接连同标签淡出到背景色（现状：只压暗、边无反馈）
// ④ 取色走主题变量（--bg/--line/--ink-2）并随 data-theme 即时切换（现状：三处硬编码夜色）
// ⑤ 双击空白复位视图；右上角 fps 徽章自证流畅；点击节点客户端路由下钻（无整页刷新）

const toRgb = (c: string): [number, number, number] => {
  const s = c.startsWith("rgb") ? (c.match(/\d+/g) ?? ["0", "0", "0"]).map(Number) : [0, 2, 4].map((i) => parseInt(c.replace("#", "").slice(i, i + 2), 16));
  return [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
};
const mix = (a: string, b: string, t: number) => {
  const A = toRgb(a), B = toRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`;
};

export default function GraphNext({ height = "100%" }: { height?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const [physicsOn, setPhysicsOn] = useState(true);
  const physicsRef = useRef(true);
  useEffect(() => { physicsRef.current = physicsOn; }, [physicsOn]);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    // 主题取色：星图子空间常暗，但取变量而非硬编码，保证未来主题调整自动跟随
    const cssPal = () => {
      const s = getComputedStyle(document.documentElement);
      return {
        bg: s.getPropertyValue("--bg").trim() || "#14161b",
        line: s.getPropertyValue("--line").trim() || "#2d3138",
        ink2: s.getPropertyValue("--ink-2").trim() || "#9a968e",
      };
    };
    let pal = cssPal();

    // ---- 图构建：度数定大小、领域定色（与现状同构）----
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
      minCameraRatio: 0.08,
      maxCameraRatio: 12,
      labelFont: '"Noto Sans SC", sans-serif',
      labelWeight: '500',
      labelSize: 12,
      labelColor: { color: pal.ink2 },
      defaultEdgeType: "line",
      labelRenderedSizeThreshold: 12,
      labelDensity: 0.5,
      labelGridCellSize: 20,
    });
    rendererRef.current = renderer;

    // ---- 常驻物理：休眠/唤醒 + 拖拽钉扎 ----
    const settings = forceAtlas2.inferSettings(graph);
    let frames = 0;
    let awake = true;
    let raf = 0;
    let pinned: string | null = null;
    let pinPos: { x: number; y: number } | null = null;
    const prev = new Float64Array(graph.order * 2);
    const wake = () => { awake = true; };

    let fCount = 0, fTime = performance.now();
    const step = () => {
      raf = requestAnimationFrame(step);

      // fps 徽章
      fCount++;
      const now = performance.now();
      if (now - fTime >= 600) {
        if (fpsRef.current) fpsRef.current.textContent = `${Math.round((fCount * 1000) / (now - fTime))} fps`;
        fCount = 0; fTime = now;
      }

      // 力导向一步；钉扎的节点在受力后重新钉回光标位置（邻居因此被边拉动 → 弹性跟随）
      if (awake && physicsRef.current) {
        let idx = 0;
        graph.forEachNode((n) => {
          prev[idx * 2] = graph.getNodeAttribute(n, "x") as number;
          prev[idx * 2 + 1] = graph.getNodeAttribute(n, "y") as number;
          idx++;
        });
        forceAtlas2.assign(graph, { iterations: 1, settings });
        frames++;
        if (!pinned && frames > 240) {
          let drift = 0;
          idx = 0;
          graph.forEachNode((n) => {
            drift += Math.abs((graph.getNodeAttribute(n, "x") as number) - prev[idx * 2]);
            drift += Math.abs((graph.getNodeAttribute(n, "y") as number) - prev[idx * 2 + 1]);
            idx++;
          });
          if (drift < graph.order * 0.02) awake = false; // 势能耗尽即休眠，省电且不牺牲观感
        }
      }
      if (pinned && pinPos) {
        graph.setNodeAttribute(pinned, "x", pinPos.x);
        graph.setNodeAttribute(pinned, "y", pinPos.y);
      }
    };
    raf = requestAnimationFrame(step);

    // ---- 拖拽（Obsidian 手感）：物理不休眠，松手回弹；拖过的节点抑制本次点击导航 ----
    let suppressClick = false;
    renderer.on("downNode", ({ node }) => {
      pinned = node;
      pinPos = null;
      suppressClick = false;
      wake();
      graph.setNodeAttribute(node, "highlighted", true);
    });
    // mousemovebody/mouseup 运行时受支持，但 sigma 3.x 的 TS 事件类型表未收录，事件名处需 as any
    renderer.on("mousemovebody" as any, (e: any) => {
      if (!pinned) return;
      pinPos = renderer.viewportToGraph(e);
      suppressClick = true;
      e.preventSigmaDefault();
      e.original?.preventDefault();
    });
    const endDrag = () => {
      if (pinned) graph.removeNodeAttribute(pinned, "highlighted");
      pinned = null;
      pinPos = null;
    };
    renderer.on("mouseup" as any, endDrag);
    renderer.on("clickNode", ({ node }) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      navigate(noteHref(node)); // 客户端路由下钻，无整页刷新
    });

    // ---- hover：邻接强调 + 邻接边提亮，其余淡出到背景（渐变动效逐帧插值，不瞬变）----
    let hovered: string | null = null;
    let hoveredNeighbors: Set<string> | null = null;
    let animHandle = 0;
    const dim = new Map<string, number>();
    const targetDim = (node: string) => (hovered && node !== hovered && !hoveredNeighbors?.has(node) ? 1 : 0);
    const startAnim = () => {
      cancelAnimationFrame(animHandle);
      const stepAnim = () => {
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
        if (!settled) animHandle = requestAnimationFrame(stepAnim);
      };
      animHandle = requestAnimationFrame(stepAnim);
    };
    const shortLabel = (l: string) => (l.length > 10 ? `${l.slice(0, 10)}…` : l);
    renderer.setSetting("nodeReducer", (node, attrs: any) => {
      if (hovered && node === hovered) return { ...attrs, size: attrs.size * 1.35, zIndex: 1 };
      const d = dim.get(node) ?? 0;
      let out: any = { ...attrs, label: shortLabel(attrs.label as string) };
      if (hovered && hoveredNeighbors?.has(node)) out = { ...out, size: attrs.size * 1.1, zIndex: 1 }; // 邻接微放大
      if (d > 0.01) {
        out.color = mix(attrs.color as string, pal.bg, d);
        out.labelColor = mix(pal.ink2, pal.bg, d);
        if (d > 0.5) out.label = ""; // 淡出过半直接藏标签，避免浮字
      }
      return out;
    });
    renderer.setSetting("edgeReducer", (edge, attrs: any) => {
      if (!hovered) return attrs;
      const [a, b] = graph.extremities(edge);
      if (a === hovered || b === hovered) {
        // 邻接边向节点领域色提亮一档（提亮 ≠ 发光，保持克制）
        return { ...attrs, color: mix(graph.getNodeAttribute(hovered, "color") as string, "#ffffff", 0.22), size: 1.8 };
      }
      const d = Math.max(dim.get(a) ?? 0, dim.get(b) ?? 0);
      if (d <= 0.01) return attrs;
      return { ...attrs, color: mix(attrs.color as string, pal.bg, d) };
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

    // ---- 主题切换跟随 ----
    const themeObs = new MutationObserver(() => {
      pal = cssPal();
      renderer.setSetting("labelColor", { color: pal.ink2 });
      graph.forEachEdge((e) => graph.setEdgeAttribute(e, "color", pal.line)); // 基础边色统一跟随；hover 提亮走 reducer，不受影响
      renderer.refresh();
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // 双击空白复位（容器级 DOM 事件，绕开 sigma 事件名差异）
    const onDbl = () => renderer.getCamera().animate({ x: 0, y: 0, ratio: 1, angle: 0 }, { duration: 320 });
    container.addEventListener("dblclick", onDbl);

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(animHandle);
      themeObs.disconnect();
      container.removeEventListener("dblclick", onDbl);
      renderer.kill();
    };
  }, []);

  const zoom = (dir: 1 | -1) => {
    const camera = rendererRef.current?.getCamera();
    if (!camera) return;
    camera.animate({ ratio: camera.getState().ratio * (dir === 1 ? 0.7 : 1 / 0.7) }, { duration: 200 });
  };
  const resetView = () => {
    rendererRef.current?.getCamera().animate({ x: 0, y: 0, ratio: 1, angle: 0 }, { duration: 320 });
  };

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      <div ref={ref} style={{ width: "100%", height: "100%" }} />
      <span
        ref={fpsRef}
        style={{
          position: "absolute", bottom: 10, left: 12, zIndex: 2,
          font: '500 11px "Geist Mono", ui-monospace, monospace',
          color: "var(--ink-2)", background: "color-mix(in srgb, var(--surface) 82%, transparent)",
          border: "1px solid var(--line)", borderRadius: 999, padding: "2px 9px", pointerEvents: "none",
        }}
      >— fps</span>
      <div className="graph-ctrl">
        <button
          type="button"
          onClick={() => setPhysicsOn((v) => !v)}
          aria-label={physicsOn ? "暂停物理" : "恢复物理"}
          title={physicsOn ? "暂停物理（观察静置）" : "恢复物理"}
        >{physicsOn ? "⏸" : "▶"}</button>
        <button type="button" onClick={() => zoom(1)} aria-label="放大" title="放大">＋</button>
        <button type="button" onClick={() => zoom(-1)} aria-label="缩小" title="缩小">－</button>
        <button type="button" onClick={resetView} aria-label="重置视图" title="重置视图">⌂</button>
      </div>
    </div>
  );
}
