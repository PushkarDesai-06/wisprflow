export type Preset = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";

const DAY = 86400000;

export function midnight(date = new Date()) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

export function toInputDate(ms: number) {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function fromInputDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
}

export function presetRange(preset: Exclude<Preset, "custom">) {
  const today = midnight();
  switch (preset) {
    case "today":
      return { from: today, to: today + DAY };
    case "yesterday":
      return { from: today - DAY, to: today };
    case "7d":
      return { from: today - 6 * DAY, to: today + DAY };
    case "30d":
      return { from: today - 29 * DAY, to: today + DAY };
    case "month": {
      const now = new Date();
      return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: today + DAY };
    }
  }
}

export function customRange(fromDate: string, toDate: string) {
  const from = fromInputDate(fromDate);
  const to = fromInputDate(toDate) + DAY;
  return to > from ? { from, to } : { from: to - DAY, to: from + DAY };
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escape = (cell: string | number) => {
    const text = String(cell);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = rows.map((row) => row.map(escape).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const rupees = (paise: number) => (paise / 100).toFixed(2);
