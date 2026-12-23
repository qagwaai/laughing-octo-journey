import { io } from 'socket.io-client';
import {
  CELESTIAL_BODY_LIST_REQUEST_EVENT,
  CELESTIAL_BODY_LIST_RESPONSE_EVENT,
  type CelestialBodyListRequest,
} from '../model/celestial-body-list';
import {
  CELESTIAL_BODY_UPSERT_REQUEST_EVENT,
  CELESTIAL_BODY_UPSERT_RESPONSE_EVENT,
  type CelestialBodyUpsertRequest,
} from '../model/celestial-body-upsert';
import { ITEM_UPSERT_REQUEST_EVENT, ITEM_UPSERT_RESPONSE_EVENT, type ItemUpsertRequest } from '../model/item-upsert';
import { LAUNCH_ITEM_REQUEST_EVENT, LAUNCH_ITEM_RESPONSE_EVENT, type LaunchItemRequest } from '../model/launch-item';
import { SHIP_UPSERT_REQUEST_EVENT, SHIP_UPSERT_RESPONSE_EVENT, type ShipUpsertRequest } from '../model/ship-upsert';
import { SocketService } from './socket.service';

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    connected: false,
    active: true,
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
    off: vi.fn(),
  })),
}));

describe('SocketService', () => {
  let service: SocketService;

  const replaceSocket = (mockSocket: unknown) => {
    service.disconnect();
    service['socket'] = mockSocket as any;
  };

  beforeEach(() => {
    service = new SocketService();
  });

  afterEach(() => {
    if (service && service.getSocket()) {
      service.disconnect();
    }
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should initialize with disconnected state', () => {
    expect(service.getIsConnected()).toBe(false);
    expect(service.getConnectionError()).toBeNull();
  });

  it('should initialize with a socket instance due to auto-connect in constructor', () => {
    expect(service.getSocket()).not.toBeNull();
  });

  describe('connect', () => {
    it('should quietly skip connecting if already connected', () => {
      const debugSpy = vi.spyOn(console, 'debug');
      // Mock socket connection
      replaceSocket({ connected: true, disconnect: () => {} });
      service.connect('http://localhost:3000');

      // Verify socket is still the same (not reconnected)
      expect(service.getSocket()).toBeTruthy();
      expect(debugSpy).not.toHaveBeenCalled();
    });

    it('should quietly skip connecting if a connection is already in progress', () => {
      const debugSpy = vi.spyOn(console, 'debug');
      const connect = vi.fn();
      replaceSocket({ connected: false, active: true, connect, disconnect: () => {} });

      service.connect('http://localhost:3000');

      expect(connect).not.toHaveBeenCalled();
      expect(debugSpy).not.toHaveBeenCalled();
    });

    it('should accept custom options', () => {
      const options = {
        reconnection: false,
        reconnectionDelay: 500,
      };

      service.disconnect();
      vi.mocked(io).mockClear();
      service.connect('http://localhost:3000', options);

      expect(io).toHaveBeenCalledWith(
        'http://localhost:3000',
        expect.objectContaining(options),
      );
    });
  });

  describe('emit', () => {
    it('should warn if socket is not initialized', () => {
      const warnSpy = vi.spyOn(console, 'warn');
      service.disconnect();
      service.emit('test', { data: 'test' });

      expect(warnSpy).toHaveBeenCalledWith('Socket not initialized. Use connect() first');
    });

    it('should emit event with callback', () => {
      let emitCalled = false;
      let callbackCalled = false;

      const mockSocket = {
        connected: true,
        emit: (event: string, data: any, cb?: Function) => {
          emitCalled = true;
          if (cb) cb(data);
        },
        on: (_event: string, _callback: Function) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const callback = () => {
        callbackCalled = true;
      };
      service.emit('test', { data: 'test' }, callback);

      expect(emitCalled).toBe(true);
      expect(callbackCalled).toBe(true);
    });

    it('should emit event without callback', () => {
      let emitCalled = false;

      const mockSocket = {
        connected: true,
        emit: (_event: string, _data?: any) => {
          emitCalled = true;
        },
        on: (_event: string, _callback: Function) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service.emit('test', { data: 'test' });

      expect(emitCalled).toBe(true);
    });
  });

  describe('upsertCelestialBody', () => {
    it('should emit celestial-body upsert request and resolve only matching responses', () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: CelestialBodyUpsertRequest = {
        sessionKey: 'session-123',
        playerName: 'Pioneer',
        createdByCharacterId: 'char-1',
        celestialBody: {
          id: 'cb-1',
          bodyType: 'asteroid',
          surfaceArchetype: 'asteroid',
          state: 'active',
          catalogId: 'sol-cb-1',
          sourceScanId: 'sample-a1',
          createdByCharacterId: 'char-1',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 1, y: 2, z: 3 },
            epochMs: Date.now(),
          },
          motion: {
            velocityKmPerSec: { x: 0, y: 0, z: 0 },
            angularVelocityRadPerSec: { x: 0, y: 0, z: 0 },
          },
          physical: {
            estimatedMassKg: 10,
            estimatedDiameterM: 4,
          },
          observability: {
            visibility: 'visible',
            scanState: 'scanned',
          },
          composition: { rarity: 'Common', material: 'Carbon', textureColor: '#6f7785' },
        },
      };

      let callbackResponse: unknown;
      service.upsertCelestialBody(request, (response) => {
        callbackResponse = response;
      });

      expect(onEvents.has(CELESTIAL_BODY_UPSERT_RESPONSE_EVENT)).toBe(true);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([CELESTIAL_BODY_UPSERT_REQUEST_EVENT]);
      expect(emittedEvents[0]?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.upsertCelestialBody',
          requestIdentity: {
            operation: 'celestial-body-upsert',
            entityType: 'celestial-body',
            containerId: 'sample-a1',
            characterId: 'char-1',
          },
        }),
      );

      const requestPayload = emittedEvents[0]?.payload as CelestialBodyUpsertRequest;
      const correlationId = requestPayload.correlationId!;
      expect(correlationId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      const requestIdentity = requestPayload.requestIdentity!;

      const mismatchResponse = {
        success: true,
        message: 'wrong response',
        correlationId: 'wrong-correlation-id',
        requestIdentity,
        celestialBody: { ...request.celestialBody, sourceScanId: 'sample-other' },
      };
      const callbacks = onEvents.get(CELESTIAL_BODY_UPSERT_RESPONSE_EVENT) ?? [];
      callbacks[0]?.(mismatchResponse);
      expect(callbackResponse).toBeUndefined();

      const fakeResponse = {
        success: true,
        message: 'ok',
        correlationId,
        requestIdentity,
        celestialBody: request.celestialBody,
      };
      callbacks[0]?.(fakeResponse);
      expect(callbackResponse).toEqual(fakeResponse);
    });

    it('should serialize celestial-body upserts for the same domain key', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: CelestialBodyUpsertRequest = {
        sessionKey: 'session-123',
        playerName: 'Pioneer',
        createdByCharacterId: 'char-1',
        celestialBody: {
          id: 'cb-1',
          bodyType: 'asteroid',
          surfaceArchetype: 'asteroid',
          state: 'active',
          catalogId: 'sol-cb-1',
          sourceScanId: 'sample-a1',
          createdByCharacterId: 'char-1',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 1, y: 2, z: 3 },
            epochMs: Date.now(),
          },
          motion: {
            velocityKmPerSec: { x: 0, y: 0, z: 0 },
            angularVelocityRadPerSec: { x: 0, y: 0, z: 0 },
          },
          physical: {
            estimatedMassKg: 10,
            estimatedDiameterM: 4,
          },
          observability: {
            visibility: 'visible',
            scanState: 'scanned',
          },
          composition: { rarity: 'Common', material: 'Carbon', textureColor: '#6f7785' },
        },
      };

      service.upsertCelestialBody(request, () => {});
      service.upsertCelestialBody({ ...request, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([CELESTIAL_BODY_UPSERT_REQUEST_EVENT]);

      const firstPayload = emittedEvents[0]?.payload as CelestialBodyUpsertRequest;
      const callbacks = onEvents.get(CELESTIAL_BODY_UPSERT_RESPONSE_EVENT) ?? [];
      callbacks[0]?.({
        success: true,
        message: 'ok',
        correlationId: firstPayload.correlationId!,
        requestIdentity: firstPayload.requestIdentity!,
        celestialBody: request.celestialBody,
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([
        CELESTIAL_BODY_UPSERT_REQUEST_EVENT,
        CELESTIAL_BODY_UPSERT_REQUEST_EVENT,
      ]);
    });
  });

  describe('listCelestialBodies', () => {
    it('should emit celestial-body list request and resolve only matching responses', () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: CelestialBodyListRequest = {
        sessionKey: 'session-123',
        playerName: 'Pioneer',
        solarSystemId: 'sol',
        positionKm: { x: 0, y: 0, z: 0 },
        distanceKm: 1000,
      };

      let callbackResponse: unknown;
      service.listCelestialBodies(request, (response) => {
        callbackResponse = response;
      });

      expect(onEvents.has(CELESTIAL_BODY_LIST_RESPONSE_EVENT)).toBe(true);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([CELESTIAL_BODY_LIST_REQUEST_EVENT]);
      expect(emittedEvents[0]?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.listCelestialBodies',
          requestIdentity: {
            operation: 'celestial-body-list',
            entityType: 'celestial-body',
            containerId: 'sol',
          },
        }),
      );

      const requestPayload = emittedEvents[0]?.payload as CelestialBodyListRequest;
      const correlationId = requestPayload.correlationId!;
      expect(correlationId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      const requestIdentity = requestPayload.requestIdentity!;

      const mismatchResponse = {
        success: true,
        message: 'wrong response',
        correlationId: 'wrong-correlation-id',
        requestIdentity,
        playerName: 'Pioneer',
        solarSystemId: 'alpha-centauri',
        positionKm: { x: 0, y: 0, z: 0 },
        distanceKm: 1000,
        celestialBodies: [],
      };
      const callbacks = onEvents.get(CELESTIAL_BODY_LIST_RESPONSE_EVENT) ?? [];
      callbacks[0]?.(mismatchResponse);
      expect(callbackResponse).toBeUndefined();

      const fakeResponse = {
        success: true,
        message: 'ok',
        correlationId,
        requestIdentity,
        playerName: 'Pioneer',
        solarSystemId: 'sol',
        positionKm: { x: 0, y: 0, z: 0 },
        distanceKm: 1000,
        celestialBodies: [],
      };
      callbacks[0]?.(fakeResponse);
      expect(callbackResponse).toEqual(fakeResponse);
    });

    it('should serialize celestial-body list requests for the same domain key', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: CelestialBodyListRequest = {
        sessionKey: 'session-123',
        playerName: 'Pioneer',
        solarSystemId: 'sol',
        positionKm: { x: 0, y: 0, z: 0 },
        distanceKm: 1000,
        createdByCharacterId: 'char-1',
      };

      service.listCelestialBodies(request, () => {});
      service.listCelestialBodies({ ...request, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([CELESTIAL_BODY_LIST_REQUEST_EVENT]);

      const firstPayload = emittedEvents[0]?.payload as CelestialBodyListRequest;
      const callbacks = onEvents.get(CELESTIAL_BODY_LIST_RESPONSE_EVENT) ?? [];
      callbacks[0]?.({
        success: true,
        message: 'ok',
        correlationId: firstPayload.correlationId!,
        requestIdentity: firstPayload.requestIdentity!,
        playerName: 'Pioneer',
        solarSystemId: 'sol',
        positionKm: { x: 0, y: 0, z: 0 },
        distanceKm: 1000,
        celestialBodies: [],
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([
        CELESTIAL_BODY_LIST_REQUEST_EVENT,
        CELESTIAL_BODY_LIST_REQUEST_EVENT,
      ]);
    });
  });

  describe('upsertShip', () => {
    it('should emit ship upsert request and resolve only matching ship-upsert responses', () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: ShipUpsertRequest = {
        playerName: 'Pioneer',
        characterId: 'char-1',
        sessionKey: 'session-123',
        ship: {
          id: 'starter-char-1',
          model: 'Scavenger Pod',
          tier: 1,
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 1, y: 2, z: 3 },
            epochMs: 123,
          },
          motion: {
            velocityKmPerSec: { x: 0.1, y: 0, z: 0.2 },
          },
        },
      };

      let callbackResponse: unknown;
      service.upsertShip(request, (response) => {
        callbackResponse = response;
      });

      expect(onEvents.has(SHIP_UPSERT_RESPONSE_EVENT)).toBe(true);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([SHIP_UPSERT_REQUEST_EVENT]);
      expect(emittedEvents[0]?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.upsertShip',
          requestIdentity: {
            operation: 'ship-upsert',
            entityType: 'ship',
            containerId: 'starter-char-1',
          },
        }),
      );

      const requestPayload = emittedEvents[0]?.payload as ShipUpsertRequest;
      const correlationId = requestPayload.correlationId!;
      const requestIdentity = requestPayload.requestIdentity!;

      const mismatchResponse = {
        success: true,
        message: 'wrong response',
        playerName: 'Pioneer',
        characterId: 'char-2',
        correlationId: 'wrong-correlation-id',
        requestIdentity,
        ship: { ...request.ship, id: 'starter-char-2', shipName: 'Wrong Ship' },
      };
      const callbacks = onEvents.get(SHIP_UPSERT_RESPONSE_EVENT) ?? [];
      callbacks[0]?.(mismatchResponse);
      expect(callbackResponse).toBeUndefined();

      const fakeResponse = {
        success: true,
        message: 'ok',
        playerName: 'Pioneer',
        characterId: 'char-1',
        correlationId,
        requestIdentity,
        ship: { ...request.ship, shipName: 'Starter Ship' },
      };
      callbacks[0]?.(fakeResponse);
      expect(callbackResponse).toEqual(fakeResponse);
    });

    it('should serialize ship upserts for the same domain key', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const baseRequest: ShipUpsertRequest = {
        playerName: 'Pioneer',
        characterId: 'char-1',
        sessionKey: 'session-123',
        ship: {
          id: 'starter-char-1',
          model: 'Scavenger Pod',
          tier: 1,
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 1, y: 2, z: 3 },
            epochMs: 123,
          },
          motion: {
            velocityKmPerSec: { x: 0.1, y: 0, z: 0.2 },
          },
        },
      };

      service.upsertShip(baseRequest, () => {});
      service.upsertShip({ ...baseRequest, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([SHIP_UPSERT_REQUEST_EVENT]);

      const firstPayload = emittedEvents[0]?.payload as ShipUpsertRequest;
      const shipCallbacks = onEvents.get(SHIP_UPSERT_RESPONSE_EVENT) ?? [];
      shipCallbacks[0]?.({
        success: true,
        message: 'ok',
        playerName: 'Pioneer',
        characterId: 'char-1',
        correlationId: firstPayload.correlationId,
        requestIdentity: firstPayload.requestIdentity,
        ship: { ...baseRequest.ship, shipName: 'Starter Ship' },
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([SHIP_UPSERT_REQUEST_EVENT, SHIP_UPSERT_REQUEST_EVENT]);
    });

    it('should unblock queued ship upserts after timeout for same domain key', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const baseRequest: ShipUpsertRequest = {
        playerName: 'Pioneer',
        characterId: 'char-1',
        sessionKey: 'session-123',
        ship: {
          id: 'starter-char-1',
          model: 'Scavenger Pod',
          tier: 1,
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 1, y: 2, z: 3 },
            epochMs: 123,
          },
          motion: {
            velocityKmPerSec: { x: 0.1, y: 0, z: 0.2 },
          },
        },
      };

      service.upsertShip(baseRequest, () => {});
      service.upsertShip({ ...baseRequest, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([SHIP_UPSERT_REQUEST_EVENT]);

      await new Promise((resolve) => setTimeout(resolve, 3200));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([SHIP_UPSERT_REQUEST_EVENT, SHIP_UPSERT_REQUEST_EVENT]);
    });
  });

  describe('upsertItem', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('should register canonical response listener and resolve only matching item-upsert responses', () => {
      vi.useFakeTimers();
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'expendable-dart-drone',
          displayName: 'Expendable Dart Drone',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      let callbackResponse: unknown;
      service.upsertItem(request, (response) => {
        callbackResponse = response;
      });

      const emittedEventNames = emittedEvents.map((entry) => entry.event);

      expect(onEvents.has(ITEM_UPSERT_RESPONSE_EVENT)).toBe(true);
      expect(onEvents.has('upsert-item-response')).toBe(false);
      expect(emittedEventNames).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
      expect(emittedEvents.find((entry) => entry.event === ITEM_UPSERT_REQUEST_EVENT)?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.upsertItem',
          requestIdentity: {
            operation: 'item-upsert',
            entityType: 'expendable-dart-drone',
            containerId: 'ship-1',
          },
        }),
      );

      const requestPayload = emittedEvents.find((entry) => entry.event === ITEM_UPSERT_REQUEST_EVENT)
        ?.payload as ItemUpsertRequest;
      const correlationId = requestPayload.correlationId!;
      const requestIdentity = requestPayload.requestIdentity!;

      const fakeResponse = {
        success: true,
        message: 'Item created.',
        playerName: 'Pioneer',
        correlationId,
        requestIdentity,
        item: { ...request.item, id: 'item-1', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
      };

      const mismatchResponse = {
        success: true,
        message: 'mismatch',
        playerName: 'Pioneer',
        correlationId: 'wrong-correlation-id',
        requestIdentity,
        item: {
          ...request.item,
          itemType: 'sensor-array',
          container: { containerType: 'ship', containerId: 'ship-2' },
          id: 'wrong-item',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      };

      const canonicalCallbacks = onEvents.get(ITEM_UPSERT_RESPONSE_EVENT) ?? [];
      canonicalCallbacks[0]?.(mismatchResponse);
      expect(callbackResponse).toBeUndefined();
      expect(dispatchSpy).not.toHaveBeenCalled();

      canonicalCallbacks[0]?.(fakeResponse);
      vi.advanceTimersByTime(1000);
      canonicalCallbacks[0]?.({ success: true, message: 'duplicate', playerName: 'Pioneer' });

      expect(callbackResponse).toEqual(fakeResponse);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should warn on same-correlation item-upsert identity mismatch', () => {
      vi.useFakeTimers();
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'magnesium',
          displayName: 'Magnesium',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      let callbackResponse: unknown;
      service.upsertItem(request, (response) => {
        callbackResponse = response;
      });

      const requestPayload = emittedEvents.find((entry) => entry.event === ITEM_UPSERT_REQUEST_EVENT)
        ?.payload as ItemUpsertRequest;
      const correlationId = requestPayload.correlationId!;

      const sameCorrelationMismatchResponse = {
        success: true,
        message: 'mismatch',
        playerName: 'Pioneer',
        correlationId,
        requestIdentity: {
          operation: 'item-upsert',
          entityType: 'silicon',
          containerId: 'ship-1',
        },
        item: {
          ...request.item,
          itemType: 'silicon',
          id: 'item-2',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      };

      const canonicalCallbacks = onEvents.get(ITEM_UPSERT_RESPONSE_EVENT) ?? [];
      canonicalCallbacks[0]?.(sameCorrelationMismatchResponse);

      expect(callbackResponse).toBeUndefined();
      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'socket-correlation-warning',
        }),
      );
    });

    it('should emit only canonical item-upsert request when no response arrives', () => {
      vi.useFakeTimers();

      const emittedEvents: Array<{ event: string; payload: unknown }> = [];

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: Function) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'hull-patch-kit',
          displayName: 'Hull Patch Kit',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      service.upsertItem(request, () => {});
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
      expect(emittedEvents[0]?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.upsertItem',
        }),
      );

      vi.advanceTimersByTime(1000);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should use canonical item-upsert for existing item updates when no response arrives', () => {
      vi.useFakeTimers();

      const emittedEvents: Array<{ event: string; payload: unknown }> = [];

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: Function) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          id: 'item-1',
          itemType: 'hull-patch-kit',
          displayName: 'Hull Patch Kit',
          launchable: false,
          state: 'destroyed',
          damageStatus: 'destroyed',
          container: null,
          destroyedAt: '2026-05-18T00:00:00.000Z',
          destroyedReason: 'Consumed by repair',
        },
      };

      service.upsertItem(request, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
      expect(emittedEvents[0]?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.upsertItem',
        }),
      );

      vi.advanceTimersByTime(1000);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should serialize item upserts for the same domain key', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const baseRequest: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'hull-patch-kit',
          displayName: 'Hull Patch Kit',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      service.upsertItem(baseRequest, () => {});
      service.upsertItem({ ...baseRequest, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);

      const firstPayload = emittedEvents[0]?.payload as ItemUpsertRequest;
      const itemCallbacks = onEvents.get(ITEM_UPSERT_RESPONSE_EVENT) ?? [];
      itemCallbacks[0]?.({
        success: true,
        message: 'Item updated.',
        playerName: 'Pioneer',
        correlationId: firstPayload.correlationId,
        requestIdentity: firstPayload.requestIdentity,
        item: {
          ...baseRequest.item,
          id: 'item-1',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT, ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should unblock queued item upserts after timeout for same domain key', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: (data: unknown) => void) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const baseRequest: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'hull-patch-kit',
          displayName: 'Hull Patch Kit',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      service.upsertItem(baseRequest, () => {});
      service.upsertItem({ ...baseRequest, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);

      await new Promise((resolve) => setTimeout(resolve, 3200));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT, ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should allow different item domain keys to emit without serialization', () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: (data: unknown) => void) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service.upsertItem(
        {
          playerName: 'Pioneer',
          sessionKey: 'session-123',
          item: {
            itemType: 'hull-patch-kit',
            displayName: 'Hull Patch Kit',
            state: 'contained',
            damageStatus: 'intact',
            container: { containerType: 'ship', containerId: 'ship-1' },
            owningCharacterId: 'char-1',
          },
        },
        () => {},
      );

      service.upsertItem(
        {
          playerName: 'Pioneer',
          sessionKey: 'session-124',
          item: {
            itemType: 'sensor-array',
            displayName: 'Sensor Array',
            state: 'contained',
            damageStatus: 'intact',
            container: { containerType: 'ship', containerId: 'ship-2' },
            owningCharacterId: 'char-1',
          },
        },
        () => {},
      );

      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT, ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should clear domain queue state on disconnect so new same-domain work can proceed', () => {
      const emittedBeforeDisconnect: Array<{ event: string; payload: unknown }> = [];
      const oldSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedBeforeDisconnect.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: (data: unknown) => void) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(oldSocket);

      const request: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'hull-patch-kit',
          displayName: 'Hull Patch Kit',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      service.upsertItem(request, () => {});
      service.upsertItem({ ...request, sessionKey: 'session-456' }, () => {});
      expect(emittedBeforeDisconnect.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);

      service.disconnect();

      const emittedAfterDisconnect: Array<{ event: string; payload: unknown }> = [];
      const newSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedAfterDisconnect.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: (data: unknown) => void) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      service['socket'] = newSocket as any;

      service.upsertItem({ ...request, sessionKey: 'session-789' }, () => {});
      expect(emittedAfterDisconnect.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT]);
    });

    it('should ignore late timed-out response and still process next queued response', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();
      const capturedCallbacks: Array<(data: unknown) => void> = [];

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
          capturedCallbacks.push(callback);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const baseRequest: ItemUpsertRequest = {
        playerName: 'Pioneer',
        sessionKey: 'session-123',
        item: {
          itemType: 'hull-patch-kit',
          displayName: 'Hull Patch Kit',
          state: 'contained',
          damageStatus: 'intact',
          container: { containerType: 'ship', containerId: 'ship-1' },
          owningCharacterId: 'char-1',
        },
      };

      let secondResponse: unknown;
      service.upsertItem(baseRequest, () => {});
      service.upsertItem({ ...baseRequest, sessionKey: 'session-456' }, (response) => {
        secondResponse = response;
      });

      const firstPayload = emittedEvents[0]?.payload as ItemUpsertRequest;
      await new Promise((resolve) => setTimeout(resolve, 3200));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([ITEM_UPSERT_REQUEST_EVENT, ITEM_UPSERT_REQUEST_EVENT]);

      // Invoke stale callback reference for the first request after timeout.
      capturedCallbacks[0]?.({
        success: true,
        message: 'late response',
        playerName: 'Pioneer',
        correlationId: firstPayload.correlationId,
        requestIdentity: firstPayload.requestIdentity,
        item: {
          ...baseRequest.item,
          id: 'item-1',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      });
      expect(secondResponse).toBeUndefined();

      const secondPayload = emittedEvents[1]?.payload as ItemUpsertRequest;
      const liveCallbacks = onEvents.get(ITEM_UPSERT_RESPONSE_EVENT) ?? [];
      liveCallbacks[0]?.({
        success: true,
        message: 'second response',
        playerName: 'Pioneer',
        correlationId: secondPayload.correlationId,
        requestIdentity: secondPayload.requestIdentity,
        item: {
          ...baseRequest.item,
          id: 'item-2',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      });
      expect(secondResponse).toEqual(
        expect.objectContaining({
          message: 'second response',
          correlationId: secondPayload.correlationId,
        }),
      );
    });
  });

  describe('launchItem', () => {
    it('should register a filtered listener for launch-item-response and emit launch-item-request with correlation metadata', () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: LaunchItemRequest = {
        playerName: 'Pioneer',
        characterId: 'char-1',
        shipId: 'ship-1',
        sessionKey: 'session-123',
        targetCelestialBodyId: 'sample-a3',
        hotkey: 3,
        itemId: 'item-3',
        itemType: 'expendable-dart-drone',
      };

      let callbackResponse: unknown;
      service.launchItem(request, (response) => {
        callbackResponse = response;
      });

      expect(onEvents.has(LAUNCH_ITEM_RESPONSE_EVENT)).toBe(true);
      expect(emittedEvents.map((entry) => entry.event)).toEqual([LAUNCH_ITEM_REQUEST_EVENT]);
      expect(emittedEvents[0]?.payload).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.launchItem',
          requestIdentity: {
            operation: 'launch-item',
            entityType: 'expendable-dart-drone',
            containerId: 'ship-1',
            itemId: 'item-3',
            hotkey: 3,
            targetCelestialBodyId: 'sample-a3',
            characterId: 'char-1',
          },
        }),
      );

      const requestPayload = emittedEvents[0]?.payload as LaunchItemRequest;
      const correlationId = requestPayload.correlationId!;
      const requestIdentity = requestPayload.requestIdentity!;

      const mismatchResponse = {
        success: true,
        message: 'wrong launch',
        ...request,
        correlationId: 'wrong-correlation-id',
      };
      const callbacks = onEvents.get(LAUNCH_ITEM_RESPONSE_EVENT) ?? [];
      callbacks[0]?.(mismatchResponse);
      expect(callbackResponse).toBeUndefined();

      const fakeResponse = {
        success: true,
        message: 'Launch queued.',
        ...request,
        correlationId,
        requestIdentity,
      };
      callbacks[0]?.(fakeResponse);
      expect(callbackResponse).toEqual(fakeResponse);
    });

    it('should serialize launch-item requests for the same domain key when callback is provided', async () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: LaunchItemRequest = {
        playerName: 'Pioneer',
        characterId: 'char-1',
        shipId: 'ship-1',
        sessionKey: 'session-123',
        targetCelestialBodyId: 'sample-a3',
        hotkey: 3,
        itemId: 'item-3',
        itemType: 'expendable-dart-drone',
      };

      service.launchItem(request, () => {});
      service.launchItem({ ...request, sessionKey: 'session-456' }, () => {});

      expect(emittedEvents.map((entry) => entry.event)).toEqual([LAUNCH_ITEM_REQUEST_EVENT]);

      const firstPayload = emittedEvents[0]?.payload as LaunchItemRequest;
      const callbacks = onEvents.get(LAUNCH_ITEM_RESPONSE_EVENT) ?? [];
      callbacks[0]?.({
        success: true,
        message: 'Launch queued.',
        ...request,
        correlationId: firstPayload.correlationId!,
        requestIdentity: firstPayload.requestIdentity!,
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(emittedEvents.map((entry) => entry.event)).toEqual([LAUNCH_ITEM_REQUEST_EVENT, LAUNCH_ITEM_REQUEST_EVENT]);
    });

    it('should emit launch-item immediately when no response callback is provided', () => {
      const emittedEvents: Array<{ event: string; payload: unknown }> = [];

      const mockSocket = {
        connected: true,
        emit: (event: string, data?: unknown) => {
          emittedEvents.push({ event, payload: data });
        },
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (_event: string, _callback: (data: unknown) => void) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const request: LaunchItemRequest = {
        playerName: 'Pioneer',
        characterId: 'char-1',
        shipId: 'ship-1',
        sessionKey: 'session-123',
        targetCelestialBodyId: 'sample-a3',
        hotkey: 3,
        itemId: 'item-3',
        itemType: 'expendable-dart-drone',
      };

      const returnedRequest = service.launchItem(request);

      expect(returnedRequest).toEqual(
        expect.objectContaining({
          ...request,
          correlationId: expect.any(String),
          correlationSource: 'socket.launchItem',
          requestIdentity: {
            operation: 'launch-item',
            entityType: 'expendable-dart-drone',
            containerId: 'ship-1',
            itemId: 'item-3',
            hotkey: 3,
            targetCelestialBodyId: 'sample-a3',
            characterId: 'char-1',
          },
        }),
      );
      expect(emittedEvents.map((entry) => entry.event)).toEqual([LAUNCH_ITEM_REQUEST_EVENT]);
    });
  });

  describe('on', () => {
    it('should warn if socket not initialized', () => {
      const warnSpy = vi.spyOn(console, 'warn');
      service.disconnect();
      const unsubscribe = service.on('test', () => {});

      expect(warnSpy).toHaveBeenCalledWith('Socket not initialized. Use connect() first');
      expect(unsubscribe()).toBeUndefined();
    });

    it('should register event listener', () => {
      let onCalled = false;
      let offCalled = false;

      const mockSocket = {
        connected: true,
        on: (_event: string, _callback: Function) => {
          onCalled = true;
        },
        off: (_event: string, _callback?: Function) => {
          offCalled = true;
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const callback = () => {};
      const unsubscribe = service.on('test', callback);

      expect(onCalled).toBe(true);

      // Test unsubscribe
      unsubscribe();
      expect(offCalled).toBe(true);
    });
  });

  describe('once', () => {
    it('should warn if socket not initialized', () => {
      const warnSpy = vi.spyOn(console, 'warn');
      service.disconnect();
      service.once('test', () => {});

      expect(warnSpy).toHaveBeenCalledWith('Socket not initialized. Use connect() first');
    });

    it('should register one-time event listener', () => {
      let onceCalled = false;

      const mockSocket = {
        connected: true,
        once: (_event: string, _callback: Function) => {
          onceCalled = true;
        },
        on: (_event: string, _callback: Function) => {},
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const callback = () => {};
      service.once('test', callback);

      expect(onceCalled).toBe(true);
    });
  });

  describe('off', () => {
    it('should do nothing if socket not initialized', () => {
      expect(() => service.off('test')).not.toThrow();
    });

    it('should remove specific event listener', () => {
      let offCalled = false;

      const mockSocket = {
        connected: true,
        off: (_event: string, _callback?: Function) => {
          offCalled = true;
        },
        on: (_event: string, _callback: Function) => {},
        once: (_event: string, _callback: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      const callback = () => {};
      service.off('test', callback);

      expect(offCalled).toBe(true);
    });

    it('should remove all listeners for event', () => {
      let offCalled = false;

      const mockSocket = {
        connected: true,
        off: (_event: string, _callback?: Function) => {
          offCalled = true;
        },
        on: (_event: string, _callback: Function) => {},
        once: (_event: string, _callback: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service.off('test');

      expect(offCalled).toBe(true);
    });
  });

  describe('disconnect', () => {
    it('should disconnect socket', () => {
      let disconnectCalled = false;

      const mockSocket = {
        connected: true,
        disconnect: () => {
          disconnectCalled = true;
        },
        on: (_event: string, _callback: Function) => {},
        off: (_event: string, _callback?: Function) => {},
      };
      replaceSocket(mockSocket);
      service['isConnected'].set(true);

      service.disconnect();

      expect(disconnectCalled).toBe(true);
      expect(service.getSocket()).toBeNull();
      expect(service.getIsConnected()).toBe(false);
    });

    it('should handle disconnect when socket is null', () => {
      expect(() => service.disconnect()).not.toThrow();
      expect(service.getIsConnected()).toBe(false);
    });

    it('should cancel pending response listeners immediately on disconnect', () => {
      let offCalled = 0;
      const onEvents = new Map<string, Array<(data: unknown) => void>>();

      const mockSocket = {
        connected: true,
        emit: (_event: string, _data?: unknown) => {},
        once: (_event: string, _callback: (data: unknown) => void) => {},
        on: (event: string, callback: (data: unknown) => void) => {
          const callbacks = onEvents.get(event) ?? [];
          callbacks.push(callback);
          onEvents.set(event, callbacks);
        },
        off: (event: string, callback?: Function) => {
          offCalled += 1;
          if (!callback) {
            onEvents.delete(event);
            return;
          }

          const callbacks = onEvents.get(event) ?? [];
          onEvents.set(
            event,
            callbacks.filter((candidate) => candidate !== callback),
          );
        },
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service.upsertItem(
        {
          playerName: 'Pioneer',
          sessionKey: 'session-123',
          item: {
            itemType: 'hull-patch-kit',
            displayName: 'Hull Patch Kit',
            state: 'contained',
            damageStatus: 'intact',
            container: { containerType: 'ship', containerId: 'ship-1' },
            owningCharacterId: 'char-1',
          },
        },
        () => {},
      );

      expect(offCalled).toBe(0);
      service.disconnect();
      expect(offCalled).toBe(1);
    });
  });

  describe('setupConnectionListeners', () => {
    it('uses only the current socket welcome to enable AI dialogue', () => {
      const listeners = new Map<string, (data: unknown) => void>();
      replaceSocket({
        on: (event: string, listener: (data: unknown) => void) => listeners.set(event, listener),
        disconnect: vi.fn(),
      });
      service['setupConnectionListeners']();
      const welcome = listeners.get('welcome')!;
      expect(service.dialogueMode()).toBeNull();
      welcome({ id: 'first', message: 'Connected', dialogueMode: 'ai-assisted' });
      expect(service.dialogueMode()).toBe('ai-assisted');

      listeners.get('disconnect')!('transport close');
      expect(service.dialogueMode()).toBeNull();
      welcome({ id: 'second', message: 'Connected', dialogueMode: 'authored-only' });
      expect(service.dialogueMode()).toBe('authored-only');

      const warning = vi.spyOn(console, 'warn');
      welcome({ id: 'second', message: 'Connected', dialogueMode: 'unknown' });
      expect(service.dialogueMode()).toBeNull();
      expect(warning).toHaveBeenCalledWith('[socket-service] Missing or invalid dialogue mode in welcome');
      service.disconnect();
      welcome({ id: 'second', message: 'Connected', dialogueMode: 'ai-assisted' });
      expect(service.dialogueMode()).toBeNull();
    });

    it('should set isConnected to true on connect event', () => {
      const mockSocket = {
        connected: true,
        on: (event: string, callback: Function) => {
          if (event === 'connect') {
            callback();
          }
        },
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service['setupConnectionListeners']();

      expect(service.getIsConnected()).toBe(true);
    });

    it('should set isConnected to false on disconnect event', () => {
      service['isConnected'].set(true);

      const mockSocket = {
        connected: false,
        on: (event: string, callback: Function) => {
          if (event === 'disconnect') {
            callback('io server disconnect');
          }
        },
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service['setupConnectionListeners']();

      expect(service.getIsConnected()).toBe(false);
    });

    it('should set connection error on connect_error event', () => {
      const mockSocket = {
        connected: false,
        on: (event: string, callback: Function) => {
          if (event === 'connect_error') {
            callback(new Error('Connection failed'));
          }
        },
        off: (_event: string, _callback?: Function) => {},
        disconnect: () => {},
      };
      replaceSocket(mockSocket);

      service['setupConnectionListeners']();

      expect(service.getConnectionError()).toBe('Connection failed');
    });
  });

  describe('signals', () => {
    it('should update isConnected signal', () => {
      expect(service['isConnected']()).toBe(false);

      service['isConnected'].set(true);
      expect(service['isConnected']()).toBe(true);

      service['isConnected'].set(false);
      expect(service['isConnected']()).toBe(false);
    });

    it('should update connectionError signal', () => {
      expect(service['connectionError']()).toBeNull();

      service['connectionError'].set('Test error');
      expect(service['connectionError']()).toBe('Test error');

      service['connectionError'].set(null);
      expect(service['connectionError']()).toBeNull();
    });
  });
});
