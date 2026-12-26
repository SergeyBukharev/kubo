const volume = 0.3;
const musicVolume = 0.45;
let context, output, noise;
let enabled = true, active = true;
let musicEnabled = false, musicOutput, loading;
let track = 'cozy';
export function selectMusic(theme) {
  track = ['cozy','ice','canyon'][theme] || 'cozy';
}

// A single looping source keeps its position while its gain is muted.
async function syncMusic() {
  const ctx = context;
  if (!ctx || ctx.state === 'closed') return;
  if (!musicOutput) {
    if (!active || !musicEnabled || loading === ctx) return;
    loading = ctx;
    try {
      const response = await fetch('./'+track+'.mp3');
      if (!response.ok) return;
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (ctx !== context) return;
      const loop = ctx.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      loop.loopEnd = buffer.duration;
      musicOutput = ctx.createGain();
      musicOutput.gain.value = 0;
      loop.connect(musicOutput).connect(ctx.destination);
      loop.start();
    } catch {
      // Leave the effects usable. Enabling music again retries failed loads.
      return;
    } finally {
      if (loading === ctx) loading = null;
    }
  }
  musicOutput.gain.setTargetAtTime(musicEnabled ? musicVolume : 0, ctx.currentTime, musicEnabled ? 0.16 : 0.025);
}

export function setMusic(value) {
  musicEnabled = Boolean(value);
  syncMusic();
}

export function setAudioActive(value) {
  active = Boolean(value);
  if (!context || context.state === 'closed') return;
  if (active) {
    context.resume().catch(() => {});
    if (!musicOutput) syncMusic();
  } else {
    context.suspend().catch(() => {});
  }
}

// Call on a real input gesture, including after returning from the background.
export function unlockSound() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio || !active) return;
  try {
    if (!context || context.state === 'closed') {
      context = new Audio({ latencyHint: 'interactive' });
      output = context.createGain();
      output.gain.value = enabled ? volume : 0;
      // Soften the upper edge of the short rustles on phone speakers.
      const softener = context.createBiquadFilter();
      softener.type = 'lowpass';
      softener.Q.value = 0;
      softener.frequency.value = 2450;
      output.connect(softener).connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      musicOutput = null;
      syncMusic();
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch {
    // Some embedded browsers deny audio. Leave gameplay available.
    context = null;
  }
}

export function setSound(value) {
  enabled = Boolean(value);
  if (context) output.gain.setTargetAtTime(enabled ? volume : 0, context.currentTime, 0.006);
}

function play(source, envelopeInput, start, length, level, attack) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  envelopeInput.connect(gain);
  gain.connect(output);
  source.start(start);
  source.stop(start + length);
}

// A quick pitch bend at the attack gives the pop a soft, rounded tail.
function tone(from, to, length, level, bend = 0.035, delay = 0) {
  const start = context.currentTime + delay;
  const source = context.createOscillator();
  source.type = 'sine';
  source.frequency.setValueAtTime(from, start);
  source.frequency.exponentialRampToValueAtTime(to, start + bend);
  play(source, source, start, length, level, 0.007);
}

function rush(from, to, length, level, attack) {
  const start = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  source.connect(filter);
  play(source, filter, start, length, level, attack);
}

export function sound(name) {
  if (!enabled || !active || !context || context.state === 'closed') return;
  switch (name) {
    case 'jump':
      tone(235, 468, 0.18, 0.17);
      rush(520, 1380, 0.16, 0.095, 0.023);
      break;
    case 'fall':
      rush(980, 260, 0.43, 0.2, 0.055);
      tone(328, 133, 0.39, 0.102, 0.19);
      break;
    case 'land':
      // Two little paw pads touching down just apart.
      tone(179, 94, 0.095, 0.068);
      tone(163, 87, 0.11, 0.049, 0.035, 0.029);
      rush(780, 360, 0.148, 0.095, 0.013);
      break;
    case 'spring':
      tone(154, 676, 0.32, 0.193, 0.105);
      rush(460, 1870, 0.29, 0.147, 0.05);
      break;
    case 'check':
      tone(625, 664, 0.34, 0.165);
      tone(1327, 1368, 0.14, 0.032);
      break;
    case 'finish':
      rush(1890, 820, 0.54, 0.131, 0.045);
      tone(678, 804, 0.586, 0.172, 0.061);
      tone(1508, 1720, 0.31, 0.042, 0.061);
      break;
    case 'coin':
      tone(494, 904, 0.188, 0.151, 0.024);
      tone(1128, 1884, 0.105, 0.031, 0.024);
      break;
    case 'click':
      tone(415, 227, 0.069, 0.069, 0.024);
      break;
  }
}
