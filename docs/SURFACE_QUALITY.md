# 曲面质量：汽车工业评估方法与本系统的落地

> 本文回答两件事：汽车工业如何评价外覆盖件的"曲面质量"；Tim 3D Studio 如何把这些方法变成可执行的检查，并在 Asteria 60 上完成有前后对照的三轮实验。
> 结论先行：视觉上"发皱"的曲面未必是 G2 不连续，也未必是最小半径不合格。第一轮发现前轮拱上肩的 **0.394 mm 最小主曲率半径**，受约束光顺后提高到 **0.973 mm**；第二轮在平面/顶视反射线下发现引擎盖与后盖顶面的周期性多脊和纵向隆起，用“单谷截面 + U 向低通”去除，13 个抽样截面的局部起伏从 **22 到 0**，并重建贴花偏置。第三轮追到前后盖**横向凹陷**的设计意图根因：生成脚本把标注为“座舱气泡下低顶板”的 `center_k` 用于整条车身，而轮拱处的 `crown_k` 又独立抬高。修正后，新增的世界 Z 横向冠高检查从 **9.79 mm** 降到外露引擎盖 **2.6 mm**、尾盖 **4.3 mm**（最大 4.3 mm 在尾盖/座舱罩过渡），而座舱罩下的低顶板有意保留（该处 5.5 mm 不计为外露盖板）。三次修改都保持了 NURBS 母版、车轮拱边界、水密重建和 135 个实体。

## 1. 工业界到底在看什么

汽车外覆盖件（尤其 Class-A 曲面）的验收通常不靠单一"光滑"指标，而是四层证据叠加：

### 1.1 连续性：G0 / G1 / G2

Autodesk Alias 的 Class-A 建模基线把曲面连续分为位置（G0）、切平面（G1）和曲率（G2）。Alias 提供 Surface Continuity 与 Model Check 工具，并用 highlight / curvature 显示来辅助判断，而不是只看 G2 数值。  
参考：[Understanding Class A Modeling](https://help.autodesk.com/view/ALIAS/2024/CHS/?guid=GUID-64611955-D2CC-44F2-98F0-D4F1FE931D8B)

### 1.2 视觉展平：isophote、highlight line、reflection line、zebra

Autodesk VRED 的 Surface Analysis 把视觉展平工具分成四类：

- **isophote（等照度线）**：平行光从两侧照射时，表面等亮度线；是漫反射性质的视图无关检查。
- **highlight line（高光线）**：沿法线延长与光源线求交；用于观察特征线在曲面上的流动。
- **reflection line（反射线）**：反射环境中的线光源；与视点有关，接近摄影棚灯带在车漆上的效果。
- **zebra（斑马纹）**：反射条纹环境；经典快速判断法。

VRED 同时提供 curvature shader，以及对 NURBS 曲率信息的查看；注意"视觉线"是评估手段，不能代替精确的 G0/G1/G2 数据检查。  
参考：[VRED Surface Analysis dialog](https://help.autodesk.com/cloudhelp/2025/ENU/VRED-Basics/files/VRED-Editors-and-Modules/Rendering/VRED_Rendering_The_Surface_Analysis_Dialog_Box.html)、[Onshape Zebra Stripes](https://nsd.onshape.com/help/Content/View/zebra_stripes.htm)

### 1.3 几何质量：最小曲率半径、曲率变化与 VDA 4955

VDA 4955（GCMA 数据质量指南，1993）把曲面/曲线质量检查系统化。以 Siemens NX 中的 VDA 4955 检查为例，检查项包括：

- 曲线/曲面的最高阶次、最小曲率半径；
- 曲率分析和 surface waviness（曲面波动）；
- 位置、相切、曲率连续性；
- 平面曲线的波动、曲面块大小与数量；
- 几何重复、自交、未使用/过小/微小元素、退化角点等。

参考：[Siemens NX VDA 4955 检查](https://docs.sw.siemens.com/documentation/external/PL20191127135844554/zh-TW/nx_help_sc/nx/1926/nx_help_sc/zh-TW/nx_analysis/vda_checker.html)

这说明"G2 连续"只是入场券；**局部曲率半径过紧、曲率高频波动或控制网中故意的过冲**，都会在镜面漆下表现为局部高光断裂或密集回环。

### 1.4 下游网格

曲面最终要进入渲染、交换和加工网格。IMR 的汽车曲面高质量网格工作指出，曲面质量检查应在交互式网格上可靠地表示几何细节；因此即便 NURBS 是精确的，也要看三角化后的 sliver、边界包围和三角形质量。  
参考：[Generating high quality meshes for interactive examination of surface quality on car bodies](http://imr.sandia.gov/papers/imr11/sussner.pdf)

高光线（highlight line）的自动追踪与直接修改也是汽车曲面质量研究中的经典主题；这类方法强调从精确曲面/法线出发生成可读的连续高光，而不是只靠经验目视。  
参考：[Highlight-line tracing (ETH thesis)](https://www.research-collection.ethz.ch/bitstream/handle/20.500.11850/144981/eth-23868-02.pdf)、[Direct highlight line modification on NURBS surfaces (CAGD)](https://www.sciencedirect.com/science/article/abs/pii/S0167839696000489)

## 2. 在 Tim 3D Studio 中的对应关系

| 工业界检查 | 本系统现有/新增能力 | 说明 |
| --- | --- | --- |
| G0/G1/G2 接缝 | `tim3d_nurbs(action="analyze")`（已有） | 基于精确 NURBS 边界求交的 G0、G1、G2 方向曲率差；不是网格估计 |
| 最小曲率半径、主曲率 | `tim3d_nurbs(action="inspect")` / `surfaceQuality`（本次新增） | 在精确 NURBS 上采样 K/H、主曲率 min/max、最大主曲率绝对值与最小主曲率半径及其空间位置 |
| 横向冠高 / 设计意图 | `tim3d_nurbs(action="inspect")` 的 `transverseCrown`（第三轮新增） | 世界 Z 下比较 V 中点与两侧最大值；正值为中心低于两侧的横向凹陷。它是设计意图读数，不是 VDA 硬性阈值 |
| 曲率云图 / 曲率梳 | Studio curvature shading（已有），NURBS inspect 数值（已有/增强） | 用于定位曲面波动的数值来源；尚未导出完整曲率梳/云图报告 |
| 反射线 / zebra | POV-Ray `inspection="reflection-lines" / "zebra"`（本次新增） | 材质级镜面化 + 相机不可见条纹环境；支持材质过滤、条纹数与轴向 |
| isophote / highlight line | 尚未实现 | 不在本次交付内，文档中明确标注；当前不把它们当成已有能力 |
| 曲面波动 / 曲率极值 | 数值曲率检查 + 本案例的局部光顺实验 | 尚未做成 VDA 式的自动"waviness"统计与阈值判定 |
| 块数量/块大小、自交、重复、微小元素 | 尚未完整覆盖 | 当前能查控制网、次数、跨数、连续性、退化采样和网格 sliver |
| 下游网格质量 | `tim3d_ddg(action="inspect")`（已有） | 拓扑、边界、非流形、sliver、三角形质量、拉普拉斯残差等 |

### 2.1 本次新增的系统能力

**1. POV-Ray 曲面检查渲染模式**

`tim3d_studio(action="export", format="pov", ...)` 与 CLI 新增：

- `inspection: "off" | "zebra" | "reflection-lines"`；
- `inspectionMaterials: string[]`：只把指定不透明材质变成镜面，默认全部不透明；
- `inspectionCount`（2–96）：条纹数；
- `inspectionAxis: "x" | "y" | "z"`：条纹法向轴，切换检查方向。

场景中添加一个**相机不可见**、可被反射的发光球体，函数图案为
`sin(π·count·axis/radius)`，因此生成的是**平行光带**，避免了球面经线图案在极点的奇异性。透明玻璃保持原折射/透明材质，便于观察车身。相关代码：[povray.ts](../src/core/export/povray.ts)、[POV-Ray 文档](POVRAY.md)。

```bash
tim3d export <session> --format pov --out body-lines.pov \
  --inspection reflection-lines \
  --inspection-material tim3d_baked_asteria_body_shell \
  --inspection-axis x --inspection-count 12 \
  --no-floor --background "#050505"
```

使用时建议：黑背景、关闭 floor、只选目标材质、至少切换两个条纹轴，并保持相机/条纹数/轴向/三角化参数一致进行前后比较。

**2. 最小主曲率半径进入精确 NURBS 检查**

`SurfaceQuality` 新增 `principalCurvature`：

```ts
principalCurvature: {
  min: number; max: number; maxAbs: number;
  minRadius: number | null;
  minRadiusPoint: Vec3 | null;
  samples: number;
}
```

`tim3d_nurbs(action="inspect")` 的文本报告现在包含主曲率范围、最大主曲率绝对值、最小半径及其模型坐标。这是 VDA 4955 的"最小曲率半径"在精确 NURBS 层面的落地；注意采样值（当前按每跨 5 份采样），不是对所有连续点的解析全局极小值证明；实验中对候选曲面另外做了 501×201 的高密度精确扫描。

**3. 新的 agent 参考主题**

`tim3d_studio(action="reference", topic="surface-quality")` 会返回完整工作流：精确结构检查 → 反射线研究 → 曲率公平性 → 下游网格 → 场景集成。主题别名包括 `class-a`、`reflection-lines`。参见 [Asteria 60 案例](examples/asteria-60/README.md)。

**4. 工作流修订（第二轮反馈）**

第二轮没有新增 API，而是把方法上的缺口补进参考工作流：必须看**平面/顶视**和低仰角视角；最小半径/G2 合格不代表控制网没有 V 向周期性多脊；若改动基面，贴花、饰条、玻璃等覆盖面的法向偏置和间隙也要重建/复测。细节见 3.4。

**5. 世界 Z 横向冠高检查（第三轮新增）**

`SurfaceQuality` 新增 `transverseCrown`：

```ts
transverseCrown: {
  maxCenterDrop: number;          // 正值为 V 中点低于两侧
  maxCenterDropAt: Vec3 | null;
  maxCenterDropU: number | null;  // 出现最大值的 U 参数
  samples: number;                // 参与统计的 U 行数
}
```

对每个 U 采样行，比较 V 中点（V 参数域中点）与 V 两侧采样点的最高 Z；正的中心落差表示中间低于左右两侧，负值表示中间高于两侧。它回答的是“这个截面是不是一个明显横向凹陷”，与 G2、最小半径和局部曲率极值互补；它**不**替代曲率/连续性检查，也不是 VDA 4955 的正式阈值。读取假设为：Z 向上的水平面板、U 沿长度、V 横跨宽度；旋转曲面上应先说明方向。

原始车身在这一读数下是 **9.790 mm（U=0.7747，x≈152.13）**；如果这项检查在第二轮之前就存在，缺陷会在数值报告里直接出现，而不是等到视觉反馈。修复后的全局最大值是 **5.538 mm**，位置在 `x≈−150.1` 的座舱罩下低顶板；外露引擎盖/尾盖的最大值见 3.5。

## 3. Asteria 60 实验

### 3.1 基线诊断

对象：`asteria_body_v2`，43×15 控制网，双三次 NURBS；可见车身由 0.05 mm 薄的派生 Sculta 壳切开座舱和两扇车门。

- 精确 K 范围：[-0.06246, 0.04545] 1/mm²；
- 精确 H 范围：[-1.26673, 0.40070] 1/mm；
- 最小主曲率半径：**0.3943 mm**，位置 [176.62, ±110.65, 87.48]，即前轮拱上肩；
- 曲面面积：164,310.37 mm²；
- 可见车身壳包围盒：530 × 232.15 × 91.22 mm；
- 当时 11 个 NURBS、135 个 Sculta 实体；所有实体水密；
- 旧 NURBS 显示网格曾报告 536 个 sliver、最小角 2.2°。

把车身母版单独变成镜面并做反射线检查后（图 1 左），前轮拱肩部的反射线出现密集折返。数值检查和视觉检查指向同一位置。需要注意：这个 NURBS 曲面在跨内是 C2 的，问题并不是"接缝没到 G2"，而是**局部曲率半径过紧/曲率变化过密**。

![Asteria 60 前轮拱上肩 before/after 反射线](examples/asteria-60/asteria60-surface-quality-before-after.png)

图 1：同一相机、同一 POV 反射线设置下的前轮拱肩部对比。左：原始母版（最小半径 0.394 mm）；右：局部肩部光顺后（0.973 mm）。

全车同光照、同相机的前后快速预览（POV 预览质量）：

![Asteria 60 full-car before/after shoulder fairing](examples/asteria-60/asteria60-surface-quality-full-car-before-after.png)

图 2：左侧为结构版车身，右侧为肩部光顺后的当前车身。注意反射线诊断用镜面车身母版，而本图使用实际车漆材质。

### 3.2 第一轮：受约束肩部局部光顺

诊断显示，前后轮拱肩部的控制网在相邻 U 行间存在"最宽点列"来回切换的高频成分。此前为修复 S 形折叠曾只光顺了 6 行，造成"已光顺行/未光顺行"交替；这次改为一个受约束的两步光顺：

- 只处理轮拱附近 U 行 5–15 与 28–38；
- 只在肩部列 1–4 与 10–13 做 U/V 方向 Laplacian；
- 先 U 方向 0.15、再 V 方向 0.2，各 1 次；边界行/列保持不动；
- 645 个控制点中调整 176 个（前/后各 88 个）。

结果：

| 指标 | 光顺前 | 光顺后 | 变化 |
| --- | ---: | ---: | ---: |
| 最小主曲率半径（精确 NURBS 501×201 扫描） | 0.394 mm | 0.973 mm | **+147%** |
| minRadius 位置 | [176.62, ±110.65, 87.48] | [178.52, ±109.70, 86.68] | 仍在肩部，但曲率已分散 |
| Gaussian K 范围 | [-0.06246, 0.04545] | [-0.02466, 0.02342] | 范围收窄 |
| Mean H 范围 | [-1.26673, 0.40070] | [-0.51584, 0.26801] | 范围收窄 |
| 表面面积 | 164,310.37 mm² | 163,172.6 mm² | −0.69% |
| 车身壳包围盒 | 530 × 232.15 × 91.22 mm | 530 × 229.81 × 89.82 mm | 宽 −2.35、高 −1.40 mm |
| 表面形状偏差（501×201 参数网格 RMS） | — | 0.469 mm | 模型尺度 1:8 约 3.8 mm |
| NURBS 显示网格 sliver / 最小角 | 536 / 2.2° | 329 / 2.7° | `tim3d_ddg` 派生网格 |
| 抽样 K 邻域粗糙度 | 基准 | −45.0% | 501×201 参数网格加权 |
| 抽样 H 邻域粗糙度 | 基准 | −42.5% | 501×201 参数网格加权 |

（表面积和 K/H 为 NURBS 精确检查/精确采样读数；粗糙度为参数网格上相邻采样 K/H 的加权 RMS 差分，仅用于候选比较，不是 VDA 正式统计量。）

形状偏差的最大点约为 3.06 mm，位于肩部控制网变化最集中的位置；这是把半径从 0.394 mm 提高到 0.973 mm 的局部代价。是否需要接受这一取舍应由造型目标决定；本次保留了车轮拱边界，只调整了肩部带。

之后重新烘焙：

- `asteria_body_v2` → Sculta 实体 `asteria_body_shell`，厚度 0.05 mm，水密，62,076 三角面，体积 8,155.89 mm³；
- 用与之前相同的两个盒子切出车门、座舱开口，生成 `asteria_body_open`、两扇门和门内饰板，删除临时壳；
- 文档仍为 11 个 NURBS + 135 个 Sculta 实体；实体水密、非流形计数为 0（由 Sculta 命令返回）；
- 车门组、铰链、门缝和把手组关系已恢复。

对应质量检查界面入口与视觉证据：

- 反射线对比：[surface-quality-before-after.png](examples/asteria-60/asteria60-surface-quality-before-after.png)
- 整车身母版反射线：[before](examples/asteria-60/asteria60-surface-quality-before-body.png) / [after](examples/asteria-60/asteria60-surface-quality-after-body.png)

### 3.3 如何复现这类实验

1. 对目标 NURBS 做 `tim3d_nurbs(action="analyze")`，记录几何/接缝事实；对材质、厚度和边界计数做基线。
2. 导出 POV 场景，设置 `inspection="reflection-lines"`，指定目标材质、黑背景、关闭地面；渲染同一相机的前后状态。
3. 在 `tim3d_nurbs(action="inspect")` 中找最小曲率半径的位置；结合控制网行/列，找出过冲或交替的肩部控制点。
4. 只光顺有问题的参数区域，固定边界；同时记录形状偏差。
5. 再烘焙、切割、导出，重新跑水密/网格检查，再渲染同视角反射线。
6. 如果问题不是局部半径而是整体造型意图，应重新设计截面/特征线，而不是不断加大全局平滑。

### 3.4 第二轮：引擎盖与后尾顶面的控制网光顺

肩部修复后，侧面观感已改善，但平面/顶视反射线揭示了另一类问题：
引擎盖和后盖的顶面沿车宽方向出现 **周期性多脊**，中轴线在
`x≈152` 和 `x≈−173` 还有局部纵向隆起。这个问题的来源可以在控制网上直接
看到：横向 `j4/j6/j8/j10` 是高点、`j5/j7/j9` 是低点，形成反复的 W；
它并不是 `G2` 接缝问题，最小主曲率半径也没有报警（仍在 0.973 mm）。

处理方法分两步，并把肩部/轮拱列 `j4`、`j10` 与所有边界固定：

1. **横向单谷化**：对每个 U 行，用经过左右肩部控制点和中线的抛物线替换
   `j5–j9` 的高度，去掉周期性的中间凸脊；
2. **纵向低通**：对顶面 `j5–j9` 的控制点沿 U 做 `σ=1` 行的高斯低通，
   去掉前、后轮拱站位处的中轴局部隆起。

一共调整 215/645 个控制点。这个修改的代价和结果都记录下来：

| 指标 | 肩部修复后（第二轮前） | 第二轮后 |
| --- | ---: | ---: |
| 13 个引擎盖/后盖截面的局部 z 极值总数 | 22 | **0** |
| 表面形状偏差（相对第二轮前，501×201 网格） | — | RMS 0.956 / max 5.23 mm |
| 车身 NURBS 面积 | 163,172.60 mm² | **162,773.08 mm²** |
| 车身壳包围盒 | 530 × 229.81 × 89.82 mm | 530 × 229.81 × **89.9 mm** |
| NURBS 总表面积 | 248,946.06 mm² | **248,495.42 mm²** |
| 最小主曲率半径 | 0.973 mm | 0.973 mm（不变） |
| H 范围（精确扫描） | [−0.51584, 0.26801] | [−0.51584, **0.19586**] |
| 车身显示网格 sliver / 最小角 | 329 / 2.7° | 329 / 2.7° |

这里的重要取舍是：**为了提高光顺性，顶面中心被降低/展平了**，所以最大
位移达到 5.23 mm；这不是无损美化。轮拱边界、肩部列和车轮包络不动，
水密重建仍成功；侧面轮廓刻意保留。

贴花问题也随之暴露：原先的引擎盖/尾盖贴花是相对旧顶面生成的。实测它们的
法向间隙在中心线上约为 **0.46–1.02 mm**，并不恒定。新的顶面会令旧贴花悬空
或相交，因此两个贴花被重建为相对新顶面的 0.85 mm 法向偏置网格（仍为
13×3 和 8×3 的低密度插值，所以实际中心线间隙仍有 0.55–1.36 mm 的局部
波动；如需严格等间隙，应进一步加密贴花网格）。这说明：**附着在车身上的
贴花/饰条本身也应作为表面质量的一部分检查**。

![引擎盖和尾盖顶面修复前后（正常车漆）](examples/asteria-60/asteria60-top-refair-before-after.png)

![顶面修复前后的反射线检查](examples/asteria-60/asteria60-top-refair-reflection-before-after.png)

![顶面截面和中轴线的前后对比](examples/asteria-60/asteria60-top-refair-sections.png)

本节补上的方法论经验：

- **不要只从一个 3/4 英雄视角检查光顺**。顶视/平面视角和低仰角视角会把
  横向多脊、纵向隆起暴露出来。
- **G2 与最小半径可以同时合格，但曲面仍然难看**。还需要观察控制网的
  横向交替、采样截面的局部极值和反射线的连续性；这正是 VDA 4955 中
  “curvature analysis and surface waviness” 的价值。
- **贴花/分缝等独立曲面的间隙是表面质量的一部分**。移动基面后，必须
  重建或重新验证这些覆盖面的法向偏置。
- 反射线检查应至少切换两个条纹轴，并保持相机/条纹数/材质选择一致做
  前后对比。

> **第三轮复审：** 上面的"保留低中心"是第二轮为了保留侧面轮廓和轮拱边界所做的取舍，但它没有解决前后轮拱处 8–10 mm 的中心落差，也没有任何有符号的截面检查去质疑它。3.5 会把这个取舍重新打开：保留侧面/翼子板外轮廓，同时把外露顶盖中心抬到翼子板峰下约 2 mm 量级，并把"中心是否低于两侧"加入检查器。

### 3.5 第三轮：横向凹陷的根因、检查盲区与冠高修正

#### 3.5.1 根因：中心线和翼子板高线是两张独立的表

第二轮之后仍能从前/后正视和低仰角看到：引擎盖和后盖沿车宽方向各有一个"中间低、两边高"的横向凹陷。这不是局部 G2 或最小半径问题。继续往源数据追，在生成车身截面的脚本
`.qa/asteria60/tools/generate_body.py` 中找到两张彼此独立的纵向高度表：

```python
# deck centerline height (the low body shelf under the bubble canopy)
center_k = [... (152, 92), ... (-173, 95) ...]
# fender crown / outer top height
crown_k  = [... (152,100), ... (-173,100) ...]

c = interp(center_k, x)   # 用于整条车身，包括外露的 hood / tail
cr = interp(crown_k, x)   # 轮拱处独立抬高
z5 = c + 0.65 * (cr - c)
z6 = c + 0.20 * (cr - c)
left = [..., (-0.91*w, cr), (-0.78*w, z5), (-0.56*w, z6)]
```

`center_k` 的注释写的是"座舱气泡下的低顶板"；它在生成循环里却被用于所有 x 的截面。前轮拱 `x≈152` 处中心线取 92、翼子板冠取 100，后轮拱 `x≈−173` 处是 95 对 100。`z5/z6` 只按 `cr−c` 的比例内插，因此轮拱处会得到一条很深的单谷。车身在轮拱之间多数位置的冠高差只有约 1–2 mm，凹陷之所以集中在前、后盖，是 **翼子板高线在轮拱处隆起，而中心线没有相应变化**；这是两张表没有耦合的设计意图错误，不是光顺度错误。

在第二轮结束的 NURBS 上用相同的 U 采样测得：

- 最大横向中心落差 **9.790 mm**，位于 `x≈152.13` 的引擎盖前轮拱段；
- 高密 1001 行扫描下引擎盖最大约 **9.83 mm**，尾盖最大约 **9.20 mm**；
- 1:8 模型的 9.8 mm 相当于全尺寸约 78 mm 的中心落差，这解释了它在外观上为何醒目。

第二轮的组织方式也有责任：那一轮的目标是消除控制网横向多脊和纵向局部隆起，并明确允许"把顶面中心降低/展平"；它没有把"中心相对翼子板高线的有符号落差"列为检查项。翼子板/肩部列保持不动，是为了保留上一轮已认可的侧面轮廓，但这会让宽而浅（或深）的单一凹槽继续存在。第三轮把这一点明确写进了检查器。

#### 3.5.2 检查器为何没发现，以及补上的读数

第二轮使用的证据是 K/H 范围、主曲率最小半径、G2 关系、13 个截面的局部 z 极值以及反射线。它们能发现局部曲率过紧或反复多脊，却无法识别"一个平滑的 U 形截面是设计意图还是语义错误"：

- 单一谷在跨内是 C2 的，K/H 和最小半径都可以通过；
- 第二轮的目标函数奖励"去掉局部极值"，不奖励"中心应高于或不应远低于两侧"；
- 反射线检查被用来找高频折返，没有把"中间低、两边高的宽谷"当作设计意图警告；
- 生成脚本中的 `center_k` / `crown_k` 关系也没有进入任何检查。

本轮在精确 NURBS 检查中新增 `SurfaceQuality.transverseCrown`（见 2.1）：对每个 U 行取 V 中点与左右两侧最高 Z，报告最大值及其位置。它正是"设计意图"层面的读数，而不是替代曲率检查。原始车身在这个字段下会直接给出 **9.790 mm @ x≈152.13**；修复后的全局最大值是 **5.538 mm @ x≈−150.1**，位置在座舱罩下低顶板。座舱罩下的低顶板是有意保留的，不是外露前后盖；该峰值会继续出现在全局读数中，这正是新检查器的价值——它不替设计师隐藏例外。

#### 3.5.3 修正方法和结果

修正只动顶盖内部，不改上一轮保留的翼子板/肩部列 `j4`、`j10`、轮拱边界和侧面轮廓：

- 对外露区间 `x≥88` 或 `x≤−161`，将 `j5…j9` 的高度向"中心低于局部翼子板峰 2.0 mm"的浅抛物线目标提起；
- 当前中心落差在 2–4 mm 之间时用 smoothstep 渐变，避免在开始修正处产生斜率折点；深度 ≥4 mm 的区段接近满修正；
- 只修改高度，不修改 x/y；43 行 × 5 列共 **215/645** 个控制点；
- 座舱罩覆盖的 `−160<x<85` 区间保持不动。基线车身与透明罩之间的最小采样间距只有约 0.22 mm，直接抬高罩下顶板会穿透玻璃；修正后该间距为约 0.26 mm；
- 重新烘焙 0.05 mm 壳、切座舱与两扇门、重建门内饰和铰链，并重新生成 0.85 mm 法向偏置的两条贴花。

| 指标 | 第三轮前（第二轮后） | 第三轮后 |
| --- | ---: | ---: |
| `transverseCrown.maxCenterDrop`（全局） | 9.790 mm @ x≈152.13 | **5.538 mm @ x≈−150.1（座舱罩下）** |
| 外露引擎盖最大中心落差 | 9.83 mm | **2.60 mm @ x≈150** |
| 外露尾盖最大中心落差 | 9.20 mm | **4.30 mm @ x≈−161.1（罩缘后）** |
| 座舱罩下低顶板最大中心落差 | 7.66 mm | **5.54 mm（有意保留）** |
| 车身 NURBS 面积 | 162,773.08 mm² | **163,549.56 mm²** |
| NURBS 总表面积 | 248,495.42 mm² | **249,439.16 mm²** |
| 车身壳包围盒 | 530 × 229.81 × 89.9 mm | **530 × 229.81 × 90.33 mm** |
| 形状偏差（相对第三轮前，501×201 网格） | — | **RMS 1.57 mm / max 7.65 mm** |
| 最小主曲率半径 | 0.973 mm（高密扫描） | **不变**（高密 0.973 mm；inspect 每跨采样 0.987 mm） |
| K 范围（inspect 采样） | [−0.02413, 0.02572] | 不变 |
| H 范围（inspect 采样） | [−0.50854, 0.23501] | [−0.50854, 0.26168] |
| 车身显示网格 sliver / 最小角 | 329 / 2.7° | **329 / 2.7°**（15,520 V / 30,528 F） |
| NURBS 曲面 / 水密 Sculta 实体 | 11 / 135 | **11 / 135** |
| 贴花中心线间隙（0.85 mm 偏置） | 0.55–1.36 mm | **0.70–0.94 mm（hood）/ 0.58–1.03 mm（tail）** |

（第三轮后的外露最大值为 1001 行 × 241 列的参数扫描；`transverseCrown` 是每个 U 跨 5 个采样行的精确检查器读数。二者测量密度不同，因此原始最大值分别读作 9.790 与 9.83 mm。）

结果解释：

- 外露前/后盖的中心落差从约 9.8/9.2 mm 降到 **2.6/4.3 mm**。这已经不是肉眼看到的深槽，但仍是"中间略低"的单谷，而不是中间凸起的冠；
- 座舱罩下的 5.5 mm 是保留的低顶板。尾盖在座舱罩后缘后 1 mm 左右还保留 4.3 mm 的局部落差，是本次最大的外露残余；要再消除它，必须同时改动座舱罩后缘/车身接口或降低该处翼子板高线，而不是继续平滑车身本身；
- 侧面轮廓、轮拱、肩线、玻璃罩和所有结构零件保持不变。这是延续前两轮"保留侧面与轮拱造型"的取舍；
- 贴花与罩体间隙是覆盖面的独立质量项；这次继续按法向偏置重建并复测，贴花网格仍为 13×3 和 8×3，没有加密。

![引擎盖和尾盖冠高修正前后（同一相机与灯光）](examples/asteria-60/asteria60-crown-pass-before-after.png)

图 4：第三轮前后正视、后视和顶视对比。前/后视最直接显示横向截面；顶视保留平面信息。第三轮没有改动侧面轮廓。

![横向截面与沿车长的中心落差](examples/asteria-60/asteria60-crown-sections.png)

图 5：左、中为 `x≈152` 和 `x≈−171` 的横向截面；右为沿车长的 `F(x)−C(x)`。虚线为 2 mm 目标；深色带为座舱罩下低顶板。外露尾盖在罩缘处仍有 4.3 mm 的局部残余。

## 4. 限制与尚未覆盖的工业检查

- 当前的反射线/zebra 是**基于 GLB 三角化的 POV 定向反射**，不是精确 NURBS 的 isophote/highlight line；改变相机或条纹方向会改变图案。
- 最小主曲率半径是采样值；正式 VDA 检查需要对极小点做局部加密/优化，才能给出严格的最坏点证明。
- 尚未自动化 VDA 4955 的曲面块大小/数量、修剪曲线、自交、重复/微小元素和退化角点检查；这些需要后续补齐。
- 尚未做曲率云图/曲率梳导出、视角无关高光线、以及制造相关检查（拔模方向、回弹等）。
- 本轮“13 个截面的局部 z 极值”是为该案例设计的派生比较指标，不是 VDA 4955 的正式 waviness 阈值；系统尚未自动检测这类控制网 V 向周期性多脊。新的 `transverseCrown` 能自动报告“中心是否低于两侧”的设计意图问题，但不能替代对每个面板目标和座舱/玻璃语义的判断。
- `transverseCrown` 是世界 Z、V 参数域中点的读数，假设水平面板且 U 沿长度、V 横跨宽度；它不适用于所有朝向的曲面，也不应被当成量产级 VDA 阈值。当前 Asteria 60 的全局最大值仍位于座舱罩下低顶板（5.54 mm），外露尾盖在罩缘后的过渡处仍有 4.3 mm，完全消除需要同时重构座舱罩后缘/车身接口或降低该处翼子板高线。
- Asteria 60 的玻璃舱、车顶、A/C 柱和内饰仍是独立的叠加曲面；它们的间隙是设计上的面板间隙，不能按连续曲面 G2 标准直接比较。若要面向量产 Class-A，需要进一步进行车身与玻璃/车顶的分块重构。
- 肩部光顺把车身宽收窄约 2.35 mm；第二轮顶面光顺的最大位移为 5.23 mm、降低了中心；第三轮冠高修正相对第二轮的最大位移为 7.65 mm、RMS 1.57 mm。这些都是在保留侧面/轮拱的前提下对截面意图做出的取舍，最终造型取舍应由设计意图决定。
- 第三轮修正后，车身中心/翼子板高差在外露引擎盖为约 2.6 mm、尾盖约 4.3 mm；它仍是一个浅单谷，而非中心高于两侧的凸冠。保留座舱罩下低顶板是出于 0.2 mm 级玻璃间隙的几何约束，不是完成态。
- 贴花已经按 0.85 mm 法向偏置重建，但仍是低行数的插值网格；第三轮实测中心线间隙约为 0.70–0.94 mm（hood）与 0.58–1.03 mm（tail）。若要让饰条间隙本身达到 class-A 一致性，需要进一步加密/重拟合。

## 5. 参考

- Autodesk, *Understanding Class A Modeling*：<https://help.autodesk.com/view/ALIAS/2024/CHS/?guid=GUID-64611955-D2CC-44F2-98F0-D4F1FE931D8B>
- Autodesk, *VRED Surface Analysis*：<https://help.autodesk.com/cloudhelp/2025/ENU/VRED-Basics/files/VRED-Editors-and-Modules/Rendering/VRED_Rendering_The_Surface_Analysis_Dialog_Box.html>
- Siemens, *NX VDA 4955 checker*：<https://docs.sw.siemens.com/documentation/external/PL20191127135844554/zh-TW/nx_help_sc/nx/1926/nx_help_sc/zh-TW/nx_analysis/vda_checker.html>
- Onshape, *Zebra stripes*：<https://nsd.onshape.com/help/Content/View/zebra_stripes.htm>
- *Generating high quality meshes for interactive examination of surface quality on car bodies*：<http://imr.sandia.gov/papers/imr11/sussner.pdf>
- *Direct highlight line modification on NURBS surfaces*：<https://www.sciencedirect.com/science/article/abs/pii/S0167839696000489>
- ETH research collection, highlight-line tracing for surface-quality inspection：<https://www.research-collection.ethz.ch/bitstream/handle/20.500.11850/144981/eth-23868-02.pdf>
