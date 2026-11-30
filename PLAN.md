# OrderIt Build Plan

The previous voice-waiter plan (v2) is archived at `docs/archive/PLAN-v2-voice-waiter.md`.

Implementation priority: voice ordering, then order engine, then kitchen sync, then POS billing, then menu and tables, then dashboard and reports.

## References

| Area | Source | What we took |
|---|---|---|
| Petpooja billing screen | petpooja.com/poss, restaurant-billing-software page, recalled demo screenshots | Red header (#C52031), category sidebar, white item cards with veg/non-veg stripe and short codes, right order panel with ITEMS / QTY. / PRICE, KOT, KOT & Print, Save & Print, Settle |
| Petpooja table view | Captain app release notes ("color wise bifurcation like POS"), third-party clone legend | Sections, Blank (dashed), Running (blue), Running KOT (amber), Printed (green), amount and minutes on each card |
| Petpooja KDS | petpooja.com/kds, KDS blog guide | Ticket per KOT, change flags, ready marking, ageing timer |
| Sarvam STT | docs.sarvam.ai realtime WS reference, `sarvamai` SDK source | `speech-to-text-realtime/ws`, `Api-Subscription-Key` header, base64 `audio_input`, manual endpointing, `keyterms` JSON array (also via `config.update`), 60 s inactivity close, ping keepalive, REST fallback |
| Sarvam LLM | chat completions v1 docs, live API | `sarvam-105b-conversations` (sarvam-30b deprecated), `response_format: json_object` with the per-command schema in the prompt, `reasoning_effort: null` |

## Feature status

### P0

| Feature | Status | Notes |
|---|---|---|
| Waiter `/waiter` | Done | Table grid, hold or tap mic, live partials, banner, highlights, chips, manual edit sheet, menu sheet, undo, review, send, per-line kitchen status, KOT list, no-key text mode |
| STT proxy `/ws/stt` | Done | Spare socket, keyterms, buffered fallback, single-final dedupe, mock provider for tests |
| Understanding | Done | Sarvam with a per-command schema plus rule fallback; offline RuleUnderstanding (en/hi/kn, scripts, aliases, context) |
| Order engine and KOT | Done | Atomic validated apply, merge, undo snapshots, initial/supplementary/void diff, version-keyed dedupe |
| Kitchen `/kitchen` | Done | Live tickets, item and ticket status, void acknowledge, timers, sound |
| POS `/pos` | Done | Categories, search, variants, customisations, notes, discount, taxes, KOT print, bill print, settle |
| Tables `/tables` | Done | States, amounts, elapsed time, open order, settle, release on payment |
| Orders `/orders` | Done | Filters, detail drawer, KOT history, command log, status actions, payments |
| Menu `/menu` | Done | CRUD for dishes and categories, variants, customisations, aliases, availability; changes reach voice parsing immediately |
| Docker, README, `.env.example` | Done | `docker compose up --build`, no key needed |

### P1

| Feature | Status |
|---|---|
| Dashboard `/` | Done: KPIs, 7-day chart, popular dishes, payments |
| Reports `/reports` | Done: ranges, daily, item-wise, payments, completed and cancelled, CSV |
| Settings `/settings` | Done: restaurant, taxes, service charge, payment methods, tables, provider status |

## Test results (30 Nov 2026)

### Automated (`bun test`): 31 pass, 0 fail

- **Flow:**
  - The demo commands work, plus "kar do aur" splitting, Kannada and Devanagari.
  - Clarification works by voice and by chip.
  - Corrections, undo, sold-out rejection and noise rejection work.
  - KOT types are correct and duplicate sends are blocked.
  - Billing works, and the table is released after payment.
- **AI safety:**
  - The schema enums are in place.
  - Hallucinated IDs, malformed JSON, disallowed customisations and network failure never corrupt the order.
- **STT:**
  - Stream success works.
  - A dropped stream is recovered through the batch call exactly once.
  - Replayed sessions are ignored and too-short presses are rejected.

### Browser (Chrome DevTools, 3 contexts: waiter at 412 px mobile, kitchen at desktop, cashier POS)

1. The waiter opened Table 4, held the mic, saw live partials, and the order showed "Added 2 Paneer Butter Masala and 1 Butter Naan". STT took 155 ms and parsing 28 ms.
2. "Make it four" set the naan to 4.
3. Send created KOT #4, which appeared on `/kitchen` with no refresh.
4. The kitchen pressed Start preparing, and the waiter's lines changed to "Preparing" live.
5. "Ek masala dosa add kar do aur remove one naan" followed by Send created supplementary KOT #5 and void #6, shown in red.
6. The POS showed Settle, then UPI, then bill and payment. `/tables` showed Table 4 as available, and the waiter screen showed "Bill settled. Table is free."
7. The dashboard revenue and orders included the payment.
8. With no key (Docker), the mic was disabled with "Voice: key not set". Typed "do butter naan aur add one chicken" asked "Which chicken?" with chips, and the chip added Chicken Tikka.
9. A new dish with an alias and a new customisation was understood right away. After it was marked sold out, quantity increases were rejected.

### Bugs found and fixed during testing

- "kar **do aur** remove" was rewritten as "do more", which turned an add into a remove. The idiom rewrite now skips verb particles.
- The fuzzy match let "hata" match "Hara Bhara Kabab" and "tikka" match the spice word "tikha". Partial matching now excludes command words, phrase matching is exact, and the partial threshold is stricter.
- "Less spicy" lost to "spicy". Customisation phrases are now matched longest first across all IDs.
- A partial PATCH reset menu aliases and variants because of Zod defaults. PATCH schemas no longer have defaults.
- Tailwind's Turbopack loader was missing from `next.config.ts`, and it has been restored.
- Menu-defined customisations weren't recognised, and sold-out dishes could still be increased. Both are fixed.

### Live LLM eval (`bun run eval`, 10 mixed-language commands)

| Model and format | Pass | Median latency |
|---|---|---|
| `sarvam-105b`, strict json_schema, verbose fields | 3/4 (small set) | 2.5 to 4.3 s |
| `sarvam-105b-conversations`, json_schema, optional fields | 3/10 | 270 ms |
| `sarvam-105b-conversations`, json_schema, all fields required | 5/10 | 362 ms |
| **`sarvam-105b-conversations`, json_object + schema in prompt** | **10/10 on two runs** | **about 250 ms** |

A third run hit Sarvam's rate limit (429). In the app, that falls back to the offline parser.

## Not verified

- **Live Sarvam speech-to-text.** The LLM has now been tested live (see the eval above). The realtime STT socket and the batch STT fallback still follow the docs and SDK source and have only run against the `mock` provider. Run one spoken session with the key before the demo.
- **Physical phone.** Mic, vibration and `adb reverse` still need checking on a real phone.

## Demo checklist

- Run `bun run db:reset` (or `docker compose down -v`) for clean data.
- Set `SARVAM_API_KEY` and start with `docker compose up --build`.
- Open the phone at `/waiter` (`adb reverse tcp:3000 tcp:3000`), the laptop at `/kitchen`, and a second window at `/pos`.
- Run the acceptance flow: Table 4, speak several dishes, "make it four", send, kitchen preparing and ready, add a dish, remove a dish, send, settle, check the dashboard.
