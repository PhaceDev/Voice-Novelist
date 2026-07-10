import { Router, type IRouter } from "express";
import healthRouter from "./health";
import elevenlabsRouter from "./elevenlabs";
import fishAudioRouter from "./fish-audio";

const router: IRouter = Router();

router.use(healthRouter);
router.use(elevenlabsRouter);
router.use(fishAudioRouter);

export default router;
