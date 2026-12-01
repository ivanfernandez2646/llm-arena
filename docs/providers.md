# Providers and Compatibility

## 1. Scope

Every provider in the MVP is an OpenAI-compatible **Chat Completions** HTTP endpoint used for text-only, streamed completions. "OpenAI-compatible" does not mean OpenAPI: the only contract the application relies on is the request/response shape documented here.

Out of scope: OpenAI Responses API, Anthropic Messages, native Gemini `generateContent`, tool calls, multimodal input, embeddings, batch APIs and provider SDK adapters. A model whose only usable path is a non-Chat-Completions API is not selectable in the MVP.

Execution, timing and lifecycle rules live in [benchmarking.md](benchmarking.md). Provider failures are classified with the categories in [domain-model.md](domain-model.md).

## 2. Request contract

The adapter sends `POST {baseUrl}/chat/completions` where `baseUrl` already contains the versioned root of the provider (for example `https://openrouter.ai/api/v1`). Trailing slashes are normalized; the adapter never guesses or rewrites provider paths beyond appending `/chat/completions`.

Headers:

| Header | Value | Notes |
| --- | --- | --- |
| `Authorization` | `Bearer <resolved secret>` | Resolved server-side from the provider's `api_key_env` at dispatch time. |
| `Content-Type` | `application/json` | |
| `Accept` | `text/event-stream` | |
| `User-Agent` | `llm-arena/<version>` | Identifies this application; never contains secrets. |
| `x-opencode-session` | `<benchmarkId>` | Only when the provider is configured with `send_session_header`. |

Body:

```json
{
  "model": "<external_model_id>",
  "messages": [{ "role": "user", "content": "<prompt>" }],
  "stream": true,
  "stream_options": { "include_usage": true }
}
```

Rules:

- `stream` and `stream_options.include_usage` are always sent. A provider that rejects either field is a compatibility failure, not a reason to fabricate metrics.
- No `temperature`, `max_tokens`, system message or other tuning is sent in the MVP unless the common-settings snapshot later defines one for every attempt (see [benchmarking.md](benchmarking.md)).
- The prompt is sent exactly as stored, with no provider-specific rewriting.
- The API key value is read from `process.env[apiKeyEnv]` at dispatch. A missing or empty variable fails the attempt as `configuration` before any network call.

### Session affinity header

Some gateways require a stable session identifier per conversation. The provider row carries a boolean `send_session_header`. When true, the adapter sends `x-opencode-session: <benchmarkId>` on every attempt of that benchmark; the benchmark ID is stable, contains no user data and is not a secret. When false, the header is omitted so unrelated providers never receive it.

This is a generic capability, not a provider branch: no provider name, model ID or URL is hard-coded in the adapter.

## 3. Streaming and usage extraction

The parser must satisfy the contract in [benchmarking.md](benchmarking.md) §5. Usage extraction rules:

- Accept the OpenAI shape `usage.prompt_tokens` / `usage.completion_tokens` on any chunk, keeping the last valid pair seen before the stream ends.
- A final chunk with an empty `choices` array and only `usage` is normal and does not start TTFT.
- Malformed, missing or non-integer usage remains unknown; it is never replaced with zero or with an SSE chunk count.
- Provider-reported `usage.cost` is captured as auxiliary data with its original unit: `usd` for OpenCode and `credits` for OpenRouter. It never replaces the manual estimate from [pricing.md](pricing.md), is never converted and is never aggregated. Vendor-specific usage extensions other than the cost amount are ignored.
- The stream must terminate through `data: [DONE]` or an equivalent valid end-of-stream marker; EOF alone is not success.

## 4. Compatibility matrix

Status as of 2026-12-01, based on official documentation. The status column describes documentation evidence, not live execution; every provider still requires the smoke test in §7.

| Provider | Base URL | Chat Completions path | Usage on stream | Provider-reported cost | Status |
| --- | --- | --- | --- | --- | --- |
| OpenCode Console (pay-as-you-go; formerly Zen) | `https://opencode.ai/inference/openai/v1` | `/chat/completions` | Final chunk with `stream_options.include_usage` | `usage.cost` in USD | Documented |
| OpenCode Go (subscription) | `https://opencode.ai/inference/go/openai/v1` | `/chat/completions` | Same gateway behavior | `usage.cost`; `0` within plan limits | Limited, unverified |
| Google Gemini API (AI Studio) | `https://generativelanguage.googleapis.com/v1beta/openai` | `/chat/completions` | Final chunk with `include_usage` | None | Documented, beta |
| OpenRouter | `https://openrouter.ai/api/v1` | `/chat/completions` | Always included; `include_usage` is a documented no-op | `usage.cost` in credits | Documented |

### 4.1 OpenCode Console

- Authentication: `Authorization: Bearer <Console API key>` ([Inference API](https://opencode.ai/docs/console/api/inference)).
- The canonical base is `https://opencode.ai/inference`; the older `/zen/v1` base is no longer documented. New configuration uses `/inference`.
- Every paid text model can be called through `/openai/v1/chat/completions`; Console translates models whose native API is Responses, Messages or Gemini.
- **Free-tier chat models return HTTP 403 for clients other than OpenCode, even with a valid key.** The MVP therefore cannot use OpenCode free models. This is a documented product restriction, not a bug.
- Errors: `401` invalid key, `403` entitlement or free-tier restriction, `429` rate limit, `5xx` provider failure. Streams report `usage.cost` in USD on the final usage chunk; it is stored as auxiliary provider cost.

### 4.2 OpenCode Go

- Base `https://opencode.ai/inference/go` with the same API paths; models list at `https://opencode.ai/inference/go/v1/models` ([Go](https://opencode.ai/docs/console/go)).
- It is a subscription plan, not a different gateway; the OpenCode platform issues the keys and enforces the Go entitlement per request.
- A stable session ID (`x-opencode-session`) is **required**, and clients should identify themselves with their own user agent. Go is designed for coding-agent traffic and is monitored for abuse that degrades other users.
- Free models are only callable from within OpenCode; from this application they return `403`. Paid Go models are the only usable option.
- Requests without a valid key return `401`; keys not covered by Go return `403` with an entitlement error.
- MVP stance: configurable and technically supported through `send_session_header`, but marked **limited/unverified** in the catalog. The operator must accept that this is a benchmark client, not a coding agent, and that the gateway may restrict such traffic.

### 4.3 Google Gemini API (AI Studio)

- Base URL is the OpenAI-compatibility root `https://generativelanguage.googleapis.com/v1beta/openai`; the adapter appends `/chat/completions` ([OpenAI compatibility](https://aistudio.google.com/docs/openai)).
- Google documents the compatibility layer as beta: supported parameters may change and provider-specific Gemini features are only reachable through `extra_body`, which the MVP does not use.
- `stream_options: { "include_usage": true }` is accepted and is shown in Google's own streaming example; usage arrives as OpenAI-shaped `prompt_tokens` / `completion_tokens` in the final chunk. The forum answer stating that usage is absent without the flag predates the current docs, so the implementation must confirm it in the smoke test.
- No cost field is returned. Cost always comes from manual prices.
- Gemini-native `usageMetadata`, `thinking_config`, safety settings and cached content are not mapped in the MVP.
- A safety block or empty candidate that ends the stream without text is a provider-side refusal: record it as `provider` with a safe message and no retry. It is not a transport failure.

### 4.4 OpenRouter

- Base `https://openrouter.ai/api/v1`; authentication is `Authorization: Bearer <key>`.
- Usage is always returned, including `prompt_tokens`, `completion_tokens`, cache and reasoning breakdowns. `stream_options.include_usage` is documented as deprecated and ineffective, but the adapter still sends it uniformly; the smoke test must confirm OpenRouter does not reject it ([Usage Accounting](https://openrouter.ai/docs/use-cases/usage-accounting)).
- `usage.cost` is expressed in OpenRouter credits. It is stored with the `credits` unit and displayed separately; the MVP does not convert or aggregate it. Manual USD prices remain the only comparison cost.
- OpenRouter may route a model to different upstream providers. Routing, fallbacks and provider selection are not controlled by the MVP, so cross-run comparability is limited and must stay visible in the UI.
- Optional attribution headers (`HTTP-Referer`, `X-Title`) are not sent.
- `402` (insufficient credits) is recorded as a `provider` failure with a safe message; it is not an authentication failure.

## 5. Catalog configuration

Provider rows are created in `/admin` with a display name, base URL, environment-variable name and the optional session-affinity flag. Example rows for a fresh catalog:

| Name | Base URL | `api_key_env` | `send_session_header` |
| --- | --- | --- | --- |
| OpenCode Console | `https://opencode.ai/inference/openai/v1` | `OPENCODE_API_KEY` | false |
| OpenCode Go | `https://opencode.ai/inference/go/openai/v1` | `OPENCODE_API_KEY` | true |
| Google AI Studio | `https://generativelanguage.googleapis.com/v1beta/openai` | `GEMINI_API_KEY` | false |
| OpenRouter | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` | false |

Adding a provider or model never requires a code change as long as it speaks this Chat Completions contract and returns usage as described. A provider that needs a different protocol, authentication scheme or request path prefix requires an explicit specification change first.

## 6. Error mapping

Provider responses are classified with the stable categories from [domain-model.md](domain-model.md):

| Condition | Category | Retry |
| --- | --- | --- |
| Missing/empty environment variable | `configuration` | None |
| `401` | `authentication` | None |
| `403` (entitlement, region, free-tier restriction) | `authentication` with a safe message distinguishing entitlement from a bad key | None |
| `402` (credits) | `provider` | None |
| `404` unknown model | `provider`; the operator must fix the catalog | None |
| `429` | `rate_limit` | None |
| `408`, `504`, local abort | `timeout` | None |
| Other `4xx`/`5xx` | `provider` | None |
| DNS, reset, TLS or transport failure | `network` | None |
| Malformed SSE, invalid usage, missing terminal marker | `invalid_response` | None |

The MVP never retries automatically: a retry would change the latency, reliability and cost sample. An operator starts a new benchmark instead.

Raw provider bodies are never returned to the browser or logged verbatim. The adapter keeps only a sanitized message, the HTTP status and the provider request ID when present.

## 7. Verification checklist

Before a provider is marked verified in the catalog or documentation:

1. Send one low-cost streamed prompt with `include_usage` using an explicitly authorized key.
2. Record the date, model, HTTP status, whether the first delta was text, the final usage values and whether a cost field was present.
3. Confirm the stream ends with a valid terminal marker and that TTFT is measured from the first non-empty text delta.
4. Provoke one authentication or entitlement error and confirm the safe category and message.
5. Update this document with the evidence.

Live checks are manual, require explicit authorization and never run in the automated suite.

## 8. Open questions

- Whether OpenCode Go tolerates non-coding-agent traffic from this application; until verified it stays marked limited.
- Whether OpenCode accepts an opaque benchmark ID as the `x-opencode-session` value; the documented examples use `ses_` identifiers, so this stays an assumption until the smoke test.
- Whether Gemini's compatibility endpoint always returns usage with `include_usage` for the models the operator selects.
- Whether OpenRouter credits are exactly 1:1 with USD, which would allow normalizing provider-reported cost without a unit label.
