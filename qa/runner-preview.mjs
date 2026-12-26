import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH,
  args: ['--enable-unsafe-swiftshader']
});
try {
  const width = 1500, height = 1080;
  const page = await browser.newPage({ viewport: {width, height} });
  page.on('console', l => console.log(l.text()));
  page.on('pageerror', e => console.error(e.message));
  await page.route('http://localhost/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') {
      await route.fulfill({
        contentType: 'text/html',
        body: '<body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script></body>'
      });
    } else {
      await route.fulfill({ contentType: 'application/javascript', body: await readFile('.' + path) });
    }
  });
  await page.goto('http://localhost/');
  await page.evaluate(async () => {
    const THREE = await import('three');
    const { createRunner } = await import('/public/runner.js');
    const renderer = new THREE.WebGLRenderer({ antialias:true, preserveDrawingBuffer:true });
    renderer.setSize(innerWidth, innerHeight);
    document.body.appendChild(renderer.domElement);
    renderer.setScissorTest(true);
    const width = innerWidth / 5, height = innerHeight / 3;
    for (let i = 0; i < 15; i++) {
      const row = Math.floor(i / 5), col = i % 5;
      const skin = ['cat', 'human', 'rabbit'][row];
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(['#a7e3ff', '#ffe7c7', '#bfeadc'][row]);
      const camera = new THREE.PerspectiveCamera(25,width / height,0.1,50);
      camera.position.set(0,col === 1 ? 2.98 : 1.62,4.83);
      camera.lookAt(0,0.936,0);
      const hemi = new THREE.HemisphereLight('#fff9f3','#b3c5f8',2);
      const sun = new THREE.DirectionalLight('#fff0d4',2.1);
      sun.position.set(7,13,5);
      scene.add(hemi,sun);
      console.time('createRunner');
      const model = createRunner([0,0,2,1,4][col],skin);
      console.timeEnd('createRunner');
      model.root.rotation.y = [Math.PI,0,0.54,1.54,2.7][col];
      scene.add(model.root);
      const state = {vx:0, vy:0, vz:0, grounded:true};
      if ([2,3].includes(col)) state.vz = -7;
      if (col === 3) {
        state.grounded = false;
        state.vy = 6;
      }
      if (col === 4) state.finished = true;
      for (let k = 0;k < [0,2,28,28,48][col];k++) model.animate(1/60,state);
      renderer.setViewport(col*width,(2-row)*height,width,height);
      renderer.setScissor(col*width,(2-row)*height,width,height);
      renderer.render(scene,camera);
      if (col === 0) console.log(skin, JSON.stringify(renderer.info.render));
      model.dispose();
    }
  });
  if (process.argv.includes('--stdout')) console.log('PNG:'+(await page.screenshot()).toString('base64'));
  else await page.screenshot({path: 'qa/runner.png'});
} finally {
  await browser.close();
}
