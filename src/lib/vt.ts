// vt.ts —— 共享元素转场命名的唯一入口（风格总纲 §7.5 修正 / 审计 B13-B14 根治）
// 纪律：view-transition-name 只存在于「一次过渡的生命周期内」，不写静态常驻名——
//  · 常驻名在「来源页没有同名元素」的导航里产生孤儿组：目标命名元素被从根快照挖走、
//    自行 250ms 淡入，而旧页全亮不退 → 标题区重影（B13）；
//  · 同页出现两个同名 → 浏览器判 duplicate view-transition-name，整次转场被跳过 + 控制台报错（B14）。
// 生命周期：点击时 vtStart 给来源元素挂名 + sessionStorage 标记 + html.vt-morph（root 让位
// 给共享元素：旧页保持全亮、新页瞬时呈现，唯一动画 = morph 本身）→ astro:after-swap（新 DOM
// 已就位、快照未拍）给目标挂名 → **viewTransition.finished** 摘名摘类。
// ⚠️ 摘名时机实测教训（2026-10-18 维护者反馈定位）：astro:page-load 派发在 router.js:355
// updateCallbackDone 的微任务里，早于浏览器拍新快照（ready）——听 page-load 摘名会把目标名
// 在快照前摘掉，morph 从未成立、整页只剩 root 动效。ClientRouter 不暴露 VT 实例，
// 故 patch Document.prototype.startViewTransition 在 finished 上收尾。
const FLAG = "kb-vt-name";
const TARGETS: Record<string, string> = {
  "vt-book": ".pv-mainline", // 书册 → 领域页头
  "vt-note": ".note-col > h1", // 列表行/命中行 → 笔记页标题
};

const stripNames = () =>
  document
    .querySelectorAll<HTMLElement>("[style*='view-transition-name']")
    .forEach((n) => {
      n.style.viewTransitionName = "";
    });

// 导航被放弃（挂名后没走成 VT）时的兜底：超时后自行收尾，别把 vt-morph 泄漏到下一次转场
let morphGuard = 0;
const armGuard = () => {
  clearTimeout(morphGuard);
  morphGuard = setTimeout(() => {
    document.documentElement.classList.remove("vt-morph");
    stripNames();
  }, 1800) as unknown as number;
};

export function vtStart(name: string, el: HTMLElement) {
  // 同页同名只留一个（duplicate 会让浏览器跳过整次转场）
  document
    .querySelectorAll<HTMLElement>(`[style*="view-transition-name:${name}"]`)
    .forEach((n) => {
      n.style.viewTransitionName = "";
    });
  el.style.viewTransitionName = name;
  document.documentElement.classList.add("vt-morph");
  armGuard();
  try {
    sessionStorage.setItem(FLAG, name);
  } catch {
    /* 标记写不进：退化为无共享元素的普通转场，可接受 */
  }
}

type VTish = { finished: Promise<unknown> } & Record<string, unknown>;

export function wireVtLifecycle() {
  document.addEventListener("astro:after-swap", () => {
    let name = "";
    try {
      name = sessionStorage.getItem(FLAG) ?? "";
    } catch {}
    if (!name) return;
    try {
      sessionStorage.removeItem(FLAG);
    } catch {}
    const sel = TARGETS[name];
    const target = sel ? document.querySelector<HTMLElement>(sel) : null;
    // 找不到目标（如命中行指向非笔记页）：不挂名，退回根快照普通转场
    if (target) target.style.viewTransitionName = name;
  });
  // 摘名挂 finished：每会话 patch 一次，包装返回原 VT 对象（skipTransition/types 等透传不受影响）
  const w = window as unknown as { __vtStripPatched?: boolean };
  const proto = Document.prototype as unknown as {
    startViewTransition?: (cb: () => void) => VTish;
  };
  const orig = proto.startViewTransition;
  if (orig && !w.__vtStripPatched) {
    w.__vtStripPatched = true;
    proto.startViewTransition = function (this: Document, cb: () => void) {
      const vt = orig.call(this, cb);
      vt.finished
        .finally(() => {
          stripNames();
          clearTimeout(morphGuard);
          document.documentElement.classList.remove("vt-morph");
        })
        .catch(() => {
          /* VT 被跳过：finished 拒绝，但摘名照做 */
          stripNames();
          clearTimeout(morphGuard);
          document.documentElement.classList.remove("vt-morph");
        });
      return vt;
    };
  }
}
