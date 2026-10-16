#!/usr/bin/env node
// audit-motion.mjs —— 动效审计（长期规划 期 0 / §1）
// 量的不是"砍到多少"，而是：该有的有没有、首屏多久静止、有没有循环动画。
// 用法：node pipeline/audit-motion.mjs <baseUrl> [path...]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let chromium = null;
for (const p of [process.env.PW_CORE, "playwright-core", "E:/ai/问野/.redesign/pw/node_modules/playwright-core"]) {
  if (!p) continue;
  try { ({ chromium } = require(p)); break; } catch {}
}
if (!chromium) { console.error("audit-motion: 找不到 playwright-core"); process.exit(1); }

const EXE = process.env.PW_CHROME ?? "C:/Users/19101/AppData/Local/ms-playwright/chromium-1246/chrome-win64/chrome.exe";
const base = (process.argv[2] ?? "http://127.0.0.1:4321/kb-site").replace(/\/$/, "");
const paths = process.argv.slice(3).length ? process.argv.slice(3) : ["/", "/domains/接口协议/", "/notes/01-知识笔记/大模型/大模型量化/", "/learn/"];

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const rows = [];

for (const path of paths) {
  await page.goto(base + path, { waitUntil: "load" });
  const t0 = Date.now();
  let firstCount = -1, stillAt = null, stillFor = 0, infinite = [];
  for (;;) {
    const s = await page.evaluate(() => {
      const a = document.getAnimations();
      return {
        running: a.filter((x) => x.playState === "running").length,
        infinite: a.filter((x) => (x.effect?.getTiming?.().iterations ?? 1) === Infinity).length,
      };
    });
    if (firstCount < 0) firstCount = s.running;
    if (s.infinite > 0) infinite.push(s.infinite);
    const t = Date.now() - t0;
    if (s.running === 0) { stillFor += 50; if (stillAt === null && stillFor >= 200) stillAt = Math.max(0, t - 200); }
    else { stillFor = 0; stillAt = null; }
    if (stillAt !== null || t > 3000) break;
    await page.waitForTimeout(50);
  }
  rows.push({ path, 首屏动画数: firstCount, 静止用时ms: stillAt ?? ">3000", 无限循环: infinite.length ? "有" : "无" });
}
await browser.close();
console.table(rows);
const bad = rows.filter((r) => r.静止用时ms === ">3000" || r.无限循环 === "有");
console.log(bad.length ? "⚠ 需要看：" + bad.map((b) => b.path).join(" ") : "✅ 全部在 3s 内静止且无循环动画");
