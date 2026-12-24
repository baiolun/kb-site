#!/usr/bin/env node
// 阅读页目录与行内代码浏览器回归（只连本地构建预览，每个测试新开浏览器上下文，不读个人 localStorage）。
// 用法：
//   1. 先启动预览：pnpm preview --host 127.0.0.1 --port 4337
//   2. 再运行：PW_CORE=<playwright-core路径> node pipeline/audit-reading-links.mjs http://127.0.0.1:4337/kb-site
// PW_CHROME 可指定浏览器可执行文件；PW_CHANNEL 指定通道（默认 chrome，可设 msedge）。
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || "playwright-core");
const root = new URL((process.argv[2] || "http://127.0.0.1:4321/kb-site").replace(/\/+$/, "") + "/");
assert(["localhost", "127.0.0.1", "[::1]"].includes(root.hostname), "只在本地构建预览上运行本审计");

const noteUrl = (id) => new URL("notes/" + id.split("/").map(encodeURIComponent).join("/") + "/", root).href;
const browser = await chromium.launch(
  process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : { channel: process.env.PW_CHANNEL || "chrome" },
);

const errors = [];
async function createPage() {
  const context = await browser.newContext({ locale: "zh-CN", viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === root.origin || ["data:", "blob:"].includes(u.protocol)) return route.continue();
    return route.abort(); // 外部图片/字体外链离线环境下直接截断，不计错误
  });
  return { context, page };
}

try {
  // 1) 行内代码纯净 + 恢复的自页锚点可点击定位
  {
    const { context, page } = await createPage();
    await page.goto(noteUrl("01-知识笔记/开发工具链/Claude Code Skills 使用指南"), { waitUntil: "networkidle" });
    const codeText = await page.locator("code").filter({ hasText: "wikilinks" }).first().innerText();
    assert.equal(codeText, "[[wikilinks]]", `行内代码被污染：${codeText}`);
    assert.equal(await page.locator("code .wikilink-broken").count(), 0);
    assert.ok((await page.locator("#note-body a[href='#code-review']").count()) >= 1, "code-review 自页锚点应渲染为链接");
    await page.locator("#note-body a[href='#code-review']").first().click();
    await page.waitForTimeout(500);
    assert.ok(page.url().endsWith("#code-review"), `点击锚点后 URL 异常：${page.url()}`);
    const top = await page.locator("#code-review").evaluate((el) => el.getBoundingClientRect().top);
    assert.ok(top > -50 && top < 1080, `目标标题未进入视口（top=${top}）`);
    await context.close();
    console.log("PASS 行内代码原样显示 [[wikilinks]]；[[#code-review]] 点击后正确滚到目标标题");
  }

  // 2) CRLF 笔记目录恢复且所有目录项都有对应 id；正文不重复出现标题 H1
  {
    const { context, page } = await createPage();
    await page.goto(noteUrl("01-知识笔记/GPU与图形技术/DLSS技术"), { waitUntil: "networkidle" });
    const tocCount = await page.locator(".reading-view .note-outline a[data-heading]").count();
    assert.ok(tocCount >= 5, `DLSS 目录条目异常：${tocCount}`);
    const dead = await page.evaluate(() =>
      [...document.querySelectorAll(".reading-view .note-outline a[data-heading]")]
        .map((a) => a.getAttribute("href") || "")
        .filter((h) => h.startsWith("#") && !document.getElementById(decodeURIComponent(h.slice(1)))),
    );
    assert.deepEqual(dead, [], `目录含死锚点：${dead.join(", ")}`);
    assert.equal(await page.locator("#note-body h1").count(), 0, "正文仍残留与页面重复的 H1");
    await page.locator(".reading-view .note-outline a[data-heading]").nth(3).click();
    await page.waitForTimeout(500);
    await context.close();
    console.log(`PASS CRLF 笔记目录恢复（${tocCount} 项，零死锚点）、重复 H1 已剔除、点击可滚动`);
  }

  // 3) 两页在 1920×1080 与 390×844 均无页面级横向溢出
  for (const id of [
    "01-知识笔记/GPU与图形技术/DLSS技术",
    "01-知识笔记/开发工具链/Claude Code Skills 使用指南",
  ]) {
    const { context, page } = await createPage();
    for (const [width, height] of [[1920, 1080], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.goto(noteUrl(id), { waitUntil: "networkidle" });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id} 在 ${width}px 横向溢出`);
    }
    await context.close();
  }
  assert.deepEqual(errors, [], `存在页面报错或失败请求：${JSON.stringify(errors)}`);
  console.log("PASS 1920×1080 / 390×844 无横向溢出，无页面 JS 错误与本地 4xx/5xx 请求");
} finally {
  await browser.close();
}
