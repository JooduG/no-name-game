const MASTER_VOLUME = 0.6;
const MUTE_STORAGE_KEY = "no-name-game:muted";
const RESUME_TIMEOUT_MS = 1500;

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let audio_context: AudioContext | null = null;
let master_gain: GainNode | null = null;
let noise_buffer: AudioBuffer | null = null;
let muted = read_stored_mute();

function read_stored_mute(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function write_stored_mute(value: boolean): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, value ? "true" : "false");
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function create_noise_buffer(context: AudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 0.5);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function get_audio_context(): AudioContext | null {
  if (audio_context) return audio_context;
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
  if (!AudioContextClass) return null;

  audio_context = new AudioContextClass();
  master_gain = audio_context.createGain();
  master_gain.gain.value = muted ? 0 : MASTER_VOLUME;
  master_gain.connect(audio_context.destination);
  noise_buffer = create_noise_buffer(audio_context);
  return audio_context;
}

export function unlock_audio(): void {
  const context = get_audio_context();
  if (!context || context.state !== "suspended") return;
  const timeout = new Promise((resolve) => setTimeout(resolve, RESUME_TIMEOUT_MS));
  Promise.race([context.resume(), timeout]).catch(() => {});
}

export function is_muted(): boolean {
  return muted;
}

export function set_muted(value: boolean): boolean {
  muted = Boolean(value);
  write_stored_mute(muted);
  if (audio_context && master_gain) {
    master_gain.gain.setValueAtTime(muted ? 0 : MASTER_VOLUME, audio_context.currentTime);
  }
  return muted;
}

export function toggle_mute(): boolean {
  return set_muted(!muted);
}

export function destroy_audio(): void {
  if (!audio_context) return;
  const to_close = audio_context;
  audio_context = null;
  master_gain = null;
  noise_buffer = null;
  to_close.close().catch(() => {});
}

function cleanup_on_ended(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
  source.onended = () => {
    source.onended = null;
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
  };
}

function ready_context(volume: number): AudioContext | null {
  if (muted || volume <= 0) return null;
  const context = get_audio_context();
  if (!context || !master_gain || context.state === "closed") return null;
  return context;
}

export function play_sword_swing(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;
  const duration = 0.18;
  const start_freq = 850 + Math.random() * 300;
  const end_freq = 210 + Math.random() * 100;

  const noise = context.createBufferSource();
  noise.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 2.2;
  filter.frequency.setValueAtTime(start_freq, now);
  filter.frequency.exponentialRampToValueAtTime(end_freq, now + duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.45 * volume, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(master_gain);
  cleanup_on_ended(noise, [noise, filter, gain]);
  noise.start(now);
  noise.stop(now + duration + 0.01);

  const body = context.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(170 + Math.random() * 40, now);
  body.frequency.exponentialRampToValueAtTime(75 + Math.random() * 20, now + 0.14);

  const body_gain = context.createGain();
  body_gain.gain.setValueAtTime(0.22 * volume, now);
  body_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

  body.connect(body_gain);
  body_gain.connect(master_gain);
  cleanup_on_ended(body, [body, body_gain]);
  body.start(now);
  body.stop(now + 0.15);
}

export function play_dummy_hit(volume = 1, strength = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;
  const clamped_strength = Math.max(0.5, Math.min(2, strength));
  const scaled_volume = volume * (0.85 + 0.15 * clamped_strength);

  const thud = context.createOscillator();
  thud.type = "sine";
  thud.frequency.setValueAtTime(95 * (0.9 + 0.1 * clamped_strength), now);
  thud.frequency.exponentialRampToValueAtTime(45, now + 0.12);

  const thud_gain = context.createGain();
  thud_gain.gain.setValueAtTime(0.55 * scaled_volume, now);
  thud_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

  thud.connect(thud_gain);
  thud_gain.connect(master_gain);
  cleanup_on_ended(thud, [thud, thud_gain]);
  thud.start(now);
  thud.stop(now + 0.13);

  const tick = context.createOscillator();
  tick.type = "sine";
  tick.frequency.setValueAtTime(2400, now);
  tick.frequency.exponentialRampToValueAtTime(1600, now + 0.03);

  const tick_gain = context.createGain();
  tick_gain.gain.setValueAtTime(0.18 * scaled_volume, now);
  tick_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

  tick.connect(tick_gain);
  tick_gain.connect(master_gain);
  cleanup_on_ended(tick, [tick, tick_gain]);
  tick.start(now);
  tick.stop(now + 0.035);
}

export function play_player_hurt(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;

  const tone = context.createOscillator();
  tone.type = "triangle";
  tone.frequency.setValueAtTime(300, now);
  tone.frequency.exponentialRampToValueAtTime(150, now + 0.15);

  const tone_gain = context.createGain();
  tone_gain.gain.setValueAtTime(0.45 * volume, now);
  tone_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

  tone.connect(tone_gain);
  tone_gain.connect(master_gain);
  cleanup_on_ended(tone, [tone, tone_gain]);
  tone.start(now);
  tone.stop(now + 0.16);

  const click = context.createBufferSource();
  click.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1400;
  filter.Q.value = 1.5;

  const click_gain = context.createGain();
  click_gain.gain.setValueAtTime(0.28 * volume, now);
  click_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

  click.connect(filter);
  filter.connect(click_gain);
  click_gain.connect(master_gain);
  cleanup_on_ended(click, [click, filter, click_gain]);
  click.start(now);
  click.stop(now + 0.03);
}

export function play_footstep(volume = 1, is_left = true) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;
  const duration = 0.045;

  const noise = context.createBufferSource();
  noise.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = is_left ? 420 : 500;

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.16 * volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(master_gain);
  cleanup_on_ended(noise, [noise, filter, gain]);
  noise.start(now);
  noise.stop(now + duration + 0.005);
}

export function play_dummy_respawn(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;

  const first = context.createOscillator();
  first.type = "sine";
  first.frequency.setValueAtTime(660, now);
  const first_gain = context.createGain();
  first_gain.gain.setValueAtTime(0.001, now);
  first_gain.gain.linearRampToValueAtTime(0.28 * volume, now + 0.01);
  first_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  first.connect(first_gain);
  first_gain.connect(master_gain);
  cleanup_on_ended(first, [first, first_gain]);
  first.start(now);
  first.stop(now + 0.12);

  const second = context.createOscillator();
  second.type = "sine";
  second.frequency.setValueAtTime(880, now + 0.09);
  const second_gain = context.createGain();
  second_gain.gain.setValueAtTime(0.001, now + 0.09);
  second_gain.gain.linearRampToValueAtTime(0.32 * volume, now + 0.1);
  second_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
  second.connect(second_gain);
  second_gain.connect(master_gain);
  cleanup_on_ended(second, [second, second_gain]);
  second.start(now + 0.09);
  second.stop(now + 0.26);
}

export function play_bow_draw(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;
  const duration = 0.15;

  const noise = context.createBufferSource();
  noise.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 3;
  filter.frequency.setValueAtTime(400, now);
  filter.frequency.exponentialRampToValueAtTime(1400, now + duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.22 * volume, now + duration * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(master_gain);
  cleanup_on_ended(noise, [noise, filter, gain]);
  noise.start(now);
  noise.stop(now + duration + 0.01);
}

export function play_arrow_release(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;

  const snap = context.createOscillator();
  snap.type = "triangle";
  snap.frequency.setValueAtTime(520, now);
  snap.frequency.exponentialRampToValueAtTime(180, now + 0.045);

  const snap_gain = context.createGain();
  snap_gain.gain.setValueAtTime(0.32 * volume, now);
  snap_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

  snap.connect(snap_gain);
  snap_gain.connect(master_gain);
  cleanup_on_ended(snap, [snap, snap_gain]);
  snap.start(now);
  snap.stop(now + 0.05);

  const noise = context.createBufferSource();
  noise.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(1800, now);
  filter.frequency.exponentialRampToValueAtTime(700, now + 0.11);

  const noise_gain = context.createGain();
  noise_gain.gain.setValueAtTime(0.26 * volume, now);
  noise_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

  noise.connect(filter);
  filter.connect(noise_gain);
  noise_gain.connect(master_gain);
  cleanup_on_ended(noise, [noise, filter, noise_gain]);
  noise.start(now);
  noise.stop(now + 0.12);
}

export function play_slime_land(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;
  const duration = 0.07;

  const noise = context.createBufferSource();
  noise.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 3.2;
  filter.frequency.setValueAtTime(500, now);
  filter.frequency.exponentialRampToValueAtTime(1100, now + duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.18 * volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(master_gain);
  cleanup_on_ended(noise, [noise, filter, gain]);
  noise.start(now);
  noise.stop(now + duration + 0.01);

  const blip = context.createOscillator();
  blip.type = "sine";
  blip.frequency.setValueAtTime(180, now);
  blip.frequency.exponentialRampToValueAtTime(110, now + 0.06);

  const blip_gain = context.createGain();
  blip_gain.gain.setValueAtTime(0.14 * volume, now);
  blip_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

  blip.connect(blip_gain);
  blip_gain.connect(master_gain);
  cleanup_on_ended(blip, [blip, blip_gain]);
  blip.start(now);
  blip.stop(now + 0.065);
}

export function play_slime_death(volume = 1) {
  const context = ready_context(volume);
  if (!context || !master_gain) return;
  const now = context.currentTime;
  const duration = 0.18;

  const noise = context.createBufferSource();
  noise.buffer = noise_buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 2.0;
  filter.frequency.setValueAtTime(900, now);
  filter.frequency.exponentialRampToValueAtTime(260, now + duration);

  const gain = context.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.32 * volume, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(master_gain);
  cleanup_on_ended(noise, [noise, filter, gain]);
  noise.start(now);
  noise.stop(now + duration + 0.01);

  const bubble = context.createOscillator();
  bubble.type = "sine";
  bubble.frequency.setValueAtTime(180, now);
  bubble.frequency.exponentialRampToValueAtTime(60, now + 0.15);

  const bubble_gain = context.createGain();
  bubble_gain.gain.setValueAtTime(0.28 * volume, now);
  bubble_gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

  bubble.connect(bubble_gain);
  bubble_gain.connect(master_gain);
  cleanup_on_ended(bubble, [bubble, bubble_gain]);
  bubble.start(now);
  bubble.stop(now + 0.16);
}
