# Testing Policy

## Purpose

Define a pragmatic, repeatable testing target for this repository so the team catches regressions early without over-investing in low-value tests.

## Scope

This policy applies to the full repository, including:

- mission flows and mission gate progression
- gameplay services and sync paths
- page-level rendering and interaction behavior
- end-to-end user journeys

## Target Matrix

| Layer                          | Goal                                         |                       Target Range | Minimum Coverage Intent                                     |
| ------------------------------ | -------------------------------------------- | ---------------------------------: | ----------------------------------------------------------- |
| Unit (reducers/models/helpers) | Validate logic quickly                       | 20-35 tests per major feature area | Transition rules, edge cases, status mapping                |
| Service integration            | Validate service contracts and sync behavior |  8-15 tests per major feature area | Service-to-service and socket/API contract correctness      |
| Component/page integration     | Validate UI-service wiring                   |  6-12 tests per major feature area | Rendering, state reconciliation, user-triggered transitions |
| Playwright e2e                 | Validate user-visible regression alarms      |   4-8 tests per major feature area | Happy path, stale-state recovery, wrong-sequence guards     |
| Feature total                  | Practical confidence envelope                | 38-70 tests per major feature area | Balanced confidence with maintainable runtime               |

## Recommended Mix

- 70% unit tests
- 20% integration tests
- 10% Playwright e2e tests

## Stop-Rule

Stop adding routine tests when all criteria below are true:

1. Happy path is covered at all three levels:
   - unit
   - integration
   - Playwright
2. At least three guardrail scenarios are covered:
   - wrong event order
   - stale local state reconciliation
   - backend state mismatch handling
3. Every escaped production bug has a permanent regression test.
4. Flake rate remains below 2% for two consecutive weeks.
5. CI runtime remains acceptable for team cadence.
6. Coverage floors are maintained:
   - unit test coverage >= 80%
   - branches >= 75%
   - functions >= 80%
   - lines >= 85%

## Add-Test Rule

Add new tests only when one of the following is true:

1. New behavior was introduced.
2. A new bug class was discovered.
3. A high-risk refactor changed control flow, state merge logic, or contracts.

## WebGL E2E diagnostics and isolation

Playwright retains traces on failure even when local retries are disabled. Use
`npx playwright show-trace <trace.zip>` to distinguish fixture setup failures,
blocked rendering, and failed application assertions before changing timeouts.
Trace filmstrip screenshots are disabled to avoid continuous WebGL readbacks
under software rendering; DOM snapshots, network evidence, and failure
screenshots remain available.
Splitter maximize/resize and keyboard tests use the supported static splash
fallback. Drag tests retain WebGL to cover the real stats overlay hit target;
procedural-rendering specs also continue to exercise real WebGL.

The ship-exterior-flight-mode, flight-position-persistence, and
viewer-controls-after-target specs use
`e2e/fixtures/isolated-webgl-test.ts` to launch a fresh browser process for each
test. Context-only isolation reproduced a flight-to-viewer JavaScript-loading
stall; fresh processes passed the same sequence three times. The fixture keeps
configured context options, failure artifacts, and video retention without
changing the running app server or increasing test timeouts.

Diagnose the failing phase before changing a budget:

- A stalled JavaScript request before Angular bootstrap or the socket handshake
  is not evidence that flight persistence or another tested feature failed.
  Preserve the trace and compare the same preceding-test sequence with fresh
  browser processes; an isolated passing test alone does not establish a fix.
- Keep process isolation limited to the specs with demonstrated cross-test
  interference. The measured browser-launch median was about 1.3 seconds
  (maximum about 2 seconds) in the local traced sample, not a CI guarantee.
- Target labels update before target-camera flights finish. Wait for the
  completion-driven zoom update before asserting that an overlay wheel event
  leaves zoom unchanged.
- Scope close-up canvas assertions to the detail host, and assert the requested
  material/texture dimensions rather than accepting a previous cache-ready state.
- For exact scene screenshots, hide overlapping DOM with screenshot-only styles.
  Compare buffers with `Buffer.equals()` to avoid enormous byte-array diffs.
- Login navigation waits for `domcontentloaded` and then the mock namespace
  handshake. Reuse an already displayed login form after logout rather than
  reloading the document solely to submit it again.

### Stabilization closeout (2026-12-15)

Validated implementation commit:
[`3d9982e`](https://github.com/qagwaai/laughing-octo-journey/commit/3d9982e7721080d285ed025d82c23dfd4a9b311b).
The final local full run reported **321 passed, 2 skipped, 0 failed** in 1.2 hours,
with local retries disabled. The two skipped tests were not validated.

Validation evidence:

- `npx playwright test --reporter=line --workers=1 --output <session-results-directory>`:
  passed, 321 passed and 2 skipped.
- `npm run test:spec -- src\app\scene\planet\planet-bake.vitest.ts src\app\scene\planet\planet-texture-cache.vitest.ts`:
  passed, 41 tests.
- `npm run build`, `npm run typecheck`, targeted ESLint, and `git diff --check`:
  passed during implementation; final E2E fixture changes also passed
  `npm run typecheck:e2e` and targeted ESLint.
- `npm run e2e:partition:check`, `npm run e2e:readiness:check`, and
  `npm run sw13:adoption:check`: passed before the final full run.
- [E2E Playwright](https://github.com/qagwaai/laughing-octo-journey/actions/runs/49569754740):
  success, including synthetic seed preflight, Forge health checks, and
  `npm run e2e -- --reporter=html,junit`.
- [Unit Vitest](https://github.com/qagwaai/laughing-octo-journey/actions/runs/49569754617),
  [Security Hygiene](https://github.com/qagwaai/laughing-octo-journey/actions/runs/49569754510),
  and [CodeQL](https://github.com/qagwaai/laughing-octo-journey/actions/runs/49569751191):
  success for the same commit.

CI allows one retry; a successful workflow conclusion alone is not proof of
zero retries. The local counts above must not be presented as CI counts.
One clean local full run and green CI establish this closeout baseline, not a
long-term flake-rate or hardware-performance certification.

An intermittent `glBlitFramebuffer` feedback-loop warning observed in earlier
runs was not independently root-caused. Do not suppress it or claim a verified
driver fix; retain diagnostic evidence if it recurs.

## PR Checklist

For test-sensitive pull requests, verify:

- [ ] Which layer(s) changed: unit, integration, component, e2e
- [ ] Affected transitions and contracts are covered
- [ ] At least one negative-path assertion exists when risk increased
- [ ] Existing tests were updated if contracts or flow changed
- [ ] No brittle timing assumptions were introduced in Playwright
- [ ] Stateful gameplay specs that use Ship Hangar surfaces assert readiness via sw13.v1 contract (for example waitForLoadedReadiness)
- [ ] If SW-13 stabilization scope is touched, governance adoption evidence is added or updated in docs/planning/sw-13-closure/sw-13-governance-adoption-log-2026-07-20.md
- [ ] CI remains green and runtime remains reasonable

Suggested validation command for SW-13 stabilization scope:

- `npm run sw13:adoption:check`

## SW-13 Readiness Gate

Stateful gameplay governance for SW-13 uses an automated gate:

- Command: npm run e2e:readiness:check
- Hooked into: pree2e and pree2e:spec
- Rule: Any stateful gameplay e2e spec that touches Ship Hangar surfaces must include a deterministic readiness assertion through the sw13.v1 contract.

## Runtime baseline

Use Node 24 LTS (`24.22.0` in `.nvmrc`) and npm `11.18.0` as declared in
`package.json`. CI reads the shared Node pin and installs the declared npm version.
The E2E job uses this frontend toolchain for both frontend and backend installation
and execution; the backend runtime is therefore covered by full E2E qualification.
The current stack uses Angular 22, Angular Three 5, TypeScript 7 for standalone
typechecks, and Vitest 5 with its matching coverage provider. Angular tooling uses
the TypeScript 6 compatibility API because its compiler requires TypeScript 6.

## Dependency update compatibility

Keep Node types aligned with the Node 24 runtime, and update Vitest and
`@vitest/coverage-v8` together. Angular framework packages and compiler tooling
must also be updated together because of their exact-version peer dependencies.
Use ordinary pinned `npm ci` without peer-dependency bypasses.

Angular Three 5.1 supports Angular 22.3.2, Three.js 0.187, and Troika 0.54.
Soba 5.1 still declares `camera-controls` `^2.8.0`, so version 3 remains
unsupported; revisit the deferred [upgrade](https://github.com/qagwaai/laughing-octo-journey/pull/100)
when Soba supports it, then validate camera interactions in browser tests.
The project's use of Soba controls does not by itself establish version 3
compatibility.

The [Dependabot configuration](../.github/dependabot.yml) groups Vitest updates
and ignores unsupported versions: Three.js and its types at `>=0.188.0`, Troika
at `>=0.55.0`, camera-controls at `>=3.0.0`, and Vitest and its coverage provider
at `>=6.0.0`. Revisit these limits when the relevant upstream peer ranges expand.
Angular and Node types major updates remain ignored separately.

Vitest maps Three.js's OpenType CDN import to the matching pinned local
`opentype.js` package because Node cannot import that URL. Keep the alias and
package version aligned when upgrading Three.js. Vitest also resolves the ESM
entrypoints of `maath`, `meshline`, `cannon-es-debugger`, `troika-three-text`,
and `troika-three-utils` to avoid their CommonJS imports of Three.js. Check
those entrypoint paths and rerun the suite when updating these packages.
The Angular 22 migrations
explicitly preserve eager change detection where needed and add safe-navigation
compatibility wrappers; they also suppress two extended template diagnostics in
`tsconfig.app.json`. Review those migration choices when changing affected
components or template diagnostics.

## Socket fixture contract alignment

When consuming a Forge OpenAPI change, update E2E fixture builders and workflow
expectations alongside runtime models and validators. A green unit suite does not
validate browser fixture payloads. Use the shared character-list builder for the
required credits, ledger, and mission snapshot; explicitly supplied malformed data
must remain malformed so rejection tests still exercise production validation.
Game-join mocks must acknowledge `game-join-request` and echo its correlation,
identity, player, and character context. Registration creates an account and then
returns to an explicit login; it does not establish an authenticated session.
After browser refresh, require explicit login and rejoin before checking that the
selected ship was rehydrated; persisted tokens alone do not authenticate the user.
Manually delivered request responses must carry the captured request correlation.
Scene fixtures must supply authoritative celestial bodies rather than expecting
client-generated contacts. Samples and launch requests retain those backend IDs.
Wait for authoritative contacts before invoking scan utilities. Login response
fixtures must not add unsupported locale fields; choose the locale on the form.
Use exact accessible button names to distinguish targeting from route planning.
For guarded deep-link tests that must preserve the current session, use
`navigateWithinSession` rather than a full-page navigation.

## E2E CI seed fixture

The GitHub Actions Playwright workflow checks out Forge, starts it with MongoDB,
and sets `SEED_PACKAGE_DIRECTORY` to a runner-temporary directory. Before
startup, [`scripts/create-e2e-seed-package.mjs`](../scripts/create-e2e-seed-package.mjs)
uses Forge's seed builders to create a compact synthetic package. It runs Forge's
component and schema validators and verifies the generated package manifest and
hashes. The workflow does not download or depend on the full production seed
archive.

Synthetic non-Sol markets orbit bodies included in their delivery plans. Legacy
market placements come from Forge's checked-in density baseline, preserving the
exact trajectories required by its startup checks. After generation, the
workflow runs Forge's full candidate preflight test against empty offline models
to catch cross-record failures that component and schema validation do not cover.

The workflow starts Forge directly with `node src/server.js` so the E2E
`MONGODB_URI` is not overwritten by Forge's npm start script. Its standard
streams are detached from the startup step and output is saved as the
`forge-server-log` artifact. Readiness checks fail immediately if the process
exits and print the log on failure; the workflow stops that process after tests.

When Forge changes required seed components, schemas, or manifest rules, update
the synthetic generator and verify it against the checked-out Forge version.
Keep this fixture small and deterministic; do not replace it with a production
archive dependency. If the Playwright run fails before producing JUnit output,
the summary step skips report generation to avoid a secondary failure. The
Playwright step's result remains authoritative and is not changed by that skip.

### Dependency and E2E validation (2026-12-07)

For commit `76e9d43`, the pinned npm clean install and audit, production build,
unit, Security Hygiene, CodeQL, and
[full E2E workflow](https://github.com/qagwaai/laughing-octo-journey/actions/runs/47883235989)
passed. The E2E run reported 317 passed directly, two passed on retry, and two
skipped; synthetic seed preflight and Forge health checks passed. The two
retrying tests covered touch planet close-up and ship flight steering.
The preceding `2fe09ba` E2E run failed two planet-surface tests and had six
flaky tests; those failures did not recur in the final run. Passing on retry
is not evidence that these tests are deterministic.

## Temporary E2E runner pin

The Playwright workflow temporarily uses `ubuntu-22.04` with its existing
`mongo:8.0` service. Current Ubuntu 24/26 runner images cause MongoDB to reject
Linux kernels 6.19 and newer before checkout
([SERVER-121912](https://jira.mongodb.org/browse/SERVER-121912)).
An Ubuntu 24.04 pin also failed
([run 39416467746](https://github.com/qagwaai/laughing-octo-journey/actions/runs/39416467746));
Ubuntu 22.04 allowed MongoDB startup and nine focused E2E tests to pass
([run 39417151229](https://github.com/qagwaai/laughing-octo-journey/actions/runs/39417151229)).
That focused evidence is not a full-suite qualification.

This infrastructure-only pin does not change workers, retries, test selection,
backend revision, or MongoDB version. Remove it when an upstream-compatible
runner/MongoDB combination is verified, before Ubuntu 22 runner retirement on
April 17, 2027
([actions/runner-images#14254](https://github.com/actions/runner-images/issues/14254)).

## Current Practical Baseline

For major feature areas in this repository, the pragmatic target is:

- 40-60 well-chosen tests, with emphasis on scenario quality over raw count.

Beyond that range, prioritize only high-risk additions tied to new behavior, defects, or refactors.

## Operational Compliance

Use the companion checklist to verify policy items that require time-window evidence (for example flake rate and escaped-bug mapping):

- [Operational Testing Checklist](docs/operational-testing-checklist.md)

## Portable WebGL correctness baseline

Playwright uses Chromium with explicit SwiftShader software WebGL in both local
runs and GitHub Actions. One worker is the default to reduce CPU and WebGL context
contention. `CI_PLAYWRIGHT_WORKERS`, `PLAYWRIGHT_WORKERS`, and `CI_NODE_TOTAL`
(in that precedence order) retain their existing worker overrides. The launch
flags also apply to headed/debug runs so those reproduce the same correctness
baseline; they do not change the application's runtime renderer.

The `--enable-unsafe-swiftshader` flag opts the test browser into software WebGL;
use this harness for trusted application/test content, not general web browsing.
GitHub Actions installs the lockfile-selected Playwright Chromium with
`npx playwright install --with-deps chromium`. No extra browser engine or system
Chrome dependency is required.

Viewer catalog tests assert WebGL2/standard-tier capacity, actual material texture
dimensions, exact same-origin requests, controlled quality-policy inputs, and
state-based readiness. Missing WebGL is a test failure, not a successful skip.
Keep failure screenshots/traces and the existing CI retry for diagnosis; retries
do not replace deterministic assertions or establish a flake-rate target.

Scene coordinate and camera-centering assertions must use Three.js
`getWorldPosition()` with a cloned vector, not a mesh's local `position`.
Viewer body meshes can be nested under positioned groups; local coordinates
can be zero even when the rendered body is correctly positioned. Retain the
expected coordinate values and centering tolerances when checking world space.

Run the focused baseline with:

```powershell
npm run e2e:spec -- viewer-planet-surfaces.spec.ts
```

Software-rendered correctness tests do not establish hardware frame rates, actual
GPU residency, cold-network performance, or final visual acceptance. Those require
separate documented real-device/browser validation. A passing local headless run
also does not prove that the Linux GitHub Actions run has passed.

Splash reload checks pin representative terran, gas-giant and star identities
instead of randomly changing shader workloads. Real GLB reload readiness has a
scoped 30-second terminal-state wait; an error still fails the check. Thin/thick
cloud-motion checks install Playwright Clock before navigation, pause after
readiness, and advance ten 50-ms frames before and during orbit interaction.
Use a fixed clock origin and a pause deadline beyond the test timeout, not a
near-future `Date.now()` read from a separate browser round trip.
Multiple `fastForward()` calls respect the production per-frame delta clamp;
one large jump would not represent the same animation time. Advance a frame
after pointer events so Angular can publish the orbit state while timers are
paused. Do not translate a motion assertion into a minimum wall-clock FPS.

Mobile splash gesture checks use a touch-enabled mobile context, maximize the
scene with the visible pane control, and hit-test gesture coordinates against
the canvas before sending touch input. The full canvas bounding box also extends
behind the pane splitter and overlay controls, so its center is not necessarily
an interactive scene point. Keep orbit/pinch visual-change checks and verify
that reduced motion returns to the still state after each gesture.

Validation on 2026-10-09:

- `npm run e2e:spec -- splash.spec.ts viewer-planet-surfaces.spec.ts --workers=1 --retries=0`
  passed all 34 tests including setup under headless SwiftShader (8.4 minutes).
  The earlier combined run passed 33 and exposed the near-future `pauseAt`
  timestamp race; the fixed-origin deadline resolves that test-harness error.
- Targeted ESLint and direct strict TypeScript compilation of both changed specs
  passed. Project-wide E2E typechecking remains blocked by the existing
  `ignoreDeprecations: "6.0"` configuration and unrelated E2E type errors.
- The full repository E2E suite and Linux Actions execution were not rerun.
  Production splash loading, rotation and controls were not changed.
