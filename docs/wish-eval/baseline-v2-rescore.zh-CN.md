# 许愿评测 · v2 尺寸锚点重评分

*状态：**契约修正，不是新的模型运行**。用数据集 v2 重新评分 v1.1 全新会话的 14 份 manifest。v2 保留 v1.1 的全部 prompt、类别、人工验收项、单位、容差、最少实体和证据要求；只把四个来自画廊、但 prompt 未指定尺寸的锚点标记为参考值。*

底层全新运行见 [baseline-v1.1-fresh.zh-CN.md](baseline-v1.1-fresh.zh-CN.md)，当前固定数据集见 [wishes.v2.json](wishes.v2.json)。

同一份 v2 契约下已有单 case 的无仓库 pilot，见 [baseline-v2-clean-pilot.zh-CN.md](baseline-v2-clean-pilot.zh-CN.md)；它还不是完整的 14 case 洁净室基线。

## 变化

- 数据集 v2 增加 `expected.maxDimensionRequired`；有尺寸锚点时默认 `true`。
- `G04-mochi-dino`、`P01-teddy-bear`、`P02-cream-bunny`、`V01-tidal-vessel` 设为 `false`。它们的 prompt 指定了对象但没有指定尺度；画廊尺寸继续保留为人工审阅参考值。
- `tim3d eval` 对参考锚点跳过自动目标检查，并在结果中记录 `dimensionAnchor: "reference-only"`；其他锚点仍为必需。
- 重评分命令：

```bash
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.json \
  --manifests .qa/wish-eval-fresh-full/manifests --json
```

## 结果

**14/14 有 manifest；12 pass、2 pass-with-warnings、0 fail、0 missing、0 invalid；automatedPass 14。**

| Case | v1.1 自动结果 | v2 自动结果 | v2 尺寸锚点 |
| --- | --- | --- | --- |
| `G04-mochi-dino` | pass | pass | 参考值 |
| `P01-teddy-bear` | pass | pass | 参考值 |
| `P02-cream-bunny` | **fail** | **pass-with-warnings** | 参考值 |
| `V01-tidal-vessel` | pass | pass | 参考值 |
| `L01-temple-of-heaven` | pass-with-warnings | pass-with-warnings | 必需 |
| 其余九个 | pass | pass | 必需 |

`P02-cream-bunny` 从 fail 变为 pass-with-warnings。它的现有 manifest 是按旧的 455 mm 目标生成的，因此仍带有 301.296 mm 的 `dimensions.expected` 警告；v2 将该目标标为参考值，因此不因此判失败。

未来使用 v2 运行时，应为参考锚点省略 `expectedMaxDimension`（或只把检查结果当作参考），不要让可选的画廊尺寸在 manifest 中表现为目标失败。

## 证明了什么，没证明什么

它移除了自动基准契约中的隐藏尺寸门禁，同时不改变 prompt 和任何视觉/证据要求，并保留参考尺寸供人工审阅。

它**不是**洁净室基线：仍使用同一批 v1.1 会话，代理可以读取仓库；也没有解决 P01 的超时/恢复成本、完成人工验收，或验证多视角图像内容（WISH_RELIABILITY 中记录了后来加入的建议性复核图结构检查）。这些仍在 [WISH_RELIABILITY.zh.md](../WISH_RELIABILITY.zh.md) 中列为后续工作。

## 下一步

在没有仓库产物的独立工作区中运行洁净室基线，并记录 v2 锚点政策与剩余需要 prompt 明确精度的项目。
