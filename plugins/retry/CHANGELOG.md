## [1.0.5](https://github.com/posva/pinia-colada/compare/%40pinia%2Fcolada-plugin-retry%401.0.4...%40pinia%2Fcolada-plugin-retry%401.0.5) (2026-12-23)

### Bug Fixes

- entry.active should follow enabled ([#706](https://github.com/posva/pinia-colada/issues/706)) ([a857385](https://github.com/posva/pinia-colada/commit/a8573853642f91df16e9a196fadac77eda78a61a)), closes [#701](https://github.com/posva/pinia-colada/issues/701)

## [1.0.4](https://github.com/posva/pinia-colada/compare/%40pinia%2Fcolada-plugin-retry%401.0.3...%40pinia%2Fcolada-plugin-retry%401.0.4) (2026-12-09)

### Bug Fixes

- **infinite-query:** refetch all pages even after a failed fetch ([#700](https://github.com/posva/pinia-colada/issues/700)) ([8f2ff20](https://github.com/posva/pinia-colada/commit/8f2ff202be1ddde43434b34aae1f720dbb2aab5b)), closes [#699](https://github.com/posva/pinia-colada/issues/699)

## [1.0.3](https://github.com/posva/pinia-colada/compare/%40pinia%2Fcolada-plugin-retry%401.0.2...%40pinia%2Fcolada-plugin-retry%401.0.3) (2026-09-28)

### Bug Fixes

- avoid cancelling a non-ensured entry ([bee590c](https://github.com/posva/pinia-colada/commit/bee590cda600fd9386149a3f93b392668ffff79c))

## [1.0.2](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@1.0.1...@pinia/colada-plugin-retry@1.0.2) (2026-05-20)

### Bug Fixes

- reset when if a retry is canceled ([acb8759](https://github.com/posva/pinia-colada/commit/acb87594525a00f2fc2d302a11f4c0bde0629970)), closes [#592](https://github.com/posva/pinia-colada/issues/592)

## [1.0.1](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@1.0.0...@pinia/colada-plugin-retry@1.0.1) (2026-04-28)

### Bug Fixes

- **retry:** clear scheduled retry on cancel ([#568](https://github.com/posva/pinia-colada/issues/568)) ([c637b9a](https://github.com/posva/pinia-colada/commit/c637b9a44f152ff37ef596996142a7b2533c08db))

# [1.0.0](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.2.3...@pinia/colada-plugin-retry@1.0.0) (2026-04-20)

### Bug Fixes

- **retry:** prevent retryMap key collisions for structurally distinct keys ([#563](https://github.com/posva/pinia-colada/issues/563)) ([d002271](https://github.com/posva/pinia-colada/commit/d0022712070c43504be277b09262a6eb4677a679))

## [0.2.3](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.2.2...@pinia/colada-plugin-retry@0.2.3) (2026-02-26)

### Features

- **devtools:** surface retry plugin info in devtools plugins panel ([23822d0](https://github.com/posva/pinia-colada/commit/23822d0ddd5a1cf936ac4885c2a88de28c98133b))
- use debug instead of log ([50a41ad](https://github.com/posva/pinia-colada/commit/50a41ad4789a9d41b52f9841ef99e2020c4911dc))

## [0.2.2](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.2.1...@pinia/colada-plugin-retry@0.2.2) (2026-02-22)

### Bug Fixes

- missing type in extension ([7964498](https://github.com/posva/pinia-colada/commit/7964498249257f9f1dbf5b4ad86b9adbb203a19d))

### Features

- **retry:** add retryError and suppress error state during retries ([485b94d](https://github.com/posva/pinia-colada/commit/485b94de3326373e423171da0a714cc803d25ecb))
- **retry:** track retry state with retryCount and isRetrying ([155075a](https://github.com/posva/pinia-colada/commit/155075a79d4f11d7167b6193bf33c49357592749))

## [0.2.1](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.2.0...@pinia/colada-plugin-retry@0.2.1) (2026-01-12)

- refactor!: remove CJS support ([458071a](https://github.com/posva/pinia-colada/commit/458071a3a16f7f93ecde6b0816ae61239769526f))

### Bug Fixes

- respect enabled option during retry delays ([#450](https://github.com/posva/pinia-colada/issues/450)) ([77faf11](https://github.com/posva/pinia-colada/commit/77faf11077d8db2f8fa0c790a2f9cd5cbee58fb3))

### BREAKING CHANGES

- ESM have been natively supported in node since 18 and
  is now required.

# [0.2.0](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.1.3...@pinia/colada-plugin-retry@0.2.0) (2025-12-23)

## [0.1.3](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.1.2...@pinia/colada-plugin-retry@0.1.3) (2025-12-16)

No changes in this release.

## [0.1.2](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.1.1...@pinia/colada-plugin-retry@0.1.2) (2025-10-30)

No changes in this release.

## [0.1.1](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.1.0...@pinia/colada-plugin-retry@0.1.1) (2025-09-25)

No changes in this release.

## [0.1.0](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.0.6...@pinia/colada-plugin-retry@0.1.0) (2025-05-21)

### Code Refactoring

- **types:** rename `TResult` into TData ([09338a2](https://github.com/posva/pinia-colada/commit/09338a26a3b2b09463e457a1711900abe6bcdeff))

## [0.0.6](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.0.5...@pinia/colada-plugin-retry@0.0.6) (2025-04-25)

### Bug Fixes

- loose peer dep requirement until v1 ([a7cd094](https://github.com/posva/pinia-colada/commit/a7cd09461b45f8b2c3255016c3a9e4d6abb0242d)), closes [#264](https://github.com/posva/pinia-colada/issues/264)
- **plugin:retry:** avoid retries when query is inactive ([#249](https://github.com/posva/pinia-colada/issues/249)) ([dc7ea14](https://github.com/posva/pinia-colada/commit/dc7ea1472d0633cb94c22b56b82a718017aa13b5))

## [0.0.5](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.0.4...@pinia/colada-plugin-retry@0.0.5) (2025-03-26)

Type fixes

## [0.0.4](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.0.3...@pinia/colada-plugin-retry@0.0.4) (2025-03-04)

This release contains no changes

## [0.0.3](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.0.2...@pinia/colada-plugin-retry@0.0.3) (2025-01-31)

No Changes.

## [0.0.2](https://github.com/posva/pinia-colada/compare/@pinia/colada-plugin-retry@0.0.1...@pinia/colada-plugin-retry@0.0.2) (2024-11-09)

No changes.

## 0.0.1 (2024-10-25)
