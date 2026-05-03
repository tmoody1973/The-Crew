import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import contactsRouter from "./contacts";
import hangsRouter from "./hangs";
import invitationsRouter from "./invitations";
import venuesRouter from "./venues";
import hangLogsRouter from "./hangLogs";
import claudeRouter from "./claude";
import seedRouter from "./seed";
import storageRouter from "./storage";
import integrationsRouter from "./integrations";
import googleOauthRouter from "./googleOauth";
import growRouter from "./grow";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(contactsRouter);
router.use(hangsRouter);
router.use(invitationsRouter);
router.use(venuesRouter);
router.use(hangLogsRouter);
router.use(claudeRouter);
router.use(seedRouter);
router.use(storageRouter);
router.use(integrationsRouter);
router.use(googleOauthRouter);
router.use(growRouter);

export default router;
