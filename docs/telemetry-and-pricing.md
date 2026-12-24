# Read usage, pricing and quota

[简体中文](zh/telemetry-and-pricing.md) · [Home](../README.md) · [CLI status line](#cli)

## Start with the scope

| Question | Where to look | What can change the result |
| --- | --- | --- |
| How much room is left? | **Overview** or **Context** | Check whether the limit is the auto-summary guide or the model’s native window. The host can compact earlier. A negative change between estimated points alone cannot establish compaction. |
| Which requests used tokens? | **Requests** and **Sessions** | Check the time range, source, model, project and session. In a bound local panel, **More filters → Source → Local history** can include several accounts. Use **All time** and remove date and interval filters to include undated requests. |
| Why does the calendar differ? | **Usage & Cost** | This ledger has its own sources, date boundaries and retention. It can include CLI activity or older daily totals without individual calls. The Requests list can also have rows with no usable date. |
| Are the selected day and model correct? | **Sessions** | Compare calls inside the time window with **All requests** for the session. A session can span several days and models. |
| When can I use a model again? | **Quotas** | Compare the selected pool, used or remaining direction, 5-hour or weekly window and the reported reset time. Shared model pools can apply to more than one model. |

A request may appear in live data instead of local history to prevent double counting. If the table is empty, clear filters and check the history status. Pending or unavailable history can temporarily disable CSV export. A short `#` code can repeat. Use the timestamp, model and token counts to cross-check between hosts.

## Tokens, cache and timing

- **Input** includes fresh input, cache reads and cache writes. **Output** includes thinking. For 600 fresh input, 300 read, 100 written and 200 output tokens including 50 thinking tokens, the total is 1,200. Reuse is 300 ÷ 1,000, or 30%.
- **Cache creation** counts toward input. Without an explicit write lifetime (TTL), the monitor excludes those tokens from estimated write fees and the uncached comparison amount. If the only usage is an unpriced cache write, the amount is unknown.
- **Cache reuse** uses input tokens from calls with cache evidence. A measured zero and an unavailable reading have different meanings. Retention compares reads against the previous context. A model switch, compaction or altered prefix can change reuse. A [cache warmth estimate](../src/core/empirical-cache.ts) cannot prove the next request will hit.

<a id="speed"></a>

### Why can a request have an end-to-end speed but no decode speed?

Choose **Settings → Metrics, refresh & alerts → Speed calculation** or use the speed switch in **Overview**. The **Requests** table, sorting, median, trends, rankings and CSV use the selected mode. Both modes measure a single model call and exclude time spent running tools.

| Mode | Calculation | Requests CSV column |
| --- | --- | --- |
| Output only (decode) | Output tokens ÷ streaming seconds | `Speed_tps` |
| Include initial wait (E2E) | Output tokens ÷ (seconds to first token + streaming seconds) | `E2E_Speed_tps` |

For example, a call might return 12,000 tokens in 0.4 seconds after a 59.6-second wait. The apparent 30,000 tokens/s may measure only delivery of buffered output. The [timing check](../src/core/speed-sample.ts) looks for both a high rate and a long wait relative to streaming. This is an estimate. In this example the decode cell shows **—**, the CSV speed cell stays blank and the decode median excludes that call. The call still contributes tokens. Its E2E speed is 12,000 ÷ 60 = **200 tokens/s**.

**Requests** requires at least 20 output tokens and 300 ms in the selected duration. E2E needs positive timings for both phases. Other [speed summaries](../src/telemetry-metrics.ts) can use different minimums. Check sample counts before comparing a median, a latest reading and a weighted average. Older totals without individual timings cannot be checked for bursts.

## Costs, rates and exports

The [pricing catalog](../src/pricing-store.ts) estimates equivalent API spend in USD. The current price uses today’s rate. For dated rates, the monitor matches the model and uses the call’s UTC time. Day-only archives keep their recorded calendar date. A matching custom price takes precedence. An unpriced call can still contribute tokens. A dash indicates missing data, a trailing `+` means a partial total and an explicit zero means a measured or computed zero. Selecting the estimated cost in Overview opens all matching calls, including unpriced ones.

The [daily ledger](../src/daily-ledger.ts) can preserve historical totals where individual rates cannot be reconstructed. When reconciling a batch of calls, it indexes records by account and checks for an exact call ID before considering older identifiers. When a step ID replaces an older execution ID, two distinct known owners cannot claim each other’s calls. Missing or inferred owners still use legacy matching. The upgrade does not reassign past calls. An ambiguous match alone cannot fill in a missing timestamp.

The [display currency](../src/core/currency.ts) can be USD, CNY, EUR, JPY, GBP, KRW, HKD, TWD, CAD or AUD. A custom exchange rate applies to its selected currency. Confirm the currency again after switching panels.

A Swarm total deduplicates calls across members. Its scope can differ from today’s ledger. Review the selected date range, source and project before exporting Markdown, CSV or JSON from **Usage & Cost**. **Requests** exports filtered rows in CSV. Inspect the file locally before sharing.

<a id="helium"></a>

## Gemini Helium and renamed models

The [model catalog](../src/models.ts) distinguishes the four verified **Gemini Helium** picker levels from two tiered routes. Both routes are inactive in the verified picker. They can share a display name with a selectable model, so the monitor keeps their IDs separate. The short IDs below omit `MODEL_PLACEHOLDER_`. Only the host determines what you can select.

| Picker level or route | Short ID | Catalog ID |
| --- | --- | --- |
| Low | M558 | `gemini-helium-low` |
| Medium | M557 | `gemini-helium-medium` |
| High | M556 | `gemini-helium-high` |
| Extra High (XHigh) | M559 | `gemini-helium-xhigh` |
| Tiered High route | M561 | `gemini-helium-tiered-high` |
| Tiered Extra High route | M562 | `gemini-helium-tiered-xhigh` |

The bundled Helium specifications list a 1,048,576-token native window and a 262,144-token output limit. Check **Context** for the measured model and the active auto-summary guide. The host can report different limits. Missing quota weights can leave a pool estimate unavailable even when a call has a price.

Google [announced Helium on 2026-12-18](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/). The monitor uses [Google’s standard API prices](https://aistudio.google.com/docs/pricing#gemini-helium) for these IDs from that date (UTC). Rates are in **USD per million tokens**.

| Fresh input | Output including thinking | Implicit cache read | Explicit cache write |
| --- | --- | --- | --- |
| $1.50 | $7.50 | $0.075 | No separate rate |

For example, 100,000 fresh input tokens, 20,000 implicit cache reads and 10,000 output tokens cost an estimated **$0.2265** at these rates. Count thinking once. The built-in rate requires a valid time on or after launch. The estimate cannot establish subscription charges or quota consumption.

- **Renamed labels.** Gemini Carbon, Gemini Neon and Gemini Hydrogen can appear without the former “4”. The monitor recognizes both forms and retains the dated rates for the matching IDs. A family name alone cannot identify the effort level.
- **Orchestrator worker.** [Carbon and Neon routing](architecture.md#catalog) can point to `M669` (`gemini-flash-worker-agy`). Mapped mode respects saved Hydrogen or Helium labels. For the bare ID, a pre-launch date rules out Helium. From launch onward the monitor needs matching catalog evidence to identify Helium. The date alone cannot establish a switch. Strict mode requires a worker-specific custom price.

### Editing prices

The monitor refreshes model metadata locally. It uses [bundled prices](../src/pricing-families.ts) or your overrides without a remote price lookup. A similar name alone cannot establish a rate.

In **Usage & Cost → Custom Pricing**, expand **Other models** if needed. A newly discovered model can appear before its first call. **Price unavailable** leaves the fields blank. Enter all four rates (input, output, cache read and thinking) in USD per million tokens and select **Save Prices**. Clear the whole row and save to remove its override. A blank row falls back to the applicable default, if any.

The shield hides private live model aliases in pricing, including tooltips. You can still edit a model with a safe, unique identifier. If a saved key cannot be represented safely, the editor disables saving to protect existing overrides. Review it privately after you stop sharing.

<a id="gemini-4-writes"></a>

## Cache write rates by lifetime

Hosts may omit the lifetime breakdown. The [parser](../src/gm/parser.ts) keeps explicit 5-minute and 1-hour token counts separately, including zero. A total alone cannot establish either count. The [estimator](../src/pricing-store.ts) charges each reported count once at its matching rate. It never divides an unclassified remainder between lifetimes or applies a 5-minute rate to 1-hour writes.

Selected built-in rates in **USD per million tokens written** take effect at 00:00 UTC. A dash means no built-in rate for that lifetime.

| Model | From (UTC) | 5 minutes | 1 hour |
| --- | --- | ---: | ---: |
| [Claude Opus 5.5](https://platform.claude.com/docs/en/about-claude/pricing) | 2026-10-07 | $5.00 | $8.00 |
| Claude Sonnet 5.5 | 2026-10-07 | $2.50 | $4.00 |
| Gemini 4 Neon | 2027-01-12 | $3.75 | — |
| Gemini 4 Hydrogen | 2027-01-12 | $1.875 | — |
| Gemini 4 Carbon and Argon | 2027-01-12 | $5.00 | — |

The [Gemini 4 schedule](https://aistudio.google.com/docs/caching#gemini-4-caching-pricing-changes) changes the 5-minute rate from $0 to **1.25× standard input** on 2027-01-12. It excludes Helium and Batch. An undated call cannot pick up this increase. Ordinary input, output and cache read prices stay unchanged.

## Quota estimates

Quota readings come from the host. The [optional quota equivalent](../src/core/quota-cap-estimator.ts) relates observed changes to estimated API spend. Changes in model mix, cache reuse, other devices or missing samples can affect the result. Insufficient history can leave a forecast unavailable. Only your provider can confirm actual charges and entitlement.

Where available, use `agy usage` to calibrate quota. The [CLI runner](../src/core/agy-usage-cli.ts) can also provide a fallback when host quota is unavailable. This is separate from the status line below.

<a id="cli"></a>

## Optional agy status line

The App plugin includes `bin/agy-statusline.mjs` under `~/.gemini/config/plugins/antigravity-context-monitor/`. Merge this field into `~/.gemini/antigravity-cli/settings.json`, preserving existing settings. Substitute the actual absolute script path. On Windows you can use `C:/Users/you/...`. Check that `node` is available to `agy`.

```json
{
  "statusLine": {
    "command": "node",
    "args": [
      "/absolute/path/to/antigravity-context-monitor/bin/agy-statusline.mjs",
      "--basis", "compaction",
      "--currency", "USD",
      "--show-cache",
      "--privacy-mask"
    ]
  }
}
```

The [script](../src/cli/agy-statusline-entry.ts) reads one JSON payload from stdin, capped at 64 KiB and 1,500 ms. It does not open unrelated App sessions or read monitor history. Try `--lang en` or `--lang zh`, `--basis native`, `--quota-mode used`, `--show-quota-value`, `--no-color` or `--max-width 80`. Run the script with `--help` for all options. To disable it, restore the previous `statusLine` setting.
