import { test as base, type Video } from '@playwright/test';

export { expect } from '@playwright/test';

export const test = base.extend({
  context: async ({ playwright, browserName, launchOptions, headless, channel, video }, use, testInfo) => {
    const configuredMode = typeof video === 'string' ? video : video.mode;
    const mode = configuredMode === 'retry-with-video' ? 'on-first-retry' : configuredMode;
    const recordVideo =
      mode === 'on' ||
      mode === 'retain-on-failure' ||
      mode === 'retain-on-failure-and-retries' ||
      (mode === 'retain-on-first-failure' && testInfo.retry === 0) ||
      (mode === 'on-first-retry' && testInfo.retry === 1) ||
      (mode === 'on-all-retries' && testInfo.retry > 0);
    const browser = await playwright[browserName].launch({ ...launchOptions, headless, channel });
    try {
      // Playwright applies test.use context options and artifact hooks to newContext.
      const context = await browser.newContext({
        recordVideo: recordVideo
          ? {
              dir: testInfo.outputPath('videos'),
              size: typeof video === 'object' ? video.size : undefined,
              fps: typeof video === 'object' ? video.fps : undefined,
              showActions: typeof video === 'object' ? video.show?.actions : undefined,
            }
          : undefined,
      });
      const videos: Video[] = [];
      context.on('page', (page) => {
        const recording = page.video();
        if (recording) videos.push(recording);
      });
      try {
        await use(context);
      } finally {
        await context.close();
        const preserveVideo =
          testInfo.status !== testInfo.expectedStatus ||
          mode === 'on' ||
          mode === 'on-first-retry' ||
          mode === 'on-all-retries' ||
          (mode === 'retain-on-failure-and-retries' && testInfo.retry > 0);
        for (const [index, recording] of videos.entries()) {
          if (preserveVideo) {
            await testInfo.attach(`video-${index + 1}`, {
              path: await recording.path(),
              contentType: 'video/webm',
            });
          } else {
            await recording.delete();
          }
        }
      }
    } finally {
      await browser.close();
    }
  },
});
