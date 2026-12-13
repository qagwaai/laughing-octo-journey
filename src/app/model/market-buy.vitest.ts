import { describe, expect, it } from 'vitest';
import { readMarketBuyNavigationPlacement } from './market-buy';

describe('readMarketBuyNavigationPlacement', () => {
  it('accepts supported placement metadata', () => {
    expect(readMarketBuyNavigationPlacement({ status: 'supported', lineageId: 'lineage-1' })).toEqual({
      status: 'supported',
      lineageId: 'lineage-1',
    });
  });

  it('accepts unsupported placement metadata', () => {
    expect(
      readMarketBuyNavigationPlacement({
        status: 'unsupported',
        reason: 'NO_CERTIFIED_COHORT',
        message: 'Placement is not certified.',
      }),
    ).toEqual({
      status: 'unsupported',
      reason: 'NO_CERTIFIED_COHORT',
      message: 'Placement is not certified.',
    });
  });

  it('distinguishes missing and malformed placement metadata', () => {
    expect(readMarketBuyNavigationPlacement(undefined)).toEqual({ status: 'missing' });
    expect(readMarketBuyNavigationPlacement(null)).toEqual({ status: 'invalid' });
    expect(readMarketBuyNavigationPlacement({ status: 'supported' })).toEqual({ status: 'invalid' });
    expect(readMarketBuyNavigationPlacement({ status: 'unsupported', reason: 'only-reason' })).toEqual({
      status: 'invalid',
    });
    expect(readMarketBuyNavigationPlacement({ status: 'supported', lineageId: 'id', extra: true })).toEqual({
      status: 'invalid',
    });
    expect(readMarketBuyNavigationPlacement({ status: 'unsupported', reason: '', message: '', extra: true })).toEqual({
      status: 'invalid',
    });
  });

  it('accepts empty strings allowed by the contract', () => {
    expect(readMarketBuyNavigationPlacement({ status: 'supported', lineageId: '' })).toEqual({
      status: 'supported',
      lineageId: '',
    });
    expect(readMarketBuyNavigationPlacement({ status: 'unsupported', reason: '', message: '' })).toEqual({
      status: 'unsupported',
      reason: '',
      message: '',
    });
  });
});
