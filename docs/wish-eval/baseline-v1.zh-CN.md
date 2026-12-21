# 许愿评测 · 基准 v1 混合审计

*第一次完整的 14 例全新运行及其注意事项见 [baseline-v1.1-fresh.zh-CN.md](baseline-v1.1-fresh.zh-CN.md)。*

*状态：**混合基线**。13 个模型来自历史画廊会话，用当前 CLI 重新渲染、导出并检查；M02 是一次全新的隔离 headless 运行。它仍不是完整的 14 例全新 prompt → 模型基线。数据集 v1.1 加入多视角门禁后，13 个历史会话补充了带标签四视图，M02 也按同一契约运行。*

![回放基准联系表](baseline-v1-contact-sheet.jpg)

同样 13 个会话的多视角图：

![回放基准多视角联系表](baseline-v1-multiview-contact-sheet.jpg)

## 结果

共 14 个 case。13 个能找到历史会话；新增的 M02 齿轮已经用当前工具插件完成了一次全新的运行。

| Case | 历史会话 | 修订 | 自动门禁 | 备注 |
| --- | --- | --- | --- | --- |
| `G01-ivory-die` | `b581172f` | 25 | pass | 16 mm |
| `G02-lego-brick` | `3015f867` | 20 | pass-with-warnings | snapshot：倒角宽度被钳制 |
| `G03-rubiks-cube` | `d1e70a3a` | 5 | pass | 57.36 mm |
| `G04-mochi-dino` | `c44713ed` | 8 | pass | 128.134 mm |
| `P01-teddy-bear` | `c28007fd` | 4 | pass | 连通组 info；Studio-only 收尾 |
| `P02-cream-bunny` | `9c47dd57` | 19 | pass | 连通组 info；Studio-only 收尾 |
| `L01-temple-of-heaven` | `1af0860c` | 26 | pass-with-warnings | snapshot：分段数被钳制 |
| `L02-taj-mahal` | `99ae411f` | 22 | pass-with-warnings | snapshot：开放旋转轮廓端点被接到轴上 |
| `L03-chichen-itza` | `d7723703` | 15 | pass | — |
| `L04-sydney-opera-house` | `becb8f89` | 169 | pass | — |
| `M01-m8-bolt` | `021b89c5` | 16 | pass | — |
| `M02-spur-gear` | `9944ff79` | 10 | pass | **fresh** 当前插件运行；33×10 mm；1 个水密实体 |
| `V01-tidal-vessel` | `cli-vessel` | 3 | pass | 内置参考状态 |
| `V02-white-mug` | `9b1c3508` | 3 | pass | — |

合并自动汇总（13 历史 + fresh M02）：**14/14 有 manifest；11 pass、3 pass-with-warnings、0 fail、0 missing、0 invalid**。14 个全部通过单位、尺寸、文件存在性、新鲜度、finish stage 与 v1.1 多视角证据要求。P01、P02、L01、L02 的多连通细节组以 info 报告。

## 方法

1. 把 `~/.tim-3d-studio/sessions` 中相关历史会话复制到工作区私有副本；原会话未修改。
2. 用当前仓库 CLI 按 iso 与带标签四视图各重新渲染 2048 px，并重新导出 GLB。
3. 用数据集中的原样 prompt、category、单位、尺寸/容差、`caseId` 和 `finishStage=studio`，加上新生成的 render、multi-view 与 export 路径，运行 `tim3d check`。
4. 用 `tim3d eval` 对 `wishes.v1.1.json` 汇总 manifest。

5. M02 使用精确原样 prompt，在隔离 headless DSH profile 中运行（插件包由提交 `13ca496` 打包），状态与导出目录独立。之后重新渲染 2048 px 主图与带标签四视图、导出 GLB，并用数据集元数据（33 mm ±10%，`finishStage=studio`）运行 WishCheck、记录 manifest。
6. 把 13 份历史 manifest 与 M02 manifest 合并，用 `tim3d eval` 对 `wishes.v1.1.json` 汇总。

历史证据在 `.qa/wish-eval-baseline/`；M02 fresh 运行在 `.qa/wish-eval-fresh/M02-spur-gear/`。二者都不提交；提交图片与本报告。

## 发现

### 1. 连通分量警告过宽

第一轮审计把每个多连通部件都判成 warning，产生了 5 个嘈杂的 `ready-with-warnings`。眼睛高光、腮红、脚趾、柱子、门窗、trims 和宝顶等分组细节是合法的。`solids.single-component` 现在把这些组作为 **info** 报告，同时保留组件列表。门禁提示作者单独检查主体；显式的“主体部件”语义检查留作后续工作。

### 2. snapshot 警告是真实但独立的信号

三个 case 仍有引擎快照警告：

- LEGO：倒角宽度为了适配边缘几何被钳制；
- 天坛：过高细分/圆环分段请求被引擎上限钳制；
- 泰姬陵：开放旋转轮廓从未到达轴线，两端被接到轴上。

这些保留为 warning 而不是 failure：它们说明实际几何与请求参数有差异，而不是非流形几何。

### 3. Studio-only 渲染暴露了收尾缺口

这些图使用当前 Studio 渲染器。泰迪和兔子看起来柔软，但没有渲染毛发纤维；已接受画廊版本用了外部毛发收尾。本基准所有 case 声明 `finishStage=studio`，所以没有声称 GLB 自带毛发属性。收尾仍需人工审阅。

### 4. 新齿轮 case 现在已有一次 fresh 运行

`M02-spur-gear` 已按数据集原样 prompt 在隔离 headless profile 中运行。结果是一个水密机械实体（3,668 三角形），20 齿、整体 33 × 10 mm，带 5 辐条减重窗和 8 mm 中心孔。WishCheck 报告 16/16 检查通过，`finishStage=studio`。运行墙钟时间约 4 分钟。

### 5. 哪些仍是历史结果

其余 13 个 case 仍来自已保存的画廊会话，本次没有重新生成。请区分 M02 的 fresh 结果与 13 个历史结果。

## 人工审阅

联系表只是审阅辅助，不能替代验收。初步目视检查未发现 13 张历史渲染有明显结构破损；上面提到的毛绒收尾是预期未闭合项。M02 fresh 主图与四视图显示 20 齿、居中中心孔与五个减重窗；顶视图干净。

### M02 fresh 图片

![M02 齿轮主渲染](runs/M02-spur-gear/hero.png)

![M02 齿轮带标签四视图](runs/M02-spur-gear/multiview.png)

除 M02 的抽样检查外，逐项对照每个 case 的 `manualAcceptance`（复杂对象还需侧面/背面）的正式人工验收仍待完成。

## 这不证明什么

- 不能证明 14 个固定 prompt 的全新首次通过率：13 个模型来自此前的、编排方式不同的运行；只有 M02 是 fresh。
- 13 个历史 case 不提供逐项工具轮数、墙钟时间和人工后处理，也不包含外部收尾阶段。
- M02 fresh 运行使用提交 `13ca496` 打包的插件；之后的代码变化没有体现在这次运行中。

下一个完整的全新基线是在隔离 profile 中重新跑完 14 个 prompt，并把 manifest 与人工验收表一起保存。运行手册见 [README.zh-CN.md](README.zh-CN.md)。
