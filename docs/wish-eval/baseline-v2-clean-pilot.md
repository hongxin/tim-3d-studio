# Wish evaluation · repository-free clean-room pilot (G02)

*Status: **single-case protocol pilot**, not the full clean-room baseline. One new headless session ran G02 under dataset v2 in a temporary home, profile, workspace, state and export tree outside the repository, using a runtime-only plugin tarball. The agent had no repository path in its cwd, home, package or environment. Its temporary directory was named after the case label, and its logs contain no checkout path or dataset-file name. It still ran with normal OS read visibility and without a working shell tool; see [Limits](#limits).*

*Follow-up: the full 14-case v2.1 clean-room run is recorded in [baseline-v2.1-clean.md](baseline-v2.1-clean.md).*

![Clean-room G02 hero and labeled quad](clean-pilot-g02.jpg)

## Result

The final saved session was rendered and checked by the evaluator with the checkout CLI, not with agent-side files:

| Field | Value |
| --- | --- |
| Case | `G02-lego-brick` (`general`) |
| Dataset | [`wishes.v2.json`](wishes.v2.json), prompt unchanged |
| Session | fresh, revision 20, one turn, one watertight Sculta solid |
| Bounds | 31.8 × 15.8 × 11.36 mm; longest edge 31.8 mm |
| Automated | **1/1 pass**, verdict `ready` (15 pass, 0 warn, 0 fail, 1 info) |
| Review sheet | 2048×2048 quad; 4/4 non-blank, 4/4 label-like panels; structural check pass |
| Agent effort | 197.4 s wall, 56 steps, 67 tool calls, 3,719,552 total tokens (3,622,912 cache reads) |
| Acceptance files | 2048 px iso hero, 2048 px labeled quad, GLB, WishCheck manifest |

The single-case v2 evaluation reports `pass 1, fail 0, automatedPass 1`. The formal per-case `manualAcceptance` review remains a separate step, but the contact sheet above shows a recognizable red 2×4 brick with studs and logos and no obvious structural defect.

The v2 reference-only anchor rule did not affect this case: G02 has a required 31.8 ±10% target, and the measured 31.8 mm passed it. The evaluator did not use the agent's own exported files.

## Environment used

| Layer | Value |
| --- | --- |
| Runtime | `npm run pack:runtime` tarball from source commit `46bd360` (17 files; no `docs/`, `src/`, `scripts/`, `tests/` or `.qa/`) |
| DSH | 0.3.0-rc.2, private temp `DSH_HOME` and `tim3d-wish-clean` profile |
| Agent | `deepseek-official/deepseek-flash`, `reasoningEffort=max` |
| Workspace | `/private/tmp/tim3d-clean-g02/runs/G02/work`; state and exports as siblings outside the checkout |
| Environment | temporary `HOME`, `DSH_HOME`, `TMPDIR`; temporary `PATH` links; no repository path |
| Credentials | copied to the temporary `DSH_HOME` as mode `0600`; outside the agent workspace |
| Contract | v2 prompts/requirements; evaluator-side rendering and WishCheck |

The agent's 36 `tim3d_studio`, 11 `tim3d_solid`, 5 `web_fetch`, 2 `web_search` and other calls all ran against the isolated profile. A scan of both the CLI log and the decompressed DSH session log found zero occurrences of `/Users/hongxin/Workspace`, `tim-3d-studio`, `wish-eval`, `wishes.v1`, `wishes.v2`, `baseline-v1` or `.qa/`. The prompt itself contains no repository path.

Local evidence (prompt, DSH log, 2048 renders, GLB, WishCheck manifest, runtime metadata, session log and metrics) is in `.qa/wish-eval-clean-pilot/G02/`. That directory is ignored and not committed, following the previous baseline convention.

## Limits

- **One case only.** This validates the runtime package and isolated-profile setup; it does not close the 14-case clean-room baseline requirement.
- **No OS-level read denial.** The repository remains present on the machine. The pilot removes the workspace, home, package and environment paths that previously led agents to it, but a determined agent that knows the absolute checkout path could still read it. A fully blind run needs a disposable host or container without the checkout.
- **No working inner shell.** The pilot harness itself ran inside this environment's filesystem sandbox, so the child DSH could not probe `sandbox-exec`; its one `bash` call failed with “no sandbox backend usable”. The modeling tools, image reads, web tools and file-patching tools still worked. A comparable full run should launch from a terminal/container with a usable sandbox backend and check for this failure.
- **Network access.** The agent researched public LEGO dimension references. That is allowed but means the run is not network-isolated.
- **Case-id directory name.** The pilot's temporary workspace path used the case id as its directory name. It did not appear in the agent logs, but future runs should use opaque run ids (as the protocol recommends).
- **No manual sign-off.** The image looks correct, but the formal `manualAcceptance` checklist has not been completed for the full benchmark.

The method, commands and further isolation options are in the [repository-free clean-room protocol](clean-room.md).
