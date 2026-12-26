"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, ShieldAlert, Wrench, CheckCircle2 } from "lucide-react";

interface ToolCallCardProps {
  toolName: string;
  state: string;
  input: unknown;
  output?: unknown;
  errorText?: string;
}

export function ToolCallCard({
  toolName,
  state,
  input,
  output,
  errorText,
}: ToolCallCardProps) {
  const [open, setOpen] = useState(false);

  const outputObj =
    output && typeof output === "object" ? (output as Record<string, unknown>) : null;
  const isError =
    state === "output-error" ||
    Boolean(errorText) ||
    Boolean(outputObj && outputObj.ok === false);
  const isDone = state === "output-available" || state === "output-error";

  return (
    <div
      className={`my-2 rounded-xl border text-xs shadow-sm ${
        isError
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-indigo-200/80 bg-indigo-50/70 text-slate-700"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-indigo-100/50"
      >
        <span className="flex items-center gap-2 font-mono">
          {isError ? (
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
          ) : isDone ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
          ) : (
            <Wrench className="h-3.5 w-3.5 animate-pulse text-indigo-600" />
          )}
          <span className="font-semibold text-indigo-700">/mcp::{toolName}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              isError
                ? "bg-rose-100 text-rose-700"
                : "bg-teal-50 text-teal-700"
            }`}
          >
            {isError ? "GUARDRAIL / ERROR" : isDone ? "OK" : "RUNNING"}
          </span>
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
        )}
      </button>

      {open && (
        <div className="space-y-2 border-t border-indigo-200/70 px-3 py-2 font-mono text-[11px]">
          <div>
            <div className="mb-1 font-semibold text-slate-500">Input</div>
            <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200 bg-white p-2 text-slate-900">
              {JSON.stringify(input ?? {}, null, 2)}
            </pre>
          </div>
          {(output !== undefined || errorText) && (
            <div>
              <div className="mb-1 font-semibold text-slate-500">Output</div>
              <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white p-2 text-slate-900">
                {errorText || JSON.stringify(output, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
