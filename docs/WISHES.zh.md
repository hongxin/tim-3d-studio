# 许愿。握住它。

*一个不断生长的 3D 许愿画廊——以及那份教会我们如何许得更好的实测报告。*

[English](WISHES.md) | 简体中文

**许愿模式**是 Tim 3D Studio 的快速开始：一句用日常语言写下的许愿语，变成一个经校验的 3D 模型、一张干净的 3/4 渲染图和一份 GLB。不需要 3D 软件，不需要尺寸清单，也不需要来回追问。Agent 会读取当前实时文档，选择内核，建模并校验，渲染并导出；最后给出一份简短汇报和文件路径。

从[许愿画廊](#许愿画廊)开始；写自己的许愿语时，参考[五条规则](#把许愿语写得更好的五条规则)，准备好后[试一试](#试一试)。[潮汐瓶案例](#案例潮汐瓶)和[实测报告](#实测报告六次许愿与一个参考)是这些规则的证据。

## 许愿画廊

每张卡片都是一句可以直接复制的许愿语。除 Tidal Vessel 外，其余都是一次许愿的实测结果；Tidal Vessel 是轮廓线优先的参考。画廊还在继续生长。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/lego-2x4.png" alt="LEGO 2×4 积木" width="100%" />
      <br /><strong>“帮我拼一个 LEGO 2×4 积木，尽量逼真，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一座 31.8 mm 的 LEGO 2×4 积木</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/mochi-dino.png" alt="麻薯小恐龙" width="100%" />
      <br /><strong>“帮我捏一只圆润的小恐龙玩具，哑光塑料，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一只掌心大的哑光小玩具</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/teddy-bear.png" alt="奶油色泰迪熊玩偶" width="100%" />
      <br /><strong>“帮我做一只奶油色泰迪熊玩偶：坐姿，圆耳朵、圆肚皮、短手短脚，短毛绒质感，深棕色鼻子和眼睛，像真实毛绒玩具，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一只坐着的奶油色泰迪熊</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/cream-bunny.png" alt="奶油白小兔玩偶" width="100%" />
      <br /><strong>“帮我做一只奶油白小兔玩偶：坐姿，长耳朵、圆肚皮、短手短脚，短毛绒质感，粉色鼻子，像真实毛绒玩具，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一只长耳朵的奶油白小兔</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/temple-of-heaven.png" alt="天坛祈年殿" width="100%" />
      <br /><strong>“帮我做一件北京天坛祈年殿（Temple of Heaven, Beijing）的桌面建筑摆件：三重圆檐攒尖顶，蓝琉璃瓦，鎏金宝顶，朱红柱身，汉白玉三层台基；只要建筑本体和底座，不需要周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的祈年殿建筑摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/taj-mahal.png" alt="泰姬陵" width="100%" />
      <br /><strong>“帮我做一件印度泰姬陵（Taj Mahal, Agra）的桌面建筑摆件：白色大理石，中央洋葱形穹顶，四角四座宣礼塔，正面中轴大拱门与白色台基；只要建筑本体和底座，不需要水池和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的泰姬陵建筑摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/colosseum.png" alt="罗马斗兽场" width="100%" />
      <br /><strong>“帮我做一件意大利罗马斗兽场（Colosseum, Rome）的桌面建筑摆件：椭圆平面，外圈下层三层连续拱券，加顶层实墙，一侧上沿残缺，米白色洞石；只要建筑本体和底座，不需要周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的斗兽场建筑摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/sydney-opera-house.png" alt="悉尼歌剧院" width="100%" />
      <br /><strong>“帮我做一件澳大利亚悉尼歌剧院（Sydney Opera House）的桌面建筑摆件：三组白色贝壳屋顶叠在基座上，壳片大小和朝向有节奏变化，像从海港扬起的白帆；基座和玻璃幕墙可以简化；只要建筑本体和底座，不需要海港和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的悉尼歌剧院建筑摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/giza-pyramids.png" alt="吉萨金字塔群" width="100%" />
      <br /><strong>“帮我做一件埃及吉萨金字塔群（Pyramids of Giza）的桌面建筑摆件：三座金字塔按大小错落排列，暖沙色石灰岩，其中一座顶部保留浅色石灰岩饰面，前方可配一座小型狮身人面像；只要金字塔群和底座，不需要沙漠、骆驼和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的吉萨金字塔群建筑摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/empire-state-building.png" alt="帝国大厦" width="100%" />
      <br /><strong>“帮我做一件美国纽约帝国大厦（Empire State Building）的桌面建筑摆件：装饰艺术风格的阶梯退台、竖向石材线条、塔冠和细长天线，浅灰石灰岩立面配深色窗带；只要建筑本体和底座，不需要周围城市；整体放在一块薄的墨色石质底座上，高约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 高的帝国大厦建筑摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/machu-picchu.png" alt="马丘比丘" width="100%" />
      <br /><strong>“帮我做一件秘鲁马丘比丘（Machu Picchu）的桌面景观建筑摆件：以经典明信片视角表现山脊上的石砌梯田、石墙遗址群和守望者小屋，背景带华纳比丘峰的山体轮廓；灰绿色山体、灰色石构、绿色梯田草坡；只要遗址和山体，不需要天空、云、人物或羊驼；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把山脊、梯田和遗址群的轮廓与比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的马丘比丘遗址景观摆件</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/chichen-itza.png" alt="奇琴伊察玛雅金字塔" width="100%" />
      <br /><strong>“帮我做一件墨西哥奇琴伊察的玛雅金字塔——库库尔坎金字塔（El Castillo, Chichen Itza）的桌面建筑摆件：九层阶梯方台，四面中央各有一条宽阔台阶，顶部是库库尔坎神庙，暖灰米色石灰岩；只要金字塔本体和底座，不需要丛林、球场和周围景观；整体放在一块薄的墨色石质底座上，最长边约 200 mm；优先把轮廓和比例做对，细部可以简化，一眼认得出即可；单位 mm。”</strong>
      <br /><sub>一次许愿 → 一件约 20 cm 宽的奇琴伊察玛雅金字塔摆件</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/wishes/m8-bolt.png" alt="M8×30 六角螺栓" width="100%" />
      <br /><strong>“帮我做一个 M8×30 的不锈钢六角螺栓，带螺纹，单位 mm。”</strong>
      <br /><sub>一次许愿 → 一根带螺纹的 M8×30 螺栓</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/wishes/tidal-vessel.png" alt="潮汐瓶" width="100%" />
      <br /><strong>“帮我做一只《潮汐瓶》——瓶身轮廓用 Tidal Vessel 的剪影，白瓷釉面，墨色底座和铜环，单位 mm。”</strong>
      <br /><sub>轮廓线优先的参考花瓶</sub>
    </td>
  </tr>
</table>

> *关于图片与许愿语的说明：本页所有物件渲染图都由对应的中文原始许愿语生成；本页展示的许愿语就是这些中文原句。[英文版](WISHES.md) 中的英文许愿语是它们的意译。图片没有为本版本重新生成。*

## 把许愿语写得更好的五条规则

这些经验来自前六次许愿模式实测和 Tidal Vessel 参考；下面的案例与实测报告提供了证据。

1. **说清对象是什么，而不是怎么建模。** 说出对象、少数几个让它一眼可辨的特征、材质和尺寸。内核由 Agent 选择——Sculta 用于水密实体，NURBS 用于精确的旋转面或放样面，SubD 用于保持可编辑的光滑曲面——所以请描述你需要的边界，而不是指定工具。如果结果必须是闭合实体（例如玩具、打印件或机械零件），请直接说明。
2. **把表面效果说清楚，让渲染图来验收。** 如果许愿语里写了釉面、亮面、哑光、镀铬或绒毛感，3/4 渲染图就必须看得出来。第一只花瓶的材质粗糙度很低，但渲染出来却只是一片平淡的灰，像哑光表面；是渲染图抓住了这个问题。看渲染图，不要只看参数。
3. **把整套交付物说清楚。** 一个完成的许愿，意味着一个经校验的对象、一张干净的 2048 px 3/4 渲染图和一份 GLB。如果你需要 STEP、STL、3DM、另一个视角或不同的分辨率，请提前说明。
4. **用一个锚点，然后果断定稿。** 调研保持简短：一张公开尺寸表、一个内置研究、一个标志性视角。把你做的假设写出来。LEGO 积木只用了一份尺寸参考；地标类许愿语都依赖一个可辨识的视角；小恐龙经过了几轮原型才定下来。更多参考很少能让许愿语更好。
5. **从轮廓开始，再给它一个故事。** 对花瓶、地标或任何需要让人一眼认出的对象，外轮廓就是设计本身。取一条轮廓线——内置的 Tidal Vessel 轮廓，或一座建筑为人熟悉的轮廓——让曲面顺着它走；只有设计确实需要时，才加底座、铜环或基座。一个名字和一句核心概念，会让所有选择保持一致。

从后来那批许愿语里，还能多学一个习惯：**划定边界。** 动笔前先确定比例、底座，以及哪些东西不要做——例如“一件 200 mm 的桌面模型，放在薄的墨色石质底座上，不要周围景观”。画廊里的地标许愿语都做了这个选择；正是这些约束，让轮廓一眼可读。

## 案例：潮汐瓶

Tidal Vessel 是项目为花瓶类许愿准备的参考对象，也是对“普通圆肚花瓶”的回答。它从轮廓出发，而不是从一个车床车出的圆肚开始。内置的 Tidal Vessel 研究有一条 18 点的半径/高度外轮廓线；它成为这个精确有理 NURBS 曲面的侧影。墨色 Sculta 底座和一只铜环为整个物件收尾。NURBS 源曲面保持可编辑；底座和铜环是水密 Sculta 实体。

把它当作一个故事来读：**退潮后留在湿沙上的最后一条水线**。瓶身是湿沙；墨色底座是暮色中的沙；铜环是最后一点天光。轮廓本身就是设计，而不是模型表面的装饰。

<img src="assets/wishes/tidal-vessel-contour.svg" alt="Tidal Vessel 轮廓：提取出的外轮廓、内壁、墨色底座和铜环" width="46%" />

*提取出的轮廓、它的内壁，以及墨色底座与铜环的组成元素。完成后的花瓶是上方画廊中的最后一张卡片。*

同一次会话里，第一版白色陶瓷花瓶是一个左右对称的车床圆肚。它用了亮面材质，但渲染出来却平灰发哑，也没有任何可辨识的轮廓。这里把它作为第 2 条和第 5 条规则的反例展示，而不是成果。

<img src="screenshots/wishes/vase-first-pass.png" alt="第一版普通花瓶" width="46%" />

*第一版：一个对称的车床圆肚（1024 px），呈灰色而不是白色瓷器。如果花瓶没有指定的轮廓，可以拿 Tidal Vessel 当参考。*

同样的方法也适用于画廊里的地标：选出那条最能代表这座建筑的轮廓，再让细节为它服务。

## 实测报告：六次许愿与一个参考

这六次许愿模式实测与 Tidal Vessel 参考，是这些规则最初的证据。六次许愿都是一次完成：没有追问，每次都交付一个经校验的对象，外加一张渲染图和一份 GLB。最早的骰子、魔方和马克杯实测早于 2048 px 的默认主图规格；后来的 LEGO、小恐龙和 Tidal Vessel 渲染达到了这个规格。参考对象的做法见上面的案例。

| 对象 | 内核 | 尺寸 | 校验 | 交付 |
| --- | --- | --- | --- | --- |
| 象牙白骰子 | Sculta | 16 × 16 × 16 mm | 1/1 水密，WT=ok，NM=0 | PNG、GLB、STEP、STL |
| 塑料魔方 | Sculta | 57 × 57 × 57 mm | 80/80 水密，WT=ok，NM=0 | 2 张 PNG、GLB、STEP、STL |
| 白色陶瓷马克杯 | Sculta | 119.65 × 83 × 95 mm；350 ml | 1/1 水密，WT=ok，NM=0 | PNG、GLB、STEP、STL、`.sculta` 源文件、规格说明 README |
| LEGO 2×4 积木 | Sculta | 31.8 × 15.8 × 9.6 mm | 1/1 水密，WT=ok，NM=0 | 2 张 PNG、GLB、STEP、STL |
| 麻薯小恐龙 | Sculta | 60 × 128 × 105 mm | 31/31 水密，WT=ok，NM=0 | PNG、GLB |
| M8×30 六角螺栓 | Sculta | 高 35.3 mm；M8×30 | 1/1 水密，WT=ok，NM=0 | PNG、GLB、STEP、STL |
| 潮汐瓶 Tidal Vessel（参考） | NURBS + Sculta | 高 177 mm | 精确 NURBS；底座与铜环水密 | PNG、3DM、GLB |

*WT=ok、NM=0：水密，且没有非流形边。像 31/31 这样的计数，表示通过校验的实体数 / 实体总数。*

最早的三个许愿语在这里；LEGO、小恐龙和螺栓的许愿语见上方画廊。

<table>
  <tr>
    <td align="center" width="33%">
      <img src="screenshots/wishes/ivory-die.png" alt="象牙白骰子" width="100%" />
      <br /><strong>“帮我建个象牙白骰子，圆润一点，单位 mm。”</strong>
      <br /><sub>象牙白骰子</sub>
    </td>
    <td align="center" width="33%">
      <img src="screenshots/wishes/rubiks-cube.png" alt="塑料魔方" width="100%" />
      <br /><strong>“帮我建个塑料魔方，尽量逼真，单位 mm。”</strong>
      <br /><sub>塑料魔方</sub>
    </td>
    <td align="center" width="33%">
      <img src="screenshots/wishes/mug.png" alt="白色陶瓷马克杯" width="100%" />
      <br /><strong>“帮我做个白色陶瓷马克杯，350 ml，单位 mm。”</strong>
      <br /><sub>白色陶瓷马克杯</sub>
    </td>
  </tr>
</table>

**实测要点**

- **闭合实体，三种做法。** 象牙白骰子是一个带圆角的实体，六个面采用标准骰子点数（相对面点数和为 7）；马克杯是空心杯体，杯柄形成一个开口环（亏格 1）；魔方由 80 个独立水密实体组成——26 个圆角小块和 54 个贴纸，使用 7 种材质，并按合法的打乱序列排列——让每一层和颜色都保持清晰。
- **有公开尺寸依据的积木。** LEGO 积木主体按 [Bartneck 3001 尺寸](https://www.bartneck.de/2019/04/21/lego-brick-dimensions-and-measurements/)制作；凸点、底部圆管和顶针凹位都建了出来，含浮雕的总高度为 11.49 mm。
- **有机玩具，也仍是一个实体。** 小恐龙的融合主体，以及背板、眼睛、牙齿、脸颊和脚趾，都是各自命名的独立实体，共使用 8 种材质。
- **真正的螺纹。** M8×30 是一颗粗牙 A2-70 螺栓：对边 13 mm，尖端 45° 倒角，并有 0.15 mm 深的刻字。

*LEGO 是 LEGO Group 的商标。本页是独立的技术研究，与 LEGO Group 没有关联，也未获得其背书。*

## 本页是如何制作的

这些许愿都是通过隔离的 `tim3d-wish` 开发配置、按插件的许愿模式指令运行的。尺寸、部件数量、校验结果和导出清单，来自 Agent 的 `tim3d_studio` inspect 输出与运行报告。大多数图片是各次运行最终的 3/4 渲染图；毛绒熊和小兔这一对用 Cycles 做了毛发收尾，Tidal Vessel 的轮廓图来自内置研究。运行后没有修改几何；图片只为本页做了裁剪或缩放。

## 试一试

许愿模式位于插件内置的 `tim-3d-modeling` 技能中。安装插件，打开一个带 3D 造型台的会话，把许愿语粘进去即可。[README](../README.zh-CN.md#quick-start) 里有安装说明；[插件详情](DETAIL.zh.md) 介绍了完整的工具接口。

许愿可靠性切片加入了类别契约与 WishCheck：`tim3d_studio(action="reference", topic="wish")` 返回五个类别的模板与默认值；`tim3d_studio(action="check", category=..., prompt=...)` 返回文档级验收报告，并可写出 JSON manifest。这份实测报告仍是初始六次许愿的基准；验收门证明了什么、还有哪些限制，见[许愿可靠性计划](WISH_RELIABILITY.zh.md)。新的验收证据使用仓库里的固定 14 例[许愿评测](wish-eval/README.zh-CN.md)与 `tim3d eval` 工具；v2.1 数据集要求在 3/4 渲染之外再提供带标签的 F/R/B/L turnaround，且复核图带内嵌、可验证的 Studio 视图计划；prompt 未固定尺度的画廊尺寸锚点保持参考值。完整的 14 例 v2.1 洁净室基线记录在[洁净室基线报告](wish-eval/baseline-v2.1-clean.zh-CN.md)。

一句许愿语可以写四件事——也可以写清要排除什么：

> **帮我做一个 [对象]，要有 [让它一眼可辨的几个特征]，材质为 [材质与表面效果]，尺寸约 [尺寸]。不要 [任何会分散注意力的东西]。单位 mm。**

从画廊里复制一句，或按这个模板填写。如果你用许愿语做成了东西，欢迎带上渲染图，用 `#Tim3DStudio` 分享；也可以[提一个 issue](https://github.com/hongxin/tim-3d-studio/issues) 并附上渲染图。
