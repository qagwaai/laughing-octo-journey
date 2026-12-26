import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMockSessionService,
  createMockSocketService,
  type MockSessionService,
  type MockSocketService,
} from '../../../testing';
import { setActiveLocaleCode } from '../../i18n/locale';
import { MARKET_LIST_BY_LOCATION_REQUEST_EVENT, MARKET_LIST_BY_LOCATION_RESPONSE_EVENT } from '../../model/market-list';
import { SHIP_LIST_BY_OWNER_REQUEST_EVENT, SHIP_LIST_BY_OWNER_RESPONSE_EVENT } from '../../model/ship-list-by-owner';
import { SHIP_UPSERT_REQUEST_EVENT } from '../../model/ship-upsert';
import {
  SOLAR_SYSTEM_GET_REQUEST_EVENT,
  SOLAR_SYSTEM_GET_RESPONSE_EVENT,
  type ViewerBody,
} from '../../model/solar-system-get';
import { appLogger } from '../../services/logger';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';
import { ViewerTargetService } from '../../services/viewer-target.service';
import ViewerScenePage from './viewer-scene';

// Built at runtime so lint's no-script-url rule does not flag the fixture itself.
const SCRIPT_URL = ['javascript', 'alert(1)'].join(':');

function setup(navigationState?: Record<string, unknown>, queryParams?: Record<string, string>) {
  const socketService: MockSocketService = createMockSocketService();
  const sessionService: MockSessionService = createMockSessionService('test-session-key');

  const mockRouter = {
    getCurrentNavigation: () => (navigationState ? { extras: { state: navigationState } } : null),
    navigate: vi.fn().mockResolvedValue(true),
  };

  const solarSystemIdParam = navigationState?.['solarSystemId'] as string | undefined;
  const paramMapMock = {
    get: (key: string) => (key === 'solarSystemId' ? solarSystemIdParam || null : null),
  };

  const queryParamMapMock = {
    get: (key: string) => queryParams?.[key] ?? null,
  };

  const mockActivatedRoute = {
    paramMap: of(paramMapMock),
    queryParamMap: of(queryParamMapMock),
  };

  TestBed.configureTestingModule({
    imports: [ViewerScenePage],
    providers: [
      { provide: SocketService, useValue: socketService },
      { provide: SessionService, useValue: sessionService },
      { provide: Router, useValue: mockRouter },
      { provide: ActivatedRoute, useValue: mockActivatedRoute },
    ],
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
  });

  const fixture = TestBed.createComponent(ViewerScenePage);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, socketService };
}

describe('ViewerScenePage', () => {
  afterEach(() => setActiveLocaleCode('en'));

  it.each([
    { source: 'catalog radius', physicalCatalog: { meanRadiusKm: 6_371, estimatedDiameterM: 1 }, expected: '12,742,000.000' },
    { source: 'gameplay diameter', physical: { estimatedDiameterM: 4_000 }, expected: '4,000.000' },
    { source: 'unknown size', physicalCatalog: { radiusKm: 0 }, expected: null },
  ])('shows $source consistently in body facts and the inspector', ({ expected, physicalCatalog, physical }) => {
    const { component, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const body: ViewerBody = {
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
      physicalCatalog,
      physical,
    };
    component['bodies'].set([body]);
    component['isLoading'].set(false);
    component['onTargetBodyRequest'](body.id);
    component['inspectTarget']();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const facts = element.querySelector('[data-testid="viewer-body-facts"]');
    expect(facts).not.toBeNull();
    if (expected === null) {
      expect(facts?.textContent).not.toContain('Diameter');
    } else {
      expect(facts?.textContent).toContain(`Diameter (m): ${expected}`);
    }
    const diameterRow = Array.from(element.querySelectorAll('.viewer-detail-pane__row')).find(
      (row) => row.querySelector('.viewer-detail-pane__label')?.textContent?.trim() === 'Diameter (m)',
    );
    expect(diameterRow?.querySelector('.viewer-detail-pane__value')?.textContent?.trim()).toBe(expected ?? '—');
  });

  it.each([
    { localeCode: 'en', diameter: '462,328.203', orbit: '4,832,768.320' },
    { localeCode: 'it', diameter: '462.328,203', orbit: '4.832.768,320' },
  ])('formats diameter and orbit in $localeCode across facts and inspector', ({ localeCode, diameter, orbit }) => {
    setActiveLocaleCode(localeCode);
    const { component, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const body: ViewerBody = {
      id: 'moon',
      bodyType: 'moon',
      displayName: 'Moon',
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
      physicalCatalog: { estimatedDiameterM: 462_328.20332050323 },
      orbitalElements: {
        semiMajorAxisKm: 4_832_768.32044095,
        eccentricity: 0,
        inclinationDeg: 0,
        longitudeOfAscendingNodeDeg: 0,
        argumentOfPeriapsisDeg: 0,
        meanAnomalyAtEpochDeg: 0,
        orbitalPeriodSec: 1,
        epoch: '2026-01-01T00:00:00Z',
      },
    };
    component['bodies'].set([body]);
    component['isLoading'].set(false);
    component['onTargetBodyRequest'](body.id);
    component['inspectTarget']();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const facts = element.querySelector('[data-testid="viewer-body-facts"]');
    expect(facts?.textContent).toContain(diameter);
    expect(facts?.textContent).toContain(orbit);
    const inspector = element.querySelector('[data-testid="viewer-body-inspector"]');
    for (const [label, expected] of [['Diameter (m)', diameter], ['Semi-Major Axis (km)', orbit]]) {
      const row = Array.from(inspector?.querySelectorAll('.viewer-detail-pane__row') ?? []).find(
        (entry) => entry.querySelector('.viewer-detail-pane__label')?.textContent?.trim() === label,
      );
      expect(row?.querySelector('.viewer-detail-pane__value')?.textContent?.trim()).toBe(expected);
    }
    expect(body.physicalCatalog?.estimatedDiameterM).toBe(462_328.20332050323);
    expect(body.orbitalElements?.semiMajorAxisKm).toBe(4_832_768.32044095);
  });

  const filterBodies = [
    { id: 'sun', bodyType: 'star', displayName: 'Sun' },
    { id: 'earth', bodyType: 'planet', displayName: 'Earth' },
    { id: 'rock', bodyType: 'asteroid', displayName: 'Rock' },
    { id: 'comet', bodyType: 'comet', displayName: 'Comet' },
  ].map((body) => ({
    ...body,
    spatial: { solarSystemId: 'sol', frame: 'barycentric' as const, positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
  }));

  it.each([
    { scenario: 'empty response', bodies: [] },
    { scenario: 'other discovered groups', bodies: filterBodies.filter((body) => body.bodyType !== 'asteroid') },
  ])(
    'uses unchecked asteroid and comet defaults with $scenario',
    ({ bodies }) => {
      const { component, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
      component['bodies'].set(bodies);
      component['ships'].set([]);
      component['isLoading'].set(false);
      fixture.detectChanges();
      const checkboxes: NodeListOf<HTMLInputElement> =
        fixture.nativeElement.querySelectorAll('[data-testid="viewer-group-asteroids"]');
      expect(checkboxes).toHaveLength(1);
      expect(checkboxes[0].checked).toBe(false);
      expect(component['itemGroups']()).toEqual(
        bodies.length ? ['asteroids', 'comet', 'planets', 'stars'] : ['asteroids'],
      );
      if (bodies.some((body) => body.bodyType === 'comet')) {
        const cometCheckbox: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="viewer-group-comet"]');
        expect(cometCheckbox.checked).toBe(false);
      }
      expect(component['sceneInputs']().bodies.map((body) => body.id)).toEqual(
        bodies.filter((body) => body.bodyType !== 'comet' && body.bodyType !== 'asteroid').map((body) => body.id),
      );
    },
  );

  it('discovers controls from unfiltered data and excludes asteroids until selected', () => {
    const { component, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    component['bodies'].set(filterBodies);
    component['isLoading'].set(false);
    fixture.detectChanges();
    const asteroidCheckbox: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="viewer-group-asteroids"]');
    expect(asteroidCheckbox).not.toBeNull();
    expect(asteroidCheckbox.checked).toBe(false);
    expect(component['itemGroups']()).toEqual(['asteroids', 'comet', 'planets', 'stars']);
    const cometCheckbox: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="viewer-group-comet"]');
    expect(cometCheckbox).not.toBeNull();
    expect(cometCheckbox.checked).toBe(false);
    expect(component['sceneInputs']().bodies.map((body) => body.id)).toEqual(['sun', 'earth']);
    cometCheckbox.click();
    fixture.detectChanges();
    expect(component['sceneInputs']().bodies.map((body) => body.id)).toContain('comet');
    asteroidCheckbox.click();
    fixture.detectChanges();
    expect(component['sceneInputs']().bodies.map((body) => body.id)).toContain('rock');
    component['setGroupIncluded']('planets', false);
    expect(component['sceneInputs']().bodies.map((body) => body.id)).not.toContain('earth');
    expect(component['itemGroups']()).toContain('planets');
    expect(component['bodies']()).toBe(filterBodies);
  });

  it('discovers late-arriving groups and filters ships without affecting source data or QA modes', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    component['bodies'].set(filterBodies);
    component['setGroupIncluded']('comet', false);
    component['ships'].set([{
      id: 'ship-1',
      name: 'Scout',
      model: 'scout',
      tier: 1,
      spatial: filterBodies[0].spatial,
    }]);
    component['bodies'].update((bodies) => [...bodies, { ...filterBodies[0], id: 'debris', bodyType: 'debris' }]);
    expect(component['itemGroups']()).toContain('debris');
    expect(component['itemGroups']()).toContain('ships');
    expect(component['isGroupIncluded']('debris')).toBe(true);
    component['setGroupIncluded']('ships', false);
    component['forceHeroMode'].set(false);
    expect(component['sceneInputs']().ships).toEqual([]);
    expect(component['ships']()).toHaveLength(1);
    expect(component['sceneInputs']().bodies.map((body) => body.id)).toEqual(['sun', 'earth', 'debris']);
    component['setGroupIncluded']('ships', true);
    expect(component['sceneInputs']().ships).toHaveLength(1);
  });

  it('clears hover, inspection, focus and target when their group is excluded', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    component['bodies'].set(filterBodies);
    component['onTargetBodyRequest']('earth');
    component['inspectTarget']();
    component['onHoveredBodyChange'](filterBodies[1]);
    component['onFocusedPlanetChange'](filterBodies[1]);
    component['setGroupIncluded']('planets', false);
    expect(component['targetBody']()).toBeNull();
    expect(component['inspectedBody']()).toBeNull();
    expect(component['labeledBody']()).toBeNull();
    expect(component['focusedPlanet']()).toBeNull();
    expect(TestBed.inject(ViewerTargetService).targetBodyId()).toBeNull();
  });

  it('shares group visibility state across viewer instances', () => {
    const { component, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    expect(component['isGroupIncluded']('comet')).toBe(false);
    component['setGroupIncluded']('asteroids', true);
    component['setGroupIncluded']('planets', false);
    fixture.destroy();
    const fresh = TestBed.createComponent(ViewerScenePage).componentInstance;
    expect(fresh['isGroupIncluded']('asteroids')).toBe(true);
    expect(fresh['isGroupIncluded']('comet')).toBe(false);
    expect(fresh['isGroupIncluded']('planets')).toBe(false);
  });

  it('preserves selection and focus in groups that remain included', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    component['bodies'].set(filterBodies);
    component['onTargetBodyRequest']('earth');
    component['inspectTarget']();
    component['onHoveredBodyChange'](filterBodies[1]);
    component['onFocusedPlanetChange'](filterBodies[1]);
    component['setGroupIncluded']('comet', false);
    expect(component['targetBody']()?.id).toBe('earth');
    expect(component['inspectedBody']()?.id).toBe('earth');
    expect(component['labeledBody']()?.id).toBe('earth');
    expect(component['focusedPlanet']()?.id).toBe('earth');
  });

  it('uses descriptor domains for dynamic groups and preserves their controls while excluded', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const gate = {
      ...filterBodies[0],
      id: 'gate',
      bodyType: 'station',
      externalObjectDescriptor: {
        descriptorId: 'gate-descriptor',
        schemaVersion: 'sw-13-m0-v1' as const,
        domain: 'gates' as const,
        objectFamily: 'ring-gate',
        roleCue: 'navigation',
        factionCue: 'neutral',
        fallbackTier: 'hero' as const,
        displayLabel: 'Gate',
        silhouetteProfile: 'ring',
        materialProfile: 'infrastructure',
        emissiveProfile: 'navigation',
      },
    };
    component['bodies'].set([gate]);
    expect(component['itemGroups']()).toEqual(['asteroids', 'gates']);
    component['setGroupIncluded']('gates', false);
    expect(component['sceneInputs']().bodies).toEqual([]);
    expect(component['itemGroups']()).toEqual(['asteroids', 'gates']);
    component['setGroupIncluded']('gates', true);
    expect(component['sceneInputs']().bodies[0].id).toBe('gate');
  });

  it.each(['dwarf-planet', 'tno', 'comet'] as const)(
    'inspects a %s and opens its existing body close-up',
    async (bodyType) => {
      vi.useFakeTimers();
      try {
        const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
        const body = {
          id: `test-${bodyType}`,
          bodyType,
          displayName: `Test ${bodyType}`,
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
        };
        component['bodies'].set([body]);
        if (bodyType === 'comet') component['setGroupIncluded']('comet', true);
        component['onTargetBodyRequest'](body.id);
        component['inspectTarget']();
        expect(component['inspectedBody']()).toBe(body);
        expect(component['canOpenCloseup'](body)).toBe(true);
        component['openInspectedCloseup'](body);
        await vi.advanceTimersByTimeAsync(150);
        expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
          [{ outlets: { right: ['planet-view', 'sol', body.id] } }],
          expect.anything(),
        );
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('offers close-ups only for planets, moons, and registered stations and opens the inspected body', async () => {
    vi.useFakeTimers();
    try {
      const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
      const earth = {
        id: 'earth',
        bodyType: 'planet',
        displayName: 'Earth',
        spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
      };
      const station = { ...earth, id: 'sol-mars-orbit', bodyType: 'station' };
      const generic = { ...station, id: 'another-station' };
      expect(component['canOpenCloseup'](earth)).toBe(true);
      expect(component['canOpenCloseup']({ ...earth, bodyType: 'moon' })).toBe(true);
      expect(component['canOpenCloseup'](station)).toBe(true);
      expect(component['canOpenCloseup'](generic)).toBe(false);
      expect(component['canOpenCloseup']({ ...earth, bodyType: 'star' })).toBe(false);
      expect(component['canOpenCloseup']({ ...earth, bodyType: 'asteroid' })).toBe(false);
      component['bodies'].set([earth, station]);
      component['onTargetBodyRequest'](earth.id);
      component['inspectTarget']();
      component['onTargetBodyRequest'](station.id);
      component['openInspectedCloseup'](component['inspectedBody']()!);
      await vi.advanceTimersByTimeAsync(150);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [{ outlets: { right: ['planet-view', 'sol', earth.id] } }],
        expect.anything(),
      );
      component['openInspectedCloseup'](station);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [{ outlets: { right: ['station-view', 'sol', station.id] } }],
        expect.anything(),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps inspection independent of hover and target changes, and resolves live body data', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const targets = TestBed.inject(ViewerTargetService);
    const earth = {
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
    };
    const mars = { ...earth, id: 'mars', displayName: 'Mars' };
    component['bodies'].set([earth, mars]);
    component['inspectTarget']();
    expect(component['inspectedBody']()).toBeNull();
    targets.target('earth');
    component['inspectTarget']();
    component['onHoveredBodyChange'](mars);
    component['onHoveredBodyChange'](null);
    component['onTargetBodyRequest']('mars');
    expect(targets.targetBodyId()).toBe('mars');
    expect(component['inspectedBody']()?.id).toBe('earth');
    component['bodies'].set([{ ...earth, displayName: 'Updated Earth' }, mars]);
    expect(component['inspectedBody']()?.displayName).toBe('Updated Earth');
    component['inspectTarget']();
    expect(component['inspectedBody']()?.id).toBe('mars');
    component['closeInspector']();
    expect(component['inspectedBody']()).toBeNull();
    expect(targets.targetBodyId()).toBe('mars');
    component['inspectTarget']();
    component['bodies'].set([]);
    expect(component['inspectedBody']()).toBeNull();
  });

  it('defaults to proportional distances and toggles modes without changing canonical data or target', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const targets = TestBed.inject(ViewerTargetService);
    const source = component['bodies']();
    expect(component['distanceMode']()).toBe('proportional');
    expect(component['zoomLevel']()).toBe(100);
    targets.target('earth');
    component['onZoomChange'](42);
    component.toggleDistanceMode();
    expect(component['distanceMode']()).toBe('compressed');
    expect(targets.targetBodyId()).toBe('earth');
    expect(component['zoomLevel']()).toBe(42);
    component.toggleDistanceMode();
    expect(component['distanceMode']()).toBe('proportional');
    expect(component['bodies']()).toBe(source);
  });
  it('enables viewer QA force-hero defaults in dev builds', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    expect(component['isDevBuild']).toBe(true);
    expect(component['viewerQaEnabled']()).toBe(true);
    expect(component['forceHeroMode']()).toBe(true);
    expect(component['showEffectiveRenderProfile']()).toBe(true);
  });

  it('applies URL override query params for QA toggles', () => {
    const { component } = setup(
      { playerName: 'Pioneer', solarSystemId: 'sol' },
      { viewerQa: '1', forceHero: '0', showRenderProfile: '0' },
    );

    expect(component['viewerQaEnabled']()).toBe(true);
    expect(component['forceHeroMode']()).toBe(false);
    expect(component['showEffectiveRenderProfile']()).toBe(false);
  });

  it('shows the empty state when no system was provided in navigation state', () => {
    const { component } = setup();
    expect(component['hasSystem']()).toBe(false);
    expect(component['bodies']()).toEqual([]);
  });

  it('sets missing-session scene error when loadSystem runs without solar system id', () => {
    const { component } = setup();

    component['loadSystem']();

    expect(component['sceneError']()).toContain('missing-session');
  });

  it('emits solar-system-get-request when a system id is provided', () => {
    const { socketService } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    expect(socketService.emittedEvents[0]?.event).toBe(SOLAR_SYSTEM_GET_REQUEST_EVENT);
    expect(socketService.emittedEvents[0]?.data).toEqual(
      expect.objectContaining({ playerName: 'Pioneer', sessionKey: 'test-session-key', solarSystemId: 'sol' }),
    );
  });

  it('populates bodies on a successful response', () => {
    const { component, socketService, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    const getRequest = socketService.emittedEvents.find((entry) => entry.event === SOLAR_SYSTEM_GET_REQUEST_EVENT)
      ?.data as {
      correlationId?: string;
      requestIdentity?: unknown;
    };

    socketService.triggerEvent(SOLAR_SYSTEM_GET_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: getRequest?.correlationId,
      requestIdentity: getRequest?.requestIdentity,
      solarSystemId: 'sol',
      stars: [
        {
          id: 'sol-star',
          bodyType: 'star',
          surfaceArchetype: 'star',
          state: 'unscanned',
          displayName: 'Sol',
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 0, y: 0, z: 0 }, epochMs: 0 },
          luminositySolar: 1,
          visualization: { colorHex: '#ffe680' },
        },
      ],
      bodies: [
        {
          id: 'earth',
          bodyType: 'planet',
          surfaceArchetype: 'ocean',
          state: 'unscanned',
          displayName: 'Earth',
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1.5e8, y: 0, z: 0 }, epochMs: 0 },
          visualization: { colorHex: '#3399ff' },
          physicalCatalog: { estimatedDiameterM: 12_742_000 },
        },
      ],
    });
    fixture.detectChanges();

    expect(component['bodies']().length).toBe(2);
    expect(component['isLoading']()).toBe(false);
    expect(component['sceneError']()).toBeNull();
  });

  it('hydrates market stations from market-list-by-location when solar-system-get has none', () => {
    const { component, socketService, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    const getRequest = socketService.emittedEvents.find((entry) => entry.event === SOLAR_SYSTEM_GET_REQUEST_EVENT)
      ?.data as {
      correlationId?: string;
      requestIdentity?: unknown;
    };

    socketService.triggerEvent(SOLAR_SYSTEM_GET_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: getRequest?.correlationId,
      requestIdentity: getRequest?.requestIdentity,
      solarSystemId: 'sol',
      stars: [
        {
          id: 'sol-star',
          bodyType: 'star',
          surfaceArchetype: 'star',
          state: 'unscanned',
          displayName: 'Sol',
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 0, y: 0, z: 0 }, epochMs: 0 },
        },
      ],
      bodies: [
        {
          id: 'earth',
          bodyType: 'planet',
          surfaceArchetype: 'ocean',
          state: 'unscanned',
          displayName: 'Earth',
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 1.5e8, y: 0, z: 0 }, epochMs: 0 },
        },
      ],
    });
    fixture.detectChanges();

    expect(socketService.emittedEvents.some((entry) => entry.event === MARKET_LIST_BY_LOCATION_REQUEST_EVENT)).toBe(
      true,
    );

    socketService.triggerEvent(MARKET_LIST_BY_LOCATION_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      solarSystemId: 'sol',
      markets: [
        {
          marketId: 'sol-ceres-exchange',
          solarSystemId: 'sol',
          marketName: 'Ceres Exchange',
          siteType: 'station',
          siteName: 'Ceres Exchange Station',
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 4.2e8, y: 0, z: 0 }, epochMs: 0 },
          priceMultiplier: 1,
          driftPercentPerHour: 0,
          restockIntervalMinutes: 15,
          trajectory: {
            kind: 'orbital-elements',
            orbit: {
              anchorBodyId: 'sol-star',
              semiMajorAxisKm: 4.2e8,
              eccentricity: 0.08,
              inclinationDeg: 2.2,
              longitudeOfAscendingNodeDeg: 45,
              argumentOfPeriapsisDeg: 70,
              meanAnomalyAtEpochDeg: 130,
              orbitalPeriodSec: 16873920,
              epoch: '2026-05-11T00:00:00.000Z',
            },
          },
        },
      ],
    });
    fixture.detectChanges();

    const marketBody = component['bodies']().find((body) => body.id === 'sol-ceres-exchange');
    expect(marketBody).toEqual(
      expect.objectContaining({
        bodyType: 'station',
        stationKind: 'market',
        displayName: 'Ceres Exchange Station',
      }),
    );
  });

  it('reports an error when the response indicates failure', () => {
    const { component, socketService } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    const getRequest = socketService.emittedEvents.find((entry) => entry.event === SOLAR_SYSTEM_GET_REQUEST_EVENT)
      ?.data as {
      correlationId?: string;
      requestIdentity?: unknown;
    };

    socketService.triggerEvent(SOLAR_SYSTEM_GET_RESPONSE_EVENT, {
      success: false,
      message: 'not-found',
      correlationId: getRequest?.correlationId,
      requestIdentity: getRequest?.requestIdentity,
      solarSystemId: 'sol',
      bodies: [],
    });

    expect(component['sceneError']()).toContain('not-found');
  });

  it('navigates to planet-view route when planet focus transition is requested', async () => {
    vi.useFakeTimers();
    const { component, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const router = TestBed.inject(Router);

    component['bodies'].set([
      {
        id: 'earth',
        bodyType: 'planet',
        displayName: 'Earth',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1.5e8, y: 0, z: 0 }, epochMs: 0 },
      },
    ]);
    fixture.detectChanges();

    component['onPlanetViewRequest']({
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1.5e8, y: 0, z: 0 }, epochMs: 0 },
    });

    expect(component['isPlanetTransitioning']()).toBe(true);
    await vi.advanceTimersByTimeAsync(150);

    expect((router as unknown as { navigate: ReturnType<typeof vi.fn> }).navigate).toHaveBeenCalledWith(
      [{ outlets: { right: ['planet-view', 'sol', 'earth'] } }],
      expect.objectContaining({
        preserveFragment: true,
        state: expect.objectContaining({ playerName: 'Pioneer' }),
      }),
    );
    vi.useRealTimers();
  });

  it.each([
    { outcome: 'cancelled', result: false, log: 'warn' },
    { outcome: 'rejected', result: new Error('navigation failed'), log: 'error' },
  ] as const)('reports $outcome planet navigation and permits another attempt', async ({ result, log }) => {
    vi.useFakeTimers();
    try {
      const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
      const router = TestBed.inject(Router);
      const navigate = router.navigate as ReturnType<typeof vi.fn>;
      const logger = vi.spyOn(appLogger, log).mockImplementation(() => {});
      if (result instanceof Error) {
        navigate.mockRejectedValueOnce(result);
      } else {
        navigate.mockResolvedValueOnce(result);
      }
      const earth = {
        id: 'earth',
        bodyType: 'planet',
        displayName: 'Earth',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
      };

      component['onPlanetViewRequest'](earth);
      await vi.advanceTimersByTimeAsync(150);

      expect(component['isPlanetTransitioning']()).toBe(false);
      expect(logger).toHaveBeenCalledWith(expect.stringContaining('Planet view navigation'), expect.any(Object));
      component['onPlanetViewRequest'](earth);
      await vi.advanceTimersByTimeAsync(150);
      expect(navigate).toHaveBeenCalledTimes(2);
      logger.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clamps stellar viewer zoom input into the expected range', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    component['onZoomChange'](-10);
    expect(component['zoomLevel']()).toBe(0);

    component['onZoomChange'](135);
    expect(component['zoomLevel']()).toBe(100);

    component['onZoomChange']('42');
    expect(component['zoomLevel']()).toBe(42);
    expect(component['zoomPercent']()).toBe(42);
  });

  it('ignores non-finite zoom input values', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    component['onZoomChange']('not-a-number');
    component['onZoomChange'](Number.POSITIVE_INFINITY);

    expect(component['zoomLevel']()).toBe(100);
  });

  it('does not overwrite ships with invalid spatial and reports unknown position', () => {
    const { component, socketService, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const sessionService = TestBed.inject(SessionService) as unknown as MockSessionService;
    sessionService.setActiveCharacter({ id: 'char-1', characterName: 'Nova', level: 5 });

    (socketService as unknown as { upsertShip: ReturnType<typeof vi.fn> }).upsertShip = vi.fn();

    const getRequest = socketService.emittedEvents.find((entry) => entry.event === SOLAR_SYSTEM_GET_REQUEST_EVENT)
      ?.data as {
      correlationId?: string;
      requestIdentity?: unknown;
    };

    socketService.triggerEvent(SOLAR_SYSTEM_GET_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: getRequest?.correlationId,
      requestIdentity: getRequest?.requestIdentity,
      solarSystemId: 'sol',
      stars: [],
      bodies: [],
    });
    fixture.detectChanges();

    expect(socketService.emittedEvents.some((entry) => entry.event === SHIP_LIST_BY_OWNER_REQUEST_EVENT)).toBe(true);

    const shipListRequest = socketService.emittedEvents.find(
      (entry) => entry.event === SHIP_LIST_BY_OWNER_REQUEST_EVENT,
    )?.data as {
      correlationId?: string;
      requestIdentity?: unknown;
    };

    socketService.triggerEvent(SHIP_LIST_BY_OWNER_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: shipListRequest?.correlationId,
      requestIdentity: shipListRequest?.requestIdentity,
      owner: { ownerType: 'player-character', playerId: 'p-1', characterId: 'char-1', npcId: null, factionId: null },
      ships: [
        {
          id: 'ship-broken',
          name: 'Wraith',
          model: 'Scavenger Pod',
          tier: 1,
          status: 'ACTIVE',
          spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 0, y: 0, z: 0 }, epochMs: 0 },
        },
      ],
    });
    fixture.detectChanges();

    const upsertShipSpy = (socketService as unknown as { upsertShip: ReturnType<typeof vi.fn> }).upsertShip;
    expect(upsertShipSpy).not.toHaveBeenCalled();
    // Ship is still surfaced to the viewer so the unknown-spatial fallback can render it.
    expect(component['ships']().some((s) => s.id === 'ship-broken')).toBe(true);
    expect(component['hasUnknownSpatialShip']()).toBe(true);
  });

  it('does not lazy-repair ships that already have valid spatial', () => {
    const { socketService, fixture } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const sessionService = TestBed.inject(SessionService) as unknown as MockSessionService;
    sessionService.setActiveCharacter({ id: 'char-1', characterName: 'Nova', level: 5 });
    (socketService as unknown as { upsertShip: ReturnType<typeof vi.fn> }).upsertShip = vi.fn();

    const getRequest = socketService.emittedEvents.find((entry) => entry.event === SOLAR_SYSTEM_GET_REQUEST_EVENT)
      ?.data as {
      correlationId?: string;
      requestIdentity?: unknown;
    };

    socketService.triggerEvent(SOLAR_SYSTEM_GET_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: getRequest?.correlationId,
      requestIdentity: getRequest?.requestIdentity,
      solarSystemId: 'sol',
      stars: [],
      bodies: [],
    });
    fixture.detectChanges();

    socketService.triggerEvent(SHIP_LIST_BY_OWNER_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      owner: { ownerType: 'player-character', playerId: 'p-1', characterId: 'char-1', npcId: null, factionId: null },
      ships: [
        {
          id: 'ship-ok',
          name: 'Nomad',
          model: 'Scavenger Pod',
          tier: 1,
          status: 'ACTIVE',
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 3.5e8, y: 0, z: 0 },
            epochMs: 1700000000000,
          },
        },
      ],
    });
    fixture.detectChanges();

    expect((socketService as unknown as { upsertShip: ReturnType<typeof vi.fn> }).upsertShip).not.toHaveBeenCalled();
    expect(socketService.emittedEvents.some((entry) => entry.event === SHIP_UPSERT_REQUEST_EVENT)).toBe(false);
  });

  it('ignores wheel zoom input when no system is loaded', () => {
    const { component } = setup();
    const preventDefault = vi.fn();

    component['onWheel']({ deltaY: 100, deltaMode: 0, preventDefault } as unknown as WheelEvent);

    expect(component['zoomLevel']()).toBe(100);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it('applies wheel zoom when a system is loaded', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const preventDefault = vi.fn();

    component['onWheel']({ deltaY: -100, deltaMode: 0, preventDefault } as unknown as WheelEvent);

    expect(preventDefault).toHaveBeenCalled();
    expect(component['zoomLevel']()).toBeLessThan(100);
  });

  it('ignores zoom input events when target is not an input element', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    component['onZoomInput']({ target: {} } as unknown as Event);

    expect(component['zoomLevel']()).toBe(100);
  });

  it('always suppresses zoom context menu interactions', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    component['onZoomContextMenu']({ preventDefault, stopPropagation } as unknown as MouseEvent);

    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
  });

  it('blocks right-click interactions on zoom controls only for secondary button', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    component['onZoomPointerDown']({ button: 0, preventDefault, stopPropagation } as unknown as PointerEvent);
    component['onZoomPointerDown']({ button: 2, preventDefault, stopPropagation } as unknown as PointerEvent);

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });

  it('blocks right-button pointer up and mouse up interactions', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    component['onZoomPointerUp']({ button: 2, preventDefault, stopPropagation } as unknown as PointerEvent);
    component['onZoomMouseUp']({ button: 2, preventDefault, stopPropagation } as unknown as MouseEvent);

    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(stopPropagation).toHaveBeenCalledTimes(2);
  });

  it('does not block non-right button pointer and mouse interactions', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    component['onZoomPointerUp']({ button: 0, preventDefault, stopPropagation } as unknown as PointerEvent);
    component['onZoomMouseDown']({ button: 0, preventDefault, stopPropagation } as unknown as MouseEvent);
    component['onZoomMouseUp']({ button: 0, preventDefault, stopPropagation } as unknown as MouseEvent);
    component['onZoomAuxClick']({ button: 0, preventDefault, stopPropagation } as unknown as MouseEvent);

    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });

  it('updates hovered and focused body signals from scene callbacks', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const earth = {
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
    } as any;

    component['onHoveredBodyChange'](earth);
    component['onFocusedPlanetChange'](earth);

    expect(component['hoveredBody']()).toBe(earth);
    expect(component['focusedPlanet']()).toBe(earth);
  });

  it('feeds target and active ship ids into scene inputs', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const sessionService = TestBed.inject(SessionService) as unknown as MockSessionService;
    const viewerTargetService = TestBed.inject(ViewerTargetService);

    sessionService.setActiveShip({
      id: 'ship-active-1',
      name: 'Scout',
      model: 'Scavenger Pod',
      tier: 1,
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 2, y: 0, z: 0 }, epochMs: 0 },
    } as any);
    viewerTargetService.target('earth');

    const inputs = component['sceneInputs']();
    expect(inputs.targetBodyId).toBe('earth');
    expect(inputs.activeShipId).toBe('ship-active-1');
  });

  it('blocks right-button mouse down and auxclick interactions', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    component['onZoomMouseDown']({ button: 2, preventDefault, stopPropagation } as unknown as MouseEvent);
    component['onZoomAuxClick']({ button: 2, preventDefault, stopPropagation } as unknown as MouseEvent);

    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(stopPropagation).toHaveBeenCalledTimes(2);
  });

  it('does not start planet transition when already transitioning', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const router = TestBed.inject(Router);
    component['isPlanetTransitioning'].set(true);

    component['onPlanetViewRequest']({
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
    });

    expect((router as unknown as { navigate: ReturnType<typeof vi.fn> }).navigate).not.toHaveBeenCalled();
  });

  it('cancels pending transition timer on destroy', async () => {
    vi.useFakeTimers();
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const router = TestBed.inject(Router);

    component['onPlanetViewRequest']({
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
    });

    component.ngOnDestroy();
    await vi.advanceTimersByTimeAsync(200);

    expect((router as unknown as { navigate: ReturnType<typeof vi.fn> }).navigate).not.toHaveBeenCalled();
    expect(component['planetTransitionTimer']).toBeNull();
    vi.useRealTimers();
  });

  it('maps effective scene bodies to force-hero descriptors when QA mode is enabled', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    component['bodies'].set([
      {
        id: 'body-asteroid',
        bodyType: 'asteroid',
        displayName: 'A-01',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
      },
      {
        id: 'body-debris',
        bodyType: 'debris',
        displayName: 'Debris-01',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 2, y: 0, z: 0 }, epochMs: 0 },
      },
      {
        id: 'body-gate',
        bodyType: 'jump-gate',
        displayName: 'Gate-01',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 3, y: 0, z: 0 }, epochMs: 0 },
      },
      {
        id: 'body-station',
        bodyType: 'station',
        displayName: 'Station-01',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 4, y: 0, z: 0 }, epochMs: 0 },
      },
      {
        id: 'body-planet',
        bodyType: 'planet',
        displayName: 'Planet-01',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 5, y: 0, z: 0 }, epochMs: 0 },
      },
    ] as any);

    const effective = component['effectiveSceneBodies']();
    expect(effective.find((b) => b.id === 'body-asteroid')?.externalObjectDescriptor?.domain).toBe('asteroids');
    expect(effective.find((b) => b.id === 'body-debris')?.externalObjectDescriptor?.domain).toBe('debris');
    expect(effective.find((b) => b.id === 'body-gate')?.externalObjectDescriptor?.domain).toBe('gates');
    expect(effective.find((b) => b.id === 'body-station')?.externalObjectDescriptor?.domain).toBe('stations');
    expect(effective.find((b) => b.id === 'body-planet')?.externalObjectDescriptor).toBeUndefined();
  });

  it('maps effective scene ships to hero descriptors and infers family for descriptor-less ships', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    component['ships'].set([
      {
        id: 'ship-existing',
        name: 'Existing Ship',
        model: 'Scavenger Pod',
        tier: 1,
        status: 'ACTIVE',
        externalObjectDescriptor: {
          descriptorId: 'existing-descriptor',
          schemaVersion: 'sw-13-m0-v1',
          domain: 'ships',
          objectFamily: 'scout',
          roleCue: 'default',
          factionCue: 'neutral',
          fallbackTier: 'minimal',
          displayLabel: 'Existing Ship',
          silhouetteProfile: 'default',
          materialProfile: 'default',
          emissiveProfile: 'default',
        },
      },
      {
        id: 'ship-inferred',
        name: 'War Pike',
        model: 'Heavy Frigate',
        tier: 2,
        status: 'ACTIVE',
      },
    ] as any);

    const effective = component['effectiveSceneShips']();
    expect(effective.find((s) => s.id === 'ship-existing')?.externalObjectDescriptor?.fallbackTier).toBe('hero');
    expect(effective.find((s) => s.id === 'ship-inferred')?.externalObjectDescriptor).toEqual(
      expect.objectContaining({ domain: 'ships', objectFamily: 'frigate', fallbackTier: 'hero' }),
    );
  });

  it('targets a distant NPC at its supplied position without adding it to the owned fleet', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    const encounter = {
      id: 'npc-ship', name: 'Unidentified mining ship', model: 'Mining Skiff', tier: 1,
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 399999991, y: 1.4, z: 5.5 }, epochMs: 1 },
    } as const;
    vi.spyOn(component['discovery'], 'shipsIn').mockReturnValue([encounter]);
    component['forceHeroMode'].set(false);
    component['ships'].set([]);
    TestBed.inject(ViewerTargetService).target(encounter.id);
    expect(component['sceneInputs']()).toMatchObject({ ships: [encounter], targetBodyId: encounter.id });
    expect(component['sceneInputs']().activeShipId).not.toBe(encounter.id);
    expect(component['ships']()).toEqual([]);
  });

  it('keeps original scene bodies and ships when QA mode is disabled', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });
    component['viewerQaEnabled'].set(false);
    component['forceHeroMode'].set(true);

    const bodies = [
      {
        id: 'body-1',
        bodyType: 'asteroid',
        displayName: 'Asteroid-1',
        spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
      },
    ] as any;
    const ships = [{ id: 'ship-1', model: 'Scavenger Pod' }] as any;

    component['bodies'].set(bodies);
    component['ships'].set(ships);

    expect(component['effectiveSceneBodies']()).toBe(bodies);
    expect(component['effectiveSceneShips']()).toBe(ships);
  });

  it('ignores QA toggle events for non-input targets and applies input checkbox state', () => {
    const { component } = setup({ playerName: 'Pioneer', solarSystemId: 'sol' });

    component['onViewerQaToggle']({ target: {} } as unknown as Event);
    component['onForceHeroToggle']({ target: {} } as unknown as Event);
    component['onShowRenderProfileToggle']({ target: {} } as unknown as Event);

    expect(component['viewerQaEnabled']()).toBe(true);
    expect(component['forceHeroMode']()).toBe(true);
    expect(component['showEffectiveRenderProfile']()).toBe(true);

    const viewerQaInput = document.createElement('input');
    viewerQaInput.type = 'checkbox';
    viewerQaInput.checked = false;
    component['onViewerQaToggle']({ target: viewerQaInput } as unknown as Event);

    const forceHeroInput = document.createElement('input');
    forceHeroInput.type = 'checkbox';
    forceHeroInput.checked = false;
    component['onForceHeroToggle']({ target: forceHeroInput } as unknown as Event);

    const profileInput = document.createElement('input');
    profileInput.type = 'checkbox';
    profileInput.checked = false;
    component['onShowRenderProfileToggle']({ target: profileInput } as unknown as Event);

    expect(component['viewerQaEnabled']()).toBe(false);
    expect(component['forceHeroMode']()).toBe(false);
    expect(component['showEffectiveRenderProfile']()).toBe(false);
  });

  it('does not start planet transition when solar system id is missing', async () => {
    vi.useFakeTimers();
    const { component } = setup();
    const router = TestBed.inject(Router);

    component['onPlanetViewRequest']({
      id: 'earth',
      bodyType: 'planet',
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'icrs', positionKm: { x: 1, y: 0, z: 0 }, epochMs: 0 },
    });
    await vi.advanceTimersByTimeAsync(160);

    expect(component['isPlanetTransitioning']()).toBe(false);
    expect((router as unknown as { navigate: ReturnType<typeof vi.fn> }).navigate).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  describe('data attribution', () => {
    const spatial = {
      solarSystemId: 'exo-55-cnc',
      frame: 'barycentric' as const,
      positionKm: { x: 1, y: 0, z: 0 },
      epochMs: 0,
    };
    const exoSystem = {
      id: 'exo-55-cnc',
      displayName: '55 Cancri',
      source: 'exoplanet-catalog' as const,
      catalogSnapshotDate: '2026-11-01',
    };
    const references = Array.from({ length: 7 }, (_, i) => ({
      label: i === 3 ? '<b>Unsafe</b>' : `Ref ${i}`,
      url: i === 3 ? SCRIPT_URL : `https://example.org/${i}`,
    }));

    function setupSystem(solarSystem: Record<string, unknown>) {
      const result = setup({ playerName: 'Pioneer', solarSystemId: solarSystem['id'], solarSystem });
      result.component['bodies'].set([
        { id: 'exo-55-cnc-b', bodyType: 'planet', displayName: '55 Cnc b', spatial, discovery: { references } },
        { id: 'exo-55-cnc-c', bodyType: 'planet', displayName: '55 Cnc c', spatial },
      ] as never);
      result.component['isLoading'].set(false);
      result.fixture.detectChanges();
      return result;
    }

    const query = (fixture: { nativeElement: HTMLElement }, testId: string) =>
      fixture.nativeElement.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

    it('shows exoplanet credits, limitations and the snapshot date in a collapsed About section', () => {
      const { fixture } = setupSystem(exoSystem);
      expect(query(fixture, 'viewer-data-as-of')?.textContent).toContain('2026-11-01');
      const about = query(fixture, 'viewer-about-data') as HTMLDetailsElement;
      expect(about.open).toBe(false);
      expect(about.dataset['creditContext']).toBe('exoplanet');
      const creditIds = Array.from(about.querySelectorAll('[data-credit-id]')).map((el) =>
        el.getAttribute('data-credit-id'),
      );
      expect(creditIds).toEqual(expect.arrayContaining(['A1', 'A8']));
      expect(creditIds).not.toContain('A10');
      expect(creditIds).not.toContain('S1');
      expect(query(fixture, 'viewer-data-limitations')?.querySelectorAll('li')).toHaveLength(7);
      expect(query(fixture, 'viewer-estimated-explanation')).not.toBeNull();
    });

    it('shows Sol credits without a snapshot date when the server sends none', () => {
      const { fixture } = setupSystem({ id: 'sol', displayName: 'Sol', source: 'curated' });
      expect(query(fixture, 'viewer-data-as-of')).toBeNull();
      const about = query(fixture, 'viewer-about-data') as HTMLElement;
      expect(about.dataset['creditContext']).toBe('sol');
      expect(about.querySelector('[data-credit-id="S1"]')).not.toBeNull();
      expect(about.querySelector('[data-credit-id="A1"]')).toBeNull();
    });

    it('renders discovery-first references safely and collapses long lists', () => {
      const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
      const { component, fixture } = setupSystem(exoSystem);
      component['inspectedBodyId'].set('exo-55-cnc-b');
      fixture.detectChanges();

      const section = query(fixture, 'viewer-inspector-references') as HTMLElement;
      expect(section).not.toBeNull();
      let items = section.querySelectorAll('li');
      expect(items).toHaveLength(5);
      expect(items[0].getAttribute('data-reference-discovery')).toBe('true');
      const firstLink = items[0].querySelector('a') as HTMLAnchorElement;
      expect(firstLink.getAttribute('href')).toBe('https://example.org/0');
      expect(firstLink.getAttribute('target')).toBe('_blank');
      expect(firstLink.getAttribute('rel')).toBe('noopener noreferrer');
      expect(items[3].querySelector('a')).toBeNull();
      expect(items[3].querySelector('b')).toBeNull();
      expect(items[3].textContent).toContain('<b>Unsafe</b>');
      expect(warn).toHaveBeenCalled();

      const toggle = query(fixture, 'viewer-references-toggle') as HTMLButtonElement;
      expect(toggle.textContent).toContain('7');
      toggle.click();
      fixture.detectChanges();
      items = section.querySelectorAll('li');
      expect(items).toHaveLength(7);

      component['inspectedBodyId'].set('exo-55-cnc-c');
      fixture.detectChanges();
      expect(query(fixture, 'viewer-inspector-references')).toBeNull();
      component['inspectedBodyId'].set('exo-55-cnc-b');
      fixture.detectChanges();
      expect(query(fixture, 'viewer-inspector-references')?.querySelectorAll('li')).toHaveLength(5);
    });
  });
});
