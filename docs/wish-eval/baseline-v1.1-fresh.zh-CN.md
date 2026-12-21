# 许愿评测 · 全新基线 v1.1

*状态：**全新会话，但带明确说明**。2026-12-21，全部 14 个 case 均由新的隔离 headless 会话使用提交 `614a408` 构建的插件生成，再由当前 CLI 重新渲染并检查。P01 触发 40 分钟超时后被恢复；P02 因 prompt 未给出尺寸而无法通过 v1.1 的尺寸锚点。代理可以读取仓库工作区。细节如下。*

*后续：使用[数据集 v2 的尺寸锚点重评分](baseline-v2-rescore.zh-CN.md)对同一批 manifest 重新汇总，移除了隐藏尺寸失败；下面的洁净室、超时与人工审阅限制仍然成立。*

*已有[无仓库洁净室协议](clean-room.zh-CN.md)、G02 单 case [pilot](baseline-v2-clean-pilot.zh-CN.md)，以及完整的 14 例 [v2.1 洁净室基线](baseline-v2.1-clean.zh-CN.md)。*

![全新基线 3/4 主渲染](baseline-v1.1-fresh-heroes.jpg)

![全新基线带标签四视图](baseline-v1.1-fresh-multiviews.jpg)

## 结果

**14/14 均有 manifest；12 pass、1 pass-with-warnings、1 fail、0 missing、0 invalid；automatedPass 13。**

| Case | 最长边（实际 / 目标） | 自动结果 | 代理墙钟 | 工具调用 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `G01-ivory-die` | 15.994 / 16 ±15% | pass | 6.3 分钟 | 117 | — |
| `G02-lego-brick` | 31.8 / 31.8 ±10% | pass | 3.9 分钟 | 84 | — |
| `G03-rubiks-cube` | 57 / 57 ±10% | pass | 5.3 分钟 | 76 | — |
| `G04-mochi-dino` | 132.722 / 128 ±20% | pass | 7.4 分钟 | 109 | — |
| `P01-teddy-bear` | 312.2 / 314.1 ±20% | pass | ≈113.6 分钟 | 113 | 40 分钟超时，随后恢复会话运行 73.6 分钟；11 个实体；最终主体通过第二次 remesh 修复亏格 |
| `P02-cream-bunny` | 301.296 / 455 ±20% | **fail** | 12.2 分钟 | 108 | 唯一失败；prompt 未给尺寸，455 mm 是隐藏锚点 |
| `L01-temple-of-heaven` | 200 / 200 ±10% | pass-with-warnings | 9.3 分钟 | 68 | 三次 revolve 分段请求被钳制，两段开放旋转轮廓 |
| `L02-taj-mahal` | 200 / 200 ±10% | pass | 9.5 分钟 | 77 | — |
| `L03-chichen-itza` | 200 / 200 ±10% | pass | 6.2 分钟 | 73 | — |
| `L04-sydney-opera-house` | 200 / 200 ±10% | pass | 13.1 分钟 | 142 | — |
| `M01-m8-bolt` | 35.3 / 35.3 ±10% | pass | 5.9 分钟 | 123 | — |
| `M02-spur-gear` | 32.984 / 33 ±10% | pass | 4.9 分钟 | 87 | — |
| `V01-tidal-vessel` | 212 / 212 ±15% | pass | 4.9 分钟 | 121 | — |
| `V02-white-mug` | 120.225 / 120 ±15% | pass | 4.7 分钟 | 54 | — |

14 个 case 全部通过单位、水密/流形/绕向、文件存在性、文件新鲜度、finish stage 与 v1.1 多视角路径要求。P01 的 WishCheck 为 15 pass、0 warn、0 fail、1 info（info 为分离的眼部高光/脚趾垫细节组）。其余 case 均为 `ready`，除 P02（`ready-with-warnings`，随后被必需尺寸门禁判 fail）与 L01（`ready-with-warnings`）。

14 个会话的合计投入为 12,421 代理秒（并发运行时相当于 3 小时 27 分钟）、1,352 次工具调用、1,012 个模型步骤、107.8M provider 记账 token（1.08M 输入、1.23M 输出、105.5M 缓存读取）。这些是工作量数据，不是延迟或金额声明。

## 方法

1. 打包提交 `614a408` 的当前插件（包版本 0.3.0），装入 `DSH_HOME=.qa/dsh-eval-home` 下的私有 `tim3d-wish` profile 副本。没有修改已安装用户 profile；临时凭据副本之后已删除。
2. 使用 DSH 0.3.0-rc.2、模型 `deepseek-official/deepseek-flash`、`reasoningEffort=max`，以及 `wishes.v1.1.json` 中的精确 prompt。每个 case 使用独立工作目录、`TIM3D_STATE_DIR` 与 `TIM3D_EXPORT_DIR`。并发 4 个 case，每进程 40 分钟超时。
3. P01 首次达到超时。随后用 `dsh --session-id … "Continue and finish the task. Deliver the final hero, labeled quad, GLB, STEP/STL exports and WishCheck as required."` 恢复并完成。会话日志包含两轮：被中断的 40 分钟尝试与完成的恢复轮。
4. 代理结束后，评测器把最终 Tim 3D 会话重新渲染为 2048 px iso 主图和带标签 2048 px 四视图，导出 GLB，并用数据集中的精确 prompt、类别、单位、尺寸目标/容差、`caseId` 与 `finishStage=studio` 运行 `tim3d check`。manifest 由 `tim3d eval` 汇总。没有把代理自己交付的渲染/导出当作验收文件。
5. 检查两张联系表是否有明显结构破损，以及毛绒/地标识别度。逐 case 的正式 `manualAcceptance` 仍待完成。

完整本地证据（prompt、代理日志、Tim 3D 会话、14 份 manifest、2048 渲染、四视图、GLB、check 日志、指标与合并结果 JSON）在 `.qa/wish-eval-fresh-full/`，不提交到仓库；提交的是本报告与两张联系表。

## 发现

### 1. 尺寸目标可能变成隐藏要求

`P02-cream-bunny` 是唯一自动失败，而且失败在比例上。代理因为 prompt 未指定尺寸而选择 301 mm；v1.1 的目标 455 mm 继承自已接受的历史小兔。数据集 notes 已写明 prompt 未给出尺寸，运行手册也要求评测器不要把目标写进 prompt。这让尺寸门禁成了隐藏规格。

`G04-mochi-dino`、`P01-teddy-bear` 与 `V01-tidal-vessel` 原则上同样如此。P01 碰巧接近 314.1 mm 锚点；其日志显示它在选择尺度前查阅了仓库中先前产物。下一版数据集应把尺寸写进 prompt，或把未指定尺寸的锚点标为参考值而不是必需目标。

### 2. 工作区没有做读取隔离

基准会话是全新的，但不是洁净室。代理可以读取包含基准数据、历史画廊输出和上轮基准审计的仓库。P01 明确读取了旧的泰迪产物与 `wish-wave5` 伴随材料；G02 检查了规范 LEGO 截图并搜索过基准运行。对于在这个仓库内工作的代理这是现实环境，但它不是盲测。后续运行应在不含仓库产物的空间中执行，或只暴露 prompt 与建模工具。

### 3. P01 是昂贵的超时与恢复案例

P01 是毛绒表面压力 case。前 40 分钟产出了细节完整的泰迪，但未完成交付；续跑又花 73.6 分钟解决几何毛绒的近似并集冲突、导致主体亏格非零的细桥，以及用第二次 remesh 修复。最终泰迪可用，但其墙钟与工具调用不可与其它 case 直接比较，应单独展示。对这类质量循环，明确交付期限并给出拓扑指导，比无限打磨更合适。

### 4. Studio 标准化与收尾限制

这里所有验收渲染都是 `finishStage=studio` 的标准化 Studio 渲染，未使用代理自己的最终渲染。此环境的命令沙箱禁止 Blender/Python 外部执行，因此没有验证外部收尾路径。P02 的“短毛绒”由柔软绒面材质和充棉几何表示，而不是可见绒毛；P01 付出了高得多的代价得到可见几何毛发。人工审阅应把收尾声明视为模型的一部分，不能从标签推断毛发。

### 5. 多视角证据仍是文件级的

v1.1 门禁确认带标签四视图文件存在、足够新且路径不同；它检查路径重叠，不是检查图片中真的包含四个可用视图。联系表是审阅辅助，不是语义校验。内容级验证和真正的 back/left turnaround 仍待实现。

## 这证明什么

- 全部 14 个固定 prompt 都有新的、已保存的 Tim 3D 会话，使用同一插件构建和模型配置。
- 13/14 通过 v1.1 自动门禁；唯一失败来自尺度锚点契约问题，而不是水密或导出失败。
- 新工具链可以为全部类别产出完整、可检查的交付物（主图、带标签四视图、GLB、check manifest）。
- 两个过程问题可复现：隐藏尺寸锚点与工作区级基准可见性。

## 这不证明什么

- 不是洁净室或盲测的首次通过率。
- 不是完整的人工验收签字。
- 成本/延迟数据是无约束探索的总量，不是生产预算。
- 不验证外部渲染收尾或多视角图的语义内容。

## 下一步

1. 给尺寸契约升版（v2）：为缺少尺寸的 prompt 补上尺寸，或把这些锚点改为仅参考；重新评估受影响的 case。
2. 在不含仓库的工作区（或限制文件可见性）中运行基准，消除读取泄漏。
3. 为昂贵的毛绒表面增加明确的逐 case 工作量上限与交付期限；把 P01 的超时/恢复作为单独指标保留。
4. 继续结构编辑：可编辑分组归属与自由曲面重复/实例化仍未进入 UI。

此前的 13 个历史会话加 M02 审计仍保留在 [baseline-v1.zh-CN.md](baseline-v1.zh-CN.md)。
