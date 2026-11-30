# What we learned about the LLM

Notes from tuning voice ordering on `sarvam-105b-conversations` (30 Nov to 1 Dec 2026). Every finding below comes from a real waiter command, the model's raw reply, or a run of `bun run eval` against the live API.

## Summary

The model is good at understanding Hinglish and bad at precise, structured bookkeeping. Every fix that held came from one of two moves: giving the model a concrete example instead of a rule, or taking a job away from the model and doing it in code.

The architecture that came out of this:

```
speech ─► Sarvam STT ─► transcript ─► LLM: intent as JSON actions
                                            │
                                            ▼
                 code: repair ─► validate ─► check against transcript ─► question queue ─► order
```

The LLM turns speech into intent. Code owns everything that has to be exact: which dish a word means, whether a size was said, which line an edit targets, totals, and every question asked back to the waiter.

## What the model is good at

**Language.** It reads Hinglish, Devanagari and even Gurmukhi without trouble. None of the failures we saw were "did not understand the sentence".

| Transcript | Model output |
|---|---|
| ये हाफ को दो फुल बना दीजिए | remove the Half line, add 2 Full |
| दो मसाला डोसा नहीं नहीं एक मसाला डोसा और एक प्लेन डोसा | 1 Masala Dosa + 1 Plain Dosa (handled the self-correction) |
| ਦੋ ਨਾਣ ਔਰ ਦੋ ਇੱਕ ਚਿਕਨ ਟਿੱਕਾ (Punjabi script) | naan and chicken tikka, correct items |

**Speed.** Median around 250 ms per command, fast enough for voice.

**Using facts we hand it.** Once the prompt carried a line such as `AMBIGUOUS: "dosa" = 27 Masala Dosa | 28 Plain Dosa`, it asked "Which dosa?" reliably. It acts on a fact far better than it works that fact out.

## What the model is bad at

### It follows examples, not rules, and copies placeholders

- A rule saying "only some of a line: remove N and add N back changed" did not fix "अब 2 spicy होना चाहिए इसमें". All 4 biryanis became spicy. Adding two examples side by side, one for "2 of these" and one for "sab", fixed it.
- The prompt showed `"variant":"id"` as a placeholder. The model returned `variant: "id"` for Masala Dosa, which failed the whole command.
- Line IDs from the examples (`line 3`) showed up in real replies for orders that had no line 3.

**Rule:** every example must be valid output on its own. Never put a quotable placeholder in an example.

### It thinks in steps and invents line IDs

For "ek half chicken biryani, thoda kam spicy" it returned `add biryani` followed by `customise line 4`. The biryani it was adding has no line ID yet, so it made one up. A prompt rule forbidding this reduced it but did not stop it.

**Fix in code:** an edit aimed at a line that does not exist, right after an add in the same reply, is folded into that add (`repairLlmActions`).

### It guesses instead of asking

| Said | Model picked |
|---|---|
| dosa | Masala Dosa |
| To Naan (STT for "do naan") | Garlic Naan |
| Fizzy do | Mixed Fresh Lime Soda |
| naan (menu said `default butter`) | filled in Butter itself |

The original prompt made this worse with "Almost every command needs no ask". Asking the model how confident it is would not help: it is confident about its guesses.

**Fix in code:** ambiguity is detected by the rule parser, not the model (`findAmbiguities`). A size is trusted only if it was actually spoken, checked against the transcript (`askForUnspokenVariants`). Otherwise the waiter gets chips.

### Attributes bleed onto neighbouring items

For "तीन फिल्टर कॉफी दो स्वीट लाइम सोडा…" one reply put `variant: "sweet"` on Filter Coffee as well as the soda.

**Fix in code:** a variant the dish does not have is dropped instead of rejecting the reply.

### Arithmetic over structure is unreliable

For "Add 5 chicken biryanis, make 2 of them less spicy and 3 of them more spicy" it returned 5 + 2 + 3 = 10 biryanis.

**Fix:** an example showing groups only, plus a code check that drops a total sitting next to groups that sum to it (`dropTotalBesideGroups`). It is careful not to touch 5 butter + 2 plain + 3 garlic naan, which are three real lines.

### New rules get applied too broadly

Rule 8 listed "inme se" as meaning an existing line. The model then read "3 chicken बिरयानी… उसमें से 2 full और 1 half" as an edit to the last line and removed the soda line. Nearly every new rule caused a regression somewhere else, and only the eval caught them.

### It cannot ask two questions at once

"ek chicken aur do dosa" has two ambiguous words. The model either asked about chicken and dropped the dosa, or merged both into one question ("Which chicken and which dosa?") with 8 mixed options, where tapping one added only one dish.

**Fix in code:** a question queue. Code finds every open choice in the sentence, works out each quantity from the transcript, and asks them one after another. Answers can be tapped or spoken.

### It is not deterministic, even at temperature 0

The same sentence produced soda ×1 in one run and ×2 in another, sent the order in one run and not the other, and used `replace` in one run and `remove` + `add` in another. One run even sent `replace line 2` and `remove line 2` together, which would delete the dish it had just swapped in.

**Rule:** design for variance. Validate and repair every reply. Never assume the prompt was followed.

## Design lessons

1. **Split the work.** The model maps speech to intent. Code does anything that needs certainty.
2. **Repair, then validate. Do not reject outright.** All-or-nothing validation threw away replies that were 90% right, and the rule-parser fallback is weaker than the model. We repair small, safe slips (stray edits, wrong variants, a remove on a replaced line) and still reject dangerous ones (made-up dishes, removing or changing lines that do not exist).
3. **A schema checks shape, not meaning.** Zod and the JSON schema catch invented IDs. Only comparing against the transcript catches "dosa became Masala Dosa".
4. **Examples beat rules.** Add an example for every behaviour that matters, with the contrast case next to it (some vs all, new dish vs existing line).
5. **Test every prompt change on real transcripts.** `eval/llm-eval.ts` went from 10/15 to 14/15 over these changes and caught two regressions that would otherwise have reached the demo. Real failing transcripts go straight into the eval.
6. **Many "model errors" start in speech-to-text.** With `language_code: auto`, short Hinglish phrases come back as English ("do naan" → "Though Naan", "aur 2 naan" → "R 2 none") and some clips come back as Punjabi. The model then fails on input that no longer says what the waiter said. Fixing the input is cheaper than prompting around it.

## Current guardrails in code

| Guardrail | Where | Catches |
|---|---|---|
| Per-request Zod rules | `llmActionRules` | invented item or line IDs, missing fields, customisations a dish does not allow |
| Repair | `repairLlmActions` | edits on not-yet-created lines, variants a dish does not have, remove on a replaced line |
| Total beside groups | `dropTotalBesideGroups` | 5 + 2 + 3 style double counting |
| Ambiguous names | `findAmbiguities`, `askAboutAmbiguousNames` | the model picking one dish for a word that matches several |
| Spoken variant check | `askForUnspokenVariants` | sizes the waiter never said |
| Question queue | `collectQuestions`, `resolveClarification` | several open choices in one sentence |
| Strict spoken answers | `answerToPending` | a new order being misread as the answer to an open question |

## Still open

- **STT language.** Fix `language_code` (`hi-IN`, or a per-restaurant setting) instead of `auto`, and try Sarvam's `prompt` hint.
- **Mishearing list.** Map known STT slips before parsing (though/to → do, R → aur, none → naan).
- **Gurmukhi transliteration.** The rule parser only reads Devanagari and Kannada, so code checks cannot see sizes spoken in Punjabi script.
- **Wrong-line edits.** "2 dosa chahiye" once became +2 Hara Bhara Kabab. The line exists, so validation passes. The planned review card (show proposed changes, Apply or speak again) is the answer for uncertain commands like this.
