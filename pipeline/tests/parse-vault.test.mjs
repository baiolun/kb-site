// 管线单元测试：全部在临时目录构造独立 vault 与 site 沙盒运行。
// - 不读写真实 knowledge-vault
// - 不覆盖仓库的 src/content/vault、src/data、public/vault-assets（避免覆盖他人正在看的产物）
// 运行：pnpm test:pipeline （或 node --test pipeline/tests/）
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import matter from "gray-matter";

const PROJECT_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SCRIPT_SRC = path.join(PROJECT_ROOT, "pipeline/parse-vault.mjs");
const cleanupDirs = [];

// 在仓库 .audit/ 下建临时 site 沙盒：向上查找能命中仓库 node_modules，且不会污染工作区生成物
function createSandbox(notes) {
  const baseDir = path.join(PROJECT_ROOT, ".audit");
  fs.mkdirSync(baseDir, { recursive: true });
  const root = fs.mkdtempSync(path.join(baseDir, "test-parse-"));
  cleanupDirs.push(root);

  const vaultDir = path.join(root, "vault");
  const siteDir = path.join(root, "site");
  fs.mkdirSync(path.join(siteDir, "pipeline"), { recursive: true });
  fs.copyFileSync(SCRIPT_SRC, path.join(siteDir, "pipeline/parse-vault.mjs"));

  for (const [rel, content] of Object.entries(notes)) {
    const p = path.join(vaultDir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content, "utf8");
  }

  const r = spawnSync(process.execPath, [path.join(siteDir, "pipeline/parse-vault.mjs")], {
    env: { ...process.env, VAULT_DIR: vaultDir },
    encoding: "utf8",
  });
  assert.equal(r.status, 0, `管线退出码非 0：\n${r.stdout}\n${r.stderr}`);

  const readOut = (id) => {
    const raw = fs.readFileSync(path.join(siteDir, "src/content/vault", `${id}.md`), "utf8");
    const parsed = matter(raw);
    return { data: parsed.data, body: parsed.content };
  };
  const warnings = JSON.parse(
    fs.readFileSync(path.join(siteDir, "pipeline/warnings.json"), "utf8"),
  );
  const graph = JSON.parse(fs.readFileSync(path.join(siteDir, "src/data/graph.json"), "utf8"));
  const backlinks = JSON.parse(fs.readFileSync(path.join(siteDir, "src/data/backlinks.json"), "utf8"));
  return { root, readOut, warnings, graph, backlinks };
}

after(() => {
  for (const dir of cleanupDirs) {
    // 每个沙盒内生成文件远少于 50 个；清理失败不掩盖测试结果
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch { /* 保留在 .audit/ 供排查 */ }
  }
});

test("CRLF 行尾笔记：H2 目录不再被静默吞掉、重复标题 H1 正常剔除、自页锚点可用", () => {
  const md = [
    "---",
    "tags: [测试]",
    "created: '2026-12-23'",
    "---",
    "# 测试笔记",
    "",
    "## 第一节",
    "先看 [[#第二节]] 再回看 [[#第一节]]。",
    "",
    "## 第二节",
    "内容。",
    "",
  ].join("\r\n");

  const { readOut } = createSandbox({ "01-知识笔记/光学工程/测试笔记.md": md });
  const out = readOut("01-知识笔记/光学工程/测试笔记");
  assert.deepEqual(out.data.toc.map((h) => h.t), ["第一节", "第二节"]);
  assert.ok(!out.body.split("\n").some((l) => l.startsWith("# ")), "重复标题 H1 应被剔除");
  assert.match(out.body, /\[第二节\]\(#第二节\)/);
  assert.match(out.body, /\[第一节\]\(#第一节\)/);
});

test("行内代码里的双链与普通链接不改写、不计断链与图谱边；两个代码段之间的真链接不受影响", () => {
  const a = [
    "---",
    "tags: [测试]",
    "---",
    "# A",
    "",
    "示例：`[[wikilink]]` 与 `[假链接](missing.md)` 应保持代码原样。",
    "",
    "命令 `npm` 与真链接 [[B笔记]] 之间、结尾再写 `node` 都不受影响。",
    "",
  ].join("\n");
  const c = [
    "---",
    "tags: [测试]",
    "---",
    "# C",
    "",
    "只在行内代码里提真笔记名 `[[B笔记]]`，不应产生指向 B 的图谱边或反链。",
    "",
  ].join("\n");
  const b = ["---", "tags: [测试]", "---", "# B笔记", "", "## 内容", "正文。", ""].join("\n");

  const { readOut, warnings, graph, backlinks } = createSandbox({
    "01-知识笔记/光学工程/A.md": a,
    "01-知识笔记/光学工程/C.md": c,
    "01-知识笔记/光学工程/B笔记.md": b,
  });

  const outA = readOut("01-知识笔记/光学工程/A").body;
  assert.ok(outA.includes("`[[wikilink]]`"), "行内代码中的 wikilink 示例应原样保留");
  assert.ok(outA.includes("`[假链接](missing.md)`"), "行内代码中的 markdown 链接示例应原样保留");
  assert.ok(!outA.includes("wikilink-broken"), "正文不应因行内代码示例出现断链 span");
  const linkMatch = outA.match(/\[B笔记\]\(([^)]+)\)/);
  assert.ok(linkMatch, `[[B笔记]] 应渲染为链接，实际：${outA}`);
  assert.ok(decodeURIComponent(linkMatch[1]).includes("/notes/01-知识笔记/光学工程/B笔记/"));

  const brokenDetails = warnings.filter((w) => w.kind === "broken-link").map((w) => w.detail);
  assert.deepEqual(brokenDetails, [], `不应产生行内代码假断链：${JSON.stringify(brokenDetails)}`);

  const aId = "01-知识笔记/光学工程/A";
  const bId = "01-知识笔记/光学工程/B笔记";
  const cId = "01-知识笔记/光学工程/C";
  const edges = graph.edges.filter((e) => e.target === bId).map((e) => e.source);
  assert.ok(edges.includes(aId), "两个独立代码段之间的真链接应计入图谱边");
  assert.ok(!edges.includes(cId), "纯行内代码里的笔记名不应产生图谱边");
  assert.deepEqual(backlinks[bId], [aId]);
});

test("围栏代码块里的双链仍是示例：不改写、不计图谱边（回归保护）", () => {
  const md = [
    "---",
    "tags: [测试]",
    "---",
    "# 围栏测试",
    "",
    "```md",
    "[[B笔记]]",
    "```",
    "",
  ].join("\n");
  const b = ["---", "tags: [测试]", "---", "# B笔记", "", "正文。", ""].join("\n");
  const { readOut, graph } = createSandbox({
    "01-知识笔记/光学工程/围栏测试.md": md,
    "01-知识笔记/光学工程/B笔记.md": b,
  });
  assert.ok(readOut("01-知识笔记/光学工程/围栏测试").body.includes("[[B笔记]]"));
  assert.equal(graph.edges.length, 0);
});

test("自页锚点覆盖 H3–H6 与反引号/标点标题 slug，front.toc 仍只收 H2，不存在锚点不硬造链接", () => {
  const md = [
    "---",
    "tags: [测试]",
    "---",
    "# 锚点测试",
    "",
    "跳到 [[#code-review]]、[[#一、原理]]、[[#概述-1]]，坏锚点 [[#不存在的章节]]。",
    "",
    "## 一、原理",
    "内容",
    "",
    "#### `/code-review`",
    "内容",
    "",
    "## 概述",
    "第一次出现",
    "",
    "### 概述",
    "第二次出现，应得 slug 概述-1",
    "",
  ].join("\n");

  const { readOut } = createSandbox({ "01-知识笔记/光学工程/锚点测试.md": md });
  const out = readOut("01-知识笔记/光学工程/锚点测试");

  assert.deepEqual(out.data.toc.map((h) => h.t), ["一、原理", "概述"]);
  assert.match(out.body, /\[code-review\]\(#code-review\)/);
  assert.match(out.body, /\[一、原理\]\(#[^)]+\)/);
  assert.match(out.body, /\[概述-1\]\(#概述-1\)/);
  assert.ok(out.body.includes('<span class="wikilink-broken">不存在的章节</span>'), "不存在的标题应保持灰字断链，不可硬造锚点");
});
