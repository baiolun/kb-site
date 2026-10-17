// vt.ts —— 共享元素转场命名的唯一入口（风格总纲 §7.5 修正 / 审计 B13-B14 根治）
// 纪律：view-transition-name 只存在于「一次过渡的生命周期内」，不写静态常驻名——
//  · 常驻名在「来源页没有同名元素」的导航里产生孤儿组：目标命名元素被从根快照挖走、
//    自行 250ms 淡入，而旧页全亮不退 → 标题区重影（B13）；
//  · 同页出现两个同名 → 浏览器判 duplicate view-transition-name，整次转场被跳过 + 控制台报错（B14）。
// 生命周期：点击时 vtStart 给来源元素挂名并留 sessionStorage 标记 → astro:after-swap
// （新 DOM 已就位、快照未拍）给目标元素挂名 → astro:page-load（挂在 VT updateCallbackDone
// 之后 = 快照已拍完）把页面上所有内联挂名摘除。时序依据：astro@5.18 router.js 的
// onPageLoad 挂在 viewTransition.updateCallbackDone.finally 上。
const FLAG = "kb-vt-name";
const TARGETS: Record<string, string> = {
  "vt-book": ".pv-mainline", // 书册 → 领域页头
  "vt-note": ".note-col > h1", // 列表行/命中行 → 笔记页标题
};

export function vtStart(name: string, el: HTMLElement) {
  // 同页同名只留一个（duplicate 会让浏览器跳过整次转场）
  document
    .querySelectorAll<HTMLElement>(`[style*="view-transition-name:${name}"]`)
    .forEach((n) => {
      n.style.viewTransitionName = "";
    });
  el.style.viewTransitionName = name;
  try {
    sessionStorage.setItem(FLAG, name);
  } catch {
    /* 标记写不进：退化为无共享元素的普通转场，可接受 */
  }
}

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
  document.addEventListener("astro:page-load", () => {
    // 快照已拍：无论这次转场成败，内联命名一律摘除，不给下一次导航留孤儿名
    document
      .querySelectorAll<HTMLElement>("[style*='view-transition-name']")
      .forEach((n) => {
        n.style.viewTransitionName = "";
      });
  });
}
