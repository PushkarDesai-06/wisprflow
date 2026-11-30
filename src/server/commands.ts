import type { Clarification, OrderAction } from "@/core/actions";
import { answerToPending, type ParserInput } from "@/core/rule-parser";
import { lineLabel } from "@/core/summary";
import { listMenuItems } from "./menu";
import { applyActions, OrderError, setConversation, undoLast } from "./orders";
import { getOrderSink } from "./sink";
import { getOrderDetail } from "./queries";
import { answeredPending, askForUnspokenVariants, getUnderstanding, ruleUnderstanding } from "./understanding";

export type CommandStatus = "applied" | "clarify" | "sent" | "undone" | "review" | "nothing" | "error";

export type CommandResult = {
  status: CommandStatus;
  banner: string;
  tone: "success" | "attention" | "error" | "info";
  changedLineIds: number[];
  clarify: { question: string; options: { label: string; index: number }[] } | null;
  provider: string;
  fallbackReason?: string;
  transcript: string;
  language: string;
  latencyMs: number;
};

const inflight = new Map<number, Promise<CommandResult>>();

export function buildParserInput(orderId: number, text: string): ParserInput & { recentTurns: { transcript: string; summary: string }[] } {
  const detail = getOrderDetail(orderId);
  if (!detail) throw new OrderError("Order not found", 404);
  const menu = listMenuItems();
  return {
    text,
    menu: menu.map((item) => ({
      id: item.id,
      name: item.name,
      aliases: item.aliases,
      available: item.available,
      variants: item.variants.map((variant) => ({ id: variant.id, name: variant.name })),
      customisations: item.customisations.map((c) => ({ id: c.id, name: c.name })),
    })),
    lines: detail.lines.map((line) => ({
      lineId: line.id,
      itemId: line.itemId,
      name: line.name,
      variantId: line.variantId,
      variantName: line.variantName,
      qty: line.qty,
      customisations: line.customisations,
    })),
    lastLineIds: detail.order.context.lastLineIds,
    pending: detail.order.context.pending
      ? { question: detail.order.context.pending.question, options: detail.order.context.pending.options as never }
      : null,
    recentTurns: detail.order.context.turns,
  };
}

async function understand(input: ReturnType<typeof buildParserInput>) {
  const provider = getUnderstanding();
  if (provider.name === "rule") return { result: await provider.parse(input), fallbackReason: undefined };
  try {
    return { result: await provider.parse(input), fallbackReason: undefined };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn("[understanding] provider failed, using rule parser:", reason);
    return { result: await ruleUnderstanding.parse(input), fallbackReason: reason };
  }
}

export async function runCommand(orderId: number, transcript: string, source: "voice" | "text"): Promise<CommandResult> {
  const previous = inflight.get(orderId);
  const run = (previous ?? Promise.resolve()).catch(() => undefined).then(() => execute(orderId, transcript, source));
  inflight.set(orderId, run);
  try {
    return await run;
  } finally {
    if (inflight.get(orderId) === run) inflight.delete(orderId);
  }
}

async function execute(orderId: number, transcript: string, source: "voice" | "text"): Promise<CommandResult> {
  const started = Date.now();
  const text = transcript.trim();
  const base = { changedLineIds: [] as number[], clarify: null, transcript: text, provider: "", language: "en-IN" };
  const finish = (result: Omit<CommandResult, "latencyMs">): CommandResult => ({ ...result, latencyMs: Date.now() - started });

  if (text.replace(/[^\p{L}\p{N}]/gu, "").length < 2) {
    return finish({
      ...base,
      status: "error",
      tone: "attention",
      banner: "Too much background noise. Please repeat your last instruction.",
    });
  }

  const input = buildParserInput(orderId, text);
  if (input.pending) {
    const index = answerToPending(text, input.pending);
    if (index >= 0) return finish(resolveClarification(orderId, index, { transcript: text, source }));
  }
  const { result, fallbackReason } = await understand(input);
  const common = { ...base, provider: result.provider, language: result.language, fallbackReason };
  const carriedQueue = input.pending && answeredPending(result.actions, input) ? ((getOrderDetail(orderId)?.order.context.pending?.queue ?? []) as Clarification[]) : [];
  const questions = [...(result.clarify ? [result.clarify] : []), ...(result.queue ?? []), ...carriedQueue];
  const nextQuestion = questions[0] ?? null;

  if (!result.actions.length && !nextQuestion && result.intent === "none") {
    setConversation(orderId, { transcript: text, summary: "not understood" });
    return finish({
      ...common,
      status: "error",
      tone: "attention",
      banner: result.error && !/unclear/i.test(result.error) ? `${result.error}.` : "Too much background noise. Please repeat your last instruction.",
    });
  }

  let summary = "";
  let changedLineIds: number[] = [];
  if (result.actions.length) {
    try {
      const applied = applyActions(orderId, result.actions, {
        source,
        provider: result.provider,
        transcript: text,
        context: { pending: toPending(questions) },
      });
      summary = applied.summary;
      changedLineIds = applied.changedLineIds;
    } catch (error) {
      if (error instanceof OrderError) {
        setConversation(orderId, { transcript: text, summary: `rejected: ${error.message}` });
        return finish({ ...common, status: "error", tone: "error", banner: `${error.message}. Order not changed.` });
      }
      throw error;
    }
  } else if (nextQuestion) {
    setConversation(orderId, { pending: toPending(questions), transcript: text, summary: `asked: ${nextQuestion.question}` });
  }

  const warning = result.error && result.actions.length ? ` (${result.error})` : "";

  if (nextQuestion) {
    return finish({
      ...common,
      status: "clarify",
      tone: "attention",
      banner: summary ? `${summary}. ${nextQuestion.question}` : nextQuestion.question,
      changedLineIds,
      clarify: chipsFor(nextQuestion),
    });
  }

  if (result.intent === "undo" && !result.actions.length) {
    try {
      const undone = undoLast(orderId);
      return finish({ ...common, status: "undone", tone: "success", banner: undone.summary });
    } catch (error) {
      if (error instanceof OrderError) return finish({ ...common, status: "error", tone: "attention", banner: error.message });
      throw error;
    }
  }

  if (result.intent === "send") {
    const sent = getOrderSink().submit(orderId);
    const sentBanner =
      sent.status === "sent"
        ? `Sent to kitchen: ${sent.kots.map((kot) => `${kot.type === "void" ? "Void" : "KOT"} #${kot.kotNo}`).join(", ")}`
        : sent.status === "duplicate"
          ? "Already sent. No duplicate ticket created."
          : "Nothing new to send to the kitchen.";
    return finish({
      ...common,
      status: sent.status === "sent" ? "sent" : "nothing",
      tone: sent.status === "sent" ? "success" : "info",
      banner: summary ? `${summary}. ${sentBanner}` : sentBanner,
      changedLineIds,
    });
  }

  if (result.intent === "review" && !result.actions.length) {
    const detail = getOrderDetail(orderId);
    const lines = detail?.lines.map((line) => `${line.qty} ${lineLabel(line)}`).join(", ") || "Order is empty";
    return finish({ ...common, status: "review", tone: "info", banner: `Review: ${lines}` });
  }

  if (!summary) {
    return finish({ ...common, status: "nothing", tone: "info", banner: "No change to the order.", changedLineIds });
  }
  return finish({ ...common, status: "applied", tone: warning ? "attention" : "success", banner: `${summary}${warning}`, changedLineIds });
}

function toPending(questions: Clarification[]) {
  const [first, ...queue] = questions;
  return first ? { question: first.question, options: first.options, createdAt: Date.now(), queue } : null;
}

function chipsFor(question: Clarification) {
  return { question: question.question, options: question.options.map((option, index) => ({ label: option.label, index })) };
}

export function resolveClarification(orderId: number, optionIndex: number, spoken?: { transcript: string; source: "voice" | "text" }): CommandResult {
  const started = Date.now();
  const detail = getOrderDetail(orderId);
  const pending = detail?.order.context.pending;
  const option = pending?.options[optionIndex];
  const provider = spoken ? "answer" : "chip";
  const transcript = spoken?.transcript ?? option?.label ?? "";
  const result = (fields: Pick<CommandResult, "status" | "tone" | "banner"> & Partial<CommandResult>): CommandResult => ({
    changedLineIds: [],
    clarify: null,
    provider,
    transcript,
    language: "en-IN",
    latencyMs: Date.now() - started,
    ...fields,
  });
  if (!pending || !option) {
    return result({ status: "error", tone: "attention", banner: "That question has expired. Please repeat the instruction." });
  }

  const followUp = askForUnspokenVariants(option.actions as OrderAction[], buildParserInput(orderId, option.label));
  const next = [...followUp.questions, ...((pending.queue ?? []) as Clarification[])];
  try {
    const applied = followUp.actions.length
      ? applyActions(orderId, followUp.actions, {
          source: spoken?.source ?? "manual",
          provider: "clarification",
          transcript,
          context: { pending: toPending(next) },
        })
      : null;
    if (!applied) setConversation(orderId, { pending: toPending(next), transcript, summary: next.length ? `asked: ${next[0].question}` : "no change" });
    const summary = applied?.summary ?? "";
    const changedLineIds = applied?.changedLineIds ?? [];
    if (next.length) {
      return result({ status: "clarify", tone: "attention", banner: summary ? `${summary}. ${next[0].question}` : next[0].question, changedLineIds, clarify: chipsFor(next[0]) });
    }
    return result({ status: "applied", tone: "success", banner: summary || "No change to the order.", changedLineIds });
  } catch (error) {
    if (error instanceof OrderError) return result({ status: "error", tone: "error", banner: `${error.message}. Order not changed.` });
    throw error;
  }
}
