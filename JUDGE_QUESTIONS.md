# Judge Questions: Gaps and Answers

Status legend: `[ ]` open, `[x]` answered.

## Positioning (decided)

The product is the **voice layer**: menu-aware, code-mixed speech that turns into validated order actions with context. The ordering system itself (tables, KOT, kitchen display, billing) is a commodity. We build a minimal version for the demo and take the rest from existing solutions. Product gaps that are purely about the ordering system get short answers, and the effort goes into voice questions.

Priority order: #16, #18, #17, #7, #14, #21, #5, #30.

## PROMPT.md changes (applied 2026-11-30)

- Remove text-to-speech from Implementation Requirements and Step 1 to 6 spoken responses. Replace with on-screen confirmation banner, highlighted changes, tappable clarification chips and vibration feedback (#31).
- Name the stack: Sarvam Saaras for speech-to-text, sarvam-105b with `json_schema` structured output for intent (#16).

---

## Part A: Answered by PROMPT.md

| Likely judge question | Answer from the prompt |
|---|---|
| What if the AI makes up a dish or a price? | It works against a fixed restaurant context (menu, prices, aliases, availability). The model only outputs structured actions, and code checks them against the menu before running them. Prices are always calculated in code. |
| How do you tell "make it four" apart from "add four more"? | It uses the order context. "Make it four" sets the quantity to 4 and "add four more" adds 4 to what's there. |
| What about kitchen noise? | Push-to-talk plus noise suppression. If recognition is unreliable, the order stays untouched and it says "Too much background noise, please repeat." |
| Accents like "panir" or "panneer"? | Menu-aware recognition plus phonetic matching against alternative names. If more than one dish matches, it asks. |
| Waiters mixing Hindi, English and Kannada? | No manual language switching. It understands mixed sentences and replies in the waiter's preferred language. |
| What if it hears wrong? | Spoken corrections ("paneer tikka bola tha, chicken tikka nahi"), plus undo by voice and by touch. |
| What if an item is sold out? | Availability is checked before adding, and alternatives are suggested but not added automatically. |
| What if the internet drops? | Orders are kept locally, with manual ordering as the fallback. |
| What happens to edits after the order is sent? | They go out as extra KOTs, without repeating items already sent. |
| Is it always listening to customers? | No. It records only when the waiter turns the mic on. |
| How fast is it? | Under 3 seconds on a normal network. |
| What about several tables at once? | Each table keeps its own order and conversation history. |

---

## Part B: Open gaps

### 1. Problem and validation

- [x] **1. The double-entry problem.** The waiter hears the order from the customer and then says it again into the phone. Why is that faster than writing on a pad or tapping a POS? What exactly does it replace: the pad, walking to the POS, or both?
  - Answer (draft): Two target segments.
    - **Segment A, no ordering system** (pad plus handwritten or verbal KOT): we provide a complete integrated solution (waiter app plus kitchen display). Voice replaces the pad, the handwritten KOT and the walk to the kitchen. The order reaches the kitchen the moment it is spoken, and there is no handwriting to misread.
    - **Segment B, already on a tablet POS:** we ship an add-on. Today the waiter taps through categories, searches items and fixes quantities by hand. One sentence like "naan four kar do aur ek soda hata do" replaces several taps, and the structured order is pushed into their existing POS.
  - **Decision:** build Segment A end to end for the demo. Pitch Segment B as planned and doable, since the backend (voice to structured actions to validated order) stays the same and only the output target changes from our kitchen display to the POS API.
  - Default unless changed: the waiter speaks after the customer finishes (as in the prompt's step 1). Time numbers move to #2.
  - Knock-on effects: affects #3 (competition differs per segment), #10 and #13 (Segment A needs a KOT/billing story), #23 (device), #27 (Segment B depends on POS integration APIs).
- [ ] **2. Real validation.** Have you spoken to any real waiters or owners? Do you have even 3 or 4 quotes, or numbers like time per order or wrong orders per day?
  - Answer:
- [ ] **3. Competition.** Why not QR self-ordering, which many restaurants already use? And why not voice inside Petpooja or Posist? Who are your competitors?
  - Finding (2026-11-30): **Petpooja's Captain App already advertises "add items for billing by AI voice recognition".** From their own pages it looks like speaking an item name to add it (no stated language support, no sign of code-mixing, context edits, corrections or multi-action sentences). Unverified inference, so someone should try it or ask their sales team before the deck claims the gap.
  - Other Petpooja facts: Captain App only in the ~₹20k/yr Growth bundle, offline up to 5 days, AI upsell recommender, **not available on Petpooja Lite or basic Android POS** (gap among smaller customers). Raised ₹137 Cr Series C (Sept 2025) for AI. Also has a voice kiosk (item-name ordering) and an owner-side "Ask Me Anything" assistant. Third parties (Edesy, Goodcall) already integrate with Petpooja, so Segment B add-on integration is plausible.
  - Draft answer: Voice input is not new; **understanding is**. Item-name voice search can't handle "naan four kar do aur ek soda hata do": code-mixed sentences in 6 languages, edits relative to the current order, corrections, clarifications and customisations attached to the right dish, several actions in one sentence. Petpooja is at once a competitor, an integration partner for Segment B and a potential acquirer.
- [ ] **4. Buyer vs user.** The owner pays but the waiter uses it. What return does the owner get: fewer wrong orders, faster table turns, fewer staff?
  - Answer:
- [ ] **5. Social fit.** Will waiters actually talk to a phone in front of customers? Will spoken replies be heard or wanted in a loud room? Would an earphone or vibration be better?
  - Answer:

### 2. Product gaps

- [x] **6. Cancelling after send.** A dish removed after its KOT has gone out may already be cooking. Do you send a void KOT? Does a manager need to approve it? Cancellations are a known way for staff to skim money.
  - Answer: Ordering-system concern, not our core. The voice layer understands "ek paneer hata do" after send and emits a cancel action. In the demo that becomes a void ticket on the kitchen display. Approval rules and cancellation reports belong to the underlying ordering system (ours in Segment A, the POS in Segment B).
- [ ] **7. Ambiguity after a split.** After step 4 the order has both butter naan and plain naan. If the waiter then says "naan ek aur", which naan gets added?
  - Answer:
- [ ] **8. Portions and variants.** Half and full plates, Jain food (no onion or garlic), allergies. Are these customisations or separate items?
  - Answer:
- [ ] **9. Menu onboarding.** A real menu can have 200+ items. How does a restaurant load it with alternative names? A photo of the menu turned into aliases by an LLM?
  - Answer:
> #10 to #13 are ordering-system questions. Short answer for all: handled by the underlying ordering system; the demo keeps a minimal version. Only answer in depth if time allows.

- [ ] **10. Kitchen side.** Real kitchens use printed KOTs and separate stations (tandoor, Chinese, bar). Do you route tickets by station? Can the kitchen mark an item as sold out so the waiter's app sees it?
  - Answer:
- [ ] **11. Table statuses.** The prompt says "order statuses" but never lists them. Is it free, ordering, sent, served, billed?
  - Answer:
- [ ] **12. Multi-waiter and table ops.** Two waiters on one table, moving a table, joining tables, takeaway orders: in scope or not?
  - Answer:
- [ ] **13. Billing.** Does the flow stop at the KOT, or does it also make the bill, with GST and payment?
  - Answer:
- [ ] **14. Preferred language.** Is it set per waiter or detected automatically? The prompt's example replies are all in English, which is at odds with "respond in the waiter's preferred language".
  - Answer:
- [ ] **15. Confirm vs send.** Is "Confirm order" required before "Send to kitchen", or can the waiter skip it?
  - Answer:

### 3. Tech and dependencies

- [x] **16. Speech-to-text choice.** Sarvam, Bhashini, Whisper, Deepgram, Google? Have you tested any of them on mixed Hinglish or Kanglish with restaurant noise? Since Wispr Flow is co-hosting, are you using their product, and if not, what's your answer when they ask why?
  - Answer: **Sarvam stack.** Speech-to-text with **Saaras v4** (`saaras:v4`, released Sep 2026: streaming over WebSocket with under 150 ms to first token, `codemix` mode, automatic language detection, and `keyterms` biasing for up to 50 terms, so we pass menu names) and intent parsing with Sarvam's chat API (sarvam-105b), which supports tool calling and `json_schema` structured output. Reasons: built for Indian languages and code-mixing, low cost, one vendor and one API key, and an Indian provider fits the "Build for Bharat" story.
  - Menu accuracy does not rely on the speech model alone: the LLM gets the menu with alternative names and snaps the transcript to real items, and code does a phonetic/fuzzy match as the last check.
  - Still open: the one-line answer to "why not Wispr Flow's tech?"
- [ ] **17. Cost per order.** Speech-to-text plus LLM plus text-to-speech, maybe 5 to 8 voice turns per table. Is that affordable on a ₹300 bill?
  - Answer (draft, prices from Sarvam's pricing page on 2026-11-30, recheck before the deck): assume 6 voice turns per table.
    - Speech-to-text: 6 × 5 s = 30 s at ₹0.49/min (Saaras v4, pay as you go) ≈ **₹0.25**
    - Text-to-speech: **₹0, dropped** (see #31). It would have been ₹0.55 to ₹1.10, the single biggest cost.
    - LLM: ~3k input + ~300 output tokens per turn, sarvam-105b at ₹10 in / ₹25 out per 1M ≈ **₹0.25** (lower with cached menu prompt)
    - **Total ≈ ₹0.50 per table, under 0.2% of a ₹300 bill.**
    - Note: Sarvam's docs show conflicting figures for some prices (see sources in chat), so verify on the live page.
- [ ] **18. Accuracy.** How will you prove it works? Do you have a test set of utterances per language with a measured pass rate?
  - Answer:
- [ ] **19. Offline voice.** Can voice work offline at all, for example on-device speech-to-text? Or does going offline always mean tapping?
  - Answer:
- [ ] **20. No-keys demo.** With no API keys (the `docker compose up` rule), what does the demo do? Does a rule-based text parser still run the whole flow?
  - Answer:
- [ ] **21. Model failures.** If the model returns broken JSON or an action that fails validation, what does the waiter see?
  - Answer:
- [ ] **22. Privacy.** You'll record audio that includes customers talking. Is it stored? How do you comply with the DPDP Act?
  - Answer:
- [ ] **23. Device.** Whose phone is it? A waiter's low-end Android on prepaid data, or a device the restaurant provides?
  - Answer:

### 4. Business and launch

- [ ] **24. Market size.** How many restaurants are in your target segment (casual dining, udupi, dhabas, a mix?), and which source will you cite?
  - Answer (draft, see MARKET_RESEARCH.md): NRAI IFSR 2024 puts Indian food services at ₹5.69 lakh crore (FY24), growing 8.1% a year to ₹7.76 lakh crore by FY28. About 5 to 6 lakh outlets are organised / tech-ready. Petpooja alone claims 1 lakh+ outlets, proving restaurants pay for software.
- [ ] **25. Pricing model.** Monthly per outlet, per waiter, or per order?
  - Answer (draft): pending decision. See feasibility notes in chat and MARKET_RESEARCH.md. Our AI cost can reach ₹1,500/month for a busy outlet, about the price of Petpooja's whole Growth plan, so pricing must be anchored on waiter time saved, not on software budgets.
- [ ] **26. First 10 restaurants.** Which city, and through which channel?
  - Answer:
- [ ] **27. Dependency risk.** If your speech-to-text provider raises prices or goes down, what is the backup?
  - Answer:
- [ ] **28. Training.** How long does it take to train a waiter, and what about waiters who can't read well?
  - Answer:
- [ ] **29. Round 3.** What is the one thing you'd add next?
  - Answer:
- [x] **31. No audio replies.** The prompt asks for text-to-speech. Why did you drop it, and how does the waiter know the app understood?
  - Answer: Reading is faster than listening. The waiter is already holding the phone and glancing at it. Spoken replies are hard to hear in a loud restaurant, awkward in front of customers, and were the biggest running cost. Instead: changed lines flash/highlight, a one-line confirmation banner ("Updated: 4 butter naan, 2 sweet lime soda"), clarifications appear as big tappable chips that can also be answered by voice, and a short vibration signals success vs "needs your attention". Also strengthens #5 (social fit).
- [x] **32. LLM role.** What exactly does the LLM do, and what does it not do?
  - Answer: **Model: sarvam-105b** via Sarvam chat completions with `json_schema` structured output (try sarvam-30b if latency is too high for the 3 s target).
    - **The LLM only understands.** Input: transcript + menu (ids, names, aliases, customisations) + current order + last few turns. Output: a list of actions (`add`, `remove`, `replace`, `set_quantity`, `change_quantity`, `customise`, `undo`, `confirm`, `send`, `clarify`).
    - It handles what rules can't: code-mixed phrasing ("naan four kar do", "ondu masala dosa"), set vs increment ("make it four" vs "add four more"), references ("it", "woh paneer"), corrections ("paneer tikka bola tha, chicken tikka nahi"), fuzzy names ("panir"), and deciding when to ask ("add one chicken" gives a clarify action with options).
    - **Code does everything else:** validates actions against menu, availability and current order, applies them, calculates prices, writes confirmation text from templates, and builds KOTs and supplementary KOTs.
    - **Hallucination is blocked by design:** the schema allows `item_id` only from an enum of real menu ids, so the model cannot output a dish or price that doesn't exist.
- [ ] **33. Single audio model.** Why transcribe and then call an LLM, instead of one multimodal model that takes audio directly?
  - Research (2026-11-30). Per table: 6 turns, 30 s audio, ~18k context tokens in, ~1.8k out. USD at an assumed ₹88. Prices from public pages with some conflicts, verify before the deck.

    | Option | Audio in? | Indic fit | Est. cost per table |
    |---|---|---|---|
    | **Current: Saaras v4 + sarvam-105b** | via transcript | Best (22 Indic langs, code-mix mode, menu keyterms) | **≈ ₹0.47** |
    | Gemini 3.1 Flash-Lite | yes ($0.50/M audio, 25 tok/s) | Good, multilingual | ≈ ₹0.67 |
    | Gemini 3 / 3.5 Flash | yes ($1.00 to $1.80/M audio) | Good | ≈ ₹3+ (output price not verified) |
    | OpenAI gpt-audio-mini | yes ($0.60/M in, $2.40/M out) | OK, weaker on Kannada/Tamil/Telugu | ≈ ₹1.3 |
    | OpenAI gpt-realtime-2.1-mini | yes ($10/M audio in) | OK | ≈ ₹1.6, built for live calls, overkill |
    | Qwen3.5-Omni-Plus | yes ($7.29/M audio in) | Unclear | ≈ ₹1.7+ |
    | Mistral Voxtral Small | yes ($0.004/min) | Hindi only, no Kannada/Tamil/Telugu/Marathi | Ruled out |
    | **Sarvam Audio** | yes, "speech-to-command" with tool definitions | Built for Indic | **Not on public API yet** ("available soon"), no price |

  - Takeaway: cost is not the decider, every option is under ₹2 per table.
  - Draft answer: We keep two steps on purpose. (1) The prompt needs **live transcription** on screen, and Saaras v4 streams words in under 150 ms while the waiter speaks; an audio-in model returns only after the clip ends. (2) A transcript lets us **test understanding separately** (#18) and show the waiter exactly what was heard when something goes wrong. (3) Saaras is purpose-built for Indic code-mixing and takes the menu as keyterms. (4) The understanding step sits behind an interface, so moving to Sarvam Audio's speech-to-command (or Gemini Flash-Lite as a backup, #27) is a config change. That is our Round 3 path.
- [ ] **30. Moat.** If the ordering system comes from existing solutions, what stops Petpooja or Posist from adding voice themselves?
  - Note: Petpooja already has basic item-name voice input (see #3), so the moat cannot be "voice". It has to be contextual, code-mixed understanding plus the accuracy data from #18. Still needs a full answer.
