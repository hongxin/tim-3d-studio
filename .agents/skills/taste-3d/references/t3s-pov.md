# Tim 3D Studio + POV-Ray · 审阅与最终渲染

> Studio PNG 是交互预览；最终光线跟踪静帧由原生 `.pov` 场景导出 + 外部 POV-Ray 3.8 生成。
> 插件不打包、不自动调用 POV-Ray。场景参数与完整边界见 `docs/POVRAY.md`。

## 1. 证据阶梯

| 目的 | 工具/方法 | 证据标签 |
| --- | --- | --- |
| 语义、范围、警告 | `tim3d_studio(action="inspect")` | Geometry |
| 拓扑/边界/曲率/接触 | `tim3d_ddg(action="inspect")` | Geometry |
| NURBS 精确接缝/连续性 | `tim3d_nurbs(action="analyze")` | Geometry |
| SubD 极限/显示 | `tim3d_subd(action="inspect")`、`action="limit"` | Geometry |
| 快速构图/明暗检查 | `tim3d_studio(action="render")` | Render |
| 最终场景 | `tim3d_studio(action="export", format="pov", ...)` 或 `tim3d export ... --format pov` | Geometry → finish input |
| 最终光线跟踪图 | 外部 POV-Ray 3.8 读取 `.pov` 后渲染 | Render |
| 最终交付 | `tim3d_studio(action="export", format="glb", ...)` / `tim3d export ... --format glb` | Both（由目标工具打开） |

`tim3d_ddg` 的 NURBS 分析基于焊接 model-space tessellation，SubD 基于 derived display mesh，不是精确 NURBS limit；结果依赖细分，用来发现趋势和可疑位置，不是生产公差证书。

## 2. 审阅图

Studio（快、无外部依赖）：

- `tim3d_studio(action="render", view="iso", size=1200)`；可加 `labels=true`。
- 多角度：`view=front|right|left|top|quad|turnaround`；几何/显示检查可加 `limitPreview=true`（SubD）——开放带标签笼会回退并警告。
- 保留目标输出尺寸的图；缩略图用于轮廓/家族一致性。

最终光追图：

```bash
tim3d export <session> --format pov \
  --out <path>/scene.pov --tessellation 16,16,512 \
  --no-floor --rig-scale 1.6 \
  --extra-light x,y,z,r,g,b \
  --floor-color "#BFE8FF" --background "#BFE8FF"

cd <path>
povray +Iscene.pov +Ofinal.png +W1600 +H1000 +FN +Q9 +A0.015 +AM2 +R5
```

也可用工具导出：

```json
{"action":"export","format":"pov","path":"scene.pov",
 "pov":{"floor":false,"quality":"final","extraLights":[{"x":0.2,"y":1,"z":0.4,"r":1,"g":0.7,"b":0.4}]},
 "tessellation":{"uPerSpan":16,"vPerSpan":16,"maxSamples":512}}
```

要点：

- `width`/`height` 只影响相机取景；必须用匹配的 `+W`/`+H` 渲染。
- 内景/自带地面的模型设 `floor=false`；默认是带摄影棚地面的产品静物场景。
- `rigScale` 调节三点柔光；背墙会挡轮廓光，室内常从 1.2–2.0 起试。
- `extraLights` 是 POV 点光源，坐标为 **POV 米制、线性 RGB**；用于模型里不能随 GLB 导出的实用灯。
- `tessellation` 只对 NURBS 生效，SubD 由文档显示级别决定；近景才需要提高，别全局无脑开。
- 默认自动相机按包围盒取景，不是 Studio 视口相机；不透明房间可能把相机挡在墙外。需要显式机位/灯光数据时，这是目前的边界。
- `+Q9` 才开反射/折射与 radiosity；预览用 `+A0.07`，最终用 `+A0.015` 等更严格 AA。
- POV-Ray 3.8 是外部渲染器。装饰照、实用灯与光弧由场景/灯光处理，不要只靠后期提亮。

## 3. 已知边界

1. **自动相机与灯光不在文档中**：GLB 不含视口相机、灯光或发光体；自动摄影棚相机和灯组是默认装置，不是 t3s 文档状态。
2. **材质近似**：glTF metallic-roughness 因子映射到经典 POV finish；无 PBR 贴图/UV、清漆/各向异性/次表面等材质细节。
3. **灯罩开口光弧**：点光穿过开口灯罩会在墙/顶形成亮弧。封顶、加遮光罩、改灯位/方向，或把它明确变成叙事光。
4. **NURBS 仍是细分**：提高 `tessellation` 改善轮廓/法线，但不是精确 NURBS 求交；近景仍要回看 NURBS analyze/DDG。
5. **透明/折射**：只有封闭透明网格得到折射；薄片/开放网格只有 alpha。检查边缘、背面、内部反射与噪点。
6. **预算与采样**：预览噪声/锯齿不是材质/几何结论；最终设置下复查。高光/反射/radiosity 需要 `+Q9` 与足够采样。
7. **事实核验**：POV 图再漂亮也不能证明水密/无穿模；Gate 要用 inspect、DDG、目标格式打开/导出。反过来，干净 mesh 也不能证明构图好看。
8. **收尾声明**：最终报告记录 `finishStage="external"`（或 mixed）和 `finishNote`；外部图不是 GLB 资产，不应说成 GLB 自带内容。

## 4. 证据与产物

- 保留 `*.pov`、POV 日志、最终 PNG、复核板，与对应 revision 一起记录。
- 模型变化后重新导出 `.pov` 并重渲；不要用旧 GLB/旧图冒充新修订。
- 最终用 `tim3d_studio(action="check")` 记录
  `finishStage="external"`、`finishNote`、`renderPath`、`multiviewPath`、`exportPath`。
- 许可：POV-Ray 为 AGPL-3.0-or-later，作为外部进程调用；本仓库不分发其源码/二进制。
