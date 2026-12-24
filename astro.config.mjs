import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import icon from "astro-icon";
import sitemap from "@astrojs/sitemap";
import {
  transformerNotationDiff,
  transformerNotationHighlight,
  transformerNotationFocus,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";

// 发布目标：GitHub Pages 项目站 https://baiolun.github.io/kb-site/
// base 无尾斜杠：import.meta.env.BASE_URL 返回 "/kb-site"
const site = "https://baiolun.github.io";
const base = "/kb-site";

export default defineConfig({
  site,
  base,
  output: "static",
  // 领域页转正（U2）+ 归档并入书架（U4）：旧路由显式重定向（不静默改 URL）。
  // 注意：static 模式下 Astro 不给重定向目标自动加 base（meta refresh 原样输出），须手动带上。
  redirects: {
    "/pilot/finance": `${base}/domains/金融基础/`,
    "/pilot/llm": `${base}/domains/大模型/`,
    "/archive": `${base}/shelf/`,
  },
  // 工作台服务登记表按 127.0.0.1:4321 探活：钉死端口与 host（不钉 host 会绑 ::1 探不到）
  server: { port: 4321, host: "127.0.0.1" },
  integrations: [react(), icon(), sitemap()],
  // Astro 自带的开发工具条（页面底部浮动胶囊，仅 dev 模式存在）默认开启；
  // 维护者不需要，关闭。构建产物与线上站点本就不含它。
  devToolbar: { enabled: false },
  markdown: {
    // Keep TeX primes and straight quotes intact for the formula and diagram renderers.
    smartypants: false,
    shikiConfig: {
      // expression-toolbox §5：Shiki 注释标注（[!code highlight]/[!code ++]/[!code word:x]）。
      // 标注只是注释，Obsidian 源文件无损（vault 语义层允许）；配套 CSS 在 src/styles/global.css。
      transformers: [
        transformerNotationDiff(),
        transformerNotationHighlight(),
        transformerNotationFocus(),
        transformerNotationWordHighlight(),
      ],
    },
  },
});
