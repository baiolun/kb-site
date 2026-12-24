// kb-site 构建管线：knowledge-vault → Astro 数据包
// 步骤契约见 skill: vault-web（kb-site/.agents/skills/vault-web/SKILL.md）
// vault 是唯一数据源；本脚本只读 vault，产物全部写入 src/（生成物，禁手改）

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { z } from "zod";
import GithubSlugger from "github-slugger";

const SITE = fileURLToPath(new URL("..", import.meta.url)); // fileURLToPath 解码非 ASCII 路径（中文目录名），.pathname 会保留 %XX 编码
// CI/他机部署时用 VAULT_DIR 环境变量覆盖（如 GitHub Actions 中 ../knowledge-vault）
const VAULT = process.env.VAULT_DIR ?? path.join(SITE, "..", "ku", "knowledge-vault"); // 默认取同级 ku 工作区
const CONTENT_OUT = path.join(SITE, "src/content/vault");
const DATA_OUT = path.join(SITE, "src/data");

// 上站范围（维护者确认过期内容后在此增删；绝不删除 vault 原文件）
// 2026-09-25 收敛为学习核心：产出/工作类（科普脚本、公众号输出、工具与技能、
// 对话沉淀、Dashboard、网站、项目解析）暂不上站，需要时加回一行即可
const INCLUDE_DIRS = [
  "00-Inbox", "01-知识笔记", "04-生活常识",
  "07-学习路径", "90-MoC", "考研",
];
const EXCLUDE_SEGMENTS = ["node_modules", ".git", ".obsidian", ".trash"];
// 文件级排除（相对 vault 根；同步管道残留的测试笔记，内容无知识价值不上站）
const EXCLUDE_FILES = [
  "00-Inbox/2026-06-12_测试视频笔记.md", // 同步管道残留测试文件
  "00-Inbox/2026-06-12_第二次测试笔记.md",
  "07-学习路径/00-学习状态/术语表.md", // 0 字节空文件
];
// 与 astro.config.mjs base 保持一致（GitHub Pages 项目子路径）
const BASE = "/kb-site";
const warnings = [];
const warn = (kind, file, detail) => warnings.push({ kind, file, detail });

// 行内代码段（`...` 或 ``...``）同样是给读者看的语法示例（如 `[[wikilink]]`、`[a](b.md)`）。
// 若交给链接改写，<code> 内会被塞进转义后的 <span> 裸标签源码；若计入双链扫描，还会产生假断链与假图谱边。
// 只匹配「两侧无相邻反引号、长度相等的完整配对代码段」，避免把同一行两个独立代码段之间的真链接吞掉。
const inlineCodeRegex = () => /(?<!`)(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g;

// 对一行中「行内代码之外」的片段分别应用 fn，代码段原文保留
const mapOutsideInlineCode = (line, fn) => {
  let out = "", last = 0;
  for (const m of line.matchAll(inlineCodeRegex())) {
    out += fn(line.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + fn(line.slice(last));
};
// 等长空格遮蔽行内代码：不产生图谱边/断链，同时保持其余字符的下标不偏移
const maskInlineCode = (line) =>
  line.replace(inlineCodeRegex(), (s) => s.replace(/[^\s]/g, " "));

// ``` 围栏与行内代码之外的文本才交给 fn 改写。围栏内是给读者看的示例代码，
// 动了会把演示文本污染进产物（前科：问题日志模板里的 [[对应笔记名]] 被改写成 HTML span）
const editOutsideFences = (body, fn) => {
  let inFence = false;
  return body.split("\n").map((l) => {
    if (/^\s*```/.test(l)) inFence = !inFence;
    return inFence ? l : mapOutsideInlineCode(l, fn);
  }).join("\n");
};
const stripFences = (body) => {
  let inFence = false;
  return body.split("\n").filter((l) => {
    if (/^\s*```/.test(l)) { inFence = !inFence; return false; }
    return !inFence;
  }).map(maskInlineCode).join("\n");
};

const Frontmatter = z
  .object({
    tags: z.union([z.string(), z.array(z.string())]).optional(),
    created: z.union([z.string(), z.date()]).optional(),
    aliases: z.array(z.union([z.string(), z.record(z.unknown())])).optional(),
    related: z.array(z.string()).optional(),
    status: z.string().optional(),
    // ── 期 9 叙事字段（总纲 §9.3；全部可选，旧笔记零迁移）──
    questions: z.array(z.string()).optional(), // 这条笔记在追的问题（q-* id）
    path: z.string().optional(),               // 属于哪条学习路径（path-*）
    derived_from: z.string().optional(),       // 由哪篇衍生（Folgezettel）
    answers: z.string().optional(),            // 回答了哪个问题的哪一步
  })
  .passthrough();

function listMarkdown(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE_SEGMENTS.includes(entry.name)) continue;
    if (entry.name.startsWith("_")) continue; // _ 前缀目录/文件 = 工程数据（如 用药/_data/*.data.md），不上站
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listMarkdown(p));
    else if (entry.name.endsWith(".md") && !EXCLUDE_FILES.includes(path.relative(VAULT, p).replace(/\\/g, "/"))) out.push(p);
  }
  return out;
}

function normalizeTags(fm) {
  if (!fm.tags) return [];
  if (Array.isArray(fm.tags)) return fm.tags.map(String);
  return String(fm.tags).split(/[,，\s]+/).filter(Boolean);
}

// 笔记链接统一出口：/ 是路径分隔符不能整体百分号编码（%2F 会被 astro preview/dev 拒绝），必须逐段编码
const noteHref = (n) => `${BASE}/notes/${n.id.split("/").map(encodeURIComponent).join("/")}/`;

// ---- dataview 构建时重放 ----
// 支持：LIST + FROM #a [OR #b ...] [+ WHERE !contains(tags, "x") (AND ...)] [+ SORT created ASC|DESC]
// LIST 与 FROM 同行的单行形态（LIST FROM #tag）规范化为分行后同路处理；
// 其余形态（TABLE、TASK、无 FROM 的 LIST 等）返回 null → 计入警告（不阻断构建，见尾部说明）
function replayDataview(blockRaw, notesByTag) {
  const block = blockRaw.replace(/^(\s*)LIST\s+(FROM\s+.+)$/mi, "$1LIST\n$2");
  if (!/^\s*LIST\s*$/m.test(block)) return null;
  const fromM = block.match(/^FROM\s+(.+)$/m);
  if (!fromM) return null;
  const tags = fromM[1]
    .split(/\s+OR\s+/i)
    .map((s) => s.trim().match(/^#(.+)$/)?.[1] ?? null);
  if (!tags.length || tags.some((t) => t === null)) return null;

  const excludes = [];
  const whereM = block.match(/^WHERE\s+(.+)$/m);
  if (whereM) {
    for (const clause of whereM[1].split(/\s+AND\s+/i)) {
      const m = clause.trim().match(/^!contains\(tags,\s*"([^"]+)"\)$/);
      if (!m) return null;
      excludes.push(m[1]);
    }
  }
  const sortDesc = /SORT\s+created\s+DESC/i.test(block);

  const seen = new Set();
  const hits = [];
  for (const t of tags) {
    for (const n of notesByTag.get(t) ?? []) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (excludes.some((x) => n.tags.includes(x))) continue;
      hits.push(n);
    }
  }
  hits.sort((a, b) => (a.created ?? "").localeCompare(b.created ?? "") * (sortDesc ? -1 : 1));
  return hits.map((n) => `- [${n.title}](${noteHref(n)})`).join("\n");
}

const files = INCLUDE_DIRS.flatMap((d) => {
  const abs = path.join(VAULT, d);
  return fs.existsSync(abs) ? listMarkdown(abs) : [];
});
if (!files.length) {
  // VAULT_DIR 指错/目录改名时静默产出空站比失败更糟：清空产物后构建出 0 篇笔记的“成功”
  console.error(`❌ 未找到任何笔记：检查 VAULT_DIR（${VAULT}）与 INCLUDE_DIRS`);
  process.exit(1);
}

const notes = [];

for (const abs of files) {
  const rel = path.relative(VAULT, abs).replaceAll("\\", "/");
  let raw = fs.readFileSync(abs, "utf8");
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1); // 剥 BOM，不回写 vault
  // 统一内存中的行尾为 LF（不回写 vault）：CRLF 末尾的 \r 会让 ^## / ^# 正则的 $ 失配，
  // 导致整篇 TOC 目录静默为空、重复 H1 未剔除（前科：84 篇 CRLF 笔记中 69 篇有 H2 却无目录）
  raw = raw.replace(/\r\n?/g, "\n");

  const parsed = (() => {
    try {
      return matter(raw);
    } catch {
      // frontmatter YAML 非法（如值里有未转义冒号/反斜杠）：剥掉头部 --- 块按无 frontmatter 处理。
      // 块必须从 content 里剥掉——留着的话 matter.stringify 与 astro content layer 会再解析它，直接炸构建
      warn("frontmatter-parse-error", rel, "YAML 解析失败，按无 frontmatter 处理");
      return { data: {}, content: raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "") };
    }
  })();
  const fm = Frontmatter.safeParse(parsed.data);
  if (!fm.success) {
    warn("frontmatter-invalid", rel, fm.error.issues.map((i) => i.message).join("; "));
    continue;
  }
  const data = fm.data;
  if (!data.tags) warn("missing-tags", rel, "");
  if (!data.created) warn("missing-created", rel, "");

  const segs = rel.split("/");
  const domain = segs[0] === "01-知识笔记" ? (segs[1] ?? segs[0]) : segs[0];
  const id = rel.replace(/\.md$/, "");
  const title = segs.at(-1).replace(/\.md$/, "");
  // created 非法（如手写成不成日期的字符串）时 new Date().toISOString() 会抛 RangeError 炸掉整条管线：
  // 失效安全做法是计警告并按无日期处理（下游展示与排序均有空值兜底）
  const createdDt = data.created ? new Date(data.created) : null;
  const created = createdDt && !Number.isNaN(createdDt.getTime()) ? createdDt.toISOString().slice(0, 10) : undefined;
  if (data.created && !created) warn("created-invalid", rel, `无法解析的日期：${data.created}`);

  // dataview 块此遍仅占位标记，第二遍（全库索引齐后）统一重放
  let body = parsed.content;
  // 正文首个 H1 与笔记标题重复时剔除（页面已有标题栏，避免同题两次）；围栏内的伪标题不动
  let h1Stripped = false;
  body = editOutsideFences(body, (line) => {
    if (h1Stripped) return line;
    const m = line.match(/^# +(.+?) *$/);
    if (m && m[1].split(" ").join("").trim() === title.split(" ").join("")) { h1Stripped = true; return ""; }
    return line;
  });

  notes.push({
    id, title, domain, rel,
    tags: normalizeTags(data),
    aliases: (data.aliases ?? []).filter((a) => typeof a === "string"),
    status: data.status,
    created,
    // F12 来源透传（G2）：直传不加工；undefined 在 front 落盘前被统一剔除
    source: typeof data.source === "string" ? data.source : undefined,
    source_url: typeof data.source_url === "string" ? data.source_url : undefined,
    // 期 9 叙事字段透传（questions/path/derived_from/answers；schema 已收口，脏类型不会进来）
    questions: data.questions,
    path: data.path,
    derived_from: data.derived_from,
    answers: data.answers,
    // 「网站/批注」目录当前不在 INCLUDE_DIRS，恒走 notes；将来把目录加回上站范围时批注自动归入 annotations 集合
    collection: rel.startsWith("网站/批注/") ? "annotations" : "notes",
    body,
  });
}

// 二遍 dataview 重放（此刻全库标签索引已齐）
const notesByTag = new Map();
for (const n of notes) for (const t of n.tags) notesByTag.set(t, [...(notesByTag.get(t) ?? []), n]);
for (const n of notes) {
  n.body = n.body.replace(/```dataview\n([\s\S]*?)```/g, (m, block) => {
    const list = replayDataview(block, notesByTag);
    if (list === null) {
      // 体检 QUAL-001 修复：不支持形态必须计入警告，不得静默
      warn("unsupported-dataview", n.rel, block.split("\n")[0]);
      return `<!-- unsupported-dataview -->\n`;
    }
    return `<!-- dataview:replayed -->\n${list}\n`;
  });
}

// ---- TOC 锚点（体检 USAB-004 修复）：Astro 渲染 markdown 标题用 github-slugger 生成 id，
// 管线必须用同一实现才能对齐（自写正则在 emoji/箭头等符号上会失配）。每篇一个新实例，
// 与 rehype-slug 的每文档状态一致（重复标题自动 -1 后缀）。
// ---- 双链图谱 ----
const byTitle = new Map();
const byAlias = new Map();
for (const n of notes) {
  byTitle.set(n.title, n);
  for (const a of n.aliases) if (!byAlias.has(a)) byAlias.set(a, n);
}
const resolveLink = (target) => {
  // 支持 [[标题]] / [[别名]] / [[目录/标题]] / 任意形式 + #节 + |显示名
  const withoutSection = target.split("|")[0].split("#")[0].trim().replace(/\.md$/, "");
  const candidates = [withoutSection, withoutSection.split("/").at(-1)];
  for (const c of candidates) {
    if (!c) continue;
    const hit = byTitle.get(c) ?? byAlias.get(c);
    if (hit) return hit;
  }
  return null;
};

// wikilink → 标准 markdown（先处理 ![[嵌入]] 再处理 [[链接]]，否则会被吃掉）。
// 只处理 ``` 围栏外的行：围栏里是给读者看的语法示例，不是真链接
const linkWikiLinks = (body, selfId, tocAnchors) =>
  editOutsideFences(body, (line) => line
    // 空 URL 图片 ![]()：vault 占位笔误直通会渲染成 <img src=""> 裂图（前科：GPU架构「插图」节）。
    // 零信息量，管线丢弃；真图一律走 ![[资产]] 嵌入，正文修复归内容线
    .replace(/!\[[^\]]*\]\(\s*\)/g, "")
    // ![[图片]] → 相对 vault 的 public 资产路径（管线拷贝 assets/ 到 public/vault-assets/）
    .replace(/!\[\[([^\]]+\.(?:png|jpe?g|gif|webp|svg))\]\]/gi, (m, p) => {
      const assetRel = p.trim().replace(/^(assets\/)?/i, "");
      return `![${assetRel}](/vault-assets/${encodeURI(assetRel)})`;
    })
    // ![[笔记名]] → 嵌入式链接卡片（v1 降级为引用链接）
    .replace(/!\[\[([^\]]+)\]\]/g, (m, t) => {
      const hit = resolveLink(t);
      const label = t.split("|").at(-1).split("#")[0].trim();
      return hit ? `📎 [${label}](${noteHref(hit)})` : `📎 <span class="wikilink-broken">${label}</span>`;
    })
    // [[target|display]] / [[target#sec]] / [[#本页节|display]] / [[target]]
    .replace(/\[\[([^\]]+)\]\]/g, (m, t) => {
      // 自页锚点 [[#节]]：按旧逻辑 display 取 # 前段得空串，会把整段链接渲染成空白
      // （前科：技能索引表 64 个空 span）；锚点 id 必须走 toc 的 slugger 映射，
      // 原样 encodeURIComponent 与页面渲染出的标题 id 对不上
      if (t.trim().startsWith("#")) {
        const sec = t.split("|")[0].split("#").slice(1).join("#").trim();
        const label = (t.includes("|") ? t.split("|")[1] : sec).trim();
        const anchor = tocAnchors.get(sec);
        return anchor ? `[${label}](#${anchor})` : `<span class="wikilink-broken">${label}</span>`;
      }
      const display = (t.includes("|") ? t.split("|")[1] : t.split("#")[0]).trim().split("/").at(-1);
      const hit = resolveLink(t);
      if (!hit) return `<span class="wikilink-broken">${display}</span>`;
      const section = t.split("|")[0].split("#")[1]?.trim();
      const anchor = section ? `#${encodeURIComponent(section)}` : "";
      if (hit.id === selfId) return `<strong>${display}</strong>`;
      return `[${display}](${noteHref(hit)}${anchor})`;
    }));

// decodeURIComponent 容错：源文件里的链接可能是未编码中文也可能是 %XX，坏编码按原样返回
const decodeSafe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// markdown 式链接里的本地 vault 引用改写：[label](./X.md) 与 [label](obsidian://open?...file=路径)
// 不改写就是公网死链（管线此前只处理 wikilink）。http(s)/站内/锚点链接原样放行；
// 解析不到上站笔记时降级为 wikilink-broken 灰字（Obsidian「待写笔记」惯例）
const linkPlainLinks = (body, selfId) =>
  editOutsideFences(body, (line) => line.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (m, label, url) => {
    let target = null;
    let anchor = "";
    if (!/^https?:/i.test(url) && /\.md$/i.test(url.split("#")[0].trim())) {
      target = decodeSafe(url.split("#")[0]).split("/").at(-1).replace(/\.md$/i, "").trim();
      if (url.includes("#")) anchor = `#${encodeURIComponent(decodeSafe(url.split("#").slice(1).join("#")))}`;
    } else if (url.startsWith("obsidian://")) {
      const f = url.match(/[?&]file=([^&]+)/);
      if (!f) return m;
      target = decodeSafe(f[1]).replace(/\.md$/i, "").trim();
    } else return m;
    if (!target) return m;
    const tail = target.split("/").at(-1);
    // obsidian file= 通常带完整 vault 路径（优先全路径匹配），相对 .md 链接退回标题/别名
    const hit = notes.find((n) => n.id === target) ?? byTitle.get(tail) ?? byAlias.get(tail);
    if (!hit) return `<span class="wikilink-broken">${(label || tail).trim()}</span>`;
    if (hit.id === selfId) return `<strong>${label}</strong>`;
    return `[${label}](${noteHref(hit)}${anchor})`;
  }));

// ---- 双链预览数据（popover 用）：标题 + 首个非标题非空段落 ----
const previews = {};
for (const n of notes) {
  const para = n.body
    .split(/\n+/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#") && !l.startsWith(">") && !l.startsWith("```") && !l.startsWith("|"));
  previews[n.id] = {
    title: n.title, domain: n.domain, created: n.created,
    excerpt: (para ?? "").replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2").slice(0, 160),
  };
}

const nodes = notes.map((n) => ({
  id: n.id, title: n.title, domain: n.domain, tags: n.tags,
  created: n.created, maturity: null,
}));
const edges = [];
const broken = [];
for (const n of notes) {
  // 围栏内是语法示例不是真链接；[[#自页锚点]] 不产生图谱边也不计断链
  for (const m of stripFences(n.body).matchAll(/\[\[([^\]]+)\]\]/g)) {
    const t = m[1];
    if (t.trim().startsWith("#")) continue;
    const target = resolveLink(t);
    if (target) {
      // Keep the sentence which explains a link, without duplicating a whole paragraph.
      const before = m.input.slice(Math.max(0, m.index - 75), m.index).split(/[。！？\n]/).at(-1);
      const after = m.input.slice(m.index + m[0].length, m.index + m[0].length + 75).split(/[。！？\n]/)[0];
      const context = (before + (t.split("|")[1] || target.title) + after)
        .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2").replace(/\[([^\]]+)\]\([^)]+\)/g,"$1")
        .replace(/^[-#>*\s]+|[*`]/g, "").trim();
      edges.push({source:n.id,target:target.id,context:context.length > target.title.length+4 ? context : ""});
    }
    else broken.push({ from: n.id, link: t });
  }
}
for (const b of broken) warn("broken-link", b.from, b.link);

// ---- 反向链接 ----
// 每篇源笔记只记一次（同一篇多处链接不去重的话，反链列表会整行重复）
const backlinks = {};
for (const e of edges) {
  const list = (backlinks[e.target] ??= []);
  if (!list.includes(e.source)) list.push(e.source);
}

// ---- 问题日志（2026-09-25 退役：台账不再维护，解析逻辑保留以兼容归档恢复；缺失静默为空）----
const qlogPath = path.join(VAULT, "07-学习路径/00-问题日志/问题日志.md");
const questions = [];
if (fs.existsSync(qlogPath)) {
  let raw = fs.readFileSync(qlogPath, "utf8");
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  raw = raw.replace(/\r\n?/g, "\n");
  // 先屏蔽 ``` 围栏内的格式模板，避免 "## Qxxx" 示例被当成真实条目（曾产生脏数据 Q013）
  let inFence = false;
  const body = raw
    .split("\n")
    .map((l) => {
      if (l.trimStart().startsWith("```")) inFence = !inFence;
      return inFence ? "" : l;
    })
    .join("\n");
  const sections = body.split(/^## /m).slice(1);
  // 同名笔记歧义（如科普脚本与知识笔记各有一篇 DLSS技术）：优先映射 01-知识笔记 下的正本
  const titleToNote = new Map();
  for (const n of notes) {
    const prev = titleToNote.get(n.title);
    if (!prev || (n.id.startsWith("01-知识笔记/") && !prev.id.startsWith("01-知识笔记/"))) titleToNote.set(n.title, n);
  }
  for (const sec of sections) {
    const head = sec.match(/^(Q\d+)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(.+)/);
    if (!head) continue;
    const status = sec.match(/^- 状态：(.+)$/m)?.[1]?.trim().split(/\s+/)[0];
    const note = sec.match(/^- 知识点：\[\[(.+?)\]\]/m)?.[1]?.trim();
    const adjacent = [...sec.matchAll(/Q\d+/g)].map((m) => m[0]).filter((q) => q !== head[1]);
    const noteEntry = note ? titleToNote.get(note) : undefined;
    questions.push({
      id: head[1], date: head[2], question: head[3].trim(),
      status: status ?? "open", note,
      noteId: noteEntry?.id ?? null,   // 知识点笔记 id（可直达）
      domain: noteEntry?.domain ?? null, // 领域：从知识点笔记推导（无则由相邻问题兜底，见下）
      adjacent,
    });
  }
  // 无知识点的问题：取相邻问题中出现最多的领域兜底（相邻定义即同主题追问）
  for (const q of questions) {
    if (q.domain) continue;
    const byAdj = questions.filter((o) => q.adjacent.includes(o.id) && o.domain).map((o) => o.domain);
    const rev = questions.filter((o) => o.adjacent.includes(q.id) && o.domain).map((o) => o.domain);
    const counts = {};
    for (const d of [...byAdj, ...rev]) counts[d] = (counts[d] ?? 0) + 1;
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    q.domain = best ? best[0] : "待定位";
  }
}

// ---- progress.json 透传 ----
const progressPath = path.join(VAULT, "07-学习路径/00-学习状态/progress.json");
const progress = fs.existsSync(progressPath) ? JSON.parse(fs.readFileSync(progressPath, "utf8")) : null;
// reviewSchedule.notePath 指向未上站笔记（如已排除的 项目解析/）时置空：
// learn 页对空值有 archive 回落，留着则生成 404 死链
if (progress?.reviewSchedule) {
  const onSiteIds = new Set(notes.map((n) => n.id));
  for (const r of Object.values(progress.reviewSchedule)) {
    if (r.notePath && !onSiteIds.has(String(r.notePath).replace(/\.md$/, ""))) r.notePath = null;
  }
}

// ---- 写产物 ----
fs.rmSync(CONTENT_OUT, { recursive: true, force: true });
fs.rmSync(DATA_OUT, { recursive: true, force: true });
fs.mkdirSync(CONTENT_OUT, { recursive: true });
fs.mkdirSync(DATA_OUT, { recursive: true });

for (const n of notes) {
  const out = path.join(CONTENT_OUT, `${n.id}.md`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const front = {
    title: n.title, domain: n.domain, originalPath: n.rel,
    tags: n.tags, aliases: n.aliases, created: n.created,
    status: n.status, collection: n.collection,
    source: n.source, source_url: n.source_url,
    questions: n.questions, path: n.path, derived_from: n.derived_from, answers: n.answers,
    // toc 条目带 slug 化锚点 id（github-slugger，与 Astro 渲染的 h2 id 同实现），t 保留原文用于显示。
    // 提取须跳过 ``` 围栏内的伪标题（如模板示例中的 ## 行）——Astro 渲染时它们不是标题（体检 TOC 失配残留根因）
    toc: (() => {
      const slugger = new GithubSlugger();
      const out = [];
      let inFence = false;
      for (const line of n.body.split("\n")) {
        if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
        if (inFence) continue;
        const m = line.match(/^## (.+)$/);
        if (m) { const t = m[1].trim(); out.push({ t, id: slugger.slug(t) }); }
      }
      return out;
    })(),
  };
  for (const k of Object.keys(front)) if (front[k] === undefined || k === "toc" && !front.toc.length) delete front[k];
  // 自页锚点 [[#节]] 映射：覆盖 H2–H6 全层级，且键同时收录标题原文、去行内标记文本与 slug 后 id。
  // 必须与页面渲染出的 id 同一口径：全文档共用同一个 GithubSlugger（保序、重复标题 -1 去重），
  // 故此处独立于上方只收 H2 的 front.toc（侧栏目录外观不变）。实测全站 1750 个正文标题 id 序列 0 失配。
  const tocAnchors = (() => {
    const slugger = new GithubSlugger();
    const map = new Map();
    let inFence = false;
    for (const line of n.body.split("\n")) {
      if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
      if (inFence) continue;
      const m = line.match(/^#{2,6} +(.+?) *#*$/);
      if (!m) continue;
      const rawText = m[1].trim();
      const plainText = rawText
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/~~([^~]+)~~/g, "$1")
        .replace(/<[^>]+>/g, "")
        .trim();
      const id = slugger.slug(plainText);
      for (const k of [rawText, plainText, id]) if (k && !map.has(k)) map.set(k, id);
    }
    return map;
  })();
  fs.writeFileSync(out, matter.stringify(linkPlainLinks(linkWikiLinks(n.body, n.id, tocAnchors), n.id), front), "utf8");
}

// vault 图片资产 → public（!![[x.png]] 嵌入引用 /vault-assets/）
// 资产级排除：vault/assets 测试残留不进产物（EXCLUDE_FILES 只拦 md，前科 test-video-3s.mp4）
const EXCLUDE_ASSETS = [/^test-/i];
const vaultAssets = path.join(VAULT, "assets");
if (fs.existsSync(vaultAssets)) {
  fs.rmSync(path.join(SITE, "public/vault-assets"), { recursive: true, force: true });
  fs.cpSync(vaultAssets, path.join(SITE, "public/vault-assets"), {
    recursive: true,
    filter: (p) => !EXCLUDE_ASSETS.some((re) => re.test(path.basename(p))),
  });
}

// ---- 用药结构化数据（vault-web 1.4「动态数据编译」同模式）：
// 04-生活常识/用药/_data/*.data.md 的 frontmatter → src/data/meds.json
// _ 前缀目录不作为笔记上站（见 listMarkdown）；数据由 Obsidian 属性面板维护
function compileMeds() {
  const dataDir = path.join(VAULT, "04-生活常识", "用药", "_data");
  if (!fs.existsSync(dataDir)) return null;
  const datasets = [];
  for (const f of fs.readdirSync(dataDir)) {
    if (!f.endsWith(".data.md")) continue;
    const rel = path.relative(VAULT, path.join(dataDir, f)).replaceAll("\\", "/");
    let raw = fs.readFileSync(path.join(dataDir, f), "utf8");
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1); // 剥 BOM，不回写 vault
    let fm;
    try {
      fm = matter(raw).data;
    } catch {
      warn("meds-parse-error", rel, "YAML 解析失败，该数据集跳过");
      continue;
    }
    if (!Array.isArray(fm.drugs) || !fm.drugs.length) {
      warn("meds-invalid", rel, "frontmatter 缺 drugs 数组，该数据集跳过");
      continue;
    }
    datasets.push(fm);
  }
  return datasets.length ? datasets : null;
}
const meds = compileMeds();

fs.writeFileSync(path.join(DATA_OUT, "graph.json"), JSON.stringify({ nodes, edges }));
fs.writeFileSync(path.join(DATA_OUT, "backlinks.json"), JSON.stringify(backlinks));
fs.writeFileSync(path.join(DATA_OUT, "previews.json"), JSON.stringify(previews));

// ---- 相邻问题聚合（G2 研究桌「线索」数据源）：各笔记 ## 相邻问题 段的 wikilink ----
// 红链（库内无同名笔记）= 未点亮的追问（resolved:false），绿链 = 已点亮可直达。
// 段提取跳过 ``` 围栏；同名歧义按 01-知识笔记 优先（与 titleToNote 同一口径）。
let threadsCount = 0;
let threadsOpenCount = 0;
let orphansCount = 0;
{
  const titleToNote = new Map();
  for (const n of notes) {
    const prev = titleToNote.get(n.title);
    if (!prev || (n.id.startsWith("01-知识笔记/") && !prev.id.startsWith("01-知识笔记/"))) titleToNote.set(n.title, n);
  }
  const adjacent = [];
  const seen = new Set();
  for (const n of notes) {
    const sec = n.body.match(/^## 相邻问题\s*\n([\s\S]*?)(?=\n## |\s*$)/m);
    if (!sec) continue;
    let inFence = false;
    const secBody = sec[1].split("\n").filter((l) => { if (/^\s*```/.test(l)) { inFence = !inFence; return false; } return !inFence; }).join("\n");
    for (const m of secBody.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
      const t = m[1].trim();
      if (!t) continue;
      const target = titleToNote.get(t);
      const key = `${n.id}::${t}`;
      if (seen.has(key)) continue;
      seen.add(key);
      adjacent.push({ from: n.title, fromId: n.id, domain: n.domain, question: t, resolved: !!target, targetId: target?.id ?? null });
    }
  }
  fs.writeFileSync(path.join(DATA_OUT, "adjacent.json"), JSON.stringify(adjacent));

  // ---- threads.json（期 9 叙事，总纲 §9.3/§9.5）：「线」= frontmatter questions（样板起步）
  // 与「相邻问题」两源合并；open 优先、按最近活动排序；每条线都带下一步入口（answered→目标笔记，
  // open→最近回应它的笔记），线索页与首页「我最近在追什么」共用这一份真源。----
  const hrefOf = (id) => `${BASE}/notes/${id.split("/").map(encodeURIComponent).join("/")}/`;
  const qmap = new Map();
  for (const n of notes) {
    for (const q of n.questions ?? []) {
      if (!qmap.has(q)) qmap.set(q, []);
      qmap.get(q).push(n);
    }
  }
  const threads = [];
  for (const [qid, list] of qmap) {
    const sorted = list.slice().sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""));
    threads.push({
      id: qid,
      question: qid.replace(/^q-/, ""),
      status: "open",
      source: "frontmatter",
      domains: [...new Set(list.map((n) => n.domain))],
      notes: sorted.map((n) => ({ id: n.id, title: n.title, created: n.created, href: hrefOf(n.id) })),
      nextHref: hrefOf(sorted[0].id),
      lastActivity: sorted[0].created ?? "",
    });
  }
  for (const a of adjacent) {
    threads.push({
      id: `adj::${a.fromId}::${a.question}`,
      question: a.question,
      status: a.resolved ? "answered" : "open",
      source: "相邻问题",
      domains: [a.domain],
      notes: [{ id: a.fromId, title: a.from, created: null, href: hrefOf(a.fromId) }],
      nextHref: a.targetId ? hrefOf(a.targetId) : hrefOf(a.fromId),
      lastActivity: "",
    });
  }
  threads.sort((x, y) => Number(x.status === "open" ? 0 : 1) - Number(y.status === "open" ? 0 : 1) || y.lastActivity.localeCompare(x.lastActivity));
  fs.writeFileSync(path.join(DATA_OUT, "threads.json"), JSON.stringify(threads));

  // ---- orphans.json（§9.5-1 反散乱）：无入链、无问题、无路径、无出处的笔记 ----
  const linkedIn = new Set(edges.map((e) => e.target));
  const orphans = notes
    .filter((n) => !linkedIn.has(n.id) && !(n.questions?.length) && !n.path && !n.derived_from)
    .map((n) => ({ id: n.id, title: n.title, domain: n.domain, created: n.created }));
  fs.writeFileSync(path.join(DATA_OUT, "orphans.json"), JSON.stringify(orphans));
  threadsCount = threads.length;
  threadsOpenCount = threads.filter((t) => t.status === "open").length;
  orphansCount = orphans.length;
}

if (meds) fs.writeFileSync(path.join(DATA_OUT, "meds.json"), JSON.stringify(meds, null, 2));
fs.writeFileSync(path.join(DATA_OUT, "questions.json"), JSON.stringify(questions));
if (progress) fs.writeFileSync(path.join(DATA_OUT, "progress.json"), JSON.stringify(progress));
fs.writeFileSync(
  path.join(DATA_OUT, "stats.json"),
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    notes: notes.length,
    domains: [...new Set(notes.map((n) => n.domain))].length,
    edges: edges.length,
    brokenLinks: broken.length,
    questions: questions.length,
    questionsOpen: questions.filter((q) => q.status === "open").length,
    threads: threadsCount,
    threadsOpen: threadsOpenCount,
    orphans: orphansCount,
    unsupportedDataviews: warnings.filter((w) => w.kind === "unsupported-dataview").length,
  })
);
fs.writeFileSync(path.join(SITE, "pipeline/warnings.json"), JSON.stringify(warnings, null, 2));

// ---- 摘要 ----
console.log(`✅ 管线完成：${notes.length} 篇笔记 / ${nodes.length} 节点 / ${edges.length} 边 / ${questions.length} 问题（${questions.filter((q) => q.status === "open").length} open）/ meds 数据集 ${meds ? meds.length : 0}`);
const byKind = {};
for (const w of warnings) byKind[w.kind] = (byKind[w.kind] ?? 0) + 1;
if (Object.keys(byKind).length) {
  console.log(`⚠️  警告 ${warnings.length} 条：`, byKind);
  console.log("   详见 pipeline/warnings.json");
}
const unsupported = warnings.filter((w) => w.kind === "unsupported-dataview");
if (unsupported.length) {
  // 已知降级（TABLE/TASK 等 v1 不渲染，页面留占位注释）：警告可见但不阻断构建，
  // 否则这批一直存在的降级项会让每次 build 都失败
  console.log(`⚠️  ${unsupported.length} 个 dataview 查询无法重放（已降级为占位，详见 warnings.json）`);
}
