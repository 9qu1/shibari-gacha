// 縛りガチャ：抽選のしくみ（ゲームにも画面にも依存しない）
//
// ゲームごとのちがいは games/<id>.js のデータだけ。ここはどのゲームでも同じ。
// rng は () => 0以上1未満 の関数（テストでは種つきの乱数を渡す）。

import { COMMON } from "./common.js?v=5245646";

export const LEVELS = [
  { lv: 1, label: "ゆるめ" },
  { lv: 2, label: "ふつう" },
  { lv: 3, label: "鬼" },
];
export const PEN_LEVELS = [
  { lv: 1, label: "ゆるめ" },
  { lv: 2, label: "ふつう" },
  { lv: 3, label: "きつめ" },
];

export const MAX_TEXT = 40; // 自分で足す文の長さ
export const MAX_EXTRA = 50; // 自分で足せる数
export const MAX_COUNT = 3; // 1回で引ける数の上限
export const MAX_PLAYERS = 10; // 「あそぶ人」の上限（10人のカスタムまで）
export const MAX_TEAMS = 4;
export const TEAM_NAMES = ["チームA", "チームB", "チームC", "チームD"];
export const TEAM_SHORT = ["A", "B", "C", "D"];
export const TEAM_HOW = ["balance", "random", "manual"]; // ランクで平ら / ランダム / 自分で決める

// ── 小さな道具 ─────────────────────────────────────────

export function clampInt(v, lo, hi) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 種つきの乱数（テスト・再現用） */
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pickOne = (list, rng) => list[Math.floor(rng() * list.length)];

/** 文字列でも {t} でも同じ形にそろえる。id がなければ t を id にする */
export function norm(raw) {
  const it = typeof raw === "string" ? { t: raw } : { ...raw };
  if (!it.id) it.id = it.t;
  return it;
}

export const idOf = it => it.id || it.t;
export const tagsOf = it => (it.tag == null ? [] : Array.isArray(it.tag) ? it.tag : [it.tag]);
/** 候補の画面での名前（{x} の入った文はかわりの名前で） */
export const nameOf = it => it.name || String(it.t).replace(/\{\w+\}/g, "〇〇");

/** 結果にのこす最小の形 */
export function slim(it) {
  const o = { t: it.t };
  if (it.id && it.id !== it.t) o.id = it.id;
  if (it.d) o.d = it.d;
  if (it.lv) o.lv = it.lv;
  if (it.tag != null) o.tag = it.tag;
  if (it.dup) o.dup = true;
  return o;
}

// ── 候補 ───────────────────────────────────────────────

/** 区分（def）の候補の束。cfg.extra（自分で足したもの）は「マイ候補」の束として最後に足す */
export function groupsOf(def, cfg = {}, mineLabel = "マイ候補") {
  const groups = (def.groups || []).map(g => ({
    id: g.id,
    label: g.label,
    items: g.items.map(r => {
      const it = norm(r);
      if (it.lv == null && g.lv) it.lv = g.lv;
      return it;
    }),
  }));
  const extra = (cfg.extra || []).filter(t => typeof t === "string" && t.trim());
  if (extra.length) {
    groups.push({ id: "mine", label: mineLabel, mine: true, items: extra.map(t => ({ t, id: "mine:" + t, mine: true })) });
  }
  return groups;
}

/** 使える候補の一覧（外したもの・外したむずかしさを除く）。g はどの束か */
export function candidates(def, cfg = {}, mineLabel) {
  const off = new Set(cfg.off || []);
  const lvOff = new Set(cfg.lvOff || []);
  const out = [];
  for (const g of groupsOf(def, cfg, mineLabel)) {
    for (const it of g.items) {
      if (off.has(it.id)) continue;
      if (it.lv && lvOff.has(it.lv)) continue;
      if (cfg.noReal && it.real) continue; // リアル系（ゲームの外でやる罰ゲーム）を出さない
      out.push({ ...it, g: g.id });
    }
  }
  return out;
}

/** 候補の総数（外したものも数える） */
export function totalOf(def, cfg = {}) {
  return groupsOf(def, cfg).reduce((n, g) => n + g.items.length, 0);
}

/** データで off: true にしてある（はじめは外しておく）もの */
export function defaultOff(def) {
  const ids = [];
  for (const g of def.groups || []) for (const r of g.items) if (typeof r === "object" && r.off) ids.push(norm(r).id);
  return ids;
}

/** 罰ゲームの「だれがやるか」（共通＋ゲームだけのもの。game.commonConditions: false ならゲームのものだけ） */
export function condDef(game) {
  const common = game.commonConditions === false ? [] : COMMON.conditions;
  return { groups: [{ id: "cond", label: "だれがやる", items: [...common, ...(game.conditions || [])] }] };
}

/** 罰ゲーム（強さごとの束）。1人ずつのゲーム（game.teams: false）ではチームのゲームだけのものを外す */
export function penDef(game) {
  const all = [...COMMON.penalties.filter(p => !(p.teamGame && game.teams === false)), ...(game.penalties || [])];
  return {
    groups: PEN_LEVELS.map(L => ({ id: "lv" + L.lv, label: L.label, items: all.filter(p => p.lv === L.lv) })).filter(g => g.items.length),
  };
}

export const classicDef = game => ({ groups: game.classics || [] });
export const findSec = (game, id) => game.sections.find(s => s.id === id);

// ── えらぶ ─────────────────────────────────────────────

/**
 * pool から n 個えらぶ。
 * - 同じものは2回えらばない
 * - 同じ tag のものは1つまで（「しゃがみ撃ち」と「ジャンプ撃ち」が同時に出ない）
 * - avoid（ほかの人が使ったもの）はなるべく避ける。足りなければ使う（dup の印をつける）
 */
export function pickN(pool, n, rng, { avoid = new Set(), tags = [] } = {}) {
  const items = [];
  const used = new Set();
  const usedTags = new Set(tags);
  let dup = false;
  const ok = c => !used.has(idOf(c)) && !tagsOf(c).some(t => usedTags.has(t));
  for (let i = 0; i < n; i++) {
    let list = pool.filter(c => ok(c) && !avoid.has(idOf(c)));
    let isDup = false;
    if (!list.length) {
      list = pool.filter(ok);
      isDup = list.length > 0;
    }
    if (!list.length) break;
    const c = pickOne(list, rng);
    used.add(idOf(c));
    tagsOf(c).forEach(t => usedTags.add(t));
    items.push(isDup ? { ...c, dup: true } : c);
    if (isDup) dup = true;
  }
  return { items, dup };
}

/**
 * 1人だけに引くときのロール構成。「全員タンク」のような all の構成はそのまま、
 * それ以外（「ロール固定（1-2-2）」など）は自由（-1）。★先頭の構成を使うと、OW では1人のとき必ずタンクになっていた
 */
export function soloComp(sec, compIdx) {
  const comp = (sec.comps || [])[compIdx];
  return comp && comp.all ? compIdx : -1;
}

/** pickN に「まわりで使っている印」（extTags）も渡す。それで足りなくなるときは、印を見ないで引いたほうを使う */
function pickAround(pool, n, rng, opts, extTags) {
  if (!extTags || !extTags.length) return pickN(pool, n, rng, opts);
  const a = pickN(pool, n, rng, { ...opts, tags: [...(opts.tags || []), ...extTags] });
  if (a.items.length >= n) return a;
  const b = pickN(pool, n, rng, opts);
  return b.items.length > a.items.length ? b : a;
}

/** ロール構成から、1人ずつの「どの束から引くか」を作る（"*" は自由）。だれがどのロールかはランダム */
export function compSlots(sec, compIdx, n, rng) {
  const comp = (sec.comps || [])[compIdx] || null;
  let slots = [];
  if (comp && comp.all) slots = Array(n).fill(comp.all);
  else if (comp && comp.slots) slots = comp.slots.slice(0, n);
  while (slots.length < n) slots.push("*");
  return shuffle(slots, rng);
}

/** ハンデ（lv）の人の候補: むずかしさのしぼりこみは見ずに、その lv のもの（と lv のないマイ候補）だけ。なければふつうの候補 */
export function poolForLv(def, cfg, lv) {
  if (!lv) return candidates(def, cfg);
  const sub = candidates(def, { ...cfg, lvOff: [] }).filter(c => !c.lv || c.lv === lv);
  return sub.length ? sub : candidates(def, cfg);
}

/**
 * 区分 sec を nPlayers 人ぶん引く。
 * 返り値: { same: [items] }（全員おなじ） / { per: [{ items, slot, hlv }] }（1人ずつ） / { empty: true }
 * avoid は「もう使ったもの」（かぶりなしのとき避ける）。引いたものは足していく
 * lvs は1人ずつのハンデのむずかしさ（null なら使わない。levels のある項目だけ効く）
 * ext は、ほかの項目ですでに出ている印（tag）。{ same: [印] }（全員おなじのとき）/ { per: [[1人目の印], …] }。
 *   同じ印のものは出さない（ジャンプ禁止×ジャンプ中しか撃てない、麻雀の門前の役×必ず鳴く などを、項目をまたいでも出さない）
 */
export function drawSection(sec, cfg, nPlayers, rng, avoid = new Set(), lvs = null, ext = null) {
  const pool = candidates(sec, cfg);
  const useLv = !!(sec.levels && lvs && lvs.some(Boolean));
  if (!pool.length && !useLv) return { empty: true };
  const n = clampInt(cfg.count, 1, Math.min(sec.max || 1, MAX_COUNT));
  if (cfg.deal === "same") {
    if (!pool.length) return { empty: true };
    return { same: pickAround(pool, n, rng, {}, ext && ext.same).items.map(slim) };
  }
  const slots = compSlots(sec, cfg.comp, nPlayers, rng);
  // ロールが決まっている人から先に引く（自由の人が先に取って足りなくなるのを防ぐ）
  const order = [...Array(nPlayers).keys()].sort((a, b) => (slots[a] === "*") - (slots[b] === "*"));
  const per = new Array(nPlayers);
  let dup = false;
  let missing = false;
  for (const i of order) {
    const slot = slots[i];
    const hlv = useLv && lvs[i] ? lvs[i] : undefined;
    const base = hlv ? poolForLv(sec, cfg, hlv) : pool;
    let sub = slot === "*" ? base : base.filter(c => c.g === slot);
    let fell = false;
    if (!sub.length) {
      sub = base;
      fell = missing = slot !== "*";
    }
    const r = pickAround(sub, n, rng, { avoid: cfg.unique ? avoid : new Set() }, ext && ext.per && ext.per[i]);
    if (cfg.unique) {
      r.items.forEach(c => avoid.add(idOf(c)));
      if (r.dup) dup = true;
    }
    per[i] = { items: r.items.map(slim), slot: slot === "*" || fell ? undefined : slot, hlv };
  }
  return { per, dup, missing };
}

// ── あそぶ人・ランク・チーム ───────────────────────────

/** あそぶ人をそろえる。名前だけ（文字）でも {name, rank} でもよい（rank はランクの表の何番目か・1から。0 はなし） */
export function normPlayers(players) {
  return (Array.isArray(players) ? players : []).slice(0, MAX_PLAYERS).map((p, i) => {
    const o = typeof p === "string" ? { name: p } : p && typeof p === "object" ? p : {};
    const name = (typeof o.name === "string" ? o.name : "").trim().slice(0, 12) || `プレイヤー${i + 1}`;
    return { name, rank: Number.isInteger(o.rank) && o.rank > 0 ? o.rank : 0 };
  });
}

/** ランクの名前 → 何番目か（1から・ないときは 0） */
export function rankIndex(game, label) {
  const i = (game.ranks || []).indexOf(label);
  return i >= 0 ? i + 1 : 0;
}
export function rankLabel(game, score) {
  const r = game.ranks || [];
  if (!score || !r.length) return "";
  return r[clampInt(score, 1, r.length) - 1];
}

/** n 人を k チームに分けるときの人数（差は1人まで。前のチームが多い） */
export function teamSizes(n, k) {
  const base = Math.floor(n / k);
  return Array.from({ length: k }, (_, i) => base + (i < n % k ? 1 : 0));
}

/** assign（1人ずつ何番目のチームか）→ チームごとの人の番号 */
export function teamsOf(assign, k) {
  const out = Array.from({ length: k }, () => []);
  assign.forEach((t, i) => out[t] && out[t].push(i));
  return out;
}

export function validAssign(assign, n, k) {
  return Array.isArray(assign) && assign.length === n && assign.every(t => Number.isInteger(t) && t >= 0 && t < k);
}

/** 人数が変わったとき、自分で決めたチームを人数に合わせる（増えた人は少ないチームへ） */
export function fitAssign(assign, n, k) {
  const a = (Array.isArray(assign) ? assign : []).slice(0, n).map(t => (Number.isInteger(t) && t >= 0 && t < k ? t : 0));
  while (a.length < n) {
    const cnt = teamsOf(a, k).map(m => m.length);
    a.push(cnt.indexOf(Math.min(...cnt)));
  }
  return a;
}

/** ランクのない人は、ランクのある人の平均として数える */
function scoresOf(P) {
  const ranked = P.filter(p => p.rank > 0);
  const avg = ranked.length ? ranked.reduce((a, p) => a + p.rank, 0) / ranked.length : 0;
  return P.map(p => (p.rank > 0 ? p.rank : avg));
}

/** チームの平均ランクのいちばん上といちばん下の差 */
function spreadOf(a, scores, k) {
  const sum = Array(k).fill(0);
  const cnt = Array(k).fill(0);
  a.forEach((t, i) => {
    sum[t] += scores[i];
    cnt[t]++;
  });
  const avg = sum.map((x, t) => (cnt[t] ? x / cnt[t] : 0));
  return Math.max(...avg) - Math.min(...avg);
}

/** チームの名前を入れかえただけのものを同じと見る */
function canonKey(a) {
  const map = new Map();
  return a.map(t => (map.has(t) ? map.get(t) : (map.set(t, map.size), map.size - 1))).join("");
}

/**
 * チームに分ける。返り値は assign（1人ずつ何番目のチームか）。
 * how: "balance" = ランクの平均がなるべくそろうように（同じくらい平らな分け方の中からランダム。押すたびに変わる）
 *      "random" = 人数だけそろえてランダム（ランクがだれにもないときの balance もこれ）
 */
export function splitTeams(players, k, how, rng) {
  const P = normPlayers(players);
  const n = P.length;
  if (n < 2) return Array(n).fill(0);
  k = Math.min(clampInt(k, 2, MAX_TEAMS), n);
  const sizes = teamSizes(n, k);
  const randomOne = () => {
    const order = shuffle([...Array(n).keys()], rng);
    const a = Array(n);
    let pos = 0;
    sizes.forEach((sz, t) => {
      for (let j = 0; j < sz; j++) a[order[pos++]] = t;
    });
    return a;
  };
  if (how !== "balance" || !P.some(p => p.rank > 0)) return randomOne();
  const scores = scoresOf(P);
  const found = new Map();
  for (let r = 0; r < 60; r++) {
    const a = randomOne();
    let s = spreadOf(a, scores, k);
    for (let improved = true; improved; ) {
      improved = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (a[i] === a[j]) continue;
          [a[i], a[j]] = [a[j], a[i]];
          const s2 = spreadOf(a, scores, k);
          if (s2 < s - 1e-9) {
            s = s2;
            improved = true;
          } else [a[i], a[j]] = [a[j], a[i]];
        }
      }
    }
    const key = canonKey(a);
    if (!found.has(key)) found.set(key, { a, s });
  }
  const list = [...found.values()];
  const best = Math.min(...list.map(x => x.s));
  // いちばん平らなものと、ほぼ同じ（平均の差が 0.4 段まで）ものから選ぶ
  return pickOne(list.filter(x => x.s <= best + 0.41), rng).a;
}

/**
 * ランクでハンデ: 1人ずつのむずかしさ（ランクが低いほう 1 ゆるめ … 高いほう 3 鬼）。
 * ランクの順番の上・中・下で3つに分ける。ランクのない人・みんなの差が小さい（rankTier 段より小さい）ときは null
 */
export function handicapLevels(game, players) {
  const P = normPlayers(players);
  const vals = P.filter(p => p.rank > 0).map(p => p.rank);
  const tier = game.rankTier || 3;
  if (vals.length < 2 || Math.max(...vals) - Math.min(...vals) < tier) return P.map(() => null);
  return P.map(p => {
    if (!p.rank) return null;
    const lower = vals.filter(v => v < p.rank).length;
    const same = vals.filter(v => v === p.rank).length;
    const pos = (lower + (same - 1) / 2) / (vals.length - 1);
    return pos < 0.34 ? 1 : pos < 0.67 ? 2 : 3;
  });
}

// ── 設定 ───────────────────────────────────────────────

export const DEALS_CLASSIC = ["same", "team", "each"]; // 全員おなじ / チームごと / 1人ずつ
export const DEALS_SEC = ["each", "team", "same"];

export function defaultSectionCfg(sec) {
  return {
    on: sec.on !== false,
    deal: sec.deal === "same" ? "same" : "each",
    unique: !!sec.unique,
    count: 1,
    comp: 0,
    off: defaultOff(sec),
    extra: [],
    lvOff: [],
  };
}

export function defaultSettings(game) {
  return {
    count: 1,
    mode: "classic",
    fast: false,
    rankOn: false, // あそぶ人にランクも入れる
    handicap: false, // ランクでハンデ（1人ずつちがう縛りのとき）
    team: { on: false, how: "balance", k: 2, assign: [] }, // assign = いまのチーム（1人ずつ何番目のチームか）
    // 縛る人（2026-12-02 ユーザー「縛りをする人を選ぶとかできる？」→「両方つくって」）
    //   how: "all" 全員 / "pick" 選んだ人だけ / "gacha" 引くたびにガチャで n 人
    //   free: 縛らない人（gacha のときはガチャに入れない人）の何番目か（名前と同じ順）
    bind: { how: "all", n: 1, free: [] },
    classic: { count: 1, deal: "same", off: defaultOff(classicDef(game)), extra: [], lvOff: [] },
    sec: Object.fromEntries(game.sections.map(s => [s.id, defaultSectionCfg(s)])),
    pen: {
      on: true,
      cond: { off: [], extra: [] },
      list: { off: [], extra: [], lvOff: [], noReal: false }, // noReal = リアル系（real: true）は出さない
      pick: { cond: "", pen: "" }, // 自分で選んだ「だれが」「なにを」の id（"" = ガチャで引く）
    },
  };
}

/** 保存してあった設定を、いまのデータの形に合わせて読む（知らない項目は捨てる） */
export function mergeSettings(def, saved) {
  const out = structuredClone(def);
  if (!saved || typeof saved !== "object") return out;
  const take = (dst, src) => {
    for (const k of Object.keys(dst)) {
      if (!(k in src)) continue;
      const a = dst[k];
      const b = src[k];
      if (Array.isArray(a)) {
        if (Array.isArray(b)) dst[k] = b.filter(x => typeof x === "string" || typeof x === "number").slice(0, 500);
      } else if (a && typeof a === "object") {
        if (b && typeof b === "object" && !Array.isArray(b)) take(a, b);
      } else if (typeof a === typeof b) {
        dst[k] = b;
      }
    }
  };
  take(out, saved);
  for (const c of Object.values(out.sec)) {
    c.count = clampInt(c.count, 1, MAX_COUNT);
    c.comp = clampInt(c.comp, 0, 50);
    c.extra = c.extra.slice(0, MAX_EXTRA);
    if (!DEALS_SEC.includes(c.deal)) c.deal = "each";
  }
  out.classic.count = clampInt(out.classic.count, 1, MAX_COUNT);
  if (!DEALS_CLASSIC.includes(out.classic.deal)) out.classic.deal = "same";
  if (!["classic", "custom"].includes(out.mode)) out.mode = "classic";
  out.team.k = clampInt(out.team.k, 2, MAX_TEAMS);
  if (!TEAM_HOW.includes(out.team.how)) out.team.how = "balance";
  out.team.assign = out.team.assign.filter(t => Number.isInteger(t)).slice(0, MAX_PLAYERS);
  if (!BIND_HOW.includes(out.bind.how)) out.bind.how = "all";
  out.bind.n = clampInt(out.bind.n, 1, MAX_PLAYERS);
  out.bind.free = [...new Set(out.bind.free.filter(i => Number.isInteger(i) && i >= 0 && i < MAX_PLAYERS))].sort((a, b) => a - b);
  return out;
}

export const BIND_HOW = ["all", "pick", "gacha"]; // 縛る人: 全員 / 選んだ人だけ / ガチャで決める

/**
 * 縛る人を決める。{ bound: [何番目か], how }。
 * 「選ぶ」は free に入っていない人。「ガチャ」は free に入っていない人から n 人をランダムに（引くたびに変わる）。
 * だれも残らないときは全員。1人のときはいつも全員
 */
export function chooseBound(S, n, rng) {
  const all = [...Array(n).keys()];
  const b = S.bind || {};
  if (n < 2 || !["pick", "gacha"].includes(b.how)) return { bound: all, how: "all" };
  const free = new Set((b.free || []).filter(i => Number.isInteger(i) && i < n));
  let cand = all.filter(i => !free.has(i));
  if (!cand.length) cand = all;
  if (b.how === "pick") return { bound: cand, how: "pick" };
  const k = clampInt(b.n, 1, cand.length);
  return { bound: shuffle(cand, rng).slice(0, k).sort((x, y) => x - y), how: "gacha" };
}

/** i 番目の人が「縛らない人」か（結果の free） */
export const isFree = (res, i) => !!(res.free && res.free.includes(i));
/** members のうち、縛る人だけ */
const boundIn = (res, members) => members.filter(i => !isFree(res, i));

// ── 引く ───────────────────────────────────────────────

function newResult(game, P, mode) {
  return {
    v: 1,
    game: game.id,
    mode,
    at: Date.now(),
    players: P.map(p => p.name),
    ranks: null, // 1人ずつのランクの名前（だれかに入っているときだけ）
    teams: null, // チームに分けたとき [{ name, members: [人の番号], cards: [チームごとの縛り], avg }]
    cards: [], // 全員おなじもの（大きなカード）
    each: P.map(p => ({ name: p.name, rows: [] })), // 1人ずつのもの
    pen: null,
    notes: [],
    seq: 0,
  };
}

const note = (res, t) => {
  if (!res.notes.includes(t)) res.notes.push(t);
};

function setTeams(res, game, P, assign, k) {
  res.teams = teamsOf(assign, k).map((members, t) => {
    const team = { name: TEAM_NAMES[t], members, cards: [] };
    const rs = members.map(i => P[i].rank).filter(Boolean);
    if (rs.length && game.ranks) team.avg = rankLabel(game, Math.round(rs.reduce((a, b) => a + b, 0) / rs.length));
    return team;
  });
}

/** i 番目の人のチーム（チームがないときは -1） */
export const teamIdxOf = (res, i) => (res.teams ? res.teams.findIndex(t => t.members.includes(i)) : -1);
/** 同じチームの人（チームがないときは全員） */
function mates(res, i) {
  const t = teamIdxOf(res, i);
  return t >= 0 ? res.teams[t].members : res.each.map((_, j) => j);
}
/** 1人ずつ引くときのまとまり（チームがあればチームごと） */
function squads(res) {
  return res.teams ? res.teams.map(t => t.members).filter(m => m.length) : [res.each.map((_, i) => i)];
}

/** members のまわりで、項目 secId でもう使ったもの（全員の札・その人たちのチームの札・その人たちの行） */
function usedIn(res, secId, members) {
  const set = new Set();
  const add = items => items.forEach(it => set.add(idOf(it)));
  const isSec = c => c.kind === "sec" && c.sec === secId;
  res.cards.filter(isSec).forEach(c => add(c.items));
  const mine = new Set(members);
  (res.teams || []).forEach(t => t.members.some(i => mine.has(i)) && t.cards.filter(isSec).forEach(c => add(c.items)));
  members.forEach(i => res.each[i].rows.filter(isSec).forEach(r => add(r.items)));
  return set;
}

/**
 * members のまわりで、もう出ている印（tag）。全員の札・その人たちのチームの札・その人たちの行。
 * members が null なら結果の全部。skip(札か行) が true のものは数えない（引き直すとき）
 */
export function tagsAround(res, members = null, skip = () => false) {
  const set = new Set();
  const addIt = it => tagsOf(it).forEach(t => set.add(t));
  const addCard = c => {
    if (skip(c)) return;
    if (c.kind === "classic") addIt(c);
    else (c.items || []).forEach(addIt);
  };
  const all = members == null;
  const mine = new Set(all ? res.each.map((_, i) => i) : members);
  res.cards.forEach(addCard);
  (res.teams || []).forEach(t => (all || t.members.some(i => mine.has(i))) && t.cards.forEach(addCard));
  mine.forEach(i => res.each[i] && res.each[i].rows.forEach(r => !skip(r) && r.items.forEach(addIt)));
  return [...set];
}

const rowOf = (sec, cell, from) => {
  const row = { kind: "sec", sec: sec.id, label: sec.label, items: cell.items };
  if (cell.slot) row.slot = cell.slot;
  if (cell.hlv) row.hlv = cell.hlv;
  if (from != null) row.from = from;
  return row;
};

/** 王道縛りの {x}・{weapon} などを埋める */
function fillClassic(c, game, S, rng) {
  const x = c.pick && c.pick.length ? pickOne(c.pick, rng) : null;
  const cache = {};
  const rep = s =>
    s == null
      ? s
      : String(s).replace(/\{(\w+)\}/g, (m, k) => {
          if (k === "x") return x ?? m;
          if (!(k in cache)) {
            const sec = findSec(game, k);
            if (!sec) return m;
            const pool = candidates(sec, S.sec[k] || defaultSectionCfg(sec));
            cache[k] = pool.length ? pickOne(pool, rng).t : "？";
          }
          return cache[k];
        });
  const card = { kind: "classic", id: idOf(norm(c)), t: rep(c.t), lv: c.lv };
  const d = rep(c.d);
  if (d) card.d = d;
  if (c.tag != null) card.tag = c.tag;
  if (c.each) card.each = c.each;
  return card;
}

/**
 * 王道縛りを1つ足す。each があれば、その項目も targets の人たちに1人ずつ引いて下の一覧に足す。
 * batch は、いっしょに引いた王道縛り（まだ結果に入っていない）。その印も見て、each の項目でぶつかるものを出さない
 */
function addClassic(res, game, S, c, rng, targets, batch = []) {
  const card = fillClassic(c, game, S, rng);
  card.k = ++res.seq;
  if (c.each) addEach(res, game, S, c.each, rng, targets, card.k, batch.filter(b => b !== c).flatMap(tagsOf));
  return card;
}

/** 項目 secId を targets の人たちに1人ずつ引く（チームがあればチームの中でかぶりなし・ロール構成） */
function addEach(res, game, S, secId, rng, targets, from, batchTags = []) {
  const sec = findSec(game, secId);
  if (!sec) return;
  const base = { ...(S.sec[secId] || defaultSectionCfg(sec)), deal: "each", count: 1 };
  const byTeam = new Map();
  for (const i of targets) {
    const t = teamIdxOf(res, i);
    if (!byTeam.has(t)) byTeam.set(t, []);
    byTeam.get(t).push(i);
  }
  for (const grp of byTeam.values()) {
    const avoid = usedIn(res, secId, mates(res, grp[0]));
    const ext = { per: grp.map(i => [...tagsAround(res, [i]), ...batchTags]) };
    const out = drawSection(sec, targets.length === 1 ? { ...base, comp: soloComp(sec, base.comp) } : base, grp.length, rng, avoid, null, ext);
    if (out.empty) {
      note(res, `${sec.label}の候補が0なので、引けませんでした`);
      return;
    }
    out.per.forEach((cell, j) => res.each[grp[j]].rows.push(rowOf(sec, cell, from)));
  }
}

/** 配り方: 1人なら全員おなじ・チームがないのに「チームごと」なら全員おなじ */
function dealOf(res, deal) {
  if (res.players.length === 1) return deal === "each" ? "each" : "same";
  if (deal === "team" && !res.teams) return "same";
  return deal;
}

function drawClassicInto(res, game, S, rng, lvs) {
  const cfg = S.classic;
  const def = classicDef(game);
  const count = clampInt(cfg.count, 1, MAX_COUNT);
  const pool = candidates(def, cfg);
  const all = boundIn(res, res.each.map((_, i) => i)); // 縛る人だけ（縛らない人には配らない）
  const deal = res.players.length === 1 ? "same" : dealOf(res, cfg.deal);
  const hasLv = deal === "each" && lvs && lvs.some(Boolean);
  if (!pool.length && !hasLv) {
    note(res, "王道縛りの候補が0です。むずかしさか候補を見直してください");
    return;
  }
  if (deal === "each") {
    const avoid = new Set();
    res.each.forEach((p, i) => {
      if (isFree(res, i)) return;
      const hlv = lvs && lvs[i];
      const base = hlv ? poolForLv(def, cfg, hlv) : pool;
      const solo = base.filter(c => !c.team);
      const r = pickN(solo.length ? solo : base, count, rng, { avoid });
      r.items.forEach(c => avoid.add(idOf(c)));
      const row = { kind: "classic", label: "縛り", items: [] };
      if (hlv) row.hlv = hlv;
      p.rows.unshift(row);
      row.items = r.items.map(c => addClassic(res, game, S, c, rng, [i], r.items));
    });
  } else if (deal === "team") {
    const shared = sharedPool(pool, res);
    for (const t of res.teams) {
      const tb = boundIn(res, t.members);
      if (!tb.length) continue; // このチームはだれも縛らない
      const got = pickN(shared, count, rng).items;
      for (const c of got) t.cards.push(addClassic(res, game, S, c, rng, tb, got));
    }
  } else {
    const shared = sharedPool(pool, res);
    const got = pickN(shared, count, rng).items;
    for (const c of got) res.cards.push(addClassic(res, game, S, c, rng, all, got));
  }
}

/**
 * 全員・チームでおなじ王道縛りを引くときの候補。eachOnly: true（麻雀の「役満チャレンジ」など）は、
 * 2人以上に同じものを配るとだれも和了れない卓になるので、1人ずつ配るとき（と1人のとき）だけ出す
 */
function sharedPool(pool, res) {
  if (boundIn(res, res.each.map((_, i) => i)).length <= 1) return pool;
  const p = pool.filter(c => !c.eachOnly);
  return p.length ? p : pool;
}

function drawCustomInto(res, game, S, rng, lvs) {
  let any = false;
  for (const sec of game.sections) {
    const cfg = S.sec[sec.id];
    if (!cfg || !cfg.on) continue;
    any = true;
    const deal = dealOf(res, cfg.deal);
    const empty = () => note(res, `${sec.label}の候補が0なので、引けませんでした`);
    if (deal === "same" || deal === "team") {
      // チームごと: だれも縛らないチームには配らない
      const targets = deal === "same" ? [null] : res.teams.filter(t => boundIn(res, t.members).length);
      for (const t of targets) {
        const out = drawSection(sec, { ...cfg, deal: "same" }, 1, rng, new Set(), null, { same: tagsAround(res, t ? boundIn(res, t.members) : null) });
        if (out.empty) {
          empty();
          break;
        }
        (t ? t.cards : res.cards).push({ kind: "sec", sec: sec.id, label: sec.label, items: out.same, k: ++res.seq });
      }
      continue;
    }
    // 縛る人が1人だけなら、1人のときと同じ（ロール構成は「全員〇〇」だけ効く・OW のタンク固定の二の舞にしない）
    const solo = boundIn(res, res.each.map((_, i) => i)).length === 1;
    for (const all of squads(res)) {
      const grp = boundIn(res, all);
      if (!grp.length) continue;
      const ext = { per: grp.map(i => tagsAround(res, [i])) };
      const out = drawSection(sec, solo ? { ...cfg, deal: "each", comp: soloComp(sec, cfg.comp) } : { ...cfg, deal: "each" }, grp.length, rng, new Set(), lvs && grp.map(i => lvs[i]), ext);
      if (out.empty) {
        empty();
        break;
      }
      out.per.forEach((cell, j) => res.each[grp[j]].rows.push(rowOf(sec, cell)));
      if (out.dup) note(res, `${sec.label}の候補が人数より少ないので、かぶりがあります`);
      if (out.missing) note(res, `${sec.label}：ロール構成の候補が足りないので、ほかの候補から引きました`);
    }
  }
  if (!any) note(res, "引く項目がありません。カスタム縛りで項目をオンにしてください");
}

/**
 * 「だれがやるか」を結果の文にする。罰ゲームは負けた側がやる。
 * ctx.teams: チームに分けている / ctx.solo: 1人。game.condPrefix: false のゲーム（麻雀など）は書いたまま
 */
export function condText(game, c, ctx = {}) {
  if (game.condPrefix === false) return c.t;
  if (ctx.solo) return "負けたら";
  if (c.all) return ctx.teams ? "負けたチーム全員" : "負けたら全員";
  return ctx.teams ? `負けたチームで、${c.t}` : `負けたら、${c.t}`;
}

/** 罰ゲームの欄で「自分で選ぶ」にした候補（外したものでも選べる・なければ null） */
export function findPick(def, cfg, mineLabel, id) {
  if (!id) return null;
  for (const g of groupsOf(def, cfg, mineLabel)) for (const it of g.items) if (it.id === id) return { ...it, g: g.id };
  return null;
}

/** w（出やすさ）を見て1つえらぶ */
function pickW(list, rng) {
  const ws = list.map(x => (Number.isFinite(x.w) && x.w > 0 ? x.w : 1));
  let r = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((r -= ws[i]) < 0) return list[i];
  return list[list.length - 1];
}

/**
 * 罰ゲームを引く（prev があれば、なるべく前とちがうものに）。
 * cfg.pick.cond / cfg.pick.pen に id があれば、そこは「自分で選んだもの」で固定（ガチャで引かない）
 */
export function drawPenalty(game, cfg, rng, prev = null, ctx = {}) {
  const pick = cfg.pick || {};
  const fixedCond = findPick(condDef(game), cfg.cond, "マイ条件", pick.cond);
  const fixedPen = findPick(penDef(game), cfg.list, "マイ罰ゲーム", pick.pen);
  const conds = candidates(condDef(game), cfg.cond, "マイ条件").map(c => ({ ...c, t: condText(game, c, ctx) }));
  const pens = candidates(penDef(game), cfg.list, "マイ罰ゲーム");
  if (!pens.length && !fixedPen) return { empty: true };
  const notPrev = (list, t) => {
    const l = list.filter(x => x.t !== t);
    return l.length ? l : list;
  };
  let cond;
  if (fixedCond) cond = { ...fixedCond, t: condText(game, fixedCond, ctx) };
  else if (conds.length) cond = pickW(notPrev(conds, prev?.cond?.t), rng);
  else cond = { t: condText(game, { t: "全員", all: true }, ctx), all: true };
  // ★「全員」に1人しかできない罰ゲーム（one: true・指示役やタンクをやる）は組ませない。
  //   いまの縛りと同じ印（tag）の罰ゲーム（縛り「リーチ禁止」×罰「次の対局はリーチ禁止」）も出さない。どれもだめなら気にせず引く
  //   1人で遊ぶときは、相手がいないとできないもの（multi: true・「〜様と呼ぶ」「みんなが決める」など）も出さない
  const used = new Set(ctx.tags || []);
  const fits = p => !(cond.all && p.one) && !(ctx.solo && p.multi) && !tagsOf(p).some(t => used.has(t));
  const okPens = pens.filter(fits);
  const pen = fixedPen || pickOne(notPrev(okPens.length ? okPens : pens, prev?.pen?.t), rng);
  const out = { cond: slim(cond), pen: slim(pen) };
  if (cond.all) out.cond.all = true;
  if (cond.roulette) out.cond.roulette = true;
  return out;
}

/**
 * 「キルが一番少ない人」のように、同じ数の人が何人かいるかもしれない条件か。
 * そのときは「その人たち全員でやる」（結果とコピー文に一言出す）
 */
export const isTie = c => !!c && !c.all && !c.roulette && /(一番|いちばん)(少な|多|低|高)/.test(c.t || "");

/** 結果の形から、罰ゲームの文を作るときの ctx（tags はいま出ている縛りの印） */
export const penCtx = res => ({ teams: !!res.teams, solo: res.players.length === 1, tags: tagsAround(res) });

/**
 * 設定 S で1回引く。
 * players: 名前の配列、または [{ name, rank }]（rank はランクの表の何番目か・1から）
 * mode: "classic" 王道 / "custom" カスタム / "penalty" 罰ゲームだけ / "teams" チーム分けだけ
 * チーム: S.team.on のとき S.team.assign で分ける（形が合わなければ分け直す）。"teams" は毎回分け直す（自分で決めるときはそのまま）
 */
export function drawAll(game, S, players, rng, mode = S.mode) {
  const P = normPlayers(players);
  const res = newResult(game, P, mode);
  if (game.ranks && P.some(p => p.rank)) res.ranks = P.map(p => rankLabel(game, p.rank));
  const team = S.team || {};
  const k = Math.min(clampInt(team.k ?? 2, 2, MAX_TEAMS), Math.max(P.length, 2));
  if (P.length >= 2 && (mode === "teams" || team.on)) {
    const cur = validAssign(team.assign, P.length, k) ? team.assign : null;
    const keep = cur && (mode !== "teams" || team.how === "manual");
    setTeams(res, game, P, keep ? cur : splitTeams(P, k, team.how, rng), k);
  } else if (mode === "teams") {
    note(res, "チームに分けるのは2人からです");
  }
  const lvs = S.rankOn && S.handicap ? handicapLevels(game, P) : null;
  // 縛る人（全員でないときだけ res.free に縛らない人を入れる。チーム分けと罰ゲームには入ったまま）
  if (mode === "classic" || mode === "custom") {
    const b = chooseBound(S, P.length, rng);
    if (b.bound.length < P.length) {
      res.free = P.map((_, i) => i).filter(i => !b.bound.includes(i));
      res.bindHow = b.how;
    }
  }
  if (mode === "classic") drawClassicInto(res, game, S, rng, lvs);
  else if (mode === "custom") drawCustomInto(res, game, S, rng, lvs);
  if (mode === "penalty" || (mode !== "teams" && S.pen.on)) {
    const p = drawPenalty(game, S.pen, rng, null, penCtx(res));
    if (p.empty) note(res, "罰ゲームの候補が0です");
    else res.pen = p;
  }
  return res;
}

/** いまのチーム（assign）を結果から取り出す */
export function assignOf(res) {
  if (!res.teams) return null;
  const a = Array(res.players.length).fill(0);
  res.teams.forEach((t, ti) => t.members.forEach(i => (a[i] = ti)));
  return a;
}

/** なにも引けていないか */
export function isEmpty(res) {
  if (res.mode === "teams") return !res.teams;
  return !res.cards.length && !res.each.some(p => p.rows.length) && !res.pen && !(res.teams || []).some(t => t.cards.length);
}

// ── 引き直し ───────────────────────────────────────────

function removeFrom(res, k) {
  if (k == null) return;
  res.each.forEach(p => (p.rows = p.rows.filter(r => r.from !== k)));
}

/** 札（ti が null なら全員の cards[idx]、数ならそのチームの cards[idx]）だけ引き直す */
export function rerollCard(game, S, res, idx, rng, ti = null) {
  const list = ti == null ? res.cards : res.teams && res.teams[ti] && res.teams[ti].cards;
  const card = list && list[idx];
  if (!card) return false;
  const targets = boundIn(res, ti == null ? res.each.map((_, i) => i) : res.teams[ti].members);
  if (card.kind === "classic") {
    const pool = sharedPool(candidates(classicDef(game), S.classic), res);
    const others = list.filter((c, i) => i !== idx && c.kind === "classic");
    const tags = others.flatMap(tagsOf);
    const notOthers = pool.filter(c => !others.some(o => o.id === idOf(c)));
    const r = pickN(notOthers, 1, rng, { avoid: new Set([card.id]), tags });
    if (!r.items.length) return false;
    removeFrom(res, card.k);
    list[idx] = addClassic(res, game, S, r.items[0], rng, targets);
    return true;
  }
  const sec = findSec(game, card.sec);
  if (!sec) return false;
  const pool = candidates(sec, S.sec[card.sec] || defaultSectionCfg(sec));
  const ext = tagsAround(res, ti == null ? null : targets, x => x === card);
  const r = pickAround(pool, card.items.length || 1, rng, { avoid: new Set(card.items.map(idOf)) }, ext);
  if (!r.items.length) return false;
  card.items = r.items.map(it => slim({ ...it, dup: false }));
  return true;
}

/** 1人ずつの行（each[p].rows[r]）だけ引き直す */
export function rerollRow(game, S, res, p, r, rng) {
  const person = res.each[p];
  const row = person && person.rows[r];
  if (!row) return false;
  if (row.kind === "sec") {
    const sec = findSec(game, row.sec);
    if (!sec) return false;
    const cfg = S.sec[row.sec] || defaultSectionCfg(sec);
    let pool = row.hlv ? poolForLv(sec, cfg, row.hlv) : candidates(sec, cfg);
    if (row.slot) {
      const sub = pool.filter(c => c.g === row.slot);
      if (sub.length) pool = sub;
    }
    const avoid = new Set(row.items.map(idOf));
    if (cfg.unique) {
      mates(res, p).forEach(i => {
        if (i !== p) res.each[i].rows.filter(x => x.sec === row.sec).forEach(x => x.items.forEach(it => avoid.add(idOf(it))));
      });
    }
    const got = pickAround(pool, row.items.length || 1, rng, { avoid }, tagsAround(res, [p], x => x === row));
    if (!got.items.length) return false;
    row.items = got.items.map(slim);
    return true;
  }
  // 1人ずつの王道縛り：その人の縛りをまとめて引き直す
  const def = classicDef(game);
  const pool = (row.hlv ? poolForLv(def, S.classic, row.hlv) : candidates(def, S.classic)).filter(c => !c.team);
  const avoid = new Set(row.items.map(c => c.id));
  res.each.forEach((q, i) => {
    if (i !== p) q.rows.filter(x => x.kind === "classic").forEach(x => x.items.forEach(c => avoid.add(c.id)));
  });
  const ks = new Set(row.items.map(c => c.k));
  const ext = tagsAround(res, [p], x => x === row || ks.has(x.from));
  const got = pickAround(pool, row.items.length || 1, rng, { avoid }, ext);
  if (!got.items.length) return false;
  row.items.forEach(c => removeFrom(res, c.k));
  row.items = got.items.map(c => addClassic(res, game, S, c, rng, [p], got.items));
  return true;
}

export function rerollPenalty(game, S, res, rng) {
  const p = drawPenalty(game, S.pen, rng, res.pen, penCtx(res));
  if (p.empty) return false;
  res.pen = p;
  return true;
}

// ── 書き出し ───────────────────────────────────────────

const rowValue = r => r.items.map(i => i.t).join("・");
// 説明は「：」でつなぐ（説明の中にかっこがあると、かっこが二重になって読みにくい）
const classicLine = c => (c.d ? `${c.t}：${c.d}` : c.t);
const cardLine = c => (c.kind === "classic" ? classicLine(c) : `${c.label}：${rowValue(c)}`);

/** Discord などにそのまま貼れる文（url があれば最後の行に。部屋なら招待リンク） */
export function resultText(res, gameName, siteName = "縛りガチャ", url = "") {
  const L = [`【${siteName}｜${gameName}】`];
  const solo = res.players.length === 1;
  // ★「おまかせエージェント」のように、中身が人ごとの行（エージェント ヴィトー）に出る王道は書かない
  //   （前は「おまかせエージェント／エージェント ヴィトー」と重かった）
  const eachSecs = new Set(res.each.flatMap(p => p.rows.filter(r => r.kind === "sec" && r.sec).map(r => r.sec)));
  const keep = c => !(c.each && eachSecs.has(c.each)); // 部屋・共有URLを通ると、行の中の札には kind がない
  const lines = res.cards.filter(keep).map(cardLine);
  if (solo && res.each[0]) {
    for (const r of res.each[0].rows) {
      if (r.kind === "classic") r.items.filter(keep).forEach(c => lines.push(classicLine(c)));
      else lines.push(`${r.label}：${rowValue(r)}`);
    }
  }
  // 縛る人を選んだ・ガチャで決めたときは、だれが縛られるかを先に書く
  const free = new Set(res.free || []);
  if (free.size) L.push(`■ 縛られる人${res.bindHow === "gacha" ? "（ガチャで決定）" : ""}：${res.players.filter((_, i) => !free.has(i)).join("・")}`);
  if (lines.length) {
    L.push(solo ? "■ 縛り" : free.size ? "■ 縛られる人の縛り" : "■ 全員の縛り");
    lines.forEach(l => L.push("・" + l));
  }
  const personLine = i => {
    const p = res.each[i];
    const nm = p.name + (res.ranks && res.ranks[i] ? `（${res.ranks[i]}）` : "");
    if (free.has(i)) return `・${nm}：縛りなし`;
    const parts = p.rows
      .map(r => (r.kind === "classic" ? r.items.filter(keep).map(c => c.t).join("・") : `${r.label} ${rowValue(r)}`))
      .filter(Boolean);
    if (!parts.length) return `・${nm}`;
    return `・${nm}：` + parts.join("／");
  };
  if (res.teams) {
    for (const t of res.teams) {
      if (!t.members.length) continue;
      L.push(`■ ${t.name}（${t.members.length}人${t.avg ? `・平均 ${t.avg}` : ""}）`);
      t.cards.filter(keep).forEach(c => L.push("・チームの縛り：" + cardLine(c)));
      t.members.forEach(i => L.push(personLine(i)));
    }
  } else if (!solo && res.each.some(p => p.rows.length)) {
    L.push("■ ひとりずつ");
    res.each.forEach((p, i) => p.rows.length && L.push(personLine(i)));
  }
  if (res.pen && res.pen.pen) {
    L.push("■ 罰ゲーム");
    L.push(`${res.pen.cond?.t || "負けたら"}${isTie(res.pen.cond) ? "（同じ数なら全員）" : ""} → ${res.pen.pen.t}${res.pen.who ? `（受ける人：${res.pen.who}）` : ""}`);
  }
  if (url) L.push(url);
  return L.join("\n");
}

// ── 共有URL（結果を URL の # に入れる）・部屋で配る結果 ─────

const str = (x, max = 80) => (typeof x === "string" ? x.slice(0, max) : "");
const secIdOf = x => (typeof x === "string" && /^\w{1,30}$/.test(x) ? x : "");

function cleanItem(i) {
  if (!i || typeof i !== "object") return null;
  const t = str(i.t);
  if (!t) return null;
  const o = { t };
  const d = str(i.d, 160);
  if (d) o.d = d;
  if ([1, 2, 3].includes(i.lv)) o.lv = i.lv;
  if (i.dup === true) o.dup = true;
  const e = secIdOf(i.each); // 王道の「おまかせ〇〇」の印（コピー文で、人ごとの行と重ねて書かないため）
  if (e) o.each = e;
  return o;
}
const cleanItems = a => (Array.isArray(a) ? a.slice(0, 10).map(cleanItem).filter(Boolean) : []);

function cleanCard(c) {
  if (!c || typeof c !== "object") return null;
  if (c.kind === "classic") {
    const it = cleanItem(c);
    return it && { kind: "classic", ...it };
  }
  const items = cleanItems(c.items);
  if (!items.length) return null;
  const o = { kind: "sec", label: str(c.label, 20), items };
  const s = secIdOf(c.sec);
  if (s) o.sec = s;
  return o;
}
const cleanCards = a => (Array.isArray(a) ? a.slice(0, 10).map(cleanCard).filter(Boolean) : []);

/** 外から来た結果（共有URL・部屋）を、表示してよい形にだけ整える。だめなら null */
export function cleanResult(r) {
  if (!r || typeof r !== "object" || r.v !== 1) return null;
  const players = Array.isArray(r.players) ? r.players.slice(0, MAX_PLAYERS).map(n => str(n, 20) || "？") : [];
  if (!players.length) return null;
  const out = {
    v: 1,
    game: str(r.game, 30),
    mode: ["classic", "custom", "penalty", "teams"].includes(r.mode) ? r.mode : "classic",
    at: Number.isFinite(r.at) ? r.at : Date.now(),
    players,
    ranks: null,
    teams: null,
    cards: cleanCards(r.cards),
    each: players.map((name, i) => {
      const src = Array.isArray(r.each) && r.each[i] && Array.isArray(r.each[i].rows) ? r.each[i].rows.slice(0, 10) : [];
      return {
        name,
        rows: src
          .map(row => {
            if (!row || typeof row !== "object") return null;
            const items = cleanItems(row.items);
            if (!items.length) return null;
            const o = { kind: row.kind === "classic" ? "classic" : "sec", label: str(row.label, 20), items };
            const s = secIdOf(row.sec);
            if (s && o.kind === "sec") o.sec = s;
            return o;
          })
          .filter(Boolean),
      };
    }),
    pen: null,
    notes: [],
    seq: 0,
  };
  if (Array.isArray(r.ranks)) {
    const ranks = players.map((_, i) => str(r.ranks[i], 20));
    if (ranks.some(Boolean)) out.ranks = ranks;
  }
  if (Array.isArray(r.teams)) {
    const seen = new Set();
    const teams = r.teams
      .slice(0, MAX_TEAMS)
      .map((t, ti) => {
        if (!t || typeof t !== "object") return null;
        const members = (Array.isArray(t.members) ? t.members : []).filter(i => Number.isInteger(i) && i >= 0 && i < players.length && !seen.has(i) && !!seen.add(i));
        const o = { name: str(t.name, 20) || TEAM_NAMES[ti], members, cards: cleanCards(t.cards) };
        const avg = str(t.avg, 20);
        if (avg) o.avg = avg;
        return o;
      })
      .filter(Boolean);
    if (teams.some(t => t.members.length)) out.teams = teams;
  }
  if (r.pen && typeof r.pen === "object") {
    const cond = cleanItem(r.pen.cond);
    const pen = cleanItem(r.pen.pen);
    if (pen) {
      out.pen = { cond: cond || { t: "負けたら" }, pen };
      if (r.pen.cond && r.pen.cond.all === true) out.pen.cond.all = true;
      if (r.pen.cond && r.pen.cond.roulette === true) out.pen.cond.roulette = true;
      const who = str(r.pen.who, 20);
      if (who) out.pen.who = who;
    }
  }
  // 縛らない人（縛る人を選んだ・ガチャで決めたとき）。全員が縛らない形は捨てる
  if (Array.isArray(r.free)) {
    const free = [...new Set(r.free.filter(i => Number.isInteger(i) && i >= 0 && i < players.length))].sort((a, b) => a - b);
    if (free.length && free.length < players.length) {
      out.free = free;
      if (r.bindHow === "pick" || r.bindHow === "gacha") out.bindHow = r.bindHow;
    }
  }
  return out;
}

function b64urlEncode(s) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** short: 説明文（d）を入れない（URL を短くする。Discord は1つのメッセージが2,000文字まで） */
export function encodeResult(res, { short = false } = {}) {
  const r = cleanResult(res);
  if (short && r) {
    const dropD = it => delete it.d;
    const card = c => (c.kind === "classic" ? dropD(c) : c.items.forEach(dropD));
    r.cards.forEach(card);
    (r.teams || []).forEach(t => t.cards.forEach(card));
    r.each.forEach(p => p.rows.forEach(row => row.items.forEach(dropD)));
  }
  return b64urlEncode(JSON.stringify(r));
}

export function decodeResult(s) {
  try {
    if (typeof s !== "string" || s.length > 20000) return null;
    return cleanResult(JSON.parse(b64urlDecode(s)));
  } catch {
    return null;
  }
}
