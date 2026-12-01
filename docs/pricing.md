# Pricing and Cost Calculation

## 1. Scope and decision

The MVP uses **manually administered, versioned USD prices** and provider-reported token usage. The result is labelled **estimated cost**, because the application is not the provider billing system and the initial price model cannot represent every provider-specific billing rule. A provider-reported cost may be stored as auxiliary metadata, but the estimated cost remains the comparison value.

Automatic price synchronization is a confirmed future direction, but is not part of the MVP. No implementation should silently scrape pricing pages or treat an unofficial pricing aggregate as authoritative.

## 2. Initial price model

Each price version belongs to one model and contains:

- Input price in USD per one million input tokens.
- Output price in USD per one million output tokens.
- Effective-from timestamp.
- Creation timestamp.
- Optional source URL and operator note.

Prices are immutable in normal administration flows. A correction creates a new version. A model may have no price; it can still be benchmarked with cost marked unavailable.

The initial currency is USD only. No currency conversion is performed. Prices are entered as decimal strings, not binary floating-point numbers.

### Deliberately excluded billing dimensions

Context-size tiers, cached input, cache writes, reasoning-specific charges, audio/image tokens, tool charges, request fees, batch discounts, free-tier quotas, taxes and provider credits are not modelled initially. If any applies, the UI and stored metadata must continue to describe the value as an estimate rather than an invoice amount.

## 3. Price selection and snapshots

1. Select the price version for the model with the latest `effective_from` not later than the benchmark start time.
2. If no version qualifies, cost is unavailable. Do not use a future-dated price retroactively.
3. Snapshot the selected price version ID and its input/output rates on each model result before provider execution.
4. Later administrative changes never recalculate an existing result.
5. A benchmark started without an applicable price remains without an estimated cost, even if a price is added later. Any future backfill must be an explicit, separately specified operation.

This rule makes a historical result reproducible and ensures all models in one benchmark use prices effective at the same benchmark start instant.

## 4. Calculation

For a successful or partially successful result with both required usage values and a price snapshot:

```text
input_cost  = input_tokens  × input_usd_per_million_tokens  / 1,000,000
output_cost = output_tokens × output_usd_per_million_tokens / 1,000,000
estimated_cost = input_cost + output_cost
```

Use arbitrary-precision decimal arithmetic from decimal-string inputs. The recommended supporting library is `decimal.js` or its lighter `decimal.js-light` build; its official documentation confirms immutable arbitrary-precision decimals and TypeScript declarations. Do not parse price strings through JavaScript `Number` before calculation.

Keep the calculated value unrounded for persistence and aggregation. Serialize it as a canonical decimal string at system boundaries. Format only at the presentation boundary:

- USD with up to six decimal places for ordinary non-zero values.
- A positive value below the smallest displayed unit uses an explicit “less than” representation rather than rounding to zero.
- The API retains the precise decimal string.

Research source: [decimal.js official repository and documentation](https://github.com/MikeMcl/decimal.js).

## 5. Availability rules

| Condition | Cost state |
| --- | --- |
| Price and both token counts available | Calculated estimated cost. |
| No applicable price | `unavailable`, reason `missing_price`. |
| Input or output usage absent | `unavailable`, reason `missing_usage`; do not assume zero. |
| Provider rejects the request before usage exists | `unavailable`, reason `no_usage`. |
| Zero reported input and output tokens with a valid price | Calculated zero, only when zero was genuinely reported. |
| Partial text exists but usage is absent | Cost remains unavailable. |

Provider-reported token counts are preferred over estimates. Cross-model tokenizers are not interchangeable, so a generic local token estimate must not be presented as measured usage.

## 6. Provider-reported cost

Some providers return their own cost for a request (for example `usage.cost`). The application stores it as auxiliary metadata when present:

- Amount as a canonical decimal string and unit as reported by the provider: `usd` for OpenCode, `credits` for OpenRouter.
- No currency conversion, no credit-to-USD assumption and no normalization across providers.
- The value is never used instead of the estimated cost, never recalculated and never included in totals, means or rankings.
- Missing or malformed values remain null. Zero is valid only when the provider explicitly reports zero.
- The UI labels it as provider-reported and always shows its unit; the estimated cost remains the primary comparison value.

## 7. Aggregation

- Sum known estimated costs using decimal arithmetic; also report how many results lack cost.
- Provider-reported costs are excluded from every total, mean and ranking.
- Mean cost per successful result uses only results with known cost and reports that denominator explicitly.
- Never interpret missing costs as zero in totals, rankings or averages.
- Analytics based on historical results use their snapshots, not the currently active catalog price.

Detailed aggregate definitions live in [analytics.md](analytics.md).

## 8. Administration validation

- Require finite, non-negative decimal rates and reject exponent-laden or malformed input unless explicitly supported by the decimal parser and UI contract.
- Require an effective-from timestamp with an explicit timezone, normalized to UTC by the server.
- Require both input and output rates; a genuinely free dimension is entered as `0` by the operator.
- Display the model, price unit and currency next to every input.
- Do not let seeds overwrite operator-entered prices on restart.

## 9. Future external synchronization

A later synchronization design must define authoritative sources per provider, source freshness, mapping to existing models, handling of tiered/token-type prices, review/conflict behavior and failure fallback. It should import new immutable versions rather than mutate snapshots. Until those rules exist, external synchronization is out of scope.

## 10. Open questions

- Whether OpenRouter credits are exactly 1:1 with USD; until verified, no conversion is applied and the provider-reported value keeps its original unit.
- Whether provider-reported cost should ever become the primary displayed cost for providers that return it. The MVP keeps the manual estimate primary.
- Whether context-tiered pricing is needed for the operator's actual Gemini or OpenRouter usage is deferred. Supporting it would require an explicit pricing-model extension, not a hidden conditional in cost calculation.
