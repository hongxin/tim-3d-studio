# 许愿评测 · v2.1 洁净室基线

*状态：**完整 14 例无仓库基线**。全部 14 个 prompt 于 2026-12-21 使用提交 `cbc6a5a` 构建的仅运行时插件包，在全新隔离的 headless 会话中运行，并用当前 CLI 按数据集 v2.1 评估。每个 case 在仓库外拥有独立复制的干净 DSH home/profile、工作区、状态与导出树，使用不透明运行名。14 个代理全部完成，没有超时或恢复。宿主无法递归沙盒，因此子 shell 使用 `danger-full-access`；这移除了写入沙盒，但没有移除无仓库路径。网络与 OS 级读取仍开放。结果：**13 pass、1 pass-with-warnings、0 fail、0 missing、0 invalid；automatedPass 14**。详见[隔离限制](#limits)与[洁净室协议](clean-room.zh-CN.md)。*

*更早的 [v1.1 全新基线](baseline-v1.1-fresh.zh-CN.md)与 [v2 尺寸锚点重评分](baseline-v2-rescore.zh-CN.md)仍可阅读，但它们的 manifest 早于内嵌视图计划，不能通过 v2.1。*

![洁净室 v2.1 3/4 渲染](baseline-v2.1-clean-heroes.jpg)

![洁净室 v2.1 带标签的 F/R/B/L 四向环绕复核图](baseline-v2.1-clean-multiviews.jpg)

![代理声明的 mixed/external 主视觉](baseline-v2.1-clean-mixed-heroes.jpg)

## 结果

**14/14 已提交；13 pass、1 pass-with-warnings、0 fail、0 missing、0 invalid；automatedPass 14。**

| Case | 最长边（实际 / 目标） | 自动结果 | 代理耗时 | 工具调用 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `G01-ivory-die` | 15.999 / 16 ±15% | pass | 4.1 分钟 | 73 | — |
| `G02-lego-brick` | 31.8 / 31.8 ±10% | pass | 7.1 分钟 | 83 | mixed 收尾；外部 Cycles 主视觉 |
| `G03-rubiks-cube` | 57 / 57 ±10% | pass | 6.2 分钟 | 91 | — |
| `G04-mochi-dino` | 174.226 / 128 ±20%（参考） | pass | 17.2 分钟 | 162 | 仅参考尺寸 |
| `P01-teddy-bear` | 324.34 / 314.1 ±20%（参考） | pass | 46.4 分钟 | 281 | mixed 收尾；外部 Cycles 毛发；仅参考尺寸 |
| `P02-cream-bunny` | 326.861 / 455 ±20%（参考） | pass | 28.0 分钟 | 135 | mixed 收尾；外部 Cycles 毛发；仅参考尺寸 |
| `L01-temple-of-heaven` | 200 / 200 ±10% | pass-with-warnings | 8.7 分钟 | 94 | 五个 `torus` 调用请求 `segs=128`，被钳制到 96 |
| `L02-taj-mahal` | 200 / 200 ±10% | pass | 7.8 分钟 | 93 | — |
| `L03-chichen-itza` | 200 / 200 ±10% | pass | 8.9 分钟 | 120 | — |
| `L04-sydney-opera-house` | 200 / 200 ±10% | pass | 10.3 分钟 | 146 | — |
| `M01-m8-bolt` | 35.3 / 35.3 ±10% | pass | 16.4 分钟 | 231 | — |
| `M02-spur-gear` | 33 / 33 ±10% | pass | 8.4 分钟 | 116 | — |
| `V01-tidal-vessel` | 212 / 212 ±15%（参考） | pass | 9.7 分钟 | 116 | mixed 收尾；外部 Blender 主视觉；仅参考尺寸 |
| `V02-white-mug` | 121.005 / 120 ±15% | pass | 23.0 分钟 | 242 | mixed 收尾；外部 Cycles 主视觉 |

14 个 case 全部通过单位、水密/流形/绕向、文件存在性、文件新鲜度、finish stage、必填多视角与可验证 turnaround 计划要求。全部 14 张复核图都是结构化的 2×2 turnaround，`viewPlanStatus = verified`；没有缺失或无效。唯一的自动告警是 L01 的五次 torus 分段钳制；其几何、导出与证据都通过。

14 个并发的代理会话累计耗时 **12,131.9 秒（3 小时 22 分钟）**，整轮实际运行 **65.2 分钟**，共 **1,983 次工具调用**、**1,661 个模型步骤**、**245.5M provider 计入 token**（1.47M input、1.67M output、242.4M cache reads）。14 个 case 全部使用了 shell；使用最多的工具是 `bash`（596 次）、`tim3d_studio`（531）、`read_image`（463）与 `tim3d_solid`（260）。表中的代理耗时是逐 case 耗时，不是整轮墙钟时间。

## 方法

1. 用 `npm run pack:runtime` 构建提交 `cbc6a5a` 的仅运行时包。它包含构建后的插件/CLI/MCP bundle、locale、声明文件与 DSH patch；不含 `docs/`、`src/`、`scripts/`、`tests/`、`.qa/` 与 source map。该包安装到仓库外的临时 `HOME`/`DSH_HOME` 下私有 `tim3d-wish-clean` profile。
2. 将干净基础环境为每个 case 复制一次。每个副本在各自不透明 `r01`–`r14` 运行 id 下拥有 `work/`、`state/`、`exports/`。case id、标题与评估方映射都留在代理目录之外。prompt 作为 headless 任务参数传入。
3. 使用 DSH 0.3.0-rc.2、`deepseek-official/deepseek-flash`、`reasoningEffort=max`，四个并发 case，每个 case 60 分钟进程上限。全部会话正常退出。
4. 本宿主的 harness 本身处于文件系统沙盒内，无法递归探测 `sandbox-exec`，因此子 shell 使用 `--permission-mode danger-full-access --approval-policy never`。工作目录、HOME、DSH_HOME、PATH、TMPDIR 与 TIM3D 路径仍没有仓库路径；没有 OS 级读取隔离，网络保持开放。
5. 每个代理退出后，评估方使用 checkout 的 CLI（不使用代理侧证据文件）渲染 2048 px iso 主图、独立的 2048 px 带标签 F/R/B/L turnaround（视图计划由 Studio 内嵌），导出 GLB，并运行 `tim3d check`，传入 case 类别、精确 prompt、单位和 `finishStage=studio`。只有 `maxDimensionRequired` 为真时传入尺寸目标；v2.1 参考-only 锚点不注入。
6. 用 `tim3d eval docs/wish-eval/wishes.v2.1.json` 汇总 14 个 manifest。本地证据（prompt、代理日志、状态、评估渲染、GLB、manifest、指标与复制的 DSH 会话日志）位于 `.qa/wish-eval-clean-full/`，有意不提交。

## 发现

### 1. 已记录完整的 v2.1 洁净室证据

当前全部 14 个 prompt 都在逐 case 临时根目录中运行，并产出 v2.1 证据集。14 张复核图都有已验证的 turnaround 视图计划；没有缺失或无效 case。更早的 v1.1 运行有一次隐藏尺寸失败与 P01 超时/恢复；本次两者都没有。剩余告警是 L01 重复出现的 torus 分段钳制，早在旧基线中已报告。

### 2. 仅参考尺寸锚点按预期工作

四个 prompt 未固定尺寸。在没有仓库产物的情况下，代理分别选择了 174.2 mm（恐龙）、324.3 mm（泰迪熊）、326.9 mm（兔子）与 212 mm（器皿）。在 v1.1 下，455 mm 兔子锚点本会隐藏失败；在 v2.1 下它是仅参考，因此 case 通过。已固定的锚点全部通过各自容差。

### 3. 可工作的 shell 改变了代理行为

全部 14 个会话都使用了 shell。五个代理没有停在 Studio 输出，而是声明 `finishStage=mixed`，并制作了自己的外部主视觉：G02（Blender Cycles ABS 灯光）、P01 与 P02（Cycles 短毛）、V01（Blender 灯光/合成）与 V02（双通道 Cycles 白釉渲染）。mixed 主视觉接触表展示了这些外部图。自动基准仍使用标准化的 Studio 主图/turnaround、GLB 与 `finishStage=studio` 检查，因此这些外部收尾不在被评估的 GLB 中；代理自己的 mixed 收尾声明与 note 保留在工作证据中。P01 在 46.4 分钟内完成，没有 case 触碰 60 分钟上限。

### 4. 洁净室边界与仍可见的线索

没有任何代理会话或日志包含本地 checkout 路径，也没有访问本地数据集。两个会话遇到了包级线索：M01 运行 CLI 帮助，其中给出 `docs/wish-eval/wishes.v2.1.json`；V01 读取插件 `package.json`，其中暴露公开 GitHub 仓库 URL。两者都没有读取 checkout 或数据集。V01 还搜索了共享的 case 父目录以查找一个建模关键词；匹配项是通用的已安装插件文件（包括相邻插件的安装内容），而不是 case prompt、状态或 DSH 会话日志，它也没有打开相邻 case 的 state/session 树。共享父目录仍可枚举，这提示未来运行应使用互不相交的父目录或更早清理已完成根目录。由于网络仍开放，若要做严格盲测，仍需剥离包元数据或隔离网络；本次运行证明的是无仓库路径，而不是对公网的盲性。

### 5. 人工审阅状态

三张接触表经过非正式审阅。14 个模型都能读作目标主体，没有明显结构失败；总览单独展示了 mixed 收尾的外部主图，因为五张纯 Studio 主图不显示声明的 render-only 收尾。部分检查使用了源码/GLB 检视（例如 G01 的对面对应点数、G02 的三根底部管与浮雕 LEGO 标志）。正式的逐 case `manualAcceptance` 勾选验收仍是独立的审阅任务。

<a id="limits"></a>
## 限制

- **没有 OS 级读取隔离。** 仓库仍在机器上；本运行只把它从 cwd、HOME、PATH、profile、包内容与环境移除。若代理知道绝对路径，仍可能找到它。
- **并发根目录共享父目录。** 14 个临时 case 根目录位于同一个 `/private/tmp` 父目录下。V01 遍历该父目录寻找插件文本，看到了相邻插件的安装内容；它没有打开相邻 case 的 prompt、状态或会话日志。使用互不相交的父目录和更早清理会收紧这一边界。
- **网络保持开放。** 代理可以研究公开参考。M01 与 V01 遇到了公开的包/CLI 元数据，如上所述。
- **写沙盒被移除。** 嵌套宿主回退需要 `danger-full-access` 才能让内层 shell 工作。它偏离首选的 `workspace-write` preset；本运行的隔离声明只涉及仓库路径，不涉及 OS 写边界。
- **人工签收未完成。** 标准化自动审阅 14/14 通过，但逐 case 人工清单尚未正式签收。
- **外部收尾不在 GLB 中。** 五个代理声明 mixed 收尾并产出外部主视觉。自动证据使用 Studio 渲染；GLB 仍是可用的原生几何。任意外部截图的语义验证（超出 Studio 来源）、标签 OCR 与轮廓对比仍未完成。

这是当前 14 个 prompt 的完整无仓库自动 v2.1 基线，不是严格网络隔离或已完成正式人工签收的发布门禁。
