export const MARKET_BUY_REQUEST_EVENT = 'market-buy-request';
export const MARKET_BUY_RESPONSE_EVENT = 'market-buy-response';

export interface MarketBuyRequestIdentity {
  operation: string;
  entityType: string;
  containerId: string;
}

export interface MarketBuyRequest {
  playerName: string;
  sessionKey: string;
  marketId: string;
  solarSystemId: string;
  characterId: string;
  itemId: string;
  quantity: number;
  requestId?: string;
  transactionId?: string;
  correlationId?: string;
  correlationSource?: string;
  requestIdentity?: MarketBuyRequestIdentity;
}

export interface MarketBuyPurchasedShipOwnership {
  ownerType: 'player-character';
  playerId: string | null;
  characterId: string | null;
  npcId: string | null;
  factionId: string | null;
}

export interface MarketBuyPurchasedShip {
  id: string;
  shipName: string;
  model: string;
  tier: number;
  navigationPlacement: MarketBuyNavigationPlacement;
  inventory: Array<{ itemId: string; itemType: string }>;
  ownership: MarketBuyPurchasedShipOwnership;
}

export type MarketBuyNavigationPlacement =
  | { status: 'supported'; lineageId: string }
  | { status: 'unsupported'; reason: string; message: string };

export type MarketBuyNavigationPlacementValidation =
  | MarketBuyNavigationPlacement
  | { status: 'missing' }
  | { status: 'invalid' };

export function readMarketBuyNavigationPlacement(value: unknown): MarketBuyNavigationPlacementValidation {
  if (value === undefined) {
    return { status: 'missing' };
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { status: 'invalid' };
  }

  const candidate = value as Record<string, unknown>;
  if (candidate['status'] === 'supported') {
    return Object.keys(candidate).length === 2 && typeof candidate['lineageId'] === 'string'
      ? { status: 'supported', lineageId: candidate['lineageId'] }
      : { status: 'invalid' };
  }
  if (candidate['status'] === 'unsupported') {
    return Object.keys(candidate).length === 3 &&
      typeof candidate['reason'] === 'string' &&
      typeof candidate['message'] === 'string'
      ? { status: 'unsupported', reason: candidate['reason'], message: candidate['message'] }
      : { status: 'invalid' };
  }
  return { status: 'invalid' };
}

export interface MarketBuyTransaction {
  transactionId: string;
  requestId: string | null;
  marketId: string;
  solarSystemId: string;
  characterId: string;
  itemId: string;
  direction: 'buy';
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  timestamp: string;
  characterCredits: number | null;
  marketStock: number | null;
  purchasedShip?: MarketBuyPurchasedShip;
}

export interface MarketBuyResponse {
  success: boolean;
  message: string;
  correlationId: string;
  requestIdentity: MarketBuyRequestIdentity;
  requestId?: string | null;
  reason?: string;
  transaction?: MarketBuyTransaction;
}
