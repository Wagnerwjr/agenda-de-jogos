import type { DB } from '../db.ts';
import type { SportsDataProvider } from '../providers/types.ts';
import type { JobRunner } from '../services/jobs.ts';
import type { PushSender } from '../services/push.ts';

export interface AppContext {
  db: DB;
  provider: SportsDataProvider;
  sender: PushSender;
  jobs?: JobRunner;
}
