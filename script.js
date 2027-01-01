{
/* ===== 遊戲設定：想調整玩法改這裡 ===== */
const GAME_SECONDS = 30;
const POINTS = { mole: 10, gold: 30, bunny: -20 };
const LEVELS = {                 // stay：停留毫秒，gap：出現間隔毫秒
  easy:   { stay: 2200, gap: 1150 },
  normal: { stay: 1500, gap: 850 },
  hard:   { stay: 1000, gap: 620 }
};

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('mole-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('mole-' + k, v); } catch {} }
};

/* ===== 產生九個地洞 ===== */
$('holes').innerHTML = Array.from({ length: 9 }, (_, i) => `
<button class="hole" aria-label="第 ${i + 1} 個洞"><svg viewBox="0 -24 200 200">
<path d="M4 153q8-17 23-22 8-18 25-18 13-13 29-8 17-13 34-4 18-10 33 4 18-5 27 12 16 6 22 24l-8 14q-88 25-177-1z" fill="${i % 2 ? '#80502f' : '#895735'}"/>
<path d="M15 148q9-14 24-16 7-13 21-12 12-11 25-5 15-10 29-2 16-8 29 4 15-4 22 10 13 5 17 18-51-14-98-14t-91 17z" fill="#a16b43"/>
<path d="M19 143l6-9 9 2 2 8-8 5zM163 139l7-8 9 5 1 8-10 3z" fill="#704329"/>
<path d="M30 154l5-7 8 3-2 7-7 2zM158 154l6-8 8 4-2 8-8 1z" fill="#bd8957"/>
<ellipse cx="100" cy="132" rx="70" ry="25" fill="#32180b"/>
<ellipse cx="100" cy="129" rx="62" ry="19" fill="#482514" opacity=".8"/>
<g clip-path="url(#mouth)"><g class="pop"><use class="who" href="#mole"/>
<g class="eyes"><ellipse cx="80" cy="66" rx="6" ry="9" fill="#160d08"/><ellipse cx="120" cy="66" rx="6" ry="9" fill="#160d08"/><circle cx="82" cy="62.500" r="2.500" fill="#fff"/><circle cx="122" cy="62.500" r="2.500" fill="#fff"/></g>
<path class="dizzy" d="M73 59l14 14m0-14L73 73M113 59l14 14m0-14l-14 14" stroke="#22120a" stroke-width="5" stroke-linecap="round"/></g></g>
<path d="M31 137a69 22 0 0 0 138 0" fill="none" stroke="#c18a57" stroke-width="6" stroke-linecap="round"/>
<path d="M12 159l8-12 8 7 6-8 8 13zM158 159l7-12 8 7 8-9 8 16z" fill="#75482b"/>
<path d="M8 168l-5-20 11 12 5-17 6 25zM172 170l4-22 8 14 10-13-4 21z" fill="var(--tuft)"/>
<g class="mallet"><path d="M112 38l82 26" stroke="#e8b06a" stroke-width="12" stroke-linecap="round"/><g transform="rotate(18 100 34)"><rect x="76" y="-6" width="46" height="80" rx="9" fill="#d9372b"/><path d="M76 8h46M76 60h46" stroke="#ffd43b" stroke-width="7"/></g></g>
</svg></button>`).join('');
const holes = [...document.querySelectorAll('.hole')].map(el => ({ el, type: null, until: 0, freeAt: 0 }));

/* ===== 遊戲狀態 ===== */
let state = 'ready';             // ready | playing | paused | over
let clock = 0, last = 0, nextSpawn = 0, lastHole = -1;
let score = 0, combo = 0, topCombo = 0, hits = 0, swings = 0, level = 'normal';

/* ===== 音效 ===== */
let audio, soundOn = store.get('sound') !== 'off';
function beep(from, to, len, type = 'square') {
  if (!soundOn) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume().catch(() => {});
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(.12, t);
    g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + len);
  } catch {}
}
function showSound() { $('sound').setAttribute('aria-pressed', soundOn); }

/* ===== 畫面更新 ===== */
const multiplier = () => Math.min(3, 1 + Math.floor(combo / 5));
const bestScore = () => Number(store.get('best-' + level)) || 0;
function showHud() {
  const left = Math.max(0, GAME_SECONDS - clock / 1000);
  $('score').textContent = score;
  $('time').textContent = Math.ceil(left);
  $('combo').textContent = combo + (multiplier() > 1 ? ' ×' + multiplier() : '');
  $('best').textContent = Math.max(bestScore(), score);
  $('bar').style.transform = `scaleX(${left / GAME_SECONDS})`;
}
function floatText(hole, text, bad) {
  const s = document.createElement('span');
  s.className = 'pts' + (bad ? ' bad' : '');
  s.textContent = text;
  hole.el.append(s);
  setTimeout(() => s.remove(), 750);
}

/* ===== 地鼠出現與縮回 ===== */
function spawn() {
  const free = holes.filter((h, i) => !h.type && clock >= h.freeAt && i !== lastHole);
  if (!free.length) return;
  const h = free[Math.floor(Math.random() * free.length)], r = Math.random();
  lastHole = holes.indexOf(h);
  h.type = r < .1 ? 'gold' : r < .22 ? 'bunny' : 'mole';
  const speed = 1 - .2 * clock / (GAME_SECONDS * 1000);     // 越到後面越快
  h.until = clock + LEVELS[level].stay * speed * (h.type === 'gold' ? .8 : 1);
  h.el.querySelector('.who').setAttribute('href', '#' + h.type);
  h.el.classList.remove('hit');
  h.el.classList.add('up');
}
function hide(h) {
  h.type = null;
  h.freeAt = clock + 380;
  h.el.classList.remove('up');
}

/* ===== 揮槌與計分 ===== */
function whack(i) {
  if (state !== 'playing') return;
  const h = holes[i];
  swings++;
  h.el.classList.remove('whack');
  void h.el.getBoundingClientRect();                        // 讓動畫可以重播
  h.el.classList.add('whack');
  if (!h.type) {
    combo = 0;
    beep(160, 90, .08, 'triangle');
  } else {
    const bad = h.type === 'bunny';
    let gain = POINTS[h.type];
    if (bad) {
      combo = 0;
      beep(300, 80, .3, 'sawtooth');
    } else {
      combo++; hits++;
      topCombo = Math.max(topCombo, combo);
      gain *= multiplier();
      beep(h.type === 'gold' ? 700 : 420, h.type === 'gold' ? 1400 : 760, .12);
    }
    score = Math.max(0, score + gain);
    floatText(h, gain > 0 ? '+' + gain : '−' + -gain, bad);
    h.el.classList.add('hit');
    hide(h);
  }
  showHud();
}

/* ===== 開始、暫停、結束 ===== */
function openPanel(title, text, button, final) {
  $('ptitle').textContent = title;
  $('ptext').textContent = text;
  $('go').textContent = button;
  $('final').hidden = final === undefined;
  $('final').textContent = final ?? '';
  $('levels').hidden = state === 'paused';
  $('levels').style.display = state === 'paused' ? 'none' : '';
  $('restart').hidden = state !== 'paused';
  $('panel').hidden = false;
}
function resetGame() {
  clock = score = combo = topCombo = hits = swings = 0;
  nextSpawn = 400;
  lastHole = -1;
  holes.forEach(h => {
    h.type = null;
    h.until = h.freeAt = 0;
    h.el.classList.remove('up', 'hit', 'whack');
    h.el.querySelectorAll('.pts').forEach(text => text.remove());
  });
  showHud();
}
function start() {
  if (state !== 'paused') resetGame();
  state = 'playing';
  $('panel').hidden = true;
  last = performance.now();
  beep(520, 780, .15);
  showHud();
  requestAnimationFrame(tick);
}
function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  openPanel('暫停中', '地鼠也在喘口氣。', '繼續遊戲');
}
function restart() {
  if (state !== 'paused') return;
  state = 'ready';
  resetGame();
  openPanel('準備好槌子了嗎？', '地鼠 +10，金地鼠 +30，打到兔子 −20。每連續打中 5 下，倍率加 1，最高 3 倍。', '開始遊戲');
}
function finish() {
  state = 'over';
  holes.forEach(hide);
  const old = bestScore(), record = score > old;
  if (record) store.set('best-' + level, score);
  showHud();
  const rate = swings ? Math.round(hits / swings * 100) : 0;
  openPanel(record ? '新的最高分！' : '時間到！', `打中 ${hits} 隻，命中率 ${rate}%，最長連擊 ${topCombo}。`, '再玩一次', score);
  // 避免還在連點時不小心按到「再玩一次」
  $('go').disabled = true;
  setTimeout(() => { $('go').disabled = false; }, 700);
  beep(780, 260, .5, 'triangle');
}
function tick(now) {
  if (state !== 'playing') return;
  clock += Math.min(100, now - last);
  last = now;
  holes.forEach(h => { if (h.type && clock >= h.until) hide(h); });
  if (clock >= nextSpawn) {
    spawn();
    nextSpawn = clock + LEVELS[level].gap * (1 - .2 * clock / (GAME_SECONDS * 1000));
  }
  showHud();
  if (clock >= GAME_SECONDS * 1000) finish();
  else requestAnimationFrame(tick);
}

/* ===== 操作：滑鼠、觸控、鍵盤 ===== */
holes.forEach((h, i) => {
  h.el.addEventListener('pointerdown', e => { if (e.button === 0) whack(i); });
  h.el.addEventListener('click', e => { if (e.detail === 0) whack(i); });   // Enter / 空白鍵
});
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-9]$/.test(e.key)) whack(e.key - 1);
  else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') state === 'paused' ? start() : pause();
});
$('go').addEventListener('click', () => start());
$('restart').addEventListener('click', restart);
$('pause').addEventListener('click', () => state === 'paused' ? start() : pause());
$('sound').addEventListener('click', () => { soundOn = !soundOn; store.set('sound', soundOn ? 'on' : 'off'); showSound(); });
$('levels').addEventListener('change', e => {
  level = e.target.value;
  store.set('level', level);
  if (state === 'over') $('best').textContent = bestScore(); else showHud();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

const saved = store.get('level');
if (Object.hasOwn(LEVELS, saved ?? '')) { level = saved; $('lv-' + level).checked = true; }
showSound();
showHud();
}
