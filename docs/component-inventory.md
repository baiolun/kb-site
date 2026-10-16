# 组件清单表（长期规划期 2 产物 · 2026-10-16）

> 规则：**同类控件全站只有一种形态**。本体一律在 `src/styles/desk-ui.css`，只消费 `src/styles/tokens.css` 的
> L1 骨架 / L2 语义名；兼容别名（`--blue/--paper/--muted/--dur-fast…`）仅供 notes/meds/批注浮窗等
> 存量消费，**新组件与新改动禁用别名**。页面样式文件（desk.css/reading.css/pack css）只放布局与页面特异性。

## 一、控件本体（壳层唯一形态）

| 组件 | 类名 | 形态规格 | 消费 token | 使用处 |
|---|---|---|---|---|
| 主操作钮 | `.ink-button` | 43px 高墨蓝底、圆角 r-sm、按压 .97 | `--brand/-strong/--surface/--r-sm` | 桌面卡、空态、线索动作 |
| 次操作钮 | `.text-button` | 11px 文字+图标 | `--brand` | 返回/次要动作 |
| 图标圆钮 | `.round-button` | 40px 圆形栅格居中 | `--brand-soft` hover | 顶栏工具位、弹层关闭 |
| 胶囊 chip | `.chip` | 30px 高胶囊、1px 边、hover 染品牌色、按压 .98 | `--line/--ink-3/--brand` | 线索切换、learn 打卡、时长胶囊 |
| 下划线输入场 | `.field` | 1px `--line-strong` 下划线、聚焦品牌线+1px 加强、内含 16px 图标 | `--line-strong/--brand/--ink-3` | 搜索弹层、书架筛选 |
| 弹层 | `.free-dialog` | 620px 纸卡 r-lg + sh-3、backdrop overlay、原点落下入场 | `--surface/--line/--r-lg/--sh-3/--overlay` | 全站唯一弹层语言 |
| 列表行卡 | `.paper-row` | 纸面行卡 r-md、hover 上浮+领域色描边（`--row-c`） | `--surface/--line/--r-md/--sh-1` | 标签页 |
| 空态（块） | `.free-empty` | 70px 留白、22px 标题+弱说明+动作 | `--ink-3` | 书架空态 |
| 空态（行内） | `.empty`（页内同值） | 13px 弱说明+品牌色链接 | `--ink-3/--brand` | learn 三卡 |
| 面包屑 | `.crumb` | 12px 弱色动线、`›` 分隔、当前项加重 | `--ink-3/--line/--w-aux` | page-shell 页 |
| 顶栏 | `.studio-header` | 64px 粘顶画布色、书脊标 brand+暖橙、胶囊导航+滑动指示器 | `--canvas/--surface/--brand/--warm/--ink/--dur-pop` | 全站 |
| 卡片语言 | （通用） | 微染渐变（`--card-tint 11%/6%`）+ 1px 领域边 + `--sh-1/2/3` + r-lg/md | `--card-tint*/--sh-*/--r-*` | book-tile/shelf-book/thread-board/paper-card/open-paper |

## 二、消费矩阵（谁用什么）

| 页面 | 样式文件 | 控件来源 |
|---|---|---|
| 首页三视图 | `components/desk/desk.css` | 壳层全部 + 页级布局 |
| learn | `learn.astro` scoped | `.paper-card`（卡片语言）、`.chip`、`.empty` |
| tags | `[tag].astro` | `.crumb/.domain-head/.paper-row` |
| domains 默认 pack | `styles/pilot/board.css + pack-plain.css` | 板书骨架（期 5 对齐环境卡） |
| domains 结构 pack | `packs/*.astro + pack-finance/llm.css` | 板书骨架 + 领域材质（期 5） |
| notes 阅读纸 | `styles/reading.css` | 阅读纸 chrome（期 4 重塑） |
| graph 星图 | `GraphView.tsx` 内联 | 暗舞台独立形态（期 8 收敛） |
| meds | `meds/antihistamines.astro` 内联 | 独立项目气质（微调清单，不动） |

## 三、已知待统一（后续期处理）

1. `pv-crumb`（领域页 ←动线）与 `.crumb`（页内 ›动线）并存——视觉已同语言，动线结构归属期 4 导航统一。
2. `board.css` 控件（pv-go 等）仍消费别名 + 15 处 b9 硬编码时长——期 5 retokenize、期 6 清债。
3. 阅读 dock 的按钮形态——期 4 拆遮挡时对齐控件语言。
4. 星图节点/hover——期 8。
