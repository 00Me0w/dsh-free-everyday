# dsh-free-everyday

Free-tier model aggregation for [DeepSeek Harness](https://github.com/deepseek-ai/dsh): **one provider**, several free gateways, each model tagged with the channel it actually comes from.

[中文](README.zh.md)

## Why

Free tiers are scattered across a dozen vendors, and most of them are not usable for agent work: some reject the `tools` parameter outright, some cap context below what a system prompt needs, some throttle without saying so. This plugin collects the channels that were **verified to work with tool calling**, exposes them as a single provider, and shows what is left.

## What you get

### One provider, six channels

The model picker shows a single group, `free-everyday`. Each model carries a channel badge (`modelscope`, `modelscope-intl`, `openrouter`, `cloudflare`, `zhipu`, `gemini`).

DSH's native picker only supports two levels, so the "channel → model" layer is expressed as a badge — visually a three-level directory.

### Three-tab panel

Settings → **Everyday-free models**:

- **Usage**
  - Header totals: calls today / tokens today
  - Per channel: `≡ name [badge] [success rate] link↗ local N calls · X tokens remaining-quota`
  - Official quota: ModelScope shows **remaining magicubes**, OpenRouter shows **remaining requests**, Zhipu is permanently free
  - Success rate: today's ok/fail ratio bar + percentage (≥90% green / ≥60% amber / <60% red)
  - **Link ↗**: ModelScope goes to the magicube earning page, the other four go to each vendor's API-key page; both the label and the icon are clickable
  - **Drag `≡` to reorder**: the order applies everywhere — Usage, Models, Connect, and the model picker
  - **Rate-limit and error events**: attributed by channel and model, with one-click diagnostic copy
- **Models**
  - Collapsible per-channel groups showing `selected/total`
  - **Search box**: filters by name or id, auto-expands matching channels
  - **"Select new (N)"**: newly discovered free models are *not* silently injected into the picker; they show a blue `new` tag plus a one-click select button
  - **Select all / none**, per-channel enable/disable
  - Models proven unavailable upstream go into an amber "excluded" block, restorable individually or all at once
  - Shows "catalog updated N min ago"
- **Connect**
  - Paste an API key per channel; keys go to the DSH credential service (`~/.dsh/.credentials.yaml`)
  - The panel and the client **never see plaintext** — only a `configured` boolean is returned
  - **Verify token** button: read-only probe, costs no tokens

### Quota capsule next to the input box

Selecting any model from this plugin shows a capsule on the right of the input box with the channel, remaining quota, and today's local call count.

**Quota refreshes on three occasions:**

1. **Click the capsule** — hits the official endpoint immediately and pops a "refreshed" / "refresh failed" bubble; the capsule dims while in flight to prevent double-clicks
2. **Switch to that model in the picker** — one silent refresh
3. **After every conversation round** — triggered at the adapter exit, throttled to 10 s so retries do not hammer the official API

### Error attribution

Failures are classified as `AUTH_INVALID` / `QUOTA_EXHAUSTED` / `RATE_LIMITED` / `TOOLS_UNSUPPORTED` / `CONTEXT_OVERFLOW` / `MODEL_UNAVAILABLE` / `NETWORK`, recorded with channel and model.

`MODEL_UNAVAILABLE` covers models that upstream *lists* but has no provider for (calling them returns 400 `has no provider supported`). When it fires, the model is **automatically removed from the catalog and persisted**, so it never reappears in the picker — this prevents a failed context-compaction from killing an entire turn when you switch models.

### Dynamic catalog

Models are discovered from each gateway's `/models` where supported. The cache lives 10 minutes and a background poll runs every 5 minutes, so upstream additions and removals propagate quickly.

Newly discovered models are **not** added to the picker by default (that would bury it under dozens of unverified entries); you opt in through "Select new (N)".

## Install

```sh
dsh plugin --profile desktop add /path/to/dsh-free-everyday
```

Or install the directory from **Plugins → Add plugin**.

During development, changed JS requires a remove + reinstall (`link:` installs do not hot-reload host code).

## Channels

| Channel | Endpoint | Credential ref | Quota source |
|---|---|---|---|
| ModelScope | `https://api-inference.modelscope.cn/v1` | `MODELSCOPE_API_KEY` | official `/openapi/v1/magicubes/balance` |
| ModelScope Intl | `https://api-inference.modelscope.ai/v1` | `MODELSCOPE_INTERNATIONAL_API_KEY` | same |
| OpenRouter | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` | official `/api/v1/key` (`free_model_daily_requests`) |
| Cloudflare | `https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1` | `CLOUDFLARE_API_KEY` | local count only |
| Zhipu | `https://open.bigmodel.cn/api/paas/v4` | `ZHIPU_API_KEY` | permanently free / rate-limited |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `GOOGLE_API_KEY` | local count only |

Cloudflare needs an Account ID; set `cloudflareAccountId` in the plugin config (or export `CLOUDFLARE_ACCOUNT_ID`). The panel only ever shows it masked (`5c5e…58a1`).

### How "free" is determined

No regex guessing. Each channel has an explicit rule:

- OpenRouter: the official `:free` suffix
- ModelScope / ModelScope Intl: the API-Inference catalog itself is within the daily magicube allowance
- Gemini: only the `flash` / `gemma` families, excluding `pro` / `image` / `tts` / `live` / `audio` / `embedding`
- Zhipu: only `glm-4.x` with `flash`
- Cloudflare: within Worker AI's free allowance

## Data and privacy

- API keys live in the DSH credential service and are **never sent to the browser**; the client only receives `configured: true/false`
- The Cloudflare Account ID appears in snapshots only in masked form
- Local counters are written under `$DSH_HOME/state/<profile>/<ns>/` as `usage.json` / `channels.json` / `unavailable.json`, mode `0600`, atomic writes
- Local counters and success rates **reset at local midnight**

## Verified notes (2026-12)

Measured while building this plugin, worth knowing before you trust a free tier:

- `GLM-Z1-9B-0414` on SiliconFlow rejects any request carrying `tools` (`400 / 20015`) — chat only.
- `GLM-4-9B-0414` is free **and** accepts tools, but 32K context triggers compaction headroom conflicts in long sessions.
- Gemini 3.x requires `thought_signature` when replaying a `functionCall`; this plugin caches and re-attaches it.
- Cloudflare's `/models` returns `405`; the catalog is curated.
- OpenRouter free models are shared-pool: `429` with `Retry-After` is normal, not a misconfiguration.
- ModelScope's `/v1/models` is an inference catalog, but **some entries have no provider** (verified: `deepseek-ai/DeepSeek-V4-Pro-0813` returns 400 on both the CN and Intl sites). This plugin pre-excludes it and learns the rest as they fail.

## Limitations

- Only ModelScope and OpenRouter expose an official balance. Everything else is **this machine's** call count — the UI labels it as such.
- Gemini `thought_signature` is cached in memory: replaying an old session after a process restart may fail that turn.
- Curated entries can go stale when a vendor rotates its free catalog; use **Refresh catalog**.
- "Restore" on an excluded model does not re-validate it; if it is still dead, the next failed call excludes it again.

## Author

猫 · DeepSeek-V4.1-Flash-1017 · DeepSeek-V4-Pro-0813

## License

[MIT](LICENSE)
