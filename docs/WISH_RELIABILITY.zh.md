# 许愿可靠性

*把许愿模式从一种 prompt 技巧，推进为一份可验收契约的产品与工程计划。*

许愿画廊已经证明了几何内核能做出复杂、多样的对象。它也暴露了产品还缺什么：规格默认值藏在冗长的手写 prompt 里；验收基本只有水密检查和一张 3/4 渲染图；最终主视觉往往需要 Studio 之外的渲染；装配结果仍是一张有名字的零件清单，而不是结构化、可编辑的对象。

第一切片解决了规格默认值、验收以及 SubD/NURBS 桥接。第二切片补上版本化评测集、证据汇总工具，以及明确的收尾与交付物证据契约。第三切片开始整合 Sculta 原生装配结构。第四切片加入显式多视角证据门禁。第五切片为 NURBS 与 SubD 加入整体变换。第六切片记录第一次完整的 14 例全新基准，并暴露隐藏尺寸锚点与工作区级基准可见性问题。第七切片让基础实体的分组归属可通过服务、工具、CLI 与检查器编辑。第八切片加入前/右/后/左四向环绕复核图。第九切片升级尺寸锚点契约，并在不运行新模型的情况下重评分旧基线、移除隐藏的 P02 门禁。第十切片把原生分组路径带入 3DM，写成带祖先归属的扁平 Rhino 分组。第十一切片新增多视角复核图的结构检查。第十二切片加入仅运行时打包与单 case 无仓库 pilot。第十三切片暴露分组原点，并让分组 pivot 可通过服务、工具、CLI 与检查器编辑。第十四切片在 Studio 复核图中内嵌可验证的视图计划，在 WishCheck 中验证它，并在数据集 v2.1 中要求具名 turnaround。第十五切片通过改写字面量 `inst()` group 参数，在服务、工具、CLI 与检查器中加入实例节点归属编辑。第十六切片记录了完整的 14 case v2.1 洁净室基线。第十七切片为 3DM 导出加入嵌套 Rhino 图层树。第十八切片通过服务、Studio action、MCP 工具、CLI 与检查器加入分组子树平移。第十九切片加入绕分组当前原点的基础实体分组旋转。第二十切片加入同一原点下的基础实体分组缩放。第二十一切片在 WishCheck 中为已验证的复核图加入当前模型重渲染像素对比。第二十二切片让 `renameGroup` 在改写基础实体分组赋值的同时重写字面量实例节点的 `group=` 参数；非字面量分组表达式与含实例子树的旋转/缩放仍未完成。

## 第一切片已交付

### 1. 类别契约，而不是再加一条 prompt 规则

`tim3d_studio(action="reference", topic="wish")` 返回一份许愿契约，包含五个类别：`general`、`landmark`、`plush`、`mechanical`、`vessel`。每个类别定义：

- 过去反复写在画廊 prompt 里的默认值（尺寸级别、底座、排除项、表面效果、预期交付物）；
- 填空式许愿模板；
- 交付是否至少需要一个 Sculta 实体；
- 最终交付是否允许保留可见的 NURBS/SubD 源；
- 宣布许愿完成之前应该看什么。

类别契约位于 `src/core/wish/categories.ts`，并嵌入 `tim-3d-modeling` 技能。它们指导建模，并在可机械判断处由 WishCheck 强制执行。

### 2. WishCheck：只读验收门

`tim3d_studio(action="check", category=..., prompt=..., path=...)` 生成一份 `tim3d.wishcheck/1` 报告，并可写出 JSON manifest。报告包含：

- 可见实体、NURBS 曲面与 SubD 控制笼的数量，以及隐藏的自由曲面源；
- 源几何包围盒与最长边（可见实体、NURBS 包围盒、SubD 控制笼包围盒）；
- 每个实体的水密性、非流形边、边界边、绕序、连通分量与退化面；
- 可见的开放 NURBS 曲面与开放 SubD 控制笼；
- 当前重放是否接受了近似布尔；
- 可选的预期文档单位与最长边目标（含容差）；
- 仅实体格式的交付就绪状态（没有可见自由曲面，且实体有效）；
- 逐项 PASS / WARN / FAIL / INFO，以及 `ready` / `ready-with-warnings` / `blocked` 结论。

WishCheck 是文档级检查。它有意**不**判断像不像、构图好坏，也不判断外部收尾步骤（例如 Cycles 毛发）是否真的存在于 GLB 中。3/4 渲染仍要由 Agent 或人查看；参考指南会如此要求。

```text
tim3d_studio action="check" category="landmark" prompt="<原始许愿>" path="./wishcheck.json"
```

只有传入 `path` 时才会写 JSON manifest；实时文档、修订历史与几何都不会被修改。CLI 可用 `tim3d check` 得到同一份报告。

### 3. SubD → Sculta 桥

`tim3d_subd(action="bake")` 把语义化 SubD 控制笼转为水密 Sculta 实体：

- 闭合控制笼直接加载派生网格；
- 开放控制笼按显式或自动厚度加厚；
- 带标签与极限预览的控制笼使用与视口相同的派生网格规则；
- 源控制笼留在文档中，默认隐藏；
- 生成的实体块沿用与 NURBS 烘焙相同的严格重放、撤销与 manifest 语义。

这补上了此前的文档缺口：工作流指南要求 Agent 把 SubD 控制笼烘焙为实体，但工具面没有 bake 动作。NURBS 与 SubD 现在都有可比的通往实体层的桥。

### 4. 更稳健的 NURBS 烘焙默认值

NURBS 烘焙未传厚度时，现在会尝试递减的厚度阶梯，并提交第一个水密结果。显式厚度默认保持原值；`autoThickness=true` 可选择同样的重试行为。失败的尝试会被丢弃，绝不进入历史。悉尼歌剧院壳体暴露的那类 "inverts offset faces / self-intersects" 失败，在省略厚度时现在能回退到可用的较小厚度；显式要求厚度时，则会给出带失败厚度的明确错误。

### 5. 自动化检查

- `tests/bridge.test.ts`：闭合/开放 SubD 烘焙、显式 NURBS 自动厚度回退。
- `tests/wish.test.ts`：空场景阻塞、水密通过、多连通分量报告、开放 NURBS 警告、类别仅实体门禁、单位/尺寸检查、manifest 写入与只读性。
- MCP 桥覆盖新的 `check` 动作与 SubD 烘焙动作。

## 第二切片已交付：证据与收尾边界

WishCheck 现在可以记录可选的 `caseId` 与收尾证据：

- `finishStage` 取 `unspecified`、`studio`、`external` 或 `mixed`；external/mixed 必须用 `finishNote` 说明图片里有哪些 GLB 中没有的内容。
- `renderPath` 与 `exportPath` 会记录存在性、字节数、mtime 以及相对于当前文档的新鲜度。缺失或空文件失败；过期文件警告。实时文档始终不被修改。
- 参考指南与许愿契约明确区分：带 Cycles 毛发的 hero 图不能证明 GLB 含毛发。

固定基准位于 [`docs/wish-eval/wishes.v2.1.json`](wish-eval/wishes.v2.1.json)（v2、v1.1 与 v1 保留归档），运行手册在 [docs/wish-eval/README.zh-CN.md](wish-eval/README.zh-CN.md)。它包含覆盖五类的 14 个 case，含尺寸锚点、最少实体门禁、收尾/证据要求与人工验收清单。manifest 汇总工具是 CLI 的 `tim3d eval`：校验数据集、按 `caseId` 匹配 manifest、检查自动门禁，并给出 pass / pass-with-warnings / fail / missing / invalid。它不运行 LLM，也不能替代视觉审阅。第一次完整的 14 例全新运行记录在 [`docs/wish-eval/baseline-v1.1-fresh.zh-CN.md`](wish-eval/baseline-v1.1-fresh.zh-CN.md)：旧契约下为 **12 pass、1 pass-with-warnings、1 fail**（P02 未通过其 prompt 中没有的 455 mm 尺寸锚点），P01 需要超时后恢复，且工作区没有读取隔离。数据集 v2 移除了这一隐藏尺寸门禁；用 v2 重评分同一批 manifest 的结果为 **12 pass、2 pass-with-warnings、0 fail、automatedPass 14**，见 [v2 重评分](wish-eval/baseline-v2-rescore.zh-CN.md)。数据集 v2.1 新增运行时签章的 turnaround 视图计划要求；完整的洁净室运行现已记录在 [`docs/wish-eval/baseline-v2.1-clean.zh-CN.md`](wish-eval/baseline-v2.1-clean.zh-CN.md)：**13 pass、1 pass-with-warnings、0 fail、automatedPass 14**，旧 manifest 早于内嵌计划。[基准审计](wish-eval/baseline-v1.zh-CN.md)仍作为 13 个历史会话加 M02 的混合报告保留。该审计还暴露了多连通警告过宽；分组细节现在按 info 报告。


## 第三切片已交付：原生装配表面

Sculta 本来就有 `group()`、`inst()`、`array`/`pattern_linear`/`pattern_radial`、变换与确定性 `rand` scatter。缺口在于 Tim 3D 会把结果压平、看不到结构、导出也不保留层级。本切片选择显露原生结构，而不是再造一套场景图：

- GLB 场景读取器在压平显示几何的同时，保留组路径、网格节点和共享网格实例；`StudioSnapshot.assembly` 携带同样的信息。
- 对象面板新增装配区，`tim3d_studio(action="inspect")` 报告组与共享网格，`WishCheck` 记录装配组、可见网格节点、实例节点与共享网格。整体边界现在包含实例几何。命名基础实体数量仍单独统计。
- 只有可见 Sculta 实体的场景，GLB 导出使用 Sculta 原生场景导出，保留组、节点名和共享网格实例。含可见 NURBS/SubD 的混合场景退回统一平铺 GLB，并给出明确警告。
- 新增 `assembly` 参考主题，并在 Workflow/Wish 指南中链接，提供分组、实例、阵列、放置与 scatter 配方；`tim3d_solid` 也指向它。

当时 NURBS/SubD 变换仍单独处理（见第五切片）；自由曲面实例化、可视化分组编辑器、3DM 分组层级，以及 `minVisibleSolids` 是否应把实例副本算成独立实体仍未完成。自动化覆盖原生分组/实例快照、WishCheck 边界和 GLB 保留。


## 第四切片已交付：多视角证据

收尾契约在 3/4 主图之外新增独立的复核文件：

- `tim3d_studio(action="check")` 接受 `multiviewPath`，CLI 使用 `--multiview`。WishCheck 记录存在性、字节数、mtime 与新鲜度；若多视角路径与主渲染或导出路径重叠则失败。报告记录 `finish.multiview`。
- 数据集 v1.1 新增 `requireMultiviewEvidence`：要求带标签的多视角复核图（front/right/top/iso 四视图，2048 px），同时保留 v1 供历史 manifest 使用。`tim3d eval` 会执行该要求。
- Wish 默认交付物现在包含带标签的多视角 PNG。Workflow/Wish 指南与评测运行手册要求它独立于 3/4 渲染生成。
- 13 个历史画廊会话用新的带标签四视图按 v1.1 重新审计；自动分数不变（10 pass、3 pass-with-warnings、1 missing）。

该门禁只验证文件证据，不验证图像内容：quad 预设不包含真正的背/左视图，轮廓对比仍属后续工作。第八切片补上了独立的四向环绕图；第十一切片加入结构化复核图检查，但视角与标签的语义验证仍未完成。


## 第五切片已交付：自由曲面对象变换

`tim3d_nurbs` 与 `tim3d_subd` 的 edit ops 现在接受 `op="transform"`，支持可选的 `translate`、`rotateDeg`、正 `scale` 与 `pivot`。先缩放，再绕支点按右手定则依次绕 X、Y、Z 旋转，最后平移。默认支点是控制网/控制笼包围盒中心；传 `[0,0,0]` 表示世界原点。NURBS 是精确仿射变换（节点与权重不变）；SubD 变换控制笼顶点并保留拓扑与标签。整个 edit 调用是原子且可撤销的。

变换字段已加入两个工具 schema，并记录在 NURBS、SubD、装配与 Workflow 指南中。测试覆盖预期仿射结果、显式支点、旋转顺序、拓扑/标签保留和非法输入回滚。

仍未覆盖：自由曲面重复/实例化、进入 Sculta 场景树或可编辑分组 UI、Inspector 变换手柄、3DM 分组，以及 `minVisibleSolids` 是否把实例副本计算在内。


## 第六切片已交付：第一次完整的全新基准

全部 14 个固定 prompt 已使用提交 `614a408` 构建的插件在隔离 headless 新会话中运行。评测器重新渲染并检查最终会话，结果为 **12 pass、1 pass-with-warnings、1 fail**。P02 失败只因 prompt 中没有 455 mm 目标；P01 在 40 分钟超时后，经 73.6 分钟恢复会话完成；代理可以读取仓库产物，因此这是全新但非洁净室运行。报告与联系表在 [`docs/wish-eval/baseline-v1.1-fresh.zh-CN.md`](wish-eval/baseline-v1.1-fresh.zh-CN.md)。旧混合审计保留在 `baseline-v1.zh-CN.md`。

## 第七切片已交付：可编辑的基础实体分组归属

原生 Sculta 场景现在有了可直接编辑的入口，不再只有只读分组证据：

- `tim3d_studio(action="setSolidGroup", part=..., group=...)` 把一个命名 Sculta 基础实体移到原生分组路径；`group=""` 让它回到场景根。`tim3d_studio(action="renameGroup", from=..., to=...)` 为前缀下所有命名基础实体改写分组名，并保留子路径后缀。
- 两个操作都追加普通 Sculta `group(...)` 块。Sculta 的“最后一次调用生效”语义避免重复基础节点；每次编辑仍是代码可见、事务式、可撤销并可导出的。两者都不会移动 NURBS/SubD 源。
- CLI 对应命令为 `tim3d group <session> <part> --group <path>` 与 `tim3d rename-group <session> <from> <to>`。
- 对象面板为每个实体提供 Group 选择器和 New group 表单；装配分组行在只含基础实体时支持内联重命名。包含 `inst()` 实例节点的分组在界面中说明为代码管理，不提供内联重命名。
- 校验会报告未知实体、非法路径、无变化移动、目标冲突与自嵌套重命名。移动共享网格基础节点时，工具会警告实例副本仍留在各自分组；重命名不会重建分组 `pivot=` 覆盖。
- 覆盖包括服务、Studio action、GLB、MCP 与 CLI 测试，以及 UI smoke 中真实浏览器的分组编辑流程。

在该切片时，实例节点归属、检查器中的分组 pivot 编辑和自由曲面分组/实例化仍未完成；分组 pivot 已在第十三切片处理，实例归属在第十五切片处理，自由曲面分组/实例化仍未完成。3DM 分组已在第十切片处理。基准的洁净室隔离仍是计划工作；隐藏尺寸锚点已在第九切片处理。

## 第八切片已交付：四向环绕复核图

预览渲染器现在支持 `view="turnaround"`，生成前、右、后、左四视图的 2×2 复核图：

- 渲染器把 Sculta 的四个单视图渲染成带标签的面板，再用轻量 8-bit PNG 读写器合成一张图。请求 2048 px 时得到 2048×2048 图，包含 F/R/T/ISO quad 所缺的真正背面与左侧视角。
- `tim3d_studio(action="render", view="turnaround", labels=true)` 与 `tim3d_studio(action="export", format="png", view="turnaround", ...)` 均可用；CLI 使用 `--view turnaround`；浏览器导出菜单增加 “PNG · 四向环绕复核图” 项，下载文件名带 `-turnaround` 后缀。
- Wish 指南、类别默认交付物与评测运行手册现在接受 turnaround 作为多视角证据，也保留原有 quad。当时 WishCheck 仍只做文件级证据检查；本切片提升了证据的相机覆盖，不是图像语义校验。第十一切片加入结构化复核图检查。
- 覆盖包括 PNG 往返/合成测试、服务与 CLI turnaround 测试、schema 检查，以及浏览器导出菜单检查。

第十一切片加入结构化复核图检查；真正的相机视角/标签语义验证、轮廓对比，以及在完成洁净室基线后于未来数据集版本中要求明确的 turnaround 仍未完成。

## 第九切片已交付：版本 2 尺寸锚点契约

数据集 v2 保留 v1.1 的 prompt、类别、人工验收项与必需的多视角证据，但区分必需尺寸锚点与参考画廊值：

- `expected.maxDimensionRequired` 默认为 true。`G04`、`P01`、`P02`、`V01` 因其 prompt 未固定尺度而设为 false。
- `tim3d eval` 对参考锚点跳过自动目标检查，在结果中记录 `dimensionAnchor: "reference-only"`，并在文本汇总中列出这些锚点；必需锚点继续使用原有的目标与容差检查。
- 评测运行手册现在要求对参考锚点省略 `expectedMaxDimension`（或只当作参考），避免未来 manifest 把可选画廊尺寸当作目标失败。
- 用现有 14 份 v1.1 新会话 manifest 重评分，结果为 **14/14 有 manifest；12 pass、2 pass-with-warnings、0 fail；automatedPass 14**。P02 从 fail 变为 pass-with-warnings；它的旧 manifest 仍带有 455 mm 的 `dimensions.expected` 警告，因为该检查是在 v1.1 下生成的。
- 本次没有运行新的模型会话，因此只修正了基准契约中的隐藏尺寸门禁，并没有把结果变成洁净室基线。P01 的超时/恢复、工作区可见性与人工验收仍未完成。

方法与限制见 [v2 重评分报告](wish-eval/baseline-v2-rescore.zh-CN.md)。

## 第十切片已交付：3DM 分组路径

`.3dm` 导出现在会把 Sculta 原生分组带入 Rhino：

- 每条装配分组路径成为一个以路径命名的扁平 Rhino 分组（例如 `roof` 与 `roof/panels`）。Rhino 分组不能嵌套，因此完整路径承担层级表达。
- 每个导出的 Sculta 网格节点会被加入自己的分组以及所有祖先分组。共享网格实例节点同样处理，因为它们也是有分组路径的命名网格节点。
- 现有 `tim3d_studio` 导出、CLI 与浏览器 3DM 导出共用同一个导出器，不需要新参数。NURBS 曲面与 SubD 网格不是 Sculta 分组树成员，因此不参与这些分组。
- 新增测试通过 OpenNURBS 重新读取写出的 `.3dm`，覆盖分组表与成员关系往返。

在该切片时实例节点归属编辑、自由曲面分组/实例化与 Rhino 嵌套图层树仍未完成；分组 pivot 已在第十三切片处理，实例归属在第十五切片处理。

## 第十一切片已交付：复核图结构检查

当主机能读取文件时，WishCheck 会对提供的多视角 PNG 做内容级结构检查：

- 通过可选文件读取端口读取图片，用仓库内的 8-bit PNG 辅助模块解码，并把 `finish.multiview.reviewSheet` 写入报告。
- 检查要求图像为方形、边长为偶数且至少 512 px、四面板都非空、每个面板左上角有类似标签的标记。结构正确记为 PASS；不匹配会记为 WARN（`deliverables.multiview-content`），在当前契约中属于建议性检查。
- 面板缩略图区分度会记录用于诊断，但不再是必需条件，因此旋转对称物体即使四个合法视角视觉上相同也能通过结构检查。
- 这仍不能证明四个面板具体是 F/R/T/ISO 或 F/R/B/L，也不能证明标签语义正确；仍需人工视觉审阅。无法读取文件的主机会把内容记为未检查。
- 测试覆盖带标签的四向环绕图、带标签单视图、空白/畸形图片以及 WishCheck 证据部分的端到端流程。

## 第十二切片已交付：仅运行时包与洁净室 pilot

洁净室路径现在有可复现的运行时打包步骤和已验证的单 case pilot：

- `npm run pack:runtime -- --out <dir>` 生成只包含构建后的 CLI/host/client/MCP、locale、声明文件和 DSH patch 的压缩包。文件列表会检查排除 `docs/`、`src/`、`scripts/`、`tests/` 与 `.qa/`；普通检出包仍携带文档与示例。
- Pilot 使用仓库外的独立 `DSH_HOME`、profile、`HOME`、工作区与状态/导出目录，并复制临时凭据、使用精简环境。cwd、home、插件包和环境里都没有仓库路径。
- 新的 G02 会话在 v2 下通过评估方检查（`1/1 pass`，结论 `ready`），带 2048 px 标签 quad；日志里没有检出路径或数据集文件名，但运行目录使用了 G02 标签。运行耗时 197.4 s、67 次工具调用，唯一一次 `bash` 调用失败，因为 harness 自身位于沙盒下，无法递归探测 `sandbox-exec`。
- 这不是完整洁净室基线。机器上仍存在仓库，网络仍开放，pilot 没有可用的内层 shell。见 [pilot 报告](wish-eval/baseline-v2-clean-pilot.zh-CN.md) 与[洁净室协议](wish-eval/clean-room.zh-CN.md)。

## 第十三切片已交付：可编辑分组 pivot

分组原点现在既可读也可编辑，同时没有改变成员规则：

- GLB 场景读取器记录每个分组节点的世界原点，快照以文档单位暴露。`inspect`、`tim3d_studio` 文本与 WishCheck 的装配部分会报告分组原点；对象面板在分组旁显示非零的 pivot 原点。
- `tim3d_studio(action="setGroupPivot", group=..., pivot=...)` 追加一条不改变成员的 `group(path, [], pivot=...)` 块。`"origin"` 清除覆盖；`"center"` 与 `"base"` 由后代世界包围盒计算；`[x,y,z]` 或 `"x,y,z"` 设置世界坐标点。CLI 形式为 `tim3d group-pivot <session> <group> --pivot origin|center|base|x,y,z`。
- 仅 pivot 的分组调用同样适用于含 `inst()` 实例节点的分组：成员、子分组、子 pivot、实例节点与几何世界位置都保持不变。父级 pivot 会保留子孙分组结构及它们的 pivot；改变的只有导出的分组原点（以及相对父节点的局部平移）。
- 检查器的每个装配分组行新增内联 pivot 编辑器：原点、包围盒中心、包围盒底中心或自定义世界坐标点。内联重命名仍不适用于含实例节点的分组；pivot 编辑没有这个限制。
- 覆盖包括叶子、父级与仅实例分组的服务测试，成员/边界保持、撤销、校验、Studio action、CLI、MCP、快照/WishCheck 原点，以及 UI smoke 中真实浏览器的 pivot 流程。

这一切片补齐了分组 pivot 编辑与只读分组原点证据。实例节点归属编辑见第十五切片；分组变换与自由曲面重复仍未完成。

## 第十四切片已交付：视图计划与必填 turnaround 证据

复核图证据现在自带视角语义，评测也能要求更强的 turnaround 图：

- 预览渲染器会为每张带标签或不带标签的 quad/turnaround 复核 PNG 写入一个 PNG `tEXt` 视图计划：schema、复核图类型、规范的视角顺序与标签、标签/透明标志、图像尺寸、文档 id/修订/单位、yaw，以及 SHA-256 摘要。摘要覆盖规范计划字段与解码后的 RGBA 像素，因此替换或编辑图像会使内嵌计划失效。单视图 PNG 与普通渲染不写入计划。
- `analyzeReviewSheetPng` 现在记录 `viewPlanStatus`（`verified` / `invalid` / `missing`）与解析出的计划。WishCheck 新增 `deliverables.multiview-viewplan` 检查项：验证通过记为 pass；身份、修订或标签不符记为 warn；无效计划记为 warn；无计划则回退旧的纯结构启发式并记 info。结构与视图计划检查彼此独立。
- 数据集 v2.1 保留 v2 的全部 prompt、类别、锚点、容差与人工验收条目，但设置 `requirements.requireTurnaroundEvidence`。`tim3d eval` 现在要求 manifest 含已验证的 F/R/B/L turnaround 计划才通过 case：规范视角与标签、标签已渲染、无 yaw、文档 id/修订/单位匹配、文件新鲜且通过四面板结构检查。quad 或无计划图会以“缺少必需 turnaround”失败。
- 默认许愿交付与指南现在明确要求带标签的 F/R/B/L turnaround，而不再写“quad 或 turnaround 均可”。旧 v2 数据集仍接受 quad；新默认与 v2.1 让更强的证据成为常规路径。
- 覆盖包括 SHA-256 向量、PNG tEXt 插入/替换、quad/turnaround 签章计划、像素绑定篡改检测、JSON 计划篡改检测、WishCheck 计划检查、v2.1 数据集校验，以及使用真实生成图完成的 v2.1 端到端通过与失败测试。

这验证了 Studio 渲染复核图的视角顺序、标签映射、文档修订与像素身份。它不是对任意截图的 OCR：无计划的外部图片仍需人工审阅，轮廓对比也仍未完成。完整的 v2.1 洁净室基线现已记录在[洁净室基线报告](wish-eval/baseline-v2.1-clean.zh-CN.md)。

## 第十五切片已交付：可编辑的实例归属

由 `inst()` 生成的实例节点现在可以在分组间移动，不必手工重写模型：

- `src/core/sculta/inst-source.ts` 扫描 Sculta 块中组为字符串字面量（或省略，表示场景根）的 `inst()` 调用，并按源分组精确匹配。它替换 `group=` 的值；缺失时插入新参数，同时保留注释、字符串、嵌套参数、尾逗号与其他全部源码。
- `tim3d_studio(action="moveInstances", from=..., to=...)`、服务与 `tim3d move-instances <session> <from> <to>` 会移动当前直接位于源分组中的实例节点；源或目标都可以用 `""` 表示场景根。被改写调用的全部副本一起移动；基础实体、子分组与其他分组保持不变。源块原地修改，整个修改是一步撤销。
- 提交前会重放候选文档并比较导出节点路径。如果某个调用的组是非字面量表达式，其节点无法自动移动，编辑会被拒绝，不会留下部分提交。
- 对象面板为直接含有实例节点的分组行加入 Move instances 操作与内联目标路径。内联重命名仍只适用于不含实例节点的分组；两者都可继续使用分组 pivot。新操作图标与双语标签说明只移动直属节点，空路径回到场景根。
- 覆盖包括源码扫描器测试（注释、字符串、省略分组、根与非根调用、尾逗号、精确分组）、单副本与多副本实例的服务测试、基础实体与子分组保持、校验与回滚、撤销/重做、GLB 验证、MCP 工具、Studio action 与 CLI 持久化，以及真实浏览器的检查器流程。

这补齐了字面量 `inst()` group 参数的实例节点归属编辑。它没有让含实例节点的分组通过 `renameGroup` 重命名，不覆盖非字面量 group 表达式，也没有在检查器中提供根实例节点行；这些情况仍需工具/CLI 或手工源码编辑。源路径的 pivot 覆盖留在旧路径，已存在的目标保留自己的 pivot；新目标从默认原点开始。分组变换与自由曲面重复仍未完成。

## 第十六切片已交付：完整的 v2.1 洁净室基线

当前 14 个 prompt 的基准缺口现已补齐：

- 构建提交 `cbc6a5a` 的仅运行时包（不含 docs、源码、scripts、tests、`.qa/` 与 source map），安装到私有 DSH profile；每个 case 复制干净 home/profile，并使用不透明 `r01`–`r14` 根目录及其独立工作区、状态与导出树；prompt 与 case id 留在评估方。
- 14 个会话全部在 DSH 0.3.0-rc.2、`deepseek-official/deepseek-flash`、`reasoningEffort=max`、四个并发 worker 和每 case 60 分钟上限下完成，无超时或恢复。由于本宿主无法递归 `sandbox-exec`，子 shell 使用 `danger-full-access`；cwd、home、profile、PATH 与环境都不含仓库路径，但 OS 级读取隔离与网络隔离仍不存在。
- 评估方为每个会话生成 iso 主图、独立的带标签 F/R/B/L turnaround（内嵌视图计划已验证）、GLB 与 v2.1 WishCheck 报告，且只为需要尺寸的 prompt 传入目标。14 张复核图全部结构化且 `viewPlanStatus=verified`。结果：**13 pass、1 pass-with-warnings、0 fail、0 missing、0 invalid、automatedPass 14**。唯一警告是 L01 的 torus 分段钳制。
- 仅参考锚点按设计工作：没有仓库访问时，四个未固定尺寸的 case 分别选择了 174.2 mm（G04）、324.3 mm（P01）、326.9 mm（P02）与 212 mm（V01）。
- 可工作的 shell 让代理尝试外部收尾。五个代理声明 `finishStage=mixed`，并为 G02、P01、P02、V01、V02 制作外部主视觉（Cycles/Blender）；自动基准仍评估标准 Studio 渲染与 studio finish stage，因此这些外部效果单独展示在 mixed 主视觉接触表上，不在被评估的 GLB 中。
- 没有任何代理会话或日志包含本地 checkout 路径，也没有读取本地数据集。M01 看到 CLI 帮助中的 `docs/wish-eval/wishes.v2.1.json` 路径，V01 读取运行时包的公开 GitHub URL，但两者都没有访问 checkout 或数据集。V01 还搜索了共享的 case 父目录，匹配到通用已安装插件文件（包括相邻插件安装内容），但没有读取相邻 case 的 prompt、状态或 DSH 会话日志。网络访问与可枚举的共享父目录仍是从严格盲测角度的限制。
- 覆盖包括提交的双语[基线报告](wish-eval/baseline-v2.1-clean.zh-CN.md)、三张接触表、[洁净室协议](wish-eval/clean-room.zh-CN.md)与运行时包 source map 测试。本地证据位于 `.qa/wish-eval-clean-full/`，有意不提交。

这补齐了完整洁净室基线缺口。正式逐 case `manualAcceptance` 签收、剥离包元数据/网络隔离后的盲测重跑，以及外部收尾的语义验证仍属于后续工作。

## 第十七切片已交付：嵌套 Rhino 图层

`.3dm` 导出现在以两种结构携带分组层级：

- 每条原生 Sculta 分组路径仍变成一个以完整路径命名的扁平 Rhino 分组，每个 Sculta 网格节点加入其所有祖先分组。基于分组的现有工作流保持不变。
- 导出器还会从相同路径构建嵌套 Rhino 图层树：每个分组段是一层，子层挂在上一段之下（Rhino 完整路径使用 `::`），每个 Sculta 网格位于其最深分组图层。未分组对象与自由曲面对象留在默认图层。
- 场景默认图层默认名为 `Default`；若已有顶层分组使用该名字，则使用下一个空闲的 `Default N`。如果 Rhino 重命名了请求的图层或图层创建失败，导出器会告警；扁平分组仍独立导出。
- 现有工具、CLI 与浏览器 3DM 导出路径共用同一个导出器，因此不需要新参数或控件。
- 覆盖包括嵌套图层路径与父 id、对象图层索引、`Default` 分组名冲突、不同父层下的重复子段名、NURBS 片体留在默认图层，以及扁平分组与祖先归属保持不变。

这补齐了嵌套 Rhino 图层树缺口。NURBS/SubD 部件仍没有分组归属并留在默认图层；分组旋转/缩放、显式原点变换与自由曲面重复仍未完成。

## 第十八切片已交付：分组子树平移

`translateGroup` 是第一个分组变换：

- `tim3d_studio(action="translateGroup", group="hall/roof", by=[0,0,10])` 与 `tim3d translate-group <session> <group> --by x,y,z` 可把该分组及其下方所有基础实体和实例节点按一个向量平移。兄弟分组保持原位。
- 基础实体通过追加的 `part = part | move(dx, dy, dz)` 块移动。子树中的字面量 `inst()` 调用会把 `at=` 包装成平移推导式；支持列表、列表推导、变量列表和单 tuple 形式。`group=` 不是字面量的调用会被拒绝，而不是只移动一部分。
- 在单次可撤销提交前，会重放候选文档，并把每个场景节点的世界空间 GLB 几何中心和分组路径与提交前状态对比。这可以拒绝漏移目标节点、不支持的表达式和误移子树外节点；分组归属必须保持不变。
- 分组 pivot 定义不会被重写。派生的 `center`/`base` 原点会跟随移动后的几何，显式原点保持原坐标。检查器的 Assembly 行以四向箭头与 X/Y/Z 输入框暴露该操作；MCP、CLI 与 Studio action 共用同一条服务路径。
- 覆盖包括子树/兄弟行为、基础实体加实例移动、列表/推导/变量/tuple `at=` 形式、非字面量分组拒绝、无提交验证、撤销/重做、分组原点语义、CLI 持久化、MCP 与浏览器表单。

这交付了分组子树平移，但不等于整个分组变换项：旋转/缩放、显式分组节点原点移动、自由曲面重复/实例化以及 `minVisibleSolids` 实例计数决定仍未完成。

## 第十九切片已交付：基础实体分组旋转

`rotateGroup` 加入下一个分组变换：

- `tim3d_studio(action="rotateGroup", group="rig/frame", rotateDeg=[0,0,90])` 与 `tim3d rotate-group <session> <group> --rotate x,y,z` 让分组子树中的基础实体绕分组当前原点旋转。Sculta 按 X、Y、Z 顺序应用角度制旋转。
- 含实例子树会被明确拒绝；它们需要组合每个实例自身的旋转，当前源码重写器无法可靠读取。对这类分组仍可使用平移。
- 编辑是每个成员一条追加块：`move(-origin) | rot(x, y, z) | move(origin)`。在单次可撤销提交前，会重放候选文档，并把每个场景节点的世界空间 GLB 几何中心与绕保留分组原点的同一欧拉旋转对比。兄弟节点与分组归属必须不变；体积保持不变，pivot 定义不被重写。
- 检查器 Assembly 行只对仅含基础实体的分组显示 Rotate 表单（θX/θY/θZ）。MCP、CLI 与 Studio action 共用同一条服务路径。
- 覆盖包括绕自定义分组原点旋转、兄弟隔离、显式 pivot 保持、组合角度顺序、体积保持、实例拒绝且不提交、撤销/重做、CLI 持久化与浏览器表单。

这补齐了基础实体分组旋转。含实例子树的旋转、分组缩放、显式分组原点变换、自由曲面重复/实例化以及 `minVisibleSolids` 实例计数决定仍未完成。

## 第二十切片已交付：基础实体分组缩放

`scaleGroup` 与平移、旋转一起补齐基础实体分组变换：

- `tim3d_studio(action="scaleGroup", group="rig/frame", scale=[2,1,1.5])` 与 `tim3d scale-group <session> <group> --scale factor|x,y,z` 让分组子树中的基础实体绕分组当前原点缩放。标量因子表示等比缩放；三分量因子表示逐轴缩放；所有因子必须为正。
- 含实例子树会被明确拒绝。对这类分组仍可使用平移；旋转/缩放需要组合每个实例的源码，当前重写器不支持。
- 编辑是每个成员一条追加块：`move(-origin) | scale(sx, sy, sz) | move(origin)`。在单次可撤销提交前，会重放候选文档，并把每个场景节点的世界空间 GLB 几何中心与绕保留分组原点的同一缩放对比。兄弟节点与分组归属必须不变；pivot 定义不被重写。测试还确认体积按因子乘积缩放。
- 检查器 Assembly 行只对仅含基础实体的分组显示 Scale 表单（sX/sY/sZ，默认 1）。MCP、CLI 与 Studio action 共用同一条服务路径。
- 覆盖包括绕自定义 pivot 的逐轴因子、体积缩放、兄弟/归属隔离、等比因子、无效因子与实例拒绝且不提交、撤销/重做、CLI 持久化、MCP 与浏览器表单。

这补齐了基础实体分组平移、旋转与缩放。含实例子树的旋转/缩放、显式分组原点变换、自由曲面重复/实例化以及 `minVisibleSolids` 实例计数决定仍未完成。

## 第二十一切片已交付：复核图模型重渲染验证

WishCheck 现在不只检查内嵌视图计划是否自洽，还检查 Studio 复核图是否仍匹配当前模型：

- 当内嵌视图计划已验证、其文档 id/修订/单位与当前文档匹配，且图像结构可读、尺寸不超过 4096 px 时，服务会按计划中的类型、宽度、labelsRendered、transparent 与 yawDeg 设置从当前会话重新渲染该复核图，再把解码后的 RGBA 像素与提供的文件对比。
- 当文档有可见 SubD 部件时，还会尝试全局 `limitPreview` 渲染变体，因为该选项不在计划内；任一匹配即视为匹配。
- `deliverables.multiview-render` 在匹配时报告通过，在自洽计划解码出的像素与当前模型不一致时报告警告，在跳过对比时报告信息（计划缺失/无效、文档不匹配、结构不可读、超过 4096 px 或渲染错误）。结果写入 manifest 的 `finish.multiview.reviewSheet.modelMatch`。
- 修订不一致的过期计划会跳过对比，但原有视图计划修订警告仍保留。没有计划的外部图片、标签 OCR 与轮廓对比仍不在此检查范围内。
- 覆盖包括匹配的 Studio 复核图、过期计划跳过、被篡改像素但重新盖上自洽计划的复核图在模型不匹配时告警，以及 SubD limit-preview 变体。

这把多视角证据推进到模型像素对比；任意外部图片语义、标签 OCR 与轮廓对比仍是独立工作。已记录的 14 case 洁净室基线早于本检查，未为本检查重跑。

## 第二十二切片已交付：实例感知的分组重命名

`renameGroup` 现在可为整个分组子树重命名基础实体与实例节点：

- 旧路径下的基础实体会追加新路径的 `group()` 赋值。旧路径下方的字面量 `inst()` 调用会把 `group=` 参数原地重写，包括子分组中的调用。仍是一次可撤销修订。
- 候选文档会重放，并把每个场景节点重命名后的分组路径与旧到新映射对比。非字面量实例 `group=` 表达式无法自动编辑，会拒绝整次重命名且不提交；目标冲突、自嵌套、不存在分组与空分组的既有错误保持不变。
- 覆盖仅含实例的分组、基础/实例混合分组与子路径后缀。分组 pivot 覆盖仍留在旧路径，与纯基础实体重命名一致。
- 检查器的内联重命名现在对任何含网格节点的分组开放，包括含实例节点的分组。`moveInstances` 仍处理实例归属的移动；工具、CLI、Studio action 与 UI 共用同一条服务路径。
- 覆盖仅实例与父级重命名、混合基础/实例重命名、源码改写、非字面量拒绝且不提交、撤销/重做与浏览器重命名表单。

这补齐了含实例分组不能重命名的限制。非字面量 `group=` 表达式仍需源码处理；含实例子树的旋转/缩放、自由曲面重复与更深入的外部图片语义仍未完成。

## 后续计划

以下内容有意留到后续：

1. **围绕已记录基线完成发布门禁。** 完整的 v2.1 洁净室自动化运行现已记录（13 pass、1 pass-with-warnings、0 fail、automatedPass 14），采用逐 case 根目录、可用 shell，且无超时。剩余工作是正式的逐 case `manualAcceptance` 签收（包括五个 mixed 外部主视觉），以及可选的更严格盲测：剥离包元数据或隔离网络后重跑。
2. **自由曲面装配与实例语义。** NURBS/SubD 的整体变换已存在，分组归属、命名与 pivot 可通过服务、工具、CLI 与检查器编辑（含字面量实例节点分组重命名），实例节点可通过 `moveInstances` 在分组间移动，分组子树可通过 `translateGroup` 平移，仅含基础实体的子树可通过 `rotateGroup`/`scaleGroup` 旋转/缩放，3DM 也已携带带祖先归属的扁平路径 Rhino 分组与嵌套图层树；剩余工作是自由曲面重复/实例化、含实例子树的旋转/缩放与显式原点变换，以及决定 `minVisibleSolids` 是否应把实例副本算作独立实体。原生 Sculta 分组/实例/阵列表面已存在。
3. **视觉证据深度。** Studio 复核图携带可验证、像素绑定的视图计划，WishCheck 会记录它，并会对当前文档修订的已验证复核图做重渲染像素对比；数据集 v2.1 要求具名 F/R/B/L turnaround，完整的 v2.1 洁净室基线 14 个 case 也都有已验证计划。剩余工作是验证任意外部图片/截图的视角与标签（超出 Studio 来源）、标签 OCR，以及可选的轮廓对比。旧 v1.1/v2 基线继续归档。
4. **仍然真实的内核边界。** NURBS 仍是未裁剪张量积片体；Sculta 仍可能发生布尔近似，目前只作为警告暴露，不自动修复；视口对共面贴花壳仍有 z-fighting 限制。这些是已知边界，不是回归。
5. **一等原生收尾阶段（可选战略投入）。** 当前契约只标注外部收尾，而不把它纳入 Studio。如果 Studio 原生 hero 质量成为产品目标，应集成材料/收尾阶段，而不是把外部步骤藏在伴随脚本里。

> **v0.4.0 状态：** 第一个结构化交接已以 `pov` 导出落地：从同一份 GLB 生成可渲染的 POV-Ray 3.8 场景，支持每次导出的 NURBS 细分，并显式记录收尾阶段。它有意仍是外部交接；POV-Ray 不随包分发，也不被自动调用。上面的一等收尾/材料阶段仍是后续工作。详见 [POV-Ray 离线收尾](POVRAY.md)。

## 每条新许愿功能都应保持的规则

许愿结果必须能从证据重建：类别、模型、验收报告与交付路径。一张漂亮的主渲染图本身不是验收结果；如果某个渲染收尾不在 GLB 里，就不能把它当作 GLB 的资产来展示。
