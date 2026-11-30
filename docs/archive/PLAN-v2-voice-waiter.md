# Build Plan v2: Voice Waiter (Round 2)

Deadline: **30 Nov 2026, 11:59 pm IST**. Submit is final. Target: everything ready by 10:30 pm, last hour is buffer.

Follows the updated PROMPT.md. What changed from v1:

| v1 | v2 (now) |
|---|---|
| Spoken replies (TTS) | **No TTS.** Banner, highlighted lines, tappable chips, vibration |
| Claude Haiku for intent, browser speech fallback | **Sarvam only:** Saaras v4 streaming STT + `sarvam-105b` with `json_schema` |
| Browser speech when no key | **No key = "key not set" for voice.** Text input and manual ordering still work |
| Kitchen display wired straight in | **`OrderSink` interface**, built-in kitchen display is the only implementation |
| Equal effort across ordering and voice | **Voice layer gets the depth.** Ordering system is minimal but working |
| Vite + React frontend, separate Hono server | **One Next.js 16 app** with a small custom server for the WebSocket |

## 1. Platform: web only, mobile-first

Same call as before, and the new constraints make it stronger. Judges open `localhost:3000` from `docker compose up`, so it has to be a web app. The waiter screens are phone-sized (installable as a PWA if time allows) and `/kitchen` is a second route on the same server.

**Local demo only, no hosting.** Demo on an **Android phone with Chrome** (`navigator.vibrate` does not work on iOS Safari). Phones only allow the mic on HTTPS or `localhost`, so `http://<laptop LAN IP>:3000` will **not** get the mic. Connect the phone by USB instead:

```
adb reverse tcp:3000 tcp:3000
```

The phone then opens `http://localhost:3000`, which counts as a secure origin, so the mic, the WebSocket and vibration all work against the app running in Docker on the laptop. The laptop shows `/kitchen` next to it. Backup if USB fails: Chrome DevTools device emulation on the laptop (mic works on localhost, vibration doesn't).

## 2. Tech stack

| Layer | Choice |
|---|---|
| Framework | **Next.js 16 (App Router) + React 19 + TypeScript**, one app for frontend and backend |
| Tooling | bun for install and scripts, Biome for lint and format, Tailwind v4, `lucide-react` icons |
| Custom server | `server.ts` (run with `tsx`) wraps Next and attaches a `ws` WebSocketServer for `/ws/stt` on the same port 3000 (see note below) |
| API | Route handlers in `src/app/api/*` with `runtime = "nodejs"` and `dynamic = "force-dynamic"` |
| Validation | **Zod v4**: action schemas, request bodies, and `z.toJSONSchema()` to build the per-request `json_schema` sent to Sarvam |
| Client state | Zustand with `persist` to IndexedDB (`idb-keyval`), one order and one conversation history per table. Ordering screens are client components |
| Audio capture | `getUserMedia` with `noiseSuppression`, `echoCancellation`, `autoGainControl` on, plus an **AudioWorklet** in `public/` that outputs 16 kHz mono PCM16 |
| STT | **Sarvam Saaras v4** (`saaras:v4`) streaming WebSocket, code-mixed output, auto language detection, menu names as `keyterms` (max 50) |
| Understanding | **Sarvam chat completions, `sarvam-105b`** (fall back to `sarvam-30b` if over budget), `response_format: json_schema` |
| Fuzzy match | Fuse.js plus a small phonetic normaliser (`panir`, `panneer` → `paneer`) as the last check after the LLM |
| Storage | SQLite through **Drizzle + `better-sqlite3`** on a Docker volume for tickets and table status. IndexedDB on the client for offline orders |
| Kitchen realtime | Server-Sent Events from a route handler (`ReadableStream`) |
| Packaging | Multi-stage Dockerfile on `node:22-bookworm-slim` (not Alpine, so `better-sqlite3` installs cleanly), one compose service, `3000:3000`, command `tsx server.ts` |

**The Sarvam key never reaches the browser.** The browser streams PCM to our server over a WebSocket, and the server relays it to Sarvam and streams partial transcripts back.

**Next.js gotchas to handle on day one**
- **WebSockets:** route handlers can't upgrade to WebSocket, so `server.ts` creates the HTTP server, hands normal requests to `app.getRequestHandler()`, handles `upgrade` for `/ws/stt` itself, and passes every other upgrade to `app.getUpgradeHandler()` so dev hot reload keeps working.
- **Shared in-memory state:** `server.ts` and the route handlers are bundled separately, so a plain module-level singleton gives two copies. Put the SSE broadcaster, the spare Sarvam socket pool and the DB handle on `globalThis` (for example `globalThis.__kitchenBus ??= new KitchenBus()`).
- **Native module:** add `serverExternalPackages: ["better-sqlite3"]` to `next.config.ts`.
- **Custom server means no `output: "standalone"`.** Copy `node_modules`, `.next`, `public` and `server.ts` into the runtime image. Image size doesn't matter here.
- **Client-only code:** mic, AudioWorklet, `navigator.vibrate` and IndexedDB live in `"use client"` components and only run inside effects or event handlers, never during render.

## 3. Architecture

```
 Phone (Next client)                   Server (Next + server.ts)             Sarvam
 ─────────────                         ─────────────                         ──────
 hold mic ──PCM16 frames──▶ /ws/stt ──▶ SpeechToText (SaarasStreaming) ──▶ saaras:v4 WS
 live text ◀──partials──────────────── ◀──────────────────────────────────── partials/final
 release  ──final transcript─▶ POST /api/understand
                                       Understanding (SarvamChat | RuleParser)
                                         prompt = [menu (cached)] + order + last 5 turns + transcript
                                         schema = item_id ∈ menu ids, line_id ∈ current lines
                                       ◀── actions[]
 validator → reducer → pricing → template banner + highlight + vibrate
 Send ──▶ POST /api/tickets ──▶ OrderSink (KitchenDisplaySink) ──▶ SQLite + SSE ──▶ /kitchen
                                            (PosSink: interface only, not implemented)
```

Three interfaces, chosen through env config, each with one real implementation:

```ts
interface SpeechToText   { openSession(opts: { keyterms: string[] }): SttSession }
interface Understanding  { parse(input: UnderstandInput): Promise<ActionResult> }
interface OrderSink      { submit(ticket: Ticket): Promise<SubmitResult> }
```

- `Understanding` has two implementations: `SarvamChatUnderstanding` (main) and `RuleUnderstanding` (small offline parser, used when there's no key or no network so text input keeps working).
- `OrderSink` has `KitchenDisplaySink`. `PosSink` exists only as a typed stub so the Segment B add-on story is visible in the code.

### Action schema (built per request)

```json
{
  "actions": [{
    "type": "add | remove | replace | set_quantity | change_quantity | customise | undo | confirm | send | clarify",
    "item_id":   "enum of real menu ids",
    "line_id":   "enum of current order line ids",
    "quantity": 0, "delta": 0,
    "customisations": ["enum of that menu's allowed customisations"],
    "clarify": { "question": "string", "options": ["menu ids"], "pending_quantity": 0 }
  }],
  "detected_language": "string"
}
```

The `line_id` enum is what resolves "make it four", "it" and "woh paneer" against the current order. When two lines could match (butter naan and plain naan after step 4), the model must return `clarify`. That answers judge question #7.

**The model never touches money.** Code validates every action (exists, available, customisation allowed, quantity in range), applies it to the order, recomputes prices and writes the banner from a template.

## 4. Voice layer details (where the depth goes)

| Concern | How |
|---|---|
| Live transcription | Show partial transcripts as they stream. Keep the final transcript on screen next to the banner so the waiter can see what was heard |
| Menu-aware recognition | Send the 30 menu names as `keyterms`. The LLM gets aliases. Fuse.js + phonetic normaliser checks last |
| Code-mixing | Saaras code-mixed mode. The prompt has few-shot examples in Hinglish, Kanglish and Tanglish (≤ 6, cached with the menu) |
| Set vs increment | Separate `set_quantity` and `change_quantity` actions, with few-shot examples for "make it four" and "add four more" |
| Corrections | `replace` action. "Paneer tikka bola tha, chicken tikka nahi" maps to replacing the chicken tikka line with paneer tikka |
| Clarification | `clarify` stores a pending question in that table's conversation context. The next utterance or a chip tap resolves it and keeps `pending_quantity` |
| Noise / bad input | If the final transcript is empty or very short, every action fails validation, or the JSON is broken: **order untouched**, banner says "Too much background noise. Please repeat your last instruction.", attention vibration |
| Unavailable items | Validator rejects it and the banner suggests alternatives as chips. Nothing is added automatically |
| Preferred language | Setting per waiter (en, Hinglish, kn at least). Banner templates per language. Default follows `detected_language` |
| Undo | Snapshot stack per table. Voice `undo` action plus an Undo button |
| Latency (< 3 s) | Menu prefix kept byte-identical for caching, `max_tokens` small, a debug overlay shows STT ms and LLM ms. If `sarvam-105b` is above about 2 s, switch the env var to `sarvam-30b` |
| Accuracy proof (#18) | `eval/utterances.json`: about 40 text utterances across hi/en/kn/ta mix, each with an expected order state. `npm run eval` prints the pass rate. Put the number in the README and deck |

### 4.1 Mic start with zero missed words

**Why there is a delay today.** A cold press does all of this in sequence before the first sample is captured, and every word spoken in that window is lost:

| Step on press | Typical cost on Android Chrome |
|---|---|
| `onClick` fires on finger **up**, not down | 100 to 300 ms |
| `getUserMedia` opens the mic | 150 to 600 ms (1 to 2 s on Bluetooth headsets) |
| `new AudioContext` + `audioWorklet.addModule` | 50 to 200 ms |
| Browser to server WebSocket | 50 to 300 ms |
| Server to Sarvam WebSocket (TLS + auth) | 200 to 800 ms |

**The fix has four rules.**

1. **Capture starts at `pointerdown`, from a mic that is already open.**
   - Tapping a table on the grid is a user gesture, so use it to create and resume the `AudioContext`, call `getUserMedia` and load the worklet. By the time the ordering screen renders, the mic is live.
   - The worklet **drops every frame** until it is told to capture, so nothing is recorded before the press (prompt rule: "record only when explicitly activated").
   - Close the mic when leaving the ordering screen, when the page goes to the background, and after 2 minutes idle. Warm it again on the next tap.
   - Use `onPointerDown`, never `onClick`. Add `touch-action: none` and `user-select: none` to the button, and block `contextmenu` so a long press doesn't open the text-selection menu.
   - Result: from press to first captured frame takes one audio frame (about 20 ms).

2. **Never wait for the network before capturing.** Every frame from the press onwards goes into a local queue for this utterance. The socket drains the queue whenever it is open. If the connection takes 600 ms, the backlog gets sent faster than real time once it opens, and Sarvam catches up. The live text lags a little at the start, but **no audio is dropped**.

3. **Keep connections hot so the backlog stays small.**
   - Open the browser to server WebSocket when the ordering screen mounts, with a 15 s ping.
   - The server keeps **one pre-authenticated spare Sarvam socket**. A press takes the spare and the server opens a new one in the background. It refreshes the spare before Sarvam's idle timeout (check the timeout and whether idle sockets are billed in the section 8 spike).
   - If the spare is missing, the server opens a socket on demand and rule 2 covers the wait.

4. **Feedback inside one frame, and a tail on release.**
   - On `pointerdown` in the same frame: the button turns red, a level ring is driven by a local `AnalyserNode`, and a 10 ms vibration ticks. The waiter sees the app hearing them before any transcript arrives. Never show "Connecting...".
   - On `pointerup`, keep capturing for **400 ms**, because people release while still finishing the last word. Then send end-of-utterance.
   - A tap shorter than 250 ms latches the mic on (tap again to stop) for one-handed use. Holding is push-to-talk.
   - Keep the utterance's PCM in memory until the final transcript arrives. If the Sarvam stream dies mid-utterance, send that buffer to Sarvam's non-streaming endpoint so the words are still recovered. Then discard it, because no audio is ever stored.

**Optional pre-roll (off by default).** A 300 ms ring buffer in the worklet would also catch a first syllable spoken a fraction before the press. It stays in RAM and is overwritten constantly, but it does hold audio from before the press. Leave it off unless testing shows first syllables still get clipped, and mention it in the deck if it's turned on.

**Measure it.** The latency overlay logs `press → first frame`, `press → socket ready`, `press → first partial` and `release → final`. Targets: press to frame under 30 ms, press to visual feedback under 16 ms, release to final transcript under 500 ms. Test with a "count to five as you press" script and check that "one" is always in the transcript.

**Sketch**

```ts
// src/voice/mic.ts ("use client" callers only)
let ctx: AudioContext | undefined
let stream: MediaStream | undefined
let capture: AudioWorkletNode | undefined

export async function warmMic() {
  ctx ??= new AudioContext({ sampleRate: 16000 })
  await ctx.resume()
  if (stream?.getAudioTracks()[0]?.readyState === "live") return
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true },
  })
  if (!capture) {
    await ctx.audioWorklet.addModule("/pcm-capture.worklet.js")
    capture = new AudioWorkletNode(ctx, "pcm-capture")
  }
  ctx.createMediaStreamSource(stream).connect(capture)
}

export function releaseMic() {
  stream?.getTracks().forEach((track) => track.stop())
  stream = undefined
}

export function startCapture(onFrame: (pcm: Int16Array) => void) {
  capture!.port.onmessage = (event) => onFrame(event.data)
  capture!.port.postMessage({ capturing: true })
}

export function stopCapture(tailMs = 400) {
  return new Promise<void>((resolve) =>
    setTimeout(() => {
      capture!.port.postMessage({ capturing: false })
      resolve()
    }, tailMs),
  )
}
```

```ts
// src/voice/utterance.ts
export class Utterance {
  private frames: Int16Array[] = []
  private sentCount = 0

  constructor(private socket: SttSocket) {
    socket.onOpen(() => this.drain())
  }

  push(frame: Int16Array) {
    this.frames.push(frame)
    this.drain()
  }

  private drain() {
    while (this.socket.isOpen && this.sentCount < this.frames.length) {
      this.socket.send(this.frames[this.sentCount++])
    }
  }

  fullAudio() {
    return this.frames
  }
}
```

```tsx
<button
  className="touch-none select-none"
  onPointerDown={beginUtterance}
  onPointerUp={endUtterance}
  onPointerCancel={endUtterance}
  onContextMenu={(event) => event.preventDefault()}
/>
```

The worklet (`pcm-capture.worklet.js`) converts each 128-sample render block from float to Int16 and posts 20 ms frames (320 samples) only while `capturing` is true. If the browser ignores `sampleRate: 16000`, downsample inside the worklet.

## 5. Minimal ordering system (keep it small)

- Table grid with 12 tables and a status for each: Free, Ordering, Sent, Modified after send.
- Ordering screen: table number, big hold-to-talk mic, live transcript, order lines (qty, price, notes), total, Undo, Send to Kitchen, text box.
- **Manual ordering sheet:** search the menu, tap +/−. This is the connectivity fallback and works with no key.
- "Confirm order" opens a review sheet, and "Send to kitchen" submits. Sending without confirming is allowed (judge question #15).
- KOT = diff between the current order and the last sent snapshot. New or increased items make a supplementary KOT. Removed or decreased items make a **void ticket, shown in red** on `/kitchen`.
- Offline: orders live in IndexedDB. If sending fails the ticket goes into an outbox with a "Saved locally, will send" banner and retries.

## 6. No-key behaviour (`docker compose up` rule)

- Compose reads keys as `SARVAM_API_KEY: ${SARVAM_API_KEY:-}`. **No `env_file: .env`**, because compose fails when that file is missing.
- `/api/health` returns which providers are configured. With no key the mic button is disabled and shows **"Voice: key not set"**, and text input runs through `RuleUnderstanding` with an "Offline parser" tag.
- `RuleUnderstanding` stays small (around 150 lines). It covers number words in hi/en/kn, aliases through Fuse.js, and "kar do", "hata do", "make it", "N more", "undo", "send". It has to handle steps 2, 3 and 6 by text. Everything else just needs the key.
- `.env.example`:
  ```
  SARVAM_API_KEY=
  SARVAM_LLM_MODEL=sarvam-105b
  STT_PROVIDER=sarvam
  UNDERSTANDING_PROVIDER=sarvam
  ORDER_SINK=kitchen_display
  PORT=3000
  ```

## 7. Priorities

**P0: the demo fails without these**
1. Docker skeleton boots on a clean clone with no `.env`, and the key-status badge works.
2. `src/core`: menu.json (30 items, aliases, availability, customisations, a few sold out), types, validator, reducer, pricing, undo, KOT/void diff, banner templates.
3. UI: table grid, ordering screen, banner, highlight, chips, vibration, manual ordering sheet.
4. STT: AudioWorklet → `/ws/stt` proxy → Saaras v4 streaming with `keyterms`, partial transcripts on screen.
5. Understanding: `sarvam-105b` with a per-request `json_schema`, few-shot prompt, validator in front of the reducer.
6. `/kitchen` dashboard over SSE: KOT, supplementary and void (red).
7. All six voice flow steps work end to end with a key.

**P1: makes it look smart and survives judge questions**
8. `RuleUnderstanding` for no-key text input.
9. Clarification with pending quantity and voice-or-chip answers.
10. Noise and failure handling, and the offline outbox.
11. Eval set and `npm run eval` pass rate.
12. Latency overlay. Hinglish and Kannada templates.

**P2: only if time is left**
13. Tamil, Telugu and Marathi templates. PWA manifest and service worker. `PosSink` stub with a README note.

**Cut order if behind:** P2 → eval set (keep a small manual table of results) → `RuleUnderstanding` beyond steps 2 and 3 → offline outbox. Never cut P0 items 4 to 7, those are the product.

## 8. First-hour spike (do before building the UI on top)

The Sarvam streaming API is new (Sep 2026), so check these against the live docs first and note the answers in the README:
- WebSocket URL, auth header, expected audio format (sample rate, encoding, frame size), and how to flush or end a segment on release.
- Idle timeout of a Sarvam socket that hasn't received audio yet, whether idle time is billed, and whether audio can be sent faster than real time (needed for the spare socket and backlog in section 4.1).
- The exact parameter names for code-mixed mode, language auto-detect and `keyterms`.
- Whether `sarvam-105b` accepts `enum` inside `json_schema` and whether there is prompt caching. If enums are rejected, keep the enum in the prompt and let the validator enforce it.
- Real round-trip latency of `sarvam-105b` vs `sarvam-30b` for one ~3k-token request.

## 9. Repo layout

```
server.ts                    custom server: Next handler + /ws/stt WebSocket proxy
src/app/page.tsx             table grid (12 tables)
src/app/table/[id]/page.tsx  ordering screen
src/app/kitchen/page.tsx     kitchen dashboard
src/app/api/health/route.ts
src/app/api/understand/route.ts
src/app/api/tickets/route.ts
src/app/api/kitchen/stream/route.ts   SSE
src/core/                    menu.json, zod schemas, validator, reducer, pricing, kot-diff, templates, rule-parser (pure TS, shared by client and server)
src/server/                  sarvam-stt.ts, sarvam-chat.ts, order-sink.ts, db.ts (Drizzle), kitchen-bus.ts (all on globalThis)
src/voice/                   mic.ts, utterance.ts, stt-socket.ts (client)
public/pcm-capture.worklet.js
eval/                        utterances.json, run.ts (bun run eval)
docker-compose.yml  Dockerfile  .env.example  README.md  biome.json
```

## 10. Schedule (it is 12:30 now)

| Time (IST) | Person A: understanding + core | Person B: UI | Person C: audio, infra, deck |
|---|---|---|---|
| 12:30 to 13:30 | menu.json, types, reducer, pricing, undo | Next.js scaffold, table grid, ordering screen layout | `server.ts` with `/ws/stt`, Compose + Dockerfile + health, **Sarvam spike (section 8)** |
| 13:30 to 16:00 | Sarvam chat adapter, schema, prompt + few-shots, validator | Banner, highlight, chips, vibration, manual ordering sheet | AudioWorklet, `/ws/stt` proxy, live partial transcripts |
| 16:00 to 17:30 | KOT/void diff, clarify flow with pending quantity | `/kitchen` dashboard over SSE | Wire mic → understand → reducer end to end, latency overlay |
| 17:30 to 18:30 | **All three: run steps 1 to 6 by voice, fix what breaks** | | |
| 18:30 to 20:00 | Rule parser for no-key mode, eval set | Language templates, offline outbox, polish for one hand | Set up `adb reverse` demo rig on the phone, write README |
| 20:00 to 21:00 | Clean-clone test with no `.env` | Record video (Android phone + laptop on `/kitchen`) | Write deck from JUDGE_QUESTIONS.md and MARKET_RESEARCH.md |
| 21:00 to 22:30 | Upload video, export deck PDF, final checks, submit | | |

## 11. Submission checklist

- [ ] Fresh clone, no `.env`, `docker compose up`: port 3000 shows the table grid, and the badge says "Voice: key not set".
- [ ] With no key: manual ordering works, and text input handles steps 2, 3 and 6.
- [ ] With a key, phone over `adb reverse` on `localhost:3000`: all six steps by voice on the Android phone, under 3 s each.
- [ ] Video ≤ 3 min, public or unlisted on YouTube: steps 1 to 6, one correction ("bola tha"), a sold-out item, a supplementary KOT and a red void ticket, and a network drop showing "Saved locally". With `adb reverse` the phone reaches the app over USB, so airplane mode **won't** cut it off. Unplug the USB cable (or run `docker compose stop`) to simulate the drop, then reconnect and show the outbox sending.
- [ ] Deck PDF with the text written out: problem, Segment A build and Segment B add-on, market size, dependencies (Sarvam STT + LLM, cost per table ≈ ₹0.50, outage plan through the swappable interfaces), launch plan, eval pass rate.
- [ ] Repo public, `.env` in `.gitignore`, no keys committed, 300+ lines of our own code.
- [ ] No live link in the submission (it's optional). The local `.env` with our real key stays out of git.
