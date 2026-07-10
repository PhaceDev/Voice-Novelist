import { Router, type IRouter, type Request, type Response } from "express";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream";
import { createReadStream, createWriteStream, promises as fsPromises } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const router: IRouter = Router();
const pipelineAsync = promisify(pipeline);
const FISH_MODEL_ID = "s2.1-pro-free";

const getFishHelperPath = (): string => {
  const overridePath = process.env.FISH_TTS_HELPER_PATH?.trim();
  if (overridePath) {
    return overridePath;
  }

  const distDir = dirname(fileURLToPath(import.meta.url));
  return resolve(distDir, "../scripts/fish_tts.py");
};

router.post("/tts/fish-audio", async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const referenceId = typeof body.reference_id === "string" ? body.reference_id.trim() : "";

  if (!text) {
    return res.status(400).json({ error: "`text` is required in request body" });
  }

  if (!referenceId) {
    return res.status(400).json({ error: "`reference_id` is required in request body" });
  }

  const apiKey = process.env.FISH_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({ error: "FISH_API_KEY not configured on server" });
  }

  const helperPath = getFishHelperPath();

  try {
    await fsPromises.access(helperPath);
  } catch {
    return res.status(500).json({ error: `Fish helper script not found at ${helperPath}` });
  }

  const tempFilePath = join(tmpdir(), `fish-audio-tts-${randomUUID()}.mp3`);
  const pythonBin = process.env.FISH_PYTHON_BIN?.trim() || "python3";
  const child = spawn(pythonBin, [helperPath], {
    env: {
      ...process.env,
      FISH_API_KEY: apiKey,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => {
    if (stderr.length > 16_000) return;
    stderr += chunk.toString("utf8");
  });

  const payload = JSON.stringify({
    text,
    reference_id: referenceId,
    model: FISH_MODEL_ID,
    format: "mp3",
  });

  const exitPromise = new Promise<number>((resolveExit, rejectExit) => {
    child.once("error", rejectExit);
    child.once("close", (code) => resolveExit(code ?? 1));
  });

  try {
    child.stdin.end(payload);

    await Promise.all([
      pipelineAsync(child.stdout, createWriteStream(tempFilePath)),
      exitPromise.then((code) => {
        if (code !== 0) {
          throw new Error(stderr.trim() || `fish_tts helper exited with code ${code}`);
        }
      }),
    ]);

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Disposition", "attachment; filename=tts.mp3");
    return await pipelineAsync(createReadStream(tempFilePath), res);
  } catch (err) {
    if (!child.killed) {
      child.kill("SIGKILL");
    }
    const message = err instanceof Error ? err.message : "Unknown Fish Audio synthesis error";
    return res.status(502).json({ error: `Fish Audio TTS failed: ${message}` });
  } finally {
    fsPromises.unlink(tempFilePath).catch(() => undefined);
  }
});

export default router;