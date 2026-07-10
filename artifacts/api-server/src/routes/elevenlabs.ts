import { Router, type IRouter, type Request, type Response } from "express";
import { pipeline } from "stream";
import { createReadStream, createWriteStream, promises as fsPromises } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomUUID } from "crypto";
import { promisify } from "util";
import { ElevenLabsClient } from "elevenlabs";

const router: IRouter = Router();
const pipelineAsync = promisify(pipeline);
const DEFAULT_ELEVENLABS_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";

const VOICE_ALIAS_TO_ID: Record<string, string> = {
  expressive_female: "21m00Tcm4TlvDq8ikWAM",
  expressive_male: "ErXwobaYiN019PkySvjV",
  narrator_neutral: "IKne3meq5aSn9XLyUdCD",
  dramatic_female: "EXAVITQu4vr4xnSDxMaL",
  cinematic_male: "VR6A4XLjyk74vEeOf96Q",
};

const normalizeVoiceKey = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const resolveAliasVoiceId = (input: string): string => {
  const normalized = normalizeVoiceKey(input);

  if (!normalized) {
    return "";
  }

  for (const [alias, id] of Object.entries(VOICE_ALIAS_TO_ID)) {
    if (normalizeVoiceKey(alias) === normalized) {
      return id;
    }
  }

  return input;
};

router.post("/tts/elevenlabs", async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const rawVoiceInput = typeof body.voice === "string" ? body.voice.trim() : "";

  if (!text) {
    return res.status(400).json({ error: "`text` is required in request body" });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();

  if (!apiKey) {
    return res.status(503).json({ error: "ELEVENLABS_API_KEY not configured on server" });
  }

  const elevenLabsClient = new ElevenLabsClient({ apiKey });

  let finalVoiceId = resolveAliasVoiceId(rawVoiceInput) || DEFAULT_ELEVENLABS_VOICE_ID;

  try {
    // Resolve to a voice that exists for the current account when possible.
    const availableVoicesResponse = await elevenLabsClient.voices.getAll();
    const voices = availableVoicesResponse.voices || [];

    if (voices.length === 0) {
      return res.status(404).json({ error: "No available voices found on this ElevenLabs account." });
    }

    const voiceInput = resolveAliasVoiceId(rawVoiceInput);
    const normalizedInput = normalizeVoiceKey(voiceInput);

    const exactById = voices.find((voice) => voice.voice_id === voiceInput);
    const exactByName = voices.find((voice) => normalizeVoiceKey(voice.name ?? "") === normalizedInput);
    const fuzzyByName = voices.find((voice) => {
      const normalizedName = normalizeVoiceKey(voice.name ?? "");
      return normalizedInput && (normalizedName.includes(normalizedInput) || normalizedInput.includes(normalizedName));
    });
    const fallbackByPreviousId = voices.find((voice) => voice.voice_id === finalVoiceId);
    const chosenVoice = exactById ?? exactByName ?? fuzzyByName ?? fallbackByPreviousId ?? voices[0];

    finalVoiceId = chosenVoice.voice_id;

  } catch (voiceError) {
    console.warn("Failed to fetch available ElevenLabs voices; using fallback routing:", voiceError);
  }

  // Default to multilingual v2 for broader account compatibility.
  let modelInput = typeof body.model_id === "string" ? body.model_id.trim() : "";
  let modelId = (modelInput === "eleven_v3" || modelInput === "eleven_monolingual_v1" || !modelInput)
    ? "eleven_multilingual_v2"
    : modelInput;

  const outputFormat = typeof body.output_format === "string" ? body.output_format.trim() : "mp3_44100_128";

  const tempFilePath = join(tmpdir(), `elevenlabs-tts-${randomUUID()}.mp3`);

  try {
    const audioStream = await elevenLabsClient.textToSpeech.convertAsStream(finalVoiceId, {
      text,
      model_id: modelId,
      output_format: outputFormat,
    });

    await pipelineAsync(audioStream, createWriteStream(tempFilePath));

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Disposition", "attachment; filename=tts.mp3");
    return await pipelineAsync(createReadStream(tempFilePath), res);
  } catch (err) {
    console.error("ElevenLabs TTS error:", err);
    return res.status(500).json({ error: "Error generating audio with ElevenLabs" });
  } finally {
    fsPromises.unlink(tempFilePath).catch(() => undefined);
  }
});

export default router;