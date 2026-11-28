Build a voice-first mobile application that helps waiters in Indian restaurants take and modify customer orders faster. Customers frequently change their minds, modify quantities and request customisations. Manually updating orders introduces unnecessary delays for both waiters and customers. The application should allow waiters to speak entire orders or individual modifications naturally.

Target Users:

The primary users are restaurant waiters with varying levels of technical proficiency. They may speak Hindi, English, Kannada, Marathi, Tamil or Telugu, with different regional accents and pronunciations. They frequently switch between languages within conversations. Voice is the primary interface because restaurant ordering is already conversational. The application should improve this existing behaviour rather than introduce a new one.

Application Interface:

Create a minimal mobile interface with two main screens. The table selection screen displays 12 tables and their order statuses. The ordering screen displays the table number, a large push-to-talk microphone button, live transcription, current order, quantities, prices, preparation instructions, total amount, undo button and a Send to Kitchen button. Design for one-handed operation with minimal manual interaction.

Voice Flow:

Step 1: The waiter selects Table 5. The application responds, "Table five. Ready to take your order." The waiter activates the microphone after discussing the order with customers.

Step 2: The waiter says, "Two butter naan, one paneer butter masala and three sweet lime sodas." The application matches items against the menu, displays quantities and prices, and responds, "Added two butter naan, one paneer butter masala and three sweet lime sodas."

Step 3: A customer changes their mind. The waiter says, "Actually, naan four kar do aur ek soda hata do." The application responds, "Updated. Four butter naan and two sweet lime sodas." It modifies existing quantities instead of creating duplicate entries and highlights the changes.

Step 4: The waiter says, "Paneer less spicy banana aur ek naan without butter." The application responds, "Paneer marked less spicy. Three butter naan and one plain naan." Preparation instructions are associated with the correct dishes, and prices are recalculated.

Step 5: The waiter says, "Add one chicken." The application asks, "Butter chicken, chicken tikka or chicken biryani?" The waiter replies, "Chicken tikka." The application responds, "One chicken tikka added," remembering the previously specified quantity.

Step 6: The waiter says, "Confirm order." The application displays the complete order and responds, "Please review your order." The waiter says, "Send to kitchen." The application generates a Kitchen Order Ticket, displays it on a simulated kitchen dashboard and confirms submission. Subsequent modifications generate supplementary tickets without duplicating previously submitted items.

Context Management:

The AI must maintain three distinct types of context.

Restaurant context includes menu items, prices, availability, alternative names and permissible customisations. The AI must never invent dishes or prices.

Order context includes the selected table, existing dishes, quantities, preparation instructions, previous modifications and submission status.

Conversation context includes recent instructions, corrections, unresolved questions and references to previously discussed dishes.

The AI must interpret instructions using all three contexts. For example, when two naan are already ordered, "Make it four" sets the quantity to four, whereas "Add four more" increases it to six. Each table must maintain independent order and conversation histories.

Handling Difficult Situations:

Background noise: Implement noise suppression and push-to-talk recording to minimise unwanted conversations. If recognition is unreliable, preserve the existing order and respond, "Too much background noise. Please repeat your last instruction."

Regional accents: Use menu-aware recognition and phonetic matching to accommodate pronunciation variations such as "paneer," "panir" and "panneer." Ask for clarification when multiple matches are possible.

Mixed languages: Interpret multilingual instructions without manual language switching. Examples include "Do masala dosa aur one filter coffee" and "Ondu masala dosa and two coffees." Respond in the waiter's preferred language.

Misheard input: Support natural corrections such as "Paneer tikka bola tha, chicken tikka nahi." Replace the incorrect item and confirm the correction. Support undo through voice and touch.

Unavailable items: Check availability before adding dishes and suggest alternatives without automatically adding them.

Connectivity failures: Preserve orders locally and provide manual ordering as a fallback.

Implementation Requirements:

Integrate multilingual speech-to-text, text-to-speech, AI-based intent recognition, persistent storage and a simulated kitchen dashboard. Prepopulate 30 Indian menu items with prices, alternative names, availability and customisation options.

Convert instructions into structured actions: add, remove, replace, update quantity, customise, undo and confirm. Validate actions against the menu and current order before execution. Calculate prices programmatically.

Ask targeted clarification questions when uncertain. Keep audio responses brief, display confirmations visually and provide text input for testing. Record only when explicitly activated.

Target response times under three seconds in normal network conditions. Demonstrate a complete multilingual ordering experience, contextual modifications, error recovery and kitchen submission with minimal manual interaction.
