# Tim 3D Studio

**面向 DeepSeek Harness 的 AI 原生三维造型台。** 一块由你与对话 Agent 共享的实时造型台，支持精确 NURBS、语义细分与 Sculta 水密实体。

[![Release](https://img.shields.io/github/v/release/hongxin/tim-3d-studio?label=release)](https://github.com/hongxin/tim-3d-studio/releases/latest)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-6f42c1.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 22.19](https://img.shields.io/badge/node-%E2%89%A522.19-3c873a.svg)](https://nodejs.org/)
[![CI](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml)

[English](README.md) | 简体中文

<p align="center">
  <img src="docs/screenshots/hero-vessel-dark.png" alt="Tim 3D Studio 中的 Tidal Vessel 研究模型：精确 NURBS 花瓶、Sculta 底座与铜环" width="100%" />
</p>

<p align="center"><strong>左侧对话，右侧 3D 造型台。同一个修订，同一条撤销历史。</strong></p>

Tim 3D Studio 是原生 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）插件，而非独立的桌面应用。它在「对话」旁增加一个「3D 造型台」标签页，并提供七个 Agent 工具。对话 Agent 的一次工具调用，与浏览器造型台里的一次拖拽，落在同一份文档的同一个修订上；每次成功修改，对双方都是一步撤销。文档还可以携带版本化的**设计意图**：具名特征、精确探针和带批准记录的提交前预检门禁。

| 一览 | 对你意味着什么 |
| --- | --- |
| **3** 种几何内核 | 精确 NURBS 曲面、语义细分控制笼与 Sculta 水密实体 |
| **7** 个 Agent 工具 | 实体、NURBS、设计意图、SubD、造型台、诊断与轮廓拟合 |
| **9** 种导出格式 | GLB、精确 Rhino `.3dm`、可渲染的 POV-Ray `.pov` 场景、STEP、STL、OBJ、3MF、SVG 与 PNG |
| **1** 份共享文档 | 你与 Agent 共用一条修订记录和一条撤销历史 |
| **0** 次导出/导入往返 | Agent 与你的视口编辑同一份实时文档 |
| **250** 个测试 | CI 执行类型检查、单元/集成测试与生产构建（v0.4.0） |
| **0** 次运行期网络请求 | DSH 工具、造型台与所有几何内核都在本地运行 |

**快速链接：** [许愿模式](docs/WISHES.zh.md) · [实践复盘](docs/RETROSPECTIVE.zh-CN.md) · [设计意图层](docs/INTENTS.md) · [快速开始](#quick-start) · [试一试](#try-it) · [为什么它不一样](#why-it-is-different) · [选择你的几何](#pick-your-geometry) · [NURBS](#nurbs-the-main-extension) · [对比 Sculta](#tim-3d-studio-and-sculta) · [Agent 工具与 MCP](#for-agents-and-other-clients) · [文档](#documentation)

## 许愿模式

**一句话进去，一个校验过的模型出来。** 不需要 3D 基础。把下面任一句粘进对话，Agent 自己选内核、建模、校验、渲染并导出。除 Tidal Vessel 外都是一次许愿的实测结果；Tidal Vessel 是轮廓线参考。

产品级许愿从类别契约开始：先调用 `tim3d_studio(action="reference", topic="wish")`，里面是地标、毛绒、机械、器物与通用道具的默认值和填空模板。建模结束后调用 `tim3d_studio(action="check", category=...)`，用只读的 WishCheck 检查文档级交付：水密/流形实体、连通分量、可见自由曲面、单位、可选尺寸目标、近似布尔、仅实体就绪状态、声明的收尾阶段（`studio` / `external` / `mixed`），以及可选的 render、多视角与 export 文件证据及新鲜度；它也可以写出一份 JSON manifest。Studio 会给 quad/turnaround 复核图写入内嵌视图计划——有序视角、标签、文档修订与绑定计划和像素的 SHA-256 摘要——WishCheck 在能读取 PNG 时验证它；计划匹配当前文档时还会重渲染并比较像素。数据集 v2.1 要求带标签的 F/R/B/L turnaround。WishCheck 不判断像不像、构图好坏或渲染收尾是否真的在 GLB 里——那些仍要看 3/4 渲染图。多部件装配可直接使用 Sculta 原生的 `group()`、`inst()`、`array`/`pattern_*` 与变换，配方见 `tim3d_studio reference topic="assembly"`；`inspect`、对象面板与 WishCheck 会展示分组与共享网格，纯实体 GLB 导出会保留该层级。分组结构可用 `setSolidGroup`（基础实体）、`renameGroup`（基础实体与字面量 `inst()` 实例节点）、`setGroupPivot` 与 `moveInstances` 编辑，分组子树还可平移、旋转或缩放，也可在检查器中操作。固定的 14 例基准、证据汇总工具与完整的 v2.1 洁净室基线见 [许愿评测](docs/wish-eval/README.zh-CN.md)。完整的类别契约、本切片与下一步计划见[许愿可靠性计划](docs/WISH_RELIABILITY.zh.md)。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/lego-2x4.png" alt="LEGO 2×4 积木" width="100%" />
      <br /><strong>“帮我拼一个 LEGO 2×4 积木，尽量逼真，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一座 31.8 mm 的 LEGO 2×4 积木</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/mochi-dino.png" alt="麻薯小恐龙" width="100%" />
      <br /><strong>“帮我捏一只圆润的小恐龙玩具，哑光塑料，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一只掌心大的哑光小玩具</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/teddy-bear.png" alt="奶油色泰迪熊玩偶" width="100%" />
      <br /><strong>“帮我做一只奶油色泰迪熊玩偶：坐姿，圆耳朵、圆肚皮、短手短脚，短毛绒质感，深棕色鼻子和眼睛，像真实毛绒玩具，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一只坐着的奶油色泰迪熊</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/cream-bunny.png" alt="奶油白小兔玩偶" width="100%" />
      <br /><strong>“帮我做一只奶油白小兔玩偶：坐姿，长耳朵、圆肚皮、短手短脚，短毛绒质感，粉色鼻子，像真实毛绒玩具，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一只长耳朵的奶油白小兔</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/temple-of-heaven.png" alt="天坛祈年殿" width="100%" />
      <br /><strong>“帮我做一件北京天坛祈年殿（Temple of Heaven, Beijing）的桌面建筑摆件：三重圆檐攒尖顶，蓝琉璃瓦，鎏金宝顶，朱红柱身，汉白玉三层台基；只要建筑本体和底座，不需要周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的祈年殿建筑摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/taj-mahal.png" alt="泰姬陵" width="100%" />
      <br /><strong>“帮我做一件印度泰姬陵（Taj Mahal, Agra）的桌面建筑摆件：白色大理石，中央洋葱形穹顶，四角四座宣礼塔，正面中轴大拱门与白色台基；只要建筑本体和底座，不需要水池和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的泰姬陵建筑摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/colosseum.png" alt="罗马斗兽场" width="100%" />
      <br /><strong>“帮我做一件意大利罗马斗兽场（Colosseum, Rome）的桌面建筑摆件：椭圆平面，外圈下层三层连续拱券，加顶层实墙，一侧上沿残缺，米白色洞石；只要建筑本体和底座，不需要周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的斗兽场建筑摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/sydney-opera-house.png" alt="悉尼歌剧院" width="100%" />
      <br /><strong>“帮我做一件澳大利亚悉尼歌剧院（Sydney Opera House）的桌面建筑摆件：三组白色贝壳屋顶叠在基座上，壳片大小和朝向有节奏变化，像从海港扬起的白帆；基座和玻璃幕墙可以简化；只要建筑本体和底座，不需要海港和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的悉尼歌剧院建筑摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/giza-pyramids.png" alt="吉萨金字塔群" width="100%" />
      <br /><strong>“帮我做一件埃及吉萨金字塔群（Pyramids of Giza）的桌面建筑摆件：三座金字塔按大小错落排列，暖沙色石灰岩，其中一座顶部保留浅色石灰岩饰面，前方可配一座小型狮身人面像；只要金字塔群和底座，不需要沙漠、骆驼和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的吉萨金字塔群建筑摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/empire-state-building.png" alt="帝国大厦" width="100%" />
      <br /><strong>“帮我做一件美国纽约帝国大厦（Empire State Building）的桌面建筑摆件：装饰艺术风格的阶梯退台、竖向石材线条、塔冠和细长天线，浅灰石灰岩立面配深色窗带；只要建筑本体和底座，不需要周围城市；整体放在一块薄的墨色石质底座上，高约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 高的帝国大厦建筑摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/machu-picchu.png" alt="马丘比丘" width="100%" />
      <br /><strong>“帮我做一件秘鲁马丘比丘（Machu Picchu）的桌面景观建筑摆件：以经典明信片视角表现山脊上的石砌梯田、石墙遗址群和守望者小屋，背景带华纳比丘峰的山体轮廓；灰绿色山体、灰色石构、绿色梯田草坡；只要遗址和山体，不需要天空、云、人物或羊驼；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把山脊、梯田和遗址群的轮廓与比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的马丘比丘遗址景观摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/chichen-itza.png" alt="奇琴伊察玛雅金字塔" width="100%" />
      <br /><strong>“帮我做一件墨西哥奇琴伊察的玛雅金字塔——库库尔坎金字塔（El Castillo, Chichen Itza）的桌面建筑摆件：九层阶梯方台，四面中央各有一条宽阔台阶，顶部是库库尔坎神庙，暖灰米色石灰岩；只要金字塔本体和底座，不需要丛林、球场和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的奇琴伊察玛雅金字塔摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/m8-bolt.png" alt="M8×30 六角螺栓" width="100%" />
      <br /><strong>“帮我做一个 M8×30 的不锈钢六角螺栓，带螺纹，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一根带螺纹的 M8×30 螺栓</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/tidal-vessel.png" alt="潮汐瓶" width="100%" />
      <br /><strong>“帮我做一只《潮汐瓶》——瓶身轮廓用 Tidal Vessel 的剪影，白瓷釉面，墨色底座和铜环，单位 mm。”</strong>
      <br /><sub>轮廓线优先的参考花瓶</sub>
    </td>
  </tr>
</table>

初始实测——六个许愿对象、每次校验和每个文件——在 **[许愿。握住它。 →](docs/WISHES.zh.md)** 里（[English](docs/WISHES.md)）。画廊在这个基准之后继续增长；新的验收证据请使用[许愿可靠性计划](docs/WISH_RELIABILITY.zh.md)与 WishCheck。

<a id="quick-start"></a>

## 快速开始

环境要求：

- **DeepSeek Harness 0.3.0-rc.2 及之后的 0.3.x**，使用 **Web** 配置。也支持 DSH 0.2.2-rc.5 至 0.2.x。
- **Node.js**：DSH 0.3.0 需要 `^24.22.3` 或 `>=26.13.1`；仅从源码构建本插件时只需 `>=22.19`。

DSH 插件包名为 `tim-harness-3d-modeling`；产品名是 **Tim 3D Studio**。

### 安装

**方案 A — 预构建发行包（推荐）。** 下载 tarball 并添加到 Web 配置：

```bash
curl -fL -o tim-harness-3d-modeling.tgz \
  https://github.com/hongxin/tim-3d-studio/releases/latest/download/tim-harness-3d-modeling.tgz
dsh plugin --profile web add ./tim-harness-3d-modeling.tgz
```

也可以从 [Releases](https://github.com/hongxin/tim-3d-studio/releases/latest) 下载 `tim-harness-3d-modeling.tgz`。压缩包已经包含构建好的 `lib/`、`bin/` 与 `src/`，以及各项声明文件，本机无需再执行构建。

**方案 B — 从源码检出。**

```bash
git clone https://github.com/hongxin/tim-3d-studio
cd tim-3d-studio
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

如果不想保留本地检出，也可以直接执行 `dsh plugin --profile web add github:hongxin/tim-3d-studio`。pnpm 会要求你允许该包的 `prepare` 构建脚本；使用发行包可以省去这项额外授权。

如果需要在隔离环境中运行、且不能向代理提供文档或基准材料，可以执行 `npm run pack:runtime -- --out <dir>`。它只生成包含 `lib/`、`bin/`、`locale/`、声明文件和 `cordis.patch.yml` 的运行时压缩包，不包含 `docs/`、`src/`、`scripts/` 与 `tests/`，并剥离会嵌入源码文本和本地路径的 source map。Wish 基准使用该压缩包的方法见[洁净室说明](docs/wish-eval/clean-room.zh-CN.md)。

**方案 C — 在 DSH 界面安装。** 打开 **Plugins → Add plugin**，选择本地检出目录。

### 打开造型台

刷新 DSH 页面。**「3D 造型台」**标签页会出现在**「对话」**旁；当前配置会拥有七个宿主工具和可选的 `tim-3d-modeling` 技能。无头 DSH 会话同样可以使用七个工具；只有浏览器里的造型台需要 Web 服务。

文档以 JSON 保存在 `~/.tim-3d-studio/sessions`；导出默认位于 `~/.tim-3d-studio/exports`。可用 `TIM3D_STATE_DIR` 与 `TIM3D_EXPORT_DIR` 覆盖。

<a id="try-it"></a>

## 试一试

打开 **「3D 造型台」**。空会话会提供三个内置研究模型——**极光冠盖**、**潮汐器**与**太阳帆**——也可以在对话里描述形状：

<p align="center">
  <img src="docs/screenshots/empty-light.png" alt="空白的 3D 造型台，展示三个内置研究模型" width="78%" />
</p>

```text
在 3D 造型台里做一片停在山形底座上的叶形薄壳，叶脉用精确 NURBS 控制网，底座用 Sculta。

把 P[2,2] 控制点抬高 20 mm，然后给我导出一个 .3dm 和一个 GLB。

做一个齿轮箱外壳，有筋有孔，检查 WT=ok NM=0，最后导出 STEP。
```

观察同一份文档如何在造型台中随着 Agent 的工作更新。你可以在视口里拖动 NURBS 控制点、检查结果、撤销；Agent 看到的是同一个修订。双方之间不需要导出/导入。

<a id="why-it-is-different"></a>

## 为什么它不一样

大多数 AI 辅助三维流程最终都落在一个文件上：Agent 写脚本，工具导出网格，你再在别处打开它，才看到发生了什么。Tim 3D Studio 把 Agent、视口和历史放在同一个边界内。

| 通常的无头路径 | 使用 Tim 3D Studio |
| --- | --- |
| 描述模型、生成或导出、在另一个应用打开、再重新导入检查。 | 与 Agent 对话，直接看同一份文档在造型台中变化。 |
| 能检查的只有离散后的预览。 | 精确 NURBS 控制网与语义化 SubD 控制笼始终可编辑；网格只是派生预览。 |
| 自由曲面 NURBS、细分和实体建模分散在不同工具里。 | 三种几何内核共享一份文档；NURBS 片体与 SubD 控制笼都可以烘焙为 Sculta 实体。 |
| Agent 的历史与你的历史分开。 | 双方共用一条修订记录与一条撤销历史。 |
| 只能无头或只能走 API。 | 对话 + 造型台、无头 DSH、CLI 与 MCP（Model Context Protocol）桥都使用同一个服务。 |

```text
DSH 对话（Agent）                 浏览器 3D 造型台（你）
     |  tim3d_* tools                    |  /tim3d/*
     +---------- StudioService -----------+
              同一份文档  ·  同一条撤销历史
```

重要的架构选择是：只有一个 **`StudioService`**。七个工具、造型台、CLI 与 MCP 桥都是它的客户端。任何客户端做出的修改，都会变成一个修订、一步撤销，并向其他客户端发出一次实时更新。

<a id="pick-your-geometry"></a>

## 选择你的几何

你不必先记住内核名称。从你要做的对象出发：

| 你想做…… | 从……开始 | 为什么合适 |
| --- | --- | --- |
| 瓶子、冠盖、机翼或其他光滑自由曲面 | **NURBS** | 精确曲面，可编辑控制点、有理权重与节点，可做解析曲率与接缝检查。 |
| 叶片、坐垫、生物造型或其他由简单控制笼构成的有机形体 | **SubD** | Catmull–Clark 或 Loop 控制笼，支持任意拓扑、显示级别、锐边、半锐边与角点。 |
| 齿轮、支架、外壳或其他可打印部件 | **Sculta 实体** | CSG（构造实体几何，即布尔）运算、倒角、壳体、管道、齿轮与螺纹，并严格检查水密性，支持 STEP/STL/3MF 导出。 |
| 混合对象，例如实体底座上的自由曲面表皮 | **NURBS + Sculta** | 在同一份文档里构建两者；需要布尔、加厚或 STEP 时再把 NURBS 片体烘焙为实体。 |

三者可以共享同一份文档。NURBS 控制网与 SubD 控制笼是各自图层里的源数据；Sculta 实体是实体几何；渲染网格是派生预览。需要切割、加厚、打印或导出时，NURBS 片体或 SubD 控制笼都可以烘焙为水密 Sculta 实体。可见的自由曲面源仍会阻止仅实体的格式导出，直到隐藏或烘焙。

<a id="nurbs-the-main-extension"></a>

## NURBS 建模层

NURBS（Non-Uniform Rational B-Splines）是 Tim 3D Studio 在实体/网格内核之外增加的一层。它是精确曲面表示：控制网、有理权重与节点就是数据，而不是冻结的预览网格。

| 你可以…… | 包含什么 |
| --- | --- |
| **构造** | 点网格插值、共享基截面放样、旋转最小化标架扫掠，以及绕 +Z 的精确旋转曲面（有理二次圆弧，因此圆是精确的）。 |
| **编辑** | 按索引编辑控制点、正有理权重、在 U 或 V 方向精确插入节点、材质与可见性；多个操作可以一次原子提交。 |
| **检查** | 阶数、控制网规模、节点重数、有理权重范围、面积、包围盒、高斯曲率 K 与平均曲率 H、世界 Z 横向冠高读数、连续性、接缝闭合、塌缩极点、退化采样与边界状态。 |
| **分析** | 使用精确求值（而非离散网格）计算跨曲面接缝的精确 G0/G1/G2（位置、切平面、法曲率）关系。 |
| **拟合** | 把 NURBS 控制点与可选的非锚点有理权重（或 SubD 控制笼）拉向多视角正交轮廓目标；默认只试算。 |
| **烘焙** | 开放片体加厚，闭合片体直接加载；省略厚度时，如果加厚自交会自动尝试更小的厚度阶梯；结果是水密 Sculta 部件，而源曲面仍留在文档中，默认隐藏。 |
| **交换** | `.3dm` 写入精确 `NurbsSurface` 对象；GLB 携带离散后的显示几何。 |

底层包含 Cox–de Boor 求值、精确有理导数、Boehm 节点插入、共享基放样、RMF 扫掠、有理圆弧、Gauss–Legendre 面积积分与解析高斯/平均曲率。表示方式、工具参数、分析语义与限制详见 [NURBS 建模笔记](docs/NURBS.md)（英文）。

NURBS 曲面是单个未裁剪张量积片体。目前没有裁剪曲线编辑；需要裁剪实体时请使用 Sculta 布尔、壳体或烘焙。内核还包含升阶、Coons 曲面与直纹面构造，但尚未通过 `tim3d_nurbs` 动作暴露。

<a id="tim-3d-studio-and-sculta"></a>

## Tim 3D Studio 与 Sculta

Tim 3D Studio 建立在 [Sculta](https://github.com/wrong-nebula/sculta) 之上，但**不是** Sculta 仓库的分叉。Sculta（前身 Forma）是由 wrong-nebula 开发的纯 Rust 无头多面体引擎，提供 CLI、WebAssembly、npm 包与 MCP 服务。Tim 3D Studio 把已发布的 `sculta-3d` 包集成为实体内核，并在其上增加一层 DSH 原生工作台。

| | Sculta | Tim 3D Studio |
| --- | --- | --- |
| 主要形态 | 无头多面体引擎、CLI、WASM、MCP | 带实时浏览器造型台和对话工具的 DSH 插件 |
| NURBS | 多面体内核；没有原生有理 NURBS 曲面层 | 精确有理 NURBS 曲面：控制网、权重、节点、曲率、解析接缝分析、拟合 |
| 细分 | 实体内核中的 Catmull–Clark `subsurf`（支持锐边） | 语义化 Catmull–Clark/Loop 控制笼：显示级别、锐边、半锐边、角点、极限探测与环线插入 |
| 人的交互 | 渲染与脚本；没有与 Agent 共享的实时视口 | 可拖动 NURBS 控制点、检查器、曲率着色、等参线，以及与 Agent 共享的历史 |
| Agent 接入 | CLI、npm/WASM、MCP | DSH 宿主插件（七个工具 + 内嵌技能）与同一个 stdio MCP 桥 |
| 许可证 | GPL-3.0-or-later | GPL-3.0-or-later（组合作品；见[来源与许可](docs/PROVENANCE.md)） |

**选择 Sculta**：当你只需要一个小巧、脚本优先的无头引擎，让 Agent 通过 CLI、WASM 或 MCP 完成实体建模，而不需要浏览器时。

**选择 Tim 3D Studio**：当你想在 DeepSeek Harness 中边看边改，需要精确 NURBS 或原生 SubD 控制笼，或者希望 Agent 的修改与你的修改共用一条历史时。Tim 为引擎加上了眼睛和手：共享造型台、可拖动控制点、检查器与一条修订记录。

如果任务只是由 Agent 无头完成硬表面建模，Sculta 的 CLI/MCP 更直接、更轻。若希望边对话边观察、边拖动、边修改，并且需要精确的自由曲面，共享的造型台与原生 NURBS 层就是 Tim 3D Studio 的价值所在。实体层仍然是同一个 Sculta 引擎，因此模型可以沿着相同的 Sculta-Pipe 语言与导出格式在两种使用方式之间迁移。

Sculta 依据其 GPL-3.0-or-later 许可证使用。Sculta 的版权仍归其作者与贡献者；Tim 3D Studio 不会重新许可 Sculta。完整记录见[来源与许可](docs/PROVENANCE.md)。

## 走进造型台

右侧检查器有三个标签页：

| 标签页 | 你可以…… |
| --- | --- |
| **对象** | 查看 NURBS 曲面、SubD 控制笼与 Sculta 实体；切换可见性并读取对象事实。 |
| **曲面** | 读取生成器、阶数、控制网、面积、包围盒、接缝/边界状态、高斯曲率 K 与平均曲率 H 范围及材质；编辑控制点、烘焙或删除。 |
| **历史** | 查看共享修订记录，包含人与 Agent 的条目。 |

工具栏提供撤销/重做、**全览**（也可以按 `Home` 让所有可见部件回到视野内）、视角预设、控制网、等参线、曲率着色、导出与检查器开关。打开或关闭检查器时会自动重新取景，让模型回到完整的全览构图。导出格式为 GLB、精确保留 NURBS 的 Rhino `.3dm`、POV-Ray 场景（`.pov`）、PNG、STEP、STL、OBJ、3MF 与 SVG。GLB 和 `.3dm` 可以携带自由曲面；仅含实体的格式需要先隐藏所有可见的 NURBS/SubD 曲面。NURBS 曲面可以在检查器里烘焙；SubD 控制笼可通过 Agent 工具或 CLI 烘焙。Studio PNG 是快速的交互预览；需要最终光线跟踪静帧时，导出 `.pov` 并用外部 POV-Ray 3.8 渲染。场景来自同一份 GLB 几何，插件不会代为调用渲染器。详见 [POV-Ray 离线收尾](docs/POVRAY.md)。

| Quiet Leaf 研究模型（NURBS + Sculta） | SubD 检查器 |
| --- | --- |
| ![Quiet Leaf 研究模型](docs/screenshots/live-quiet-leaf-dark.png) | ![SubD 检查器](docs/screenshots/subd-inspector-level2-light.png) |

<a id="for-agents-and-other-clients"></a>

## 供 Agent 与其他客户端使用

七个工具是 Agent 操作同一份文档的双手：

| 工具 | 用途 |
| --- | --- |
| `tim3d_solid` | 执行一段事务式 Sculta-Pipe 程序：水密实体、CSG、倒角、壳体、管道、齿轮、螺纹与材质。`strict` 模式会回滚非水密结果。 |
| `tim3d_nurbs` | 创建精确有理 NURBS 曲面（`grid`、`loft`、`sweep`、`revolve`），检查、编辑控制点/权重/节点/材质、对整个曲面应用仿射变换、删除、烘焙为 Sculta 实体，或执行只读的解析工艺分析。 |
| `tim3d_intent` | 记录具名曲面特征与版本化设计意图；检查账本与当前精确评估；新增、显式修订或退役意图并记录批准说明。目标曲面发生变化的几何候选会先经过预检：违反意图的候选不会进入 live 文档或历史。 |
| `tim3d_subd` | 创建、检查、编辑或删除语义化 Catmull–Clark/Loop 控制笼：控制点、整体仿射变换、显示级别、锐边、半锐边、角点、控制笼细分、环线插入与极限探测；闭合控制笼可直接烘焙，开放控制笼按厚度烘焙为 Sculta 实体。 |
| `tim3d_studio` | 检查实时场景（含装配分组/实例与分组原点）、修改文档标题（`setTitle`）、修改分组归属、命名与 pivot（`setSolidGroup` / `renameGroup` / `setGroupPivot`）、实例归属（`moveInstances`）与分组子树变换（`translateGroup` / `rotateGroup` / `scaleGroup`）、加载语法参考（含 `wish`、`assembly` 与 `finish`）、渲染（含带内嵌视图计划的 2×2 前/右/后/左四向环绕复核图）、导出（含用于外部收尾的可渲染 POV-Ray `.pov` 场景）、执行带收尾与文件证据、视图计划验证及当前模型重渲染对比的只读 WishCheck 验收、撤销/重做或重置。 |
| `tim3d_ddg` | 对 Sculta 部件、焊接后的 NURBS 网格与派生的 SubD 网格执行只读的网格与离散微分几何（DDG）诊断：拓扑、质量、曲率、Laplace 残差、接缝、边界到曲面关系，以及可选的包含采样。 |
| `tim3d_fit` | 把实时 NURBS 曲面或 SubD 控制笼拟合到正交轮廓目标；默认只试算，`apply=true` 才提交。 |

宿主还会在提供 skills 服务时注册 `tim-3d-modeling` 技能，让 Agent 按需加载完整流程、语法参考与规则。推荐的 Agent 循环是：`tim3d_studio(action="inspect")`，若文档有设计意图则加上 `tim3d_intent(action="inspect")` → 必要时选择愿望类别契约 → 用合适的内核创建或修改 → 阅读返回的几何事实 → 对交付结果运行 `tim3d_studio(action="check")` → 确认有效后再渲染或导出。`tim3d_studio(action="reference", topic="intents" | "wish" | "nurbs" | "subd" | "ddg" | "assembly" | "finish" | "sculta")` 可按需加载内置语法参考。几何修改会先经过生效意图的预检；被拒绝的候选不会改变 live 几何或历史。若要接受设计取舍，必须先用带批准说明的显式修订或退役改变合同；几何编辑不能绕过已批准的边界。检查器的**设计**标签页只读展示合同与批准历史。需要高质量最终静帧时，按每次导出设置 `tessellation` 导出 POV 场景，在外部渲染，再用 WishCheck 记录收尾；Studio 预览不是最终收尾阶段。

仓库还提供可选的 project-level 评审技能 **`taste-3d`**（位于 `.agents/skills/taste-3d/`）。它是针对已有模型的独立评审角色：技术闸门、10 项视觉评分、多视角与目标尺度证据、批量比较和有边界的润色循环；它可以配合新的 POV 场景交接使用。该技能属于源码检出，未嵌入安装后的插件。

<a id="use-the-same-tools-over-mcp"></a>

### 通过 MCP 使用同一套工具

同样七个工具也通过 stdio MCP（Model Context Protocol）服务（换行分隔的 JSON-RPC 2.0）暴露，复用同一个 `StudioService` 与文档。它支持 `initialize`、`notifications/initialized`、`tools/list` 与 `tools/call`；诊断写 stderr，协议写 stdout。

该桥在运行时导入 DSH 的工具定义 API。插件运行在 DSH 配置中时，由宿主提供这个 peer 依赖；在 DSH 之外使用时，请安装匹配版本的 `@deepseek-ai/dsh-tools` 及其所需的 peer 包，或在源码检出中运行（开发依赖树会包含它们）。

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

### 无头 CLI

同一个服务与持久化文档也驱动一个无头 CLI：

```bash
node bin/tim3d.mjs demo vessel
node bin/tim3d.mjs demo aurora --format glb --out ./aurora.glb
node bin/tim3d.mjs demo vessel --format 3dm --out ./vessel.3dm
node bin/tim3d.mjs inspect cli-vessel
node bin/tim3d.mjs check cli-vessel --category vessel --out ./wishcheck.json
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.1.json --manifests ./wishcheck-manifests
node bin/tim3d.mjs bake cli-vessel tidal_vessel
node bin/tim3d.mjs group cli-vessel lid --group case/cover
node bin/tim3d.mjs title cli-vessel "Tidal Vessel — concept study"
node bin/tim3d.mjs rename-group cli-vessel case/cover case/lid
node bin/tim3d.mjs group-pivot cli-vessel case/lid --pivot center
node bin/tim3d.mjs translate-group cli-vessel case/lid --by 0,0,10
node bin/tim3d.mjs rotate-group cli-vessel case/lid --rotate 0,0,90
node bin/tim3d.mjs scale-group cli-vessel case/lid --scale 1.1
node bin/tim3d.mjs export cli-vessel --format step --out ./vessel.step
node bin/tim3d.mjs render cli-vessel --out ./vessel.png --view iso --size 1600
node bin/tim3d.mjs render cli-vessel --out ./vessel-turnaround.png --view turnaround --labels --size 2048
node bin/tim3d.mjs sessions
```

完整命令见 `node bin/tim3d.mjs help`。状态默认保存在 `~/.tim-3d-studio/sessions`；可用 `--state-dir`/`--export-dir` 或上述环境变量覆盖。

`group` 改写一个命名基础实体的分组归属。`rename-group` 为前缀下所有命名基础实体与字面量 `inst()` 实例节点重命名分组并保留子后缀；非字面量 `group=` 表达式会被拒绝。`move-instances` 通过原地改写字面量 `inst()` group 参数，移动分组直属的实例节点；`""` 表示场景根。`group-pivot` 设置分组导出原点而不改变成员，接受 `origin`、`center`、`base` 或 `x,y,z`。`translate-group` 把分组子树中所有基础实体与实例节点按一个向量平移（`--by x,y,z`），重写字面量 `inst()` 的 `at=` 表达式，并为基础实体追加一个 move 块；分组 pivot 定义保持不动。`rotate-group` 让仅含基础实体的分组子树绕分组当前原点按欧拉角旋转（`--rotate x,y,z`，单位为度）；含实例节点的子树会被拒绝。`scale-group` 接受正比例因子或 `x,y,z`（`--scale`），绕同一原点缩放仅含基础实体的子树；含实例节点的子树会被拒绝。

<a id="documentation"></a>

## 文档

| 我想…… | 从这里开始 |
| --- | --- |
| 安装并运行造型台 | 本 README：[快速开始](#quick-start) 与 [试一试](#try-it) |
| 制作光滑自由曲面 | [NURBS 建模笔记](docs/NURBS.md) |
| 用外部 POV-Ray 完成最终渲染 | [POV-Ray 离线收尾](docs/POVRAY.md) |
| 理解运行时、架构图、文档模型与事务 | [架构](docs/ARCHITECTURE.md) |
| 看建模实践复盘与设计不变量 | [从许愿到收尾](docs/RETROSPECTIVE.zh-CN.md) |
| 理解版本化设计意图、预检门禁与 Asteria 60 回放 | [设计意图层](docs/INTENTS.md) |
| 以独立评审者角色检查模型 | [taste-3d 评审技能](.agents/skills/taste-3d/SKILL.md) |
| 查看许愿模式实测 | [许愿。握住它。](docs/WISHES.zh.md) |
| 阅读许愿可靠性计划与 WishCheck 契约 | [许愿可靠性](docs/WISH_RELIABILITY.zh.md) |
| 运行或查看固定许愿基准 | [许愿评测](docs/wish-eval/README.zh-CN.md) |
| 查看 14 例混合基线审计 | [许愿基准审计](docs/wish-eval/baseline-v1.zh-CN.md) |
| 查看第一次完整的全新基准运行 | [全新许愿基线](docs/wish-eval/baseline-v1.1-fresh.zh-CN.md) |
| 查看 v2 尺寸锚点重评分 | [v2 重评分](docs/wish-eval/baseline-v2-rescore.zh-CN.md) |
| 查看无仓库洁净室 pilot | [G02 pilot](docs/wish-eval/baseline-v2-clean-pilot.zh-CN.md) · [协议](docs/wish-eval/clean-room.zh-CN.md) |
| 查看完整的 v2.1 洁净室基线 | [洁净室基线](docs/wish-eval/baseline-v2.1-clean.zh-CN.md) |
| 接入另一个 MCP 客户端 | [通过 MCP 使用同一套工具](#use-the-same-tools-over-mcp) |
| 查看安装后的插件详情页 | [插件详情](docs/DETAIL.md) · [中文](docs/DETAIL.zh.md) |
| 查看发行历史 | [变更记录](CHANGELOG.md) |
| 参与贡献 | [贡献指南](CONTRIBUTING.md) |
| 报告安全问题 | [安全策略](SECURITY.md) |
| 检查许可证与归属 | [来源与许可](docs/PROVENANCE.md) · [第三方声明](THIRD_PARTY_NOTICES.md) |
| 了解当前边界 | [边界与限制](#limits) |

## 开发

```bash
npm ci
npm run typecheck
npm test          # 本发行版共 241 个单元/集成测试
npm run build
npm run test:ui   # 用 Playwright 驱动真实 StudioView 与 /tim3d/* 协议
npm run studio    # 构建并启动开发用 QA 服务
```

`test:ui` 需要 Chrome/Chromium 或 Playwright 自带浏览器（`npx playwright install chromium`）。CI 运行类型检查、测试与生产构建。运行时拓扑与共享修订时序见[架构](docs/ARCHITECTURE.md)；开发流程、测试要求与贡献许可见[贡献指南](CONTRIBUTING.md)。

## 贡献

欢迎提交 Issue 与 Pull Request。开发流程、测试、Developer Certificate of Origin（DCO）签署与范围见[贡献指南](CONTRIBUTING.md)。安全问题请使用[安全策略](SECURITY.md)。

<a id="limits"></a>

## 边界与限制

- NURBS 曲面是单个未裁剪张量积片体。目前没有裁剪曲线编辑；需要裁剪实体时使用 Sculta 布尔、壳体或烘焙。
- `.3dm` 仅支持导出。Sculta 实体写入为网格，而不是参数化边界表示（B-rep）；SubD 写入为派生网格。尚未实现原生导入与 Rhino 往返。
- SubD 是带派生预览的语义化控制笼，尚不是完整的生产级 SubD 内核。界面内的控制点与锐边编辑、开放带标签控制笼的极限预览，以及部分边界/标签交互仍不完整；`tim3d_subd` 可以编辑控制点与标签。派生网格本身不是 Sculta 实体；请用 `tim3d_subd(action="bake")`，或在导出仅含实体的格式时隐藏它。
- Coons 曲面、直纹面与升阶已在 NURBS 内核中实现，但尚未通过 `tim3d_nurbs` 工具暴露。
- 烘焙使用离散化。很厚或强烈扭曲的片体可能自交；省略厚度时默认烘焙会尝试更小的厚度阶梯，但显式厚度不会静默改小，除非设置 `autoThickness=true`。
- WishCheck 与 `tim3d eval` 是文档/证据门禁。在能读取文件的主机上，WishCheck 会打开提供的多视角 PNG，执行结构化的复核图启发式检查（方形 2×2、四个非空面板、类似标签的标记），并验证任何内嵌的 Studio 视图计划（有序视角、规范标签、文档 id/修订/单位，以及绑定计划与解码像素的 SHA-256 摘要）。当已验证的计划匹配当前文档 id/修订/单位时，它还会从当前会话重新渲染该复核图（需要时尝试 SubD limit-preview 变体）并比较解码像素，增加 `deliverables.multiview-render` 通过/警告证据；这可拒绝过期或被外部修改的复核图。数据集 v2.1 要求带标签的 F/R/B/L turnaround 且计划验证通过；v2 接受 quad 或 turnaround。Studio 只给 quad/turnaround 两张复核图写入计划，不给单视图写入；没有有效计划的任意外部图片、标签像素 OCR 与轮廓对比仍需人工或尚未实现。它不能判断模型是否像目标、相机构图是否好，或外部收尾（例如 Cycles 程序化毛发）是否真的存在于 GLB 中。评测工具只校验 manifest，不运行建模会话，也不能替代人工审阅。
- `.pov` 是 **可渲染的场景交接**，不是已经渲染好的图片。它从导出的 GLB 生成，使用影棚自动相机与灯光，并将 glTF 材质因子近似映射为经典 POV-Ray finish；不携带 Studio 视口相机、文档灯光装置、PBR 贴图/UV 或发光实用灯。室内场景应设 `floor=false` 并用 `extraLights`/`rigScale` 调整；不透明房间仍可能遮住自动相机。需要单独安装并运行 POV-Ray 3.8。每次导出的 `tessellation` 只影响 GLB/POV，且只对 NURBS 生效；SubD 细节由其显示级别决定。WishCheck 可以记录声明的外部收尾，但不能验证某张外部 POV 图确实来自当前 `.pov`。
- 装配信息与命名基础实体分开统计：实例副本出现在装配计数和边界中，但不计入 `minVisibleSolids`。GLB 只在没有可见 NURBS/SubD 源时保留 Sculta 原生分组/共享网格层级；混合场景会平铺并警告。NURBS/SubD 变换是可撤销的源编辑，不是 Sculta 场景节点。基础实体归属、分组 pivot、覆盖基础实体与字面量实例节点的分组重命名、字面量 `inst()` 的实例归属、分组子树中全部成员几何的平移，以及仅含基础实体的分组子树旋转/缩放，均可通过工具、CLI 与检查器编辑；分组平移会原地重写实例的 `at=` 表达式，并为基础实体追加一个 move 块，分组旋转/缩放则围绕分组当前原点并接受正比例因子。分组 pivot 定义保持不动。非字面量 `group=` 表达式、含实例子树的旋转/缩放与自由曲面重复/归属仍不可用。3DM 导出会把分组路径写成扁平的 Rhino 分组、把实体网格加入其所有祖先分组，并额外写出对应的嵌套 Rhino 图层树；每个对象位于其最深分组图层，未分组或自由曲面对象留在 Default 图层。
- DDG 诊断运行在派生三角形网格上，结果依赖离散精度。NURBS 工艺分析是精确曲率/接缝的路径。
- 轮廓拟合是在给定目标附近的局部优化。在一次运行中，轮廓边集合、可见性符号与最近目标分配会被固定；它不是渲染器，也不恢复任意拓扑。
- 设计意图层目前是第一切片：特征只支持 NURBS 等参线，探针只支持采样的表面最小半径和精确等参线剖面，hard 与 soft 意图目前都会阻止违反提交，直到显式修订或退役；固体/间隙/SubD 探针、按次 waiver、参数化配方、候选分支、账本 UI 编辑与求解器生成的取舍前沿仍是后续工作，详见[设计意图层](docs/INTENTS.md)。预检只检查目标曲面发生变化的生效意图，标题、材质与无关部件编辑不会被卡住；Undo/redo 和元数据编辑不会再经过门禁。
- WebGL 视口使用标准深度缓冲，不应用 polygon offset。在 1:100 这类小尺度下，重合或几乎重合的表面——例如覆盖在主体上的一层独立贴花壳——可能产生 z-fighting。请把颜色边界建在主体上，或保留足够的表面间距。
- 七个工具都是本地执行宿主工具。在 DSH 0.3.0 中，由于没有声明 `host: 'independent'`，路由到远程执行宿主的调用会被拒绝；造型台文档与几何内核都在本地宿主。
- 七个工具的工具体尚未消费 DSH 0.3.0 的 `exec.signal`。被取消的调用仍可能完成当前的本地几何/服务操作；重试前请先检查修订。造型台文档仍然是事务式的。
- 不包含针对具体模型的微调。插件提供普通的 DSH 工具、实时造型台与 MCP 桥。

## 数据与安全

- 造型台文档是保存在配置状态目录中的 JSON；导出位于导出目录或调用者指定的路径。用 `TIM3D_STATE_DIR`、`TIM3D_EXPORT_DIR` 移动默认位置。
- 同一个状态目录/会话同一时间只应由一个进程拥有。DSH 宿主、CLI 与 MCP 桥在内存中缓存文档，不合并并发写入。
- 浏览器路由要求自定义 `x-tim3d-client` 请求头并检查请求来源。跨域简单请求无法设置该请求头，路由也不响应 CORS 预检。在 DSH 0.3.0 及更高版本中，宿主默认还会鉴权 Web 路由，因此 `/tim3d/*` 需要正常的 DSH Web 会话；未鉴权的请求会被拒绝。
- 插件在运行时不会发起外部网络请求。Sculta、OpenNURBS/rhino3dm 与 NURBS 内核都在本地运行；MCP 桥只通过 stdio 与父进程通信。
- 插件把 CSS 限定在 `.tim3d-root` 下，不修改宿主界面中其视图之外的部分。

## 许可证、来源与致谢

**GNU General Public License v3.0 或更高版本（GPL-3.0-or-later）。** 完整许可证文本见 [LICENSE](LICENSE)。版权与第三方声明见 [NOTICE.md](NOTICE.md) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；详细来源记录见[来源与许可](docs/PROVENANCE.md)。架构图使用 [Archify](https://github.com/tt-a1i/archify) 生成；其声明见 [docs/architecture](docs/architecture/README.md)。

Tim 3D Studio 受 [Sculta](https://github.com/wrong-nebula/sculta)（前身 Forma）启发，并建立在其上。Sculta 以 GPL-3.0-or-later 发布；Tim 3D Studio 是组合作品，因此以同一许可证发布。Sculta 的版权与许可证仍归其作者所有。本项目是独立作品，未获得 wrong-nebula、DeepSeek、Robert McNeel & Associates 或浙江大学的背书，也不隶属于这些机构。

可选的 `.pov` 导出会生成供外部 POV-Ray 3.8 进程使用的场景文件。POV-Ray 采用 AGPL-3.0-or-later；本仓库不分发 POV-Ray 源码或二进制，也不链接其 API。生成的 `.pov` 场景和最终收尾图片属于用户产物，不是 GLB 内容。

感谢：

- **wrong-nebula / Sculta**：实体层所依赖的多面体引擎、Sculta-Pipe、渲染器与实体导出设施。
- **Robert McNeel & Associates / OpenNURBS / rhino3dm**：`.3dm` 导出路径。
- **three.js**：WebGL 视口渲染器。
- **DeepSeek Harness**：本项目扩展的插件、工具、技能与会话架构。
- **Archify**：源数据驱动的运行时拓扑与共享修订时序所使用的图引擎与查看器。
- **浙江大学计算机图形学课程资料**：NURBS 实现时的交叉核对参考。Tim 3D Studio 是独立项目，不是浙江大学的官方产品。
