// Re-render the menu avatars from the same meshes and palettes used in the race.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from '../server.mjs';

const server = await startServer({
  host: '127.0.0.1', port: 0, dbPath: ':memory:',
  requireTelegram: false, botToken: '', botUsername: '',
});
let browser;
try {
  const options = {
    executablePath: process.env.BROWSER_PATH,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  };
  browser = await chromium.launch(options).catch(() => chromium.launch({ ...options, channel: 'chrome' }));
  const page = await browser.newPage();
  await page.route(server.url + '/portraits', route => route.fulfill({
    contentType: 'text/html',
    body: '<script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script>',
  }));
  await page.goto(server.url + '/portraits');
  const portraits = await page.evaluate(async () => {
    const T = await import('three');
    const { createRunner } = await import('/runner.js');
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: false });
    renderer.setSize(64, 64);
    const scene = new T.Scene();
    const key = new T.DirectionalLight('#fff2d9', 1.58);
    key.position.set(-3, 6, 5);
    scene.add(new T.HemisphereLight('#fffaf6', '#d7c9e1', 2.06), key);
    const result = {};
    for (const [skin, radius, center, yaw] of [
      ['cat', .695, 1.245, -.076],
      ['human', .602, 1.207, .105],
      ['rabbit', .648, 1.194, -.092],
      ['spider', .807, 1.137, -.088],
      ['dash', .648, 1.2, -.142],
    ]) {
      const actor = createRunner(0, skin);
      // Keep the tip of the kitten's tail behind the body for the headshot.
      if (skin === 'cat') actor.root.getObjectByName('tail').rotation.set(.47, -.94, 0);
      actor.root.rotation.y = Math.PI + yaw;
      scene.add(actor.root);
      const camera = new T.OrthographicCamera(-radius, radius, radius, -radius, .1, 10);
      camera.position.set(0, center + .11, 5);
      camera.lookAt(0, center, 0);
      renderer.render(scene, camera);
      result[skin] = renderer.domElement.toDataURL('image/png').split(',')[1];
      actor.dispose();
    }
    renderer.dispose();
    return result;
  });
  for (const [skin, bytes] of Object.entries(portraits)) {
    if (process.argv.length>2 && !process.argv.slice(2).includes(skin)) continue;
    await writeFile(new URL(`../public/${skin}.png`, import.meta.url), Buffer.from(bytes, 'base64'));
  }
} finally {
  await browser?.close();
  await server.close();
}
