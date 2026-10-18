import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro:content";

// Astro 默认对内容 id 逐段 slug（拉丁字母强制小写、空格转连字符），而管线产出的
// graph.json/backlinks/正文内链全部使用 vault 原始路径，两套 id 不一致时含大写
// 字母的笔记（Transformer架构、DLSS技术、Claude Code 系列等）内链全部 404。
// 这里保持 id = 相对 vault 根的原始路径（去扩展名、正斜杠），全站以管线 id 为准。
const vaultGenerateId = ({ entry, base }: { entry: string; base: URL }) => {
  const file = fileURLToPath(new URL(encodeURI(entry), base));
  return path.relative(fileURLToPath(base), file).replaceAll("\\", "/").replace(/\.md$/, "");
};

// vault 内容集合：由 pipeline/parse-vault.mjs 生成（勿手改 src/content/）
const vault = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/vault", generateId: vaultGenerateId }),
  schema: z.object({
    title: z.string(),
    domain: z.string(),
    originalPath: z.string(),
    tags: z.array(z.string()).default([]),
    aliases: z.array(z.string()).default([]),
    created: z.string().optional(),
    status: z.string().optional(),
    // F12 来源透传（G2）：vault frontmatter 的来源描述与可核验 URL，直传不加工
    source: z.string().optional(),
    source_url: z.string().optional(),
    // 期 9 叙事字段（总纲 §9.3）：全部可选，旧笔记零迁移；threads.json 由管线聚合
    questions: z.array(z.string()).optional(),
    path: z.string().optional(),
    derived_from: z.string().optional(),
    answers: z.string().optional(),
    collection: z.enum(["notes", "annotations"]).default("notes"),
    toc: z.array(z.object({ t: z.string(), id: z.string() })).default([]),
  }),
});

export const collections = { vault };
