# AI Project Guide (AGENTS)

This file is a quick, high-signal reference for AI assistants working in this repository.

## Project Snapshot

- Name: `ngt-template` (workspace folder: `laughing-octo-journey`)
- Stack: Angular standalone components + TypeScript + Angular Three
- Runtime: Browser SPA with left/right outlet routing patterns
- Real-time transport: `socket.io-client`
- Unit/component test runner: Vitest
- End-to-end test runner: Playwright

## Critical Testing Note

- Jest is NOT used in this project.
- Do not add Jest configs, Jest APIs, or Jest-specific assumptions.
- For unit/component/integration tests, use Vitest syntax and run through Vitest.

## Common Commands

Install dependencies:

```bash
npm install
```

Run app locally:

```bash
npm start
```

Build app:

```bash
npm run build
```

Build in watch mode:

```bash
npm run watch
```

Lint TypeScript files:

```bash
npm run lint
```

Auto-fix lint issues where possible:

```bash
npm run lint:fix
```

Typecheck app + Vitest spec TS:

```bash
npm run typecheck
```

Typecheck Angular templates via build:

```bash
npm run typecheck:templates
```

Run formatter checks for html/css/json/markdown:

```bash
npm run format:check
```

Optional TS/JS formatter check (broader, may reveal existing repo-wide debt):

```bash
npm run format:check:ts
```

Run Vitest tests once:

```bash
npm test
```

Run Vitest tests in watch mode:

```bash
npm run test:watch
```

Run Vitest tests with coverage (CI style):

```bash
npm run test:ci
```

Run Vitest tests in debug mode:

```bash
npm run test:debug
```

Run all Playwright e2e tests:

```bash
npm run e2e
```

Run Playwright in UI mode:

```bash
npm run e2e:ui
```

Run Playwright in debug mode:

```bash
npm run e2e:debug
```

Open Playwright report:

```bash
npm run e2e:report
```

Install Playwright browsers:

```bash
npm run e2e:install
```

Run a single Vitest file:

```bash
npm run test:spec -- src/app/page/game/market-hub.vitest.ts
```

Run focused Vitest files with the helper script:

```bash
npm run test:spec -- src/app/page/game/market-hub.vitest.ts
```

Run selected Playwright specs:

```bash
npx playwright test e2e/tests/market-hub-by-location.spec.ts e2e/tests/market-hub-docking.spec.ts
```

Run selected Playwright specs with line reporter:

```bash
npm run e2e:spec -- e2e/tests/market-hub-by-location.spec.ts
```

Run a single Playwright spec and exit cleanly (no persistent "Serving HTML report" server):

```bash
npx playwright test e2e/tests/market-hub-by-location.spec.ts --reporter=line
```

Alternative (keep HTML reporter configured but disable auto-open for this run):

```bash
PLAYWRIGHT_HTML_OPEN=never npx playwright test e2e/tests/market-hub-by-location.spec.ts
```

## High-Value Code Areas

- App shell and route entry:
  - `src/app/routed.routes.ts`
  - `src/app/routed-scene.ts`
- Game pages and workflows:
  - `src/app/page/game/`
- Character/auth flows:
  - `src/app/page/character/`
  - `src/app/page/public/`
- Socket event contracts/types:
  - `src/app/model/`
  - `http://localhost:3000/openapi.yaml` (preferred runtime source)
  - `docs/openapi-integration.md`
- Localization:
  - `src/app/i18n/locales/en.ts`
  - `src/app/i18n/locales/it.ts`

## E2E Test Utilities

- Socket mocking fixture:
  - `e2e/fixtures/socket-mock.ts`
- Login helper:
  - `e2e/helpers/auth-helper.ts`
- Page objects:
  - `e2e/page-objects/`
- Test specs:
  - `e2e/tests/`

## Test Strategy Guidance

- Prefer focused tests for changed behavior first, then run broader suites.
- Keep Playwright tests deterministic by mocking socket traffic via `SocketIOMock`.
- Avoid brittle timing; use explicit waits on URL/state/locator expectations.
- For mocked login, treat `SocketIOMock.connected` as authoritative readiness; do not spend test timeout waiting for incidental console messages.
- When server data replaces a local fallback, wait for and act on the authoritative fixture ID rather than accepting the first transient item.
- For timer-driven angular-three scenes, prefer Playwright Clock `fastForward()` plus stable UI-state assertions; `runFor()` may process every animation frame and exhaust the test budget under full-suite load.
- The flight-mode, flight-position-persistence, and viewer-controls-after-target specs use `e2e/fixtures/isolated-webgl-test.ts` for fresh browser processes. Preserve this isolation; context-only reuse reproduced JavaScript-loading stalls between WebGL tests.
- Keep failure traces without filmstrip screenshots to avoid continuous software-WebGL readbacks. Diagnose bootstrap/socket setup separately from feature assertions before increasing timeouts; see `docs/testing-policy.md`.
- Wait for target-camera flight completion before comparing zoom values, and assert actual requested texture dimensions rather than a stale cache-ready state.
- Reuse `ensureCharacterListReady` for character-list setup and recovery instead of creating another URL/count/login recovery loop.
- The GitHub Actions E2E workflow creates a synthetic Forge seed package with `scripts/create-e2e-seed-package.mjs`; do not make E2E setup depend on the full production seed archive. Keep the fixture aligned with Forge validators; see `docs/testing-policy.md`.
- Use coverage target context from `docs/testing-policy.md`.

## Coding Guidance for AI Changes

- Preserve existing Angular standalone patterns and signal/computed usage.
- Keep socket event names and payload contracts aligned with `src/app/model/*` types.
- Treat `openapi.yaml` as the only contract authority; update docs and models from OpenAPI.
- If OpenAPI is missing required messaging detail, stop and report that OpenAPI is insufficient instead of using alternate contract docs.
- When changing i18n-driven UI text, update both `en.ts` and `it.ts`.
- Prefer minimal, targeted edits over broad refactors.

## Multi-Replace Edit Safety

When using a batched multi-replace tool, per-item failure messages (e.g. "Input
and output are identical") are **per-item, not transactional**. Other items in
the same batch may have already applied. Do not blindly retry the whole batch —
that can introduce duplicate edits (for example, the same `inject(...)` field
declared twice, producing TS2300 at `ngc` build time but not always surfaced by
the editor language service).

Recovery recipe:

1. Grep for the newly introduced symbol/line to confirm what landed.
2. Retry only the items that did not apply.
3. Validate with `npm run build` or `npm run test:ci` — duplicate-member errors
   only reliably show up at the Angular compiler, not via lightweight error
   probes.

## Single-Replace Anchor Sizing (Windows / CRLF)

When creating files, ensure they use LF line endings. The `.bat`, `.cmd`, and
`.ps1` exceptions in `.gitattributes` should remain CRLF.

When `replace_string_in_file` fails with "Could not find matching text to
replace" but a fresh read of the file shows byte-identical content, the cause
is almost always a line-ending mismatch: workspace files are CRLF on Windows
while the tool input is normalized to LF. Long multi-line `oldString` anchors
amplify the chance of an invisible `\r` mismatch.

Recipe:

1. Do **not** re-read and resubmit the same long anchor — it will fail again.
2. Shrink `oldString` to the smallest unique snippet (a few lines, ideally a
   single distinctive line plus minimal surrounding context).
3. Re-run with the shorter anchor against the same file.

## get_errors False Positives on Angular Components

The Angular Language Service surfaced through `get_errors` can lag behind edits
in two known ways:

- **"X is not used within the template"** immediately after adding component
  `X` to a parent component's `imports: [...]` array and a matching selector to
  its template. `ngc` (via `npm run build`) is clean in this case.
- **Duplicate class members** (e.g. two `inject(...)` fields with the same
  name) are tolerated by the LSP but rejected by `ngc` at build/test time.

In both cases, **trust `npm run build` / `npm run test:ci` over `get_errors`**.
Do not undo an edit based solely on a `get_errors` report for an Angular
component — confirm with a real build first.

## TypeScript vs Angular Template Errors

`npx tsc --noEmit` only checks `.ts` files — it will **not** catch errors in Angular HTML
templates (e.g. accessing a removed property in a `.html` binding).

To surface template errors without starting the dev server, run:

```bash
npm run build 2>&1 | grep -E "error TS|Error"
```

This invokes the Angular compiler (`ngc`) which validates both `.ts` and `.html` template
bindings. Always use this (not `tsc --noEmit`) after editing templates or changing types
that are referenced in templates.

## Validation Checklist for AI

After edits, run at least one of:

1. Focused impacted tests (fast feedback)
2. `npm run test:ci` for broader regression confidence
3. Relevant Playwright specs for user-flow changes

After editing **templates or types used in templates**, also run:

```bash
npm run build 2>&1 | grep -E "error TS|Error"
```

If changing socket contracts, validate both:

1. Type-level correctness in models/pages
2. Behavior-level correctness in unit/e2e tests
