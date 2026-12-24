// 验证 audit-site-links.mjs 的把关能力：坏产物必须全部抓红并退出码非 0，好产物退出码 0。
// 全部在临时目录内构造最小 dist，不依赖真实构建、无需浏览器。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SCRIPT = path.join(PROJECT_ROOT, "pipeline/audit-site-links.mjs");
const dirs = [];

function makeDist(files) {
  const base = path.join(PROJECT_ROOT, ".audit");
  fs.mkdirSync(base, { recursive: true });
  const dist = fs.mkdtempSync(path.join(base, "test-dist-"));
  dirs.push(dist);
  for (const [rel, html] of Object.entries(files)) {
    const p = path.join(dist, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, html, "utf8");
  }
  const r = spawnSync(process.execPath, [SCRIPT, dist], { encoding: "utf8" });
  return r;
}

after(() => {
  for (const d of dirs) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* 留在 .audit 不影响 */ }
  }
});

test("干净的构建目录通过审计（退出码 0）", () => {
  const r = makeDist({
    "notes/甲/index.html": `<html><body><a href="/kb-site/notes/%E4%B9%99/#%E5%B0%8F%E8%8A%82">去乙</a><code>[[wikilink]]</code></body></html>`,
    "notes/乙/index.html": `<html><body><h2 id="小节">小节</h2></body></html>`,
    "tags/index.html": `<html><body>tags</body></html>`,
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("同时抓出：缺页死链、死锚点、code 内断链 span、漏 base 前缀或缺失的本地 src", () => {
  const r = makeDist({
    "notes/甲/index.html": [
      `<a href="/kb-site/notes/不存在页/">坏链</a>`,
      `<a href="/kb-site/notes/乙/#不存在锚">坏锚</a>`,
      `<code>&#x3C;span class="wikilink-broken">示例</span></code>`,
      `<img src="/vault-assets/x.png">`,
      `<img src="/kb-site/vault-assets/缺图.png">`,
    ].join(""),
    "notes/乙/index.html": `<h2 id="存在">存在</h2>`,
  });
  assert.equal(r.status, 1, `应失败退出，实际退出码 ${r.status}：\n${r.stdout}`);
  assert.match(r.stdout, /内链死链（1 处）/, r.stdout);
  assert.match(r.stdout, /死锚点 #hash（1 处）/, r.stdout);
  assert.match(r.stdout, /行内代码被链接改写污染（1 处）/, r.stdout);
  assert.match(r.stdout, /本地 src 资源引用异常（2 处）/, r.stdout);
  assert.match(r.stdout, /缺 base 前缀：/, r.stdout);
  assert.match(r.stdout, /本地资源不存在：/, r.stdout);
});

test("dist 目录不存在时明确报错并退出 1，而不是静默成功", () => {
  const r = spawnSync(process.execPath, [SCRIPT, path.join(PROJECT_ROOT, ".audit/no-such-dist-xyz")], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /未找到构建目录/);
});

test("HTML 数字实体分隔查询参数，不应误判成锚点", () => {
  const r = makeDist({
    "notes/demo/index.html": '<a href="/kb-site/library/?domain=a&#38;view=all">列表</a>',
    "library/index.html": "<main></main>",
  });
  assert.equal(r.status, 0, r.stdout);
});
