# 许愿评测 · v2

*一个固定、版本化的许愿契约基准。交付物是许愿集合、尺寸目标与人工验收条目；评测工具负责验证每个 case 的 WishCheck 证据。*

## 文件

- [`wishes.v2.json`](wishes.v2.json) —— 当前 14 例数据集：保留 v1.1 的 prompt 与必需多视角证据，同时把 prompt 未指定尺度、来自画廊的尺寸标为参考值（`G04`、`P01`、`P02`、`V01`）；其他尺寸锚点仍为必需。
- [`wishes.v1.1.json`](wishes.v1.1.json) —— 全新 v1.1 基线使用的上一版 14 例数据集；当时全部画廊锚点均为必需。保留用于归档 manifest。
- [`wishes.v1.json`](wishes.v1.json) —— 原始 v1 数据集（prompt 相同，无多视角要求）。保留用于更早的归档 manifest。发布后的版本不要原地修改；增加门禁用新的 minor 版本，改 prompt 或尺寸锚点时用新的 major 版本（例如 v3）。
- [`baseline-v1.zh-CN.md`](baseline-v1.zh-CN.md) —— 混合基线：13 个历史画廊会话加一次 fresh M02 齿轮运行，用当前 CLI 重新渲染并检查；它不是完整的 14 例全新基线。
- [`baseline-v1.1-fresh.zh-CN.md`](baseline-v1.1-fresh.zh-CN.md) —— 第一次完整的 14 例全新运行，附超时/恢复、隐藏尺寸锚点与工作区可见性说明。
- [`baseline-v2-rescore.zh-CN.md`](baseline-v2-rescore.zh-CN.md) —— 用数据集 v2 对同一批 v1.1 manifest 重新评分；不运行新模型，移除隐藏尺寸失败。
- [`baseline-v2-clean-pilot.zh-CN.md`](baseline-v2-clean-pilot.zh-CN.md) —— 使用仅运行时插件压缩包和隔离 profile 的 G02 单 case 无仓库 pilot；不是完整的洁净室基线。
- [`clean-room.zh-CN.md`](clean-room.zh-CN.md) —— 无仓库协议、命令与剩余隔离限制。
- CLI 中的 `tim3d eval` —— 校验数据集，并汇总匹配的 WishCheck manifest。

## 已自动化的部分

```bash
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.json --manifests ./wishcheck-manifests --json
```

会校验数据集 schema，按 `caseId` 匹配 manifest，并检查 manifest 中记录的门禁：

- category、prompt、case id 与预期单位匹配；
- `maxDimensionRequired` 为 true 时，尺寸目标与容差已声明且检查通过；参考值锚点只记入结果，不作为门禁；
- 可见实体数量下限与仅实体就绪状态符合 case 期望（v1 统计命名基础 Sculta 实体；实例副本记录在装配信息里，不加入该数量）；
- finish stage 已声明（external/mixed 需要 `finishNote`）；
- render、multi-view 与 export 文件存在、非空，且相对于文档修订是新鲜的；multi-view 路径必须不同于主渲染路径。
- 在能读取文件的主机上，提供的复核图 PNG 会被检查是否为方形 2×2、四个非空面板和类似标签的标记；不匹配会记为 WARN（在 v2 中为建议性）。

没有 manifest 的 case 记为 `missing`；重复/畸形 manifest 记为 `invalid`。没有 FAIL 但有 WARN 的 manifest 记为 `pass-with-warnings`。

## 未自动化的部分

- **建模本身。** 基准 prompt 仍需在隔离的 DSH profile/会话中运行；[洁净室协议](clean-room.zh-CN.md)描述了仅运行时包与临时环境。评测工具不调用 LLM。
- **视觉验收。** 像不像、构图、细节可读性、复核图实际的相机/标签身份和毛绒收尾是否可信仍要人工看；每个 case 的 `manualAcceptance` 就是验收单。
- **成本。** 工具轮数、墙钟时间与人工后处理不在 WishCheck 中。请在运行记录里单独填写（例如取自 DSH 会话日志）。manifest 是产物门禁，不是完整的成本记录。

## Cases

| id | category | 尺寸目标 | 标题 |
| --- | --- | --- | --- |
| `G01-ivory-die` | general | 16 mm ±15% | Ivory die |
| `G02-lego-brick` | general | 31.8 mm ±10% | LEGO 2×4 brick |
| `G03-rubiks-cube` | general | 57 mm ±10% | Rubik’s cube |
| `G04-mochi-dino` | general | 128 mm ±20% | Mochi dinosaur |
| `P01-teddy-bear` | plush | 314.1 mm ±20% | Cream plush teddy bear |
| `P02-cream-bunny` | plush | 455 mm ±20% | Cream plush bunny |
| `L01-temple-of-heaven` | landmark | 200 mm ±10% | Temple of Heaven |
| `L02-taj-mahal` | landmark | 200 mm ±10% | Taj Mahal |
| `L03-chichen-itza` | landmark | 200 mm ±10% | Chichen Itza |
| `L04-sydney-opera-house` | landmark | 200 mm ±10% | Sydney Opera House |
| `M01-m8-bolt` | mechanical | 35.3 mm ±10% | M8×30 hex bolt |
| `M02-spur-gear` | mechanical | 33 mm ±10% | 20-tooth spur gear |
| `V01-tidal-vessel` | vessel | 212 mm ±15% | Tidal Vessel |
| `V02-white-mug` | vessel | 120 mm ±15% | White ceramic mug |

没有写明尺寸的 prompt（例如原始 teddy、bunny、dino、Tidal Vessel）使用已接受画廊结果的尺寸锚点。它们属于本版本，只能在新的数据集版本中修改。

## 运行流程

1. 冻结环境：记录仓库 commit、安装的插件/包版本、DSH 版本、模型/供应方与日期；每个 case 使用隔离 profile/会话。
2. 把 case 的 `prompt` 原样交给 Agent（不要附带预期尺寸或人工验收单）。可以逐条运行或并行批量，但要记录隔离方式。
3. 让 Agent 完成模型，产出默认 2048 px 3/4 PNG + GLB。如果本次运行没有生成复核图，就在最终会话上补渲染后再跑 WishCheck：可用 2048 px 带标签的 F/R/T/ISO 四视图（`view=quad`），或为得到真正的背面/左侧覆盖而使用 2×2 的 F/R/B/L 四向环绕图（`view=turnaround`），都要开启 labels。如果用了外部收尾（例如 Cycles 毛发），记录 `finishStage` 与 `finishNote`。
4. 对结果会话运行 WishCheck。最好由评测方在 Agent 结束后单独运行，避免目标尺寸泄漏进建模 prompt。传入 `caseId`、原样 `prompt`、category、预期单位、finish stage 和 render/multi-view/export 路径。只有 `maxDimensionRequired` 为 true 的必需锚点才传入 `expectedMaxDimension` 与容差；为 false 的参考锚点应省略目标，或只把结果当作参考信息而不是门禁。把 manifest 写为 `<caseId>.wishcheck.json`。
5. 对照该 case 的 `manualAcceptance` 逐项检查 3/4 渲染与多视角图（复杂对象加看侧面/顶部/背面），并单独记录视觉结论。
6. 把 manifest 放进一个目录，运行上面的汇总命令。数据集、manifest、渲染、多视角图与导出文件都随运行记录保存。

单个 case 示例（替换 session 与文件路径；数值来自 `wishes.v2.json`）：

```bash
node bin/tim3d.mjs render <session> --view quad --labels --size 2048 --out ./runs/G01/g01-quad.png
# 可选：带真正背面/左侧视角的更强复核图
node bin/tim3d.mjs render <session> --view turnaround --labels --size 2048 --out ./runs/G01/g01-turnaround.png
node bin/tim3d.mjs check <session> \
  --category general --case-id G01-ivory-die \
  --prompt "帮我建个象牙白骰子，圆润一点，单位 mm。" \
  --expected-unit mm --expected-max 16 --tolerance 15 \
  --finish-stage studio \
  --render ./runs/G01/render/g01.png --multiview ./runs/G01/g01-quad.png \
  --export ./runs/G01/export/g01.glb \
  --out ./wishcheck-manifests/G01-ivory-die.wishcheck.json
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.json --manifests ./wishcheck-manifests
```

如果由建模 Agent 自己调用 `tim3d_studio(action="check")`，同样要传入 `caseId`、`prompt`、目标、finish stage 与证据路径（包括独立的 `multiviewPath`）；评测工具无法补回未被记录的元数据。

## 结果解释

- `pass`：自动门禁与要求全部通过，且没有 WARN。
- `pass-with-warnings`：自动要求通过，但报告中有需要审阅的 WARN。
- `fail`：至少一个必需门禁或 manifest 要求未通过。
- `missing` / `invalid`：没有可用 manifest / case 数据重复或畸形。
- 每条结果仍需要人工视觉验收。声明 `finishStage="external"` 等于声明最终图片包含 GLB 里没有的内容；它不能证明 GLB 包含这个收尾效果。

契约与后续切片见[许愿可靠性计划](../WISH_RELIABILITY.zh.md)。
