import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/config", (_req, res) => {
  res.json({
    elevenlabsConfigured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    fishConfigured: Boolean(process.env.FISH_API_KEY?.trim()),
  });
});

export default router;
