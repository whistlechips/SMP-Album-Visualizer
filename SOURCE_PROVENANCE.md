# Source provenance

Updated repository files: **SMP Album Visualizer v159.11**, December 28, 2026.

Base repository: https://github.com/whistlechips/SMP-Album-Visualizer

Base main commit: [d48bd934329f8cf3746660d7d9e00e0aa7b86d86](https://github.com/whistlechips/SMP-Album-Visualizer/commit/d48bd934329f8cf3746660d7d9e00e0aa7b86d86)

| Upstream file | Git blob SHA |
|---|---|
| SMP_Album_Visualizer.js | `482b548b01e92826405331de733551d5b975c7db` |
| README.md | `9578e66978ab3d9fb4b1b01d505e9294abf801f8` |
| SMP_Album_Visualizer.md | `2b096957dbe871245a1e75f7835de52c944fe2fc` |
| CHANGELOG.md | `a56606d7ac509c3ab8ae280a04314cc9e94c5ee3` |
| SOURCE_PROVENANCE.md | `35465c6422c6b9bfce4bc7fc03edb856aafaeb61` |
| AUTHORS.md | `ca6c5ae58885fa1615ff26e48ffcefbc8f7de40e` |
| LICENSE | `66d9852e8787d1df919b74f661a45bc4da8acd92` |
| THIRD_PARTY_NOTICES.md | `361ca9fab6d8ef04fded4c989ab2bd66f98d7a2b` |
| HELP.txt | `ef808a86030e397cc234c4a920e85b95d95e3d1a` |

The Help renderer is from published [SMP_PlayControl v2.0.59](https://github.com/whistlechips/SMP_PlayControl/commit/7330de762dc5ea9411d1af6c606f862a37a25ec1), script blob `ec8c175f326481f0490cb3ddd1cf972b9d016e53`. Only the Help content, dispatch and version references are changed in the Visualizer script. The current animated panel and its settings remain the upstream implementation.

## Complete distribution — December 29, 2026

This package includes all nine files in the pinned repository tree, plus `tests/verify_keyboard.cjs` from the preceding v159.10 distribution. The three unchanged authorship/license/notices files match their pinned upstream Git blob hashes exactly. The older standalone HELP.txt has been regenerated from all 14 embedded v159.11 Help topics. Two stale descriptions in the embedded Help were corrected to match source settings: the subtitle format belongs to FORMATS and background overlay animation defaults to enabled. No executable logic or setting has changed relative to the v159.11 test package. The keyboard test's expected version was updated to 159.11; all 70 mock-host assertions pass. The README, reference and changelog describe the complete distribution; existing remote screenshot links are preserved.

JavaScript syntax validation and ZIP integrity checks passed. No push or release publication has been attempted. Windows foobar2000/SMP runtime testing remains pending.
