import { generateText, type LanguageModel } from "ai";

export interface LlmModelCandidate {
  label: string;
  provider: "google" | "openai-compatible";
  model: LanguageModel;
}

export interface LlmStatus {
  configured: boolean;
  verified: boolean;
  healthState: "llm_active" | "key_configured_unverified" | "fallback_only";
  mode: "llm" | "fallback";
  providers: string[];
  activeModel: string | null;
  lastVerifiedModel: string | null;
  lastVerifiedAt: string | null;
  lastError: string | null;
  reason: string | null;
}

let runtimeVerifiedModel: string | null = null;
let runtimeVerifiedAt: string | null = null;
let runtimeLastError: string | null = null;

export function recordVerifiedLlmSuccess(modelLabel: string) {
  runtimeVerifiedModel = modelLabel;
  runtimeVerifiedAt = new Date().toISOString();
  runtimeLastError = null;
}

export function recordLlmFailure(reason: string) {
  runtimeVerifiedAt = null;
  runtimeVerifiedModel = null;
  runtimeLastError = reason;
}

export function getLlmStatus(): LlmStatus {
  const googleKey = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  const openaiBaseUrl = (process.env.OPENAI_BASE_URL || "").trim();

  const providers: string[] = [];
  if (googleKey) providers.push("gemini");
  if (openaiKey || openaiBaseUrl) {
    providers.push(openaiBaseUrl ? "openai-compatible" : "openai");
  }

  const activeModel = googleKey
    ? process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"
    : openaiKey || openaiBaseUrl
      ? process.env.OPENAI_MODEL || "gpt-4o-mini"
      : null;

  const configured = providers.length > 0;
  // Never report "llm_active" unless a real model call succeeded cleanly while configured
  const verified = configured && Boolean(runtimeVerifiedAt);
  const healthState: LlmStatus["healthState"] = verified
    ? "llm_active"
    : configured
      ? "key_configured_unverified"
      : "fallback_only";

  return {
    configured,
    verified,
    healthState,
    mode: configured ? "llm" : "fallback",
    providers,
    activeModel,
    lastVerifiedModel: verified ? runtimeVerifiedModel : null,
    lastVerifiedAt: verified ? runtimeVerifiedAt : null,
    lastError: runtimeLastError,
    reason: !configured
      ? "No LLM API key is configured in backend environment (.env)."
      : runtimeLastError
        ? runtimeLastError
        : verified
          ? null
          : "API key is set; awaiting first verified model response.",
  };
}

export async function getModelCandidates(): Promise<LlmModelCandidate[]> {
  const candidates: LlmModelCandidate[] = [];

  const googleKey = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
  if (googleKey) {
    const { createGoogleGenerativeAI } = await import("@ai-sdk/google");
    const google = createGoogleGenerativeAI({ apiKey: googleKey });
    const primary = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const models = Array.from(new Set([primary, "gemini-3.5-flash-lite"]));
    for (const modelId of models) {
      candidates.push({
        label: modelId,
        provider: "google",
        model: google(modelId),
      });
    }
  }

  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  const openaiBaseUrl = (process.env.OPENAI_BASE_URL || "").trim();
  // Support local Ollama / OpenAI-compatible servers cleanly even when API key is optional
  if (openaiKey || openaiBaseUrl) {
    const { createOpenAI } = await import("@ai-sdk/openai");
    const openai = createOpenAI({
      apiKey: openaiKey || "local-openai-compatible",
      baseURL: openaiBaseUrl || undefined,
    });
    const modelName = process.env.OPENAI_MODEL || "gpt-4o-mini";
    candidates.push({
      label: modelName,
      provider: "openai-compatible",
      model: openaiBaseUrl ? openai.chat(modelName) : openai(modelName),
    });
  }

  return candidates;
}

export function classifyLlmError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/429|quota|rate[- ]?limit|resource_exhausted/i.test(msg)) {
    return "LLM provider rate limit reached temporarily; failing over.";
  }
  if (/abort|timeout|timed out|ETIMEDOUT/i.test(msg)) {
    return "LLM provider request timed out; failing over.";
  }
  if (/401|403|invalid api key|unauthorized/i.test(msg)) {
    return "LLM provider credentials were rejected.";
  }
  return "LLM provider error. Check provider configuration.";
}

export async function verifyLlmProviderHealth(): Promise<LlmStatus & { latencyMs: number | null }> {
  const candidates = await getModelCandidates();
  if (candidates.length === 0) {
    runtimeVerifiedAt = null;
    runtimeVerifiedModel = null;
    runtimeLastError = "No GOOGLE_GENERATIVE_AI_API_KEY, OPENAI_API_KEY, or OPENAI_BASE_URL set.";
    return { ...getLlmStatus(), latencyMs: null };
  }

  const startedAt = Date.now();
  let lastErr = "Verification probe failed.";
  for (const cand of candidates) {
    try {
      const res = await generateText({
        model: cand.model,
        prompt: "Reply with OK.",
        maxOutputTokens: 128,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(8000),
      });
      if (res.text.trim().length > 0) {
        recordVerifiedLlmSuccess(cand.label);
        return { ...getLlmStatus(), latencyMs: Date.now() - startedAt };
      }
    } catch (err) {
      lastErr = classifyLlmError(err);
      recordLlmFailure(lastErr);
    }
  }

  runtimeVerifiedAt = null;
  runtimeVerifiedModel = null;
  return {
    ...getLlmStatus(),
    reason: lastErr,
    latencyMs: Date.now() - startedAt,
  };
}
