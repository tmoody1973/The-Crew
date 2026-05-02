import { Router, type IRouter } from "express";
import { MILWAUKEE_VENUES } from "../data/milwaukee-venues";

const router: IRouter = Router();

router.get("/venues", (_req, res) => {
  const sorted = [...MILWAUKEE_VENUES].sort((a, b) => b.talkFriendlinessScore - a.talkFriendlinessScore);
  res.json(sorted);
});

router.get("/venues/suggest", (req, res) => {
  const limit = parseInt((req.query.limit as string) || "5");
  const category = req.query.category as string | undefined;

  let venues = [...MILWAUKEE_VENUES];
  if (category) {
    venues = venues.filter((v) => v.category === category);
  }
  const sorted = venues
    .sort((a, b) => b.talkFriendlinessScore - a.talkFriendlinessScore)
    .slice(0, limit);
  res.json(sorted);
});

export default router;
