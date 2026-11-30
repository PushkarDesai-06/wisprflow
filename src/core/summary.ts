export type SummaryLine = {
  lineId: number;
  name: string;
  variantName: string | null;
  qty: number;
  customisations: string[];
  note: string;
};

export function lineLabel(line: Pick<SummaryLine, "name" | "variantName">) {
  if (!line.variantName) return line.name;
  if (line.name.toLowerCase().includes(line.variantName.toLowerCase())) return line.name;
  if (/^(half|full)$/i.test(line.variantName)) return `${line.name} (${line.variantName})`;
  return `${line.variantName} ${line.name}`;
}

function joinList(parts: string[]) {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function summarizeChange(before: SummaryLine[], after: SummaryLine[], customisationNames: (id: string) => string) {
  const beforeById = new Map(before.map((line) => [line.lineId, line]));
  const afterById = new Map(after.map((line) => [line.lineId, line]));
  const added: string[] = [];
  const updated: string[] = [];
  const removed: string[] = [];
  const changedLineIds: number[] = [];

  for (const line of after) {
    const previous = beforeById.get(line.lineId);
    const label = lineLabel(line);
    if (!previous) {
      const extras = [...line.customisations.map(customisationNames), line.note].filter(Boolean).join(", ").toLowerCase();
      added.push(`${line.qty} ${label}${extras ? ` (${extras})` : ""}`);
      changedLineIds.push(line.lineId);
      continue;
    }
    const details: string[] = [];
    if (previous.qty !== line.qty) details.push(`${line.qty} ${label}`);
    const newCustoms = line.customisations.filter((id) => !previous.customisations.includes(id));
    const droppedCustoms = previous.customisations.filter((id) => !line.customisations.includes(id));
    if (lineLabel(previous) !== label && previous.qty === line.qty) details.push(`${previous.name} changed to ${label}`);
    if (newCustoms.length) details.push(`${label} ${newCustoms.map(customisationNames).join(", ").toLowerCase()}`);
    if (droppedCustoms.length)
      details.push(`${label} without ${droppedCustoms.map(customisationNames).join(", ").toLowerCase()}`);
    if (previous.note !== line.note && line.note) details.push(`${label} note "${line.note}"`);
    if (details.length) {
      updated.push(...details);
      changedLineIds.push(line.lineId);
    }
  }
  for (const line of before) {
    if (!afterById.has(line.lineId)) removed.push(lineLabel(line));
  }

  const sentences: string[] = [];
  if (added.length) sentences.push(`Added ${joinList(added)}`);
  if (updated.length) sentences.push(`Updated ${joinList(updated)}`);
  if (removed.length) sentences.push(`Removed ${joinList(removed)}`);
  return { text: sentences.join(". "), changedLineIds, changed: sentences.length > 0 };
}
