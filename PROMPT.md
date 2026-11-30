Build a voice-first mobile application that helps waiters in Indian restaurants take and modify customer orders faster. Customers frequently change their minds, modify quantities and request customisations. Manually updating orders introduces unnecessary delays for both waiters and customers. The application should allow waiters to speak entire orders or individual modifications naturally.

Product Focus:

The product is the voice layer: menu-aware, code-mixed speech turned into validated order actions using context. The ordering system around it (tables, Kitchen Order Tickets, kitchen display) is a commodity and should be kept minimal but working. For restaurants with no ordering system, the app ships with this minimal ordering system built in. For restaurants that already use a tablet POS, the same voice layer runs as an add-on and sends the structured order to the POS instead of our kitchen display. Keep the order output behind a single interface so the target (our kitchen display or an external POS) can be swapped without touching the voice layer. Only the built-in kitchen display is implemented in this build.

Target Users:

The primary users are restaurant waiters with varying levels of technical proficiency. They may speak Hindi, English, Kannada, Marathi, Tamil or Telugu, with different regional accents and pronunciations. They frequently switch between languages within conversations. Voice is the primary input because restaurant ordering is already conversational. The application should improve this existing behaviour rather than introduce a new one. Feedback is visual, not spoken: reading a screen is faster than listening, spoken replies are hard to hear in a busy restaurant, and they are awkward in front of customers.

Application Interface:

Create a minimal mobile interface with two main screens. The table selection screen displays 12 tables and their order statuses. The ordering screen displays the table number, a large push-to-talk microphone button, live transcription that streams while the waiter speaks, current order, quantities, prices, preparation instructions, total amount, undo button and a Send to Kitchen button. Design for one-handed operation with minimal manual interaction.

Every voice command produces visual feedback instead of audio:
- A one-line confirmation banner, for example "Updated: 4 butter naan, 2 sweet lime soda".
- Changed order lines are highlighted briefly.
- Clarification questions appear as large tappable option chips that can also be answered by voice.
- A short vibration signals success, and a different vibration pattern signals that the app needs the waiter's attention.

Voice Flow:

Step 1: The waiter selects Table 5. The banner shows "Table 5. Ready to take your order." The waiter activates the microphone after discussing the order with customers.

Step 2: The waiter says, "Two butter naan, one paneer butter masala and three sweet lime sodas." The application matches items against the menu, displays quantities and prices, and shows "Added 2 butter naan, 1 paneer butter masala and 3 sweet lime sodas."

Step 3: A customer changes their mind. The waiter says, "Actually, naan four kar do aur ek soda hata do." The application shows "Updated. 4 butter naan and 2 sweet lime sodas." It modifies existing quantities instead of creating duplicate entries and highlights the changes.

Step 4: The waiter says, "Paneer less spicy banana aur ek naan without butter." The application shows "Paneer marked less spicy. 3 butter naan and 1 plain naan." Preparation instructions are associated with the correct dishes, and prices are recalculated.

Step 5: The waiter says, "Add one chicken." The application shows the question "Which chicken?" with chips for Butter Chicken, Chicken Tikka and Chicken Biryani. The waiter says "Chicken tikka" or taps the chip. The application shows "1 chicken tikka added," remembering the previously specified quantity.

Step 6: The waiter says, "Confirm order." The application displays the complete order for review. The waiter says, "Send to kitchen." The application generates a Kitchen Order Ticket, displays it on a simulated kitchen dashboard and confirms submission. Subsequent modifications generate supplementary tickets without duplicating previously submitted items. Removing an item that was already sent generates a void ticket, shown in red on the kitchen dashboard.

Context Management:

The AI must maintain three distinct types of context.

Restaurant context includes menu items, prices, availability, alternative names and permissible customisations. The AI must never invent dishes or prices.

Order context includes the selected table, existing dishes, quantities, preparation instructions, previous modifications and submission status.

Conversation context includes recent instructions, corrections, unresolved questions and references to previously discussed dishes.

The AI must interpret instructions using all three contexts. For example, when two naan are already ordered, "Make it four" sets the quantity to four, whereas "Add four more" increases it to six. Each table must maintain independent order and conversation histories.

Handling Difficult Situations:

Background noise: Implement noise suppression and push-to-talk recording to minimise unwanted conversations. If recognition is unreliable, preserve the existing order and show "Too much background noise. Please repeat your last instruction."

Regional accents: Use menu-aware recognition and phonetic matching to accommodate pronunciation variations such as "paneer," "panir" and "panneer." Pass menu item names to speech recognition as key terms, let the LLM map the transcript to real menu items, and finish with a phonetic or fuzzy match in code. Ask for clarification when multiple matches are possible.

Mixed languages: Interpret multilingual instructions without manual language switching. Examples include "Do masala dosa aur one filter coffee" and "Ondu masala dosa and two coffees." Show confirmations in the waiter's preferred language.

Misheard input: Support natural corrections such as "Paneer tikka bola tha, chicken tikka nahi." Replace the incorrect item and confirm the correction. Support undo through voice and touch.

Unavailable items: Check availability before adding dishes and suggest alternatives without automatically adding them.

Connectivity failures: Preserve orders locally and provide manual ordering as a fallback.

AI Architecture:

Use a two-step pipeline. Keep the transcript as its own step so it can be shown live, shown again when something goes wrong, and tested separately from understanding.

1. Speech-to-text: Sarvam Saaras v4 (`saaras:v4`) over the streaming WebSocket endpoint so words appear while the waiter speaks. Use the code-mixed output mode and automatic language detection. Pass menu item names (up to 50) as `keyterms`.

2. Understanding: Sarvam chat completions with `sarvam-105b` (switch to `sarvam-30b` if latency exceeds the target). Send the transcript, the menu (ids, names, alternative names, permissible customisations, availability), the current order and the last few conversation turns. Request output through `response_format` with a `json_schema`. The schema restricts `item_id` to an enum of real menu ids, so the model structurally cannot produce a dish that does not exist. Keep the menu at the start of the prompt so it can be cached.

The LLM only understands. It returns a list of actions: add, remove, replace, set quantity, change quantity, customise, undo, confirm, send and clarify (with options). Code does everything else: validates each action against the menu, availability and current order, applies it, calculates prices and totals, builds confirmation text from templates, and generates Kitchen Order Tickets, supplementary tickets and void tickets. The LLM never calculates money.

Keep both steps behind interfaces so the provider can be swapped (for example an audio-input model such as Sarvam Audio or Gemini Flash-Lite later) through configuration.

Implementation Requirements:

Integrate streaming multilingual speech-to-text, AI-based intent recognition with structured output, persistent storage and a simulated kitchen dashboard. Do not use text-to-speech. Prepopulate 30 Indian menu items with prices, alternative names, availability and customisation options.

Convert instructions into structured actions: add, remove, replace, update quantity, customise, undo and confirm. Validate actions against the menu and current order before execution. Calculate prices programmatically.

Ask targeted clarification questions when uncertain. Display all confirmations visually and provide text input for testing. Record only when explicitly activated.

Target response times under three seconds in normal network conditions. Demonstrate a complete multilingual ordering experience, contextual modifications, error recovery and kitchen submission with minimal manual interaction.

Delivery Constraints:

The app must start with `docker compose up` on a mapped port with no API keys and no `.env` file. Without a Sarvam key it shows "key not set" for voice, while text input for testing and manual ordering keep working. Provide a `.env.example` listing the Sarvam key.
