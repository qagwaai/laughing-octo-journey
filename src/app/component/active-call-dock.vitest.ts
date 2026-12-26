import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveLocaleCode } from '../i18n/locale';
import { NpcCallService, type ActiveCall } from '../services/npc-call.service';
import { SessionService } from '../services/session.service';
import { ActiveCallDock } from './active-call-dock';

@Component({ template: '' })
class RouteStub {}

describe('ActiveCallDock', () => {
  let fixture: ComponentFixture<ActiveCallDock>;
  let router: Router;
  const call = signal<ActiveCall | null>(null);
  const hangingUp = signal(false);
  const calls = { call, hangingUp, hangUp: vi.fn(), dismiss: vi.fn() };
  const activeCall = (patch: Partial<ActiveCall> = {}): ActiveCall => ({
    callId: '0f8fad5b-d9cb-469f-a165-70867728950e', npcId: 'npc-jax', captainName: 'Jax', phase: 'answered', revision: 1,
    distanceKm: 100, oneWaySeconds: null, line: 'Jax here.', choices: [], notice: null, failure: null, lastReply: null,
    ...patch,
  });
  const dock = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="active-call-dock"]');
  const byTestId = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
  const go = async (url: string) => {
    await router.navigateByUrl(url);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    setActiveLocaleCode('en');
    call.set(null);
    hangingUp.set(false);
    calls.hangUp.mockClear();
    calls.dismiss.mockClear();
    TestBed.configureTestingModule({
      imports: [ActiveCallDock],
      providers: [
        provideRouter([
          { path: 'flight', component: RouteStub },
          { path: 'contacts', outlet: 'left', component: RouteStub },
          { path: 'message-center/:section', outlet: 'left', component: RouteStub },
          { path: 'login', outlet: 'right', component: RouteStub },
        ]),
        { provide: NpcCallService, useValue: calls },
      ],
    });
    const session = TestBed.inject(SessionService);
    session.setPlayerName('Pilot');
    session.setActiveCharacter({ id: 'char-1', characterName: 'Pilot One' });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(ActiveCallDock);
    await go('/flight(left:contacts)#preview');
  });

  afterEach(() => {
    fixture.destroy();
    setActiveLocaleCode('en');
    localStorage.clear();
    sessionStorage.clear();
  });

  it('stays hidden without a call and shows a compact live-call control elsewhere in the shell', () => {
    expect(dock()).toBeNull();
    call.set(activeCall());
    fixture.detectChanges();
    expect(dock()?.getAttribute('data-call-phase')).toBe('answered');
    expect(dock()?.getAttribute('data-npc-id')).toBe('npc-jax');
    expect(dock()?.getAttribute('aria-label')).toBe('Active call');
    expect(dock()?.querySelector('.dock-status')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Active call: Jax Connected');
    expect(byTestId('active-call-dock-dismiss')).toBeNull();
    const hangUp = byTestId('active-call-dock-hang-up')!;
    expect(hangUp.getAttribute('aria-label')).toBe('Hang up the call with Jax');
    hangUp.click();
    expect(calls.hangUp).toHaveBeenCalledOnce();
    hangingUp.set(true);
    fixture.detectChanges();
    expect(hangUp.disabled).toBe(true);
    expect(hangUp.textContent?.trim()).toBe('Hanging up...');
  });

  it.each([
    '/flight(left:message-center/calls)',
    '/flight(left:message-center/calls)#preview',
    '/flight(left:message-center/calls//right:login)',
  ])('is hidden while Message Center Calls is open at %s', async (url) => {
    call.set(activeCall());
    await go(url);
    expect(dock()).toBeNull();
    await go('/flight(left:message-center/contacts)');
    expect(dock()).not.toBeNull();
  });

  it('returns to Message Center Calls, preserving the fragment and the signed-in navigation state', async () => {
    call.set(activeCall({ phase: 'connecting', revision: 0 }));
    fixture.detectChanges();
    const navigate = vi.spyOn(router, 'navigate');
    byTestId('active-call-dock-return')!.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith([{ outlets: { left: ['message-center', 'calls'] } }], {
      preserveFragment: true,
      state: { playerName: 'Pilot', joinCharacter: { id: 'char-1', characterName: 'Pilot One' } },
    });
    await navigate.mock.results[0].value;
    fixture.detectChanges();
    expect(router.url).toBe('/flight(left:message-center/calls)#preview');
    expect(dock()).toBeNull();
  });

  it('offers return and close after the call ends, without a hang-up control', () => {
    call.set(activeCall({ phase: 'disconnected', revision: 2, notice: 'out-of-range' }));
    fixture.detectChanges();
    expect(byTestId('active-call-dock-phase')?.textContent).toBe('Disconnected');
    expect(byTestId('active-call-dock-hang-up')).toBeNull();
    expect(byTestId('active-call-dock-return')).not.toBeNull();
    byTestId('active-call-dock-dismiss')!.click();
    expect(calls.dismiss).toHaveBeenCalledOnce();
  });

  it('localizes the dock in Italian', () => {
    setActiveLocaleCode('it');
    call.set(activeCall());
    fixture.detectChanges();
    expect(dock()?.getAttribute('aria-label')).toBe('Chiamata attiva');
    expect(byTestId('active-call-dock-phase')?.textContent).toBe('In collegamento');
    expect(byTestId('active-call-dock-return')?.textContent).toBe('Torna alla chiamata');
    expect(byTestId('active-call-dock-hang-up')?.getAttribute('aria-label')).toBe('Riaggancia la chiamata con Jax');
  });
});
