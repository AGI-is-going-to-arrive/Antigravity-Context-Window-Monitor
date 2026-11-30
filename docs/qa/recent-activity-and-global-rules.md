# Recent Activity and Global Rules — candidate verification

This is a local candidate built from `1.18.2`, not a release. Identify it by the build IDs: App `4cea800cda822d02`, IDE `21bd05cbcf3197c9`. The published build has different IDs even though the version shown in the host is the same.

| Report | Decision | Regression to keep |
| --- | --- | --- |
| [Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86) and [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87), @orangeezhu | Confirmed. Use incremental offsets and bounded tail recovery. Adopt the PR's scenario of first discovering a long conversation after warm-up, rather than merging two implementations of the same reader. | Test cold start, late discovery, restore, a legacy short page smaller than the overlap, and oversized tails when only one request is available per poll. Verify absolute indices advance without double counting. These cases use synthetic responses, not a stress test on a live conversation. |
| [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85), @gitstq | Confirmed. Recognize all four standalone paths. Pin the displayed target for file actions rather than reselecting an unrelated file when saving. | In a temporary home, load the legacy file, create a higher-priority file, and attempt to save. Expect `TARGET_CHANGED` and both files unchanged. Reload and edit the new target; ensure privacy masking shows only its home-relative path. Never run this write scenario against a user's actual rules. |

For quota UI regression checks, distinguish an empty model picker **with** a live shared quota from **no** quota data. Only the latter should show a waiting message. Verify English, Chinese, and bilingual views as well as keyboard navigation to the quota section.

### Validation scope

- Both TypeScript checks passed. The candidate passed 2,083 unit tests, 21 integration tests (one skipped on macOS without PowerShell), all six out-of-repository distribution checks, and strict App plugin validation. All three candidate archives matched their SHA-256 manifest.
- The IDE Chromium fixture passed 351 checks with zero failures across English, Chinese, bilingual, narrow and wide views. The isolated standalone Sidecar passed 346 browser checks and 11 fixture assertions. These results do not substitute for a running native App.
- The Linux arm64 Ubuntu 22.04.5 legacy IDE installed and activated the candidate VSIX; Settings, Activity and Refresh ran in a disposable profile. English, Chinese and bilingual plugin titles were verified. The Linux App SDK fixture is not a native App GUI test.
- Linux PowerShell 7.4.6 and 7.5.0 verified a local install from a path containing spaces. Windows drive-letter and UNC build entry points have regression fixtures; neither those tests nor PowerShell on Linux substitute for a native Windows App/IDE or Windows PowerShell 5.1 run.
- In macOS Antigravity IDE 2.8.0, a fresh window in the running app loaded the candidate. The new path-priority text appeared in Settings. All six tabs opened, Model Calls showed Recent Activity, and the masked rules card did not enable Save without loading. No real rules were read or edited and no model call was generated for the test.
- After the user toggled the plugin off and on in macOS Antigravity App 2.36.0, the running and on-disk Sidecar build IDs both matched `4cea800cda822d02`, with `reloadRequired: false`. The installed runtime files matched the candidate byte for byte.
- In the native App sidebar, all six Chinese tabs opened. Both the sidebar and the conversation's auxiliary pane showed 43 distinct step indices under Model Calls → Recent Activity. The index count did not change during observation; no model request was generated. The Windows report's 2,800+ step failure and subsequent progress were tested with fixtures, not reproduced in this live session.
- In the auxiliary pane, the rules card showed the new path order and a home-relative path, offered **Load & Edit**, and disabled Save before loading. The existing sidebar card showed **Reload** with Save enabled; its prior load state was not established. No real rules file was opened, read, or saved during acceptance.
- The native App account panel expanded and Models & Quotas opened directly. The accessibility driver did not deliver a click to the account panel's **View Models** shortcut; that native interaction remains unverified.

### Final 1.18.3 packages

The native UI observations above refer to the tested candidate. After stamping `1.18.3`, the rebuilt App reported `37a22528dec1f5e9` and the IDE bundle reported `01869afa2b29289b`. Both TypeScript checks, all 2,083 unit tests, 21 integration tests (one skipped on macOS), six isolated distribution checks, and strict App validation passed on the stamped source and artifacts. `SHA256SUMS.txt` covers the App ZIP, App tarball, and IDE VSIX. The release VSIX SHA-256 is `96291dfaf6993e0560139e68dc91de32059a31690c83d5f64b01c1feb41c04ce`.
