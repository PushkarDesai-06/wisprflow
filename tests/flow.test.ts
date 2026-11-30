import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "orderit-")), "test.db");
process.env.UNDERSTANDING_PROVIDER = "rule";
process.env.SARVAM_API_KEY = "";

const { seedDatabase } = await import("../src/server/seed");
const { getOrCreateOpenOrder, generateBill, recordPayment, sendToKitchen } = await import("../src/server/orders");
const { runCommand, resolveClarification } = await import("../src/server/commands");
const { getOrderDetail, getTablesOverview } = await import("../src/server/queries");

beforeAll(() => {
  seedDatabase({ reset: true });
});

function linesOf(orderId: number) {
  return getOrderDetail(orderId)!.lines.map((line) => `${line.qty} ${line.name}${line.variantName ? `/${line.variantName}` : ""}${line.customisations.length ? `[${line.customisations.join(",")}]` : ""}`);
}

describe("waiter voice flow on table 4", () => {
  const order = () => getOrCreateOpenOrder(4);

  test("add multiple dishes", async () => {
    const result = await runCommand(order().id, "Add two paneer butter masala and one naan", "text");
    expect(result.status).toBe("clarify");
    expect(result.clarify!.question).toBe("Which naan?");
    expect(result.clarify!.options.map((option) => option.label)).toEqual(["Butter Naan", "Plain Naan", "Garlic Naan"]);
    expect(linesOf(order().id)).toEqual(["2 Paneer Butter Masala"]);
    const answer = resolveClarification(order().id, 0);
    expect(answer.status).toBe("applied");
    expect(linesOf(order().id)).toEqual(["2 Paneer Butter Masala", "1 Naan/Butter"]);
  });

  test("make it four targets the last mentioned dish", async () => {
    const result = await runCommand(order().id, "Make it four.", "text");
    expect(result.status).toBe("applied");
    expect(linesOf(order().id)).toEqual(["2 Paneer Butter Masala", "4 Naan/Butter"]);
  });

  test("hinglish add", async () => {
    await runCommand(order().id, "Ek masala dosa add kar do", "text");
    expect(linesOf(order().id)).toContain("1 Masala Dosa");
  });

  test("customise dosa", async () => {
    await runCommand(order().id, "Make the dosa extra spicy", "text");
    expect(linesOf(order().id)).toContain("1 Masala Dosa[extra_spicy]");
  });

  test("send creates initial KOT", async () => {
    const result = await runCommand(order().id, "Send the order to the kitchen", "text");
    expect(result.status).toBe("sent");
    const detail = getOrderDetail(order().id)!;
    expect(detail.kots.map((kot) => kot.type)).toEqual(["initial"]);
    expect(detail.kots[0].items.length).toBe(3);
  });

  test("duplicate send is ignored", async () => {
    const again = sendToKitchen(order().id);
    expect(again.status).toBe("duplicate");
  });

  test("supplementary and void tickets", async () => {
    await runCommand(order().id, "do filter coffee", "text");
    await runCommand(order().id, "Woh paneer hata do", "text");
    await runCommand(order().id, "Remove one naan", "text");
    expect(linesOf(order().id)).toEqual(["3 Naan/Butter", "1 Masala Dosa[extra_spicy]", "2 Filter Coffee"]);
    const sent = sendToKitchen(order().id);
    expect(sent.status).toBe("sent");
    expect(sent.kots.map((kot) => kot.type)).toEqual(["supplementary", "void"]);
  });

  test("clarification remembers quantity", async () => {
    const ask = await runCommand(order().id, "Add one chicken", "text");
    expect(ask.status).toBe("clarify");
    expect(ask.clarify!.options.map((option) => option.label)).toContain("Chicken Tikka");
    const answer = await runCommand(order().id, "chicken tikka", "text");
    expect(answer.status).toBe("clarify");
    expect(answer.clarify!.question).toBe("Which chicken tikka?");
    const size = await runCommand(order().id, "half", "text");
    expect(size.status).toBe("applied");
    expect(linesOf(order().id)).toContain("1 Chicken Tikka/Half");
  });

  test("clarification chip", async () => {
    const ask = await runCommand(order().id, "teen chicken", "text");
    expect(ask.status).toBe("clarify");
    const index = ask.clarify!.options.findIndex((option) => option.label === "Butter Chicken");
    const answer = resolveClarification(order().id, index);
    expect(answer.status).toBe("applied");
    expect(linesOf(order().id)).toContain("3 Butter Chicken");
  });

  test("undo restores previous state", async () => {
    const result = await runCommand(order().id, "undo", "text");
    expect(result.status).toBe("undone");
    expect(linesOf(order().id)).not.toContain("3 Butter Chicken");
  });

  test("sold out item is rejected", async () => {
    const before = linesOf(order().id);
    const result = await runCommand(order().id, "one fish amritsari", "text");
    expect(result.status).toBe("error");
    expect(linesOf(order().id)).toEqual(before);
  });

  test("gibberish does not change the order", async () => {
    const before = linesOf(order().id);
    const result = await runCommand(order().id, "uh hmm", "text");
    expect(result.status).toBe("error");
    expect(linesOf(order().id)).toEqual(before);
  });

  test("bill and pay releases table", async () => {
    const id = order().id;
    generateBill(id);
    recordPayment(id, "upi");
    const table = getTablesOverview().find((t) => t.id === 4)!;
    expect(table.state).toBe("available");
    expect(getOrderDetail(id)!.order.status).toBe("paid");
  });
});

describe("prompt scenarios on table 5", () => {
  const order = () => getOrCreateOpenOrder(5);
  test("step 2 to 4", async () => {
    await runCommand(order().id, "Two butter naan, one paneer butter masala and three sweet lime sodas", "text");
    expect(linesOf(order().id)).toEqual(["2 Naan/Butter", "1 Paneer Butter Masala", "3 Fresh Lime Soda/Sweet"]);
    await runCommand(order().id, "Actually, naan four kar do aur ek soda hata do", "text");
    expect(linesOf(order().id)).toEqual(["4 Naan/Butter", "1 Paneer Butter Masala", "2 Fresh Lime Soda/Sweet"]);
    await runCommand(order().id, "Paneer less spicy banana aur ek naan without butter", "text");
    expect(linesOf(order().id)).toEqual(["3 Naan/Butter", "1 Paneer Butter Masala[less_spicy]", "2 Fresh Lime Soda/Sweet", "1 Naan/Plain"]);
  });
  test("correction", async () => {
    await runCommand(order().id, "one half chicken tikka", "text");
    await runCommand(order().id, "Paneer tikka bola tha, chicken tikka nahi", "text");
    const lines = linesOf(order().id);
    expect(lines.some((line) => line.includes("Paneer Tikka"))).toBe(true);
    expect(lines.some((line) => line.includes("Chicken Tikka"))).toBe(false);
  });
  test("kannada and devanagari", async () => {
    await runCommand(order().id, "Ondu masala dosa and two coffees", "text");
    await runCommand(order().id, "दो मसाला डोसा और एक कॉफी", "text");
    const lines = linesOf(order().id);
    expect(lines).toContain("3 Masala Dosa");
    expect(lines).toContain("3 Filter Coffee");
    await runCommand(order().id, "ಎರಡು ಇಡ್ಲಿ ಬೇಕು", "text");
    expect(linesOf(order().id)).toContain("2 Idli");
  });
  test("kar do aur does not become more", async () => {
    await runCommand(order().id, "Ek gulab jamun add kar do aur remove one coffee", "text");
    const lines = linesOf(order().id);
    expect(lines).toContain("1 Gulab Jamun");
    expect(lines).toContain("2 Filter Coffee");
    await runCommand(order().id, "one coffee", "text");
  });
  test("add four more vs make it", async () => {
    await runCommand(order().id, "add four more coffee", "text");
    expect(linesOf(order().id)).toContain("7 Filter Coffee");
    await runCommand(order().id, "ek aur coffee", "text");
    expect(linesOf(order().id)).toContain("8 Filter Coffee");
  });
});
