# Журнал развития Companion One

Исторические названия архивов сохранены для воспроизводимости. Новые продуктовые номера не присваиваются. Результаты ниже взяты из сохранившихся логов; старые отдельные сборки заново не запускались. Последняя сборка прошла текущую регрессию.

| Исторический артефакт | Изменение | Зафиксированные тесты |
|---|---|---|
| V0.1 | Независимое ядро, перенос состояния | 15/15 |
| V0.1.1-3D | Трёхмерная сцена | 15/15 |
| V0.2 | Автономная симуляция, навигация | 33/33 |
| V0.3 | Восприятие и модель мира | 46/46 |
| V0.4 | Когнитивная архитектура | 60/60 |
| V0.5 | Долговременная память | 75/75 |
| V0.6 | Личность и поведение | 90/90 |
| V0.7 | Обучение на опыте | 105/105 |
| V0.8 | Планарная динамика | 121/121 |
| V0.9 | Независимый межпроцессный адаптер | 138/138 |
| Development | Диалог, кубик, сохранение | 151/151 |
| Development-Continuation | Постоянные комнаты и условные цели | 161/161 |
| Development-Navigation | Маршруты по сенсорной карте | 171/171 |
| Development-Localization | Одометрия и неопределённость | 184/184 |
| Development-Vision | RGB-D и отслеживание | 197/197 |
| Development-Spatial | Сопоставление сканов | 209/209 |
| Development — Articulation | Расчёт суставов и нормального контакта, визуализация углов, документация | 219/219 (предыдущий запуск) |

| Development — Language integration | Опциональный локальный провайдер, проверяемые предложения целей, подтверждение | 231/231 (текущий запуск) |

## Исторические эксперименты

Обучение: в специально заданной неисправности канала 20 поручений выполнены и без обучения, и с ним; число неудач снизилось с 20 до 4. Это не подтверждение эффективности на произвольном роботе. См. `benchmarks/results.json` и исторический benchmark. Пространственное восстановление: пять заданных смещений в статичной комнате восстановлены по эталонному скану; не глобальная локализация. См. `benchmarks/scan-recovery-results.json`. Межпроцессный перенос: программная демонстрация, не аппаратное испытание. См. `docs/external-device-output.json`.

## Предыдущее изменение

Изменены `src/articulation.mjs`, `src/physics.mjs`, `web/world3d.mjs`, `web/ui.mjs`, `build.mjs`, добавлены тесты и документация. Core не изменён. Оставшиеся ограничения см. `articulation.md` и `COMPANION-ONE.md`.

## Последнее изменение — языковая интеграция

Добавлены `src/language-provider.mjs`, `server/language-server.mjs`, новые тесты, UI подтверждения и `docs/language-provider.md`. Core не изменён. 231 тест пройден; реальная модель не проверялась. HTTP-адаптер проверен с mock-провайдером, браузерный доступ к loopback заблокирован, UI отдельно проверен с имитацией fetch.

- Advanced reasoning development: portable propositional assertions and rules, nested room tasks, alternative plan preview, 17 new tests (248/248), browser smoke; concurrent device timeout followed by successful sequential rerun. No product version assigned. See `advanced-reasoning.md`.

### Development — Long-term autonomy
User-authorized recurring goals, portable scheduling, coalescing, priority separation, result consolidation and simulator cleanup. 262/262 intermediate tests (14 new), Chromium in-memory-storage smoke and sequential independent-device demo passed. Core updated intentionally. Full autonomous habit learning and release checks remain outstanding. No release number assigned.

### Development — Adaptive intelligence
Opt-in habit proposals from verified standalone manual inspections; explicit routine authorization, bounded environment-local evidence, optional conservative same-device cross-environment notification cost prior. 274/274 intermediate regression tests (12 new), Chromium smoke with storage shim, sequential external-device demo. Synthetic four-condition comparison and limitations documented in `adaptive-intelligence.md`. Core intentionally updated. No product version assigned.

**Behavioral intelligence (unreleased):** explicit preference feedback, portable context setting, validation and optional activity adaptation. 287/287 regression tests (13 new), separate process demo and Chromium smoke with storage shim. No design changes or release number.

**Foundation stabilization (unreleased):** preserve same-body checkpoint tasks without leaking them into portable exports; durable two-slot filesystem store; independent CLI simulator; separate startup/RPC timeouts; full local backup controls. 294/294 intermediate tests, one concurrent regression/device/browser run passed; native file navigation blocked. No design or physics change. See `foundation-stabilization.md`.

**Local runtime integration (unreleased):** one disk-backed authoritative agent, live 3D presentation-only client, local validated HTTP controls, persistent commands, server-side optional model approvals, fault halt. Core, appearance, physics and standalone HTML unchanged. 300/300 regression tests (6 new); sequential external-device demo and UI via actual HTTP test bridge passed. Native browser loopback blocked. See `local-runtime.md`.


**Runtime communication (unreleased):** opt-in four-turn model history, explicit reset, local recall isolation, live browser reviewed dictation and opt-in local speech playback. 309/309 regression tests (9 new); real HTTP + test doubles, Chromium via test bridge. No actual model inference or real audio verification. Core and design unchanged. See `runtime-communication.md`.

**Workflow and search integration (unreleased):** relevance-projected uniform-cost search, heap/deduplication, atomic batch goals, offline grouped stages and validated optional model DAG with outcome guards. 323/323 intermediate regression tests (14 new); deterministic search benchmark, separate external-device demo and Chromium test bridge with mock model/audio passed. Core intentionally updated, no body/graphics changes, no release. See `workflow-planning.md`.

**Runtime reliability (unreleased):** bounded local request receipts committed with checkpoint, duplicate replay, offline stale-writer lock inspection/recovery. 331/331 intermediate regressions (8 new), actual child SIGKILL recovery and UI test bridge with lost response passed; independent device demo passed sequentially. Core and design unchanged. See `runtime-reliability.md`.

## 2026-12-09 — Physics Foundation continuation (unreleased)
Reproduced Runtime Reliability 331/331; implemented opt-in Rapier crate backend boundary and local host lifecycle. 337/337 ordinary regression tests, actual WASM qualification blocked by npm DNS. No Core or portable identity changes, no design changes, no release number. Details and remaining gates: `physics-foundation.md`.

## 2026-12-10 — Engineering Qualification & Demonstration (unreleased)
Reproduced Physics Foundation baseline 337/337; added durable portable host with dirty marker, corruption refusal, offline portable lock recovery, independent Python notification terminal, end-to-end Mobile -> external terminal -> new Node process scenario, SDK conformance checker, latency/short soak benchmark and review materials. Final regression 347/347; 10 new tests. Real disconnect before and after simulated receipt, actual killed portable writer with injected dirty marker, routine restoration and capability denial verified. Benchmark 1200 ticks, 48/48 distinct simulated receipts, 36.683 wall seconds. Core byte-identical. No release, license, external validation, real robot, real model, Mac qualification or long-duration claim. See engineering-preview.md.

## Ecosystem engineering qualification (December 2026)
Eight local V3 simulation profiles, advisory planner selection, telemetry validation, repeated clean handoff experiment, offline transfer CLI, local demo, JS SDK starter, opt-in local counters, deployment/review drafts. Core unchanged. See `docs/release-report.md` and `reports/release/`. No publication, version declaration, external user measurement, license grant or physical-device verification.

## 2026-12-12 — Agent Continuity and Intelligence (unreleased)
Agent Continuity: 367/367 regression, indexed goal dependencies, optional gzip standalone bundle, explicit operator reconciliation and corrected correlated V3 outcome learning. Intelligence candidate continues exact Agent Continuity archive: optional bounded cross-body reliability prior, local correction/reconsideration, per-tick estimate cache, independent V3 learning lab and offline interactive demo. 378/378 regression on Linux, 648 paired synthetic learning runs, new scale benchmark and actual V3 local clean-restart mission; native Chromium timed out. Physical tests for new source pending. No publication, license, version number or physical robot claim. See `continuity-report.md` and `intelligence-report.md`.
