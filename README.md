# OrderIt

OrderIt is a restaurant POS built for Indian restaurants, modelled on the Petpooja billing workflow, with one big difference: **waiters take orders by voice**. A waiter holds the mic and says *"do paneer butter masala aur ek naan"*, *"make it four"* or *"woh paneer hata do"*. The order updates in front of them, the kitchen gets a ticket, and the cashier bills it.

It works in English, Hindi and Kannada (and mixes of the three), in Latin, Devanagari or Kannada script. The whole restaurant workflow still works with no API key and no internet.

## Quick start

```bash
docker compose up --build
```

Open http://localhost:3000. No `.env` file and no API key are needed. Without a key the mic shows **"Voice: key not set"**, and typed commands go through the offline parser.

To turn on voice, set a [Sarvam AI](https://www.sarvam.ai/) key:

```bash
SARVAM_API_KEY=sk_... docker compose up --build
```

> The browser only allows microphone access on `https://` or `localhost`. To use a phone as the waiter device, connect it over USB and run `adb reverse tcp:3000 tcp:3000`, then open `http://localhost:3000/waiter` on the phone.

### Local development

```bash
bun install
bun run dev          # custom server: Next.js + WebSockets on :3000
bun test             # engine, parser, AI-safety and STT failover tests
bun run db:reset     # wipe and reseed the SQLite database
```

The database is created and migrated automatically at `./data/orderit.db` and seeded on first start.

## What's in it

| Route | For | What it does |
|---|---|---|
| `/waiter` | Waiter (phone) | Table grid, then the ordering screen: hold or tap to talk, live transcript, highlighted changes, clarification chips, manual edits, undo, send KOT, kitchen status per dish |
| `/pos` | Cashier | Petpooja-style billing: categories, item grid with veg marks, search by name or short code, variants and customisations, cooking notes, discount, CGST/SGST, KOT, KOT & Print, Save & Print Bill, Settle (Cash/UPI/Card) |
| `/tables` | Floor | Tables by section with Petpooja's legend (Blank, Running, Running KOT, Printed), amount, item count and time elapsed |
| `/kitchen` | Kitchen | Kitchen display: new, supplementary and **void** tickets in real time, per-item and per-ticket preparing/ready, age colours, sound on new tickets |
| `/orders` | Manager | Active and completed orders, status filters, full detail with KOT history, payments and the voice command log |
| `/menu` | Manager | Dishes, categories, prices, variants, customisations, availability and **voice aliases** |
| `/` and `/reports` | Owner | Today's revenue, orders, AOV, active tables, pending KOTs, 7-day chart, popular dishes; date-range sales, item-wise and payment reports with CSV export |
| `/settings` | Owner | Restaurant details, taxes, service charge, payment methods, tables, provider status |
| `/print/bill/:id`, `/print/kot/:ids` | Printer | 80 mm receipts and KOT slips |

Every screen is synced live over a WebSocket (`/ws/events`). The seed has 39 dishes in 8 categories, 12 tables in 3 sections, and two weeks of order history.

## Voice ordering architecture

```
 Waiter phone                         OrderIt server (one Bun process)                  Sarvam
 ────────────                         ────────────────────────────────                  ──────
 AudioWorklet 16 kHz PCM16 ──WS──▶ /ws/stt proxy ── spare pre-authenticated socket ──▶ saaras:v4 realtime
 live partial text ◀───────────── partials / final ◀──────────────────────────────────  (keyterms = 30 dishes)
                                    │ stream fails? buffered audio ─▶ REST speech-to-text (once, deduped)
                                    ▼
                                  Understanding  (sarvam-105b-conversations + per-command schema │ RuleUnderstanding)
                                    ▼
                                  Validator ─▶ atomic apply in SQLite ─▶ banner from templates
                                    ▼
                                  KOT engine: diff vs last sent snapshot ─▶ initial / supplementary / void
                                    ▼
                                  OrderSink (sqlite) ─▶ kitchen display, POS, waiter (WebSocket events)
```

### Speech to text (`src/server/stt.ts`, `src/server/stt-session.ts`)

- The browser opens the mic when a table is tapped, so capture starts on `pointerdown` with no warm-up delay. The worklet only sends audio while the mic button is active. It keeps recording for 400 ms after release so the last word isn't clipped.
- Audio is queued on the client until the socket is open, so nothing is lost while connecting.
- The server proxies to Sarvam's realtime endpoint `wss://api.sarvam.ai/speech-to-text-realtime/ws` with `model=saaras:v4`, `mode=codemix`, `language_code=auto`, `endpointing=manual` (`speech_start`, `speech_end`, `flush`). **The API key never reaches the browser.**
- Up to 30 keyterms per session: dishes already in this order first, then the best sellers. They're sent with `config.update` on the spare socket.
- One pre-authenticated **spare socket** is always open. It sends a keepalive ping every 20 s (Sarvam closes idle sockets after 60 s) and is recycled every 4 minutes. A press takes the spare and a new one opens in the background.
- Each utterance's audio is buffered on the server. If the stream errors, closes, or sends no final within 4 s, the buffer goes to `POST /speech-to-text` as a WAV. A session can only be finalised once, and replayed session IDs are ignored, so the stream and the fallback never both apply a command.

### Understanding (`src/server/understanding.ts`, `src/core/rule-parser.ts`)

- **Sarvam provider:** `sarvam-105b-conversations` chat completions. A JSON schema is **built for every command**:
  - `item` is an enum of the menu items available right now.
  - `line` is an enum of the lines in this order.
  - Customisation and variant IDs are enums too.

  The schema goes into the prompt with `response_format: json_object`, along with the menu and aliases, the current order, the last changed line (for "it" and "woh"), recent commands and any open question. Replies use a compact action format (`{"op":"set_qty","line":3,"qty":4}`).
- **Why this setup:** in a live eval of 10 mixed-language commands, `sarvam-105b-conversations` with `json_object` scored 10/10 on two runs with a median of about 250 ms. `sarvam-105b` took 2.5 to 4 s per command. Strict `json_schema` decoding on this model dropped optional fields and scored 3/10 to 5/10. `sarvam-30b` is deprecated by Sarvam. `SARVAM_LLM_FORMAT=schema` switches back to strict `json_schema`. Run `bun run eval` to repeat the eval with your key.
- Model output is parsed with Zod (tolerating prose around the JSON, with one retry on a broken reply) and converted action by action. Any unknown ID rejects the whole response, and the command falls back to the offline parser with an "AI fallback" tag. A sold-out dish gets a clear "not available" message instead. **Model output never touches the order directly.**
- **RuleUnderstanding** is a deterministic offline parser:
  - Number words in English, Hindi and Kannada, including Devanagari and Kannada script, with transliteration to Latin.
  - Phonetic folding and fuzzy matching against names and aliases (`panneer` matches `paneer`).
  - Verbs such as "kar do", "hata do", "nikal do", "beku", "beda", "make it", "N more", "ek aur" and "kam karo".
  - Contextual pronouns, corrections ("paneer tikka bola tha, chicken tikka nahi"), customisations, variant changes ("ek naan without butter" becomes plain), undo, send and review.
- **Ambiguity:** if a command could mean several dishes ("add one chicken") or several lines, both providers return a question with tappable chips. Each chip carries its complete action, so the quantity said earlier is kept. The answer can also be spoken.

### Order engine (`src/server/orders.ts`)

- Every action is checked before anything is written: the dish exists and is available, the variant and customisations are allowed, the line belongs to this order, and quantities are 1 to 99. All actions in a command are applied in one SQLite transaction, or none are.
- Identical lines merge instead of duplicating. Prices and taxes are always calculated in code.
- Each change stores a before-snapshot, so undo (voice or button) restores the exact previous state.
- **KOTs:** the current order is diffed against the snapshot from the last send:
  - New lines and quantity increases make an *initial* KOT, or a *supplementary* KOT after the first.
  - Removals and decreases make a *void* ticket.
  - Unchanged items are never resent.
  - Each send is keyed by order version, so pressing Send twice can't make duplicate tickets.

### Providers (environment variables)

| Variable | Values | Default |
|---|---|---|
| `SARVAM_API_KEY` | Sarvam subscription key | empty (voice off, offline parser) |
| `STT_PROVIDER` | `sarvam`, `mock` (scripted transcripts for testing), `none` | `sarvam` |
| `UNDERSTANDING_PROVIDER` | `sarvam`, `rule` | `sarvam` (rule when no key) |
| `SARVAM_LLM_MODEL` | `sarvam-105b-conversations` or `sarvam-105b` | `sarvam-105b-conversations` |
| `SARVAM_LLM_FORMAT` | `object` (json_object + schema in prompt) or `schema` (strict json_schema) | `object` |
| `ORDER_SINK` | `sqlite` | `sqlite` |
| `SARVAM_STT_LANGUAGE`, `SARVAM_STT_MODE` | Saaras options | `auto`, `codemix` |

See `.env.example` for the full list.

## Tests

`bun test` runs 31 tests:

- **`tests/flow.test.ts`**: the full waiter flow on a real database. It covers adding, "make it four", Hinglish, customisation, sending, duplicate send, supplementary and void tickets, clarification by voice and by chip, undo, sold-out items, noise, billing and table release. It also runs the prompt's examples in Kannada and Devanagari, plus corrections.
- **`tests/understanding.test.ts`**: AI safety. It checks the schema enums, hallucinated item IDs, sold-out picks, replies wrapped in prose, malformed JSON, disallowed customisations (rejected atomically), network failure falling back, and model clarification.
- **`bun run eval`** (needs `SARVAM_API_KEY`): 10 live mixed-language commands against Sarvam, printing pass rate and latency.
- **`tests/stt.test.ts`**: the STT proxy. It covers streamed partials and final, recovery through the buffered batch call when the stream drops (exactly once), replayed sessions, and too-short presses.

The acceptance flow was also run in a browser across three contexts: a waiter phone using the `mock` STT provider with real mic capture, the kitchen display, and the cashier POS. See `PLAN.md`.

## Tech

Next.js 16 (App Router) and React 19, Bun runtime and package manager, a custom server for WebSockets (`server.ts`), Drizzle ORM on `bun:sqlite` with migrations in `drizzle/`, Tailwind CSS 4, Zod 4 and SWR. Everything ships as a single Docker container with a volume for the database.

## Project layout

```
server.ts                 Next.js handler + /ws/stt proxy + /ws/events live sync
src/core/                 pure TS: actions schema, rule parser, transliteration, pricing, summaries
src/server/               db, schema, seed, order engine, KOT diff, queries, STT, understanding, sink
src/app/(admin)/          dashboard, pos, tables, orders, kitchen, menu, reports, settings
src/app/waiter/           mobile waiter app
src/voice/                mic + AudioWorklet glue, STT socket client
public/pcm-capture.worklet.js
drizzle/                  SQL migrations
tests/                    bun tests
```

## Out of scope

Inventory, suppliers, staff, authentication, CRM and loyalty, multiple outlets, delivery platforms, payment gateways, accounting and printer hardware integrations are not part of this build.
