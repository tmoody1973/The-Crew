import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import publicRsvpRouter from "./routes/publicRsvp";
import publicResetRouter from "./routes/publicReset";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Public RSVP page lives at the root (NOT under /api) per spec — short
// shareable URLs of the form `/r/<token>`.
app.use("/", publicRsvpRouter);
app.use("/", publicResetRouter);
app.use("/api", router);

export default app;
