import { inject } from '@angular/core';
import { PRIMARY_OUTLET, Router, Routes, UrlSegment } from '@angular/router';
import { authGuard } from './guards/auth.guard';

const primaryRoutes: Routes = [
  // Primary outlet routes (right panel - canvas scenes)
  {
    path: 'ship-exterior-view',
    loadComponent: () => import('./scene/ship-exterior/ship-exterior-bare-scene.component'),
    canActivate: [authGuard],
  },
  {
    path: 'intro',
    loadComponent: () => import('./page/public/intro'),
  },
  {
    path: 'splash',
    loadComponent: () => import('./scene/splash-scene'),
  },
  {
    path: 'knot',
    pathMatch: 'full',
    redirectTo: () => {
      const router = inject(Router);
      const navigation = router.currentNavigation();
      if (!navigation) throw new Error('Legacy splash redirect requires an active navigation.');
      const target = router.parseUrl(router.serializeUrl(navigation.extractedUrl));
      const primary = target.root.children[PRIMARY_OUTLET];
      primary.segments[0] = new UrlSegment('splash', primary.segments[0].parameters);
      return target;
    },
  },
  {
    path: 'scene-graph',
    loadComponent: () => import('./scene/scene-graph'),
    canActivate: [authGuard],
  },
  {
    path: 'registration',
    loadComponent: () => import('./page/public/registration'),
  },
  {
    path: 'login',
    loadComponent: () => import('./page/public/login'),
  },
  {
    path: 'character-setup',
    loadComponent: () => import('./page/character/character-setup'),
    canActivate: [authGuard],
  },
  {
    path: 'character-list',
    loadComponent: () => import('./page/character/character-list'),
    canActivate: [authGuard],
  },
  {
    path: 'game-join',
    loadComponent: () => import('./page/game/game-join'),
    canActivate: [authGuard],
  },
  {
    path: 'ship-view-specs',
    loadComponent: () => import('./scene/ship-view-specs'),
    canActivate: [authGuard],
  },
  {
    path: 'opening-cold-boot',
    loadComponent: () => import('./scene/hud/cold-boot-hud-scene'),
    canActivate: [authGuard],
  },
];

const messageCenterRoutes: Routes = ['overview', 'inbox', 'sent', 'calls', 'relays'].map((section) => ({
  path: section === 'overview' ? 'message-center' : `message-center/${section}`,
  outlet: 'left',
  loadComponent: () => import('./page/game/message-center'),
  canActivate: [authGuard],
  data: { messageCenterSection: section },
}));

const leftOutletRoutes: Routes = [
  // Auxiliary outlet routes (left panel)
  {
    path: 'controls',
    outlet: 'left',
    loadComponent: () => import('./page/public/intro'),
  },
  {
    path: 'menu',
    outlet: 'left',
    loadComponent: () => import('./page/public/intro'),
  },
  {
    path: 'intro',
    outlet: 'left',
    loadComponent: () => import('./page/public/intro'),
  },
  {
    path: 'registration',
    outlet: 'left',
    loadComponent: () => import('./page/public/registration'),
  },
  {
    path: 'login',
    outlet: 'left',
    loadComponent: () => import('./page/public/login'),
  },
  {
    path: 'character-setup',
    outlet: 'left',
    loadComponent: () => import('./page/character/character-setup'),
    canActivate: [authGuard],
  },
  {
    path: 'character-list',
    outlet: 'left',
    loadComponent: () => import('./page/character/character-list'),
    canActivate: [authGuard],
  },
  {
    path: 'game-join',
    outlet: 'left',
    loadComponent: () => import('./page/game/game-join'),
    canActivate: [authGuard],
  },
  {
    path: 'opening-cold-boot',
    outlet: 'left',
    loadComponent: () => import('./page/opening/cold-boot'),
    canActivate: [authGuard],
  },
  {
    path: 'stellar-initiation',
    outlet: 'left',
    loadComponent: () => import('./page/game/stellar-initiation'),
    canActivate: [authGuard],
  },
  {
    path: 'character-profile',
    outlet: 'left',
    loadComponent: () => import('./page/game/character-profile'),
    canActivate: [authGuard],
  },
  {
    path: 'contacts',
    outlet: 'left',
    loadComponent: () => import('./page/game/contacts'),
    canActivate: [authGuard],
  },
  ...messageCenterRoutes,
  {
    path: 'mission-board',
    outlet: 'left',
    loadComponent: () => import('./page/game/mission-board'),
    canActivate: [authGuard],
  },
  {
    path: 'viewer',
    outlet: 'left',
    loadComponent: () => import('./page/game/viewer'),
    canActivate: [authGuard],
  },
  {
    path: 'ship-hangar',
    outlet: 'left',
    loadComponent: () => import('./page/game/ship-hangar'),
    canActivate: [authGuard],
  },
  {
    path: 'solar-system-details/:solarSystemId',
    outlet: 'left',
    loadComponent: () => import('./page/game/solar-system-details'),
    canActivate: [authGuard],
  },
  {
    path: 'ship-view-inventory',
    outlet: 'left',
    loadComponent: () => import('./page/game/ship-view-inventory'),
    canActivate: [authGuard],
  },
  {
    path: 'repair-retrofit',
    outlet: 'left',
    loadComponent: () => import('./page/game/repair-retrofit'),
    canActivate: [authGuard],
  },
  {
    path: 'market-hub',
    outlet: 'left',
    loadComponent: () => import('./page/game/market-hub'),
    canActivate: [authGuard],
  },
  {
    path: 'fabrication-lab',
    outlet: 'left',
    loadComponent: () => import('./page/game/fabrication-lab'),
    canActivate: [authGuard],
  },
  {
    path: 'game-main',
    outlet: 'left',
    loadComponent: () => import('./page/game/game-main'),
    canActivate: [authGuard],
  },
  {
    path: 'settings',
    outlet: 'left',
    loadComponent: () => import('./page/game/settings'),
  },
  {
    path: 'logout',
    outlet: 'left',
    loadComponent: () => import('./page/game/logout'),
    canActivate: [authGuard],
  },
];

const rightOutletRoutes: Routes = [
  // Right panel – Angular page routes (replaces ngt-canvas when active).
  //
  // Dismissible overlay pages must render <app-overlay-close-button /> inside their root
  // element so the user can close the pane. The button absolutely positions itself against the
  // nearest positioned ancestor, so the page's root element must set `position: relative`.
  //
  // Only *card* overlays are dismissible: panes with a margin/border-radius that float over the
  // still-visible primary scene. These panes are deliberate exceptions:
  //   - `opening-cold-boot-scan`   – scripted, pointer-events-none
  //   - `character-bust-preview`   – a structural half of the character-setup form, not an overlay
  //   - `viewer-scene`,`planet-view`,`station-view` – full-pane scenes (`position: absolute; inset: 0` with an
  //     opaque background) that fully occlude the primary scene. There is no card to "close", and
  //     they form a drill-down chain (viewer -> viewer-scene -> planet-view) with its own "up"
  //     navigation, which a close button would bypass.
  {
    path: 'ship-view-specs',
    outlet: 'right',
    loadComponent: () => import('./page/game/ship-view-specs'),
    canActivate: [authGuard],
  },
  {
    path: 'item-view-specs',
    outlet: 'right',
    loadComponent: () => import('./page/game/item-view-specs'),
    canActivate: [authGuard],
  },
  {
    path: 'opening-cold-boot-scan',
    outlet: 'right',
    loadComponent: () => import('./page/opening/cold-boot-scan'),
    canActivate: [authGuard],
  },
  {
    path: 'repair-retrofit-items',
    outlet: 'right',
    loadComponent: () => import('./page/game/repair-retrofit-items'),
    canActivate: [authGuard],
  },
  {
    path: 'repair-retrofit-ship-detail',
    outlet: 'right',
    loadComponent: () => import('./page/game/repair-retrofit-ship-detail'),
    canActivate: [authGuard],
  },
  {
    path: 'repair-retrofit-system-detail',
    outlet: 'right',
    loadComponent: () => import('./page/game/repair-retrofit-system-detail'),
    canActivate: [authGuard],
  },
  {
    path: 'repair-retrofit-item-detail',
    outlet: 'right',
    loadComponent: () => import('./page/game/repair-retrofit-item-detail'),
    canActivate: [authGuard],
  },
  {
    path: 'print-queue',
    outlet: 'right',
    loadComponent: () => import('./page/game/print-queue'),
    canActivate: [authGuard],
  },
  {
    path: 'viewer-scene/:solarSystemId',
    outlet: 'right',
    loadComponent: () => import('./page/game/viewer-scene'),
    canActivate: [authGuard],
  },
  {
    path: 'station-view/:solarSystemId/:bodyId',
    outlet: 'right',
    loadComponent: () => import('./page/game/station-view'),
    canActivate: [authGuard],
  },
  {
    path: 'planet-view/:solarSystemId/:bodyId',
    outlet: 'right',
    loadComponent: () => import('./page/game/planet-view'),
    canActivate: [authGuard],
  },
  {
    path: 'mission-board',
    outlet: 'right',
    loadComponent: () => import('./page/game/mission-board'),
    canActivate: [authGuard],
  },
  {
    path: 'character-bust-preview',
    outlet: 'right',
    loadComponent: () => import('./page/character/character-bust-preview-pane'),
    canActivate: [authGuard],
  },
];

const routes: Routes = [
  ...primaryRoutes,
  ...leftOutletRoutes,
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () => {
      const router = inject(Router);
      const navigation = router.currentNavigation();
      if (!navigation) throw new Error('Root splash redirect requires an active navigation.');
      const target = router.parseUrl('/splash(left:intro)');
      target.queryParams = navigation.extractedUrl.queryParams;
      target.fragment = navigation.extractedUrl.fragment;
      return target;
    },
  },
  ...rightOutletRoutes,
];

export default routes;
