// Turn instructions, arrows and spoken directions.

const S = (d) => `<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICONS = {
  straight: S('<path d="M22 38V9"/><path d="M13 18l9-9 9 9"/>'),
  right: S('<path d="M14 38V25a9 9 0 0 1 9-9h12"/><path d="M28 9l7 7-7 7"/>'),
  left: S('<path d="M30 38V25a9 9 0 0 0-9-9H9"/><path d="M16 9l-7 7 7 7"/>'),
  'slight right': S('<path d="M16 38V27l15-15"/><path d="M20 11h11v11"/>'),
  'slight left': S('<path d="M28 38V27L13 12"/><path d="M24 11H13v11"/>'),
  'sharp right': S('<path d="M15 38V14a6 6 0 0 1 10.5-4l8.5 9.5"/><path d="M34 10.5v9h-9"/>'),
  'sharp left': S('<path d="M29 38V14a6 6 0 0 0-10.5-4L10 19.5"/><path d="M10 10.5v9h9"/>'),
  uturn: S('<path d="M30 38V18a8 8 0 0 0-16 0v12"/><path d="M8 24l6 7 6-7"/>'),
  roundabout: S('<circle cx="20" cy="19" r="7.5"/><path d="M20 38V26.5"/><path d="M27.5 19H37"/><path d="M33 14.5l4.5 4.5-4.5 4.5"/>'),
  door: S('<path d="M12 39V7h20v32"/><path d="M6 39h32"/><circle cx="26" cy="23" r="1" fill="currentColor"/>')
};

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
const side = (m) => (m.includes('left') ? 'left' : 'right');

// One maneuver -> arrow + short words (max about 6 words)
export function instruction(st) {
  const m = st.mod || 'straight', t = st.type;
  if (t.includes('roundabout') || t === 'rotary') {
    const n = st.exit ? `the ${ORD[st.exit] || st.exit + 'th'} exit` : 'your exit';
    return { icon: 'roundabout', text: `Roundabout: take ${n}`, say: `At the roundabout, take ${n}` };
  }
  if (m === 'uturn') return { icon: 'uturn', text: 'Make a U-turn', say: 'Make a U-turn' };
  if (t === 'fork' || t === 'merge' || t === 'on ramp' || t === 'off ramp') {
    if (m === 'straight') return { icon: 'straight', text: 'Keep straight', say: 'Keep straight' };
    return { icon: `slight ${side(m)}`, text: `Keep ${side(m)}`, say: `Keep ${side(m)}` };
  }
  if (m === 'straight') return { icon: 'straight', text: t === 'new name' || t === 'continue' ? 'Continue' : 'Go straight', say: 'Continue straight' };
  if (m.startsWith('slight')) return { icon: m, text: `Bear ${side(m)}`, say: `Bear ${side(m)}` };
  if (m.startsWith('sharp')) return { icon: m, text: `Sharp ${side(m)}`, say: `Turn sharp ${side(m)}` };
  if (t === 'end of road') return { icon: m, text: `Turn ${m} at the end`, say: `At the end of the road, turn ${m}` };
  return { icon: m in ICONS ? m : 'straight', text: `Turn ${m}`, say: `Turn ${m}` };
}

/* ---------- spoken directions ---------- */
let on = false;
try { on = localStorage.getItem('voordeur-voice') === 'on'; } catch (e) {}
export const voice = {
  get on() { return on; },
  set(v) { on = v; try { localStorage.setItem('voordeur-voice', v ? 'on' : 'off'); } catch (e) {} if (v) say('Voice on'); else speechSynthesis?.cancel(); }
};
let enVoice = null;
function pickVoice() { const vs = window.speechSynthesis ? speechSynthesis.getVoices() : []; enVoice = vs.find(v => /en-GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null; }
if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
export function say(text) {
  if (!on || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); if (enVoice) u.voice = enVoice; u.lang = enVoice?.lang || 'en-GB'; u.rate = 1.05;
  speechSynthesis.speak(u);
}
export function metres(m) { return m >= 1000 ? `${(m / 1000).toFixed(1)} kilometres` : `${Math.round(m / 10) * 10} metres`; }
