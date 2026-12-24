#!/usr/bin/env node
// 构建产物链接与锚点审计（只读 dist，不修改任何文件）。
// 用法：先执行 pnpm build（或 astro build），再执行 pnpm audit:links [可选 dist 路径]
// 硬失败项（退出码 1，便于作为 PR 前验收闸门）：
//   1. 笔记页内链指向不存在的 HTML 页面
//   2. 页内/跨页 href 的 #hash 在目标页找不到对应 id
//   3. 行内代码 <code> 内出现 wikilink-broken 或被改写的 <a> 标签
// 参考指标（只打印不计失败）：wikilink-broken 灰字数量（vault 待写笔记按 README 约定保留灰字）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = path.resolve(process.argv[2] ?? path.join(PROJECT_ROOT, "dist"));
if (!fs.existsSync(DIST)) {
  console.error(`❌ 未找到构建目录：${DIST}\n请先运行 pnpm build（或 pnpm exec astro build）后再执行 pnpm audit:links`);
  process.exit(1);
}

function walkHtml(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkHtml(p));
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}

const decodeEntities = (s) =>
  s.replace(/&(?:amp|#0*38|#x0*26);/gi, "&").replace(/&quot;/g, '"').replace(/&#x3C;/g, "<").replace(/&#x3E;/g, ">");

const decodeSafe = (s) => {
  try { return decodeURIComponent(s); } catch { return s; }
};

const idCache = new Map();
const htmlCache = new Map();
const fileIds = (file) => {
  if (!idCache.has(file)) {
    const html = fileHtml(file);
    idCache.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => decodeEntities(m[1]))));
  }
  return idCache.get(file);
};
const fileHtml = (file) => {
  if (!htmlCache.has(file)) htmlCache.set(file, fs.readFileSync(file, "utf8"));
  return htmlCache.get(file);
};

const noteFiles = walkHtml(path.join(DIST, "notes"));
const deadInternalLinks = [];
const deadHashes = [];
const codePollution = [];
const badSrcRefs = [];
let brokenSpanCount = 0;

for (const file of noteFiles) {
  const html = fileHtml(file);
  const pageLabel = path.relative(DIST, file).replace(/\\/g, "/").replace(/\/index\.html$/, "");
  brokenSpanCount += (html.match(/class="wikilink-broken"/g) ?? []).length;

  for (const m of html.matchAll(/<code[^>]*>([\s\S]*?)<\/code>/g)) {
    if (m[1].includes("wikilink-broken") || m[1].includes("<a ")) {
      codePollution.push({ page: pageLabel, snippet: m[1].slice(0, 120) });
    }
  }

  // 本地静态资源（图片/脚本/样式）：根路径引用必须带 /kb-site 前缀，且对应文件在 dist 中存在
  for (const m of html.matchAll(/\ssrc="(\/[^"]+)"/g)) {
    const src = decodeEntities(m[1]);
    if (src.startsWith("//")) continue;
    if (!src.startsWith("/kb-site/")) {
      badSrcRefs.push({ page: pageLabel, href: `缺 base 前缀：${src}` });
      continue;
    }
    const rel = decodeSafe(src.slice("/kb-site/".length));
    if (!fs.existsSync(path.join(DIST, rel))) {
      badSrcRefs.push({ page: pageLabel, href: `本地资源不存在：${src}` });
    }
  }

  for (const m of html.matchAll(/\shref="([^"]+)"/g)) {
    const rawHref = decodeEntities(m[1]);
    if (/^(https?:|mailto:|tel:|data:|javascript:)/i.test(rawHref)) continue;
    const [beforeHash, ...hashParts] = rawHref.split("#");
    const hash = hashParts.join("#");
    const cleanPath = beforeHash.split("?")[0];

    let targetFile = file;
    if (cleanPath) {
      if (cleanPath.startsWith("/kb-site/")) {
        const rel = decodeSafe(cleanPath.slice("/kb-site/".length));
        const candidate = path.join(DIST, rel);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          targetFile = path.join(candidate, "index.html");
        } else if (fs.existsSync(candidate)) {
          targetFile = candidate;
        } else {
          const withIndex = path.join(DIST, rel, "index.html");
          if (fs.existsSync(withIndex)) targetFile = withIndex;
          else {
            deadInternalLinks.push({ page: pageLabel, href: rawHref });
            continue;
          }
        }
      } else if (cleanPath.endsWith("/")) {
        const candidate = path.resolve(path.dirname(file), decodeSafe(cleanPath), "index.html");
        if (fs.existsSync(candidate)) targetFile = candidate;
        else {
          deadInternalLinks.push({ page: pageLabel, href: rawHref });
          continue;
        }
      } else {
        continue; // 相对资源、非根路径形式交由上方两种形态覆盖，避免误报页面相对链接
      }
    }

    if (hash && fs.existsSync(targetFile)) {
      const targetId = decodeSafe(hash);
      if (!fileIds(targetFile).has(targetId)) {
        deadHashes.push({
          page: pageLabel,
          target: path.relative(DIST, targetFile).replace(/\\/g, "/"),
          hash: targetId,
          href: rawHref,
        });
      }
    }
  }
}

const report = (title, items, render) => {
  if (!items.length) return;
  console.log(`\n❌ ${title}（${items.length} 处）：`);
  for (const item of items.slice(0, 20)) console.log("  " + render(item));
  if (items.length > 20) console.log(`  …其余 ${items.length - 20} 处略，完整数量见上方`);
};

console.log(`审计目录：${DIST}`);
console.log(`扫描笔记页：${noteFiles.length} 个；参考指标 wikilink-broken 灰字 span 共 ${brokenSpanCount} 处（含 vault 待写笔记）`);
report("内链死链", deadInternalLinks, (x) => `${x.page} → ${x.href}`);
report("死锚点 #hash", deadHashes, (x) => `${x.page} → ${x.href}（目标 ${x.target} 无 id="${x.hash}"）`);
report("行内代码被链接改写污染", codePollution, (x) => `${x.page} → ${x.snippet}`);
report("本地 src 资源引用异常", badSrcRefs, (x) => `${x.page} → ${x.href}`);

const failures = deadInternalLinks.length + deadHashes.length + codePollution.length + badSrcRefs.length;
if (failures) {
  console.log(`\n结果：失败（${failures} 处硬问题）`);
  process.exit(1);
}
console.log("\n✅ PASS：内链目标、本地 src、#hash 锚点、行内代码纯净度全部通过");
