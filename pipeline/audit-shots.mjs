#!/usr/bin/env node
// audit-shots.mjs —— 三档视口截图基线（长期规划 期 0）
// 用法：node pipeline/audit-shots.mjs <baseUrl> <outDir> [extraPaths...]
// 依赖 playwright-core：优先环境变量 PW_CORE，其次本地 .redesign/pw 的安装（仅维护者本机）
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
let chromium = null;
for (const p of [process.env.PW_CORE, "playwright-core", "E:/ai/问野/.redesign/pw/node_modules/playwright-core"]) {
  if (!p) continue;
  try { ({ chromium } = require(p)); break; } catch { /* 换下一个候选 */ }
}
if (!chromium) { console.error("audit-shots: 找不到 playwright-core（设 PW_CORE 指向其目录）"); process.exit(1); }

const EXE = process.env.PW_CHROME ?? "C:/Users/19101/AppData/Local/ms-playwright/chromium-1246/chrome-win64/chrome.exe";
const base = (process.argv[2] ?? "http://127.0.0.1:4321/kb-site").replace(/\/$/, "");
const outDir = process.argv[3] ?? ".audit/shots";
const extra = process.argv.slice(4);

const PAGES = [
  ["home-desk", "/"],
  ["home-shelf", "/#shelf"],
  ["home-threads", "/#threads"],
  ["domain-plain", "/domains/接口协议/"],
  ["domain-llm", "/domains/大模型/"],
  ["domain-finance", "/domains/金融基础/"],
  ["learn", "/learn/"],
  ["graph", "/graph/"],
  ["note", "/notes/01-知识笔记/大模型/大模型量化/"],
  ...extra.map((p) => [p.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "extra", p]),
];
const VIEWPORTS = [["1440", 1440, 900], ["1024", 1024, 768], ["375", 375, 812]];

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE, headless: true });
const problems = [];

for (const [vwName, width, height] of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`[${vwName}] pageerror ${e.message.slice(0, 120)}`));
  // 批注服务（:4322）是本地可选件，未启动时的 ERR_FAILED 不算站点缺陷
  page.on("console", (m) => { if (m.type() === "error" && !/ERR_CONNECTION_REFUSED|ERR_FAILED|annotations/.test(m.text())) problems.push(`[${vwName}] console ${m.text().slice(0, 120)}`); });
  for (const [name, path] of PAGES) {
    try {
      await page.goto(base + path, { waitUntil: "load", timeout: 30000 });
      await page.waitForTimeout(1600);
      await page.screenshot({ path: `${outDir}/${vwName}-${name}.png`, fullPage: true });
      // 横向溢出体检（375 最容易破）
      const overflow = await page.evaluate(() => Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth));
      if (overflow > 1) problems.push(`[${vwName}] ${name} 横向溢出 ${overflow}px`);
    } catch (e) { problems.push(`[${vwName}] ${name} 截图失败 ${String(e).slice(0, 90)}`); }
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${outDir}/problems.txt`, problems.join("\n"));
console.log(`audit-shots: ${PAGES.length} 页 × ${VIEWPORTS.length} 档 → ${outDir}`);
console.log(problems.length ? "发现 " + problems.length + " 个问题:\n" + problems.join("\n") : "无横向溢出 / 无控制台报错");
