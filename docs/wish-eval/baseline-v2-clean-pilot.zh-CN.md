# Wish 评测 · 无仓库洁净室 pilot（G02）

*状态：**单 case 协议 pilot**，不是完整的洁净室基线。一个新的无头会话在仓库之外的临时 home、profile、工作区、状态目录和导出目录中，用仅运行时插件压缩包运行了数据集 v2 的 G02。代理的 cwd、home、插件包和环境里都没有仓库路径；临时目录使用了 case 标签命名，日志中没有检出路径或数据集文件名。它仍拥有正常操作系统读取权限，且 shell 工具不可用；见[限制](#限制)。*

*后续：完整的 14 例 v2.1 洁净室运行记录在 [baseline-v2.1-clean.zh-CN.md](baseline-v2.1-clean.zh-CN.md)。*

![洁净室 G02 主图与带标签四视图](clean-pilot-g02.jpg)

## 结果

最终保存的会话由评估方用仓库 CLI 渲染并检查，不使用代理侧文件：

| 字段 | 值 |
| --- | --- |
| Case | `G02-lego-brick`（`general`） |
| 数据集 | [`wishes.v2.json`](wishes.v2.json)，prompt 未改 |
| 会话 | 全新、修订 20、1 个 turn、1 个水密 Sculta 实体 |
| 边界 | 31.8 × 15.8 × 11.36 mm；最长边 31.8 mm |
| 自动化 | **1/1 pass**，结论 `ready`（15 pass、0 warn、0 fail、1 info） |
| 复核图 | 2048×2048 quad；4/4 非空、4/4 类似标签面板；结构检查通过 |
| 代理投入 | 墙钟 197.4 s、56 步、67 次工具调用、总计 3,719,552 tokens（其中 3,622,912 为缓存读取） |
| 验收文件 | 2048 px iso 主图、2048 px 带标签 quad、GLB、WishCheck manifest |

单 case v2 评测结果为 `pass 1, fail 0, automatedPass 1`。正式的逐 case `manualAcceptance` 仍需单独审阅；上面的 contact sheet 显示了一个可辨认的红色 2×4 积木，带凸点与标志，没有明显结构缺陷。

v2 的参考锚点规则不影响此 case：G02 仍要求 31.8 ±10% 的目标尺寸，实测 31.8 mm 通过。评估方未使用代理自己导出的文件。

## 使用的环境

| 层 | 值 |
| --- | --- |
| 运行时 | 来自源码提交 `46bd360` 的 `npm run pack:runtime` 压缩包（17 个文件；无 `docs/`、`src/`、`scripts/`、`tests/` 或 `.qa/`） |
| DSH | 0.3.0-rc.2，私有临时 `DSH_HOME` 与 `tim3d-wish-clean` profile |
| 代理 | `deepseek-official/deepseek-flash`，`reasoningEffort=max` |
| 工作区 | `/private/tmp/tim3d-clean-g02/runs/G02/work`；状态和导出在同级临时目录，位于检出之外 |
| 环境 | 临时 `HOME`、`DSH_HOME`、`TMPDIR`；临时 `PATH` 链接；不含仓库路径 |
| 凭据 | 复制到临时 `DSH_HOME`，权限 `0600`，位于代理工作区之外 |
| 契约 | v2 prompt/要求；由评估方渲染和运行 WishCheck |

代理的 36 次 `tim3d_studio`、11 次 `tim3d_solid`、5 次 `web_fetch`、2 次 `web_search` 及其他调用均在隔离 profile 中执行。扫描 CLI 日志与解压后的 DSH 会话日志，`/Users/hongxin/Workspace`、`tim-3d-studio`、`wish-eval`、`wishes.v1`、`wishes.v2`、`baseline-v1`、`.qa/` 的出现次数均为 0。prompt 本身也不包含仓库路径。

本地证据（prompt、DSH 日志、2048 渲染、GLB、WishCheck manifest、运行时元数据、会话日志与指标）位于 `.qa/wish-eval-clean-pilot/G02/`。该目录被忽略、不提交，沿用前几次基线的约定。

## 限制

- **只有单个 case。** 这验证了运行时包与隔离 profile 的设置，并未关闭 14 case 的洁净室基线要求。
- **没有操作系统级读取拒绝。** 仓库仍存在于机器上。Pilot 移除了此前会把代理引向它的工作区、home、插件包和环境路径；但若代理知道检出的绝对路径，仍可能读取它。完全盲测需要在没有该检出的临时主机或容器中运行。
- **内层 shell 不可用。** Pilot harness 本身运行在当前环境的文件系统沙盒中，子 DSH 无法探测 `sandbox-exec`；它唯一的 `bash` 调用以“no sandbox backend usable”失败。建模工具、图片读取、Web 工具和文件修补工具仍可用。可比的完整运行应从具备可用沙盒后端的终端/容器启动，并检查这个失败。
- **网络开放。** 代理查阅了公开的 LEGO 尺寸资料。网络访问被允许，但这也意味着本次不是网络隔离运行。
- **目录名包含 case id。** Pilot 的临时工作区路径以 case id 命名。它没有出现在代理日志里，但后续运行应使用不透明运行 id（协议已如此建议）。
- **没有人工签字。** 图片看起来正确，但完整的正式 `manualAcceptance` 清单尚未完成。

方法、命令和进一步隔离方案见[无仓库洁净室协议](clean-room.zh-CN.md)。
