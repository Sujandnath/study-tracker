'use strict';
(() => {
  /* =====================================================================
   *  Study Tracker – renderer
   *
   *  Data model (identical on every device, so all copies can be merged):
   *    topics   [{id, name, type, priority, updatedAt, deleted}]
   *    presets  [{id, name, topic, type, priority, minutes, updatedAt, deleted}]
   *    sessions [{id, date:'YYYY-MM-DD', start:ms, seconds, topic, type,
   *               priority, comment, updatedAt, deleted}]
   *    journal  { 'YYYY-MM-DD': {text, updatedAt} }
   *    plans    { 'YYYY-MM-DD': {blocks:[{id,start,end,topic,type,priority,note}], skipped:[ids], updatedAt, deleted} }
   *    templates[{id, name, blocks, updatedAt, deleted}]
   *    settings {dailyGoalMin, dayStart, updatedAt}
   *  Every record has an id + updatedAt, and deletes are tombstones
   *  (deleted:true), so two copies can be merged safely.
   * ===================================================================== */

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const todayStr = () => ymd(new Date());
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hms = (sec) => { sec = Math.max(0, Math.floor(sec)); return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec % 3600 / 60))}:${pad(sec % 60)}`; };
  // turns http(s):// and www. links in plain text into clickable links (text is escaped first)
  function linkify(text) {
    return esc(text).replace(/\b((?:https?:\/\/|www\.)[^\s<]+)/gi, (u) => {
      let tail = ''; while (/[.,;:!?)\]]$/.test(u)) { tail = u.slice(-1) + tail; u = u.slice(0, -1); }
      const href = /^www\./i.test(u) ? 'https://' + u : u;
      return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="lnk">${u}</a>${tail}`;
    });
  }
  const short = (sec) => {
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60);
    if (h > 0) return `${h}h ${pad(m)}m`;
    if (m > 0) return `${m}m`;
    return sec > 0 ? `${sec}s` : '0m';
  };
  const fmtTime = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
  const fmtLong = (s) => parseYmd(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = (s) => parseYmd(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const fmtDow = (s) => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'long' });
  const live = (arr) => (arr || []).filter((x) => !x.deleted);
  // starter quotes (fixed ids, so two devices never create duplicates). Marcus Aurelius is from George Long's public-domain translation of the Meditations.
  const DEFAULT_QUOTES = [
    // Marcus Aurelius: George Long's public-domain translation, put into modern English
    { id: 'q-def-1', text: 'In the morning, when you rise unwillingly, let this thought be present: I am rising to the work of a human being.', author: 'Marcus Aurelius, Meditations' },
    { id: 'q-def-2', text: 'The mind converts and changes every hindrance to its activity into an aid.', author: 'Marcus Aurelius, Meditations' },
    { id: 'q-def-9', text: 'Even if you were going to live three thousand years, or ten times that, remember that no one loses any other life than the one he is living now, and no one lives any other than the one he is losing.', author: 'Marcus Aurelius, Meditations 2.14' },
    { id: 'q-def-10', text: 'The present is the only thing a person can be deprived of, if it is the only thing they have, and no one can lose what they do not have.', author: 'Marcus Aurelius, Meditations 2.14' },
    { id: 'q-def-11', text: 'Confine yourself to the present.', author: 'Marcus Aurelius, Meditations 8.36' },
    { id: 'q-def-12', text: 'Do not disturb yourself by thinking of the whole of your life.', author: 'Marcus Aurelius, Meditations 8.36' },
    { id: 'q-def-13', text: 'Do not let future things disturb you, for you will meet them, if you must, with the same reason you use for the present.', author: 'Marcus Aurelius, Meditations 7.8' },
    { id: 'q-def-14', text: 'Remember how long you have been putting these things off, and how often you have received an opportunity and not used it.', author: 'Marcus Aurelius, Meditations 2.4' },
    { id: 'q-def-15', text: 'Every moment, think steadily, as a Roman and as a man, about doing what you have in hand.', author: 'Marcus Aurelius, Meditations 2.5' },
    // Seneca: Richard Gummere's public-domain translation of the Letters
    { id: 'q-def-3', text: 'We suffer more often in imagination than in reality.', author: 'Seneca, Letters 13' },
    { id: 'q-def-16', text: 'Hold every hour in your grasp. Lay hold of today\u2019s task, and you will not need to depend so much upon tomorrow\u2019s.', author: 'Seneca, Letters 1' },
    { id: 'q-def-17', text: 'While we are postponing, life speeds by.', author: 'Seneca, Letters 1' },
    { id: 'q-def-18', text: 'Nothing, Lucilius, is ours, except time.', author: 'Seneca, Letters 1' },
    { id: 'q-def-19', text: 'It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.', author: 'Seneca, Letters 104' },
    // Epictetus: Elizabeth Carter's and George Long's public-domain translations, put into modern English
    { id: 'q-def-4', text: 'People are disturbed not by things, but by the opinions they form about things.', author: 'Epictetus, Enchiridion 5' },
    { id: 'q-def-20', text: 'Some things are in our control and others not.', author: 'Epictetus, Enchiridion 1' },
    { id: 'q-def-21', text: 'Remember that you are an actor in a drama, of such a kind as the author pleases to make it.', author: 'Epictetus, Enchiridion 17' },
    { id: 'q-def-22', text: 'First say to yourself what you would be; and then do what you have to do.', author: 'Epictetus, Discourses 3.23' },
    { id: 'q-def-23', text: 'No great thing is created suddenly, any more than a bunch of grapes or a fig.', author: 'Epictetus, Discourses 1.15' },
    // others
    { id: 'q-def-5', text: 'A journey of a thousand miles begins with a single step.', author: 'Lao Tzu' },
    { id: 'q-def-6', text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
    { id: 'q-def-7', text: 'Genius is one percent inspiration and ninety-nine percent perspiration.', author: 'Thomas Edison' },
    { id: 'q-def-8', text: 'What we hope ever to do with ease, we must learn first to do with diligence.', author: 'Samuel Johnson' }
  ];
  const touch = (o) => { o.updatedAt = Date.now(); return o; };

  // Categories: built-in Study / Break / Sleep / Other plus your own (Workout, Meals, Class…).
  // Each has a colour and a "kind" that decides how its time is counted.
  const KINDS = { study: 'Study', break: 'Break', sleep: 'Sleep', neutral: 'Neutral' };
  const KLABEL = { study: 'Study', break: 'Break', neutral: 'Other', sleep: 'Sleep' };
  const KIND_COLOR = { study: '#2563eb', break: '#38bdf8', sleep: '#8b5cf6', neutral: '#94a3b8' };
  const BUILTIN_CATS = [
    { id: 'study', name: 'Study', color: '#2563eb', kind: 'study' },
    { id: 'break', name: 'Break', color: '#38bdf8', kind: 'break' },
    { id: 'sleep', name: 'Sleep', color: '#8b5cf6', kind: 'sleep' },
    { id: 'other', name: 'Other', color: '#94a3b8', kind: 'neutral' }
  ];
  const LOCKED = ['study', 'break', 'sleep']; // cannot be deleted or change what they count as
  const catRaw = (id) => ((data && data.categories) || []).find((x) => x.id === id);
  function cats() {
    const order = { study: 0, break: 1, sleep: 2, other: 3 };
    return live(data.categories).sort((x, y) => (order[x.id] ?? 9) - (order[y.id] ?? 9) || x.name.localeCompare(y.name));
  }
  function cat(id) { return catRaw(id) || BUILTIN_CATS.find((x) => x.id === id) || { id, name: 'Other', color: '#94a3b8', kind: 'neutral' }; }
  const kindOf = (id) => cat(id).kind;
  const catOptions = (sel) => { const l = cats(), r = catRaw(sel); if (r && r.deleted) l.push(r); return l; };
  const optHtml = (sel) => catOptions(sel).map((x) => `<option value="${esc(x.id)}" ${sel === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  // A subject can be marked "outside the syllabus" (novels, self-help): its sessions stop counting as study (goal, boss, rounds, subjects)
  // and earn their own Reading points at a percentage. The rule is dated, so it applies only from the moment it was set.
  let skMap = null;
  const skReset = () => { skMap = null; };
  function skRule(o) {
    if (!o) return null;
    if (!skMap) { skMap = new Map(); const sm = new Map(live(data.subjects).filter((x) => x.rules && x.rules.length).map((x) => [x.id, x])); if (sm.size) live(data.topics).forEach((t) => { const sub = t.subjectId && sm.get(t.subjectId); if (sub) skMap.set(String(t.name || '').trim().toLowerCase(), sub); }); }
    if (!skMap.size) return null;
    const sub = skMap.get(String(o.topic || o.name || '').trim().toLowerCase()); if (!sub) return null;
    const at = typeof o.start === 'number' && o.start > 1e11 ? o.start : (o.startWall || Date.now());
    let r = null; for (const x of sub.rules) if (x.at <= at && (!r || x.at >= r.at)) r = x;
    return r && r.out ? r : null;
  }
  const skind = (o) => { const k = kindOf(o.type); return k === 'study' && skRule(o) ? 'neutral' : k; };
  const isReading = (o) => kindOf(o.type) === 'study' && !!skRule(o);
  const isWork = (s) => { const k = skind(s); return k === 'study' || k === 'neutral'; };
  const sessionDate = (type, startMs, secs) => ymd(new Date(kindOf(type) === 'sleep' ? startMs + secs * 1000 : startMs)); // sleep counts on the day you wake up
  const typeDot = (t) => `<span class="tdot" style="background:${cat(t).color}"></span>`;
  const defaultLabel = (type) => { const k = kindOf(type); return k === 'break' ? 'Break' : k === 'sleep' ? 'Sleep' : k === 'study' ? 'Study session' : type === 'other' ? 'Activity' : cat(type).name; };

  // ---------- storage (Electron file, or localStorage when opened in a browser) ----------
  const store = window.api || {
    async load() { try { return JSON.parse(localStorage.getItem('studytracker') || 'null'); } catch { return null; } },
    async save(d) { localStorage.setItem('studytracker', JSON.stringify(d)); return true; },
    saveSync(d) { localStorage.setItem('studytracker', JSON.stringify(d)); return true; },
    async exportData(d) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
      a.download = `study-tracker-backup-${todayStr()}.json`;
      a.click();
      return 'Downloads';
    },
    importData() {
      return new Promise((resolve) => {
        const i = document.createElement('input');
        i.type = 'file'; i.accept = '.json';
        i.onchange = async () => {
          try { resolve(JSON.parse(await i.files[0].text())); } catch { resolve({ error: 'That file is not a valid backup.' }); }
        };
        i.click();
      });
    },
    async location() { return 'Browser storage'; }
  };

  // ---------- data ----------
  function defaults() {
    const t = Date.now();
    return {
      version: 1,
      deviceId: uid(),
      topics: [],
      subjects: [],
      rewards: [],
      redemptions: [],
      pauses: [],
      pointsCfg: { updatedAt: 0, startDate: todayStr(), penalties: true, v: {}, lockUntil: 0 },
      pointsLog: [],
      loans: [],
      repayments: [],
      presets: [
        { id: 'preset-pomodoro-25', name: 'Pomodoro 25', topic: '', type: 'study', priority: 'medium', minutes: 25, updatedAt: t },
        { id: 'preset-deep-focus-50', name: 'Deep focus 50', topic: '', type: 'study', priority: 'high', minutes: 50, updatedAt: t },
        { id: 'preset-short-break-5', name: 'Short break 5', topic: '', type: 'break', priority: 'low', minutes: 5, updatedAt: t }
      ],
      sessions: [],
      journal: {},
      important: { title: 'Main topics', titleAt: 0, items: [] },
      rest: {},
      checkins: {},
      categories: BUILTIN_CATS.map((b) => ({ ...b, updatedAt: 0 })),
      plans: {},
      templates: [],
      quotes: [],
      notes: [],
      deadlines: [],
      settings: { dailyGoalMin: 240, dayStart: '05:00', gapCapMin: 120, sound: true, askFocus: true, restPerWeek: 1, blockMode: 'stopwatch', blockTing: true, blockMin: 60, pauseBudget: 10, longPause: 15, updatedAt: t },
      timer: null,
      timerUpdatedAt: 0
    };
  }
  function normalize(d) {
    const base = defaults();
    d = d && typeof d === 'object' ? d : base;
    d.version = 1;
    d.deviceId = d.deviceId || base.deviceId;
    for (const k of ['topics', 'subjects', 'rewards', 'redemptions', 'pauses', 'pointsLog', 'loans', 'repayments', 'presets', 'sessions', 'templates', 'quotes', 'habits', 'notes', 'deadlines']) if (!Array.isArray(d[k])) d[k] = base[k] || [];
    // v120: chain prizes that were auto-redeemed before the Loot card existed go back into the Loot card, unused
    d.redemptions.forEach((r) => { if (r && r.chainPrize && !r.noPrize && r.pending === undefined && !r.deleted) { r.pending = true; r.lootName = r.lootName || String(r.name || '').replace(/ \(chain prize\)$/, ''); r.updatedAt = Date.now(); } });
    if (!d.plans || typeof d.plans !== 'object' || Array.isArray(d.plans)) d.plans = {};
    if (!Array.isArray(d.categories)) d.categories = [];
    BUILTIN_CATS.forEach((b) => { if (!d.categories.some((x) => x.id === b.id)) d.categories.push({ ...b, updatedAt: 0 }); });
    d.timerUpdatedAt = d.timerUpdatedAt || 0;
    if (!d.journal || typeof d.journal !== 'object') d.journal = {};
    for (const k of ['rest', 'checkins']) if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
    if (!d.important || typeof d.important !== 'object' || Array.isArray(d.important)) d.important = {};
    if (!d.pointsCfg || typeof d.pointsCfg !== 'object' || Array.isArray(d.pointsCfg)) d.pointsCfg = { updatedAt: 0 };
    d.pointsCfg.moveFrom = d.pointsCfg.moveFrom || todayStr(); // the Move goal starts paying the day it is first opened...
    d.pointsCfg.movePenFrom = d.pointsCfg.movePenFrom || (todayStr() > '2026-11-18' ? todayStr() : '2026-11-18'); // ...and a day without a workout costs points from 18 Nov (or the day it is first opened, if later)
    d.pointsCfg.subjFrom = d.pointsCfg.subjFrom || todayStr(); // the daily every-subject goal starts counting the day it is first opened
    d.pointsCfg.blockFrom = d.pointsCfg.blockFrom || todayStr(); // blocks pay by length from the day this version is first opened
    d.pointsCfg.startDate = d.pointsCfg.startDate || todayStr(); // points start counting the day this version is first opened
    if (d.pointsCfg.penalties === undefined) d.pointsCfg.penalties = true;
    if (!d.pointsCfg.v || typeof d.pointsCfg.v !== 'object') d.pointsCfg.v = {};
    if (!Array.isArray(d.pointsCfg.hist)) d.pointsCfg.hist = []; // dated changes of the point values: {at, k, from, to}, so a change counts only from the moment it was made
    if (d.pointsCfg.v.heldTo === undefined || d.pointsCfg.v.heldTo === 840) { /* v176: Held out window now closes at 9 am; earlier days keep 2 pm */ d.pointsCfg.hist.push({ at: Date.now(), k: 'heldTo', from: 840, to: 540 }); d.pointsCfg.v.heldTo = 540; d.pointsCfg.updatedAt = Date.now(); }
    d.pointsCfg.updatedAt = d.pointsCfg.updatedAt || 0;
    d.pointsCfg.lockUntil = d.pointsCfg.lockUntil || 0;
    d.pointsCfg.planBy = d.pointsCfg.planBy || '08:00';
    if (!Array.isArray(d.pointsCfg.autoLog)) d.pointsCfg.autoLog = [];
    d.important.title = d.important.title || 'Main topics';
    d.important.titleAt = d.important.titleAt || 0;
    if (!Array.isArray(d.important.items)) d.important.items = [];
    d.settings = Object.assign({ dailyGoalMin: 240, dayStart: '05:00', gapCapMin: 120, sound: true, askFocus: true, restPerWeek: 1, blockMode: 'stopwatch', blockTing: true, blockMin: 60, pauseBudget: 10, longPause: 15, updatedAt: 0 }, d.settings || {});
    if (!d.settings.medSeeded) {
      if (!d.categories.some((x) => x.id === 'meditation' || (!x.deleted && /medit/i.test(x.name || '')))) d.categories.push({ id: 'meditation', name: 'Meditation', color: '#8b5cf6', kind: 'neutral', updatedAt: 0 });
      d.settings.medSeeded = true;
    }
    if (!d.settings.routineSeeded) { // small rewards for logging meals and showers, set once (editable on each category)
      d.categories.forEach((x) => { if (x.deleted || x.earn || x.kind !== 'neutral') return;
        if (/meal|breakfast|lunch|dinner|food/i.test(x.name || '')) x.earn = { pts: 2, max: 3, min: 10 };
        else if (/shower|bath/i.test(x.name || '')) x.earn = { pts: 2, max: 1, min: 3 }; });
      d.settings.routineSeeded = true;
    }
    if ((d.settings.quotesSeedV || 0) < 2) { // starters: add new ones, and refresh the older wording of starters you have not edited
      DEFAULT_QUOTES.forEach((q) => { const ex = d.quotes.find((x) => x.id === q.id); if (!ex) d.quotes.push({ ...q, updatedAt: 1 }); else if ((ex.updatedAt || 0) <= 1 && !ex.deleted) { ex.text = q.text; ex.author = q.author; } });
      d.settings.quotesSeedV = 2; d.settings.quotesSeeded = true;
    }
    if (!d.timer) d.timer = null;
    return d;
  }
  function mergeById(a = [], b = []) {
    const m = new Map();
    [...a, ...b].forEach((it) => {
      if (!it || !it.id) return;
      const cur = m.get(it.id);
      if (!cur || (it.updatedAt || 0) > (cur.updatedAt || 0)) m.set(it.id, it);
    });
    return [...m.values()];
  }
  function mergeData(local, incoming) {
    const inc = normalize(incoming);
    const out = normalize(local);
    out.topics = mergeById(out.topics, inc.topics);
    out.subjects = mergeById(out.subjects, inc.subjects);
    out.rewards = mergeById(out.rewards, inc.rewards);
    out.redemptions = mergeById(out.redemptions, inc.redemptions);
    out.pauses = mergeById(out.pauses, inc.pauses);
    out.pointsLog = mergeById(out.pointsLog, inc.pointsLog);
    out.loans = mergeById(out.loans, inc.loans);
    out.repayments = mergeById(out.repayments, inc.repayments);
    { const x = out.pointsCfg, y = inc.pointsCfg, lk = Math.max(x.lockUntil || 0, y.lockUntil || 0);
      if ((y.updatedAt || 0) > (x.updatedAt || 0)) out.pointsCfg = y;
      else if ((y.updatedAt || 0) === (x.updatedAt || 0) && y.startDate < x.startDate) x.startDate = y.startDate;
      out.pointsCfg.lockUntil = lk; } // a lock set on any device holds on all of them
    const seen = new Map();
    out.topics.filter((t) => !t.deleted).sort((x, y) => (x.id < y.id ? -1 : 1)).forEach((t) => {
      const k = t.name.toLowerCase();
      if (seen.has(k)) { t.deleted = true; t.updatedAt = Math.max(t.updatedAt || 0, 1); } else seen.set(k, t);
    });
    out.presets = mergeById(out.presets, inc.presets);
    out.sessions = mergeById(out.sessions, inc.sessions);
    for (const [day, j] of Object.entries(inc.journal)) {
      if (!out.journal[day] || (j.updatedAt || 0) > (out.journal[day].updatedAt || 0)) out.journal[day] = j;
    }
    for (const [day, p] of Object.entries(inc.plans)) {
      if (!out.plans[day] || (p.updatedAt || 0) > (out.plans[day].updatedAt || 0)) out.plans[day] = p;
    }
    out.templates = mergeById(out.templates, inc.templates);
    out.quotes = mergeById(out.quotes, inc.quotes);
    out.notes = mergeById(out.notes, inc.notes);
    out.deadlines = mergeById(out.deadlines, inc.deadlines);
    out.habits = mergeById(out.habits, inc.habits);
    if ((inc.important.titleAt || 0) > (out.important.titleAt || 0)) { out.important.title = inc.important.title; out.important.titleAt = inc.important.titleAt; }
    out.important.items = mergeById(out.important.items, inc.important.items);
    for (const k of ['rest', 'checkins']) {
      for (const [day, v] of Object.entries(inc[k])) {
        if (!out[k][day] || (v.updatedAt || 0) > (out[k][day].updatedAt || 0)) out[k][day] = v;
      }
    }
    out.categories = mergeById(out.categories, inc.categories);
    { // older installs seeded default presets with random ids: hide exact duplicates
      const seen = new Set();
      out.presets.forEach((p) => { if (p.deleted) return; const k = [p.name, p.type, p.topic, p.minutes].join('|'); if (seen.has(k)) { p.deleted = true; p.updatedAt = Date.now(); } else seen.add(k); });
    }
    // the running timer is shared: the most recent start/pause/stop wins
    if ((inc.timerUpdatedAt || 0) > (out.timerUpdatedAt || 0)) { out.timer = inc.timer || null; out.timerUpdatedAt = inc.timerUpdatedAt; }
    { // v141: the YouTube and Claude blocker states are merged on their own, so another device saving some other setting can no longer switch them off
      const pick = (k) => { const a = out.settings[k], b = inc.settings[k]; return ((b && b.at) || 0) > ((a && a.at) || 0) ? b : (a || b); };
      const yt = pick('yt'), cl = pick('cl'), ott = pick('ott'), mu = pick('mu'), fm = out.settings.muRewards || inc.settings.muRewards, fy = out.settings.ytRewards || inc.settings.ytRewards, fc = out.settings.clRewards || inc.settings.clRewards;
      const nA = out.settings.nightAt || 0, nB = inc.settings.nightAt || 0, keepN = (nA || nB) ? (nB > nA ? inc.settings : out.settings) : null, nKeep = keepN ? { nightMode: keepN.nightMode, nightRuns: keepN.nightRuns, nightAt: keepN.nightAt } : null;
      if ((inc.settings.updatedAt || 0) > (out.settings.updatedAt || 0)) out.settings = inc.settings;
      if (nKeep) Object.assign(out.settings, nKeep);
      if (yt) out.settings.yt = yt; if (cl) out.settings.cl = cl; if (ott) out.settings.ott = ott; if (mu) out.settings.mu = mu;
      if (fy) out.settings.ytRewards = fy; if (fc) out.settings.clRewards = fc; if (fm) out.settings.muRewards = fm;
    }
    return out;
  }

  let data;
  const ui = {
    page: 'today',
    date: todayStr(),
    tt: { date: null, view: (() => { try { return localStorage.getItem('st-tt-view') === 'list' ? 'list' : 'timeline'; } catch (e) { return 'timeline'; } })(), scope: 'onward', scrollNow: false, sugg: null },
    hb: { sel: null }, jr: { q: '', month: 'all', tab: 'entries' }, jrUnlocked: false, jrFails: 0, jrUntil: 0, shop: { cat: 'all', sort: 'ready', more: false },
    donut: { mode: 'type', sel: null },
    imp: { text: false, q: '', res: [] },
    nt: {},
    lib: { org: false, sel: [] },
    ms: { open: (() => { try { return localStorage.getItem('st-ms-open') !== '0'; } catch (e) { return true; } })(), all: false },
    ib: { open: (() => { try { return localStorage.getItem('st-ib-open') !== '0'; } catch (e) { return true; } })() },
    undoOpen: (() => { try { return localStorage.getItem('st-undo-open') === '1'; } catch (e) { return false; } })(),
    rw: { open: {}, goalsDone: false, mode: 'day', date: null, month: null, from: null, to: null, logAll: false, set: (() => { try { return localStorage.getItem('st-pt-set') === '1'; } catch (e) { return false; } })() },
    form: { type: 'study', topic: '', priority: 'medium', mode: 'stopwatch', minutes: 25 },
    prog: { mode: 'month', month: todayStr().slice(0, 7), anchor: todayStr(), from: addDays(todayStr(), -29), to: todayStr(), incOther: false, open: {} }
  };

  let saveTimer;
  // =====================================================================
  //  CHANGE HISTORY: the last changes you made, each one undoable.
  //  Kept on this device only (not synced). Points settings, the lock, the
  //  loan and the timer are deliberately not part of it.
  // =====================================================================
  const HIST_ARR = ['sessions', 'topics', 'subjects', 'presets', 'rewards', 'redemptions', 'categories', 'templates'];
  const HIST_MAP = ['journal', 'checkins', 'plans', 'rest'];
  const HIST_KEY = 'studytracker-history';
  let hist = [], histSnapState = null, histSuppress = false;
  try { hist = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); if (!Array.isArray(hist)) hist = []; } catch (e) { hist = []; }
  const histSave = () => { try { localStorage.setItem(HIST_KEY, JSON.stringify(hist.slice(0, 30))); } catch (e) { /* storage unavailable */ } };
  const histStrip = (j) => String(j).replace(/"updatedAt":\d+,?/g, '');
  function histItems(k) { return k === 'important' ? data.important.items : data[k]; }
  function histBuild() {
    const s = { a: {}, m: {}, set: {}, setU: (data.settings && data.settings.updatedAt) || 0 };
    HIST_ARR.concat('important').forEach((k) => { const mp = new Map(); histItems(k).forEach((r) => mp.set(r.id, { u: r.updatedAt || 0, d: !!r.deleted, j: JSON.stringify(r) })); s.a[k] = mp; });
    HIST_MAP.forEach((k) => { const mp = new Map(); Object.keys(data[k] || {}).forEach((key) => { const r = data[k][key]; mp.set(key, { u: (r && r.updatedAt) || 0, j: JSON.stringify(r) }); }); s.m[k] = mp; });
    Object.keys(data.settings || {}).forEach((k) => { if (k !== 'updatedAt') s.set[k] = JSON.stringify(data.settings[k]); });
    return s;
  }
  function histRebase() { try { histSnapState = histBuild(); } catch (e) { histSnapState = null; } }
  function histDiff() {
    const s = histSnapState, out = [];
    HIST_ARR.concat('important').forEach((k) => {
      const old = s.a[k];
      histItems(k).forEach((r) => {
        const o = old.get(r.id), u = r.updatedAt || 0, d = !!r.deleted;
        if (!o) { const j = JSON.stringify(r); old.set(r.id, { u, d, j }); if (!d) out.push({ coll: k, key: r.id, kind: 'add', before: null, after: j }); }
        else if (o.u !== u || o.d !== d) {
          const j = JSON.stringify(r); old.set(r.id, { u, d, j });
          if (histStrip(j) !== histStrip(o.j)) out.push({ coll: k, key: r.id, kind: !o.d && d ? 'delete' : o.d && !d ? 'restore' : 'edit', before: o.j, after: j });
        }
      });
    });
    HIST_MAP.forEach((k) => {
      const old = s.m[k];
      Object.keys(data[k] || {}).forEach((key) => {
        const r = data[k][key], o = old.get(key), u = (r && r.updatedAt) || 0;
        if (!o || o.u !== u) { const j = JSON.stringify(r); old.set(key, { u, j }); if (!o || histStrip(o.j) !== histStrip(j)) out.push({ coll: k, key, kind: o ? 'edit' : 'add', before: o ? o.j : null, after: j }); }
      });
    });
    if (((data.settings && data.settings.updatedAt) || 0) !== s.setU) {
      s.setU = data.settings.updatedAt || 0;
      Object.keys(data.settings).forEach((k) => { if (k === 'updatedAt') return; const j = JSON.stringify(data.settings[k]); if (s.set[k] !== j) { out.push({ coll: 'settings', key: k, kind: 'edit', before: s.set[k] === undefined ? null : s.set[k], after: j }); s.set[k] = j; } });
    }
    return out;
  }
  const HIST_NOUN = { sessions: 'entry', topics: 'topic', subjects: 'subject', presets: 'preset', rewards: 'reward', redemptions: 'redemption', categories: 'category', templates: 'template', important: 'important topic', plans: 'plan', journal: 'journal', checkins: 'check-in', rest: 'rest day', settings: 'setting' };
  function histLabel(e) {
    let r = {}; try { r = JSON.parse(e.after !== null && e.after !== undefined ? e.after : e.before) || {}; } catch (x) { r = {}; }
    const verb = { add: 'Added', edit: 'Edited', delete: 'Deleted', restore: 'Restored' }[e.kind];
    let what = '';
    if (e.coll === 'sessions') what = `${r.topic || 'entry'} · ${short(r.seconds || 0)}`;
    else if (e.coll === 'redemptions') return `Redeemed ${r.name} (−${r.cost})`.replace('Redeemed', e.kind === 'delete' ? 'Returned' : 'Redeemed');
    else if (e.coll === 'important') what = r.text || '';
    else if (['plans', 'journal', 'checkins', 'rest'].includes(e.coll)) what = fmtShort(e.key);
    else if (e.coll === 'settings') what = `${e.key} ${e.before === null ? '' : JSON.parse(e.before) + ' → '}${JSON.parse(e.after)}`;
    else what = r.name || '';
    return `${verb} ${HIST_NOUN[e.coll]}: ${what}`.trim();
  }
  function histCapture() {
    if (!data) return;
    if (!histSnapState || histSuppress) { histSuppress = false; histRebase(); return; }
    let ents; try { ents = histDiff(); } catch (e) { histRebase(); return; }
    if (!ents.length) return;
    const sessionTopics = new Set(ents.filter((e) => e.coll === 'sessions' && e.kind === 'add').map((e) => { try { return String(JSON.parse(e.after).topic || '').toLowerCase(); } catch (x) { return ''; } }));
    const now = Date.now();
    ents.forEach((e) => {
      if (e.coll === 'topics' && e.kind === 'add') { try { if (sessionTopics.has(String(JSON.parse(e.after).name || '').toLowerCase())) return; } catch (x) { /* keep */ } }
      const last = hist[0];
      if (last && last.coll === e.coll && last.key === e.key && now - last.at < 120000 && e.kind === 'edit' && (last.kind === 'edit' || last.kind === 'add')) {
        last.after = e.after; last.at = now; last.label = histLabel(last);
        if (last.kind === 'edit' && last.before !== null && histStrip(last.before) === histStrip(last.after)) hist.shift();
        return;
      }
      const item = { id: uid(), at: now, ...e }; item.label = histLabel(item); hist.unshift(item);
    });
    hist = hist.slice(0, 30); histSave();
  }
  function histUndo(id) {
    const i = hist.findIndex((h) => h.id === id), h = hist[i]; if (!h) return;
    if (h.coll === 'rewards' && h.kind === 'edit' && ptLocked()) { toast(lockMsg()); return; }
    const before = h.before !== null && h.before !== undefined ? JSON.parse(h.before) : null, now = Date.now();
    if (h.coll === 'settings') {
      if (h.before === null) delete data.settings[h.key]; else data.settings[h.key] = before;
      touch(data.settings);
    } else if (HIST_MAP.includes(h.coll)) {
      data[h.coll][h.key] = before ? { ...before, updatedAt: now } : h.coll === 'plans' ? { deleted: true, updatedAt: now } : h.coll === 'journal' ? { text: '', updatedAt: now } : h.coll === 'rest' ? { on: false, updatedAt: now } : { updatedAt: now };
    } else {
      const arr = histItems(h.coll), idx = arr.findIndex((r) => r.id === h.key);
      if (h.kind === 'add') { if (idx >= 0) { arr[idx].deleted = true; touch(arr[idx]); } }
      else { const obj = { ...before, updatedAt: now }; if (idx >= 0) arr[idx] = obj; else arr.push(obj); }
    }
    hist.splice(i, 1); histSave();
    histSuppress = true; persist(true); render(); toast(`Undone: ${h.label}`);
  }
  const histAgo = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : fmtShort(ymd(new Date(t))); };
  function undoCard() {
    const open = ui.undoOpen, items = hist.slice(0, 10);
    return `<div class="card"><h2>Undo <small>last 10 changes</small><button class="btn sm" data-action="undo-toggle">${open ? 'Hide' : 'Show'}</button></h2>
      ${open ? (items.length ? items.map((h) => `<div class="list-row"><div class="grow"><div class="nm">${esc(h.label)}</div><div class="meta">${histAgo(h.at)}</div></div><button class="btn sm" data-action="hist-undo" data-id="${h.id}">Undo</button></div>`).join('')
        : '<div class="note">Changes you make will appear here so you can undo them. Points settings, loans and timers are not included.</div>') : ''}
    </div>`;
  }

  // each blocker state carries the time of its last change (.at); a change made here is stamped when it is saved
  const blkSeen = {};
  function blkStamp() {
    ['yt', 'cl', 'ott', 'mu'].forEach((k) => {
      const o = data && data.settings && data.settings[k]; if (!o) return;
      const j = JSON.stringify({ on: !!o.on, until: o.until || 0, restSeen: o.restSeen || '', add: o.add || [], rm: o.rm || [] }), sn = blkSeen[k];
      if (!sn || sn.at !== (o.at || 0)) { blkSeen[k] = { j, at: o.at || 0 }; return; } // first look, or a merge brought in another device's value
      if (sn.j !== j) { o.at = Date.now(); blkSeen[k] = { j, at: o.at }; }
    });
  }
  function persist(immediate) {
    blkStamp();
    skReset();
    histCapture();
    clearTimeout(saveTimer);
    if (immediate) store.save(data);
    else saveTimer = setTimeout(() => store.save(data), 300);
    scheduleSync();
    bkSoon();
  }

  // =====================================================================
  //  SYNC – a private GitHub Gist in the user's own account holds one JSON
  //  copy of the data. Every device merges with it (newest edit wins).
  // =====================================================================
  const SYNC_KEY = 'studytracker-sync';
  const GIST_FILE = 'studytracker-data.json';
  const sync = { token: '', gistId: '', last: 0, status: '', busy: false, again: false };
  // v160: after the app opens or comes back from the background, wait for one sync before paying out loot or round rewards,
  // so a timer you already stopped on another device is not counted from stale local data.
  let syncGate = false, syncGateT = 0, hiddenAt = 0;
  const startGate = () => { if (!sync.token) return; syncGate = true; clearTimeout(syncGateT); syncGateT = setTimeout(() => { syncGate = false; }, 12000); };
  try { Object.assign(sync, JSON.parse(localStorage.getItem(SYNC_KEY) || '{}'), { busy: false, again: false, status: '' }); } catch { /* ignore */ }
  const saveSyncCfg = () => { try { localStorage.setItem(SYNC_KEY, JSON.stringify({ token: sync.token, gistId: sync.gistId, last: sync.last })); } catch { /* ignore */ } };
  const syncText = () => sync.status || (sync.last ? 'Last synced ' + new Date(sync.last).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Not synced yet');
  function setSyncStatus(s) { sync.status = s; const el = $('#sync-status-text'); if (el) el.textContent = syncText(); }

  async function gh(path, opts = {}) {
    const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + sync.token };
    if (opts.body) headers['Content-Type'] = 'application/json';
    const r = await fetch('https://api.github.com' + path, Object.assign({}, opts, { headers }));
    if (!r.ok) {
      const e = new Error(r.status === 401 ? 'GitHub rejected the token' : r.status === 403 ? 'GitHub refused (rate limit or token permissions)' : 'GitHub error ' + r.status);
      e.status = r.status; throw e;
    }
    return r.json();
  }
  async function findGist() {
    for (let page = 1; page <= 5; page++) {
      const list = await gh(`/gists?per_page=100&page=${page}`);
      const hit = list.find((g) => g.files && g.files[GIST_FILE]);
      if (hit) return hit.id;
      if (list.length < 100) break;
    }
    return '';
  }
  async function readGist(id) {
    const g = await gh('/gists/' + id);
    const f = g.files && g.files[GIST_FILE];
    if (!f) return null;
    const text = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
    try { return JSON.parse(text); } catch { return null; }
  }
  const syncPayload = (d) => JSON.stringify({ version: 1, topics: d.topics, subjects: d.subjects, rewards: d.rewards, redemptions: d.redemptions, pauses: d.pauses, pointsCfg: d.pointsCfg, pointsLog: d.pointsLog, loans: d.loans, repayments: d.repayments, presets: d.presets, sessions: d.sessions, journal: d.journal, important: d.important, rest: d.rest, checkins: d.checkins, plans: d.plans, templates: d.templates, quotes: d.quotes, notes: d.notes, deadlines: d.deadlines, habits: d.habits, categories: d.categories, timer: d.timer || null, timerUpdatedAt: d.timerUpdatedAt || 0, settings: d.settings });

  async function runSync() {
    if (!sync.token) return;
    if (sync.busy) { sync.again = true; return; }
    sync.busy = true; setSyncStatus('Syncing…');
    try {
      if (!sync.gistId) sync.gistId = await findGist();
      const remote = sync.gistId ? await readGist(sync.gistId) : null;
      const before = syncPayload(data);
      if (remote) { data = mergeData(data, remote); histRebase(); }
      const merged = syncPayload(data);
      const changedHere = merged !== before;
      const remoteText = remote ? syncPayload(normalize(JSON.parse(JSON.stringify(remote)))) : '';
      if (!sync.gistId) {
        const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Study Tracker data (do not edit)', public: false, files: { [GIST_FILE]: { content: merged } } }) });
        sync.gistId = g.id;
      } else if (merged !== remoteText) {
        await gh('/gists/' + sync.gistId, { method: 'PATCH', body: JSON.stringify({ files: { [GIST_FILE]: { content: merged } } }) });
      }
      sync.last = Date.now(); saveSyncCfg(); store.save(data);
      setSyncStatus('');
      if (changedHere) {
        const busyInput = typingNow() || $('#modal-root').innerHTML;
        if (!busyInput) render();
      }
    } catch (e) {
      if (e.status === 401) { sync.token = ''; saveSyncCfg(); setSyncStatus('GitHub rejected the token – please reconnect'); if (ui.page === 'library') render(); }
      else setSyncStatus(e instanceof TypeError ? 'Offline – will sync when back online' : 'Sync failed: ' + e.message);
    } finally {
      sync.busy = false; syncGate = false;
      if (sync.again) { sync.again = false; scheduleSync(); }
    }
  }
  let syncTimer;
  function scheduleSync() {
    if (!sync.token) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(runSync, 4000);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hiddenAt = Date.now(); return; } if (hiddenAt && Date.now() - hiddenAt > 20000) startGate(); runSync(); });
  window.addEventListener('online', () => runSync());
  setInterval(() => { if (!document.hidden) runSync(); }, 45000);

  function syncCard() {
    if (!sync.token) {
      return `<div class="card">
        <h2>Sync phone &amp; PC</h2>
        <p class="note">Keeps the same data on all your devices, stored as a <b>private</b> file in your own GitHub account. One-time setup:</p>
        <ol class="note steps">
          <li><a href="https://github.com/settings/tokens/new?scopes=gist&description=Study%20Tracker" target="_blank" rel="noopener">Open this link</a>, set Expiration to <b>No expiration</b>, leave only <b>gist</b> ticked, and press <b>Generate token</b>.</li>
          <li>Copy the token (starts with <code>ghp_</code>) and paste it below.</li>
          <li>On your other device, paste the <b>same token</b>.</li>
        </ol>
        <div class="field"><label>GitHub token</label><input type="password" id="s-token" placeholder="ghp_…" autocomplete="off"></div>
        <button class="btn primary" data-action="sync-connect">Connect &amp; sync</button>
      </div>`;
    }
    return `<div class="card">
      <h2>Sync phone &amp; PC <small>connected</small></h2>
      <div class="sync-status"><span class="dot"></span><span id="sync-status-text">${esc(syncText())}</span></div>
      <div class="row"><button class="btn primary" data-action="sync-now">Sync now</button><button class="btn danger" data-action="sync-off">Disconnect</button></div>
      <p class="note" style="margin-top:12px">Syncs automatically a few seconds after each change, and whenever you come back to the app. Disconnecting keeps all data on this device.</p>
    </div>`;
  }
  window.addEventListener('beforeunload', () => { try { store.saveSync(data); } catch { /* ignore */ } });

  // ---------- toast / modal ----------
  let toastT, toastUndo = null;
  function toast(msg, undo) {
    const t = $('#toast');
    toastUndo = undo || null;
    t.innerHTML = esc(msg) + (undo ? ' <button class="toast-undo" data-action="toast-undo">Undo</button>' : '');
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; toastUndo = null; }, undo ? 8000 : 2600);
  }
  function openModal(title, body, onSave, saveLabel = 'Save') {
    $('#modal-root').innerHTML = `
      <div class="overlay" data-action="modal-bg">
        <div class="modal" role="dialog" aria-label="${esc(title)}">
          <h3>${esc(title)}</h3>
          <div id="modal-body">${body}</div>
          <div class="foot">
            <button class="btn" data-action="modal-close">Cancel</button>
            <button class="btn primary" id="modal-save">${esc(saveLabel)}</button>
          </div>
        </div>
      </div>`;
    $('#modal-save').onclick = () => { if (onSave() !== false) closeModal(); };
    const first = $('#modal-body input, #modal-body select');
    if (first) first.focus();
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Enter' && $('#modal-save') && e.target.tagName === 'INPUT') $('#modal-save').click();
    if (e.key === 'Enter' && e.target.id === 'qa') { e.preventDefault(); actions['qa-add'](); }
    if (e.key === 'Enter' && e.target.id === 'imp-new') { e.preventDefault(); actions['imp-add'](); }
  });

  // ---------- timer ----------
  const elapsedMs = (t) => t.accumulatedMs + (t.startedAt ? Date.now() - t.startedAt : 0);

  function startTimer(spec) {
    const lateRs = data.timer ? null : roundNow();
    const topic = (spec.topic || '').trim();
    data.timer = {
      id: uid(), topic, type: spec.type, priority: spec.priority,
      mode: spec.mode, targetSec: spec.mode === 'countdown' ? Math.round(spec.minutes * 60) : 0,
      accumulatedMs: 0, startedAt: Date.now(), startWall: Date.now(), comment: '', alerted: false,
      blockId: spec.blockId || null, planDate: spec.planDate || null, planSec: spec.mode === 'stopwatch' ? Math.round(spec.planSec || 0) : 0,
      roundBreak: !!spec.roundBreak, emergency: !!spec.emergency, active: !!spec.active, ...(spec.justTen ? { justTen: true, tenSec: 300 } : {}), ...(spec.subjectId ? { subjectId: spec.subjectId } : {})
    };
    if (spec === ui.form) { ui.form.subjectId = ''; ui.form.subjOpen = false; }
    data.timerUpdatedAt = Date.now();
    persist(true);
    ui.page = 'today'; ui.date = todayStr();
    render();
    if (lateRs && lateRs.late && kindOf(spec.type) === 'study') setTimeout(() => lateAsk(lateRs.late), 400);
  }
  const WASH_FREE_SEC = 240; // v187: a Washroom pause of up to 4 minutes is free and keeps the round clean, like a Work pause
  const pauseFree = (p) => p.reason === 'work' || (p.reason === 'washroom' && p.seconds <= WASH_FREE_SEC);
  const PAUSE_REASONS = [['work', '💼', 'Work (free)'], ['water', '💧', 'Water'], ['phone', '📱', 'Phone'], ['washroom', '🚻', 'Washroom (free up to 4 min)'], ['distracted', '🌀', 'Distracted'], ['other', '✨', 'Other']];
  const pmm = (s) => { s = Math.max(0, Math.floor(s)); return s >= 3600 ? hms(s) : String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const pauseBudgetMin = () => (data.settings.pauseBudget === undefined ? 10 : data.settings.pauseBudget);
  const longPauseMin = () => (data.settings.longPause === undefined ? 15 : data.settings.longPause);
  // soft allowance: N minutes of pause for every hour of session (at least one hour's worth)
  function pauseAllowance(t, ps) {
    const b = pauseBudgetMin(); if (!b) return 0;
    const span = elapsedMs(t) / 1000 + (t.pauseSec || 0) + ps;
    return b * 60 * Math.max(1, span / 3600);
  }
  function pauseTimer() {
    const t = data.timer; if (!t || !t.startedAt) return;
    const study = isStudyTimer(t);
    t.pauseFree = study && roundNow().k === 1; // v107: a pause taken in Round 1 of a chain is free (no round reward yet, and no break to take)
    t.accumulatedMs = elapsedMs(t); t.startedAt = null; t.pausedAt = study ? Date.now() : null; t.pauseAlerted = false; t.overAlerted = false; data.timerUpdatedAt = Date.now();
    if (study) ui.tAnim = 'pause'; persist(true); render();
  }
  // closes the current pause; a pause of a minute or more becomes a pause record (separate from break time)
  function endPause(t) {
    if (!t || !t.pausedAt) return null;
    const start = t.pausedAt, ms = Date.now() - start;
    t.pausedAt = null; t.pauseAlerted = false; t.overAlerted = false;
    if (ms < 60000) return null;
    const rec = touch({ id: uid(), date: sessionDate(t.type, start, 0), start, seconds: Math.round(ms / 1000), reason: '', topic: t.topic || defaultLabel(t.type), type: t.type, sessionId: t.id ? 'tm-' + t.id : '', free: !!t.pauseFree });
    data.pauses.push(rec);
    t.pauseSec = (t.pauseSec || 0) + rec.seconds; t.pauseN = (t.pauseN || 0) + 1;
    return rec;
  }
  function resumeTimer() {
    const t = data.timer; if (!t || t.startedAt) return;
    ui.lastPause = t.pausedAt ? Math.round((Date.now() - t.pausedAt) / 1000) : 0;
    const rec = endPause(t);
    t.startedAt = Date.now(); data.timerUpdatedAt = Date.now();
    if (isStudyTimer(t)) ui.tAnim = 'run'; persist(true); render();
    if (rec) askPauseReason(rec.id);
  }
  let paskT = null;
  function hidePask() { const el = $('#pask'); if (!el) return; clearTimeout(paskT); el.classList.add('out'); setTimeout(() => { if (el.classList.contains('out')) el.remove(); }, 260); }
  function askPauseReason(id) {
    const p = data.pauses.find((x) => x.id === id); if (!p) return;
    const old = $('#pask'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'pask'; el.className = 'pask';
    el.innerHTML = `<div class="pask-t"><span class="pask-ic">⏸</span><div><b>Paused ${short(p.seconds)}</b><span>What pulled you away?</span></div></div>
      <div class="pask-c">${PAUSE_REASONS.map(([k, e, l]) => `<button data-action="pause-reason" data-id="${id}" data-v="${k}"><i>${e}</i>${l}</button>`).join('')}<button class="skip" data-action="pause-reason" data-id="${id}" data-v="">Skip</button></div>`;
    document.body.appendChild(el);
    clearTimeout(paskT); paskT = setTimeout(hidePask, 20000);
  }
  function stopTimer(save, opts) {
    const t = data.timer; if (!t) return;
    const quiet = !!(opts && opts.quiet), snap = JSON.parse(JSON.stringify(t));
    const prec = save ? endPause(t) : null;
    if (!save) t.pausedAt = null;
    const secs = Math.round(elapsedMs(t) / 1000);
    let ask = null;
    if (save && !quiet && t.blockId && secs >= 60 && !(t.justTen && secs < (t.tenSec || 600))) { // stopped early on a timetable block: was the topic finished?
      const pl = resolvePlan(t.planDate), bb = pl.blocks.find((x) => x.id === t.blockId);
      if (bb && skind(bb) === 'study' && !pl.skipped.includes(bb.id) && !(pl.completed || []).includes(bb.id)) {
        const prior = live(data.sessions).filter((x) => x.planDate === t.planDate && x.blockId === t.blockId).reduce((n, x) => n + x.seconds, 0);
        const total = prior + secs, dur = blockDur(bb) * 60, floor = ptv().earlyFloor / 100;
        if (total < dur * 0.9 && total >= dur * floor) ask = { date: t.planDate, b: bb, total, dur };
      }
    }
    data.timer = null; data.timerUpdatedAt = Date.now();
    const sid = t.id ? 'tm-' + t.id : uid(); // same id on every device, so stopping on two devices cannot double-count
    const restore = () => {
      closeModal();
      data.sessions = data.sessions.filter((x) => x.id !== sid);
      if (prec) data.pauses = data.pauses.filter((x) => x.id !== prec.id);
      data.timer = snap; data.timerUpdatedAt = Date.now(); persist(true); render();
    };
    if (save && secs >= 1) {
      const name = t.topic || defaultLabel(t.type);
      data.sessions = data.sessions.filter((x) => x.id !== sid);
      data.sessions.push(touch({
        id: sid, date: sessionDate(t.type, t.startWall, secs), start: t.startWall, seconds: secs,
        topic: name, type: t.type, priority: t.priority, comment: (t.comment || '').trim(),
        pausedSec: t.pauseSec || 0, pauses: t.pauseN || 0,
        ...(t.lastRound ? { lastRound: true } : {}), ...(t.emergency ? { emergency: true } : {}), ...(t.active ? { active: true } : {}), ...(t.justTen ? { justTen: true, tenSec: t.tenSec || 600 } : {}), ...(t.skipBrk ? { skipBrk: true } : {}), ...(t.emBefore ? { emBefore: true } : {}), ...(t.earlyBrk ? { earlyBrk: true } : {}),
        ...(t.blockId ? { blockId: t.blockId, planDate: t.planDate } : {})
      }));
      ensureTopic(t.topic, t.type, t.priority, t.subjectId);
      ui.date = sessionDate(t.type, t.startWall, secs);
      if (!quiet) toast(`Saved ${short(secs)} of ${name}`, restore);
      const after = () => {
        const stu = kindOf(t.type) === 'study';
        if (!quiet && secs >= 60 && stu && !(t.justTen && secs < (t.tenSec || 600)) && (data.settings.askFocus !== false || prec)) setTimeout(() => finishCard(sid, prec && prec.id, restore), 0);
        else if (!quiet && stu) setTimeout(() => { if (!data.timer && !$('#modal-root').innerHTML && roundNow().acc >= ROUND_SEC) roundDialog(null); }, 0);
      };
      if (ask) setTimeout(() => completePrompt(ask.date, ask.b, ask.total, ask.dur, after), 0); else after();
    } else if (save) {
      toast('Too short to save (under 1 second)');
    } else if (!quiet) {
      toast('Timer discarded', () => { data.timer = snap; data.timerUpdatedAt = Date.now(); persist(true); render(); });
    }
    persist(true); render();
  }
  function finishCard(sid, pauseId, restore) {
    const s = data.sessions.find((x) => x.id === sid);
    if (!s || s.deleted || $('#modal-root').innerHTML) return;
    const net = s.seconds, paused = s.pausedSec || 0, n = s.pauses || 0, score = Math.round(net / (net + paused) * 100), C = 2 * Math.PI * 34;
    const pr = pauseId ? data.pauses.find((x) => x.id === pauseId) : null;
    const rate = data.settings.askFocus !== false;
    choiceModal('Session complete', `
      <div class="fc">
        <div class="fc-ring"><svg viewBox="0 0 80 80"><circle class="bg" cx="40" cy="40" r="34"/><circle class="fg" id="fc-fg" cx="40" cy="40" r="34" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}"/></svg>
          <div class="fc-score"><b>${score}%</b><span>focus</span></div></div>
        <div class="fc-stats">
          <div><b>${short(net)}</b><span>${esc(s.topic)}</span></div>
          <div><b>${paused ? short(paused) : 'none'}</b><span>paused${n ? ` · ${n} ${n === 1 ? 'time' : 'times'}` : ''}</span></div>
        </div>
      </div>
      ${pr ? `<div class="fc-why"><span class="note">Last pause (${short(pr.seconds)}): what pulled you away?</span><div class="pask-c">${PAUSE_REASONS.map(([k, e, l]) => `<button class="${pr.reason === k ? 'on' : ''}" data-action="pause-reason" data-id="${pr.id}" data-v="${k}"><i>${e}</i>${l}</button>`).join('')}</div></div>` : ''}
      ${rate ? `<p class="note" style="margin:14px 0 8px">How focused were you?</p><div class="rate big">${[1, 2, 3, 4, 5].map((k) => `<button data-action="set-focus" data-id="${sid}" data-v="${k}"><b>${k}</b><span>${FOCUS_WORDS[k - 1]}</span></button>`).join('')}</div>` : ''}`,
      [{ label: 'Stopped by mistake? Resume', fn: restore }, ...(!data.timer && roundNow().acc >= ROUND_SEC ? [{ label: 'Active break', fn: () => takeRoundBreak(true) }, { label: 'Start 10 min break', cls: 'primary', fn: takeRoundBreak }] : []), ...(!data.timer && lastRoundOk() ? [{ label: 'Last round: end chain', fn: () => lastRoundModal(sid) }] : []), ...(!data.timer && emergencyOk() ? [{ label: emLabel(), fn: emergencyModal }] : []), { label: rate ? 'Skip' : 'Done', cls: rate ? '' : 'primary' }]);
    requestAnimationFrame(() => requestAnimationFrame(() => { const fg = $('#fc-fg'); if (fg) fg.style.strokeDashoffset = (C * (1 - score / 100)).toFixed(1); }));
  }
  function ensureTopic(name, type, priority, subjectId) {
    name = (name || '').trim();
    if (!name || kindOf(type) === 'break' || kindOf(type) === 'sleep') return;
    const ex = live(data.topics).find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!ex) data.topics.push(touch({ id: uid(), name, type, priority, ...(subjectId && live(data.subjects).some((x) => x.id === subjectId) ? { subjectId } : {}) }));
  }

  // A soft bell: a few sine partials with a quick attack and a long, quiet decay.
  // v110: every sound has its own switch (Settings > Sounds); 'sound' stays as the master switch
  const SOUNDS = [['timerEnd', 'A countdown timer ends', 'Time is up for a countdown you started'], ['blockTime', 'A timetable block reaches its planned time', 'A stopwatch block hits the end of its slot'], ['roundDone', 'A round is completed', 'Each finished hour of the chain'], ['breakOffer', 'The break offer opens', 'When a round is done and it asks how you want to break'], ['chainWarn', '3 minutes left to keep the chain', 'Warning while you are on a break'], ['breakEnd', 'A break ends', 'Break or emergency break countdown finished, time to come back'], ['tenMin', 'Just 5 minutes reached', 'The no-pressure start hits 5 minutes'], ['pauseLong', 'A pause has lasted too long', 'The long pause reminder']];
  const soundFlag = (k) => (k === 'blockTime' ? data.settings.blockTing !== false : !(data.settings.sounds && data.settings.sounds[k] === false));
  const soundOn = (k) => data.settings.sound !== false && soundFlag(k);
  let audioCtx = null;
  function getAudio() {
    try {
      if (!audioCtx) { const C = window.AudioContext || window.webkitAudioContext; if (C) audioCtx = new C(); }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch { /* audio not available */ }
    return audioCtx;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { getAudio(); }, { passive: true }));
  function ting() {
    const ctx = getAudio();
    try { if (navigator.vibrate) navigator.vibrate([120, 70, 120]); } catch { /* ignore */ }
    if (!ctx) return;
    const bell = (when, vol) => {
      [[1046.5, 1], [2093, 0.32], [3136, 0.1]].forEach(([f, g]) => {
        const o = ctx.createOscillator(), a = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        a.gain.setValueAtTime(0.0001, when);
        a.gain.exponentialRampToValueAtTime(vol * g, when + 0.012);
        a.gain.exponentialRampToValueAtTime(0.0001, when + 1.6);
        o.connect(a); a.connect(ctx.destination);
        o.start(when); o.stop(when + 1.7);
      });
    };
    const t0 = ctx.currentTime + 0.03;
    bell(t0, 0.28); bell(t0 + 0.8, 0.15);
  }

  let lastLive = 0;
  // the browser-tab icon turns red while a timer is paused, and goes back to the normal icon after
  let favState = null, favOrig = null;
  function setFav(paused) {
    if (favState === paused) return; favState = paused;
    try {
      const old = document.querySelector('link[rel="icon"]'); if (!old) return;
      if (favOrig === null) favOrig = old.getAttribute('href');
      let href = favOrig;
      if (paused) {
        const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
        x.fillStyle = '#e11d48'; x.beginPath(); if (x.roundRect) x.roundRect(2, 2, 60, 60, 15); else x.rect(2, 2, 60, 60); x.fill();
        x.fillStyle = '#fff'; x.fillRect(19, 16, 9, 32); x.fillRect(36, 16, 9, 32);
        href = c.toDataURL('image/png');
      }
      const nu = document.createElement('link'); nu.rel = 'icon'; nu.type = paused ? 'image/png' : 'image/png'; nu.href = href;
      old.replaceWith(nu);
    } catch { /* ignore */ }
  }
  // v123: tells the optional "Study Tracker Focus" browser extension whether a study timer is running (it blocks distracting sites only then)
  let focusPub = { on: null, at: 0, topic: '' };
  // v128/133: site blockers (YouTube, Claude). settings.yt / settings.cl = { on, until }: blocking is on when the switch is on and no paid unlock is running. The extension lets YouTube through while a study timer runs (Claude too, if the Points setting says so).
  const BLK = { yt: { name: 'YouTube', price: 'ytPrice', min: 'ytMin' }, cl: { name: 'Claude', price: 'clPrice', min: 'clMin' }, ott: { name: 'OTT', price: 'ottPrice', min: 'ottMin' }, mu: { name: 'Music', price: 'muPrice', min: 'muMin' } };
  // v158: OTT blocker: one switch for every streaming site. settings.ott = { on, until, add: [sites you added], rm: [default sites you removed] }
  const OTT_DEFAULT = ['netflix.com', 'primevideo.com', 'hotstar.com', 'jiohotstar.com', 'jiocinema.com', 'sonyliv.com', 'zee5.com', 'tv.apple.com', 'disneyplus.com', 'hulu.com', 'max.com', 'hbomax.com', 'crunchyroll.com', 'mxplayer.in'];
  const cleanSite = (x) => String(x || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[\/?#].*$/, '');
  const ottSites = () => { const o = (data && data.settings && data.settings.ott) || {}, rm = (o.rm || []).map(cleanSite); return [...new Set(OTT_DEFAULT.filter((d) => !rm.includes(d)).concat((o.add || []).map(cleanSite)).filter(Boolean))]; };
  // v189: Music blocker: one switch for every music site (YouTube Music included). settings.mu = { on, until, add, rm }, same shape as OTT
  const MU_DEFAULT = ['music.youtube.com', 'spotify.com', 'jiosaavn.com', 'gaana.com', 'wynk.in', 'music.apple.com', 'music.amazon.in', 'music.amazon.com', 'soundcloud.com', 'deezer.com', 'tidal.com', 'hungama.com', 'audiomack.com', 'pandora.com'];
  const muSites = () => { const o = (data && data.settings && data.settings.mu) || {}, rm = (o.rm || []).map(cleanSite); return [...new Set(MU_DEFAULT.filter((d) => !rm.includes(d)).concat((o.add || []).map(cleanSite)).filter(Boolean))]; };
  const blkRaw = (k) => { const y = (data && data.settings && data.settings[k]) || {}; return { on: !!y.on, until: +y.until || 0 }; };
  const ytRaw = () => blkRaw('yt');
  const blkInfo = (k) => { const y = blkRaw(k), left = y.until - Date.now(); return { on: y.on, unlocked: y.on && left > 0, left: Math.max(0, left), until: y.until }; };
  const ytPagePrice = () => { const v = ptv(); return v.ytPrice > 0 ? Math.max(1, Math.round(v.ytPrice * v.ytPagePct / 100)) : 0; };
  const blkPub = (k) => { const y = blkRaw(k); if (k === 'ott') return { on: y.on, until: y.until, sites: ottSites() }; if (k === 'mu') return { on: y.on, until: y.until, sites: muSites() }; return k === 'cl' ? { on: y.on, until: y.until, study: !!ptv().claudeStudy } : { on: y.on, until: y.until, pagePrice: ytPagePrice(), mins: ptv().ytMin }; };
  // v137: buying YouTube from the extension's block page. The extension drops a request in localStorage ('studytracker-buy'); the app charges the points and answers in 'studytracker-buyres'.
  function ytBuyPoll() {
    let req = null, res = null;
    try { req = JSON.parse(localStorage.getItem('studytracker-buy') || 'null'); res = JSON.parse(localStorage.getItem('studytracker-buyres') || 'null'); } catch (e) { return; }
    if (!req || !req.id || Date.now() - (req.at || 0) > 30000 || (res && res.id === req.id)) return;
    const put = (o) => { try { localStorage.setItem('studytracker-buyres', JSON.stringify(Object.assign({ id: req.id }, o))); } catch (e) { /* private mode */ } };
    put({ ok: null }); // claim it first so a second open tab does not charge twice
    const v = ptv(), price = ytPagePrice(), y = blkInfo('yt'), pts = computePoints();
    if (req.site !== 'yt') { put({ ok: false, msg: 'Not available for this site' }); return; }
    if (!y.on) { put({ ok: false, msg: 'The YouTube blocker is switched off in the app' }); return; }
    if (pts.debt > 0) { put({ ok: false, msg: 'Repay your loan first' }); return; }
    if (pts.A < price) { put({ ok: false, msg: `Not enough points: you have ${pts.A}, it costs ${price}` }); return; }
    if (price > 0) { data.redemptions.push(touch({ id: uid(), rewardId: 'yt', name: `YouTube unlock (${v.ytMin} min, block page)`, cost: price, date: todayStr(), ytUnlock: true })); ptLog(`YouTube unlocked for ${v.ytMin} min from the block page (${price} points)`); }
    data.settings.yt = Object.assign({ on: true, until: 0 }, data.settings.yt, { until: Math.max(Date.now(), y.until) + v.ytMin * 60000 }); touch(data.settings);
    persist(true); render(); toast(`YouTube unlocked for ${v.ytMin} min (${price} points)`);
    put({ ok: true, msg: `Unlocked for ${v.ytMin} min · ${price} points paid` });
  }
  const blkKey = () => ['yt', 'cl', 'ott', 'mu'].map((k) => { const y = blkRaw(k); return y.on + ':' + (y.until > Date.now() ? y.until : 0); }).join('|') + ':' + (ptv().claudeStudy ? 1 : 0) + ':' + ottSites().join(',') + ':' + muSites().join(',');
  const mmss = (ms) => { const t = Math.ceil(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const studyNow = () => !!(data.timer && isStudyTimer(data.timer));
  // v194: turn a blocker back on while it is unlocked and the unused time comes back as points (100% of what is left, but the first 2 minutes of a purchase are always charged).
  const BLK_MIN_CHARGE = 120000;
  function blkPaidSegs(k) { // the paid unlocks of one blocker (switch, block page, Shop), oldest first
    const out = [];
    redLive().forEach((x) => {
      if (x.refunded || !(x.cost > 0) || x.pending || x.sold) return;
      let mins = 0;
      if (x.ytUnlock && x.rewardId === k) mins = +x.mins || +((String(x.name || '').match(/\((\d+) min/) || [])[1]) || 0;
      else if (x.special && YT_KINDS[x.special] && YT_KINDS[x.special][2] === k) mins = YT_KINDS[x.special][0];
      else if (k === 'ott' && !x.special && !x.ytUnlock) { const rw = (data.rewards || []).find((r) => r.id === x.rewardId); if (rw && rw.ottH > 0) mins = rw.ottH * 60; }
      if (mins > 0) out.push({ x, ms: mins * 60000, t: x.updatedAt || midOf(x.date) });
    });
    return out.sort((a, b) => a.t - b.t);
  }
  function blkRefundCalc(k) {
    const now = Date.now(), rem = Math.max(0, (+(data.settings[k] || {}).until || 0) - now); if (!(rem > 0)) return null;
    let prevEnd = 0; const c = [];
    blkPaidSegs(k).forEach((q) => { const start = Math.max(q.t, prevEnd), end = start + q.ms; prevEnd = end; if (end > now) c.push({ x: q.x, ms: q.ms, rate: q.x.cost / q.ms }); });
    if (!c.length) return null;
    let left = rem, took = 0, pts = 0; const bought = c.reduce((n, q) => n + q.ms, 0);
    for (let i = c.length - 1; i >= 0 && left > 0; i--) { const t = Math.min(c[i].ms, left); left -= t; took += t; pts += c[i].rate * t; }
    const used = Math.max(0, bought - took);
    if (used < BLK_MIN_CHARGE) pts -= c[c.length - 1].rate * (BLK_MIN_CHARGE - used);
    return { pts: Math.floor(Math.max(0, pts)), ms: took, items: c.map((q) => q.x) };
  }
  function blkSub(k) {
    const y = blkInfo(k), v = ptv(), study = studyNow(), B = BLK[k];
    return !y.on ? `Off. Turn on to block ${B.name}` : y.unlocked ? `Unlocked · <b>${mmss(y.left)}</b> left${(() => { const rf = blkRefundCalc(k); return rf && rf.pts > 0 ? ` · switch on = +${rf.pts} back` : ''; })()}` : study && (k === 'yt' || (k === 'cl' && v.claudeStudy)) ? 'Open while you study' : `Blocked · unlock ${v[B.price]} pts · ${v[B.min]} min`;
  }
  function blkPillHtml(k) {
    const y = blkInfo(k), B = BLK[k], study = studyNow();
    return `<div class="yt-pill ${k}-pill ${y.unlocked ? 'open' : ''}" id="${k}-pill" data-k="${y.on}:${y.unlocked}:${study}"><span class="${k === 'yt' ? 'yt-play' : k === 'ott' || k === 'mu' ? 'cl-logo ott-logo' : 'cl-logo'}">${k === 'yt' ? '' : k === 'ott' ? '🎬' : k === 'mu' ? '🎧' : '✻'}</span><span class="yt-txt"><b>${B.name} blocker</b><small id="${k}-sub">${blkSub(k)}</small></span><button class="yt-sw ${y.on && !y.unlocked ? 'on' : ''}" data-action="blk-toggle" data-k="${k}" role="switch" aria-checked="${y.on && !y.unlocked}" aria-label="${B.name} blocker"></button></div>`;
  }
  const ytPillHtml = () => `<div class="blk-pills" id="blk-pills">${blkPillHtml('yt')}</div>`; // only YouTube sits on the timer card
  const EXT_LATEST = '1.12'; // the version of the extension zip that ships next to the app
  const extInstalled = () => { try { const e = JSON.parse(localStorage.getItem('studytracker-ext') || 'null'); return e && e.v && Date.now() - (e.at || 0) < 30000 ? String(e.v) : ''; } catch (x) { return ''; } };
  const verNum = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
  const verOlder = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  const extStatus = () => { const iv = extInstalled(); return iv ? (verOlder(iv, EXT_LATEST) ? `Installed: v${iv} · <b>update available</b> (v${EXT_LATEST})` : `Installed: v${iv} · up to date`) : `Latest: v${EXT_LATEST}. If you have not installed it yet, download it, unzip it and load the folder in your browser's extensions page (Developer mode → Load unpacked).`; };
  const siteListHtml = (k) => {
    const o = (data.settings && data.settings[k]) || {}, sites = k === 'mu' ? muSites() : ottSites(), nm = k === 'mu' ? 'Music' : 'OTT';
    return `<details class="ott-det" id="${k}-det" ${ui[k + 'Open'] ? 'open' : ''}><summary>${nm} sites <small>${sites.length} blocked · tap to edit</small></summary>
      <div class="ott-chips">${sites.map((d) => `<span class="ott-chip">${esc(d)}<button data-action="${k}-rm" data-d="${esc(d)}" aria-label="Remove ${esc(d)}" title="Remove">×</button></span>`).join('') || '<span class="note">No sites.</span>'}</div>
      <div class="ott-add"><input type="text" id="${k}-new" placeholder="Add a site, e.g. example.com" autocomplete="off"><button class="btn sm primary" data-action="${k}-add">Add</button></div>
      ${(o.rm || []).length ? `<button class="linkbtn" data-action="${k}-reset">Bring back the removed defaults (${o.rm.length})</button>` : ''}</details>`;
  };
  const ottSitesHtml = () => siteListHtml('ott');
  const blkCardHtml = () => `<div class="card"><h2>Website blocker <small>needs the Study Tracker Focus extension</small><a class="btn sm primary ext-dl" href="StudyTracker-Focus-extension.zip" download="StudyTracker-Focus-extension.zip" title="Download the latest extension (v${EXT_LATEST})">⬇ Extension v${EXT_LATEST}</a></h2>
      <div class="blk-rows">${blkPillHtml('yt')}${blkPillHtml('cl')}${blkPillHtml('ott')}${blkPillHtml('mu')}</div>
      <div id="ott-sites">${ottSitesHtml()}</div><div id="mu-sites">${siteListHtml('mu')}</div>
      <div class="note" style="margin-top:10px" id="ext-status">${extStatus()}</div>
      <div class="note" style="margin-top:6px">Switch on to block a site at any time. Tap the switch while it is blocked to pay for a timed unlock, or buy an unlock in the Shop. Switch it back on while it is unlocked and the unused time comes back as points (the first 2 minutes of an unlock are always charged). YouTube stays open while a study timer runs; Claude, the OTT sites and the music sites do not. Change Claude's in Points settings.</div></div>`;
  function ytTick() {
    ['yt', 'cl', 'ott', 'mu'].forEach((k) => {
      const el = $('#' + k + '-pill'); if (!el) return;
      const y = blkInfo(k);
      if (el.dataset.k !== `${y.on}:${y.unlocked}:${studyNow()}`) { el.outerHTML = blkPillHtml(k); return; }
      if (y.unlocked) { const sb = $('#' + k + '-sub'); if (sb) sb.innerHTML = blkSub(k); }
    });
  }
  // using a Rest day (bought or from loot) opens YouTube for 24 hours
  let ytRestAt = 0;
  // v143: the extension can charge the block-page unlock itself through the Gist, so it needs a recent points balance
  let ytBalAt = 0;
  function ytBalSync() {
    const now = Date.now(); if (now - ytBalAt < 60000 || !(data.settings.yt && data.settings.yt.on)) return; ytBalAt = now;
    const p = computePoints(), o = data.settings.ytBal || {};
    if (o.a === p.A && (o.d || 0) === (p.debt || 0) && now - (o.at || 0) < 600000) return;
    data.settings.ytBal = { a: p.A, d: p.debt || 0, at: now }; persist(true);
  }
  function ytRestSync() {
    const now = Date.now(); if (now - ytRestAt < 5000) return; ytRestAt = now;
    const y = data.settings.yt || {}, seen = y.restSeen || '';
    const hit = (data.redemptions || []).filter((x) => !x.deleted && !x.pending && x.special === 'rest' && x.id !== seen && now - (x.updatedAt || 0) < 86400000).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    if (!hit) return;
    data.settings.yt = Object.assign({ on: false, until: 0 }, y, { restSeen: hit.id, until: Math.max(+y.until || 0, hit.updatedAt + 86400000) });
    touch(data.settings); persist(true); render();
  }
  function blkToggle(k) {
    const y = blkInfo(k), v = ptv(), B = BLK[k], price = v[B.price], mins = v[B.min]; data.settings[k] = data.settings[k] || { on: false, until: 0 };
    const done = (msg) => { touch(data.settings); persist(true); render(); if (msg) toast(msg); };
    if (!y.on) { data.settings[k].on = true; data.settings[k].until = 0; done(`${B.name} is blocked`); return; }
    if (y.unlocked) {
      const rf = blkRefundCalc(k), prevUntil = data.settings[k].until; let rec = null;
      if (rf) { rf.items.forEach((x) => { x.refunded = true; touch(x); }); }
      if (rf && rf.pts > 0) { rec = touch({ id: uid(), rewardId: k, name: `${B.name} refund (${Math.round(rf.ms / 60000)} min unused)`, cost: -rf.pts, date: todayStr(), ytRefund: true }); data.redemptions.push(rec); ptLog(`${B.name} blocked again: ${rf.pts} points back for ${Math.round(rf.ms / 60000)} unused minutes`); }
      data.settings[k].until = 0; touch(data.settings); persist(true); render();
      toast(rec ? `${B.name} blocked again · +${rf.pts} points back for ${Math.round(rf.ms / 60000)} unused min` : `${B.name} blocked again`, () => { if (rec) { rec.deleted = true; touch(rec); } if (rf) rf.items.forEach((x) => { x.refunded = false; touch(x); }); data.settings[k].until = prevUntil; touch(data.settings); persist(true); render(); });
      return;
    }
    const A = computePoints().A;
    const pay = () => {
      if (computePoints().A < price) { toast(`You need ${price} points (you have ${computePoints().A})`); return; }
      if (price > 0) { data.redemptions.push(touch({ id: uid(), rewardId: k, name: `${B.name} unlock (${mins} min)`, cost: price, mins, date: todayStr(), ytUnlock: true })); ptLog(`${B.name} unlocked for ${mins} min (${price} points)`); }
      data.settings[k].until = Date.now() + mins * 60000; done(`${B.name} unlocked for ${mins} min`);
    };
    choiceModal(`Unlock ${B.name}?`, `<p style="line-height:1.55">${B.name} stays open for <b>${mins} minutes</b>, then blocks itself again. It costs <b>${price} points</b> (you have ${A}).${A < price ? ' You do not have enough yet.' : ''}</p>`,
      [{ label: 'Keep it blocked' }].concat(A >= price ? [{ label: `Pay ${price} pts`, cls: 'primary', fn: pay }] : []));
  }
  function focusPublish() {
    const t = data && data.timer, on = !!(t && isStudyTimer(t) && !t.pausedAt && !t.roundBreak && !t.emergency), now = Date.now(), topic = on ? (t.topic || '') : '';
    const ytOk = !!(t && isStudyTimer(t) && (t.startedAt || t.pausedAt) && !t.roundBreak && !t.emergency); // v187: YouTube stays open while a study timer is paused too
    const yk = blkKey();
    if (on === focusPub.on && ytOk === focusPub.ytOk && topic === focusPub.topic && yk === focusPub.yk && now - focusPub.at < 4000) return;
    focusPub = { on, ytOk, at: now, topic, yk };
    let chain = null; // v124: the extension's block page shows where your chain is
    if (on) { try { const r = roundNow(), n = nextLootInfo(r); chain = { round: r.k, lootRound: n.k, lootMin: n.mins }; } catch (e) { /* no chain info */ } }
    try { localStorage.setItem('studytracker-focus', JSON.stringify({ on, ytOk, at: now, topic, chain, yt: blkPub('yt'), cl: blkPub('cl'), ott: blkPub('ott'), mu: blkPub('mu') })); } catch (e) { /* private mode */ }
  }
  function tick() {
    ytRestSync(); ytBalSync(); ytBuyPoll(); focusPublish(); ytTick(); napWatch();
    const t = data && data.timer;
    const mini = $('#mini');
    const nowMs = Date.now();
    if (focusLocked() !== lockApplied) { render(); return; }
    if ((ui.page === 'timetable' || ui.page === 'today') && nowMs - lastLive > 30000) {
      lastLive = nowMs;
      const busy = drag || $('#modal-root').innerHTML || typingNow();
      if (!busy) { render(); return; }
    }
    if (!t) { mini.hidden = true; setFav(false); return; }
    const paused = !t.startedAt && !!t.pausedAt, ps = paused ? Math.max(0, (nowMs - t.pausedAt) / 1000) : 0;
    if (paused) {
      const allowed = pauseAllowance(t, ps), used = (t.pauseSec || 0) + ps, frac = allowed ? used / allowed : 0;
      const pc = $('#pclock'); if (pc) pc.textContent = pmm(ps);
      const fg = $('#pfg'); if (fg) fg.style.strokeDashoffset = (339.3 * (1 - Math.min(1, allowed ? frac : Math.min(1, ps / 900)))).toFixed(1);
      const panel = $('#ppanel'); if (panel) panel.className = 'pause-panel ' + (!allowed ? 'ok' : frac >= 1 ? 'over' : frac >= 0.75 ? 'warn' : 'ok');
      const pfee = t.pauseFree ? 0 : ptv().pauseFee, pfn = Math.floor(ps / 60) * pfee;
      const pn = $('#pnote'); if (pn && t.pauseFree && ptv().pauseFee > 0) pn.textContent = 'free in Round 1'; else if (pn && pfee > 0) { pn.textContent = ps < 60 ? `free for the first minute` : `−${pfn} pts so far`; pn.classList.toggle('fee', ps >= 60); } else if (pn) pn.textContent = !allowed ? (ps < 60 ? 'under a minute is not logged' : 'being logged') : frac >= 1 ? 'over your pause budget' : `${short(Math.max(0, Math.round(used)))} of ${short(Math.round(allowed))} budget`;
      const lp = longPauseMin();
      if (lp && !t.pauseAlerted && ps >= lp * 60) {
        t.pauseAlerted = true; t.overAlerted = true; persist(true);
        if (soundOn('pauseLong')) ting();
        toast(`Still on a break? You have been paused for ${short(Math.round(ps))}`);
        try { if ('Notification' in window) { Notification.requestPermission().then((p) => { if (p === 'granted') new Notification('Still paused', { body: `${t.topic || defaultLabel(t.type)} has been paused for ${short(Math.round(ps))}` }); }); } } catch { /* ignore */ }
      } else if (allowed && !t.overAlerted && used >= allowed) {
        t.overAlerted = true; persist(true); toast('Over your pause budget. Resume when you are ready');
      }
    }
    const el = elapsedMs(t) / 1000;
    const shown = t.mode === 'countdown' ? Math.max(0, t.targetSec - el) : el;
    if (t.justTen && isStudyTimer(t)) {
      const tp = $('#tenpill'); if (tp) tp.textContent = tenText(t);
      if (el >= (t.tenSec || 600) && !t.tenDone && t.startedAt) { t.tenDone = true; persist(true); if (soundOn('tenMin')) ting(); toast(`${(t.tenSec || 600) / 60} minutes in. Keep going, or stop whenever you like${ptv().tenMin ? ` (+${ptv().tenMin} points)` : ''}`); if (tp) tp.classList.add('done'); }
    }
    const over = t.mode === 'countdown' && el >= t.targetSec;
    const pOver = t.mode === 'stopwatch' && t.planSec > 0 && el >= t.planSec;

    if ((over || pOver) && !t.alerted && t.startedAt) {
      t.alerted = true; persist(true);
      if (soundOn(over ? 'timerEnd' : 'blockTime')) ting();
      const label = t.topic || defaultLabel(t.type);
      toast(over ? `Time is up: ${label}` : `Planned time reached: ${label}. Carry on or stop when you are done`);
      try { if ('Notification' in window) { Notification.requestPermission().then((p) => { if (p === 'granted') new Notification('Time is up', { body: label }); }); } } catch { /* ignore */ }
      render();
      return;
    }

    mini.hidden = false; mini.classList.toggle('paused', !t.startedAt); mini.classList.toggle('on-today', ui.page === 'today');
    const miniFee = paused && !t.pauseFree && ptv().pauseFee > 0 && ps >= 60 ? ` · −${Math.floor(ps / 60) * ptv().pauseFee}` : '';
    mini.innerHTML = `<div class="m-top"><span class="pulse ${t.startedAt ? '' : 'paused'}"></span>${t.startedAt ? 'Running' : 'Paused' + (paused ? ' · ' + pmm(ps) + miniFee : '')}</div>
      <div class="m-clock">${hms(shown)}</div><div class="m-topic">${esc(t.topic || defaultLabel(t.type))}</div>`;

    const clock = $('#clock');
    if (clock) {
      clock.textContent = hms(over ? el - t.targetSec : shown);
      clock.classList.toggle('over', over);
      const rem = $('#remain');
      if (rem) rem.textContent = t.mode === 'countdown' ? (over ? 'Target reached – overtime' : `of ${short(t.targetSec)} target`) : t.planSec > 0 ? (pOver ? `Stopwatch · ${short(Math.round(el - t.planSec))} past the plan` : `Stopwatch · of ${short(t.planSec)} planned`) : 'Stopwatch';
      const bar = $('#tbar');
      if (bar) bar.style.width = (t.mode === 'countdown' ? Math.min(100, el / t.targetSec * 100) : t.planSec > 0 ? Math.min(100, el / t.planSec * 100) : 0) + '%';
    }
    { const rb = $('#rnd'); if (rb) rb.textContent = rndText(); const cl = $('#ch-live'); if (cl) cl.innerHTML = chainLiveHtml(); chainLogRefresh(); }
    roundWatch(t, el);
    setFav(!t.startedAt);
    document.title = paused ? `🔴 ${pmm(ps)} PAUSED · ${t.topic || defaultLabel(t.type)}` : `${hms(shown)} · ${t.topic || defaultLabel(t.type)}`;
  }

  // ---------- derived data ----------
  const sessionsOn = (d) => live(data.sessions).filter((s) => s.date === d).sort((a, b) => a.start - b.start);
  function totals(list) {
    const t = { study: 0, break: 0, sleep: 0, neutral: 0 };
    list.forEach((s) => { t[skind(s)] += s.seconds; });
    return t;
  }
  function streak() {
    const days = new Set(live(data.sessions).filter((s) => skind(s) === 'study').map((s) => sdate(s)));
    let d = progToday(), n = 0;
    if (!days.has(d)) d = addDays(d, -1);
    for (let i = 0; i < 4000; i++) {
      if (days.has(d)) n++;
      else if (!streakSafe(d)) break; // a rest day or a shielded day neither adds to nor breaks the streak
      d = addDays(d, -1);
    }
    return n;
  }
  function topicTotal(name) {
    return live(data.sessions).filter((s) => s.topic.toLowerCase() === name.toLowerCase()).reduce((a, s) => a + s.seconds, 0);
  }

  // =====================================================================
  //  GAPS: time between logged entries counts as break automatically
  // =====================================================================
  const gapCapMin = () => data.settings.gapCapMin || 120;
  function dayStats(d) {
    const list = sessionsOn(d), tot = totals(list), isToday = d === todayStr(), now = Date.now();
    const iv = list.map((s) => ({ s: s.start, e: s.start + (s.seconds + (s.pausedSec || 0)) * 1000, kind: skind(s) })); // paused time is not studying, but it is not a break either
    if (isToday && data.timer) { const tm = data.timer; iv.push({ s: tm.startWall, e: tm.startWall + elapsedMs(tm) + ((tm.pauseSec || 0) * 1000) + (!tm.startedAt && tm.pausedAt ? Date.now() - tm.pausedAt : 0), kind: skind(tm) }); }
    const sleeps = iv.filter((x) => x.kind === 'sleep').sort((x, y) => (y.e - y.s) - (x.e - x.s));
    const wake = sleeps.length ? sleeps[0].e : null;
    const occ = iv.filter((x) => x.kind !== 'sleep' || (wake !== null && x.s >= wake - 60000 && x !== sleeps[0])).sort((x, y) => x.s - y.s);
    const gaps = [];
    let cursor = wake !== null ? wake : (occ.length ? occ[0].s : null);
    if (cursor !== null) {
      const push = (s, e) => { if (e - s >= 60000) gaps.push({ s, e, sec: Math.round((e - s) / 1000), kind: (e - s) / 1000 <= gapCapMin() * 60 ? 'break' : 'untracked' }); };
      occ.forEach((o) => { if (o.s > cursor) push(cursor, o.s); cursor = Math.max(cursor, o.e); });
      if (isToday && now > cursor) push(cursor, now);
    }
    const gapBreak = gaps.filter((g) => g.kind === 'break').reduce((n, g) => n + g.sec, 0);
    const untracked = gaps.filter((g) => g.kind === 'untracked').reduce((n, g) => n + g.sec, 0);
    return { tot, gaps, gapBreak, untracked };
  }
  function sleepLine(d, ds) {
    const s = ds.tot.sleep;
    return `<div class="sleepline"><span class="tdot" style="background:${cat('sleep').color}"></span>
        <span>${s ? `Slept <b>${short(s)}</b> ${d === todayStr() ? 'last night' : 'that night'}` : 'No sleep logged'}</span>
        <button class="linkbtn" data-action="sleep-log">Log sleep</button></div>
      ${ds.untracked ? `<div class="note" style="margin-top:8px">Untracked: <b>${short(ds.untracked)}</b>. Gaps over ${fmtDur(gapCapMin())} are not counted as break.</div>` : ''}`;
  }

  // =====================================================================
  //  STARTING A TIMER WHILE ONE IS RUNNING
  // =====================================================================
  function choiceModal(title, bodyHtml, buttons) {
    $('#modal-root').innerHTML = `
      <div class="overlay" data-action="modal-bg">
        <div class="modal" role="dialog" aria-label="${esc(title)}">
          <h3>${esc(title)}</h3>
          <div>${bodyHtml}</div>
          <div class="foot wrap">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-ch="${i}">${esc(b.label)}</button>`).join('')}</div>
        </div>
      </div>`;
    $$('[data-ch]').forEach((el) => { el.onclick = () => { closeModal(); const f = buttons[+el.dataset.ch].fn; if (f) f(); }; });
  }
  function requestStart(spec) {
    const t = data.timer;
    if (!t) { startTimer(spec); return; }
    const secs = Math.round(elapsedMs(t) / 1000), sleep = kindOf(t.type) === 'sleep';
    choiceModal('A timer is already running', `
      <p style="line-height:1.55;margin-bottom:6px"><b>${esc(t.topic || defaultLabel(t.type))}</b> <span class="note">(${esc(cat(t.type).name)})</span> has been running for <b>${short(secs)}</b>.</p>
      <p class="note" style="margin-bottom:16px">${sleep ? 'Save it as sleep and start the new timer?' : 'Stop and save it before starting the new timer?'}</p>`, [
      { label: 'Cancel' },
      { label: 'Discard it', cls: 'danger', fn: () => { stopTimer(false); startTimer(spec); } },
      { label: 'Stop & save, then start', cls: 'primary', fn: () => { stopTimer(true); startTimer(spec); } }
    ]);
  }

  // =====================================================================
  //  SLEEP (manual log) and CATEGORIES
  // =====================================================================
  function slInstant(n) {
    const d = $('#sl-d' + n).value, t = $('#sl-t' + n).value;
    if (!d || !t) return NaN;
    const [h, m] = t.split(':').map(Number), x = parseYmd(d); x.setHours(h, m, 0, 0);
    return x.getTime();
  }
  function updateSleepSum() {
    const el = $('#sl-sum'); if (!el) return;
    const a = slInstant(1), b = slInstant(2);
    el.textContent = b > a ? `Sleep: ${short((b - a) / 1000)}` : '';
  }
  function sleepModal() {
    const today = todayStr(), y = addDays(today, -1);
    openModal('Log sleep', `
      <div class="row">
        <div class="field grow"><label>Went to sleep</label><input type="date" id="sl-d1" data-bind="sl-calc" value="${y}"></div>
        <div class="field grow"><label>Time</label><input type="time" id="sl-t1" data-bind="sl-calc" value="23:00"></div>
      </div>
      <div class="row">
        <div class="field grow"><label>Woke up</label><input type="date" id="sl-d2" data-bind="sl-calc" value="${today}"></div>
        <div class="field grow"><label>Time</label><input type="time" id="sl-t2" data-bind="sl-calc" value="06:30"></div>
      </div>
      <div class="note" id="sl-sum" style="margin-bottom:10px"></div>
      <p class="note">Sleep is counted on the day you wake up and is kept out of your study and break totals.</p>`, () => {
      const a = slInstant(1), b = slInstant(2);
      if (!(b > a)) { toast('Wake-up must be after bedtime'); return false; }
      if (b - a < 600000) { toast('Sleep must be at least 10 minutes'); return false; }
      if (b - a > 20 * 3600000) { toast('That is over 20 hours – check the dates'); return false; }
      data.sessions.push(touch({ id: uid(), date: ymd(new Date(b)), start: a, seconds: Math.round((b - a) / 1000), topic: 'Sleep', type: 'sleep', priority: 'low', comment: '' }));
      ui.date = ymd(new Date(b)); ui.page = 'today';
      persist(true); render(); toast(`Logged ${short((b - a) / 1000)} of sleep`);
    }, 'Save sleep');
    updateSleepSum();
  }

  function categoriesCard() {
    return `<div class="card">
      <h2>Categories <button class="btn sm primary" data-action="cat-add">+ New category</button></h2>
      ${cats().map((x) => `
        <div class="list-row">
          <div class="grow"><div class="nm"><span class="tdot" style="background:${x.color}"></span>${esc(x.name)}</div>
            <div class="meta">Counts as ${KINDS[x.kind].toLowerCase()}${LOCKED.includes(x.id) ? ' · built in' : ''}</div></div>
          <button class="btn sm" data-action="cat-edit" data-id="${x.id}">Edit</button>
          ${LOCKED.includes(x.id) ? '' : `<button class="btn sm danger" data-action="cat-del" data-id="${x.id}">Delete</button>`}
        </div>`).join('')}
      <p class="note" style="margin-top:10px"><b>Study</b> counts towards goals and streaks, <b>Break</b> is rest, <b>Sleep</b> is tracked separately, and <b>Neutral</b> is anything else (workout, meals, class…).</p>
    </div>`;
  }
  function catModal(existing) {
    const x = existing || { name: '', color: '#14b8a6', kind: 'neutral' };
    const locked = !!existing && LOCKED.includes(existing.id);
    openModal(existing ? 'Edit category' : 'New category', `
      <div class="field"><label>Name</label><input type="text" id="c-name" value="${esc(x.name)}" placeholder="e.g. Workout, Meals, Class"></div>
      <div class="row">
        <div class="field grow"><label>Colour</label><input type="color" id="c-color" value="${esc(x.color)}"></div>
        <div class="field grow"><label>Counts as</label><select id="c-kind" ${locked ? 'disabled' : ''}>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${x.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      </div>
      <p class="note">Study counts towards your daily goal and streak. Break is rest. Sleep is tracked separately. Neutral is everything else.</p>
      ${locked || x.kind === 'study' || x.kind === 'sleep' || x.kind === 'break' ? '' : `<div class="field" id="c-earnbox"><label class="chk"><input type="checkbox" id="c-earn" ${x.earn ? 'checked' : ''}> Small reward for logging this (routine)</label>
        <div class="row" style="margin-top:8px"><div class="field grow"><label>Points each</label><input type="number" id="c-epts" min="1" max="20" value="${x.earn ? x.earn.pts : 2}"></div>
        <div class="field grow"><label>Max per day</label><input type="number" id="c-emax" min="1" max="10" value="${x.earn ? x.earn.max : 1}"></div>
        <div class="field grow"><label>Min minutes</label><input type="number" id="c-emin" min="0" max="120" value="${x.earn ? x.earn.min : 5}"></div></div></div>
        <div class="field" id="c-brkbox"><label class="chk"><input type="checkbox" id="c-brk" ${bkOn(x) ? 'checked' : ''}> Offer as a break option after a focus round</label>
        <div class="row" style="margin-top:8px"><div class="field grow"><label>Break length (minutes)</label><input type="number" id="c-brkmin" min="5" max="30" value="${x.id ? bkLen(x) : 10}"></div>
        <div class="field grow"><label>Icon (emoji)</label><input type="text" id="c-brkicon" maxlength="4" value="${esc(x.brkIcon || '')}" placeholder="${x.name ? bkIcon(x) : '🌿'}"></div></div>
        <p class="note">Up to 30 minutes if it earns a reward (like meals); otherwise up to 10, so your chain stays safe.</p></div>`}`, () => {
      const name = $('#c-name').value.trim();
      if (!name) { toast('Give the category a name'); return false; }
      if (cats().some((y) => y.name.toLowerCase() === name.toLowerCase() && (!existing || y.id !== existing.id))) { toast('A category with that name already exists'); return false; }
      const rec = existing || { id: uid() };
      Object.assign(rec, { name, color: $('#c-color').value || x.color, kind: locked ? existing.kind : $('#c-kind').value });
      const eb = $('#c-earn');
      rec.earn = eb && eb.checked && rec.kind === 'neutral' ? { pts: Math.max(1, +$('#c-epts').value || 2), max: Math.max(1, +$('#c-emax').value || 1), min: Math.max(0, +$('#c-emin').value || 0) } : null;
      const bb = $('#c-brk');
      if (bb && rec.kind === 'neutral') {
        rec.brk = !!bb.checked; const bm = Math.round(+$('#c-brkmin').value || 0); if (bm) rec.brkMin = Math.min(30, Math.max(5, bm)); else delete rec.brkMin;
        const bi = ($('#c-brkicon').value || '').trim(); if (bi) rec.brkIcon = bi; else delete rec.brkIcon;
      } else { delete rec.brk; delete rec.brkMin; delete rec.brkIcon; }
      touch(rec);
      if (!existing) data.categories.push(rec);
      persist(true); render();
    });
  }

  // =====================================================================
  //  v4: undo, focus rating, rest days, check-in, quick add, install help
  // =====================================================================
  const boughtRest = (d) => ((data && data.redemptions) || []).some((r) => !r.deleted && r.special === 'rest' && ptRecKey(r) === d);
  const isRest = (d) => !!(data.rest && data.rest[d] && data.rest[d].on) || boughtRest(d);
  const boughtPass = (d) => ((data && data.redemptions) || []).some((r) => !r.deleted && r.special === 'pass' && ptRecKey(r) === d);
  const goalWaived = (d) => isRest(d) || boughtPass(d);
  const redLive = () => ((data && data.redemptions) || []).filter((r) => !r.deleted);
  const shieldDay = (r) => (r.for && r.for !== r.date ? r.for : ptRecKey(r)); // v192: a shield bought for "today" protects the night it was bought in, not the calendar date
  const shielded = (d) => redLive().some((r) => r.special === 'shield' && shieldDay(r) === d);
  const streakSafe = (d) => isRest(d) || shielded(d);
  const discToken = (d) => redLive().find((r) => r.special === 'disc' && !r.used && r.date === d);
  const waiverToken = () => redLive().find((r) => r.special === 'waiver' && !r.used);
  const SPECIAL_NAMES = { rest: 'rest day', pass: 'goal pass', shield: 'streak shield', disc: 'goal discount', waiver: 'loan fee waiver', yt5: 'YouTube unlock (5 min)', yt15: 'YouTube unlock (15 min)', yt30: 'YouTube unlock (30 min)', cl15: 'Claude unlock (15 min)', mu15: 'Music unlock (15 min)' };
  const weekStart = (d) => addDays(d, -((parseYmd(d).getDay() + 6) % 7));
  const MOODS = [['😞', 'Rough'], ['🙁', 'Low'], ['😐', 'Okay'], ['🙂', 'Good'], ['😄', 'Great']];
  const FOCUS_WORDS = ['Scattered', 'Distracted', 'Okay', 'Focused', 'Deep focus'];

  function softDelete(rec, msg, after) {
    rec.deleted = true; touch(rec);
    if (after) after();
    persist(true); render();
    toast(msg, () => { rec.deleted = false; touch(rec); persist(true); render(); });
  }

  function focusPrompt(id) {
    const s = data.sessions.find((x) => x.id === id);
    if (!s || s.deleted || $('#modal-root').innerHTML) return;
    choiceModal('How focused were you?', `
      <p class="note" style="margin-bottom:12px"><b>${esc(s.topic)}</b> · ${short(s.seconds)}</p>
      <div class="rate big">${[1, 2, 3, 4, 5].map((n) => `<button data-action="set-focus" data-id="${id}" data-v="${n}"><b>${n}</b><span>${FOCUS_WORDS[n - 1]}</span></button>`).join('')}</div>`,
      [{ label: 'Skip' }]);
  }

  function restLine(d) {
    if (!isRest(d)) return '';
    return `<div class="restline"><span class="pill rest">Rest day</span><span class="note">${boughtRest(d) ? 'Bought with points. ' : ''}Your streak is safe.</span></div>`;
  }

  function checkinCard(d) {
    const ci = data.checkins[d] || {}, isToday = d === todayStr();
    const nudge = isToday && new Date().getHours() >= 19 && !ci.mood && !ci.focus;
    const row = (k, items) => items.map(([lab, sub], i) => `<button class="${ci[k] === i + 1 ? 'on' : ''}" data-action="ci-set" data-k="${k}" data-v="${i + 1}" title="${esc(sub)}">${lab}</button>`).join('');
    return `<div class="card ${nudge ? 'nudge' : ''}">
      <h2>Evening check-in <small>${nudge ? 'How did today go?' : isToday ? 'rate your day' : fmtShort(d)}</small></h2>
      <div class="field"><label>Mood</label><div class="rate">${row('mood', MOODS)}</div></div>
      <div class="field" style="margin-bottom:0"><label>Focus today</label><div class="rate">${row('focus', FOCUS_WORDS.map((w, i) => [String(i + 1), w]))}</div></div>
      ${ci.mood || ci.focus ? `<p class="note" style="margin-top:10px">${ci.mood ? MOODS[ci.mood - 1][1] : ''}${ci.mood && ci.focus ? ' · ' : ''}${ci.focus ? FOCUS_WORDS[ci.focus - 1] : ''}. Tap again to clear.</p>` : ''}
    </div>`;
  }

  // ---- quick add: "Chemistry 11:00-12:30", "Physics 2h", "break: tea 15m", "Maths 1h30m at 3pm"
  function parseQuickEntry(input, date) {
    let s = ' ' + String(input || '').trim() + ' ';
    let priority = null, type = null;
    const pm = s.match(/\s!(high|medium|low|h|m|l)\b/i);
    if (pm) { const k = pm[1][0].toLowerCase(); priority = k === 'h' ? 'high' : k === 'l' ? 'low' : 'medium'; s = s.replace(pm[0], ' '); }
    const names = cats().map((x) => x.name).sort((x, y) => y.length - x.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const tm = names.length ? s.trim().match(new RegExp('^(' + names.join('|') + ')\\s*[:\\-]\\s*', 'i')) : null;
    if (tm) { type = cats().find((x) => x.name.toLowerCase() === tm[1].toLowerCase()).id; s = ' ' + s.trim().slice(tm[0].length) + ' '; }
    const to24 = (hh, mm, mer) => { let h = +hh; const m = +(mm || 0); if (mer) { mer = mer.toLowerCase(); h = h % 12 + (mer === 'pm' ? 12 : 0); } return { h, m, mer: !!mer }; };
    let startMin = null, endMin = null, secs = 0, error = '';
    const rg = s.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|till|until)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?![\d:])/i);
    if (rg && (rg[2] || rg[5] || rg[3] || rg[6])) {
      let x = to24(rg[1], rg[2], rg[3]); const y = to24(rg[4], rg[5], rg[6]);
      if (!x.mer && y.mer) {
        const mer = rg[6].toLowerCase(); x = to24(rg[1], rg[2], mer);
        if (x.h * 60 + x.m >= y.h * 60 + y.m) x = to24(rg[1], rg[2], mer === 'pm' ? 'am' : 'pm');
      }
      if (x.h > 23 || y.h > 23 || x.m > 59 || y.m > 59) error = 'That time is not valid';
      startMin = x.h * 60 + x.m; endMin = y.h * 60 + y.m;
      if (!x.mer && !y.mer && endMin <= startMin && y.h < 12 && endMin + 720 - startMin <= 360) endMin += 720; // "10:00-1:00" means 1 pm
      s = s.replace(rg[0], ' ');
    }
    if (startMin === null) {
      let hrs = 0, mins = 0, found = false;
      const dh = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)(?![a-z])/i);
      if (dh) { hrs = parseFloat(dh[1]); s = s.replace(dh[0], ' '); found = true; }
      const dm = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)(?![a-z])/i);
      if (dm) { mins = parseInt(dm[1], 10); s = s.replace(dm[0], ' '); found = true; }
      if (found) secs = Math.round(hrs * 3600 + mins * 60);
      const at = s.match(/\bat\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/i);
      if (at) { const x = to24(at[1], at[2], at[3]); if (x.h > 23 || x.m > 59) error = 'That time is not valid'; startMin = x.h * 60 + x.m; s = s.replace(at[0], ' '); }
    }
    const topic = s.replace(/\s+/g, ' ').replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, '');
    type = type || 'study';
    const k = kindOf(type);
    if (!priority) {
      const ex = live(data.topics).find((x) => x.name.toLowerCase() === topic.toLowerCase());
      priority = (k === 'break' || k === 'sleep') ? 'low' : ex ? ex.priority : 'medium';
    }
    const out = { topic, type, priority, complete: false, error };
    if (error) return out;
    const base = parseYmd(date);
    const mk = (min) => { const x = new Date(base); x.setHours(0, 0, 0, 0); x.setMinutes(min); return x.getTime(); };
    if (startMin !== null && endMin !== null) {
      out.start = mk(startMin); out.seconds = (endMin - startMin) * 60;
      if (out.seconds <= 0) out.error = 'The end time must be after the start time'; else out.complete = true;
    } else if (startMin !== null && secs) { out.start = mk(startMin); out.seconds = secs; out.complete = true; }
    else if (secs) {
      out.seconds = secs;
      if (date === todayStr()) { out.start = Math.round((Date.now() - secs * 1000) / 60000) * 60000; out.complete = true; } // it just ended
    } else if (startMin !== null) out.start = mk(startMin);
    return out;
  }
  function quickAddBar() {
    return `<div class="qa">
      <input type="text" id="qa" autocomplete="off" placeholder="Quick add for ${ui.date === todayStr() ? 'today' : fmtShort(ui.date)}: Chemistry 11:00-12:30 · Physics 2h · break: tea 15m">
      <button class="btn primary" data-action="qa-add">Add</button>
    </div>`;
  }

  // ---- install help
  const isStandalone = () => !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
  window.addEventListener('appinstalled', () => { deferredInstall = null; if (data) render(); });
  const installDismissed = () => { try { return localStorage.getItem('studytracker-install-dismissed') === '1'; } catch { return false; } };
  function installBanner() {
    if (isStandalone() || installDismissed()) return '';
    if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) return '';
    return `<div class="install">
      <div class="grow"><b>Install Study Tracker</b>
        <div class="note">Opens like an app with no browser bars, and keeps your data from being cleared.</div></div>
      <button class="btn primary sm" data-action="install-now">Install</button>
      <button class="btn sm" data-action="install-dismiss">Not now</button>
    </div>`;
  }
  function installModal() {
    const ios = '<li>Open this page in <b>Safari</b> (not inside another app).</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>';
    const and = '<li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>⋮</b> menu at the top right.</li><li>Tap <b>Install app</b> (or <b>Add to Home screen</b>), then confirm.</li>';
    const pc = '<li>In Chrome or Edge, click the <b>install icon</b> at the right end of the address bar, or open the menu and choose <b>Install Study Tracker</b>.</li>';
    const secs = [['iPhone / iPad', ios], ['Android', and], ['Computer', pc]];
    const first = isIOS() ? 0 : /android/i.test(navigator.userAgent) ? 1 : 2;
    const ordered = [secs[first], ...secs.filter((_, i) => i !== first)];
    choiceModal('Install as an app', `
      <p class="note" style="margin-bottom:12px">It then opens full screen from your home screen, like any other app. Your data stays in sync.</p>
      ${ordered.map(([t, l], i) => `<div class="inst-sec ${i === 0 ? 'first' : ''}"><b>${t}</b><ol>${l}</ol></div>`).join('')}`,
      [{ label: 'Got it', cls: 'primary' }]);
  }
  function installCard() {
    if (isStandalone()) return '<div class="card"><h2>Installed</h2><p class="note">You are using Study Tracker as an installed app.</p></div>';
    return `<div class="card"><h2>Install as an app</h2>
      <p class="note" style="margin-bottom:12px">Add Study Tracker to your phone's home screen or your computer, so it opens full screen like a normal app.</p>
      <button class="btn primary" data-action="install-now">Show me how</button></div>`;
  }

  // ---- weekly review
  function weekStats(from, to) {
    const goal = data.settings.dailyGoalMin * 60, today = todayStr();
    const all = live(data.sessions).filter((s) => s.date >= from && s.date <= to);
    const perDay = {}, sum = { study: 0, break: 0, neutral: 0, sleep: 0 };
    let goalDays = 0, activeDays = 0, restDays = 0, daysElapsed = 0, best = { d: null, sec: 0 }, sleepNights = 0;
    const moods = [], dayFocus = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(from, i), ds = dayStats(d);
      perDay[d] = { study: ds.tot.study, break: ds.tot.break + ds.gapBreak, neutral: ds.tot.neutral, sleep: ds.tot.sleep };
      Object.keys(sum).forEach((k) => { sum[k] += perDay[d][k]; });
      if (d <= today) daysElapsed++;
      if (goalSecOn(d) && d <= today && ds.tot.study >= goalSecOn(d)) goalDays++;
      if (ds.tot.study > 0) activeDays++;
      if (ds.tot.sleep > 0) sleepNights++;
      if (isRest(d)) restDays++;
      if (ds.tot.study > best.sec) best = { d, sec: ds.tot.study };
      const ci = data.checkins[d]; if (ci && ci.mood) moods.push(ci.mood); if (ci && ci.focus) dayFocus.push(ci.focus);
    }
    const avg = (l) => (l.length ? l.reduce((n, x) => n + x, 0) / l.length : 0);
    const rated = all.filter((s) => s.focus && isWork(s));
    const byTopic = new Map();
    rated.forEach((s) => { const k = s.topic.toLowerCase(), e = byTopic.get(k) || { name: s.topic, sum: 0, n: 0, sec: 0 }; e.sum += s.focus; e.n++; e.sec += s.seconds; byTopic.set(k, e); });
    const focusTop = [...byTopic.values()].filter((e) => e.sec >= 1800).map((e) => ({ ...e, avg: e.sum / e.n })).sort((x, y) => y.avg - x.avg || y.sec - x.sec)[0] || null;
    const longest = all.filter(isWork).sort((x, y) => y.seconds - x.seconds)[0] || null;
    return { all, perDay, sum, goalDays, activeDays, restDays, daysElapsed, best, sleepNights, avgMood: avg(moods), nMood: moods.length, avgDayFocus: avg(dayFocus), avgSession: avg(rated.map((s) => s.focus)), nRated: rated.length, focusTop, longest };
  }
  // The weekly review lives inside Progress (Week mode)
  function weekReview(from) {
    const to = addDays(from, 6), thisWeek = from === weekStart(todayStr());
    const w = weekStats(from, to), p = weekStats(addDays(from, -7), addDays(from, -1));
    const goal = data.settings.dailyGoalMin * 60, diff = w.sum.study - p.sum.study;
    const parts = [];
    parts.push(w.sum.study
      ? `You studied <b>${short(w.sum.study)}</b> ${thisWeek ? 'so far this week' : 'this week'}${p.sum.study ? (diff >= 0 ? `, <b>${short(diff)} more</b> than the week before` : `, <b>${short(-diff)} less</b> than the week before`) : ''}.`
      : 'No study was logged this week.');
    if (goal && w.daysElapsed) parts.push(`You reached your daily goal on <b>${w.goalDays}</b> of ${w.daysElapsed} ${w.daysElapsed === 1 ? 'day' : 'days'}.`);
    if (w.best.sec) parts.push(`Your best day was <b>${fmtDow(w.best.d)}</b> with ${short(w.best.sec)}.`);
    if (w.restDays) parts.push(`${w.restDays} rest ${w.restDays === 1 ? 'day' : 'days'} taken.`);
    { const ts = live(data.sessions).filter((s) => s.date >= from && s.date <= to && skind(s) === 'study' && s.pausedSec !== undefined), n = ts.reduce((x, s) => x + s.seconds, 0), pz = ts.reduce((x, s) => x + (s.pausedSec || 0), 0);
      if (n && (pz || ts.length)) parts.push(`Your focus score was <b>${Math.round(n / (n + pz) * 100)}%</b>${pz ? `, with <b>${short(pz)}</b> paused` : ' with no pauses'}.`); }
    const mood = (v) => MOODS[Math.min(4, Math.max(0, Math.round(v) - 1))][0];
    const dayRows = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(from, i), ci = data.checkins[d] || {}, jt = ((data.journal[d] && data.journal[d].text) || '').trim();
      return `<div class="rvrow ${d > todayStr() ? 'future' : ''}" data-action="jr-open" data-date="${d}">
        <div class="rd"><b>${parseYmd(d).toLocaleDateString('en-IN', { weekday: 'short' })}</b><span class="note">${parseYmd(d).getDate()}</span></div>
        <div class="rs">${w.perDay[d].study ? short(w.perDay[d].study) : '–'}</div>
        <div class="rm">${ci.mood ? MOODS[ci.mood - 1][0] : ''}${ci.focus ? `<span class="ftag">F${ci.focus}</span>` : ''}${isRest(d) ? '<span class="pill rest">Rest</span>' : ''}</div>
        <div class="rj note">${jt ? (jrLocked() ? '<i>🔒 locked</i>' : esc(jt.length > 150 ? jt.slice(0, 150) + '…' : jt)) : '<i>no journal entry</i>'}</div>
      </div>`;
    }).join('');
    const hi = [];
    if (w.longest) hi.push(`<div class="hl"><span class="k">Longest session</span><b>${esc(w.longest.topic)}</b> · ${short(w.longest.seconds)}</div>`);
    if (w.focusTop) hi.push(`<div class="hl"><span class="k">Most focused topic</span><b>${esc(w.focusTop.name)}</b> · ${w.focusTop.avg.toFixed(1)} / 5</div>`);
    if (w.best.sec) hi.push(`<div class="hl"><span class="k">Best day</span><b>${fmtDow(w.best.d)}</b> · ${short(w.best.sec)}</div>`);
    { const sg = live(data.subjects).length ? subjectGroups(w.all, false).filter((g) => g.id !== '_none')[0] : null; if (sg) hi.push(`<div class="hl"><span class="k">Most studied subject</span><b>${esc(sg.name)}</b> · ${short(sg.sec)}</div>`); }
    return {
      w, p,
      summary: `<div class="card rv-sum"><p>${parts.join(' ')}</p></div>`,
      delta: p.sum.study ? (diff >= 0 ? '+' : '−') + short(Math.abs(diff)) + ' vs last week' : 'no data last week',
      extraTiles: `
          <div class="tile"><div class="k">Goal days</div><div class="v">${w.goalDays}<span style="font-size:14px;color:var(--muted)"> / ${w.daysElapsed}</span></div><div class="s">goal ${short(goal)} a day</div></div>
          <div class="tile"><div class="k">Mood</div><div class="v">${w.nMood ? mood(w.avgMood) : '–'}</div><div class="s">${w.nMood ? w.avgMood.toFixed(1) + ' / 5 · ' + w.nMood + (w.nMood === 1 ? ' check-in' : ' check-ins') : 'no check-ins'}</div></div>`,
      highlights: hi.length ? `<div class="card"><h2>Highlights</h2><div class="hl-row">${hi.join('')}</div></div>` : '',
      days: `<div class="card"><h2>Day by day <small>tap a day to open it</small></h2><div class="rv-days">${dayRows}</div></div>`
    };
  }

  // =====================================================================
  //  v5: donut chart + goal ring (Today), actual timeline
  // =====================================================================
  const DONUT_COLORS = ['#2563eb', '#0ea5e9', '#14b8a6', '#8b5cf6', '#f59e0b', '#ec4899', '#64748b'];
  function donutSlices(list, ds, mode, incOther) {
    const sum = (arr) => arr.reduce((n, s) => n + s.seconds, 0);
    if (mode === 'type') {
      const m = {};
      list.filter((s) => skind(s) !== 'sleep').forEach((s) => { m[s.type] = (m[s.type] || 0) + s.seconds; });
      if (ds.gapBreak) m.break = (m.break || 0) + ds.gapBreak;
      return Object.entries(m).filter(([, v]) => v > 0)
        .map(([id, v]) => ({ id, name: cat(id).name + (id === 'break' && ds.gapBreak ? ' (incl. gaps)' : ''), sec: v, color: cat(id).color }))
        .sort((x, y) => y.sec - x.sec);
    }
    const work = list.filter(isWork);
    if (mode === 'subject') return subjectGroups(list, !!incOther).map((g) => ({ id: g.id, name: g.name, sec: g.sec, color: g.color, tp: g.id === '_none' ? g.topics.map((t) => t.name) : null }));
    const map = new Map();
    work.forEach((s) => { const k = s.topic.toLowerCase(), e = map.get(k) || { name: s.topic, sec: 0 }; e.sec += s.seconds; map.set(k, e); });
    const rows = [...map.values()].sort((x, y) => y.sec - x.sec);
    const top = rows.slice(0, 6).map((e, i) => ({ ...e, color: DONUT_COLORS[i] }));
    const rest = rows.slice(6).reduce((n, e) => n + e.sec, 0);
    if (rest) top.push({ name: 'Others', sec: rest, color: '#cbd5e1' });
    return top;
  }
  function donutCard(list, ds) {
    const mode = ui.donut.mode, slices = donutSlices(list, ds, mode);
    const total = slices.reduce((n, s) => n + s.sec, 0);
    const sel = ui.donut.sel !== null && slices[ui.donut.sel] ? ui.donut.sel : null;
    const R = 60, C = 2 * Math.PI * R;
    let off = 0;
    const arcs = slices.map((s, i) => {
      const len = s.sec / total * C, draw = Math.max(0.5, len - (slices.length > 1 ? 2 : 0));
      const el = `<circle class="dn ${sel !== null && sel !== i ? 'dim' : ''}" data-action="donut-pick" data-i="${i}" cx="80" cy="80" r="${R}" fill="none" stroke="${s.color}" stroke-width="20" stroke-dasharray="${draw} ${C - draw}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)"><title>${esc(s.name)} · ${short(s.sec)}</title></circle>`;
      off += len; return el;
    }).join('');
    const caption = mode === 'type' ? 'tracked' : mode === 'subject' ? 'study' : 'study + other';
    const centre = sel !== null
      ? `<b>${short(slices[sel].sec)}</b><span>${esc(slices[sel].name)}</span><span>${Math.round(slices[sel].sec / total * 100)}%</span>`
      : `<b>${total ? short(total) : '–'}</b><span>${total ? caption : 'nothing yet'}</span>`;
    const legend = slices.length ? slices.map((s, i) => `
        <div class="dl-row ${sel !== null && sel !== i ? 'dim' : ''}" data-action="donut-pick" data-i="${i}">
          <span class="tdot" style="background:${s.color}"></span><span class="nm">${esc(s.name)}</span><span class="vp"><b>${short(s.sec)}</b><i>${Math.round(s.sec / total * 100)}%</i></span>
        </div>`).join('') : '<div class="note">Log some time and your split shows up here.</div>';
    return `
      <div class="seg donut-filter">
        ${[['type', 'Type'], ...(live(data.subjects).length ? [['subject', 'Subject']] : []), ['topic', 'Topic']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-action="donut-mode" data-v="${k}">${l}</button>`).join('')}
      </div>
      <div class="donut-wrap">
        <div class="donut"><svg viewBox="0 0 160 160" role="img" aria-label="Time split"><circle cx="80" cy="80" r="${R}" fill="none" stroke="#eef2f7" stroke-width="20"/>${arcs}</svg><div class="dc">${centre}</div></div>
        <div class="dl">${legend}</div>
      </div>`;
  }

  // =====================================================================
  //  SUMMARY CARD: period (day / week / month) x tab (activity, subject, topics, time of day, compare)
  // =====================================================================
  const SUM_TABS = [['type', 'Activity'], ['subject', 'Subject'], ['topic', 'Topics'], ['tod', 'Time of day'], ['cmp', 'Compare']];
  const datesIn = (a, b) => { const o = []; for (let x = a, g = 0; x <= b && g < 400; x = addDays(x, 1), g++) o.push(x); return o; };
  // v124: the night-shift view, 8 am yesterday to 8 am on the chosen date
  const SHIFT_H = 8;
  function shiftWin(d) { const x = parseYmd(addDays(d, -1)), w0 = new Date(x.getFullYear(), x.getMonth(), x.getDate(), SHIFT_H).getTime(); return [w0, w0 + 86400000]; }
  const shiftLabel = (d) => { const [w0, w1] = shiftWin(d), f = (t) => new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + SHIFT_H + ':00 am'; return f(w0) + ' → ' + f(w1); };
  // v163: Day / Night mode (settings.nightMode). Night = 8 am to 8 am, keyed by the date the night ends on.
  const nightOn = () => data.settings.nightMode === true;
  const sessT = (s) => (kindOf(s.type) === 'sleep' ? s.start + s.seconds * 1000 : s.start);
  const nightKeyOf = (t) => { const x = new Date(t); return x.getHours() >= SHIFT_H ? ymd(x) : addDays(ymd(x), -1); }; // named by the date the day STARTS (8 am)
  const sdate = (s) => (nightOn() ? nightKeyOf(sessT(s)) : s.date);
  const progToday = () => (nightOn() ? nightKeyOf(Date.now()) : todayStr());
  function studyInWin(d) {
    const [w0, w1] = ptWin(d); let n = live(data.sessions).filter((s) => skind(s) === 'study' && s.start >= w0 && s.start < w1).reduce((a, s) => a + s.seconds, 0);
    const tm = data.timer; if (tm && skind(tm) === 'study' && tm.startWall >= w0 && tm.startWall < w1) n += Math.round(elapsedMs(tm) / 1000);
    return n;
  }
  function setNightMode(on) {
    data.settings.nightMode = !!on; data.settings.nightAt = Date.now(); touch(data.settings);
    ui.sum = ui.sum || { tab: 'type', period: 'day' }; ui.sum.period = on ? 'shift' : 'day';
    persist(true); render();
  }
  function modeSeg(action) { const on = nightOn(); return `<div class="seg">${[['day', '☀️ Day', !on], ['night', '🌙 Night', on]].map(([k, l, a]) => `<button class="${a ? 'on' : ''}" data-action="${action}" data-v="${k}">${l}</button>`).join('')}</div>`; }
  // v165: points and penalties follow the night. settings.nightRuns = [{from, start, to?, endMs?}]: from = first night key, start = midnight of the switch day
  // (that night is long so nothing is counted twice or lost); to/endMs close the run when night mode is turned off (the last night is stretched to midnight).
  const midOf = (d) => parseYmd(d).getTime();
  function ptKeyT(t, fallback) {
    const rs = data.settings.nightRuns; if (!rs || !rs.length) return fallback;
    for (let i = rs.length - 1; i >= 0; i--) { const r = rs[i]; if (t >= r.start && (r.endMs == null || t < r.endMs)) { let k = nightKeyOf(t); if (k < r.from) k = r.from; if (r.to && k > r.to) k = r.to; return k; } }
    return fallback;
  }
  const ptKey = (s) => ptKeyT(sessT(s), s.date);
  function ptTodayKey() {
    const rs = data.settings.nightRuns; if (!rs || !rs.length) return todayStr();
    const r = rs[rs.length - 1], now = Date.now();
    if (r.endMs == null) { const k = nightKeyOf(now); return k < r.from ? r.from : k; }
    return now < r.endMs ? r.to : todayStr();
  }
  function ptRecKey(x) { // the night a redemption / loan / repayment belongs to (its creation time says which); falls back to its date
    const rs = data.settings.nightRuns; if (!rs || !rs.length) return x.date;
    const t = x.updatedAt || 0;
    if (t && ymd(new Date(t)) === x.date) { const k = ptKeyT(t, null); if (k) return k; }
    return x.date;
  }
  const ptSkipDay = (d) => (data.settings.nightRuns || []).some((r) => r.endMs != null && d > r.to && midOf(d) < r.endMs); // the stretched last day already covers it
  const ptInRun = (d) => ptKeyT(midOf(d) + 12 * 3600000, null) !== null;
  const ptDayEnd = (d) => { if (!ptInRun(d)) return midOf(d) + 86400000 - 1; const r = (data.settings.nightRuns || []).find((q) => q.to === d && q.endMs != null); return r ? r.endMs - 1 : midOf(addDays(d, 1)) + SHIFT_H * 3600000 - 1; };
  function ptWin(key) { // the window of a night key, with the long first night and the stretched last night
    let w0 = midOf(key) + SHIFT_H * 3600000, w1 = midOf(addDays(key, 1)) + SHIFT_H * 3600000;
    (data.settings.nightRuns || []).forEach((r) => { if (r.from === key) w0 = Math.min(w0, r.start); if (r.to === key && r.endMs != null) w1 = r.endMs; });
    return [w0, w1];
  }
  function nightRunSync() { // keep the runs in step with the Day / Night switch (also upgrades v163 to v166 data)
    const rs = data.settings.nightRuns = data.settings.nightRuns || []; let ch = false;
    rs.forEach((r) => { if (!r.v) { const D = ymd(new Date(r.start)); r.from = addDays(D, -1); r.start = midOf(r.from); if (r.to) { r.to = addDays(r.to, -1); } r.v = 2; ch = true; } }); // v167: days are named by the date they start
    const r = rs[rs.length - 1], open = !!(r && r.endMs == null);
    if (nightOn() && !open) { const k = nightKeyOf(Date.now()); rs.push({ from: k, start: midOf(k), v: 2 }); ch = true; }
    else if (!nightOn() && open) {
      const k = nightKeyOf(Date.now());
      if (k <= r.from) rs.pop(); // switched off before the first day finished: nothing was counted yet
      else { r.to = k; r.endMs = midOf(addDays(k, 2)); } // the current day is stretched to midnight
      ch = true;
    }
    if (ch) { data.settings.nightAt = Date.now(); touch(data.settings); setTimeout(() => persist(true), 0); }
  }
  function sumRange(d, period) {
    if (period === 'shift') return [addDays(d, -1), d];
    if (period === 'week') { const a = weekStart(d); return [a, addDays(a, 6)]; }
    if (period === 'month') { const x = parseYmd(d); return [ymd(new Date(x.getFullYear(), x.getMonth(), 1)), ymd(new Date(x.getFullYear(), x.getMonth() + 1, 0))]; }
    return [d, d];
  }
  function sumPrev(d, period) {
    if (period === 'shift') return [addDays(d, -2), addDays(d, -1)];
    if (period === 'week') return sumRange(addDays(weekStart(d), -7), 'week');
    if (period === 'month') { const x = parseYmd(d); return sumRange(ymd(new Date(x.getFullYear(), x.getMonth() - 1, 1)), 'month'); }
    return [addDays(d, -1), addDays(d, -1)];
  }
  function shiftGaps(list, w0, w1) {
    const now = Date.now(), iv = list.map((x) => ({ s: x.start, e: x.start + (x.seconds + (x.pausedSec || 0)) * 1000, kind: skind(x) }));
    const tm = data.timer; if (tm && tm.startWall >= w0 && tm.startWall < w1) iv.push({ s: tm.startWall, e: tm.startWall + elapsedMs(tm) + ((tm.pauseSec || 0) * 1000), kind: skind(tm) });
    const sleeps = iv.filter((x) => x.kind === 'sleep').sort((x, y) => (y.e - y.s) - (x.e - x.s)), wake = sleeps.length ? sleeps[0].e : null;
    const occ = iv.filter((x) => x.kind !== 'sleep' || (wake !== null && x.s >= wake - 60000 && x !== sleeps[0])).sort((x, y) => x.s - y.s);
    let gapBreak = 0, untracked = 0, cursor = wake !== null ? wake : (occ.length ? occ[0].s : null);
    if (cursor !== null) {
      const push = (a, b) => { if (b - a >= 60000) { const sec = Math.round((b - a) / 1000); if (sec <= gapCapMin() * 60) gapBreak += sec; else untracked += sec; } };
      occ.forEach((o) => { if (o.s > cursor) push(cursor, o.s); cursor = Math.max(cursor, o.e); });
      if (now < w1 && now > cursor) push(cursor, now);
    }
    return { gapBreak, untracked };
  }
  function sumData(a, b, win) {
    const days = datesIn(a, b), hide = !!data.settings.sumHideOut;
    let all, gapBreak = 0, untracked = 0, sleep = 0, sleepN = 0;
    if (win) {
      all = live(data.sessions).filter((s) => { const t = kindOf(s.type) === 'sleep' ? s.start + s.seconds * 1000 : s.start; return t >= win[0] && t < win[1]; });
      ({ gapBreak, untracked } = shiftGaps(all, win[0], win[1]));
      sleep = all.filter((s) => kindOf(s.type) === 'sleep').reduce((n, s) => n + s.seconds, 0); sleepN = sleep ? 1 : 0;
    } else {
      all = live(data.sessions).filter((s) => s.date >= a && s.date <= b);
      days.forEach((x) => { const ds = dayStats(x); gapBreak += ds.gapBreak; untracked += ds.untracked; if (ds.tot.sleep) { sleep += ds.tot.sleep; sleepN++; } });
    }
    const sess = hide ? all.filter((s) => !isReading(s)) : all, hidden = hide ? all.filter((s) => isReading(s)).reduce((n, s) => n + s.seconds, 0) : 0;
    const k = (kd) => sess.filter((s) => skind(s) === kd).reduce((n, s) => n + s.seconds, 0);
    const study = k('study'), brk = k('break') + gapBreak;
    return { days, sess, gapBreak, untracked, sleep, sleepN, study, brk, hidden, ratio: study + brk ? Math.round(study / (study + brk) * 100) : 0, entries: sess.length };
  }
  const sumDataP = (d, period, prev) => { if (period !== 'shift') { const [a, b] = prev ? sumPrev(d, period) : sumRange(d, period); return sumData(a, b); } const dd = prev ? addDays(d, -1) : d, [a, b] = sumRange(dd, 'shift'); return sumData(a, b, shiftWin(dd)); };
  function todBuckets(sess) {
    const b = [0, 1, 2, 3].map(() => ({ study: 0, other: 0 }));
    sess.filter((s) => skind(s) !== 'sleep').forEach((s) => {
      const kd = skind(s) === 'study' ? 'study' : 'other';
      for (let t = 0; t < s.seconds; t += 60) { const h = new Date(s.start + t * 1000).getHours(); b[h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3][kd] += Math.min(60, s.seconds - t); }
    });
    return b;
  }
  function longestStretch(sess) {
    const st = sess.filter((s) => skind(s) === 'study').sort((x, y) => x.start - y.start);
    let best = 0, cur = 0, end = null;
    st.forEach((s) => { if (end !== null && s.start - end >= ROUND_BRK * 1000) cur = 0; cur += s.seconds; end = s.start + (s.seconds + (s.pausedSec || 0)) * 1000; best = Math.max(best, cur); });
    return best;
  }
  const sgnT = (sec) => (sec > 0 ? '+' : sec < 0 ? '−' : '') + short(Math.abs(sec));
  function sumCards(slices, total, withIcon) {
    return slices.map((x, i) => `<div class="sm-c ${i === 0 && slices.length % 2 === 1 ? 'wide' : ''}" style="--c:${x.color}">
        <span class="sm-ic">${withIcon && x.id ? stIcon(catIconKey(cat(x.id)), 18) : '<i></i>'}</span>
        <div><b>${short(x.sec)}</b><span class="nm" title="${esc(x.name)}">${esc(x.name)}</span><span class="mt">${total ? Math.round(x.sec / total * 100) : 0}%${x.tp && x.tp.length ? ` · ${esc(x.tp.slice(0, 3).join(', '))}${x.tp.length > 3 ? ` +${x.tp.length - 3}` : ''}` : ''}${x.n ? ` · ${x.n} ${x.n === 1 ? 'session' : 'sessions'}` : ''}</span></div></div>`).join('');
  }
  function summaryCard(d0) {
    const sm = ui.sum = ui.sum || { tab: 'type', period: nightOn() ? 'shift' : 'day' };
    const d = sm.period === 'shift' && new Date().getHours() >= SHIFT_H ? addDays(d0, 1) : d0; // v183: after 8 am every date shows the night that STARTS on it (before 8 am: the night that ends on it), so stepping back day by day never skips a night
    if (!SUM_TABS.some(([k]) => k === sm.tab)) sm.tab = 'type';
    const [a, b] = sumRange(d, sm.period), sd = sumDataP(d, sm.period), dl = sm.period === 'day' || sm.period === 'shift', today = todayStr(), isToday = d0 === today;
    const tab = sm.tab, goal = data.settings.dailyGoalMin * 60;
    const when = sm.period === 'shift' ? (isToday ? 'this night' : `the night ending ${fmtShort(d)}`) : dl ? (isToday ? 'today' : fmtShort(d)) : sm.period === 'week' ? (weekStart(today) === a ? 'this week' : `week of ${fmtShort(a)}`) : (today.slice(0, 7) === a.slice(0, 7) ? 'this month' : parseYmd(a).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }));
    const slicesAll = donutSlices(sd.sess, { gapBreak: sd.gapBreak }, tab === 'subject' ? 'subject' : tab === 'topic' ? 'topic' : 'type', true); // non-syllabus time shows unless the Hide switch removed it from sd.sess
    const nSess = (name) => sd.sess.filter((s) => s.topic.toLowerCase() === name.toLowerCase()).length;
    let hero = '', sub = '', badge = '', bar = '', body = '';
    const barHtml = (items, tot) => `<div class="sm-bar">${items.filter((x) => x.sec > 0).map((x) => `<i style="flex:${x.sec};background:${x.color}" title="${esc(x.name)}"></i>`).join('') || '<i class="empty" style="flex:1"></i>'}</div>`;
    const goalOk = goal && sd.study >= Math.max(goal, sd.days.filter((x) => x <= today).reduce((n, x) => n + goalSecOn(x), 0));
    if (tab === 'type' || tab === 'subject' || tab === 'topic') {
      const total = slicesAll.reduce((n, x) => n + x.sec, 0);
      const sl = tab === 'topic' ? slicesAll.map((x) => ({ ...x, n: x.name === 'Others' ? 0 : nSess(x.name) })) : slicesAll;
      hero = total ? hms2(total) : '–';
      sub = tab === 'type' ? `tracked ${when}` : tab === 'subject' ? `of study ${when} across ${slicesAll.filter((x) => x.name !== 'No subject').length} ${slicesAll.filter((x) => x.name !== 'No subject').length === 1 ? 'subject' : 'subjects'}` : `${slicesAll.length} ${slicesAll.length === 1 ? 'topic' : 'topics'} ${when}`;
      badge = goal && sd.study ? `<span class="sm-badge ${goalOk ? 'ok' : ''}">${goalOk ? '✓ Study goal reached' : short(sd.study) + ' studied'}</span>` : '';
      bar = barHtml(sl);
      body = sl.length ? `<div class="sm-grid">${sumCards(sl, total, tab === 'type')}</div>` : '<div class="note" style="margin:14px 0">Log some time and your split shows up here.</div>';
      if (tab === 'subject') {
        const subs = live(data.subjects).filter((x) => !x.noWeekly && !(data.settings.sumHideOut && (x.rules || []).some((r) => r.out)) && live(data.topics).some((t) => t.subjectId === x.id)), got = new Set(slicesAll.map((x) => x.id));
        const miss = subs.filter((x) => !got.has(x.id));
        if (miss.length) body += `<div class="sm-miss"><span>Not studied ${dl ? 'yet' : 'in this period'}</span>${miss.map((x) => `<b>${esc(x.name)}</b>`).join('')}</div>`;
      }
    } else if (tab === 'tod') {
      const bk = todBuckets(sd.sess), mx = Math.max(1, ...bk.map((x) => x.study + x.other)), best = bk.reduce((bi, x, i) => (x.study > bk[bi].study ? i : bi), 0);
      const names = [['Morning', '5am–12pm'], ['Afternoon', '12–5pm'], ['Evening', '5–9pm'], ['Night', '9pm–5am']];
      hero = bk[best].study ? names[best][0] : '–'; sub = bk[best].study ? `is your best time ${when} · ${short(bk[best].study)} of study` : `no study ${when}`;
      bar = barHtml(names.map((n, i) => ({ name: n[0], sec: bk[i].study, color: ['#f59e0b', '#2563eb', '#8b5cf6', '#475569'][i] })));
      body = `<div class="sm-tod">${names.map((n, i) => `<div class="sm-t"><div class="sm-th"><b>${n[0]}</b><span>${n[1]}</span></div>
          <div class="sm-tb"><i class="st" style="width:${bk[i].study / mx * 100}%"></i><i class="ot" style="width:${bk[i].other / mx * 100}%"></i></div>
          <div class="sm-tv"><b>${short(bk[i].study)}</b> study · ${short(bk[i].other)} other</div></div>`).join('')}</div>`;
      const st = sd.sess.filter((s) => skind(s) === 'study').sort((x, y) => x.start - y.start);
      const longest = dl ? longestStretch(sd.sess) : Math.max(0, ...sd.days.map((x) => longestStretch(sd.sess.filter((s) => s.date === x))));
      body += `<div class="sm-chips">${dl && st.length ? `<span>▶ Started <b>${hmOf(st[0].start)}</b></span><span>■ Last study ended <b>${hmOf(st[st.length - 1].start + st[st.length - 1].seconds * 1000)}</b></span>` : ''}<span>⏱ Longest stretch <b>${short(longest)}</b></span></div>`;
    } else {
      let [pa, pb] = sumPrev(d, sm.period);
      const ndays = sd.days.filter((x) => x <= today).length, partial = !dl && ndays < sd.days.length;
      if (partial) pb = addDays(pa, Math.max(0, ndays - 1)); // a week or month still in progress is compared with the same number of days before it
      const pv = dl ? sumDataP(d, sm.period, true) : sumData(pa, pb), vs = sm.period === 'shift' ? 'the night before' : dl ? 'yesterday' : sm.period === 'week' ? 'last week' : 'last month';
      const dS = sd.study - pv.study;
      hero = sgnT(dS) === '0m' ? '±0' : sgnT(dS); sub = `of study ${when} vs ${vs}${partial ? ` (first ${ndays} ${ndays === 1 ? 'day' : 'days'})` : ''}`;
      badge = sd.ratio || pv.ratio ? `<span class="sm-badge ${sd.ratio >= pv.ratio ? 'ok' : ''}">${sd.ratio}% study vs break</span>` : '';
      const mx = Math.max(1, sd.study + sd.brk, pv.study + pv.brk);
      const two = (label, x) => `<div class="sm-2"><span>${label}</span><div class="sm-bar"><i style="flex:${x.study};background:#2563eb"></i><i style="flex:${x.brk};background:#dc2626"></i></div></div>`;
      bar = `<div class="sm-cmpbars">${two('Now', sd)}${two(vs[0].toUpperCase() + vs.slice(1), pv)}</div>`;
      const row = (lab, now, prev, fmt, good) => { const df = now - prev, cls = df === 0 ? '' : (df > 0) === good ? 'up' : 'down'; return `<div class="sm-r"><span>${lab}</span><b>${fmt(now)}</b><i>${fmt(prev)}</i><em class="${cls}">${df === 0 ? '–' : (df > 0 ? '▲ ' : '▼ ') + (fmt === short ? short(Math.abs(df)) : Math.abs(df) + (fmt.pct ? '%' : ''))}</em></div>`; };
      const pct = (v) => v + '%'; pct.pct = true;
      const cnt = (v) => String(v);
      body = `<div class="sm-rows"><div class="sm-r head"><span></span><b>Now</b><i>${vs[0].toUpperCase() + vs.slice(1)}</i><em>Change</em></div>
        ${row('Study', sd.study, pv.study, short, true)}${row('Break incl. gaps', sd.brk, pv.brk, short, false)}${row('Study vs break', sd.ratio, pv.ratio, pct, true)}${row('Entries', sd.entries, pv.entries, cnt, true)}</div>`;
      if (dl) {
        const prev7 = sumData(addDays(d, -7), addDays(d, -1)), avg = Math.round(prev7.study / 7), dA = sd.study - avg;
        body += `<div class="sm-chips"><span>📈 7-day average <b>${short(avg)}</b></span><span class="${dA >= 0 ? 'good' : 'bad'}">${dA >= 0 ? '▲' : '▼'} <b>${short(Math.abs(dA))}</b> ${dA >= 0 ? 'above' : 'below'} your average</span></div>`;
      }
    }
    const nd = sm.period === 'shift' ? 1 : Math.max(1, sd.days.filter((x) => x <= today).length), gTot = goal * nd, gp = gTot ? Math.min(100, sd.study / gTot * 100) : 0;
    const goalStrip = tab !== 'cmp' && goal ? `<div class="sm-goal"><div><span>${dl ? 'Daily study goal' : 'Study goal for ' + nd + (nd === 1 ? ' day' : ' days')}</span><b class="${gp >= 100 ? 'ok' : ''}">${Math.round(sd.study / gTot * 100)}% · ${short(sd.study)} of ${short(gTot)}</b></div><div class="sm-gb"><i style="width:${gp}%"></i></div></div>` : '';
    const sleepChip = dl ? `🌙 ${sd.sleep ? `Slept <b>${short(sd.sleep)}</b> ${isToday ? 'last night' : 'that night'}` : 'No sleep logged'}` : `🌙 ${sd.sleepN ? `Slept <b>${short(Math.round(sd.sleep / sd.sleepN))}</b> avg per night` : 'No sleep logged'}`;
    const hasOut = live(data.subjects).some((x) => (x.rules || []).some((r) => r.out)), hideOn = !!data.settings.sumHideOut;
    const hideRow = sm.period === 'shift' || hasOut ? `<div class="sm-hide"><span class="sm-rng">${sm.period === 'shift' ? esc(shiftLabel(d)) : ''}${hideOn && sd.hidden ? `${sm.period === 'shift' ? ' · ' : ''}${short(sd.hidden)} non-syllabus hidden` : ''}</span>${hasOut ? `<label class="sm-sw"><input type="checkbox" data-change="sum-hideout" ${hideOn ? 'checked' : ''}><i></i>Hide non-syllabus subjects</label>` : ''}</div>` : '';
    return `<div class="card sum">
      <h2>Summary <small>${sd.entries} ${sd.entries === 1 ? 'entry' : 'entries'}</small></h2>
      <div class="sm-ctl"><div class="seg sm-per">${[['day', 'Day'], ['shift', 'Night'], ['week', 'Week'], ['month', 'Month']].map(([k, l]) => `<button class="${sm.period === k ? 'on' : ''}" data-action="sum-period" data-v="${k}">${l}</button>`).join('')}</div></div>
      <div class="seg sm-tabs">${SUM_TABS.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-action="sum-tab" data-v="${k}">${l}</button>`).join('')}</div>
      ${hideRow}
      ${sd.sess.some((x) => skind(x) !== 'sleep') ? `<div class="sm-hero"><div><div class="sm-big">${hero}</div><div class="sm-sub">${sub}</div></div>${badge}</div>
      ${bar}${body}` : `<div class="sm-none"><div class="sm-none-i">${dl ? (isToday ? '☀️' : '🗓️') : '📅'}</div><b>${dl ? (isToday ? 'A fresh day' : 'Nothing logged') : 'Nothing logged yet'}</b><span>${isToday && dl ? 'Start a timer or add an entry and your breakdown will appear here.' : 'No entries for this ' + sm.period + '.'}</span></div>`}${goalStrip}
      <div class="sm-foot"><span class="sm-chip lav">${sleepChip}</span>${sd.untracked ? `<span class="sm-chip">⏳ <b>${short(sd.untracked)}</b> untracked <small>gaps over ${fmtDur(gapCapMin())}</small></span>` : ''}${dl ? '<button class="linkbtn" data-action="sleep-log">Log sleep</button>' : ''}</div>
      ${dl ? restLine(d) : ''}
    </div>`;
  }
  const hms2 = (sec) => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? `${h}h ${pad(m)}m` : `${m}m`; };
  function goalBox(study, goal) {
    if (!goal) return '';
    const pct = Math.min(100, study / goal * 100), R = 30, C = 2 * Math.PI * R;
    return `<div class="goalbox">
      <svg viewBox="0 0 76 76" width="76" height="76" role="img" aria-label="Daily goal progress"><circle cx="38" cy="38" r="${R}" fill="none" stroke="#e8effd" stroke-width="8"/><circle cx="38" cy="38" r="${R}" fill="none" stroke="${pct >= 100 ? '#16a34a' : '#2563eb'}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C * pct / 100} ${C}" transform="rotate(-90 38 38)"/><text x="38" y="43" text-anchor="middle" font-size="15" font-weight="700" fill="#0f172a">${Math.round(pct)}%</text></svg>
      <div><div class="lbl">Daily study goal</div><div class="gv">${short(study)}</div><div class="note">of ${short(goal)}${pct >= 100 ? ' · goal reached' : ''}</div></div>
    </div>`;
  }

  // ---- actual timeline: everything you logged (all categories, sleep, gaps counted as break, the running timer)
  const hmOf = (ms) => { const x = new Date(ms); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
  function actualRaw(W0) {
    const W1 = W0 + 86400000, out = [];
    live(data.sessions).forEach((s) => {
      const st = s.start, en = s.start + s.seconds * 1000;
      if (en > W0 && st < W1) out.push({ id: s.id, topic: s.topic, type: s.type, st, en, linked: !!s.blockId, focus: s.focus, full: s.seconds, run: false });
    });
    const t = data.timer;
    if (t) { const st = t.startWall, en = t.startWall + elapsedMs(t); if (en > W0 && st < W1) out.push({ id: 'timer', topic: t.topic || defaultLabel(t.type), type: t.type, st, en, linked: !!t.blockId, full: Math.round(elapsedMs(t) / 1000), run: true }); }
    return out.sort((x, y) => x.st - y.st || y.en - x.en);
  }
  function actualBlocksHtml(raw, W0, from, tlh) {
    const W1 = W0 + 86400000, now = Date.now(), cap = gapCapMin() * 60000, MERGE = 5 * 60000;
    const clip = (o) => { const s = (Math.max(o.st, W0) - W0) / 60000, e = (Math.min(o.en, W1) - W0) / 60000; return { ...o, s, e }; };
    // gaps are worked out from the real entries (unchanged)
    const gaps = []; let cur = null;
    raw.forEach((o) => { if (cur !== null && o.st - cur >= 60000 && o.st - cur <= cap) gaps.push({ st: cur, en: o.st }); cur = cur === null ? o.en : Math.max(cur, o.en); });
    if (cur !== null && now > cur && now - cur <= cap && now > W0 && now < W1) gaps.push({ st: cur, en: now }); // time since the last entry counts as break too
    // for drawing only: stop-and-resume pieces of the same topic (a few minutes apart) are shown as one bar
    const disp = [];
    raw.forEach((o) => {
      const p = disp[disp.length - 1];
      if (p && !p.run && !o.run && p.type === o.type && (p.topic || '').toLowerCase() === (o.topic || '').toLowerCase() && o.st - p.en <= MERGE) {
        p.en = Math.max(p.en, o.en); p.full += o.full; p.count += 1; p.linked = p.linked || o.linked; if (o.focus) p.focus = o.focus;
      } else disp.push({ ...o, count: 1 });
    });
    const items = disp.map(clip);
    // side-by-side columns only for entries that genuinely overlap in time
    let cluster = [], cEnd = -1, laneEnds = [];
    const flush = () => { const n = Math.max(1, ...cluster.map((i) => i.lane + 1)); cluster.forEach((i) => { i.n = n; }); cluster = []; };
    items.forEach((it) => {
      if (it.s >= cEnd) { flush(); laneEnds = []; cEnd = it.e; } else cEnd = Math.max(cEnd, it.e);
      let l = laneEnds.findIndex((e) => e <= it.s);
      if (l < 0) { l = laneEnds.length; laneEnds.push(it.e); } else laneEnds[l] = it.e;
      it.lane = l; cluster.push(it);
    });
    flush();
    const gapHtml = gaps.map((g) => { const s = clip(g); return `<div class="ab gap" title="Gap, counted as break · ${hmOf(g.st)}–${hmOf(g.en)}" style="top:${(s.s - from) / 60 * tlh}px;height:${Math.max(2, (s.e - s.s) / 60 * tlh)}px"></div>`; }).join('');
    const blocks = items.map((o, idx) => {
      const label = esc(o.topic || defaultLabel(o.type)), c = cat(o.type);
      const dur = o.run ? 'running' : short(o.full);
      const action = o.run ? 'data-action="nav" data-page="today"' : `data-action="entry-edit" data-id="${o.id}"`;
      // short entries are drawn at their true length, only stretched a little for legibility while the next entry is further away
      const nat = (o.e - o.s) / 60 * tlh, next = items.slice(idx + 1).find((x) => x.s > o.s), room = next ? (next.s - o.s) / 60 * tlh - 1 : 20;
      const h = Math.max(nat, Math.min(20, room), 7);
      const size = h >= 34 ? '' : h >= 15 ? ' s' : ' xs';
      const rep = o.count > 1 ? ` ×${o.count}` : '';
      return `<div class="ab${size} ${o.run ? 'run' : ''}" ${action} title="${label}${rep} · ${hmOf(o.st)}–${hmOf(o.en)} · ${dur}"
        style="--c:${c.color};top:${(o.s - from) / 60 * tlh}px;height:${h}px;left:calc(${o.lane / o.n * 100}% + 2px);width:calc(${100 / o.n}% - 4px)">
        <b>${o.linked ? '⇄ ' : ''}${label}</b><span>${o.st < W0 ? '…' : ''}${hmOf(o.st)}–${hmOf(o.en)}${o.en > W1 ? '…' : ''} · ${dur}${rep}${o.focus ? ' · ★' + o.focus : ''}</span></div>`;
    }).join('');
    return gapHtml + blocks;
  }
  function dayTimelineCard(d) {
    const W0 = parseYmd(d).getTime(), isToday = d === todayStr(), tlh = 40;
    const raw = actualRaw(W0);
    const head = `<h2>Your day <small>${isToday ? 'actual · today' : 'actual · ' + fmtShort(d)}</small></h2>`;
    if (!raw.length) return `<div class="card">${head}<div class="note">Everything you log shows up here, hour by hour, including sleep and breaks.</div></div>`;
    const minS = Math.max(0, Math.min(...raw.map((o) => (Math.max(o.st, W0) - W0) / 60000)));
    let maxE = Math.min(1440, Math.max(...raw.map((o) => (Math.min(o.en, W0 + 86400000) - W0) / 60000)));
    if (isToday) maxE = Math.max(maxE, Math.min(1440, (Date.now() - W0) / 60000));
    const from = Math.floor(minS / 60) * 60, to = Math.min(1440, Math.ceil((maxE + 15) / 60) * 60);
    let hours = '';
    for (let i = 0; i <= (to - from) / 60; i++) hours += `<div class="tl-hour" style="top:${i * tlh}px"><span>${pad((from / 60 + i) % 24)}:00</span></div>`;
    let now = '';
    if (isToday) { const m = (Date.now() - W0) / 60000; if (m >= from && m <= to) now = `<div class="tl-now" style="top:${(m - from) / 60 * tlh}px"></div>`; }
    return `<div class="card">${head}<div class="tl compact actual" style="height:${Math.max(120, (to - from) / 60 * tlh)}px">${hours}<div class="tl-lane actual">${actualBlocksHtml(raw, W0, from, tlh)}</div>${now}</div></div>`;
  }

  // =====================================================================
  //  v7: SUBJECTS – group topics (Reasoning, Quant, Hindi…). A topic has at
  //  most one subject; deleting a subject leaves its topics without one.
  // =====================================================================
  function subjectGroups(list, incOther) {
    const tmap = new Map(live(data.topics).map((t) => [t.name.toLowerCase(), t]));
    const smap = new Map(live(data.subjects).map((s) => [s.id, s]));
    const groups = new Map();
    list.filter((s) => (incOther ? isWork(s) : skind(s) === 'study')).forEach((s) => {
      const t = tmap.get(s.topic.toLowerCase()), sub = t && t.subjectId ? smap.get(t.subjectId) : null;
      if (sub && /^routine$/i.test(sub.name.trim())) return; // daily stuff (meals, shower...) is not study, so the Routine subject never shows here
      const key = sub ? sub.id : '_none';
      const g = groups.get(key) || { id: key, name: sub ? sub.name : 'No subject', color: sub ? sub.color : '#cbd5e1', sec: 0, topics: new Map() };
      const k = s.topic.toLowerCase(), e = g.topics.get(k) || { name: s.topic, sec: 0 };
      g.sec += s.seconds; e.sec += s.seconds; g.topics.set(k, e); groups.set(key, g);
    });
    return [...groups.values()].map((g) => ({ ...g, topics: [...g.topics.values()].sort((x, y) => y.sec - x.sec) }))
      .sort((x, y) => (x.id === '_none') - (y.id === '_none') || y.sec - x.sec);
  }
  function subjectCard(all) {
    const inc = ui.prog.incOther, subs = live(data.subjects);
    const toggle = `<div class="seg sm"><button class="${!inc ? 'on' : ''}" data-action="subj-inc" data-v="0">Study</button><button class="${inc ? 'on' : ''}" data-action="subj-inc" data-v="1">+ Other</button></div>`;
    if (!subs.length) {
      return `<div class="card"><h2>By topic ${toggle}</h2>${topicBreakdown(inc ? all : all.filter((s) => skind(s) === 'study'))}
        <p class="note" style="margin-top:10px">Too many topics? <button class="linkbtn" data-action="nav" data-page="library">Group them into subjects</button></p></div>`;
    }
    const groups = subjectGroups(all, inc);
    if (!groups.length) return `<div class="card"><h2>By subject ${toggle}</h2><div class="empty"><b>No study data in this range</b>Log some time and it will show up here.</div></div>`;
    const max = groups[0].sec || 1;
    const rows = groups.map((g) => {
      const open = !!ui.prog.open[g.id];
      return `<div class="sg ${open ? 'open' : ''}">
        <div class="hrow sg-head" data-action="subj-toggle" data-id="${g.id}">
          <div class="nm"><span class="caret">›</span><span class="tdot" style="background:${g.color}"></span><span class="t">${esc(g.name)}</span><span class="note" style="margin-left:6px;font-weight:500">${g.topics.length}</span></div>
          <div class="bar"><i style="width:${g.sec / max * 100}%;background:${g.color}"></i></div>
          <div class="val">${short(g.sec)}</div></div>
        ${open ? `<div class="sg-body">${g.topics.map((t) => `
          <div class="hrow sub"><div class="nm" title="${esc(t.name)}">${esc(t.name)}</div><div class="bar"><i style="width:${t.sec / g.sec * 100}%;background:${g.color};opacity:.55"></i></div><div class="val">${short(t.sec)}</div></div>`).join('')}</div>` : ''}
      </div>`;
    }).join('');
    return `<div class="card"><h2>By subject ${toggle}</h2>${rows}<p class="note" style="margin-top:8px">Tap a subject to see its topics.</p></div>`;
  }

  function subjectsCard() {
    const subs = live(data.subjects).sort((x, y) => x.name.localeCompare(y.name));
    const count = (id) => live(data.topics).filter((t) => t.subjectId === id).length;
    return `<div class="card">
      <h2>Subjects <button class="btn sm primary" data-action="subj-add">+ New subject</button></h2>
      ${subs.length ? subs.map((s) => `
        <div class="list-row">
          <div class="grow"><div class="nm"><span class="tdot" style="background:${s.color}"></span>${esc(s.name)}</div>
            <div class="meta">${count(s.id)} ${count(s.id) === 1 ? 'topic' : 'topics'}</div></div>
          <button class="btn sm" data-action="subj-edit" data-id="${s.id}">Edit</button>
          <button class="btn sm danger" data-action="subj-del" data-id="${s.id}">Delete</button>
        </div>`).join('')
      : `<div class="empty"><b>No subjects yet</b>Group your topics under main subjects so Progress stays tidy.
          <div style="margin-top:12px"><button class="btn sm" data-action="subj-suggest">Add Reasoning, Quant, Hindi, Accountancy &amp; Computer, Banking Awareness</button></div></div>`}
      <p class="note" style="margin-top:10px">Deleting a subject keeps its topics; they just have no subject.</p>
    </div>`;
  }

  function topicsCard() {
    const topics = live(data.topics).sort((x, y) => x.name.localeCompare(y.name));
    const subs = live(data.subjects).sort((x, y) => x.name.localeCompare(y.name));
    const subIds = new Set(subs.map((s) => s.id));
    const org = ui.lib.org, sel = new Set(ui.lib.sel);
    const opts = (cur) => `<option value="">No subject</option>${subs.map((s) => `<option value="${s.id}" ${cur === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}`;
    const row = (t, child) => `
      <div class="list-row${child ? ' fam-child' : ''}">
        ${org ? `<input type="checkbox" class="org-ck" data-action="org-pick" data-id="${t.id}" ${sel.has(t.id) ? 'checked' : ''} aria-label="Select ${esc(t.name)}">` : ''}
        <div class="grow"><div class="nm">${typeDot(t.type)}${esc(t.name)}${noteTag(t.name)}</div>
          <div class="meta">${esc(cat(t.type).name)} · ${short(topicTotal(t.name))} logged in total${t.noSuggest ? ' · <span class="nosug">never suggested</span> <button class="linkbtn" data-action="topic-allow" data-id="' + t.id + '">Allow again</button>' : ''}</div>${topicNotesHtml(t.name, 't:' + t.id)}</div>

        ${subs.length && !org ? `<select class="subj-sel" data-change="topic-subject" data-id="${t.id}" aria-label="Subject">${opts(subIds.has(t.subjectId) ? t.subjectId : '')}</select>` : ''}
        ${org ? '' : `<button class="btn sm primary" data-action="topic-tl" data-id="${t.id}" title="Add to the timetable">+ Timeline</button><button class="btn sm" data-action="topic-edit" data-id="${t.id}">Edit</button>
        <button class="btn sm danger" data-action="topic-del" data-id="${t.id}">Delete</button>`}
      </div>`;
    // versions of one topic are shown under one line (closed by default); in "Organise" everything is flat
    const famRows = (list) => {
      if (org) return list.map((t) => row(t)).join('');
      const fams = new Map(); list.forEach((t) => { const f = famOfName(t.name, t); if (!fams.has(f.key)) fams.set(f.key, { label: f.label, items: [] }); fams.get(f.key).items.push(t); });
      return [...fams.entries()].map(([key, f]) => {
        if (f.items.length < 2) return row(f.items[0]);
        const k = 'fam:' + key, open = !foldGet(k, true), tot = f.items.reduce((n, t) => n + topicTotal(t.name), 0);
        return `<div class="fam-head" data-action="grp-fold" data-k="${esc(k)}" data-def="1" role="button" tabindex="0"><i class="car">${open ? '▾' : '▸'}</i><b>${esc(f.label)}</b><small>${f.items.length} versions · ${short(tot)}</small></div>${open ? f.items.map((t) => row(t, true)).join('') : ''}`;
      }).join('');
    };
    let body;
    if (!topics.length) body = '<div class="empty"><b>No saved topics yet</b>Add one here, or just start a timer – new topics are saved automatically.</div>';
    else if (!subs.length) body = famRows(topics);
    else {
      const groups = [...subs.map((s) => ({ name: s.name, color: s.color, list: topics.filter((t) => t.subjectId === s.id) })),
        { name: 'No subject', color: '#cbd5e1', list: topics.filter((t) => !subIds.has(t.subjectId)) }].filter((g) => g.list.length);
      body = groups.map((g) => { const k = 'sj:' + g.name, shut = !org && foldGet(k, false);
        return `<div class="grp-head fold ${shut ? 'shut' : ''}" data-action="grp-fold" data-k="${esc(k)}" role="button" tabindex="0"><i class="car">${shut ? '▸' : '▾'}</i><span class="tdot" style="background:${g.color}"></span>${esc(g.name)}<small>${g.list.length} ${g.list.length === 1 ? 'topic' : 'topics'} · ${short(g.list.reduce((n, t) => n + topicTotal(t.name), 0))}</small></div>${shut ? '' : famRows(g.list)}`; }).join('');
    }
    const bar = org ? `<div class="org-bar"><span>${sel.size} selected</span>
        <select id="org-target">${opts('')}</select>
        <button class="btn sm primary" data-action="org-apply">Move</button>
        <button class="btn sm" data-action="org-toggle">Done</button></div>` : '';
    return `<div class="card">
      <h2>Topics <span class="row tight">${subs.length && topics.length ? `<button class="btn sm ${org ? 'on' : ''}" data-action="org-toggle">${org ? 'Done' : 'Organise'}</button>` : ''}<button class="btn sm primary" data-action="topic-add">+ New topic</button></span></h2>
      ${bar}${body}
    </div>`;
  }

  function subjectModal(existing) {
    const x = existing || { name: '', color: DONUT_COLORS[live(data.subjects).length % DONUT_COLORS.length] };
    const lastRule = (x.rules || []).slice().sort((a, b) => a.at - b.at).pop(), curOut = !!(lastRule && lastRule.out), curPct = lastRule && lastRule.pct != null ? lastRule.pct : 50;
    openModal(existing ? 'Edit subject' : 'New subject', `
      <div class="field"><label>Name</label><input type="text" id="sj-name" value="${esc(x.name)}" placeholder="e.g. Reasoning"></div>
      <div class="field"><label>Colour</label><input type="color" id="sj-color" value="${esc(x.color)}"></div>
      <label class="chk"><input type="checkbox" id="sj-weekly" ${x.noWeekly ? '' : 'checked'}> Counts for the “every subject” goals, daily and weekly <span class="note">(untick for non-study subjects like Routine)</span></label>
      <label class="chk" style="margin-top:10px"><input type="checkbox" id="sj-out" ${curOut ? 'checked' : ''}> Outside the syllabus <span class="note">(novels, self-help). Not counted as study for the daily goal, boss hours or subject goals. It still keeps your chain.</span></label>
      <div class="field" id="sj-pctbox" style="margin-top:8px"><label>Points while reading, as % of study</label><input type="number" id="sj-pct" min="0" max="100" step="5" value="${curPct}" style="width:90px"> <span class="note">Applies from now on. Earlier days keep what they earned.</span></div>`, () => {
      const name = $('#sj-name').value.trim();
      if (!name) { toast('Give the subject a name'); return false; }
      if (live(data.subjects).some((s) => s.name.toLowerCase() === name.toLowerCase() && (!existing || s.id !== existing.id))) { toast('A subject with that name already exists'); return false; }
      const rec = existing || { id: uid() };
      const out = $('#sj-out').checked, pct = Math.max(0, Math.min(100, Math.round(+$('#sj-pct').value || 0)));
      Object.assign(rec, { name, color: $('#sj-color').value || x.color, noWeekly: !$('#sj-weekly').checked || out });
      if (out !== curOut || (out && pct !== curPct)) rec.rules = (rec.rules || []).concat([{ at: Date.now(), out, pct }]); // dated: counts only from this moment
      touch(rec);
      if (!existing) data.subjects.push(rec);
      persist(true); render();
    });
  }

  // =====================================================================
  //  TODAY PAGE
  // =====================================================================
  // ---------- quotes: a random one on Today each time the app opens (or only your pinned ones) ----------
  let quoteId = null;
  const quotesLive = () => live(data.quotes).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0) || (a.id < b.id ? -1 : 1));
  function pickQuote(avoid) {
    const all = quotesLive(), pin = all.filter((q) => q.pinned), star = all.filter((q) => q.starred), pool = pin.length ? pin : star.length ? star : all; if (!pool.length) return null;
    const c = avoid && pool.length > 1 ? pool.filter((q) => q.id !== avoid) : pool;
    return c[Math.floor(Math.random() * c.length)];
  }
  function curQuote() {
    let q = quotesLive().find((x) => x.id === quoteId);
    if (!q) { q = pickQuote(); quoteId = q ? q.id : null; }
    return q;
  }
  function quoteBanner() {
    const q = curQuote();
    if (!q) return '<div class="q-ban q-empty"><button class="linkbtn" data-action="q-open">Add your first quote →</button></div>';
    const sub = [q.author ? esc(q.author) : '', q.pinned ? 'pinned' : '', q.starred ? 'starred' : ''].filter(Boolean).join(' · ');
    return `<div class="q-ban"><div class="q-t"><q>${esc(q.text)}</q>${sub ? `<small>${sub}</small>` : ''}</div>
      <div class="q-ic"><button data-action="q-shuffle" title="Another quote" aria-label="Another quote">↻</button><button class="${q.starred ? 'on star' : ''}" data-action="q-star" data-id="${q.id}" title="${q.starred ? 'Remove the star' : 'Star this quote'}" aria-label="${q.starred ? 'Unstar' : 'Star'} this quote">${q.starred ? '★' : '☆'}</button><button class="${q.pinned ? 'on' : ''}" data-action="q-pin" data-id="${q.id}" title="${q.pinned ? 'Unpin this quote' : 'Pin this quote'}" aria-label="${q.pinned ? 'Unpin' : 'Pin'} this quote">📌</button></div></div>`;
  }
  const quoteRefresh = () => { const el = $('.q-ban'); if (el) el.outerHTML = quoteBanner(); };
  function quoteModal(q) {
    openModal(q ? 'Edit quote' : 'New quote', `
      <div class="field"><label>Quote</label><textarea id="q-text" style="min-height:110px" placeholder="Type or paste a quote">${q ? esc(q.text) : ''}</textarea></div>
      <div class="field"><label>Author (optional)</label><input type="text" id="q-author" value="${q ? esc(q.author || '') : ''}" placeholder="Who said it, or where it is from"></div>`,
    () => {
      const text = $('#q-text').value.trim(), author = $('#q-author').value.trim();
      if (!text) { toast('Write the quote first'); return false; }
      if (q) { q.text = text; q.author = author; touch(q); } else data.quotes.push(touch({ id: uid(), text, author }));
      persist(true); render();
    });
  }
  function quotesTabHtml() {
    const all = quotesLive(), pins = all.filter((q) => q.pinned).length;
    return `<div class="note" style="margin-bottom:12px">Starred quotes (★) stay at the top of this list. Today shows a random quote each time you open the app: from your <b>pinned</b> quotes if you have any (pin just one to always see it), otherwise from your <b>starred</b> ones${all.some((q) => q.starred) ? ` (${all.filter((q) => q.starred).length})` : ''}, otherwise from all of them.</div>
      <div class="stack">${all.length ? all.slice().reverse().sort((a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0)).map((q) => `<div class="card qrow ${q.pinned ? 'pinned' : ''} ${q.starred ? 'starred' : ''}">
        <div class="qr-t"><q>${esc(q.text)}</q>${q.author ? `<small>${esc(q.author)}</small>` : ''}</div>
        <div class="qr-b"><button class="btn sm star-btn ${q.starred ? 'on' : ''}" data-action="q-star" data-id="${q.id}" title="${q.starred ? 'Remove the star' : 'Star: keep at the top of the list'}" aria-label="${q.starred ? 'Unstar' : 'Star'} this quote">${q.starred ? '★' : '☆'}</button><button class="btn sm ${q.pinned ? 'primary' : ''}" data-action="q-pin" data-id="${q.id}">${q.pinned ? '📌 Pinned' : '📌 Pin'}</button><button class="btn sm" data-action="jr-qedit" data-id="${q.id}">Edit</button><button class="btn sm danger" data-action="jr-qdel" data-id="${q.id}">Delete</button></div></div>`).join('') : '<div class="empty"><b>No quotes yet</b>Add one with the button above.</div>'}</div>`;
  }
  // v182: deadline counters. Days left count from the app's own "today" (8 am to 8 am in Night mode). A study target (optional) is worked out from the study done since the deadline was added.
  const dlList = () => live(data.deadlines).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  function dlInfo(x) {
    const td = ptTodayKey(), left = daysBetween(td, x.date) - 1;
    let need = null, done = 0;
    if (x.hours > 0) { done = live(data.sessions).filter((q) => kindOf(q.type) === 'study' && q.date >= (x.from || td) && q.date <= td).reduce((a, q) => a + q.seconds, 0) / 3600; const rem = Math.max(0, x.hours - done); need = left >= 0 ? { rem, perDay: rem / (left + 1) } : { rem, perDay: 0 }; }
    return { left, tone: left < 0 ? 'past' : left < 7 ? 'red' : left < 30 ? 'amber' : 'ok', need, done };
  }
  const dlWhen = (i) => (i.left < 0 ? `passed ${-i.left} ${-i.left === 1 ? 'day' : 'days'} ago` : i.left === 0 ? 'today!' : i.left === 1 ? 'tomorrow' : `${i.left} days left`);
  const dlNeed = (i) => (i.need ? (i.need.rem <= 0 ? ' · target reached ✓' : i.left >= 0 ? ` · ~${i.need.perDay.toFixed(1)}h a day to reach the target` : '') : '');
  function deadlineStrip() {
    const up = dlList().filter((x) => x.date >= ptTodayKey()); if (!up.length) return '';
    const x = up[0], i = dlInfo(x);
    return `<button class="dl-strip ${i.tone}" data-action="nav" data-page="rewards" title="All deadlines"><span>⏳ <b>${esc(x.name)}</b> · ${dlWhen(i)}${i.need && i.need.rem > 0 && i.left >= 0 ? ` · ~${i.need.perDay.toFixed(1)}h a day needed` : ''}</span>${up.length > 1 ? `<em>+${up.length - 1} more</em>` : ''}</button>`;
  }
  function deadlinesCard() {
    const ls = dlList();
    return `<div class="card"><h2>⏳ Deadlines <button class="btn sm primary" data-action="dl-edit">+ Add</button></h2>
      ${ls.length ? ls.map((x) => { const i = dlInfo(x); return `<div class="dl-row ${i.tone}"><div class="dl-main"><b>${esc(x.name)}</b><small>${fmtShort(x.date)}${i.need ? ` · ${short(Math.round(i.done * 3600))} of ${x.hours}h studied${i.need.rem > 0 && i.left >= 0 ? ` · ~${i.need.perDay.toFixed(1)}h a day to go` : i.need.rem <= 0 ? ' · target reached ✓' : ''}` : ''}</small></div><div class="dl-left">${dlWhen(i)}</div><button class="btn sm" data-action="dl-edit" data-id="${x.id}" aria-label="Edit">✎</button><button class="btn sm" data-action="dl-del" data-id="${x.id}" aria-label="Delete">🗑</button></div>`; }).join('') : '<p class="note">Add an exam or any date you are counting down to. The nearest one shows at the top of the Today page.</p>'}</div>`;
  }
  function pageToday() {
    const d = ui.date, isToday = d === todayStr();
    const list = sessionsOn(d);
    const ds = dayStats(d), tot = ds.tot;
    const goal = goalSecOn(d);
    const pct = goal ? Math.min(100, tot.study / goal * 100) : 0;

    return `
      <div class="page-head">
        <div>
          <h1>${fmtDow(d)}${isToday ? '<span class="today-pill">TODAY</span>' : ''}</h1>
          <p class="sub">${fmtLong(d)}</p>
        </div>
        ${quoteBanner()}
        <div class="datenav">
          <button class="btn icon" data-action="date-prev" title="Previous day" aria-label="Previous day">${chev('left')}</button>
          <input type="date" data-change="date-pick" value="${d}">
          <button class="btn icon" data-action="date-next" title="Next day" aria-label="Next day">${chev('right')}</button>
          ${isToday ? '' : '<button class="btn" data-action="date-today">Today</button>'}
        </div>
      </div>
      ${installBanner()}
      ${bkBanner()}
      ${deadlineStrip()}
      <div class="grid">
        <div class="stack">
          <div class="timer-row ${mindShown() ? (mindHidden() ? 'mind-tab' : 'with-mind') : ''}"><div class="card ${focusLocked() ? 'timer-live' : ''}">${timerCard()}</div>${mindCard()}</div>
          ${upNextCard()}
          ${dayTimelineCard(d)}
        </div>
        <div class="stack">
          ${summaryCard(d)}
          <div class="card">
            <h2>Journal <button class="linkbtn" data-action="nav" data-page="journal">All entries →</button></h2>
            ${jrLocked() && d !== todayStr() ? '<div class="jr-lockline">🔒 <span>Journal is locked</span> <button class="btn sm primary" data-action="jr-unlock">Unlock</button></div>' : `${rtEditor('journal-ed', rtOf(data.journal[d]), 'journal-rt', 'How did the day go? What clicked, what to revisit…', 130, d)}
            <p class="note" style="margin-top:8px">Saved automatically. Every day's entry is kept on the <b>Journal</b> page.</p>`}
          </div>
          ${checkinCard(d)}
        </div>
      </div>
      <div class="card" style="margin-top:20px">
        <h2>Activity log <button class="btn sm primary" data-action="entry-add">+ Add entry</button></h2>
        ${quickAddBar()}
        ${logTable(list, ds)}
      </div>`;
  }

  // v111: "What's on your mind?" - a quick note while a study timer runs. It lands in today's journal as: grey "time · topic · tag", then the text in a tinted quote block.
  const MIND_TAGS = [['idea', '💡', 'Idea'], ['doubt', '❓', 'Doubt'], ['remember', '📌', 'Remember'], ['distracted', '😮‍💨', 'Distracted']];
  const mindShown = () => !!(data.timer && isStudyTimer(data.timer));
  const mindState = () => (ui.mind = ui.mind || { tag: 'idea', text: '' });
  const mindHidden = () => { if (ui.mindHidden === undefined) { try { ui.mindHidden = localStorage.getItem('st-mind-hidden') === '1'; } catch (e) { ui.mindHidden = false; } } return ui.mindHidden; };
  const mindSetHidden = (on) => { ui.mindHidden = on; try { localStorage.setItem('st-mind-hidden', on ? '1' : '0'); } catch (e) { /* private mode */ } };
  // v121: the notes written during this session/block are listed in the card (kept on the running timer, newest first)
  function mindListHtml() {
    const ns = ((data.timer && data.timer.notes) || []).slice().reverse();
    return ns.length ? ns.map((n) => `<div class="mind-n"><small>${esc(n.meta)}</small><div>${esc(n.text).replace(/\n/g, '<br>')}</div></div>`).join('') : '<div class="mind-empty">Nothing written yet in this session.</div>';
  }
  function mindCard() {
    if (!mindShown()) return '';
    if (mindHidden()) return '<button type="button" class="mind-show" data-action="mind-show"><span>💭 What\'s on your mind?</span><b>Show <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 4.5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></b></button>';
    const m = mindState(), todayN = (rtText(rtOf(data.journal[todayStr()])).match(/\d\d:\d\d · /g) || []).length;
    return `<div class="card mind ${ui.mindIn ? 'mind-in' : ''}">
      <h2>What's on your mind? <button type="button" class="mind-hide" data-action="mind-hide" title="Hide this card">Hide <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2 7.5l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></h2>
      <div class="mind-tags">${MIND_TAGS.map(([k, e, n]) => `<button type="button" class="mind-tag ${m.tag === k ? 'on' : ''}" data-action="mind-tag" data-k="${k}">${e} ${n}</button>`).join('')}</div>
      <textarea class="mind-ta" data-bind="mind-text" rows="3" placeholder="Write it down, then keep going…">${esc(m.text)}</textarea>
      <div class="mind-foot"><span class="note">Goes to today's journal${todayN ? ` · ${todayN} saved today` : ''}</span><button class="btn primary sm" data-action="mind-save">Save</button></div>
      <div class="mind-lh">This session</div><div class="mind-list" id="mind-list">${mindListHtml()}</div>
    </div>`;
  }
  function mindSave() {
    const m = mindState(), txt = m.text.trim(), t = data.timer;
    if (!txt) { toast('Write something first'); return; }
    const tag = MIND_TAGS.find((x) => x[0] === m.tag), d = todayStr();
    const meta = `${hhmm(Date.now())} · ${t ? (t.topic || defaultLabel(t.type)) : 'Study'}${tag ? ` · ${tag[1]} ${tag[2]}` : ''}`;
    const entry = `<small>${esc(meta)}</small><blockquote>${esc(txt).replace(/\n/g, '<br>')}</blockquote>`;
    jrSave(d, rtOf(data.journal[d]) + entry + '<div><br></div>');
    if (t) { t.notes = t.notes || []; t.notes.push({ meta, text: txt }); }
    m.text = ''; persist(true);
    const ed = ui.date === d && document.getElementById('journal-ed');
    if (ed) { ed.innerHTML = rtOf(data.journal[d]); ed.classList.remove('empty'); }
    toast('Saved to today\'s journal');
    const ta = document.querySelector('.mind-ta'); if (ta) { ta.value = ''; ta.focus(); }
    const ml = document.getElementById('mind-list'); if (ml) ml.innerHTML = mindListHtml();
    const foot = document.querySelector('.mind-foot .note'); if (foot) foot.textContent = `Goes to today's journal · ${(rtText(rtOf(data.journal[d])).match(/\d\d:\d\d · /g) || []).length} saved today`;
  }
  // v111/114: "Just 10 minutes" - a no-pressure start. Stop any time with nothing lost; reaching 10 minutes pays a small bonus (a few times a day).
  const tenText = (t) => { const el = elapsedMs(t) / 1000, ts = t.tenSec || 600, tm = ts / 60; return el >= ts || t.tenDone ? `⚡ ${tm} min done · +${ptv().tenMin}` : `⚡ Just ${tm} min · ${pmm(Math.max(0, ts - el))} to go`; };
  function timerCard() {
    const t = data.timer, anim = ui.tAnim; ui.tAnim = null;
    if (t) {
      const label = t.topic || defaultLabel(t.type);
      return `
        <div class="timer-run">
          <div class="what">${esc(label)}</div>
          <div class="badges">
            <span class="pill" style="background:#eff6ff;color:${cat(t.type).color}">${esc(cat(t.type).name)}</span>

            ${t.blockId ? '<span class="pill" style="background:#eff6ff;color:#1d4ed8">From timetable</span>' : ''}
            ${isStudyTimer(t) || t.roundBreak || t.emergency ? `<span class="pill rnd" id="rnd" data-action="rnd-info" style="cursor:pointer">${rndText()}</span>` : ''}
            ${t.justTen ? `<span class="pill ten ${t.tenDone ? 'done' : ''}" id="tenpill">${tenText(t)}</span>` : ''}
          </div>
          <div class="tstage ${t.startedAt || !isStudyTimer(t) ? 'run' : 'pz'} ${anim ? 'go-' + anim : ''}">
            <div class="face main-f">
              <div class="clock ${t.startedAt ? '' : 'paused'}" id="clock">00:00:00</div>
              <div class="remain" id="remain"></div>
              <div class="bar"><i id="tbar" style="width:0%"></i></div>
            </div>
            ${!isStudyTimer(t) ? '' : `<div class="face pause-f" ${t.startedAt ? 'aria-hidden="true"' : ''}>
              <div class="pause-panel ok" id="ppanel">
                <svg class="pp-ring" viewBox="0 0 120 120"><circle class="pp-bg" cx="60" cy="60" r="54"/><circle class="pp-fg" id="pfg" cx="60" cy="60" r="54" stroke-dasharray="339.3" stroke-dashoffset="339.3"/></svg>
                <div class="pp-in"><span class="pp-l">Paused for</span><b id="pclock">${pmm(t.startedAt ? (ui.lastPause || 0) : 0)}</b><span class="pp-s" id="pnote"></span></div>
              </div>
            </div>`}
          </div>
          <div class="timer-actions">
            ${t.startedAt
              ? '<button class="btn big" data-action="pause">Pause</button>'
              : '<button class="btn big primary" data-action="resume">Resume</button>'}
            ${t.mode === 'countdown' ? '<button class="btn big" data-action="extend">+10 min</button>' : ''}
            <button class="btn big primary" data-action="stop">${kindOf(t.type) === 'sleep' ? 'Woke up &amp; save' : 'Stop &amp; save'}</button>
            <button class="btn big danger" data-action="discard">Discard</button>
          </div>
          ${t.justTen && !t.tenDone ? `<div class="note ten-note">Just ${(t.tenSec || 600) / 60} minutes. Stop any time, nothing is lost.</div>` : ''}
          ${isStudyTimer(t) && t.startedAt && ptv().pauseFee > 0 ? `<div class="note pause-cost">${roundNow().k === 1 ? 'Pausing is free in Round 1' : `Pausing costs ${ptv().pauseFee} points per minute (free if you mark it Work, or Washroom up to 4 min)`}</div>` : ''}
          <input type="text" data-bind="run-comment" placeholder="Add a comment (optional)" value="${esc(t.comment)}">
          <div class="timer-extra">
            <button class="linkbtn" data-action="switch-topic">⇄ Switch topic</button>
            ${isStudyTimer(t) && (() => { const a = roundNow(); return !t.roundBreak && !t.emergency; })() ? `<button class="linkbtn" data-action="break-now">☕ ${roundNow().bankOn ? 'Take a break' + (roundNow().bank ? ' (bank ' + Math.floor(roundNow().bank / 60) + ' min)' : '') : roundNow().acc >= ROUND_EARLY ? 'Take the break now (round counts)' : 'Take a break now (minutes kept)'}</button>` : ''}
            ${isStudyTimer(t) && lastRoundOk() ? '<button class="linkbtn" data-action="last-round">🏁 Finish as my last round</button>' : ''}
            ${isStudyTimer(t) && emergencyOk() ? `<button class="linkbtn" data-action="emergency">🚿 ${emLabel()}</button>` : ''}
            ${t.roundBreak && !t.emergency ? '<button class="linkbtn" data-action="break-change">☕ Take a break</button>' : ''}
            ${t.roundBreak && !t.emergency && !roundNow().emUsed ? '<button class="linkbtn" data-action="need-longer">⏱ Need longer? Use emergency break</button>' : ''}
            ${(t.roundBreak || t.emergency) ? '<button class="linkbtn" data-action="skip-break">⏭ Skip break &amp; start studying</button>' : ''}
            ${t.startedAt && !t.backed && elapsedMs(t) < 300000 ? '<span class="late"><span class="note">Started earlier?</span>' + [5, 10, 15].map((m) => `<button data-action="back-start" data-v="${m}">${m} min ago</button>`).join('') + '</span>' : ''}
          </div>
        </div>`;
    }

    return startCardHtml();
  }

  // ---------- the Start a timer card ----------
  const ST_ICONS = {
    study: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v14H5.5A1.5 1.5 0 0 0 4 19.5v-14zM4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3M8.5 8h6"/>',
    break: '<path d="M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9zM16 10h1.5a2 2 0 0 1 0 4H16M8 3v2M11 3v2"/>',
    sleep: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    meals: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2.5 5-2.5 8h2.5v10"/>',
    plan: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>',
    shower: '<path d="M12 3.5c3 3.6 5 6.1 5 8.5a5 5 0 0 1-10 0c0-2.4 2-4.9 5-8.5z"/>',
    workout: '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
    lotus: '<path d="M12 5c2 2.2 3 4.3 3 6.5S14 15 12 16c-2-1-3-2.3-3-4.5S10 7.2 12 5zM4 10c2.5 0 4.5 1 5.5 3M20 10c-2.5 0-4.5 1-5.5 3M6 17c2 1.5 4 2 6 2s4-.5 6-2"/>',
    other: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>'
  };
  const stIcon = (k, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ST_ICONS[k] || ST_ICONS.other}</svg>`;
  function catIconKey(c) {
    if (c.kind === 'study') return 'study'; if (c.kind === 'break') return 'break'; if (c.kind === 'sleep') return 'sleep';
    const n = (c.name || '').toLowerCase();
    return /medit|mindful|breath/.test(n) ? 'lotus' : /meal|food|lunch|dinner|breakfast|eat/.test(n) ? 'meals' : /plan/.test(n) ? 'plan' : /shower|bath/.test(n) ? 'shower' : /workout|gym|exercise|fitness|yoga|run/.test(n) ? 'workout' : 'other';
  }
  const startLabel = () => {
    const f = ui.form, c = cat(f.type), k = c.kind;
    const verb = k === 'study' ? 'Start studying' : k === 'break' ? 'Start break' : k === 'sleep' ? 'Start sleep' : `Start ${(c.name || 'timer').toLowerCase()}`;
    return verb + (f.mode === 'countdown' && f.minutes > 0 ? ` · ${f.minutes} min` : '');
  };
  const stTitle = (k) => (k === 'break' ? ['Taking a break?', 'Add a label if you like, then start the clock'] : k === 'sleep' ? ['Time to rest?', 'Start the clock when you lie down, or log sleep you already had'] : ['What are you working on?', 'Type a topic, or tap a recent one']);
  const stPlaceholder = (k) => (k === 'break' ? 'e.g. Tea, walk, lunch' : k === 'sleep' ? 'e.g. Night sleep, nap' : 'Type a topic or pick a saved one');
  // ---------- topic families: "Percentage", "Percentage v2", "Percentage part 3" belong together (worked out from the name, nothing is merged) ----------
  const FAM_RE = /^(.*?\S)[\s\-\u2013:_]*(?:v|ver|version|#|no\.?|part|pt\.?|set|test|ch|chapter)?[\s.]*\d+[a-z]?\s*$/i;
  function famOfName(name, rec) {
    const n = String(name || '').trim();
    if (rec && rec.family && rec.family.trim()) return { key: rec.family.trim().toLowerCase(), label: rec.family.trim() };
    const m = FAM_RE.exec(n);
    if (m && m[1].length >= 3 && /[a-z]/i.test(m[1])) return { key: m[1].trim().toLowerCase(), label: m[1].trim() };
    return { key: n.toLowerCase(), label: n };
  }
  const famOf = (name) => famOfName(name, live(data.topics).find((x) => x.name.toLowerCase() === String(name || '').toLowerCase()));
  // fold state (open / closed) for groups and cards, remembered on this device
  let foldMem = null;
  const foldAll = () => { if (!foldMem) { try { foldMem = JSON.parse(localStorage.getItem('st-fold') || '{}') || {}; } catch (e) { foldMem = {}; } } return foldMem; };
  const foldGet = (k, def) => { const m = foldAll(); return k in m ? m[k] === 1 : !!def; };
  const foldSet = (k, v) => { foldAll()[k] = v ? 1 : 0; try { localStorage.setItem('st-fold', JSON.stringify(foldMem)); } catch (e) { /* ignore */ } };
  function recentTopics(type) {
    const seen = new Set(), out = [];
    live(data.sessions).filter((s) => s.type === type && (s.topic || '').trim()).sort((x, y) => y.start - x.start).forEach((s) => {
      const k = famOf(s.topic).key; if (!seen.has(k) && out.length < 5) { seen.add(k); out.push(s.topic); } // one chip per family: the version you did last
    });
    return out;
  }
  const stChips = (type) => recentTopics(type).map((t) => `<button class="st-chip" data-action="use-topic" data-v="${esc(t)}"><i style="background:${cat(type).color}"></i>${esc(t)}</button>`).join('');
  // choose a subject before you start: it fans out on click, then suggests which topic of that subject to do next
  function topicRecs(subjectId) {
    const today = todayStr(), sess = live(data.sessions).filter((x) => skind(x) === 'study');
    return live(data.topics).filter((t) => t.subjectId === subjectId && kindOf(t.type) === 'study' && !t.noSuggest).map((t) => {
      const mine = sess.filter((x) => (x.topic || '').toLowerCase() === t.name.toLowerCase()).sort((a, b) => b.start - a.start), last = mine[0];
      const days = last ? Math.max(0, Math.round((parseYmd(today) - parseYmd(last.date)) / 86400000)) : null;
      const todaySec = mine.filter((x) => x.date === today).reduce((n, x) => n + x.seconds, 0), rated = mine.find((x) => x.focus >= 1 && x.focus <= 5), weak = !!rated && rated.focus <= 2;
      let tag = '', cls = '', why, score;
      if (todaySec > 0) { tag = 'Today'; cls = 'g'; why = `Done today · ${short(todaySec)}`; score = -100 + (days || 0); }
      else if (!last) { tag = 'New'; cls = 'b'; why = 'Not studied yet'; score = 6; }
      else { score = days + (weak ? 7 : 0); why = weak ? `Rated ${rated.focus}/5 last time` : days === 0 ? 'Studied earlier today' : days === 1 ? 'Studied yesterday' : `Not studied for ${days} days`; if (weak) { tag = 'Weak'; cls = 'b'; } else if (days >= 3) tag = 'Due'; }
      return { name: t.name, why, tag, cls, score };
    }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }
  function subjBlockHtml() {
    const f = ui.form, subs = live(data.subjects).sort((a, b) => a.name.localeCompare(b.name));
    if (kindOf(f.type) !== 'study' || !subs.length) return '';
    const sel = subs.find((x) => x.id === f.subjectId), anim = f.subjAnim ? ' anim' : ''; f.subjAnim = false;
    const cnt = (id) => live(data.topics).filter((t) => t.subjectId === id && kindOf(t.type) === 'study').length;
    if (!sel) return `<div class="st-sbar-wrap"><button class="st-sbar ${f.subjOpen ? 'on' : ''}" data-action="st-subj-toggle" aria-expanded="${!!f.subjOpen}"><span>＋ Choose a subject <small>(optional)</small></span><i>▼</i></button>
      ${f.subjOpen ? `<div class="st-scards${anim}">${subs.map((x, i) => `<button class="st-scard" style="--c:${x.color};--d:${i * 50}ms" data-action="st-subj-pick" data-id="${x.id}"><b>${esc(x.name)}</b><small>${cnt(x.id)} topic${cnt(x.id) === 1 ? '' : 's'}</small></button>`).join('')}</div>` : ''}</div>`;
    const recs = topicRecs(sel.id), cur = (f.topic || '').toLowerCase();
    return `<div class="st-sbar-wrap"><div class="st-ssel"><span class="st-stag" style="--c:${sel.color}"><i></i>${esc(sel.name)}<button data-action="st-subj-clear" aria-label="Change subject">✕</button></span><small class="note">tap ✕ to change</small></div>
      <div class="st-recs${anim}">${recs.length ? '<div class="st-rlbl">Recommended</div>' : ''}${recs.slice(0, 5).map((r, i) => `<button class="st-rec ${i === 0 ? 'top' : ''} ${cur === r.name.toLowerCase() ? 'on' : ''}" style="--d:${i * 55}ms" data-action="use-topic" data-v="${esc(r.name)}"><span><b>${esc(r.name)}</b><small>${i === 0 && r.score > -50 ? '⭐ Best next pick · ' : ''}${esc(r.why)}</small></span>${r.tag ? `<span class="tag ${r.cls}">${r.tag}</span>` : ''}</button>`).join('')}
      ${recs.length > 5 ? `<div class="note" style="margin-top:6px">+ ${recs.length - 5} more: type to search</div>` : ''}${!recs.length ? '<div class="note">No topics in this subject yet. Type a name and it will be added here.</div>' : ''}</div></div>`;
  }
  function startCardHtml() {
    const f = ui.form, fk = kindOf(f.type), topics = live(data.topics).filter((x) => x.type === f.type), presets = live(data.presets), [h, sub] = stTitle(fk);
    return `
      <div id="startcard" class="startcard ${f.mode === 'countdown' ? 'cd' : ''}">
        <div class="st-glow"></div>
        ${ytPillHtml()}<h2 id="st-title">${h}</h2><div class="note" id="st-sub">${sub}</div>
        <div class="st-bar"><span class="st-s">${stIcon('search', 22)}</span>
          <input type="text" id="f-topic" list="topic-list" data-bind="f-topic" data-change="f-topic-change" autocomplete="off" placeholder="${stPlaceholder(fk)}" value="${esc(f.topic)}">
          <kbd>↵ Start</kbd></div>
        <datalist id="topic-list">${topics.map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist>
        <div class="st-chips" id="st-recent">${stChips(f.type)}</div>
        <div id="st-subj">${subjBlockHtml()}</div>
        <div class="st-lbl">Activity</div>
        <div class="st-tiles">${cats().map((x) => `<button class="st-tile ${f.type === x.id ? 'on' : ''}" data-action="set-type" data-v="${esc(x.id)}" style="--c:${x.color}"><span class="ic">${stIcon(catIconKey(x))}</span><span class="nm">${esc(x.name)}</span></button>`).join('')}</div>
        <div class="st-row">
          <div><div class="st-lbl">Timer</div>
            <div class="st-modes"><div class="seg">
              <button class="${f.mode === 'stopwatch' ? 'on' : ''}" data-action="set-mode" data-v="stopwatch">Stopwatch</button>
              <button class="${f.mode === 'countdown' ? 'on' : ''}" data-action="set-mode" data-v="countdown">Countdown</button></div>
              <span class="st-step"><button data-action="f-min-step" data-v="-5" aria-label="5 minutes less">−</button><input type="number" min="1" max="600" data-bind="f-minutes" value="${f.minutes}" aria-label="Minutes"><span>min</span><button data-action="f-min-step" data-v="5" aria-label="5 minutes more">+</button></span></div></div>
        </div>
        ${presets.length ? `<div class="st-lbl">Presets</div><div class="st-pre">${presets.map((p) => `<button class="st-pr" data-action="use-preset" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>` : ''}
        <div class="st-go"><button class="st-start" data-action="start">${stIcon('play', 20)}<span id="st-start-t">${esc(startLabel())}</span></button>
          ${fk === 'study' ? `<button class="st-ten" data-action="start-ten" title="Start now with no pressure: stop any time, and reaching 5 minutes earns a bonus">⚡ Just 5 minutes</button>` : ''}
          <button class="st-ghost" data-action="go-sleep">${stIcon('sleep', 18)}Going to sleep</button></div>
        <div class="st-foot"><button class="linkbtn" data-action="sleep-log">Log sleep</button></div>
      </div>`;
  }
  // update the start card in place so the changes animate instead of the card being redrawn
  function syncStartCard() {
    const root = $('#startcard'); if (!root) { render(); return; }
    const f = ui.form, fk = kindOf(f.type), [h, sub] = stTitle(fk);
    $$('.st-tile', root).forEach((b) => b.classList.toggle('on', b.dataset.v === f.type));
    $$('.st-modes .seg button', root).forEach((b) => b.classList.toggle('on', b.dataset.v === f.mode));
    root.classList.toggle('cd', f.mode === 'countdown');
    $('#st-title', root).textContent = h; $('#st-sub', root).textContent = sub;
    const inp = $('#f-topic', root); inp.placeholder = stPlaceholder(fk); if (inp.value !== f.topic) inp.value = f.topic;
    const mi = $('[data-bind=f-minutes]', root); if (mi && +mi.value !== f.minutes) mi.value = f.minutes;
    $('#st-start-t', root).textContent = startLabel();
    const rc = $('#st-recent', root); rc.classList.remove('swap'); void rc.offsetWidth; rc.innerHTML = stChips(f.type); rc.classList.add('swap');
    $('#topic-list', root).innerHTML = live(data.topics).filter((x) => x.type === f.type).map((x) => `<option value="${esc(x.name)}"></option>`).join('');
    const sj = $('#st-subj', root); if (sj) sj.innerHTML = subjBlockHtml();
  }

  function logTable(list, ds) {
    const gaps = ds ? ds.gaps : [];
    if (!list.length && !gaps.length) return `<div class="empty"><b>Nothing logged yet</b>Start the timer above, or add an entry manually.</div>`;
    const rows = [...list.map((s) => ({ t: s.start, s })), ...gaps.map((g) => ({ t: g.s, g }))].sort((x, y) => x.t - y.t);
    let n = 0;
    const body = rows.map((r) => {
      if (r.g) {
        const g = r.g, auto = g.kind === 'break';
        return `
            <tr class="gap-row">
              <td class="num"></td>
              <td><div class="topic-cell"><span class="tdot" style="background:${auto ? KIND_COLOR.break : '#cbd5e1'}"></span>${auto ? 'Gap, counted as break' : 'Untracked'} <span class="note" style="margin-left:6px">${fmtTime(g.s)}–${fmtTime(g.e)}</span></div></td>
              <td>${fmtTime(g.s)}</td>
              <td></td>
              <td class="dur">${hms(g.sec)}</td>
              <td class="cmt"></td>
              <td class="act">
                ${auto ? '' : `<button class="btn sm" data-action="gap-break" data-s="${g.s}" data-e="${g.e}">Count as break</button>`}
                <button class="btn sm" data-action="gap-label" data-s="${g.s}" data-e="${g.e}">Label</button>
              </td>
            </tr>`;
      }
      const s = r.s;
      return `
            <tr>
              <td class="num">${++n}</td>
              <td><div class="topic-cell">${typeDot(s.type)}${esc(s.topic)}${s.focus ? `<span class="ftag" title="Focus ${s.focus} of 5">★${s.focus}</span>` : ''}</div></td>
              <td>${fmtTime(s.start)}</td>
              <td class="dur">${hms(s.seconds)}</td>
              <td class="cmt" title="${esc(s.comment)}">${esc(s.comment)}</td>
              <td class="act">
                <button class="btn sm" data-action="entry-edit" data-id="${s.id}">Edit</button>
                <button class="btn sm danger" data-action="entry-del" data-id="${s.id}">Delete</button>
              </td>
            </tr>`;
    }).join('');
    return `
      <div class="tbl-scroll"><table class="tbl">
        <thead><tr><th>#</th><th>Topic</th><th>Time</th><th>Duration</th><th>Comment</th><th></th></tr></thead>
        <tbody>${body}
        </tbody>
      </table></div>`;
  }

  function chev(dir) {
    return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
  }

  // ---------- entry modal (add / edit) ----------
  function entryModal(existing, pre) {
    const s = existing || Object.assign({
      type: 'study', topic: '', priority: 'medium', seconds: 1800, comment: '',
      start: (() => { const n = new Date(); const base = parseYmd(ui.date); base.setHours(n.getHours(), n.getMinutes(), 0, 0); return base.getTime(); })()
    }, pre || {});
    const startD = new Date(s.start);
    const body = `
      <div class="field"><label>Activity</label>
        <select id="m-type">${optHtml(s.type)}</select></div>
      <div class="field"><label>Topic</label>
        <input type="text" id="m-topic" list="m-topics" value="${esc(s.topic || '')}" placeholder="Topic or label" autocomplete="off">
        <datalist id="m-topics">${live(data.topics).map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist></div>
      <div class="row">
        <div class="field grow"><label>Date</label><input type="date" id="m-date" data-bind="m-calc" value="${ymd(startD)}"></div>
        <div class="field grow"><label>Start time</label><input type="time" id="m-time" data-bind="m-calc" value="${pad(startD.getHours())}:${pad(startD.getMinutes())}"></div>
      </div>
      <div class="row">
        <div class="field grow"><label>Hours</label><input type="number" id="m-h" data-bind="m-calc" min="0" max="23" value="${Math.floor(s.seconds / 3600)}"></div>
        <div class="field grow"><label>Minutes</label><input type="number" id="m-min" data-bind="m-calc" min="0" max="59" value="${Math.floor(s.seconds % 3600 / 60)}"></div>
      </div>
      <div class="row tight" style="margin:-4px 0 6px">
        <button class="btn sm" type="button" data-action="m-finished" title="Sets the start time to the current time minus the duration above">Set start = now − duration</button>
        <button class="btn sm" type="button" data-action="m-startnow">Set start = now</button>
      </div>
      <div class="note" id="m-end" style="margin-bottom:14px"></div>
      <div class="field"><label>Comment</label><input type="text" id="m-comment" value="${esc(s.comment)}" placeholder="Optional"></div>
      <div class="field"><label>Focus (optional)</label><select id="m-focus"><option value="">Not rated</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${s.focus === n ? 'selected' : ''}>${n} · ${FOCUS_WORDS[n - 1]}</option>`).join('')}</select></div>
      ${existing && existing.blockId ? linkNote(existing) : ''}
      ${existing ? `<button class="btn danger sm" data-action="entry-del-modal" data-id="${existing.id}">Delete this entry</button>` : ''}`;
    openModal(existing ? 'Edit entry' : 'Add entry', body, () => {
      const type = $('#m-type').value;
      const secs = (parseInt($('#m-h').value, 10) || 0) * 3600 + (parseInt($('#m-min').value, 10) || 0) * 60;
      if (secs < 60) { toast('Enter a duration of at least 1 minute'); return false; }
      const date = $('#m-date').value || ui.date;
      const [hh, mm] = ($('#m-time').value || '00:00').split(':').map(Number);
      const day = parseYmd(date); day.setHours(hh, mm, 0, 0);
      const topic = $('#m-topic').value.trim() || defaultLabel(type);
      const prio = (existing && existing.priority) || 'medium';
      const rec = existing || { id: uid() };
      Object.assign(rec, { date: sessionDate(type, day.getTime(), secs), start: day.getTime(), seconds: secs, topic, type, priority: prio, comment: $('#m-comment').value.trim() });
      { const fv = parseInt($('#m-focus').value, 10); if (fv >= 1 && fv <= 5) rec.focus = fv; else delete rec.focus; }
      touch(rec);
      if (!existing) { data.sessions.push(rec); offerBlockMatch(rec); }
      if ($('#m-topic').value.trim()) ensureTopic($('#m-topic').value, type, prio);
      ui.date = rec.date;
      persist(true); render();
    });
    updateEnd();
  }

  // =====================================================================
  //  PROGRESS PAGE
  // =====================================================================
  function rangeOf() {
    const p = ui.prog;
    if (p.mode === 'week') {
      const a = parseYmd(p.anchor), dow = (a.getDay() + 6) % 7; // Monday = 0
      const from = addDays(p.anchor, -dow), to = addDays(from, 6);
      return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
    }
    if (p.mode === 'month') {
      const [y, m] = p.month.split('-').map(Number);
      const from = `${y}-${pad(m)}-01`, to = ymd(new Date(y, m, 0));
      return { from, to, label: new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) };
    }
    let from = p.from, to = p.to;
    if (from > to) [from, to] = [to, from];
    return { from, to, label: `${fmtShort(from)} – ${fmtShort(to)}` };
  }
  const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000) + 1;

  // =====================================================================
  //  PROGRESS PAGE PIECES (hero, goal chart, trend, subject balance, pauses & focus, consistency, points, records)
  // =====================================================================
  // charts are drawn at the width they will really have, so text and bars keep their normal size on a wide screen
  function chartW() { const w = window.innerWidth, m = w <= 760 ? w - 60 : w - 232 - 96; return Math.max(300, Math.min(1500, Math.round(m))); }
  const FOCUS_NAMES = ['Scattered', 'Distracted', 'Okay', 'Focused', 'Deep focus'];
  const studyDayMap = () => { const m = {}; live(data.sessions).forEach((s) => { if (skind(s) === 'study') m[sdate(s)] = (m[sdate(s)] || 0) + s.seconds; }); return m; };
  const sumDays = (m, from, n) => { let t = 0; for (let i = 0; i < n; i++) t += m[addDays(from, i)] || 0; return t; };
  // Goal history: a new goal starts on a date and never touches earlier days. goalPlan = [{from, min, boost}], '' = the goal before the first change.
  const goalEntry = (d) => { const gp = (data.settings.goalPlan || []).filter((e) => e && e.from <= d).sort((a, b) => (a.from < b.from ? -1 : 1)); return gp.length ? gp[gp.length - 1] : null; };
  const goalMinOn = (d) => { const e = goalEntry(d); return e ? e.min : (data.settings.dailyGoalMin || 0); };
  const goalSecOn = (d) => goalMinOn(d) * 60;
  const goalBoostOn = (d) => { const e = goalEntry(d); return e && e.from ? Math.max(0, e.boost || 0) : 0; };
  const refreshGoal = () => { if ((data.settings.goalPlan || []).length) data.settings.dailyGoalMin = goalMinOn(todayStr()); }; // dailyGoalMin always means the goal of today
  function goalModal(min) {
    const tm = addDays(todayStr(), 1);
    openModal('New study goal', `
      <p class="note" style="margin-bottom:12px">Your old goal stays on every earlier day, so past points, penalties and charts do not change. The new goal starts on the date you pick.</p>
      <div class="row">
        <div class="field grow"><label>New daily goal (minutes)</label><input type="number" id="g-min" min="0" max="1440" step="15" value="${min}"></div>
        <div class="field grow"><label>Starts on</label><input type="date" id="g-from" min="${tm}" value="${tm}"></div>
      </div>
      <div class="field"><label>Points boost on those days (%)</label><input type="number" id="g-boost" min="0" max="100" step="5" value="10">
        <div class="note" style="margin-top:6px">Study points and the daily-goal bonus are raised by this percent on every day this goal applies. 0 = no boost.</div></div>`,
    () => {
      const m = Math.max(0, Math.min(1440, parseInt($('#g-min').value, 10) || 0)), from = $('#g-from').value, boost = Math.max(0, Math.min(100, parseInt($('#g-boost').value, 10) || 0));
      if (!from || from < tm) { toast('Pick tomorrow or a later date'); return false; }
      const gp = (data.settings.goalPlan || []).slice();
      if (!gp.length) gp.push({ from: '', min: data.settings.dailyGoalMin, boost: 0 });
      data.settings.goalPlan = gp.filter((e) => e.from !== from).concat([{ from, min: m, boost }]);
      touch(data.settings); persist(true); render(); toast(`New goal ${short(m * 60)} from ${fmtShort(from)}${boost ? `, +${boost}% points` : ''}`);
    }, 'Save goal');
  }
  function goalListHtml() {
    const gp = (data.settings.goalPlan || []).filter((e) => e.from).sort((a, b) => (a.from < b.from ? -1 : 1)), td = todayStr();
    if (!gp.length) return '<p class="note" style="margin-top:6px">Changing the goal asks you when it should start, so earlier days keep theirs.</p>';
    return `<div class="note" style="margin-top:8px">Goal changes:</div>${gp.map((e) => `<div class="list-row"><div class="grow"><div class="nm">${short(e.min * 60)} a day${e.boost ? ` · +${e.boost}% points` : ''}</div><div class="meta">${e.from > td ? 'starts' : 'since'} ${fmtLong(e.from)}</div></div>${e.from > td ? `<button class="btn sm danger" data-action="goal-del" data-from="${e.from}">Remove</button>` : ''}</div>`).join('')}`;
  }
  const dailyGoalSec = () => (data.settings.dailyGoalMin || 0) * 60;
  const subjLookup = () => {
    const tmap = new Map(live(data.topics).map((t) => [t.name.toLowerCase(), t])), smap = new Map(live(data.subjects).map((s) => [s.id, s]));
    return (s) => { const t = tmap.get((s.topic || '').toLowerCase()), sub = t && t.subjectId ? smap.get(t.subjectId) : null; return sub ? { id: sub.id, name: sub.name, color: sub.color } : { id: '_none', name: 'No subject', color: '#cbd5e1' }; };
  };

  function progHero(r, m, nDays, elapsed) {
    const goal = dailyGoalSec(), today = progToday(), mode = ui.prog.mode, partial = elapsed < nDays;
    const cur = sumDays(m, r.from, elapsed), prev = sumDays(m, addDays(r.from, -nDays), elapsed), dl = cur - prev;
    const vs = mode === 'week' ? 'last week' : mode === 'month' ? 'last month' : 'the period before';
    let cls = 'flat', verdict;
    if (!cur && !prev) verdict = 'Nothing logged yet in this period';
    else if (!prev) { cls = 'up'; verdict = `Nothing from ${vs} to compare with`; }
    else { const pc = dl / prev * 100; cls = pc >= 10 ? 'up' : pc <= -10 ? 'down' : 'flat'; verdict = (pc >= 10 ? '▲ Stronger than ' : pc <= -10 ? '▼ Lighter than ' : '● About the same as ') + vs; }
    let hit = 0, counted = 0, active = 0, best = null; const dots = [];
    for (let i = 0; i < nDays; i++) {
      const d = addDays(r.from, i), sec = m[d] || 0, rest = isRest(d), fut = d > today;
      if (!fut && !rest) { counted++; if (goalSecOn(d) && sec >= goalSecOn(d)) hit++; }
      if (sec > 0) { active++; if (!best || sec > best.sec) best = { d, sec }; }
      dots.push(`<i class="${fut ? 'f' : rest ? 'r' : goalSecOn(d) && sec >= goalSecOn(d) ? 'h' : sec > 0 ? 'p' : ''}" title="${esc(fmtShort(d))}: ${fut ? 'upcoming' : rest ? 'rest day' : sec ? short(sec) : 'nothing'}"></i>`);
    }
    return `<div class="card pg-hero">
      <div class="pg-top"><div><div class="sm-big">${cur ? short(cur) : '–'}</div><div class="sm-sub">studied ${partial ? 'so far' : 'in this period'}${prev ? ` · ${short(Math.abs(dl))} ${dl >= 0 ? 'more' : 'less'} than ${vs}${partial ? ' (same number of days)' : ''}` : ''}</div></div>
        <span class="pg-verdict ${cls}">${verdict}</span></div>
      <div class="pg-stats">
        <div><b>${short(cur / Math.max(1, elapsed))}</b><span>daily average</span></div>
        <div><b>${active}<small> / ${nDays}</small></b><span>days studied</span></div>
        <div><b>${goal ? `${hit}<small> / ${counted}</small>` : '–'}</b><span>days goal reached</span></div>
        <div><b>${best ? short(best.sec) : '–'}</b><span>${best ? 'best · ' + esc(fmtShort(best.d)) : 'best day'}</span></div>
      </div>
      ${nDays <= 31 ? `<div class="pg-dots" aria-label="Goal reached on green days">${dots.join('')}</div><div class="pg-key"><span><i class="h"></i>goal reached</span><span><i class="p"></i>some study</span><span><i></i>none</span><span><i class="r"></i>rest</span></div>` : ''}
    </div>`;
  }

  // study hours per day (or per week for long ranges) with the daily goal drawn on it
  function goalChart(r, m, nDays) {
    const goal = dailyGoalSec(), today = progToday(), weekly = nDays > 62, rest = data.settings.restPerWeek || 0, buckets = [];
    if (!weekly) for (let i = 0; i < nDays; i++) { const d = addDays(r.from, i); buckets.push({ label: String(parseYmd(d).getDate()), tip: fmtShort(d), sec: m[d] || 0, goal: goalSecOn(d), rest: isRest(d), fut: d > today }); }
    else { let cur = r.from; while (cur <= r.to) { const end = addDays(cur, 6) > r.to ? r.to : addDays(cur, 6); let sec = 0; for (let d = cur; d <= end; d = addDays(d, 1)) sec += m[d] || 0; buckets.push({ label: fmtShort(cur), tip: `${fmtShort(cur)} – ${fmtShort(end)}`, sec, goal: goal * Math.max(1, Math.min(7, daysBetween(cur, end)) - (daysBetween(cur, end) >= 7 ? rest : 0)), rest: false, fut: cur > today }); cur = addDays(end, 1); } }
    const narrow = window.innerWidth <= 760, W = chartW(), H = narrow ? 230 : 250, L = narrow ? 40 : 46, R = 6, T = 12, B = 28, iw = W - L - R, ih = H - T - B;
    const varies = new Set(buckets.map((b) => b.goal)).size > 1, maxH = Math.max(1, ...buckets.map((b) => Math.max(b.sec, b.goal) / 3600)), top = Math.ceil(maxH * 1.04);
    const slot = iw / buckets.length, bw = Math.min(36, Math.max(3, slot * .64)), y = (h) => T + ih - (h / top) * ih;
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = top * i / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${+v.toFixed(2)}h</text>`; }
    const every = Math.ceil(buckets.length / Math.max(5, Math.floor(iw / 44)));
    buckets.forEach((b, i) => {
      const x = L + slot * i + (slot - bw) / 2, h = b.sec / 3600, ok = b.goal && b.sec >= b.goal;
      const tip = `${b.tip}: ${b.sec ? short(b.sec) : b.rest ? 'rest day' : 'nothing logged'}${b.goal ? ` · goal ${short(b.goal)}${ok ? ' ✓' : ''}` : ''}`;
      if (h > 0) g += `<rect x="${x}" y="${y(h)}" width="${bw}" height="${Math.max(1, y(0) - y(h))}" rx="3" fill="${ok ? '#16a34a' : '#2563eb'}" opacity="${b.fut ? .35 : 1}"><title>${esc(tip)}</title></rect>`;
      else g += `<rect x="${x}" y="${y(0) - 2}" width="${bw}" height="2" fill="${b.rest ? '#a5b4fc' : '#e2e8f0'}"><title>${esc(tip)}</title></rect>`;
      if ((weekly || varies) && b.goal) g += `<line x1="${x - 2}" x2="${x + bw + 2}" y1="${y(b.goal / 3600)}" y2="${y(b.goal / 3600)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 3"/>`;
      if (i % every === 0) g += `<text x="${x + bw / 2}" y="${H - 9}" text-anchor="middle" font-size="11" fill="#64748b">${esc(b.label)}</text>`;
    });
    if (!weekly && goal && !varies) g += `<line x1="${L}" x2="${W - R}" y1="${y(goal / 3600)}" y2="${y(goal / 3600)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 4"/><text x="${W - R}" y="${y(goal / 3600) - 5}" text-anchor="end" font-size="11" font-weight="700" fill="#d97706">goal ${short(goal)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Study per ${weekly ? 'week' : 'day'} against your goal">${g}</svg>`;
  }

  // the last 12 weeks of study, whatever range is selected above
  function trendCard(m) {
    const ws = weekStart(todayStr()), N = 12, rows = [];
    for (let i = N - 1; i >= 0; i--) { const a = addDays(ws, -7 * i); rows.push({ a, sec: sumDays(m, a, 7), cur: i === 0 }); }
    if (!rows.some((x) => x.sec)) return '';
    const done = rows.filter((x) => !x.cur), avg = done.length ? done.reduce((n, x) => n + x.sec, 0) / done.length : 0;
    const wkGoal = dailyGoalSec() * Math.max(1, 7 - (data.settings.restPerWeek || 0));
    const last4 = done.slice(-4), prev4 = done.slice(-8, -4), a4 = last4.length ? last4.reduce((n, x) => n + x.sec, 0) / last4.length : 0, p4 = prev4.length ? prev4.reduce((n, x) => n + x.sec, 0) / prev4.length : 0;
    const bestW = rows.reduce((b, x) => (x.sec > b.sec ? x : b), rows[0]);
    const narrow = window.innerWidth <= 760, W = chartW(), H = 210, L = narrow ? 40 : 46, R = 6, T = 20, B = 26, iw = W - L - R, ih = H - T - B;
    const top = Math.ceil(Math.max(1, ...rows.map((x) => x.sec / 3600), wkGoal / 3600) * 1.08), y = (h) => T + ih - (h / top) * ih, slot = iw / N, bw = Math.min(40, slot * .66);
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = top * i / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${Math.round(v)}h</text>`; }
    rows.forEach((x, i) => {
      const xx = L + slot * i + (slot - bw) / 2, h = x.sec / 3600;
      if (h > 0) g += `<rect x="${xx}" y="${y(h)}" width="${bw}" height="${Math.max(1, y(0) - y(h))}" rx="4" fill="#2563eb" opacity="${x.cur ? .45 : 1}"><title>${esc(fmtShort(x.a))}: ${short(x.sec)}${x.cur ? ' (this week so far)' : ''}</title></rect><text x="${xx + bw / 2}" y="${y(h) - 5}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#334155">${+h.toFixed(1)}</text>`;
      else g += `<rect x="${xx}" y="${y(0) - 2}" width="${bw}" height="2" fill="#e2e8f0"/>`;
      if (i % (narrow ? 2 : 1) === 0 || i === N - 1) g += `<text x="${xx + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748b">${esc(fmtShort(x.a))}</text>`;
    });
    if (wkGoal) g += `<line x1="${L}" x2="${W - R}" y1="${y(wkGoal / 3600)}" y2="${y(wkGoal / 3600)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 4"/>`;
    if (avg) g += `<line x1="${L}" x2="${W - R}" y1="${y(avg / 3600)}" y2="${y(avg / 3600)}" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="2 4"/>`;
    const dT = a4 - p4;
    return `<div class="card"><h2>12-week trend <small>study hours per week</small></h2>
      <div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Study hours for each of the last 12 weeks">${g}</svg></div>
      <div class="legend"><span><span class="tdot" style="background:#2563eb"></span>Week</span>${wkGoal ? '<span><span class="tdot" style="background:#f59e0b"></span>Weekly goal</span>' : ''}<span><span class="tdot" style="background:#16a34a"></span>Average ${short(avg)}</span></div>
      <div class="sm-chips" style="margin-top:12px"><span>📊 Last 4 weeks <b>${short(a4)}</b> a week</span>${prev4.length ? `<span class="${dT >= 0 ? 'good' : 'bad'}">${dT >= 0 ? '▲' : '▼'} <b>${short(Math.abs(dT))}</b> ${dT >= 0 ? 'more' : 'less'} than the 4 before</span>` : ''}<span>🏆 Best week <b>${short(bestW.sec)}</b> <small>${esc(fmtShort(bestW.a))}</small></span></div></div>`;
  }

  function subjectBalanceCard(r, m, nDays, elapsed) {
    const subjOf = subjLookup(), today = progToday(), subs = live(data.subjects);
    const study = live(data.sessions).filter((s) => skind(s) === 'study');
    if (!study.length) return '';
    const st = new Map(), get = (sj) => { let e = st.get(sj.id); if (!e) st.set(sj.id, e = { ...sj, sec: 0, prev: 0, days: new Set(), last: '', wk: {} }); return e; };
    const pFrom = addDays(r.from, -nDays), pTo = addDays(pFrom, elapsed - 1), w0 = addDays(weekStart(today), -49);
    study.forEach((s) => {
      const e = get(subjOf(s));
      if (sdate(s) > e.last) e.last = sdate(s);
      if (sdate(s) >= r.from && sdate(s) <= r.to) { e.sec += s.seconds; e.days.add(sdate(s)); }
      if (sdate(s) >= pFrom && sdate(s) <= pTo) e.prev += s.seconds;
      if (sdate(s) >= w0) { const w = weekStart(sdate(s)); e.wk[w] = (e.wk[w] || 0) + s.seconds; }
    });
    subs.forEach((s) => { if (!s.noWeekly && live(data.topics).some((t) => t.subjectId === s.id)) get({ id: s.id, name: s.name, color: s.color }); });
    const rows = [...st.values()].filter((e) => e.sec > 0 || e.prev > 0 || e.id !== '_none').sort((a, b) => (a.id === '_none') - (b.id === '_none') || b.sec - a.sec || b.last.localeCompare(a.last));
    const total = rows.reduce((n, e) => n + e.sec, 0), max = Math.max(1, ...rows.map((e) => e.sec));
    const ago = (e) => { if (!e.last) return '<em class="pg-ago bad">never studied</em>'; const n = daysBetween(e.last, today) - 1; return n <= 0 ? '<em class="pg-ago ok">today</em>' : `<em class="pg-ago ${n >= 3 ? 'bad' : ''}">${n} ${n === 1 ? 'day' : 'days'} ago</em>`; };
    const list = rows.map((e) => { const d = e.sec - e.prev;
      return `<div class="pg-sr"><div class="nm"><span class="tdot" style="background:${e.color}"></span><span class="t" title="${esc(e.name)}">${esc(e.name)}</span></div>
        <div class="bar"><i style="width:${e.sec / max * 100}%;background:${e.color}"></i></div>
        <div class="val">${e.sec ? short(e.sec) : '–'}<small>${total && e.sec ? Math.round(e.sec / total * 100) + '%' : ''}</small></div>
        <div class="pg-dl ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d === 0 ? '–' : (d > 0 ? '▲ ' : '▼ ') + short(Math.abs(d))}</div>
        <div class="pg-ag">${ago(e)}</div></div>`; }).join('');
    const stale = rows.filter((e) => e.id !== '_none' && (!e.last || daysBetween(e.last, today) - 1 >= 3) && !(subs.find((s) => s.id === e.id) || {}).noWeekly);
    // 8 weeks, stacked by subject
    const weeks = []; for (let i = 7; i >= 0; i--) weeks.push(addDays(weekStart(today), -7 * i));
    const colTot = weeks.map((w) => rows.reduce((n, e) => n + (e.wk[w] || 0), 0));
    let chart = '';
    if (colTot.some(Boolean)) {
      const narrow = window.innerWidth <= 760, W = chartW(), H = 200, L = narrow ? 40 : 46, R = 6, T = 10, B = 26, iw = W - L - R, ih = H - T - B, top = Math.ceil(Math.max(1, ...colTot.map((x) => x / 3600)) * 1.05), y = (h) => T + ih - (h / top) * ih, slot = iw / weeks.length, bw = Math.min(46, slot * .66);
      let g = '';
      for (let i = 0; i <= 4; i++) { const v = top * i / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${Math.round(v)}h</text>`; }
      weeks.forEach((w, i) => { const xx = L + slot * i + (slot - bw) / 2; let acc = 0;
        rows.forEach((e) => { const h = (e.wk[w] || 0) / 3600; if (h <= 0) return; g += `<rect x="${xx}" y="${y(acc + h)}" width="${bw}" height="${Math.max(1, y(acc) - y(acc + h))}" fill="${e.color}"><title>${esc(e.name)} · ${esc(fmtShort(w))}: ${short(e.wk[w])}</title></rect>`; acc += h; });
        if (!acc) g += `<rect x="${xx}" y="${y(0) - 2}" width="${bw}" height="2" fill="#e2e8f0"/>`;
        g += `<text x="${xx + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748b">${esc(fmtShort(w))}</text>`; });
      chart = `<div class="pg-sub">Last 8 weeks, by subject</div><div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly study split by subject">${g}</svg></div>`;
    }
    return `<div class="card"><h2>Subject balance <small>this range vs the one before</small></h2>
      ${list ? `<div class="pg-srh"><span></span><span></span><span>Time</span><span>Change</span><span>Last studied</span></div>${list}` : ''}
      ${stale.length ? `<div class="sm-miss" style="margin-top:12px"><span>Not studied for 3+ days</span>${stale.map((e) => `<b>${esc(e.name)}</b>`).join('')}</div>` : ''}
      ${chart}</div>`;
  }

  function pauseCard(r) {
    const ps = live(data.pauses).filter((p) => p.date >= r.from && p.date <= r.to);
    const ss = live(data.sessions).filter((s) => sdate(s) >= r.from && sdate(s) <= r.to && skind(s) === 'study' && s.pausedSec !== undefined);
    const rated = live(data.sessions).filter((s) => sdate(s) >= r.from && sdate(s) <= r.to && isWork(s) && s.focus >= 1 && s.focus <= 5);
    if (!ps.length && !ss.length && !rated.length) return '';
    const net = ss.reduce((n, s) => n + s.seconds, 0), pz = ss.reduce((n, s) => n + (s.pausedSec || 0), 0), score = net + pz ? Math.round(net / (net + pz) * 100) : null;
    const by = {}; ps.forEach((p) => { const k = p.reason || 'none'; (by[k] = by[k] || { sec: 0, n: 0 }); by[k].sec += p.seconds; by[k].n++; });
    const rows = Object.entries(by).sort((x, y) => y[1].sec - x[1].sec), top = rows.length ? rows[0][1].sec : 1;
    const label = (k) => { const f = PAUSE_REASONS.find((x) => x[0] === k); return f ? `${f[1]} ${f[2]}` : 'No reason given'; };
    const avgF = rated.length ? rated.reduce((n, s) => n + s.focus, 0) / rated.length : 0;
    const dist = [1, 2, 3, 4, 5].map((v) => rated.filter((s) => s.focus === v).length), dmax = Math.max(1, ...dist);
    const parts = [['Morning', 5, 12], ['Afternoon', 12, 17], ['Evening', 17, 21], ['Night', 21, 29]];
    const hourOf = (s) => { const h = new Date(s.start).getHours(); return h < 5 ? h + 24 : h; };
    const tod = parts.map(([n, a, b]) => { const l = rated.filter((s) => { const h = hourOf(s); return h >= a && h < b; }); return { n, c: l.length, avg: l.length ? l.reduce((x, s) => x + s.focus, 0) / l.length : 0 }; });
    const bestT = tod.filter((x) => x.c >= 2).sort((a, b) => b.avg - a.avg)[0];
    // last 6 weeks
    const ws = weekStart(todayStr()), wk = [];
    for (let i = 5; i >= 0; i--) {
      const a = addDays(ws, -7 * i), b = addDays(a, 6), sl = live(data.sessions).filter((s) => sdate(s) >= a && sdate(s) <= b);
      const rt = sl.filter((s) => isWork(s) && s.focus >= 1 && s.focus <= 5), pw = sl.filter((s) => skind(s) === 'study' && s.pausedSec !== undefined);
      const n2 = pw.reduce((n, s) => n + s.seconds, 0), p2 = pw.reduce((n, s) => n + (s.pausedSec || 0), 0);
      wk.push({ a, f: rt.length ? rt.reduce((n, s) => n + s.focus, 0) / rt.length : 0, sc: n2 + p2 ? Math.round(n2 / (n2 + p2) * 100) : null, np: live(data.pauses).filter((p) => p.date >= a && p.date <= b).length });
    }
    const wkHas = wk.some((x) => x.f || x.sc !== null);
    return `<div class="card pz-card"><h2>Pauses & focus <small>how well your study time held up</small></h2>
      <div class="pz-top"><div class="pz-score"><b>${score === null ? '–' : score + '%'}</b><span>focus score · time studying</span></div>
        <div class="pz-n"><b>${avgF ? avgF.toFixed(1) + '<small> / 5</small>' : '–'}</b><span>average focus rating${rated.length ? ' · ' + rated.length + ' rated' : ''}</span></div>
        <div class="pz-n"><b>${ps.length}</b><span>${ps.length === 1 ? 'pause' : 'pauses'}</span></div>
        <div class="pz-n"><b>${ps.length ? short(ps.reduce((n, p) => n + p.seconds, 0)) : '–'}</b><span>paused in total</span></div>
        <div class="pz-n"><b>${ps.length ? short(Math.round(ps.reduce((n, p) => n + p.seconds, 0) / ps.length)) : '–'}</b><span>average pause</span></div></div>
      ${rated.length ? `<div class="pg-sub">Focus ratings</div><div class="pg-fd">${dist.map((c, i) => `<div><span class="pg-fb"><i style="height:${Math.max(c ? 8 : 2, c / dmax * 100)}%"></i></span><b>${c}</b><small>${FOCUS_NAMES[i]}</small></div>`).join('')}</div>
        ${bestT ? `<div class="sm-chips"><span>⭐ You focus best in the <b>${bestT.n.toLowerCase()}</b> <small>(${bestT.avg.toFixed(1)} / 5)</small></span></div>` : ''}` : '<p class="note">Rate a session after it finishes and your focus pattern appears here.</p>'}
      ${rows.length ? `<div class="pg-sub">Why you paused</div><div class="pz-rows">${rows.map(([k, v], i) => `<div class="pz-row"><span class="pz-l">${label(k)}</span><div class="pz-bar"><i style="width:${Math.max(4, v.sec / top * 100)}%;animation-delay:${i * 70}ms"></i></div><span class="pz-v">${short(v.sec)} · ${v.n}×</span></div>`).join('')}</div>` : (ss.length ? '<p class="note">No pauses of a minute or more in this period.</p>' : '')}
      ${wkHas ? `<div class="pg-sub">Last 6 weeks</div><div class="pg-wk"><div class="h"><span></span><span>Focus</span><span>Studying</span><span>Pauses</span></div>${wk.map((x) => `<div><span>${esc(fmtShort(x.a))}</span><span>${x.f ? `<i class="pg-mini"><s style="width:${x.f / 5 * 100}%"></s></i>${x.f.toFixed(1)}` : '–'}</span><span>${x.sc === null ? '–' : x.sc + '%'}</span><span>${x.np || '–'}</span></div>`).join('')}</div>` : ''}
    </div>`;
  }

  // last 26 weeks, one square per day, coloured by how close you got to your goal
  function consistencyCard(m) {
    const goal = dailyGoalSec() || 4 * 3600, today = progToday(), N = 26, start = addDays(weekStart(today), -(N - 1) * 7);
    const cols = ['#f1f5f9', '#dbeafe', '#93c5fd', '#3b82f6', '#1d4ed8'], C = 13, G = 3, LP = 30, TP = 16;
    let g = '', hit = 0, act = 0, past = 0, lastMonth = -1, lastCol = -9;
    for (let c = 0; c < N; c++) for (let rw = 0; rw < 7; rw++) {
      const d = addDays(start, c * 7 + rw); if (d > today) continue;
      const gd = goalSecOn(d) || 4 * 3600, sec = m[d] || 0, ratio = sec / gd, lvl = sec <= 0 ? 0 : ratio < .25 ? 1 : ratio < .6 ? 2 : ratio < 1 ? 3 : 4; past++; if (sec > 0) act++; if (sec >= gd) hit++;
      g += `<rect x="${LP + c * (C + G)}" y="${TP + rw * (C + G)}" width="${C}" height="${C}" rx="3" fill="${cols[lvl]}" ${isRest(d) ? 'stroke="#94a3b8" stroke-dasharray="2 2"' : ''} data-action="goto-day" data-date="${d}" style="cursor:pointer"><title>${esc(fmtLong(d))}: ${sec ? short(sec) : isRest(d) ? 'rest day' : 'nothing'}</title></rect>`;
    }
    for (let c = 0; c < N; c++) { const mo = parseYmd(addDays(start, c * 7)).getMonth(); if (mo !== lastMonth) { lastMonth = mo; if (c - lastCol < 3 && lastCol >= 0) continue; lastCol = c; g += `<text x="${LP + c * (C + G)}" y="10" font-size="10.5" fill="#64748b">${parseYmd(addDays(start, c * 7)).toLocaleDateString('en-IN', { month: 'short' })}</text>`; } }
    ['Mon', 'Wed', 'Fri'].forEach((n, i) => { g += `<text x="0" y="${TP + i * 2 * (C + G) + 11}" font-size="10" fill="#94a3b8">${n}</text>`; });
    const W = LP + N * (C + G), H = TP + 7 * (C + G);
    let run = 0, bestRun = 0; const first = Object.keys(m).filter((d) => m[d] > 0).sort()[0];
    if (first) for (let d = first; d <= today; d = addDays(d, 1)) { if (m[d] > 0) { run++; if (run > bestRun) bestRun = run; } else if (!streakSafe(d) && d !== today) run = 0; }
    return `<div class="card"><h2>Consistency <small>last 26 weeks · tap a day to open it</small></h2>
      <div class="pg-grid"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Study every day for 26 weeks">${g}</svg></div>
      <div class="cal-legend">Less ${cols.map((c) => `<i style="background:${c}"></i>`).join('')} More <span style="margin-left:8px">(goal = ${short(goal)})</span></div>
      <div class="sm-chips" style="margin-top:12px"><span>🔥 Streak <b>${streak()}</b> ${streak() === 1 ? 'day' : 'days'}</span><span>🏅 Longest <b>${bestRun}</b> ${bestRun === 1 ? 'day' : 'days'}</span><span>🎯 Goal reached <b>${hit}</b> of ${past} days</span><span>📅 Studied <b>${past ? Math.round(act / past * 100) : 0}%</b> of days</span></div></div>`;
  }

  // workouts: this week, the Move goal, a streak and 8 weeks of minutes
  function workoutCard() {
    const v = ptv(), need = v.moveMin * 60, today = progToday(), by = {}, cnt = {};
    live(data.sessions).forEach((s) => { if (skind(s) !== 'study' && skind(s) !== 'sleep' && isWorkout(s)) { by[sdate(s)] = (by[sdate(s)] || 0) + s.seconds; cnt[sdate(s)] = (cnt[sdate(s)] || 0) + 1; } });
    const ws = weekStart(today), days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const wkSec = days.reduce((n, d) => n + (by[d] || 0), 0), wkN = days.reduce((n, d) => n + (cnt[d] || 0), 0);
    let hit = 0, counted = 0; days.forEach((d) => { if (d <= today && !isRest(d)) { counted++; if (need && (by[d] || 0) >= need) hit++; } });
    let run = 0, d = today; if (!(need && (by[d] || 0) >= need)) d = addDays(d, -1);
    for (let i = 0; i < 4000; i++) { if (need && (by[d] || 0) >= need) run++; else if (!streakSafe(d)) break; d = addDays(d, -1); }
    const weeks = Array.from({ length: 8 }, (_, i) => { const a = addDays(ws, -7 * (7 - i)); return { a, sec: sumDays(by, a, 7) }; });
    const anyW = weeks.some((x) => x.sec);
    const dots = days.map((dd) => { const sec = by[dd] || 0, fut = dd > today; return `<i class="${fut ? 'f' : isRest(dd) && !sec ? 'r' : need && sec >= need ? 'h' : sec > 0 ? 'p' : ''}" title="${esc(fmtShort(dd))}: ${fut ? 'upcoming' : sec ? short(sec) : isRest(dd) ? 'rest day' : 'no workout'}"></i>`; }).join('');
    const W = chartW(), H = 170, L = 40, R = 6, T = 14, B = 26, iw = W - L - R, ih = H - T - B, topM = Math.max(30, Math.ceil(Math.max(...weeks.map((x) => x.sec / 60)) / 30) * 30), y = (m) => T + ih - m / topM * ih, slot = iw / weeks.length, bw = Math.min(40, slot * .66);
    let g = ''; for (let i = 0; i <= 3; i++) { const m = topM * i / 3, yy = y(m); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${Math.round(m)}m</text>`; }
    weeks.forEach((x, i) => { const xx = L + slot * i + (slot - bw) / 2, m = x.sec / 60;
      g += m > 0 ? `<rect x="${xx}" y="${y(m)}" width="${bw}" height="${Math.max(1, y(0) - y(m))}" rx="4" fill="#16a34a"><title>${esc(fmtShort(x.a))}: ${short(x.sec)}</title></rect>` : `<rect x="${xx}" y="${y(0) - 2}" width="${bw}" height="2" fill="#e2e8f0"/>`;
      g += `<text x="${xx + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748b">${esc(fmtShort(x.a))}</text>`; });
    return `<div class="card"><h2>Workouts <small>Move goal ${v.moveMin} min a day</small></h2>
      <div class="pg-stats"><div><b>${wkN}</b><span>${wkN === 1 ? 'session' : 'sessions'} this week</span></div><div><b>${short(wkSec)}</b><span>of workout this week</span></div><div><b>${hit}<small> / ${counted}</small></b><span>days Move goal reached</span></div><div><b>${run}<small> ${run === 1 ? 'day' : 'days'}</small></b><span>workout streak</span></div></div>
      <div class="pg-dots" aria-label="Move goal reached on green days">${dots}</div>
      ${anyW ? `<div class="pg-sub">Last 8 weeks, minutes of workout</div><div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Workout minutes for each of the last 8 weeks">${g}</svg></div>` : '<p class="note" style="margin-top:12px">No workouts logged in the last 8 weeks. Log a session called "Home workout", or start an active break when a focus round ends.</p>'}</div>`;
  }

  function pointsTrendCard(r, nDays) {
    if (nDays > 62) return '';
    const pts = computePoints(), vals = [];
    for (let i = 0; i < nDays; i++) { const d = addDays(r.from, i), x = pts.days[d]; vals.push({ d, total: x ? x.total : 0, has: !!x }); }
    if (!vals.some((v) => v.has && v.total)) return '';
    const sum = vals.reduce((n, v) => n + v.total, 0), hasV = vals.filter((v) => v.has), best = hasV.reduce((b, v) => (v.total > b.total ? v : b), hasV[0]);
    const narrow = window.innerWidth <= 760, W = chartW(), H = 190, L = narrow ? 40 : 46, R = 6, T = 12, B = 26, iw = W - L - R, ih = H - T - B;
    const mx = Math.max(10, ...vals.map((v) => v.total)), mn = Math.min(0, ...vals.map((v) => v.total)), span = mx - mn, y = (v) => T + ih - ((v - mn) / span) * ih, slot = iw / vals.length, bw = Math.min(30, Math.max(3, slot * .64));
    let g = '';
    for (let i = 0; i <= 3; i++) { const v = mn + span * i / 3, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${Math.round(v)}</text>`; }
    const every = Math.ceil(vals.length / Math.max(5, Math.floor(iw / 44)));
    vals.forEach((v, i) => { const x = L + slot * i + (slot - bw) / 2, y0 = y(0), y1 = y(v.total);
      if (v.has && v.total) g += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${bw}" height="${Math.max(1, Math.abs(y0 - y1))}" rx="3" fill="${v.total < 0 ? '#dc2626' : '#7c3aed'}"><title>${esc(fmtShort(v.d))}: ${v.total > 0 ? '+' : ''}${v.total} pts</title></rect>`;
      if (i % every === 0) g += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#64748b">${parseYmd(v.d).getDate()}</text>`; });
    return `<div class="card"><h2>Points <small>earned per day</small></h2>
      <div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Points per day">${g}</svg></div>
      <div class="sm-chips" style="margin-top:10px"><span>⭐ <b>${sum > 0 ? '+' : ''}${sum}</b> in this range</span>${best && best.total > 0 ? `<span>🏆 Best day <b>+${best.total}</b> <small>${esc(fmtShort(best.d))}</small></span>` : ''}${hasV.length ? `<span>Average <b>${Math.round(sum / hasV.length)}</b> a day</span>` : ''}</div></div>`;
  }

  function recordsCard(m, r) {
    const days = Object.keys(m).filter((d) => m[d] > 0).sort();
    if (!days.length) return '';
    const inR = (d) => d >= r.from && d <= r.to;
    let bd = days[0]; days.forEach((d) => { if (m[d] > m[bd]) bd = d; });
    const wk = {}; days.forEach((d) => { const w = weekStart(d); wk[w] = (wk[w] || 0) + m[d]; });
    let bw = Object.keys(wk)[0]; Object.keys(wk).forEach((w) => { if (wk[w] > wk[bw]) bw = w; });
    let run = 0, bestRun = 0, runEnd = days[0]; for (let d = days[0]; d <= todayStr(); d = addDays(d, 1)) { if (m[d] > 0) { run++; if (run > bestRun) { bestRun = run; runEnd = d; } } else if (!streakSafe(d)) run = 0; }
    const all = days.reduce((n, d) => n + m[d], 0), tag = (x) => (x ? ' <em class="pg-new">in this range</em>' : '');
    return `<div class="card"><h2>Records <small>all time</small></h2><div class="pg-rec">
      <div><span>Best day</span><b>${short(m[bd])}</b><small>${esc(fmtShort(bd))}${tag(inR(bd))}</small></div>
      <div><span>Best week</span><b>${short(wk[bw])}</b><small>from ${esc(fmtShort(bw))}${tag(inR(bw) || inR(addDays(bw, 6)))}</small></div>
      <div><span>Longest streak</span><b>${bestRun} ${bestRun === 1 ? 'day' : 'days'}</b><small>ended ${esc(fmtShort(runEnd))}${tag(inR(runEnd))}</small></div>
      <div><span>Total studied</span><b>${Math.round(all / 3600)}h</b><small>${days.length} ${days.length === 1 ? 'day' : 'days'} · ${short(all / days.length)} per day</small></div></div></div>`;
  }

  function pageProgress() {
    const p = ui.prog, r = rangeOf(), studyMap = studyDayMap();
    const wr = p.mode === 'week' ? weekReview(r.from) : null;
    const all = live(data.sessions).filter((s) => sdate(s) >= r.from && sdate(s) <= r.to);
    const tot = totals(all);
    const nDays = daysBetween(r.from, r.to);
    const today = progToday();
    const elapsedDays = Math.max(1, Math.min(nDays, daysBetween(r.from, r.to < today ? r.to : today)));
    const perDay = {};
    all.forEach((s) => { (perDay[sdate(s)] = perDay[sdate(s)] || { study: 0, break: 0, neutral: 0, sleep: 0 })[skind(s)] += s.seconds; });
    let gapSum = 0;
    Object.keys(perDay).forEach((d) => { const g = nightOn() ? (() => { const [w0, w1] = ptWin(d); return shiftGaps(all.filter((s) => sdate(s) === d), w0, w1).gapBreak; })() : dayStats(d).gapBreak; perDay[d].break += g; gapSum += g; });
    tot.break += gapSum; // time between entries counts as break
    const sleepNights = Object.values(perDay).filter((x) => x.sleep > 0).length;
    const rated = all.filter((s) => s.focus && isWork(s)), avgFocus = rated.length ? rated.reduce((n, s) => n + s.focus, 0) / rated.length : 0;
    const activeDays = Object.values(perDay).filter((x) => x.study > 0).length;
    let best = null;
    Object.entries(perDay).forEach(([d, x]) => { if (!best || x.study > best.sec) best = { d, sec: x.study }; });

    const controls = `
      <div class="controls">
        <div class="seg">
          ${['week', 'month', 'custom'].map((m) => `<button class="${p.mode === m ? 'on' : ''}" data-action="prog-mode" data-v="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
        </div>
        ${modeSeg('mode-set')}
        ${p.mode === 'custom' ? `
          <input type="date" data-change="prog-from" value="${p.from}"><span class="note">to</span><input type="date" data-change="prog-to" value="${p.to}">`
        : `
          <button class="btn icon" data-action="prog-prev" aria-label="Previous">${chev('left')}</button>
          <div class="range-label">${r.label}</div>
          <button class="btn icon" data-action="prog-next" aria-label="Next">${chev('right')}</button>
          ${p.mode === 'month' ? `<input type="month" data-change="prog-month" value="${p.month}">` : `<input type="date" data-change="prog-anchor" value="${p.anchor}">`}
          <button class="btn" data-action="prog-now">${p.mode === 'month' ? 'This month' : 'This week'}</button>`}
      </div>`;

    return `
      <div class="page-head"><div><h1>Progress</h1><p class="sub">${r.label} · ${nDays} ${nDays === 1 ? 'day' : 'days'}</p></div></div>
      ${controls}
      <div class="stack">
        ${wr ? wr.summary : ''}
        ${progHero(r, studyMap, nDays, elapsedDays)}
        <div class="tiles six">
          <div class="tile"><div class="k">Breaks</div><div class="v">${short(tot.break)}</div><div class="s">${tot.study ? Math.round(tot.break / tot.study * 100) + '% of study' : '–'}</div></div>
          ${adhTile(r)}
          <div class="tile"><div class="k">Avg sleep</div><div class="v">${sleepNights ? short(tot.sleep / sleepNights) : '–'}</div><div class="s">${sleepNights ? 'over ' + sleepNights + (sleepNights === 1 ? ' night' : ' nights') : 'no sleep logged'}</div></div>
          ${wr ? wr.extraTiles : ''}
          <div class="tile"><div class="k">Streak</div><div class="v">${streak()}<span style="font-size:14px;color:var(--muted)"> ${streak() === 1 ? 'day' : 'days'}</span></div><div class="s">current</div></div>
        </div>

        <div class="card">
          <h2>Study vs goal <small>${nDays > 62 ? 'hours per week' : 'hours per day'}</small></h2>
          <div class="chart-wrap">${goalChart(r, studyMap, nDays)}</div>
          <div class="legend"><span><span class="tdot" style="background:#16a34a"></span>Goal reached</span><span><span class="tdot" style="background:#2563eb"></span>Below goal</span><span><span class="tdot" style="background:#f59e0b"></span>Goal</span></div>
        </div>

        ${p.mode === 'month' ? `<div class="card"><h2>Calendar <small>darker = more study · click a day to open it</small></h2>${heatmap(r, perDay)}</div>` : ''}

        ${trendCard(studyMap)}
        ${subjectBalanceCard(r, studyMap, nDays, elapsedDays)}
        <div class="two">
          ${subjectCard(all)}
          <div class="card"><h2>Time split</h2>${splitBar(tot)}</div>
        </div>
        ${pauseCard(r)}
        ${consistencyCard(studyMap)}
        ${workoutCard()}
        ${pointsTrendCard(r, nDays)}
        ${tot.sleep && nDays <= 62 ? `<div class="card"><h2>Sleep <small>hours per night</small></h2><div class="chart-wrap">${barChart(r, perDay, nDays, ['sleep'])}</div></div>` : ''}
        ${recordsCard(studyMap, r)}
        ${wr ? wr.highlights + wr.days : ''}
      </div>`;
  }

  function pauseCardOld(r) {
    const ps = live(data.pauses).filter((p) => p.date >= r.from && p.date <= r.to);
    const ss = live(data.sessions).filter((s) => sdate(s) >= r.from && sdate(s) <= r.to && skind(s) === 'study' && s.pausedSec !== undefined);
    if (!ps.length && !ss.length) return '';
    const net = ss.reduce((n, s) => n + s.seconds, 0), pz = ss.reduce((n, s) => n + (s.pausedSec || 0), 0), score = net + pz ? Math.round(net / (net + pz) * 100) : null;
    const by = {}; ps.forEach((p) => { const k = p.reason || 'none'; (by[k] = by[k] || { sec: 0, n: 0 }); by[k].sec += p.seconds; by[k].n++; });
    const rows = Object.entries(by).sort((x, y) => y[1].sec - x[1].sec), top = rows.length ? rows[0][1].sec : 1;
    const label = (k) => { const f = PAUSE_REASONS.find((x) => x[0] === k); return f ? `${f[1]} ${f[2]}` : 'No reason given'; };
    return `<div class="card pz-card"><h2>Pauses & focus <small>session time spent studying</small></h2>
      <div class="pz-top"><div class="pz-score"><b>${score === null ? '–' : score + '%'}</b><span>focus score</span></div>
        <div class="pz-n"><b>${ps.length}</b><span>${ps.length === 1 ? 'pause' : 'pauses'}</span></div>
        <div class="pz-n"><b>${short(ps.reduce((n, p) => n + p.seconds, 0))}</b><span>paused in total</span></div>
        <div class="pz-n"><b>${ps.length ? short(Math.round(ps.reduce((n, p) => n + p.seconds, 0) / ps.length)) : '–'}</b><span>average pause</span></div></div>
      ${rows.length ? `<div class="pz-rows">${rows.map(([k, v], i) => `<div class="pz-row"><span class="pz-l">${label(k)}</span><div class="pz-bar"><i style="width:${Math.max(4, v.sec / top * 100)}%;animation-delay:${i * 70}ms"></i></div><span class="pz-v">${short(v.sec)} · ${v.n}×</span></div>`).join('')}</div>` : '<p class="note">No pauses of a minute or more in this period.</p>'}
    </div>`;
  }

  function barChart(r, perDay, nDays, keys = ['study', 'break', 'neutral']) {
    const buckets = [];
    const zero = () => Object.fromEntries(keys.map((k) => [k, 0]));
    if (nDays <= 62) {
      for (let i = 0; i < nDays; i++) {
        const d = addDays(r.from, i), x = perDay[d] || {};
        const b = { label: String(parseYmd(d).getDate()), tip: fmtShort(d), ...zero() };
        keys.forEach((k) => { b[k] = x[k] || 0; });
        buckets.push(b);
      }
    } else {
      let cur = r.from;
      while (cur <= r.to) {
        const end = addDays(cur, 6) > r.to ? r.to : addDays(cur, 6);
        const b = { label: fmtShort(cur), tip: `${fmtShort(cur)} – ${fmtShort(end)}`, ...zero() };
        for (let d = cur; d <= end; d = addDays(d, 1)) { const x = perDay[d]; if (x) keys.forEach((k) => { b[k] += x[k] || 0; }); }
        buckets.push(b); cur = addDays(end, 1);
      }
    }
    const narrow = window.innerWidth <= 760;
    const W = chartW(), H = narrow ? 230 : 250, L = narrow ? 40 : 46, R = 6, T = 12, B = 28;
    const iw = W - L - R, ih = H - T - B;
    const sumOf = (b) => keys.reduce((n, k) => n + b[k], 0);
    const maxH = Math.max(...buckets.map((b) => sumOf(b) / 3600), 0);
    const top = Math.max(1, Math.ceil(maxH));
    const slot = iw / buckets.length, bw = Math.min(36, Math.max(3, slot * 0.64));
    const y = (h) => T + ih - (h / top) * ih;
    let g = '';
    for (let i = 0; i <= 4; i++) {
      const v = top * i / 4, yy = y(v);
      g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0" stroke-width="1"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${+v.toFixed(2)}h</text>`;
    }
    const every = Math.ceil(buckets.length / Math.max(5, Math.floor(iw / 44)));
    buckets.forEach((b, i) => {
      const x = L + slot * i + (slot - bw) / 2;
      let acc = 0;
      const tip = `${b.tip}\n` + keys.map((k) => `${KLABEL[k]} ${short(b[k])}`).join(' · ');
      keys.forEach((k, ki) => {
        const h = b[k] / 3600;
        if (h <= 0) return;
        const y1 = y(acc + h), y0 = y(acc);
        g += `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(1, y0 - y1)}" fill="${KIND_COLOR[k]}" rx="${ki === 0 ? 3 : 0}"><title>${esc(tip)}</title></rect>`;
        acc += h;
      });
      if (!acc) g += `<rect x="${x}" y="${y(0) - 2}" width="${bw}" height="2" fill="#e2e8f0"><title>${esc(b.tip)}: nothing logged</title></rect>`;
      if (i % every === 0) g += `<text x="${x + bw / 2}" y="${H - 9}" text-anchor="middle" font-size="11" fill="#64748b">${esc(b.label)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time per ${nDays > 62 ? 'week' : 'day'}">${g}</svg>`;
  }

  function heatmap(r, perDay) {
    const goal = data.settings.dailyGoalMin * 60 || 4 * 3600;
    const first = parseYmd(r.from), lead = (first.getDay() + 6) % 7;
    const today = progToday();
    let h = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="dow">${d}</div>`).join('');
    h += '<div class="blank"></div>'.repeat(lead);
    const n = daysBetween(r.from, r.to);
    for (let i = 0; i < n; i++) {
      const d = addDays(r.from, i), sec = (perDay[d] || {}).study || 0, ratio = sec / (goalSecOn(d) || 4 * 3600);
      const lvl = sec <= 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.6 ? 2 : ratio < 1 ? 3 : 4;
      h += `<div class="day l${lvl} ${d > today ? 'future' : ''} ${d === today ? 'is-today' : ''} ${isRest(d) ? 'rest' : ''}" data-action="goto-day" data-date="${d}" title="${fmtLong(d)}: ${short(sec)} study${isRest(d) ? ' (rest day)' : ''}">
        <span class="n">${parseYmd(d).getDate()}</span><span class="t">${sec ? short(sec) : isRest(d) ? 'Rest' : ''}</span></div>`;
    }
    const sw = ['#f1f5f9', '#dbeafe', '#93c5fd', '#3b82f6', '#1d4ed8'].map((c) => `<i style="background:${c}"></i>`).join('');
    return `<div class="cal">${h}</div><div class="cal-legend">Less ${sw} More <span style="margin-left:8px">(goal = ${short(goal)})</span> <span style="margin-left:8px"><i class="rest-sw"></i> rest day</span></div>`;
  }

  function topicBreakdown(list) {
    const map = new Map();
    list.filter(isWork).forEach((s) => {
      const k = s.topic.toLowerCase();
      const e = map.get(k) || { name: s.topic, sec: 0, priority: s.priority, last: 0 };
      e.sec += s.seconds;
      if (s.start >= e.last) { e.last = s.start; e.priority = s.priority; }
      map.set(k, e);
    });
    const rows = [...map.values()].sort((a, b) => b.sec - a.sec).slice(0, 10);
    if (!rows.length) return '<div class="empty"><b>No study data in this range</b>Log some time and it will show up here.</div>';
    const max = rows[0].sec;
    return rows.map((e) => `
      <div class="hrow"><div class="nm" title="${esc(e.name)}">${esc(e.name)}</div>
        <div class="bar"><i style="width:${e.sec / max * 100}%"></i></div>
        <div class="val">${short(e.sec)}</div></div>`).join('');
  }
  function splitBar(tot) {
    const ks = ['study', 'break', 'neutral'], sum = ks.reduce((n, k) => n + tot[k], 0);
    if (!sum) return '<div class="note">Nothing logged in this range.</div>';
    return `<div class="stackbar">${ks.map((k) => `<i style="width:${tot[k] / sum * 100}%;background:${KIND_COLOR[k]}" title="${KLABEL[k]} ${short(tot[k])}"></i>`).join('')}</div>
      <div class="legend">${ks.map((k) => `<span><span class="tdot" style="background:${KIND_COLOR[k]}"></span>${KLABEL[k]} ${Math.round(tot[k] / sum * 100)}%</span>`).join('')}</div>`;
  }

  // =====================================================================
  //  TOPICS & PRESETS PAGE
  // =====================================================================

  // =====================================================================
  //  VERSION + RULES PAGE
  //  Keep APP_VERSION in step with the cache name in sw.js, add a line to CHANGELOG, and update rulesBody() whenever a rule changes.
  // =====================================================================
  const APP_VERSION = 195, APP_DATE = '25 Dec 2026';
  const CHANGELOG = [
    [195, '27 Dec', 'Main topics revamp: topics are grouped into To plan, Planned, Studied and Covered. The tick now selects topics for bulk actions (Add to timeline, Mark covered, Delete). Every topic can always add another block (+ Another), so a planned topic is no longer a dead end. Covered topics sit in a collapsed list with Restore.'],
    [194, '27 Dec', 'Blockers refund unused time: turn a blocker back on while it is unlocked and the minutes you did not use come back as points, in proportion to what you paid (the first 2 minutes of an unlock are always charged). Works for YouTube, Claude, OTT and Music, whether you paid with the switch, the extension block page or the Shop. The pill shows how many points you would get back; Undo is on the toast.'],
    [193, '27 Dec', 'Desktop side menu: Habits shows "1 of 3 left" with a progress bar (turns green when all are done; follows night mode). The Sleepy checklist is now collapsible and closed by default (it opens when you tap I\'m sleepy or start a nap).'],
    [192, '26 Dec', 'Fix: in night mode a Streak shield protected the calendar date instead of the night it was bought in, so a shield bought after midnight missed its day. Shields (and boss-loot shields) now follow the night; shields you already bought are corrected automatically.'],
    [191, '25 Dec', 'Extension 1.12: the YouTube unlock on the block page opens at once and pays in the background (if the payment fails, the block returns with the reason). The Claude safe code is now checked on the block page itself, so it can no longer hang on "Checking". After updating the extension, press its reload arrow on the extensions page.'],
    [190, '25 Dec', 'Habits follow night mode (a habit\'s day is the night that started at 8 am). Streak prizes: 1 week 30, 2 weeks 60, 3 weeks 250, 1 month 300, 2 months 500, 3 months 800, 6 months 1,500, 1 year 3,000 points (all editable), once per run. After a missed day, Reset (150 points, once a month per habit) starts a new run so the prizes can be won again. Ticks added more than 2 days late do not count for prizes; existing streaks pay from now on, with no lump sum.'],
    [189, '25 Dec', 'Music blocker. A new switch next to YouTube, Claude and OTT blocks YouTube Music, Spotify, JioSaavn, Gaana, Wynk, Apple Music, Amazon Music, SoundCloud and more (the list is editable). Buy 15 minutes of music in the Shop (Music unlock · 15 min; price and minutes in Points settings, default 60 points). Needs extension 1.11; YouTube Music moves from the YouTube blocker to Music.'],
    [188, '22 Dec', 'Extension 1.10: safe code. Set a code in the extension options; pasting it on the Claude block page opens claude.ai for the minutes you choose (default 60), even while blocked. Stored only as a hash; 5 wrong tries lock it for 10 minutes. Update the extension to use it.'],
    [187, '22 Dec', 'Washroom pauses of up to 4 minutes are free and keep the round clean, like Work. YouTube now stays open while a study timer is paused (needs the updated extension 1.9 and phone app 0.2.1; the other blocked sites still follow the running timer).'],
    [186, '20 Dec', 'Journal: deleting a "What\'s on your mind" note also clears any empty blue quote box left under it, and an entry that ends up empty goes back to the plain placeholder.'],
    [185, '20 Dec', 'Journal: after a saved "What\'s on your mind" note the entry now ends in a normal line, and clicking the empty space under the last note puts the cursor on a fresh line, so you no longer have to type inside the quote.'],
    [184, '20 Dec', 'The 🌙 Close the day button is smarter: the start log now opens with an overview of the day. How much you studied against your goal, first start and last end, your top topics, how many breaks you took and how long (with a "too many breaks" check), time paused, and a one-line verdict. It follows Night mode (8 am to 8 am) and the date of the entry you are writing.'],
    [183, '20 Dec', 'Fix: Summary, Night view skipped a night when you stepped back from today (it jumped from 20 to 21 Dec straight to the night ending 19 Dec, hiding 19 to 20 Dec). Every date now shows one night, with none skipped.'],
    [182, '20 Dec', 'Deadline counters. A ⏳ strip at the top of the Today page shows your nearest deadline (amber under 30 days, red under 7). The Rewards page has a Deadlines card to add, edit and delete them, each with an optional study target that shows the hours a day you still need. Days change at 8 am in Night mode.'],
    [181, '20 Dec', 'New 🌙 button in the journal toolbar: Close the day. It types a start log (pre-filled with the topics you started today and when) and a three-part forgiveness (what happened, what made starting hard, what I will do differently tomorrow). Tapping it again jumps to the start log instead of adding a second copy.'],
    [180, '20 Dec', '"Just 10 minutes" is now "Just 5 minutes": the no-pressure start pays its bonus at 5 minutes. Sessions you already did keep the old 10 minute rule.'],
    [179, '20 Dec', 'Tapping the small timer box (the red Paused / Running box) now also scrolls the page up to the timer, not just to the Today page.'],
    [178, '20 Dec', 'Notes from your sessions: a ＋ Add button to write a note for a topic, and a 🗑 button on every note to delete it (deleting a session note clears only its comment; the session stays).'],
    [177, '19 Dec', 'Boss rework. The mini boss is gone (mini bosses you already won keep their points and loot). The boss is no longer tied to Monday to Sunday: it lasts 7 days from any start day, and the next one starts the day after the last is beaten, given up or runs out of time. New Accept defeat button: it counts as a loss, so the boss returns the next day as a rematch one level lower. Bosses up to the week of 14 Dec are unchanged.'],
    [176, '18 Dec', 'Held out till 8 am: the sleep must now start between 8 and 9 am (before: up to 2 pm), with no sleep between 12 am and 8 am. Earlier days keep the old window. You can change the closing time in Points settings.'],
    [175, '18 Dec', 'Chain loot: this night\'s milestone rounds are always paid, even if the loot start date on this device is later. (If loot still does not appear, send a screenshot of Settings > About.)'],
    [174, '18 Dec', 'Fix: chain loot earned after midnight in Night mode (rounds 4, 6 …) was never paid; it is now, and is also paid when no timer is running. Also: in Night mode the Focus chain list (and round rewards) stopped at midnight, so after 12 am it showed only the earlier rounds. It now keeps every round of the night, 8 am to 8 am.'],
    [173, '18 Dec', 'The Weak subject earner now names the subject: "Weak subject (Reasoning)".'],
    [172, '18 Dec', 'A pause you mark as Work no longer cancels the clean-round bonus (pauses of a minute or more; shorter ones never counted). Other pauses still do. A pause that is still running counts until you resume and pick Work.'],
    [171, '18 Dec', 'Sync safety: the Day / Night switch and its night record now travel on their own timestamp, so changing another setting on a second device can no longer switch night mode off by accident (that would have recalculated your points).'],
    [170, '18 Dec', 'Pausing for work is free. There is a new Work reason when you say what pulled you away after a pause; a pause marked Work costs no points (the fee already counted while it ran is given back as soon as you pick Work).'],
    [169, '18 Dec', 'Fix: Held out till 8 am is only paid when you did NOT sleep between 12 am and 8 am (30+ min of any sleep in that window, even one that started the evening before) and your sleep starts after 8 am. Before, in night mode a sleep at 2 to 5 am belonged to the previous day and the later sleep was still paid.'],
    [168, '18 Dec', 'Fix: the "Today\'s rounds" list on the Focus chain card now updates by itself. Before, the live part showed Round 5 while the list underneath still stopped at Round 3 until you tapped something.'],
    [167, '17 Dec', 'Night mode: a day is now named by the date it STARTS. The 17th runs from 8 am on 17 Dec to 8 am on 18 Dec, everywhere (points, penalties, daily goal, goals card, Progress). Your switch-over was moved so the 16th became the long first day (00:00 on 16 Dec to 8 am on 17 Dec, so this morning\'s study counts for the 16th) and the 17th starts at exactly 8 am. Turning night mode off stretches the current day to midnight.'],
    [166, '17 Dec', 'Fix: in night mode a redemption (and a loan or repayment) made on the switch-over day did not take its points off your balance. They are now filed under the night they happened in, so the balance drops as it should, and Goal pass / Rest day also match the night.'],
    [165, '17 Dec', 'Night mode now also drives your points and penalties. A night (8 am to 8 am) is the "day": the daily goal, every-subject goals, workout, meditation, rounds and the penalties (missed goal, skipped subjects, no workout) are worked out on the night and applied when it ends at 8 am. Everything before the switch-over stays exactly as it was, so your balance does not move. The first night is long (it starts at midnight of the day you switch) so nothing is counted twice or lost; turning night mode off stretches the last night the same way.'],
    [164, '17 Dec', 'Meditation is now a free break, like a meal or a shower: up to 30 minutes (35 with grace) between rounds without using your break bank or an emergency break. Take it in one go or in several separate meditations, from the break picker or by logging / starting Meditation from the activity list. The break picker now lets a meditation run up to 30 minutes.'],
    [163, '17 Dec', 'Day / Night mode. A switch at the top of Settings (before the daily goal) with the same switch on the Progress tab. Night mode counts 8 am to 8 am, like the Summary\'s Night view: the Summary opens on Night, the goals on the Rewards page (daily study goal, every subject today, stretch goal) count the night, and Progress groups your study into nights. Points, loot and streaks still use the calendar day.'],
    [162, '16 Dec', 'Rewards: the Good habit tick is now a Bad habit tick. Ticked rewards are less likely to drop from chain loot (x0.5 by default, change it in Point settings) and show a 🚫 in the Shop. The old good-habit boost is gone.'],
    [161, '15 Dec', 'Habits now opens on phone too. New Sleepy checklist on the Habits page: tap I\'m sleepy and work through 6 steps (move, cold water, bright light, active work, caffeine or a snack, a short nap). The nap step has an alarm that keeps ringing until you tap I\'m awake, and on Android a button that also sets a timer in your Clock app.'],
    [160, '15 Dec', 'Fix: opening the app (or coming back to it) now syncs first, and no loot or round rewards are paid until that sync finishes. Before, an old running timer on your phone could pay loot for hours you had already stopped on the PC.'],
    [159, '15 Dec', 'Today\'s journal on the Today page is always open, even with a PIN set (other days and the Journal page stay locked). New 🕒 button in the journal toolbar types the current time at the cursor.'],
    [158, '15 Dec', 'OTT blocker (needs extension v1.8): one switch for Netflix, Prime Video, Hotstar and other streaming sites, with a list you can add to. Pay to unlock like Claude, or give a reward an "Unlocks OTT sites for N hours" setting (works from the Shop and from loot). Update the extension to v1.8.'],
    [157, '15 Dec', 'Made the × remove button on topic lists bigger and darker so it is easy to see.'],
    [156, '15 Dec', 'The × to remove a topic is now always visible (it only showed on hover). Main topics you already studied get a + Timeline button to study them again.'],
    [155, '15 Dec', 'Rolled back to the v153 look (the blue Focus card and new styling were removed).'],
    [153, '14 Dec', 'Rewards: a Good habit tick in the reward editor. Ticked rewards are twice as likely to drop from chain loot (change the multiplier in Point settings), and show a 🌱 in the Shop.'],
    [152, '13 Dec', 'Fixed the mini boss card breaking on phone (it shared a style name with the floating mini timer).'],
    [151, '13 Dec', 'Focus chain card: the break button next to Back to studying is now called Take a break (it was Change break) and opens the break picker, including while you are on a break.'],
    [150, '13 Dec', 'Mini boss is tougher and fairer: the study target is now your average day (last 2 weeks) for each day left on Normal, 115% on Hard and 130% on Brutal. It was about 60% before.'],
    [149, '13 Dec', 'Loot: a Sell button next to Use. Selling a loot item pays what it is listed for in the Shop (the listed price, not one that has risen from recent buying). Undo in Recently redeemed puts it back in your Loot and takes the points back.'],
    [148, '13 Dec', 'Back to studying after a break now asks: continue the topic you left (even if its timetable block has passed) or change topic. It no longer starts the next timetable block by itself.'],
    [147, '13 Dec', 'Mini boss. When the weekly boss is defeated with at least a day left in the week, a smaller boss takes the remaining days: same three goals scaled down, Normal / Hard / Brutal, +100 points at level 1 (+15 per level), loot of +25 points or sometimes a Goal discount or Loan fee waiver. 25 new mini bosses. Rewards are in Point settings.'],
    [146, '13 Dec', 'Focus chain: Today\'s rounds now shows the loot you got next to the round it dropped at (🎁 name, with a tick once you have used it).'],
    [145, '13 Dec', 'Focus chain: a Take a break button is always on the chain card while you study (before 45 minutes it keeps your minutes), and during a break a Change break button opens the picker to swap or restart it. The picker now tells you a break is not a pause (no fee) and whether your round is still clean.'],
    [144, '13 Dec', 'Summary: the Night view now switches to the new night at 8 am (it used to wait for midnight), and the Routine subject (meals, shower…) no longer shows in the Subject view.'],
    [143, '13 Dec', 'YouTube block page: the Unlock button now works without the app open (extension v1.7). It pays through your Gist using the GitHub token saved in the extension options, so it works when the app is in another browser. The app keeps your points balance up to date for it.'],
    [142, '12 Dec', 'Website blocker card: a button downloads the latest Study Tracker Focus extension (v1.6) straight from the app, and the card shows which extension version is installed (needs extension v1.6 to report it) and whether an update is available.'],
    [141, '12 Dec', 'Fix: the YouTube and Claude blocker switches (and their unlock timers) no longer turn themselves off. Another device saving any other setting used to overwrite them when syncing. Update every device (phone too) to this version.'],
    [140, '12 Dec', 'New Clean round bonus (+5): finish a full 60-minute round without pausing the timer. A round that includes any paused session is not clean. The points are in Points settings (0 = off).'],
    [139, '12 Dec', 'On the phone the YouTube blocker pill no longer shows on the start card (it only works with the PC extension). The Website blocker card on the Rewards page is unchanged.'],
    [138, '12 Dec', 'New bonus for night shifts: Held out till morning (+15). Log a sleep of 4+ hours that starts between 8 am and 2 pm, with no sleep earlier that night. It also shows in Today\'s earners. Points, window and minimum sleep are in Points settings.'],
    [137, '12 Dec', 'YouTube block page (needs extension v1.5): it now says "YouTube blocked" with lines about YouTube being the biggest time waster, and has a button to unlock YouTube for 30 minutes at 25% of the normal price, paid straight from your points (needs a Study Tracker tab open). The percent is in Points settings.'],
    [136, '12 Dec', 'Summary, Subject view: the No subject card now lists the topics inside it (e.g. "· Novel, quadratic"), so you can find them and put them under a subject.'],
    [135, '12 Dec', 'Summary: the Shift view is now called Night.'],
    [134, '12 Dec', 'New Website blocker card on the Rewards page (above Loan) with the YouTube and Claude switches. Only the YouTube blocker stays on the timer card.'],
    [133, '12 Dec', 'Claude blocker next to the YouTube one (needs extension v1.4): its own switch, pay-to-unlock, a "Claude unlock · 15 min" reward, and Points settings for the price, minutes and whether it stays open while you study (off by default).'],
    [132, '12 Dec', 'Shop: three YouTube unlock rewards (5, 15 and 30 minutes) that open YouTube for that long while the YouTube blocker is on. Their prices are the same as the Points settings, so changing one changes the other.'],
    [131, '12 Dec', 'Journal: each note saved from "What\'s on your mind?" has a Delete button beside it while you edit the journal (with Undo).'],
    [130, '12 Dec', 'Using a Rest day (bought or from loot) opens YouTube for 24 hours when the YouTube blocker is on.'],
    [129, '12 Dec', 'Summary: non-syllabus subjects now show in the Subject view when the Hide switch is off, and disappear when it is on.'],
    [128, '11 Dec', 'YouTube blocker on the start card (needs the new Study Tracker Focus extension, v1.3). While the switch is on, YouTube is blocked at any time. Pay points to unlock it for a set time, then it blocks itself again. It stays open while a study timer runs. Price and minutes are in Points settings.'],
    [127, '11 Dec', 'Early start fixed: it only counts after a sleep of 4+ hours is logged, and only study that starts within the window after you wake (study before the sleep no longer counts).'],
    [126, '11 Dec', 'Break tally fixes after a round of stress testing: breaks logged at the same time (an emergency break and a meal that overlap, or the same meal logged twice) are now counted once instead of twice, and a break that runs past its limit now counts as ordinary time away (with the usual 5 minute grace) instead of making the chain worse than no break at all.'],
    [125, '11 Dec', 'Breaks no longer cancel each other out. Every break you log between two study sessions is now added up in one tally: an emergency break, a meal, a shower, meditation or a workout are each free up to their own limit, and different kinds add together (for example an emergency break and then a meal keep the chain). The first 5 minutes of any time that was not logged are forgiven, and only what is left comes out of your break bank. The chain card says "Chain safe until HH:MM" while you are away, and the "back by" time counts the logged breaks.'],
    [124, '11 Dec', 'Summary: new Shift view for night shifts (8 am yesterday to 8 am on the chosen day, beside Day / Week / Month) and a switch to hide subjects set as outside the syllabus from the summary. The switch shows only when you have such a subject, and the choice is remembered. The app also passes your chain round and time to the next loot to the Focus extension (v1.2), which shows it on its block page.'],
    [123, '11 Dec', 'The app now tells an optional browser extension (Study Tracker Focus, separate download) when a study timer is running, so it can block distracting websites only during study. Nothing changes in the app itself.'],
    [122, '11 Dec', 'The "This session" notes list now always scrolls inside the "What\'s on your mind?" card, so many notes can never change the card\'s height (it stays exactly as tall as the timer).'],
    [121, '11 Dec', 'The "What\'s on your mind?" card is now as tall as the timer card on wide screens, and under the box it lists everything you wrote during this session or block (newest first, scrolls when long), or says nothing was written yet.'],
    [120, '11 Dec', 'New Loot card in the Shop (above Recently redeemed). Boss loot and chain prizes now wait there until you use them, instead of chain prizes being redeemed automatically. The same kind stacks (Song break ×2), the list shows 4 and scrolls, and "Use" spends one. The old Boss loot strip at the top of the Shop is gone. Chain prizes already won are moved into the Loot card unused. Undo on a used chain prize puts it back in the Loot card.'],
    [119, '11 Dec', 'Fixed the Weekly boss card: its goal rows (Study hours, Study 1h+ days, Every subject) had spread across the whole width since the block popup update, because both used the same style name. The popup now has its own, and the boss rows are compact again.'],
    [118, '11 Dec', 'Chain loot every 2 rounds. From Round 4 on, every even round (4, 6, 8, 10, 12, 14…) drops a free prize from your shop, with no end. The milestone bonus points are off by default (the loot is the reward; you can still set them in points settings), and the +25 for a new best chain stays. The big-prize (1,999+) chance stays at the Round 8 setting (2%) from Round 8 on. The Focus chain card now shows a "Next loot" line with the round and the study time still to go.'],
    [117, '10 Dec', 'Chain prizes now follow a price curve instead of tiers: cheaper rewards are likelier, dearer ones rarer, worked out fresh from your live shop prices each time, so changed prices and new or deleted rewards adapt on their own. Rewards of 1,999+ stay rare: their total chance is 0.5% / 1% / 2% at Round 4 / 6 / 8 (changeable in points settings). The toast shows a rarity and the real chance. Also fixed the Rest day: one won from boss loot said "under 0 points" and made nothing free; it now uses the shop price of the Rest day.'],
    [116, '10 Dec', 'Chain milestones and records. Finishing Round 4, 6 and 8 of a chain pays a bonus (20 / 40 / 80 points) and drops a free prize picked from your own Rewards shop (it shows in your reward history as "(chain prize)"). Cheap rewards come up most; a reward worth 1999 points or more is very rare (the chance goes up a little at each milestone but stays at a few in a thousand). Beating your longest chain ever pays +25 and shows a New record message; on a record day a trophy appears next to "best" in the chain card header. All amounts are in the points settings. Counts from now on, not past rounds.'],
    [115, '10 Dec', 'Just 10 minutes on timetable blocks too: a ⚡ button next to Start on "Now in your timetable", in the timetable list and in the block sheet. The minutes fill that block as usual, with the same 10 minute bell and bonus. Stopping before 10 minutes saves the time to the block and skips the "is this topic complete?" question.'],
    [114, '10 Dec', 'New "Just 10 minutes" button on the start card (study topics). It starts a normal stopwatch with no pressure: stop any time and nothing is lost (no focus rating asked if you stop before 10 minutes). Reaching 10 minutes plays a soft bell (own switch in Sounds), shows "10 min done" and pays a small bonus (5 points, up to 3 times a day; both in the points settings). After that it is just a normal study session, so the round, chain and everything else work as usual.'],
    [113, '10 Dec', 'When the "What\'s on your mind?" card is hidden on a wide screen it now stays as a slim vertical tab on the right of the timer (as tall as the timer) instead of a bar underneath. Tap it to bring the card back. Narrower screens and phones keep the slim bar under the timer.'],
    [112, '10 Dec', 'The "What\'s on your mind?" card now has its own Hide button (a small pill with an arrow) instead of the plain fold arrow. Hiding folds the card up and lets the timer take the full width again; a slim "What\'s on your mind? · Show" bar under the timer brings it back. Your choice is remembered.'],
    [111, '9 Dec', 'New "What\'s on your mind?" card next to the timer while you study. Type a thought, pick Idea / Doubt / Remember / Distracted, Save (or Ctrl+Enter): it goes into today\'s journal as a small grey line with the time and topic, and your text under it in a tinted quote block so it stands apart from your normal journal writing. On a narrower screen the card sits under the timer.'],
    [110, '9 Dec', 'Every sound has its own on/off switch in Settings: countdown ends, timetable block reaches its time, round completed, break offer opens, 3 minutes left to keep the chain, break ends, long pause reminder. Each has a ▶ button to hear it. The top switch still turns all sounds off.'],
    [109, '9 Dec', 'Timetable block sheet redone: the notes no longer spill out of the card (a stray closing tag since v105 was cutting it short). Start and Length are now one compact row each (−30 −5 +5 +30), with quick lengths below, and your session notes sit in a scrolling panel, newest first. New Delete button after Edit removes the block. Main topics no longer shows the notes under each topic (they stay on the timeline badge and in the block sheet).'],
    [108, '7 Dec', 'The Active break in the break picker is now a free workout: up to 60 minutes of it keeps your chain and does not use the break bank (before, only a workout you logged yourself was free). The picker shows "free workout" and the right back-by time, and the timer counts the same way.'],
    [107, '7 Dec', 'Pausing is free in Round 1 of a chain (no round reward yet, and no break to take). A pause you start in Round 2 or later still costs the pause fee. The timer shows "Pausing is free in Round 1" while it applies.'],
    [106, '7 Dec', 'Night shift: the chain no longer resets at midnight. If you keep studying through it, Round 5 at 11:40 pm is followed by Round 6 and 7 after midnight, with the break bank carried over too. Each round pays on the day it is finished. A lost chain can now be bought back for 7 hours after your last study (before: until the end of the day); after that it is gone and the next study starts Round 1. Days up to 7 Dec are unchanged; this starts tonight.'],
    [105, '6 Dec', 'Timetable on a phone. Press and hold a block until it lifts (short buzz), then drag it: it snaps to 15 minutes, a label above your finger shows the new time, and dragging near the top or bottom edge scrolls the page. Dropping it on Tomorrow\'s topics saves it for later. A quick swipe still scrolls. The block sheet (tap a block) now has start and length steppers of 5, 15 and 30 minutes. The resize handle is bigger on touch screens.'],
    [104, '5 Dec', 'Reading in an outside-the-syllabus subject now keeps the chain going exactly like study: it counts toward rounds, the round bonus and the break bank. It is only left out of the daily goal, boss hours, subject goals and study points (Reading points instead).'],
    [103, '5 Dec', 'Subjects can be set as outside the syllabus (Topics & Presets > edit subject). Reading in such a subject (for example Other books) no longer counts as study: it is left out of the daily goal, the boss hours and subject goals (it still keeps the chain). It earns its own Reading points instead, at the percentage you choose (50% suggested). The rule applies only from the moment you set it. Earlier days keep their old points. A subject set as outside the syllabus is also dropped from the every-subject goals.'],
    [102, '4 Dec', 'New Habits page (PC only, under Journal). Add habits with an icon, a cue and the days they apply to. Tick each one on the list, or on the day squares of its 6-month map. Each habit shows its streak, best streak, last 30 days, total ticks and your best weekdays. A rest day never breaks a streak, and a banner warns you not to miss twice. Habits are tracked only; they do not earn points. They sync with your other devices.'],
    [101, '3 Dec', 'A workout between rounds is free for up to 1 hour: that time never comes out of the break bank and does not break the chain. Anything beyond the hour (or any other break around it) is charged to the bank as usual. The workout must be at least 5 minutes, and the quick 10 minute active break is not included.'],
    [100, '3 Dec', 'Missed topics is now Tomorrow\'s topics. Drag a block from the timeline onto the card (or tap a block and press Save for tomorrow) and it moves off today into the list, with its topic and length. + Timeline puts it back on the day you are planning. Missed blocks still show up in the same list. A block you already studied cannot be moved.'],
    [99, '3 Dec', 'Weekly boss: finishing the study hours no longer shows 0% health while other goals (days, every subject) are still open. The bar keeps a small sliver and says "Almost dead · N goals left" until the boss is really defeated.'],
    [98, '3 Dec', 'Chain fixes. A shower or meal that is running right now now protects the chain (it showed Round 1 while you were still in the shower). A meal followed by a normal break no longer breaks the chain: the meal time is free and only the break after it comes out of the bank.'],
    [97, '2 Dec', 'A change to a point value now counts only from the moment you make it. Days that are already over keep the values they had, and today\'s study minutes are paid at the old rate up to the change and the new rate after it. Other bonuses and penalties on today use the new value. Reset to defaults is dated too. Changes made before this version have no date, so they are treated as always having applied.'],
    [96, '2 Dec', 'Your session comments now show up where you plan: every topic row (Topics page, Main topics and the history list) shows a 💬 count and the latest comment, with "Show all notes" to open the full list with dates. Timetable blocks (list and timeline) show a 💬 badge; tap it in the list, or open the block, to read the notes. Links in comments are clickable and open in a new tab.'],
    [95, '2 Dec', 'Rewards: a "Why this price?" note on every reward (write it in Edit; a small ⓘ on the card opens it). Break picker: you choose the break length (− / + in 5 minute steps, quick 5 / 10 / all bank), a live line shows what it does to the bank (or "bank not used" for a meal, shower or other rewarded activity) and warns if it would use grace or end the chain, and the timeline is now just now / break ends / back by with the cushion.'],
    [94, '1 Dec', 'Fixed: in the first 30 seconds after you go back to studying from a break, the bank briefly showed the full amount again (the new timer was ignored until it was 30 seconds old). The break now comes out of the bank right away.'],
    [93, '1 Dec', 'Chain restore has no daily limit any more: you can restore (or reopen) as often as you like, at the same price each time. Two new settings under Points: restores allowed per day (0 = no limit) and a price increase in % for each extra restore the same day (0 = flat).'],
    [92, '1 Dec', 'Cheaper chain restore: it now costs what the next round would pay (was double), at least 10, at most 40 (was 20 to 80), +5 per full hour away beyond the first (was +10), and half price when you were at most 10 minutes past your limit. New setting under Points: Chain restore price (% of the next round, 100 by default, 0 = free).'],
    [91, '1 Dec', 'New focus chain card (compact tiles): a round badge with one progress bar, tiles for the break bank, emergency breaks left and what the round pays, and a back-by strip while you are on a break. Best chain, this week and the daily average moved to the header; the list of today\'s rounds is folded under Today\'s rounds.'],
    [90, '1 Dec', 'Focus chain card: a progress bar for the current round (minutes left and the time it will finish), the next three rounds with what they pay, a break-bank bar (x / 60 min), a live "back by hh:mm, N min left" countdown while you are on a break, a label on the emergency dots (left of 3), and a one-line summary when the card is collapsed.'],
    [89, '1 Dec', 'Break bank: while a break of 8+ minutes is running, the bank shown now already counts the whole break (it used to show 2 minutes more than you would have after coming back).'],
    [88, '1 Dec', 'The back-by time during an emergency break now matches what the chain really allows (50 minutes per emergency break, so two in a row allow 100), instead of showing an earlier time.'],
    [87, '30 Nov', 'Break bank fixes: a logged shower or meal no longer takes time out of your bank (it has its own allowance), two emergency breaks in a row now both keep the chain (and the back-by time grows with them), and the chain card shows the real start and end of each round.'],
    [86, '30 Nov', 'Focus rounds can no longer count the same minutes twice: a session that overlaps an earlier one (or a copy of the running timer saved from another device) only counts for the part that is new.'],
    [85, '30 Nov', 'Main topics: search box (also finds topics from your history, with + Timeline and + Main), a last-studied and total-time line under each topic, and a picker for day, length and start time. Topics page: a + Timeline button on every topic. The empty pale bars on the Main topics and Missed topics cards are gone.'],
    [84, '29 Nov', 'Break bank: studying past an hour now just flows into the next round with no forced break. Each finished hour pays its reward at once and banks 10 minutes of break time (max 60). Take it any time with Take a break, in one go or in pieces. You keep the chain if you are back within your bank + 5 minutes (never less than 15). Emergency breaks, restore and Last round work as before. Applies from 29 Nov; earlier days keep the old rules.'],
    [83, '27 Nov', 'Break picker: when a round ends (or you tap Take the break now) you choose what the break is: plain break, active break, or an activity such as meal, shower, meditation or your own (tick Offer as a break option on a category, with its own length and icon). The card shows the reward, when the break ends, and when you must be back to keep your chain.'],
    [82, '27 Nov', 'Early bedtime bonus: +15 when the sleep you log starts before 12:30 am (and lasts 5+ hours). No penalty for later. The points, the cutoff time and the minimum sleep are in Points settings.'],
    [81, '27 Nov', 'Pausing a study timer now costs 5 points per full minute (under a minute is free), taken from that day\'s earnings and never below 0; change it under Points settings. The browser tab icon turns red while paused. "Take the break now" opens the same Round dialog (keep studying, last round, emergency, active break). The Focus chain card now always shows the round you just finished, so the rows add up to what you earned.'],
    [80, '26 Nov', 'The running / paused timer card in the side bar now stays visible on every page, including Today (on a phone it still hides on Today, where the big timer is). When the timer is paused the card turns red with a bold, pulsing PAUSED so you cannot miss it.'],
    [79, '26 Nov', 'Fix: the journal box on an empty day showed its hint and cursor centred or pushed to the right. It is now left-aligned like normal text.'],
    [78, '26 Nov', 'Fix: the Shop button sometimes ignored a click (it jumped when pressed). Weekly boss: once your difficulty locks in (after 1h of study that week) the Normal / Hard / Brutal choices disappear and the difficulty shows as a tag beside the boss name.'],
    [77, '26 Nov', 'Weekly bosses now have faces: 25 hand-drawn, scary-cute bosses (The Lazy Slug, The Doomscroller, The Deadline Dragon...) with a one-line taunt each. A new boss each week (a rematch keeps the same one), spikes at level 4, a crown at level 7 and a blazing aura at level 9. A beaten boss shows bandaged and dizzy.'],
    [76, '26 Nov', 'Weekly boss upgrade: pick Normal, Hard or Brutal each week, boss levels (win to level up, lose to drop one; up to +40% on your 2-week average), loot drops on a win (bonus points, goal discount, loan fee waiver, streak shield or rest day, kept in the Shop), a rematch with x1.5 points after a loss, and a pace marker on the health bar. The boss card is no longer on the Today page.'],
    [75, '26 Nov', 'Shop: rewards now live on their own Shop page (button on the points card) with an icon on every reward, ready-to-buy tags, filters and a short Redeemed history. Pick an icon when you add or edit a reward; if you do not, one is chosen from its name.'],
    [74, '26 Nov', 'Weekly boss: each Monday a new boss appears. Beat it by Sunday (study hours = your last 2 weeks\' average +15%, study on 5 days, and every subject gets its share) for +300. It replaces the flat weekly target. Removed the points for focused sessions and deep work (focus ratings are just ratings now).'],
    [73, '26 Nov', 'Journal PIN lock: set a 4-digit PIN to lock the Journal entries (also hidden on Today and the weekly review). It relocks when you leave the app for 2 minutes. Forgot PIN: the lock can be removed after 24 hours.'],
    [72, '26 Nov', 'Journal: a formatting toolbar (bold, italic, underline, highlight, headings, bullets, numbers, dividers), up to 4 pinned entries kept at the top, and a View button that shows the entry with that day\'s stats. The bottom bar on the phone stays pinned.'],
    [71, '25 Nov', 'Topic families: Percentage, Percentage v2, Percentage part 3 are grouped by name (Group as… in Edit topic to change it). Suggestions offer the best version only, the Topics list folds them, and the start-card chips show one per family. Fold buttons on subjects, families and on the cards of the Today, Timetable, Progress, Rewards and Topics pages, remembered on each device.'],
    [70, '25 Nov', 'Today quote: a ☆ star button next to the quote, and starred quotes are what Today picks from (unless you have pinned quotes).'],
    [69, '25 Nov', 'Quotes: a ★ star on every quote keeps your favourites at the top of the Quotes list.'],
    [68, '25 Nov', 'Suggest plan, smarter: the ✕ asks why (just remove / too long / not today / never), it learns from what you add, swap or remove, puts hard topics in your best focus hours, has a ⇄ swap button and a switch for breaks between blocks. 15 more quotes from Marcus Aurelius, Seneca and Epictetus on time, work and the present, in modern English.'],
    [67, '25 Nov', 'Journal now has two tabs: Entries and Quotes. Add your own quotes (8 starters included, with Marcus Aurelius), pin the ones you like, and Today shows a random one in its header every time you open the app, with a shuffle and a pin button.'],
    [66, '24 Nov', 'Suggested blocks: the ✕ now asks first and has a "Never suggest this topic" box. Hidden topics show "Allow again" in Topics & Presets.'],
    [65, '24 Nov', 'New study goals start on a date you choose, so past days keep their goal. A new goal can carry a points boost (default +10%) on the days it applies.'],
    [64, '24 Nov', 'Timetable: Timeline is now the default view. Tap a block to start it, mark it done, skip it or change its length (15m, 30m, 1h, 2h). Block length buttons in the editor, and the length shows when you hover a block. New Suggest plan button (today only).'],
    [63, '23 Nov', 'You can now buy back a chain you closed yourself with Last round (Reopen the chain on the Focus chain card).'],
    [62, '23 Nov', 'Focus chain card: the Restore offer now only appears for the chain that ended most recently, not for an older one from earlier in the day.'],
    [61, '23 Nov', 'Every subject today now has a 3-minute grace: a subject within 3 minutes of its target counts as done (no −5, and it can earn the bonus).'],
    [60, '23 Nov', 'Choose a subject when you start studying: the subjects fan out on click, then the app recommends which topic of that subject to do next.'],
    [59, '23 Nov', 'A round with 55+ minutes of study counts as a full hour as soon as you take a break of 8+ minutes, with or without the Break now button.'],
    [58, '23 Nov', 'Chain restore now works for Round 1 too and any time the same day; 10 points extra for each full hour away beyond the first.'],
    [57, '23 Nov', 'Focus chain card in Today’s goals (round timeline, records, emergency breaks) and chain restore: pay points to keep a chain you lost by up to 60 minutes.'],
    [56, '23 Nov', 'All three emergency breaks are 30 minutes each.'],
    [55, '22 Nov', 'Break now: take the focus-round break early. From 55 minutes the round counts as a full hour.'],
    [54, '22 Nov', 'Emergency breaks: 3 per chain (the first 30 min, the 2nd and 3rd 20 min).'],
    [53, '18 Nov', 'Focus rounds final check: Rules wording fixed (a break only ends a round after a full hour). No behaviour change.'],
    [52, '18 Nov', 'Focus rounds now pay the moment the hour is done. The break and returning within 15 minutes only keep the chain going.'],
    [51, '18 Nov', 'Focus rounds: a stray few-second tap of the timer no longer interrupts a break, and the Break over message shows your back-by time.'],
    [50, '18 Nov', 'Focus rounds audit: overlapping entries no longer fake a break, a logged shower/meal no longer triggers the emergency question, and pressing Emergency then Skip spends the emergency break.'],
    [49, '18 Nov', 'Focus rounds: leaving for more than 15 minutes in the middle of a round now also ends the chain (back to Round 1), not just the minutes.'],
    [48, '18 Nov', 'Focus rounds: a break of up to 15 min in the middle of a round keeps your minutes; an emergency break is judged by the break itself (up to 50 min door to door, so unlogged minutes around it no longer cancel it).'],
    [47, '18 Nov', 'Focus rounds: pill shows real round time and a "back by" time, tap it for the round breakdown. Need longer? button turns a break into the emergency break. Late return asks if it was an emergency. A logged shower/meal between rounds allows 30 min.'],
    [46, '18 Nov', 'Workout incentives: a daily Move goal (reward, and a penalty from 18 Nov), active breaks, a small study bonus on workout days, a Workouts card on Progress, and a search box for Points settings.'],
    [45, '17 Nov', 'New level ladder (10 levels, scaled to your pace) and a monthly season rank.'],
    [44, '17 Nov', 'Version number shown in Settings, and this Rules page.'],
    [43, '17 Nov', 'Emergency break (30 min, once per chain, keeps your chain) and Skip break.'],
    [42, '17 Nov', 'Summary shows the "fresh day" message when only sleep is logged.'],
    [41, '17 Nov', 'Progress charts drawn at normal size on wide screens.'],
    [40, '17 Nov', 'New Progress page: headline, goal line, 12-week trend, subject balance, pauses & focus, consistency, points, records.'],
    [39, '17 Nov', 'Study blocks pay by length: 30 min half, 2 hours double, up to 3 hours.'],
    [38, '17 Nov', 'Last round: finish a round early (30+ min, topic complete) and get paid in proportion.'],
    [37, '16 Nov', 'Summary card with tabs, clickable links in block notes, up to 3 blocks on Today, automatic folder backup.']
  ];
  const rulesOpen = () => { if (ui.rulesOpen === undefined) { try { ui.rulesOpen = localStorage.getItem('st-rules-open') === '1'; } catch (e) { ui.rulesOpen = false; } } return ui.rulesOpen; };
  function rulesBody() {
    const v = ptv(), cfg = data.pointsCfg, st = data.settings, hh = (m) => (m % 60 === 0 ? m / 60 + 'h' : short(m * 60));
    const sec = (title, items) => `<div class="rl-sec"><h3>${title}</h3><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
    const rows = PT_LABELS.map(([k, l]) => `<div class="rl-row"><span>${esc(l)}</span><b>${v[k]}</b></div>`).join('');
    return `<div class="rl-intro">These rules use your current settings, so the numbers here always match what the app does. Version <b>${APP_VERSION}</b>, ${APP_DATE}.</div>
      ${sec('Studying and your goal', [
        `Only <b>study</b> counts as study: toward your goal, your subjects and your streak. Other activities are logged but do not count.`,
        `Study pays <b>${v.study30} points per 30 minutes</b> (per minute). Reaching your daily goal (${short(st.dailyGoalMin * 60)}) earns <b>+${v.goal}</b>.`,
        ...(st.goalPlan || []).filter((e) => e.from).sort((a, b) => (a.from < b.from ? -1 : 1)).map((e) => `From <b>${fmtLong(e.from)}</b> your goal is <b>${short(e.min * 60)}</b>${e.boost ? ` and study points and the goal bonus get <b>+${e.boost}%</b> on those days` : ''}. Earlier days keep their own goal.`),
        `A rest day or a streak shield does not break your streak.`])}
      ${sec('Boss', [
        `A boss lasts <b>7 days</b> and can start on any day. Beat it before time runs out: study your target hours, study <b>1h+ on 5 days</b>, and give <b>every subject</b> a share (10% of the target, at least 1h). When a boss is beaten, given up or runs out of time, the next one starts <b>the next day</b> by itself.`,
        `The target is your <b>last 2 weeks' average</b> plus 10% + 5% per boss level (max +40%). Pick <b>Normal</b> (one level lower), <b>Hard</b> or <b>Brutal</b> (one higher) before you study an hour against it.`,
        `Reward: <b>+${v.boss}</b> at level 1, <b>+${BOSS_STEP}</b> more for each level above. Hard wins raise your level by 1, Brutal by 2, Normal keeps it. A loss drops it by 1 (never below 1).`,
        `<b>Accept defeat</b> gives up the fight at any time. It counts as a loss, with no reward: the boss comes back tomorrow, one level lower. Running out of time counts the same way.`,
        `After a loss the same boss comes back as a <b>rematch</b> worth <b>×1.5</b> points.`,
        `A win drops <b>loot</b>: bonus points, a goal discount, a loan fee waiver, a streak shield or a rest day. Better odds at higher levels, and a rare or better at least every 4th win. Loot waits in the Shop until you use it.`])}
      ${sec('Timetable blocks', [
        `A block counts as done when you study <b>90%</b> of its planned length, or when you mark it complete.`,
        `A block pays <b>${v.blockM} points per hour</b> of its length: 30 minutes pays half, 2 hours pays double, and the most one block pays is <b>${v.blockM * 3}</b> (3 hours). This applies from ${cfg.blockFrom ? fmtLong(cfg.blockFrom) : 'today'}; earlier days paid a flat ${v.blockM}.`,
        `A planned study block you did not study at all, once its time has passed, costs <b>−${v.missBlock}</b>. Skipped blocks are ignored. Finishing every planned block (2 or more) earns <b>+${v.noMiss}</b>.`])}
      ${sec('Every subject, every day', [
        `Study <b>every subject</b> (each with topics, except those switched off for weekly) for at least <b>${v.subjMin} minutes</b> (3 minutes short still counts) in a day and you earn <b>+${v.subjDay}</b>.`,
        `Each subject you skip costs <b>−${v.missSubject}</b> at the end of the day. This counts from ${cfg.subjFrom ? fmtLong(cfg.subjFrom) : 'today'}.`,
        `Weekly: studying every subject during a week earns <b>+${v.allSubjects}</b>.`])}
      ${sec('Focus rounds', [
        `<b>60 minutes</b> of study, across any topics or blocks, is one round. Pauses do not count as breaks. <b>Studying past the hour just flows into the next round</b>: there is no forced break. Each finished hour <b>pays its reward at once</b>.`,
        `<b>Break bank:</b> every finished hour banks <b>10 minutes</b> of break time (up to 60). Take it whenever you like, in one go or in pieces, with <b>Take a break</b>. It empties when the chain ends.`,
        `Coming back from a break: be back within <b>your bank + 5 minutes</b> (never less than 15) to keep the chain. The time you spend away is taken out of the bank. Example: after 2 hours you have 20 minutes banked, so you can be away up to 25 minutes.`,
        `Reward from round 2: <b>+${v.roundBase}</b>, then <b>+${v.roundStep}</b> more for each round, up to <b>+${v.roundCap}</b>. Round 1 pays nothing; it starts the chain. A round's reward depends on its number in the chain. <b>The chain does not reset at midnight</b>: if you keep studying through it, Round 5 at 11:40 pm is followed by Round 6 after midnight, and each round pays on the day it is finished.`,
        `Away longer than that, the chain resets to Round 1 and the bank is emptied. You can restore it for <b>7 hours</b> after your last study; after that it is gone for good. Before you finish Round 1 there is no chain yet: a break of 8 to 15 minutes keeps your minutes, longer loses them.`,
        `<i>Days before 29 Nov 2026 keep the older rules (break after each hour, back within 15 minutes).</i>`,
        `<b>Restore your chain:</b> if you lose your chain after a full hour (any round, Round 1 too), you can pay to keep it, <b>any time the same day</b>. The price is <b>what the next round would pay</b> (at least 10), plus <b>5 for each full hour you were away beyond the first</b>, never more than 40 points, and <b>half price if you were at most 10 minutes past your limit</b>. Examples with your reward steps: ${restorePrice(1, 40, 15)} for Round 1, ${restorePrice(2, 60, 25)} for Round 2, ${restorePrice(4, 90, 25)} for Round 4 after 90 minutes away; ${restorePrice(4, 30, 25)} for Round 4 when you were only 5 minutes over. You can change the percentage in Points settings (Chain restore price). As many times as you need and only if you have the points. By default there is no daily limit and the price stays the same; in Points settings you can set a daily limit and a price increase for each extra restore the same day (Chain restore). You find it on the Focus chain card in Today’s goals, or in the question you get when you come back late. This also works on a chain you closed yourself with Last round ("Reopen the chain"): you carry on to the next round. Undoing the purchase in Spent brings the chain loss back.`,
        `<b>Skip break:</b> while a break or emergency break is running you can go back to studying at any time; only the time you actually spent is taken from the bank.`])}
      ${sec('Last round', [
        `Finish a round early with <b>at least 30 minutes</b> in it and the topic marked complete. You are paid at once, in proportion to the time: 45 of 60 minutes pays 75% of that round's reward. No break is needed.`,
        `It ends the chain for the day and can be used <b>once a day</b>. Studying again later starts a new chain at Round 1.`])}
      ${sec('Emergency break', [
        `Up to <b>3 times per chain</b> you can take a break for something that cannot wait (a shower, a meal, a call). Name it yourself. Each one is <b>30 minutes</b> with <b>5 minutes of grace</b>.`,
        `<b>Breaks add up:</b> all the breaks you log between two study sessions are added together (an emergency break, a meal, a shower, a workout), each free up to its own limit (35 minutes, workouts 60). The first 5 minutes of any time you did not log are forgiven; the rest comes out of your bank. So an emergency break followed by a meal keeps the chain, as long as you are back by the "chain safe until" time.`,
        `It does <b>not</b> break the chain. Mid-round your minutes are kept; after a full hour it counts as that round's break.`,
        `You get all three back when the chain resets. Over the limit, the normal rules apply.`,
        `Minutes before and after the emergency break that you did not log are forgiven, up to 50 minutes in total from your last study to the next.`,
        `<b>Need longer?</b> On a running 10 minute break, tap it to turn it into your emergency break. If you come back 15 to 35 minutes late and you still have emergency breaks left, the app asks if it was an emergency.`,
        `A logged <b>shower or meal</b> (a routine category) between rounds also allows up to 30 minutes without using one of your emergency breaks. <b>Meditation</b> is a free break too, the same way: up to 30 minutes (35 with grace), in one go or as several separate meditations, from the break picker or logged from the activity list.`,
        `The round pill shows your real round time and the <b>back by</b> time; tap it for the breakdown.`])}
      ${sec('Workouts and the Move goal', [
        `<b>Move goal:</b> <b>${v.moveMin} minutes</b> of workout in a day earns <b>+${v.move}</b>. A session counts when its name or category has workout, exercise, gym, yoga, fitness, walk, run, jog, stretch, cardio, cycling, swim or sport in it. Workout time also pays ${v.workout30} points per 30 minutes (up to ${v.workoutMax} blocks a day).`,
        `A day without it costs <b>−${v.missMove}</b>, never on a rest day, from ${cfg.movePenFrom ? fmtLong(cfg.movePenFrom) : 'tomorrow'}. All penalties together are capped at −${v.cap} a day.`,
        `<b>Fuel bonus:</b> on days you reach the Move goal, your study-minute points get <b>+${v.fuel}%</b>.`,
        `<b>Active break:</b> when a focus round ends you can start an <b>active break</b> (stretching, a walk, exercises, up to 60 minutes) instead of a normal break. <b>Up to an hour of it is free: it does not use your break bank and does not break your chain.</b> It counts as your break, earns <b>+${v.activeBrk}</b> when it lasts 8+ minutes (up to ${v.activeMax} a day), and its minutes count toward the Move goal.`])}
      ${sec('Routine logging', [
        `Logging routine activities (meals, shower and any category with a reward set) earns small points, up to <b>${v.routineCap} a day</b>. Set each category's reward and minimum time in Topics & Presets.`,
        `<b>Choosing a break:</b> when a focus round ends you pick what the break is: a plain break, an active break, or any activity you have set up (meals, shower, meditation, or your own, such as a call home). Each one pays by its own rules above. In Topics & Presets tick <b>Offer as a break option</b> on a category to add it, and set its length and icon. Activities that earn a reward can run up to 30 minutes without using an emergency break; the others stay within 10 minutes so your chain is safe.`])}
      ${sec('Sleep', [
        `Logging sleep earns <b>+${v.sleep}</b>.`,
        ...(v.tenMin > 0 ? [`<b>Just 5 minutes:</b> the <b>⚡ Just 5 minutes</b> button on the start card starts a study timer with no pressure: stop any time and nothing is lost. Reaching 5 minutes earns <b>+${v.tenMin}</b> (up to ${v.tenMax} times a day). After that it is a normal study session.`] : []),
        ...(v.cleanBonus > 0 ? [`<b>Clean round:</b> a full 60-minute round with no pause earns <b>+${v.cleanBonus}</b>. If any session that fed the round was paused, the round is not clean.`] : []),
        ...(v.heldBonus > 0 ? [`<b>Held out till morning (night shift):</b> log a sleep of at least <b>${v.heldMinH} hours</b> that starts between <b>${clock12(v.heldFrom)}</b> and <b>${clock12(v.heldTo)}</b>, with no other sleep that night, and earn <b>+${v.heldBonus}</b> once a day. Falling asleep earlier means no bonus, with no penalty.`] : []),
        ...(v.bedBonus > 0 ? [`<b>Early bedtime:</b> a sleep entry that starts between 6 pm and <b>${clock12(v.bedBy)}</b> and lasts at least <b>${v.bedMinH} hours</b> earns another <b>+${v.bedBonus}</b>, once a day. A later bedtime earns nothing extra, and there is no penalty for it.`] : [])])}
      ${sec('Pauses', [
        `Your pause budget is <b>${st.pauseBudget || 0} minutes per hour</b> of session (0 means off), and you get a reminder when a single pause lasts <b>${st.longPause || 0} minutes</b>.`,
        ...(v.hbP7 >= 0 ? [`<b>Habit streaks:</b> a habit that is ticked on every day it is scheduled for pays a one-time prize at 1 week (${v.hbP7}), 2 weeks (${v.hbP14}), <b>3 weeks (${v.hbP21})</b>, 1 month (${v.hbP30}), 2 months (${v.hbP60}), 3 months (${v.hbP90}), 6 months (${v.hbP180}) and 1 year (${v.hbP365}). Each prize pays once per run. After a missed day, <b>Reset</b> (${v.hbReset} points, once every ${v.hbCool} days per habit) starts a new run so the prizes can be won again. Ticks added more than 2 days late do not count. In night mode a habit's day is the night that started at 8 am.`] : []),
        ...(v.ytPrice >= 0 ? [`<b>YouTube blocker:</b> with the switch on and the extension installed, YouTube is blocked at any time. Pay <b>${v.ytPrice} points</b> to unlock it for <b>${v.ytMin} minutes</b>; it then blocks itself again. It is always open while a study timer runs, and for 24 hours after you use a Rest day. The <b>Claude blocker</b> works the same way (${v.clPrice} points for ${v.clMin} minutes), but stays blocked while you study unless you set that in Points settings. The <b>OTT blocker</b> (Netflix, Prime Video, Hotstar and the other streaming sites in its list) is always blocked while its switch is on: ${v.ottPrice} points opens it for ${v.ottMin} minutes, and a reward with an "Unlocks OTT sites" time (from the Shop or from loot) opens it for that many hours. The <b>Music blocker</b> (YouTube Music, Spotify, JioSaavn, Gaana, Wynk, Apple Music, Amazon Music, SoundCloud and more) works the same way, even while you study: ${v.muPrice} points opens it for ${v.muMin} minutes (the Shop has a 15-minute Music unlock).`] : []),
        ...(v.pauseFee > 0 ? [`<b>Pause fee:</b> pausing a study timer costs <b>${v.pauseFee} points for every full minute</b> you stay paused. Under a minute is free, so is a pause you mark as <b>Work</b> afterwards, so is a <b>Washroom</b> pause of up to <b>4 minutes</b> (neither one spoils a clean round), and so is any pause you start during <b>Round 1</b> of a chain (no round reward yet, and no break to take). The fee comes out of what you have earned that day and never takes the day below 0, not on a rest day. Emergency breaks and normal breaks are free, and discarding a timer does not charge a fee.`] : [])])}
      ${sec('Rewards and prices', [
        `Points buy rewards. You can borrow up to <b>${v.loanMax.toLocaleString('en-IN')}</b> points: a <b>${v.loanFee}%</b> fee is added once and the debt never grows after that.`,
        `<b>Levels</b> come from your lifetime points and never go down: ${LEVELS.map(([n, p]) => `${n} (${p.toLocaleString('en-IN')})`).join(', ')}.`,
        `<b>Season rank:</b> points earned in the calendar month: ${SEASONS.map(([n, p]) => `${n} (${p.toLocaleString('en-IN')})`).join(', ')}. It starts again on the 1st; your last 3 months are shown.`,
        `You can lock all points and prices for ${LOCK_DAYS} days so one bad day cannot change the rules.`])}
      <details class="rl-all"><summary>Every point value and price</summary>${rows}</details>
      <div class="rl-hist"><h3>What changed</h3>${CHANGELOG.map(([n, d, t]) => `<div><b>v${n}</b><i>${esc(d)}</i><span>${esc(t)}</span></div>`).join('')}</div>`;
  }
  function rulesCard() {
    const open = rulesOpen();
    return `<div class="card rl-card"><h2>Rules <span><small class="ver">v${APP_VERSION}</small> <button class="btn sm" data-action="rules-toggle">${open ? 'Hide rules' : 'Show rules'}</button></span></h2>
      ${open ? rulesBody() : '<p class="note">Every rule of the app in one place, kept up to date. Hidden until you open it.</p>'}</div>`;
  }
  function pageLibrary() {
    const topics = live(data.topics).sort((a, b) => a.name.localeCompare(b.name));
    const presets = live(data.presets);
    return `
      <div class="page-head"><div><h1>Topics &amp; Presets</h1><p class="sub">Save what you study and how you like to time it</p></div></div>
      <div class="grid">
        <div class="stack">
          ${undoCard()}
          ${subjectsCard()}
          ${topicsCard()}
          ${categoriesCard()}
        </div>
        <div class="stack">
          <div class="card">
            <h2>Presets <button class="btn sm primary" data-action="preset-add">+ New preset</button></h2>
            ${presets.length ? presets.map((p) => `
              <div class="list-row">
                <div class="grow"><div class="nm">${typeDot(p.type)}${esc(p.name)}</div>
                  <div class="meta">${p.minutes ? p.minutes + ' min' : 'Stopwatch'}${p.topic ? ' · ' + esc(p.topic) : ''}</div></div>
                <button class="btn sm primary" data-action="preset-start" data-id="${p.id}">Start</button>
                <button class="btn sm" data-action="preset-edit" data-id="${p.id}">Edit</button>
                <button class="btn sm danger" data-action="preset-del" data-id="${p.id}">Delete</button>
              </div>`).join('') : '<div class="empty"><b>No presets</b>A preset remembers a topic and a duration.</div>'}
          </div>
          ${rulesCard()}
          ${syncCard()}
          ${installCard()}
          <div class="card">
            <h2>Settings &amp; backup <small class="ver" title="Released ${APP_DATE}">v${APP_VERSION}</small></h2>
            <div class="field"><label>Day or night mode</label>${modeSeg('mode-set')}<p class="note" style="margin-top:6px">Day counts goals from 12 am to 12 am. Night counts 8 am to 8 am, like the Summary's Night view, on the Summary, the Rewards goals and the Progress tab. Points, loot and streaks still use the calendar day.</p></div>
            <div class="field"><label>Daily study goal (minutes)</label>
              <input type="number" min="0" max="1440" step="15" data-change="goal" value="${data.settings.dailyGoalMin}">${goalListHtml()}</div>
            <div class="field"><label>Longest gap counted as break (minutes)</label>
              <input type="number" min="10" max="720" step="10" data-change="gap-cap" value="${gapCapMin()}"></div>
            <div class="field"><label class="chk"><input type="checkbox" data-change="ask-focus" ${data.settings.askFocus !== false ? 'checked' : ''}> Ask for a focus rating when I stop a timer</label></div>
            <div class="field snd"><label class="chk"><input type="checkbox" data-change="sound" ${data.settings.sound !== false ? 'checked' : ''}> <b>Sounds</b> (master switch)</label>
              <div class="snd-list">${SOUNDS.map(([k, name, sub]) => `<div class="snd-row ${data.settings.sound === false ? 'off' : ''}"><label class="chk"><input type="checkbox" data-change="sound-key" data-k="${k}" ${soundFlag(k) ? 'checked' : ''}> <span>${name}<small>${sub}</small></span></label><button class="btn sm" data-action="sound-test">▶</button></div>`).join('')}</div></div>
            <div class="field"><label>Start timetable blocks as</label>
              <select data-change="block-mode"><option value="stopwatch" ${data.settings.blockMode !== 'countdown' ? 'selected' : ''}>Stopwatch (counts up, never stops on its own)</option><option value="countdown" ${data.settings.blockMode === 'countdown' ? 'selected' : ''}>Countdown to the block's end</option></select></div>
            <div class="field"><label>Default length of a block added from your topics (minutes)</label><input type="number" min="5" max="480" step="5" data-change="block-min" value="${data.settings.blockMin || 60}"></div>
            <div class="field"><label>Pause budget (minutes of pause per hour of session, 0 = off)</label><input type="number" min="0" max="60" step="1" data-change="pause-budget" value="${data.settings.pauseBudget === undefined ? 10 : data.settings.pauseBudget}"></div>
            <div class="field"><label>Remind me when a pause lasts this long (minutes, 0 = off)</label><input type="number" min="0" max="240" step="5" data-change="long-pause" value="${data.settings.longPause === undefined ? 15 : data.settings.longPause}"></div>
            <div class="field"><label class="chk"><input type="checkbox" data-change="lock-other" ${data.settings.lockOther ? 'checked' : ''}> Also lock the app while a workout or other non-study timer runs (study always locks; breaks and sleep never do)</label></div>
            
            <div class="row">
              <button class="btn" data-action="export">Export backup</button>
              <button class="btn" data-action="import">Import &amp; merge</button>
            </div>
            <p class="note" style="margin-top:12px">Backups are plain JSON. Importing <b>merges</b> by record, so nothing is overwritten blindly – the same file format is used for syncing between devices.</p>
            ${backupCard()}
            <p class="note" id="loc" style="margin-top:8px"></p>
          </div>
        </div>
      </div>`;
  }

  function topicModal(existing) {
    const t = existing || { name: '', type: 'study', priority: 'medium' };
    openModal(existing ? 'Edit topic' : 'New topic', `
      <div class="field"><label>Name</label><input type="text" id="t-name" value="${esc(t.name)}" placeholder="e.g. Organic Chemistry"></div>
      <div class="field"><label>Type</label><select id="t-type">${cats().filter((x) => x.kind === 'study' || x.kind === 'neutral').map((x) => `<option value="${esc(x.id)}" ${t.type === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Group as <span class="note">(optional)</span></label><input type="text" id="t-family" value="${esc(t.family || '')}" placeholder="${esc(t.name ? 'Auto: ' + famOfName(t.name).label : 'Auto from the name, e.g. Percentage')}"><div class="note" style="margin-top:4px">Topics with the same group are shown together, and only the best one is suggested.</div></div>
      ${live(data.subjects).length ? `<div class="field"><label>Subject</label><select id="t-subj"><option value="">No subject</option>${live(data.subjects).sort((x, y) => x.name.localeCompare(y.name)).map((s) => `<option value="${s.id}" ${t.subjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>` : ''}
`,
    () => {
      const name = $('#t-name').value.trim();
      if (!name) { toast('Give the topic a name'); return false; }
      const dup = live(data.topics).find((x) => x.name.toLowerCase() === name.toLowerCase() && (!existing || x.id !== existing.id));
      if (dup) { toast('A topic with that name already exists'); return false; }
      const rec = existing || { id: uid() };
      Object.assign(rec, { name, type: $('#t-type').value, priority: (existing && existing.priority) || 'medium' });
      { const sj = $('#t-subj'); if (sj) { if (sj.value) rec.subjectId = sj.value; else delete rec.subjectId; } }
      { const fm = ($('#t-family').value || '').trim(); if (fm) rec.family = fm; else delete rec.family; }
      touch(rec);
      if (!existing) data.topics.push(rec);
      persist(true); render();
    });
  }

  function presetModal(existing) {
    const p = existing || { name: '', topic: '', type: 'study', priority: 'medium', minutes: 25 };
    openModal(existing ? 'Edit preset' : 'New preset', `
      <div class="field"><label>Preset name</label><input type="text" id="p-name" value="${esc(p.name)}" placeholder="e.g. Physics deep focus"></div>
      <div class="field"><label>Activity</label><select id="p-type">${optHtml(p.type)}</select></div>
      <div class="field"><label>Topic (optional)</label><input type="text" id="p-topic" list="p-topics" value="${esc(p.topic)}" autocomplete="off">
        <datalist id="p-topics">${live(data.topics).map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist></div>
      <div class="row">
        <div class="field grow"><label>Minutes (0 = stopwatch)</label><input type="number" id="p-min" min="0" max="600" value="${p.minutes}"></div>
      </div>`,
    () => {
      const name = $('#p-name').value.trim();
      if (!name) { toast('Give the preset a name'); return false; }
      const rec = existing || { id: uid() };
      Object.assign(rec, {
        name, type: $('#p-type').value, topic: $('#p-topic').value.trim(), priority: (existing && existing.priority) || 'medium',
        minutes: Math.max(0, parseInt($('#p-min').value, 10) || 0)
      });
      touch(rec);
      if (!existing) data.presets.push(rec);
      persist(true); render();
    });
  }

  // =====================================================================
  //  TIMETABLE
  //  A plan is a list of blocks. Each day can have its own plan; a day with
  //  no plan of its own repeats the most recent earlier plan. The "day"
  //  starts at settings.dayStart (default 05:00), so late-night blocks such
  //  as 00:20–01:20 belong to the evening before.
  // =====================================================================
  const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const fromMin = (n) => { n = ((Math.round(n) % 1440) + 1440) % 1440; return `${pad(Math.floor(n / 60))}:${pad(n % 60)}`; };
  const anchorMin = () => toMin((data.settings && data.settings.dayStart) || '05:00');
  const offMin = (t) => (toMin(t) - anchorMin() + 1440) % 1440;
  const blockDur = (b) => (toMin(b.end) - toMin(b.start) + 1440) % 1440;
  const fmtDur = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + pad(m % 60) + 'm' : ''}` : `${m}m`);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function anchorMs(date) { const d = parseYmd(date); const m = anchorMin(); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d.getTime(); }
  function blockTimes(date, b) { const s = anchorMs(date) + offMin(b.start) * 60000; return { startMs: s, endMs: s + blockDur(b) * 60000 }; }
  const sortBlocks = (arr) => [...arr].sort((x, y) => offMin(x.start) - offMin(y.start) || blockDur(y) - blockDur(x));
  function activePlanDate() { const t = todayStr(); return Date.now() < anchorMs(t) ? addDays(t, -1) : t; }
  const ttDate = () => ui.tt.date || (ui.tt.date = activePlanDate());

  const ownPlan = (date) => { const p = data.plans[date]; return p && !p.deleted ? p : null; };
  function resolvePlan(date) {
    const own = ownPlan(date);
    if (own) return { blocks: own.blocks || [], skipped: own.skipped || [], completed: own.completed || [], own: true, from: date };
    let best = null;
    for (const k of Object.keys(data.plans)) {
      const p = data.plans[k];
      if (!p || p.deleted || k >= date) continue;
      if (!best || k > best) best = k;
    }
    if (best) return { blocks: data.plans[best].blocks || [], skipped: [], completed: [], own: false, from: best };
    return { blocks: [], skipped: [], completed: [], own: false, from: null };
  }
  // Apply a change to a day's plan. Scope 'onward' (default): following days
  // keep repeating this plan. Scope 'day': tomorrow is pinned to the old plan.
  function savePlan(date, mutate) {
    const cur = resolvePlan(date);
    const next = { blocks: clone(cur.blocks), skipped: [...cur.skipped], completed: [...(cur.completed || [])] };
    mutate(next);
    if (ui.tt.scope === 'day') {
      const nd = addDays(date, 1);
      if (!ownPlan(nd)) data.plans[nd] = { blocks: clone(cur.blocks), skipped: [], updatedAt: Date.now() };
    }
    data.plans[date] = { blocks: next.blocks, skipped: next.skipped.filter((id) => next.blocks.some((b) => b.id === id)), completed: next.completed.filter((id) => next.blocks.some((b) => b.id === id)), updatedAt: Date.now(), createdAt: (ownPlan(date) || {}).createdAt || Date.now() };
    persist(true); render();
  }

  function blockActual(date, id) {
    let n = live(data.sessions).filter((s) => s.planDate === date && s.blockId === id).reduce((x, s) => x + s.seconds, 0);
    const t = data.timer;
    if (t && t.blockId === id && t.planDate === date) n += Math.round(elapsedMs(t) / 1000); // the running timer fills its block live
    return n;
  }
  function blockStatus(date, b, plan) {
    const dur = blockDur(b) * 60, act = blockActual(date, b.id), { startMs, endMs } = blockTimes(date, b), now = Date.now();
    if (plan.skipped.includes(b.id)) return { key: 'skipped', label: 'Skipped', act };
    if (data.timer && data.timer.blockId === b.id && data.timer.planDate === date) return { key: 'now', label: 'In progress', act };
    if (act >= dur * 0.9) return { key: 'done', label: 'Done', act };
    if ((plan.completed || []).includes(b.id) && act > 0) return { key: 'done', label: 'Done early', act, early: true };
    if (act > 0) return { key: 'partial', label: 'Partial', act };
    if (now > endMs) return { key: 'missed', label: 'Missed', act };
    if (now >= startMs) return { key: 'now', label: 'Now', act };
    return { key: 'upcoming', label: 'Upcoming', act };
  }
  const spill = (st) => `<span class="spill s-${st.key}">${st.label}</span>`;
  function coveredMin(blocks) {
    const iv = blocks.map((b) => [offMin(b.start), Math.min(1440, offMin(b.start) + blockDur(b))]).sort((x, y) => x[0] - y[0]);
    let tot = 0, cs = -1, ce = -1;
    iv.forEach(([s, e]) => { if (s > ce) { if (ce > cs) tot += ce - cs; cs = s; ce = e; } else ce = Math.max(ce, e); });
    if (ce > cs) tot += ce - cs;
    return tot;
  }

  // "14:00 to 15:00 Ratio v5", "22:00-23:00 break: Dinner !low" (one per line)
  function parseQuickLines(text) {
    const out = [], bad = [];
    String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^(\d{1,2})[:.](\d{2})\s*(?:to|till|until|-|–|—)\s*(\d{1,2})[:.](\d{2})\s*(.*)$/i);
      if (!m) { bad.push(line); return; }
      const h1 = +m[1], m1 = +m[2], h2 = +m[3], m2 = +m[4];
      if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) { bad.push(line); return; }
      let rest = m[5].trim(), type = 'study', priority = 'medium';
      const names = cats().map((x) => x.name).sort((x, y) => y.length - x.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const pm = rest.match(/!(high|medium|low|h|m|l)\b/i);
      if (pm) { const k = pm[1].toLowerCase()[0]; priority = k === 'h' ? 'high' : k === 'l' ? 'low' : 'medium'; rest = rest.replace(pm[0], '').trim(); }
      const tm = names.length ? rest.match(new RegExp('^(' + names.join('|') + ')\\s*[:\\-]\\s*', 'i')) : null;
      if (tm) { type = (cats().find((x) => x.name.toLowerCase() === tm[1].toLowerCase()) || { id: 'study' }).id; rest = rest.slice(tm[0].length).trim(); }
      if ((kindOf(type) === 'break' || kindOf(type) === 'sleep') && !pm) priority = 'low';
      const start = `${pad(h1)}:${pad(m1)}`, end = `${pad(h2)}:${pad(m2)}`;
      if (start === end) { bad.push(line); return; }
      out.push({ id: uid(), start, end, topic: rest, type, priority, note: '' });
    });
    return { out, bad };
  }

  function pageTimetable() {
    const date = ttDate(), plan = resolvePlan(date), blocks = sortBlocks(plan.blocks);
    const active = date === activePlanDate();
    const sts = blocks.map((b) => blockStatus(date, b, plan));
    let pStudy = 0, pBreak = 0, doneStudy = 0;
    blocks.forEach((b) => {
      const d = blockDur(b) * 60;
      const bk = skind(b);
      if (bk === 'study') { pStudy += d; doneStudy += Math.min(d, blockActual(date, b.id)); } else if (bk === 'break') pBreak += d;
    });
    const nDone = sts.filter((s) => s.key === 'done').length;
    const earlier = Object.keys(data.plans).some((k) => k < date && !data.plans[k].deleted);
    const note = plan.own
      ? `Custom plan for this day.${earlier ? ' <button class="linkbtn" data-action="tt-reset">Go back to the previous plan</button>' : ''}`
      : plan.from ? `Repeating the plan from <b>${fmtShort(plan.from)}</b>. Change anything below to customise this day.` : 'No plan yet. Add your first block below.';
    const templates = live(data.templates);
    const v = ui.tt.view;

    const rows = blocks.map((b, i) => {
      const st = sts[i], dur = blockDur(b), canStart = active && st.key !== 'skipped';
      return `
        <div class="blk st-${st.key}">
          <div class="btime">${b.start} – ${b.end}<small>${fmtDur(dur)}</small></div>
          <div class="bmain">
            <div class="btopic">${typeDot(b.type)}${esc(b.topic || defaultLabel(b.type))}</div>
            <div class="bmeta">${spill(st)} <span>Planned ${fmtDur(dur)}${st.act ? ' · Did ' + short(st.act) : ''}</span></div>
            ${b.note ? `<div class="note" style="margin-top:4px">${linkify(b.note)}</div>` : ''}
            ${blockNotesHtml(b)}
          </div>
          <div class="bact">
            ${canStart ? `<button class="btn sm primary" data-action="tt-start" data-date="${date}" data-id="${b.id}">${st.act && st.key !== 'done' ? 'Resume' : 'Start'}</button>` : ''}
            ${canStart && st.key !== 'done' && skind(b) === 'study' ? `<button class="btn sm ten" data-action="tt-start-ten" data-date="${date}" data-id="${b.id}" title="No pressure: stop any time, +bonus at 5 minutes">⚡ 5 min</button>` : ''}
            ${canStart && st.key !== 'done' ? `<button class="btn sm" data-action="tt-start-alt" data-mode="${data.settings.blockMode === 'countdown' ? 'stopwatch' : 'countdown'}" data-date="${date}" data-id="${b.id}" title="Start this block the other way, just this once">${data.settings.blockMode === 'countdown' ? 'Stopwatch' : 'Countdown'}</button>` : ''}
            ${st.early ? `<button class="btn sm" data-action="tt-reopen" data-date="${date}" data-id="${b.id}">Reopen</button>` : ''}
            <button class="btn sm" data-action="tt-edit" data-id="${b.id}">Edit</button>
            <button class="btn sm" data-action="tt-skip" data-id="${b.id}">${st.key === 'skipped' ? 'Unskip' : 'Skip'}</button>
          </div>
        </div>`;
    }).join('');

    return `
      <div class="page-head">
        <div><h1>Timetable${active ? '<span class="today-pill">TODAY</span>' : ''}</h1><p class="sub">${fmtDow(date)}, ${fmtLong(date)}</p></div>
        <div class="datenav">
          <button class="btn icon" data-action="tt-prev" aria-label="Previous day">${chev('left')}</button>
          <input type="date" data-change="tt-date" value="${date}">
          <button class="btn icon" data-action="tt-next" aria-label="Next day">${chev('right')}</button>
          ${active ? '' : '<button class="btn" data-action="tt-today">Today</button>'}
        </div>
      </div>
      <p class="note tt-note">${note}</p>
      <div class="controls">
        <div class="seg">
          <button class="${v === 'list' ? 'on' : ''}" data-action="tt-view" data-v="list">List</button>
          <button class="${v === 'timeline' ? 'on' : ''}" data-action="tt-view" data-v="timeline">Timeline</button>
        </div>
        <div class="seg" title="Choose whether your edits also change the days after this one">
          <button class="${ui.tt.scope === 'onward' ? 'on' : ''}" data-action="tt-scope" data-v="onward">Edit this day &amp; after</button>
          <button class="${ui.tt.scope === 'day' ? 'on' : ''}" data-action="tt-scope" data-v="day">This day only</button>
        </div>
        ${active ? '<button class="btn" data-action="tt-suggest">✨ Suggest plan</button>' : ''}
        <label class="inline-lbl">Day starts <input type="time" data-change="tt-anchor" value="${data.settings.dayStart || '05:00'}" style="width:auto"></label>
      </div>
      <div class="grid">
        <div class="stack">
          <div class="card">
            <h2>Add blocks <small>one per line</small></h2>
            <textarea id="tt-quick" class="tt-quick" placeholder="14:00 to 15:00 Ratio v5&#10;22:00-23:00 break: Dinner !low"></textarea>
            <div class="row" style="margin-top:10px">
              <button class="btn primary" data-action="tt-quick-add">Add</button>
              <button class="btn" data-action="tt-add">Add with form</button>
              <span class="note">Start a line with a category name, like <b>break:</b> or <b>sleep:</b>.</span>
            </div>
          </div>
          <div class="card">
            <h2>${v === 'list' ? 'Plan' : 'Day timeline'} <small>${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}</small></h2>
            ${suggHtml(date)}
            ${!blocks.length && !suggFor(date).length ? '<div class="empty"><b>No blocks yet</b>Type lines like <i>14:00 to 15:00 Ratio v5</i> above.</div>' : v === 'list' ? rows : timelineHtml(date, blocks, plan)}
          </div>
        </div>
        <div class="stack">
          <div class="card">
            <h2>Day summary</h2>
            <div class="tiles">
              <div class="tile"><div class="k">${typeDot('study')}Study</div><div class="v">${short(pStudy)}</div></div>
              <div class="tile"><div class="k">${typeDot('break')}Breaks</div><div class="v">${short(pBreak)}</div></div>
              <div class="tile"><div class="k">Unplanned</div><div class="v">${fmtDur(1440 - coveredMin(blocks))}</div></div>
            </div>
            <div class="goal">
              <div class="gl"><span>Planned study completed</span><span>${short(doneStudy)} / ${short(pStudy)}</span></div>
              <div class="bar"><i style="width:${pStudy ? Math.min(100, doneStudy / pStudy * 100) : 0}%"></i></div>
            </div>
            <p class="note" style="margin-top:10px">${nDone} of ${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'} done</p>
          </div>
          ${importantCard()}
          ${missedCard()}
          <div class="card">
            <h2>Templates &amp; copy</h2>
            <div class="field"><label>Save this day's plan as a template</label>
              <div class="row tight"><input type="text" id="tpl-name" class="grow" placeholder="e.g. Weekday, Sunday"><button class="btn sm primary" data-action="tpl-save">Save</button></div></div>
            ${templates.length ? templates.map((t) => `
              <div class="list-row">
                <div class="grow"><div class="nm">${esc(t.name)}</div><div class="meta">${t.blocks.length} blocks</div></div>
                <button class="btn sm" data-action="tpl-apply" data-id="${t.id}">Apply</button>
                <button class="btn sm danger" data-action="tpl-del" data-id="${t.id}">Delete</button>
              </div>`).join('') : '<p class="note" style="margin-bottom:12px">No templates yet.</p>'}
            <div class="field" style="margin-top:14px"><label>Copy the plan from another day</label>
              <div class="row tight"><input type="date" id="copy-from" class="grow" value="${addDays(date, -1)}"><button class="btn sm" data-action="tt-copy">Copy</button></div></div>
            <button class="btn sm danger" data-action="tt-clear">Clear this day's plan</button>
          </div>
        </div>
      </div>`;
  }

  // ---- "Important topics" note, shown beside the timetable
  const impItems = () => live(data.important.items).sort((x, y) => (x.order || 0) - (y.order || 0));
  const defaultBlockMin = () => Math.max(5, +(data.settings && data.settings.blockMin) || 60);
  // first free slot of `dur` minutes on the day (minutes after the day start); prefers `pref` when that is free and not in the past
  function freeSlot(date, dur, pref) {
    const plan = resolvePlan(date), iv = plan.blocks.map((b) => [offMin(b.start), offMin(b.start) + blockDur(b)]).sort((x, y) => x[0] - y[0]);
    const nowOff = date === activePlanDate() ? Math.max(0, Math.ceil((Date.now() - anchorMs(date)) / 60000 / 5) * 5) : 0;
    const free = (s) => s >= nowOff && s + dur <= 1440 && iv.every(([x, y]) => s + dur <= x || s >= y);
    if (pref !== undefined && free(pref)) return pref;
    let s = nowOff;
    for (const [x, y] of iv) { if (s + dur <= x) break; if (y > s) s = y; }
    return s + dur <= 1440 ? s : null;
  }
  function addBlock(date, spec, quiet) {
    const dur = Math.max(5, Math.round(spec.minutes || defaultBlockMin()));
    const s = freeSlot(date, dur, spec.pref);
    if (s === null) { if (!quiet) toast('No room left on this day'); return null; }
    const blk = { id: uid(), start: fromMin(anchorMin() + s), end: fromMin(anchorMin() + s + dur), topic: spec.topic, type: spec.type || 'study', priority: spec.priority || 'medium', note: '' };
    savePlan(date, (next) => { next.blocks.push(blk); });
    if (!quiet) toast(`Added ${spec.topic}${date !== todayStr() ? ' on ' + fmtShort(date) : ''}, ${blk.start}–${blk.end}`, () => savePlan(date, (next) => { next.blocks = next.blocks.filter((x) => x.id !== blk.id); }));
    return blk;
  }
  // what you have actually studied, per topic (for the search and the "last studied" line)
  function topicIndex() {
    const m = new Map();
    live(data.sessions).forEach((x) => { if (skind(x) !== 'study' || !x.topic) return; const k = x.topic.trim().toLowerCase(), e = m.get(k) || { name: x.topic.trim(), type: x.type, sec: 0, last: '', n: 0 }; e.sec += x.seconds; e.n++; if (x.date >= e.last) { e.last = x.date; e.type = x.type; } m.set(k, e); });
    live(data.topics).forEach((t) => { const k = t.name.trim().toLowerCase(); if (!m.has(k)) m.set(k, { name: t.name, type: t.type, sec: 0, last: '', n: 0 }); });
    return m;
  }
  const agoText = (d) => { if (!d) return 'not studied yet'; const n = Math.round((parseYmd(todayStr()) - parseYmd(d)) / 864e5); return n <= 0 ? 'last studied today' : n === 1 ? 'last studied yesterday' : n < 14 ? `last studied ${n} days ago` : `last studied ${Math.round(n / 7)} weeks ago`; };
  const topicMeta = (e) => e ? `${agoText(e.last)}${e.sec ? ' · ' + short(e.sec) + ' total' : ''}` : 'not studied yet';
  // comments you wrote on sessions of a topic, newest first (shown on the topic rows and the timetable blocks)
  function topicNotes(name) {
    const k = (name || '').trim().toLowerCase(); if (!k) return [];
    const fromSessions = live(data.sessions).map((x, i) => ({ x, i })).filter(({ x }) => x.topic && x.topic.trim().toLowerCase() === k && (x.comment || '').trim())
      .map(({ x, i }) => ({ i, date: x.date, text: x.comment.trim(), kind: 's', id: x.id }));
    const own = live(data.notes).map((n, i) => ({ n, i })).filter(({ n }) => (n.topic || '').trim().toLowerCase() === k && (n.text || '').trim())
      .map(({ n, i }) => ({ i: 1e9 + i, date: n.date, text: n.text.trim(), kind: 'n', id: n.id }));
    return fromSessions.concat(own).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.i - a.i));
  }
  const notesList = (ns) => `<div class="nt-list">${ns.map((n) => `<div class="nt-item"><button class="nt-del" data-action="nt-del" data-kind="${n.kind}" data-id="${esc(n.id)}" title="Delete this note" aria-label="Delete this note">🗑</button>${linkify(n.text)}<em>${fmtShort(n.date)}</em></div>`).join('')}</div>`;
  // latest note + "show all" under a topic row; key tells which row is open
  function topicNotesHtml(name, key) {
    const ns = topicNotes(name); if (!ns.length) return '';
    const open = !!ui.nt[key];
    return `<div class="nt-last">“${linkify(ns[0].text)}”</div>${ns.length > 1 ? `<button class="linkbtn nt-more" data-action="nt-toggle" data-k="${esc(key)}">${open ? 'Hide notes ▴' : `Show all ${ns.length} notes ▾`}</button>` : ''}${open && ns.length > 1 ? notesList(ns) : ''}`;
  }
  const noteTag = (name) => { const n = topicNotes(name).length; return n ? `<span class="nt-tag" title="Notes from your sessions">💬 ${n}</span>` : ''; };
  // one dialog for "add to the timeline": day, length and an optional start time
  function addDialog(spec) {
    const d0 = ttDate(), len = defaultBlockMin();
    openModal(`Add "${spec.topic}" to the timeline`, `
      <div class="field"><label>Day</label><input type="date" id="ib-day" value="${d0}"></div>
      <div class="field"><label>Length</label><div class="ib-lens">${[30, 45, 60, 90, 120].map((m) => `<button type="button" class="ib-chip" data-action="ib-len" data-m="${m}">${fmtDur(m)}</button>`).join('')}</div></div>
      <div class="row"><div class="field grow"><label>Minutes</label><input type="number" id="ib-min" min="5" max="480" step="5" value="${len}"></div>
      <div class="field grow"><label>Start time (optional)</label><input type="time" id="ib-start"></div></div>
      <p class="note">Leave the time empty to use the first free slot of that day.</p>`, () => {
      const m = parseInt($('#ib-min').value, 10); if (!(m >= 5)) { toast('Enter at least 5 minutes'); return false; }
      const day = $('#ib-day').value || d0, t = $('#ib-start').value;
      addBlock(day, { topic: spec.topic, type: spec.type, priority: spec.priority || 'medium', minutes: m, pref: t ? offMin(t) : undefined });
    }, 'Add');
  }
  function recentBlocks(date) {
    const map = new Map(), onDay = resolvePlan(date).blocks;
    Object.keys(data.plans).filter((k) => !data.plans[k].deleted).sort().forEach((k) => (data.plans[k].blocks || []).forEach((b) => {
      if (!b.topic) return;
      const key = `${b.type}|${b.topic.toLowerCase()}|${blockDur(b)}`, e = map.get(key) || { topic: b.topic, type: b.type, minutes: blockDur(b), count: 0 };
      Object.assign(e, { priority: b.priority, start: b.start, last: k }); e.count++; map.set(key, e);
    }));
    return [...map.values()].filter((e) => !onDay.some((b) => (b.topic || '').toLowerCase() === e.topic.toLowerCase() && blockDur(b) === e.minutes))
      .sort((x, y) => (y.last > x.last ? 1 : y.last < x.last ? -1 : y.count - x.count)).slice(0, 10);
  }
  function importantCard() {
    const items = impItems(), date = ttDate(), plan = resolvePlan(date), open = ui.ib.open;
    const plannedOf = (t) => plan.blocks.find((b) => (b.topic || '').toLowerCase() === t.toLowerCase());
    const studied = (t) => live(data.sessions).some((s) => s.date === date && skind(s) === 'study' && s.topic.toLowerCase() === t.toLowerCase());
    const todo = items.filter((i) => !i.done && !plannedOf(i.text) && !studied(i.text));
    const recent = recentBlocks(date);
    const idx = topicIndex(), q = (ui.imp.q || '').trim().toLowerCase();
    // v195: the tick now SELECTS topics for bulk actions; sections show where every topic stands; every row can always add another block
    const sel = ui.imp.sel instanceof Set ? ui.imp.sel : (ui.imp.sel = new Set());
    [...sel].forEach((id) => { if (!items.some((x) => x.id === id && !x.done)) sel.delete(id); });
    const row = (i) => {
      const pb = plannedOf(i.text), sd = studied(i.text);
      return `<li class="${sel.has(i.id) ? 'sel' : ''}">
        <input type="checkbox" data-change="imp-sel" data-id="${i.id}" ${sel.has(i.id) ? 'checked' : ''} aria-label="Select this topic">
        <div class="imp-wrap"><input class="imp-item" data-bind="imp-item" data-id="${i.id}" value="${esc(i.text)}" aria-label="Topic"><small class="imp-meta">${esc(topicMeta(idx.get(i.text.trim().toLowerCase())))}${noteTag(i.text)}</small></div>
        ${sd ? '<span class="ib-state ok">Studied</span>' : ''}${pb ? `<span class="ib-state" title="Already on the timeline">${pb.start}–${pb.end}</span>` : ''}
        <span class="ib-add"><button class="btn sm primary" data-action="ib-add" data-id="${i.id}" title="${pb || sd ? 'Add another block of this topic to the timeline' : 'Add to the timeline'}">${pb || sd ? '+ Another' : '+ Timeline'}</button><button class="btn sm" data-action="ib-more" data-id="${i.id}" aria-label="Choose length and time">▾</button></span>
        <button class="imp-x" data-action="imp-del" data-id="${i.id}" aria-label="Remove topic">×</button>
      </li>`;
    };
    const covRow = (i) => `<li class="done"><span class="imp-wrap"><span class="imp-item">${esc(i.text)}</span></span><button class="btn sm" data-action="imp-uncover" data-id="${i.id}">Restore</button><button class="imp-x" data-action="imp-del" data-id="${i.id}" aria-label="Remove topic">×</button></li>`;
    const shownItems = q ? items.filter((i) => i.text.toLowerCase().includes(q)) : items;
    const secOf = (i) => (i.done ? 'cov' : studied(i.text) ? 'sd' : plannedOf(i.text) ? 'pl' : 'todo');
    const secHtml = (key, title, hint) => { const l = shownItems.filter((i) => secOf(i) === key); return l.length ? `<div class="ib-sec"><b>${title}</b> <span class="note">${l.length}${hint ? ' · ' + hint : ''}</span>${key === 'todo' && l.length > 1 ? ' <button class="linkbtn" data-action="imp-sel-todo">Select all</button>' : ''}</div><ul class="imp-list">${l.map(row).join('')}</ul>` : ''; };
    const covList = shownItems.filter((i) => i.done);
    const sections = secHtml('todo', 'To plan', 'not on the timeline yet') + secHtml('pl', 'Planned', 'on the timeline, not studied yet') + secHtml('sd', 'Studied', 'time logged on this day')
      + (covList.length ? `<div class="ib-sec"><button class="linkbtn" data-action="imp-cov-toggle">${ui.imp.cov ? '▾' : '▸'} Covered (${covList.length})</button></div>${ui.imp.cov ? `<ul class="imp-list">${covList.map(covRow).join('')}</ul>` : ''}` : '');
    const bulk = sel.size ? `<div class="ib-bulk"><b>${sel.size} selected</b><button class="btn sm primary" data-action="imp-bulk-add">Add to ${fmtShort(date)}</button><button class="btn sm" data-action="imp-bulk-cover">Mark covered</button><button class="btn sm" data-action="imp-bulk-del">Delete</button><button class="linkbtn" data-action="imp-bulk-clear">Clear</button></div>` : '';
    const have = new Set(items.map((i) => i.text.trim().toLowerCase()));
    const hist = q ? [...idx.values()].filter((e) => e.name.toLowerCase().includes(q) && !have.has(e.name.trim().toLowerCase())).sort((a, b) => (b.last > a.last ? 1 : b.last < a.last ? -1 : b.sec - a.sec)).slice(0, 8) : [];
    ui.imp.res = hist;
    const body = ui.imp.text
      ? `<textarea id="imp-text" rows="10" placeholder="One topic per line">${esc(items.map((i) => i.text).join('\n'))}</textarea>
         <div class="imp-add"><button class="btn sm primary" data-action="imp-text-done">Save list</button><button class="btn sm" data-action="imp-text-cancel">Cancel</button></div>`
      : `${items.length ? `<div class="ib-bar"><button class="btn sm primary" data-action="ib-add-all" ${todo.length ? '' : 'disabled'}>Add ${todo.length || 'all'} to ${fmtShort(date)}</button><span class="note">one after another, in free slots</span></div>` : ''}
         <div class="imp-search"><input id="imp-q" type="text" data-bind="imp-q" placeholder="Search your topics…" value="${esc(ui.imp.q || '')}" autocomplete="off"></div>
         ${bulk}${sections}
         ${q && !shownItems.length ? '<p class="note imp-empty">No main topic matches.</p>' : ''}
         ${hist.length ? `<div class="ib-recent"><div class="lbl">From your history <span class="note">topics you have studied</span></div><ul class="imp-list">${hist.map((e, k) => `<li class="hist-li"><div class="imp-wrap"><span class="imp-item hist"><span class="dot" style="background:${cat(e.type).color}"></span>${esc(e.name)}</span><small class="imp-meta">${esc(topicMeta(e))}${noteTag(e.name)}</small>${topicNotesHtml(e.name, 'h:' + e.name.toLowerCase())}</div><span class="ib-add"><button class="btn sm primary" data-action="ib-hist" data-i="${k}" title="Add to the timeline">+ Timeline</button><button class="btn sm" data-action="ib-hist-more" data-i="${k}" aria-label="Choose day, length and time">▾</button><button class="btn sm" data-action="ib-hist-main" data-i="${k}" title="Keep in Main topics">+ Main</button></span></li>`).join('')}</ul></div>` : ''}
         ${items.length ? '' : '<p class="note imp-empty">Keep the topics you must not forget here, then add each to the timeline with one tap.</p>'}
         <div class="imp-add"><input id="imp-new" type="text" placeholder="Add a topic…" autocomplete="off"><button class="btn sm primary" data-action="imp-add">Add</button></div>
         ${recent.length ? `<div class="ib-recent"><div class="lbl">Recent blocks <span class="note">tap to add to this day</span></div><div class="ib-chips">${recent.map((e, k) => `<button class="ib-chip" data-action="ib-recent" data-i="${k}" title="${e.start}"><span class="dot" style="background:${cat(e.type).color}"></span>${esc(e.topic)} <small>${fmtDur(e.minutes)}</small></button>`).join('')}</div></div>` : ''}
         <div class="imp-foot"><button class="linkbtn" data-action="imp-text">Edit as text / paste a list</button>${items.some((i) => i.done) ? '<button class="linkbtn" data-action="imp-clear">Remove covered</button>' : ''}</div>`;
    return `<div class="card imp">
      <div class="ib-head"><input class="imp-title" data-bind="imp-title" value="${esc(data.important.title)}" aria-label="Note title"><button class="btn sm" data-action="ib-toggle">${open ? 'Hide' : 'Show'}</button></div>
      ${open ? body : `<p class="note ib-sum">${items.length} ${items.length === 1 ? 'topic' : 'topics'} · ${todo.length} to plan${recent.length ? ` · ${recent.length} recent blocks` : ''}</p>`}
    </div>`;
  }

  // every planned block (not break/sleep) on a finished day that got no time and wasn't skipped; days with no plan of their own repeat the last plan
  function missedBlocks() {
    const keys = Object.keys(data.plans).filter((k) => data.plans[k] && !data.plans[k].deleted).sort();
    if (!keys.length) return [];
    const hidden = data.settings.missedHidden || {}, last = addDays(activePlanDate(), -1), out = [];
    for (let d = keys[0]; d <= last; d = addDays(d, 1)) {
      if (isRest(d)) continue;
      const plan = resolvePlan(d);
      plan.blocks.forEach((b) => {
        if (['break', 'sleep'].includes(skind(b)) || !b.topic || plan.skipped.includes(b.id) || hidden[d + '|' + b.id]) return;
        if (blockActual(d, b.id) > 0) return;
        out.push({ date: d, b, key: d + '|' + b.id });
      });
    }
    return out.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : offMin(x.b.start) - offMin(y.b.start)));
  }
  function setMissedHidden(keys, on) {
    const h = Object.assign({}, data.settings.missedHidden || {});
    keys.forEach((k) => { if (on) h[k] = Date.now(); else delete h[k]; });
    data.settings.missedHidden = h; touch(data.settings); persist(true); render();
  }
  // blocks dragged off the timeline to wait for another day (kept in the settings record so they sync)
  const parkedItems = () => (data.settings.parked || []).filter((x) => x && !x.deleted);
  function setParked(arr) { data.settings.parked = arr; touch(data.settings); persist(true); render(); }
  function parkBlock(date, id) {
    const plan = resolvePlan(date), b = plan.blocks.find((x) => x.id === id); if (!b) return false;
    if (blockActual(date, id) > 0) { toast('You already studied this block, so it stays on the timeline'); render(); return false; }
    const item = { id: uid(), topic: b.topic || defaultLabel(b.type), type: b.type, priority: b.priority, dur: blockDur(b), from: date, at: Date.now() };
    const before = clone(b);
    data.settings.parked = parkedItems().concat([item]); touch(data.settings);
    savePlan(date, (next) => { next.blocks = next.blocks.filter((x) => x.id !== id); });
    toast(`${item.topic} moved to Tomorrow's topics`, () => { data.settings.parked = parkedItems().filter((x) => x.id !== item.id); touch(data.settings); savePlan(date, (next) => { next.blocks.push(before); }); });
    return true;
  }
  function missedCard() {
    const pk = parkedItems().slice().sort((a, b) => b.at - a.at), miss = missedBlocks(), list = pk.map((x) => ({ pk: x })).concat(miss), open = ui.ms.open, shown = ui.ms.all ? list : list.slice(0, 15);
    const row = (m, i) => m.pk ? `<li>
      <div class="ms-when"><b>Parked</b><span>${fmtShort(m.pk.from)}</span></div>
      <div class="ms-main"><span class="dot" style="background:${cat(m.pk.type).color}"></span><span class="ms-nm">${esc(m.pk.topic)}</span> <small>${fmtDur(m.pk.dur)}</small></div>
      <span class="ib-add"><button class="btn sm primary" data-action="pk-add" data-id="${m.pk.id}">+ Timeline</button><button class="imp-x" data-action="pk-del" data-id="${m.pk.id}" aria-label="Remove from list" title="Remove from list">×</button></span>
    </li>` : `<li>
      <div class="ms-when"><b>${fmtShort(m.date)}</b><span>${parseYmd(m.date).toLocaleDateString('en-IN', { weekday: 'short' })}</span></div>
      <div class="ms-main"><span class="dot" style="background:${cat(m.b.type).color}"></span><span class="ms-nm">${esc(m.b.topic)}</span> <small>${m.b.start}–${m.b.end} · ${fmtDur(blockDur(m.b))}</small></div>
      <span class="ib-add"><button class="btn sm primary" data-action="ms-add" data-k="${esc(m.key)}">+ Timeline</button><button class="imp-x" data-action="ms-hide" data-k="${esc(m.key)}" aria-label="Remove from list" title="Remove from list">×</button></span>
    </li>`;
    return `<div class="card ms">
      <div class="ib-head"><h2 class="ms-title">Tomorrow's topics${list.length ? ` <span class="ms-n">${list.length}</span>` : ''}</h2><button class="btn sm" data-action="ms-toggle">${open ? 'Hide' : 'Show'}</button></div>
      ${!open ? `<p class="note ib-sum">${list.length ? `${list.length} ${list.length === 1 ? 'topic' : 'topics'} waiting` : 'Nothing waiting'}</p>`
        : list.length ? `<ul class="ms-list">${shown.map(row).join('')}</ul>
          <div class="imp-foot">${list.length > 15 ? `<button class="linkbtn" data-action="ms-more">${ui.ms.all ? 'Show fewer' : `Show all ${list.length}`}</button>` : ''}<button class="linkbtn" data-action="ms-clear">Remove all from list</button></div>`
        : '<p class="note imp-empty">Drag a block here from the timeline to save it for tomorrow. Blocks you plan but never start show up here too, so nothing slips away.</p>'}
    </div>`;
  }

  // 💬 badge on a planned block; tap it to see the notes of that topic
  function blockNotesHtml(b) {
    if (!b.topic || ['break', 'sleep'].includes(skind(b))) return '';
    const ns = topicNotes(b.topic); if (!ns.length) return '';
    const key = 'b:' + b.id;
    return `<button class="nt-badge" data-action="nt-toggle" data-k="${key}">💬 ${ns.length} ${ns.length === 1 ? 'note' : 'notes'}</button>${ui.nt[key] ? `<div class="nt-pop">${notesList(ns)}</div>` : ''}`;
  }
  const TL_H = 56; // pixels per hour on the timeline
  function timelineHtml(date, blocks, plan) {
    const MIN_VIS = Math.ceil(24 / TL_H * 60); // shortest drawn block (~24 min tall) so labels stay readable
    const items = blocks.map((b) => { const s = offMin(b.start), e = s + blockDur(b); return { b, s, e, ev: Math.max(e, s + MIN_VIS) }; }).sort((x, y) => x.s - y.s || y.e - x.e);
    const total = Math.max(1440, ...items.map((i) => i.e));
    let cluster = [], cEnd = -1, laneEnds = [];
    const flush = () => { const n = Math.max(1, ...cluster.map((i) => i.lane + 1)); cluster.forEach((i) => { i.n = n; }); cluster = []; };
    items.forEach((it) => {
      if (it.s >= cEnd) { flush(); laneEnds = []; cEnd = it.ev; } else cEnd = Math.max(cEnd, it.ev);
      let l = laneEnds.findIndex((e) => e <= it.s);
      if (l < 0) { l = laneEnds.length; laneEnds.push(it.ev); } else laneEnds[l] = it.ev;
      it.lane = l; cluster.push(it);
    });
    flush();
    let hoursHtml = '';
    for (let i = 0; i <= Math.ceil(total / 60); i++) hoursHtml += `<div class="tl-hour" style="top:${i * TL_H}px"><span>${fromMin(anchorMin() + i * 60)}</span></div>`;
    const blk = items.map(({ b, s, e, lane, n }) => {
      const st = blockStatus(date, b, plan);
      return `<div class="tb st-${st.key}" data-action="tt-sheet" data-id="${b.id}" title="${esc(b.topic || defaultLabel(b.type))} · ${b.start}–${b.end} · ${fmtDur(e - s)} · ${st.label}"
        style="--c:${cat(b.type).color};top:${s / 60 * TL_H}px;height:${Math.max(22, (e - s) / 60 * TL_H)}px;left:calc(${lane / n * 100}% + 2px);width:calc(${100 / n}% - 4px)">
        <b>${esc(b.topic || defaultLabel(b.type))}</b><span>${b.start}–${b.end}</span><i class="tb-dur">${fmtDur(e - s)}</i>${(e - s) / 60 * TL_H >= 36 && b.topic && !['break', 'sleep'].includes(skind(b)) && topicNotes(b.topic).length ? `<i class="tb-nt">💬 ${topicNotes(b.topic).length}</i>` : ''}<div class="tb-rs"></div></div>`;
    }).join('');
    const ghosts = suggFor(date).map((g) => { const s = offMin(g.start), d = blockDur(g);
      return `<div class="tb sg" data-action="sg-open" data-id="${g.id}" title="Suggested: ${esc(g.topic)} · ${g.start}–${g.end} · ${fmtDur(d)}" style="top:${s / 60 * TL_H}px;height:${Math.max(22, d / 60 * TL_H)}px;left:2px;width:calc(100% - 4px)"><b>${g.type === 'break' ? '☕' : '✨'} ${esc(g.topic)}</b><span>${g.start}–${g.end}</span><i class="tb-dur" style="opacity:1">${fmtDur(d)}</i></div>`; }).join('');
    let now = '';
    if (date === activePlanDate()) {
      const m = (Date.now() - anchorMs(date)) / 60000;
      if (m >= 0 && m <= total) now = `<div class="tl-now" style="top:${m / 60 * TL_H}px"></div>`;
    }
    return `<p class="note" style="margin-bottom:10px">Tap a block to start it, mark it done or change it. Drag it to move it (on a phone, press and hold first), or drag its bottom edge to resize.</p>
      <div class="tl" style="height:${total / 60 * TL_H}px">${hoursHtml}<div class="tl-lane">${blk}${ghosts}${now}</div></div>`;
  }

  // drag to move / resize on the timeline. Mouse and pen: press and drag. Touch: press and HOLD a block until it lifts, then drag
  // (a quick swipe still scrolls the page); the bottom strip resizes at once. Touch snaps to 15 minutes and shows a label above the finger.
  let drag = null, justDragged = false, press = null, scrollTick = null, dragTip = null;
  const LONG_PRESS_MS = 420, scroller = () => document.querySelector('main') || document.scrollingElement;
  const dragSnap = () => (drag && drag.touch ? 15 : 5);
  function tipShow(x, y, text) {
    if (!dragTip) { dragTip = document.createElement('div'); dragTip.className = 'drag-tip'; document.body.appendChild(dragTip); }
    dragTip.textContent = text; dragTip.style.left = Math.min(window.innerWidth - 90, Math.max(90, x)) + 'px'; dragTip.style.top = Math.max(12, y - 74) + 'px';
  }
  function tipHide() { if (dragTip) { dragTip.remove(); dragTip = null; } }
  function startDrag(tb, rs, e, touch) {
    const date = ttDate(), b = resolvePlan(date).blocks.find((x) => x.id === tb.dataset.id); if (!b) return false;
    const sc = scroller();
    drag = { id: b.id, date, rs, touch, y0: e.clientY, sc0: sc ? sc.scrollTop : 0, cx: e.clientX, cy: e.clientY, s0: offMin(b.start), d0: blockDur(b), el: tb, moved: false, ns: offMin(b.start), nd: blockDur(b) };
    try { tb.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    return true;
  }
  function updateDrag() {
    if (!drag) return;
    const sc = scroller(), dy = (drag.cy - drag.y0) + (sc ? sc.scrollTop - drag.sc0 : 0);
    if (Math.abs(dy) > 3) drag.moved = true;
    if (!drag.moved) return;
    const sn = dragSnap(), mins = Math.round(dy / TL_H * 60 / sn) * sn;
    if (drag.rs) { drag.nd = Math.min(1440, Math.max(5, drag.d0 + mins)); drag.ns = drag.s0; drag.el.style.height = Math.max(22, drag.nd / 60 * TL_H) + 'px'; }
    else { drag.ns = Math.min(1435, Math.max(0, drag.s0 + mins)); drag.nd = drag.d0; drag.el.style.top = drag.ns / 60 * TL_H + 'px'; }
    let card = null;
    if (!drag.rs) { // dragging a block onto the "Tomorrow's topics" card saves it for later
      const under = document.elementFromPoint(drag.cx, drag.cy); card = under && under.closest ? under.closest('.card.ms') : null;
      drag.over = !!card;
      document.querySelectorAll('.card.ms').forEach((c) => c.classList.toggle('ms-drop', c === card));
    }
    const label = `${fromMin(anchorMin() + drag.ns)}–${fromMin(anchorMin() + drag.ns + drag.nd)}`;
    const lab = drag.el.querySelector('span'); if (lab) lab.textContent = label;
    if (drag.touch) tipShow(drag.cx, drag.cy, card ? 'Release to save for tomorrow' : label);
  }
  function autoScroll() { // dragging near the top or bottom edge scrolls the timetable
    if (!drag || !drag.touch) return;
    const sc = scroller(), h = window.innerHeight; if (!sc) return;
    const v = drag.cy < 100 ? -Math.ceil((100 - drag.cy) / 8) : drag.cy > h - 100 ? Math.ceil((drag.cy - (h - 100)) / 8) : 0;
    if (v) { sc.scrollTop += v; updateDrag(); }
  }
  function pressCancel() { if (press) { clearTimeout(press.timer); press = null; } }
  document.addEventListener('pointerdown', (e) => {
    if (ui.page !== 'timetable') return;
    const tb = e.target.closest('.tb'); if (!tb) return;
    const rs = !!e.target.closest('.tb-rs'), touch = e.pointerType === 'touch';
    if (touch && !rs) { // wait for a long press; moving first means the person is scrolling
      pressCancel();
      press = { x: e.clientX, y: e.clientY, id: e.pointerId, tb, timer: setTimeout(() => {
        const pr = press; press = null; if (!pr || drag) return;
        if (!startDrag(pr.tb, false, { clientX: pr.x, clientY: pr.y, pointerId: pr.id }, true)) return;
        drag.moved = true; pr.tb.classList.add('lift'); tipShow(pr.x, pr.y, `${pr.tb.querySelector('span') ? pr.tb.querySelector('span').textContent : ''}`);
        try { navigator.vibrate && navigator.vibrate(18); } catch { /* ignore */ }
        clearInterval(scrollTick); scrollTick = setInterval(autoScroll, 16);
      }, LONG_PRESS_MS) };
      return;
    }
    if (!startDrag(tb, rs, e, touch)) return;
    e.preventDefault();
  });
  document.addEventListener('pointermove', (e) => {
    if (press) { if (Math.abs(e.clientX - press.x) > 9 || Math.abs(e.clientY - press.y) > 9) pressCancel(); return; }
    if (!drag) return;
    drag.cx = e.clientX; drag.cy = e.clientY; updateDrag();
  });
  // once a block is lifted the finger must move the block, not the page
  document.addEventListener('touchmove', (e) => { if (drag && drag.touch && !drag.rs) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.tb')) e.preventDefault(); });
  const endDrag = () => {
    pressCancel(); clearInterval(scrollTick); scrollTick = null; tipHide();
    if (!drag) return;
    const d = drag; drag = null;
    document.querySelectorAll('.card.ms.ms-drop').forEach((c) => c.classList.remove('ms-drop'));
    d.el.classList.remove('lift');
    if (!d.moved) return;
    justDragged = true; setTimeout(() => { justDragged = false; }, 120);
    if (d.over && !d.rs) { parkBlock(d.date, d.id); return; }
    if (d.ns === d.s0 && d.nd === d.d0) { render(); return; }
    savePlan(d.date, (next) => {
      const b = next.blocks.find((x) => x.id === d.id);
      if (b) { b.start = fromMin(anchorMin() + d.ns); b.end = fromMin(anchorMin() + d.ns + d.nd); }
    });
  };
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'tt-quick') { e.preventDefault(); actions['tt-quick-add'](); }
  });
  // keep statuses ("Upcoming" -> "Now" -> "Missed") fresh while the page is open
  setInterval(() => {
    if (ui.page !== 'timetable' || drag || document.hidden) return;
    if (typingNow() || $('#modal-root').innerHTML) return;
    render();
  }, 30000);

  // ---------- block sheet (tap a block on the timeline) ----------
  const DUR_PRESETS = [[15, '15m'], [30, '30m'], [60, '1h'], [120, '2h']];
  let sheetCtx = null;
  function blockSheet(date, id) {
    sheetCtx = { date, id };
    const plan = resolvePlan(date), b = plan.blocks.find((x) => x.id === id); if (!b) return;
    const st = blockStatus(date, b, plan), dur = blockDur(b), active = date === activePlanDate();
    const act = st.act ? ` · did ${short(st.act)}` : '';
    const btn = [];
    if (active && st.key !== 'skipped') btn.push(`<button class="btn primary" data-action="bs-start" data-id="${id}">▶ ${st.act && st.key !== 'done' ? 'Resume' : 'Start'}</button>`);
    if (active && st.key !== 'skipped' && st.key !== 'done' && skind(b) === 'study') btn.push(`<button class="btn" data-action="bs-start-ten" data-id="${id}" title="No pressure: stop any time, +bonus at 5 minutes">⚡ Just 5 min</button>`);
    if (st.early) btn.push(`<button class="btn" data-action="bs-done" data-id="${id}" data-on="0">Reopen</button>`);
    else if (st.act > 0 && st.key !== 'done' && st.key !== 'skipped') btn.push(`<button class="btn" data-action="bs-done" data-id="${id}" data-on="1">✓ Mark done</button>`);
    btn.push(`<button class="btn" data-action="bs-skip" data-id="${id}">${st.key === 'skipped' ? 'Unskip' : 'Skip'}</button>`);
    if (!st.act && b.topic && !['break', 'sleep'].includes(skind(b))) btn.push(`<button class="btn" data-action="bs-park" data-id="${id}">Save for tomorrow</button>`);
    btn.push(`<button class="btn" data-action="bs-edit" data-id="${id}">Edit</button>`);
    btn.push(`<button class="btn danger" data-action="tt-del-modal" data-id="${id}">Delete</button>`);
    $('#modal-root').innerHTML = `
      <div class="overlay" data-action="modal-bg">
        <div class="modal bs" role="dialog" aria-label="Block">
          <h3>${esc(b.topic || defaultLabel(b.type))}</h3>
          <p class="note" style="margin:-6px 0 12px">${b.start}–${b.end} · ${fmtDur(dur)} · ${st.label}${act}</p>
          <div class="bsh-row"><span class="bs-l">Start</span><div class="bs-st">${[-30, -5].map((m) => `<button class="bs-b" data-action="bs-shift" data-id="${id}" data-m="${m}">−${Math.abs(m)}</button>`).join('')}<b>${b.start}</b>${[5, 30].map((m) => `<button class="bs-b" data-action="bs-shift" data-id="${id}" data-m="${m}">+${m}</button>`).join('')}</div></div>
          <div class="bsh-row"><span class="bs-l">Length</span><div class="bs-st">${[-30, -5].map((m) => `<button class="bs-b" data-action="bs-grow" data-id="${id}" data-m="${m}">−${Math.abs(m)}</button>`).join('')}<b>${fmtDur(dur)}</b>${[5, 30].map((m) => `<button class="bs-b" data-action="bs-grow" data-id="${id}" data-m="${m}">+${m}</button>`).join('')}</div></div>
          <div class="bs-pre">${DUR_PRESETS.map(([m, l]) => `<button class="dchip ${dur === m ? 'on' : ''}" data-action="bs-dur" data-id="${id}" data-m="${m}">${l}</button>`).join('')}</div>
          ${(() => { if (!b.topic || ['break', 'sleep'].includes(skind(b))) return ''; const ns = topicNotes(b.topic); return `<div class="bs-nh">💬 Notes from your sessions <span class="nt-hd"><small>${ns.length ? ns.length + ' · newest first' : 'none yet'}</small><button class="btn sm" data-action="nt-add" data-topic="${esc(b.topic)}">＋ Add</button></span></div>${ns.length ? `<div class="bs-notes">${notesList(ns)}</div>` : ''}`; })()}
          ${st.act > 0 || st.key === 'skipped' ? '' : '<p class="note" style="margin-bottom:10px">Start it to track the time. Once you have studied some of it you can mark it done.</p>'}
          <div class="foot wrap">${btn.join('')}<button class="btn" data-action="modal-close">Close</button></div>
        </div>
      </div>`;
  }
  // sheet steppers: move the start or change the length by a few minutes, then reopen the sheet
  function nudgeBlock(id, dStart, dLen) {
    const date = ttDate(), b = resolvePlan(date).blocks.find((x) => x.id === id); if (!b) return;
    const d = Math.min(1440, Math.max(5, blockDur(b) + dLen)), st = Math.min(1440 - d, Math.max(0, offMin(b.start) + dStart));
    savePlan(date, (next) => { const x = next.blocks.find((y) => y.id === id); if (x) { x.start = fromMin(anchorMin() + st); x.end = fromMin(anchorMin() + st + d); } });
    blockSheet(date, id);
  }
  function setBlockLen(date, id, m) {
    savePlan(date, (next) => { const b = next.blocks.find((x) => x.id === id); if (b) b.end = fromMin(toMin(b.start) + m); });
  }

  // ---------- suggest a plan (today only; nothing is saved until you accept) ----------
  const suggFor = (date) => (ui.tt.sugg && ui.tt.sugg.date === date ? ui.tt.sugg.blocks : []);
  // what the app has learned from you: topics you add are favoured, topics you remove are held back
  const sugAdj = (t) => (t ? Math.min(4, t.sugAcc || 0) - Math.min(8, (t.sugRej || 0) * 2) : 0);
  const sugNote = (t, key, d) => { if (!t) return; t[key] = (t[key] || 0) + d; touch(t); };
  const topicByName = (n) => live(data.topics).find((x) => x.name.toLowerCase() === String(n || '').toLowerCase());
  const sugSkipNames = () => { const k = data.settings.sugSkip; return k && k.date === todayStr() ? k.names : []; };
  const breaksOn = () => data.settings.sugBreak !== false;
  // time of day: how well you focus around each hour (your own ratings, blended with a sensible default curve)
  function hourScores() {
    const sum = Array(24).fill(0), cnt = Array(24).fill(0); let rated = 0;
    live(data.sessions).forEach((s) => { if (skind(s) !== 'study' || !(s.focus >= 1 && s.focus <= 5) || s.seconds < 900) return; const h = new Date(s.start).getHours(); sum[h] += s.focus; cnt[h]++; rated++; });
    const curve = (h) => (h < 6 ? 0.3 : h < 8 ? 0.7 : h < 12 ? 1 : h < 15 ? 0.6 : h < 18 ? 0.8 : h < 21 ? 0.7 : 0.4);
    const sc = Array.from({ length: 24 }, (_, h) => { let n = 0, t = 0; for (let k = -1; k <= 1; k++) { const x = (h + k + 24) % 24; n += cnt[x]; t += sum[x]; } return (t + 3 * (2.2 + 1.6 * curve(h))) / (n + 3); });
    return { sc, fromData: rated >= 6 };
  }
  // every topic that may be suggested right now, best first (weak / new / due, then what you tend to accept)
  function sugCandidates(skipNames) {
    const used = new Set(skipNames), out = [];
    const add = (r, t, subjId) => { const adj = sugAdj(t); out.push({ name: r.name, why: r.why + (adj >= 2 ? ' · you often add this' : ''), tag: r.tag, score: r.score + adj, heavy: r.tag === 'Weak' || r.tag === 'New', subj: subjId || '' }); };
    live(data.subjects).forEach((sj) => topicRecs(sj.id).forEach((r) => { if (r.tag !== 'Today' && !used.has(r.name.toLowerCase())) add(r, topicByName(r.name), sj.id); }));
    live(data.topics).filter((t) => !t.subjectId && kindOf(t.type) === 'study' && !t.noSuggest && !used.has(t.name.toLowerCase())).forEach((t) => add({ name: t.name, why: 'Not in a subject', tag: '', score: 0 }, t, ''));
    // versions of one topic (Percentage, Percentage v2 …) compete as one: only the best version is offered
    const fam = new Map();
    out.forEach((c) => { const f = famOfName(c.name, topicByName(c.name)); c.famKey = f.key + '|' + c.subj; c.famLabel = f.label; const cur = fam.get(c.famKey); if (!cur) fam.set(c.famKey, { best: c, n: 1 }); else { cur.n++; if (c.score > cur.best.score) cur.best = c; } });
    const res = [...fam.values()].map(({ best, n }) => (n > 1 ? { ...best, why: best.why + ` · best of ${n} ${best.famLabel} versions` } : best));
    return res.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }
  // short breaks between study blocks that follow each other (switchable)
  function addBreaks(blocks, plan) {
    const rest = blocks.filter((b) => !b.brkFor);
    if (!breaksOn()) return rest;
    const study = rest.filter((b) => skind(b) === 'study');
    const others = plan.blocks.filter((b) => !plan.skipped.includes(b.id) && skind(b) === 'study').map((b) => [offMin(b.start), offMin(b.start) + blockDur(b)]);
    const all = study.map((b) => [offMin(b.start), offMin(b.start) + blockDur(b)]).concat(others), res = rest.slice();
    study.forEach((b) => {
      const e = offMin(b.start) + blockDur(b), nxt = all.filter(([s0]) => s0 >= e).map(([s0]) => s0).sort((x, y) => x - y)[0];
      if (nxt === undefined || nxt - e < 10 || nxt - e > 45) return;
      res.push({ id: uid(), start: fromMin(anchorMin() + e), end: fromMin(anchorMin() + e + 10), topic: 'Break', type: 'break', priority: 'low', note: '', why: 'Rest before the next block', tag: '', brkFor: b.id });
    });
    return res;
  }
  function buildSuggestion(mode) {
    const date = activePlanDate(), plan = resolvePlan(date), now = Date.now();
    const nowOff = Math.max(0, Math.ceil((now - anchorMs(date)) / 60000 / 5) * 5);
    const sleeps = plan.blocks.filter((b) => !plan.skipped.includes(b.id) && skind(b) === 'sleep' && offMin(b.start) > nowOff).map((b) => offMin(b.start));
    const limit = Math.min(1440, sleeps.length ? Math.min(...sleeps) : offMin('23:00') || 1440);
    const busy = plan.blocks.filter((b) => !plan.skipped.includes(b.id)).map((b) => [offMin(b.start), offMin(b.start) + blockDur(b)]).sort((x, y) => x[0] - y[0]);
    const gaps = []; let cur = nowOff;
    busy.forEach(([x, y]) => { if (x > cur) gaps.push([cur, Math.min(x, limit)]); cur = Math.max(cur, y); });
    if (cur < limit) gaps.push([cur, limit]);
    let target = null; // study minutes still missing for the daily goal
    if (mode === 'goal') {
      const td = todayStr(), studied = Math.round(live(data.sessions).filter((x) => x.date === td && skind(x) === 'study').reduce((n, x) => n + x.seconds, 0) / 60) + (data.timer && isStudyTimer(data.timer) ? Math.round(elapsedMs(data.timer) / 60000) : 0);
      const planned = plan.blocks.filter((b) => !plan.skipped.includes(b.id) && skind(b) === 'study' && blockTimes(date, b).endMs > now).reduce((n, b) => n + Math.max(0, blockDur(b) - Math.round(blockActual(date, b.id) / 60)), 0);
      target = Math.max(0, (data.settings.dailyGoalMin || 0) - studied - planned);
      if (target < 15) return { blocks: [], note: 'Your goal is already covered by what you have done and planned.' };
    }
    // 1) free slots
    const chunk = defaultBlockMin(), slots = []; let left = target;
    for (const [a, z] of gaps) {
      let c = a;
      while (z - c >= 30 && (left === null || left > 0)) {
        let len = Math.min(chunk, z - c); if (left !== null) len = Math.min(len, left);
        len = Math.floor(len / 5) * 5; if (len < 15) break;
        slots.push({ off: c, len }); c += len + 10; if (left !== null) left -= len;
      }
    }
    if (!slots.length) return { blocks: [], note: 'There is no free time left today to plan.' };
    // 2) topics, mixing subjects (the best of each subject in turn)
    const used = new Set(plan.blocks.map((b) => (b.topic || '').toLowerCase()).concat(sugSkipNames().map((x) => x.toLowerCase())));
    const cands = sugCandidates([...used]); if (!cands.length) return { blocks: [], note: 'No topics to suggest yet. Add some in Topics & Presets first, or restore hidden ones.' };
    const bySubj = new Map(); cands.forEach((c) => { if (!bySubj.has(c.subj)) bySubj.set(c.subj, []); bySubj.get(c.subj).push(c); });
    const lists = [...bySubj.values()].sort((a, b) => b[0].score - a[0].score); let li = 0;
    const next = () => { for (let i = 0; i < lists.length; i++) { const l = lists[(li + i) % lists.length]; if (l.length) { li = (li + i + 1) % lists.length; return l.shift(); } } return null; };
    const picks = []; while (picks.length < slots.length) { const t = next(); if (!t) break; picks.push(t); }
    // 3) hard topics (weak, new) go to your best focus hours
    const hs = hourScores(), slotScore = (s) => hs.sc[Math.floor(((anchorMin() + s.off) % 1440) / 60)];
    const useSlots = slots.slice().sort((a, b) => slotScore(b) - slotScore(a)).slice(0, picks.length);
    const order = picks.slice().sort((a, b) => (b.heavy - a.heavy) || (b.score - a.score));
    const pairs = useSlots.map((s, i) => ({ s, t: order[i] })).sort((x, y) => x.s.off - y.s.off);
    let out = pairs.map(({ s, t }) => {
      const rec = topicByName(t.name), len = rec && rec.sugMin ? Math.min(s.len, rec.sugMin) : s.len;
      return { id: uid(), start: fromMin(anchorMin() + s.off), end: fromMin(anchorMin() + s.off + len), topic: t.name, type: 'study', priority: 'medium', note: '', why: t.why, tag: t.tag, heavy: t.heavy };
    });
    const bestOff = useSlots[0] ? useSlots[0].off : 0, bh = fromMin(anchorMin() + bestOff);
    const hint = out.some((b) => b.heavy) ? (hs.fromData ? `Hard topics (weak, new) are placed in your best focus hours, around ${bh}.` : `Hard topics (weak, new) are placed earlier in the day. Rate your focus after sessions and I will learn your best hours.`) : '';
    out = addBreaks(out, plan);
    return { blocks: out, note: '', hint };
  }
  function suggSync() { // after a block is removed or the break switch is flipped
    const g = ui.tt.sugg; if (!g) return;
    const plan = resolvePlan(g.date), study = g.blocks.filter((b) => !b.brkFor);
    g.blocks = addBreaks(study, plan);
    if (!g.blocks.some((b) => b.type !== 'break')) ui.tt.sugg = null;
  }
  function suggHtml(date) {
    const g = suggFor(date); if (!g.length) return '';
    const st = g.filter((x) => x.type !== 'break'), tot = st.reduce((n, x) => n + blockDur(x), 0);
    return `<div class="sg-ban"><div class="sg-h"><b>✨ Suggested for today</b><span>${st.length} ${st.length === 1 ? 'block' : 'blocks'} · ${fmtDur(tot)} study · ${ui.tt.sugg.mode === 'goal' ? 'to reach your goal' : 'full day'}</span></div>
      <label class="sw-row"><input type="checkbox" data-change="sg-break" ${breaksOn() ? 'checked' : ''}> <span>Add breaks between blocks</span></label>
      ${ui.tt.sugg.hint ? `<div class="note" style="margin:2px 0 6px">${esc(ui.tt.sugg.hint)}</div>` : ''}
      ${sortBlocks(g).map((x) => x.type === 'break'
        ? `<div class="sg-row brk"><div><b>${x.start}–${x.end}</b> ☕ Break<small>${fmtDur(blockDur(x))}</small></div><div class="sg-b"><button class="btn sm" data-action="sg-accept" data-id="${x.id}">Add</button><button class="btn sm" data-action="sg-drop" data-id="${x.id}" aria-label="Remove">✕</button></div></div>`
        : `<div class="sg-row"><div><b>${x.start}–${x.end}</b> ${esc(x.topic)}<small>${esc(x.why || '')}${x.tag ? ' · ' + x.tag : ''} · ${fmtDur(blockDur(x))}</small></div><div class="sg-b"><button class="btn sm primary" data-action="sg-accept" data-id="${x.id}">Add</button><button class="btn sm" data-action="sg-swap" data-id="${x.id}" title="Swap for another topic" aria-label="Swap topic">⇄</button><button class="btn sm" data-action="sg-drop" data-id="${x.id}" aria-label="Remove">✕</button></div></div>`).join('')}
      <div class="row" style="margin-top:10px"><button class="btn primary" data-action="sg-accept-all">Accept all</button><button class="btn" data-action="sg-clear">Dismiss</button><span class="note">Only for today. It learns from what you add, swap or remove.</span></div></div>`;
  }
  function swapSugg(id) {
    const g = ui.tt.sugg && ui.tt.sugg.blocks.find((x) => x.id === id); if (!g || g.type === 'break') return;
    const plan = resolvePlan(activePlanDate()), taken = new Set(plan.blocks.map((b) => (b.topic || '').toLowerCase()).concat(ui.tt.sugg.blocks.map((b) => (b.topic || '').toLowerCase()), (g.tried || []).map((x) => x.toLowerCase()), sugSkipNames().map((x) => x.toLowerCase())));
    const c = sugCandidates([...taken])[0];
    if (!c) { toast('No other topic to swap in'); return; }
    sugNote(topicByName(g.topic), 'sugRej', 0.5); persist(true);
    g.tried = (g.tried || []).concat(g.topic); g.topic = c.name; g.why = c.why; g.tag = c.tag; g.heavy = c.heavy;
    const rec = topicByName(c.name); if (rec && rec.sugMin && blockDur(g) > rec.sugMin) g.end = fromMin(toMin(g.start) + rec.sugMin);
    render();
  }
  function dropSugg(id) {
    const g = suggFor(ttDate()).find((x) => x.id === id); if (!g) return;
    if (g.type === 'break') { ui.tt.sugg.blocks = ui.tt.sugg.blocks.filter((x) => x.id !== id); if (!ui.tt.sugg.blocks.some((x) => x.type !== 'break')) ui.tt.sugg = null; render(); return; }
    const t = topicByName(g.topic), dur = blockDur(g), half = Math.max(15, Math.round(dur / 2 / 5) * 5);
    const opt = (v, label, hint, on) => `<label class="why-opt"><input type="radio" name="sg-why" value="${v}" ${on ? 'checked' : ''}><span><b>${label}</b><small>${hint}</small></span></label>`;
    openModal('Why remove it?', `
      <p style="line-height:1.55;margin-bottom:10px"><b>${esc(g.topic)}</b><br><span class="note">${g.start}–${g.end} · ${fmtDur(dur)}</span></p>
      <div class="why-list">
        ${opt('rm', 'Just remove this one', 'Nothing else changes.', true)}
        ${t && dur > 15 ? opt('long', 'Too long', `Make it ${fmtDur(half)} now, and use ${fmtDur(half)} blocks for this topic from now on.`) : ''}
        ${t ? opt('today', 'Not today', 'Skip this topic until tomorrow.') : ''}
        ${t ? opt('never', 'Never suggest this topic', 'It stays in your topics. Undo it in Topics &amp; Presets with "Allow again".') : ''}
      </div>`,
    () => {
      const why = (document.querySelector('input[name=sg-why]:checked') || {}).value || 'rm', key = (g.topic || '').toLowerCase();
      const drop = (pred) => { ui.tt.sugg.blocks = ui.tt.sugg.blocks.filter((x) => !pred(x)); };
      if (why === 'long' && t) { t.sugMin = half; sugNote(t, 'sugRej', 0.5); g.end = fromMin(toMin(g.start) + half); persist(true); suggSync(); render(); toast(`${g.topic}: ${fmtDur(half)} blocks from now on`); return; }
      if (why === 'today' && t) { const k = data.settings.sugSkip; data.settings.sugSkip = { date: todayStr(), names: [...new Set([...(k && k.date === todayStr() ? k.names : []), g.topic])] }; touch(data.settings); sugNote(t, 'sugRej', 0.5); drop((x) => (x.topic || '').toLowerCase() === key); }
      else if (why === 'never' && t) { t.noSuggest = true; sugNote(t, 'sugRej', 1); drop((x) => (x.topic || '').toLowerCase() === key); }
      else { sugNote(t, 'sugRej', 1); drop((x) => x.id === id); }
      persist(true); suggSync(); render();
      if (why === 'never') toast(`${g.topic} will not be suggested again`); else if (why === 'today') toast(`${g.topic} skipped for today`);
    }, 'Remove');
  }
  function acceptSugg(ids) {
    const date = activePlanDate(), pick = suggFor(date).filter((x) => ids.includes(x.id)); if (!pick.length) return;
    const sc = ui.tt.scope; ui.tt.scope = 'day'; // never repeat today's suggestions on the days after
    try { savePlan(date, (next) => { pick.forEach((x) => { const { why, tag, heavy, brkFor, tried, ...rec } = x; next.blocks.push(rec); }); }); } finally { ui.tt.scope = sc; }
    pick.filter((x) => x.type !== 'break').forEach((x) => sugNote(topicByName(x.topic), 'sugAcc', 1)); persist(true);
    ui.tt.sugg.blocks = ui.tt.sugg.blocks.filter((x) => !ids.includes(x.id));
    if (!ui.tt.sugg.blocks.some((x) => x.type !== 'break')) ui.tt.sugg = null;
    render(); toast(`Added ${pick.length} ${pick.length === 1 ? 'block' : 'blocks'} to today`);
  }

  function blockModal(date, existing) {
    const now = new Date(), r5 = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5;
    const b = existing || { start: date === activePlanDate() ? fromMin(r5) : fromMin(anchorMin()), end: '', topic: '', type: 'study', priority: 'medium', note: '' };
    if (!b.end) b.end = fromMin(toMin(b.start) + 60);
    openModal(existing ? 'Edit block' : 'Add block', `
      <div class="field"><label>Topic / activity</label>
        <input type="text" id="b-topic" list="b-topics" value="${esc(b.topic)}" placeholder="e.g. Ratio v5, Workout, Dinner" autocomplete="off">
        <datalist id="b-topics">${live(data.topics).map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist></div>
      <div class="row">
        <div class="field grow"><label>Type</label><select id="b-type">${optHtml(b.type)}</select></div>
      </div>
      <div class="row">
        <div class="field grow"><label>From</label><input type="time" id="b-start" data-bind="b-calc" value="${b.start}"></div>
        <div class="field grow"><label>To</label><input type="time" id="b-end" data-bind="b-calc" value="${b.end}"></div>
      </div>
      <div class="dchips" style="margin:-4px 0 8px">${DUR_PRESETS.map(([m, l]) => `<button type="button" class="dchip" data-action="b-preset" data-m="${m}">${l}</button>`).join('')}</div>
      <div class="note" id="b-dur" style="margin:-2px 0 14px"></div>
      <div class="field"><label>Note (optional)</label><input type="text" id="b-note" value="${esc(b.note || '')}"></div>
      ${existing ? `<button class="btn danger sm" data-action="tt-del-modal" data-id="${existing.id}">Delete this block</button>` : ''}`,
    () => {
      const start = $('#b-start').value, end = $('#b-end').value;
      if (!start || !end) { toast('Set both times'); return false; }
      if (start === end) { toast('Start and end cannot be the same'); return false; }
      const rec = { id: existing ? existing.id : uid(), start, end, topic: $('#b-topic').value.trim(), type: $('#b-type').value, priority: (existing && existing.priority) || 'medium', note: $('#b-note').value.trim() };
      if (rec.topic) ensureTopic(rec.topic, rec.type, rec.priority);
      savePlan(date, (next) => {
        const i = existing ? next.blocks.findIndex((x) => x.id === existing.id) : -1;
        if (i >= 0) next.blocks[i] = rec; else next.blocks.push(rec);
      });
    });
    updateBlockDur();
  }
  function updateBlockDur() {
    const el = $('#b-dur'); if (!el) return;
    const s = $('#b-start').value, e = $('#b-end').value;
    if (!s || !e || s === e) { el.textContent = ''; return; }
    const d = blockDur({ start: s, end: e });
    el.textContent = `Duration ${fmtDur(d)}${toMin(e) < toMin(s) ? ' (ends after midnight)' : ''}`;
  }

  // ---------- link between activity-log entries and timetable blocks ----------
  function linkNote(s) {
    const b = resolvePlan(s.planDate).blocks.find((x) => x.id === s.blockId);
    const label = b ? `${b.start}–${b.end} ${esc(b.topic || defaultLabel(b.type))}` : 'a block that is no longer in the plan';
    return `<div class="note" style="margin-bottom:10px">Counts towards timetable block: <b>${label}</b> <button class="linkbtn" data-action="entry-unlink" data-id="${s.id}">Unlink</button></div>`;
  }
  // after adding an entry by hand: if it overlaps a planned block, ask before linking
  function offerBlockMatch(rec) {
    const end = rec.start + rec.seconds * 1000;
    let best = null;
    const sd = ymd(new Date(rec.start));
    [addDays(sd, -1), sd].forEach((pd) => {
      const plan = resolvePlan(pd);
      plan.blocks.forEach((b) => {
        if (b.type !== rec.type || plan.skipped.includes(b.id)) return;
        if (blockActual(pd, b.id) >= blockDur(b) * 60 * 0.9) return;
        const { startMs, endMs } = blockTimes(pd, b);
        const ov = Math.min(end, endMs) - Math.max(rec.start, startMs);
        if (ov <= 0) return;
        if (Math.max(ov / (rec.seconds * 1000), ov / (endMs - startMs)) >= 0.5 && (!best || ov > best.ov)) best = { pd, b, ov };
      });
    });
    if (!best) return;
    const label = `${best.b.start}–${best.b.end} ${best.b.topic || defaultLabel(best.b.type)}`;
    if (confirm(`This entry overlaps your planned block "${label}".\n\nCount it towards that block?`)) { rec.blockId = best.b.id; rec.planDate = best.pd; touch(rec); }
  }
  function updateEnd() {
    const el = $('#m-end'); if (!el) return;
    const d = $('#m-date').value, t = $('#m-time').value;
    const secs = (parseInt($('#m-h').value, 10) || 0) * 3600 + (parseInt($('#m-min').value, 10) || 0) * 60;
    if (!d || !t || secs <= 0) { el.textContent = ''; return; }
    const [hh, mm] = t.split(':').map(Number), s = parseYmd(d); s.setHours(hh, mm, 0, 0);
    el.textContent = `Runs ${fmtTime(s.getTime())} → ${fmtTime(s.getTime() + secs * 1000)}`;
  }
  function setStartFields(ms) {
    const d = new Date(Math.round(ms / 60000) * 60000);
    $('#m-date').value = ymd(d); $('#m-time').value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    updateEnd();
  }

  function markBlockDone(date, id, on) {
    const cur = resolvePlan(date), own = ownPlan(date);
    const rec = { blocks: clone(cur.blocks), skipped: [...cur.skipped], completed: [...(cur.completed || [])], updatedAt: Date.now() };
    if (own && own.createdAt) rec.createdAt = own.createdAt;
    rec.completed = on ? [...new Set([...rec.completed, id])] : rec.completed.filter((x) => x !== id);
    data.plans[date] = rec; persist(true); render();
  }
  function completePrompt(date, b, total, dur, after) {
    choiceModal('Is this topic complete?', `
      <p style="line-height:1.55;margin-bottom:6px"><b>${esc(b.topic || defaultLabel(b.type))}</b></p>
      <p class="note" style="margin-bottom:16px">You studied ${short(total)} of the ${short(dur)} you planned. If the topic is finished, the block counts as done.</p>`, [
      { label: 'Not yet', fn: after },
      { label: 'Yes, complete', cls: 'primary', fn: () => { markBlockDone(date, b.id, true); toast('Block marked done', () => markBlockDone(date, b.id, false)); after(); } }
    ]);
  }
  function startFromBlock(date, id, forceMode, justTen) {
    const b = resolvePlan(date).blocks.find((x) => x.id === id); if (!b) return;
    const rem = blockDur(b) * 60 - blockActual(date, id);
    const minutes = rem <= 0 ? blockDur(b) : Math.max(1, Math.ceil(rem / 60));
    const mode = justTen ? 'stopwatch' : (forceMode || (data.settings.blockMode === 'countdown' ? 'countdown' : 'stopwatch'));
    requestStart({ type: b.type, topic: b.topic, priority: b.priority, mode, minutes, planSec: mode === 'stopwatch' && rem > 0 ? rem : 0, blockId: b.id, planDate: date, ...(justTen && skind(b) === 'study' ? { justTen: true } : {}) });
  }

  // "Now / Up next" card on the Today page
  function upNextCard() {
    if (ui.date !== todayStr()) return '';
    const pd = activePlanDate(), plan = resolvePlan(pd);
    if (!plan.blocks.length) return '';
    const now = Date.now();
    const list = sortBlocks(plan.blocks).map((b) => ({ b, ...blockTimes(pd, b), st: blockStatus(pd, b, plan) }));
    // up to 3 blocks that are on now or still to come (finished, skipped and missed ones are left out)
    const items = list.filter((x) => !['done', 'skipped'].includes(x.st.key) && x.endMs > now).slice(0, 3);
    const cur = items.length && items[0].startMs <= now;
    const head = `<h2>${items.length ? (cur ? 'Now in your timetable' : 'Up next') : 'Timetable'} <button class="linkbtn" data-action="nav" data-page="timetable">Open timetable →</button></h2>`;
    if (!items.length) return `<div class="card">${head}<p class="note">Every planned block for today is finished or skipped.</p></div>`;
    return `<div class="card">${head}
      ${items.map((it, k) => { const b = it.b, dur = blockDur(b), now1 = it.startMs <= now;
        return `<div class="blk" style="padding:${k ? '10px' : '0'} 0 0">
        <div class="btime">${b.start} – ${b.end}<small>${fmtDur(dur)}</small></div>
        <div class="bmain"><div class="btopic">${typeDot(b.type)}${esc(b.topic || defaultLabel(b.type))}</div>
          <div class="bmeta">${spill(it.st)}</div>
          ${b.note ? `<div class="note" style="margin-top:4px">${linkify(b.note)}</div>` : ''}</div>
        <div class="bact">${skind(b) === 'study' && it.st.key !== 'done' ? `<button class="btn sm ten" data-action="tt-start-ten" data-date="${pd}" data-id="${b.id}" title="No pressure: stop any time, +bonus at 5 minutes">⚡ Just 5 min</button>` : ''}<button class="btn sm ${k === 0 || now1 ? 'primary' : ''}" data-action="tt-start" data-date="${pd}" data-id="${b.id}">${it.st.act ? 'Resume' : 'Start'}</button></div>
      </div>`; }).join('')}</div>`;
  }

  // Progress page: how much of the planned study time was actually done
  function adhTile(r) {
    const today = todayStr(), now = Date.now(), last = r.to < today ? r.to : today;
    let planned = 0, done = 0, n = 0, nDone = 0;
    for (let d = r.from; d <= last; d = addDays(d, 1)) {
      const plan = resolvePlan(d);
      plan.blocks.forEach((b) => {
        if (skind(b) !== 'study' || plan.skipped.includes(b.id)) return;
        if (blockTimes(d, b).endMs > now) return;
        const dur = blockDur(b) * 60, act = blockActual(d, b.id);
        planned += dur; n++; done += Math.min(dur, act); if (act >= dur * 0.9 || (act > 0 && (plan.completed || []).includes(b.id))) nDone++;
      });
    }
    const pct = planned ? Math.round(done / planned * 100) : null;
    return `<div class="tile"><div class="k">Plan adherence</div><div class="v">${pct === null ? '–' : pct + '%'}</div><div class="s">${pct === null ? 'no planned study yet' : nDone + ' of ' + n + ' study blocks'}</div></div>`;
  }

  // =====================================================================
  //  JOURNAL PAGE
  // =====================================================================

  // =====================================================================
  //  RICH TEXT (journal): tiny whitelist-based editor, no libraries
  // =====================================================================
  const typingNow = () => { const a = document.activeElement || {}; return /INPUT|TEXTAREA|SELECT/.test(a.tagName || '') || !!a.isContentEditable; };
  const RT_TAGS = new Set(['B', 'I', 'U', 'MARK', 'H3', 'H4', 'UL', 'OL', 'LI', 'DIV', 'P', 'SMALL', 'BLOCKQUOTE']);
  // Turns any pasted/edited HTML into a safe subset (no attributes, no scripts). q highlights search hits.
  function rtClean(html, q) {
    const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    const walk = (n) => {
      let o = '';
      n.childNodes.forEach((c) => {
        if (c.nodeType === 3) { o += q ? hl(c.nodeValue, q) : esc(c.nodeValue); return; }
        if (c.nodeType !== 1) return;
        let t = c.tagName;
        if (t === 'SCRIPT' || t === 'STYLE') return;
        if (t === 'BR') { o += '<br>'; return; }
        if (t === 'HR') { o += '<hr>'; return; }
        let inner = walk(c);
        if (t === 'STRONG') t = 'B';
        if (t === 'EM') t = 'I';
        if (t === 'SPAN' || t === 'FONT') {
          const st = c.getAttribute('style') || '';
          if (/font-weight:\s*(bold|[6-9]00)/i.test(st)) inner = '<b>' + inner + '</b>';
          if (/font-style:\s*italic/i.test(st)) inner = '<i>' + inner + '</i>';
          if (/text-decoration[^;]*underline/i.test(st)) inner = '<u>' + inner + '</u>';
          o += inner; return;
        }
        if (RT_TAGS.has(t)) { const l = t.toLowerCase(); o += '<' + l + '>' + inner + '</' + l + '>'; } else o += inner;
      });
      return o;
    };
    return walk(doc.body).replace(/^(?:<div><br><\/div>|<br>)+|(?:<div><br><\/div>|<br>)+$/g, '').trim();
  }
  // Plain-text version of the formatted entry (used for search, word counts, points, previews)
  function rtText(html) {
    const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    const BLOCK = new Set(['DIV', 'P', 'H3', 'H4', 'LI', 'UL', 'OL', 'SMALL', 'BLOCKQUOTE']);
    let out = '';
    const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
    const walk = (n) => n.childNodes.forEach((c) => {
      if (c.nodeType === 3) { out += c.nodeValue; return; }
      if (c.nodeType !== 1) return;
      if (c.tagName === 'BR') { out += '\n'; return; }
      if (c.tagName === 'HR') { nl(); return; }
      const blk = BLOCK.has(c.tagName);
      if (blk) nl();
      if (c.tagName === 'LI') out += (c.parentNode && c.parentNode.tagName === 'OL' ? (Array.prototype.indexOf.call(c.parentNode.children, c) + 1) + '. ' : '• ');
      walk(c);
      if (blk) nl();
    });
    walk(doc.body);
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  const rtFromText = (t) => esc(t || '').replace(/\n/g, '<br>');
  const rtOf = (j) => (j && j.html) ? rtClean(j.html) : rtFromText(j && j.text);
  const RT_BTNS = [['bold', '<b>B</b>', 'Bold (Ctrl+B)'], ['italic', '<i>I</i>', 'Italic (Ctrl+I)'], ['underline', '<u>U</u>', 'Underline (Ctrl+U)'], ['mark', '<span class="rt-hl">A</span>', 'Highlight'],
    ['h3', 'H', 'Heading'], ['h4', 'h', 'Sub-heading'], ['ul', '•', 'Bullet list'], ['ol', '1.', 'Numbered list'], ['hr', '―', 'Divider line'], ['time', '🕒', 'Insert the current time where the cursor is'], ['close', '🌙', 'Close the day: start log and forgiveness']];
  function rtEditor(id, html, bind, ph, minH, date) {
    return `<div class="rt"><div class="rt-bar" role="toolbar" aria-label="Formatting">${RT_BTNS.map(([c, l, t]) => `<button type="button" class="rt-b" data-action="rt-cmd" data-cmd="${c}" title="${esc(t)}" aria-label="${esc(t)}">${l}</button>`).join('')}</div>
      <div class="rt-ed ${html ? '' : 'empty'}" ${id ? `id="${id}"` : ''} contenteditable="true" role="textbox" aria-multiline="true" ${bind ? `data-bind="${bind}"` : ''} ${date ? `data-date="${date}"` : ''} data-ph="${esc(ph || '')}" style="min-height:${minH || 130}px">${html || ''}</div></div>`;
  }
  const rtEmpty = (ed) => !ed.textContent.trim() && !ed.querySelector('hr,li');
  function rtCmd(cmd, bar) {
    const ed = $('.rt-ed', bar.closest('.rt')); if (!ed) return;
    if (document.activeElement !== ed) ed.focus();
    const sel = window.getSelection();
    if (cmd === 'bold' || cmd === 'italic' || cmd === 'underline') document.execCommand(cmd);
    else if (cmd === 'time') { const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }); document.execCommand('insertText', false, t + ' '); }
    else if (cmd === 'close') {
      if (/start log/i.test(ed.textContent)) { const h = [...ed.querySelectorAll('h3,h4,b,div')].find((n) => /start log/i.test(n.textContent) && n.textContent.length < 40); if (h) h.scrollIntoView({ block: 'center', behavior: 'smooth' }); toast('The start log is already in this entry'); return; }
      const hm = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }), jd = ed.dataset.date || todayStr();
      const w = nightOn() ? ptWin(jd) : null, all = w ? live(data.sessions).filter((x) => x.start >= w[0] && x.start < w[1]) : sessionsOn(jd);
      const study = all.filter((x) => skind(x) === 'study').sort((a, b) => a.start - b.start), brk = all.filter((x) => skind(x) === 'break');
      const sSec = study.reduce((n, x) => n + x.seconds, 0), bSec = brk.reduce((n, x) => n + x.seconds, 0), goal = goalSecOn(jd), gp = goal ? Math.round(sSec / goal * 100) : 0;
      const ratio = sSec ? bSec / sSec : 0, longest = brk.reduce((m, x) => Math.max(m, x.seconds), 0), paused = study.reduce((n, x) => n + (x.pausedSec || 0), 0), emer = brk.filter((x) => x.emergency).length;
      const byTopic = new Map(); study.forEach((x) => { const k = (x.topic || '').trim() || 'No topic'; byTopic.set(k, (byTopic.get(k) || 0) + x.seconds); });
      const top = [...byTopic.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(k)} ${short(v)}`).join(', ');
      const heavy = ratio > 0.35 || brk.length > 8, mid = ratio > 0.25;
      const brkWord = !brk.length ? 'no breaks logged' : heavy ? 'too many breaks' : mid ? 'a little break-heavy' : 'breaks under control';
      const verdict = !sSec ? 'No study logged yet, so this is a day to forgive, not to judge.' : gp >= 100 && !mid ? 'Strong day: goal beaten and breaks kept light.' : gp >= 100 ? `Goal beaten, but breaks were heavy (${Math.round(ratio * 100)}% of study time).` : gp >= 60 ? `Decent day: ${gp}% of the goal, ${brkWord}.` : `Light day: ${gp}% of the goal, ${brkWord}.`;
      const lines = [];
      if (sSec) lines.push(`Studied <b>${short(sSec)}</b>${goal ? ` of a ${short(goal)} goal (${gp}%)` : ''}${byTopic.size ? ` across ${byTopic.size} ${byTopic.size === 1 ? 'topic' : 'topics'}` : ''}. First start ${hm(study[0].start)}, last end ${hm(study[study.length - 1].start + study[study.length - 1].seconds * 1000)}.`);
      if (top && byTopic.size > 1) lines.push(`Most time: ${top}.`);
      if (brk.length) lines.push(`Breaks: <b>${brk.length}</b> totalling ${short(bSec)} (${Math.round(ratio * 100)}% of study time), longest ${short(longest)}${emer ? `, ${emer} emergency` : ''}.`); else if (sSec) lines.push('Breaks: none logged.');
      if (paused >= 300) lines.push(`Paused for ${short(paused)} in total.`);
      const seen = new Set(), parts = [];
      study.forEach((x) => { const k = (x.topic || '').trim().toLowerCase(); if (k && !seen.has(k)) { seen.add(k); parts.push(`${hm(x.start)} ${esc(x.topic.trim())}`); } });
      const html = `<h3>Start log</h3><div>${lines.map((l) => l + '<br>').join('')}<b>${verdict}</b><br></div><div>What I began today, however small: ${parts.length ? parts.join(', ') + '. ' : ''}<br></div><h3>Forgiveness (only if I delayed)</h3><div>What happened: <br></div><div>What made starting hard: <br></div><div>What I will do differently tomorrow: <br></div><div><br></div>`;
      document.execCommand('insertHTML', false, html);
      toast('Close the notebook. The past has had its hearing.');
    }
    else if (cmd === 'ul') document.execCommand('insertUnorderedList');
    else if (cmd === 'ol') document.execCommand('insertOrderedList');
    else if (cmd === 'h3' || cmd === 'h4') {
      const cur = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
      document.execCommand('formatBlock', false, cur === cmd ? 'div' : cmd);
    } else if (cmd === 'hr') {
      document.execCommand('insertHorizontalRule');
      ed.querySelectorAll('hr').forEach((h) => { if (!h.nextSibling) { const d = document.createElement('div'); d.appendChild(document.createElement('br')); h.after(d); const r = document.createRange(); r.setStart(d, 0); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); } });
    } else if (cmd === 'mark' && sel.rangeCount) {
      let n = sel.anchorNode; while (n && n !== ed && !(n.nodeType === 1 && n.tagName === 'MARK')) n = n.parentNode;
      if (n && n.tagName === 'MARK') { const f = document.createDocumentFragment(); while (n.firstChild) f.appendChild(n.firstChild); n.replaceWith(f); }
      else if (!sel.isCollapsed) { const r = sel.getRangeAt(0), m = document.createElement('mark'); m.appendChild(r.extractContents()); r.insertNode(m); sel.removeAllRanges(); const r2 = document.createRange(); r2.selectNodeContents(m); sel.addRange(r2); }
      else toast('Select some text first');
    }
    ed.classList.toggle('empty', rtEmpty(ed));
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    rtState();
  }
  // lights up the toolbar buttons that match the text under the cursor
  function rtState() {
    const sel = window.getSelection(), a = sel && sel.anchorNode, ed = a && (a.nodeType === 1 ? a : a.parentNode).closest && (a.nodeType === 1 ? a : a.parentNode).closest('.rt-ed');
    document.querySelectorAll('.rt-b.on').forEach((b) => b.classList.remove('on'));
    if (!ed) return;
    const bar = $('.rt-bar', ed.closest('.rt')), on = (c, v) => { const b = $('[data-cmd=' + c + ']', bar); if (b) b.classList.toggle('on', !!v); };
    let blk = String(document.queryCommandValue('formatBlock') || '').toLowerCase(), n = a; let inMark = false;
    while (n && n !== ed) { if (n.nodeType === 1 && n.tagName === 'MARK') inMark = true; n = n.parentNode; }
    on('bold', document.queryCommandState('bold')); on('italic', document.queryCommandState('italic')); on('underline', document.queryCommandState('underline'));
    on('ul', document.queryCommandState('insertUnorderedList')); on('ol', document.queryCommandState('insertOrderedList')); on('h3', blk === 'h3'); on('h4', blk === 'h4'); on('mark', inMark);
  }
  document.addEventListener('selectionchange', () => { try { rtState(); } catch (e) {} });
  // v185: clicking the blank space under the last block (a saved mind note ends in a quote) puts the cursor on a fresh plain line instead of inside the quote
  document.addEventListener('click', (e) => {
    const ed = e.target.classList && e.target.classList.contains('rt-ed') ? e.target : null; if (!ed) return;
    const last = ed.lastElementChild, plain = last && /^(DIV|P)$/.test(last.tagName) && !last.querySelector('blockquote') && !last.closest('blockquote');
    if (!last || !plain) { const d = document.createElement('div'); d.appendChild(document.createElement('br')); ed.appendChild(d); const r = document.createRange(); r.setStart(d, 0); r.collapse(true); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); ed.focus(); ed.classList.remove('empty'); ed.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  document.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('.rt-bar')) e.preventDefault(); });
  document.addEventListener('paste', (e) => {
    const ed = e.target.closest && e.target.closest('.rt-ed'); if (!ed) return;
    e.preventDefault();
    const t = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (t) document.execCommand('insertText', false, t);
  });
  // v131: a Delete button beside each saved "What's on your mind?" note while the journal is open for editing
  function jrNoteDels() {
    const ed = document.getElementById('journal-ed'); if (!ed) return;
    const rt = ed.closest('.rt'); rt.style.position = 'relative';
    rt.querySelectorAll('.jr-nd').forEach((b) => b.remove());
    const r0 = rt.getBoundingClientRect();
    ed.querySelectorAll('small').forEach((sm, i) => {
      const bq = sm.nextElementSibling; if (!bq || bq.tagName !== 'BLOCKQUOTE') return;
      const rg = document.createRange(); rg.selectNodeContents(sm); const r = rg.getBoundingClientRect(), b = document.createElement('button');
      b.type = 'button'; b.className = 'jr-nd'; b.dataset.action = 'jr-nd'; b.dataset.i = i; b.textContent = '🗑 Delete';
      b.style.top = (r.top - r0.top - 4) + 'px'; b.style.left = (r.right - r0.left + 12) + 'px'; rt.appendChild(b);
    });
  }
  document.addEventListener('input', (e) => { if (e.target && e.target.id === 'journal-ed') jrNoteDels(); });
  window.addEventListener('resize', () => { try { jrNoteDels(); } catch (e) {} });
  // saves an entry, keeping its pin
  function jrSave(d, html) {
    html = rtClean(html);
    const text = rtText(html), cur = data.journal[d];
    if (!text && !cur) return;
    const rec = { ...(cur || {}), html, text, updatedAt: Date.now() };
    if (!text) delete rec.pinned;
    data.journal[d] = rec;
  }


  // =====================================================================
  //  JOURNAL PIN LOCK (a privacy screen, not encryption: entries are still stored as normal)
  // =====================================================================
  const jrHasLock = () => !!(data.settings.jrLock && data.settings.jrLock.hash);
  const jrLocked = () => jrHasLock() && !ui.jrUnlocked;
  async function pinHash(pin, salt) {
    const buf = new TextEncoder().encode(salt + ':' + pin);
    if (window.crypto && crypto.subtle) { const h = await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join(''); }
    let x = 5381; buf.forEach((b) => { x = ((x << 5) + x + b) | 0; }); return 'f' + (x >>> 0).toString(16);
  }
  const pinCheck = async (pin) => { const l = data.settings.jrLock; return !!l && (await pinHash(pin, l.salt)) === l.hash; };
  const pinInput = (id) => `<input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" class="pin-in" id="${id}" ${id === 'jr-pin' ? 'data-bind="jr-pin"' : ''} aria-label="4-digit PIN" placeholder="••••">`;
  function jrLockBody() {
    const l = data.settings.jrLock || {}, now = Date.now();
    const hrs = l.resetAt ? Math.max(1, Math.ceil((l.resetAt - now) / 3600000)) : 0;
    const forgot = !l.resetAt ? '<button class="linkbtn" data-action="jr-forgot">Forgot PIN?</button>'
      : l.resetAt <= now ? '<button class="btn danger sm" data-action="jr-lock-reset">Remove the lock now</button> <button class="linkbtn" data-action="jr-forgot-cancel">Keep it</button>'
      : `<span class="note">You can remove the lock in about ${hrs} ${hrs === 1 ? 'hour' : 'hours'}.</span> <button class="linkbtn" data-action="jr-forgot-cancel">Cancel</button>`;
    return `<div class="jr-lockbox"><div class="jl-ic">🔒</div><b>Journal is locked</b><p class="note">Enter your 4-digit PIN</p>${pinInput('jr-pin')}<div class="pin-err" id="jr-err" role="alert"></div><div class="jl-forgot">${forgot}</div></div>`;
  }
  function jrUnlockModal() {
    $('#modal-root').innerHTML = `<div class="overlay" data-action="modal-bg"><div class="modal" role="dialog" aria-label="Unlock journal">${jrLockBody()}<div class="foot"><button class="btn" data-action="modal-close">Cancel</button></div></div></div>`;
    const i = $('#jr-pin'); if (i) i.focus();
  }
  function jrPinModal() {
    const has = jrHasLock();
    openModal(has ? 'Journal PIN' : 'Set a journal PIN', has
      ? `<p class="note" style="margin-bottom:10px">Change the PIN, or leave the new PIN empty to remove the lock.</p>
         <div class="field"><label>Current PIN</label>${pinInput('pn-cur')}</div><div class="field"><label>New PIN (4 digits)</label>${pinInput('pn-a')}</div><div class="field"><label>Repeat new PIN</label>${pinInput('pn-b')}</div>`
      : `<p class="note" style="margin-bottom:10px">A 4-digit PIN hides your journal entries on this device and your others. It is a privacy screen, not encryption.</p>
         <div class="field"><label>New PIN (4 digits)</label>${pinInput('pn-a')}</div><div class="field"><label>Repeat PIN</label>${pinInput('pn-b')}</div>`,
    () => false, has ? 'Save' : 'Turn on lock');
    $('#modal-save').onclick = async () => {
      const a = $('#pn-a').value, b = $('#pn-b').value;
      if (has && !(await pinCheck($('#pn-cur').value))) { toast('Current PIN is wrong'); return; }
      if (has && !a && !b) { delete data.settings.jrLock; touch(data.settings); persist(true); closeModal(); render(); toast('Journal lock removed'); return; }
      if (!/^\d{4}$/.test(a)) { toast('The PIN must be exactly 4 digits'); return; }
      if (a !== b) { toast("The two PINs don't match"); return; }
      const salt = uid(); data.settings.jrLock = { salt, hash: await pinHash(a, salt) }; touch(data.settings);
      ui.jrUnlocked = true; persist(true); closeModal(); render(); toast(has ? 'PIN changed' : 'Journal lock is on');
    };
  }
  let jrHidAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { jrHidAt = Date.now(); return; }
    if (jrHasLock() && ui.jrUnlocked && jrHidAt && Date.now() - jrHidAt > 120000) { ui.jrUnlocked = false; if (!typingNow() && !$('#modal-root').innerHTML) render(); }
  });
  const monthLabel = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };
  function hl(text, q) {
    if (!q) return esc(text);
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let out = '', last = 0, m;
    while ((m = re.exec(text))) {
      if (m[0] === '') { re.lastIndex++; continue; }
      out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(text.slice(last));
  }
  const journalAll = () => Object.entries(data.journal).filter(([, j]) => j && String(j.text || '').trim()).map(([d, j]) => ({ d, text: j.text, html: j.html || '', pinned: !!j.pinned })).sort((x, y) => (x.pinned === y.pinned ? (x.d < y.d ? 1 : -1) : (x.pinned ? -1 : 1)));
  function journalView() {
    const q = ui.jr.q.trim(), ql = q.toLowerCase(), all = journalAll();
    const list = all.filter((e) => (ui.jr.month === 'all' || e.d.startsWith(ui.jr.month)) && (!q || e.text.toLowerCase().includes(ql) || fmtLong(e.d).toLowerCase().includes(ql)));
    const words = list.reduce((n, e) => n + (e.text.trim().match(/\S+/g) || []).length, 0);
    const nPin = all.filter((e) => e.pinned).length, count = `${list.length} ${list.length === 1 ? 'entry' : 'entries'}${q || ui.jr.month !== 'all' ? ' found' : ''} · ${words} words${nPin ? ' · ' + nPin + '/4 pinned' : ''}`;
    const html = list.length ? list.map((e) => {
      const study = totals(sessionsOn(e.d)).study, long = e.text.length > 320 || e.text.split('\n').length > 6;
      return `<div class="card jr-entry">
        <div class="jr-head">
          <div><div class="jr-date">${e.pinned ? '<span class="jr-pin" title="Pinned">📌</span> ' : ''}${fmtDow(e.d)}, ${fmtLong(e.d)}</div><div class="note">${study ? 'Studied ' + short(study) : 'No study logged'}</div></div>
          <div class="row tight"><button class="btn sm ${e.pinned ? 'on' : ''}" data-action="jr-pin" data-date="${e.d}">${e.pinned ? 'Unpin' : 'Pin'}</button><button class="btn sm" data-action="jr-view" data-date="${e.d}">View</button><button class="btn sm" data-action="jr-open" data-date="${e.d}">Open day</button><button class="btn sm" data-action="jr-edit" data-date="${e.d}">Edit</button></div>
        </div>
        <div class="jr-text ${e.html ? 'rich' : ''} ${long ? 'clamp' : ''}">${e.html ? rtClean(e.html, q) : hl(e.text, q)}</div>
        ${long ? '<button class="linkbtn" data-action="jr-more">Read more</button>' : ''}
      </div>`;
    }).join('') : `<div class="card"><div class="empty"><b>${all.length ? 'No entries match' : 'No journal entries yet'}</b>${all.length ? 'Try a different word or month.' : 'Write in the Journal box on the Today page, or press New entry.'}</div></div>`;
    return { html, count };
  }
  // ---------- habits (PC only): tick a habit each day, see its streak and its story ----------
  const HB_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], HB_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const HB_IDEAS = [['🌅', 'Wake before 6:00', 'After my alarm'], ['🏋️', 'Workout 30 min', 'After lunch'], ['📖', 'Read 20 pages', 'After dinner'], ['📵', 'No phone first hour', ''], ['🧘', 'Meditate 10 min', ''], ['📝', "Revise yesterday's notes", 'After dinner']];
    // v190: Habits follow the night: in night mode "today" is the night that started at 8 am. Streak prizes: 7/14/21/30/60/90/180/365 calendar days with no scheduled day missed, once per run; Reset starts a new run.
  const hbToday = () => ptTodayKey();
  const HB_MS = [7, 14, 21, 30, 60, 90, 180, 365];
  const hbMsName = (m) => ({ 7: '1 week', 14: '2 weeks', 21: '3 weeks', 30: '1 month', 60: '2 months', 90: '3 months', 180: '6 months', 365: '1 year' })[m] || m + ' days';
  const hbRun = (h) => h.run || 1;
  const habitsLive = () => live(data.habits).slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const hbDays = (h) => (Array.isArray(h.days) && h.days.length ? h.days : [0, 1, 2, 3, 4, 5, 6]);
  const hbSched = (h, d) => d >= (h.start || '0000-00-00') && hbDays(h).includes(parseYmd(d).getDay());
  function hbStats(h) {
    const today = hbToday(), ticks = h.ticks || {}, start = h.start || today;
    let streak = 0, d = ticks[today] ? today : addDays(today, -1);
    for (let i = 0; i < 4000 && d >= start; i++, d = addDays(d, -1)) { if (!hbSched(h, d)) continue; if (ticks[d]) streak++; else break; }
    let best = 0, run = 0;
    for (let x = start, n = 0; x <= today && n < 4000; x = addDays(x, 1), n++) { if (!hbSched(h, x)) continue; if (ticks[x]) { run++; best = Math.max(best, run); } else if (x !== today) run = 0; }
    let s30 = 0, k30 = 0; const wd = HB_DAYS.map(() => ({ s: 0, k: 0 }));
    for (let i = 0; i < 180; i++) {
      const x = addDays(today, -i); if (!hbSched(h, x) || (x === today && !ticks[x])) continue;
      const w = parseYmd(x).getDay(); wd[w].s++; if (ticks[x]) wd[w].k++;
      if (i < 30) { s30++; if (ticks[x]) k30++; }
    }
    return { streak, best, total: Object.keys(ticks).length, rate: s30 ? Math.round(k30 / s30 * 100) : 0, wd, doneToday: !!ticks[today] };
  }
  const hbElig = (h, d) => !!(h.ticks || {})[d] && !((h.late || {})[d]);
  function hbSpan(h, all) { // the live streak in calendar days, first tick to last tick; ticks added more than 2 days late do not count for prizes
    const today = hbToday(), start = h.start || today, t = (d) => (all ? !!(h.ticks || {})[d] : hbElig(h, d));
    let d = t(today) ? today : addDays(today, -1), first = '', last = '';
    for (let i = 0; i < 4000 && d >= start; i++, d = addDays(d, -1)) { if (!hbSched(h, d)) continue; if (t(d)) { if (!last) last = d; first = d; } else break; }
    return last ? daysBetween(first, last) : 0;
  }
  function hbSeed(h) { // habits that existed before prizes: the milestones they had already passed are marked paid (0 points), so nothing is paid in a lump
    if (h.prizes !== undefined) return false;
    h.prizes = []; const sp = hbSpan(h, true);
    HB_MS.forEach((m) => { if (sp >= m) h.prizes.push({ run: 1, m, pts: 0, d: hbToday(), silent: true }); });
    touch(h); return true;
  }
  function hbBoot() { let ch = false; habitsLive().forEach((h) => { if (hbSeed(h)) ch = true; }); if (ch) persist(true); }
  function hbPrizeCheck(h) {
    const ch0 = hbSeed(h), sp = hbSpan(h), v = ptv(), run = hbRun(h), got = [];
    HB_MS.forEach((m) => { if (sp >= m && !(h.prizes || []).some((p) => p.run === run && p.m === m)) { const pts = Math.max(0, Math.round(v['hbP' + m] || 0)); h.prizes = (h.prizes || []).concat([{ run, m, pts, d: hbToday() }]); got.push({ m, pts }); } });
    if (got.length) touch(h);
    return { ch: ch0 || got.length > 0, got };
  }
  function hbResetInfo(h) {
    const run = hbRun(h), today = hbToday(), v = ptv(), mine = (h.prizes || []).filter((p) => p.run === run);
    if (!mine.length) return { show: false };
    const lastD = mine.map((p) => p.d).sort().pop(); let broken = false;
    for (let x = addDays(lastD, 1); x < today; x = addDays(x, 1)) { if (hbSched(h, x) && !(h.ticks || {})[x]) { broken = true; break; } }
    if (!broken) return { show: false };
    const cool = Math.max(0, +v.hbCool || 0), nextOk = h.lastReset ? addDays(h.lastReset, cool) : '', price = Math.max(0, Math.round(v.hbReset || 0));
    if (nextOk && nextOk > today) return { show: true, ok: false, price, why: `You can reset again on ${fmtShort(nextOk)}` };
    return { show: true, ok: true, price, why: '' };
  }
  function habitDetail(h) {
    const st = hbStats(h), today = hbToday(), ticks = h.ticks || {}, yest = addDays(today, -1);
    const days = hbDays(h).length === 7 ? 'every day' : HB_ORDER.filter((d) => hbDays(h).includes(d)).map((d) => HB_DAYS[d]).join(' ');
    // heatmap: 26 weeks, Monday to Sunday down each column
    const mon = (s) => { const d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
    const first = addDays(mon(today), -25 * 7);
    let cols = '';
    for (let w = 0; w < 26; w++) {
      let col = '';
      for (let r = 0; r < 7; r++) {
        const d = addDays(first, w * 7 + r);
        if (d > today) { col += '<i class="hbc fut"></i>'; continue; }
        const on = !!ticks[d], sc = hbSched(h, d), cls = on ? 'y' : sc ? 'n' : 'o';
        col += `<i class="hbc ${cls} ${d === today ? 'td' : ''}" data-action="hb-tick" data-id="${h.id}" data-d="${d}" title="${fmtShort(d)}${on ? ' · done' : sc ? ' · not done' : ' · rest day'}"></i>`;
      }
      cols += `<div>${col}</div>`;
    }
    const maxPct = Math.max(1, ...st.wd.map((x) => (x.s ? x.k / x.s : 0)));
    const bars = HB_ORDER.map((d) => { const x = st.wd[d], p = x.s ? x.k / x.s : 0; return `<div class="hb-bw" title="${HB_DAYS[d]}: ${Math.round(p * 100)}%"><i style="height:${Math.max(4, Math.round(p / maxPct * 88))}px"></i><span>${HB_DAYS[d][0]}</span></div>`; }).join('');
    let note = '';
    if (hbSched(h, yest) && !ticks[yest] && !ticks[today] && hbSched(h, today)) note = `<div class="hb-warn">⚠ You missed yesterday. Tick it today to avoid missing twice.</div>`;
    else if (ticks[today]) note = `<div class="hb-warn ok">✓ Done today${st.streak > 1 ? `, ${st.streak} in a row` : ''}.</div>`;
    return `<div class="card hb-detail">
      <div class="hb-dh"><div><h2>${esc(h.icon || '✅')} ${esc(h.name)}</h2><p class="note">${h.cue ? esc(h.cue) + ' · ' : ''}${days}</p></div>
        <div class="hb-acts"><button class="btn ${ticks[today] ? '' : 'primary'}" data-action="hb-tick" data-id="${h.id}" data-d="${today}">${ticks[today] ? '✓ Done today' : 'Tick today'}</button><button class="btn" data-action="hb-edit" data-id="${h.id}">Edit</button></div></div>
      <div class="hb-k"><div><span class="cap">Streak</span><b>🔥 ${st.streak}</b></div><div><span class="cap">Best</span><b>${st.best}</b></div><div><span class="cap">Last 30 days</span><b>${st.rate}%</b></div><div><span class="cap">Total ticks</span><b>${st.total}</b></div></div>
      ${hbPrizeHtml(h)}
      <span class="cap">Last 6 months · click a square to tick or untick that day</span><div class="hb-hm">${cols}</div>
      <div class="hb-low"><div><span class="cap">Best days</span><div class="hb-bars">${bars}</div></div>${note}</div></div>`;
  }
  function hbNav() { // v193: "1 of 3 left" next to Habits in the side menu (desktop): the habits scheduled for today and how many are ticked
    const t = $('#nav-hb-t'), bar = $('#nav-hb-b'); if (!t || !bar) return;
    const T = hbToday(), list = habitsLive().filter((h) => hbSched(h, T)), done = list.filter((h) => (h.ticks || {})[T]).length, left = list.length - done;
    const nav = t.closest('.nav'); if (nav) nav.classList.toggle('hb-ok', list.length > 0 && left === 0);
    if (!list.length) { t.textContent = ''; bar.hidden = true; return; }
    t.textContent = left === 0 ? 'All done ✓' : `${left} of ${list.length} left`; bar.hidden = false; bar.firstElementChild.style.width = Math.round(done / list.length * 100) + '%';
  }
  function hbPrizeHtml(h) {
    const run = hbRun(h), sp = hbSpan(h), v = ptv(), paid = (h.prizes || []).filter((p) => p.run === run).map((p) => p.m), next = HB_MS.find((m) => !paid.includes(m)), ri = hbResetInfo(h);
    const chips = HB_MS.map((m) => `<span class="hb-pz ${paid.includes(m) ? 'got' : m === next ? 'nx' : ''} ${m === 21 ? 'star' : ''}" title="${hbMsName(m)}: ${v['hbP' + m]} points">${paid.includes(m) ? '✓ ' : ''}${hbMsName(m).replace(' weeks', 'w').replace(' week', 'w').replace(' months', 'm').replace(' month', 'm').replace(' year', 'y')}<small>${v['hbP' + m]}</small></span>`).join('');
    const nxt = next ? (sp > 0 ? `Next prize: <b>${hbMsName(next)}</b> · <b>+${v['hbP' + next]}</b> points in ${next - sp} more day${next - sp === 1 ? '' : 's'}` : `Tick today to start your streak. First prize: <b>${hbMsName(next)}</b> · +${v['hbP' + next]} points`) : 'Every prize of this run is won. 🏆';
    const runs = (h.runs || []).length ? `<div class="note" style="margin-top:6px">Earlier runs: ${(h.runs || []).map((r) => `Run ${r.run} (${r.prizes} prize${r.prizes === 1 ? '' : 's'})`).join(' · ')}</div>` : '';
    return `<div class="hb-prz"><div class="hb-pzh"><span class="cap">Streak prizes · run ${run}</span>${ri.show ? `<button class="btn sm" data-action="hb-reset" data-id="${h.id}" ${ri.ok ? '' : 'disabled'} title="${esc(ri.ok ? 'Start a new run so the prizes can be won again' : ri.why)}">↺ Reset · ${ri.price} pts</button>` : ''}</div>
      <div class="hb-pzs">${chips}</div><div class="note">${nxt}${ri.show && !ri.ok ? ` · ${esc(ri.why)}` : ri.show ? ' · Your streak broke: Reset starts a new run so the prizes can be won again.' : ''}</div>${runs}</div>`;
  }
  // ---- v161: sleepy checklist (Habits page) ----
  const SLEEPY_STEPS = [
    ['🚶', 'Stand up and move for 2 minutes', 'Walk, stretch, squats or pushups. The fastest way to raise alertness.'],
    ['💦', 'Cold water on your face, then a glass of water', 'Cold wakes you up, and being a little dehydrated makes sleepiness worse.'],
    ['💡', 'Bright light', 'Switch on every light and sit near the brightest one. Light tells your brain it is daytime.'],
    ['✍️', 'Switch to active work for 10 minutes', 'Write answers, solve problems or teach the topic out loud. Passive reading is what makes you drowsy.'],
    ['☕', 'Caffeine or a protein snack', 'Only if you are still sleepy after step 4. Skip caffeine within about 6 hours of when you want to sleep.'],
    ['😴', 'Last resort: a short power nap, with an alarm', 'Keep it to 20 minutes. Longer naps leave you groggy.']
  ];
  const NAP_KEY = 'studytracker-nap';
  const napState = () => { try { return JSON.parse(localStorage.getItem(NAP_KEY) || 'null'); } catch { return null; } };
  const napSet = (v) => { try { if (v) localStorage.setItem(NAP_KEY, JSON.stringify(v)); else localStorage.removeItem(NAP_KEY); } catch { /* ignore */ } };
  let napRing = 0;
  const sleepyState = () => { const x = (data.settings && data.settings.sleepy) || {}; return { day: x.day || '', done: x.day === todayStr() ? (x.done || []) : [], log: x.log || [] }; };
  const sleepySave = (f) => { const cur = sleepyState(); const n = f({ day: todayStr(), done: cur.done.slice(), log: cur.log.slice() }); n.at = Date.now(); data.settings.sleepy = n; touch(data.settings); persist(true); };
  const hm = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  function sleepyCard() {
    const sy = sleepyState(), today = todayStr(), nap = napState(), now = Date.now();
    const todays = sy.log.filter((x) => ymd(new Date(x)) === today);
    const napLeft = nap ? Math.max(0, Math.round((nap.end - now) / 1000)) : 0;
    const napBox = !nap ? `<div class="sy-nap"><span class="note">Nap length</span>${[10, 20, 30].map((m) => `<button class="btn sm ${(ui.napMin || 20) === m ? 'primary' : ''}" data-action="sy-min" data-m="${m}">${m} min</button>`).join('')}
        <button class="btn primary" data-action="sy-nap">⏰ Start nap alarm</button>${/Android/i.test(navigator.userAgent) ? '<button class="btn" data-action="sy-phone" title="Also sets a timer in your phone\'s Clock app, which rings even when this page is closed">📱 Phone clock timer</button>' : ''}</div>`
      : napLeft > 0 ? `<div class="sy-nap on"><b>Sleeping… wake up in <span id="sy-left">${Math.floor(napLeft / 60)}:${pad(napLeft % 60)}</span></b><button class="btn" data-action="sy-nap-stop">Cancel</button></div>`
      : `<div class="sy-nap ring"><b>⏰ Time is up. Wake up!</b><button class="btn primary" data-action="sy-nap-stop">I'm awake</button></div>`;
    const rows = SLEEPY_STEPS.map((x, i) => `<li class="${sy.done.includes(i) ? 'on' : ''}"><button class="sy-ck" data-action="sy-tick" data-i="${i}" aria-label="Done">${sy.done.includes(i) ? '✓' : i + 1}</button>
        <div><b>${x[0]} ${esc(x[1])}</b><small>${esc(x[2])}</small>${i === 5 ? napBox : ''}</div></li>`).join('');
    const open = !!(ui.syOpen || nap);
    return `<div class="card sy-card"><div class="sy-h"><button class="sy-tg" data-action="sy-toggle" aria-expanded="${open}" title="${open ? 'Close' : 'Open'} the checklist"><span class="sy-ch">${open ? '▾' : '▸'}</span><span><h2>😴 Sleepy checklist</h2><p class="note">${sy.done.length} of ${SLEEPY_STEPS.length} done${todays.length ? ` · sleepy ${todays.length} time${todays.length === 1 ? '' : 's'} today, last at ${hm(todays[todays.length - 1])}` : ''}</p></span></button>
      <button class="btn primary" data-action="sy-start">I'm sleepy</button></div>${open ? `<ol class="sy-list">${rows}</ol>` : ''}</div>`;
  }
  function napWatch() {
    const nap = napState(); if (!nap) { if (napRing) { clearInterval(napRing); napRing = 0; } return; }
    const left = Math.round((nap.end - Date.now()) / 1000), el = $('#sy-left');
    if (left > 0) { if (el) el.textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`; return; }
    if (!nap.rang) { nap.rang = true; napSet(nap); if (ui.page === 'habits') render(); }
    if (!napRing) {
      let n = 0;
      const ring = () => { ting(); try { if (navigator.vibrate) navigator.vibrate([400, 200, 400]); } catch { /* ignore */ } if (++n >= 40) { clearInterval(napRing); napRing = 0; } };
      ring(); napRing = setInterval(ring, 2500);
      toast('⏰ Nap time is up. Wake up!');
    }
  }
  function pageHabits() {
    const list = habitsLive();
    if (!list.length) return `
      <div class="page-head"><div><h1>Habits</h1><p class="sub">Small things, done daily</p></div><button class="btn primary" data-action="hb-new">+ New habit</button></div>
      ${sleepyCard()}
      <div class="card hb-empty"><h3>Start with one or two</h3><p class="note">Pick a few to begin. You can rename them or change their days any time.</p>
        <div class="hb-ideas">${HB_IDEAS.map((x, i) => `<button class="btn" data-action="hb-quick" data-i="${i}">${x[0]} ${esc(x[1])}</button>`).join('')}</div></div>`;
    if (!ui.hb.sel || !list.some((h) => h.id === ui.hb.sel)) ui.hb.sel = list[0].id;
    const cur = list.find((h) => h.id === ui.hb.sel), today = hbToday();
    const due = list.filter((h) => hbSched(h, today)), doneN = due.filter((h) => (h.ticks || {})[today]).length;
    const rows = list.map((h) => {
      const st = hbStats(h), sc = hbSched(h, today);
      return `<div class="hb-li ${h.id === cur.id ? 'on' : ''}" data-action="hb-sel" data-id="${h.id}" role="button" tabindex="0">
        <button class="hb-ck ${st.doneToday ? 'y' : ''} ${sc ? '' : 'off'}" data-action="hb-tick" data-id="${h.id}" data-d="${today}" aria-label="Tick today" title="${sc ? 'Tick today' : 'Rest day'}">${st.doneToday ? '✓' : ''}</button>
        <div class="hb-nm"><b>${esc(h.icon || '✅')} ${esc(h.name)}</b><small>🔥 ${st.streak} day${st.streak === 1 ? '' : 's'}</small></div><span class="pill">${st.rate}%</span></div>`;
    }).join('');
    return `
      <div class="page-head"><div><h1>Habits</h1><p class="sub">${due.length ? `${doneN} of ${due.length} done today` : 'Nothing scheduled today'}</p></div><button class="btn primary" data-action="hb-new">+ New habit</button></div>
      ${sleepyCard()}
      <div class="hb-grid"><div class="card hb-list">${rows}</div>${habitDetail(cur)}</div>`;
  }
  function hbDialog(id) {
    const h = id ? habitsLive().find((x) => x.id === id) : null, days = h ? hbDays(h) : [0, 1, 2, 3, 4, 5, 6];
    $('#modal-root').innerHTML = `
      <div class="overlay" data-action="modal-bg"><div class="modal" role="dialog" aria-label="Habit">
        <h3>${h ? 'Edit habit' : 'New habit'}</h3>
        <div class="field"><label>Habit</label><div style="display:flex;gap:8px"><input id="hb-icon" value="${esc(h ? h.icon || '' : '')}" placeholder="🙂" maxlength="4" style="width:64px;text-align:center"><input id="hb-name" value="${esc(h ? h.name : '')}" placeholder="Read 20 pages" maxlength="60" style="flex:1"></div></div>
        <div class="field"><label>Cue: after I… (optional)</label><input id="hb-cue" value="${esc(h ? h.cue || '' : '')}" placeholder="After dinner" maxlength="80"></div>
        <div class="field"><label>Days</label><div class="hb-dchips">${HB_ORDER.map((d) => `<button type="button" class="dchip ${days.includes(d) ? 'on' : ''}" data-action="hb-day" data-d="${d}">${HB_DAYS[d]}</button>`).join('')}</div></div>
        <div class="foot wrap"><button class="btn primary" data-action="hb-save" data-id="${h ? h.id : ''}">Save</button>${h ? `<button class="btn danger" data-action="hb-del" data-id="${h.id}">Delete</button>` : ''}<button class="btn" data-action="modal-close">Cancel</button></div>
      </div></div>`;
    const n = $('#hb-name'); if (n) n.focus();
  }

  function pageJournal() {
    const months = [...new Set(journalAll().map((e) => e.d.slice(0, 7)))];
    const locked = jrLocked(), v = locked ? { html: '', count: 'Locked' } : journalView(), qt = ui.jr.tab === 'quotes', nq = quotesLive().length;
    const tabs = `<div class="controls" style="margin-bottom:12px"><div class="seg"><button class="${!qt ? 'on' : ''}" data-action="jr-tab" data-v="entries">Entries</button><button class="${qt ? 'on' : ''}" data-action="jr-tab" data-v="quotes">Quotes <small>${nq}</small></button></div></div>`;
    if (qt) return `
      <div class="page-head">
        <div><h1>Journal</h1><p class="sub">${nq} ${nq === 1 ? 'quote' : 'quotes'}</p></div>
        <button class="btn primary" data-action="jr-qnew">+ New quote</button>
      </div>${tabs}${quotesTabHtml()}`;
    if (locked) return `
      <div class="page-head">
        <div><h1>Journal</h1><p class="sub">Locked</p></div>
      </div>${tabs}<div class="card jr-lock">${jrLockBody()}</div>`;
    return `
      <div class="page-head">
        <div><h1>Journal</h1><p class="sub" id="jr-count">${v.count}</p></div>
        <div class="row tight">${jrHasLock() ? '<button class="btn" data-action="jr-lock-now">🔒 Lock</button><button class="btn" data-action="jr-pin-set">PIN…</button>' : '<button class="btn" data-action="jr-pin-set">🔒 Set PIN</button>'}<button class="btn primary" data-action="jr-new">+ New entry</button></div>
      </div>${tabs}
      <div class="controls">
        <input type="text" id="jr-q" data-bind="jr-q" placeholder="Search your journal…" value="${esc(ui.jr.q)}" style="max-width:340px">
        <select data-change="jr-month" style="width:auto"><option value="all">All months</option>${months.map((m) => `<option value="${m}" ${ui.jr.month === m ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>
      </div>
      <div id="jr-list" class="stack">${v.html}</div>`;
  }
  function journalViewModal(d) {
    const j = data.journal[d], ds = dayStats(d), tot = ds.tot, list = sessionsOn(d), goal = goalSecOn(d), ci = data.checkins[d] || {};
    let pts = null; try { const x = computePoints().days[d]; pts = x ? x.total : null; } catch (e) { pts = null; }
    const by = {}; list.filter((s) => skind(s) === 'study').forEach((s) => { const k = s.topic || 'Untitled'; by[k] = (by[k] || 0) + s.seconds; });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const tile = (k, v, sub) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
    const pct = goal ? Math.round(tot.study / goal * 100) : null;
    $('#modal-root').innerHTML = `
      <div class="overlay" data-action="modal-bg">
        <div class="modal wide" role="dialog" aria-label="Journal view">
          <h3>${fmtDow(d)}, ${fmtLong(d)} ${j && j.pinned ? '📌' : ''}</h3>
          <div class="jr-text rich jrv-body">${j && (j.html || j.text) ? (j.html ? rtClean(j.html) : esc(j.text).replace(/\n/g, '<br>')) : '<i class="note">No journal entry for this day.</i>'}</div>
          <h4 class="jrv-h">That day in numbers${isRest(d) ? ' <span class="pill rest">Rest day</span>' : ''}</h4>
          <div class="tiles jrv-tiles">
            ${tile('Studied', tot.study ? short(tot.study) : '–', goal ? `${pct}% of ${short(goal)} goal` : '')}
            ${tile('Points', pts === null ? '–' : (pts > 0 ? '+' : '') + pts, 'earned that day')}
            ${tile('Breaks', (tot.break + ds.gapBreak) ? short(tot.break + ds.gapBreak) : '–', '')}
            ${tile('Sleep', tot.sleep ? short(tot.sleep) : '–', '')}
            ${tile('Mood', ci.mood ? MOODS[ci.mood - 1][0] + ' ' + MOODS[ci.mood - 1][1] : '–', ci.focus ? 'focus ' + ci.focus + ' / 5' : '')}
            ${tile('Sessions', String(list.filter((s) => skind(s) === 'study').length), '')}
          </div>
          ${top.length ? `<div class="jrv-top">${top.map(([n, sec]) => `<div class="jrv-row"><span>${esc(n)}</span><b>${short(sec)}</b></div>`).join('')}</div>` : '<p class="note">No study logged that day.</p>'}
          <div class="foot">
            <button class="btn" data-action="modal-close">Close</button>
            <button class="btn" data-action="jr-open" data-date="${d}">Open day</button>
            <button class="btn primary" data-action="jr-edit" data-date="${d}">Edit</button>
          </div>
        </div>
      </div>`;
  }
  function journalModal(date) {
    const isNew = !date, d = date || todayStr();
    openModal(isNew ? 'New journal entry' : 'Journal · ' + fmtLong(d), `
      <div class="field"><label>Date</label><input type="date" id="j-date" value="${d}" ${isNew ? '' : 'disabled'}></div>
      <div class="field"><label>Entry</label>${rtEditor('j-text', rtOf(data.journal[d]), '', 'How did the day go? What clicked, what to revisit…', 230, d)}</div>
      ${!isNew ? `<button class="btn danger sm" data-action="jr-del" data-date="${d}">Delete this entry</button>` : ''}`,
    () => {
      const dd = $('#j-date').value, text = rtText(rtClean($('#j-text').innerHTML));
      if (!dd) { toast('Pick a date'); return false; }
      if (isNew && data.journal[dd] && String(data.journal[dd].text || '').trim()) { toast('That day already has an entry. Open it with Edit.'); return false; }
      if (!text.trim() && !data.journal[dd]) { toast('Write something first'); return false; }
      jrSave(dd, $('#j-text').innerHTML);
      persist(true); render();
    });
    const t = $('#j-text'); if (t) { t.focus(); const r = document.createRange(); r.selectNodeContents(t); r.collapse(false); const sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(r); }
  }

  // =====================================================================
  //  REWARDS TAB: points are calculated from your existing data (sessions,
  //  timetable, check-ins, journal, sleep). Only rewards, redeemed items and
  //  the point settings are stored.
  // =====================================================================
  // a study block pays in proportion to its planned length: blockM is the price of 1 hour, capped at 3 hours (older days keep the flat price)
  const blockPtsFor = (d, b, v, cfg) => d >= (cfg.blockFrom || '0000-00-00') ? Math.min(v.blockM * 3, Math.max(1, Math.round(v.blockM * blockDur(b) / 60))) : v.blockM;
  // early bedtime: a sleep entry that starts in the evening (from 6 pm) up to the cutoff after midnight, and lasts long enough
  const clock12 = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
  // v138: "held out till morning": the main sleep starts in the morning window and nothing earlier in the night was slept
  const todOf = (ms) => { const t = new Date(ms); return t.getHours() * 60 + t.getMinutes(); };
  const heldOut = (list, v) => {
    const sl = list.filter((s) => skind(s) === 'sleep');
    const cands = sl.filter((s) => s.seconds >= v.heldMinH * 3600 && todOf(s.start) >= v.heldFrom && todOf(s.start) < v.heldTo);
    if (!cands.length) return false;
    const all = live(data.sessions).filter((s) => skind(s) === 'sleep');
    return cands.some((c) => { // v169: any sleep of 30+ min inside 12 am to 8 am (looked up on the clock, whichever day it was filed under) cancels it
      const d0 = new Date(c.start); d0.setHours(0, 0, 0, 0); const a = d0.getTime(), b = a + v.heldFrom * 60000;
      const early = all.some((s) => s.id !== c.id && Math.min(s.start + s.seconds * 1000, b) - Math.max(s.start, a) >= 1800000);
      const evening = sl.some((s) => s.id !== c.id && s.seconds >= 1800 && todOf(s.start) >= 1080);
      return !early && !evening;
    });
  };
  const bedEarly = (s, v) => { if (skind(s) !== 'sleep' || s.seconds < v.bedMinH * 3600) return false; const t = new Date(s.start), tod = t.getHours() * 60 + t.getMinutes(); return tod >= 1080 || tod < v.bedBy; };
  const PAUSE_FEE_FROM = Date.UTC(2026, 10, 26, 23, 0); // 04:30 IST on 27 Nov 2026: pauses before the fee existed stay free
  const PT_DEFAULTS = { badMult: 0.5, msR4: 0, msR6: 0, msR8: 0, bigR4: 0.5, bigR6: 1, bigR8: 2, recBonus: 25, tenMin: 5, tenMax: 3, bedBonus: 15, bedBy: 30, bedMinH: 5, heldBonus: 15, heldFrom: 480, heldTo: 540, heldMinH: 4, pauseFee: 5, cleanBonus: 5, ytPrice5: 15, ytPrice15: 30, ytPrice: 50, ytMin: 30, ytPagePct: 25, clPrice: 40, clMin: 15, claudeStudy: 0, ottPrice: 60, ottMin: 30, muPrice: 60, muMin: 15, hbP7: 30, hbP14: 60, hbP21: 250, hbP30: 300, hbP60: 500, hbP90: 800, hbP180: 1500, hbP365: 3000, hbReset: 150, hbCool: 30, study30: 10, workout30: 10, workoutMax: 3, moveMin: 20, move: 40, missMove: 10, activeBrk: 5, activeMax: 3, fuel: 5, goal: 50, stretchMin: 540, stretch: 100, plan: 15, loanFee: 25, loanMax: 1500, loanShare: 50, planWindow: 60, earlyFloor: 50, blockH: 30, blockM: 20, blockL: 10, roundBase: 10, roundStep: 5, roundCap: 40, restorePct: 100, restoreMax: 0, restoreStep: 0, routineCap: 10, subjDay: 30, subjMin: 20, missSubject: 5, checkin: 5, journal: 5, sleep: 5, streak3: 20, streak7: 50, streak30: 150, allSubjects: 50, missGoal: 20, missBlock: 10, cap: 30, meditate30: 10, meditateMax: 2, earlyStart: 15, earlyWin: 60, wakeSteady: 10, wakeWin: 30, revise: 10, weak: 15, weakMin: 30, noMiss: 25, boss: 300, mini: 100, miniStep: 15, weekGoalH: 20, perfectWeek: 100, improve: 30, comeback: 20, comebackMin: 60, streak14: 30, mile50: 50, mile100: 100, mile250: 250, weekReview: 15, mock: 30, mockBeat: 15, discPct: 30 };
  const PT_LABELS = [
    ['badMult', 'Bad-habit rewards: chance multiplier in chain loot (1 = same as others, 0.5 = half as likely)'],
    ['study30', 'Study, per 30 minutes (paid per minute)'], ['workout30', 'Workout, per 30 minutes (paid per minute)'], ['workoutMax', 'Workout: most 30-minute blocks counted per day'], ['moveMin', 'Move goal: minutes of workout in a day'], ['move', 'Move goal reached (workout)'], ['missMove', 'Move goal missed, no workout: penalty (not on rest days)'], ['activeBrk', 'Active break (8+ minutes of workout in a focus-round break): reward'], ['activeMax', 'Active break (workout): most counted per day'], ['fuel', 'Fuel bonus: percent extra on study-minute points on workout days (Move goal reached)'], ['meditate30', 'Meditation, per 30 minutes (paid per minute)'], ['meditateMax', 'Meditation: most 30-minute blocks counted per day'], ['goal', 'Daily goal reached'], ['stretchMin', 'Stretch goal (minutes of study)'], ['stretch', 'Stretch goal reached (bonus on top)'], ['plan', 'Planned the day early'], ['planWindow', 'Plan within this many minutes of waking'], ['earlyFloor', 'Finish a block early: minimum % of the planned time'], ['loanFee', 'Loan fee (%, charged up front)'], ['loanMax', 'Loan: maximum amount'], ['loanShare', 'Loan auto-repay share of daily earnings (%)'],
    ['blockM', 'Study block done: reward per hour of block length (30 min pays half, max 3 hours)'], ['routineCap', 'Routine logging (meals, shower…): maximum points per day'], ['roundBase', 'Focus round 2 reward (1h of study, then a break and back in 15 min)'], ['roundStep', 'Focus rounds: extra for each round after'], ['roundCap', 'Focus rounds: maximum reward'], ['subjDay', 'Every subject studied today: reward'], ['subjMin', 'Minutes of study per subject to count today'], ['missSubject', 'Subject skipped today: penalty each'],
    ['msR4', 'Chain loot, Round 4: bonus points (0 = prize only)'], ['msR6', 'Chain loot, Round 6: bonus points (0 = prize only)'], ['msR8', 'Chain loot, Round 8 and every 2 rounds after (10, 12, 14…): bonus points (0 = prize only)'], ['bigR4', 'Chain prize at Round 4: total chance (%) of a 1,999+ point reward'], ['bigR6', 'Chain prize at Round 6: total chance (%) of a 1,999+ point reward'], ['bigR8', 'Chain prize at Round 8 and after: total chance (%) of a 1,999+ point reward'], ['recBonus', 'New personal-best chain bonus'], ['tenMin', 'Just 5 minutes: bonus for reaching 5 minutes (0 = off)'], ['tenMax', 'Just 5 minutes: most bonuses per day'], ['checkin', 'Evening check-in'], ['journal', 'Journal entry'], ['sleep', 'Sleep logged'], ['bedBonus', 'Early bedtime bonus (a sleep entry that starts before the cutoff; 0 = off)'], ['bedBy', 'Early bedtime cutoff, in minutes after midnight (30 = 12:30 am)'], ['bedMinH', 'Early bedtime: least hours of sleep that count'], ['heldBonus', 'Held out till morning (night shift): bonus when your sleep starts in the morning window and you did not sleep earlier that night (0 = off)'], ['heldFrom', 'Held out till morning: window opens, in minutes after midnight (480 = 8 am)'], ['heldTo', 'Held out till morning: window closes, in minutes after midnight (540 = 9 am)'], ['heldMinH', 'Held out till morning: least hours of sleep that count'],
    ['streak3', '3-day streak'], ['streak7', '7-day streak'], ['streak30', '30-day streak'], ['allSubjects', 'Every subject studied in a week'],
    ['missGoal', 'Missed goal: maximum penalty'], ['missBlock', 'Missed study block'], ['cap', 'Daily penalty cap'], ['restoreMax', 'Chain restores allowed per day (0 = no limit)'], ['restoreStep', 'Chain restore: price increase for each extra restore the same day, in % (0 = same price every time)'], ['restorePct', 'Chain restore price: % of the next round\'s reward (100 = the same, 50 = half, 0 = free)'], ['pauseFee', 'Pause fee: points per paused minute (study timer, from the 1st full minute; 0 = off)'], ['cleanBonus', 'Clean round: bonus for a full 60-minute round with no pause (0 = off)'], ['ytPrice5', 'YouTube unlock reward, 5 minutes: price'], ['ytPrice15', 'YouTube unlock reward, 15 minutes: price'], ['ytPrice', 'YouTube unlock (switch and 30-minute reward): price (0 = free)'], ['ytPagePct', 'YouTube block page: unlock price as a percent of the normal price (needs the extension and a Study Tracker tab)'], ['clPrice', 'Claude blocker: points to unlock it (switch and 15-minute reward; 0 = free)'], ['ottPrice', 'OTT blocker: points to unlock it (switch; 0 = free)'], ['ottMin', 'OTT blocker: minutes it stays unlocked (switch)'], ['muPrice', 'Music blocker: points to unlock it (switch and 15-minute reward; 0 = free)'], ['muMin', 'Music blocker: minutes it stays unlocked (switch)'], ['clMin', 'Claude blocker: minutes it stays unlocked (switch)'], ['claudeStudy', 'Claude blocker: stay open while a study timer runs (1 = yes, 0 = no)'], ['ytMin', 'YouTube blocker: minutes it stays unlocked before it blocks itself again'],
    ['earlyStart', 'Early start: first study within the window after waking'], ['earlyWin', 'Early start window (minutes after waking)'],
    ['wakeSteady', 'Steady wake time (within the window of your usual week)'], ['wakeWin', 'Steady wake window (minutes)'],
    ['revise', 'Revision: study a topic last covered 3+ days ago (10+ min)'], 
    ['weak', 'Weak subject: time on your least-studied subject this week'], ['weakMin', 'Weak subject minutes needed'],
    ['noMiss', 'No-miss day: every planned study block done (2+ blocks)'], ['boss', 'Boss reward at level 1 (+50 for each level above 1)'], ['weekGoalH', 'Weekly boss starting target when there is no history (hours)'],
    ['perfectWeek', 'Perfect week: daily goal met on every non-rest day'], ['improve', 'Improvement: week beats last week by 10%+'],
    ['comeback', 'Comeback: study after a day with none'], ['comebackMin', 'Comeback minutes needed'],
    ['streak14', '14-day streak'], ['mile50', 'Milestone: 50 hours of study in total'], ['mile100', 'Milestone: 100 hours of study in total'], ['mile250', 'Milestone: 250 hours of study in total'],
    ['weekReview', 'Weekly review: a 100+ character journal entry on Sunday'],
    ['mock', 'Mock test taken (topic has "mock" or "test", 30+ min)'], ['mockBeat', 'Mock score beats your last one (write it in the topic, e.g. "Mock 3 - 72%")'],
    ['discPct', 'Goal discount reward: percent off'],
    ['hbP7', 'Habit streak prize: 1 week'], ['hbP14', 'Habit streak prize: 2 weeks'], ['hbP21', 'Habit streak prize: 3 weeks (21 days)'], ['hbP30', 'Habit streak prize: 1 month'], ['hbP60', 'Habit streak prize: 2 months'], ['hbP90', 'Habit streak prize: 3 months'], ['hbP180', 'Habit streak prize: 6 months'], ['hbP365', 'Habit streak prize: 1 year'],
    ['hbReset', 'Habit Reset (new run, so the prizes can be won again): price'], ['hbCool', 'Habit Reset: days before the same habit can be reset again']
  ];
  const LEVELS = [['Beginner', 0], ['Learner', 1000], ['Apprentice', 3000], ['Focused', 6000], ['Scholar', 12000], ['Adept', 20000], ['Expert', 32000], ['Master', 50000], ['Grandmaster', 75000], ['Legend', 100000]];
  // monthly season rank: points earned in the calendar month. It starts again on the 1st; your level never drops.
  const SEASONS = [['Bronze', 0], ['Silver', 2500], ['Gold', 5000], ['Platinum', 8000], ['Diamond', 11000]];
  const seasonRank = (p) => { let i = 0; SEASONS.forEach(([, m], k) => { if (p >= m) i = k; }); return i; };
  function seasonInfo(pts) {
    const today = todayStr(), ym = today.slice(0, 7), months = {};
    Object.keys(pts.days).forEach((d) => { const x = pts.days[d]; if (x) months[d.slice(0, 7)] = (months[d.slice(0, 7)] || 0) + x.total; });
    const cur = months[ym] || 0, i = seasonRank(cur), nx = SEASONS[i + 1] || null, dim = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
    const past = Object.keys(months).filter((k) => k < ym).sort().slice(-3).map((k) => ({ m: parseYmd(k + '-01').toLocaleDateString('en-IN', { month: 'short' }), p: months[k], r: SEASONS[seasonRank(months[k])][0] }));
    return { cur, i, name: SEASONS[i][0], next: nx, left: dim - parseInt(today.slice(8), 10), past, pct: nx ? Math.max(0, (cur - SEASONS[i][1]) / (nx[1] - SEASONS[i][1]) * 100) : 100 };
  }
  function levelExtras(pts) {
    const se = seasonInfo(pts);
    const season = `<div class="pt-sub"><div class="pt-sh"><b>This month</b><span class="sn s${se.i}">${se.name}</span><small>${se.cur.toLocaleString('en-IN')} points · resets in ${se.left} ${se.left === 1 ? 'day' : 'days'}</small></div>
      <div class="bar"><i style="width:${se.pct}%"></i></div>
      <div class="note">${se.next ? `${(se.next[1] - se.cur).toLocaleString('en-IN')} points to ${se.next[0]} this month` : 'Top rank this month'}${se.past.length ? ' · Before: ' + se.past.map((x) => `${x.m} ${x.r}`).join(', ') : ''}</div></div>`;
    return season;
  }
  // The values that were in force at a moment: start from today's values and undo every change made after it.
  const ptvAt = (ms) => { const r = Object.assign({}, PT_DEFAULTS, data.pointsCfg.v), h = data.pointsCfg.hist || []; for (let i = h.length - 1; i >= 0; i--) if (h[i].at > ms && h[i].k in r) r[h[i].k] = h[i].from; return r; };
  let ptvClock = 0; // while computePoints walks an old day, every ptv() answers with that day's values
  const ptv = () => (ptvClock ? ptvAt(ptvClock) : Object.assign({}, PT_DEFAULTS, data.pointsCfg.v));
  const ptChange = (k, from, to) => { if (from === to) return; const c = data.pointsCfg; c.hist = (c.hist || []).concat([{ at: Date.now(), k, from, to }]); };
  const LOCK_DAYS = 7;
  const ptLocked = () => (data.pointsCfg.lockUntil || 0) > Date.now();
  const lockWhen = () => { const d = new Date(data.pointsCfg.lockUntil); return `${fmtLong(ymd(d))}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; };
  const lockMsg = () => `Locked until ${lockWhen()}. Points and prices cannot be changed yet`;
  function ptLog(text) { const at = Date.now(); data.pointsLog.push({ id: uid(), at, text, updatedAt: at }); }
  const sgn = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');

  const isMeditation = (s) => /medit|mindful|breathwork|breathing|pranayam|dhyan/i.test(cat(s.type).name + ' ' + s.topic);

  // =====================================================================
  //  WEEKLY BOSS: one hard goal per Monday-to-Sunday week
  //  Hours = your last 2 weeks' average + a bonus that grows with the boss level (10% + 5% per level, max 40%),
  //  5 days with 1h+, and every subject gets its share. Win = level up, loss = level down. Wins drop loot.
  // =====================================================================
  const BOSS_DAYS = 5, BOSS_DAYSEC = 3600, BOSS_STEP = 50, BOSS_LVMAX = 10;
  const BOSS_TIERS = { n: ['Normal', -1], h: ['Hard', 0], b: ['Brutal', 1] };
  const BOSS_LOOT = { disc: ['Goal discount', '🏷️'], waiver: ['Loan fee waiver', '🧾'], shield: ['Streak shield', '🛡️'], rest: ['Rest day', '🛌'], pts: ['Bonus points', '✨'] };
  const bossUp = (e) => Math.min(0.40, 0.10 + 0.05 * e);
  // scarier procedural boss portraits (original shapes, drawn in code)
  const BOSS_PAL = {
    ember:['#ea580c','#7c2d12','#fdba74','#fde047'], venom:['#65a30d','#1a2e05','#bef264','#a3e635'], shadow:['#7c3aed','#2e1065','#c4b5fd','#f472b6'],
    storm:['#475569','#0f172a','#cbd5e1','#38bdf8'], rust:['#b45309','#451a03','#fcd34d','#ef4444'], bone:['#d6d3d1','#44403c','#fafaf9','#ef4444'],
    frost:['#0ea5e9','#082f49','#bae6fd','#e0f2fe'], moss:['#16a34a','#052e16','#86efac','#fde047'], blood:['#dc2626','#450a0a','#fecaca','#fde047'], ghost:['#14b8a6','#042f2e','#99f6e4','#f0abfc']
  };
  // 25 hand-picked recipes: name, flavour line, look
  const BOSS_ROSTER = [
   ['The Lazy Slug','Never in a hurry. Never leaves.','blob','venom','sleepy','none','maw','drool'],
   ['The Doomscroller','Eyes glued to a screen only it can see.','tall','shadow','four','none','jag','none'],
   ['The Snooze Button','Hits back every time you hit it.','orb','rust','sleepy','two','yawn','none'],
   ['Procrastinator Prime','Will fight you tomorrow.','golem','storm','angry','three','smirk','cracks'],
   ['The Midnight Snacker','Eats your focus at 2 a.m.','brute','blood','angry','none','maw','arms'],
   ['The Distraction Demon','Ooh, what is that over there?','spike','shadow','three','ram','jag','none'],
   ['The Rabbit-Hole Wyrm','Starts as one tab. Ends as forty.','orb','ghost','one','none','jag','tentacles'],
   ['The Binge Leech','Just one more episode.','blob','moss','angry','two','maw','drool'],
   ['Sir Yawn-a-Lot','Its yawn is contagious.','tall','frost','sleepy','antlers','yawn','arms'],
   ['The Cram Crusher','Remembers nothing from last night.','golem','rust','angry','two','jag','cracks'],
   ['The Mock-Test Minotaur','Scores you before you finish.','brute','bone','angry','two','smirk','arms'],
   ['The Backlog Beast','Grows by one chapter every day.','spike','ember','angry','three','maw','arms'],
   ['The Deadline Dragon','Always one day closer.','spike','blood','angry','two','jag','wings'],
   ['The Phone Phantom','Buzzes, then vanishes.','orb','ghost','four','none','smirk','tentacles'],
   ['The Coffee Crash','Wired at 4 p.m., dead at 5.','brute','rust','angry','none','jag','scar'],
   ['The Tab Hoarder','Seven tabs open. Zero read.','golem','storm','four','none','jag','none'],
   ['The Mood-Swing Mimic','Copies how you feel today.','blob','shadow','two','none','maw','cracks'],
   ['The Weekend Warlock','Casts "I will study on Sunday".','tall','shadow','angry','antlers','smirk','arms'],
   ['The Gloom Goblin','Whispers that it is too late to start.','spike','moss','angry','two','jag','none'],
   ['The Brain Fog','Rolls in right after lunch.','orb','storm','one','none','yawn','tentacles'],
   ['The Excuse Engine','Has a reason for everything.','golem','ember','angry','three','smirk','cracks'],
   ['The Perfectionist Pest','Restarts your notes. Again.','orb','bone','three','none','smirk','scar'],
   ['The Group-Chat Gremlin','47 unread. All memes.','brute','ghost','angry','two','maw','wings'],
   ['The Sunday Scaries','Shows up the night before.','tall','frost','angry','ram','jag','tentacles'],
   ['The Final-Hour Fiend','Wakes at the very last minute.','spike','blood','one','three','maw','wings'],
  ];
  // v147: 25 mini bosses (same recipe format as the big ones)
  const MINI_ROSTER = [
   ['The Snack Imp','Just one bite. Then another.','blob','ember','two','two','smirk','drool'],
   ['The Reel Rat','Swipes up forever.','orb','shadow','four','none','smirk','none'],
   ['The Notification Gnat','Bzzt. Bzzt. Bzzt.','spike','storm','one','none','jag','wings'],
   ['The Five-More-Minutes Sprite','Says it every single time.','orb','ghost','sleepy','none','yawn','none'],
   ['The Lazy Lizard','Sunbathes on your textbook.','blob','moss','sleepy','none','smirk','scar'],
   ['The Pillow Goblin','Hides in the softest corner.','blob','frost','sleepy','two','yawn','drool'],
   ['The Meme Moth','Drawn to the brightest screen.','orb','shadow','two','antlers','smirk','wings'],
   ['The Fidget Fiend','Taps. Clicks. Spins. Repeat.','spike','rust','three','none','jag','arms'],
   ['The Distracto-Bat','Squeaks "look over there!"','orb','storm','two','two','jag','wings'],
   ['The Daydream Drifter','Floats off mid-sentence.','tall','ghost','one','none','yawn','tentacles'],
   ['The Cold-Tea Kobold','Forgets you made it.','golem','rust','two','two','smirk','none'],
   ['The Sticky-Note Slime','Covers everything. Reads nothing.','blob','venom','four','none','maw','drool'],
   ['The Typo Termite','Eats one letter at a time.','spike','bone','four','none','jag','none'],
   ['The Highlighter Hoarder','Everything is important. Everything.','tall','venom','angry','none','smirk','arms'],
   ['The Eraser Eater','Rubs out your best sentence.','golem','blood','angry','none','maw','cracks'],
   ['The Wi-Fi Wisp','Vanishes when you need it.','orb','frost','one','none','yawn','tentacles'],
   ['The Charger Chomper','Always at 1%.','brute','ember','angry','two','jag','scar'],
   ['The Scroll Snail','Slow. Sticky. Endless.','blob','moss','three','antlers','smirk','drool'],
   ['The Nap Gnome','Appears at 3 p.m. sharp.','tall','shadow','sleepy','none','yawn','arms'],
   ['The Bookmark Bandit','Steals your page. Keeps the spot.','brute','bone','two','ram','smirk','arms'],
   ['The Rubber-Duck Rascal','Squeaks at your bad ideas.','blob','ember','two','none','smirk','none'],
   ['The Blank-Page Blob','Stares back at you.','orb','bone','one','none','maw','none'],
   ['The Pen-Click Pixie','Click. Click. Click.','spike','ghost','two','three','jag','wings'],
   ['The Skip-Day Skunk','"Just this once," it says.','brute','storm','angry','none','smirk','tentacles'],
   ['The Last-Minute Larva','Wriggles out the night before.','blob','blood','one','none','maw','scar'],
  ];
  function bossArt(i, level, dead, ros){
    const [name, flavour, body, pal, eyes, horns, mouth, extra] = (ros || BOSS_ROSTER)[i];

    const [c1, c2, c3, glow] = BOSS_PAL[pal], id = 'bg' + (ros ? 'm' : '') + i + '_' + level + (dead ? 'd' : ''), ink = '#0a0f1e';
    let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient><radialGradient id="${id}e"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${glow}"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient><radialGradient id="${id}a"><stop offset="0" stop-color="${glow}" stop-opacity=".45"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>`;
    s += `<circle cx="60" cy="64" r="${level >= 9 ? 62 : 50}" fill="url(#${id}a)"/>`;
    const fill = `url(#${id})`, st = `stroke="${ink}" stroke-width="3" stroke-linejoin="round"`;
    // back extras
    if (body === 'spike' || level >= 4) { for (let k = 0; k < 7; k++) { const x = 22 + k * 12, y = k % 2 ? 16 : 6; s += `<polygon points="${x - 7},46 ${x},${y} ${x + 7},46" fill="${c2}" ${st}/>`; } }
    if (extra === 'wings') s += `<path d="M24 66 L0 30 L12 44 L8 24 L30 48Z M96 66 L120 30 L108 44 L112 24 L90 48Z" fill="${c2}" ${st}/>`;
    if (extra === 'tentacles') s += `<path d="M30 98 q-14 6 -6 20 M46 104 q-6 12 4 14 M74 104 q6 12 -4 14 M90 98 q14 6 6 20" stroke="${c2}" stroke-width="9" stroke-linecap="round" fill="none"/>`;
    // horns
    const bone = '#e7e0cc', hn = (x, d, l) => `<path d="M${x} 44 Q${x + d * 10} ${44 - l} ${x + d * 22} ${36 - l * 0.7}" stroke="${ink}" stroke-width="13" stroke-linecap="round" fill="none"/><path d="M${x} 44 Q${x + d * 10} ${44 - l} ${x + d * 22} ${36 - l * 0.7}" stroke="${bone}" stroke-width="8" stroke-linecap="round" fill="none"/>`;
    if (horns === 'two') s += hn(38, -1, 26) + hn(82, 1, 26);
    if (horns === 'three') s += hn(34, -1, 22) + hn(86, 1, 22) + `<polygon points="52,40 60,6 68,40" fill="${bone}" ${st}/>`;
    if (horns === 'ram') s += `<path d="M34 44 q-22 -4 -18 18 q8 10 16 -2" fill="none" stroke="${ink}" stroke-width="13" stroke-linecap="round"/><path d="M34 44 q-22 -4 -18 18 q8 10 16 -2" fill="none" stroke="${bone}" stroke-width="8" stroke-linecap="round"/><path d="M86 44 q22 -4 18 18 q-8 10 -16 -2" fill="none" stroke="${ink}" stroke-width="13" stroke-linecap="round"/><path d="M86 44 q22 -4 18 18 q-8 10 -16 -2" fill="none" stroke="${bone}" stroke-width="8" stroke-linecap="round"/>`;
    if (horns === 'antlers') s += `<path d="M44 42 L34 12 M39 26 L24 22 M76 42 L86 12 M81 26 L96 22 M36 18 L40 4 M84 18 L80 4" stroke="${ink}" stroke-width="10" stroke-linecap="round"/><path d="M44 42 L34 12 M39 26 L24 22 M76 42 L86 12 M81 26 L96 22 M36 18 L40 4 M84 18 L80 4" stroke="${bone}" stroke-width="5" stroke-linecap="round"/>`;
    // body
    if (body === 'blob') s += `<ellipse cx="60" cy="74" rx="42" ry="34" fill="${fill}" ${st}/>`;
    if (body === 'tall') s += `<rect x="28" y="30" width="64" height="82" rx="30" fill="${fill}" ${st}/>`;
    if (body === 'orb') s += `<circle cx="60" cy="68" r="43" fill="${fill}" ${st}/>`;
    if (body === 'golem') s += `<rect x="24" y="32" width="72" height="76" rx="12" fill="${fill}" ${st}/><path d="M24 62 H96 M24 88 H96 M50 32 V62 M72 62 V88" stroke="${ink}" stroke-width="3" opacity=".55"/>`;
    if (body === 'brute') s += `<path d="M22 50 Q60 14 98 50 L104 104 Q60 118 16 104Z" fill="${fill}" ${st}/>`;
    if (body === 'spike') s += `<ellipse cx="60" cy="74" rx="40" ry="33" fill="${fill}" ${st}/>`;
    s += `<ellipse cx="42" cy="54" rx="13" ry="6" fill="#fff" opacity=".18" transform="rotate(-20 42 54)"/>`;
    if (extra === 'cracks') s += `<path d="M70 38 L64 54 L72 60 L66 76 M30 70 L40 78 L36 92" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".75"/>`;
    if (extra === 'arms') s += `<g ${st} fill="${c1}"><ellipse cx="18" cy="86" rx="10" ry="15"/><ellipse cx="102" cy="86" rx="10" ry="15"/></g><path d="M10 98 l-3 8 M18 100 l0 9 M26 98 l3 8 M94 98 l-3 8 M102 100 l0 9 M110 98 l3 8" stroke="${bone}" stroke-width="3.5" stroke-linecap="round"/>`;
    // eyes
    const eyeA = (x, y, r, lid) => `<circle cx="${x}" cy="${y}" r="${r * 2.1}" fill="url(#${id}e)" opacity=".5"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r}" fill="${glow}" ${st}/><ellipse cx="${x}" cy="${y}" rx="${Math.max(1.6, r * 0.2)}" ry="${r * 0.82}" fill="${ink}"/>${lid ? `<path d="M${x - r - 2} ${y - r - 1} H${x + r + 2} V${y + 1} H${x - r - 2}Z" fill="${c1}" ${st}/><path d="M${x - r - 1} ${y + 1} H${x + r + 1}" stroke="${ink}" stroke-width="3"/>` : ''}`;
    const eye = dead ? (x, y, r) => `<path d="M${x - r * 0.8} ${y - r * 0.8} L${x + r * 0.8} ${y + r * 0.8} M${x + r * 0.8} ${y - r * 0.8} L${x - r * 0.8} ${y + r * 0.8}" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>` : eyeA;
    const brow = dead ? () => '' : (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`;
    const sl = eyes === 'sleepy';
    if (eyes === 'one') s += eye(60, 62, 15) + brow(40, 40, 78, 54);
    if (eyes === 'two' || eyes === 'angry' || sl) { s += eye(44, 62, 10, sl) + eye(76, 62, 10, sl); if (!sl) s += brow(30, 46, 54, 56) + brow(90, 46, 66, 56); }
    if (eyes === 'three') s += eye(40, 66, 8) + eye(80, 66, 8) + eye(60, 48, 9) + brow(28, 54, 50, 62) + brow(92, 54, 70, 62);
    if (eyes === 'four') s += eye(42, 54, 7) + eye(78, 54, 7) + eye(48, 72, 6) + eye(72, 72, 6) + brow(30, 42, 52, 48) + brow(90, 42, 68, 48);
    if (extra === 'scar') s += `<path d="M34 42 L62 84" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M34 42 L62 84" stroke="#fecaca" stroke-width="2" stroke-dasharray="4 4"/>`;
    // mouth
    const my = eyes === 'four' ? 88 : 86, teethTop = (x0, x1, y, n, h) => { let t = ''; const w = (x1 - x0) / n; for (let k = 0; k < n; k++) t += `<polygon points="${x0 + k * w},${y} ${x0 + k * w + w / 2},${y + h} ${x0 + (k + 1) * w},${y}" fill="#f8fafc"/>`; return t; };
    if (dead) { /* no teeth when beaten */ } else if (mouth === 'jag') s += `<path d="M34 ${my - 4} Q60 ${my + 18} 86 ${my - 4} Q60 ${my + 2} 34 ${my - 4}Z" fill="${ink}" ${st}/>` + teethTop(38, 82, my - 2, 7, 8);
    if (dead) { } else if (mouth === 'maw') s += `<path d="M30 ${my - 6} Q60 ${my + 30} 90 ${my - 6} Q60 ${my - 12} 30 ${my - 6}Z" fill="${ink}" ${st}/><ellipse cx="60" cy="${my + 10}" rx="12" ry="6" fill="#be123c"/>` + teethTop(34, 86, my - 6, 8, 10) + `<g transform="translate(0 ${my * 2 + 6}) scale(1 -1)">${teethTop(42, 78, 0, 5, 7)}</g>`;
    if (dead) { } else if (mouth === 'smirk') s += `<path d="M38 ${my} Q60 ${my + 12} 84 ${my - 6}" stroke="${ink}" stroke-width="5" stroke-linecap="round" fill="none"/><polygon points="52,${my + 4} 56,${my + 14} 60,${my + 6}" fill="#f8fafc"/><polygon points="68,${my + 3} 72,${my + 12} 76,${my + 1}" fill="#f8fafc"/>`;
    if (dead) { } else if (mouth === 'yawn') s += `<ellipse cx="60" cy="${my + 4}" rx="17" ry="14" fill="${ink}" ${st}/><ellipse cx="60" cy="${my + 10}" rx="9" ry="5" fill="#be123c"/>` + teethTop(46, 74, my - 8, 4, 8);
    if (extra === 'drool' && !dead) s += `<path d="M44 ${my + 6} q-2 14 2 18 M74 ${my + 4} q2 10 -1 14" stroke="${glow}" stroke-width="4" stroke-linecap="round" fill="none" opacity=".9"/>`;
    if (dead) s += `<path d="M42 ${my} q6 -6 12 0 t12 0 t12 0" stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="72" cy="${my + 9}" rx="7" ry="5" fill="#fb7185"/><g transform="rotate(-18 60 46)"><rect x="38" y="38" width="44" height="13" rx="3" fill="#f5e6c8" stroke="${ink}" stroke-width="2.5"/><path d="M52 38 v13 M68 38 v13" stroke="#d6bc8c" stroke-width="2"/></g><path d="M20 20 l3 6 l6 1 l-5 4 l1 6 l-5 -3 l-5 3 l1 -6 l-5 -4 l6 -1Z M96 14 l2.5 5 l5 1 l-4 3 l1 5 l-4.5 -2.5 l-4.5 2.5 l1 -5 l-4 -3 l5 -1Z" fill="#fde047"/>`;
    if (level >= 7) s += `<path d="M36 36 L42 18 L51 30 L60 10 L69 30 L78 18 L84 36 Z" fill="#facc15" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`;
    return { dead, svg: `<svg class="bs-svg" viewBox="-4 -2 128 124" xmlns="http://www.w3.org/2000/svg">${s}</svg>`, name, flavour, bg: `radial-gradient(circle at 50% 40%, ${c2}, #0b1020 78%)` };
  }

  function bossPick(ws, prevIdx) { const r = seedRand('look' + ws); let i = Math.floor(r() * BOSS_ROSTER.length); if (i === prevIdx) i = (i + 1) % BOSS_ROSTER.length; return i; }
  function seedRand(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  }
  function bossRoll(ws, eff, dry) {
    const r = seedRand('boss' + ws), x = r(), y = r(), epicP = Math.min(0.30, 0.08 + 0.02 * eff), rareP = Math.min(0.45, 0.30 + 0.02 * eff);
    let rarity = x < epicP ? 'epic' : x < epicP + rareP ? 'rare' : 'common';
    if (rarity === 'common' && dry >= 3) rarity = 'rare'; // pity: a rare or better at least every 4th win
    const kind = rarity === 'epic' ? (y < 0.5 ? 'shield' : 'rest') : rarity === 'rare' ? (y < 0.5 ? 'disc' : 'waiver') : 'pts';
    return { rarity, kind, amount: 50 };
  }
  function bossCtx() {
    const tm = data.timer, td = todayStr(), tmap = new Map(live(data.topics).map((t) => [t.name.toLowerCase(), t]));
    const subs = live(data.subjects).filter((s) => !s.noWeekly && live(data.topics).some((t) => t.subjectId === s.id));
    const byDay = {}; let first = '9999-12-31';
    live(data.sessions).forEach((s) => { if (skind(s) !== 'study') return; (byDay[s.date] = byDay[s.date] || []).push(s); if (s.date < first) first = s.date; });
    const tmStudy = !!(tm && skind(tm) === 'study'), tmSec = tmStudy ? Math.round(elapsedMs(tm) / 1000) : 0;
    const sOf = (x) => (byDay[x] || []).reduce((n, s) => n + s.seconds, 0) + (x === td ? tmSec : 0);
    const start = (data.pointsCfg && data.pointsCfg.startDate) || td;
    return { tm, td, tmap, subs, byDay, first, tmStudy, tmSec, sOf, start, weeks: null, base: {} };
  }
  // average of the last 2 weeks that happened after you started studying
  function bossBase(c, ws) {
    if (c.base[ws]) return c.base[ws];
    const weeks = [];
    for (let k = 1; k <= 2; k++) {
      const w0 = addDays(ws, -7 * k); if (addDays(w0, 6) < c.first) continue;
      let t = 0; for (let i = 0; i < 7; i++) t += c.sOf(addDays(w0, i)); weeks.push(t);
    }
    const avg = weeks.length ? weeks.reduce((n, x) => n + x, 0) / weeks.length : 0;
    return (c.base[ws] = avg > 0 ? { base: avg, hist: true } : { base: (ptv().weekGoalH || 20) * 3600, hist: false });
  }
  function bossSet(c, ws, level, tier, rematch) {
    const v = ptv(), eff = Math.max(0, Math.min(BOSS_LVMAX, level + BOSS_TIERS[tier][1])), b = bossBase(c, ws), up = bossUp(eff);
    const target = b.hist ? Math.max(5 * 3600, Math.round(b.base * (1 + up) / 1800) * 1800) : Math.round(b.base * (1 + (eff - 1) * 0.05) / 1800) * 1800;
    let reward = v.boss + BOSS_STEP * (eff - 1); if (rematch) reward = Math.round(reward * 1.5);
    return { tier, eff, up, target, need: Math.max(3600, Math.round(target * 0.10 / 900) * 900), reward: Math.max(0, reward), hist: b.hist };
  }
  const bossTierOf = (ws) => { const t = data.settings.boss && data.settings.boss.tiers && data.settings.boss.tiers[ws]; return BOSS_TIERS[t] ? t : 'h'; };
  // v177: rolling bosses. Up to BOSS_ROLL_FROM the bosses are the old Monday-to-Sunday weeks. From then on a boss lasts 7 days from ANY start day, and the next one starts
  // the day after this one is defeated, given up (accept defeat) or runs out of time. A loss or a given-up boss drops one level and comes back as a rematch.
  const BOSS_ROLL_FROM = '2026-12-14';
  function bossBuild(c) {
    c.weeks = {}; c.list = [];
    const conc = (data.settings.boss && data.settings.boss.conceded) || {};
    let L = 1, dry = 0, prev = null, ws = c.start >= BOSS_ROLL_FROM ? c.start : weekStart(c.start);
    for (let guard = 0; ws <= c.td && guard < 400; guard++) {
      const legacy = ws < BOSS_ROLL_FROM, end = addDays(ws, 6);
      const rematch = !!(prev && prev.over && !prev.win), tier = bossTierOf(ws), set = bossSet(c, ws, L, tier, rematch);
      const look = rematch ? prev.look : { idx: bossPick(ws, prev ? prev.look.idx : -1) };
      const info = { ws, end, legacy, level: L, rematch, look, ...set, dry, done: end < c.td, win: false, winDay: null, conceded: false, eEnd: end, over: false, loot: bossRoll(ws, set.eff, dry) };
      const cd = !legacy && conc[ws] && conc[ws] >= ws && conc[ws] <= end ? conc[ws] : null;
      let lim = c.td < end ? c.td : end; if (cd && cd < lim) lim = cd;
      for (let x = ws; x <= lim; x = addDays(x, 1)) { if (bossAt(c, info, x).win) { info.win = true; info.winDay = x; break; } }
      if (legacy) { info.over = info.done; }
      else if (info.win) { info.over = true; info.eEnd = info.winDay; }
      else if (cd) { info.over = true; info.conceded = true; info.eEnd = cd; }
      else if (end < c.td) { info.over = true; info.eEnd = end; }
      if (info.over) {
        if (info.win) { L = Math.min(BOSS_LVMAX, L + (tier === 'b' ? 2 : tier === 'h' ? 1 : 0)); dry = info.loot.rarity === 'common' ? dry + 1 : 0; } else L = Math.max(1, L - 1);
      }
      c.weeks[ws] = info; c.list.push(info); prev = info;
      if (!info.over) break;
      ws = legacy ? addDays(ws, 7) : addDays(info.eEnd, 1);
    }
  }
  const bossCur = (c) => { if (!c.weeks) bossBuild(c); return c.list[c.list.length - 1] || null; }; // the boss you are fighting today (or the one that just ended today)
  const bossOn = (c, d) => { if (!c.weeks) bossBuild(c); return c.list.find((w) => d >= w.ws && d <= (w.legacy ? w.end : w.over ? w.eEnd : w.end)) || null; };
  const bossInfo = (c, ws) => { if (!c.weeks) bossBuild(c); return c.weeks[ws]; };
  // v147: the mini boss. When the weekly boss dies with at least a day left, a smaller boss takes the days that remain.
  const bossRange = (c, from, end, tgt, daysNeed, need) => { // progress from `from` to `end` (study only)
    const ss = new Map(c.subs.map((x) => [x.id, 0])); let hrs = 0, days = 0;
    for (let x = from; x <= end; x = addDays(x, 1)) {
      const t = c.sOf(x); hrs += t; if (t >= BOSS_DAYSEC) days++;
      (c.byDay[x] || []).forEach((se) => weeklySubjectIds(se, c.tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + se.seconds); }));
      if (x === c.td && c.tmStudy) weeklySubjectIds(c.tm, c.tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + c.tmSec); });
    }
    const hOk = hrs >= tgt, dOk = days >= daysNeed, sOk = c.subs.every((x) => ss.get(x.id) >= need);
    return { hrs, days, ss, hOk, dOk, sOk, win: hOk && dOk && sOk };
  }
  const MINI_MULT = { n: 1, h: 1.15, b: 1.3 }; // v150: Normal = 100% of your average day for each day left
  const miniTarget = (c, ws, n, tier) => Math.max(n * 3600, Math.round(bossBase(c, ws).base / 7 * n * MINI_MULT[tier] / 900) * 900);
  function bossMini(c, info) {
    c.minis = c.minis || {}; if (info.ws in c.minis) return c.minis[info.ws];
    const v = ptv(); let out = null;
    if (v.mini > 0 && info.win && info.legacy) {
      const ws = info.ws, last = addDays(ws, 6), lim = c.td < last ? c.td : last;
      let wd = null; for (let x = ws; x <= lim; x = addDays(x, 1)) { if (bossAt(c, info, x).win) { wd = x; break; } }
      if (wd && wd < last) {
        const start = addDays(wd, 1), n = daysBetween(start, last), key = 'm' + ws, tier = bossTierOf(key);
        const eff = Math.max(0, Math.min(BOSS_LVMAX, info.level + BOSS_TIERS[tier][1])), b = bossBase(c, ws), up = b.hist ? bossUp(eff) : (eff - 1) * 0.05;
        const target = miniTarget(c, ws, n, tier), need = Math.max(900, Math.round(target * 0.08 / 900) * 900);
        const r = seedRand('mini' + ws), x = r(), y = r(), z = r(), rareP = Math.min(0.30, 0.15 + 0.02 * eff);
        const rare = x < rareP, loot = rare ? { rarity: 'rare', kind: y < 0.5 ? 'disc' : 'waiver', amount: 0 } : { rarity: 'common', kind: 'pts', amount: 25 };
        out = { ws, key, start, end: last, n, tier, eff, target, need, daysNeed: n <= 2 ? n : n - 1, reward: Math.max(0, v.mini + v.miniStep * (eff - 1)), loot, idx: Math.floor(z * MINI_ROSTER.length), level: info.level, wd };
        out.winDay = null; const l2 = c.td < last ? c.td : last;
        for (let d = start; d <= l2; d = addDays(d, 1)) { if (bossMiniAt(c, out, d).win) { out.winDay = d; break; } }
        out.win = !!out.winDay;
      }
    }
    return (c.minis[info.ws] = out);
  }
  const bossMiniAt = (c, mi, d) => (d < mi.start ? bossRange(c, mi.start, addDays(mi.start, -1), mi.target, mi.daysNeed, mi.need) : bossRange(c, mi.start, d < mi.end ? d : mi.end, mi.target, mi.daysNeed, mi.need));
  // progress of week `info` counting days ws..d
  function bossAt(c, info, d) {
    const ws = info.ws, end = d < info.end ? d : info.end, ss = new Map(c.subs.map((x) => [x.id, 0]));
    let hrs = 0, days = 0;
    for (let x = ws; x <= end; x = addDays(x, 1)) {
      const s = c.sOf(x); hrs += s; if (s >= BOSS_DAYSEC) days++;
      (c.byDay[x] || []).forEach((se) => weeklySubjectIds(se, c.tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + se.seconds); }));
      if (x === c.td && c.tmStudy) weeklySubjectIds(c.tm, c.tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + c.tmSec); });
    }
    const hOk = hrs >= info.target, dOk = days >= BOSS_DAYS, sOk = c.subs.every((x) => ss.get(x.id) >= info.need);
    return { hrs, days, ss, hOk, dOk, sOk, win: hOk && dOk && sOk };
  }
  // loot from won weeks that has not been used yet (bonus points are paid automatically, so they are not here)
  function bossTray(c) {
    if (!c.weeks) bossBuild(c);
    const used = new Set(live(data.redemptions).filter((r) => r.lootWs).map((r) => r.lootWs));
    const big = Object.values(c.weeks).filter((w) => w.win && w.loot.kind !== 'pts' && !used.has(w.ws)).map((w) => ({ ws: w.ws, kind: w.loot.kind, rarity: w.loot.rarity, name: BOSS_LOOT[w.loot.kind][0], icon: BOSS_LOOT[w.loot.kind][1], look: { idx: w.look.idx, name: BOSS_ROSTER[w.look.idx][0] }, level: w.level }));
    const minis = Object.values(c.weeks).map((w) => bossMini(c, w)).filter((m) => m && m.win && m.loot.kind !== 'pts' && !used.has(m.key)).map((m) => ({ ws: m.key, kind: m.loot.kind, rarity: m.loot.rarity, name: BOSS_LOOT[m.loot.kind][0], icon: BOSS_LOOT[m.loot.kind][1], look: { idx: m.idx, name: MINI_ROSTER[m.idx][0] }, level: m.level, mini: true }));
    return big.concat(minis);
  }
  function bossCard() {
    const v = ptv(); if (!(v.boss > 0)) return '';
    const c = bossCtx(), td = c.td, info = bossCur(c); if (!info) return '';
    const ws = info.ws, b = bossAt(c, info, td), li = c.list.length > 1 ? c.list[c.list.length - 2] : null;
    const left = Math.max(0, daysBetween(td, info.end)), idx = 7 - left, hp = Math.max(0, 100 - b.hrs / info.target * 100), perDay = left > 0 ? Math.max(0, info.target - b.hrs) / left : 0;
    const paceFrac = Math.min(1, (idx + 1) / 7), ahead = b.hrs - info.target * paceFrac, locked = b.hrs >= 3600;
    const goalsLeft = [b.hOk, b.dOk, c.subs.length ? b.sOk : true].filter((x) => !x).length, hpShow = !b.win && goalsLeft ? Math.max(hp, 6) : hp; // the hours alone do not kill the boss: a sliver stays until every goal is done
    const row = (ok, text) => `<div class="bs-row ${ok ? 'ok' : ''}"><span>${ok ? '✓' : '○'}</span>${text}</div>`;
    const tiers = Object.entries(BOSS_TIERS).map(([k, [lab]]) => { const x = bossSet(c, ws, info.level, k, info.rematch);
      return `<button class="bs-tier ${info.tier === k ? 'on' : ''}" ${locked ? 'disabled' : ''} data-action="boss-tier" data-t="${k}"><b>${lab}</b><span>${short(x.target)}</span><em>+${x.reward}</em></button>`; }).join('');
    const loot = info.loot, lname = BOSS_LOOT[loot.kind];
    const lootLine = b.win ? `<div class="bs-loot ${loot.rarity}"><span>${lname[1]}</span><div><b>${loot.rarity.toUpperCase()} loot: ${loot.kind === 'pts' ? '+' + loot.amount + ' bonus points' : lname[0]}</b>${loot.kind === 'pts' ? '' : '<small>Waiting in your Shop</small>'}</div></div>` : '';
    return `<div class="card boss ${b.win ? 'won' : ''}">
      <h2>⚔️ Boss <small>Level ${info.level} · +${info.reward} · day ${Math.max(1, Math.min(7, idx))} of 7</small></h2>
      ${(() => { const a = bossArt(info.look.idx, info.level, b.win); return `<div class="bs-name ${b.win ? 'bs-dead' : ''}"><div class="bs-panel" style="background:${a.bg}">${a.svg}</div><div class="bs-info"><div class="bs-nm"><b>${esc(a.name)}</b>${locked ? `<span class="bs-tc t-${info.tier}">${BOSS_TIERS[info.tier][0]}</span>` : ''}</div>${info.rematch ? '<span class="bs-rm">REMATCH ×1.5</span>' : ''}<div class="bs-taunt">“${esc(a.flavour)}”</div><div class="note">${BOSS_TIERS[info.tier][0]} · ${info.hist ? `+${Math.round(info.up * 100)}% on your 2-week average` : 'starting target (no recent weeks to average yet)'}</div></div></div>`; })()}
      ${locked ? '' : `<div class="bs-tiers" title="Pick this boss's difficulty">${tiers}</div><div class="note" style="margin:-4px 0 10px">Pick your difficulty. It locks in once you study an hour against this boss.</div>`}
      <div class="bs-hp" title="Boss health"><i style="width:${hpShow}%"></i><u style="left:${Math.max(0, Math.min(100, 100 - paceFrac * 100))}%" title="Where you should be today"></u><span>${b.win ? 'Defeated' : hp <= 0 ? `Almost dead · ${goalsLeft} ${goalsLeft === 1 ? 'goal' : 'goals'} left` : Math.round(hp) + '% health left'}</span></div>
      ${b.win || info.conceded ? '' : `<div class="note bs-pace">${ahead >= 0 ? `Ahead of pace by <b>${short(Math.round(ahead))}</b>` : `Behind pace by <b>${short(Math.round(-ahead))}</b>`} · the line shows where you should be today</div>`}
      ${row(b.hOk, `Study <b>${short(b.hrs)}</b> of <b>${short(info.target)}</b>`)}
      ${row(b.dOk, `Study 1h+ on <b>${Math.min(b.days, BOSS_DAYS)}</b> of ${BOSS_DAYS} days`)}
      ${c.subs.length ? `<div class="bs-row ${b.sOk ? 'ok' : ''}"><span>${b.sOk ? '✓' : '○'}</span><div>Every subject at least <b>${short(info.need)}</b><div class="gl-chips" style="margin-top:6px">${c.subs.map((x) => { const got = b.ss.get(x.id), ok = got >= info.need; return `<span class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'} ${esc(x.name)}${ok ? '' : ' · ' + short(info.need - got) + ' left'}</span>`; }).join('')}</div></div></div>` : ''}
      ${b.win ? `<div class="bs-win">Defeated! +${info.reward} points${info.tier === 'n' ? '' : info.level < BOSS_LVMAX ? ' · a stronger boss starts tomorrow' : ' · the next boss starts tomorrow'}</div>${lootLine}` : info.conceded ? `<div class="note"><b>You accepted defeat.</b> The same boss returns tomorrow as a rematch, one level lower (never below 1, ×1.5 points).</div>` : `<div class="note">${left} ${left === 1 ? 'day' : 'days'} left (until ${fmtShort(info.end)})${!b.hOk ? ` · about <b>${short(Math.round(perDay))}</b> a day to finish the hours` : ''}</div><div class="row tight" style="margin-top:8px"><button class="btn sm" data-action="boss-concede">🏳️ Accept defeat</button></div>`}
      ${li && li.ws >= c.first ? `<div class="note bs-last">Last boss: ${li.win ? 'defeated ✓' : li.conceded ? 'you accepted defeat' : `time ran out (${short(bossAt(c, li, li.end).hrs)} of ${short(li.target)})`} · now level ${info.level}</div>` : ''}
    </div>`;
  }
  // v120: the Loot card. Boss loot and chain prizes wait here until you use them; the same kind stacks (Song break x2).
  const lootPending = () => live(data.redemptions).filter((x) => x.pending).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
  // v149: a loot item can be sold for what it is worth in the shop (its listed price, not a price that has risen from recent buying)
  const rwWorth = (rw) => !rw ? 0 : YT_KINDS[rw.special] ? Math.max(0, Math.round(ptv()[YT_KINDS[rw.special][1]])) : Math.max(0, Math.round(rw.cost || 0));
  function lootItems() {
    const g = new Map();
    const add = (key, o) => { const x = g.get(key) || { key, n: 0, ids: [], ...o }; x.n++; if (o.id) x.ids.push(o.id); if (o.ws) (x.wss = x.wss || []).push(o.ws); g.set(key, x); };
    bossTray(bossCtx()).forEach((t) => add('boss:' + t.kind, { icon: t.icon, name: t.name, from: t.mini ? 'Mini boss loot' : 'Boss loot', rarity: t.rarity, ws: t.ws, price: rwWorth(live(data.rewards).find((r) => r.special === t.kind)) }));
    const rwByName = new Map(live(data.rewards).map((r) => [r.name, r]));
    lootPending().forEach((x) => { const nm = x.lootName || String(x.name || '').replace(/ \(chain prize\)$/, ''), rw = live(data.rewards).find((r) => r.id === x.lootRid) || rwByName.get(nm); add('chain:' + nm, { icon: rw ? rwIcon(rw) : '🎁', name: nm, price: rwWorth(rw), from: 'Chain loot', rarity: x.rar && x.rar !== 'Common' ? x.rar.toLowerCase() : '', id: x.id }); });
    return [...g.values()];
  }
  function lootCardHtml() {
    const items = lootItems(), total = items.reduce((n, x) => n + x.n, 0);
    const rows = items.map((x) => `<div class="sh-row lt-row"><span class="sh-ic" style="background:${rwTint(x.icon)}">${esc(x.icon)}</span><span class="sh-nm">${esc(x.name)}${x.n > 1 ? ` <b class="lt-x">×${x.n}</b>` : ''}${x.rarity ? ` <span class="bs-rar ${x.rarity}">${esc(x.rarity)}</span>` : ''}<small class="lt-from">${x.from}</small></span><span class="lt-acts">${x.price > 0 ? `<button class="btn sm" data-action="loot-sell" title="Sell for what it costs in the shop" ${x.ws ? `data-ws="${x.wss[0]}"` : `data-id="${x.ids[0]}"`}>Sell +${x.price}</button>` : ''}<button class="btn sm primary" data-action="loot-use" ${x.ws ? `data-ws="${x.wss[0]}"` : `data-id="${x.ids[0]}"`}>Use${x.n > 1 ? ' one' : ''}</button></span></div>`).join('');
    return `<div class="card shop-loot"><h2>🎒 Loot <small>${total ? `${total} waiting · from bosses and chains` : 'from bosses and chains'}</small></h2>${rows ? `<div class="lt-list">${rows}</div>` : '<div class="note">Nothing yet. Beat a weekly boss or reach Round 4 of a chain.</div>'}</div>`;
  }
  function lootUseChain(id) {
    const x = live(data.redemptions).find((r) => r.id === id && r.pending); if (!x) return;
    const rw = live(data.rewards).find((r) => r.id === x.lootRid) || live(data.rewards).find((r) => r.name === (x.lootName || String(x.name || '').replace(/ \(chain prize\)$/, ''))), oh = rw && !rw.special && rw.ottH > 0 ? rw.ottH : 0;
    let ottPrev = null; if (oh) { const o = data.settings.ott = Object.assign({ on: false, until: 0 }, data.settings.ott); ottPrev = o.until || 0; o.until = Math.max(Date.now(), ottPrev) + oh * 3600000; touch(data.settings); }
    x.pending = false; x.date = todayStr(); touch(x); persist(true); render();
    toast(`${x.lootName || x.name} used${oh ? `. OTT sites unlocked for ${oh} h` : ''}`, () => { x.pending = true; touch(x); if (ottPrev !== null) { data.settings.ott.until = ottPrev; touch(data.settings); } persist(true); render(); });
  }
  function lootSell(ds) {
    const today = todayStr();
    if (ds.ws) {
      const t = bossTray(bossCtx()).find((x) => x.ws === ds.ws); if (!t) return;
      const price = rwWorth(live(data.rewards).find((r) => r.special === t.kind)); if (!(price > 0)) return;
      const rec = touch({ id: uid(), rewardId: '', name: `${t.name} (sold)`, cost: -price, date: today, sold: true, lootWs: ds.ws });
      data.redemptions.push(rec); persist(true); render();
      toast(`${t.name} sold for +${price} points`, () => { rec.deleted = true; touch(rec); persist(true); render(); });
      return;
    }
    const x = live(data.redemptions).find((r) => r.id === ds.id && r.pending); if (!x) return;
    const nm = x.lootName || String(x.name || '').replace(/ \(chain prize\)$/, ''), rw = live(data.rewards).find((r) => r.id === x.lootRid) || live(data.rewards).find((r) => r.name === nm), price = rwWorth(rw); if (!(price > 0)) return;
    x.pending = false; x.sold = true; x.cost = -price; x.date = today; x.name = `${nm} (sold)`; touch(x); persist(true); render();
    toast(`${nm} sold for +${price} points`, () => { x.pending = true; x.sold = false; x.cost = 0; x.name = `${nm} (chain prize)`; touch(x); persist(true); render(); });
  }
  function bossUse(ws) {
    const c = bossCtx(), t = bossTray(c).find((x) => x.ws === ws); if (!t) return;
    const today = todayStr(), pk = ptTodayKey();
    const finish = (extra) => {
      const rec = touch({ id: uid(), rewardId: '', name: `${t.name} (boss loot)`, cost: 0, date: today, special: t.kind, lootWs: ws, ...(extra || {}) });
      data.redemptions.push(rec); persist(true); render();
      toast(`${t.name} used`, () => { rec.deleted = true; touch(rec); persist(true); render(); });
    };
    if (t.kind === 'rest') { if (isRest(pk)) { toast('Today is already a rest day'); return; } finish(); }
    else if (t.kind === 'disc') { if (discToken(today)) { toast('You already have a goal discount ready today'); return; } finish(); }
    else if (t.kind === 'waiver') { if (waiverToken()) { toast('You already have a loan fee waiver ready'); return; } finish(); }
    else if (t.kind === 'shield') {
      const pts = computePoints(), y = addDays(pk, -1);
      if (yesterdayShieldable(y) && !(shielded(pk) || isRest(pk) || pts.studyToday > 0)) {
        choiceModal('Which day should the shield protect?', `<p class="note" style="margin-bottom:14px">You did not study yesterday (${fmtShort(y)}). Protect that day, or today?</p>`, [
          { label: 'Cancel' }, { label: 'Today', fn: () => finish({ for: pk }) }, { label: `Yesterday (${fmtShort(y)})`, cls: 'primary', fn: () => finish({ for: y }) }]);
      } else finish({ for: yesterdayShieldable(y) && (shielded(pk) || isRest(pk) || pts.studyToday > 0) ? y : pk });
    }
  }
  // a study session counts toward the weekly "every subject" goal through its topic's subject (study only)
  function weeklySubjectIds(s, tmap) {
    if (skind(s) !== 'study') return [];
    const t = tmap.get((s.topic || '').toLowerCase());
    return t && t.subjectId ? [t.subjectId] : [];
  }
  const isWorkout = (s) => !!s.active || (!isMeditation(s) && /workout|exercise|gym|yoga|fitness|\b(walk|walking|run|running|jog|jogging|stretch|stretching|cardio|cycling|swim|swimming|sport|sports|hiit)\b/i.test(cat(s.type).name + ' ' + s.topic));
  function computePoints() {
    skReset();
    refreshGoal();
    ptvClock = 0;
    nightRunSync();
    const cfg = data.pointsCfg; let v = ptv(); const today = ptTodayKey(), now = Date.now();
    const start = cfg.startDate || today;
    const by = {}, actual = {};
    live(data.sessions).forEach((s) => {
      (by[ptKey(s)] = by[ptKey(s)] || []).push(s);
      if (s.blockId) { const k = s.planDate + '|' + s.blockId; actual[k] = (actual[k] || 0) + s.seconds; }
    });
    const tm = data.timer, tmElapsed = tm ? Math.round(elapsedMs(tm) / 1000) : 0;
    const studyDays = new Set(live(data.sessions).filter((s) => skind(s) === 'study').map((s) => ptKey(s)));
    const tmap = new Map(live(data.topics).map((t) => [t.name.toLowerCase(), t]));
    const subs = live(data.subjects).filter((s) => !s.noWeekly && live(data.topics).some((t) => t.subjectId === s.id));
    const reds = live(data.redemptions);
    const loanBy = {}; live(data.loans).forEach((l) => { const k = ptRecKey(l); (loanBy[k] = loanBy[k] || []).push(l); });
    const repBy = {}; live(data.repayments).forEach((r) => { const k = ptRecKey(r); (repBy[k] = repBy[k] || []).push(r); });
    const autoLog = [...(cfg.autoLog || [])].sort((x, y) => (x.d < y.d ? -1 : 1));
    const autoOn = (d) => { let on = true; autoLog.forEach((e) => { if (e.d <= d) on = e.on; }); return on; };
    const share = Math.min(100, Math.max(0, v.loanShare)) / 100;
    const redBy = {}; reds.forEach((r) => { const k = ptRecKey(r); (redBy[k] = redBy[k] || []).push(r); });
    let first = start;
    studyDays.forEach((d) => { if (d < first) first = d; });
    const bc = bossCtx();
    const pauseMin = {}; live(data.pauses).forEach((p) => { if (p.start >= PAUSE_FEE_FROM) if (!p.free && !pauseFree(p)) { const pk = ptKeyT(p.start, p.date); pauseMin[pk] = (pauseMin[pk] || 0) + Math.floor(p.seconds / 60); } });
    const studyBy = {}, wakeBy = {}, topicDates = new Map(), mocks = [];
    const mockScore = (t) => { const m = /(\d+(?:\.\d+)?)\s*(?:%|\/\s*(\d+(?:\.\d+)?))/.exec(t || ''); if (!m) return null; const x = parseFloat(m[1]); return m[2] ? x / parseFloat(m[2]) * 100 : x; };
    const isMock = (s) => skind(s) === 'study' && /\b(mock|test)\b/i.test(s.topic || '');
    live(data.sessions).forEach((s) => {
      if (skind(s) === 'study') {
        studyBy[ptKey(s)] = (studyBy[ptKey(s)] || 0) + s.seconds;
        if (s.seconds >= 600) { const k = (s.topic || '').toLowerCase(); if (!topicDates.has(k)) topicDates.set(k, new Set()); topicDates.get(k).add(ptKey(s)); }
        if (isMock(s)) { const sc = mockScore(s.topic); if (sc !== null) mocks.push({ date: ptKey(s), start: s.start, sc }); }
      } else if (skind(s) === 'sleep' && s.seconds >= 14400) { const w = s.start + s.seconds * 1000; const wk = ptKey(s); if (!wakeBy[wk] || s.seconds > wakeBy[wk].sec) wakeBy[wk] = { ms: w, sec: s.seconds }; }
    });
    mocks.sort((x, y) => x.start - y.start);
    const todMin = (ms) => { const t = new Date(ms); return t.getHours() * 60 + t.getMinutes(); };
    const circ = (x, y) => { const d = Math.abs(x - y) % 1440; return Math.min(d, 1440 - d); };
    let cumStudy = 0;
    const days = {};
    let L = 0, A = 0, streakLen = 0, spent = 0, pending = 0, debt = 0, borrowed = 0, repaidAll = 0;
    for (let d = first, guard = 0; d <= today && guard < 4000; d = addDays(d, 1), guard++) {
      if (ptSkipDay(d)) continue;
      const isToday = d === today, finished = !isToday;
      ptvClock = isToday ? 0 : ptDayEnd(d); v = ptv(); // a finished day keeps the point values it had
      const goal = goalSecOn(d), boost = goalBoostOn(d);
      const list = by[d] || [];
      let study = list.filter((s) => skind(s) === 'study').reduce((n, s) => n + s.seconds, 0);
      if (isToday && tm && skind(tm) === 'study') study += tmElapsed;
      const studied = study > 0;
      const prevCum = cumStudy; cumStudy += study;
      streakLen = studied ? streakLen + 1 : (streakSafe(d) || isToday) ? streakLen : 0;
      (redBy[d] || []).forEach((r) => { spent += r.cost; });
      if (d < start) { continue; }
      (loanBy[d] || []).forEach((l) => { A += l.principal; debt += l.principal + l.fee; borrowed += l.principal + l.fee; }); // a loan adds spendable points only, never score
      const items = [];
      const add = (label, pts, kind) => { if (pts) items.push({ label, pts, kind }); };
      const studyPts = Math.round((cfg.hist || []).some((e) => e.k === 'study30')
        ? list.filter((s) => skind(s) === 'study').reduce((n, s) => n + s.seconds / 60 * ptvAt(s.start || ptvClock || now).study30 / 30, 0) + (isToday && tm && skind(tm) === 'study' ? tmElapsed / 60 * ptvAt(tm.startedAt || now).study30 / 30 : 0) // each minute is paid at the rate in force when it was studied
        : study / 60 * v.study30 / 30);
      add(`Study ${short(study)}`, studyPts, 'earn'); // every minute counts
      { // reading (a subject set as outside the syllabus): its own points at the subject's percentage
        let rsec = 0, rpts = 0;
        list.filter((s) => isReading(s)).forEach((s) => { const r = skRule(s); rsec += s.seconds; rpts += s.seconds / 60 * ptvAt(s.start || ptvClock || now).study30 / 30 * (r.pct == null ? 50 : r.pct) / 100; });
        if (isToday && tm && isReading(tm)) { const r = skRule(tm); rsec += tmElapsed; rpts += tmElapsed / 60 * v.study30 / 30 * (r.pct == null ? 50 : r.pct) / 100; }
        add(`Reading ${short(rsec)}`, Math.round(rpts), 'earn');
      }
      if (goal > 0 && study >= goal) add('Daily goal reached', v.goal, 'earn');
      if (boost > 0) add(`New-goal boost +${boost}%`, Math.round((studyPts + (goal > 0 && study >= goal ? v.goal : 0)) * boost / 100), 'earn');
      if (goal > 0 && v.stretchMin * 60 > goal && study >= v.stretchMin * 60) add('Stretch goal reached', v.stretch, 'earn');
      { // planning bonus: within the window after you wake (longest sleep of the day); falls back to the fixed time if no sleep is logged
        const sl = list.filter((s) => skind(s) === 'sleep').sort((x, y) => y.seconds - x.seconds)[0];
        const by = String(cfg.planBy || '08:00').split(':'), cut = parseYmd(d); cut.setHours(+by[0] || 8, +by[1] || 0, 0, 0);
        const limit = sl ? sl.start + sl.seconds * 1000 + v.planWindow * 60000 : cut.getTime();
        const own = data.plans[d];
        const planned = own && !own.deleted && own.createdAt && (own.blocks || []).length && own.createdAt <= limit;
        const session = list.some((s) => skind(s) !== 'sleep' && /plan/i.test(s.topic) && s.start <= limit) || (isToday && tm && /plan/i.test(tm.topic || '') && tm.startWall <= limit);
        if (planned || session) add('Planned the day early', v.plan, 'earn');
      }
      let wsec = list.filter((s) => skind(s) !== 'study' && skind(s) !== 'sleep' && isWorkout(s)).reduce((n, s) => n + s.seconds, 0);
      if (isToday && tm && skind(tm) !== 'study' && skind(tm) !== 'sleep' && isWorkout(tm)) wsec += tmElapsed;
      const wmin = Math.min(wsec / 60, v.workoutMax * 30), wpts = Math.round(wmin * v.workout30 / 30);
      if (wpts) add(`Workout ${short(wsec)}`, wpts, 'earn');
      // Move goal: a workout of moveMin minutes (active breaks count). Reaching it pays, adds a small bonus on the day's study minutes, and skipping it costs points from movePenFrom.
      const moveOn = v.moveMin > 0 && d >= (cfg.moveFrom || start), moved = moveOn && wsec >= v.moveMin * 60;
      if (moved && v.move > 0) add('Move goal reached', v.move, 'earn');
      if (moved && v.fuel > 0 && studyPts > 0) add(`Fuel bonus (${v.fuel}% on study)`, Math.round(studyPts * v.fuel / 100), 'earn');
      { const nab = Math.min(v.activeMax, list.filter((s) => s.active && s.seconds >= 480).length); if (nab && v.activeBrk > 0) add(`${nab} active ${nab === 1 ? 'break' : 'breaks'}`, nab * v.activeBrk, 'earn'); }
      { let msec = list.filter((s) => skind(s) !== 'study' && skind(s) !== 'sleep' && isMeditation(s)).reduce((n, s) => n + s.seconds, 0);
        if (isToday && tm && skind(tm) !== 'study' && skind(tm) !== 'sleep' && isMeditation(tm)) msec += tmElapsed;
        const mpts = Math.round(Math.min(msec / 60, v.meditateMax * 30) * v.meditate30 / 30);
        if (mpts) add(`Meditation ${short(msec)}`, mpts, 'earn'); }
      // Just 10 minutes: a small bonus each time a no-pressure start reaches 10 minutes (a few per day)
      if (v.tenMin > 0 && v.tenMax > 0) {
        let tn = list.filter((x) => x.justTen && x.seconds >= (x.tenSec || 600)).length;
        if (isToday && tm && tm.justTen && tm.tenDone) tn += 1;
        tn = Math.min(tn, v.tenMax);
        if (tn) add(`Just 5 minutes${tn > 1 ? ' x' + tn : ''}`, tn * v.tenMin, 'earn');
      }
      // timetable blocks
      const plan = resolvePlan(d);
      let doneH = 0, doneM = 0, doneL = 0, missed = 0, nb = 0, bpts = 0;
      plan.blocks.forEach((b) => {
        if (skind(b) !== 'study' || plan.skipped.includes(b.id)) return;
        nb++;
        const dur = blockDur(b) * 60;
        let act = actual[d + '|' + b.id] || 0;
        if (isToday && tm && tm.blockId === b.id && tm.planDate === d) act += tmElapsed;
        if (dur > 0 && (act >= dur * 0.9 || (act > 0 && (plan.completed || []).includes(b.id)))) { doneM++; bpts += blockPtsFor(d, b, v, cfg); }
        else if (act === 0 && blockTimes(d, b).endMs < now) missed++;
      });
      const nd = doneH + doneM + doneL;
      if (nd) add(`${nd} study ${nd === 1 ? 'block' : 'blocks'} done`, bpts, 'earn');
      if (nb >= 2 && nd === nb && v.noMiss > 0) add('No-miss day', v.noMiss, 'earn');
      const ci = data.checkins[d];
      if (ci && (ci.mood || ci.focus)) add('Evening check-in', v.checkin, 'earn');
      if (((data.journal[d] && data.journal[d].text) || '').trim()) add('Journal entry', v.journal, 'earn');
      if (list.some((s) => skind(s) === 'sleep')) add('Sleep logged', v.sleep, 'earn');
      if (v.heldBonus > 0 && heldOut(list, v)) add(`Held out till ${clock12(v.heldFrom)}`, v.heldBonus, 'earn');
      if (v.bedBonus > 0 && list.some((s) => bedEarly(s, v))) add(`Early bedtime (before ${clock12(v.bedBy)})`, v.bedBonus, 'earn');
      if (studied && (streakLen === 3 || streakLen === 7 || streakLen === 14 || streakLen === 30)) add(`${streakLen}-day streak`, v['streak' + streakLen], 'earn');
      { // ---- extra earners
        const sOf = (x) => (x === d ? study : (studyBy[x] || 0));
        const wake = wakeBy[d] ? wakeBy[d].ms : null, studySess = list.filter((s) => skind(s) === 'study');
        if (wake && v.earlyStart > 0) {
          const starts = studySess.map((s) => s.start); if (isToday && tm && skind(tm) === 'study') starts.push(tm.startWall);
          if (starts.some((x) => x >= wake && x <= wake + v.earlyWin * 60000)) add('Early start', v.earlyStart, 'earn');
        }
        if (wake && v.wakeSteady > 0) {
          const prior = []; for (let i = 1; i <= 7; i++) if (wakeBy[addDays(d, -i)]) prior.push(todMin(wakeBy[addDays(d, -i)].ms));
          if (prior.length >= 3) { prior.sort((x, y) => x - y); const med = prior[Math.floor(prior.length / 2)]; if (circ(todMin(wake), med) <= v.wakeWin) add('Steady wake time', v.wakeSteady, 'earn'); }
        }
        if (v.revise > 0 && studied) {
          const hit = studySess.filter((s) => s.seconds >= 600).map((s) => (s.topic || '').toLowerCase()).find((tp) => { const ds = topicDates.get(tp); if (!ds) return false; let prev = ''; ds.forEach((x) => { if (x < d && x > prev) prev = x; }); return prev && prev <= addDays(d, -3); });
          if (hit) add('Revision', v.revise, 'earn');
        }
        if (v.weak > 0 && studied && subs.length >= 2) {
          const tot = new Map(subs.map((s) => [s.id, 0])), today2 = new Map(subs.map((s) => [s.id, 0]));
          for (let i = 1; i <= 7; i++) (by[addDays(d, -i)] || []).forEach((s) => { if (skind(s) !== 'study') return; const t = tmap.get((s.topic || '').toLowerCase()); if (t && tot.has(t.subjectId)) tot.set(t.subjectId, tot.get(t.subjectId) + s.seconds); });
          studySess.forEach((s) => { const t = tmap.get((s.topic || '').toLowerCase()); if (t && today2.has(t.subjectId)) today2.set(t.subjectId, today2.get(t.subjectId) + s.seconds); });
          const vals = [...tot.values()], mn = Math.min(...vals), mx = Math.max(...vals);
          const wk2 = mn < mx ? [...tot.entries()].filter(([id, x]) => x === mn && today2.get(id) >= v.weakMin * 60).map(([id]) => (subs.find((q) => q.id === id) || {}).name).filter(Boolean) : [];
          if (mn < mx && [...tot.entries()].some(([id, x]) => x === mn && today2.get(id) >= v.weakMin * 60)) add(`Weak subject${wk2.length ? ` (${wk2.join(', ')})` : ''}`, v.weak, 'earn');
        }
        const ws = weekStart(d);
        if (v.boss > 0) { const bi = bossOn(bc, d); if (bi && bi.winDay === d) { add(bi.rematch ? 'Boss defeated (rematch x1.5)' : 'Boss defeated', bi.reward, 'earn'); if (bi.loot.kind === 'pts') add('Boss loot: bonus points', bi.loot.amount, 'earn'); } }
        if (v.mini > 0 && v.boss > 0) { const bi = bossInfo(bc, ws), mi = bi && bossMini(bc, bi); if (mi && mi.winDay === d) { add('Mini boss defeated', mi.reward, 'earn'); if (mi.loot.kind === 'pts') add('Mini boss loot: bonus points', mi.loot.amount, 'earn'); } }
        if (finished && parseYmd(d).getDay() === 0 && ws >= start) {
          if (v.perfectWeek > 0 && goal > 0) {
            let met = 0, ok = true; for (let x = ws; x <= d; x = addDays(x, 1)) { if (sOf(x) >= goalSecOn(x)) met++; else if (!isRest(x)) ok = false; }
            if (ok && met >= 4) add('Perfect week', v.perfectWeek, 'earn');
          }
          if (v.improve > 0) {
            let tw = 0, lw = 0; for (let i = 0; i < 7; i++) { tw += sOf(addDays(ws, i)); lw += sOf(addDays(ws, i - 7)); }
            if (lw > 0 && tw >= lw * 1.1) add('Better than last week', v.improve, 'earn');
          }
        }
        if (v.weekReview > 0 && parseYmd(d).getDay() === 0 && (((data.journal[d] && data.journal[d].text) || '').trim().length >= 100)) add('Weekly review', v.weekReview, 'earn');
        if (v.comeback > 0 && study >= v.comebackMin * 60 && prevCum > 0) { const pd = addDays(d, -1); if (!(studyBy[pd] > 0) && !isRest(pd)) add('Comeback', v.comeback, 'earn'); }
        [[50, 'mile50'], [100, 'mile100'], [250, 'mile250']].forEach(([h, k]) => { if (v[k] > 0 && prevCum < h * 3600 && cumStudy >= h * 3600) add(`${h} hours of study in total`, v[k], 'earn'); });
        const mt = studySess.filter((s) => isMock(s) && s.seconds >= 1800);
        if (mt.length && v.mock > 0) add('Mock test', v.mock, 'earn');
        if (mt.length && v.mockBeat > 0) {
          const sc = mt.map((s) => mockScore(s.topic)).filter((x) => x !== null), prev = mocks.filter((m) => m.date < d).pop();
          if (sc.length && prev && Math.max(...sc) > prev.sc) add('Mock score beat your last', v.mockBeat, 'earn');
        }
      }
      if (finished && parseYmd(d).getDay() === 0 && subs.length) {
        const covered = new Set();
        for (let i = 0; i < 7; i++) (by[addDays(d, -i)] || []).forEach((s) => {
          weeklySubjectIds(s, tmap).forEach((id) => covered.add(id));
        });
        if (subs.every((s) => covered.has(s.id))) add('Every subject studied this week', v.allSubjects, 'earn');
      }
      if (v.routineCap > 0) { let room = v.routineCap; routineInfo(list, isToday ? tm : null).forEach((r) => { const p = Math.min(room, r.n * r.c.earn.pts); if (p > 0) { add(`Routine: ${r.c.name}${r.n > 1 ? ' ×' + r.n : ''}`, p, 'earn'); room -= p; } }); }
      if (v.cleanBonus > 0) (roundsOfDay(d, list, isToday ? tm : null).cleans || []).forEach((c) => add(`Clean round ${c.k} (no pauses)`, v.cleanBonus, 'earn'));
      if (v.roundBase > 0) roundsOfDay(d, list, isToday ? tm : null).events.forEach((e) => {
        add(`Focus round ${e.k}${e.last ? ' (last round)' : ' done'}`, e.pts, 'earn');
        if (isMs(e.k) && !e.last && e.t >= (data.settings.chainPrizeSince || Infinity) && v['msR' + msKey(e.k)] > 0) add(`Chain loot: Round ${e.k}`, v['msR' + msKey(e.k)], 'earn');
      });
      (data.settings.chainRecs || []).filter((x) => x.d === d && v.recBonus > 0).forEach((x) => add(`New chain record: Round ${x.k}`, v.recBonus, 'earn'));
      (data.habits || []).forEach((hb) => (hb.prizes || []).filter((p) => p.d === d && p.pts > 0).forEach((p) => add(`Habit streak: ${hb.name} · ${hbMsName(p.m)}`, p.pts, 'earn')));
      let subMiss = [];
      if (subs.length >= 2 && d >= (cfg.subjFrom || start) && (v.subjDay > 0 || v.missSubject > 0)) {
        const ss = new Map(subs.map((x) => [x.id, 0]));
        list.forEach((x) => weeklySubjectIds(x, tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + x.seconds); }));
        if (isToday && tm) weeklySubjectIds(tm, tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + tmElapsed); });
        subMiss = subs.filter((x) => ss.get(x.id) < subjNeed(v));
        if (!subMiss.length && v.subjDay > 0) add('Every subject studied today', v.subjDay, 'earn');
      }
      if (v.pauseFee > 0 && !isRest(d)) { // pausing a study timer costs points per full minute, taken from what the day has earned (never below 0)
        const n = (pauseMin[d] || 0) + (isToday && tm && tm.pausedAt && !tm.startedAt && !tm.pauseFree && tm.pausedAt >= PAUSE_FEE_FROM ? Math.floor((now - tm.pausedAt) / 60000) : 0);
        if (n > 0) { const raw = n * v.pauseFee, fee = Math.min(raw, Math.max(0, items.reduce((a, i) => a + i.pts, 0))); add(`Paused ${n} min${fee < raw ? ' (capped at what you earned today)' : ''}`, -fee, 'pen'); }
      }
      const earned = items.reduce((n, i) => n + i.pts, 0);
      // penalties (only for finished days; rest days are protected). Today shows what would apply if it ended now.
      const pens = [];
      if (cfg.penalties && !isRest(d)) {
        if (goal > 0 && study < goal && !boughtPass(d)) { const p = Math.round(v.missGoal * (1 - study / goal)); if (p) pens.push({ label: 'Missed daily goal', pts: -p }); }
        if (subMiss.length && v.missSubject > 0 && !boughtPass(d)) pens.push({ label: `${subMiss.length} ${subMiss.length === 1 ? 'subject' : 'subjects'} skipped`, pts: -subMiss.length * v.missSubject });
        if (missed) pens.push({ label: `${missed} missed ${missed === 1 ? 'block' : 'blocks'}`, pts: -missed * v.missBlock });
        if (moveOn && !moved && v.missMove > 0 && d >= (cfg.movePenFrom || '9999-12-31') && !boughtPass(d)) pens.push({ label: 'No workout today', pts: -v.missMove });
      }
      const rawPen = pens.reduce((n, p) => n + p.pts, 0), pen = Math.max(rawPen, -v.cap);
      let penItems = pens.map((p) => ({ ...p, kind: 'pen' }));
      if (pen !== rawPen) penItems.push({ label: 'Daily penalty cap applied', pts: pen - rawPen, kind: 'cap' });
      if (finished) {
        const total = earned + pen;
        days[d] = { items: [...items, ...penItems], earned, pen, total, finished: true };
        L = Math.max(0, L + total); A = Math.max(0, A + total);
      } else {
        days[d] = { items, earned, pen: 0, total: earned, finished: false, pendingItems: penItems, pendingPen: pen };
        L = Math.max(0, L + earned); A = Math.max(0, A + earned);
        pending = pen;
      }
      if (debt > 0 && autoOn(d)) {
        const base = Math.max(0, finished ? days[d].total : days[d].earned), pay = Math.min(debt, A, Math.round(base * share));
        if (pay > 0) { A -= pay; debt -= pay; repaidAll += pay; days[d].repaid = pay; }
      }
      (redBy[d] || []).forEach((r) => { A = Math.max(0, A - r.cost); });
      (repBy[d] || []).forEach((r) => { const pay = Math.min(r.amount, A, debt); if (pay > 0) { A -= pay; debt -= pay; repaidAll += pay; } });
      days[d].avail = A;
    }
    ptvClock = 0; v = ptv();
    // redemptions made before the start date still count as spent (rare)
    return { days, L, A, debt, borrowed, repaidAll, spent, pending, start, today, studyToday: (() => { let s = (by[today] || []).filter((x) => skind(x) === 'study').reduce((n, x) => n + x.seconds, 0); if (tm && skind(tm) === 'study') s += tmElapsed; return s; })() };
  }
  function levelOf(L) {
    let i = 0;
    LEVELS.forEach(([, min], k) => { if (L >= min) i = k; });
    const cur = LEVELS[i], next = LEVELS[i + 1] || null;
    return { name: cur[0], idx: i, from: cur[1], next, pct: next ? Math.min(100, (L - cur[1]) / (next[1] - cur[1]) * 100) : 100 };
  }

  // ---- rewards
  const LIMITS = { none: 'No limit', twice: 'Twice a day', day: 'Once a day', week: 'Once a week', month: 'Once a month' };
  const redsOf = (r) => live(data.redemptions).filter((x) => x.rewardId === r.id && !x.free);
  const restBought = (d) => redLive().find((x) => x.special === 'rest' && ptRecKey(x) === d);
  // a rest day won from boss loot cost nothing, so its "free under" limit is the shop price of the Rest day reward
  const restLimit = (rd) => rd && rd.cost > 0 ? rd.cost : ((live(data.rewards).find((r) => r.special === 'rest') || {}).cost || 1000);
  // v132: YouTube unlock rewards. Their price IS the Points setting, so editing either one changes the other.
  const YT_KINDS = { yt5: [5, 'ytPrice5', 'yt'], yt15: [15, 'ytPrice15', 'yt'], yt30: [30, 'ytPrice', 'yt'], cl15: [15, 'clPrice', 'cl'], mu15: [15, 'muPrice', 'mu'] };
  function ytSyncRewardCosts() { live(data.rewards).forEach((x) => { const k = YT_KINDS[x.special]; if (k && x.cost !== ptv()[k[1]]) { x.cost = ptv()[k[1]]; touch(x); } }); }
  function ytAddRewards() {
    const have = live(data.rewards); if (!have.length) return;
    let ch = false;
    [['ytRewards', 'yt'], ['clRewards', 'cl'], ['muRewards', 'mu']].forEach(([flag, tg]) => {
      if (data.settings[flag]) return; data.settings[flag] = true; touch(data.settings); ch = true;
      if (!have.some((x) => YT_KINDS[x.special] && YT_KINDS[x.special][2] === tg)) Object.keys(YT_KINDS).filter((sp) => YT_KINDS[sp][2] === tg).forEach((sp) => data.rewards.push(touch({ id: uid(), name: `${BLK[tg].name} unlock · ${YT_KINDS[sp][0]} min`, cost: ptv()[YT_KINDS[sp][1]], limit: 'none', needsGoal: false, rise: 0, special: sp })));
    });
    if (ch) persist(true);
  }
  function rewardPrice(r) {
    if (YT_KINDS[r.special]) return Math.max(1, Math.round(ptv()[YT_KINDS[r.special][1]]));
    const today = todayStr(), recent = redsOf(r).filter((x) => x.date >= addDays(today, -6)).length;
    let p = r.cost * Math.pow(1 + (r.rise || 0) / 100, recent);
    if (r.needsGoal && !r.special && discToken(today)) p *= 1 - Math.min(100, ptv().discPct) / 100;
    return Math.max(1, Math.round(p));
  }
  // yesterday can be shielded when it had no study and nothing already protects it, and a streak existed before it
  function yesterdayShieldable(y) {
    if (streakSafe(y)) return false;
    if (live(data.sessions).some((s) => sdate(s) === y && skind(s) === 'study')) return false;
    return live(data.sessions).some((s) => sdate(s) < y && skind(s) === 'study');
  }
  function rewardState(r, pts) {
    const price = rewardPrice(r), today = todayStr(), mine = redsOf(r), goal = data.settings.dailyGoalMin * 60;
    const lim = r.limit || 'none';
    if (r.special === 'rest' && isRest(ptTodayKey())) return { price, ok: false, why: 'Today is already a rest day' };
    { // a bought rest day makes every normal reward cheaper than it free (once each per day)
      const rd = restBought(today);
      if (rd && !r.special && price < restLimit(rd)) {
        if (redLive().some((x) => x.rewardId === r.id && x.free && x.date === today)) return { price: 0, base: price, free: true, ok: false, why: 'Already enjoyed free today' };
        return { price: 0, base: price, free: true, ok: true, why: '' };
      }
    }
    const inDay = mine.filter((x) => x.date === today).length;
    const inWeek = mine.filter((x) => weekStart(x.date) === weekStart(today)).length;
    const inMonth = mine.filter((x) => x.date.slice(0, 7) === today.slice(0, 7)).length;
    if (lim === 'twice' && inDay >= 2) return { price, ok: false, why: 'Limit reached today (twice a day)' };
    if (lim === 'day' && inDay >= 1) return { price, ok: false, why: 'Limit reached today (once a day)' };
    if (lim === 'week' && inWeek >= 1) return { price, ok: false, why: 'Limit reached this week (once a week)' };
    if (lim === 'month' && inMonth >= 1) return { price, ok: false, why: 'Limit reached this month (once a month)' };
    if (YT_KINDS[r.special] && !blkRaw(YT_KINDS[r.special][2]).on) return { price, ok: false, why: `Turn the ${BLK[YT_KINDS[r.special][2]].name} blocker on first (the switch on the start card)` };
    if (r.special === 'shield') {
      const pk = ptTodayKey(), y = addDays(pk, -1), yMiss = yesterdayShieldable(y);
      if (shielded(pk) && !yMiss) return { price, ok: false, why: 'Today is already protected by a shield' };
      if (isRest(pk) && !yMiss) return { price, ok: false, why: 'Today is a rest day, so your streak is safe' };
      if (pts.studyToday > 0 && !yMiss) return { price, ok: false, why: 'You already studied today, so your streak is safe' };
    }
    if (r.special === 'disc' && discToken(today)) return { price, ok: false, why: 'A goal discount is already ready for today' };
    if (r.special === 'waiver' && waiverToken()) return { price, ok: false, why: 'You already have a loan fee waiver ready' };
    if (r.special === 'pass' && boughtPass(ptTodayKey())) return { price, ok: false, why: 'Goal pass already used today' };
    if (r.special === 'pass' && isRest(ptTodayKey())) return { price, ok: false, why: 'Today is already a rest day' };
    if (r.needsGoal && goal > 0 && pts.studyToday < goal && !goalWaived(today)) return { price, ok: false, why: `Reach today's goal first (${short(Math.max(0, goal - pts.studyToday))} to go)` };
    if (pts.debt > 0 && !r.allowDebt && (!r.special || YT_KINDS[r.special])) return { price, ok: false, why: `Repay your loan first (you owe ${pts.debt}). Only small rewards are open while in debt` };
    if (pts.A < price) return { price, ok: false, why: `${price - pts.A} more points needed` };
    return { price, ok: true, why: '' };
  }
  const SUGGESTED_REWARDS = [
    ['Rest day (streak safe, no penalties)', 1200, 'week', false, 'rest'],
    ['Goal pass (skip today’s goal)', 300, 'week', false, 'pass'],
    ['Chai or snack', 60, 'twice', false, '', true], ['Favourite song break', 60, 'twice', false, '', true], ['20 minutes of social media', 80, 'twice', true, '', true],
    ['30-minute sleep-in', 150, 'week', true], ['1 hour of gaming or a show', 200, 'day', true], ['Order a favourite meal', 250, 'week', true],
    ['New book or stationery', 600, 'month', false], ['Movie', 700, 'week', true], ['Dinner out', 900, 'week', true],
    ['Half-day off', 3000, 'month', false], ['Day trip (big goal)', 4000, 'month', false],
    ['Streak shield (saves a missed day)', 400, 'week', false, 'shield'],
    ['Goal discount (30% off your next goal reward today)', 120, 'week', false, 'disc'],
    ['Loan fee waiver (no fee on your next loan)', 150, 'month', false, 'waiver'],
    ['YouTube unlock · 5 min', 15, 'none', false, 'yt5'], ['YouTube unlock · 15 min', 30, 'none', false, 'yt15'], ['YouTube unlock · 30 min', 50, 'none', false, 'yt30'], ['Claude unlock · 15 min', 40, 'none', false, 'cl15'], ['Music unlock · 15 min', 60, 'none', false, 'mu15']
  ];
  const NEW_SPECIALS = ['shield', 'disc', 'waiver'];
  function rwIconPrev() {
    const n = $('#rw-name'), i = $('#rw-icon'), pv = $('#rw-icon-prev'); if (!n || !i || !pv) return;
    const sp = $('#rw-special'), ic = rwIcon({ name: n.value, icon: (i.value || '').trim(), special: sp ? sp.value : '' });
    pv.textContent = ic; pv.style.background = rwTint(ic);
  }
  function rewardModal(existing) {
    ytSyncRewardCosts();
    const r = existing || { name: '', cost: 100, limit: 'none', needsGoal: false, rise: 0 };
    openModal(existing ? 'Edit reward' : 'New reward', `
      <div class="field"><label>Reward</label><input type="text" id="rw-name" data-bind="rw-icon-prev" value="${esc(r.name)}" placeholder="e.g. Movie night"></div>
      <div class="field"><label>Icon <span class="note">(leave empty to pick one from the name)</span></label>
        <div class="rw-icon-row"><span class="shop-ic sm" id="rw-icon-prev" style="background:${rwTint(rwIcon(r))}">${esc(rwIcon(r))}</span><input type="text" id="rw-icon" data-bind="rw-icon-prev" maxlength="8" value="${esc(r.icon || '')}" placeholder="auto" style="width:90px;text-align:center"></div>
        <div class="rw-emojis">${RW_EMOJIS.map((e) => `<button type="button" data-action="rw-pick" data-e="${e}">${e}</button>`).join('')}</div></div>
      <div class="row">
        <div class="field grow"><label>Cost (points)</label><input type="number" id="rw-cost" min="1" step="10" value="${r.cost}"></div>
        <div class="field grow"><label>Limit</label><select id="rw-limit">${Object.entries(LIMITS).map(([k, l]) => `<option value="${k}" ${(r.limit || 'none') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="row">
        <div class="field grow"><label>Type</label><select id="rw-special"><option value="" ${!r.special ? 'selected' : ''}>Normal reward</option><option value="rest" ${r.special === 'rest' ? 'selected' : ''}>Rest day (protects today)</option><option value="pass" ${r.special === 'pass' ? 'selected' : ''}>Goal pass (skips today’s goal)</option><option value="shield" ${r.special === 'shield' ? 'selected' : ''}>Streak shield (saves a missed day)</option><option value="disc" ${r.special === 'disc' ? 'selected' : ''}>Goal discount (cheaper next goal reward today)</option><option value="waiver" ${r.special === 'waiver' ? 'selected' : ''}>Loan fee waiver (next loan has no fee)</option><option value="yt5" ${r.special === 'yt5' ? 'selected' : ''}>YouTube unlock, 5 min</option><option value="yt15" ${r.special === 'yt15' ? 'selected' : ''}>YouTube unlock, 15 min</option><option value="yt30" ${r.special === 'yt30' ? 'selected' : ''}>YouTube unlock, 30 min</option><option value="cl15" ${r.special === 'cl15' ? 'selected' : ''}>Claude unlock, 15 min</option><option value="mu15" ${r.special === 'mu15' ? 'selected' : ''}>Music unlock, 15 min</option></select></div>
        <div class="field grow"><label>Unlock</label><select id="rw-goal"><option value="0" ${!r.needsGoal ? 'selected' : ''}>Any time</option><option value="1" ${r.needsGoal ? 'selected' : ''}>Only after today's goal</option></select></div>
        <div class="field grow"><label>Price rise per use (%)</label><input type="number" id="rw-rise" min="0" max="200" step="5" value="${r.rise || 0}"></div>
      </div>
      <div class="field"><label>Unlocks the OTT sites for (hours, 0 = no)</label><input type="number" id="rw-ott" min="0" max="24" step="0.5" value="${r.ottH || 0}"></div>
      <div class="field"><label>While you owe a loan</label><select id="rw-debt"><option value="0" ${!r.allowDebt ? 'selected' : ''}>Blocked until the loan is repaid</option><option value="1" ${r.allowDebt ? 'selected' : ''}>Still allowed (small rewards)</option></select></div>
      <label class="chk"><input type="checkbox" id="rw-bad" ${r.bad ? 'checked' : ''}> 🚫 Bad habit <span class="note">(less likely to drop from chain loot${ptv().badMult < 1 ? `, ×${ptv().badMult}` : ''})</span></label>
      <div class="field"><label>Why this price? <span class="note">(optional, only you see it)</span></label><textarea id="rw-note" rows="2" maxlength="400" placeholder="e.g. Costs a lot because it ate my evenings last month">${esc(r.note || '')}</textarea></div>
      <p class="note">The price rise applies for each time you redeemed it in the last 7 days, so a snack cannot become an everyday habit.</p>`, () => {
      const name = $('#rw-name').value.trim(), cost = parseInt($('#rw-cost').value, 10);
      if (!name) { toast('Give the reward a name'); return false; }
      if (!(cost >= 1)) { toast('Enter a cost of at least 1 point'); return false; }
      const rec = existing || { id: uid() };
      const nv = { name, cost, limit: $('#rw-limit').value, needsGoal: $('#rw-goal').value === '1', rise: Math.max(0, parseFloat($('#rw-rise').value) || 0), special: $('#rw-special').value, allowDebt: $('#rw-debt').value === '1', bad: $('#rw-bad').checked };
      const old = existing ? { cost: rec.cost, limit: rec.limit || 'none', needsGoal: !!rec.needsGoal, rise: rec.rise || 0, special: rec.special || '', allowDebt: !!rec.allowDebt, bad: !!rec.bad } : null;
      if (existing && ptLocked()) Object.assign(nv, old); // cost and rules stay as they were while locked
      Object.assign(rec, { name: nv.name, cost: nv.cost, limit: nv.limit, needsGoal: nv.needsGoal, rise: nv.rise, allowDebt: nv.allowDebt });
      if (nv.bad) rec.bad = true; else delete rec.bad; delete rec.good;
      if (nv.special) rec.special = nv.special; else delete rec.special;
      { const oh = Math.max(0, Math.min(24, parseFloat(($('#rw-ott') || {}).value) || 0)); if (oh > 0 && !nv.special) rec.ottH = oh; else delete rec.ottH; }
      { const ic = ($('#rw-icon').value || '').trim(); if (ic) rec.icon = ic; else delete rec.icon; }
      { const nt = ($('#rw-note').value || '').trim(); if (nt) rec.note = nt; else delete rec.note; }
      if (YT_KINDS[nv.special] && !ptLocked()) { const k = YT_KINDS[nv.special][1], o = ptv()[k]; if (o !== nv.cost) { data.pointsCfg.v[k] = nv.cost; ptChange(k, o, nv.cost); touch(data.pointsCfg); ptLog(`${BLK[YT_KINDS[nv.special][2]].name} unlock price (${YT_KINDS[nv.special][0]} min): ${o} → ${nv.cost}`); } }
      if (!existing) ptLog(`Added reward "${nv.name}" (${nv.cost} points)`);
      else {
        const ch = [];
        if (old.cost !== nv.cost) ch.push(`cost ${old.cost} → ${nv.cost}`);
        if (old.limit !== nv.limit) ch.push(`limit ${LIMITS[old.limit]} → ${LIMITS[nv.limit]}`);
        if (old.needsGoal !== nv.needsGoal) ch.push(nv.needsGoal ? 'now needs the daily goal' : 'no longer needs the daily goal');
        if (old.allowDebt !== nv.allowDebt) ch.push(nv.allowDebt ? 'now allowed while in debt' : 'now blocked while in debt');
        if (old.bad !== nv.bad) ch.push(nv.bad ? 'marked as a bad habit' : 'no longer a bad habit');
        if (old.rise !== nv.rise) ch.push(`price rise ${old.rise}% → ${nv.rise}%`);
        if (old.special !== nv.special) ch.push(nv.special ? `type set to ${SPECIAL_NAMES[nv.special] || nv.special}` : 'now a normal reward');
        if (ch.length) ptLog(`Reward "${nv.name}": ${ch.join(', ')}`);
      }
      touch(rec);
      if (!existing) data.rewards.push(rec);
      persist(true); render();
    });
    if (existing && ptLocked()) {
      ['#rw-cost', '#rw-limit', '#rw-goal', '#rw-rise', '#rw-special', '#rw-debt'].forEach((s) => { const e = $(s); if (e) e.disabled = true; });
      $('#modal-body').insertAdjacentHTML('beforeend', `<p class="note">Cost and rules are locked until ${esc(lockWhen())}. You can still rename it.</p>`);
    }
  }

  function ptChart(pts) {
    const today = todayStr(), n = 14, vals = [];
    for (let i = n - 1; i >= 0; i--) { const d = addDays(today, -i), x = pts.days[d]; vals.push({ d, total: x ? x.total : 0, has: !!x }); }
    const narrow = window.innerWidth <= 760, W = chartW(), H = 200, L = 44, R = 6, T = 14, B = 26;
    const mx = Math.max(10, ...vals.map((x) => x.total)), mn = Math.min(0, ...vals.map((x) => x.total));
    const span = mx - mn, ih = H - T - B, y = (v) => T + (mx - v) / span * ih, slot = (W - L - R) / n, bw = Math.min(30, slot * 0.62);
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = mn + span * i / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#94a3b8">${Math.round(v)}</text>`; }
    g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#94a3b8"/>`;
    vals.forEach((x, i) => {
      const cx = L + slot * i + (slot - bw) / 2, y0 = y(0), y1 = y(x.total);
      if (x.has && x.total !== 0) g += `<rect x="${cx}" y="${Math.min(y0, y1)}" width="${bw}" height="${Math.max(1.5, Math.abs(y1 - y0))}" rx="3" fill="${x.total >= 0 ? '#2563eb' : '#e11d48'}"><title>${fmtShort(x.d)}: ${sgn(x.total)} points</title></rect>`;
      if (i % (narrow ? 2 : 1) === 0) g += `<text x="${cx + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#64748b">${parseYmd(x.d).getDate()}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Points per day">${g}</svg>`;
  }
  const itemRows = (items) => items.map((i) => `<div class="pt-row ${i.kind}"><span>${esc(i.label)}</span><b>${sgn(i.pts)}</b></div>`).join('');

  // ---- earnings & spending for a chosen period (Day / Week / Month / Custom)
  const itemKey = (l) => /^Study \d|^Study$/.test(l) ? 'Study time' : /^Workout/.test(l) ? 'Workout' : /^Meditation/.test(l) ? 'Meditation' : /^Daily goal/.test(l) ? 'Daily goal' : /^Stretch/.test(l) ? 'Stretch goal'
    : /study blocks? done/.test(l) ? 'Study blocks done' : /focused/.test(l) ? 'Focused sessions' : /^Evening check-in/.test(l) ? 'Evening check-in' : /^Journal/.test(l) ? 'Journal' : /^Sleep/.test(l) ? 'Sleep logged'
    : /-day streak/.test(l) ? 'Streak bonuses' : /^Every subject/.test(l) ? 'All subjects studied' : /^Planned the day/.test(l) ? 'Planned early' : /^Missed daily goal/.test(l) ? 'Missed daily goal'
    : /^Routine:/.test(l) ? 'Routine logging' : /^Focus round/.test(l) ? 'Focus rounds' : /missed blocks?/.test(l) ? 'Missed study blocks' : /penalty cap/.test(l) ? 'Daily penalty cap' : /^Paused \d/.test(l) ? 'Pausing' : l;
  function rwRange(today) {
    const r = ui.rw, m = r.mode, anchor = r.date && r.date <= today ? r.date : today;
    if (m === 'week') { const s = weekStart(anchor); return { from: s, to: addDays(s, 6) < today ? addDays(s, 6) : today }; }
    if (m === 'month') {
      const ym = r.month || today.slice(0, 7), first = ym + '-01', nxt = parseYmd(first); nxt.setMonth(nxt.getMonth() + 1);
      const last = addDays(ymd(nxt), -1); return { from: first, to: last < today ? last : today };
    }
    if (m === 'custom') {
      let f = r.from || addDays(today, -29), t = r.to || today; if (f > t) [f, t] = [t, f];
      return { from: f, to: t > today ? today : t };
    }
    return { from: anchor, to: anchor };
  }
  function rangeCard(pts) {
    const today = pts.today, r = ui.rw, rg = rwRange(today), m = r.mode;
    const earn = {}, lose = {}; let earned = 0, lost = 0, auto = 0, pendingItems = [];
    const dayList = [];
    for (let d = rg.from; d <= rg.to; d = addDays(d, 1)) {
      const x = pts.days[d]; if (!x) continue;
      dayList.push(d);
      x.items.forEach((i) => { const k = itemKey(i.label); if (i.pts > 0) { earn[k] = (earn[k] || 0) + i.pts; earned += i.pts; } else { lose[k] = (lose[k] || 0) + i.pts; lost += i.pts; } });
      if (x.repaid) auto += x.repaid;
      if (!x.finished && x.pendingItems) pendingItems = x.pendingItems;
    }
    const reds = live(data.redemptions).filter((x) => !x.pending && !x.noPrize && x.date >= rg.from && x.date <= rg.to).sort((x, y) => (y.date > x.date ? 1 : y.date < x.date ? -1 : 0));
    const spent = reds.reduce((n, x) => n + x.cost, 0);
    const loans = live(data.loans).filter((x) => x.date >= rg.from && x.date <= rg.to);
    const borrowed = loans.reduce((n, x) => n + x.principal, 0), fees = loans.reduce((n, x) => n + x.fee, 0);
    const manual = live(data.repayments).filter((x) => x.date >= rg.from && x.date <= rg.to).reduce((n, x) => n + x.amount, 0);
    const net = earned + lost - spent;
    let endAvail = null; for (let d = rg.to; d >= rg.from && endAvail === null; d = addDays(d, -1)) if (pts.days[d] && pts.days[d].avail !== undefined) endAvail = pts.days[d].avail;
    const label = m === 'day' ? `${fmtDow(rg.from)}, ${fmtLong(rg.from)}` : m === 'week' ? `Week of ${fmtShort(rg.from)}` : m === 'month' ? parseYmd(rg.from).toLocaleDateString([], { month: 'long', year: 'numeric' }) : `${fmtShort(rg.from)} to ${fmtShort(rg.to)}`;
    const seg = (k, l) => `<button class="${m === k ? 'on' : ''}" data-action="rw-mode" data-v="${k}">${l}</button>`;
    const anchor = r.date && r.date <= today ? r.date : today;
    const ctl = m === 'custom'
      ? `<input type="date" data-change="rw-from" value="${rg.from}" max="${today}"><span class="note">to</span><input type="date" data-change="rw-to" value="${rg.to}" max="${today}">`
      : `<button class="btn sm" data-action="rw-step" data-dir="-1" aria-label="Previous">‹</button>${m === 'month'
          ? `<input type="month" data-change="rw-month" value="${(r.month || today.slice(0, 7))}" max="${today.slice(0, 7)}">`
          : `<input type="date" data-change="rw-date" value="${anchor}" max="${today}">`}<button class="btn sm" data-action="rw-step" data-dir="1" aria-label="Next">›</button>`;
    const rows = (obj, pos) => Object.entries(obj).sort((x, y) => (pos ? y[1] - x[1] : x[1] - y[1])).map(([k, v]) => `<div class="pt-row ${pos ? 'earn' : 'pen'}"><span>${esc(k)}</span><b>${sgn(v)}</b></div>`).join('');
    const dayRows = m === 'day' ? '' : (dayList.length ? [...dayList].reverse().map((d) => { const x = pts.days[d], open = !!ui.rw.open[d]; return `
          <div class="pd ${open ? 'open' : ''}"><div class="pd-head" data-action="pt-open" data-date="${d}"><span class="caret">›</span><span class="grow">${fmtDow(d)}, ${fmtShort(d)}${isRest(d) ? ' <span class="pill rest">Rest</span>' : ''}${x.finished ? '' : ' <span class="note">so far</span>'}</span><b class="${x.total < 0 ? 'neg' : 'pos'}">${sgn(x.total)}</b></div>
          ${open ? `<div class="pd-body">${x.items.length ? itemRows(x.items) : '<div class="note">Nothing earned or lost.</div>'}${x.repaid ? `<div class="pt-row loan"><span>Auto-repaid to your loan</span><b>−${x.repaid}</b></div>` : ''}</div>` : ''}</div>`; }).join('') : '');
    return `
      <div class="card"><h2>Earnings and spending <small>${esc(label)}</small></h2>
        <div class="rg-ctl"><div class="seg">${seg('day', 'Day')}${seg('week', 'Week')}${seg('month', 'Month')}${seg('custom', 'Custom')}</div><div class="rg-nav">${ctl}</div></div>
        ${dayList.length || reds.length ? `
        <div class="rg-stats">
          <div><span class="lbl">Earned</span><b class="pos">${sgn(earned)}</b></div>
          <div><span class="lbl">Lost</span><b class="${lost < 0 ? 'neg' : ''}">${sgn(lost)}</b></div>
          <div><span class="lbl">Spent</span><b class="${spent ? 'neg' : ''}">${spent ? '−' + spent : '0'}</b></div>
          <div><span class="lbl">Net</span><b class="${net < 0 ? 'neg' : 'pos'}">${sgn(net)}</b></div>
        </div>
        ${endAvail !== null ? `<div class="note" style="margin:-4px 0 10px">Available points at the end of ${m === 'day' ? 'the day' : 'the period'}: <b>${endAvail.toLocaleString('en-IN')}</b></div>` : ''}
        ${Object.keys(earn).length ? `<div class="rg-sec"><div class="lbl">Earned</div>${rows(earn, true)}</div>` : ''}
        ${Object.keys(lose).length ? `<div class="rg-sec"><div class="lbl">Lost</div>${rows(lose, false)}</div>` : ''}
        ${pendingItems.length ? `<div class="pt-pending"><div class="lbl">If ${nightOn() ? 'tonight' : 'today'} ended now</div>${itemRows(pendingItems)}<div class="note">Penalties are only applied when the ${nightOn() ? 'night ends (8 am)' : 'day ends'}.</div></div>` : ''}
        ${reds.length ? `<div class="rg-sec"><div class="lbl">Spent on rewards</div>${reds.map((x) => `<div class="pt-row pen"><span>${esc(x.name)} <span class="note">${fmtShort(x.date)}</span></span><b>−${x.cost}</b></div>`).join('')}</div>` : ''}
        ${borrowed || manual || auto ? `<div class="rg-sec"><div class="lbl">Loan</div>
          ${borrowed ? `<div class="pt-row loan"><span>Borrowed (fee ${fees} added to the debt)</span><b>+${borrowed}</b></div>` : ''}
          ${manual ? `<div class="pt-row loan"><span>Repaid by you</span><b>−${manual}</b></div>` : ''}
          ${auto ? `<div class="pt-row loan"><span>Auto-repaid</span><b>−${auto}</b></div>` : ''}</div>` : ''}
        ${dayRows ? `<div class="rg-sec"><div class="lbl">Days <span class="note">(tap a day for the breakdown)</span></div>${dayRows}</div>` : ''}`
        : '<div class="note">No points data for this period yet.</div>'}
      </div>`;
  }

  // ---- Today's goals: what is left to earn today, with progress
  function planDeadline(d) {
    const v = ptv(), cfg = data.pointsCfg;
    const sl = live(data.sessions).filter((s) => s.date === d && skind(s) === 'sleep').sort((x, y) => y.seconds - x.seconds)[0];
    const by = String(cfg.planBy || '08:00').split(':'), cut = parseYmd(d); cut.setHours(+by[0] || 8, +by[1] || 0, 0, 0);
    return sl ? { limit: sl.start + sl.seconds * 1000 + v.planWindow * 60000, text: `within ${v.planWindow} min of waking` } : { limit: cut.getTime(), text: `by ${cfg.planBy || '08:00'}` };
  }
  function goalsCardHtml(pts) {
    const v = ptv(), today = pts.today, now = Date.now(), td = pts.days[today];
    const goalSec = data.settings.dailyGoalMin * 60, st = nightOn() ? studyInWin(today) : pts.studyToday;
    const sess = live(data.sessions).filter((s) => s.date === today), tm = data.timer;
    const wsess = nightOn() ? (() => { const [w0, w1] = ptWin(today); return live(data.sessions).filter((s) => s.start >= w0 && s.start < w1); })() : sess;
    const tmEl = tm ? Math.round(elapsedMs(tm) / 1000) : 0;
    const earnedLabels = new Set(((td && td.items) || []).map((i) => itemKey(i.label)));
    const goals = [];
    const push = (g) => goals.push(g);
    const eod = new Date(); if (nightOn()) eod.setTime(ptWin(today)[1]); else eod.setHours(24, 0, 0, 0);
    const dayLeft = Math.max(0, Math.round((eod.getTime() - now) / 1000));
    const more = (need, have) => { const l = Math.max(0, need - have); return l ? `${short(l)} more to go${l > dayLeft ? ` · not reachable before ${nightOn() ? '8 am' : 'midnight'}` : ''}` : ''; };
    const earnedFor = (re) => ((td && td.items) || []).filter((i) => re.test(i.label)).reduce((n, i) => n + i.pts, 0);
    // 1. plan the day
    if (v.plan > 0) {
      if (earnedLabels.has('Planned early')) push({ id: 'plan', name: 'Plan your day', pts: v.plan, state: 'done', dn: 'Planned in time' });
      else { const dl = planDeadline(today), left = Math.ceil((dl.limit - now) / 60000);
        if (left > 0) push({ id: 'plan', name: 'Plan your day', pts: v.plan, state: 'open', note: `Make a plan in the Timetable ${dl.text}${left < 180 ? ` · ${left} min left` : ''}`, urgent: true });
        else push({ id: 'plan', name: 'Plan your day', pts: v.plan, state: 'missed', note: `The window (${dl.text}) has passed` }); }
    }
    // 2. daily goal
    if (v.goal > 0 && goalSec > 0) push({ id: 'goal', name: 'Daily study goal', pts: v.goal, state: st >= goalSec ? 'done' : 'open', pct: st / goalSec * 100, note: `${short(st)} of ${short(goalSec)} · ${more(goalSec, st)}`, dn: `${short(st)} studied` });
    // 3. study blocks
    { const plan = resolvePlan(today), blocks = plan.blocks.filter((b) => skind(b) === 'study' && !plan.skipped.includes(b.id));
      if (blocks.length && v.blockM) {
        let done = 0, left = 0;
        blocks.forEach((b) => {
          const dur = blockDur(b) * 60; let act = sess.filter((s) => s.planDate === today && s.blockId === b.id).reduce((n, s) => n + s.seconds, 0);
          if (tm && tm.blockId === b.id && tm.planDate === today) act += tmEl;
          const ok = dur > 0 && (act >= dur * 0.9 || (act > 0 && (plan.completed || []).includes(b.id)));
          if (ok) done++; else left += blockPtsFor(today, b, v, data.pointsCfg);
        });
        push({ id: 'blocks', name: 'Study blocks', pts: done === blocks.length ? earnedFor(/study block/) : left, state: done === blocks.length ? 'done' : 'open', pct: done / blocks.length * 100, note: `${done} of ${blocks.length} study blocks done${left ? ` · +${left} still to earn` : ''}`, dn: `All ${blocks.length} blocks done${earnedFor(/study block/) ? ` · earned +${earnedFor(/study block/)}` : ''}` });
      } }
    // 4. stretch goal
    if (v.stretch > 0 && goalSec > 0 && v.stretchMin * 60 > goalSec) push({ id: 'stretch', name: 'Stretch goal', pts: v.stretch, state: st >= v.stretchMin * 60 ? 'done' : 'open', pct: st / (v.stretchMin * 60) * 100, note: `${short(st)} of ${short(v.stretchMin * 60)} · ${more(v.stretchMin * 60, st)}`, dn: `${short(st)} studied` });
    // 5. workout
    if (v.workout30 > 0 && v.workoutMax > 0) {
      let w = sess.filter((s) => skind(s) !== 'study' && skind(s) !== 'sleep' && isWorkout(s)).reduce((n, s) => n + s.seconds, 0);
      if (tm && skind(tm) !== 'study' && skind(tm) !== 'sleep' && isWorkout(tm)) w += tmEl;
      const cap = v.workoutMax * 1800;
      push({ id: 'workout', name: 'Workout', pts: Math.round(cap / 60 * v.workout30 / 30), state: w >= cap ? 'done' : 'open', pct: w / cap * 100, note: `${short(w)} of ${short(cap)} counted · ${more(cap, w)} · counts: workout, exercise, gym, yoga, fitness`, dn: `${short(w)} counted` });
    }
    // 5a. meditation
    if (v.meditate30 > 0 && v.meditateMax > 0) {
      let m = sess.filter((s) => skind(s) !== 'study' && skind(s) !== 'sleep' && isMeditation(s)).reduce((n, s) => n + s.seconds, 0);
      if (tm && skind(tm) !== 'study' && skind(tm) !== 'sleep' && isMeditation(tm)) m += tmEl;
      const cap = v.meditateMax * 1800;
      push({ id: 'meditate', name: 'Meditation', pts: Math.round(cap / 60 * v.meditate30 / 30), state: m >= cap ? 'done' : 'open', pct: m / cap * 100, note: `${short(m)} of ${short(cap)} counted · ${more(cap, m)} · counts: meditation, mindfulness, breathing`, dn: `${short(m)} counted` });
    }
    // 5b. early start and deep work
    { const sl = sess.filter((s) => skind(s) === 'sleep' && s.seconds >= 14400).sort((x, y) => y.seconds - x.seconds)[0];
      if (v.earlyStart > 0 && sl) {
        const wake = sl.start + sl.seconds * 1000, lim = wake + v.earlyWin * 60000, left = Math.ceil((lim - now) / 60000);
        if (earnedLabels.has('Early start')) push({ id: 'early', name: 'Early start', pts: v.earlyStart, state: 'done', dn: `Started within ${v.earlyWin} min of waking` });
        else if (left > 0) push({ id: 'early', name: 'Early start', pts: v.earlyStart, state: 'open', note: `Start studying within ${v.earlyWin} min of waking · ${left} min left`, urgent: true });
        else push({ id: 'early', name: 'Early start', pts: v.earlyStart, state: 'missed', note: `The window closed ${v.earlyWin} min after you woke at ${new Date(wake).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` });
      }
    }
    // 7. daily ticks
    const ci = data.checkins[today];
    [['checkin', 'Evening check-in', v.checkin, !!(ci && (ci.mood || ci.focus)), 'Rate your mood and focus on the Today page'],
     ['journal', 'Journal entry', v.journal, !!(((data.journal[today] && data.journal[today].text) || '').trim()), 'Write a line in your journal'],
     ['sleep', 'Sleep logged', v.sleep, sess.some((s) => skind(s) === 'sleep'), 'Log last night’s sleep'],
     ['bedtime', `Bed before ${clock12(v.bedBy)}`, v.bedBonus, sess.some((s) => bedEarly(s, v)), `Log sleep that starts before ${clock12(v.bedBy)} (at least ${v.bedMinH}h)`],
     ['held', `Held out till ${clock12(v.heldFrom)}`, v.heldBonus, heldOut(wsess, v), `Sleep only after ${clock12(v.heldFrom)} (not before), at least ${v.heldMinH}h`]].forEach(([id, name, p, ok, note]) => { if (p > 0) push({ id, name, pts: p, state: ok ? 'done' : 'open', note, dn: ok ? 'Done for today' : '' }); });
    // 8. streak milestone
    { const cur = streak(), next = [3, 7, 30].find((m) => m > cur);
      if (next && v['streak' + next] > 0) push({ id: 'streak', name: `${next}-day streak`, pts: v['streak' + next], state: 'open', pct: cur / next * 100, note: `${cur} of ${next} days${cur + 1 === next ? ' · study today to get it' : ` · ${next - cur} more day${next - cur === 1 ? '' : 's'}`}`, dots: next <= 10 ? { on: cur, total: next } : null }); }
    // 8a. focus rounds
    if (v.roundBase > 0) { const rs = roundNow(), nx = roundPts(rs.k), got = rs.events.reduce((n, e) => n + e.pts, 0);
      if (rs.closed) push({ id: 'rounds', name: 'Focus rounds', pts: 0, state: 'done', dn: `Ended for today after round ${rs.closed.k} (${short(rs.closed.sec)}) · earned +${got}` });
      else push({ id: 'rounds', name: 'Focus rounds', pts: rs.done ? roundPts(rs.k + 1) : nx, state: 'open', pct: Math.min(100, rs.acc / ROUND_SEC * 100),
        note: `${rs.done ? `Round ${rs.k} done${nx ? ` (+${nx} paid)` : ''}: break due (10 min, back within 15 to keep the chain)` : `Round ${rs.k} · ${short(rs.acc)} of 1h`}${!rs.done ? (nx ? ` · +${nx} when the hour is done` : ' · round 1 starts your chain') : ''}${rs.bankOn && rs.bank ? ` · break bank ${Math.floor(rs.bank / 60)} min` : ''}${got ? ` · earned +${got} today` : ''}` }); }
    // 8a2. routine logging
    if (v.routineCap > 0) { const ri = routineInfo(sess, tm);
      if (ri.length) {
        let room = v.routineCap, left = 0; ri.forEach((r) => { const e = Math.min(room, r.n * r.c.earn.pts); room -= e; left += (r.max - r.n) * r.c.earn.pts; });
        left = Math.min(left, room); const tot = ri.reduce((n, r) => n + r.max, 0), got = ri.reduce((n, r) => n + r.n, 0);
        push({ id: 'routine', name: 'Routine logging', pts: left, state: got >= tot || (left <= 0) ? 'done' : 'open', pct: got / tot * 100,
          note: `Log them to earn: ${ri.map((r) => `${r.c.name} +${r.c.earn.pts}${r.max > 1 ? ' each' : ''}${r.c.earn.min ? ` (${r.c.earn.min}+ min)` : ''}`).join(' · ')} · max +${v.routineCap} a day`,
          chips: ri.map((r) => ({ n: `${r.c.name} ${r.n}/${r.max}`, ok: r.n >= r.max })), dn: `Routine logged · +${Math.min(v.routineCap, ri.reduce((n, r) => n + r.n * r.c.earn.pts, 0))}` });
      } }
    // 8b. every subject today
    { const subs = live(data.subjects).filter((s) => !s.noWeekly && live(data.topics).some((t) => t.subjectId === s.id));
      if (subs.length >= 2 && (v.subjDay > 0 || v.missSubject > 0)) {
        const tmap = new Map(live(data.topics).map((t) => [t.name.toLowerCase(), t])), ss = new Map(subs.map((x) => [x.id, 0]));
        wsess.forEach((x) => weeklySubjectIds(x, tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + x.seconds); }));
        if (tm) weeklySubjectIds(tm, tmap).forEach((id) => { if (ss.has(id)) ss.set(id, ss.get(id) + tmEl); });
        const need = subjNeed(v), okn = subs.filter((x) => ss.get(x.id) >= need).length, miss = subs.filter((x) => ss.get(x.id) < need);
        push({ id: 'subjday', name: 'Every subject today', pts: v.subjDay, state: !miss.length ? 'done' : 'open', pct: okn / subs.length * 100,
          note: `${okn} of ${subs.length} subjects${need ? ` (${v.subjMin} min each, ${SUBJ_GRACE / 60} min grace)` : ''}${v.missSubject > 0 ? ` · −${v.missSubject} for each one skipped when the day ends` : ''}`,
          chips: subs.map((x) => ({ n: ss.get(x.id) >= need ? x.name : `${x.name} · ${short(need - ss.get(x.id))} left`, ok: ss.get(x.id) >= need })), dn: `All ${subs.length} subjects studied today` });
      } }
    // 8c. move goal
    { const pc = data.pointsCfg;
      if (v.moveMin > 0 && (v.move > 0 || v.missMove > 0) && today >= (pc.moveFrom || today)) {
        const wsT = sess.filter((x) => skind(x) !== 'study' && skind(x) !== 'sleep' && isWorkout(x)).reduce((n, x) => n + x.seconds, 0) + (tm && skind(tm) !== 'study' && skind(tm) !== 'sleep' && isWorkout(tm) ? tmEl : 0);
        const need = v.moveMin * 60, penOn = today >= (pc.movePenFrom || '9999-12-31'), pen = v.missMove > 0 && pc.penalties && !isRest(today);
        push({ id: 'move', name: 'Move: workout', pts: v.move, state: wsT >= need ? 'done' : 'open', pct: Math.min(100, wsT / need * 100),
          note: `${short(wsT)} of ${short(need)}${wsT < need ? ' · ' + more(need, wsT) : ''}${pen ? (penOn ? ` · −${v.missMove} if skipped when the day ends` : ` · the penalty starts ${fmtShort(pc.movePenFrom)}`) : isRest(today) ? ' · rest day: no penalty' : ''} · active breaks count${v.fuel ? ` · +${v.fuel}% on study points when done` : ''}`, dn: `Moved ${short(wsT)} today` });
      } }
    // 9. every subject this week
    { const subs = live(data.subjects).filter((s) => !s.noWeekly && live(data.topics).some((t) => t.subjectId === s.id));
      if (subs.length && v.allSubjects > 0) {
        const tmap = new Map(live(data.topics).map((t) => [t.name.toLowerCase(), t])), cov = new Set();
        for (let d = weekStart(today); d <= today; d = addDays(d, 1)) live(data.sessions).filter((s) => s.date === d).forEach((s) => weeklySubjectIds(s, tmap).forEach((id) => cov.add(id)));
        const n = subs.filter((s) => cov.has(s.id)).length, miss = subs.filter((s) => !cov.has(s.id));
        const dl = (7 - ((parseYmd(today).getDay() + 6) % 7) - 1);
        push({ id: 'subjects', name: 'Every subject this week', pts: v.allSubjects, state: n === subs.length ? 'done' : 'open', pct: n / subs.length * 100,
          note: `${n} of ${subs.length} subjects · ${miss.length ? `still to study: ${miss.map((x) => x.name).join(', ')} · ` : ''}paid on Sunday${dl === 0 ? ' (today!)' : ` (${dl} day${dl === 1 ? '' : 's'} left)`}`,
          chips: subs.map((x) => ({ n: x.name, ok: cov.has(x.id) })), dn: `All ${subs.length} subjects studied this week` });
      } }
    const open = goals.filter((g) => g.state === 'open' || g.state === 'count'), done = goals.filter((g) => g.state === 'done'), missed = goals.filter((g) => g.state === 'missed');
    open.sort((x, y) => (y.urgent ? 1 : 0) - (x.urgent ? 1 : 0));
    const row = (g) => `<div class="gl ${g.state}${g.urgent ? ' urgent' : ''}">
        <div class="gl-top"><span class="gl-nm">${g.state === 'done' ? '<span class="gl-ck">✓</span>' : ''}${esc(g.name)}</span><span class="gl-pts">${g.state === 'count' ? '+' + g.pts + ' each' : g.pts ? '+' + g.pts : ''}</span></div>
        ${g.pct !== undefined && g.state !== 'done' ? `<div class="bar"><i style="width:${Math.min(100, Math.max(0, g.pct))}%"></i></div>` : ''}
        ${g.dots && g.state !== 'done' ? `<div class="gl-dots">${Array.from({ length: g.dots.total }, (_, i) => `<i class="${i < g.dots.on ? 'on' : ''}"></i>`).join('')}</div>` : ''}
        ${g.note && g.state !== 'done' ? `<div class="gl-note">${esc(g.note)}</div>` : ''}
        ${g.chips && g.state !== 'done' ? `<div class="gl-chips">${g.chips.map((c) => `<span class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✗'} ${esc(c.n)}</span>`).join('')}</div>` : ''}
        ${g.state === 'done' && g.dn ? `<div class="gl-note">${esc(g.dn)}</div>` : ''}</div>`;
    const waived = goalWaived(today) ? `<div class="pt-pending" style="margin:0 0 12px"><div class="note">${boughtPass(today) ? 'Goal pass active' : 'Rest day'}: today's goal is waived, so goal-gated rewards are unlocked.</div></div>` : '';
    const doneRows = done.concat(missed);
    return `
      <div class="card"><h2>Today’s goals <small>Earned today ${sgn(td ? td.earned : 0)}</small></h2>
        ${waived}
        ${v.roundBase > 0 ? chainCardHtml(pts) : ''}
        ${open.length ? `<div class="gl-list">${open.map(row).join('')}</div>` : '<div class="note">Everything is done for today. Nice work.</div>'}
        ${doneRows.length ? `<div class="gl-done"><button class="linkbtn" data-action="gl-toggle">${ui.rw.goalsDone ? 'Hide' : 'Show'} finished (${doneRows.length})</button>${ui.rw.goalsDone ? `<div class="gl-list" style="margin-top:10px">${doneRows.map(row).join('')}</div>` : ''}</div>` : ''}
      </div>`;
  }


  // =====================================================================
  //  SHOP: the rewards, on their own page
  // =====================================================================
  const RW_EMOJIS = ['☕', '🍪', '🍎', '🍫', '🍦', '🥤', '🍕', '🍔', '🍽️', '🍿', '🎵', '🎧', '🎬', '🎮', '📱', '▶️', '📺', '📚', '🛍️', '👕', '🛌', '😴', '🚶', '🚗', '🏞️', '✈️', '🎁', '⏭️', '🛡️', '🏷️', '🧾', '⭐', '🏆', '🎉', '💆', '🧘', '🎨', '⚽', '🏏', '🎤'];
  const RW_TINTS = ['#fef3c7', '#ffedd5', '#fce7f3', '#e0e7ff', '#dcfce7', '#cffafe', '#fee2e2', '#ede9fe', '#fef9c3', '#e0f2fe'];
  const RW_GUESS = [[/snack|biscuit|cookie|chips|namkeen/i, '🍪'], [/ice.?cream/i, '🍦'], [/chocolate|sweet|dessert|candy/i, '🍫'], [/coffee|chai|\btea\b/i, '☕'], [/fruit/i, '🍎'],
    [/cold drink|soda|juice|shake|drink/i, '🥤'], [/pizza/i, '🍕'], [/burger/i, '🍔'], [/movie night|popcorn/i, '🍿'], [/movie|film|netflix|series|\btv\b/i, '🎬'], [/dinner|lunch|meal|pizza|burger|biryani|food|restaurant/i, '🍽️'],
    [/music|riding|ride|headphone/i, '🎧'], [/song|playlist/i, '🎵'], [/youtube|video|reels/i, '▶️'], [/social|instagram|facebook|insta|whatsapp|phone|mobile/i, '📱'], [/game|gaming/i, '🎮'],
    [/book|stationery|pen|notebook/i, '📚'], [/trip|travel|outing|day out/i, '🏞️'], [/shopping|clothes|shirt|shoes/i, '🛍️'], [/nap|sleep/i, '😴'], [/walk|stroll/i, '🚶'], [/massage|spa/i, '💆']];
  const RW_SPECIAL_ICON = { rest: '🛌', pass: '⏭️', shield: '🛡️', disc: '🏷️', waiver: '🧾', yt5: '▶️', yt15: '▶️', yt30: '▶️', cl15: '✻', mu15: '🎧' };
  function rwIcon(r) {
    if (r.icon) return r.icon;
    if (r.special && RW_SPECIAL_ICON[r.special]) return RW_SPECIAL_ICON[r.special];
    const hit = RW_GUESS.find(([re]) => re.test(r.name || '')); return hit ? hit[1] : '🎁';
  }
  const rwTint = (ic) => { let h = 0; Array.from(String(ic)).forEach((c) => { h = (h * 31 + c.codePointAt(0)) >>> 0; }); return RW_TINTS[h % RW_TINTS.length]; };
  const SHOP_CATS = [['all', 'All'], ['treat', 'Treats'], ['screen', 'Screen time'], ['token', 'Tokens & passes'], ['big', 'Big rewards']];
  function shopCat(r) {
    if (YT_KINDS[r.special]) return 'screen';
    if (r.special) return 'token';
    if (r.cost >= 300) return 'big';
    if (/youtube|social|instagram|facebook|reels|movie|film|netflix|series|\btv\b|game|gaming|phone|mobile|video|insta/i.test(r.name || '')) return 'screen';
    return 'treat';
  }
  function pageShop() {
    ytSyncRewardCosts();
    const pts = computePoints(), v = ptv(), today = pts.today, sh = ui.shop;
    const all = live(data.rewards).map((r) => ({ r, st: rewardState(r, pts), cat: shopCat(r) }));
    const cats = SHOP_CATS.filter(([k]) => k === 'all' || all.some((x) => x.cat === k));
    if (!cats.some(([k]) => k === sh.cat)) sh.cat = 'all';
    let list = all.filter((x) => sh.cat === 'all' || x.cat === sh.cat);
    const price = (x) => (x.st.free ? 0 : x.st.price);
    list.sort((a, b) => sh.sort === 'high' ? price(b) - price(a) : sh.sort === 'low' ? price(a) - price(b) : ((b.st.ok ? 1 : 0) - (a.st.ok ? 1 : 0)) || price(a) - price(b));
    const nReady = all.filter((x) => x.st.ok).length;
    const lootCard = lootCardHtml();
    const trayHtml = '';
    const tokenNotes = (() => { const n = []; const rdb = restBought(today); if (rdb) n.push(`Rest day: every reward under ${restLimit(rdb)} points is free today (once each)`);
      redLive().filter((r) => r.special === 'shield' && shieldDay(r) >= ptTodayKey()).forEach((r) => n.push(`Streak shield active for ${shieldDay(r) === ptTodayKey() ? 'today' : fmtShort(shieldDay(r))}`));
      if (discToken(today)) n.push(`Goal discount ready: ${v.discPct}% off your next goal-gated reward today`);
      if (waiverToken()) n.push('Loan fee waiver ready: your next loan has no fee');
      return n.length ? `<div class="pt-pending" style="margin:0 0 12px">${n.map((t) => `<div class="note">${esc(t)}</div>`).join('')}</div>` : ''; })();
    const meta = (r, st) => `${LIMITS[r.limit || 'none']}${r.ottH > 0 && !r.special ? ` · unlocks OTT ${r.ottH} h` : ''}${r.special === 'rest' ? ' · protects your streak' : r.special === 'pass' ? ' · skips today’s goal and its penalty' : r.special === 'shield' ? ' · a missed day will not break your streak' : r.special === 'disc' ? ` · ${v.discPct}% off your next goal reward today` : r.special === 'waiver' ? ' · your next loan has no fee' : ''}${st.free ? ' · free on your rest day' : ''}${r.needsGoal ? ' · after today’s goal' : ''}${r.rise ? ` · +${r.rise}% per use` : ''}`;
    const card = ({ r, st }) => {
      const ic = rwIcon(r), pct = st.free ? 100 : Math.min(100, pts.A / st.price * 100);
      return `<div class="shop-it ${st.ok ? 'ready' : 'lock'}">
        ${st.ok ? '<span class="shop-tag">READY</span>' : ''}
        <span class="shop-price">${st.free ? 'Free' : st.price.toLocaleString('en-IN')}</span>
        <div class="shop-ic" style="background:${rwTint(ic)}">${esc(ic)}</div>
        <h3>${esc(r.name)}${r.bad ? ' <span title="Bad habit: less likely chain loot">🚫</span>' : ''}${r.note ? ` <button class="rw-info" data-action="rw-note" data-id="${r.id}" aria-label="Why this price" title="Why this price">ⓘ</button>` : ''}</h3><p>${esc(meta(r, st))}</p>
        ${st.ok ? `<button class="btn primary" data-action="rw-redeem" data-id="${r.id}">Redeem</button>`
          : `<div class="bar"><i style="width:${pct}%"></i></div><div class="shop-need">${esc(st.why)}</div>`}
        <div class="shop-manage"><button class="linkbtn" data-action="rw-edit" data-id="${r.id}">Edit</button><button class="linkbtn dng" data-action="rw-del" data-id="${r.id}">Delete</button></div>
      </div>`;
    };
    const hist = live(data.redemptions).filter((x) => !x.pending && !x.noPrize).sort((x, y) => (y.date > x.date ? 1 : y.date < x.date ? -1 : (y.updatedAt || 0) - (x.updatedAt || 0))).slice(0, 15);
    const shown = sh.more ? hist : hist.slice(0, 5), rwById = new Map(live(data.rewards).map((r) => [r.id, r]));
    const histHtml = hist.length ? `<div class="card shop-hist"><h2>Recently redeemed</h2>${shown.map((x) => { const rw = rwById.get(x.rewardId) || { name: x.name, special: x.special }, ic = rwIcon(rw);
        return `<div class="sh-row"><span class="sh-ic" style="background:${rwTint(ic)}">${esc(ic)}</span><span class="sh-nm">${esc(x.name)}</span><span class="note">${fmtShort(x.date)}</span><b class="${x.sold ? 'pos' : 'neg'}">${x.sold ? '+' + (-x.cost) : x.free ? 'Free' : '−' + x.cost}</b><button class="linkbtn" data-action="rd-undo" data-id="${x.id}">Undo</button></div>`; }).join('')}
      ${hist.length > 5 ? `<button class="linkbtn" data-action="shop-more">${sh.more ? 'Show fewer' : `Show ${hist.length - 5} more`}</button>` : ''}</div>` : '';
    return `
      <button class="linkbtn shop-back" data-action="shop-back">← Rewards</button>
      <div class="page-head"><div><h1>Shop</h1><p class="sub">Spend your points on things you enjoy</p></div>
        <div class="shop-bal"><div><span class="lbl">Your points</span><b>${pts.A.toLocaleString('en-IN')}</b></div>${nReady ? `<span class="shop-n">${nReady} ready</span>` : ''}</div></div>
      ${tokenNotes}
      <div class="shop-bar"><div class="shop-chips">${cats.map(([k, l]) => `<button class="shop-pill ${sh.cat === k ? 'on' : ''}" data-action="shop-cat" data-v="${k}">${l}</button>`).join('')}</div>
        <select data-change="shop-sort" aria-label="Sort" style="width:auto"><option value="ready" ${sh.sort === 'ready' ? 'selected' : ''}>Ready first</option><option value="low" ${sh.sort === 'low' ? 'selected' : ''}>Price: low to high</option><option value="high" ${sh.sort === 'high' ? 'selected' : ''}>Price: high to low</option></select>
        <button class="btn primary" data-action="rw-add">+ New reward</button></div>
      ${!live(data.rewards).some((r) => NEW_SPECIALS.includes(r.special)) && live(data.rewards).length ? '<div class="pt-pending" style="margin:0 0 12px"><div class="note">New special rewards are available: streak shield, goal discount and loan fee waiver. <button class="linkbtn" data-action="rw-add-specials">Add them</button></div></div>' : ''}
      ${list.length ? `<div class="shop-grid">${list.map(card).join('')}</div>`
        : `<div class="card"><div class="empty"><b>No rewards yet</b>Add things you would enjoy and set what they cost.<div style="margin-top:12px"><button class="btn sm" data-action="rw-suggest">Add suggested rewards</button></div></div></div>`}
      ${lootCard}
      ${histHtml}`;
  }
  function pageRewards() {
    const pts = computePoints(), v = ptv(), today = pts.today, lv = levelOf(pts.L), cfg = data.pointsCfg;
    const td = pts.days[today];
    const rewards = live(data.rewards).sort((x, y) => x.cost - y.cost);
    const wk = (from) => { let s = 0; for (let i = 0; i < 7; i++) { const x = pts.days[addDays(from, i)]; if (x) s += x.total; } return s; };
    const thisWk = weekStart(today), lastWk = addDays(thisWk, -7);
    const recent = Array.from({ length: 14 }, (_, i) => addDays(today, -(i + 1))).filter((d) => pts.days[d]);
    const nReady = rewards.filter((r) => rewardState(r, pts).ok).length;

    const header = `
      <div class="card pt-hero">
        <div class="pt-big"><div class="lbl">Available points</div><div class="num">${pts.A.toLocaleString('en-IN')}</div>
          <div class="note">Lifetime score ${pts.L.toLocaleString('en-IN')} · spent ${pts.spent.toLocaleString('en-IN')} on rewards</div>
          ${pts.debt > 0 ? `<div class="pt-debt">You owe ${pts.debt.toLocaleString('en-IN')} points on a loan</div>` : ''}
          <button class="btn primary shop-btn" data-action="shop-open">🛍️ Shop${nReady ? ` <span class="shop-n">${nReady} ready</span>` : ''}</button></div>
        <div class="pt-level">
          <div class="lvname"><span class="lbl">Level</span><b>${lv.name}</b></div>
          <div class="bar"><i style="width:${lv.pct}%"></i></div>
          <div class="note">${lv.next ? `${(lv.next[1] - pts.L).toLocaleString('en-IN')} points to ${lv.next[0]}` : 'Top level reached'}</div>
          <div class="lv-chips">${LEVELS.map(([n, m], i) => `<span class="${i === lv.idx ? 'on' : i < lv.idx ? 'past' : ''}" title="${m.toLocaleString('en-IN')} points">${n}</span>`).join('')}</div>
          ${levelExtras(pts)}
        </div>
      </div>`;

    const todayCard = `
      <div class="card"><h2>Today <small>${fmtShort(today)}</small></h2>
        ${goalWaived(today) ? `<div class="pt-pending" style="margin:0 0 10px"><div class="note">${boughtPass(today) ? 'Goal pass active' : 'Rest day'}: today's goal is waived, so goal-gated rewards are unlocked.</div></div>` : ''}
        ${!td ? `<div class="note">Points start counting on <b>${fmtShort(pts.start)}</b>. You can change this in the settings below.</div>`
          : `${td.items.length ? itemRows(td.items) : '<div class="note">Nothing earned yet. Start a timer to get going.</div>'}${td.repaid ? `<div class="pt-row loan"><span>Auto-repaid to your loan</span><b>−${td.repaid}</b></div>` : ''}
             <div class="pt-row tot"><span>Earned today</span><b>${sgn(td.earned)}</b></div>
             ${td.pendingItems && td.pendingItems.length ? `<div class="pt-pending"><div class="lbl">If ${nightOn() ? 'the night' : 'the day'} ended now</div>${itemRows(td.pendingItems)}<div class="note">Penalties are only applied when the ${nightOn() ? 'night ends (8 am)' : 'day ends'}. Reach your goal and complete your blocks to avoid them.</div></div>` : ''}`}
      </div>`;

    const chart = `
      <div class="card"><h2>Last 14 days <small>points per day</small></h2>
        <div class="chart-wrap">${ptChart(pts)}</div>
        <div class="pt-weeks"><div><span class="lbl">This week</span><b>${sgn(wk(thisWk))}</b></div><div><span class="lbl">Last week</span><b>${sgn(wk(lastWk))}</b></div></div>
      </div>`;


    const autoNow = (() => { let on = true; (cfg.autoLog || []).slice().sort((x, y) => (x.d < y.d ? -1 : 1)).forEach((e) => { if (e.d <= today) on = e.on; }); return on; })();
    const loanCard = `
      <div class="card"><h2>Loan <small>for emergencies</small></h2>
        ${pts.debt > 0 ? `
          <div class="loan-owe"><div><div class="lbl">You owe</div><div class="num">${pts.debt.toLocaleString('en-IN')}</div></div>
            <div class="note">Borrowed with fee ${pts.borrowed.toLocaleString('en-IN')} · repaid ${pts.repaidAll.toLocaleString('en-IN')}</div></div>
          <div class="loan-act"><input type="number" id="loan-amt" min="1" max="${pts.debt}" placeholder="Amount" inputmode="numeric">
            <button class="btn sm primary" data-action="loan-repay">Repay</button>
            <button class="btn sm" data-action="loan-repay-all" ${pts.A > 0 ? '' : 'disabled'}>Repay all you can</button></div>
          <div class="note">Only rewards marked "open while in debt", rest days and goal passes can be redeemed until this is cleared.</div>`
        : `<div class="note">No loan. Borrow up to <b>${v.loanMax.toLocaleString('en-IN')}</b> points. A ${v.loanFee}% fee is added once, and the debt never grows after that.</div>
           <div class="loan-act"><button class="btn sm primary" data-action="loan-take">Take a loan</button></div>`}
        <div class="field" style="margin:12px 0 0"><label class="chk"><input type="checkbox" data-change="loan-auto" ${autoNow ? 'checked' : ''}> Auto-repay ${v.loanShare}% of each day's earnings while I owe</label></div>
      </div>`;


    const days = rangeCard(pts);
    const goalsCard = goalsCardHtml(pts);

    const locked = ptLocked(), dis = locked ? 'disabled' : '';
    const lockBox = locked
      ? `<div class="pt-lock on"><b>Locked</b> until ${esc(lockWhen())}. Point values, prices and reward rules cannot be changed until then.</div>`
      : `<div class="pt-lock"><div>Tuned your points? Lock them for ${LOCK_DAYS} days so a bad day cannot change the rules.</div><button class="btn sm" data-action="pt-lock">Lock for ${LOCK_DAYS} days</button></div>`;
    const logAll = ui.rw.logAll, logs = live(data.pointsLog).sort((x, y) => y.at - x.at);
    const weekChanges = logs.filter((l) => l.at > Date.now() - 7 * 86400000 && !/^Locked /.test(l.text)).length;
    const logCard = `
      <div class="card"><h2>Changes <small>${logs.length} total</small></h2>
        ${weekChanges > 2 ? `<div class="pt-pending" style="margin:0 0 10px"><div class="note">${weekChanges} changes in the last 7 days. Try settling on numbers and let them run.</div></div>` : ''}
        ${logs.length ? (logAll ? logs : logs.slice(0, 10)).map((l) => { const dt = new Date(l.at); return `<div class="pt-row"><span>${esc(l.text)}</span><span class="note" style="white-space:nowrap">${fmtShort(ymd(dt))}, ${dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>`; }).join('')
          : '<div class="note">Every change to your points or reward prices will be recorded here.</div>'}
        ${logs.length > 10 ? `<div style="margin-top:8px"><button class="linkbtn" data-action="log-all">${logAll ? 'Show latest 10' : `Show all ${logs.length}`}</button></div>` : ''}
      </div>`;
    const settings = `
      <div class="card"><h2>Points settings <button class="btn sm" data-action="pt-set-toggle">${ui.rw.set ? 'Hide' : 'Show'}</button></h2>
        ${lockBox}
        <div ${ui.rw.set ? '' : 'hidden'}>
        <p class="note" style="margin:0 0 10px">A change to a value counts only from the moment you make it. Past days keep their old values.</p>
        <div class="field"><label>Count points from</label><input type="date" data-change="pt-start" value="${cfg.startDate}" ${dis}></div>
        <div class="field"><label>Fallback planning time when no sleep is logged</label><input type="time" data-change="pt-planby" value="${esc(cfg.planBy || '08:00')}" ${dis}></div>
        <div class="field"><label class="chk"><input type="checkbox" data-change="pt-pen" ${cfg.penalties ? 'checked' : ''} ${dis}> Deduct points for missed goals and blocks</label></div>
        <div class="field"><input type="search" id="pt-q" data-bind="pt-q" placeholder="Search points settings (for example: workout, block, penalty)" value="${esc(ui.rw.q || '')}" autocomplete="off"></div>
        <div class="pt-grid">${PT_LABELS.filter(([k, l]) => { const q = (ui.rw.q || '').trim().toLowerCase(); return !q || (l + ' ' + k).toLowerCase().includes(q); }).map(([k, l]) => `<label class="pt-set" data-k="${k}"><span>${l}</span><input type="number" min="0" step="${/^bigR/.test(k) ? 0.1 : 1}" data-change="pt-val" data-key="${k}" value="${v[k]}" ${dis}></label>`).join('')}</div>
        <p class="note" id="pt-none" ${PT_LABELS.some(([k, l]) => { const q = (ui.rw.q || '').trim().toLowerCase(); return !q || (l + ' ' + k).toLowerCase().includes(q); }) ? 'hidden' : ''}>No setting matches that search.</p>
        <div class="row" style="margin-top:12px"><button class="btn" data-action="pt-reset" ${dis}>Reset to defaults</button></div>
        <p class="note" style="margin-top:12px">Changing a value recalculates your whole history. Rest days (including ones you buy), skipped blocks, sleep and untracked gaps never cost points, and your score never goes below zero.</p>
        </div>
      </div>`;

    return `
      <div class="page-head"><div><h1>Rewards</h1><p class="sub">Earn points for studying, spend them on rewards you choose</p></div></div>
      <div class="stack">
        ${header}
        ${bossCard()}
        ${goalsCard}
        ${deadlinesCard()}
        <div class="grid">
          <div class="stack">${blkCardHtml()}${loanCard}</div>
          <div class="stack">${chart}${days}${settings}${logCard}</div>
        </div>
      </div>`;
  }

  // =====================================================================
  //  RENDER + EVENTS
  // =====================================================================
  // While a timer or stopwatch is running, everything except the timer card is blurred and cannot be used. Pausing unlocks it.
  const isStudyTimer = (t) => !!t && kindOf(t.type) === 'study';

  // =====================================================================
  //  FOCUS ROUNDS: 60 minutes of study (across all topics and blocks) is one round.
  //  A break of 8+ minutes ends it. Coming back within 15 minutes of the break
  //  earns a reward from round 2 on, growing with each round. Counted per day.
  // =====================================================================
  const ROUND_SEC = 3600, ROUND_BRK = 480, ROUND_RET = 900, ROUND_EM = 1800, ROUND_EM_MAX = 2100, ROUND_WORK_FREE = 3600; // emergency break: 30 min, plus 5 minutes' grace
  // v116: chain milestones (Rounds 4, 6, 8) pay a bonus and drop a free prize from your own Rewards shop; beating your best chain pays a small bonus.
  const MS_ROUNDS = [4, 6, 8]; // kept for reference: loot now comes at every even round from 4 (4, 6, 8, 10, 12…)
  const isMs = (k) => k >= 4 && k % 2 === 0;
  const msKey = (k) => Math.min(k, 8);
  const MS_BIG = 1999; // a prize worth this much or more is rare
  // v117: a smooth price curve instead of tiers. Cheaper rewards are likelier; the 1,999+ group is pinned to a small total chance you can set.
  function msOdds(k) {
    const pool = live(data.rewards).filter((r) => !r.special && r.cost > 0 && r.name);
    if (!pool.length) return [];
    const exp = k >= 8 ? 1.4 : k >= 6 ? 1.8 : 2.2; // a higher milestone flattens the curve, so mid-priced rewards gain
    const bm = Math.max(0.05, ptv().badMult == null ? 0.5 : ptv().badMult), raw = pool.map((r) => ({ r, w: (r.bad ? bm : 1) / Math.pow(r.cost + 250, exp) })); // v153: good-habit rewards are likelier
    const big = raw.filter((x) => x.r.cost >= MS_BIG), rest = raw.filter((x) => x.r.cost < MS_BIG);
    if (!rest.length) return [];
    const bigShare = big.length ? Math.max(0, Math.min(100, ptv()['bigR' + msKey(k)] ?? 1)) / 100 : 0;
    const sum = (a) => a.reduce((n, x) => n + x.w, 0), sb = sum(big), sr = sum(rest);
    return raw.map((x) => ({ r: x.r, p: x.r.cost >= MS_BIG ? bigShare * x.w / sb : (1 - bigShare) * x.w / sr }));
  }
  const msRarity = (p) => p > 0.10 ? 'Common' : p > 0.03 ? 'Uncommon' : p > 0.01 ? 'Rare' : 'Epic';
  function msPickPrize(k) {
    const odds = msOdds(k);
    if (!odds.length) return null;
    let x = Math.random();
    for (const o of odds) { x -= o.p; if (x <= 0) return { ...o.r, odds: o.p, rarity: msRarity(o.p) }; }
    const o = odds[odds.length - 1]; return { ...o.r, odds: o.p, rarity: msRarity(o.p) };
  }
  function chainClaims(rn) { // runs every second while studying: pays out new milestones once, and notices a new record
    if (syncGate) return;
    const since = data.settings.chainPrizeSince;
    if (!since) { data.settings.chainPrizeSince = Date.now(); touch(data.settings); persist(); return; }
    let changed = false;
    rn.events.forEach((e, i) => {
      if (!isMs(e.k) || e.last || !(e.t >= since || e.t >= ptWin(ptTodayKey())[0])) return; /* v175: tonight's rounds always count, whatever the start date says */
      const key = `${ptTodayKey()}:${e.k}:${rn.events.slice(0, i).filter((x) => x.k === e.k).length}`; // the date, the round and which time today it was reached
      if (live(data.redemptions).some((x) => x.prizeKey === key)) return;
      const pr = msPickPrize(e.k), bonus = ptv()['msR' + msKey(e.k)] || 0;
      data.redemptions.push(touch({ id: uid(), rewardId: '', name: pr ? `${pr.name} (chain prize)` : `Round ${e.k} milestone`, cost: 0, date: todayStr(), prizeKey: key, chainPrize: e.k, ...(pr ? { pending: true, lootName: pr.name, lootRid: pr.id, rar: pr.rarity } : { noPrize: true }) }));
      changed = true;
      if (soundOn('roundDone')) ting();
      toast(`🏆 Round ${e.k} milestone!${bonus ? ` +${bonus} points` : ''}${pr ? ` and a free prize: ${pr.name} (${pr.rarity} · ${pr.odds >= 0.1 ? Math.round(pr.odds * 100) : (pr.odds * 100).toFixed(1)}% chance) · in your Shop loot` : ''}`);
    });
    const cur = rn.maxK;
    if (data.settings.chainBest === undefined) { data.settings.chainBest = Math.max(cur, chainStats().best); touch(data.settings); changed = true; }
    else if (cur > data.settings.chainBest) {
      const was = data.settings.chainBest; data.settings.chainBest = cur;
      const td = todayStr(), recs = (data.settings.chainRecs || []).filter((x) => x.d !== td), had = (data.settings.chainRecs || []).some((x) => x.d === td);
      data.settings.chainRecs = [...recs, { d: td, k: cur, t: Date.now() }]; touch(data.settings); changed = true; // one record bonus per day, however far the record is pushed
      toast(`🏆 New chain record: Round ${cur} (your best was ${was})${!had && ptv().recBonus ? ` · +${ptv().recBonus} points` : ''}`);
    }
    if (changed) persist(true);
  }
  const roundPts = (k) => { const v = ptv(); return k >= 2 && v.roundBase > 0 ? Math.min(v.roundCap, v.roundBase + v.roundStep * (k - 2)) : 0; };
  // emergency breaks: 3 per chain, each 30 min (35 with grace). 'Gap' = door to door, so a few unlogged minutes around the break are forgiven.
  const emLabel = () => { const n = roundNow().emN; return `Emergency break (${emLen(n) / 60} min, ${ROUND_EM_N - n} left)`; };
  const ROUND_EARLY = 3300, ROUND_EARLY_FROM = 2700; // 'Break now': counts as a full round from 55 min, offered from 45 min
  const ROUND_EM_N = 3, emLen = () => 1800, emMax = () => 2100, emGap = () => 3000;
  const emNowTest = (ems, last) => ems.some((t0) => t0 >= last - 120000);
  const CHAIN_WIN = 25200, LATE_ASK_WIN = 3600, CARRY_AFTER = '2026-12-07'; // v106: a lost chain can be bought back for 7 hours after the last study; from 8 Dec the chain carries across midnight
  // twice what the next round would have paid (20 to 80), plus 10 for each full hour away beyond the first (still at most 80)
  // what the next round would pay (x the setting, 100% by default), +5 for each full hour away beyond the first, at least 10, at most 40.
  // Up to 10 minutes past the limit costs half (a few minutes over should not cost a whole round).
  const restorePrice = (k, gapMin, lim) => {
    const pct = Math.max(0, ptv().restorePct) / 100; if (pct <= 0) return 0;
    const g = gapMin || 0, late = g - (lim === undefined || isNaN(lim) ? 15 : lim);
    const full = Math.min(Math.round(40 * pct), Math.max(Math.round(10 * pct), Math.round(roundPts(k + 1) * pct) + 5 * Math.max(0, Math.floor(g / 60) - 1)));
    const base = late <= 10 ? Math.max(Math.round(5 * pct), Math.round(full / 2)) : full;
    return Math.round(base * (1 + Math.max(0, ptv().restoreStep) / 100 * restoresToday()));
  };
  const restoresToday = () => { const td = todayStr(); return live(data.redemptions).filter((x) => x.chainRestore && x.date === td).length; };
  const restoreFull = () => { const m = ptv().restoreMax; return m > 0 && restoresToday() >= m; }; // the daily limit (0 = none)
  function roundsOfOld(sessList, tmLive) {
    const it = sessList.filter((s) => kindOf(s.type) === 'study' && s.seconds >= 60).map((s) => ({ st: s.start, sec: s.seconds, en: s.start + (s.seconds + (s.pausedSec || 0)) * 1000, last: !!s.lastRound, eb: !!s.emBefore, early: !!s.earlyBrk }));
    if (tmLive && kindOf(tmLive.type) === 'study') it.push({ st: tmLive.startWall, sec: Math.round(elapsedMs(tmLive) / 1000), en: Date.now(), last: !!tmLive.lastRound, eb: !!tmLive.emBefore });
    it.sort((a, b) => a.st - b.st);
    // emergency breaks (3 per chain, keep the chain alive) and skipped breaks (count as a break taken)
    const ems = sessList.filter((s) => s.emergency).map((s) => s.start), skips = sessList.filter((s) => s.skipBrk).map((s) => s.start);
    if (tmLive && tmLive.emergency) ems.push(tmLive.startWall);
    const rcat = new Set(live(data.categories).filter((c) => c.earn && c.earn.pts > 0 && c.kind === 'neutral').map((c) => c.id));
    const rts = sessList.filter((s) => rcat.has(s.type) && !s.emergency && s.seconds >= 60).map((s) => s.start);
    const crs = live(data.redemptions).filter((r) => r.chainRestore).map((r) => r.after), cbAt = (l) => crs.some((c) => Math.abs(c - l) <= 120000); // bought-back chains
    let parts = [];
    let k = 1, acc = 0, last = null, closed = null, emN = 0, paid = false, maxK = 1, doneN = 0; const events = [], log = []; // a round pays the moment its hour is done (paid), the break and the return only keep the chain
    const rowRound = (how) => log.push({ t: 'round', k, st: parts.length ? parts[0].st : last, en: last, min: acc, how, pts: roundPts(k) });
    it.forEach((x) => {
      closed = null;
      if (last !== null) {
        const gap = (x.st - last) / 1000, inGap = (t0) => t0 >= last - 120000 && t0 < x.st;
        if (gap >= ROUND_BRK && acc >= ROUND_EARLY && acc < ROUND_SEC) { acc = ROUND_SEC; if (!paid) { paid = true; doneN++; const p = roundPts(k); if (p) events.push({ k, pts: p }); } } // 55+ minutes followed by a break counts as a full round
        const em = emN < ROUND_EM_N && gap >= ROUND_BRK && ((gap <= emGap(emN) && ems.some(inGap)) || (gap <= emMax(emN) && x.eb));
        const rt = !em && gap >= ROUND_BRK && gap <= ROUND_EM_MAX && rts.some(inGap); // a logged shower/meal between rounds: up to 30 min, emergency break not used
        const cb = !em && !rt && acc >= ROUND_SEC && gap >= ROUND_BRK && gap <= CHAIN_WIN && cbAt(last); // a bought-back chain
        const sk = acc >= ROUND_SEC && gap < ROUND_BRK && skips.some(inGap);
        if (em) { // the emergency break: progress is kept, and a finished round counts as having had its break
          emN++;
          if (acc >= ROUND_SEC) { rowRound('emergency'); k++; acc = 0; parts = []; paid = false; }
        } else if (gap >= ROUND_BRK || sk) {
          if (sk && emN < ROUND_EM_N && ems.some(inGap)) emN++; // pressed Emergency, then skipped: that emergency break is spent
          if (acc >= ROUND_SEC) {
            if (gap <= ROUND_RET || rt || cb) { rowRound(sk ? 'skip' : cb ? 'restored' : rt ? 'routine' : 'break'); k++; }
            else { rowRound('late'); log.push({ t: 'end', k, why: 'late', last, at: x.st, gapMin: Math.round(gap / 60), restorable: gap <= CHAIN_WIN }); k = 1; emN = 0; }
          }
          else if (!sk && gap <= ROUND_RET) { /* a short break in the middle of a round: the minutes so far are kept */ }
          else { if (k >= 2) log.push({ t: 'end', k, why: 'mid', last, at: x.st, gapMin: Math.round(gap / 60), restorable: false }); acc = 0; parts = []; k = 1; emN = 0; } // a long break in the middle of a round also ends the chain
          if (acc >= ROUND_SEC || sk) { acc = 0; parts = []; paid = false; }
        }
      }
      maxK = Math.max(maxK, k);
      acc += x.sec; last = last === null ? x.en : Math.max(last, x.en); parts.push({ st: x.st, sec: x.sec, eb: x.eb });
      if (x.early && acc >= ROUND_EARLY && acc < ROUND_SEC) acc = ROUND_SEC; // 'Break now' at 55+ minutes: the round counts as a full hour
      if (!paid && acc >= ROUND_SEC) { paid = true; doneN++; const p = roundPts(k); if (p) events.push({ k, pts: p }); }
      // "last round": at least half an hour of the round, topic finished. Pays at once (in proportion to the time) and closes the chain.
      if (x.last && acc >= ROUND_SEC / 2 && cbAt(last)) { if (!paid) { paid = true; doneN++; const p = roundPts(k); if (p) events.push({ k, pts: p }); } acc = Math.max(acc, ROUND_SEC); } // a closed chain that was bought back stays open
      else if (x.last && acc >= ROUND_SEC / 2) { const p = paid ? roundPts(k) : Math.round(roundPts(k) * Math.min(1, acc / ROUND_SEC)); if (p && !paid) events.push({ k, pts: p, last: true }); closed = { k, pts: p, sec: acc }; rowRound('last'); k = 1; acc = 0; emN = 0; parts = []; paid = false; }
    });
    // not studying right now: a long enough time away ends the round (and resets the chain if the 15 minutes ran out)
    let late = null, tailLogged = false;
    if (last !== null && !(tmLive && kindOf(tmLive.type) === 'study')) {
      const away = (Date.now() - last) / 1000;
      if (away >= ROUND_BRK && acc >= ROUND_EARLY && acc < ROUND_SEC) { acc = ROUND_SEC; if (!paid) { paid = true; doneN++; const p = roundPts(k); if (p) events.push({ k, pts: p }); } } // same rule while you are away
      const rtNow = away <= ROUND_EM_MAX && rts.some((t0) => t0 >= last - 120000), cbNow = acc >= ROUND_SEC && away <= CHAIN_WIN && cbAt(last), emRun = emNowTest(ems, last);
      const canEm = emN < ROUND_EM_N && away <= emMax(emN);
      if (acc >= ROUND_SEC && away > ROUND_RET && !emRun && !rtNow && !cbNow) {
        rowRound('late'); tailLogged = true; log.push({ t: 'end', k, why: 'late', last, at: Date.now(), gapMin: Math.round(away / 60), restorable: true, now: true });
        if (away <= LATE_ASK_WIN) late = { k, acc, last, canEm, canBuy: true, gapMin: Math.round(away / 60) };
      }
      if (emN < ROUND_EM_N && away <= emGap(emN) && emRun) emN++; // an emergency break is running or has just finished: nothing resets yet
      else if ((rtNow || cbNow) && acc >= ROUND_SEC) { /* a logged shower or meal, or a bought-back chain: the chain is not reset yet */ }
      else if (away >= ROUND_BRK) { if (acc >= ROUND_SEC && away > ROUND_RET) { if (!tailLogged) rowRound('late'); k = 1; emN = 0; } if (away > ROUND_RET) { if (acc < ROUND_SEC) { if (k >= 2) log.push({ t: 'end', k, why: 'mid', last, at: Date.now(), gapMin: Math.round(away / 60), restorable: false, now: true }); k = 1; emN = 0; } acc = 0; } }
    }
    return { k, acc, events, parts, log, maxK, doneN, paid: paid && acc >= ROUND_SEC, lastEn: last, late, done: acc >= ROUND_SEC, closed, emUsed: emN >= ROUND_EM_N, emN, emActive: !!(tmLive && tmLive.emergency) };
  }
  // ---- v84 break bank: every full hour pays its round at once and banks 10 minutes of break time ----
  const BANK_FROM = '2026-11-29', BANK_PER = 600, BANK_MAX = 3600, BANK_GRACE = 300;
  const allowSec = (bank) => Math.max(ROUND_RET, bank + BANK_GRACE);
  function roundsOf(sessList, tmLive) {
    const d = sessList.length ? sessList[0].date : todayStr();
    if (d < BANK_FROM) { const r = roundsOfOld(sessList, tmLive); r.bankOn = false; r.bank = 0; r.bankLeft = 0; r.allow = ROUND_RET; return r; }
    return roundsOfBank(sessList, tmLive);
  }
  // v106: the chain does not reset at midnight. For a day after CARRY_AFTER the rounds are worked out over the whole stretch of study that leads into it
  // (back to the last gap longer than the 7 hour buy-back window), and only that day's rewards and log rows are kept.
  function roundsOfDay(d, list, tmLive) {
    if (d <= CARRY_AFTER) return roundsOf(list, tmLive);
    const all = live(data.sessions), study = all.filter((s) => kindOf(s.type) === 'study' && s.seconds >= 60 && ptKey(s) <= d);
    const mine = study.filter((s) => ptKey(s) === d).map((s) => s.start);
    if (tmLive && kindOf(tmLive.type) === 'study') mine.push(tmLive.startWall);
    let cur = mine.length ? Math.min(...mine) : (d === todayStr() ? Date.now() : null);
    if (cur === null) return roundsOf(list, tmLive);
    study.filter((s) => ptKey(s) < d && ptKey(s) >= CARRY_AFTER).map((s) => ({ st: s.start, en: s.start + (s.seconds + (s.pausedSec || 0)) * 1000 })).sort((a, b) => b.st - a.st).some((x) => { if ((cur - x.en) / 1000 > CHAIN_WIN + 3600) return true; if (x.st < cur) cur = x.st; return false; });
    const stream = all.filter((s) => ptKey(s) <= d && s.start >= cur - 3600000 && ptKey(s) >= CARRY_AFTER);
    return roundsOfBank(stream, tmLive, { day: d });
  }
  function roundsOfBank(sessList, tmLive, opts) {
    const day = opts && opts.day; // v106: a carried chain is worked out over several days, but only this day's rewards and log rows are kept
    const wps = live(data.pauses).filter((q) => pauseFree(q)); // v172: pauses marked Work do not make a round "not clean"
    const workIn = (a, b) => { let sec = 0, n = 0; wps.forEach((q) => { if (q.start >= a - 2000 && q.start <= b) { sec += q.seconds; n++; } }); return { sec, n }; };
    const it = sessList.filter((s) => kindOf(s.type) === 'study' && s.seconds >= 60).map((s) => { const w = workIn(s.start, s.start + (s.seconds + (s.pausedSec || 0)) * 1000 + 2000); return { st: s.start, sec: s.seconds, en: s.start + (s.seconds + (s.pausedSec || 0)) * 1000, last: !!s.lastRound, eb: !!s.emBefore, d: s.date, pz: (s.pausedSec || 0) - w.sec > 1 || (s.pauses || 0) - w.n > 0 }; });
    if (tmLive && kindOf(tmLive.type) === 'study') it.push({ st: tmLive.startWall, sec: Math.round(elapsedMs(tmLive) / 1000), en: Date.now(), last: !!tmLive.lastRound, eb: !!tmLive.emBefore, d: todayStr(), pz: (tmLive.pauseSec || 0) - workIn(tmLive.startWall, Date.now()).sec > 1 || (tmLive.pauseN || 0) - workIn(tmLive.startWall, Date.now()).n > 0 || !!tmLive.pausedAt });
    it.sort((a, b) => a.st - b.st);
    // the same minutes can never count twice: a session (or a copy of the running timer) that overlaps an earlier one only counts for the part after it
    for (let i = 1, end = it.length ? it[0].en : 0; i < it.length; i++) {
      const x = it[i], ov = Math.max(0, Math.round((end - x.st) / 1000));
      if (ov > 0) { x.sec = Math.max(0, x.sec - ov); x.st = Math.min(x.en, end); x.cut = true; }
      end = Math.max(end, x.en);
    }
    for (let i = it.length - 1; i >= 0; i--) if (it[i].cut && it[i].sec < 30) it.splice(i, 1); // only a copy that overlaps is dropped; a fresh timer (even 5 seconds old) counts at once
    const ems = sessList.filter((s) => s.emergency).map((s) => s.start);
    if (tmLive && tmLive.emergency) ems.push(tmLive.startWall);
    const rcat = new Set(live(data.categories).filter((c) => c.earn && c.earn.pts > 0 && c.kind === 'neutral').map((c) => c.id));
    const isMed = (s) => kindOf(s.type) === 'neutral' && isMeditation(s); // v164: a meditation is a free break like a meal or a shower
    const isWo = (s) => (kindOf(s.type) === 'neutral' && isWorkout(s)) || (kindOf(s.type) === 'break' && !!s.active); // v107: the Active break from the break picker is a workout too: a workout (not the 10 minute active break): up to an hour of it is free between rounds
    const rts = sessList.filter((s) => (rcat.has(s.type) || isWo(s) || isMed(s)) && !s.emergency && s.seconds >= (isWo(s) ? 300 : 60)).map((s) => ({ t0: s.start, sec: s.seconds, w: isWo(s), ty: s.type }));
    if (tmLive && (rcat.has(tmLive.type) || isWo(tmLive) || isMed(tmLive)) && !tmLive.emergency && elapsedMs(tmLive) >= 60000) rts.push({ t0: tmLive.startWall, sec: Math.round(elapsedMs(tmLive) / 1000), w: isWo(tmLive), ty: tmLive.type }); // a shower, meal or workout that is running right now counts too
    rts.sort((a, b) => a.t0 - b.t0); // two logged breaks of the same kind at the same time count once
    for (let i = 1, end = rts.length ? rts[0].t0 + rts[0].sec * 1000 : 0; i < rts.length; i++) { const x = rts[i], ov = Math.max(0, Math.round((end - x.t0) / 1000)); if (ov > 0) { x.t0 += ov * 1000; x.sec = Math.max(0, x.sec - ov); } end = Math.max(end, x.t0 + x.sec * 1000); }
    for (let i = rts.length - 1; i >= 0; i--) if (rts[i].sec < 1) rts.splice(i, 1);
    const rtFree = (list) => Math.min(ROUND_EM_MAX, list.filter((r) => !r.w).reduce((n, r) => n + r.sec, 0)) + Math.min(ROUND_WORK_FREE, list.filter((r) => r.w).reduce((n, r) => n + r.sec, 0));
    const crs = live(data.redemptions).filter((r) => r.chainRestore).map((r) => r.after), cbAt = (l) => crs.some((c) => Math.abs(c - l) <= 120000);
    // v125: every logged break between two study sessions is added up in one tally. An emergency break, a meal, a shower or a workout are each free up to their own limit
    // and different kinds add up; the first 5 minutes of every stretch of time that was not logged are forgiven; only the rest comes out of the bank.
    const emItems = sessList.filter((s) => s.emergency && s.seconds >= 60).map((s) => ({ t0: s.start, e: s.start + (s.seconds + (s.pausedSec || 0)) * 1000, sec: s.seconds, kd: 'em', ty: 'em' }));
    if (tmLive && tmLive.emergency && elapsedMs(tmLive) >= 60000) emItems.push({ t0: tmLive.startWall, e: Date.now(), sec: Math.round(elapsedMs(tmLive) / 1000), kd: 'em', ty: 'em' });
    const brkItems = emItems.concat(rts.map((r) => ({ t0: r.t0, e: r.t0 + r.sec * 1000, sec: r.sec, kd: r.w ? 'wo' : 'rt', ty: r.w ? 'wo' : r.ty })));
    function cover(lastMs, endMs, emLeft) {
      const its = brkItems.filter((x) => x.t0 >= lastMs - 120000 && x.t0 < endMs).sort((a, b) => a.t0 - b.t0);
      let nEm = 0, free = 0, forgive = 0, inner = 0, n = 0, cur = lastMs, covEnd = 0, ei = 0; const by = {};
      its.forEach((x) => {
        if (x.kd === 'em' && nEm >= emLeft) return;
        const key = x.kd === 'em' ? 'em' + (ei++) : x.ty, cap = x.kd === 'wo' ? ROUND_WORK_FREE : ROUND_EM_MAX; // each emergency break has its own 35 minutes; a meal, a shower, a workout each have a pool of their own
        const s0 = Math.max(x.t0, covEnd); covEnd = Math.max(covEnd, x.e); // breaks that overlap are counted once
        const part = Math.max(0, Math.min((x.e - s0) / 1000, x.sec, cap - (by[key] || 0)));
        if (x.kd === 'em') nEm++;
        n++; if (part <= 0) return;
        by[key] = (by[key] || 0) + part; free += part;
        const fs = Math.max(s0, cur); // the free part is the start of the break; whatever is over its limit is time away like any other
        if (fs > cur) { const g = (fs - cur) / 1000, f = Math.min(g, BANK_GRACE); forgive += f; inner += f; }
        cur = Math.max(cur, fs + part * 1000);
      });
      const trail = Math.max(0, (endMs - cur) / 1000);
      return { n, nEm, free, forgive: forgive + Math.min(trail, BANK_GRACE), inner, cur, trail };
    }
    let cv0 = null, parts = [], k = 1, acc = 0, last = null, closed = null, emN = 0, maxK = 1, doneN = 0, bank = 0, rstart = null; const events = [], log = [];
    const rowRound = (how, pts, en) => log.push({ t: 'round', ms: en === undefined ? last : en, k, st: rstart !== null ? rstart : last, en: en === undefined ? last : en, min: acc, how, pts: pts === undefined ? roundPts(k) : pts });
    const cleans = []; let dirty = false; // v140: a round with no pause in it
    const reset = () => { k = 1; acc = 0; bank = 0; emN = 0; parts = []; rstart = null; dirty = false; };
    it.forEach((x) => {
      closed = null;
      if (last !== null) {
        const gap = (x.st - last) / 1000, inGap = (t0) => t0 >= last - 120000 && t0 < x.st;
        if (gap >= ROUND_BRK) {
          const allow = allowSec(bank);
          const nIn = ems.filter(inGap).length, nEm = Math.min(Math.max(nIn, x.eb ? 1 : 0), ROUND_EM_N - emN); // emergency breaks taken in this gap (two in a row count as two)
          const em = nEm >= 1 && gap <= (nIn ? nEm * emGap(emN) : emMax(emN));
          const rtIn = em ? [] : rts.filter((r) => inGap(r.t0)), rtSec = rtFree(rtIn);
          const rt = rtIn.some((r) => !r.w) && gap <= ROUND_EM_MAX; // a logged shower or meal: its own allowance, the bank is not touched
          const eff = rtIn.length ? Math.max(0, gap - rtSec) : gap; // a meal plus a break after it: the meal is free, only the rest is a break
          const cb = !em && !rt && k >= 2 && gap <= CHAIN_WIN && cbAt(last);
          if (em) emN += nEm;
          else if (rt) { /* free */ }
          else if (eff < ROUND_BRK) { /* what is left after the meal or shower is too short to count */ }
          else if (eff <= allow || cb) bank = Math.max(0, bank - eff);
          else if (k >= 2 && (cv0 = cover(last, x.st, ROUND_EM_N - emN)).n >= 1 && Math.max(0, gap - cv0.free - cv0.forgive) <= allow) { const unc = Math.max(0, gap - cv0.free - cv0.forgive); emN += cv0.nEm; if (unc >= ROUND_BRK) bank = Math.max(0, bank - unc); }
          else { if (k >= 2) { log.push({ t: 'end', k: k - 1, why: 'late', last, at: x.st, gapMin: Math.round(eff / 60), lim: Math.round(allow / 60), restorable: gap <= CHAIN_WIN, ms: x.st }); } reset(); }
        }
      }
      maxK = Math.max(maxK, k);
      if (rstart === null) rstart = x.st;
      if (x.pz) dirty = true;
      last = last === null ? x.en : Math.max(last, x.en); parts.push({ st: x.st, sec: x.sec, eb: x.eb });
      let left = x.sec; // minutes flow into the current round and spill into the next one
      const scale = x.sec > 0 ? (x.en - x.st) / (x.sec * 1000) : 1;
      while (acc + left >= ROUND_SEC) {
        left -= ROUND_SEC - acc; acc = ROUND_SEC; const p = roundPts(k);
        const endMs = Math.min(x.en, Math.round(x.st + (x.sec - left) * 1000 * scale));
        if (p && !(day && x.d <= CARRY_AFTER)) events.push({ k, pts: p, t: endMs });
        if (!dirty && !(day && x.d <= CARRY_AFTER)) cleans.push({ k, t: endMs });
        rowRound('done', undefined, endMs); doneN++; bank = Math.min(BANK_MAX, bank + BANK_PER); k++; acc = 0; parts = []; rstart = endMs; maxK = Math.max(maxK, k); dirty = left > 0 && !!x.pz;
      }
      acc += left;
      if (x.last && acc >= ROUND_SEC / 2) { // last round: at least half an hour of it, topic finished. Pays in proportion to the time
        const p = Math.round(roundPts(k) * Math.min(1, acc / ROUND_SEC)); if (p && !(day && x.d <= CARRY_AFTER)) events.push({ k, pts: p, last: true, t: last });
        if (cbAt(last)) { rowRound('last', p); k++; acc = 0; parts = []; rstart = null; dirty = false; bank = Math.min(BANK_MAX, bank + BANK_PER); }
        else { closed = { k, pts: p, sec: acc }; rowRound('last', p); reset(); }
      }
    });
    let late = null, bankLeft = bank, emSec = 0, safeAt = null, cvL = null;
    if (last !== null && !(tmLive && kindOf(tmLive.type) === 'study') && !(day && day !== ptTodayKey())) {
      const away = (Date.now() - last) / 1000, allowNow = allowSec(bank);
      const rtIn = rts.filter((r) => r.t0 >= last - 120000), awayX = rtIn.length ? Math.max(0, away - rtFree(rtIn)) : away; // time away without the meal or shower
      const rtNow = rtIn.some((r) => !r.w) && away <= ROUND_EM_MAX, cbNow = k >= 2 && away <= CHAIN_WIN && cbAt(last), emRun = emNowTest(ems, last);
      const canEm = emN < ROUND_EM_N && away <= emMax(emN);
      bankLeft = rtNow || ems.some((t0) => t0 >= last - 120000) || awayX < ROUND_BRK ? bank : Math.max(0, bank - awayX); // same as when you come back: a break of 8+ minutes comes out of the bank in full // a shower, meal or emergency break does not use the bank
      const nRun = Math.min(ems.filter((t0) => t0 >= last - 120000).length, ROUND_EM_N - emN);
      if (nRun >= 1 && emRun && away <= nRun * emGap(emN)) { emSec = nRun * emGap(emN); emN += nRun; }
      else if (k >= 2 && awayX >= ROUND_BRK && awayX > allowNow && !rtNow && !cbNow && (cvL = cover(last, Date.now(), ROUND_EM_N - emN)).n >= 1 && Math.max(0, away - cvL.free - cvL.forgive) <= allowNow) {
        const unc = Math.max(0, away - cvL.free - cvL.forgive); emN += cvL.nEm; bankLeft = unc >= ROUND_BRK ? Math.max(0, bank - unc) : bank;
        // the deadline, counting the 5 minute grace after the last logged break
        safeAt = cvL.cur + (BANK_GRACE + Math.max(0, allowNow - Math.max(0, (cvL.cur - last) / 1000 - cvL.free - cvL.inner))) * 1000;
      }
      else if (awayX >= ROUND_BRK && awayX > allowNow && !rtNow && !cbNow) {
        if (k >= 2) {
          log.push({ t: 'end', k: k - 1, why: 'late', last, at: Date.now(), gapMin: Math.round(awayX / 60), lim: Math.round(allowNow / 60), restorable: awayX <= CHAIN_WIN, now: true, ms: Date.now() });
          if (awayX <= CHAIN_WIN) late = { k: k - 1, acc, last, canEm, canBuy: true, gapMin: Math.round(awayX / 60), lim: Math.round(allowNow / 60) };
        }
        reset(); bankLeft = 0;
      }
    }
    if (day) { const on = (ms) => ms === undefined || ptKeyT(ms, ymd(new Date(ms))) === day; /* v174: night-aware */ for (let i = log.length - 1; i >= 0; i--) if (!on(log[i].ms)) log.splice(i, 1); for (let i = events.length - 1; i >= 0; i--) if (!on(events[i].t)) events.splice(i, 1); }
    return { k, acc, events, cleans, parts, log, maxK, doneN, paid: false, lastEn: last, late, done: false, closed, emUsed: emN >= ROUND_EM_N, emN, emSec, emActive: !!(tmLive && tmLive.emergency), bank, bankLeft, allow: allowSec(bank), bankOn: true, safeAt, dirty };
  }
  // routine logging: small rewards for categories that have "earn" set (meals, shower...), capped per day
  function routineInfo(sessList, tmLive) {
    const tmSec = tmLive ? Math.round(elapsedMs(tmLive) / 1000) : 0;
    return live(data.categories).filter((c) => c.earn && c.earn.pts > 0 && c.kind === 'neutral').map((c) => {
      const min = (c.earn.min || 0) * 60, have = sessList.filter((x) => x.type === c.id && x.seconds >= min).length + (tmLive && tmLive.type === c.id && tmSec >= min ? 1 : 0);
      return { c, n: Math.min(have, c.earn.max || 1), max: c.earn.max || 1 };
    });
  }
  const SUBJ_GRACE = 180, subjNeed = (v) => v.subjMin >= 10 ? v.subjMin * 60 - SUBJ_GRACE : v.subjMin * 60; // a subject within 3 minutes of its target still counts
  const emSecOf = (r) => r.emSec || emMax(Math.max(0, r.emN - 1)); // how long after your last study an emergency break (or two in a row) keeps the chain
  const roundNow = () => { const t = ptTodayKey(); return roundsOfDay(t, live(data.sessions).filter((s) => ptKey(s) === t), data.timer); };
  const hhmm = (ms) => new Date(ms).toTimeString().slice(0, 5);
  const rndText = () => {
    const r = roundNow(), t = data.timer;
    if (r.closed) return `Last round done · +${r.closed.pts}`;
    if (r.emActive) return r.lastEn ? `Emergency break · chain safe · back by ${hhmm(r.lastEn + emSecOf(r) * 1000)}` : 'Emergency break · chain safe';
    if (r.bankOn) { const b = `Round ${r.k} · ${Math.floor(r.acc / 60)}/60 min${r.bankLeft ? ` · bank ${Math.floor(r.bankLeft / 60)}m` : ''}`; return r.k >= 2 && r.lastEn && t && !isStudyTimer(t) ? `${b} · back by ${hhmm(r.safeAt || (r.lastEn + retWin(t, r) * 1000))}` : b; }
    const base = r.done ? `Round ${r.k} · break due · ${short(r.acc)}` : `Round ${r.k} · ${Math.floor(r.acc / 60)}/60 min`;
    if (r.done && r.lastEn && t && !isStudyTimer(t)) return `${base} · back by ${hhmm(r.lastEn + retWin(t) * 1000)}`;
    return base;
  };
  function restoreChain(after, k, gapMin, lim) {
    const pts = computePoints(), price = restorePrice(k, gapMin, lim), td = todayStr();
    if (restoreFull()) { toast(`You have used all ${ptv().restoreMax} chain restores for today`); return false; }
    if (pts.debt > 0) { toast(`Repay your loan first (you owe ${pts.debt})`); return false; }
    if (pts.A < price) { toast(`You need ${price} points to restore the chain (you have ${pts.A})`); return false; }
    data.redemptions.push(touch({ id: uid(), rewardId: 'chain', name: `Chain restore (Round ${k})`, cost: price, date: td, chainRestore: true, after, k, gapMin }));
    ptLog(`Chain restored for ${price} points (Round ${k})`);
    persist(true); render(); toast(`Chain restored for ${price} points. You are on Round ${k + 1}`);
    return true;
  }
  function lateAsk(l) {
    const price = restorePrice(l.k, l.gapMin, l.lim), td = todayStr(), A = computePoints().A;
    const canBuy = l.canBuy && !restoreFull() && A >= price, btns = [{ label: 'No, reset my chain' }];
    if (canBuy) btns.push({ label: `Restore chain · ${price} pts`, cls: l.canEm ? '' : 'primary', fn: () => restoreChain(l.last, l.k, l.gapMin, l.lim) });
    if (l.canEm) btns.push({ label: 'Yes, emergency (free)', cls: 'primary', fn: () => { if (data.timer) { data.timer.emBefore = true; data.timerUpdatedAt = Date.now(); persist(true); render(); toast('Emergency break used. Chain kept.'); } } });
    const why = l.canEm ? `If it was a shower, meal or something urgent, use one of your <b>emergency breaks</b> (free) and keep the chain.` : 'An emergency break cannot cover this much time.';
    const buy = l.canBuy ? (restoreFull() ? ` You have used all ${ptv().restoreMax} chain restores for today.` : A < price ? ` Restoring it costs ${price} points (you have ${A}).` : ` Or pay <b>${price} points</b> to restore it.`) : '';
    choiceModal(l.canEm ? 'Was that an emergency break?' : 'Chain at risk', `<p style="line-height:1.55">You came back after more than ${l.lim || 15} minutes, so your chain (Round ${l.k}) would reset. ${why}${buy}</p>`, btns);
  }
  const chainOpen = () => { try { return localStorage.getItem('st-chain-open') !== '0'; } catch (e) { return true; } };
  function chainStats() {
    const by = {}; live(data.sessions).forEach((x) => { if (kindOf(x.type) === 'study') (by[x.date] = by[x.date] || []).push(x); });
    const today = todayStr(), wk = addDays(today, -6), f14 = addDays(today, -13); let best = 1, bestWk = 1, n = 0, tot = 0;
    Object.keys(by).forEach((d) => { if (d > today) return; const r = d === today ? roundNow() : roundsOfDay(d, by[d], null); best = Math.max(best, r.maxK); if (d >= wk) bestWk = Math.max(bestWk, r.maxK); if (d >= f14) { n++; tot += r.doneN; } });
    return { best, bestWk, avg: n ? tot / n : 0 };
  }
  // v90: the live part of the chain card (round progress, rewards ahead, bank, back-by countdown). Refreshed every second by tick().
  function chainLiveHtml() {
    const r = roundNow(), t = data.timer; if (!r.bankOn) return '';
    const mins = Math.floor(r.acc / 60), left = Math.max(0, 60 - mins), studying = !!(t && isStudyTimer(t) && t.startedAt);
    const fin = studying ? ` · done ~${hhmm(Date.now() + (ROUND_SEC - r.acc) * 1000)}` : '';
    const bm = Math.floor(r.bankLeft / 60), emLeft = ROUND_EM_N - r.emN, p0 = roundPts(r.k), p1 = roundPts(r.k + 1);
    let back = '';
    const onBrk = t && (t.roundBreak || t.emergency);
    if (r.lastEn && (onBrk || (!t && r.k >= 2))) {
      const dl = r.lastEn + (t && t.emergency ? emSecOf(r) : retWin(t, r)) * 1000, mleft = Math.ceil((dl - Date.now()) / 60000);
      back = mleft > 0 ? `<div class="chb-back"><span>${onBrk ? '☕ On break' : '🚶 Away'} · back by <b>${hhmm(dl)}</b></span><b>${mleft} min left</b></div>` : `<div class="chb-back late"><span>⚠ Chain at risk · you are past ${hhmm(dl)}</span></div>`;
    }
    return `<div class="chb-top"><div class="chb-badge">R${r.k}</div><div class="chb-pr"><div class="chb-r"><b>${mins} of 60 min</b><span>${left} left${fin}</span></div><div class="ch-bar"><i style="width:${Math.min(100, r.acc / ROUND_SEC * 100)}%"></i></div></div></div>
      <div class="chb-tiles">
        <div class="chb-t ok"><span>Bank</span><b>${bm} min</b><small>of ${BANK_MAX / 60} max</small></div>
        <div class="chb-t ${emLeft ? '' : 'out'}"><span>Emergency</span><b>${emLeft} left</b><small>30 min each</small></div>
        <div class="chb-t"><span>Round pays</span><b>${p0 ? '+' + p0 : '–'}</b><small>${p1 ? 'then +' + p1 : ''}</small></div>
      </div>${back}`;
  }
  function nextLootInfo(r) {
    let k = Math.max(4, r.k); if (k % 2) k++;
    if (r.k === k && r.acc >= ROUND_SEC) k += 2; // this round's loot is already won
    return { k, mins: Math.max(0, Math.ceil((Math.max(0, ROUND_SEC - r.acc) + (k - r.k) * ROUND_SEC) / 60)) };
  }
  function nextLootHtml(r) { // v118: when the next chain loot arrives
    const { k, mins } = nextLootInfo(r), tx = mins >= 60 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m` : `${mins} min`;
    return `<div class="note ch-loot">🎁 Next loot: Round ${k} · ${tx} of study to go · then every 2 rounds</div>`;
  }
  let chainLogAt = 0;
  function chainLogRefresh() { // the clock keeps the list of rounds in step with the live round
    const lg = document.querySelector('.chb-log'); if (!lg || Date.now() - chainLogAt < 4000) return; chainLogAt = Date.now();
    const r = roundNow(), key = r.log.map((e) => e.t + e.k + (e.en || e.last || '')).join('|');
    if (lg.dataset.key === key) return; lg.dataset.key = key; lg.dataset.n = String(r.log.length);
    lg.hidden = !r.log.length; lg.querySelector('summary').textContent = `Today's rounds (${r.log.filter((e) => e.t === 'round').length})`; lg.querySelector('.ch-tl').innerHTML = chainRowsHtml(r);
  }
  function chainRowsHtml(r) { // v168: the list under the chain card (also refreshed by the clock)
    const td = ptTodayKey();
    const how = { late: 'chain ended', break: 'break', emergency: 'emergency break', skip: 'break skipped', routine: 'shower / meal', restored: 'chain restored', last: 'last round', done: 'hour done' };
    const kSeen = {}, prizes = live(data.redemptions).filter((x) => x.chainPrize);
    const lootOf = (e) => { // v146: the chain loot dropped at this round
      const n = kSeen[e.k] = (kSeen[e.k] || 0) + 1;
      const x = prizes.find((p) => p.prizeKey === `${td}:${e.k}:${n - 1}`) || prizes.find((p) => p.chainPrize === e.k && (p.updatedAt || 0) >= e.st - 60000 && (p.updatedAt || 0) <= e.en + 600000);
      if (!x || x.noPrize) return '';
      const nm = x.lootName || String(x.name || '').replace(/ \(chain prize\)$/, '');
      return ` · 🎁 ${esc(nm)}${x.rar && x.rar !== 'common' ? ` (${esc(x.rar)})` : ''}${x.sold ? ' (sold)' : x.pending ? '' : ' ✓'}`;
    };
    const rows = r.log.map((e) => e.t === 'round'
      ? `<div class="d">Round ${e.k} · ${short(e.min)}${e.pts ? ` · +${e.pts}` : ''}${lootOf(e)}<small>${hhmm(e.st)}–${hhmm(e.en)} · ${how[e.how] || 'break'}</small></div>`
      : `<div class="x">Chain ended · ${e.why === 'mid' ? `away ${e.gapMin} min in the middle of Round ${e.k}` : `back ${e.gapMin} min late (limit ${e.lim || 15})`}<small>${hhmm(e.last)} · Round ${e.k} lost${e.restorable ? ' · you can restore it' : ''}</small></div>`).join('');
    return rows;
  }
  function chainCardHtml(pts) {
    const r = roundNow(), t = data.timer, open = chainOpen(), st = chainStats();
    const rows = chainRowsHtml(r);
    let sub;
    if (r.emActive) sub = r.lastEn ? `Emergency break · back by ${hhmm(r.lastEn + emSecOf(r) * 1000)}` : 'Emergency break';
    else if (t && t.roundBreak) sub = r.lastEn ? `On break · back by ${hhmm(r.safeAt || (r.lastEn + retWin(t, r) * 1000))}` : 'On break';
    else if (t && isStudyTimer(t)) sub = r.bankOn ? `Studying now${r.bank ? ` · bank ${Math.floor(r.bank / 60)} min` : ''}` : r.done ? 'Studying · break due' : 'Studying now';
    else if (r.bankOn && r.k >= 2 && r.lastEn) { const dl = r.safeAt || (r.lastEn + r.allow * 1000); sub = Date.now() < dl ? `🔒 Chain safe until ${hhmm(dl)}` : 'Chain ended'; }
    else if (r.done && r.lastEn) { const dl = r.lastEn + ROUND_RET * 1000; sub = Date.now() < dl ? `Break due · back by ${hhmm(dl)} to keep your chain` : 'Chain ended'; }
    else sub = r.lastEn ? `Last study ended ${hhmm(r.lastEn)}` : 'Study 60 minutes to start your chain';
    const nowRow = `<div class="n">Round ${r.k} · ${r.done && !r.bankOn ? 'hour done' : Math.floor(r.acc / 60) + '/60 min'}<small>${sub}</small></div>`;
    const dots = Array.from({ length: ROUND_EM_N }, (_, i) => `<b class="${i < r.emN ? 'off' : ''}"></b>`).join('');
    const lastLog = r.log[r.log.length - 1], closedRow = lastLog && lastLog.t === 'round' && lastLog.how === 'last' ? lastLog : null, endRow = lastLog && lastLog.t === 'end' && lastLog.restorable ? lastLog : null; // only the chain that ended most recently can be restored; once you have studied again, an older loss is history
    let box = '';
    if (endRow) {
      const price = restorePrice(endRow.k, endRow.gapMin, endRow.lim);
      if (restoreFull()) box = `<div class="ch-buy off"><span class="note">All ${ptv().restoreMax} chain restores used today</span></div>`;
      else if (pts.A < price) box = `<div class="ch-buy off"><span><b>Restore Round ${endRow.k}</b><br><span class="note">Costs ${price} points · you have ${pts.A}</span></span></div>`;
      else box = `<div class="ch-buy"><span><b>Restore Round ${endRow.k}</b><br><span class="note">Back ${endRow.gapMin >= 120 ? Math.round(endRow.gapMin / 6) / 10 + ' h' : endRow.gapMin + ' min'} late · restore until ${hhmm(endRow.last + CHAIN_WIN * 1000)}</span></span><button class="btn sm" data-action="chain-restore" data-after="${endRow.last}" data-k="${endRow.k}" data-gap="${endRow.gapMin}" data-lim="${endRow.lim === undefined ? 15 : endRow.lim}">Restore · ${price} pts</button></div>`;
    }
    if (!endRow && closedRow) { // you closed the chain yourself with Last round: it can be bought back too
      const price = restorePrice(closedRow.k, 0, -1000);
      if (restoreFull()) box = `<div class="ch-buy off"><span class="note">All ${ptv().restoreMax} chain restores used today</span></div>`;
      else if (pts.A < price) box = `<div class="ch-buy off"><span><b>Reopen the chain</b><br><span class="note">Costs ${price} points · you have ${pts.A}</span></span></div>`;
      else box = `<div class="ch-buy"><span><b>Reopen the chain</b><br><span class="note">You closed it after Round ${closedRow.k} · keep going to Round ${closedRow.k + 1}</span></span><button class="btn sm" data-action="chain-restore" data-after="${closedRow.en}" data-k="${closedRow.k}" data-gap="0" data-lim="-1000">Reopen · ${price} pts</button></div>`;
    }
    const btns = [];
    if (t && (t.roundBreak || t.emergency)) btns.push('<button class="btn sm primary" data-action="back-study">Back to studying</button>');
    if (t && isStudyTimer(t) && !t.roundBreak && !t.emergency) btns.push(`<button class="btn sm" data-action="break-now">☕ ${r.bankOn ? 'Take a break' : 'Break now'}</button>`);
    if (t && t.roundBreak && !t.emergency) btns.push('<button class="btn sm" data-action="break-change">☕ Take a break</button>');
    if (emergencyOk()) btns.push(`<button class="btn sm" data-action="emergency">🚿 ${emLabel()}</button>`);
    if (t && isStudyTimer(t) && lastRoundOk()) btns.push('<button class="btn sm" data-action="last-round">🏁 Last round</button>');
    const earned = r.events.reduce((n, e) => n + e.pts, 0);
    const rowsOk = r.log.length;
    if (r.bankOn) return `<div class="ch-card chb">
      <div class="ch-h" data-action="chain-fold" role="button" tabindex="0"><span>Focus chain</span><small>${earned ? `+${earned} today · ` : ''}${r.maxK >= st.best && st.best >= 3 ? '🏆 ' : ''}best ${st.best} · week ${st.bestWk} · ${st.avg.toFixed(1)}/day ${open ? '▾' : '▸'}</small></div>
      ${open ? `<div id="ch-live">${chainLiveHtml()}</div>
      ${(t && (t.roundBreak || t.emergency)) || (!t && r.k >= 2 && r.lastEn && Date.now() < r.lastEn + r.allow * 1000) ? '' : `<div class="note chb-sub">${sub}</div>`}
      ${nextLootHtml(r)}
      ${box}${btns.length ? `<div class="ch-acts">${btns.join('')}</div>` : ''}
      <details class="chb-log" data-n="${r.log.length}" ${rowsOk ? '' : 'hidden'}><summary>Today's rounds (${r.log.filter((e) => e.t === 'round').length})</summary><div class="ch-tl">${rows}</div></details>`
      : `<div class="note ch-sum" style="margin-top:6px"><b>Round ${r.k} · ${Math.floor(r.acc / 60)}/60 min</b> · bank ${Math.floor(r.bankLeft / 60)}m · ${ROUND_EM_N - r.emN} emergency left<br>${sub}</div>`}
    </div>`;
    return `<div class="ch-card">
      <div class="ch-h" data-action="chain-fold" role="button" tabindex="0"><span>Focus chain · Round ${r.k}</span><small>${earned ? `+${earned} today · ` : ''}${open ? '▾ hide' : '▸ show'}</small></div>
      ${open ? `<div class="ch-tl">${rows}${nowRow}</div>
      <div class="ch-stats"><div><b>${st.best}</b><span>best chain ever</span></div><div><b>${st.bestWk}</b><span>best this week</span></div><div><b>${st.avg.toFixed(1)}</b><span>avg rounds / day</span></div></div>
      ${r.bankOn ? `<div id="ch-live">${chainLiveHtml()}</div>` : ''}
      <div class="ch-em"><span class="note">Emergency breaks left: <b>${ROUND_EM_N - r.emN} of ${ROUND_EM_N}</b> (30 min each)</span><span class="ch-dots">${dots}</span></div>
      ${box}${btns.length ? `<div class="ch-acts">${btns.join('')}</div>` : ''}` : `<div class="note ch-sum" style="margin-top:6px">${r.bankOn ? `<b>Round ${r.k} · ${Math.floor(r.acc / 60)}/60 min</b> · bank ${Math.floor(r.bankLeft / 60)}m · ${ROUND_EM_N - r.emN} emergency left<br>` : ''}${sub}</div>`}
    </div>`;
  }
  function rndInfo() {
    const r = roundNow();
    if (!r.parts.length) { toast('No study in this round yet'); return; }
    const rows = r.parts.map((p) => `<li>${hhmm(p.st)} · ${short(p.sec)}${p.eb ? ' · after an emergency break' : ''}</li>`).join('');
    choiceModal(`Round ${r.k}`, `<p style="line-height:1.55;margin-bottom:6px"><b>${short(r.acc)}</b> studied in this round.</p><ul style="padding-left:18px;line-height:1.6">${rows}</ul>
      <p class="note" style="margin-top:8px">${r.lastEn ? `Last study ended ${hhmm(r.lastEn)}. ` : ''}${r.bankOn ? `Break bank: ${Math.floor(r.bankLeft / 60)} min. ` : ''}Emergency breaks used in this chain: ${r.emN} of ${ROUND_EM_N}.</p>`, [{ label: 'Close', cls: 'primary' }]);
  }
  const lastToday = () => { const t = todayStr(); return live(data.sessions).some((x) => x.date === t && x.lastRound && kindOf(x.type) === 'study') || !!(data.timer && data.timer.lastRound); };
  const lastRoundOk = () => { const r = roundNow(); return !r.closed && r.acc >= ROUND_SEC / 2 && !lastToday(); };
  function lastRoundModal(sid) {
    const rs = roundNow(), t = data.timer;
    if (rs.acc < ROUND_SEC / 2) { toast('A last round needs at least 30 minutes of study in the round'); return; }
    if (lastToday()) { toast('You have already ended your rounds today'); return; }
    const frac = Math.min(1, rs.acc / ROUND_SEC), p = Math.round(roundPts(rs.k) * frac);
    const s0 = sid ? data.sessions.find((x) => x.id === sid) : null, bid = t ? t.blockId : s0 && s0.blockId, bdate = t ? t.planDate : s0 && s0.planDate;
    const blk = bid && bdate ? resolvePlan(bdate).blocks.find((x) => x.id === bid) : null;
    const doneAlready = !!(blk && (resolvePlan(bdate).completed || []).includes(bid)) || !!(blk && blockActual(bdate, bid) >= blockDur(blk) * 60 * 0.9);
    openModal('End today’s rounds?', `
      <p style="line-height:1.55;margin-bottom:8px">Round <b>${rs.k}</b>: <b>${short(rs.acc)}</b> of 1h (${Math.round(frac * 100)}%).</p>
      <p style="line-height:1.55;margin-bottom:10px">${p ? `You get <b>+${p}</b> now` : 'Round 1 has no reward, so this only ends the chain'}${frac < 1 && p ? ` (${Math.round(frac * 100)}% of ${roundPts(rs.k)})` : ''}. No break needed. The chain ends for today, and studying again starts a new chain at Round 1.</p>
      <label class="chk"><input type="checkbox" id="lr-done" ${doneAlready ? 'checked' : ''}> This topic is complete${blk ? ` (${esc(blk.topic)})` : ''}</label>`, () => {
      if (!$('#lr-done').checked) { toast('Tick that the topic is complete to end the chain'); return false; }
      if (bid && bdate) markBlockDone(bdate, bid, true);
      if (t) { t.lastRound = true; data.timerUpdatedAt = Date.now(); stopTimer(true); }
      else if (s0) { s0.lastRound = true; touch(s0); persist(true); render(); toast(p ? `Last round done: +${p}` : 'Rounds ended for today'); }
    }, 'End chain & claim');
  }
  // emergency break: 30 minutes (+5 grace), once per chain, named by you (shower, meal...). It does not break the chain or lose the round's progress.
  const emergencyOk = () => { const r = roundNow(); return !r.closed && !r.emUsed && !r.emActive && (r.acc > 0 || r.k > 1) && !(data.timer && !isStudyTimer(data.timer)); };
  function emergencyModal() {
    if (!emergencyOk()) { toast('You have used all 3 emergency breaks in this chain'); return; }
    const cats = live(data.categories).filter((c) => c.earn && c.earn.pts > 0 && c.kind === 'neutral');
    const opts = [...cats.map((c) => ({ v: c.id, l: c.name })), { v: '', l: 'Something else' }];
    openModal('Emergency break', `
      <p style="line-height:1.55;margin-bottom:12px">Take up to <b>${emLen(roundNow().emN) / 60} minutes</b> (plus 5 minutes of grace). Your round progress and your chain are kept. This is emergency break <b>${roundNow().emN + 1} of ${ROUND_EM_N}</b> in this chain.</p>
      <div class="field"><label>What is it for?</label><div class="em-opts">${opts.map((o, i) => `<label class="em-opt"><input type="radio" name="em-what" value="${esc(o.v)}" ${i === 0 ? 'checked' : ''}><span>${esc(o.l)}</span></label>`).join('')}</div></div>
      <div class="field"><label>Name it (optional)</label><input type="text" id="em-name" maxlength="40" placeholder="e.g. Phone call, Toilet, Family"></div>`, () => {
      const sel = ($('input[name=em-what]:checked') || {}).value || '', c = cats.find((x) => x.id === sel), nm = ($('#em-name').value || '').trim();
      const type = c ? c.id : 'break', topic = nm || (c ? c.name : 'Emergency break');
      if (data.timer) stopTimer(true, { quiet: true });
      startTimer({ type, topic, mode: 'countdown', minutes: emLen(roundNow().emN) / 60, emergency: true });
      render();
    }, 'Start break');
  }
  // skipping a break counts it as taken: the round that was waiting for it is finished and the next one starts
  function skipBreak() {
    const t = data.timer; if (!t || !(t.roundBreak || t.emergency)) return;
    backToStudy(true);
  }
  function takeRoundBreak(opt, len) {
    if (data.timer) stopTimer(true, { quiet: true });
    if (opt && typeof opt === 'object') startTimer({ type: opt.type, topic: opt.topic, mode: 'countdown', minutes: opt.minutes, roundBreak: true }); // a break with an activity (meal, meditation, your own)
    else startTimer({ type: 'break', topic: opt === true ? 'Active break' : 'Break', mode: 'countdown', minutes: len || 10, roundBreak: true, active: opt === true });
    render();
  }
  // ---- break picker: after a round you choose what kind of break you are taking
  const BK_ICONS = [[/medit|mindful|breath|pranayam|dhyan/i, '🧘'], [/meal|breakfast|lunch|dinner|food|snack/i, '🍽️'], [/shower|bath/i, '🚿'], [/nap|sleep/i, '😴'], [/walk|run|jog|stretch|exercise|workout|gym|yoga|sport/i, '🚶'], [/call|phone|family|friend|home/i, '📞'], [/tea|coffee|chai/i, '☕'], [/music|song/i, '🎧'], [/read|book/i, '📖'], [/pray|puja/i, '🙏']];
  const bkIcon = (c) => c.brkIcon || (BK_ICONS.find(([re]) => re.test(c.name || '')) || [0, '🌿'])[1];
  const bkEarn = (c) => !!(c.earn && c.earn.pts > 0);
  const bkFree = (c) => bkEarn(c) || (c.kind === 'neutral' && isMeditation({ type: c.id, topic: '' })); // v164: meditation is a free break too
  const retWin = (t, rs) => { const base = rs && rs.bankOn ? rs.allow : ROUND_RET; if (t && t.roundBreak && t.active && rs && rs.bankOn) return base + Math.min(ROUND_WORK_FREE, t.targetSec || 0); return t && t.roundBreak && t.type !== 'break' && bkFree(cat(t.type)) ? Math.max(ROUND_EM_MAX, base) : base; }; // how long after your last study you may be back: 15 min, or 35 for a break with a rewarded activity (meal, shower...)
  const bkOn = (c) => c.kind === 'neutral' && (c.brk !== undefined ? !!c.brk : bkEarn(c) || isMeditation({ type: c.id, topic: '' }));
  const bkLen = (c) => { // rewarded activities may run up to 30 minutes (the chain allows 35); the others stay within the 15 minute window
    const dflt = /meal|breakfast|lunch|dinner|food/i.test(c.name || '') ? 20 : /shower|bath/i.test(c.name || '') ? 15 : 10;
    return Math.min(bkFree(c) ? 30 : 10, Math.max(5, c.brkMin || dflt, bkEarn(c) ? (c.earn.min || 0) : 0));
  };
  function breakActs() {
    const v = ptv(), td = todayStr(), list = live(data.sessions).filter((x) => x.date === td);
    const nab = list.filter((x) => x.active && x.seconds >= 480).length;
    const acts = [
      { id: 'brk', kind: 'plain', name: 'Break', icon: '☕', len: 10, pts: 0, note: 'Rest, drink some water, check your phone. Anything.' },
      { id: 'act', kind: 'active', name: 'Active break', icon: '🚶', len: 10, pts: v.activeBrk > 0 && nab < v.activeMax ? v.activeBrk : 0, note: 'Stretch, walk or exercise. It counts toward your Move goal.' }];
    live(data.categories).filter(bkOn).forEach((c) => {
      const len = bkLen(c), med = isMeditation({ type: c.id, topic: '' });
      let pts = 0, note = 'No reward. It keeps your chain and tells the app what you did.';
      if (med) { const done = list.filter((x) => skind(x) !== 'study' && skind(x) !== 'sleep' && isMeditation(x)).reduce((n, x) => n + x.seconds, 0) / 60; pts += Math.round(Math.min(len, Math.max(0, v.meditateMax * 30 - done)) * v.meditate30 / 30); note = 'Paid by the minute of meditation. Up to 30 minutes is a free break: your chain is kept and the bank is not used.'; }
      if (bkEarn(c)) { const have = list.filter((x) => x.type === c.id && x.seconds >= (c.earn.min || 0) * 60).length; if (have < (c.earn.max || 1) && len >= (c.earn.min || 0)) pts += c.earn.pts; note = `Earns +${c.earn.pts} when it lasts ${c.earn.min || 1}+ minutes${(c.earn.max || 1) > 1 ? ` (up to ${c.earn.max} a day)` : ''}. Up to 30 minutes keeps your chain.`; }
      acts.push({ id: c.id, kind: 'cat', cat: c, name: c.name, icon: bkIcon(c), len, pts, note, long: bkFree(c) });
    });
    return acts;
  }
  function roundDialog(t, early, change) {
    const r = ui.round = ui.round || { snooze: 0, untilStop: null }, rs = roundNow(), acts = breakActs();
    r.snooze = Date.now() + 600000;
    if (!early && soundOn('breakOffer')) ting();
    let sel = 0;
    const bankMin = Math.floor(rs.bank / 60), allowM = Math.round(rs.allow / 60);
    const lens = acts.map((x) => (rs.bankOn && x.kind !== 'cat') ? Math.min(10, Math.max(5, bankMin)) : x.len);
    const title = change ? 'Change your break' : rs.bankOn ? 'Take a break' : early ? `Round ${rs.k}: take the break now?` : `${rs.k === 1 ? '1 hour' : 'Round ' + rs.k} of study done`;
    const nx = roundPts(rs.k + 1);
    const intro = rs.bankOn ? `Break bank: <b>${Math.floor(rs.bank / 60)} min</b>. Be back within <b>${Math.round(rs.allow / 60)} min</b> to keep your chain${rs.k < 2 ? ' (it starts once you finish Round 1)' : ''}. Pick how you want to recharge.` : `You have studied <b>${short(rs.acc)}</b> this round. ${early ? (rs.acc >= ROUND_EARLY ? 'Taking the break now <b>counts it as a full round</b>. ' : 'Taking the break now keeps your minutes if you are back within 15 minutes. ') : ''}${rs.paid ? `It is already paid${roundPts(rs.k) ? ` (+${roundPts(rs.k)})` : ''}. ` : ''}Pick how you want to recharge.`;
    const start = () => {
      const a = acts[sel]; closeModal();
      if (early && !rs.bankOn && data.timer && isStudyTimer(data.timer)) data.timer.earlyBrk = true; // 'break now' before the full hour: the minutes count as the round
      const L = lens[sel];
      if (a.kind === 'plain') takeRoundBreak(false, L); else if (a.kind === 'active') takeRoundBreak(true, L); else takeRoundBreak({ type: a.cat.id, topic: a.cat.name, minutes: L });
    };
    const maxLen = (x) => (x.kind === 'cat' ? 30 : 60);
    // v94: length, what it does to the bank, and one simple timeline
    const bankDet = (a, L, now, end) => {
      const wfree = a.kind === 'active' && L >= 5, free = !!a.long || wfree, shortBrk = L < 8; let cls = 'ok', txt;
      if (wfree) txt = '🆓 free workout · bank not used';
      else if (free) txt = '🆓 bank not used';
      else if (shortBrk) txt = 'bank untouched (under 8 min)';
      else if (L <= bankMin) txt = `🏦 bank ${bankMin} → ${bankMin - L} min`;
      else if (L <= allowM) { cls = 'warn'; txt = `🏦 bank ${bankMin} → 0 · uses ${L - bankMin} min of grace`; }
      else { cls = 'bad'; txt = rs.k >= 2 ? '⚠ chain would end' : 'no chain yet'; if (rs.k < 2) cls = 'ok'; }
      const dlm = now + (wfree ? rs.allow + Math.min(ROUND_WORK_FREE, L * 60) : free ? Math.max(ROUND_EM_MAX, rs.allow) : rs.allow) * 1000, cush = Math.round((dlm - end) / 60000);
      const quick = [5, 10].concat(bankMin >= 5 && bankMin !== 5 && bankMin !== 10 && !free ? [bankMin] : []).filter((q) => q <= maxLen(a));
      return `<div class="bk-len"><button type="button" data-bklen="-5" aria-label="5 minutes shorter">−</button><b>${L} min</b><button type="button" data-bklen="5" aria-label="5 minutes longer">+</button>
          <span class="bk-q">${quick.map((q) => `<button type="button" class="${q === L ? 'on' : ''}" data-bkset="${q}">${q === bankMin && q !== 5 && q !== 10 ? 'All bank · ' + q : q}</button>`).join('')}</span></div>
        <div class="bk-chips"><span>⭐ ${a.pts ? '+' + a.pts + ' points' : 'no reward'}</span><span class="${cls}">${txt}</span></div>
        <div class="bk-tl"><div><i class="a"></i><b>${hhmm(now)}</b>now</div><u class="a"></u><div><i class="a"></i><b>${hhmm(end)}</b>break ends</div><u></u><div><i class="g"></i><b>${hhmm(dlm)}</b>back by</div></div>
        <div class="bk-cush ${cush < 0 ? 'bad' : ''}">${cush > 0 ? `${cush} min of cushion after the break` : cush === 0 ? 'back right when it ends' : 'longer than your allowance'}</div>`;
    };
    const v0 = ptv(), pzBits = [];
    if (v0.pauseFee > 0) pzBits.push(`⏸ A break is not a pause: no fee (pausing costs ${v0.pauseFee} pt${v0.pauseFee === 1 ? '' : 's'} a minute).`);
    if (v0.cleanBonus > 0 && rs.bankOn && rs.dirty !== undefined) pzBits.push(rs.dirty ? '✨ You paused in this round, so it will not earn the clean-round bonus.' : `✨ No pause so far this round: finish it without pausing for +${v0.cleanBonus}.`);
    const pzNote = pzBits.length ? `<div class="bk-pz">${pzBits.map((x) => `<span>${x}</span>`).join('')}</div>` : '';
    const draw = () => {
      const a = acts[sel], L = lens[sel], now = Date.now(), end = now + L * 60000, dl = (rs.lastEn || now) + (rs.bankOn ? (a.kind === 'active' && lens[sel] >= 5 ? rs.allow + Math.min(ROUND_WORK_FREE, lens[sel] * 60) : a.long ? Math.max(ROUND_EM_MAX, rs.allow) : rs.allow) : (a.long ? ROUND_EM_MAX : ROUND_RET)) * 1000;
      const extra = [];
      if (t && !early) extra.push(['keep', 'Keep going: finish this block first']);
      if (t && early) extra.push(['keep', change ? 'Keep this break' : 'Keep studying']);
      if (!early) extra.push(['ask', 'Ask again in 10 min']);
      if (lastRoundOk()) extra.push(['last', 'This is my last round']);
      if (emergencyOk()) extra.push(['em', emLabel(), 'em']);
      $('#modal-root').innerHTML = `
        <div class="overlay" data-action="modal-bg"><div class="modal bk" role="dialog" aria-label="${esc(title)}">
          <h3>${esc(title)}</h3>
          <p class="note bk-intro">${intro}</p>
          ${pzNote}
          <div class="bk-row">${acts.map((x, i) => `<button type="button" class="bk-c ${i === sel ? 'on' : ''}" data-bk="${i}" title="${esc(x.name)}" aria-label="${esc(x.name)}"><span>${esc(x.icon)}</span>${x.pts ? `<i>+${x.pts}</i>` : ''}</button>`).join('')}</div>
          <div class="bk-det">
            <h4>${esc(a.icon)} ${esc(a.name)}</h4>
            <div class="bk-s">${esc(a.note)}</div>
            ${rs.bankOn ? bankDet(a, L, now, end) : `<div class="bk-chips"><span>⏱ ${a.len} min</span><span>⭐ ${a.pts ? '+' + a.pts + ' points' : 'no reward'}</span><span>🔗 chain kept</span></div>
            <div class="bk-tl"><div><i class="a"></i><b>${hhmm(now)}</b>break starts</div><u class="a"></u><div><i class="a"></i><b>${hhmm(end)}</b>break ends</div><u></u><div><i class="g"></i><b>${hhmm(dl)}</b>back by</div><u></u><div><i class="g"></i><b>${nx ? '+' + nx : '–'}</b>round ${rs.k + 1}</div></div>`}
          </div>
          <button type="button" class="btn primary bk-go" data-bkgo="1">Start ${esc(a.kind === 'plain' ? L + ' min break' : a.name.toLowerCase())}${a.kind === 'plain' ? '' : ' · ' + L + ' min'}</button>
          <div class="bk-more">${extra.map(([k, l, c]) => `<button type="button" class="${c || ''}" data-bkx="${k}">${esc(l)}</button>`).join('')}</div>
        </div></div>`;
      $$('[data-bk]').forEach((el) => { el.onclick = () => { sel = +el.dataset.bk; draw(); }; });
      $$('[data-bklen]').forEach((el) => { el.onclick = () => { lens[sel] = Math.min(maxLen(acts[sel]), Math.max(5, lens[sel] + +el.dataset.bklen)); draw(); }; });
      $$('[data-bkset]').forEach((el) => { el.onclick = () => { lens[sel] = Math.min(maxLen(acts[sel]), Math.max(5, +el.dataset.bkset)); draw(); }; });
      $('[data-bkgo]').onclick = start;
      $$('[data-bkx]').forEach((el) => { el.onclick = () => {
        const k = el.dataset.bkx; closeModal();
        if (k === 'keep') { if (!early) r.untilStop = t.id; } else if (k === 'ask') r.snooze = Date.now() + 600000; else if (k === 'last') lastRoundModal(null); else if (k === 'em') emergencyModal();
      }; });
    };
    draw();
  }
  function nextStudyBlock() {
    const d = activePlanDate(), plan = resolvePlan(d), now = Date.now();
    const cand = sortBlocks(plan.blocks).filter((b) => skind(b) === 'study' && !plan.skipped.includes(b.id) && !(plan.completed || []).includes(b.id) && blockActual(d, b.id) < blockDur(b) * 60 * 0.9);
    return { d, b: cand.find((b) => blockTimes(d, b).endMs > now) || cand[0] || null };
  }
  // v148: after a break, continue the topic you left (even if its timetable block has passed) or pick another one
  function backToStudy(skip) {
    const ls = live(data.sessions).filter((x) => skind(x) === 'study' && !x.deleted).sort((x, y) => (y.start + y.seconds * 1000) - (x.start + x.seconds * 1000))[0];
    const go = (spec) => { if (skip && data.timer) data.timer.skipBrk = true; if (data.timer) stopTimer(true, { quiet: true }); startTimer(spec); };
    if (!ls) { go({ type: 'study', topic: '', mode: 'stopwatch', minutes: 0 }); return; }
    const spec = (topic) => ({ type: ls.type, topic, priority: ls.priority || 'medium', mode: 'stopwatch', minutes: 0 });
    const name = ls.topic || defaultLabel(ls.type);
    choiceModal('Back to studying', `<p style="line-height:1.55">Continue with <b>${esc(name)}</b>, or study something else?</p>`, [
      { label: 'Cancel' },
      { label: 'Change topic', fn: () => {
        const topics = live(data.topics).filter((x) => x.type === ls.type);
        openModal('Which topic next?', `<div class="field"><label>Topic</label><input type="text" id="bk-topic" list="bk-list" autocomplete="off" placeholder="Type a topic or pick one"><datalist id="bk-list">${topics.map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist></div>`, () => {
          const topic = ($('#bk-topic').value || '').trim(); if (!topic) { toast('Type a topic'); return false; }
          go(spec(topic));
        }, 'Start');
      } },
      { label: `Continue: ${name.length > 24 ? name.slice(0, 23) + '…' : name}`, cls: 'primary', fn: () => go(spec(ls.topic)) }]);
  }
  function backDialog() {
    const nb = nextStudyBlock();
    const rs0 = roundNow(), dl0 = rs0.lastEn && (rs0.bankOn ? rs0.k >= 2 : rs0.acc >= ROUND_SEC) ? rs0.lastEn + (data.timer && data.timer.emergency ? emSecOf(rs0) : retWin(data.timer, rs0)) * 1000 : 0;
    choiceModal('Break over', `<p style="line-height:1.55">Back to studying to keep your round chain going?${dl0 ? `<br><b>Back by ${hhmm(dl0)}</b> to keep your chain.` : ''}${nb.b ? `<br><span class="note">Next: ${esc(nb.b.topic)} (${nb.b.start}–${nb.b.end})</span>` : ''}</p>`,
      [{ label: 'Not yet' }, { label: 'Back to studying', cls: 'primary', fn: () => backToStudy() }]);
  }
  function roundWatch(t, el) {
    if (syncGate || $('#modal-root').innerHTML) return;
    const r = ui.round = ui.round || { snooze: 0, untilStop: null };
    if (isStudyTimer(t) && t.startedAt) {
      const rn = roundNow();
      if (rn.bankOn) { // v84: no stop at the hour. The round pays at once and the break is banked
        chainClaims(rn);
        if (r.seenN === undefined || r.seenN > rn.doneN) r.seenN = rn.doneN;
        if (rn.doneN > r.seenN) { const k0 = rn.k - 1, p = roundPts(k0); r.seenN = rn.doneN; if (soundOn('roundDone')) ting(); toast(`Round ${k0} done${p ? ` · +${p}` : ''} · ${BANK_PER / 60} min break banked`); }
        return;
      }
      if (Date.now() < r.snooze || r.untilStop === t.id) return;
      if (rn.acc >= ROUND_SEC) roundDialog(t);
    } else if ((t.emergency || t.roundBreak) && t.startedAt && !t.warned3) {
      const rs = roundNow(), dl = rs.lastEn ? rs.lastEn + (t.emergency ? emSecOf(rs) : retWin(t, rs)) * 1000 : 0;
      if (dl && (rs.bankOn ? rs.k >= 2 : rs.acc >= ROUND_SEC) && Date.now() >= dl - 180000 && Date.now() < dl) { t.warned3 = true; persist(true); if (soundOn('chainWarn')) ting(); toast('About 3 minutes left to keep your chain'); }
      if ((t.emergency || t.roundBreak) && t.mode === 'countdown' && el >= t.targetSec && !t.backAsked) { t.backAsked = true; persist(true); if (soundOn('breakEnd')) ting(); backDialog(); }
    } else if ((t.emergency || t.roundBreak) && t.mode === 'countdown' && t.startedAt && el >= t.targetSec && !t.backAsked) {
      t.backAsked = true; persist(true); if (soundOn('breakEnd')) ting(); backDialog();
    }
  }

  const lockKind = (t) => { const k = kindOf(t.type); return k === 'study' || (k !== 'break' && k !== 'sleep' && !!data.settings.lockOther); };
  const focusLocked = () => !!(data && data.timer && data.timer.startedAt && lockKind(data.timer));
  let lockApplied = false;
  function applyFocusLock() {
    const main = $('#main'), side = $('.side'), on = focusLocked();
    $$('.lock-dim').forEach((el) => { el.classList.remove('lock-dim'); el.inert = false; });
    document.body.classList.toggle('focus-lock', on);
    if (on) {
      const keep = $('.timer-live', main);
      if (keep) {
        let node = keep;
        while (node !== main && node.parentElement) {
          const parent = node.parentElement;
          Array.from(parent.children).forEach((sib) => { if (sib !== node) { sib.classList.add('lock-dim'); sib.inert = true; } });
          node = parent;
        }
      }
      side.classList.add('lock-dim'); side.inert = true;
      $$('.mind, .mind-show', main).forEach((el) => { el.classList.remove('lock-dim'); el.inert = false; }); // v111: the note card stays usable while the app is locked
      if (!lockApplied && keep) keep.scrollIntoView({ block: 'center' });
    }
    lockApplied = on;
  }
  function render() {
    skReset(); try { ytAddRewards(); } catch (e) { /* rewards not ready */ }
    try { if (!syncGate) hbBoot(); } catch (e) { /* habits not ready */ }
    refreshGoal();
    if (focusLocked() && ui.page !== 'today') { ui.page = 'today'; ui.date = todayStr(); }
    $$('.nav').forEach((b) => b.classList.toggle('active', b.dataset.page === (ui.page === 'shop' ? 'rewards' : ui.page)));
    try { hbNav(); } catch (e) { /* menu badge is optional */ }
    const main = $('#main');
    const keep = main.scrollTop;
    main.innerHTML = ({ today: pageToday, timetable: pageTimetable, progress: pageProgress, journal: pageJournal, habits: pageHabits, rewards: pageRewards, shop: pageShop, library: pageLibrary }[ui.page] || pageToday)();
    main.scrollTop = keep; try { jrNoteDels(); } catch (e) { /* no journal here */ }
    if (ui.page === 'timetable' && ui.tt.scrollNow) {
      ui.tt.scrollNow = false;
      const target = $('.tb.st-now, .tb.st-upcoming') || $('.tl-now');
      if (target) main.scrollTop = Math.max(0, target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 90);
    }
    if (ui.page === 'library') store.location().then((p) => { const el = $('#loc'); if (el) el.textContent = 'Data file: ' + p; });
    if (ui.page !== 'today') document.title = 'Study Tracker';
    enhanceFold();
    applyFocusLock();
    tick();
  }
  // every card with a heading gets a small fold button; the choice is remembered per card
  function enhanceFold() {
    if (!['progress', 'library', 'timetable', 'today', 'rewards'].includes(ui.page)) return;
    $$('#main .card').forEach((c) => {
      const h = c.firstElementChild;
      if (!h || h.tagName !== 'H2' || c.classList.contains('mind') || c.querySelector('#startcard, .ch-card') || c.dataset.fold) return;
      const label = ((h.childNodes[0] && h.childNodes[0].textContent) || h.textContent || '').trim().slice(0, 40); if (!label) return;
      const key = ui.page + ':' + label; c.dataset.fold = key;
      const b = document.createElement('button'); b.className = 'fold-btn'; b.type = 'button'; b.setAttribute('data-action', 'card-fold'); b.setAttribute('aria-label', 'Collapse or expand this card'); b.title = 'Collapse / expand'; b.textContent = '▾';
      const shut = foldGet(key, false); b.setAttribute('aria-expanded', String(!shut)); h.appendChild(b); if (shut) c.classList.add('folded');
    });
  }

  function applyPreset(p) {
    ui.form = { type: p.type, topic: p.topic || '', priority: p.priority, mode: p.minutes ? 'countdown' : 'stopwatch', minutes: p.minutes || 25 };
  }

  const actions = {
    'blk-toggle': (el) => blkToggle(el.dataset.k),
    'jr-nd': (el) => {
      const ed = $('#journal-ed'); if (!ed) return;
      const sm = ed.querySelectorAll('small')[+el.dataset.i]; if (!sm) return;
      const bq = sm.nextElementSibling, before = ed.innerHTML, meta = sm.textContent;
      sm.remove(); if (bq && bq.tagName === 'BLOCKQUOTE') bq.remove();
      ed.querySelectorAll('blockquote').forEach((q) => { if (!q.textContent.trim()) q.remove(); }); // v186: no empty blue quote left behind
      if (rtEmpty(ed)) { ed.innerHTML = ''; ed.classList.add('empty'); }
      if (data.timer && data.timer.notes) { const i = data.timer.notes.findIndex((n) => n.meta === meta); if (i >= 0) data.timer.notes.splice(i, 1); }
      ed.dispatchEvent(new Event('input', { bubbles: true })); jrNoteDels();
      const ml = document.getElementById('mind-list'); if (ml) ml.innerHTML = mindListHtml();
      toast('Note deleted', () => { ed.innerHTML = before; ed.dispatchEvent(new Event('input', { bubbles: true })); jrNoteDels(); });
    },
    nav: (el) => { ui.page = el.dataset.page; if (ui.page === 'timetable') { ui.tt.date = null; ui.tt.scrollNow = true; } render(); },
    'modal-bg': (el, e) => { if (e.target === el) closeModal(); },
    'modal-close': () => closeModal(),

    'date-prev': () => { ui.date = addDays(ui.date, -1); render(); },
    'date-next': () => { ui.date = addDays(ui.date, 1); render(); },
    'date-today': () => { ui.date = todayStr(); render(); },
    'goto-day': (el) => { ui.date = el.dataset.date; ui.page = 'today'; render(); },

    'set-type': (el) => {
      ui.form.type = el.dataset.v;
      if (kindOf(ui.form.type) === 'break' || kindOf(ui.form.type) === 'sleep') { ui.form.priority = 'low'; }
      syncStartCard();
    },
    'set-mode': (el) => { ui.form.mode = el.dataset.v; if (ui.form.mode === 'countdown' && !(ui.form.minutes > 0)) ui.form.minutes = 25; syncStartCard(); },
    'f-min-step': (el) => { ui.form.minutes = Math.min(600, Math.max(1, (parseInt(ui.form.minutes, 10) || 25) + (+el.dataset.v))); syncStartCard(); },
    'use-topic': (el) => {
      ui.form.topic = el.dataset.v;
      const hit = live(data.topics).find((x) => x.name.toLowerCase() === ui.form.topic.toLowerCase());
      if (hit && hit.priority && kindOf(ui.form.type) !== 'break' && kindOf(ui.form.type) !== 'sleep') ui.form.priority = hit.priority;
      syncStartCard(); const i = $('#f-topic'); if (i) i.focus();
    },
    'st-subj-toggle': () => { ui.form.subjOpen = !ui.form.subjOpen; ui.form.subjAnim = true; syncStartCard(); },
    'st-subj-pick': (el) => { ui.form.subjectId = el.dataset.id; ui.form.subjOpen = false; ui.form.subjAnim = true; syncStartCard(); },
    'st-subj-clear': () => { ui.form.subjectId = ''; ui.form.subjOpen = true; ui.form.subjAnim = true; syncStartCard(); },
    'use-preset': (el) => { const p = live(data.presets).find((x) => x.id === el.dataset.id); if (p) { applyPreset(p); syncStartCard(); toast(`Preset loaded: ${p.name}`); } },
    start: () => {
      const f = ui.form;
      if (f.mode === 'countdown' && !(f.minutes > 0)) { toast('Enter the countdown minutes'); return; }
      requestStart(f);
    },
    'start-ten': () => { const f = ui.form; requestStart({ type: f.type, topic: f.topic, priority: f.priority, mode: 'stopwatch', minutes: f.minutes, subjectId: f.subjectId, justTen: true }); ui.form.subjectId = ''; ui.form.subjOpen = false; },
    pause: pauseTimer,
    resume: resumeTimer,
    stop: () => stopTimer(true),
    discard: () => { if (confirm('Discard this timer without saving?')) stopTimer(false); },

    'entry-add': () => entryModal(null),
    'entry-edit': (el) => { const s = live(data.sessions).find((x) => x.id === el.dataset.id); if (s) entryModal(s); },
    'entry-del-modal': (el) => {
      const s = live(data.sessions).find((x) => x.id === el.dataset.id);
      if (s) { closeModal(); softDelete(s, `Deleted "${s.topic}"`); }
    },
    'entry-del': (el) => {
      const s = live(data.sessions).find((x) => x.id === el.dataset.id);
      if (s) softDelete(s, `Deleted "${s.topic}"`);
    },

    'mode-set': (el) => setNightMode(el.dataset.v === 'night'),
    'prog-mode': (el) => { ui.prog.mode = el.dataset.v; render(); },
    'prog-prev': () => progStep(-1),
    'prog-next': () => progStep(1),
    'prog-now': () => { ui.prog.month = todayStr().slice(0, 7); ui.prog.anchor = todayStr(); render(); },

    'topic-add': () => topicModal(null),
    'topic-edit': (el) => { const t = live(data.topics).find((x) => x.id === el.dataset.id); if (t) topicModal(t); },
    'topic-del': (el) => {
      const t = live(data.topics).find((x) => x.id === el.dataset.id);
      if (t) softDelete(t, `Deleted topic "${t.name}"`);
    },
    'preset-add': () => presetModal(null),
    'preset-edit': (el) => { const p = live(data.presets).find((x) => x.id === el.dataset.id); if (p) presetModal(p); },
    'preset-del': (el) => {
      const p = live(data.presets).find((x) => x.id === el.dataset.id);
      if (p) softDelete(p, `Deleted preset "${p.name}"`);
    },
    'preset-start': (el) => {
      const p = live(data.presets).find((x) => x.id === el.dataset.id);
      if (!p) return;
      requestStart({ type: p.type, topic: p.topic, priority: p.priority, mode: p.minutes ? 'countdown' : 'stopwatch', minutes: p.minutes });
    },

    // --- sleep, gaps, categories
    'go-sleep': () => requestStart({ type: 'sleep', topic: '', priority: 'low', mode: 'stopwatch' }),
    'sleep-log': () => sleepModal(),
    'gap-break': (el) => {
      const s = +el.dataset.s, e = +el.dataset.e;
      data.sessions.push(touch({ id: uid(), date: ymd(new Date(s)), start: s, seconds: Math.round((e - s) / 1000), topic: 'Break', type: 'break', priority: 'low', comment: '' }));
      persist(true); render(); toast('Counted as break');
    },
    'gap-label': (el) => { const s = +el.dataset.s, e = +el.dataset.e; entryModal(null, { start: s, seconds: Math.round((e - s) / 1000), type: 'break', priority: 'low' }); },
    'cat-add': () => catModal(null),
    'cat-edit': (el) => { const x = catRaw(el.dataset.id); if (x) catModal(x); },
    'cat-del': (el) => {
      const x = catRaw(el.dataset.id);
      if (x && !LOCKED.includes(x.id)) softDelete(x, `Deleted category "${x.name}"`);
    },
    // --- timer
    extend: () => {
      const t = data.timer; if (!t || t.mode !== 'countdown') return;
      t.targetSec = Math.max(t.targetSec, Math.ceil(elapsedMs(t) / 1000)) + 600; t.alerted = false;
      data.timerUpdatedAt = Date.now(); persist(true); render(); toast('Added 10 minutes');
    },
    // --- entry modal helpers
    'm-finished': () => {
      const secs = (parseInt($('#m-h').value, 10) || 0) * 3600 + (parseInt($('#m-min').value, 10) || 0) * 60;
      if (secs < 60) { toast('Enter the duration first'); return; }
      setStartFields(Date.now() - secs * 1000);
    },
    'm-startnow': () => setStartFields(Date.now()),
    'entry-unlink': (el) => {
      const s = live(data.sessions).find((x) => x.id === el.dataset.id);
      if (s) { delete s.blockId; delete s.planDate; touch(s); closeModal(); persist(true); render(); toast('Unlinked from the timetable'); }
    },
    // --- timetable
    'tt-prev': () => { ui.tt.date = addDays(ttDate(), -1); render(); },
    'tt-next': () => { ui.tt.date = addDays(ttDate(), 1); render(); },
    'tt-today': () => { ui.tt.date = activePlanDate(); ui.tt.scrollNow = true; render(); },
    'tt-view': (el) => { ui.tt.view = el.dataset.v; try { localStorage.setItem('st-tt-view', ui.tt.view); } catch (e) { /* ignore */ } ui.tt.scrollNow = true; render(); },
    'tt-scope': (el) => { ui.tt.scope = el.dataset.v; render(); toast(ui.tt.scope === 'day' ? 'Edits now change only this day' : 'Edits now also apply to the days after'); },
    'grp-fold': (el) => { const k = el.dataset.k, def = el.dataset.def === '1'; foldSet(k, !foldGet(k, def)); render(); },
    'card-fold': (el) => { const c = el.closest('.card'); if (!c) return; const on = !c.classList.contains('folded'); c.classList.toggle('folded', on); foldSet(c.dataset.fold, on); el.setAttribute('aria-expanded', String(!on)); },
    'topic-allow': (el) => { const t = data.topics.find((x) => x.id === el.dataset.id); if (t) { delete t.noSuggest; touch(t); persist(true); render(); toast('This topic can be suggested again'); } },
    'goal-del': (el) => { const f = el.dataset.from; if (f <= todayStr()) return; data.settings.goalPlan = (data.settings.goalPlan || []).filter((e) => e.from !== f); touch(data.settings); persist(true); render(); toast('Goal change removed'); },
    'tt-add': () => blockModal(ttDate(), null),
    'tt-sheet': (el) => { if (justDragged) return; blockSheet(ttDate(), el.dataset.id); },
    'bs-start': (el) => { closeModal(); startFromBlock(ttDate(), el.dataset.id); },
    'bs-start-ten': (el) => { closeModal(); startFromBlock(ttDate(), el.dataset.id, null, true); },
    'bs-done': (el) => { closeModal(); const on = el.dataset.on === '1', d = ttDate(), id = el.dataset.id; markBlockDone(d, id, on); toast(on ? 'Block marked done' : 'Block reopened', () => markBlockDone(d, id, !on)); },
    'bs-skip': (el) => { closeModal(); actions['tt-skip'](el); },
    'bs-edit': (el) => { closeModal(); actions['tt-edit'](el); },
    'bs-dur': (el) => { closeModal(); setBlockLen(ttDate(), el.dataset.id, +el.dataset.m); },
    'bs-shift': (el) => nudgeBlock(el.dataset.id, +el.dataset.m, 0),
    'bs-grow': (el) => nudgeBlock(el.dataset.id, 0, +el.dataset.m),
    'b-preset': (el) => { const st = $('#b-start'), en = $('#b-end'); if (!st || !en || !st.value) return; en.value = fromMin(toMin(st.value) + +el.dataset.m); updateBlockDur(); },
    'tt-suggest': () => {
      if (ttDate() !== activePlanDate()) { toast('Suggestions are for today only'); return; }
      choiceModal('Suggest a plan for today', `<p style="line-height:1.55">I will fill your free time from now until bedtime with the topics that need you most (weak, new, due), mixing subjects. Nothing is saved until you accept.</p><p class="note" style="margin-top:8px">What should I plan?</p>`, [
        { label: 'Cancel' },
        { label: 'Just my study goal', fn: () => { const r = buildSuggestion('goal'); if (!r.blocks.length) { toast(r.note); return; } ui.tt.sugg = { date: activePlanDate(), mode: 'goal', blocks: r.blocks, hint: r.hint }; render(); } },
        { label: 'The full day', cls: 'primary', fn: () => { const r = buildSuggestion('full'); if (!r.blocks.length) { toast(r.note); return; } ui.tt.sugg = { date: activePlanDate(), mode: 'full', blocks: r.blocks, hint: r.hint }; render(); } },
      ]);
    },
    'sg-open': (el) => { const g = suggFor(ttDate()).find((x) => x.id === el.dataset.id); if (!g) return; const id = g.id;
      choiceModal('Suggested block', `<p style="line-height:1.55"><b>${esc(g.topic)}</b><br>${g.start}–${g.end} · ${fmtDur(blockDur(g))}<br><span class="note">${esc(g.why || '')}</span></p>`, [{ label: 'Close' }, { label: 'Remove', fn: () => dropSugg(id) }, { label: 'Add to today', cls: 'primary', fn: () => acceptSugg([id]) }]); },
    'sg-accept': (el) => acceptSugg([el.dataset.id]),
    'sg-swap': (el) => swapSugg(el.dataset.id),
    'sg-accept-all': () => acceptSugg(suggFor(ttDate()).map((x) => x.id)),
    'sg-drop': (el) => dropSugg(el.dataset.id),
    'sg-clear': () => { ui.tt.sugg = null; render(); },
    'tt-edit': (el) => {
      if (justDragged) return;
      const b = resolvePlan(ttDate()).blocks.find((x) => x.id === el.dataset.id);
      if (b) blockModal(ttDate(), b);
    },
    'tt-del-modal': (el) => {
      const id = el.dataset.id;
      if (confirm('Delete this block from the plan?')) { closeModal(); savePlan(ttDate(), (next) => { next.blocks = next.blocks.filter((x) => x.id !== id); }); }
    },
    'tt-quick-add': () => {
      const ta = $('#tt-quick'); if (!ta) return;
      const { out, bad } = parseQuickLines(ta.value);
      if (!out.length) { toast(bad.length ? 'Use the format 14:00 to 15:00 Topic' : 'Type a time range first'); return; }
      savePlan(ttDate(), (next) => { next.blocks.push(...out); });
      toast(bad.length ? `Added ${out.length}. Could not read: ${bad[0]}` : `Added ${out.length} ${out.length === 1 ? 'block' : 'blocks'}`);
    },
    'tt-start': (el) => startFromBlock(el.dataset.date, el.dataset.id),
    'tt-start-ten': (el) => startFromBlock(el.dataset.date, el.dataset.id, null, true),
    'tt-start-alt': (el) => startFromBlock(el.dataset.date, el.dataset.id, el.dataset.mode),
    'tt-reopen': (el) => { markBlockDone(el.dataset.date, el.dataset.id, false); toast('Block reopened'); },
    'tt-skip': (el) => {
      const date = ttDate(), cur = resolvePlan(date), id = el.dataset.id;
      const rec = { blocks: clone(cur.blocks), skipped: [...cur.skipped], completed: [...(cur.completed || [])], updatedAt: Date.now() };
      if ((ownPlan(date) || {}).createdAt) rec.createdAt = ownPlan(date).createdAt;
      rec.skipped = rec.skipped.includes(id) ? rec.skipped.filter((x) => x !== id) : [...rec.skipped, id];
      data.plans[date] = rec; persist(true); render();
    },
    'tt-reset': () => {
      if (!confirm('Remove this day\'s custom plan and go back to the previous plan?')) return;
      data.plans[ttDate()] = { deleted: true, updatedAt: Date.now() }; persist(true); render();
    },
    'tt-clear': () => {
      if (!resolvePlan(ttDate()).blocks.length) { toast('The plan is already empty'); return; }
      if (confirm('Clear every block from this day\'s plan?')) savePlan(ttDate(), (next) => { next.blocks = []; next.skipped = []; });
    },
    'tt-copy': () => {
      const from = $('#copy-from').value, date = ttDate();
      if (!from) { toast('Pick a day to copy from'); return; }
      if (from === date) { toast('Pick a different day'); return; }
      const src = resolvePlan(from);
      if (!src.blocks.length) { toast('That day has no plan'); return; }
      if (resolvePlan(date).blocks.length && !confirm(`Replace this day's plan with the plan from ${fmtShort(from)}?`)) return;
      savePlan(date, (next) => { next.blocks = src.blocks.map((b) => ({ ...b, id: uid() })); next.skipped = []; });
      toast('Plan copied');
    },
    'tpl-save': () => {
      const name = ($('#tpl-name').value || '').trim(), blocks = resolvePlan(ttDate()).blocks;
      if (!name) { toast('Give the template a name'); return; }
      if (!blocks.length) { toast('The plan is empty'); return; }
      data.templates.push(touch({ id: uid(), name, blocks: clone(blocks) }));
      persist(true); render(); toast(`Saved template "${name}"`);
    },
    'tpl-apply': (el) => {
      const t = live(data.templates).find((x) => x.id === el.dataset.id), date = ttDate(); if (!t) return;
      if (resolvePlan(date).blocks.length && !confirm(`Replace this day's plan with "${t.name}"?`)) return;
      savePlan(date, (next) => { next.blocks = t.blocks.map((b) => ({ ...b, id: uid() })); next.skipped = []; });
    },
    'tpl-del': (el) => {
      const t = live(data.templates).find((x) => x.id === el.dataset.id);
      if (t) softDelete(t, `Deleted template "${t.name}"`);
    },
    // --- rewards
    'boss-concede': () => {
      const c = bossCtx(), info = bossCur(c); if (!info || info.over || info.legacy) return;
      choiceModal('Accept defeat?', `<p style="line-height:1.55">You give up on this boss. It counts as a loss: the boss comes back <b>tomorrow</b> as a <b>rematch</b> (×1.5 points), one level lower. You keep nothing from this fight and it cannot be undone.</p>`,
        [{ label: 'Keep fighting' }, { label: 'Accept defeat', cls: 'primary', fn: () => { const st = data.settings; st.boss = st.boss || { tiers: {} }; st.boss.conceded = Object.assign({}, st.boss.conceded, { [info.ws]: c.td }); touch(st); persist(true); render(); toast('Defeat accepted. A new fight starts tomorrow.'); } }]);
    },
    'boss-tier': (el) => { const c = bossCtx(), info = bossCur(c); if (!info || info.over || bossAt(c, info, c.td).hrs >= 3600) return; const st = data.settings; st.boss = st.boss || { tiers: {} }; st.boss.tiers = st.boss.tiers || {}; st.boss.tiers[info.ws] = el.dataset.t; touch(st); persist(true); render(); },
    'loot-sell': (el) => lootSell(el.dataset),
    'loot-use': (el) => el.dataset.ws ? bossUse(el.dataset.ws) : lootUseChain(el.dataset.id),
    'shop-open': () => { ui.page = 'shop'; render(); $('#main').scrollTop = 0; },
    'shop-back': () => { ui.page = 'rewards'; render(); $('#main').scrollTop = 0; },
    'shop-cat': (el) => { ui.shop.cat = el.dataset.v; render(); },
    'shop-more': () => { ui.shop.more = !ui.shop.more; render(); },
    'rw-pick': (el) => { const i = $('#rw-icon'); if (i) { i.value = el.dataset.e; rwIconPrev(); } },
    'rw-add': () => rewardModal(null),
    'rw-note': (el) => { const r = live(data.rewards).find((x) => x.id === el.dataset.id); if (r) choiceModal(`${r.name}: why this price`, `<p style="line-height:1.55;white-space:pre-wrap">${esc(r.note || '')}</p>`, [{ label: 'Close' }, { label: 'Edit', cls: 'primary', fn: () => rewardModal(r) }]); },
    'rw-edit': (el) => { const r = live(data.rewards).find((x) => x.id === el.dataset.id); if (r) rewardModal(r); },
    'rw-del': (el) => { const r = live(data.rewards).find((x) => x.id === el.dataset.id); if (r) { ptLog(`Deleted reward "${r.name}"`); softDelete(r, `Deleted reward "${r.name}"`); } },
    'rw-suggest': () => {
      SUGGESTED_REWARDS.forEach(([name, cost, limit, needsGoal, special, allowDebt]) => data.rewards.push(touch({ id: uid(), name, cost, limit, needsGoal, rise: 0, ...(allowDebt ? { allowDebt: true } : {}), ...(special ? { special } : {}) })));
      ptLog(`Added ${SUGGESTED_REWARDS.length} suggested rewards`);
      persist(true); render(); toast('Rewards added. Edit the costs to suit you');
    },
    'rw-add-specials': () => {
      SUGGESTED_REWARDS.filter((x) => NEW_SPECIALS.includes(x[4])).forEach(([name, cost, limit, needsGoal, special]) => { if (!live(data.rewards).some((r) => r.special === special)) data.rewards.push(touch({ id: uid(), name, cost, limit, needsGoal, rise: 0, special })); });
      ptLog('Added streak shield, goal discount and loan fee waiver rewards'); persist(true); render(); toast('Added. Edit the costs to suit you');
    },
    'ott-add': () => {
      const i = $('#ott-new'); if (!i) return; const d = cleanSite(i.value);
      if (!d || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) { toast('Type a site like example.com'); return; }
      const o = data.settings.ott = Object.assign({ on: false, until: 0 }, data.settings.ott), rm = (o.rm || []).map(cleanSite);
      if (ottSites().includes(d)) { toast(`${d} is already blocked`); return; }
      if (rm.includes(d)) o.rm = rm.filter((x) => x !== d); else o.add = (o.add || []).concat([d]);
      touch(data.settings); persist(true); ui.ottOpen = true; render(); toast(`${d} added to the OTT blocker`);
    },
    'ott-rm': (el) => {
      const d = el.dataset.d, o = data.settings.ott = Object.assign({ on: false, until: 0 }, data.settings.ott);
      if ((o.add || []).map(cleanSite).includes(d)) o.add = o.add.filter((x) => cleanSite(x) !== d); else o.rm = (o.rm || []).concat([d]);
      touch(data.settings); persist(true); ui.ottOpen = true; render(); toast(`${d} removed`, () => { if (OTT_DEFAULT.includes(d)) o.rm = (o.rm || []).filter((x) => x !== d); else o.add = (o.add || []).concat([d]); touch(data.settings); persist(true); render(); });
    },
    'ott-reset': () => { const o = data.settings.ott; if (o) { o.rm = []; touch(data.settings); persist(true); ui.ottOpen = true; render(); } },
    'mu-add': () => {
      const i = $('#mu-new'); if (!i) return; const d = cleanSite(i.value);
      if (!d || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) { toast('Type a site like example.com'); return; }
      const o = data.settings.mu = Object.assign({ on: false, until: 0 }, data.settings.mu), rm = (o.rm || []).map(cleanSite);
      if (muSites().includes(d)) { toast(`${d} is already blocked`); return; }
      if (rm.includes(d)) o.rm = rm.filter((x) => x !== d); else o.add = (o.add || []).concat([d]);
      touch(data.settings); persist(true); ui.muOpen = true; render(); toast(`${d} added to the Music blocker`);
    },
    'mu-rm': (el) => {
      const d = el.dataset.d, o = data.settings.mu = Object.assign({ on: false, until: 0 }, data.settings.mu);
      if ((o.add || []).map(cleanSite).includes(d)) o.add = o.add.filter((x) => cleanSite(x) !== d); else o.rm = (o.rm || []).concat([d]);
      touch(data.settings); persist(true); ui.muOpen = true; render(); toast(`${d} removed`, () => { if (MU_DEFAULT.includes(d)) o.rm = (o.rm || []).filter((x) => x !== d); else o.add = (o.add || []).concat([d]); touch(data.settings); persist(true); render(); });
    },
    'mu-reset': () => { const o = data.settings.mu; if (o) { o.rm = []; touch(data.settings); persist(true); ui.muOpen = true; render(); } },
    'rw-redeem': (el) => {
      const r = live(data.rewards).find((x) => x.id === el.dataset.id); if (!r) return;
      const pts = computePoints(), st = rewardState(r, pts);
      if (!st.ok) { toast(st.why); return; }
      const finish = (forDate) => {
        const rec = touch({ id: uid(), rewardId: r.id, name: r.name, cost: st.price, date: todayStr(), ...(r.special ? { special: r.special } : {}), ...(st.free ? { free: true } : {}) });
        if (r.special === 'shield') rec.for = forDate; // a night-aware day key
        let tok = null;
        if (r.needsGoal && !r.special && !st.free) { tok = discToken(todayStr()); if (tok) { tok.used = true; touch(tok); rec.usedDisc = tok.id; } }
        let ytPrev = null, ytTg = 'yt';
        if (YT_KINDS[r.special]) { ytTg = YT_KINDS[r.special][2]; const y = data.settings[ytTg] = Object.assign({ on: true, until: 0 }, data.settings[ytTg]); ytPrev = y.until || 0; y.until = Math.max(Date.now(), ytPrev) + YT_KINDS[r.special][0] * 60000; touch(data.settings); }
        let ottPrev = null;
        if (r.ottH > 0 && !r.special) { const o = data.settings.ott = Object.assign({ on: false, until: 0 }, data.settings.ott); ottPrev = o.until || 0; o.until = Math.max(Date.now(), ottPrev) + r.ottH * 3600000; touch(data.settings); }
        data.redemptions.push(rec); persist(true); render();
        const msg = YT_KINDS[r.special] ? `${BLK[YT_KINDS[r.special][2]].name} unlocked for ${YT_KINDS[r.special][0]} min (${st.price} points)` : r.special === 'rest' ? `Rest day unlocked for ${st.price} points. Today is protected`
          : r.special === 'pass' ? `Goal pass bought for ${st.price} points. Today's goal is waived`
          : r.special === 'shield' ? `Streak shield bought for ${st.price} points. ${forDate === ptTodayKey() ? 'Today' : fmtShort(forDate)} is protected`
          : r.special === 'disc' ? `Goal discount bought. ${ptv().discPct}% off your next goal-gated reward today`
          : r.special === 'waiver' ? 'Loan fee waiver bought. Your next loan has no fee'
          : st.free ? `Enjoy "${r.name}". It is free on your rest day`
          : `Redeemed "${r.name}" for ${st.price} points${tok ? ` (${ptv().discPct}% discount used)` : ''}${ottPrev !== null ? `. OTT sites unlocked for ${r.ottH} h` : ''}`;
        toast(msg, () => { rec.deleted = true; touch(rec); if (ytPrev !== null) { data.settings[ytTg].until = ytPrev; touch(data.settings); } if (ottPrev !== null) { data.settings.ott.until = ottPrev; touch(data.settings); } if (tok) { tok.used = false; touch(tok); } persist(true); render(); });
      };
      if (r.special === 'shield') {
        const t = ptTodayKey(), y = addDays(t, -1);
        if (yesterdayShieldable(y) && !(shielded(t) || isRest(t) || pts.studyToday > 0)) {
          choiceModal('Which day should the shield protect?', `<p class="note" style="margin-bottom:14px">You did not study yesterday (${fmtShort(y)}). Protect that day, or today?</p>`, [
            { label: 'Cancel' }, { label: 'Today', fn: () => finish(t) }, { label: `Yesterday (${fmtShort(y)})`, cls: 'primary', fn: () => finish(y) }]);
        } else finish(yesterdayShieldable(y) && (shielded(t) || isRest(t) || pts.studyToday > 0) ? y : t);
        return;
      }
      finish(todayStr());
    },
    'rd-undo': (el) => { const x = live(data.redemptions).find((r) => r.id === el.dataset.id); if (x) { if (x.sold && x.chainPrize) { const nm = x.lootName || String(x.name || '').replace(/ \(sold\)$/, ''); x.pending = true; x.sold = false; x.cost = 0; x.name = `${nm} (chain prize)`; touch(x); persist(true); render(); toast(`${nm} is back in your Loot (the points were taken back)`); return; } if (x.sold) { softDelete(x, `${x.name} is back in your Loot (the points were taken back)`); return; } if (x.chainPrize && !x.noPrize) { x.pending = true; touch(x); persist(true); render(); toast(`${x.lootName || x.name} is back in your Loot`); return; } if (x.usedDisc) { const tk = data.redemptions.find((r) => r.id === x.usedDisc); if (tk) { tk.used = false; touch(tk); } } softDelete(x, `Returned ${x.cost} points for "${x.name}"`); } },
    'pt-lock': () => {
      if (ptLocked()) return;
      if (!confirm(`Lock all point values, prices and reward rules for ${LOCK_DAYS} days?\n\nYou will not be able to unlock early.`)) return;
      data.pointsCfg.lockUntil = Date.now() + LOCK_DAYS * 86400000; touch(data.pointsCfg);
      ptLog(`Locked points and prices for ${LOCK_DAYS} days`);
      persist(true); render(); toast(`Locked until ${lockWhen()}`);
    },
    'loan-take': () => {
      const pts = computePoints(), v = ptv();
      if (pts.debt > 0) { toast('Repay your current loan first'); return; }
      const max = Math.max(1, v.loanMax);
      openModal('Take a loan', `
        <div class="field"><label>How many points? (up to ${max})</label><input type="number" id="loan-new" min="1" max="${max}" step="10" value="${Math.min(500, max)}"></div>
        <p class="note">${waiverToken() ? 'You have a loan fee waiver ready: this loan has <b>no fee</b>.' : `A ${v.loanFee}% fee is added once. For 500 points you would owe ${Math.round(500 * (1 + v.loanFee / 100))}.`} Your level and score do not change.</p>`, () => {
        const amt = Math.round(parseFloat($('#loan-new').value));
        if (!(amt >= 1) || amt > max) { toast(`Enter 1 to ${max}`); return false; }
        const wv = waiverToken(), fee = wv ? 0 : Math.round(amt * v.loanFee / 100);
        const rec = touch({ id: uid(), date: todayStr(), principal: amt, fee });
        if (wv) { wv.used = true; touch(wv); rec.waiver = wv.id; }
        data.loans.push(rec); ptLog(`Took a loan of ${amt} (owe ${amt + fee})${wv ? ', fee waived' : ''}`);
        persist(true); render();
        toast(`Borrowed ${amt} points. You owe ${amt + fee}${wv ? ' (fee waived)' : ''}`, () => { rec.deleted = true; touch(rec); if (wv) { wv.used = false; touch(wv); } ptLog(`Cancelled the loan of ${amt}`); persist(true); render(); });
      }, 'Borrow');
    },
    'loan-repay': () => {
      const pts = computePoints(), el = $('#loan-amt'), amt = Math.round(parseFloat(el && el.value));
      if (!(amt >= 1)) { toast('Enter an amount to repay'); return; }
      if (amt > pts.A) { toast(`You only have ${pts.A} available points`); return; }
      if (amt > pts.debt) { toast(`You only owe ${pts.debt}`); return; }
      const rec = touch({ id: uid(), date: todayStr(), amount: amt });
      data.repayments.push(rec); ptLog(`Repaid ${amt} of the loan`); persist(true); render();
      toast(`Repaid ${amt} points`, () => { rec.deleted = true; touch(rec); persist(true); render(); });
    },
    'loan-repay-all': () => {
      const pts = computePoints(), amt = Math.min(pts.A, pts.debt);
      if (amt < 1) { toast('No available points to repay with'); return; }
      const rec = touch({ id: uid(), date: todayStr(), amount: amt });
      data.repayments.push(rec); ptLog(`Repaid ${amt} of the loan`); persist(true); render();
      toast(amt >= pts.debt ? 'Loan cleared' : `Repaid ${amt} points`, () => { rec.deleted = true; touch(rec); persist(true); render(); });
    },
    'pt-set-toggle': () => { ui.rw.set = !ui.rw.set; try { localStorage.setItem('st-pt-set', ui.rw.set ? '1' : '0'); } catch (e) { /* ignore */ } render(); },
    'log-all': () => { ui.rw.logAll = !ui.rw.logAll; render(); },
    'undo-toggle': () => { ui.undoOpen = !ui.undoOpen; try { localStorage.setItem('st-undo-open', ui.undoOpen ? '1' : '0'); } catch (e) { /* ignore */ } render(); },
    'hist-undo': (el) => histUndo(el.dataset.id),
    'gl-toggle': () => { ui.rw.goalsDone = !ui.rw.goalsDone; render(); },
    'rw-mode': (el) => { ui.rw.mode = el.dataset.v; if (ui.rw.mode === 'custom') { const t = todayStr(); ui.rw.from = ui.rw.from || addDays(t, -29); ui.rw.to = ui.rw.to || t; } render(); },
    'rw-step': (el) => {
      const dir = +el.dataset.dir, today = todayStr(), r = ui.rw;
      if (r.mode === 'month') { const ym = r.month || today.slice(0, 7), d = parseYmd(ym + '-01'); d.setMonth(d.getMonth() + dir); const nm = ymd(d).slice(0, 7); r.month = nm > today.slice(0, 7) ? today.slice(0, 7) : nm; }
      else { const cur = r.date && r.date <= today ? r.date : today, nx = addDays(cur, dir * (r.mode === 'week' ? 7 : 1)); r.date = nx > today ? today : nx; }
      render();
    },
    'pt-open': (el) => { ui.rw.open[el.dataset.date] = !ui.rw.open[el.dataset.date]; render(); },
    'pt-reset': () => {
      if (ptLocked()) { toast(lockMsg()); return; }
      if (!confirm('Reset all point values to the defaults?')) return;
      ptLog('All point values reset to defaults');
      { const cur = ptv(); Object.keys(data.pointsCfg.v || {}).forEach((k) => { if (k in PT_DEFAULTS) ptChange(k, cur[k], PT_DEFAULTS[k]); }); }
      data.pointsCfg.v = {}; touch(data.pointsCfg); persist(true); render(); toast('Point values reset');
    },
    // --- subjects
    'subj-add': () => subjectModal(null),
    'subj-edit': (el) => { const s = live(data.subjects).find((x) => x.id === el.dataset.id); if (s) subjectModal(s); },
    'subj-del': (el) => { const s = live(data.subjects).find((x) => x.id === el.dataset.id); if (s) softDelete(s, `Deleted subject "${s.name}". Its topics now have no subject`); },
    'subj-suggest': () => {
      ['Reasoning', 'Quant', 'Hindi', 'Accountancy & Computer', 'Banking Awareness'].forEach((name, i) => {
        if (!live(data.subjects).some((s) => s.name.toLowerCase() === name.toLowerCase())) data.subjects.push(touch({ id: uid(), name, color: DONUT_COLORS[i % DONUT_COLORS.length] }));
      });
      persist(true); render(); toast('Subjects added. Use Organise to sort your topics into them');
    },
    'subj-toggle': (el) => { ui.prog.open[el.dataset.id] = !ui.prog.open[el.dataset.id]; render(); },
    'subj-inc': (el) => { ui.prog.incOther = el.dataset.v === '1'; render(); },
    'org-toggle': () => { ui.lib.org = !ui.lib.org; ui.lib.sel = []; render(); },
    'org-pick': (el) => { const i = ui.lib.sel.indexOf(el.dataset.id); if (i >= 0) ui.lib.sel.splice(i, 1); else ui.lib.sel.push(el.dataset.id); render(); },
    'org-apply': () => {
      if (!ui.lib.sel.length) { toast('Tick some topics first'); return; }
      const target = ($('#org-target') || {}).value || '';
      let n = 0;
      ui.lib.sel.forEach((id) => { const t = data.topics.find((x) => x.id === id); if (t) { if (target) t.subjectId = target; else delete t.subjectId; touch(t); n++; } });
      ui.lib.sel = []; persist(true); render(); toast(`Moved ${n} ${n === 1 ? 'topic' : 'topics'}`);
    },
    'dl-edit': (el) => {
      const x = el.dataset.id ? data.deadlines.find((q) => q.id === el.dataset.id) : null;
      openModal(x ? 'Edit deadline' : 'Add a deadline', `<div class="field"><label>Name</label><input id="dl-name" value="${esc(x ? x.name : '')}" placeholder="e.g. SSC exam"></div><div class="field"><label>Date</label><input type="date" id="dl-date" value="${x ? x.date : ''}"></div><div class="field"><label>Study target in hours (optional)</label><input type="number" id="dl-hours" min="0" step="1" value="${x && x.hours ? x.hours : ''}" placeholder="e.g. 300"><p class="note">Counts the study you do from the day you add it, and shows the hours a day you still need.</p></div>`,
        () => { const name = $('#dl-name').value.trim(), date = $('#dl-date').value, hours = Math.max(0, +$('#dl-hours').value || 0); if (!name || !date) { toast('Give it a name and a date'); return false; }
          if (x) { Object.assign(x, { name, date, hours }); touch(x); } else data.deadlines.push(touch({ id: uid(), name, date, hours, from: ptTodayKey() }));
          persist(true); render(); toast('Deadline saved'); });
    },
    'dl-del': (el) => {
      const id = el.dataset.id;
      choiceModal('Delete this deadline?', '<p style="line-height:1.55">The counter is removed.</p>', [{ label: 'Keep it' }, { label: 'Delete', cls: 'primary', fn: () => { const x = data.deadlines.find((q) => q.id === id); if (x) { x.deleted = true; touch(x); } persist(true); render(); } }]);
    },
    'nt-add': (el) => {
      const topic = el.dataset.topic, sc = el.closest('.modal') ? sheetCtx : null;
      openModal('Add a note', `<p class="note" style="margin-bottom:8px">For <b>${esc(topic)}</b></p><div class="field"><label>Note</label><textarea id="nt-text" style="min-height:90px" placeholder="What do you want to remember?"></textarea></div><div class="field"><label>Date</label><input type="date" id="nt-date" value="${todayStr()}"></div>`,
        () => { const text = $('#nt-text').value.trim(), date = $('#nt-date').value || todayStr(); if (!text) { toast('Write the note first'); return false; } data.notes.push(touch({ id: uid(), topic, date, text })); persist(true); render(); if (sc) setTimeout(() => blockSheet(sc.date, sc.id), 0); toast('Note added'); });
    },
    'nt-del': (el) => {
      const kind = el.dataset.kind, id = el.dataset.id, sc = el.closest('.modal') ? sheetCtx : null;
      choiceModal('Delete this note?', '<p style="line-height:1.55">The note is removed. Study sessions and their time stay as they are.</p>', [{ label: 'Keep it' }, { label: 'Delete', cls: 'primary', fn: () => {
        if (kind === 'n') { const n = data.notes.find((x) => x.id === id); if (n) { n.deleted = true; touch(n); } } else { const x = data.sessions.find((q) => q.id === id); if (x) { x.comment = ''; touch(x); } }
        persist(true); render(); if (sc) setTimeout(() => blockSheet(sc.date, sc.id), 0); toast('Note deleted'); } }]);
    },
    'nt-toggle': (el) => { const k = el.dataset.k; ui.nt[k] = !ui.nt[k]; render(); },
    'ib-toggle': () => { ui.ib.open = !ui.ib.open; try { localStorage.setItem('st-ib-open', ui.ib.open ? '1' : '0'); } catch (e) { /* ignore */ } render(); },
    'ib-add': (el) => { const it = data.important.items.find((x) => x.id === el.dataset.id); if (it) addBlock(ttDate(), { topic: it.text, priority: it.prio || 'medium' }); },
    'ib-more': (el) => { const it = data.important.items.find((x) => x.id === el.dataset.id); if (it) addDialog({ topic: it.text, priority: it.prio || 'medium', type: (topicIndex().get(it.text.trim().toLowerCase()) || {}).type }); },
    'ib-len': (el) => { const m = $('#ib-min'); if (m) m.value = el.dataset.m; },
    'ib-hist': (el) => { const e = ui.imp.res[+el.dataset.i]; if (e) addBlock(ttDate(), { topic: e.name, type: e.type }); },
    'ib-hist-more': (el) => { const e = ui.imp.res[+el.dataset.i]; if (e) addDialog({ topic: e.name, type: e.type }); },
    'ib-hist-main': (el) => { const e = ui.imp.res[+el.dataset.i]; if (!e) return; data.important.items.push(touch({ id: uid(), text: e.name, done: false, order: Math.max(0, ...data.important.items.map((i) => i.order || 0)) + 1 })); persist(true); render(); toast(`${e.name} is now in Main topics`); },
    'topic-tl': (el) => { const t = data.topics.find((x) => x.id === el.dataset.id); if (t) addBlock(ttDate(), { topic: t.name, type: t.type }); },
    'ib-add-all': () => {
      const date = ttDate(), plan = resolvePlan(date), added = [];
      impItems().forEach((i) => {
        if (i.done || plan.blocks.some((b) => (b.topic || '').toLowerCase() === i.text.toLowerCase())) return;
        if (live(data.sessions).some((s) => s.date === date && skind(s) === 'study' && s.topic.toLowerCase() === i.text.toLowerCase())) return;
        const b = addBlock(date, { topic: i.text, priority: i.prio || 'medium' }, true); if (b) added.push(b.id);
      });
      if (!added.length) { toast('Nothing to add, or no room left'); return; }
      toast(`Added ${added.length} ${added.length === 1 ? 'topic' : 'topics'} to the timeline`, () => savePlan(date, (next) => { next.blocks = next.blocks.filter((x) => !added.includes(x.id)); }));
    },
    'ib-recent': (el) => { const e = recentBlocks(ttDate())[+el.dataset.i]; if (e) addBlock(ttDate(), { topic: e.topic, type: e.type, priority: e.priority, minutes: e.minutes, pref: offMin(e.start) }); },
    'ms-toggle': () => { ui.ms.open = !ui.ms.open; try { localStorage.setItem('st-ms-open', ui.ms.open ? '1' : '0'); } catch (e) { /* ignore */ } render(); },
    'ms-more': () => { ui.ms.all = !ui.ms.all; render(); },
    'ms-hide': (el) => { const k = el.dataset.k; setMissedHidden([k], true); toast('Removed from the list', () => setMissedHidden([k], false)); },
    'ms-clear': () => {
      const keys = missedBlocks().map((m) => m.key), pk = parkedItems(), n = keys.length + pk.length;
      if (n && confirm(`Remove all ${n} blocks from this list?`)) {
        data.settings.parked = []; setMissedHidden(keys, true);
        toast('List cleared', () => { data.settings.parked = pk; setMissedHidden(keys, false); });
      }
    },
    'pk-add': (el) => {
      const it = parkedItems().find((x) => x.id === el.dataset.id); if (!it) return;
      const blk = addBlock(ttDate(), { topic: it.topic, type: it.type, priority: it.priority, minutes: it.dur }, true);
      if (!blk) { toast('No room left on this day'); return; }
      const date = ttDate(), all = parkedItems();
      setParked(all.filter((x) => x.id !== it.id));
      toast(`Added ${it.topic}, ${blk.start}–${blk.end}`, () => { savePlan(date, (next) => { next.blocks = next.blocks.filter((x) => x.id !== blk.id); }); setParked(all); });
    },
    'pk-del': (el) => { const all = parkedItems(), it = all.find((x) => x.id === el.dataset.id); if (!it) return; setParked(all.filter((x) => x.id !== it.id)); toast('Removed from the list', () => setParked(all)); },
    'bs-park': (el) => { closeModal(); parkBlock(ttDate(), el.dataset.id); },
    'ms-add': (el) => {
      const m = missedBlocks().find((x) => x.key === el.dataset.k); if (!m) return;
      const blk = addBlock(ttDate(), { topic: m.b.topic, type: m.b.type, priority: m.b.priority, minutes: blockDur(m.b) }, true);
      if (!blk) { toast('No room left on this day'); return; }
      const date = ttDate();
      setMissedHidden([m.key], true);
      toast(`Added ${m.b.topic}, ${blk.start}–${blk.end}`, () => { savePlan(date, (next) => { next.blocks = next.blocks.filter((x) => x.id !== blk.id); }); setMissedHidden([m.key], false); });
    },
    // --- important topics
    'imp-add': () => {
      const el = $('#imp-new'), lines = String((el && el.value) || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) { toast('Type a topic first'); return; }
      let order = Math.max(0, ...data.important.items.map((i) => i.order || 0));
      lines.forEach((text) => data.important.items.push(touch({ id: uid(), text, done: false, order: ++order })));
      persist(true); render();
      const n = $('#imp-new'); if (n) n.focus();
    },
    'imp-del': (el) => { const it = data.important.items.find((x) => x.id === el.dataset.id); if (it) softDelete(it, `Removed "${it.text}"`); },
    'imp-clear': () => {
      const done = impItems().filter((i) => i.done);
      done.forEach((i) => { i.deleted = true; touch(i); });
      persist(true); render();
      toast(`Removed ${done.length} ticked ${done.length === 1 ? 'topic' : 'topics'}`, () => { done.forEach((i) => { i.deleted = false; touch(i); }); persist(true); render(); });
    },
    'imp-sel-todo': () => { const date = ttDate(), plan = resolvePlan(date); impItems().filter((i) => !i.done && !plan.blocks.some((b) => (b.topic || '').toLowerCase() === i.text.toLowerCase()) && !live(data.sessions).some((x) => x.date === date && skind(x) === 'study' && x.topic.toLowerCase() === i.text.toLowerCase())).forEach((i) => ui.imp.sel.add(i.id)); render(); },
    'imp-bulk-clear': () => { ui.imp.sel = new Set(); render(); },
    'imp-cov-toggle': () => { ui.imp.cov = !ui.imp.cov; render(); },
    'imp-uncover': (el) => { const it = data.important.items.find((x) => x.id === el.dataset.id); if (it) { it.done = false; touch(it); persist(true); render(); } },
    'imp-bulk-add': () => {
      const date = ttDate(), ids = [...(ui.imp.sel || [])], added = [];
      impItems().filter((i) => ids.includes(i.id)).forEach((i) => { const b = addBlock(date, { topic: i.text, priority: i.prio || 'medium' }, true); if (b) added.push(b.id); });
      ui.imp.sel = new Set();
      if (!added.length) { render(); toast('No room left on that day'); return; }
      toast(`Added ${added.length} ${added.length === 1 ? 'topic' : 'topics'} to the timeline`, () => savePlan(date, (next) => { next.blocks = next.blocks.filter((x) => !added.includes(x.id)); }));
    },
    'imp-bulk-cover': () => {
      const ids = [...(ui.imp.sel || [])], its = impItems().filter((i) => ids.includes(i.id)); its.forEach((i) => { i.done = true; touch(i); }); ui.imp.sel = new Set(); persist(true); render();
      toast(`${its.length} ${its.length === 1 ? 'topic' : 'topics'} marked covered`, () => { its.forEach((i) => { i.done = false; touch(i); }); persist(true); render(); });
    },
    'imp-bulk-del': () => {
      const ids = [...(ui.imp.sel || [])], its = impItems().filter((i) => ids.includes(i.id)); its.forEach((i) => { i.deleted = true; touch(i); }); ui.imp.sel = new Set(); persist(true); render();
      toast(`Removed ${its.length} ${its.length === 1 ? 'topic' : 'topics'}`, () => { its.forEach((i) => { i.deleted = false; touch(i); }); persist(true); render(); });
    },
    'imp-text': () => { ui.imp.text = true; render(); },
    'imp-text-cancel': () => { ui.imp.text = false; render(); },
    'imp-text-done': () => {
      const lines = String(($('#imp-text') || {}).value || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const pool = impItems();
      lines.forEach((text, idx) => {
        const hit = pool.findIndex((i) => i.text === text);
        if (hit >= 0) { const it = pool.splice(hit, 1)[0]; if (it.order !== idx + 1) { it.order = idx + 1; touch(it); } }
        else data.important.items.push(touch({ id: uid(), text, done: false, order: idx + 1 }));
      });
      pool.forEach((i) => { i.deleted = true; touch(i); }); // lines you removed
      ui.imp.text = false; persist(true); render();
    },
    // --- v4
    'toast-undo': () => { const f = toastUndo; toastUndo = null; $('#toast').hidden = true; if (f) f(); },
    'pause-reason': (el) => {
      const p = data.pauses.find((x) => x.id === el.dataset.id), v = el.dataset.v;
      if (p && v) { const was = p.reason; p.reason = v; touch(p); persist(true); if (v === 'work' || was === 'work' || v === 'washroom' || was === 'washroom') setTimeout(render, 0); } // a Work pause is free: the points change
      $$(`[data-action=pause-reason][data-id="${el.dataset.id}"]`).forEach((b) => b.classList.toggle('on', !!v && b.dataset.v === v));
      if (el.closest('#pask')) { hidePask(); if (v) toast('Noted'); }
    },
    'back-start': (el) => {
      const t = data.timer, m = +el.dataset.v; if (!t || !t.startedAt || t.backed || !m) return;
      t.accumulatedMs += m * 60000; t.startWall -= m * 60000; t.backed = true; data.timerUpdatedAt = Date.now(); persist(true); render();
      toast(`Counted ${m} minutes from before you pressed start`);
    },
    'last-round': () => lastRoundModal(null),
    'rules-toggle': () => { ui.rulesOpen = !rulesOpen(); try { localStorage.setItem('st-rules-open', ui.rulesOpen ? '1' : '0'); } catch (e) { /* private mode */ } render(); },
    'emergency': () => emergencyModal(),
    'rnd-info': () => rndInfo(),
    'chain-fold': () => { try { localStorage.setItem('st-chain-open', chainOpen() ? '0' : '1'); } catch (e) { /* private mode */ } render(); },
    'back-study': () => backToStudy(),
    'chain-restore': (el) => {
      const after = +el.dataset.after, k = +el.dataset.k, gapMin = +el.dataset.gap, lim = el.dataset.lim === undefined ? undefined : parseInt(el.dataset.lim, 10), price = restorePrice(k, gapMin, lim);
      choiceModal('Restore your chain?', `<p style="line-height:1.55">Pay <b>${price} points</b> to keep your chain going (after a late return, or after you closed it with Last round). You will be on <b>Round ${k + 1}</b>. You can restore as often as the daily limit in Points settings allows (no limit by default).</p>`, [{ label: 'Cancel' }, { label: `Pay ${price} points`, cls: 'primary', fn: () => restoreChain(after, k, gapMin, lim) }]);
    },
    'break-now': () => {
      const t = data.timer; if (!t || !isStudyTimer(t) || t.roundBreak || t.emergency) return;
      roundDialog(t, true);
    },
    'break-change': () => { const t = data.timer; if (!t || !t.roundBreak || t.emergency) return; roundDialog(t, true, true); },
    'need-longer': () => {
      const t = data.timer, r = roundNow(); if (!t || !t.roundBreak || r.emUsed || r.closed) { toast('Emergency break is not available'); return; }
      t.roundBreak = false; t.emergency = true; t.mode = 'countdown'; t.targetSec = emLen(r.emN); t.backAsked = false; t.alerted = false; data.timerUpdatedAt = Date.now(); persist(true); render(); toast(`Switched to emergency break ${r.emN + 1} of ${ROUND_EM_N}: ${emLen(r.emN) / 60} min, chain safe`);
    },
    'skip-break': () => skipBreak(),
    'mind-tag': (el) => { mindState().tag = mindState().tag === el.dataset.k ? '' : el.dataset.k; document.querySelectorAll('.mind-tag').forEach((b) => b.classList.toggle('on', b.dataset.k === mindState().tag)); },
    'mind-save': () => mindSave(),
    'mind-hide': (el) => { const c = el.closest('.mind'); if (c) c.classList.add('closing'); setTimeout(() => { mindSetHidden(true); render(); }, 230); },
    'mind-show': () => { mindSetHidden(false); ui.mindIn = true; render(); ui.mindIn = false; const ta = document.querySelector('.mind-ta'); if (ta) ta.focus({ preventScroll: true }); },
    'switch-topic': () => {
      const t = data.timer; if (!t) return;
      const topics = live(data.topics).filter((x) => x.type === t.type);
      openModal('Switch topic', `
        <p class="note" style="margin-bottom:12px">Saves <b>${esc(t.topic || defaultLabel(t.type))}</b> (${short(Math.round(elapsedMs(t) / 1000))}) and starts the next one straight away, with no gap.</p>
        <div class="field"><label>Next topic</label><input type="text" id="sw-topic" list="sw-list" autocomplete="off" placeholder="Type a topic or pick one"><datalist id="sw-list">${topics.map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist></div>`, () => {
        const topic = ($('#sw-topic').value || '').trim(); if (!topic) { toast('Type the next topic'); return false; }
        const spec = { type: t.type, topic, priority: t.priority || 'medium', mode: 'stopwatch', minutes: 0 }, prev = t.topic || defaultLabel(t.type), secs = Math.round(elapsedMs(t) / 1000);
        stopTimer(true, { quiet: true }); startTimer(spec); toast(`Saved ${short(secs)} of ${prev}. Now on ${topic}`);
      }, 'Switch');
    },
    'set-focus': (el) => {
      const s = data.sessions.find((x) => x.id === el.dataset.id); closeModal();
      if (s) { s.focus = +el.dataset.v; touch(s); persist(true); render(); toast(`Focus ${s.focus}/5 saved`); }
    },
    'qa-add': () => {
      const el = $('#qa'), txt = ((el && el.value) || '').trim();
      if (!txt) { toast('Type what you did, e.g. Chemistry 11:00-12:30'); return; }
      const r = parseQuickEntry(txt, ui.date);
      if (r.error) { toast(r.error); return; }
      if (!r.complete) {
        const pre = { type: r.type, topic: r.topic, priority: r.priority };
        if (r.start) pre.start = r.start;
        if (r.seconds) pre.seconds = r.seconds;
        entryModal(null, pre); return;
      }
      if (r.seconds < 60 || r.seconds > 20 * 3600) { toast('Duration should be between 1 minute and 20 hours'); return; }
      const topic = r.topic || defaultLabel(r.type);
      const rec = touch({ id: uid(), date: sessionDate(r.type, r.start, r.seconds), start: r.start, seconds: r.seconds, topic, type: r.type, priority: r.priority, comment: '' });
      data.sessions.push(rec);
      if (r.topic) ensureTopic(r.topic, r.type, r.priority);
      offerBlockMatch(rec);
      ui.date = rec.date; persist(true); render();
      toast(`Added ${short(r.seconds)} of ${topic}`, () => { rec.deleted = true; touch(rec); persist(true); render(); });
    },
    'ci-set': (el) => {
      const d = ui.date, k = el.dataset.k, v = +el.dataset.v, ci = Object.assign({}, data.checkins[d]);
      if (ci[k] === v) delete ci[k]; else ci[k] = v;
      ci.updatedAt = Date.now(); data.checkins[d] = ci; persist(true); render();
    },
    'bk-choose': async () => {
      try {
        const h = await window.showDirectoryPicker({ mode: 'readwrite', id: 'studytracker-backup' });
        await bkIdb('readwrite', (st) => st.put(h, 'dir'));
        BK.dir = h; BK.state = 'on'; BK.err = ''; BK.sig = '';
        const ok = await bkRun(true); toast(ok ? `Backup saved to “${h.name}”` : 'Could not write to that folder'); render();
      } catch (e) { if (!e || e.name !== 'AbortError') toast('Could not set up the backup folder'); }
    },
    'bk-allow': async () => {
      try { const p = await BK.dir.requestPermission({ mode: 'readwrite' }); if (p === 'granted') { BK.state = 'on'; BK.err = ''; await bkRun(true); toast('Automatic backup is on'); } else toast('Permission was not given'); } catch { toast('Could not ask for permission'); }
      render();
    },
    'bk-now': async () => { const ok = await bkRun(true); toast(ok ? 'Backup saved' : 'Backup failed'); render(); },
    'bk-stop': async () => { if (!confirm('Stop automatic backups? Files already in the folder stay there.')) return; try { await bkIdb('readwrite', (st) => st.delete('dir')); } catch { /* ignore */ } BK.dir = null; BK.state = 'off'; BK.last = 0; BK.files = 0; bkSaveMeta(); render(); },
    'sum-tab': (el) => { ui.sum = ui.sum || { tab: 'type', period: 'day' }; ui.sum.tab = el.dataset.v; render(); },
    'sum-period': (el) => { ui.sum = ui.sum || { tab: 'type', period: 'day' }; ui.sum.period = el.dataset.v; render(); },
    'donut-mode': (el) => { ui.donut.mode = el.dataset.v; ui.donut.sel = null; render(); },
    'donut-pick': (el) => { const i = +el.dataset.i; ui.donut.sel = ui.donut.sel === i ? null : i; render(); },
    'install-now': async () => {
      if (deferredInstall) {
        const ev = deferredInstall; deferredInstall = null;
        try { ev.prompt(); await ev.userChoice; } catch { /* ignore */ }
        render();
      } else installModal();
    },
    'install-dismiss': () => { try { localStorage.setItem('studytracker-install-dismissed', '1'); } catch { /* ignore */ } render(); },
    'sound-test': () => ting(),
    // --- journal
    'jr-new': () => journalModal(null),
    'jr-tab': (el) => { ui.jr.tab = el.dataset.v === 'quotes' ? 'quotes' : 'entries'; render(); },
    'jr-qnew': () => quoteModal(null),
    'jr-qedit': (el) => { const q = live(data.quotes).find((x) => x.id === el.dataset.id); if (q) quoteModal(q); },
    'jr-qdel': (el) => { const q = live(data.quotes).find((x) => x.id === el.dataset.id); if (q) softDelete(q, 'Quote deleted'); },
    // --- habits
    'sy-toggle': () => { ui.syOpen = !ui.syOpen; render(); },
    'sy-start': () => { ui.syOpen = true; sleepySave((n) => { n.done = []; n.log.push(Date.now()); if (n.log.length > 300) n.log = n.log.slice(-300); return n; }); render(); toast('Start with step 1. You can do this.'); },
    'sy-tick': (el) => { const i = +el.dataset.i; sleepySave((n) => { n.done = n.done.includes(i) ? n.done.filter((x) => x !== i) : n.done.concat([i]); return n; }); render(); },
    'sy-min': (el) => { ui.napMin = +el.dataset.m; render(); },
    'sy-nap': () => { const m = ui.napMin || 20; napSet({ end: Date.now() + m * 60000, m }); render(); toast(`Nap alarm set for ${m} minutes. Keep this page open, or also use the phone clock timer.`); },
    'sy-nap-stop': () => { napSet(null); if (napRing) { clearInterval(napRing); napRing = 0; } render(); },
    'sy-phone': () => { const m = ui.napMin || 20; location.href = `intent:#Intent;action=android.intent.action.SET_TIMER;i.android.intent.extra.alarm.LENGTH=${m * 60};S.android.intent.extra.alarm.MESSAGE=Wake%20up;B.android.intent.extra.alarm.SKIP_UI=false;end`; },
    'hb-sel': (el) => { ui.hb.sel = el.dataset.id; render(); },
    'hb-tick': (el, ev) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      const T = hbToday(), h = habitsLive().find((x) => x.id === el.dataset.id), d = el.dataset.d || T; if (!h || d > T) return;
      h.ticks = Object.assign({}, h.ticks); h.late = Object.assign({}, h.late);
      let won = [];
      if (h.ticks[d]) { delete h.ticks[d]; delete h.late[d]; } else {
        h.ticks[d] = 1; if (d < (h.start || d)) h.start = d;
        if (d < addDays(T, -2)) h.late[d] = 1; // a tick added more than 2 days late does not count for prizes
        else won = hbPrizeCheck(h).got;
      }
      touch(h); persist(true); render();
      won.forEach((w) => toast(`🔥 ${h.name}: ${hbMsName(w.m)}!${w.pts ? ` +${w.pts} points` : ''}`));
    },
    'hb-reset': (el) => {
      const h = habitsLive().find((x) => x.id === el.dataset.id); if (!h) return; const ri = hbResetInfo(h), pts = computePoints();
      if (!ri.show || !ri.ok) { toast(ri.why || 'Reset is not available yet'); return; }
      if (pts.debt > 0) { toast('Repay your loan first'); return; }
      if (pts.A < ri.price) { toast(`You need ${ri.price} points (you have ${pts.A})`); return; }
      const run = hbRun(h), won = (h.prizes || []).filter((p) => p.run === run).length;
      choiceModal(`Reset "${h.name}"?`, `<p style="line-height:1.55">This starts <b>run ${run + 1}</b>, so the streak prizes (1 week up to 1 year) can be won again. It costs <b>${ri.price} points</b> (you have ${pts.A}). The ${won} prize${won === 1 ? '' : 's'} of run ${run} stay in your points, and your ticks and heatmap are kept. You can reset this habit again after ${Math.max(0, +ptv().hbCool || 0)} days.</p>`,
        [{ label: 'Cancel' }, { label: `Reset · ${ri.price} pts`, cls: 'primary', fn: () => {
          const T = hbToday();
          if (ri.price > 0) data.redemptions.push(touch({ id: uid(), rewardId: 'hbreset', name: `Habit reset: ${h.name}`, cost: ri.price, date: todayStr(), habitReset: true }));
          h.runs = (h.runs || []).concat([{ run, to: T, prizes: won }]); h.run = run + 1; h.lastReset = T; touch(h);
          ptLog(`Habit "${h.name}" reset to run ${run + 1} (${ri.price} points)`); persist(true); render(); toast(`${h.name}: run ${run + 1} started`);
        } }]);
    },
    'hb-new': () => hbDialog(null),
    'hb-edit': (el) => hbDialog(el.dataset.id),
    'hb-day': (el) => el.classList.toggle('on'),
    'hb-save': (el) => {
      const name = String(($('#hb-name') || {}).value || '').trim(); if (!name) { toast('Give the habit a name'); return; }
      const days = $$('.hb-dchips .dchip.on').map((b) => +b.dataset.d); if (!days.length) { toast('Pick at least one day'); return; }
      const icon = String(($('#hb-icon') || {}).value || '').trim() || '✅', cue = String(($('#hb-cue') || {}).value || '').trim();
      let h = el.dataset.id ? habitsLive().find((x) => x.id === el.dataset.id) : null;
      if (h) Object.assign(h, { name, icon, cue, days }); else { h = { id: uid(), name, icon, cue, days, ticks: {}, prizes: [], start: hbToday(), createdAt: Date.now() }; data.habits.push(h); ui.hb.sel = h.id; }
      touch(h); closeModal(); persist(true); render();
    },
    'hb-del': (el) => { const h = habitsLive().find((x) => x.id === el.dataset.id); if (!h) return; closeModal(); softDelete(h, `Deleted "${h.name}"`); },
    'hb-quick': (el) => {
      const x = HB_IDEAS[+el.dataset.i]; if (!x) return;
      const h = { id: uid(), name: x[1], icon: x[0], cue: x[2], days: [0, 1, 2, 3, 4, 5, 6], ticks: {}, prizes: [], start: hbToday(), createdAt: Date.now() };
      data.habits.push(touch(h)); ui.hb.sel = h.id; persist(true); render();
    },
    'q-star': (el) => { const q = live(data.quotes).find((x) => x.id === el.dataset.id); if (!q) return; q.starred = !q.starred; touch(q); persist(true); toast(q.starred ? 'Quote starred' : 'Star removed'); if (ui.page === 'journal') render(); else quoteRefresh(); },
    'q-open': () => { ui.page = 'journal'; ui.jr.tab = 'quotes'; render(); },
    'q-shuffle': () => {
      const all = quotesLive(), pin = all.filter((q) => q.pinned), star = all.filter((q) => q.starred), pool = pin.length ? pin : star;
      if (pool.length === 1) { toast(pin.length ? 'Only one quote is pinned. Unpin it or pin more to shuffle.' : 'Only one quote is starred. Star more to shuffle.'); return; }
      const q = pickQuote(quoteId); if (!q) return; quoteId = q.id; quoteRefresh();
    },
    'q-pin': (el) => { const q = live(data.quotes).find((x) => x.id === el.dataset.id); if (!q) return; q.pinned = !q.pinned; touch(q); persist(true); toast(q.pinned ? 'Quote pinned' : 'Quote unpinned'); if (ui.page === 'journal') render(); else quoteRefresh(); },
    'jr-edit': (el) => journalModal(el.dataset.date),
    'jr-view': (el) => journalViewModal(el.dataset.date),
    'jr-pin-set': () => jrPinModal(),
    'jr-lock-now': () => { ui.jrUnlocked = false; render(); },
    'jr-unlock': () => jrUnlockModal(),
    'jr-forgot': () => { data.settings.jrLock.resetAt = Date.now() + 24 * 3600000; touch(data.settings); persist(true); render(); const m = $('#modal-root'); if (m.innerHTML) jrUnlockModal(); },
    'jr-forgot-cancel': () => { delete data.settings.jrLock.resetAt; touch(data.settings); persist(true); render(); if ($('#modal-root').innerHTML) jrUnlockModal(); },
    'jr-lock-reset': () => { const l = data.settings.jrLock; if (!l || !l.resetAt || l.resetAt > Date.now()) return; delete data.settings.jrLock; touch(data.settings); ui.jrUnlocked = true; persist(true); closeModal(); render(); toast('Journal lock removed'); },
    'rt-cmd': (el) => rtCmd(el.dataset.cmd, el),
    'jr-pin': (el) => {
      const d = el.dataset.date, cur = data.journal[d]; if (!cur) return;
      if (!cur.pinned && journalAll().filter((e) => e.pinned).length >= 4) { toast('You can pin up to 4 entries. Unpin one first.'); return; }
      data.journal[d] = { ...cur, pinned: !cur.pinned, updatedAt: Date.now() };
      persist(true); toast(cur.pinned ? 'Unpinned' : 'Pinned to the top'); render();
    },
    'jr-open': (el) => { ui.date = el.dataset.date; ui.page = 'today'; render(); },
    'jr-more': (el) => {
      const t = el.previousElementSibling; if (!t) return;
      const open = t.classList.toggle('clamp');
      el.textContent = open ? 'Read more' : 'Show less';
    },
    'jr-del': (el) => {
      const d = el.dataset.date;
      const prev = data.journal[d] && { ...data.journal[d] };
      if (prev) {
        data.journal[d] = { text: '', html: '', updatedAt: Date.now() }; closeModal(); persist(true); render();
        toast('Deleted journal entry', () => { data.journal[d] = { ...prev, updatedAt: Date.now() }; persist(true); render(); });
      }
    },

    'sync-connect': async () => {
      const tok = ($('#s-token').value || '').trim();
      if (!tok) { toast('Paste your GitHub token first'); return; }
      sync.token = tok; sync.gistId = ''; saveSyncCfg();
      toast('Connecting…');
      await runSync();
      if (!sync.token) { toast('That token was rejected'); }
      else if (sync.status.startsWith('Sync failed') || sync.status.startsWith('Offline')) { toast(sync.status); sync.token = ''; saveSyncCfg(); }
      else toast('Connected. Data is now synced');
      render();
    },
    'sync-now': async () => { await runSync(); toast(sync.status || 'Synced'); const el = $('#sync-status-text'); if (el) el.textContent = syncText(); },
    'sync-off': () => { if (confirm('Disconnect sync on this device? Your data stays here.')) { sync.token = ''; sync.gistId = ''; saveSyncCfg(); render(); } },
    export: async () => { const r = await store.exportData(data); if (r) toast('Backup exported'); },
    import: async () => {
      const inc = await store.importData();
      if (!inc) return;
      if (inc.error || !Array.isArray(inc.sessions)) { toast(inc && inc.error ? inc.error : 'That file is not a valid backup.'); return; }
      const before = live(data.sessions).length;
      data = mergeData(data, inc); histRebase();
      persist(true); render();
      toast(`Merged. ${live(data.sessions).length - before} new entries added`);
    }
  };

  function progStep(dir) {
    const p = ui.prog;
    if (p.mode === 'week') p.anchor = addDays(p.anchor, 7 * dir);
    else if (p.mode === 'month') {
      const [y, m] = p.month.split('-').map(Number);
      const d = new Date(y, m - 1 + dir, 1);
      p.month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    }
    render();
  }

  // live-typing handlers (no re-render, so inputs keep focus)
  const binds = {
    'pt-q': (el) => { // filter the points settings as you type, without redrawing (so the cursor stays put)
      ui.rw.q = el.value; const q = el.value.trim().toLowerCase(); let n = 0;
      $$('.pt-set').forEach((x) => { const on = !q || (x.textContent + ' ' + (x.dataset.k || '')).toLowerCase().includes(q); x.style.display = on ? '' : 'none'; if (on) n++; });
      const e = $('#pt-none'); if (e) e.hidden = n > 0;
    },
    'f-topic': (el) => { ui.form.topic = el.value; },
    'm-calc': () => updateEnd(),
    'sl-calc': () => updateSleepSum(),
    'b-calc': () => updateBlockDur(),
    'rw-icon-prev': () => rwIconPrev(),
    'jr-q': (el) => {
      ui.jr.q = el.value;
      const v = journalView(), list = $('#jr-list'), cnt = $('#jr-count');
      if (list) list.innerHTML = v.html;
      if (cnt) cnt.textContent = v.count;
    },
    'f-minutes': (el) => { ui.form.minutes = parseInt(el.value, 10) || 0; const s = $('#st-start-t'); if (s) s.textContent = startLabel(); },
    'imp-title': (el) => { data.important.title = el.value; data.important.titleAt = Date.now(); persist(); },
    'imp-q': (el) => { ui.imp.q = el.value; const pos = el.selectionStart; render(); const n = $('#imp-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } },
    'imp-item': (el) => { const it = data.important.items.find((x) => x.id === el.dataset.id); if (it) { it.text = el.value; touch(it); persist(); } },
    'mind-text': (el) => { mindState().text = el.value; },
    'run-comment': (el) => { if (data.timer) { data.timer.comment = el.value; data.timerUpdatedAt = Date.now(); persist(); } },
    'jr-pin': async (el) => {
      el.value = el.value.replace(/\D/g, ''); const err = $('#jr-err'); if (err) err.textContent = '';
      if (el.value.length < 4) return;
      if (ui.jrUntil > Date.now()) { el.value = ''; if (err) err.textContent = 'Too many tries. Wait a few seconds.'; return; }
      if (await pinCheck(el.value)) {
        ui.jrUnlocked = true; ui.jrFails = 0;
        if (data.settings.jrLock.resetAt) { delete data.settings.jrLock.resetAt; touch(data.settings); persist(true); }
        closeModal(); render(); return;
      }
      el.value = ''; ui.jrFails++;
      if (ui.jrFails >= 5) { ui.jrFails = 0; ui.jrUntil = Date.now() + 30000; if (err) err.textContent = 'Too many tries. Try again in 30 seconds.'; }
      else if (err) err.textContent = 'Wrong PIN';
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    },
    'journal-rt': (el) => { el.classList.toggle('empty', rtEmpty(el)); jrSave(ui.date, el.innerHTML); persist(); },
    journal: (el) => {
      const d = ui.date;
      if (!el.value.trim() && !data.journal[d]) return;
      data.journal[d] = { text: el.value, updatedAt: Date.now() };
      persist();
    }
  };
  // committed-value handlers
  const changes = {
    'shop-sort': (el) => { ui.shop.sort = el.value; render(); },
    'date-pick': (el) => { if (el.value) { ui.date = el.value; render(); } },
    'f-topic-change': (el) => {
      const hit = live(data.topics).find((x) => x.name.toLowerCase() === el.value.trim().toLowerCase());
      if (hit && kindOf(ui.form.type) !== 'break' && kindOf(ui.form.type) !== 'sleep') { ui.form.priority = hit.priority; syncStartCard(); }
    },
    'gap-cap': (el) => { data.settings.gapCapMin = Math.min(720, Math.max(10, parseInt(el.value, 10) || 120)); touch(data.settings); persist(true); render(); toast('Updated'); },

    'pt-val': (el) => {
      const k = el.dataset.key; if (!(k in PT_DEFAULTS)) return;
      if (ptLocked()) { toast(lockMsg()); render(); return; }
      const old = ptv()[k], nv = Math.max(0, parseFloat(el.value) || 0);
      if (nv === old) { render(); return; }
      data.pointsCfg.v[k] = nv; ptChange(k, old, nv); touch(data.pointsCfg);
      ptLog(`${(PT_LABELS.find((x) => x[0] === k) || [k, k])[1]}: ${old} → ${nv}`);
      persist(true); render();
    },
    'loan-auto': (el) => {
      const t = todayStr(), log = (data.pointsCfg.autoLog || []).filter((e) => e.d !== t);
      log.push({ d: t, on: !!el.checked }); data.pointsCfg.autoLog = log; touch(data.pointsCfg);
      ptLog(`Loan auto-repay turned ${el.checked ? 'on' : 'off'}`);
      persist(true); render();
    },
    'rw-date': (el) => { if (el.value) { ui.rw.date = el.value > todayStr() ? todayStr() : el.value; render(); } },
    'rw-month': (el) => { if (el.value) { ui.rw.month = el.value; render(); } },
    'rw-from': (el) => { if (el.value) { ui.rw.from = el.value; render(); } },
    'rw-to': (el) => { if (el.value) { ui.rw.to = el.value; render(); } },
    'pt-planby': (el) => {
      if (ptLocked()) { toast(lockMsg()); render(); return; }
      if (el.value && el.value !== data.pointsCfg.planBy) { ptLog(`Plan the day by: ${data.pointsCfg.planBy} → ${el.value}`); data.pointsCfg.planBy = el.value; touch(data.pointsCfg); persist(true); render(); }
    },
    'pt-pen': (el) => {
      if (ptLocked()) { toast(lockMsg()); render(); return; }
      data.pointsCfg.penalties = !!el.checked; touch(data.pointsCfg);
      ptLog(`Penalties for missed goals and blocks: ${el.checked ? 'on' : 'off'}`);
      persist(true); render();
    },
    'pt-start': (el) => {
      if (ptLocked()) { toast(lockMsg()); render(); return; }
      if (el.value && el.value !== data.pointsCfg.startDate) { ptLog(`Count points from: ${data.pointsCfg.startDate} → ${el.value}`); data.pointsCfg.startDate = el.value; touch(data.pointsCfg); persist(true); render(); }
    },
    'sg-break': (el) => { data.settings.sugBreak = !!el.checked; touch(data.settings); persist(true); suggSync(); render(); },
    'topic-subject': (el) => { const t = data.topics.find((x) => x.id === el.dataset.id); if (t) { if (el.value) t.subjectId = el.value; else delete t.subjectId; touch(t); persist(true); render(); } },
    'imp-sel': (el) => { const id = el.dataset.id; if (!(ui.imp.sel instanceof Set)) ui.imp.sel = new Set(); if (el.checked) ui.imp.sel.add(id); else ui.imp.sel.delete(id); render(); },
    'imp-done': (el) => { const it = data.important.items.find((x) => x.id === el.dataset.id); if (it) { it.done = !!el.checked; touch(it); persist(true); render(); } },
    'block-mode': (el) => { data.settings.blockMode = el.value === 'countdown' ? 'countdown' : 'stopwatch'; touch(data.settings); persist(true); toast('Updated'); },
    'block-min': (el) => { data.settings.blockMin = Math.min(480, Math.max(5, parseInt(el.value, 10) || 60)); touch(data.settings); persist(true); toast('Updated'); },
    'pause-budget': (el) => { data.settings.pauseBudget = Math.min(60, Math.max(0, parseInt(el.value, 10) || 0)); touch(data.settings); persist(true); toast('Updated'); },
    'long-pause': (el) => { data.settings.longPause = Math.min(240, Math.max(0, parseInt(el.value, 10) || 0)); touch(data.settings); persist(true); toast('Updated'); },
    'lock-other': (el) => { data.settings.lockOther = !!el.checked; touch(data.settings); persist(true); render(); },
    'sound-key': (el) => { const k = el.dataset.k; if (k === 'blockTime') data.settings.blockTing = !!el.checked; else data.settings.sounds = Object.assign({}, data.settings.sounds, { [k]: !!el.checked }); touch(data.settings); persist(true); if (el.checked && data.settings.sound !== false) ting(); },
    'block-ting': (el) => { data.settings.blockTing = !!el.checked; touch(data.settings); persist(true); },
    'ask-focus': (el) => { data.settings.askFocus = !!el.checked; touch(data.settings); persist(true); },
    sound: (el) => { data.settings.sound = !!el.checked; touch(data.settings); persist(true); if (el.checked) ting(); },
    'tt-date': (el) => { if (el.value) { ui.tt.date = el.value; render(); } },
    'sum-hideout': (el) => { data.settings.sumHideOut = !!el.checked; touch(data.settings); persist(true); render(); },
    'tt-anchor': (el) => { data.settings.dayStart = el.value || '05:00'; touch(data.settings); persist(true); render(); },
    'jr-month': (el) => { ui.jr.month = el.value; render(); },
    'prog-month': (el) => { if (el.value) { ui.prog.month = el.value; render(); } },
    'prog-anchor': (el) => { if (el.value) { ui.prog.anchor = el.value; render(); } },
    'prog-from': (el) => { if (el.value) { ui.prog.from = el.value; render(); } },
    'prog-to': (el) => { if (el.value) { ui.prog.to = el.value; render(); } },
    goal: (el) => {
      const min = Math.max(0, Math.min(1440, parseInt(el.value, 10) || 0)), cur = goalMinOn(todayStr());
      el.value = cur; // nothing changes until you pick a start date
      if (min === cur) return;
      goalModal(min);
    }
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const fn = actions[el.dataset.action];
    if (fn) fn(el, e);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target && e.target.classList && e.target.classList.contains('mind-ta')) { e.preventDefault(); mindSave(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.id === 'ott-new') { e.preventDefault(); actions['ott-add'](); } if (e.key === 'Enter' && e.target && e.target.id === 'mu-new') { e.preventDefault(); actions['mu-add'](); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.id === 'f-topic' && !e.isComposing) { e.preventDefault(); actions.start(); } });
  document.addEventListener('click', (e) => { if (e.target.closest('#mini')) { ui.page = 'today'; render(); setTimeout(() => { const c = $('#clock'), card = c && (c.closest('.card') || c); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60); } });
  document.addEventListener('input', (e) => { const f = binds[e.target.dataset && e.target.dataset.bind]; if (f) f(e.target); });
  document.addEventListener('change', (e) => { const f = changes[e.target.dataset && e.target.dataset.change]; if (f) f(e.target); });


  // =====================================================================
  //  AUTOMATIC FOLDER BACKUP (second safety net, separate from the Gist sync).
  //  Chrome / Edge on a computer: you pick a folder once and the app keeps one
  //  dated backup file per day in it (the last 30 days). Same file format as
  //  "Export backup", so "Import & merge" restores it.
  // =====================================================================
  const BK_KEEP = 30, BK_RE = /^study-tracker-backup-(\d{4}-\d{2}-\d{2})\.json$/;
  const BK = { dir: null, state: 'off', last: 0, files: 0, err: '', busy: false, sig: '', timer: null };
  const bkSupported = () => typeof window.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined';
  const bkIdb = (mode, fn) => new Promise((resolve, reject) => {
    const r = indexedDB.open('studytracker-backup', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => { const db = r.result, tx = db.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = () => { db.close(); resolve(q && q.result); }; tx.onerror = () => reject(tx.error); };
  });
  const bkMeta = () => { try { return JSON.parse(localStorage.getItem('st-bk-meta') || '{}'); } catch { return {}; } };
  const bkSaveMeta = () => { try { localStorage.setItem('st-bk-meta', JSON.stringify({ last: BK.last, files: BK.files })); } catch { /* ignore */ } };
  const bkStatusText = () => {
    if (!bkSupported()) return 'Needs Chrome or Edge on a computer.';
    if (BK.state === 'off') return 'Not set up.';
    const when = BK.last ? new Date(BK.last).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet';
    if (BK.err) return `Problem: ${BK.err}`;
    if (BK.state === 'needs') return `Paused. Click “Allow” so backups can continue. Last backup: ${when}.`;
    return `Saving to “${BK.dir && BK.dir.name}”. Last backup: ${when} · ${BK.files} ${BK.files === 1 ? 'file' : 'files'} kept.`;
  };
  const bkPaint = () => { const el = $('#bk-status'); if (el) el.textContent = bkStatusText(); };
  async function bkInit() {
    const m = bkMeta(); BK.last = m.last || 0; BK.files = m.files || 0;
    if (!bkSupported()) return;
    try {
      BK.dir = await bkIdb('readonly', (st) => st.get('dir')) || null;
      if (!BK.dir) { BK.state = 'off'; return; }
      const p = await BK.dir.queryPermission({ mode: 'readwrite' });
      BK.state = p === 'granted' ? 'on' : 'needs';
      if (BK.state === 'on') bkRun(true);
      else render();
    } catch (e) { BK.state = 'off'; }
    setInterval(() => bkRun(false), 15 * 60000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) bkRun(false); });
  }
  function bkSoon() { if (BK.state !== 'on') return; clearTimeout(BK.timer); BK.timer = setTimeout(() => bkRun(false), 60000); }
  async function bkRun(force) {
    if (BK.state !== 'on' || !BK.dir || BK.busy || !data) return false;
    BK.busy = true;
    try {
      const body = JSON.stringify(data, null, 2), sig = body.length + ':' + body.slice(0, 64) + body.slice(-64);
      if (!force && sig === BK.sig) return true;
      const name = `study-tracker-backup-${todayStr()}.json`;
      const fh = await BK.dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable(); await w.write(body); await w.close();
      BK.sig = sig;
      const names = [];
      for await (const [n, h] of BK.dir.entries()) if (h.kind === 'file' && BK_RE.test(n)) names.push(n);
      names.sort().reverse();
      for (const old of names.slice(BK_KEEP)) { try { await BK.dir.removeEntry(old); } catch { /* ignore */ } }
      BK.files = Math.min(names.length, BK_KEEP); BK.last = Date.now(); BK.err = ''; bkSaveMeta();
      return true;
    } catch (e) {
      BK.err = (e && e.name === 'NotAllowedError') ? '' : String((e && e.message) || e).slice(0, 80);
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) BK.state = 'needs';
      return false;
    } finally { BK.busy = false; bkPaint(); }
  }
  function backupCard() {
    const ok = bkSupported(), st = BK.state;
    return `<div class="bk-card"><div class="lbl">Automatic backup to a folder</div>
      <p class="note" id="bk-status" style="margin:4px 0 10px">${esc(bkStatusText())}</p>
      ${!ok ? '<p class="note">On your phone, use <b>Export backup</b> above. Your data is also kept in the Gist sync.</p>'
        : `<div class="row">${st === 'off' ? '<button class="btn primary" data-action="bk-choose">Choose backup folder</button>'
          : st === 'needs' ? '<button class="btn primary" data-action="bk-allow">Allow</button><button class="btn" data-action="bk-choose">Change folder</button>'
          : '<button class="btn" data-action="bk-now">Back up now</button><button class="btn" data-action="bk-choose">Change folder</button>'}${st !== 'off' ? '<button class="btn danger" data-action="bk-stop">Stop</button>' : ''}</div>
        <p class="note" style="margin-top:8px">One file per day, the last ${BK_KEEP} days are kept. Pick a folder that OneDrive or Google Drive syncs to get a copy outside your computer. To restore, use <b>Import &amp; merge</b> and choose a file.</p>`}
    </div>`;
  }
  const bkBanner = () => BK.state === 'needs' ? `<div class="install bk-banner"><span>Automatic backup is paused until you allow it again.</span><button class="btn sm primary" data-action="bk-allow">Allow</button></div>` : '';

  // ---------- boot ----------
  (async function init() {
    startGate();
    data = normalize(await store.load());
    histRebase();
    // the clock may have ticked past midnight while the app was closed
    render();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* ignore */ }
    setInterval(tick, 500);
    setInterval(() => { try { if (!document.hidden && !data.timer) { const rn = roundNow(); if (rn.bankOn) chainClaims(rn); } } catch (e) {} }, 10000); // v174: loot that was earned is paid even when no timer is running
    if (sync.token) runSync();
    bkInit();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
    // expose a small hook for automated tests
    window.__st = { roundsOfDay, stopTimer, msPickPrize, msOdds, restorePrice, restoresToday, restoreFull, famOf, bossRoster: BOSS_ROSTER, bossArt, bossPick, bossRoll, bossCtx, bossInfo, bossCur, bossOn, startTimer, rndText, roundNow, APP_VERSION, get data() { return data; }, get hist() { return hist; }, persist, ui, render, computePoints, rewardState, rewardPrice, levelOf, subjectGroups, actualRaw, donutSlices, weekReview, parseQuickEntry, streak, dayStats, isRest, ting, weekStats, mergeData, todayStr, resolvePlan, blockActual, blockTimes, blockStatus, parseQuickLines, activePlanDate, ttDate, anchorMs };
  })();
})();
