import { Request, Response, NextFunction } from 'express';
import * as applications from '../services/application-hub.service.js';

// Applications lane of the Onboarding hub: pre-account form submissions that
// used to live in the Candidates module.

function trackOf(raw: unknown): 'partner' | 'jobs' | undefined {
  return raw === 'jobs' || raw === 'partner' ? raw : undefined;
}

function kindOf(raw: unknown): applications.ApplicationKind {
  return raw === 'rejected' || raw === 'cancelled' || raw === 'deleted' || raw === 'active'
    ? raw
    : 'active';
}

export async function listApplications(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await applications.listApplications({
      track: trackOf(req.query.track),
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      stage: typeof req.query.stage === 'string' ? req.query.stage : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      kind: kindOf(req.query.kind),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getApplicationStats(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await applications.applicationStats({
      track: trackOf(req.query.track),
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
    });
    res.json({ ...result, stages: applications.APPLICATION_STAGES });
  } catch (err) {
    next(err);
  }
}
