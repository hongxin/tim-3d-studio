#!/usr/bin/env python3
"""draw_direction.py — 从 8 个三维场景装置里抽方向（taste-3d）。

用法:
  python3 draw_direction.py --subject "书房场景：书桌、书柜、台灯、打开的书的书房" --options 3
  python3 draw_direction.py --subject "..." --direction interior
  python3 draw_direction.py --list
  python3 draw_direction.py --subject "..." --options 3 --exclude hero,still

确定性：同一 subject + options + exclude 抽到同一组（seed = sha1(subject)），
便于复现与复核。方向是“构图装置”，不是皮肤；选中后写理由再开工。
"""
import argparse
import hashlib
import json
import sys

DIRECTIONS = {
    "hero": {
        "name": "Hero Portrait 单体肖像",
        "device": "一个主体说了算；形体和剪影是主角，环境退后",
        "good_for": "产品、角色、收藏品、关键零部件、材质/造型研究",
        "camera": "3/4 或接近侧面的长焦（70–100mm 起步）；机位可略低/近眼平；用明度而非道具分离背景",
        "light": "一盏主光或一个大面积柔光 + 很弱的边缘/环境；不默认三点+黑底",
        "avoid": "居中 3/4 + 深灰渐变 + 两盏柔光箱的默认产品图；主体被背景吃掉；加浮球/光环/烟",
    },
    "still": {
        "name": "Product Still Life 产品静物",
        "device": "2–5 个物件通过接触/遮挡/大小/材质对比组成有主次的 set",
        "good_for": "产品族、桌面静物、品牌/材质组合、生活方式",
        "camera": "桌面 3/4 或略俯；50–85mm；前中后景分层，保留负空间；浅景深可选",
        "light": "主光 + 辅光/反光板；接触阴影可信；材质对比要读得出",
        "avoid": "什么都平均亮；道具像随机拼凑；主角被抢走；一眼假的“高级”米色/黄铜/胡桃套餐",
    },
    "interior": {
        "name": "Architectural Vignette 建筑/室内片段",
        "device": "一个空间片段，光线、功能与人在空间里的关系可信；剖切边界要明确是设计还是失误",
        "good_for": "室内场景、展厅、建筑片段、带环境的 diorama",
        "camera": "室内 24–35mm 或模型/微缩 35–50mm；视平线合理；用前景框住视线",
        "light": "自然窗光/天光 + 实用灯（台灯、屏幕、壁灯）；空间感靠 radiosity 与明暗层次",
        "avoid": "无理由的剖切边；每个表面同一粗糙度；没有尺度线索；灯罩开口造成意外光弧却不处理",
    },
    "exploded": {
        "name": "Exploded / Functional 解析/爆炸图",
        "device": "零件沿装配逻辑和轴展开，讲清“怎么组成、怎么工作”",
        "good_for": "机械、结构、产品拆解、技术叙事",
        "camera": "正交或长焦；稳定轴；允许一致的少量透视；画面干净；必要时剖切",
        "light": "中性、均匀但有足够明暗塑形；不要用戏剧阴影吞掉小零件",
        "avoid": "随机悬浮零件；没有组装顺序；用大量标注伪装复杂",
    },
    "material": {
        "name": "Material Specimen 材质样本",
        "device": "材质身份第一：软/硬、干/湿、粗糙/光滑、透明/次表面必须被光与尺度证实",
        "good_for": "表面研究、材质系列、局部特写、工艺说明",
        "camera": "微距/近景；浅景深或足够景深让结构可读；侧光/掠射光；放可信尺度线索",
        "light": "大面积柔光照出主高光；黑/白环境控制反射；不要用均匀白棚洗掉一切",
        "avoid": "随机噪声冒充纹理；全表面同一粗糙度；玻璃不封闭却靠 alpha 假装折射",
    },
    "atmosphere": {
        "name": "Atmospheric Depth 氛围/纵深",
        "device": "时间、天气、空间纵深与情绪；光是大叙事手段，不是后期滤镜",
        "good_for": "场景、地形、建筑外景、叙事性 diorama",
        "camera": "35–50mm 自然视角；前中后景分层；不要全靠极端广角；留出空气和引导线",
        "light": "有动机的光（太阳、窗、火、灯、天）；强明度结构；雾/体积光只在制造深度时用",
        "avoid": "雾/泛光/粒子掩盖弱形体；远景糊成海报背景；主体是剪影但看不出是什么",
    },
    "pattern": {
        "name": "Pattern / Catalog 阵列/目录",
        "device": "重复与变化组成一个家族；每件可读，整体有节奏且不机械",
        "good_for": "角色/产品系列、零件目录、材质样本墙、图表化阵列",
        "camera": "正交或一致透视；同规格网格/节奏；边界与留白统一",
        "light": "同一套光条件，接触阴影/遮挡关系统一；不要每格一个棚",
        "avoid": "无意义 jitter 伪造自然；精确几何被随意扰动；全是克隆图章；网格密度淹没个体",
    },
    "technical": {
        "name": "Diagrammatic / Technical 图式/技术",
        "device": "清晰、真实、可核；图是论据，不是插画",
        "good_for": "尺寸图、剖视图、装配图、机制解释、科学可视化",
        "camera": "正交/统一比例；不要硬加透视；留白服务标注与读数；线/面层级一致",
        "light": "平面图示光或克制的 clay/白模光；不要高光压过结构",
        "avoid": "装饰性磨损/噪声/景深；假刻度/假数据；没有单位的尺寸；为了好看改几何关系",
    },
}
ORDER = ["hero", "still", "interior", "exploded", "material", "atmosphere", "pattern", "technical"]


def _parse_exclude(text):
    if not text:
        return set()
    items = {part.strip() for part in text.split(",") if part.strip()}
    unknown = items.difference(DIRECTIONS)
    if unknown:
        raise SystemExit(f"未知 --exclude 方向: {', '.join(sorted(unknown))}")
    return items


def seeded_pick(subject: str, k: int, exclude=None):
    exclude = exclude or set()
    available = [d for d in ORDER if d not in exclude]
    if k > len(available):
        raise SystemExit(f"--options {k} 大于可用方向数 {len(available)}")
    h = hashlib.sha1(subject.encode("utf-8")).hexdigest()
    seed = int(h[:12], 16)
    picks, used = [], set()
    i = 0
    while len(picks) < k:
        idx = (seed >> (i * 3)) % len(ORDER)
        candidate = ORDER[idx]
        if candidate not in used and candidate not in exclude:
            used.add(candidate)
            picks.append(candidate)
        i += 1
        if i > 80:
            for d in available:
                if d not in used:
                    used.add(d)
                    picks.append(d)
                    if len(picks) == k:
                        break
    return picks


def print_direction(key, verbose=True):
    d = DIRECTIONS[key]
    print(f"· {d['name']}  [{key}]")
    print(f"  装置：{d['device']}")
    print(f"  适合：{d['good_for']}")
    if verbose:
        print(f"  相机：{d['camera']}")
        print(f"  灯光：{d['light']}")
    print(f"  忌讳：{d['avoid']}\n")


def main():
    ap = argparse.ArgumentParser(description="从 8 个三维场景装置里确定性抽取方向。")
    ap.add_argument("--subject", help="一句主主题（用于确定性抽取）")
    ap.add_argument("--options", type=int, default=3)
    ap.add_argument("--direction", help="定稿方向 id")
    ap.add_argument("--exclude", help="逗号分隔的方向 id，例如 hero,still")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()

    if a.list:
        for k in ORDER:
            print(f"{k:11s}  {DIRECTIONS[k]['name']}")
        return
    if a.direction:
        if a.direction not in DIRECTIONS:
            raise SystemExit(f"未知方向 {a.direction}；可选：{', '.join(ORDER)}")
        d = {"direction": a.direction, **DIRECTIONS[a.direction]}
        if a.json:
            print(json.dumps(d, ensure_ascii=False, indent=2))
        else:
            print_direction(a.direction)
            print("→ 写下选择理由：选它，因为主体有「____」。")
            print("→ 想法句：在这个场景里，【主体独有的形/构件/材质】成为【方向要求的视觉装置】。")
        return
    if not a.subject:
        ap.error("需要 --subject，或使用 --list / --direction")

    exclude = _parse_exclude(a.exclude)
    picks = seeded_pick(a.subject, a.options, exclude)
    if a.json:
        print(json.dumps(
            {"subject": a.subject, "options": picks,
             "directions": {k: {"id": k, **DIRECTIONS[k]} for k in picks}},
            ensure_ascii=False, indent=2))
        return

    print(f"主体：{a.subject}")
    print(f"抽到 {len(picks)} 个方向（用 --direction <id> 定稿；--exclude 可排除已用）\n")
    for k in picks:
        print_direction(k)
    print("选题标准：哪个方向能承载**只有这个主体才有**的东西？写下理由再开工。")


if __name__ == "__main__":
    main()
