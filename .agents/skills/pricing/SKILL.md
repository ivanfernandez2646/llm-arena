---
name: pricing
description: Maintain manual price versions and exact estimated-cost calculation, availability, snapshot and aggregation behavior in LLM Arena.
---

# Pricing

## Required context

Read [pricing.md](../../../docs/pricing.md) and the cost-related contracts in [domain-model.md](../../../docs/domain-model.md) and [analytics.md](../../../docs/analytics.md).

## Change checklist

1. Accept input/output USD rates per one million tokens as validated decimal strings. Do not construct decimal arithmetic from JavaScript binary floating-point values.
2. Keep price versions immutable. Select the latest version effective at benchmark start, never a future-dated version.
3. Snapshot the selected version and rates before dispatch. Later admin edits and seeds must not recalculate history.
4. Calculate `(inputTokens × inputRate + outputTokens × outputRate) / 1_000_000` with arbitrary-precision decimal arithmetic.
5. Persist canonical unrounded decimal strings. Round only for display; never aggregate formatted values.
6. Preserve the difference between genuine zero and unknown. Missing price or either usage dimension makes cost unavailable with an explicit reason.
7. Keep analytics denominators visible and exclude unknown costs rather than coercing them to zero.
8. Test tiny rates, high precision, zero rates, exact effective-time boundaries, missing usage/price, snapshot stability and mixed known/unknown aggregates.
9. Keep provider-reported cost auxiliary: persist its amount and original unit, never convert or substitute it, and never feed it into aggregates.
10. Leave the formula, units and availability rules to [pricing.md](../../../docs/pricing.md); do not restate them as comments in `src/**` TypeScript (architecture.md §Code-comment policy, only tricky-process exceptions).

## Boundaries

Do not add scraping, automatic synchronization, currency conversion, context tiers, cached/reasoning/multimodal rates or provider-invoice claims without an explicit specification change. Until then, every computed amount is an **estimated cost**, not an actual invoice. Provider-reported cost is evidence, not the comparison value.
