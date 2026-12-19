{
'use strict';
const { days: DAYS, exmap: EXMAP } = window.CAMP;
const PLAN = window.CAMP.plan || 1;
const TOTAL = DAYS.length;
const DAY_MS = 86400000;
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const SHORT = { 'Push Strength': 'Push S', 'Pull Strength': 'Pull S', 'Legs Strength': 'Legs S', 'Recovery': 'Recovery', 'Rest': 'Rest',
  'Chest & Triceps': 'Chest', 'Back & Biceps': 'Back', 'Shoulders & Abs': 'Delts', 'Chest & Back': 'Upper', 'Arms & Shoulders': 'Arms', 'Legs & Abs': 'Legs',
  'Push Hypertrophy': 'Push H', 'Pull Hypertrophy': 'Pull H', 'Legs Hypertrophy': 'Legs H' };
const DEFAULT_PROFILE = { start: window.CAMP.start || '2026-12-05', weight: null, height: null, age: null, sex: 'M', bmr: null, smm: null, fat: null, pbf: null, visceral: null, ibDate: '' };

/* ---------- storage: IndexedDB + localStorage mirror ---------- */
const DB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('camp55', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode); const st = t.objectStore('kv');
      const out = fn(st);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    get: k => tx('readonly', s => s.get(k)),
    set: (k, v) => tx('readwrite', s => { s.put(v, k); }),
    entries: async () => {
      const db = await open();
      return new Promise((res, rej) => {
        const out = {}; const t = db.transaction('kv'); const c = t.objectStore('kv').openCursor();
        c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
        t.oncomplete = () => res(out); t.onerror = () => rej(t.error);
      });
    },
    del: k => tx('readwrite', s => { s.delete(k); }),
    clear: () => tx('readwrite', s => { s.clear(); })
  };
})();

const S = { profile: { ...DEFAULT_PROFILE }, logs: {}, inbody: [], meta: {}, archive: [] };
const ui = { tab: 'today', day: null, timer: null, rest: null, restTimer: null, install: null };
const dirty = new Set(); let saveT = null;
function save(key) {
  STATS.clear();
  dirty.add(key);
  clearTimeout(saveT);
  saveT = setTimeout(flush, 250);
}
async function flush() {
  const keys = [...dirty]; dirty.clear();
  try {
    for (const k of keys) {
      if (k === 'profile') await DB.set('profile', S.profile);
      else if (k === 'inbody') await DB.set('inbody', S.inbody);
      else if (k === 'meta') await DB.set('meta', S.meta);
      else if (k === 'archive') await DB.set('archive', S.archive);
      else if (k.startsWith('del:')) await DB.del(k.slice(4));
      else if (k.startsWith('day:')) await DB.set(k, S.logs[+k.slice(4)]);
    }
  } catch (e) { console.error('IDB save failed', e); }
  try { localStorage.setItem('camp55-mirror', JSON.stringify(snapshot())); } catch (e) { /* quota or private mode */ }
  if (!S.meta.persistAsked && navigator.storage && navigator.storage.persist) {
    S.meta.persistAsked = true;
    navigator.storage.persist().then(v => { S.meta.persisted = v; DB.set('meta', S.meta); }).catch(() => {});
  }
}
window.addEventListener('pagehide', () => { if (dirty.size) flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && dirty.size) flush(); });

function snapshot() { return { app: 'camp55', v: 1, plan: PLAN, exported: new Date().toISOString(), profile: S.profile, logs: S.logs, inbody: S.inbody, archive: S.archive }; }
/* a new plan reuses day numbers, so logs from an older plan move to the archive instead of landing on the wrong days */
function archiveLogs(fromPlan, start, logs) {
  if (logs && Object.keys(logs).length) S.archive.push({ plan: fromPlan, start, archived: new Date().toISOString(), logs });
  save('archive');
}
function migratePlan() {
  archiveLogs(S.meta.plan || 1, S.profile.start, S.logs);
  Object.keys(S.logs).forEach(n => save('del:day:' + n));
  S.logs = {};
  S.profile.start = window.CAMP.start || S.profile.start;
  S.meta.plan = PLAN;
  save('profile'); save('meta');
}
function restore(o) {
  if (!o || o.app !== 'camp55') throw new Error('Not a Camp 55 backup');
  S.profile = { ...DEFAULT_PROFILE, ...(o.profile || {}) };
  S.inbody = o.inbody || [];
  if (Array.isArray(o.archive)) S.archive = o.archive;
  if ((o.plan || 1) < PLAN) { archiveLogs(o.plan || 1, S.profile.start, o.logs); S.logs = {}; S.profile.start = window.CAMP.start || S.profile.start; }
  else S.logs = o.logs || {};
  S.meta.plan = PLAN;
  save('profile'); save('inbody'); save('archive'); save('meta');
  Object.keys(S.logs).forEach(n => save('day:' + n));
}
async function load() {
  let all = {};
  try { all = await DB.entries(); } catch (e) { console.error(e); }
  if (!Object.keys(all).length) {
    try { const m = JSON.parse(localStorage.getItem('camp55-mirror') || 'null'); if (m) { restore(m); return; } } catch (e) {}
  }
  if (all.profile) S.profile = { ...DEFAULT_PROFILE, ...all.profile };
  if (all.inbody) S.inbody = all.inbody;
  if (all.meta) S.meta = all.meta;
  if (all.archive) S.archive = all.archive;
  for (const k in all) if (k.startsWith('day:')) S.logs[+k.slice(4)] = all[k];
}

/* ---------- helpers ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (n, d = 0) => n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const pad = n => String(n).padStart(2, '0');
const t12 = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
const range12 = r => r.split(' – ').map(t12).join(' – ');
const dur = m => { m = Math.round(+m || 0); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; };
const durS = s => dur(parseInt(s, 10));
const parseLocal = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dateOf = n => new Date(parseLocal(S.profile.start).getTime() + (n - 1) * DAY_MS + 3600000);
const ddmmyyyy = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
function todayNum() {
  const now = new Date(); const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((t - parseLocal(S.profile.start)) / DAY_MS + 0.01) + 1;
}
const clampDay = n => Math.min(TOTAL, Math.max(1, n));
const plan = n => DAYS[n - 1];
const setsOf = sr => parseInt(sr, 10) || 1;
const minReps = sr => { const m = String(sr).split('×')[1]?.match(/\d+/); return m ? +m[0] : 0; };
const volOf = arr => arr.reduce((a, x) => a + (x && x.done ? (num(x.kg) || 0) * (num(x.reps) || 0) : 0), 0);
function log(n) {
  if (!S.logs[n]) S.logs[n] = { s: {} };
  return S.logs[n];
}
function slog(n, sn) {
  const L = log(n);
  if (!L.s[sn]) L.s[sn] = { sets: {}, cardio: {} };
  return L.s[sn];
}
const peek = n => S.logs[n];
const cardioMin = c => parseInt((c.title.match(/(\d+) min/) || [])[1] || '0', 10);
const kindOf = c => c.img === 'Bicycling_Stationary' ? 'bike' : c.img === 'Stairmaster' ? 'stair' : 'tread';
const mobMin = c => c.notes.some(t => t.includes('مرونة 15')) ? 15 : c.notes.some(t => t.includes('مرونة 8')) ? 8 : 0;
const restSec = r => { const m = r.match(/^(\d+)/); const v = m ? +m[1] : 60; return r.includes('min') ? v * 60 : v; };

/* ---------- calories (MET x BMR-corrected) ---------- */
function bmr() {
  const p = S.profile;
  if (num(p.bmr)) return num(p.bmr);
  const w = num(p.weight), h = num(p.height), a = num(p.age);
  if (w && h && a) return 10 * w + 6.25 * h - 5 * a + (p.sex === 'F' ? -161 : 5);
  return null;
}
const perMetMin = () => { const b = bmr(); return b ? b / 1440 : null; };
function treadMET(kmh, inclinePct) {
  const S_ = kmh * 1000 / 60, G = inclinePct / 100;
  return (3.5 + 0.1 * S_ + 1.8 * S_ * G) / 3.5;
}
function liftMET(rpe) { if (rpe == null) return 5.0; if (rpe <= 5) return 3.5; if (rpe <= 7) return 5.0; return 6.0; }
function bikeMET(rpe) { if (rpe == null || rpe <= 3) return 3.5; if (rpe <= 5) return 4.8; return 6.8; }
function sessionDone(L) { return !!(L && (L.end || L.doneMin)); }
function sessionMinutes(L, planned) {
  if (!L) return 0;
  if (num(L.doneMin)) return num(L.doneMin);
  if (L.start && L.end) return Math.max(1, Math.round((L.end - L.start) / 60000));
  return 0;
}
function sessionKcal(n, s) {
  const k = perMetMin(); if (!k) return null;
  const L = peek(n)?.s?.[s.n]; if (!L) return 0;
  const done = sessionDone(L);
  const anySets = Object.values(L.sets || {}).some(a => a.some(x => x && x.done));
  if (!done && !anySets) return 0;
  let total = 0, used = 0;
  const minutes = done ? sessionMinutes(L) : 0;
  const c = s.cardio;
  if (c) {
    const C = L.cardio || {};
    const kind = kindOf(c);
    const cm = num(C.min) ?? (done ? cardioMin(c) : 0);
    const ramp = done || num(C.min) ? 5 : 0;
    const mob = (done || num(C.min)) ? mobMin(c) : 0;
    let met;
    if (kind === 'tread') {
      const easy = c.title.startsWith('Easy');
      met = treadMET(num(C.speed) ?? (easy ? 4 : 4.5), num(C.incline) ?? (easy ? 1 : (c.notes[0].includes('2–5') ? 3.5 : 2)));
      total += met * k * cm;
    } else if (kind === 'bike') {
      total += bikeMET(num(C.rpe)) * k * cm;
    } else {
      const st = Math.min(cm, num(C.stair) ?? 6);
      total += 8.8 * k * st + treadMET(num(C.speed) ?? 4.5, 0) * k * (cm - st);
    }
    total += 2.7 * k * ramp + 2.3 * k * mob;
    used = cm + ramp + mob;
  }
  if (s.rows && s.rows.length) {
    const rpe = num(L.rpe) ?? num(peek(n)?.rpe);
    let liftMin = minutes ? Math.max(0, minutes - used) : 0;
    if (!minutes) {
      const doneSets = Object.values(L.sets || {}).reduce((a, x) => a + x.filter(y => y && y.done).length, 0);
      liftMin = doneSets * 3;
    }
    total += liftMET(rpe) * k * liftMin;
  } else if (s.text) {
    total += 2.3 * k * (minutes || (done ? parseInt(s.dur) : 0));
  }
  return Math.round(total);
}
function dayKcal(n) {
  if (!perMetMin()) return null;
  return plan(n).sessions.reduce((a, s) => a + (sessionKcal(n, s) || 0), 0);
}

/* ---------- day stats ---------- */
const STATS = new Map();
function dayStats(n) { if (!STATS.has(n)) STATS.set(n, dayStatsRaw(n)); return STATS.get(n); }
function dayStatsRaw(n) {
  const P = plan(n), L = peek(n);
  let planned = 0, sets = 0, vol = 0, sessDone = 0, cardio = 0, extra = 0, hit = true, reps = 0;
  P.sessions.forEach(s => {
    (s.rows || []).forEach((r, i) => {
      const cnt = setsOf(r[1]), mr = minReps(r[1]);
      planned += cnt;
      const arr = L?.s?.[s.n]?.sets?.[i] || [];
      arr.forEach((x, j) => { if (x && x.done) { sets++; reps += num(x.reps) || 0; vol += (num(x.kg) || 0) * (num(x.reps) || 0); if (j >= cnt) extra++; } });
      for (let j = 0; j < cnt; j++) { const x = arr[j]; if (!x || !x.done || (num(x.reps) != null && num(x.reps) < mr)) hit = false; }
    });
    const SL = L?.s?.[s.n];
    if (sessionDone(SL)) sessDone++;
    if (s.cardio && SL) { const m = num(SL.cardio?.min) ?? (sessionDone(SL) ? cardioMin(s.cardio) : 0); cardio += m; }
  });
  return { planned, sets, vol, reps, extra, hit, sessDone, sessTotal: P.sessions.length, cardio, kcal: dayKcal(n) };
}
function prevSame(n) {
  const t = plan(n).title;
  for (let d = n - 1; d >= 1; d--) if (plan(d).title === t && dayStats(d).vol > 0) return d;
  return null;
}
function dayStatus(n) {
  const st = dayStats(n);
  if (st.sessDone === st.sessTotal) {
    if (!st.hit) return 'short';
    const p = st.planned ? prevSame(n) : null;
    if (st.planned && (st.extra > 0 || (p && st.vol > dayStats(p).vol))) return 'beyond';
    return 'done';
  }
  if (st.sessDone > 0 || st.sets > 0) return 'part';
  return n < todayNum() ? 'miss' : '';
}
function lastFor(name, n, setIdx) {
  for (let d = n - 1; d >= 1; d--) {
    const P = plan(d), L = peek(d); if (!L) continue;
    for (const s of P.sessions) {
      const i = (s.rows || []).findIndex(r => r[0] === name);
      if (i < 0) continue;
      const arr = (L.s?.[s.n]?.sets?.[i] || []).filter(x => x && x.done && (num(x.kg) != null || num(x.reps) != null));
      if (!arr.length) continue;
      const pick = arr[Math.min(setIdx ?? 0, arr.length - 1)];
      return { day: d, kg: pick.kg, reps: pick.reps, all: arr };
    }
  }
  return null;
}

/* ---------- views ---------- */
const $view = document.getElementById('view');
const img = (ex, k) => `<img loading="lazy" src="img/${ex}_${k}.jpg" alt="">`;
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function ticks(cur) {
  let h = '';
  for (let d = 1; d <= TOTAL; d++) {
    const st = dayStatus(d);
    const cls = [d === cur ? 'n' : ['done', 'beyond', 'short'].includes(st) ? 'd' : st === 'part' ? 'p' : '', d > 1 && (d - 1) % 7 === 0 ? 'w' : ''].join(' ').trim();
    h += `<i class="${cls}"></i>`;
  }
  return h;
}

function renderToday() {
  const tn = todayNum();
  const n = ui.day ?? clampDay(tn);
  ui.day = n;
  const P = plan(n), L = log(n), st = dayStats(n);
  const d = dateOf(n);
  let h = '';
  if (tn < 1) h += `<div class="banner ar"><b>الكامب يبدأ بعد ${1 - tn} يوم</b>تقدر تتصفح الجدول وتجهز.</div>`;
  if (tn > TOTAL && n === TOTAL) h += `<div class="banner ar"><b>الكامب خلص 🎉</b>شوف صفحة Progress وسجل قياس اليوم 55.</div>`;
  if (!bmr()) h += `<div class="banner ar"><b>أضف بيانات InBody</b>عشان نحسب السعرات. من تبويب <b style="display:inline">Me</b>.</div>`;
  h += `<div class="top"><div class="daynum">${pad(n)}</div><div class="t"><div class="wk">${esc(P.week)}</div><h1>${esc(P.title)}</h1></div>
    <div class="d"><b class="ar">${AR_DAYS[d.getDay()]}</b><span>${ddmmyyyy(d)}</span></div></div>
    <div class="nav">${n > 1 ? `<button data-act="prev">‹ Day ${n - 1}</button>` : ''}
    ${n !== clampDay(tn) ? `<button class="go" data-act="gotoday">Today</button>` : ''}<span class="sp"></span>
    ${n < TOTAL ? `<button data-act="next">Day ${n + 1} ›</button>` : ''}</div>
    <div class="ticks">${ticks(n)}</div>
    <div class="sum"><div><b>${st.sessDone}/${st.sessTotal}</b><span>Sessions</span></div><div><b>${st.sets}/${st.planned}</b><span>Sets</span></div>
    <div><b>${st.cardio >= 60 ? esc(dur(st.cardio)) : `${st.cardio || 0}<small style="font-size:12px"> min</small>`}</b><span>Cardio</span></div><div><b>${st.kcal == null ? '–' : '≈' + fmt(st.kcal)}</b><span>kcal</span></div></div>`;
  P.sessions.forEach(s => { h += renderSession(n, s); });
  h += `<div class="tip ar">${esc(P.tips[0])}</div>`;
  h += `<div class="sect">Daily check-in</div><div class="card"><div class="fields">
    ${fld(`d:${n}:sleep`, 'Sleep h', L.sleep)}${fld(`d:${n}:rpe`, 'RPE /10', L.rpe)}${fld(`d:${n}:pain`, 'Pain /10', L.pain)}
    ${fld(`d:${n}:weight`, 'Weight kg', L.weight)}${fld(`d:${n}:waist`, 'Waist cm', L.waist)}</div>
    <div class="fields" style="grid-template-columns:1fr;padding-top:0"><label class="fld"><span>NOTES</span><textarea data-k="d:${n}:notes">${esc(L.notes)}</textarea></label></div></div>`;
  $view.innerHTML = h;
  tickClock();
}
function fld(key, label, val, ph = '') {
  return `<label class="fld"><span>${esc(label.toUpperCase())}</span><input type="text" inputmode="decimal" data-k="${key}" value="${esc(val ?? '')}" placeholder="${esc(ph)}"></label>`;
}
function renderSession(n, s) {
  const L = peek(n)?.s?.[s.n] || {};
  const done = sessionDone(L);
  let h = `<section class="sess"><div class="sh"><span class="tag">SESSION ${s.n}</span><span class="time">${esc(range12(s.time))}</span><span class="nm">${esc(s.name)}</span><span class="dur">${esc(durS(s.dur))}</span></div>`;
  h += `<div class="ctl">`;
  if (done) {
    h += `<span class="donebadge">${CHECK.replace('<svg', '<svg width="20" height="20" style="stroke:var(--teal);stroke-width:3;fill:none"')}Done · ${esc(dur(sessionMinutes(L)))}</span>
      <label class="row small mute">edit min <input class="mininput" type="text" inputmode="numeric" data-k="s:${n}:${s.n}:doneMin" value="${esc(sessionMinutes(L))}"></label>
      <label class="row small mute">RPE <input class="mininput" type="text" inputmode="numeric" data-k="s:${n}:${s.n}:rpe" value="${esc(L.rpe ?? '')}"></label>
      <span class="sp"></span><button class="linkbtn" data-act="undo" data-n="${n}" data-s="${s.n}">Reopen</button>`;
  } else if (L.start) {
    h += `<span class="clock" data-clock="${L.start}">0:00</span><span class="sp"></span><button class="btn warn" data-act="finish" data-n="${n}" data-s="${s.n}">Finish session</button>`;
  } else {
    h += `<button class="btn" data-act="start" data-n="${n}" data-s="${s.n}">Start session</button><button class="linkbtn" data-act="markdone" data-n="${n}" data-s="${s.n}">Mark done (${esc(durS(s.dur))})</button>`;
  }
  h += `</div>`;
  const kc = sessionKcal(n, s);
  if (kc) h += `<div class="small mute" style="margin-top:6px">≈ <b style="color:var(--ink)">${fmt(kc)}</b> kcal this session</div>`;
  if (s.rows && s.rows.length) {
    h += `<p class="note ar">${esc(s.warm)}</p>`;
    s.rows.forEach((r, i) => { h += renderEx(n, s, r, i, L); });
    h += `<p class="note ar">${esc(s.cool)}</p>`;
  }
  if (s.cardio) {
    if (s.cardio_block) h += `<div class="sect" style="margin-top:16px">${esc(s.cardio_block)}</div>`;
    h += renderCardio(n, s, L);
  }
  if (s.text) h += `<p class="note ar" style="font-size:15px">${esc(s.text)}</p>`;
  return h + `</section>`;
}
function renderEx(n, s, r, i, L) {
  const [name, sr, rest] = r; const ex = EXMAP[name];
  const cnt = setsOf(sr), mr = minReps(sr); const arr = L.sets?.[i] || [];
  const doneCnt = arr.filter(x => x && x.done).length;
  const last = lastFor(name, n, 0);
  const rows = Math.max(cnt, arr.length);
  let h = `<article class="ex"><div class="pics"><figure>${img(ex, 0)}<figcaption>START</figcaption></figure><figure>${img(ex, 1)}<figcaption>FINISH</figcaption></figure></div>
    <div class="hd"><em>${pad(i + 1)}</em><h3>${esc(name)}</h3>${doneCnt ? `<span class="ok">${doneCnt}/${cnt}</span>` : ''}</div>
    <div class="meta"><b>${esc(sr)}</b> · rest ${esc(rest)}</div><div class="sets">`;
  for (let j = 0; j < rows; j++) {
    const x = arr[j] || {}; const prev = j > 0 ? arr[j - 1] : null;
    const lj = prev && prev.done && (prev.kg || prev.reps) ? { kg: prev.kg, reps: prev.reps } : lastFor(name, n, j);
    const key = `x:${n}:${s.n}:${i}:${j}`;
    const low = x.done && num(x.reps) != null && num(x.reps) < mr;
    h += `<div class="set${j >= cnt ? ' extra' : ''}${low ? ' low' : ''}"><span class="n">${j >= cnt ? 'EXTRA' : 'SET ' + (j + 1)}</span>
      <label><span>KG</span><input type="text" inputmode="decimal" data-k="${key}:kg" value="${esc(x.kg ?? '')}" placeholder="${esc(lj?.kg ?? '')}"></label>
      <label><span>REPS</span><input type="text" inputmode="numeric" data-k="${key}:reps" value="${esc(x.reps ?? '')}" placeholder="${esc(lj?.reps ?? '')}"></label>
      <button class="chk ${x.done ? 'on' : ''}" data-act="set" data-key="${key}" data-rest="${restSec(rest)}" aria-label="Set ${j + 1} done">${CHECK}</button></div>`;
  }
  h += `<div class="setbar"><button class="linkbtn" data-act="addset" data-key="x:${n}:${s.n}:${i}">+ Add set</button>${arr.length > cnt ? `<button class="linkbtn mute" data-act="delset" data-key="x:${n}:${s.n}:${i}" data-cnt="${cnt}">Remove extra set</button>` : ''}</div></div>`;
  const v = volOf(arr);
  if (doneCnt) {
    const top = arr.filter(x => x && x.done).reduce((a, x) => (num(x.kg) || 0) > (num(a.kg) || 0) ? x : a, { kg: 0, reps: 0 });
    let cmp = '';
    if (last) {
      const lv = volOf(last.all), lt = Math.max(...last.all.map(x => num(x.kg) || 0));
      const dk = (num(top.kg) || 0) - lt, dv = v - lv;
      cmp = ` · vs Day ${last.day}: <b class="${dk > 0 ? 'up' : dk < 0 ? 'down' : ''}">${dk > 0 ? '+' : ''}${fmt(dk, 1)} kg</b>, volume <b class="${dv > 0 ? 'up' : dv < 0 ? 'down' : ''}">${dv > 0 ? '+' : ''}${fmt(dv)}</b>`;
    }
    h += `<div class="last">Today: ${doneCnt} sets · top ${esc(top.kg || 0)}×${esc(top.reps || 0)} · volume ${fmt(v)} kg${cmp}</div>`;
  } else if (last) h += `<div class="last">Last time (Day ${last.day}): ${last.all.map(x => `${esc(x.kg || 0)}×${esc(x.reps || 0)}`).join(', ')}</div>`;
  return h + `</article>`;
}
function renderCardio(n, s, L) {
  const c = s.cardio, C = L.cardio || {}, kind = kindOf(c);
  const k = `c:${n}:${s.n}`;
  let f = fld(`${k}:min`, 'Minutes', C.min, cardioMin(c));
  if (kind === 'tread') {
    const easy = c.title.startsWith('Easy');
    f += fld(`${k}:speed`, 'Speed km/h', C.speed, easy ? '4' : '4.5') + fld(`${k}:incline`, 'Incline %', C.incline, easy ? '1' : (c.notes[0].includes('2–5') ? '3.5' : '2'));
  } else if (kind === 'bike') {
    f += fld(`${k}:rpe`, 'Effort /10', C.rpe, '3');
  } else {
    f += fld(`${k}:stair`, 'Stair min', C.stair, '6') + fld(`${k}:speed`, 'Walk km/h', C.speed, '4.5');
  }
  return `<article class="ex cardio"><div class="pics"><figure>${img(c.img, 0)}</figure><figure>${img(c.img, 1)}</figure></div>
    <div class="hd"><h3>${esc(c.title)}</h3></div><div class="meta">${esc(c.extra)}</div>
    ${c.notes.map(t => `<p class="note ar" style="padding:0 14px;margin-top:8px">${esc(t)}</p>`).join('')}
    <div class="fields" style="margin-top:8px">${f}</div></article>`;
}

function renderPlan() {
  const tn = todayNum();
  const WEEKS = ['Foundation', 'Adaptation', 'Build I', 'Build II', 'Deload', 'Performance I', 'Performance II', 'Consolidation'];
  const start = parseLocal(S.profile.start);
  const heads = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * DAY_MS + 3600000).toLocaleDateString('en-US', { weekday: 'short' }));
  let h = `<h1 style="font-size:28px">55 day plan</h1><p class="mute small" style="margin:4px 0 0">${ddmmyyyy(dateOf(1))} → ${ddmmyyyy(dateOf(TOTAL))} · tap any day to open or log it</p>`;
  h += `<div class="cal"><div class="r h">${heads.map(x => `<span>${x}</span>`).join('')}</div>`;
  for (let w = 0; w < 8; w++) {
    h += `<div class="wk">Week ${w + 1}</div><div class="r">`;
    for (let k = 0; k < 7; k++) {
      const n = w * 7 + k + 1; if (n > TOTAL) { h += '<span></span>'; continue; }
      const P = plan(n); const st = dayStatus(n);
      const cls = [(P.title === 'Recovery' || P.title === 'Rest') ? 'rec' : '', st === 'beyond' ? 'done beyond' : st === 'short' ? 'part' : st, n === tn ? 'now' : ''].join(' ').trim();
      h += `<button class="${cls}" data-act="open" data-n="${n}"><b>${n}${P.sessions.length === 2 ? '<i class="two">··</i>' : ''}</b><span>${SHORT[P.title]}</span></button>`;
    }
    h += `</div>`;
  }
  h += `</div><div class="legend"><span><i style="background:var(--teal);border-color:var(--teal)"></i>Hit the plan</span><span><b style="color:var(--teal)">★</b> Beat it</span><span><i style="box-shadow:inset 0 -4px 0 #a7e0d4;border-color:var(--teal)"></i>Partly</span><span><i style="border-style:dashed"></i>Missed</span><span><b style="color:var(--teal)">··</b> two visits</span></div>`;
  h += `<div class="sect">Guide</div><div class="card guide" style="padding:0 14px 14px">${GUIDE}</div>`;
  $view.innerHTML = h;
}

function lineChart(points, { h = 150, unit = '', avg = false } = {}) {
  if (points.length < 1) return '<div class="empty">No data yet.</div>';
  const W = 340, H = h, pl = 34, pr = 8, pt = 10, pb = 22;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const lx0 = Math.min(...xs), lx1 = Math.max(...xs); let x0 = lx0, x1 = lx1; if (x0 === x1) { x0 -= 1; x1 += 1; }
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const padY = Math.max((y1 - y0) * 0.15, 0.5); y0 -= padY; y1 += padY;
  const X = x => pl + (x - x0) / (x1 - x0) * (W - pl - pr), Y = y => pt + (1 - (y - y0) / (y1 - y0)) * (H - pt - pb);
  let svg = `<svg viewBox="0 0 ${W} ${H}">`;
  for (let i = 0; i <= 3; i++) { const v = y0 + (y1 - y0) * i / 3; svg += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e4e8ec"/><text x="${pl - 5}" y="${Y(v) + 4}" text-anchor="end">${y1 - y0 > 30 ? (v >= 1000 ? fmt(v / 1000, 1) + 'k' : fmt(v)) : fmt(v, 1)}</text>`; }
  svg += lx0 === lx1 ? `<text x="${X(lx0)}" y="${H - 5}" text-anchor="middle">Day ${lx0}</text>` : `<text x="${X(lx0)}" y="${H - 5}">Day ${lx0}</text><text x="${X(lx1)}" y="${H - 5}" text-anchor="end">Day ${lx1}</text>`;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  svg += `<path d="${path}" fill="none" stroke="${avg ? '#a7e0d4' : '#0e9f87'}" stroke-width="2"/>`;
  points.forEach(p => { svg += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="2.6" fill="#0e9f87"/>`; });
  if (avg && points.length > 1) {
    const ap = points.map((p, i) => { const win = points.filter(q => q.x <= p.x && q.x > p.x - 7); return { x: p.x, y: win.reduce((a, q) => a + q.y, 0) / win.length }; });
    svg += `<path d="${ap.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')}" fill="none" stroke="#1e2a36" stroke-width="2.2"/>`;
  }
  return svg + `</svg>`;
}

function renderProgress() {
  let sess = 0, sets = 0, vol = 0, cardio = 0, kcal = 0, daysActive = 0;
  const weekly = Array.from({ length: 8 }, () => ({ kcal: 0, sets: 0 }));
  for (let n = 1; n <= TOTAL; n++) {
    const st = dayStats(n); sess += st.sessDone; sets += st.sets; vol += st.vol; cardio += st.cardio; kcal += st.kcal || 0;
    if (st.sessDone || st.sets) daysActive++;
    const w = Math.floor((n - 1) / 7); weekly[w].kcal += st.kcal || 0; weekly[w].sets += st.sets;
  }
  let streak = 0; for (let n = clampDay(todayNum()); n >= 1; n--) { const s = dayStatus(n); if (s === 'done') streak++; else if (n === clampDay(todayNum())) continue; else break; }
  const wmax = Math.max(1, ...weekly.map(w => w.kcal));
  const cw = Math.floor((clampDay(todayNum()) - 1) / 7);
  let h = `<h1 style="font-size:28px">Progress</h1>
  <div class="big"><div><b>${sess}<small class="mute" style="font-size:15px">/83</small></b><span>Visits done</span></div><div><b>${fmt(sets)}</b><span>Working sets</span></div>
  <div><b>${kcal ? '≈' + fmt(kcal) : '–'}</b><span>kcal burned (est.)</span></div><div><b>${cardio >= 60 ? esc(dur(cardio)) : `${fmt(cardio)}<small class="mute" style="font-size:15px"> min</small>`}</b><span>Cardio</span></div>
  <div><b>${fmt(vol / 1000, 1)}<small class="mute" style="font-size:15px"> t</small></b><span>Volume lifted (kg × reps)</span></div><div><b>${streak}</b><span>Day streak</span></div></div>`;
  h += progressExtras();
  h += `<div class="sect">kcal per week</div><div class="bars">${weekly.map((w, i) => `<div><b>${w.kcal ? fmt(w.kcal) : ''}</b><i class="${i === cw ? 'cur' : ''}" style="height:${w.kcal / wmax * 85}%"></i></div>`).join('')}</div>
  <div class="barx">${weekly.map((w, i) => `<span>W${i + 1}<br>${w.sets} sets</span>`).join('')}</div>`;
  const wpts = []; for (let n = 1; n <= TOTAL; n++) { const v = num(peek(n)?.weight); if (v) wpts.push({ x: n, y: v }); }
  h += `<div class="sect">Morning weight · 7-day average</div><div class="card chart" style="padding:10px 8px 6px">${lineChart(wpts, { avg: true })}</div>`;
  if (wpts.length) { const a = wpts.slice(-7); h += `<p class="small mute" style="margin:6px 0 0">Latest 7-day avg: <b style="color:var(--ink)">${fmt(a.reduce((s, p) => s + p.y, 0) / a.length, 1)} kg</b>${num(S.profile.weight) ? ` · start ${fmt(num(S.profile.weight), 1)} kg` : ''}</p>`; }
  const wst = []; for (let n = 1; n <= TOTAL; n++) { const v = num(peek(n)?.waist); if (v) wst.push({ x: n, y: v }); }
  if (wst.length) h += `<div class="sect">Waist</div><div class="card chart" style="padding:10px 8px 6px">${lineChart(wst)}</div>`;
  const names = [...new Set(DAYS.flatMap(d => d.sessions.flatMap(s => (s.rows || []).map(r => r[0]))))];
  const rows = names.map(name => ({ name, h: exHistory(name) })).filter(x => x.h.length);
  h += `<div class="sect">Exercises</div><div class="card exlist" style="padding:0">`;
  h += rows.length ? rows.map(({ name, h: hist }) => {
    const best = hist.reduce((a, x) => x.e1rm > a.e1rm ? x : a, hist[0]);
    return `<button data-act="exhist" data-name="${esc(name)}">${img(EXMAP[name], 1)}<span class="n">${esc(name)}</span><span class="v"><b>${fmt(best.kg, 1)} kg × ${fmt(best.reps)}</b>${hist.length} ${hist.length === 1 ? 'session' : 'sessions'}</span></button>`;
  }).join('') : '<div class="empty">Log your first sets and they\'ll show up here.</div>';
  h += `</div>`;
  h += `<div class="sect">InBody checkpoints</div><div class="card" style="padding:0;overflow-x:auto">${inbodyTable()}</div>
  <button class="btn ghost" style="margin-top:10px;width:100%" data-act="addib">Add InBody result</button>
  <p class="small mute" style="margin-top:14px">Calories are estimates: MET values (Compendium of Physical Activities) scaled to your InBody BMR, ACSM walking equation for the treadmill. Treat them as a trend, not an exact number.</p>`;
  $view.innerHTML = h;
}

const TYPES = ['Push Strength', 'Pull Strength', 'Legs Strength', 'Push Hypertrophy', 'Pull Hypertrophy', 'Legs Hypertrophy'];
const STCOL = { beyond: '#0a7d6a', done: '#2fb59c', short: '#a7e0d4', part: '#f1d3b0', miss: '#e9edf0', '': '#e9edf0' };
function spark(vals, w = 90, h = 26) {
  const v = vals.filter(x => x != null); if (v.length < 2) return '';
  const mx = Math.max(...v), mn = Math.min(...v), r = mx - mn || 1;
  const pts = v.map((y, i) => `${(i / (v.length - 1) * (w - 4) + 2).toFixed(1)},${(h - 3 - (y - mn) / r * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="#0e9f87" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
function progressExtras() {
  const last = Math.min(TOTAL, Math.max(1, todayNum()));
  const days = []; let hit = 0, beyond = 0, miss = 0, short = 0;
  for (let n = 1; n <= TOTAL; n++) {
    const st = dayStats(n), status = n <= last ? dayStatus(n) : '';
    days.push({ n, st, status });
    if (status === 'beyond') beyond++; if (status === 'done') hit++; if (status === 'miss') miss++; if (status === 'short') short++;
  }
  let h = `<div class="sect">Plan vs what you did</div>
  <div class="big"><div><b>${hit + beyond}</b><span>Days you hit the plan</span></div><div><b>${beyond}</b><span>Days you beat it ★</span></div>
  <div><b>${short}</b><span>Done, but some sets short</span></div><div><b>${miss}</b><span>Missed days</span></div></div>`;
  // daily training load chart
  const mx = Math.max(1, ...days.map(d => d.st.vol));
  const W = 340, H = 130, bw = W / TOTAL;
  let svg = `<svg viewBox="0 0 ${W} ${H + 16}">`;
  days.forEach((d, i) => {
    const x = i * bw;
    if (i % 7 === 0) svg += `<text x="${x + 1}" y="${H + 13}">W${i / 7 + 1}</text>`;
    const hgt = d.st.vol ? Math.max(2, d.st.vol / mx * (H - 8)) : (d.status === 'done' || d.status === 'beyond' ? 3 : 0);
    if (hgt) svg += `<rect data-act="open" data-n="${d.n}" x="${(x + 0.6).toFixed(1)}" y="${(H - hgt).toFixed(1)}" width="${(bw - 1.2).toFixed(1)}" height="${hgt.toFixed(1)}" rx="1" fill="${STCOL[d.status] || '#a7e0d4'}"/>`;
    else if (d.n <= last) svg += `<rect x="${(x + 0.6).toFixed(1)}" y="${H - 2}" width="${(bw - 1.2).toFixed(1)}" height="2" fill="${d.status === 'miss' ? '#e3a6a0' : '#e4e8ec'}"/>`;
    if (d.status === 'beyond') svg += `<text x="${(x + bw / 2).toFixed(1)}" y="${(H - hgt - 3).toFixed(1)}" text-anchor="middle" style="font-size:8px;fill:#0a7d6a">★</text>`;
  });
  svg += `<line x1="0" x2="${W}" y1="${H}" y2="${H}" stroke="#1e2a36"/></svg>`;
  h += `<div class="sect">Training load per day</div><p class="small mute" style="margin:4px 0 0">Volume = kg × reps of every set you ticked. Tap a bar to open that day.</p>
  <div class="card chart" style="padding:12px 10px 6px">${svg}
  <div class="legend" style="margin:6px 4px 4px"><span><i style="background:${STCOL.beyond};border:0"></i>Beat the plan</span><span><i style="background:${STCOL.done};border:0"></i>Hit the plan</span><span><i style="background:${STCOL.short};border:0"></i>Some sets short</span><span><i style="background:${STCOL.part};border:0"></i>Partly done</span></div></div>`;
  // week by week
  let wrows = '', prevV = null;
  for (let w = 0; w < 8; w++) {
    const ds = days.slice(w * 7, w * 7 + 7);
    const v = ds.reduce((a, d) => a + d.st.vol, 0), sets = ds.reduce((a, d) => a + d.st.sets, 0), pl = ds.reduce((a, d) => a + d.st.planned, 0);
    const vis = ds.reduce((a, d) => a + d.st.sessDone, 0), visT = ds.reduce((a, d) => a + d.st.sessTotal, 0);
    if (w * 7 + 1 > last && !v) { wrows += `<tr class="mute"><td>W${w + 1}</td><td>–</td><td>${pl}</td><td>–</td><td></td></tr>`; continue; }
    const cur = last >= w * 7 + 1 && last < w * 7 + 7 && todayNum() <= TOTAL;
    const ch = prevV && !cur ? (v - prevV) / prevV * 100 : null;
    wrows += `<tr><td><b>W${w + 1}</b>${cur ? '<div class="small mute">so far</div>' : ''}</td><td>${vis}/${visT}</td><td>${sets}/${pl}</td><td>${fmt(v / 1000, 1)} t</td><td class="${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}">${ch == null ? '' : (ch > 0 ? '+' : '') + fmt(ch) + '%'}</td></tr>`;
    if (v) prevV = v;
  }
  h += `<div class="sect">Week by week</div><div class="card" style="padding:0"><table class="t"><tr><th>Week</th><th>Visits</th><th>Sets</th><th>Volume</th><th>vs prev</th></tr>${wrows}</table></div>`;
  // same workout comparison
  h += `<div class="sect">Same workout, each time</div><div class="card exlist" style="padding:0">`;
  h += TYPES.map(t => {
    const occ = days.filter(d => plan(d.n).title === t && d.st.vol > 0);
    if (!occ.length) return `<button data-act="workout" data-t="${esc(t)}"><span class="n">${esc(t)}</span><span class="v">not logged yet</span></button>`;
    const f = occ[0].st.vol, l = occ[occ.length - 1].st.vol, ch = occ.length > 1 ? (l - f) / f * 100 : null;
    return `<button data-act="workout" data-t="${esc(t)}"><span class="n">${esc(t)}<div class="small mute">${occ.length} ${occ.length === 1 ? 'time' : 'times'} · last ${fmt(l)} kg</div></span>${spark(occ.map(o => o.st.vol))}<span class="v"><b class="${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}">${ch == null ? '–' : (ch > 0 ? '+' : '') + fmt(ch) + '%'}</b>since first</span></button>`;
  }).join('');
  return h + `</div>`;
}
function showWorkout(t) {
  const occ = []; for (let n = 1; n <= TOTAL; n++) if (plan(n).title === t) occ.push({ n, st: dayStats(n), status: dayStatus(n) });
  const logged = occ.filter(o => o.st.vol > 0);
  let rows = '', prev = null;
  occ.forEach(o => {
    if (!o.st.vol && o.n > todayNum()) return;
    const ch = prev && o.st.vol ? (o.st.vol - prev) / prev * 100 : null;
    rows += `<tr data-act="open" data-n="${o.n}"><td><b>Day ${o.n}</b><div class="small mute">W${Math.floor((o.n - 1) / 7) + 1}</div></td><td>${o.st.sets}/${o.st.planned}${o.st.extra ? ` <span class="small mute">(+${o.st.extra})</span>` : ''}</td><td>${o.st.vol ? fmt(o.st.vol) : '–'}</td><td class="${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}">${ch == null ? '' : (ch > 0 ? '+' : '') + fmt(ch) + '%'}</td><td>${o.status === 'beyond' ? '★' : o.status === 'done' ? '✓' : ''}</td></tr>`;
    if (o.st.vol) prev = o.st.vol;
  });
  // exercise top weights across occurrences
  const P = plan(occ[0].n); const names = P.sessions.flatMap(s => (s.rows || []).map(r => r[0]));
  const exRows = names.map(name => {
    const hist = exHistory(name);
    if (!hist.length) return '';
    const tops = hist.map(x => Math.max(...x.sets.map(y => num(y.kg) || 0)));
    return `<tr><td>${esc(name)}</td><td>${fmt(tops[0], 1)}</td><td>${fmt(tops[tops.length - 1], 1)}</td><td>${spark(tops, 70, 22)}</td></tr>`;
  }).join('');
  openSheet(`<h2>${esc(t)}</h2><p class="small mute" style="margin:2px 0 0">Every time you did this workout. Tap a row to open that day.</p>
  <div class="card chart" style="padding:10px 8px 6px">${lineChart(logged.map(o => ({ x: o.n, y: o.st.vol })))}</div>
  <div class="card" style="padding:0"><table class="t"><tr><th>Day</th><th>Sets</th><th>Volume</th><th>Change</th><th></th></tr>${rows || '<tr><td colspan="5" class="mute">Nothing logged yet.</td></tr>'}</table></div>
  ${exRows ? `<div class="sect">Top weight per exercise (kg)</div><div class="card" style="padding:0"><table class="t"><tr><th>Exercise</th><th>First</th><th>Latest</th><th></th></tr>${exRows}</table></div>` : ''}
  <button class="btn ghost" style="width:100%;margin-top:14px" data-act="close">Close</button>`);
}
function exHistory(name) {
  const out = [];
  for (let n = 1; n <= TOTAL; n++) {
    const L = peek(n); if (!L) continue;
    plan(n).sessions.forEach(s => {
      const i = (s.rows || []).findIndex(r => r[0] === name); if (i < 0) return;
      const arr = (L.s?.[s.n]?.sets?.[i] || []).filter(x => x && x.done);
      if (!arr.length) return;
      let best = null;
      arr.forEach(x => { const kg = num(x.kg) || 0, r = num(x.reps) || 0; const e = kg * (1 + r / 30); if (!best || e > best.e1rm || (e === best.e1rm && r > best.reps)) best = { kg, reps: r, e1rm: e }; });
      out.push({ day: n, sets: arr, ...best, vol: arr.reduce((a, x) => a + (num(x.kg) || 0) * (num(x.reps) || 0), 0) });
    });
  }
  return out;
}
function inbodyTable() {
  const p = S.profile;
  const base = p.weight ? [{ day: 'Start', date: p.ibDate, weight: p.weight, smm: p.smm, fat: p.fat, pbf: p.pbf, bmr: p.bmr }] : [];
  const all = base.concat(S.inbody);
  if (!all.length) return '<div class="empty">Add your InBody baseline in the Me tab.</div>';
  return `<table class="t"><tr><th>Day</th><th>Weight</th><th>SMM</th><th>Fat</th><th>PBF</th></tr>${all.map((r, i) => `<tr><td><b>${esc(r.day)}</b><div class="small mute">${esc(r.date || '')}</div></td><td>${fmt(num(r.weight), 1)}</td><td>${fmt(num(r.smm), 1)}</td><td>${fmt(num(r.fat), 1)}</td><td>${fmt(num(r.pbf), 1)}%</td></tr>`).join('')}</table>`;
}

function renderMe() {
  const p = S.profile;
  const k = (key, label, ph = '') => fld('p:' + key, label, p[key], ph);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let h = `<h1 style="font-size:28px">Me</h1>`;
  if (!standalone) {
    h += ui.install ? `<div class="banner"><b>Install the app</b>حطه على الشاشة الرئيسية عشان يشتغل من غير نت ويحفظ بياناتك.<div style="margin-top:10px"><button class="btn" data-act="install">Install</button></div></div>`
      : ios ? `<div class="banner ar"><b>ثبّت التطبيق على الـ Home Screen</b>من Safari: دوس زرار المشاركة <b style="display:inline">⎋</b> تحت، بعدين <b style="display:inline">Add to Home Screen</b>. مهم: سجّل من التطبيق المتثبت، لأن Safari والتطبيق ليهم تخزين منفصل على iPhone.</div>`
      : `<div class="banner"><b>Install the app</b>From your browser menu choose "Install app" or "Add to Home screen".</div>`;
  }
  h += `<div class="sect">InBody baseline</div><div class="card">
    <div class="fields">${k('weight', 'Weight kg')}${k('smm', 'SMM kg')}${k('fat', 'Fat mass kg')}${k('pbf', 'PBF %')}${k('bmr', 'BMR kcal')}${k('visceral', 'Visceral lvl')}${k('height', 'Height cm')}${k('age', 'Age')}</div>
    <div class="fields" style="padding-top:0;grid-template-columns:1fr 1fr"><label class="fld"><span>SEX</span><select data-k="p:sex"><option value="M" ${p.sex !== 'F' ? 'selected' : ''}>Male</option><option value="F" ${p.sex === 'F' ? 'selected' : ''}>Female</option></select></label>
    <label class="fld"><span>INBODY DATE</span><input type="date" data-k="p:ibDate" value="${esc(p.ibDate)}"></label></div>
    <div style="padding:0 14px 14px"><button class="linkbtn" data-act="paste">Paste setup code</button></div></div>
    <p class="small mute" style="margin:8px 2px 0">BMR used for calories: <b style="color:var(--ink)">${bmr() ? fmt(bmr()) + ' kcal/day' : 'not set'}</b>${num(p.bmr) ? ' (from InBody)' : bmr() ? ' (estimated)' : ''}</p>`;
  h += `<div class="sect">Camp start</div><div class="card"><div class="fields" style="grid-template-columns:1fr"><label class="fld"><span>DAY 1 DATE</span><input type="date" data-k="p:start" value="${esc(p.start)}"></label></div>
    <p class="small mute" style="padding:0 14px 12px;margin:0">Today is Day ${todayNum()}. Changing this shifts every date; your logs stay attached to their day numbers.</p></div>`;
  const est = S.meta.persisted;
  h += `<div class="sect">Your data</div><div class="card" style="padding:12px 14px 14px">
    <p class="small" style="margin:0">Everything is stored only on this device (IndexedDB, mirrored to local storage). Nothing is sent to any server.${est === true ? ' Persistent storage: <b>granted</b>.' : est === false ? ' Persistent storage: not granted by the browser.' : ''}</p>
    <p class="small mute ar" style="margin:8px 0 0">لو مسحت التطبيق من الموبايل البيانات بتتمسح معاه. اعمل Backup كل أسبوع وخليه في Files أو iCloud.</p>
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn" data-act="export">Export backup</button><label class="btn ghost" style="display:inline-flex;align-items:center">Import backup<input type="file" accept="application/json,.json" data-act="import" hidden></label></div>
    ${S.meta.lastExport ? `<p class="small mute" style="margin:8px 0 0">Last backup: ${new Date(S.meta.lastExport).toLocaleString('en-US', { hour12: true, dateStyle: 'medium', timeStyle: 'short' })}</p>` : ''}
    <button class="linkbtn" style="margin-top:14px;color:#b4483c" data-act="wipe">Erase all data…</button></div>`;
  $view.innerHTML = h;
}

/* ---------- sheet ---------- */
const $sheet = document.getElementById('sheet');
function openSheet(html) { $sheet.innerHTML = `<div class="box"><div class="grab"></div>${html}</div>`; $sheet.hidden = false; }
function closeSheet() { $sheet.hidden = true; $sheet.innerHTML = ''; }
$sheet.addEventListener('click', e => { if (e.target === $sheet) closeSheet(); });

function showExHistory(name) {
  const hist = exHistory(name);
  const pts = hist.map(x => ({ x: x.day, y: Math.round(x.e1rm * 10) / 10 }));
  openSheet(`<div class="ex" style="margin-top:0"><div class="pics"><figure>${img(EXMAP[name], 0)}</figure><figure>${img(EXMAP[name], 1)}</figure></div></div>
    <h2 style="margin-top:14px">${esc(name)}</h2><p class="small mute" style="margin:2px 0 0">Estimated 1-rep max (Epley) per session</p>
    <div class="card chart" style="padding:10px 8px 6px">${lineChart(pts)}</div>
    <div class="sect">Best set per week</div><div class="card" style="padding:0"><table class="t"><tr><th>Week</th><th>Top set</th><th>Volume</th></tr>
    ${[...new Set(hist.map(x => Math.floor((x.day - 1) / 7)))].map(w => { const xs = hist.filter(x => Math.floor((x.day - 1) / 7) === w); const b = xs.reduce((a, x) => x.e1rm > a.e1rm ? x : a, xs[0]); return `<tr><td><b>W${w + 1}</b></td><td>${fmt(b.kg, 1)} × ${fmt(b.reps)}</td><td>${fmt(xs.reduce((a, x) => a + x.vol, 0))}</td></tr>`; }).join('')}</table></div>
    <div class="sect">Every session</div><div class="card" style="padding:0"><table class="t"><tr><th>Day</th><th>Sets</th><th>Volume</th></tr>
    ${hist.slice().reverse().map(x => `<tr><td><b>${x.day}</b></td><td>${x.sets.map(s => `${esc(s.kg || 0)}×${esc(s.reps || 0)}`).join(', ')}</td><td>${fmt(x.vol)}</td></tr>`).join('')}</table></div>
    <button class="btn ghost" style="width:100%;margin-top:14px" data-act="close">Close</button>`);
}
function showAddInbody() {
  const tn = clampDay(todayNum());
  openSheet(`<h2>Add InBody result</h2><p class="small mute" style="margin:4px 0 0">Checkpoints: days 1, 14, 28, 42, 55, before training.</p>
  <div class="card"><div class="fields" id="ibf">
  ${['day:Day', 'date:Date', 'weight:Weight kg', 'smm:SMM kg', 'fat:Fat mass kg', 'pbf:PBF %', 'bmr:BMR kcal', 'visceral:Visceral'].map(x => { const [k, l] = x.split(':'); return `<label class="fld"><span>${l.toUpperCase()}</span><input ${k === 'date' ? 'type="date"' : 'type="text" inputmode="decimal"'} name="${k}" value="${k === 'day' ? tn : k === 'date' ? new Date().toLocaleDateString('en-CA') : ''}"></label>`; }).join('')}
  </div></div><label class="row small" style="margin-top:12px"><input type="checkbox" id="ibUse" checked> Use this BMR & weight for calorie estimates from now on</label>
  <div class="row" style="margin-top:14px"><button class="btn ghost" data-act="close">Cancel</button><span class="sp"></span><button class="btn" data-act="saveib">Save</button></div>`);
}
function showPaste() {
  openSheet(`<h2>Paste setup code</h2><p class="small mute" style="margin:4px 0 0">Fills the InBody baseline in one go.</p>
  <div class="card"><div class="fields" style="grid-template-columns:1fr"><label class="fld"><span>CODE</span><textarea id="code" style="height:80px" placeholder="IB:..."></textarea></label></div></div>
  <div class="row" style="margin-top:14px"><button class="btn ghost" data-act="close">Cancel</button><span class="sp"></span><button class="btn" data-act="applycode">Apply</button></div>`);
}

/* ---------- events ---------- */
function setByKey(key, v) {
  const p = key.split(':');
  if (p[0] === 'p') { S.profile[p[1]] = v; save('profile'); return; }
  if (p[0] === 'd') { log(+p[1])[p[2]] = v; save('day:' + p[1]); return; }
  if (p[0] === 's') { slog(+p[1], +p[2])[p[3]] = v; save('day:' + p[1]); return; }
  if (p[0] === 'c') { const L = slog(+p[1], +p[2]); L.cardio = L.cardio || {}; L.cardio[p[3]] = v; save('day:' + p[1]); return; }
  if (p[0] === 'x') {
    const [, n, sn, i, j, f] = p; const L = slog(+n, +sn); L.sets[i] = L.sets[i] || [];
    L.sets[i][j] = L.sets[i][j] || {}; L.sets[i][j][f] = v; save('day:' + n);
  }
}
function getSet(key) { const [, n, sn, i, j] = key.split(':'); const L = slog(+n, +sn); L.sets[i] = L.sets[i] || []; L.sets[i][j] = L.sets[i][j] || {}; return { o: L.sets[i][j], n }; }

let rerenderT = null;
$view.addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  setByKey(k, e.target.value.trim());
});
$view.addEventListener('change', e => {
  if (e.target.dataset.act === 'import') return doImport(e.target.files[0]);
  const k = e.target.dataset.k; if (!k) return;
  setByKey(k, e.target.value.trim());
  clearTimeout(rerenderT);
  rerenderT = setTimeout(() => { if (!document.activeElement || !document.activeElement.dataset.k) keepScroll(render); }, 400);
});
function keepScroll(fn) { const y = window.scrollY; fn(); window.scrollTo(0, y); }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT') return;
  const a = b.dataset.act, n = +b.dataset.n, sn = +b.dataset.s;
  if (a === 'prev') { ui.day = clampDay(ui.day - 1); render(); scrollTo(0, 0); }
  else if (a === 'next') { ui.day = clampDay(ui.day + 1); render(); scrollTo(0, 0); }
  else if (a === 'gotoday') { ui.day = clampDay(todayNum()); render(); scrollTo(0, 0); }
  else if (a === 'open') { closeSheet(); ui.day = n; go('today'); }
  else if (a === 'start') { const L = slog(n, sn); L.start = Date.now(); delete L.end; delete L.doneMin; save('day:' + n); keepScroll(render); }
  else if (a === 'finish') { const L = slog(n, sn); L.end = Date.now(); L.doneMin = Math.max(1, Math.round((L.end - L.start) / 60000)); save('day:' + n); keepScroll(render); }
  else if (a === 'markdone') { const L = slog(n, sn); L.doneMin = parseInt(plan(n).sessions.find(s => s.n === sn).dur, 10); L.end = L.end || Date.now(); save('day:' + n); keepScroll(render); }
  else if (a === 'undo') { const L = slog(n, sn); delete L.end; delete L.doneMin; delete L.start; save('day:' + n); keepScroll(render); }
  else if (a === 'set') {
    const { o, n: dn } = getSet(b.dataset.key);
    const row = b.closest('.set'); const [ikg, ireps] = row.querySelectorAll('input');
    if (!o.done) {
      const prevRow = row.previousElementSibling;
      if (prevRow && prevRow.classList.contains('set')) {
        const [pk, pr] = prevRow.querySelectorAll('input');
        if (!o.kg && !ikg.placeholder && pk.value) ikg.placeholder = pk.value;
        if (!o.reps && !ireps.placeholder && pr.value) ireps.placeholder = pr.value;
      }
      if (!o.kg && ikg.placeholder) { o.kg = ikg.placeholder; ikg.value = o.kg; }
      if (!o.reps && ireps.placeholder) { o.reps = ireps.placeholder; ireps.value = o.reps; }
      o.done = true; o.at = Date.now(); startRest(+b.dataset.rest);
    } else { o.done = false; }
    b.classList.toggle('on', !!o.done);
    save('day:' + dn);
    clearTimeout(rerenderT); rerenderT = setTimeout(() => keepScroll(render), 600);
  }
  else if (a === 'addset') {
    const [, dn, sn2, i] = b.dataset.key.split(':'); const L = slog(+dn, +sn2); L.sets[i] = L.sets[i] || [];
    const cnt = setsOf(plan(+dn).sessions.find(x => x.n === +sn2).rows[i][1]);
    while (L.sets[i].length < cnt) L.sets[i].push({});
    L.sets[i].push({}); save('day:' + dn); keepScroll(render);
  }
  else if (a === 'delset') {
    const [, dn, sn2, i] = b.dataset.key.split(':'); const L = slog(+dn, +sn2);
    if (L.sets[i] && L.sets[i].length > +b.dataset.cnt) L.sets[i].pop();
    save('day:' + dn); keepScroll(render);
  }
  else if (a === 'workout') showWorkout(b.dataset.t);
  else if (a === 'exhist') showExHistory(b.dataset.name);
  else if (a === 'addib') showAddInbody();
  else if (a === 'saveib') {
    const o = {}; document.querySelectorAll('#ibf input').forEach(i => { o[i.name] = i.value.trim(); });
    o.day = 'Day ' + o.day; S.inbody.push(o); save('inbody');
    if (document.getElementById('ibUse').checked) { if (num(o.bmr)) S.profile.bmr = o.bmr; if (num(o.weight)) S.profile.curWeight = o.weight; save('profile'); }
    closeSheet(); render();
  }
  else if (a === 'paste') showPaste();
  else if (a === 'applycode') {
    const t = document.getElementById('code').value.trim();
    try { applyCode(t); closeSheet(); render(); } catch (err) { document.getElementById('code').style.outline = '2px solid #b4483c'; }
  }
  else if (a === 'close') closeSheet();
  else if (a === 'export') doExport();
  else if (a === 'install' && ui.install) { ui.install.prompt(); ui.install.userChoice.finally(() => { ui.install = null; render(); }); }
  else if (a === 'wipe') {
    openSheet(`<h2>Erase all data?</h2><p class="small mute">This deletes every log on this device. Export a backup first if you might need it.</p><div class="row" style="margin-top:14px"><button class="btn ghost" data-act="close">Cancel</button><span class="sp"></span><button class="btn" style="background:#b4483c" data-act="wipe2">Erase</button></div>`);
  }
  else if (a === 'wipe2') { DB.clear().then(() => { localStorage.removeItem('camp55-mirror'); location.reload(); }); }
  else if (a === 'skiprest') stopRest();
});
document.getElementById('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { if (b.dataset.tab === 'today' && ui.tab === 'today') ui.day = clampDay(todayNum()); go(b.dataset.tab); } });

function go(tab) {
  ui.tab = tab;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  render(); window.scrollTo(0, 0);
}
function render() {
  if (ui.tab === 'today') renderToday();
  else if (ui.tab === 'plan') renderPlan();
  else if (ui.tab === 'progress') renderProgress();
  else renderMe();
}

function applyCode(t) {
  const m = t.replace(/\s/g, '').match(/^IB:(.+)$/i); if (!m) throw new Error('bad');
  const v = m[1].split(',');
  const keys = ['weight', 'height', 'age', 'sex', 'bmr', 'fat', 'smm', 'pbf', 'visceral', 'ibDate'];
  keys.forEach((k, i) => { if (v[i] !== undefined && v[i] !== '') S.profile[k] = v[i]; });
  save('profile');
}
async function doExport() {
  const blob = new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' });
  const name = `camp55-backup-${new Date().toLocaleDateString('en-CA')}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  S.meta.lastExport = Date.now(); save('meta');
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Camp 55 backup' }); render(); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); render();
}
function doImport(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try { restore(JSON.parse(r.result)); flush().then(render); openSheet(`<h2>Backup restored</h2><p class="small mute">All your logs are back.</p><button class="btn" style="width:100%;margin-top:12px" data-act="close">OK</button>`); }
    catch (e) { openSheet(`<h2>Couldn't read that file</h2><p class="small mute">Pick a camp55-backup .json file.</p><button class="btn" style="width:100%;margin-top:12px" data-act="close">OK</button>`); }
  };
  r.readAsText(file);
}

/* ---------- clocks ---------- */
function tickClock() {
  clearInterval(ui.timer);
  const els = () => document.querySelectorAll('[data-clock]');
  if (!els().length) return;
  const up = () => els().forEach(el => { const s = Math.floor((Date.now() - +el.dataset.clock) / 1000); el.textContent = `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : ''}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; });
  up(); ui.timer = setInterval(up, 1000);
}
const $rest = document.getElementById('rest');
function startRest(sec) {
  ui.rest = Date.now() + sec * 1000;
  clearInterval(ui.restTimer);
  const up = () => {
    const left = Math.round((ui.rest - Date.now()) / 1000);
    if (left <= 0) {
      $rest.classList.add('end'); $rest.innerHTML = `<span>Rest done</span><b>Go</b><button data-act="skiprest">OK</button>`;
      if (left === 0 && navigator.vibrate) navigator.vibrate([200, 100, 200]);
      if (left < -20) stopRest();
      return;
    }
    $rest.classList.remove('end');
    $rest.innerHTML = `<span>Rest</span><b>${Math.floor(left / 60)}:${pad(left % 60)}</b><button data-act="skiprest">Skip</button>`;
  };
  $rest.hidden = false; up(); ui.restTimer = setInterval(up, 1000);
}
function stopRest() { clearInterval(ui.restTimer); $rest.hidden = true; ui.rest = null; }

/* ---------- guide ---------- */
const GUIDE = [
  ['How to use', '6 أيام جيم في الأسبوع وزيارتين كل يوم: الحديد الصبح الساعة 6 قبل الشغل، والكارديو والمرونة بالليل الساعة 6:30 بعد الشغل. السبت الحديد الساعة 10 الصبح. الجمعة راحة. الترتيب ثابت كل أسبوع: الأحد صدر وترايسبس، الاثنين ضهر وبايسبس، الثلاثاء أكتاف وبطن، الأربعاء صدر وضهر، الخميس دراع وأكتاف، السبت رجل وبطن (الرجل مرة واحدة في الأسبوع). مفيش تمارين تراپيس. أغلب التمارين عزل، وأول تمرين في اليوم بس هو المركّب. الخطة بدأت 19 ديسمبر وبتخلص 11 فبراير، وسجلات الأيام اللي قبلها محفوظة في الـ backup.'],
  ['قواعد الحديد', 'التمارين وترتيبها من ملف برنامج الـ6 أيام Push Pull Legs، صفحات 3–15. عدد المجموعات والعدات مطابق للأصل في كل الأسابيع. العدات الأصلية محفوظة، باستثناء تحديد عدات رفع الرجل وزمن البلانك لأن الملف لم يحددها. العقلة والديبس بمساعدة أو وزن الجسم قبل إضافة الأوزان.'],
  ['', 'RIR يعني عدد العدات المتبقية قبل الفشل، والهدف RIR 1–2 في معظم المجموعات زي الأصل. لا تختبر أقصى وزن. زوّد الوزن بأصغر زيادة فقط عندما تكمل العدات بتكنيك جيد وبنفس RIR. الراحة 2–3 دقائق للمركبات الثقيلة و60–90 ثانية للعزل، و90–120 ثانية للمركبات المتوسطة.'],
  ['قواعد الكارديو والمفاصل', 'المشي بميل بسيط هو الأساس. ابدأ بسرعة 4–5 كم/ساعة وميل 1–3%، وزد تدريجياً حسب الراحة. لا تتعلق بالمقابض. السلم اختياري بسرعة منخفضة وخطوة كاملة، وليس في أيام الرجل. العجلة بديل ممتاز عند التعب؛ اضبط ارتفاع المقعد بحيث تبقى الركبة مثنية قليلاً عند أسفل الدواسة. لا يوجد كارديو مضمون أنه خالٍ من خطر الإصابة.'],
  ['', 'شدة الكارديو بمقياس RPE من 10: الاستشفاء 2–3، والكارديو المعتدل 3–4 مع القدرة على الكلام. الجري غير مطلوب. لو ظهر ألم مفصلي متزايد أو ألم حاد أوقف النشاط. ألم الصدر أو الدوخة الشديدة يستدعيان إيقاف التمرين وطلب تقييم طبي.'],
  ['الاستشفاء', 'النوم 7–9 ساعات، وبين الزيارتين 6 ساعات على الأقل. عند ضعف النوم أو استمرار الألم أو تراجع الأداء، استبدل الحديد بمشي خفيف أو راحة كاملة. لا تجعل الالتزام بالزيارات أهم من الصحة. البرنامج يفترض عدم وجود إصابة أو مانع طبي.'],
  ['Progression', 'التدرج بزيادة العدات لحد آخر الرينج، وبعدين زوّد الوزن خطوة صغيرة. في العزل خلي RIR 1–2، ونزول بطيء ووقفة في الانقباض أهم من الوزن.'],
  ['المتابعة', 'سجل الوزن صباحاً بعد الحمام وقبل الأكل، واستخدم متوسط سبعة أيام. قس محيط الوسط أسبوعياً. قياس InBody في الأيام 1 و14 و28 و42 و55 قبل التمرين وبنفس ظروف القياس. لا تعتمد على قراءة واحدة بسبب تغير المياه.']
].map(([t, p]) => `${t ? `<h3 class="${/[؀-ۿ]/.test(t) ? 'ar' : ''}">${esc(t)}</h3>` : ''}<p class="${/[؀-ۿ]/.test(p) ? 'ar' : ''}">${esc(p)}</p>`).join('');

/* ---------- boot ---------- */
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ui.install = e; if (ui.tab === 'me') render(); });
if ('serviceWorker' in navigator) {
  const hadSW = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !reloaded) { reloaded = true; flush().finally(() => location.reload()); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(err => console.warn('SW', err)));
}
load().then(() => {
  if ((S.meta.plan || 1) < PLAN) migratePlan();
  const h = location.hash.slice(1);
  if (h.startsWith('setup=')) { try { applyCode('IB:' + decodeURIComponent(h.slice(6))); } catch (e) {} history.replaceState(null, '', location.pathname); }
  ['today', 'plan', 'progress', 'me'].includes(h) && (ui.tab = h);
  go(ui.tab);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.tab === 'today' && !document.activeElement?.dataset?.k) keepScroll(render); });
});
}
