# Requirements

## 1. Product summary

LLM Arena is a lightweight, local or privately hosted web application for sending the same prompt to a user-selected set of LLMs and comparing their cost, speed, token usage and reliability. Results are persisted for later inspection and aggregation.

The initial product optimizes for a small number of deliberate comparisons, not for an exhaustive model evaluation platform.

## 2. Confirmed product decisions

| Topic | Decision |
| --- | --- |
| Deployment | Local machine or private environment; no public unauthenticated deployment. |
| Provider protocol | OpenAI-compatible HTTP APIs. **OpenAI-compatible does not mean OpenAPI.** |
| Initial provider candidates | OpenCode Console (pay-as-you-go) and OpenCode Go (subscription), Gemini API through Google AI Studio, and OpenRouter, subject to the compatibility checks in [providers.md](providers.md). |
| Catalog administration | Web administration interface for providers, models and manually maintained prices. |
| Benchmark controls | Prompt and arbitrary model selection only in the normal composer. No per-model tuning or advanced parameter controls. |
| Common defaults | Any system prompt or generation defaults must be common to every model in a benchmark and recorded with it. |
| Pricing | Manual, versioned prices initially. External synchronization is a future extension. |
| Credentials | Environment variables. The database stores only the environment-variable name, never the API key. |
| Historical analysis | Benchmark history plus model aggregates, including distributions and error rates. |

## 3. Users and trust boundary

The initial version has one trusted operator and no authentication or authorization. The operator administers the catalog, launches benchmarks and views all stored responses.

The application must only be exposed to a trusted machine or network. Provider credentials remain server-side and must never be returned to the browser or written to application logs.

## 4. Functional requirements

### 4.1 Catalog administration

- **REQ-CAT-01** The operator can create and edit providers with a display name, OpenAI-compatible base URL, API-key environment-variable reference and an optional session-affinity header flag.
- **REQ-CAT-02** The operator can activate or deactivate a provider without deleting its historical results.
- **REQ-CAT-03** The operator can create and edit models belonging to a provider, including the provider-native model identifier and a display name.
- **REQ-CAT-04** The operator can activate or deactivate models independently. Deactivation does not rewrite history.
- **REQ-CAT-05** The benchmark composer lists only active models whose provider is active.
- **REQ-CAT-06** The operator can add manually entered input and output token prices with an effective date. Historical calculations retain the price version used at execution time.
- **REQ-CAT-07** Missing credentials or prices do not prevent catalog administration. Their effect on execution and cost display is explicit.
- **REQ-CAT-08** Repeatable seeds provide a known initial catalog without overwriting later administrative edits.

### 4.2 Benchmark composition and execution

- **REQ-RUN-01** The user can enter a text prompt and select an arbitrary subset of available models.
- **REQ-RUN-02** The application sends the same prompt and recorded common defaults to every selected model.
- **REQ-RUN-03** Selected requests start concurrently, subject to a documented application-level concurrency bound.
- **REQ-RUN-04** A failure, timeout or unsupported response from one model does not cancel or discard other model results.
- **REQ-RUN-05** The UI shows pending, streaming, succeeded and failed states independently for each selected model.
- **REQ-RUN-06** The application records response text when available, including partial text for failed or timed-out streams.
- **REQ-RUN-07** The application does not automatically retry benchmark requests, because retries would distort latency, reliability and cost comparisons. A new benchmark is an explicit new sample.
- **REQ-RUN-08** The application applies a common request timeout and records timeout separately from other provider errors.
- **REQ-RUN-09** Browser disconnection does not discard already persisted benchmark results. Live progress can be reattached through the benchmark detail view.

### 4.3 Measurements and comparison

- **REQ-MET-01** Each model attempt records time to first token, total response time and output generation throughput according to the exact definitions in [benchmarking.md](benchmarking.md).
- **REQ-MET-02** Input and output token counts use provider-reported usage when available. Missing values remain unknown rather than being silently estimated with an incompatible tokenizer.
- **REQ-MET-03** The application calculates estimated cost from provider-reported usage and the applicable manual price, as defined in [pricing.md](pricing.md).
- **REQ-MET-04** Results distinguish measured values, calculated values and unavailable values. Zero is never used as a substitute for unknown.
- **REQ-MET-05** Provider errors are categorized so authentication, rate limiting, timeout, network and provider failures can be distinguished.
- **REQ-MET-06** The comparison view makes cost and speed prominent while retaining token usage and reliability details.
- **REQ-MET-07** When a provider reports its own request cost, the application records it as auxiliary information with its original unit. It never replaces the manual estimate or enters aggregate rankings.

### 4.4 History and analytics

- **REQ-HIS-01** Every benchmark stores its prompt, effective common defaults, selected models and per-model results.
- **REQ-HIS-02** The user can browse a paginated history and reopen a benchmark with its original model and price snapshots.
- **REQ-HIS-03** Historical benchmark data is not changed by later catalog or price edits.
- **REQ-ANA-01** The analytics view aggregates successful timing samples separately from all attempts used for reliability calculations.
- **REQ-ANA-02** Aggregates include sample counts, success/error rates, timing and throughput averages and percentiles, token totals and known cost totals.
- **REQ-ANA-03** The user can filter aggregates by date range, provider and model.
- **REQ-ANA-04** Analytics always exposes the number of samples and the number of unavailable metric values needed to interpret an aggregate.

## 5. Non-functional requirements

- **NFR-01** Node.js 24 LTS, TypeScript, Astro, Docker/Docker Compose and Vitest are mandatory.
- **NFR-02** SQLite is the confirmed database, accessed through Kysely as decided in [architecture.md](architecture.md).
- **NFR-03** The initial deployment is a single application process with a persistent database volume; horizontal scaling and distributed workers are out of scope.
- **NFR-04** Timing uses a monotonic clock and is not affected by wall-clock adjustments.
- **NFR-05** Database migrations are ordered and repeatable; seeds are idempotent and non-destructive.
- **NFR-06** The UI is responsive, keyboard operable and provides accessible labels, focus states and non-color-only status indicators.
- **NFR-07** External provider calls happen only when the operator launches a benchmark. Catalog administration and historical views do not require live provider calls.
- **NFR-08** No application source-code change is required to add or disable an OpenAI-compatible provider or model.
- **NFR-09** Tests never require real provider credentials or consume paid provider APIs.

## 6. Initial non-goals

- Authentication, authorization, organizations or per-user data separation.
- Public Internet exposure or abuse protection for untrusted users.
- Native provider SDK adapters or non-OpenAI-compatible protocols.
- Automatic model discovery or price synchronization.
- Per-model temperature, token limits, system prompts or other advanced tuning controls.
- Prompt suites, automatic repetitions within a benchmark, quality scoring, LLM-as-judge or human voting.
- Multimodal inputs, tool calls, image generation, audio or embeddings.
- Distributed queues, background worker fleets or horizontal scaling.
- Guaranteed price parity for context-tiered, cached-token, reasoning-token or other provider-specific billing dimensions not represented by the initial pricing model.

## 7. Acceptance boundary

The initial version is functionally complete when an operator can administer an OpenAI-compatible catalog, launch a concurrent prompt comparison, observe isolated live results, reopen the persisted benchmark and inspect aggregate cost, speed and reliability metrics without exposing provider secrets.

Technical choices, unresolved provider capabilities and measurement limitations are specified in the linked documents rather than hidden as product assumptions.
