#!/usr/bin/env node
// forge-lint.mjs —— 转发到 ui-forge 的静态闸门（长期规划 期 0）
// ui-forge 是维护者本机的插件（E:\ai\ui-forge），CI 不带它，故本包装器属"本地交付闸门"：
// 找不到规则源时明确报错并退出 1，避免"以为跑过了其实没跑"。
// 用法：pnpm lint:forge  |  node pipeline/forge-lint.mjs <路径...>
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const candidates = [
  process.env.UI_FORGE_DIR,
  "E:/ai/ui-forge/ui-forge",
  resolve(process.cwd(), "../ui-forge/ui-forge"),
  resolve(process.cwd(), "../.ui-forge/ui-forge"),
].filter(Boolean);

const found = candidates.find((d) => existsSync(resolve(d, "library/scripts/forge-lint.mjs")));
if (!found) {
  console.error("forge-lint: 未找到 ui-forge。设 UI_FORGE_DIR 指向其 ui-forge 目录，或确认 E:/ai/ui-forge 存在。");
  console.error("候选：\n  " + candidates.join("\n  "));
  process.exit(1);
}
const engine = resolve(found, "library/scripts/forge-lint.mjs");
const targets = process.argv.slice(2);
const args = targets.length ? targets : ["src"];
const r = spawnSync(process.execPath, [engine, ...args], { stdio: "inherit" });
process.exit(r.status ?? 1);
