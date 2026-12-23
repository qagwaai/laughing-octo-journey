import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { createMockSocketService } from '../../testing';
import type { ShipEncounter } from '../model/encounter';
import { EncounterService } from './encounter.service';
import { FirstCallProgressService } from './first-call-progress.service';
import { SessionService } from './session.service';
import { SocketService } from './socket.service';

const entry: ShipEncounter = {
  encounterId: 'enc-1', shipId: 'ship-npc', ownerType: 'npc-friendly', label: 'Unidentified mining ship',
  model: 'Mining Skiff', tier: 1, saved: false, broadcast: null, distanceKm: 100,
  spatial: { frame: 'barycentric', solarSystemId: 'sol', positionKm: { x: 1000, y: 0, z: 0 }, epochMs: 1 },
};
const broadcast = {
  npcId: 'npc-2', captainName: 'Alex', homePort: 'Mars Station', destination: 'Belt', shipName: 'Borealis',
};

function setup() {
  const socket = createMockSocketService();
  const connected = signal(true);
  const activeShip = signal({ id: 'pod' });
  socket.getIsConnected = connected;
  TestBed.configureTestingModule({ providers: [
    { provide: SocketService, useValue: socket },
    { provide: SessionService, useValue: {
      activeShip, activeCharacter: signal({ id: 'c1' }), getPlayerName: () => 'Pilot', getSessionKey: () => 'key',
    } },
  ] });
  const service = TestBed.inject(EncounterService);
  TestBed.tick();
  const respond = (result: object) => {
    const { event, data } = socket.emittedEvents.at(-1)!;
    socket.triggerEvent(event.replace('-request', '-response'), {
      success: true, message: '', characterId: 'c1', shipId: activeShip().id,
      correlationId: data.correlationId, requestIdentity: data.requestIdentity, ...result,
    });
  };
  return { service, socket, respond, activeShip, connected };
}

describe('EncounterService', () => {
  it('keeps the ship targetable, then saves only the confirmed captain and lets the player retry', () => {
    const { service, socket, respond } = setup();
    const progress = TestBed.inject(FirstCallProgressService);
    respond({ encounters: [entry] });
    expect(service.shipsIn('sol')[0]).toMatchObject({ id: 'ship-npc', name: entry.label, spatial: entry.spatial });
    expect(service.shipsIn('elsewhere')).toEqual([]);
    service.saveCaptain('enc-1');
    expect(socket.emittedEvents).toHaveLength(1);
    const confirmed = vi.fn();
    service.scan('ship', 'enc-1', confirmed);
    const scan = { targetType: 'ship', targetId: 'enc-1', distanceKm: 100, encounter: { ...entry, broadcast } };
    respond({ ...scan, shipId: 'other' });
    expect(confirmed).not.toHaveBeenCalled();
    respond(scan);
    expect(confirmed).toHaveBeenCalledOnce();
    expect(service.shipsIn('sol')[0].name).toBe('Borealis');
    service.saveCaptain('enc-1');
    service.saveCaptain('enc-1');
    expect(socket.emittedEvents).toHaveLength(3);
    expect(socket.emittedEvents.at(-1)?.data).toMatchObject({
      npcId: 'npc-2', encounterId: 'enc-1',
      requestIdentity: { operation: 'contact-add', entityType: 'contact', containerId: 'c1' },
    });
    respond({ success: false, reason: 'unavailable' });
    expect(service.encounters()[0].saved).toBe(false);
    expect(service.error()).toBeTruthy();
    service.saveCaptain('enc-1');
    respond({ saved: true, npcId: 'npc-2' });
    expect(service.encounters()[0].saved).toBe(true);
    expect(progress.contactsRevision()).toBe(1);
    expect(service.error()).toBeNull();
  });

  it('does not reveal an asteroid on refusal, target mismatch or a late reply after a ship switch', () => {
    const { service, activeShip, respond } = setup();
    const confirmed = vi.fn();
    respond({ encounters: [entry] });
    service.scan('asteroid', 'rock-1', confirmed);
    respond({ success: false, reason: 'out-of-range' });
    expect(service.error()).toContain('sensor range');
    service.scan('asteroid', 'rock-1', confirmed);
    respond({ targetType: 'asteroid', targetId: 'rock-2', distanceKm: 2 });
    service.scan('asteroid', 'rock-1', confirmed);
    activeShip.set({ id: 'new-ship' });
    respond({ targetType: 'asteroid', targetId: 'rock-1', distanceKm: 2 });
    TestBed.tick();
    expect(confirmed).not.toHaveBeenCalled();
    expect(service.encounters()).toEqual([]);
    service.scan('asteroid', 'rock-1', confirmed);
    respond({ targetType: 'asteroid', targetId: 'rock-1', distanceKm: 100 });
    expect(confirmed).toHaveBeenCalledOnce();
  });

  it('restores identification after reconnect but requires a fresh scan if the captain changes', () => {
    const { service, socket, connected, respond } = setup();
    respond({ encounters: [entry] });
    connected.set(false);
    TestBed.tick();
    expect(service.encounters()).toEqual([]);
    connected.set(true);
    TestBed.tick();
    respond({ encounters: [{ ...entry, broadcast }] });
    service.saveCaptain('enc-1');
    respond({ success: false, reason: 'broadcast-changed' });
    expect(service.encounters()[0].broadcast).toBeNull();
    expect(socket.emittedEvents.at(-1)?.event).toBe('encounter-list-request');
    expect(service.error()).toContain('Scan the ship again');
  });
});
