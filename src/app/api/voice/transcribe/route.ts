import { generateText } from "ai";
import { NextResponse } from "next/server";
import { extractBearerToken, verifyAuthToken } from "@/server/auth";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB safety limit

function getGoogleApiKey(): string {
  return (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
}

export async function GET() {
  const configured = Boolean(getGoogleApiKey());
  return NextResponse.json({
    serverTranscriptionAvailable: configured,
    provider: configured ? "gemini" : null,
  });
}

function normalizeAudioMimeType(raw?: string | null): string {
  const cleaned = String(raw || "audio/webm")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!cleaned) return "audio/webm";
  if (cleaned === "audio/x-wav") return "audio/wav";
  if (cleaned === "audio/x-m4a" || cleaned === "audio/m4a") return "audio/mp4";
  return cleaned;
}

function getLangHint(lang?: string | null): string {
  switch (String(lang || "en").toLowerCase()) {
    case "hi":
      return "Hinglish or Hindi (transcribe Hinglish naturally in Roman script and numbers as digits)";
    case "te":
      return "Telugu or English (transcribe naturally with dish names and numbers as digits)";
    default:
      return "Indian English (transcribe naturally with Indian dish names, restaurant names, and numbers as digits)";
  }
}

async function parseAudioPayload(req: Request): Promise<
  | { ok: true; bytes: Uint8Array; mimeType: string; lang: string }
  | { ok: false; status: number; error: string; message: string }
> {
  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const audioEntry = formData.get("audio");
    const langEntry = formData.get("lang");
    if (!audioEntry || typeof audioEntry === "string") {
      return {
        ok: false,
        status: 400,
        error: "MISSING_AUDIO",
        message: "Expected multipart field 'audio' containing a recorded voice clip.",
      };
    }

    const mimeType = normalizeAudioMimeType(audioEntry.type || "audio/webm");
    if (!mimeType.startsWith("audio/") && !mimeType.startsWith("video/webm")) {
      return {
        ok: false,
        status: 400,
        error: "INVALID_AUDIO_TYPE",
        message: `Unsupported audio MIME type: ${mimeType}`,
      };
    }

    const arrayBuffer = await audioEntry.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return {
        ok: false,
        status: 400,
        error: "EMPTY_AUDIO",
        message: "Recorded audio clip is empty. Please speak clearly and tap stop.",
      };
    }
    if (arrayBuffer.byteLength > MAX_AUDIO_BYTES) {
      return {
        ok: false,
        status: 413,
        error: "AUDIO_TOO_LARGE",
        message: "Recorded voice clip exceeds the 8 MB upload limit.",
      };
    }

    return {
      ok: true,
      bytes: new Uint8Array(arrayBuffer),
      mimeType: mimeType === "video/webm" ? "audio/webm" : mimeType,
      lang: typeof langEntry === "string" ? langEntry : "en",
    };
  }

  let body: { audioBase64?: unknown; mimeType?: unknown; lang?: unknown };
  try {
    body = (await req.json()) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      lang?: unknown;
    };
  } catch {
    return {
      ok: false,
      status: 400,
      error: "INVALID_REQUEST_BODY",
      message: "Send multipart/form-data with 'audio' or JSON with 'audioBase64'.",
    };
  }

  const rawBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
  if (!rawBase64) {
    return {
      ok: false,
      status: 400,
      error: "EMPTY_AUDIO",
      message: "audioBase64 is required.",
    };
  }

  const strippedBase64 = rawBase64.includes(",")
    ? rawBase64.split(",").slice(1).join(",")
    : rawBase64;
  const buf = Buffer.from(strippedBase64, "base64");
  if (buf.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      error: "EMPTY_AUDIO",
      message: "Decoded audio buffer is empty.",
    };
  }
  if (buf.byteLength > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "AUDIO_TOO_LARGE",
      message: "Audio clip exceeds the 8 MB upload limit.",
    };
  }

  const mimeType = normalizeAudioMimeType(
    typeof body.mimeType === "string" ? body.mimeType : "audio/webm"
  );
  if (!mimeType.startsWith("audio/") && !mimeType.startsWith("video/webm")) {
    return {
      ok: false,
      status: 400,
      error: "INVALID_AUDIO_TYPE",
      message: `Unsupported audio MIME type: ${mimeType}`,
    };
  }

  return {
    ok: true,
    bytes: new Uint8Array(buf),
    mimeType: mimeType === "video/webm" ? "audio/webm" : mimeType,
    lang: typeof body.lang === "string" ? body.lang : "en",
  };
}

export async function POST(req: Request) {
  const token = extractBearerToken(req.headers.get("authorization"));
  if (!token) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Missing Authorization bearer token" },
      { status: 401 }
    );
  }

  try {
    verifyAuthToken(token);
  } catch {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Invalid bearer token" },
      { status: 401 }
    );
  }

  const parsed = await parseAudioPayload(req);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, message: parsed.message },
      { status: parsed.status }
    );
  }

  const googleKey = getGoogleApiKey();
  if (!googleKey) {
    return NextResponse.json(
      {
        error: "VOICE_MODEL_NOT_CONFIGURED",
        message: "Voice transcription API key is not configured on the server.",
      },
      { status: 503 }
    );
  }

  const { createGoogleGenerativeAI } = await import("@ai-sdk/google");
  const google = createGoogleGenerativeAI({ apiKey: googleKey });

  const modelCandidates = Array.from(
    new Set(
      [process.env.GEMINI_MODEL || "gemini-2.5-flash", "gemini-2.5-flash", "gemini-2.0-flash"].filter(
        Boolean
      )
    )
  );

  const instruction =
    `Transcribe this food-ordering voice clip accurately in ${getLangHint(parsed.lang)}. ` +
    "Focus on Indian dish names (biryani, dosa, idli, paneer, etc.), restaurant names, quantities, bill splits, tracking, and cancellation commands. " +
    "Return ONLY the spoken words as plain text without quotes, markdown, or commentary. " +
    "If there is only silence, static, or non-speech noise, return exactly [SILENCE].";

  let lastError: unknown = null;
  for (const modelId of modelCandidates) {
    try {
      const result = await generateText({
        model: google(modelId),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: instruction },
              {
                type: "file",
                data: parsed.bytes,
                mediaType: parsed.mimeType,
              },
            ],
          },
        ],
      });

      const transcript = result.text.replace(/^["'`\s]+|["'`\s]+$/g, "").trim();
      if (!transcript || transcript.toUpperCase() === "[SILENCE]") {
        return NextResponse.json(
          {
            error: "NO_SPEECH",
            message: "No clear speech detected in your recording — please speak again clearly.",
          },
          { status: 422 }
        );
      }

      return NextResponse.json({
        transcript,
        model: modelId,
        provider: "gemini",
      });
    } catch (err) {
      lastError = err;
    }
  }

  return NextResponse.json(
    {
      error: "TRANSCRIPTION_FAILED",
      message:
        lastError instanceof Error && lastError.message
          ? `Could not transcribe voice clip right now (${lastError.message.slice(0, 120)}). Please type your command.`
          : "Could not transcribe voice clip right now. Please type your command.",
    },
    { status: 503 }
  );
}
