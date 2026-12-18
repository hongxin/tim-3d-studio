# Tim 3D Studio

**面向 DeepSeek Harness 的 AI 原生三维造型台：精确有理 NURBS、语义化 Catmull–Clark/Loop 细分曲面与 Sculta 水密实体，共享同一份实时文档，由对话中的 Agent 与浏览器中的「3D 造型台」共同编辑。**

[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-6f42c1.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 22.19](https://img.shields.io/badge/node-%E2%89%A522.19-3c873a.svg)](https://nodejs.org/)
[![CI](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml)

[English](README.md) | 简体中文

![Tim 3D Studio 中的 Tidal Vessel 研究模型：精确有理 NURBS 花瓶、Sculta 底座与铜环](docs/screenshots/hero-vessel-dark.png)

## 它是什么

Tim 3D Studio 是原生 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）插件，不是独立的桌面软件。它在 **对话** 旁增加一个 **3D 造型台** 标签页，并提供六个 Agent 工具。DeepSeek 的一次工具调用，与你在视口里的一次拖拽，落在同一份文档的同一个修订上，共享同一条撤销历史。

这份文档同时容纳三种几何来源：

- **精确有理 NURBS**：曲面始终保存为控制网、有理权重与节点，而不是预览网格。支持插值网格、放样、旋转最小化标架扫掠、精确旋转曲面；可编辑控制点与权重、插入节点、检查曲率与连续性、解析分析接缝、拟合轮廓，并烘焙为实体。
- **语义化细分曲面**：Catmull–Clark 或 Loop 控制笼，带显示级别、锐边/半锐边标签、角点、逐顶点极限探测、控制笼细分与环线插入。光滑网格始终是派生结果，控制笼才是源数据。
- **Sculta 水密实体**：[Sculta](https://github.com/wrong-nebula/sculta)（前身 Forma）的事务式实体程序，支持 CSG、倒角、壳体、管道、齿轮、螺纹及 CAD/打印导出。需要布尔、加厚或 STEP 时，可以把 NURBS 片体烘焙为 Sculta 实体。

安装包名是 `tim-harness-3d-modeling`，产品与仓库名为 **Tim 3D Studio**。

## 核心亮点

- **为 DeepSeek Harness 而设计。** 六个工具（`tim3d_solid`、`tim3d_nurbs`、`tim3d_subd`、`tim3d_studio`、`tim3d_ddg`、`tim3d_fit`）、在宿主提供 skills 服务时注册的 `tim-3d-modeling` 技能、按需加载的语法参考，以及同时支撑 Agent 和浏览器同一份文档的共享服务。
- **比纯无头流程更直接。** 在对话旁打开「3D 造型台」，即可实时看到同一份文档在变化；拖动 NURBS 控制点、切换等参线或曲率着色、点选对象、检查几何、回放共享历史，全程无需导出再导入。
- **真正的 NURBS，而不是网格逼近。** Cox–de Boor 求值、精确有理导数、Boehm 节点插入、共享基放样、RMF 扫掠、旋转曲面上的精确有理圆弧、Gauss–Legendre 面积积分，以及解析的高斯/平均曲率。详见 [NURBS 建模笔记](docs/NURBS.md)。
- **可检查的几何诊断。** `tim3d_ddg` 在派生网格上报告拓扑、亏格、三角形质量、离散曲率、cotan Laplace 残差、边界接缝、边界到曲面间隙，以及可选的实体包含采样。`tim3d_nurbs(action="analyze")` 则直接使用精确求值，报告参数域/权重事实与解析 G0/G1/G2 接缝关系。
- **轮廓拟合。** `tim3d_fit` 使用解析梯度与 L-BFGS，把实时 NURBS 控制网（以及可选的、不以锚点为基准的权重）或 SubD 控制笼拟合到正交轮廓目标。默认只试算；`apply=true` 才提交为一个可撤销修订。
- **一步事务。** 每次成功修改都是一个修订、一个撤销步骤。Sculta 程序失败会自动回滚；严格模式会拒绝非水密结果进入文档。
- **本地优先。** 文档默认以 JSON 保存在本机；浏览器只访问同源 `/tim3d/*` 路由并携带自定义客户端头；插件在运行时不发起外部网络请求。
- **一套工具，多种客户端。** 这六个工具也通过 stdio MCP 暴露给其他 MCP 客户端。

## 与 Sculta 的关系

Tim 3D Studio 建立在 Sculta 之上，但不是 Sculta 仓库的分叉。[Sculta](https://github.com/wrong-nebula/sculta)（前身 Forma）是由 wrong-nebula 开发的纯 Rust 无头多面体建模引擎，提供 CLI、WASM、npm 包与 MCP 服务。Tim 3D Studio 把已发布的 `sculta-3d` 包集成为实体内核，并在其上增加一层专为 DSH 设计的交互工作台。

| | Sculta | Tim 3D Studio |
| --- | --- | --- |
| 主要形态 | 无头多面体引擎、CLI、WASM、MCP | DSH 组合包：对话工具 + 浏览器「3D 造型台」 |
| NURBS | 多面体内核；没有原生有理 NURBS 曲面层 | 精确有理 NURBS 曲面：控制网、权重、节点、曲率、解析接缝分析、轮廓拟合 |
| 细分 | 实体内核中的 Catmull–Clark `subsurf`（支持锐边） | 原生语义化 Catmull–Clark/Loop 控制笼：显示级别、锐边、半锐边、角点、极限探测、环线插入 |
| 人的交互 | 渲染与脚本；没有与 Agent 共享的实时视口 | 可拖动 NURBS 控制点、检查器、曲率着色、等参线，以及与 Agent 共享的历史 |
| Agent 接入 | CLI、npm/WASM、MCP | DSH 宿主插件（六个工具 + 内嵌技能）与同一个 stdio MCP 桥 |
| 许可证 | GPL-3.0-or-later | GPL-3.0-or-later（组合作品；见[来源与许可](docs/PROVENANCE.md)） |

如果任务只是由 Agent 无头完成硬表面建模，Sculta 的 CLI/MCP 更直接、更轻。若希望边对话边观察、边拖动、边修改，并且需要精确的自由曲面，共享的造型台与原生 NURBS 层就是 Tim 3D Studio 的价值所在。实体层仍然是同一个 Sculta 引擎，因此模型可以沿着相同的 Sculta-Pipe 语言与导出格式在两种使用方式之间迁移。

Sculta 依据其 GPL-3.0-or-later 许可证使用。Sculta 的版权仍归其作者与贡献者；Tim 3D Studio 不会重新许可 Sculta。完整记录见[来源与许可](docs/PROVENANCE.md)。

## 快速开始

环境要求：

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `>=0.2.2-rc.5 <0.3.0`，使用 **Web** 配置（「3D 造型台」标签页是 Web 客户端扩展）
- Node.js `>=22.19`（仅在从源码构建时需要）

### 安装预构建发行包

从 [Releases](https://github.com/hongxin/tim-3d-studio/releases/latest) 下载 `tim-harness-3d-modeling.tgz`，安装到 Web 配置：

```bash
dsh plugin --profile web add ./tim-harness-3d-modeling.tgz
```

预构建包已经包含 `lib/`、`bin/`、`src/` 与各项声明文件，本机无需再构建。若想直接从 GitHub 源码安装，可执行 `dsh plugin --profile web add github:hongxin/tim-3d-studio`；pnpm 会要求你允许该包的 `prepare` 构建脚本。使用发行包可免去这项额外授权。

### 从本地检出安装

```bash
git clone https://github.com/hongxin/tim-3d-studio
cd tim-3d-studio
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

也可以在 DSH 界面里通过 **Plugins → Add plugin** 选择本地目录。安装后刷新 DSH 页面。「3D 造型台」标签页会出现在「对话」旁，宿主工具与可选的内嵌技能会在当前配置中生效。

无头 DSH 会话同样可以使用六个工具；只有浏览器里的造型台需要 Web 服务。

会话与导出默认位于 `~/.tim-3d-studio/sessions` 和 `~/.tim-3d-studio/exports`，可用 `TIM3D_STATE_DIR`、`TIM3D_EXPORT_DIR` 覆盖。

## 试一试

打开「3D 造型台」。空会话里可以选择 **极光冠盖**、**潮汐器** 或 **太阳帆**，也可以直接在对话里描述：

```text
在 3D 造型台里做一片停在山形底座上的叶形薄壳，叶脉用精确 NURBS 控制网，底座用 Sculta。
把 P[2,2] 控制点抬高 20 mm，然后给我导出一个 .3dm 和一个 GLB。
做一个齿轮箱外壳，有筋有孔，检查 WT=ok NM=0，最后导出 STEP。
```

推荐的 Agent 循环是：`tim3d_studio(action="inspect")` → 用合适的内核创建或修改 → 阅读返回的几何事实 → 确认有效后再渲染或导出。`tim3d_studio(action="reference", topic="nurbs" | "subd" | "ddg" | "sculta")` 可按需加载内置语法参考。

### 工具

| 工具 | 用途 |
| --- | --- |
| `tim3d_solid` | 执行一段事务式 Sculta-Pipe 程序：水密实体、CSG、倒角、壳体、管道、齿轮、螺纹与材质。`strict` 模式会回滚非水密结果。 |
| `tim3d_nurbs` | 创建精确有理 NURBS 曲面（`grid`、`loft`、`sweep`、`revolve`），检查、编辑控制点/权重/节点/材质、删除、烘焙为 Sculta 实体，或执行只读的解析工艺分析。 |
| `tim3d_subd` | 创建、检查、编辑或删除语义化 Catmull–Clark/Loop 控制笼：控制点、显示级别、锐边、半锐边、角点、控制笼细分、环线插入与极限探测。 |
| `tim3d_studio` | 检查实时场景、加载语法参考、渲染、导出、撤销/重做或重置。 |
| `tim3d_ddg` | 对 Sculta 部件、焊接后的 NURBS 网格与派生的 SubD 网格执行只读的网格/DDG 诊断。 |
| `tim3d_fit` | 把实时 NURBS 曲面或 SubD 控制笼拟合到正交轮廓目标；默认只试算，`apply=true` 才提交。 |

所有工具与浏览器造型台共享同一份文档、同一个服务。每次修改都是一个修订、一个撤销步骤。

## NURBS 建模层

相对于 Sculta 的多面体内核，NURBS 是 Tim 3D Studio 主要的建模扩充，而且它是一种精确的曲面表示，不是网格导入/导出的包装。

- **构造**：点网格插值、共享基截面放样、旋转最小化标架扫掠，以及绕 +Z 的精确旋转曲面。旋转使用有理二次圆弧，圆是精确的。
- **编辑**：按索引编辑控制点、正有理权重、在 U 或 V 方向精确插入节点、材质与可见性。多个操作可以一次原子提交。
- **检查**：阶数、控制网规模、节点重数、有理权重范围、面积、包围盒、高斯曲率 K 与平均曲率 H、连续性、接缝闭合、塌缩极点、退化采样与边界状态。
- **分析**：`tim3d_nurbs(action="analyze")` 计算逐曲面的参数域事实，以及跨曲面接缝图：对称 G0 间隙、定向与切平面 G1 角度，以及在 G0/G1 通过后计算的 G2 方向法曲率失配。它使用精确求值，不依赖网格。
- **拟合**：`tim3d_fit` 把 NURBS 控制点与可选的非锚点有理权重（或 SubD 控制笼）拉向多视角正交轮廓目标。
- **烘焙**：开放片体的焊接网格会被加厚，闭合片体直接加载；结果是水密 Sculta 部件，NURBS 源仍保留在文档中（默认隐藏）。
- **精确交换**：`.3dm` 写入 `NurbsSurface` 对象（以及实体与派生 SubD 网格）；GLB 携带离散后的显示几何。

内核已经包含升阶、Coons 曲面与直纹面构造，并有测试覆盖，但目前尚未通过 `tim3d_nurbs` 动作暴露。NURBS 曲面是单个未裁剪张量积片体；需要裁剪实体时请使用 Sculta 布尔、壳体或烘焙。

表示方式、工具参数、分析语义与限制详见 [NURBS 建模笔记](docs/NURBS.md)（英文）。

## 使用「3D 造型台」

右侧检查器有三个标签页：

- **对象**：NURBS 曲面、SubD 控制笼与 Sculta 实体；可见性与对象事实。
- **曲面**：生成器、阶数、控制网、面积、包围盒、接缝/边界状态、高斯曲率 K 与平均曲率 H 范围、材质、控制点编辑、烘焙与删除。
- **历史**：来自人和 Agent 的共享修订日志。

工具栏提供撤销/重做、适配视图、视角预设、控制网、等参线、曲率着色、导出与检查器开关。导出格式：GLB、精确保留 NURBS 的 Rhino `.3dm`、PNG、STEP、STL、OBJ、3MF 与 SVG。GLB 和 `.3dm` 可以携带自由曲面；只含实体的格式需要先隐藏或烘焙可见的 NURBS/SubD。

| 空造型台 | SubD 检查器 |
| --- | --- |
| ![空造型台](docs/screenshots/empty-light.png) | ![SubD 检查器](docs/screenshots/subd-inspector-level2-light.png) |

| Quiet Leaf 研究模型（NURBS + Sculta） | Tidal Vessel 研究模型 |
| --- | --- |
| ![Quiet Leaf](docs/screenshots/live-quiet-leaf-dark.png) | ![Tidal Vessel](docs/screenshots/hero-vessel-dark.png) |

## MCP 桥

同样六个工具也通过 stdio MCP 服务（换行分隔的 JSON-RPC 2.0）暴露，复用同一个 `StudioService` 与文档。它支持 `initialize`、`notifications/initialized`、`tools/list` 与 `tools/call`；诊断写 stderr，协议写 stdout。

该桥在运行时导入 DSH 的工具定义 API。插件运行在 DSH 配置中时，由宿主提供这个 peer 依赖；在 DSH 之外使用时，请安装匹配版本的 `@deepseek-ai/dsh-tools`，或在源码检出中运行（它是本项目的开发依赖）。

```bash
npm run build
node bin/tim3d-mcp.mjs --help
node bin/tim3d-mcp.mjs --version
```

客户端配置示例：

```json
{
  "mcpServers": {
    "tim3d": {
      "command": "node",
      "args": ["/absolute/path/to/tim-3d-studio/bin/tim3d-mcp.mjs"],
      "cwd": "/absolute/path/to/tim-3d-studio",
      "env": {
        "TIM3D_STATE_DIR": "/absolute/path/to/state",
        "TIM3D_EXPORT_DIR": "/absolute/path/to/exports",
        "TIM3D_MCP_SESSION": "default"
      }
    }
  }
}
```

桥参数：`--session`、`--state-dir`、`--export-dir`、`--help`、`--version`。等价环境变量：`TIM3D_MCP_SESSION`、`TIM3D_STATE_DIR`、`TIM3D_EXPORT_DIR`。

## 命令行

同一个服务与持久化文档也驱动一个无头 CLI：

```bash
node bin/tim3d.mjs demo vessel
node bin/tim3d.mjs demo aurora --format glb --out ./aurora.glb
node bin/tim3d.mjs demo vessel --format 3dm --out ./vessel.3dm
node bin/tim3d.mjs inspect cli-vessel
node bin/tim3d.mjs bake cli-vessel tidal_vessel
node bin/tim3d.mjs export cli-vessel --format step --out ./vessel.step
node bin/tim3d.mjs render cli-vessel --out ./vessel.png --view iso --size 1600
node bin/tim3d.mjs sessions
```

完整命令见 `node bin/tim3d.mjs help`。状态默认保存在 `~/.tim-3d-studio/sessions`；可用 `--state-dir`/`--export-dir` 或上述环境变量覆盖。

## 开发

```bash
npm ci
npm run typecheck
npm test          # 本发行版共 150 个单元/集成测试
npm run build
npm run test:ui   # 用 Playwright 驱动真实 StudioView 与 /tim3d/* 协议
npm run studio    # 构建并启动开发用 QA 服务
```

`test:ui` 需要 Chrome/Chromium 或 Playwright 自带浏览器（`npx playwright install chromium`）。CI 执行类型检查、测试与生产构建。

源码布局：

- `src/core/`：与平台无关的文档、NURBS、SubD、Sculta 适配器、几何、DDG、可微几何与 Studio 核心服务。
- `src/service/`：文档持久化、引擎与服务门面的 Node 适配器。
- `src/host/`：DSH 工具定义与 `/tim3d/*` 浏览器路由。
- `src/client/`：浏览器造型台视图、WebGL 渲染器与检查器。
- `src/mcp/`、`src/cli/`：无头入口。
- `tests/`：单元、集成、梯度、几何与浏览器冒烟测试。
- `docs/`：架构、NURBS、来源与许可、插件详情图与截图。

运行时拓扑、文档模型、事务与内核边界见[架构](docs/ARCHITECTURE.md)（英文）。

## 边界与限制

- NURBS 曲面是单个未裁剪张量积片体。目前没有裁剪曲线编辑；需要裁剪实体时使用 Sculta 布尔、壳体或烘焙。
- `.3dm` 仅支持导出。Sculta 实体写入为网格，而不是参数化 B-rep；SubD 写入为派生网格。尚未实现原生导入与 Rhino 往返。
- SubD 是带派生预览的语义化控制笼，尚不是完整的生产级 SubD 内核。界面内的控制点与锐边编辑、开放带标签控制笼的极限预览，以及部分边界/标签交互仍不完整；`tim3d_subd` 可以编辑控制点与标签。
- Coons 曲面、直纹面与升阶已在 NURBS 内核中实现，但尚未通过 `tim3d_nurbs` 工具暴露。
- 烘焙使用离散化。很厚或强烈扭曲的片体可能自交；请减小厚度。
- DDG 诊断运行在派生三角形网格上，结果依赖离散精度。NURBS 工艺分析是精确曲率/接缝的路径。
- 轮廓拟合是在给定目标附近的局部优化。在一次运行中，轮廓边集合、可见性符号与最近目标分配会被固定；它不是渲染器，也不恢复任意拓扑。
- 不包含针对具体模型的微调。插件提供普通的 DSH 工具、实时造型台与 MCP 桥。

## 数据与安全

- 造型台文档是保存在配置状态目录中的 JSON；导出位于导出目录或调用者指定的路径。用 `TIM3D_STATE_DIR`、`TIM3D_EXPORT_DIR` 移动默认位置。
- 同一个状态目录/会话同一时间只应由一个进程拥有。DSH 宿主、CLI 与 MCP 桥在内存中缓存文档，不合并并发写入。
- 浏览器路由要求自定义 `x-tim3d-client` 请求头并检查请求来源。跨域简单请求无法设置该请求头，路由也不响应 CORS 预检。
- 插件在运行时不发起外部网络请求。Sculta、OpenNURBS/rhino3dm 与 NURBS 内核都在本地运行；MCP 桥只通过 stdio 与父进程通信。
- 插件把 CSS 限定在 `.tim3d-root` 下，不修改宿主界面中其视图之外的部分。

## 许可证、来源与致谢

**GNU General Public License v3.0 或更高版本（GPL-3.0-or-later）。** 完整许可证文本见 [LICENSE](LICENSE)。版权与第三方声明见 [NOTICE.md](NOTICE.md) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；详细来源记录见[来源与许可](docs/PROVENANCE.md)。

Tim 3D Studio 受 [Sculta](https://github.com/wrong-nebula/sculta)（前身 Forma）启发，并建立在其上。Sculta 以 GPL-3.0-or-later 发布；Tim 3D Studio 是组合作品，因此以同一许可证发布。Sculta 的版权与许可证仍归其作者所有。本项目是独立作品，未获得 wrong-nebula、DeepSeek、Robert McNeel & Associates 或浙江大学的背书，也不隶属于这些机构。

感谢：

- **wrong-nebula / Sculta**：实体层所依赖的多面体引擎、Sculta-Pipe、渲染器与实体导出设施。
- **Robert McNeel & Associates / OpenNURBS / rhino3dm**：`.3dm` 导出路径。
- **three.js**：WebGL 视口渲染器。
- **DeepSeek Harness**：本项目扩展的插件、工具、技能与会话架构。
- **浙江大学计算机图形学课程资料**：NURBS 实现时的交叉核对参考。Tim 3D Studio 是独立项目，不是浙江大学的官方产品。

## 文档

- [架构](docs/ARCHITECTURE.md)（英文）：运行时拓扑、文档模型、事务、NURBS/SubD 内核、Sculta 集成、传输与导出。
- [NURBS 建模笔记](docs/NURBS.md)（英文）：表示方式、构造、编辑、分析、拟合与烘焙。
- [来源与许可](docs/PROVENANCE.md)（英文）：哪些是原创、哪些来自 Sculta 及其他项目，以及许可证之间如何衔接。
- [变更记录](CHANGELOG.md)（英文）：发行历史。
- [贡献指南](CONTRIBUTING.md)（英文）：开发流程与贡献的许可安排。
- [安全策略](SECURITY.md)（英文）：如何报告漏洞。
- [第三方声明](THIRD_PARTY_NOTICES.md)：依赖版本与许可证文本。
- [插件详情图](docs/DETAIL.zh.md) / [English](docs/DETAIL.md)：安装后插件详情页的配图。
