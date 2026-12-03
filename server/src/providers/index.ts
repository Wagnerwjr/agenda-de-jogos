import { config } from '../config.ts';
import { ApiFootballProvider } from './apiFootball.ts';
import { MockProvider } from './mock.ts';
import type { SportsDataProvider } from './types.ts';

export function createProvider(): SportsDataProvider {
  switch (config.dataProvider) {
    case 'api-football':
      return new ApiFootballProvider(config.apiFootballKey, config.supportedLeagueIds, {
        freePlan: config.apiFootballPlan === 'free',
      });
    case 'mock':
      return new MockProvider();
    default:
      throw new Error(`DATA_PROVIDER desconhecido: ${config.dataProvider}`);
  }
}
