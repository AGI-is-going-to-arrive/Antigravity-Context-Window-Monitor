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
- **First-token latency** measures the wait before streaming. **Decode speed** divides output tokens by streaming seconds. **End-to-end speed** also includes the first-token wait. Short samples can fluctuate. Compare the sample count, latest versus weighted average, and speed mode before comparing two surfaces. See [timing calculations](../src/telemetry-metrics.ts).

## Costs, rates and exports

The [pricing catalog](../src/pricing-store.ts) estimates equivalent API spend in USD. Historical request pricing requires a valid call time, exact response model and applicable rate. An unpriced call can still contribute tokens. A dash indicates missing data, a trailing `+` means a partial total and an explicit zero means a measured or computed zero. Selecting the estimated cost in Overview opens all matching calls, including unpriced ones.

The [daily ledger](../src/daily-ledger.ts) can preserve historical totals where individual rates cannot be reconstructed. When reconciling a batch of calls, it indexes records by account and checks for an exact call ID before considering older identifiers. When a step ID replaces an older execution ID, two distinct known owners cannot claim each other’s calls. Missing or inferred owners still use legacy matching. The upgrade does not reassign past calls. An ambiguous match alone cannot fill in a missing timestamp.

The monitor can reuse a model lookup while applying different rates to calls on either side of a price change. Check custom prices and any mapped orchestrator model. Strict pricing leaves calls without an applicable rate unpriced. The [display currency](../src/core/currency.ts) can be USD, CNY, EUR, JPY, GBP, KRW, HKD, TWD, CAD or AUD. A custom exchange rate applies to its selected currency. Confirm the currency again after switching panels.

A Swarm total deduplicates calls across members. Its scope can differ from today’s ledger. Review the selected date range, source and project before exporting Markdown, CSV or JSON from **Usage & Cost**. **Requests** exports filtered rows in CSV. Inspect the file locally before sharing.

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
