<!--
Suggested title (choose one, or edit):
Show Your Plugins!｜Tim 3D Studio：在 DSH 里和 Agent 共用同一份实时 3D 文档（精确 NURBS + SubD + Sculta 实体）
Tim 3D Studio｜在 DSH 里和 Agent 共用同一份实时 3D 文档

Paste the content below the horizontal rule into the GitHub Discussions body.
-->

---

> **非官方社区项目。** Tim 3D Studio 由社区独立开发与维护，不代表 DeepSeek 官方，也未经官方审核或背书。本项目基于 wrong-nebula 的 Sculta（GPL-3.0-or-later）构建。
>
> **Unofficial community project.** Independently developed and maintained; not affiliated with or endorsed by DeepSeek. Built on Sculta (GPL-3.0-or-later).
>
> **Update 2026-12-25:** v0.4.0 adds Wish reliability and evidence workflows, editable assemblies, and a render-ready **POV-Ray scene export** with per-export NURBS tessellation. Read the **[practice retrospective](https://github.com/hongxin/tim-3d-studio/blob/main/docs/RETROSPECTIVE.md)** and the [POV-Ray finish guide](https://github.com/hongxin/tim-3d-studio/blob/main/docs/POVRAY.md). / **更新（2026-12-25）**：v0.4.0 增加 Wish 可靠性与证据流程、可编辑装配，以及可渲染的 **POV-Ray 场景导出**与每次导出的 NURBS 细分。见[建模实践复盘](https://github.com/hongxin/tim-3d-studio/blob/main/docs/RETROSPECTIVE.zh-CN.md)与 [POV-Ray 离线收尾](https://github.com/hongxin/tim-3d-studio/blob/main/docs/POVRAY.md)。
>
> **Update 2026-12-19:** v0.3.0 adds **Wish mode** — one-sentence 3D modeling that returns a validated object, render and GLB — plus the seven-object **[Wish it. Hold it.](https://github.com/hongxin/tim-3d-studio/blob/main/docs/WISHES.md)** field report. / **更新（2026-12-19）**：v0.3.0 增加**许愿模式**（一句话建模 → 校验通过的实体、渲染和 GLB），并发布七个对象的[《Wish it. Hold it.》实测报告](https://github.com/hongxin/tim-3d-studio/blob/main/docs/WISHES.md)。
>
> **Update 2026-12-18:** v0.2.0 adds DeepSeek Harness 0.3.0 support; v0.2.1 refreshes the DSH/Node.js requirements; v0.2.2 fixes the DSH 0.3.0 Studio viewport height and makes View all explicit; v0.2.3 keeps the horizontal framing stable when the inspector toggles; v0.2.4 re-fits the full View all framing automatically on inspector open/close. / **更新（2026-12-18）**：v0.2.0 已适配 DeepSeek Harness 0.3.0；v0.2.1 更新了 DSH/Node.js 环境要求说明；v0.2.2 修复了 DSH 0.3.0 下的 3D 造型台视口高度，并显式化了全览；v0.2.3 让检查器开合时的水平取景保持稳定；v0.2.4 在检查器开合时自动恢复完整的全览构图。

**项目：** [github.com/hongxin/tim-3d-studio](https://github.com/hongxin/tim-3d-studio) · **最新版本：** [v0.4.0](https://github.com/hongxin/tim-3d-studio/releases/tag/v0.4.0) · **安装包名：** `tim-harness-3d-modeling` · **许可证：** GPL-3.0-or-later

![Tim 3D Studio — NURBS · SubD · Sculta solids](https://raw.githubusercontent.com/hongxin/tim-3d-studio/main/docs/assets/social-card.png)

我平时用 DSH 做东西时，一直有个别扭的地方：当 Agent 在对话里把模型“做出来”以后，我看不到它、摸不到它，只能等它导出一个文件，再拿到另一个工具里打开。改一个控制点、确认一条接缝、撤销一步——都要跨越对话和模型文件之间的边界。

所以我做了 **Tim 3D Studio**：一个原生 DeepSeek Harness 插件，在「对话」旁放一个 **「3D 造型台」**。Agent 的一次工具调用，与你在视口里的一次拖拽，落在同一份文档的同一个修订上；没有导出/导入，只有一条修订记录和一条撤销历史。

![Tidal Vessel：同一个文档里的精确 NURBS 花瓶、Sculta 底座与铜环](https://raw.githubusercontent.com/hongxin/tim-3d-studio/main/docs/screenshots/hero-vessel-dark.png)

*Tidal Vessel：在同一个文档里的精确 NURBS 花瓶、Sculta 底座和铜环。*

## 它和普通的“AI 生成 3D”有什么不一样

| 常见的 AI 3D 流程 | Tim 3D Studio |
| --- | --- |
| 对话里描述 → 生成脚本 → 导出网格 → 到另一个软件打开 → 想改再重新导入 | 对话里描述 → Studio 里实时看到 → 直接拖控制点 / 检查 / 撤销；Agent 看到的是同一个修订 |
| 能检查的只有离散后的预览 | NURBS 控制网、SubD 控制笼保持可编辑；网格只是派生预览 |
| NURBS、细分、实体建模分散在不同工具 | 三种几何共享同一份文档；NURBS 片体可烘焙成 Sculta 水密实体 |
| Agent 和人的操作各有一本账 | 一条修订记录，一条撤销历史 |

核心是三句话：**同一份文档、同一条历史、同一套工具。**

- 插件给 DSH 提供七个工具：`tim3d_solid`、`tim3d_nurbs`、`tim3d_intent`、`tim3d_subd`、`tim3d_studio`、`tim3d_ddg`、`tim3d_fit`。
- 对话 Agent、浏览器「3D 造型台」、CLI 和 stdio MCP 桥都是同一个 `StudioService` 的客户端。
- 每次成功修改是一个修订、一步撤销；失败的设计（比如不水密的 Sculta 结果）会被严格模式回滚，不会进入文档。

![Chat 与 3D 造型台共用同一份实时文档](https://raw.githubusercontent.com/hongxin/tim-3d-studio/main/docs/community/dsh-showcase/architecture.png)

*在 DSH 里，Chat 和 3D 造型台不是两个程序；它们是同一个服务的两个界面。*

## 三种几何，按你要做的形状选

| 你想做…… | 从……开始 | 为什么 |
| --- | --- | --- |
| 瓶子、冠盖、机翼这类光滑自由曲面 | **精确 NURBS** | 控制网、有理权重、节点是真正的曲面数据；可做解析曲率、接缝分析、轮廓拟合 |
| 叶片、坐垫、有机形体 | **语义 SubD** | Catmull–Clark/Loop 控制笼；显示级别、锐边、半锐边、角点、环线插入、极限探测 |
| 齿轮、支架、外壳、可打印件 | **Sculta 实体** | CSG、倒角、壳体、管道、齿轮、螺纹；严格水密检查；STEP/STL/3MF 等导出 |

三者可以放在同一份文档里。需要布尔 / 加厚 / STEP 时，可以把 NURBS 片体烘焙成水密 Sculta 实体。导出格式包括 GLB、精确 `.3dm`、可渲染的 POV-Ray `.pov` 场景、STEP、STL、OBJ、3MF、SVG 和 PNG；Studio PNG 是交互预览，最终光线跟踪交给外部 POV-Ray。

### NURBS 是这个项目相对于 Sculta 的主要扩展

Sculta 本身是一个很出色的无头多面体建模引擎，但它没有原生的有理 NURBS 曲面层。Tim 3D Studio 在实体引擎之外补上了：

- **构造**：插值网格、共享基放样、RMF 扫掠、精确旋转曲面（有理圆弧，所以圆是精确的）。
- **编辑**：控制点、有理权重、U/V 节点插入；多个操作可以原子提交。
- **检查**：阶数、控制网、节点重数、面积、包围盒、高斯/平均曲率、连续性、接缝闭合、塌缩极点、边界状态。
- **分析**：精确求值上的 G0/G1/G2 接缝图，不依赖网格。
- **拟合**：按多视角正交轮廓拟合 NURBS（或 SubD）。
- **烘焙**：NURBS 片体进 Sculta 实体；源曲面保留、默认隐藏。
- **交换**：`.3dm` 写入真正的 `NurbsSurface`。

如果你只需要一个很小的无头实体引擎、由 Agent 通过 CLI/MCP 完成硬表面任务，直接用 Sculta 更轻、更直接；如果你需要边对话边改、需要 NURBS/SubD、需要人和 Agent 共享历史，Tim 3D Studio 就是为此做的。**它不是 Sculta 的分叉**；实体层仍然是同一个 Sculta 引擎，所以 Sculta-Pipe 和导出格式可以互通。

## 许愿模式：一句话进去，一个校验证过的模型出来

![Tidal Vessel](https://raw.githubusercontent.com/hongxin/tim-3d-studio/main/docs/screenshots/wishes/tidal-vessel.png)

*Tidal Vessel：瓶形来自项目原有的轮廓线研究；不是通用圆肚花瓶。*

v0.3.0 的 quick start 是**许愿语**：写一句日常话，Agent 自己选内核、建模、校验、渲染并导出；不再反复追问尺寸。

七次实测——骰子、魔方、马克杯、LEGO 2×4、Tidal Vessel、小恐龙和 M8×30 螺栓——都在 **[Wish it. Hold it.](https://github.com/hongxin/tim-3d-studio/blob/main/docs/WISHES.md)**：约略评测表、每个愿望的建模结果与截图，以及五条 quick-start 修正。试一句：

```text
帮我做一只《潮汐瓶》——瓶身轮廓用 Tidal Vessel 的剪影，
白瓷釉面，墨色底座和铜环，单位 mm。
```

## 截图

![SubD 控制笼与检查器](https://raw.githubusercontent.com/hongxin/tim-3d-studio/main/docs/screenshots/subd-inspector-level2-light.png)

*SubD 控制笼与检查器：显示级别、锐边、半锐边、角点、极限探测等。*

![1:100 Boeing 777-300ER 外形研究](https://raw.githubusercontent.com/hongxin/tim-3d-studio/main/docs/community/dsh-showcase/boeing-777-showcase.png)

*一个更复杂的例子：1:100 的 777-300ER 外形研究，47 个水密 Sculta 部件，包含 GE90 风格发动机、起落架、客舱窗框、航行灯和防撞灯。这是独立制作的展示模型，不随插件发布，也与 The Boeing Company 无关。*

更多截图和内置研究模型在 [中文 README](https://github.com/hongxin/tim-3d-studio/blob/main/README.zh-CN.md) 和 [English README](https://github.com/hongxin/tim-3d-studio/blob/main/README.md)。

## 安装

要求：DSH 0.3.0-rc.2 及之后的 0.3.x，使用 Web 配置；也支持 DSH 0.2.2-rc.5 至 0.2.x。DSH 0.3.0 需要 Node.js `^24.22.3` 或 `>=26.13.1`。

**预构建包（推荐）：**

```bash
curl -fL -o tim-harness-3d-modeling.tgz \
  https://github.com/hongxin/tim-3d-studio/releases/latest/download/tim-harness-3d-modeling.tgz
dsh plugin --profile web add ./tim-harness-3d-modeling.tgz
```

**从源码：**

```bash
git clone https://github.com/hongxin/tim-3d-studio
cd tim-3d-studio
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

也可以在 DSH 里 **Plugins → Add plugin** 选择本地目录。安装后刷新页面，「3D 造型台」会出现在「对话」旁。无头 DSH 会话同样能拿到七个工具；只有浏览器里的造型台需要 Web 服务。

## 试试

打开「3D 造型台」，空会话里有三个内置研究模型：**极光冠盖**、**潮汐器**、**太阳帆**。也可以直接在对话里输入：

```text
在 3D 造型台里做一片停在山形底座上的叶形薄壳，
叶脉用精确 NURBS 控制网，底座用 Sculta。

把 P[2,2] 控制点抬高 20 mm，然后给我导出一个 .3dm 和一个 GLB。

帮我做一只《潮汐瓶》——瓶身轮廓用 Tidal Vessel 的剪影，白瓷釉面，
墨色底座和铜环，单位 mm。

做一个齿轮箱外壳，有筋有孔，检查 WT=ok NM=0，最后导出 STEP。
```

Agent 的推荐循环是 `tim3d_studio(action="inspect")` → 用合适的内核创建/修改 → 读返回的几何事实 → 有效后再渲染或导出；`tim3d_studio(action="reference", topic="nurbs" | "subd" | "ddg" | "sculta")` 可以按需加载语法参考。

## 当前边界

我尽量把边界说在前面：

- NURBS 是单个未裁剪张量积片体，目前没有 trim curve 编辑；需要裁剪就用 Sculta 布尔/壳体/烘焙。
- `.3dm` 目前仅导出；Sculta 实体写为网格，SubD 写为派生网格；还没有原生导入和 Rhino 往返。
- SubD 有语义控制笼和派生预览，但还不是完整的生产级 SubD 内核；派生网格也还不是 Sculta 实体。
- Coons、直纹面、升阶在 NURBS 内核里有测试覆盖，但尚未通过工具暴露。
- WebGL 视口用标准深度缓冲，没有 polygon offset；在 1:100 这类尺度下，重合/几乎重合的表面可能 z-fight，建模时要把颜色边界做在主体上或留足够间距。
- 不包含模型微调；插件提供的是普通 DSH 工具、实时造型台与 MCP 桥。

## 验证与许可

- 241 个单元/集成测试；CI 跑 typecheck、测试和生产构建。最近的 CI 是绿的。
- 插件运行时不发外部网络请求；Sculta、OpenNURBS/rhino3dm 和 NURBS 内核都在本地。
- GPL-3.0-or-later。实体层基于 Sculta；版权和许可证属于 Sculta 作者，Tim 3D Studio 不重新许可 Sculta。
- [Provenance](https://github.com/hongxin/tim-3d-studio/blob/main/docs/PROVENANCE.md) 记录了来源和许可。

## 最后

如果你想试，最快的路径是上面的两行安装命令。试完之后我很想听听：

- 你拿它做了什么？在 Chat + Studio 之间来回编辑顺不顺手？
- 你更想要哪个下一步：trim curve、SubD 烘焙/实体化、原生导入，还是更好的 STEP/装配导出？
- 有没有哪个“看起来该能拖”的地方不顺手，或者哪个 Agent 工具的描述需要改？

欢迎在评论里说，也欢迎直接开 Issue。这个项目还很早期，真实的用法和反馈比 star 更有用。

---

### English summary

Tim 3D Studio is a native DeepSeek Harness plugin that adds a live **3D Studio** tab next to Chat and seven agent tools, including a versioned design-intent ledger and preflight gate. Both the chat agent and the browser Studio edit the same document, the same revision and the same undo history.

- Three geometry kernels: exact NURBS, semantic Catmull–Clark/Loop subdivision, and Sculta watertight solids.
- Versioned design intents: named NURBS features, exact probes and a preflight gate that keeps approved boundaries from changing as geometry side effects; see the [Asteria 60 replay](https://github.com/hongxin/tim-3d-studio/blob/main/docs/INTENTS.md).
- Nine exports: GLB, exact Rhino `.3dm`, render-ready POV-Ray `.pov`, STEP, STL, OBJ, 3MF, SVG, PNG.
- Built-in studies, a shared inspector/history, an embedded skill, a stdio MCP bridge and a headless CLI.
- Wish mode: one plain-language sentence to a validated object, render and GLB; see the [seven-object field report](https://github.com/hongxin/tim-3d-studio/blob/main/docs/WISHES.md).
- Local-first JSON document; no external network requests at runtime.
- GPL-3.0-or-later; built on Sculta, not a fork.

Repo: [github.com/hongxin/tim-3d-studio](https://github.com/hongxin/tim-3d-studio) · Release: [v0.4.0](https://github.com/hongxin/tim-3d-studio/releases/tag/v0.4.0) · Docs: [English](https://github.com/hongxin/tim-3d-studio/blob/main/README.md) / [简体中文](https://github.com/hongxin/tim-3d-studio/blob/main/README.zh-CN.md)
