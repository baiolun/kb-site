#!/usr/bin/env node
// 调字器（type-tuner）浏览器回归：持久化刷新保存、ClientRouter 换页存活、复位后仍可开关。
// 运行前提：预览服务已启动（脚本通过 ?tuner=1 打开开发调字器入口，不影响线上默认界面）。
// PW_CORE / PW_CHROME / PW_CHANNEL 环境变量约定与 audit-reading-links.mjs 一致。
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || "playwright-core");
const root = new URL((process.argv[2] || "http://127.0.0.1:4321/kb-site").replace(/\/+$/, "") + "/");
assert(["localhost", "127.0.0.1", "[::1]"].includes(root.hostname), "只在本地构建预览上运行本审计");

const KEY = "kb-type-tuner";
const withTuner = (rel) => new URL(rel, root).href + "?tuner=1";
const browser = await chromium.launch(
  process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : { channel: process.env.PW_CHANNEL || "chrome" },
);

try {
  const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);

  // 1) 修改参数 → 保存 → 刷新后 CSS 变量与控件值都保留
  await page.goto(withTuner("learn/"), { waitUntil: "networkidle" });
  assert.equal(await page.locator("#tt-btn").count(), 1, "首次打开应有「字」按钮");
  await page.locator("#tt-btn").click();
  await page.locator("#tt-panel").isVisible();
  const sizeInput = page.locator('#tt-panel input[type="range"]').nth(1); // 第二个滑杆 = 正文字号
  await sizeInput.evaluate((el) => { el.value = "16.5"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  const appliedSize = await page.evaluate(() => document.documentElement.style.getPropertyValue("--tuner-body-size").trim());
  assert.equal(appliedSize, "16.5px", `输入未实时生效：${appliedSize}`);
  await page.locator("#tt-panel button").filter({ hasText: "保存" }).click();
  await page.reload({ waitUntil: "networkidle" });
  const savedSize = await page.evaluate(() => document.documentElement.style.getPropertyValue("--tuner-body-size").trim());
  assert.equal(savedSize, "16.5px", `刷新后设置未保留：${savedSize}`);
  await page.locator("#tt-btn").click();
  assert.equal(await page.locator('#tt-panel input[type="range"]').nth(1).inputValue(), "16.5", "刷新后滑杆位置未同步保存值");
  console.log("PASS 参数实时生效，点击保存后刷新仍保留（CSS 变量与控件值同步）");

  // 2) ClientRouter 客户端跨页跳转（非整页刷新）后：按钮仍在 DOM、已保存参数仍生效、按钮能开关面板
  await page.evaluate(() => { window.__tunerSessionProbe = "alive"; });
  await page.locator('header a[href]').evaluateAll((els) => {
    // 在测试页脚本里直接触发一次站内导航，模拟 ClientRouter 路由
    const target = els.find((a) => (a.getAttribute("href") || "").includes("/kb-site/") && !(a.getAttribute("href") || "").endsWith("/kb-site/"));
    if (target) target.setAttribute("data-tuner-nav-target", "1");
  });
  const navHref = await page.locator('header a[data-tuner-nav-target="1"]').first().getAttribute("href");
  await page.locator('header a[data-tuner-nav-target="1"]').first().click();
  await page.waitForURL((u) => u.pathname !== new URL(navHref).pathname || u.href !== page.url(), { timeout: 9000 }).catch(() => {});
  await page.waitForFunction(() => location.pathname !== "/kb-site/learn/", { timeout: 9000 });
  await page.waitForLoadState("networkidle");
  assert.equal(await page.evaluate(() => window.__tunerSessionProbe), "alive", "测试预期走 ClientRouter 无刷新换页");
  assert.equal(await page.locator("#tt-btn").count(), 1, `ClientRouter 换页后「字」按钮丢失（当前路径 ${new URL(page.url()).pathname}）`);
  const afterNavSize = await page.evaluate(() => document.documentElement.style.getPropertyValue("--tuner-body-size").trim());
  assert.equal(afterNavSize, "16.5px", "换页后 html 上的字体设置丢失");
  assert.equal(await page.locator("#tt-panel").isVisible(), false, "换页重挂后面板应默认收起");
  await page.locator("#tt-btn").click();
  assert.ok(await page.locator("#tt-panel").isVisible(), "换页后点击「字」按钮应能打开面板");
  console.log("PASS ClientRouter 换页（非整页刷新）后按钮仍在、设置保留、可正常打开面板");

  // 3) 复位：值回默认、localStorage 清空、面板不被孤儿引用卡死（复位后仍能关闭并重新打开）
  await page.locator("#tt-panel button").filter({ hasText: "复位" }).click();
  const removed = await page.evaluate((k) => localStorage.getItem(k) === null, KEY);
  assert.ok(removed, "复位后 localStorage 键未清除");
  assert.equal(await page.locator('#tt-panel input[type="range"]').nth(1).inputValue(), "14", "复位后滑杆未回到默认值 14");
  // 当前面板应处于打开态；连续点两次「字」应依次关闭、再打开
  await page.locator("#tt-btn").click();
  assert.equal(await page.locator("#tt-panel").isVisible(), false, "复位后第一次点击应关闭面板");
  await page.locator("#tt-btn").click();
  assert.equal(await page.locator("#tt-panel").isVisible(), true, "复位后第二次点击应重新打开面板");
  console.log("PASS 复位恢复默认值并清空 localStorage，复位后按钮仍能正常开关面板");

  await context.close();
  console.log("\n✅ PASS 调字器三项浏览器回归全部通过");
} finally {
  await browser.close();
}
