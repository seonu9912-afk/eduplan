# 원격 브랜치 및 PR 전수 분류 — 2026-12-11

기준 main: `5341cb9d9560b54b8927caf68a8c8d8749e78929`. 175개 브랜치와 열린 PR 23개를 대상으로, main 커밋 API를 8페이지(100×7+79, 최초 커밋 부모 0) 조회하여 고유 SHA 779개와 head SHA를 대조했다. 종료 PR 81개 중 병합 79개의 merge commit SHA가 main에 포함됨을 별도로 확인했다. 동일 이름과 **전체 head SHA**가 일치한 병합 PR만 대체 병합 증거로 인정했다. 이 기록은 기능 현재 동작·패치 동일성의 전수 검증이 아니며, 분류 후 브랜치 삭제/PR 종료/병합/배포를 수행하지 않았다.

## 집계

- 미확정: 40개
- 병합 PR 확인: 27개
- main 조상: 108개

- 유지: 2개
- 정리 후보: 116개
- 중복/미반영 검토: 28개
- 미반영/중복 검토: 6개
- 이력 보존: 3개
- PR 정리 후 정리 후보: 16개
- 보류: 2개
- 폐기 검토: 2개

## 열린 PR

| PR | head | base | 판단 |
| --- | --- | --- | --- |
| [#104](https://github.com/seonu9912-afk/eduplan/pull/104) | `chore/development-baseline-20261211` | `main` | 유지/CI 확인 |
| [#103](https://github.com/seonu9912-afk/eduplan/pull/103) | `fix/creative-activity-group-hierarchy-20261205` | `main` | 우선 검토 |
| [#98](https://github.com/seonu9912-afk/eduplan/pull/98) | `fix/shared-published-curriculum-reader-20261205` | `release/afternoon-integrated-20261205` | 코드 비교 후 결정 |
| [#94](https://github.com/seonu9912-afk/eduplan/pull/94) | `fix/shared-published-curriculum-reader-20261205` | `main` | 코드 비교 후 결정 |
| [#79](https://github.com/seonu9912-afk/eduplan/pull/79) | `design/reader-toolbar-refinements-20261204` | `release/pending-ui-integration-20261204` | 코드 비교 후 결정 |
| [#69](https://github.com/seonu9912-afk/eduplan/pull/69) | `feat/google-tasks-auto-sync-core` | `main` | 보류 |
| [#68](https://github.com/seonu9912-afk/eduplan/pull/68) | `feat/google-tasks-export` | `main` | 보류 |
| [#60](https://github.com/seonu9912-afk/eduplan/pull/60) | `feat/teaching-document-cells-phase6` | `feat/teaching-document-cells-phase5` | 종료 후보: head가 main 조상 |
| [#59](https://github.com/seonu9912-afk/eduplan/pull/59) | `feat/teaching-document-cells-phase5` | `feat/teaching-document-cells-phase4` | 종료 후보: head가 main 조상 |
| [#58](https://github.com/seonu9912-afk/eduplan/pull/58) | `feat/teaching-document-cells-phase4` | `fix/teaching-document-phase1-3-verification` | 종료 후보: head가 main 조상 |
| [#57](https://github.com/seonu9912-afk/eduplan/pull/57) | `fix/teaching-document-phase1-3-verification` | `feat/teaching-document-cells-phase1` | 종료 후보: head가 main 조상 |
| [#55](https://github.com/seonu9912-afk/eduplan/pull/55) | `feat/daily-operations-stage-10` | `feat/daily-operations-stage-9` | 종료 후보: head가 main 조상 |
| [#54](https://github.com/seonu9912-afk/eduplan/pull/54) | `feat/daily-operations-stage-9` | `feat/daily-operations-stage-8` | 종료 후보: head가 main 조상 |
| [#53](https://github.com/seonu9912-afk/eduplan/pull/53) | `feat/daily-operations-stage-8` | `feat/daily-operations-stage-7` | 종료 후보: head가 main 조상 |
| [#52](https://github.com/seonu9912-afk/eduplan/pull/52) | `feat/daily-operations-stage-7` | `feat/daily-operations-stage-6` | 종료 후보: head가 main 조상 |
| [#51](https://github.com/seonu9912-afk/eduplan/pull/51) | `feat/daily-operations-stage-6` | `feat/daily-operations-stage-5` | 종료 후보: head가 main 조상 |
| [#50](https://github.com/seonu9912-afk/eduplan/pull/50) | `feat/daily-operations-stage-5` | `feat/daily-operations-stage-4` | 종료 후보: head가 main 조상 |
| [#49](https://github.com/seonu9912-afk/eduplan/pull/49) | `feat/daily-operations-stage-4` | `feat/daily-operations-stage-3` | 종료 후보: head가 main 조상 |
| [#48](https://github.com/seonu9912-afk/eduplan/pull/48) | `feat/daily-operations-stage-3` | `feat/daily-operations-stage-2` | 종료 후보: head가 main 조상 |
| [#34](https://github.com/seonu9912-afk/eduplan/pull/34) | `feat/main-independent-teaching-weeks` | `main` | 코드 비교 후 결정 |
| [#30](https://github.com/seonu9912-afk/eduplan/pull/30) | `perf/recovery-section-loading` | `recovery/eduplan-integration` | 역사 보존 |
| [#25](https://github.com/seonu9912-afk/eduplan/pull/25) | `feat/calendar-activity-target-comparison` | `main` | 코드 비교 후 결정 |
| [#24](https://github.com/seonu9912-afk/eduplan/pull/24) | `fix/isolated-mobile-agenda-20261129` | `main` | 코드 비교 후 결정 |

단계별 PR은 head의 이력 포함 여부를 확인한 것이며 현재 기능의 무결성 검증은 별도다. 종료 전 최신 head와 base를 재확인한다. 기본 브랜치 변경과 브랜치 삭제는 별도 권한 및 검토가 필요하다. 

## 전체 브랜치

| 브랜치 | head SHA | 근거 | 판단 | 열린 PR (head/base) | 관련 병합/종료 PR |
| --- | --- | --- | --- | --- | --- |
| `chore/development-baseline-20261211` | `94bf1b345e18711769ebfc28fcd388243b253eaa` | 미확정 | 유지 (현재 기준/정비 PR) | 104 / — | — |
| `chore/main-development-baseline-20261202` | `1781fb76d650345740687e6d08a718f19618bb09` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #32 |
| `chore/source-audit-20261129` | `da00cd58ad57539884099322e6a0d163fce8f42c` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #23 |
| `chore/stabilize-migration-history-20261129` | `991a1d4c847e66f63799e700d6e610b9a3cbe358` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #22 |
| `codex/curriculum-reliability-20261122` | `e6e4f73822ed00b2ee50033d08c61b18f1c959b0` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `codex/mobile-pwa-20261125` | `8246760f0d9e07789aed65c4248c597ad8f67025` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `codex/planning-completion-20261125` | `accbe66aec86f15c1453e9b38d7c708bc7170b4e` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `codex/unified-planning-20261125` | `acd9edbbdcb4b7888188728550cdc3b76ea7f29c` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `codex/workspace-integration-20261124` | `d830cab0ce3d088a261d7c6b632869247b06e882` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `curriculum/color-grid-refinement-20261204` | `b525388a3d7ed43dad8f9c13327bf0a00507c83e` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `design/official-curriculum-reader-20261204` | `54ceb0a4e02636b3e3e4bdbbc8f43b7235747bea` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #72 |
| `design/reader-toolbar-refinements-20261204` | `16d0a469187c4838a3d3610bb1fc7d0abd6b0ced` | 미확정 | 미반영/중복 검토 (열린 PR 참조) | 79 / — | — |
| `design/recommended-icon-20261129` | `86101c1d0f9f470f26a6e6bf1a69e7e1a43db0ec` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `design/sharp-in-app-brand-20261129` | `2dad33e3c4c520e88b9a8fde5466652c86fb11a5` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `design/system-foundation-20261130` | `3cb5c017563a2fa38047fa315fcb7dd26945428c` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `design/ui-refinements-20261130` | `46fef19b2399b83517c9da38b5015d0abf3d6168` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `develop` | `9c4a84c665fa7970a22ee89eab3afe8eec85067c` | main 조상 | 이력 보존 (복구/과거 개발 기준) | — / — | — |
| `docs/daily-operations-stage-1` | `a087cf63ab0679670be0a0ce110a4dfd829652c7` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feat/calendar-activity-target-comparison` | `0e35b9fb4e04564e1617e7767bbd2337b38ac4ac` | 미확정 | 미반영/중복 검토 (열린 PR 참조) | 25 / — | — |
| `feat/curriculum-advisory-validation-20261203` | `ec3eb5232d3b94f470c92c13e3da73df8e6979bb` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #44 |
| `feat/curriculum-election-audit-20261203` | `89c2ca509c3394c0803279e664a13b0b08852cb3` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #38 |
| `feat/curriculum-free-semester-export-20261203` | `27cde89ba3c86f1fc83ae9f773369b6176fbbe41` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #39 |
| `feat/curriculum-operating-term-publications-20261203` | `09d9de08f20b0dc73ad122def36577921ad7cf55` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #43 |
| `feat/curriculum-paired-hours-20261204` | `a30edfc1a56893860b89a8a4e884b05cf5eea0c0` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #78 |
| `feat/curriculum-published-totals-20261203` | `a677b5c2007cf28a32df0571d0f1d23f5f9d0e72` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #42 |
| `feat/curriculum-school-autonomy-review-20261203` | `6413b408515911e18de2a38f957a67927a898fdf` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #40 |
| `feat/curriculum-sports-term-review-20261203` | `ac47205b006e469ae243f58f2949fa1017309a32` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #41 |
| `feat/curriculum-teaching-term-link-20261203` | `97fad3e1dd0da2db7d6c6c4631f97c0d36bfc342` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #45 |
| `feat/curriculum-v3-redesign` | `ed354bf44ca8c82323675570e558cfb78ee75940` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #87 |
| `feat/curriculum-workflow-cleanup-20261203` | `532cfadf0a8374de08b92b779de45a623881757f` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #37 |
| `feat/daily-operations-focused-workspace` | `ae9db32854533ef42db2a50458fd1fac22a05c22` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feat/daily-operations-stage-2` | `2881e720f439b377be982af68d58f110867a5a21` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | — / 48 | #47 |
| `feat/daily-operations-stage-3` | `3bdf6c7e03650bd6897009a8ba911c95ce2a81d9` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 48 / 49 | — |
| `feat/daily-operations-stage-4` | `689afed47c1dbf05d02e61f5d3b0671542151404` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 49 / 50 | — |
| `feat/daily-operations-stage-5` | `a4da7624d8472b90364f29bb984f518d5a9b885c` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 50 / 51 | — |
| `feat/daily-operations-stage-6` | `109628d44e5af18e16454e6e060af64a8eab7939` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 51 / 52 | — |
| `feat/daily-operations-stage-7` | `e08f25dde65f59ed7243a2f1f6657061a5d0b29b` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 52 / 53 | — |
| `feat/daily-operations-stage-8` | `4ac29b721e6ad4fdefd9de64eb858a3b5ade0b02` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 53 / 54 | — |
| `feat/daily-operations-stage-9` | `423b4a41b3c77542f6510945d447b45c78f4cb8a` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 54 / 55 | — |
| `feat/daily-operations-stage-10` | `21c14b3467c881794a210e4176314cd3adfcbebd` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 55 / — | — |
| `feat/google-tasks-auto-sync-core` | `afcd2f59ba620a65eb9017a43de33e3e7b94b728` | 미확정 | 보류 (기능 개발 보류) | 69 / — | — |
| `feat/google-tasks-export` | `0dd716b5e4447c7a3490f1b039d82f5fedb35e09` | 미확정 | 보류 (기능 개발 보류) | 68 / — | — |
| `feat/main-independent-teaching-weeks` | `fc2cd920613944692043bfa1b16499e1a6eb1a64` | 미확정 | 미반영/중복 검토 (열린 PR 참조) | 34 / — | — |
| `feat/main-national-reference-coverage` | `d58a29a19a47804432d4b464b23385f993b83771` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #33 |
| `feat/school-assessment-fields-20261203` | `09bb5093a9eec54705b956fb36df3627db81eb28` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feat/spreadsheet-editor-interactions` | `9c64191d2f1a76f39d24c29844e3690f98c5b629` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #66 |
| `feat/teaching-document-cells-phase1` | `b0886fd15dd0634fa1fc71ad03537f317aa434d5` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | — / 57 | #56 |
| `feat/teaching-document-cells-phase4` | `2ef5fc4c501650ab3ecaf48406b100b4593f9f9a` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 58 / 59 | — |
| `feat/teaching-document-cells-phase5` | `d2afe83c21765bdb21195f18f51ea5f3c542f9ea` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 59 / 60 | — |
| `feat/teaching-document-cells-phase6` | `1f8feb945937de849ed1e0b0d59f823fdca5d29c` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 60 / — | — |
| `feat/teaching-table-foundation-20261203` | `943257c7df4344e922d4ab4ed7d7bac96f01a45a` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #35 |
| `feat/timetable-v2` | `75afac49721aab356c95d4371f4f244a6cab8af1` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #86, #81 |
| `feature/academic-official-q55` | `23e167fab2f0f4a242b6788f1100597a9ea53a6d` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/calendar-feed` | `c7e814c837d83c90f80b6df59c31d008d8e7d5c8` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/calendar-shell-20261127` | `3ba61b6d580f4e3b3b3ab1dde324538641c4958e` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #15 |
| `feature/curriculum-defaults-creative-separate-20261119` | `02f98231656b2fc01cf7039ee75b333dc7527f21` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/curriculum-display-polish` | `2f314b738e2106e5e29e0b5b24d75bf2eda9c0d2` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/curriculum-safe-subject-removal-20261119` | `54260b18332f736aa06500c18308a27be60175bd` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/curriculum-simple-v5` | `17d4a122b4b7cda3c0915491d2e5d3d6f008b399` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/curriculum-simplified-flow-v5` | `18a03cfcf86acbaa2c7dac7d311ae6a65c52d478` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/curriculum-workbench-v3` | `7bd1188cbc941e9d5c8b1fd94273e2a9262fb0a0` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/curriculum-workbench-v4-rebuild` | `2d0f8912178455a2d0134d687724a0720c1d2439` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/dark-theme-20261127` | `a76d8940ef945e3d04e0700bae93fc50368005f9` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #14 |
| `feature/home-operation-notice` | `9617af125f272404077368ea2b4cf5c54145415b` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/middle-curriculum-defaults-20261119` | `7a60f0cdd5e0d552b275a5eb5a14a2b5c63079b3` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/monthly-calendar-20261127` | `2d0046d5cb0e1df49351a04f6fb0fc20ba561d54` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #16 |
| `feature/my-tasks` | `d3f7ec4f7a2e482477080e407eb3f935a243460e` | 미확정 | 폐기 검토 (미병합 종료 PR; 대체 구현 확인 필요) | — / — | #1 미병합 종료 |
| `feature/national-achievement-levels` | `ca176f56ce45b58d3fb1a34f6ac8239b5b9a9a17` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/national-reference-ui` | `f0710db8d2e6c00189de536505daf4fd2f7c71a7` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/operation-audit` | `043b3901fca7126287198506ea0a6124d6f27bf3` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/permission-matrix` | `72c38c4382a2c3d8e505af261fe03bdc84482662` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/plan-overview` | `696ee1e05400d1d69b5bd5eb8b96a998dbf2f8a5` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/plan-publication-preview` | `f7bd56f754aab0f26badd3c0dc23dc572ef984a6` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/responsive-style-foundation` | `fc4a75e2ceeeba701daba892f5da53b882ee9142` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/schedule-duplicate` | `0e8cbf1b59569279c3440e20040bad7b4606f254` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/schedule-list-view` | `0b1389efd0c204e15389cde42ef50db46b384d9d` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/schedule-surface-polish` | `735da8f57617663d5fb979c80d60b34c633665eb` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/school-assessment-rules-20261129` | `ed095993e9db4a54aeba84c77f0b620217dda21e` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/school-settings-hub` | `6dc077bcf689d0c420836f8910fc780b65718801` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/shared-work-plans` | `1fa73a17c592c42c87a5bf72956401a985dedfc5` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #19 |
| `feature/stabilize-20261116` | `9c4a84c665fa7970a22ee89eab3afe8eec85067c` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/staffing-display-polish` | `5e2fa8b911d80b9ad7573c07f836daccd37ad37e` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/teacher-self-service-20261130` | `263016e35489c14995eea876caa8e35207656f41` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #27 |
| `feature/teaching-deadlines` | `e4d3662b3418e57f40c7f4ea698c620ac01bca19` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/teaching-display-polish` | `699cae26a2f4e67c3de90f7e9ec96f984d1ceed5` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/teaching-output-preview-20261130` | `6e7e29fea175e385e70348443d6f24e6ec3c4701` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #26 |
| `feature/teaching-submissions` | `22c2ae5eec69a7909548053528a42c2c59bbad7b` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `feature/teaching-workflow-polish` | `c1be65e3d62b9f74209b8f06fb706f5b94120f59` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/timetable-design-polish` | `7455039b9a68532fa6919430c361f98076f4ce93` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/weekly-calendar-20261127` | `380c9d3fc21c6b48e4b69f764e3200e66998e158` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #17 |
| `feature/work-batch-20261127` | `5544977aded769a935d14215e44fdcc1d44a6152` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #18 |
| `feature/year-transfer` | `9eb46b4d1d5083b39dbd6bc049194e5d0a2803cc` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `feature/year-transfer-revised` | `21ec37ca42cdd36274f59165baa2d3b1d9b25ff2` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/academic-calendar-port` | `67e1cb798b30c7a4b8646d350dd64017eb688888` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `fix/assessment-roadmap-20261203` | `ef58ec7a72ade0efa3291d4a8961b1222cc581b7` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `fix/calendar-operation-settings-modal-20261204` | `2caa29aced7dd3d7c629b9ad87f18ca0ca501c9c` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #77 |
| `fix/calendar-owned-periods-theme-20261205` | `b793231ab8191e5a4ed1d0bd4e30bdf15309ac07` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #97, #89 |
| `fix/calendar-sports-club-20261201` | `f08273c6eb06ef58d8a9d1bfd0b40c4966f59fb8` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/compact-home-lessons` | `568f90caa5c0b476c8e6cbbc0e96d9c9b9475c6e` | 미확정 | 폐기 검토 (미병합 종료 PR; 대체 구현 확인 필요) | — / — | #67 미병합 종료 |
| `fix/consistent-past-schedule-colors` | `03014f87af69444b133aa6a12902ed4dc34c9681` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/creative-activity-group-hierarchy-20261205` | `06dd1ea5082f3e5cff3ce38333caa560550e4acc` | 미확정 | 미반영/중복 검토 (열린 PR 참조) | 103 / — | — |
| `fix/curriculum-activity-label-layout-20261205` | `9c4ed2aed50766921a0ace2d15e084c7eb8fff70` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #100 |
| `fix/curriculum-cohort-specific-subject-exclusion-20261119` | `19d85086c6840295fd85f72be2f95de871a769fe` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `fix/curriculum-guidelines-20261205` | `4cf7e0aa96b392bf8efb89199d5f4df55e06472e` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #92 |
| `fix/curriculum-inline-controls-20261205` | `d0266a718e8f475649597719dd24859b8c22b110` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `fix/curriculum-worksheet-polish-20261205` | `31ebfbb431b60dfdebbdf197b79a0c2a8ce296d1` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #88 |
| `fix/daily-sheet-adjustment-20261205` | `cbfc45cd8a00a7330dc964f1359679656c6ca940` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #95, #91 |
| `fix/daily-workspace-contextual-tools-20261205` | `78051e21fce5b6556821605c4e0eda073ff7a28f` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #101 |
| `fix/desktop-calendar-20261127` | `3ec6631bd05035dd0a9864a0ccc9e71ffac9cbbb` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #9 |
| `fix/desktop-dashboard-20261127` | `ab95471c9f2fdeface002a5565a2148551a275eb` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #8 |
| `fix/desktop-work-plan-20261127` | `5d54fdfa391b333b1fdf409a5def9791e3974675` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #10 |
| `fix/home-dashboard-overlap-20261127` | `d5551267ec4f159e8b693439b1347d88017d52d0` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #12 |
| `fix/home-readable-no-scroll-20261127` | `5c63e61b3ef9dd3e46067da9537c87839def70eb` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #13 |
| `fix/integrate-calendar-feed-20261127` | `263a4a5ee81f953af63836e50244fbab9b4d9677` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #4 |
| `fix/isolated-mobile-agenda-20261129` | `4a23babf6cf41d015306387f8d0fd4e033d05605` | 미확정 | 미반영/중복 검토 (열린 PR 참조) | 24 / — | — |
| `fix/main-air-quality-reliability-20261202` | `3cf86849b8151d830420780e44980addb8098af7` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #31 |
| `fix/mobile-academic-calendar-20261204` | `470f5d7c5074217f8f5f4bb08bb96880d68a1149` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #74, #71 |
| `fix/mobile-agenda-spacing` | `7c2237cdbf7c95bab65a4807c8e72a3c39233f5f` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/mobile-calendar-compact-controls` | `d3c25d0bef36a605c53bc32e2d4d2fe9b2cf59bf` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/mobile-curriculum-compact-sheet` | `4c4e370db4a577245fe4a516515c4bd1c118d76d` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #90 |
| `fix/mobile-timetable-compact-20261127` | `568c5eb5f2801f57b7ab1cfa3788c57a05ca949a` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #2 |
| `fix/mobile-weekly-plan-layout` | `3770ab5dcaa243090e34ed6112e5c2f279a2b6f0` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/mobile-work-plan-agenda-20261129` | `1fd0cea45bde8415bfcaab24dabedf42c6d1222e` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #21 |
| `fix/restore-mobile-planning-20261127` | `2d9517de0685a16302681974e0011e7de1cc2abc` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #3 |
| `fix/shared-published-curriculum-reader-20261205` | `9d4fb4ba5bb9f053304e2d7e8d1727262c854c6d` | 미확정 | 미반영/중복 검토 (열린 PR 참조) | 98,94 / — | — |
| `fix/stable-reader-date-navigation-20261205` | `96379fc4fae15821591cc37a3a826c382a11e6fe` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #96, #93 |
| `fix/teacher-plan-workflow-20261204` | `4290e779d94e91fcd4e9442df38db0ba052ea89c` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #73, #70 |
| `fix/teaching-compact-date-columns` | `fcd260e32ba1f9f5df63f809f199bcfee62ddc13` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/teaching-document-phase1-3-verification` | `65c3327705a2838d725ab05e181885f4c6b50877` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | 57 / 58 | — |
| `fix/teaching-grouped-headers-shell` | `832b110d6d3650df623463ceb7142cc346f9400b` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #65 |
| `fix/teaching-library-grade-cards` | `3e75083aa422fb697dfa81ee01e9ead1ef227687` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #64 |
| `fix/teaching-plan-stability-20261203` | `12e36fe4960a94baaa0c8f7fbfec3dadb4c08a83` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #36 |
| `fix/teaching-remove-lesson-classification` | `e0c8cf8d44a38e75f07def73f55acc7c7ef351b3` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/teaching-single-click-authoring` | `18378c55b6b6b6a793ce7a7c9b372cfb002ac4a9` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #63 |
| `fix/teaching-vacation-weeks` | `587d1a1725c4de00489691dd8796baad1ad79035` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/teaching-week-grid-layout` | `5a7d64f20e65bf5ff76c1a35804d53f75d83f0a1` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `fix/timetable-audience-cleanup-20261127` | `7150a277f2ff0eeb7dbb86da152f4354170a2a20` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #11 |
| `fix/timetable-change-badges-20261127` | `f938c823c934205ee9fa099d6878abac666e158f` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #6 |
| `fix/timetable-uniform-cards-20261127` | `8e63a3aa0bb396ffc8b3e18a133f25c7b130aaeb` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #7 |
| `fix/unified-reader-design-20261127` | `bf82fb9891af660b23908f9f61741b73b1cd4556` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #5 |
| `fix/work-plan-conflict-response` | `4e2e8f3ea9b8c60507dc36675eb66ea1cab5b24f` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #20 |
| `improve/academic-hour-validation` | `457a99659e17203ee82f25531ea97a2638af7cfb` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/academic-independent-review` | `4a59e06e1e411a5a80df7fc61fa6c4647b6a5f94` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/academic-link-status` | `9bb5eef9bed8adfe06b2b0986fc66d3536d3dd47` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/calendar-timetable-creative-hours` | `3caceec78cd4327715fde7ed5884edd39fc31557` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/home-module-visibility` | `427796d339cc59f09b85d27f12a0a9b1db58699e` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/reader-usability-preferences` | `8b1997c5eb524fd55aee9007d6431f2e07bdd329` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `improve/school-menu-visibility` | `0eed8d8efc4cb75a072eacc72986e75faba7e404` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/teaching-independent-setup` | `985a7ff6c0d665e97dc2feb297b4e20b4efcdebb` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/teaching-plan-monthly-review` | `0c6983123092cb95b7410b627d89587dd63501f5` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `improve/timetable-independent-reader` | `9f6cc0eadfa99383c50b7bfa8097c80c96c33c8e` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `integration/teaching-reference` | `d49461904d0dcf5ecdb4bf118df8e9a03b393b51` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `integration/teaching-review-20261130` | `2a7b110d238ac651065aa667d3ae17a703e41f4b` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `main` | `5341cb9d9560b54b8927caf68a8c8d8749e78929` | main 조상 | 유지 (현재 기준/정비 PR) | — / 104,103,94,69,68,34,25,24 | — |
| `perf/recovery-section-loading` | `2e4b1c72761012f92fc7a40d0a27ea937bba86ce` | 미확정 | 이력 보존 (복구/과거 개발 기준) | 30 / — | — |
| `perf/section-loading-and-cleanup` | `fa90d9db65d8c00cf76d554f8238aaf22cde1640` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #82 |
| `recovery/eduplan-integration` | `7104b7b6aecb91066f6edfce26d68e1e0d37b826` | main 조상 | 이력 보존 (복구/과거 개발 기준) | — / 30 | — |
| `refactor/digital-daily-sheet` | `b51e000ae79ad7352c5c91d51f024265ec1c03c5` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `refactor/structure-cleanup-phase2` | `08fb452a6b22c54135a08a16661e381855f8122f` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #84, #83 |
| `release/afternoon-integrated-20261205` | `c1d8bfe684b9356862a1b3ce6f160fb91d65d9e0` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | — / 98 | #99 |
| `release/curriculum-gemini-reconciliation-20261205` | `0a5cc6974e04915606be68b3378d3a6c843a7adc` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `release/eduplan-daily-teaching-validation` | `30781615daa97f8cf51c984e27d0ef5d9987f8f2` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #61 |
| `release/eduplan-integrated-20261204` | `d23c40b14537f4967454d101d48594c6651a5ef8` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #75 |
| `release/gemini-integrated-20261205` | `8edc01890ee8f7b43693a28d4ed23f8014f5e7a1` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #85 |
| `release/pending-ui-integration-20261204` | `ad4170d6f4e6cae3ab11ea034596934d33571585` | main 조상 | PR 정리 후 정리 후보 (열린 PR 참조) | — / 79 | #80 |
| `release/planning-stability` | `f4097389480299c29ed3502eb14d4d8729f85b15` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `release/school-tasks-integration` | `b2475de468492c95f25335a54111cc456a2649cf` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | — |
| `release/teaching-stages-5-12` | `3adb1cdd6d8e9cdb62b380944c1f6a0009d64070` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #62 |
| `release/worksheet-daily-polish-20261205` | `a7cfc8c886449ba825b657193e38e16bbbbff107` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #102 |
| `test/curriculum-integration-stabilization-20261203` | `89e7f8b3cb318454eb499a47324878c91e863bda` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #46 |
| `test/full-school-year-20261201` | `7a2a6f855ce1650cd128c2023cb254e2eee603cd` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `test/optional-module-stabilization` | `e3e13a714dd2d004023bb61b86aaf29ca5b70a35` | 미확정 | 중복/미반영 검토 (조상/동일 head 병합 증거 없음) | — / — | — |
| `test/school-lifecycle-stability-20261201` | `20e4d9a9b7328c41409b25d2511571a4ca4687e9` | 병합 PR 확인 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #28 |
| `test/selective-school-stability` | `7185e60fd15b74f8c3e468722d4af4ead6fc6509` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #29 |
| `ui/calendar-based-standardization` | `2b1718aaea51be0fe443bbba89d64dfcda8a3375` | main 조상 | 정리 후보 (커밋 또는 정확한 병합 PR 증거) | — / — | #76 |

## 정리 순서

1. PR #104 검증 및 별도 승인 후 병합; 기본 브랜치 main 전환.
2. PR #103 및 열린 미확정 PR을 최신 main 기준으로 재검토.
3. 이미 main에 포함된 열린 PR 종료 여부 확인 후 참조 브랜치 재조사.
4. 정리 후보는 삭제 직전 head SHA와 main 조상/병합 근거를 재확인한다. 로컬 미푸시 작업 및 보호 정책을 확인한다.
5. 미확정 브랜치는 patch-id/파일 비교 또는 기능별 재검토 후 처리한다. 폐기 검토 역시 승인 전 삭제하지 않는다.

## 후속 정비 실행 기록 — 2026-12-11

- 단계별 PR #48~55, #57~60 (12개)를 최신 head/base SHA 및 main 기준이 그대로인 것을 확인한 뒤 종료했다. 각 본문에 종료 근거를 추가했다. 다시 병합하지 않았다.
- 재조회 결과 열린 PR 11개, 브랜치 175개, main SHA 불변.
- 기존 정리 후보 132개 중 130개는 현재 열린 PR 참조가 없고 보호 표식이 없으며 최초 조사 SHA와 동일하다. 이 중 103개는 main 조상, 27개는 동일 head SHA의 병합 PR 근거이다. `release/afternoon-integrated-20261205`, `release/pending-ui-integration-20261204`는 열린 PR의 base이므로 제외한다.
- 현재 연결 도구는 브랜치 삭제 및 기본 브랜치 변경을 지원하지 않는다. 아래는 삭제 실행 기록이 아닌 재확인된 후보 명부다. 다른 사용자의 로컬 미푸시 작업이나 브랜치 보호 규칙 전체는 확인하지 않았다. 삭제 직전 GitHub 기본 브랜치, 열린 PR 참조, 보호 규칙 및 정확한 원격 head SHA를 재확인한다.

### 1차: main 조상 확인 (103개)

| 브랜치 | 검증된 head SHA |
| --- | --- |
| `chore/source-audit-20261129` | `da00cd58ad57539884099322e6a0d163fce8f42c` |
| `chore/stabilize-migration-history-20261129` | `991a1d4c847e66f63799e700d6e610b9a3cbe358` |
| `codex/curriculum-reliability-20261122` | `e6e4f73822ed00b2ee50033d08c61b18f1c959b0` |
| `codex/mobile-pwa-20261125` | `8246760f0d9e07789aed65c4248c597ad8f67025` |
| `codex/planning-completion-20261125` | `accbe66aec86f15c1453e9b38d7c708bc7170b4e` |
| `codex/unified-planning-20261125` | `acd9edbbdcb4b7888188728550cdc3b76ea7f29c` |
| `codex/workspace-integration-20261124` | `d830cab0ce3d088a261d7c6b632869247b06e882` |
| `design/official-curriculum-reader-20261204` | `54ceb0a4e02636b3e3e4bdbbc8f43b7235747bea` |
| `design/recommended-icon-20261129` | `86101c1d0f9f470f26a6e6bf1a69e7e1a43db0ec` |
| `design/sharp-in-app-brand-20261129` | `2dad33e3c4c520e88b9a8fde5466652c86fb11a5` |
| `design/system-foundation-20261130` | `3cb5c017563a2fa38047fa315fcb7dd26945428c` |
| `design/ui-refinements-20261130` | `46fef19b2399b83517c9da38b5015d0abf3d6168` |
| `feat/curriculum-advisory-validation-20261203` | `ec3eb5232d3b94f470c92c13e3da73df8e6979bb` |
| `feat/curriculum-election-audit-20261203` | `89c2ca509c3394c0803279e664a13b0b08852cb3` |
| `feat/curriculum-free-semester-export-20261203` | `27cde89ba3c86f1fc83ae9f773369b6176fbbe41` |
| `feat/curriculum-operating-term-publications-20261203` | `09d9de08f20b0dc73ad122def36577921ad7cf55` |
| `feat/curriculum-paired-hours-20261204` | `a30edfc1a56893860b89a8a4e884b05cf5eea0c0` |
| `feat/curriculum-published-totals-20261203` | `a677b5c2007cf28a32df0571d0f1d23f5f9d0e72` |
| `feat/curriculum-school-autonomy-review-20261203` | `6413b408515911e18de2a38f957a67927a898fdf` |
| `feat/curriculum-sports-term-review-20261203` | `ac47205b006e469ae243f58f2949fa1017309a32` |
| `feat/curriculum-teaching-term-link-20261203` | `97fad3e1dd0da2db7d6c6c4631f97c0d36bfc342` |
| `feat/curriculum-v3-redesign` | `ed354bf44ca8c82323675570e558cfb78ee75940` |
| `feat/curriculum-workflow-cleanup-20261203` | `532cfadf0a8374de08b92b779de45a623881757f` |
| `feat/daily-operations-focused-workspace` | `ae9db32854533ef42db2a50458fd1fac22a05c22` |
| `feat/daily-operations-stage-2` | `2881e720f439b377be982af68d58f110867a5a21` |
| `feat/daily-operations-stage-3` | `3bdf6c7e03650bd6897009a8ba911c95ce2a81d9` |
| `feat/daily-operations-stage-4` | `689afed47c1dbf05d02e61f5d3b0671542151404` |
| `feat/daily-operations-stage-5` | `a4da7624d8472b90364f29bb984f518d5a9b885c` |
| `feat/daily-operations-stage-6` | `109628d44e5af18e16454e6e060af64a8eab7939` |
| `feat/daily-operations-stage-7` | `e08f25dde65f59ed7243a2f1f6657061a5d0b29b` |
| `feat/daily-operations-stage-8` | `4ac29b721e6ad4fdefd9de64eb858a3b5ade0b02` |
| `feat/daily-operations-stage-9` | `423b4a41b3c77542f6510945d447b45c78f4cb8a` |
| `feat/daily-operations-stage-10` | `21c14b3467c881794a210e4176314cd3adfcbebd` |
| `feat/school-assessment-fields-20261203` | `09bb5093a9eec54705b956fb36df3627db81eb28` |
| `feat/teaching-document-cells-phase1` | `b0886fd15dd0634fa1fc71ad03537f317aa434d5` |
| `feat/teaching-document-cells-phase4` | `2ef5fc4c501650ab3ecaf48406b100b4593f9f9a` |
| `feat/teaching-document-cells-phase5` | `d2afe83c21765bdb21195f18f51ea5f3c542f9ea` |
| `feat/teaching-document-cells-phase6` | `1f8feb945937de849ed1e0b0d59f823fdca5d29c` |
| `feat/timetable-v2` | `75afac49721aab356c95d4371f4f244a6cab8af1` |
| `feature/academic-official-q55` | `23e167fab2f0f4a242b6788f1100597a9ea53a6d` |
| `feature/curriculum-defaults-creative-separate-20261119` | `02f98231656b2fc01cf7039ee75b333dc7527f21` |
| `feature/curriculum-safe-subject-removal-20261119` | `54260b18332f736aa06500c18308a27be60175bd` |
| `feature/curriculum-simple-v5` | `17d4a122b4b7cda3c0915491d2e5d3d6f008b399` |
| `feature/curriculum-workbench-v3` | `7bd1188cbc941e9d5c8b1fd94273e2a9262fb0a0` |
| `feature/curriculum-workbench-v4-rebuild` | `2d0f8912178455a2d0134d687724a0720c1d2439` |
| `feature/national-achievement-levels` | `ca176f56ce45b58d3fb1a34f6ac8239b5b9a9a17` |
| `feature/national-reference-ui` | `f0710db8d2e6c00189de536505daf4fd2f7c71a7` |
| `feature/permission-matrix` | `72c38c4382a2c3d8e505af261fe03bdc84482662` |
| `feature/plan-overview` | `696ee1e05400d1d69b5bd5eb8b96a998dbf2f8a5` |
| `feature/plan-publication-preview` | `f7bd56f754aab0f26badd3c0dc23dc572ef984a6` |
| `feature/responsive-style-foundation` | `fc4a75e2ceeeba701daba892f5da53b882ee9142` |
| `feature/schedule-duplicate` | `0e8cbf1b59569279c3440e20040bad7b4606f254` |
| `feature/schedule-list-view` | `0b1389efd0c204e15389cde42ef50db46b384d9d` |
| `feature/school-assessment-rules-20261129` | `ed095993e9db4a54aeba84c77f0b620217dda21e` |
| `feature/shared-work-plans` | `1fa73a17c592c42c87a5bf72956401a985dedfc5` |
| `feature/stabilize-20261116` | `9c4a84c665fa7970a22ee89eab3afe8eec85067c` |
| `feature/teacher-self-service-20261130` | `263016e35489c14995eea876caa8e35207656f41` |
| `feature/teaching-deadlines` | `e4d3662b3418e57f40c7f4ea698c620ac01bca19` |
| `feature/teaching-output-preview-20261130` | `6e7e29fea175e385e70348443d6f24e6ec3c4701` |
| `feature/teaching-submissions` | `22c2ae5eec69a7909548053528a42c2c59bbad7b` |
| `fix/academic-calendar-port` | `67e1cb798b30c7a4b8646d350dd64017eb688888` |
| `fix/assessment-roadmap-20261203` | `ef58ec7a72ade0efa3291d4a8961b1222cc581b7` |
| `fix/calendar-operation-settings-modal-20261204` | `2caa29aced7dd3d7c629b9ad87f18ca0ca501c9c` |
| `fix/calendar-owned-periods-theme-20261205` | `b793231ab8191e5a4ed1d0bd4e30bdf15309ac07` |
| `fix/curriculum-activity-label-layout-20261205` | `9c4ed2aed50766921a0ace2d15e084c7eb8fff70` |
| `fix/curriculum-cohort-specific-subject-exclusion-20261119` | `19d85086c6840295fd85f72be2f95de871a769fe` |
| `fix/curriculum-guidelines-20261205` | `4cf7e0aa96b392bf8efb89199d5f4df55e06472e` |
| `fix/curriculum-inline-controls-20261205` | `d0266a718e8f475649597719dd24859b8c22b110` |
| `fix/curriculum-worksheet-polish-20261205` | `31ebfbb431b60dfdebbdf197b79a0c2a8ce296d1` |
| `fix/daily-sheet-adjustment-20261205` | `cbfc45cd8a00a7330dc964f1359679656c6ca940` |
| `fix/daily-workspace-contextual-tools-20261205` | `78051e21fce5b6556821605c4e0eda073ff7a28f` |
| `fix/mobile-academic-calendar-20261204` | `470f5d7c5074217f8f5f4bb08bb96880d68a1149` |
| `fix/mobile-curriculum-compact-sheet` | `4c4e370db4a577245fe4a516515c4bd1c118d76d` |
| `fix/mobile-work-plan-agenda-20261129` | `1fd0cea45bde8415bfcaab24dabedf42c6d1222e` |
| `fix/stable-reader-date-navigation-20261205` | `96379fc4fae15821591cc37a3a826c382a11e6fe` |
| `fix/teacher-plan-workflow-20261204` | `4290e779d94e91fcd4e9442df38db0ba052ea89c` |
| `fix/teaching-document-phase1-3-verification` | `65c3327705a2838d725ab05e181885f4c6b50877` |
| `fix/work-plan-conflict-response` | `4e2e8f3ea9b8c60507dc36675eb66ea1cab5b24f` |
| `improve/academic-hour-validation` | `457a99659e17203ee82f25531ea97a2638af7cfb` |
| `improve/academic-independent-review` | `4a59e06e1e411a5a80df7fc61fa6c4647b6a5f94` |
| `improve/academic-link-status` | `9bb5eef9bed8adfe06b2b0986fc66d3536d3dd47` |
| `improve/calendar-timetable-creative-hours` | `3caceec78cd4327715fde7ed5884edd39fc31557` |
| `improve/home-module-visibility` | `427796d339cc59f09b85d27f12a0a9b1db58699e` |
| `improve/school-menu-visibility` | `0eed8d8efc4cb75a072eacc72986e75faba7e404` |
| `improve/teaching-independent-setup` | `985a7ff6c0d665e97dc2feb297b4e20b4efcdebb` |
| `improve/teaching-plan-monthly-review` | `0c6983123092cb95b7410b627d89587dd63501f5` |
| `improve/timetable-independent-reader` | `9f6cc0eadfa99383c50b7bfa8097c80c96c33c8e` |
| `integration/teaching-reference` | `d49461904d0dcf5ecdb4bf118df8e9a03b393b51` |
| `integration/teaching-review-20261130` | `2a7b110d238ac651065aa667d3ae17a703e41f4b` |
| `perf/section-loading-and-cleanup` | `fa90d9db65d8c00cf76d554f8238aaf22cde1640` |
| `refactor/digital-daily-sheet` | `b51e000ae79ad7352c5c91d51f024265ec1c03c5` |
| `refactor/structure-cleanup-phase2` | `08fb452a6b22c54135a08a16661e381855f8122f` |
| `release/curriculum-gemini-reconciliation-20261205` | `0a5cc6974e04915606be68b3378d3a6c843a7adc` |
| `release/eduplan-daily-teaching-validation` | `30781615daa97f8cf51c984e27d0ef5d9987f8f2` |
| `release/eduplan-integrated-20261204` | `d23c40b14537f4967454d101d48594c6651a5ef8` |
| `release/gemini-integrated-20261205` | `8edc01890ee8f7b43693a28d4ed23f8014f5e7a1` |
| `release/planning-stability` | `f4097389480299c29ed3502eb14d4d8729f85b15` |
| `release/school-tasks-integration` | `b2475de468492c95f25335a54111cc456a2649cf` |
| `release/teaching-stages-5-12` | `3adb1cdd6d8e9cdb62b380944c1f6a0009d64070` |
| `release/worksheet-daily-polish-20261205` | `a7cfc8c886449ba825b657193e38e16bbbbff107` |
| `test/curriculum-integration-stabilization-20261203` | `89e7f8b3cb318454eb499a47324878c91e863bda` |
| `test/selective-school-stability` | `7185e60fd15b74f8c3e468722d4af4ead6fc6509` |
| `ui/calendar-based-standardization` | `2b1718aaea51be0fe443bbba89d64dfcda8a3375` |

### 2차: 동일 head의 별도 병합 PR 확인 (27개)

아래는 main 조상이 아닐 수 있으므로 병합 PR 및 보존 필요성을 다시 검토한다. 커밋 SHA 자체를 별도로 보존할 필요가 있다면 태그나 아카이브부터 만든다.

| 브랜치 | 검증된 head SHA |
| --- | --- |
| `chore/main-development-baseline-20261202` | `1781fb76d650345740687e6d08a718f19618bb09` |
| `feat/main-national-reference-coverage` | `d58a29a19a47804432d4b464b23385f993b83771` |
| `feat/spreadsheet-editor-interactions` | `9c64191d2f1a76f39d24c29844e3690f98c5b629` |
| `feat/teaching-table-foundation-20261203` | `943257c7df4344e922d4ab4ed7d7bac96f01a45a` |
| `feature/calendar-shell-20261127` | `3ba61b6d580f4e3b3b3ab1dde324538641c4958e` |
| `feature/dark-theme-20261127` | `a76d8940ef945e3d04e0700bae93fc50368005f9` |
| `feature/monthly-calendar-20261127` | `2d0046d5cb0e1df49351a04f6fb0fc20ba561d54` |
| `feature/weekly-calendar-20261127` | `380c9d3fc21c6b48e4b69f764e3200e66998e158` |
| `feature/work-batch-20261127` | `5544977aded769a935d14215e44fdcc1d44a6152` |
| `fix/desktop-calendar-20261127` | `3ec6631bd05035dd0a9864a0ccc9e71ffac9cbbb` |
| `fix/desktop-dashboard-20261127` | `ab95471c9f2fdeface002a5565a2148551a275eb` |
| `fix/desktop-work-plan-20261127` | `5d54fdfa391b333b1fdf409a5def9791e3974675` |
| `fix/home-dashboard-overlap-20261127` | `d5551267ec4f159e8b693439b1347d88017d52d0` |
| `fix/home-readable-no-scroll-20261127` | `5c63e61b3ef9dd3e46067da9537c87839def70eb` |
| `fix/integrate-calendar-feed-20261127` | `263a4a5ee81f953af63836e50244fbab9b4d9677` |
| `fix/main-air-quality-reliability-20261202` | `3cf86849b8151d830420780e44980addb8098af7` |
| `fix/mobile-timetable-compact-20261127` | `568c5eb5f2801f57b7ab1cfa3788c57a05ca949a` |
| `fix/restore-mobile-planning-20261127` | `2d9517de0685a16302681974e0011e7de1cc2abc` |
| `fix/teaching-grouped-headers-shell` | `832b110d6d3650df623463ceb7142cc346f9400b` |
| `fix/teaching-library-grade-cards` | `3e75083aa422fb697dfa81ee01e9ead1ef227687` |
| `fix/teaching-plan-stability-20261203` | `12e36fe4960a94baaa0c8f7fbfec3dadb4c08a83` |
| `fix/teaching-single-click-authoring` | `18378c55b6b6b6a793ce7a7c9b372cfb002ac4a9` |
| `fix/timetable-audience-cleanup-20261127` | `7150a277f2ff0eeb7dbb86da152f4354170a2a20` |
| `fix/timetable-change-badges-20261127` | `f938c823c934205ee9fa099d6878abac666e158f` |
| `fix/timetable-uniform-cards-20261127` | `8e63a3aa0bb396ffc8b3e18a133f25c7b130aaeb` |
| `fix/unified-reader-design-20261127` | `bf82fb9891af660b23908f9f61741b73b1cd4556` |
| `test/school-lifecycle-stability-20261201` | `20e4d9a9b7328c41409b25d2511571a4ca4687e9` |

운영 main/DB/배포에는 변경 없음.
