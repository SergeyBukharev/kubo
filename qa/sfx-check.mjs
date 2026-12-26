import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from '../server.mjs';

async function checkMusic(browser) {
  const server = await startServer({
    host: '127.0.0.1', port: 0, dbPath: ':memory:', botToken: '', requireTelegram: false,
  });
  const game = await browser.newPage({
    viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true,
  });
  try {
    let requests = 0;
    game.on('request', request => {
      if (request.url().endsWith('/cozy.mp3')) requests++;
    });
    await game.addInitScript(() => {
      // Simulate the two independent sources of foreground/background events.
      window.events = {};
      window.Telegram = { WebApp: {
        isVersionAtLeast: () => true, ready() {}, expand() {}, disableVerticalSwipes() {},
        BackButton: { onClick() { return this; }, show() {} },
        onEvent(key, fn) { window.events[key] = fn; },
      } };
      window.hidden = flag => {
        Object.defineProperty(document, 'hidden', { value: flag, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (target, ...rest) {
        if (target === this.context.destination) {
          window.meter ??= this.context.createAnalyser();
          connect.call(this, window.meter);
        }
        return connect.call(this, target, ...rest);
      };
      window.peak = () => {
        const samples = new Float32Array(window.meter.fftSize);
        window.meter.getFloatTimeDomainData(samples);
        return Math.max(...samples);
      };
      const start = AudioBufferSourceNode.prototype.start;
      window.loops = [];
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.loop) window.loops.push(this);
        return start.apply(this, args);
      };
    });
    const ready = () => game.waitForSelector('#status', { state: 'hidden' });
    await game.goto(server.url);
    await ready();
    assert.equal(requests, 0);
    assert.equal(await game.locator('#music').count(), 1);
    await game.tap('#menu');
    await game.waitForFunction(() => window.loops.length && window.peak() > 0.003);
    assert.equal(requests, 1);
    assert.ok(await game.evaluate(() => Math.abs(window.loops[0].buffer.duration - 24) < 0.1));
    await game.tap('#audio');
    assert.equal(await game.getAttribute('#audio', 'aria-pressed'), 'false');
    await game.waitForFunction(() => window.peak() > 0.003);
    await game.evaluate(() => window.events.deactivated());
    await game.waitForFunction(() => window.meter.context.state === 'suspended');
    await game.evaluate(() => { window.hidden(true); window.events.activated(); });
    assert.equal(await game.evaluate(() => window.meter.context.state), 'suspended');
    await game.evaluate(() => window.hidden(false));
    await game.waitForFunction(() => window.meter.context.state === 'running' && window.peak() > 0.003);
    await game.tap('#music');
    await game.waitForFunction(() => window.peak() < 0.0001);
    await game.reload();
    await ready();
    await game.keyboard.press('Escape');
    assert.ok(await game.isVisible('#music'), 'The key opening the audio menu also dismissed it');
    for (const selector of ['#audio', '#music']) {
      assert.equal(await game.getAttribute(selector, 'aria-pressed'), 'false');
    }
    assert.equal(requests, 1);
    await game.tap('#music');
    await game.waitForFunction(() => window.loops.length && window.peak() > 0.003);
    assert.equal(requests, 2);
    assert.equal(await game.evaluate(() => window.loops.length), 1);
    console.log('Music gesture, looping, foreground events and separate saved toggles OK');
  } finally {
    await game.close();
    await server.close();
  }
}

const script = await readFile(new URL('../public/sfx.js', import.meta.url));
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
try {
  await checkMusic(browser);
  const page = await browser.newPage();
  await page.route('http://localhost/**', route => route.fulfill(
    route.request().url().endsWith('.js')
      ? { contentType: 'application/javascript', body: script }
      : { contentType: 'text/html', body: '<button>Play</button>' }
  ));
  await page.goto('http://localhost/');
  await page.evaluate(async () => {
    // Tap the actual signal at the last audio node without changing playback.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target === this.context.destination) {
        window.meter = this.context.createAnalyser();
        window.meter.fftSize = 8192;
        connect.call(this, window.meter);
      }
      return connect.call(this, target, ...rest);
    };
    window.sfx = await import('/sfx.js');
    window.sfx.sound('jump');
    document.querySelector('button').onclick = window.sfx.unlockSound;
  });
  await page.click('button');
  const peaks = await page.evaluate(async () => {
    const { sound, setSound } = window.sfx;
    const samples = new Float32Array(window.meter.fftSize);
    const read = () => {
      window.meter.getFloatTimeDomainData(samples);
      return Math.max(Math.max(...samples), -Math.min(...samples));
    };
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const peaks = {};
    for (const name of ['jump', 'fall', 'land', 'spring', 'check', 'finish', 'coin', 'click']) {
      sound(name);
      await wait(90);
      peaks[name] = read();
      await wait(790);
      peaks[name + 'Tail'] = read();
    }
    sound('finish');
    await wait(30);
    setSound(false);
    sound('coin');
    await wait(320);
    peaks.mute = read();
    setSound(true);
    sound('click');
    await wait(60);
    peaks.unmute = read();
    return peaks;
  });
  for (const [name, peak] of Object.entries(peaks)) {
    if (name === 'mute' || name.endsWith('Tail')) assert.ok(peak < 0.001, name);
    else assert.ok(peak > 0.004 && peak < 0.1, `${name} peak ${peak}`);
  }
  for (const quiet of ['land', 'click']) {
    assert.ok(peaks[quiet] < 0.035, `${quiet} peak ${peaks[quiet]}`);
    assert.ok(peaks[quiet] < Math.min(peaks.jump, peaks.coin), quiet);
  }
  console.log(peaks);
} finally {
  await browser.close();
}
