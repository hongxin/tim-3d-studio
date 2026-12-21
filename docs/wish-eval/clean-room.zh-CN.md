# Wish 评测 · 无仓库洁净室协议

[v1.1 全新基线](baseline-v1.1-fresh.zh-CN.md)不是盲测：会话的工作区就在本仓库内，安装的插件压缩包还带着 `docs/` 与 Wish 用例，代理可以读取基准和历史画廊证据。本协议移除这条访问路径，供后续运行使用。

一份使用该协议的完整 14 例 v2.1 运行记录在 [`baseline-v2.1-clean.zh-CN.md`](baseline-v2.1-clean.zh-CN.md)：**13 pass、1 pass-with-warnings、0 fail、automatedPass 14**。

## 隔离层

1. **仅运行时插件。** `npm run pack:runtime -- --out <dir>` 生成仅包含 `lib/`、`bin/`、`locale/`、声明文件和 `cordis.patch.yml` 的压缩包；source map 会剥离，因为它们会嵌入源码文本、注释与本地路径。其文件列表会验证排除了 `docs/`、`src/`、`scripts/`、`tests/` 与 `.qa/`。
2. **临时 home 与 profile。** 在仓库外新建 `DSH_HOME`、`HOME`、DSH profile 和每个 case 的工作区。Profile 安装运行时压缩包，不复用用户的 Web profile 或仓库里的开发 profile。
3. **独立 case 目录。** 每个 case 有自己的 `work/`、`state/` 和 `exports/`。评估方只在代理退出后运行仓库 CLI；期望目标值从不进入代理工作区。
4. **临时凭据。** 把 `~/.dsh/.credentials.yaml` 复制到临时 `DSH_HOME`，权限设为 `0600`，运行后删除整个临时根目录。绝不提交该文件或打印其内容。
5. **精简环境。** 将 `HOME`、`DSH_HOME`、`TMPDIR`、`TIM3D_STATE_DIR`、`TIM3D_EXPORT_DIR` 都指向临时路径；把 `PATH` 指向临时 `bin/`（仅链接 `node`/`dsh` 等）和系统目录，而不是用户 home。这样就去掉了指向仓库的常规路径线索。

## 构建隔离 profile

在一个已构建 `lib/` 的干净检出中：

```bash
ROOT=$(mktemp -d /private/tmp/tim3d-wish-clean.XXXXXX)
npm run pack:runtime -- --out "$ROOT/runtime"
TARBALL=$(ls "$ROOT"/runtime/tim-harness-3d-modeling-*.tgz | head -1)
PROFILE="$ROOT/home/profiles/tim3d-wish-clean"
mkdir -p "$PROFILE" "$ROOT/bin"

cat > "$PROFILE/package.json" <<EOF
{
  "name": "dsh-profile-tim3d-wish-clean",
  "private": true,
  "dependencies": {
    "tim-harness-3d-modeling": "file:$TARBALL"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-headless",
        "tim-harness-3d-modeling"
      ]
    }
  }
}
EOF

cat > "$PROFILE/cordis.patch.yml" <<'EOF'
- id: session-log-deepseek
  config:
    enabled: false
- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    provider: deepseek-official
    model: deepseek-flash
    reasoningEffort: max
- id: credentials
  disabled: false
EOF
printf '[]\n' > "$PROFILE/cordis.yml"
printf 'packages:\n  - .\n' > "$PROFILE/pnpm-workspace.yaml"

(cd "$PROFILE" && pnpm install --ignore-scripts)
cp ~/.dsh/.credentials.yaml "$ROOT/home/.credentials.yaml"
chmod 600 "$ROOT/home/.credentials.yaml"
ln -s "$(command -v node)" "$ROOT/bin/node"
ln -s "$(command -v dsh)" "$ROOT/bin/dsh"
ln -s "$(command -v npm)" "$ROOT/bin/npm"
ln -s "$(command -v pnpm)" "$ROOT/bin/pnpm"
```

上面的 `cordis.patch.yml` 停用会话日志上传、选择基准模型并启用文件凭据存储。DSH 自带的 `dsh-base` 与 `dsh-headless` bundle 提供代理和工具。

## 运行一个 case

从选定的数据集把 prompt 写到仓库外的文件，然后只用临时位置的 agent 环境启动无头代理：

```bash
CASE=G02-lego-brick
mkdir -p "$ROOT/runs/$CASE/work" "$ROOT/runs/$CASE/state" "$ROOT/runs/$CASE/exports" "$ROOT/tmp"
env -i \
  HOME="$ROOT/home" \
  DSH_HOME="$ROOT/home" \
  PATH="$ROOT/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" \
  TMPDIR="$ROOT/tmp" \
  LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 \
  USER="$USER" LOGNAME="$LOGNAME" SHELL=/bin/zsh \
  DSH_NODE_EXECUTABLE="$ROOT/bin/node" \
  DSH_SHELL=1 \
  TIM3D_STATE_DIR="$ROOT/runs/$CASE/state" \
  TIM3D_EXPORT_DIR="$ROOT/runs/$CASE/exports" \
  "$ROOT/bin/dsh" --profile tim3d-wish-clean \
  --permission-mode workspace-write --approval-policy never \
  "$(cat "$ROOT/prompts/$CASE.txt")"
```

在 case 的 `work/` 目录下运行该命令。为子进程设置超时，并记录开始/结束时间。数据集 prompt 和期望值留在评估方，只把 prompt 交给代理。

代理退出后，评估方用仓库检出 CLI 渲染保存下来的 Tim 3D 会话：

- 2048 px 的 iso 主图；
- 单独的 2048 px 带标签 F/R/B/L turnaround 复核图（渲染器会自动嵌入视图计划）；
- GLB 导出；
- 以 case 类别、prompt、`finishStage=studio` 运行的 `tim3d check`；仅当 `maxDimensionRequired` 为 true 时传入期望尺寸。

使用当前 v2.1 契约（`wishes.v2.1.json`），它要求可验证的带标签 turnaround 视图计划；不要注入仅作参考的尺寸锚点。

## 协议的限制

- **没有操作系统级读取拒绝。** 同一用户下的进程仍能读取可见路径。本协议去掉了代理 cwd、home、插件包和常规环境中的仓库线索，但如果代理知道仓库的绝对路径，仍可能读取它。完全盲测需要在不含该检出的临时机器/容器中运行。
- **网络仍开放。** 代理可以查阅公开资料；这与上一次运行的工具环境一致。
- **公开元数据仍然存在。** 运行时包仍带有包含公开仓库 URL 的包元数据，CLI 帮助也包含一个 `docs/wish-eval/...` 示例路径。完整 v2.1 运行的洁净室扫描只发现这些作为元数据/帮助文本出现，没有本地仓库或数据集读取。严格盲测应剥离这些元数据或隔离网络。
- **嵌套沙盒。** 如果 harness 自身就在文件系统沙盒内启动，内层 DSH 的 shell 后端可能不可用（无法递归探测 `sandbox-exec`）。请从普通终端或拥有可用沙盒后端的容器中启动，并检查代理日志中是否出现 `no sandbox backend usable`。当该递归探测不可用时，`--permission-mode danger-full-access --approval-policy never` 能给代理可用的 shell，但会移除写入沙盒；v2.1 洁净室基线使用了该回退方案，并把它记录为偏差。
- **每个 case 单独根目录更安全。** 完整基线应为每个 case 使用独立的临时根目录与 DSH home；共享 DSH home 会让其他会话文件可被读取。并发 per-case 根目录如果共享父目录，shell 仍可遍历它；应使用互不相交的父目录或更早清理已完成根目录。
- **运行目录使用不透明 id。** 不要把基准 case id 放进代理的 cwd 或环境。上面的示例把 `$CASE` 当作标签；完整运行应由评估方维护不透明运行 id 到 case id 的映射。
- **只有跑完 14 个 case 才算完成。** 单 case pilot 验证方法本身，但不能替代完整洁净室基线；上文的 v2.1 基线是当前完整运行。

首个使用该协议的运行结果见[无仓库 pilot 报告](baseline-v2-clean-pilot.zh-CN.md)，当前完整运行见[完整 v2.1 洁净室基线](baseline-v2.1-clean.zh-CN.md)。
