# Wish evaluation · repository-free clean-room protocol

The [fresh v1.1 baseline](baseline-v1.1-fresh.md) was not a blind benchmark: the sessions ran with their workspace inside this repository and the installed plugin tarball carried `docs/` and the Wish cases. Agents could read the benchmark and older gallery evidence. This protocol removes that access path for future runs.

A full 14-case v2.1 run using this protocol is recorded in [`baseline-v2.1-clean.md`](baseline-v2.1-clean.md): **13 pass, 1 pass-with-warnings, 0 fail, automatedPass 14**.

## Isolation layers

1. **Runtime-only plugin.** `npm run pack:runtime -- --out <dir>` writes a tarball containing `lib/`, `bin/`, `locale/`, the notices and `cordis.patch.yml`. Source maps are stripped because they embed source text, notes and local paths. Its package file list is verified to exclude `docs/`, `src/`, `scripts/`, `tests/` and `.qa/`.
2. **Temporary home and profile.** Use a fresh directory outside the checkout for `DSH_HOME`, `HOME`, the DSH profile and every case workspace. The profile installs the runtime tarball; it does not reuse the user's Web profile or the repository's development profile.
3. **Separate case directories.** Each case gets its own `work/`, `state/` and `exports/` directories. The evaluator runs the checkout CLI only after the agent exits and never places expected targets in the agent workspace.
4. **Temporary credentials.** Copy `~/.dsh/.credentials.yaml` to the temporary `DSH_HOME`, set mode `0600`, and delete the temporary root after the run. Never commit that file or print its contents.
5. **Reduced environment.** Set `HOME`, `DSH_HOME`, `TMPDIR`, `TIM3D_STATE_DIR` and `TIM3D_EXPORT_DIR` to temporary paths. Point `PATH` at a small temporary `bin/` with `node`/`dsh` links and system directories rather than the user home. This removes the ordinary path cues to the repository.

## Building the isolated profile

From a clean checkout with `lib/` built:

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

`cordis.patch.yml` above disables the session-log upload, selects the benchmark model and enables the file-backed credential store. The DSH application's shipped `dsh-base` and `dsh-headless` bundles provide the agent and tools.

## Running a case

Create a prompt file outside the repository from the chosen dataset, then start the headless agent with only temporary locations in its environment:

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

Run the command from the case `work/` directory. Use a process timeout and record start/end times. The dataset prompt and expected values stay with the evaluator; only the prompt is given to the agent.

After exit, the evaluator renders the saved Tim 3D session with the checkout CLI:

- a 2048 px iso hero;
- a separate labeled 2048 px F/R/B/L turnaround review sheet (the renderer embeds its view plan);
- a GLB export;
- `tim3d check` with the case category, prompt, `finishStage=studio`, and the expected size only when `maxDimensionRequired` is true.

Use the current v2.1 contract (`wishes.v2.1.json`), which requires a verified labeled turnaround plan; do not inject reference-only size anchors.

## Limits of this protocol

- **No OS-level read denial.** A separate process can still read any path visible to the user. The protocol removes the repository from the agent's cwd, home, package contents and normal environment, but a determined agent that knows the absolute checkout path could still inspect it. For a fully blind benchmark, run in a disposable machine/container with no checkout present.
- **Network access remains.** Agents can research public references; this matches the previous run's tool environment.
- **Public metadata still exists.** The runtime package still carries package metadata with the public repository URL, and CLI help names a `docs/wish-eval/...` example path. The full v2.1 run's clean-room scan found these only as metadata/help text, not as local repository or dataset reads. A strict blind run should strip that metadata or isolate the network.
- **Nested sandboxes.** If the harness itself is launched from inside a filesystem-sandboxed environment, the inner DSH shell backend may be unavailable (`sandbox-exec` cannot be probed recursively). Launch from a normal terminal or a container with a working sandbox backend, and check the agent log for `no sandbox backend usable`. When that recursive probe is impossible, `--permission-mode danger-full-access --approval-policy never` gives the agent a working shell but removes the write sandbox; the v2.1 clean-room baseline used that fallback and records it as a deviation.
- **Per-case roots are safer.** Use one temporary root and DSH home per case for a full baseline; sharing a DSH home would leave sibling session files reachable. A shared parent across concurrent per-case roots is still traversable from a shell; use disjoint parents or remove completed roots early.
- **Use opaque run names.** Do not put the benchmark case id in the agent's cwd or environment. The example above uses `$CASE` as a label; a full run should use an evaluator-side mapping from opaque run ids to case ids.
- **Not complete until all cases run.** A one-case pilot validates this method but is not a substitute for a 14-case clean-room baseline; the v2.1 baseline linked above is the current full run.

See the [repository-free pilot report](baseline-v2-clean-pilot.md) for the first run under this protocol and the [full v2.1 clean-room baseline](baseline-v2.1-clean.md) for the current full run.
