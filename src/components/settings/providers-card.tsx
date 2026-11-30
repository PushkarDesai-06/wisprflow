"use client";

import clsx from "clsx";
import { Cpu } from "lucide-react";
import useSWR from "swr";
import { Badge, Spinner } from "@/components/ui";
import type { Health } from "@/lib/types";
import { SectionCard } from "./section-card";

const ENV_VARS = [
  { name: "STT_PROVIDER", hint: "sarvam (streaming Saaras v4), mock or none" },
  { name: "UNDERSTANDING_PROVIDER", hint: "sarvam (LLM with structured output) or rule (offline parser)" },
  { name: "SARVAM_API_KEY", hint: "Server-side only, never sent to the browser" },
  { name: "SARVAM_LLM_MODEL", hint: "Defaults to sarvam-105b" },
  { name: "ORDER_SINK", hint: "sqlite (built-in kitchen display)" },
];

function Row({ label, value, status }: { label: string; value: string; status?: { ok: boolean; text: string } }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm last:border-0">
      <span className="text-slate">{label}</span>
      <span className="flex items-center gap-2 text-right font-medium">
        {value}
        {status && <Badge tone={status.ok ? "green" : "amber"}>{status.text}</Badge>}
      </span>
    </div>
  );
}

export function ProvidersCard() {
  const { data: health, error } = useSWR<Health>("/api/health");
  const providers = health?.providers;

  return (
    <SectionCard
      title="Voice & AI providers"
      description="Read only. Configure with environment variables and restart the container."
      icon={<Cpu className="size-4" />}
    >
      {error && !health ? (
        <p className="text-sm text-red-700">Could not read provider status.</p>
      ) : !providers ? (
        <Spinner label="Checking providers" />
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <Row
              label="Speech to text"
              value={`${providers.stt.provider} · ${providers.stt.model}`}
              status={{ ok: providers.stt.ready, text: providers.stt.ready ? "Ready" : "Not ready" }}
            />
            {!providers.stt.ready && providers.stt.reason && <p className="pb-2 text-xs text-amber-800">{providers.stt.reason}. Typed commands and manual ordering still work.</p>}
            <Row
              label="Order understanding"
              value={providers.understanding.model}
              status={{ ok: true, text: providers.understanding.provider === "rule" ? "Offline" : "AI" }}
            />
            <Row label="Fallback parser" value={providers.understanding.fallback === "rule" ? "RuleUnderstanding" : providers.understanding.fallback} />
            <Row label="Order sink" value={providers.orderSink} />
          </div>
          <div className="rounded-md bg-gray-50 p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Environment variables</p>
            <ul className="flex flex-col gap-1.5">
              {ENV_VARS.map((variable) => (
                <li key={variable.name} className="flex flex-col text-xs sm:flex-row sm:items-baseline sm:gap-2">
                  <code className={clsx("shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-ink ring-1 ring-line")}>{variable.name}</code>
                  <span className="text-muted">{variable.hint}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
