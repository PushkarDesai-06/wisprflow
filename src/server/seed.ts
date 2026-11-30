import { sql } from "drizzle-orm";
import { computeBill } from "@/core/money";
import { getDb, schema } from "./db";
import type { Customisation, Variant } from "./schema";

const C = {
  extra_spicy: { id: "extra_spicy", name: "Extra Spicy", price: 0 },
  less_spicy: { id: "less_spicy", name: "Less Spicy", price: 0 },
  no_onion: { id: "no_onion", name: "No Onion", price: 0 },
  no_garlic: { id: "no_garlic", name: "No Garlic", price: 0 },
  jain: { id: "jain", name: "Jain", price: 0 },
  extra_butter: { id: "extra_butter", name: "Extra Butter", price: 2000 },
  extra_cheese: { id: "extra_cheese", name: "Extra Cheese", price: 3000 },
  less_oil: { id: "less_oil", name: "Less Oil", price: 0 },
  extra_gravy: { id: "extra_gravy", name: "Extra Gravy", price: 4000 },
  ghee_roast: { id: "ghee_roast", name: "Ghee Roast", price: 2000 },
  less_sugar: { id: "less_sugar", name: "Less Sugar", price: 0 },
  no_sugar: { id: "no_sugar", name: "No Sugar", price: 0 },
  no_ice: { id: "no_ice", name: "No Ice", price: 0 },
  extra_ice: { id: "extra_ice", name: "Extra Ice", price: 0 },
  strong: { id: "strong", name: "Strong", price: 0 },
  extra_chutney: { id: "extra_chutney", name: "Extra Chutney", price: 0 },
  well_done: { id: "well_done", name: "Well Done", price: 0 },
} satisfies Record<string, Customisation>;

const curry = [C.extra_spicy, C.less_spicy, C.no_onion, C.no_garlic, C.jain, C.less_oil, C.extra_gravy, C.extra_butter];
const nonVegCurry = [C.extra_spicy, C.less_spicy, C.less_oil, C.extra_gravy, C.extra_butter];
const starter = [C.extra_spicy, C.less_spicy, C.no_onion, C.well_done];
const dosa = [C.extra_spicy, C.less_spicy, C.ghee_roast, C.extra_chutney, C.no_onion, C.extra_cheese];
const drink = [C.less_sugar, C.no_sugar, C.no_ice, C.extra_ice];
const hotDrink = [C.less_sugar, C.no_sugar, C.strong];
const rice = [C.extra_spicy, C.less_spicy, C.less_oil];

const rs = (rupees: number) => rupees * 100;
const v = (id: string, name: string, price: number): Variant => ({ id, name, price: rs(price) });

type SeedItem = {
  name: string;
  code: string;
  price: number;
  veg: boolean;
  aliases: string[];
  variants?: Variant[];
  customisations?: Customisation[];
  available?: boolean;
  description?: string;
};

export const SEED_MENU: { category: string; items: SeedItem[] }[] = [
  {
    category: "Starters",
    items: [
      { name: "Paneer Tikka", code: "PT", price: 280, veg: true, aliases: ["panir tikka", "panneer tikka", "पनीर टिक्का"], variants: [v("full", "Full", 280), v("half", "Half", 180)], customisations: [...starter, C.jain] },
      { name: "Hara Bhara Kabab", code: "HBK", price: 220, veg: true, aliases: ["hara bhara kebab", "veg kabab", "हरा भरा कबाब"], customisations: starter },
      { name: "Veg Manchurian", code: "VM", price: 210, veg: true, aliases: ["manchurian", "gobi manchurian", "मंचूरियन"], customisations: starter },
      { name: "Chicken Tikka", code: "CT", price: 320, veg: false, aliases: ["chiken tikka", "murgh tikka", "चिकन टिक्का"], variants: [v("full", "Full", 320), v("half", "Half", 200)], customisations: starter },
      { name: "Chicken 65", code: "C65", price: 290, veg: false, aliases: ["chicken sixty five", "chicken sixty-five", "चिकन 65"], customisations: starter },
      { name: "Tandoori Chicken", code: "TC", price: 420, veg: false, aliases: ["tandoori murgh", "तंदूरी चिकन"], variants: [v("full", "Full", 420), v("half", "Half", 260)], customisations: starter },
      { name: "Fish Amritsari", code: "FA", price: 360, veg: false, aliases: ["amritsari fish", "fish fry", "मछली"], customisations: starter, available: false },
    ],
  },
  {
    category: "Main Course Veg",
    items: [
      { name: "Paneer Butter Masala", code: "PBM", price: 320, veg: true, aliases: ["pbm", "paneer makhani", "butter paneer", "panir butter masala", "पनीर बटर मसाला"], customisations: curry },
      { name: "Kadai Paneer", code: "KP", price: 310, veg: true, aliases: ["kadhai paneer", "karahi paneer", "कढ़ाई पनीर"], customisations: curry },
      { name: "Palak Paneer", code: "PP", price: 290, veg: true, aliases: ["saag paneer", "पालक पनीर"], customisations: curry },
      { name: "Dal Makhani", code: "DM", price: 260, veg: true, aliases: ["daal makhani", "dal makhni", "दाल मखनी"], customisations: curry },
      { name: "Dal Tadka", code: "DT", price: 220, veg: true, aliases: ["dal fry", "yellow dal", "daal tadka", "दाल तड़का"], customisations: curry },
      { name: "Chole Masala", code: "CM", price: 230, veg: true, aliases: ["chana masala", "chhole", "छोले"], customisations: curry },
      { name: "Mix Veg", code: "MV", price: 240, veg: true, aliases: ["mixed vegetable", "mix veggie", "मिक्स वेज"], customisations: curry },
    ],
  },
  {
    category: "Main Course Non-Veg",
    items: [
      { name: "Butter Chicken", code: "BC", price: 360, veg: false, aliases: ["murgh makhani", "butter chiken", "बटर चिकन"], customisations: nonVegCurry },
      { name: "Chicken Tikka Masala", code: "CTM", price: 370, veg: false, aliases: ["tikka masala", "चिकन टिक्का मसाला"], customisations: nonVegCurry },
      { name: "Mutton Rogan Josh", code: "MRJ", price: 450, veg: false, aliases: ["rogan josh", "mutton curry", "मटन रोगन जोश"], customisations: nonVegCurry },
      { name: "Egg Curry", code: "EC", price: 220, veg: false, aliases: ["anda curry", "अंडा करी"], customisations: nonVegCurry },
    ],
  },
  {
    category: "Breads",
    items: [
      { name: "Naan", code: "NA", price: 60, veg: true, aliases: ["nan", "naan roti", "नान"], variants: [v("butter", "Butter", 60), v("plain", "Plain", 50), v("garlic", "Garlic", 75)], customisations: [C.extra_butter] },
      { name: "Tandoori Roti", code: "TR", price: 30, veg: true, aliases: ["roti", "tandoori roti", "chapati", "रोटी"], variants: [v("plain", "Plain", 30), v("butter", "Butter", 40)] },
      { name: "Lachha Paratha", code: "LP", price: 70, veg: true, aliases: ["laccha paratha", "paratha", "पराठा"], customisations: [C.extra_butter] },
      { name: "Amritsari Kulcha", code: "AK", price: 90, veg: true, aliases: ["kulcha", "कुलचा"], customisations: [C.extra_butter] },
    ],
  },
  {
    category: "Rice & Biryani",
    items: [
      { name: "Jeera Rice", code: "JR", price: 180, veg: true, aliases: ["zeera rice", "jira rice", "जीरा राइस"], customisations: rice },
      { name: "Veg Biryani", code: "VB", price: 260, veg: true, aliases: ["veg biriyani", "vegetable biryani", "वेज बिरयानी"], customisations: rice },
      { name: "Chicken Biryani", code: "CB", price: 340, veg: false, aliases: ["chicken biriyani", "chiken biryani", "चिकन बिरयानी"], variants: [v("full", "Full", 340), v("half", "Half", 220)], customisations: rice },
      { name: "Mutton Biryani", code: "MB", price: 420, veg: false, aliases: ["mutton biriyani", "मटन बिरयानी"], customisations: rice },
    ],
  },
  {
    category: "South Indian",
    items: [
      { name: "Masala Dosa", code: "MD", price: 140, veg: true, aliases: ["masale dose", "masala dose", "masala dosai", "मसाला डोसा", "ಮಸಾಲೆ ದೋಸೆ"], customisations: dosa },
      { name: "Plain Dosa", code: "PD", price: 110, veg: true, aliases: ["sada dosa", "plain dose", "सादा डोसा"], customisations: dosa },
      { name: "Idli", code: "ID", price: 80, veg: true, aliases: ["idly", "idli sambar", "इडली", "ಇಡ್ಲಿ"], customisations: [C.extra_chutney] },
      { name: "Medu Vada", code: "MVD", price: 90, veg: true, aliases: ["vada", "uddina vade", "vade", "वड़ा"], customisations: [C.extra_chutney] },
      { name: "Onion Uttapam", code: "OU", price: 130, veg: true, aliases: ["uttapam", "uthappam", "उत्तपम"], customisations: dosa },
    ],
  },
  {
    category: "Beverages",
    items: [
      { name: "Filter Coffee", code: "FC", price: 60, veg: true, aliases: ["coffee", "kaapi", "kapi", "कॉफी", "ಕಾಫಿ"], customisations: hotDrink },
      { name: "Masala Chai", code: "MC", price: 40, veg: true, aliases: ["chai", "tea", "चाय"], customisations: hotDrink },
      { name: "Fresh Lime Soda", code: "FLS", price: 90, veg: true, aliases: ["sweet lime soda", "lime soda", "nimbu soda", "soda", "lemon soda"], variants: [v("sweet", "Sweet", 90), v("salted", "Salted", 90), v("mixed", "Mixed", 90)], customisations: drink },
      { name: "Lassi", code: "LS", price: 90, veg: true, aliases: ["lassi", "लस्सी"], variants: [v("sweet", "Sweet", 90), v("salted", "Salted", 80), v("mango", "Mango", 110)], customisations: [C.less_sugar, C.no_ice] },
      { name: "Mineral Water", code: "MW", price: 30, veg: true, aliases: ["water", "water bottle", "bisleri"] },
    ],
  },
  {
    category: "Desserts",
    items: [
      { name: "Gulab Jamun", code: "GJ", price: 90, veg: true, aliases: ["gulab jamoon", "jamun", "गुलाब जामुन"] },
      { name: "Rasmalai", code: "RM", price: 120, veg: true, aliases: ["ras malai", "रसमलाई"] },
      { name: "Gajar Halwa", code: "GH", price: 130, veg: true, aliases: ["gajar ka halwa", "carrot halwa", "गाजर हलवा"], available: false },
    ],
  },
];

const TABLES = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ name: String(n), section: "AC Hall", seats: n % 3 === 0 ? 6 : 4 })),
  ...[7, 8, 9, 10].map((n) => ({ name: String(n), section: "Non AC", seats: 4 })),
  ...[11, 12].map((n) => ({ name: String(n), section: "Garden", seats: 8 })),
];

function prng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export function seedDatabase({ reset = false } = {}) {
  const db = getDb();
  if (reset) {
    db.transaction((tx) => {
      for (const table of [
        schema.payments,
        schema.kotItems,
        schema.kots,
        schema.orderEvents,
        schema.orderLines,
        schema.orders,
        schema.menuItems,
        schema.categories,
        schema.diningTables,
        schema.settings,
      ])
        tx.delete(table).run();
      tx.run(sql`delete from sqlite_sequence`);
    });
  }
  const existing = db.select({ count: sql<number>`count(*)` }).from(schema.menuItems).get();
  if ((existing?.count ?? 0) > 0) return false;

  db.transaction((tx) => {
    tx.insert(schema.settings)
      .values({
        id: 1,
        restaurantName: "Spice Route Kitchen",
        address: "12, 100 Feet Road, Indiranagar, Bengaluru 560038",
        gstin: "29ABCDE1234F1Z5",
        taxes: [
          { name: "CGST", rate: 2.5 },
          { name: "SGST", rate: 2.5 },
        ],
        serviceChargeRate: 0,
        paymentMethods: ["cash", "upi", "card"],
      })
      .run();

    SEED_MENU.forEach((group, categoryIndex) => {
      const category = tx.insert(schema.categories).values({ name: group.category, sortOrder: categoryIndex }).returning().get();
      group.items.forEach((item, itemIndex) => {
        tx.insert(schema.menuItems)
          .values({
            categoryId: category.id,
            name: item.name,
            shortCode: item.code,
            price: rs(item.price),
            isVeg: item.veg,
            available: item.available ?? true,
            aliases: item.aliases,
            variants: item.variants ?? [],
            customisations: item.customisations ?? [],
            description: item.description ?? "",
            sortOrder: itemIndex,
          })
          .run();
      });
    });

    TABLES.forEach((table, index) => {
      tx.insert(schema.diningTables).values({ ...table, sortOrder: index }).run();
    });
  });

  seedHistory();
  return true;
}

function seedHistory() {
  const db = getDb();
  const random = prng(42);
  const items = db.select().from(schema.menuItems).all().filter((item) => item.available);
  const tables = db.select().from(schema.diningTables).all();
  const methods = ["cash", "upi", "upi", "card", "upi", "cash"];
  const popularity = items.map((item) => (["Paneer Butter Masala", "Naan", "Butter Chicken", "Masala Dosa", "Chicken Biryani", "Filter Coffee", "Dal Makhani"].includes(item.name) ? 4 : 1));
  const totalWeight = popularity.reduce((a, b) => a + b, 0);
  const pickItem = () => {
    let roll = random() * totalWeight;
    for (let i = 0; i < items.length; i++) {
      roll -= popularity[i];
      if (roll <= 0) return items[i];
    }
    return items[0];
  };

  let orderNo = 1000;
  const kotCounter = new Map<string, number>();
  const now = Date.now();
  db.transaction((tx) => {
    for (let daysAgo = 13; daysAgo >= 0; daysAgo--) {
      const day = new Date(now);
      day.setDate(day.getDate() - daysAgo);
      day.setHours(0, 0, 0, 0);
      const weekend = day.getDay() === 0 || day.getDay() === 6;
      const count = Math.floor((weekend ? 16 : 10) + random() * 8);
      for (let i = 0; i < count; i++) {
        const lunch = random() < 0.4;
        const hour = lunch ? 12 + Math.floor(random() * 3) : 19 + Math.floor(random() * 4);
        const createdAt = day.getTime() + hour * 3600000 + Math.floor(random() * 3600000);
        if (createdAt > now - 2 * 3600000) continue;
        const table = tables[Math.floor(random() * tables.length)];
        const lineCount = 2 + Math.floor(random() * 4);
        const chosen = new Map<number, { item: (typeof items)[number]; qty: number }>();
        for (let l = 0; l < lineCount; l++) {
          const item = pickItem();
          const entry = chosen.get(item.id) ?? { item, qty: 0 };
          entry.qty += 1 + Math.floor(random() * (item.categoryId === 4 ? 4 : 2));
          chosen.set(item.id, entry);
        }
        const lines = [...chosen.values()].map(({ item, qty }) => ({
          item,
          qty,
          variant: item.variants[0] ?? null,
          unitPrice: item.variants[0]?.price ?? item.price,
        }));
        const cancelled = random() < 0.04;
        const discountValue = random() < 0.15 ? 10 : 0;
        const bill = computeBill({
          lines,
          discountType: "percent",
          discountValue,
          taxes: [
            { name: "CGST", rate: 2.5 },
            { name: "SGST", rate: 2.5 },
          ],
          serviceChargeRate: 0,
        });
        const closedAt = createdAt + (35 + Math.floor(random() * 50)) * 60000;
        const method = methods[Math.floor(random() * methods.length)];
        const order = tx
          .insert(schema.orders)
          .values({
            orderNo: ++orderNo,
            tableId: table.id,
            status: cancelled ? "cancelled" : "paid",
            discountType: "percent",
            discountValue,
            subtotal: bill.subtotal,
            discountAmount: bill.discountAmount,
            taxAmount: bill.taxAmount,
            roundOff: bill.roundOff,
            total: bill.total,
            paymentStatus: cancelled ? "unpaid" : "paid",
            paymentMethod: cancelled ? null : method,
            version: 1,
            createdAt,
            updatedAt: closedAt,
            billedAt: cancelled ? null : closedAt - 5 * 60000,
            closedAt,
            context: { lastLineIds: [], pending: null, turns: [] },
          })
          .returning()
          .get();
        const insertedLines = lines.map((line) =>
          tx
            .insert(schema.orderLines)
            .values({
              orderId: order.id,
              itemId: line.item.id,
              name: line.item.name,
              variantId: line.variant?.id ?? null,
              variantName: line.variant?.name ?? null,
              unitPrice: line.unitPrice,
              qty: line.qty,
              createdAt,
            })
            .returning()
            .get(),
        );
        const dayKey = day.toDateString();
        const kotNo = (kotCounter.get(dayKey) ?? 0) + 1;
        kotCounter.set(dayKey, kotNo);
        const kot = tx
          .insert(schema.kots)
          .values({
            kotNo,
            orderId: order.id,
            tableId: table.id,
            tableName: table.name,
            type: "initial",
            status: "served",
            submissionKey: `${order.id}:v1`,
            createdAt: createdAt + 120000,
            updatedAt: createdAt + 1500000,
          })
          .returning()
          .get();
        for (const line of insertedLines) {
          tx.insert(schema.kotItems)
            .values({ kotId: kot.id, lineId: line.id, itemId: line.itemId, name: line.name, variantName: line.variantName, qty: line.qty, status: "ready" })
            .run();
        }
        if (!cancelled) {
          tx.insert(schema.payments).values({ orderId: order.id, method, amount: bill.total, createdAt: closedAt }).run();
        }
      }
    }
  });
}

if (import.meta.main) {
  const reset = process.argv.includes("--reset");
  const seeded = seedDatabase({ reset });
  console.log(seeded ? "Seeded database" : "Database already has data. Use --reset to reseed.");
}
