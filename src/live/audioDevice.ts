// Headset choice (George, 2026-12-01: "how to have the audio from dispatch play through my headset"): which speaker
// and microphone Dispatch calls use, remembered on this computer. Chrome plays a page's sound on the computer's
// default output unless the page picks one (setSinkId), so Dispatch picks the agent's choice for the call audio and its ring.
const SPK = 'dispatch-speaker', MIC = 'dispatch-mic';
const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const subs = new Set<(id: string) => void>();

export const speakerId = () => read(SPK);
export const micId = () => read(MIC);
export function setSpeaker(id: string) { try { localStorage.setItem(SPK, id); } catch { /* */ } for (const f of subs) f(id); }
export function setMic(id: string) { try { localStorage.setItem(MIC, id); } catch { /* */ } }
export function onSpeaker(f: (id: string) => void) { subs.add(f); return () => { subs.delete(f); }; }
export const canPickSpeaker = () => typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

type Sinkable = { setSinkId?: (id: string) => Promise<void> };
/** Sends an audio element (or an AudioContext) to the chosen speaker; '' = the computer's default. */
export function applySpeaker(target: unknown, id = speakerId()) {
  const t = target as Sinkable | null;
  if (!t?.setSinkId) return;
  void t.setSinkId(id || '').catch(() => { if (id) void t.setSinkId!('').catch(() => {}); });   // unplugged: back to the default
}

/** The computer's speakers and microphones, with names (asks for the microphone once so the names show). */
export async function listDevices(): Promise<{ speakers: MediaDeviceInfo[]; mics: MediaDeviceInfo[]; named: boolean }> {
  if (!navigator.mediaDevices?.enumerateDevices) return { speakers: [], mics: [], named: false };
  let all = await navigator.mediaDevices.enumerateDevices();
  if (!all.some(d => d.label)) {
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); all = await navigator.mediaDevices.enumerateDevices(); }
    catch { /* no microphone permission: devices show without names */ }
  }
  return { speakers: all.filter(d => d.kind === 'audiooutput'), mics: all.filter(d => d.kind === 'audioinput'), named: all.some(d => d.label) };
}

/** A short beep on the chosen speaker, to check it. */
export async function testSpeaker(id: string) {
  const a = new Audio('data:audio/wav;base64,' + beepWav());
  applySpeaker(a, id);
  await a.play().catch(() => {});
}
function beepWav(): string {
  const rate = 8000, n = rate * 0.6, data = new Uint8Array(44 + n);
  const v = new DataView(data.buffer);
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) data[44 + i] = 128 + Math.round(40 * Math.sin((2 * Math.PI * 660 * i) / rate) * Math.min(1, (n - i) / 400));
  let b = ''; for (const x of data) b += String.fromCharCode(x);
  return btoa(b);
}
