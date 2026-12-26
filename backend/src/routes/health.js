import { Router } from 'express';
import { config } from '../config.js';

export function createHealthRouter() {
  const router = Router();

  // Mandatory format per Problem 3 Page 2:
  // { "roll_no": "2300320100147", "problem": 3, "commit": "a1b2c3d" }
  router.get('/', (_req, res) => {
    res.json({
      roll_no: config.ROLL_NO,
      problem: config.PROBLEM_NUMBER,
      commit: config.COMMIT_HASH,
    });
  });

  return router;
}
