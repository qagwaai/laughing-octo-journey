import {
  clampSensorArrayTier,
  resolveSensorArrayCapabilities,
  resolveSensorArrayTargetLockHoldMs,
  resolveShipScanner,
  resolveTractorBeamCapabilities,
  SENSOR_ARRAY_MAX_TIER,
  SENSOR_ARRAY_MIN_TIER,
} from './item-tier-capabilities';

describe('item-tier-capabilities model', () => {
  it('requires an intact onboard array and ignores higher-tier damaged or deployed scanners', () => {
    const damaged = { itemType: 'sensor-array', state: 'contained', damageStatus: 'damaged', tier: 20, destroyedAt: null } as const;
    const deployed = { ...damaged, state: 'deployed', damageStatus: 'intact' } as const;
    const destroyed = { ...damaged, damageStatus: 'intact', destroyedAt: '2026-12-22T11:00:00Z' } as const;
    expect(resolveShipScanner([])).toBeNull();
    expect(resolveShipScanner([damaged, deployed, destroyed])).toBeNull();
    expect(resolveShipScanner([damaged, deployed, { ...damaged, tier: 1, damageStatus: 'intact' }]))
      .toMatchObject({ tier: 1, detectionRangeKm: 100 });
  });

  describe('clampSensorArrayTier', () => {
    it('clamps values below min to tier 1', () => {
      expect(clampSensorArrayTier(0)).toBe(SENSOR_ARRAY_MIN_TIER);
      expect(clampSensorArrayTier(-5)).toBe(SENSOR_ARRAY_MIN_TIER);
    });

    it('clamps values above max to tier 20', () => {
      expect(clampSensorArrayTier(21)).toBe(SENSOR_ARRAY_MAX_TIER);
      expect(clampSensorArrayTier(999)).toBe(SENSOR_ARRAY_MAX_TIER);
    });

    it('normalizes non-finite values to tier 1', () => {
      expect(clampSensorArrayTier(Number.NaN)).toBe(SENSOR_ARRAY_MIN_TIER);
      expect(clampSensorArrayTier(Number.POSITIVE_INFINITY)).toBe(SENSOR_ARRAY_MIN_TIER);
    });
  });

  describe('resolveSensorArrayCapabilities', () => {
    it('keeps tier 1 scan duration aligned with current baseline', () => {
      const capabilities = resolveSensorArrayCapabilities(1);

      expect(capabilities.tier).toBe(1);
      expect(capabilities.scanDurationMs).toBe(10_000);
      expect(capabilities.scanTickMs).toBe(100);
      expect(capabilities.scanDetailBand).toBe('basic');
    });

    it('resolves cap-tier values for tier 20', () => {
      const capabilities = resolveSensorArrayCapabilities(20);

      expect(capabilities.tier).toBe(20);
      expect(capabilities.scanDurationMs).toBe(2_400);
      expect(capabilities.scanTickMs).toBe(100);
      expect(capabilities.scanDetailBand).toBe('apex');
    });

    it('clamps out-of-range requests before resolving capabilities', () => {
      expect(resolveSensorArrayCapabilities(-2).tier).toBe(1);
      expect(resolveSensorArrayCapabilities(99).tier).toBe(20);
    });

    it('reduces scan duration as tier increases', () => {
      const tier5 = resolveSensorArrayCapabilities(5);
      const tier10 = resolveSensorArrayCapabilities(10);
      const tier15 = resolveSensorArrayCapabilities(15);

      expect(tier10.scanDurationMs).toBeLessThan(tier5.scanDurationMs);
      expect(tier15.scanDurationMs).toBeLessThan(tier10.scanDurationMs);
    });
  });

  describe('resolveSensorArrayTargetLockHoldMs', () => {
    it('tracks sensor-array scan duration by tier', () => {
      expect(resolveSensorArrayTargetLockHoldMs(1)).toBe(10_000);
      expect(resolveSensorArrayTargetLockHoldMs(20)).toBe(2_400);
      expect(resolveSensorArrayTargetLockHoldMs(5)).toBeLessThan(resolveSensorArrayTargetLockHoldMs(1));
    });
  });

  describe('resolveTractorBeamCapabilities', () => {
    it('keeps tier 1 tractor beam at the planned baseline', () => {
      const capabilities = resolveTractorBeamCapabilities(1);

      expect(capabilities.tier).toBe(1);
      expect(capabilities.maxRangeKm).toBe(10);
      expect(capabilities.pullDurationMs).toBe(10_000);
    });

    it('resolves cap-tier tractor beam values for tier 20', () => {
      const capabilities = resolveTractorBeamCapabilities(20);

      expect(capabilities.tier).toBe(20);
      expect(capabilities.maxRangeKm).toBe(25);
      expect(capabilities.pullDurationMs).toBe(1_200);
    });

    it('clamps out-of-range tractor beam requests before resolving capabilities', () => {
      expect(resolveTractorBeamCapabilities(-2).tier).toBe(1);
      expect(resolveTractorBeamCapabilities(99).tier).toBe(20);
    });

    it('increases range and reduces pull duration as tier increases', () => {
      const tier5 = resolveTractorBeamCapabilities(5);
      const tier10 = resolveTractorBeamCapabilities(10);
      const tier15 = resolveTractorBeamCapabilities(15);

      expect(tier10.maxRangeKm).toBeGreaterThan(tier5.maxRangeKm);
      expect(tier15.maxRangeKm).toBeGreaterThan(tier10.maxRangeKm);
      expect(tier10.pullDurationMs).toBeLessThan(tier5.pullDurationMs);
      expect(tier15.pullDurationMs).toBeLessThan(tier10.pullDurationMs);
    });
  });
});
