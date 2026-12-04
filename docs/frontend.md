# Frontend Specification

## 1. Purpose

The Astro frontend provides four workflows: run a comparison, inspect history, explore aggregates and administer the catalog. It is a trusted-operator interface for local/private use, not a public multi-user application.

Detailed visual design is intentionally deferred. Interaction, content and state requirements are implementation requirements.

## 2. Navigation and pages

| Route | Purpose |
| --- | --- |
| `/` | Compose a benchmark, select models and watch the current comparison. |
| `/history` | Browse and filter persisted benchmarks. |
| `/history/[id]` | Inspect one benchmark, its effective defaults and every model result. Reattach to live progress if still running. |
| `/analytics` | Filter and compare model aggregates. |
| `/admin` | Manage providers, models and price versions. |

A shared navigation header exposes all five destinations. Unknown routes and invalid resource IDs render useful not-found states rather than blank pages.

## 3. Benchmark composer

### Inputs

- A required multiline text prompt with an accessible label and submission-time validation.
- A model picker grouped by provider, showing model display name and provider-native identifier where disambiguation is useful.
- Only active models with active providers are selectable.
- The user may select any subset; no provider or model is implicitly included.
- The normal composer has no temperature, max-token, system-prompt or per-model parameter controls.

### Submission and progress

- Submission is disabled while the request is invalid or a start request is being processed.
- Starting a benchmark creates it on the server before live events are consumed. The resulting benchmark ID is used for navigation and reattachment.
- Each selected model renders an independent status: queued, running, streaming, succeeded, failed or timed out.
- Partial response text may stream into the model result region. Text updates must not steal focus or cause disruptive layout shifts.
- Metrics remain marked as pending or unavailable until valid values exist.
- A provider error displays a safe, categorized message without API keys, request headers or raw secret-bearing responses.
- The completed comparison emphasizes total cost, TTFT, total time and generation tokens/s. Token usage and error details remain visible without overwhelming the primary comparison. When a provider reports its own cost, show it as a secondary, unit-labelled value; never replace the estimate with it.
- Reloading or navigating away does not delete the benchmark. Returning to its detail route restores the latest persisted state and live stream when applicable.

## 4. Benchmark history

- Display benchmarks newest first with creation time, a bounded prompt excerpt, selected model count and overall status.
- Provide pagination and basic status filtering. Date/provider/model filtering can share the analytics filter components where practical.
- The detail view preserves the original prompt and common defaults, original provider/model labels, per-model response text, measurements, cost status, optional provider-reported cost and errors.
- Show partial responses and metrics alongside a failed or timed-out status when they exist.
- Clearly distinguish `0`, an empty response and an unavailable measurement.
- Later catalog edits do not alter the labels or price information shown in this historical snapshot.

## 5. Analytics

### Filters

- Date range, provider and model.
- Filters compose with logical AND. Changing a provider limits model options to that provider without silently discarding an applied model filter until the user confirms or applies the change.
- Empty-result and invalid-date-range states explain how to recover.

### Aggregate presentation

For each model, show:

- Total attempts, successful attempts and failed/timed-out attempts.
- Success rate and error rate, with timeout and rate-limit breakdown where samples exist.
- Mean, p50 and p95 for TTFT, total response time and generation tokens/s.
- Total input and output tokens, plus counts of missing usage values.
- Total known cost, mean known cost per successful result and count of unavailable costs.

Provider-reported cost is not part of aggregates; it is shown only per result with its original unit.

Charts are optional in the initial implementation; an accessible table is required. Any chart added later must retain an equivalent tabular representation and use units on axes and tooltips. Always show sample counts next to aggregates, especially percentiles based on few observations.

## 6. Administration

Use separate sections or subviews within `/admin` so provider, model and price forms remain understandable on small screens.

### Providers

- List active and inactive providers with name, base URL and credential-reference status.
- Create/edit fields: display name, base URL, API-key environment-variable name and the optional session-affinity header flag.
- Never offer a field for the API-key value and never render environment-variable values.
- The server may report whether the referenced variable is configured, using only a boolean status.
- Activate/deactivate with clear consequences: deactivation removes its models from new comparisons but preserves history.

### Models

- List models with provider, display name, provider-native model ID and active state.
- Create/edit fields: provider, display name and exact provider-native model ID.
- Warn before deactivating a model included in a currently running benchmark; the action must not rewrite that benchmark.

### Prices

- List price versions by model and effective date, newest applicable version first.
- Add input and output USD prices per one million tokens, effective-from timestamp and an optional source URL/note.
- Price versions are immutable in normal UI flows. Corrections create a new version so historical calculations remain reproducible.
- Display models without an applicable price so missing cost coverage can be corrected.

Destructive hard deletion is not part of the initial administration UI.

## 7. Shared UI states

Every server-backed region defines:

- Initial loading state.
- Empty state with a next action where one exists.
- Validation errors adjacent to their fields and a summary for failed submissions.
- Safe server/network error feedback with retry of the UI request, not automatic retry of a model benchmark.
- Stale or disconnected live-event state with an explicit reconnect action.

Forms preserve entered values after validation failures. Administrative edits use POST/PATCH requests rather than GET side effects. Browser confirmation is required for deactivate actions that affect future availability.

## 8. Accessibility and responsive behavior

- Use semantic landmarks, headings, forms, tables and buttons.
- All controls are keyboard operable with visible focus.
- Status and error meaning is conveyed by text/iconography as well as color.
- Live regions announce benchmark completion and failures without announcing every token.
- Numeric results use aligned, consistent units and locale-aware display formatting while preserving raw values in the API. Estimated USD and provider-reported units are labelled distinctly.
- Tables become horizontally scrollable within their container on narrow screens; the page itself must not scroll horizontally.
- Respect reduced-motion preferences and avoid animation for streaming text.

## 9. Frontend boundaries

The browser never receives provider API keys or direct access to provider streaming endpoints. All provider traffic and timing measurement occur server-side. The browser renders persisted values and server-emitted progress; it is not the source of truth for benchmark metrics.

## 10. Design system intent

The product must feel polished, usable and strongly visual; it is not a bare-bones tool. From the first real UI slice (composer, history or analytics) onward, visual design becomes a directed decision instead of per-page improvisation:

- Before implementing the next substantial UI slice, define a minimal design system as its own vertical slice: design tokens (color palette, spacing scale, typography, dark/light themes, motion preferences) and a small shared component set (data table, form field with error and help text, status banner, buttons, cards).
- Current hand-rolled scoped styles (`Layout.astro`, per-page `<style>`, the admin sections) are transitional; new pages must consume the design system, and existing pages migrate when they are touched.
- Aesthetic goals in order: clarity and usability first, strong visual identity (data-oriented, glanceable results) second; never at the expense of §7 and §8.
- The design system lives in the frontend code as the single source of styling truth; `docs/frontend.md` records only the decision and its acceptance intent, while the concrete tokens and components are specified in the design-system slice spec.

### Implementation status

- The design system and the screens for composer, history and analytics were built with v0 in `src/ui`. Do not re-spec their visual design; a slice only adds its real data wiring.
- The v0 screens currently render inside one hash-routed SPA island on `/` (`ArenaApp`), which deviates from the routes in §2. Slice 004 migrates the shell to those real Astro routes and mounts each screen as its own island; the v0 visual design and components are kept unchanged by that migration.
- The working administration UI is the legacy `src/components/admin` sections, which are wired to the real `/api/admin` endpoints. The v0 `AdminScreen` is a mock and is discarded. When slice 004 touches the admin page, its sections migrate onto the design system, as this section requires for touched pages.
- Real endpoints replace mocks slice by slice. Connected so far: the composer's catalog and one-model benchmark run, and the admin CRUD sections. Still mocked: history and analytics (`src/ui/data`) until slices 5 and 6.
- The composer keeps its multi-model selection visible. Until slice 5, a run sends exactly one model to `POST /api/benchmarks`.
