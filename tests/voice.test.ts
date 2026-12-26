import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signAuthToken } from "../src/server/auth";

const mockGenerateText = vi.fn();

vi.mock("ai", () => ({
  generateText: mockGenerateText,
}));

vi.mock("@ai-sdk/google", () => ({
  createGoogleGenerativeAI: () => (modelId: string) => ({ modelId }),
}));

const mockUserFindUnique = vi.fn();
vi.mock("../src/server/prisma", () => ({
  prisma: {
    user: {
      findUnique: mockUserFindUnique,
    },
  },
}));

function buildValidWavBuffer(durationMs = 250, sampleRate = 8000): Buffer {
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32); // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

describe("POST /api/voice/transcribe", () => {
  const prevGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const prevGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.resetModules();
    mockGenerateText.mockReset();
    mockUserFindUnique.mockReset();
    mockUserFindUnique.mockResolvedValue({ id: "voice-test-user", tokenVersion: 0 });
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google-key-for-vitest";
  });

  afterEach(() => {
    if (prevGoogleKey === undefined) {
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    } else {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = prevGoogleKey;
    }
    if (prevGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevGeminiKey;
    }
  });

  it("reports serverTranscriptionAvailable accurately via GET /api/voice/transcribe", async () => {
    const { GET } = await import("../src/app/api/voice/transcribe/route");
    const enabledRes = await GET();
    expect(enabledRes.status).toBe(200);
    expect(await enabledRes.json()).toEqual({
      serverTranscriptionAvailable: true,
      provider: "gemini",
    });

    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const disabledRes = await GET();
    expect(disabledRes.status).toBe(200);
    expect(await disabledRes.json()).toEqual({
      serverTranscriptionAvailable: false,
      provider: null,
    });
  });

  it("rejects unauthenticated requests with 401", async () => {
    const { POST } = await import("../src/app/api/voice/transcribe/route");
    const req = new Request("http://localhost:3000/api/voice/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audioBase64: buildValidWavBuffer().toString("base64") }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);

    mockUserFindUnique.mockResolvedValueOnce({ id: "voice-test-user", tokenVersion: 2 });
    const staleToken = signAuthToken({
      userId: "voice-test-user",
      email: "voice@twiggy.in",
      tokenVersion: 1,
    });
    const revokedRes = await POST(
      new Request("http://localhost:3000/api/voice/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${staleToken}`,
        },
        body: JSON.stringify({ audioBase64: buildValidWavBuffer().toString("base64") }),
      })
    );
    expect(revokedRes.status).toBe(401);
  });

  it("rejects empty or invalid audio payloads with 400", async () => {
    const { POST } = await import("../src/app/api/voice/transcribe/route");
    const token = signAuthToken({ userId: "voice-test-user", email: "voice@twiggy.in" });

    const emptyRes = await POST(
      new Request("http://localhost:3000/api/voice/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ audioBase64: "" }),
      })
    );
    expect(emptyRes.status).toBe(400);

    const badMimeRes = await POST(
      new Request("http://localhost:3000/api/voice/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          audioBase64: buildValidWavBuffer().toString("base64"),
          mimeType: "image/png",
        }),
      })
    );
    expect(badMimeRes.status).toBe(400);
  });

  it("transcribes multipart WebM audio with codec suffix cleanly via Gemini", async () => {
    const { POST } = await import("../src/app/api/voice/transcribe/route");
    const token = signAuthToken({ userId: "voice-test-user", email: "voice@twiggy.in" });
    mockGenerateText.mockResolvedValueOnce({
      text: '  "order spicy masala dosa under 350" ',
    });

    const wav = buildValidWavBuffer();
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(wav)], { type: "audio/webm;codecs=opus" }), "voice-order.webm");
    form.append("lang", "en");

    const res = await POST(
      new Request("http://localhost:3000/api/voice/transcribe", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      })
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      transcript: string;
      provider: string;
      model: string;
    };
    expect(body.transcript).toBe("order spicy masala dosa under 350");
    expect(body.provider).toBe("gemini");
    expect(mockGenerateText).toHaveBeenCalledTimes(1);

    const callArg = mockGenerateText.mock.calls[0]?.[0] as {
      messages: Array<{ content: Array<{ type: string; mediaType?: string }> }>;
    };
    const filePart = callArg.messages[0]?.content.find((part) => part.type === "file");
    expect(filePart?.mediaType).toBe("audio/webm");
  });

  it("transcribes JSON base64 WAV audio cleanly and forwards Hinglish hints", async () => {
    const { POST } = await import("../src/app/api/voice/transcribe/route");
    const token = signAuthToken({ userId: "voice-test-user", email: "voice@twiggy.in" });
    mockGenerateText.mockResolvedValueOnce({
      text: "ek spicy biryani order karo",
    });

    const res = await POST(
      new Request("http://localhost:3000/api/voice/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          audioBase64: `data:audio/wav;base64,${buildValidWavBuffer().toString("base64")}`,
          mimeType: "audio/x-wav",
          lang: "hi",
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { transcript: string };
    expect(body.transcript).toBe("ek spicy biryani order karo");

    const callArg = mockGenerateText.mock.calls[0]?.[0] as {
      messages: Array<{ content: Array<{ type: string; text?: string; mediaType?: string }> }>;
    };
    expect(callArg.messages[0]?.content[0]?.text).toContain("Hinglish");
    expect(callArg.messages[0]?.content[1]?.mediaType).toBe("audio/wav");
  });

  it("returns 422 NO_SPEECH when audio contains only silence", async () => {
    const { POST } = await import("../src/app/api/voice/transcribe/route");
    const token = signAuthToken({ userId: "voice-test-user", email: "voice@twiggy.in" });
    mockGenerateText.mockResolvedValueOnce({
      text: "[SILENCE]",
    });

    const res = await POST(
      new Request("http://localhost:3000/api/voice/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          audioBase64: buildValidWavBuffer().toString("base64"),
          mimeType: "audio/wav",
        }),
      })
    );

    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("NO_SPEECH");
  });
});
