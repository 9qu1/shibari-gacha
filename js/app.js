// 縛りガチャ：ゲームのページの画面
// どのゲームでも同じ。ちがいは games/<id>.js のデータと registry.js の色・名前・人数だけ。

import { GAMES, SITE } from "../games/registry.js?v=5245646";
import * as E from "./engine.js?v=5245646";
import * as store from "./store.js?v=5245646";
import { h, $, $$, add, clear, toast, copyText } from "./dom.js?v=5245646";
import { reel, runReels, skipReels } from "./reel.js?v=5245646";
import { playGacha, skipGacha } from "./gacha.js?v=5245646";
import { createRoomClient } from "./room.js?v=5245646";

const gameId = document.body.dataset.game;
const meta = GAMES.find(g => g.id === gameId);
const BUILD = document.querySelector('meta[name="build"]')?.content || "dev";
const game = (await import(`../games/${gameId}.js?v=${encodeURIComponent(BUILD)}`)).default;

const MAX_P = Math.min(meta.maxPlayers || meta.teamSize, E.MAX_PLAYERS); // 「あそぶ人」の上限
const MAX_T = Math.min(meta.maxTeams || 2, E.MAX_TEAMS);
const hasRanks = Array.isArray(game.ranks) && game.ranks.length > 0;
const RW = game.rankWord || "ランク"; // ランクの呼び方（スプラは「ウデマエ」・麻雀は「強さ」）
const NOTEAM = game.teams === false; // チームに分けないゲーム（麻雀など）
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// 絵（Codex のオリジナルだけ・どのゲームでも同じ・README の「絵」）。結果の絵は先に読んでおく（最初の結果から出るように）
const ART = {
  result: new URL("../img/result.webp", import.meta.url).href,
  penalty: new URL("../img/penalty.webp", import.meta.url).href,
};
setTimeout(() => (new Image().src = ART.result), 1200);
const KEY = "game:" + gameId;
const HKEY = "history:" + gameId;
const RKEY = "ranks:" + gameId; // 1人ずつのランク（名前と同じ順）

const arr = x => (Array.isArray(x) ? x.map(v => (typeof v === "string" ? v : "")).slice(0, E.MAX_PLAYERS) : []);
let S = E.mergeSettings(E.defaultSettings(game), store.load(KEY, null));
S.count = E.clampInt(S.count, 1, MAX_P);
let names = arr(store.load("names", [])); // 名前はどのゲームでも共通
let ranks = arr(store.load(RKEY, []));
let history = (store.load(HKEY, []) || []).filter(r => r && r.v === 1).slice(0, 20);

// 部屋のホストのとき、部屋に入った人を「あそぶ人」に自動で入れる。
// links は names と同じ順で、部屋の人の id（ホストが手で足した人は ""）
const SKEY = "sync:" + gameId;
let links = [];
let syncSt = null; // { code, out: [ホストが外した人の id], own: { id: { n: 名前を直した, r: ランクを直した } }, noRank: ランクをわざと消した }
{
  const s = store.load(SKEY, null);
  if (s && typeof s === "object" && typeof s.code === "string") {
    links = arr(s.links);
    const own = {};
    if (s.own && typeof s.own === "object") for (const [id, o] of Object.entries(s.own)) if (o && typeof o === "object") own[id] = { n: !!o.n, r: !!o.r };
    syncSt = { code: s.code, out: (Array.isArray(s.out) ? s.out : []).filter(x => typeof x === "string").slice(0, 50), own, noRank: !!s.noRank };
  }
}
const saveSync = () => (syncSt ? store.save(SKEY, { ...syncSt, links }) : store.remove(SKEY));

const open = new Set(); // 「細かく」を開いているもの
let current = null; // 表示中の結果
let currentShared = false; // false / "url"（共有URLで開いた）/ "room"（部屋のホストの結果）
let spinning = false;
let teamDirty = false; // ランクを変えたあと、まだチームを分け直していない
let renderedSync = false; // あそぶ人の欄を「部屋の人で自動」の形で描いたか

const persist = () => store.save(KEY, S);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const imeGuard = e => {
  // 日本語の変換を確定する Enter で送られないように（Safari など）
  if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
};

function playerList() {
  return Array.from({ length: S.count }, (_, i) => ({
    name: String(names[i] || "").trim().slice(0, 12) || `プレイヤー${i + 1}`,
    rank: S.rankOn && hasRanks ? E.rankIndex(game, ranks[i]) : 0,
  }));
}

// ── チーム ─────────────────────────────────────────────

/** 1チームの人数より多いときは、かならずチームに分ける */
const teamForced = () => !NOTEAM && S.count > meta.teamSize;
const teamOn = () => !NOTEAM && S.count >= 2 && (S.team.on || teamForced());
function kTeams() {
  const need = Math.ceil(S.count / meta.teamSize);
  return Math.max(2, Math.min(Math.max(MAX_T > 2 ? S.team.k : 2, need), MAX_T, S.count));
}
/** いまのチーム（S.team.assign）を人数に合わせる。fresh なら分け直す（自分で決めるときは人数を合わせるだけ） */
function ensureAssign(fresh = false) {
  if (!teamOn()) return;
  const k = kTeams();
  if (S.team.how === "manual") S.team.assign = E.fitAssign(S.team.assign, S.count, k);
  else if (fresh || !E.validAssign(S.team.assign, S.count, k)) {
    S.team.assign = E.splitTeams(playerList(), k, S.team.how, Math.random);
    teamDirty = false;
  }
  persist();
}
/** 引くときの設定（人数で決まるチームを入れる） */
const drawSettings = () => ({ ...S, team: { ...S.team, on: teamOn(), k: kTeams() } });

// ── 部品 ────────────────────────────────────────────────

function seg(label, options, value, onPick, { cls = "" } = {}) {
  return h(
    "div",
    { class: "opt " + cls },
    label && h("div", { class: "opt-label" }, label),
    h(
      "div",
      { class: "seg", role: "radiogroup", "aria-label": label || "" },
      options.map(o =>
        h(
          "button",
          { type: "button", class: "seg-btn", role: "radio", "aria-checked": String(o.v === value), onclick: () => o.v !== value && onPick(o.v) },
          o.label,
        ),
      ),
    ),
  );
}

function sw(on, onToggle, label) {
  return h(
    "button",
    { type: "button", class: "switch", role: "switch", "aria-checked": String(!!on), "aria-label": label, onclick: () => onToggle(!on) },
    h("span", { class: "knob" }),
  );
}

/** スイッチ＋見出し＋一言 */
function lineOpt(on, onToggle, title, sub, { locked = false } = {}) {
  return h(
    "div",
    { class: "line-opt" },
    locked ? h("span", { class: "switch locked", "aria-hidden": "true" }, h("span", { class: "knob" })) : sw(on, onToggle, title),
    h("div", { class: "line-opt-text" }, h("strong", {}, title), sub && h("span", {}, sub)),
  );
}

/** むずかしさ・強さのしぼりこみ（全部は外せない） */
function levelChips(label, levels, lvOff, onChange) {
  return h(
    "div",
    { class: "opt" },
    h("div", { class: "opt-label" }, label),
    h(
      "div",
      { class: "chips" },
      levels.map(L => {
        const on = !lvOff.includes(L.lv);
        return h(
          "button",
          {
            type: "button",
            class: `chip lvchip lv${L.lv}`,
            "aria-pressed": String(on),
            onclick: () => {
              if (on && levels.filter(x => !lvOff.includes(x.lv)).length === 1) return toast("ひとつは残してね");
              onChange(on ? [...lvOff, L.lv] : lvOff.filter(x => x !== L.lv));
            },
          },
          L.label,
        );
      }),
    ),
  );
}

function details(key, label, body, rerender) {
  const isOpen = open.has(key);
  return h(
    "div",
    { class: "details" + (isOpen ? " open" : "") },
    h(
      "button",
      {
        type: "button",
        class: "details-btn",
        "aria-expanded": String(isOpen),
        onclick: () => {
          isOpen ? open.delete(key) : open.add(key);
          rerender();
        },
      },
      h("span", {}, label),
      h("span", { class: "caret", "aria-hidden": "true" }, "▾"),
    ),
    isOpen && h("div", { class: "details-body" }, body()),
  );
}

function rankSelect(value, onPick, label, fk = "") {
  const sel = h(
    "select",
    { class: "rank-sel", "aria-label": label, dataset: fk ? { fk } : {}, onchange: e => onPick(e.target.value) },
    h("option", { value: "" }, `${RW}`),
    game.ranks.map(r => h("option", { value: r }, r)),
  );
  sel.value = game.ranks.includes(value) ? value : "";
  sel.classList.toggle("empty", !sel.value);
  sel.addEventListener("change", () => sel.classList.toggle("empty", !sel.value));
  return sel;
}

const field = (label, input) => h("label", { class: "field" }, h("span", { class: "field-label" }, label), input);

/** 候補を1つずつ入れたり外したり、自分で足したりする */
function candEditor(def, cfg, { onChange, placeholder, mineLabel = "マイ候補", addKey }) {
  const groups = E.groupsOf(def, cfg, mineLabel);
  const off = new Set(cfg.off);
  const lvOff = new Set(cfg.lvOff || []);
  return h(
    "div",
    { class: "cand" },
    groups.map(g => {
      const ids = g.items.map(i => i.id);
      const onCount = ids.filter(id => !off.has(id)).length;
      const allOn = onCount === ids.length;
      return h(
        "div",
        { class: "grp" + (g.mine ? " mine" : "") },
        h(
          "div",
          { class: "grp-head" },
          h("span", { class: "grp-name" }, g.label),
          h("span", { class: "grp-count" }, `${onCount}/${ids.length}`),
          !g.mine &&
            h(
              "button",
              {
                type: "button",
                class: "mini",
                onclick: () => {
                  cfg.off = allOn ? [...new Set([...cfg.off, ...ids])] : cfg.off.filter(id => !ids.includes(id));
                  onChange();
                },
              },
              allOn ? "全部外す" : "全部入れる",
            ),
        ),
        h(
          "div",
          { class: "chips" },
          g.items.map(it => {
            const on = !off.has(it.id);
            const lvDim = !!(it.lv && lvOff.has(it.lv));
            const realDim = !!(cfg.noReal && it.real);
            const dim = lvDim || realDim;
            const chip = h(
              "button",
              {
                type: "button",
                class: `chip${it.lv ? " lv" + it.lv : ""}${it.real ? " real" : ""}${dim ? " dim" : ""}`,
                "aria-pressed": String(on),
                title: [it.d, it.real ? "リアル系（ゲームの外でやる）" : "", it.multi ? "（1人で遊ぶときは出ません）" : "", it.eachOnly ? "（1人ずつ配るときだけ出ます）" : "", realDim ? "（「リアル系は出さない」で外れています）" : lvDim ? "（むずかしさで外れています）" : ""].filter(Boolean).join(" ") || null,
                onclick: () => {
                  cfg.off = on ? [...cfg.off, it.id] : cfg.off.filter(x => x !== it.id);
                  onChange();
                },
              },
              E.nameOf(it),
            );
            if (!g.mine) return chip;
            return h(
              "span",
              { class: "chip-wrap" },
              chip,
              h(
                "button",
                {
                  type: "button",
                  class: "chip-x",
                  "aria-label": `「${it.t}」を消す`,
                  onclick: () => {
                    cfg.extra = cfg.extra.filter(x => x !== it.t);
                    cfg.off = cfg.off.filter(x => x !== it.id);
                    onChange();
                  },
                },
                "×",
              ),
            );
          }),
        ),
      );
    }),
    addForm(placeholder, addKey, t => {
      if (cfg.extra.includes(t)) return toast("もう入っています");
      if (cfg.extra.length >= E.MAX_EXTRA) return toast(`足せるのは${E.MAX_EXTRA}こまでです`);
      cfg.extra = [...cfg.extra, t];
      onChange({ refocus: addKey });
    }),
  );
}

function addForm(placeholder, key, onAdd) {
  const input = h("input", {
    type: "text",
    maxlength: E.MAX_TEXT,
    placeholder,
    "aria-label": placeholder,
    enterkeyhint: "done",
    dataset: { add: key },
    onkeydown: imeGuard,
  });
  return h(
    "form",
    {
      class: "add",
      onsubmit: e => {
        e.preventDefault();
        const t = input.value.trim().replace(/\s+/g, " ").slice(0, E.MAX_TEXT);
        if (t) onAdd(t);
      },
    },
    input,
    h("button", { type: "submit", class: "btn small" }, "足す"),
  );
}

function refocus(key) {
  if (!key) return;
  const el = $(`input[data-add="${key}"]`) || $(`[data-fk="${key}"]`);
  if (el) el.focus();
}

// ── あそぶ人・ランク・チーム ───────────────────────────

function teamSummary() {
  const P = playerList();
  return E.teamsOf(S.team.assign, kTeams()).map((m, t) => {
    const rs = m.map(i => P[i].rank).filter(Boolean);
    const avg = rs.length ? E.rankLabel(game, Math.round(rs.reduce((a, b) => a + b, 0) / rs.length)) : "";
    return h(
      "li",
      {},
      h("span", { class: `tbadge t${t}` }, E.TEAM_SHORT[t]),
      h("span", { class: "ts-count" }, `${m.length}人`),
      avg && h("span", { class: "ts-avg" }, `平均 ${avg}`),
      h("span", { class: "ts-names" }, m.map(i => P[i].name).join("・")),
    );
  });
}

function renderPlayers() {
  const el = $("#p-players");
  clear(el);
  const n = S.count;
  const on = teamOn();
  if (on) ensureAssign();
  const k = on ? kTeams() : 0;
  const manual = on && S.team.how === "manual";
  const sync = syncing();
  renderedSync = sync;
  const changedCount = v => {
    if (syncing()) {
      // 減らした: はみ出した部屋の人は「外した」ことにする（また自動で入らないように）
      for (let i = v; i < S.count; i++) {
        if (links[i]) syncSt.out.push(links[i]);
        names[i] = "";
        ranks[i] = "";
        links[i] = "";
      }
      // 増やした: 新しい行は手で足す人（空いていれば、次に入ってきた人がそこに入る）
      for (let i = S.count; i < v; i++) links[i] = "";
      savePlayers();
    }
    // 減らした行の「縛らない」は消す（また増やしたとき、新しい人がいきなり縛らない人にならないように）
    S.bind.free = S.bind.free.filter(x => x < v);
    S.count = v;
    if (teamOn()) ensureAssign(S.team.how !== "manual");
    persist();
    renderAll();
  };

  // 縛る人（2人以上のとき）: 全員 / 選ぶ / ガチャで決める。名前の右の 🔒 で、縛らない人（ガチャに入れない人）を決める
  const bindOn = n > 1 && S.bind.how !== "all";
  const freeSet = new Set(S.bind.free.filter(x => x < n));
  const cand = Math.max(1, n - freeSet.size);
  const gacha = S.bind.how === "gacha";

  const playerRow = i => {
    const t = on ? S.team.assign[i] : -1;
    const nm = String(names[i] || "").trim() || `プレイヤー${i + 1}`;
    const off = freeSet.has(i);
    const bindBtn =
      bindOn &&
      h(
        "button",
        {
          type: "button",
          class: "pl-bind" + (off ? " off" : ""),
          "aria-pressed": String(!off),
          "aria-label": `${nm}を${gacha ? "ガチャに入れる" : "縛る"}（いま${off ? "入れない" : "入れる"}・押すと切りかえ）`,
          title: off ? (gacha ? "ガチャに入れない" : "縛らない") : gacha ? "ガチャに入れる" : "縛る",
          onclick: () => toggleFree(i),
        },
        off ? "🔓" : "🔒",
      );
    const badge =
      on &&
      (manual
        ? h(
            "button",
            {
              type: "button",
              class: `tbadge t${t}`,
              "aria-label": `${i + 1}人目のチーム（いま${E.TEAM_NAMES[t]}）。押すと次のチームへ`,
              onclick: () => {
                S.team.assign[i] = (S.team.assign[i] + 1) % k;
                persist();
                renderPlayers();
                renderCta();
              },
            },
            E.TEAM_SHORT[t],
          )
        : h("span", { class: `tbadge t${t}`, title: E.TEAM_NAMES[t] }, E.TEAM_SHORT[t]));
    return h(
      "div",
      { class: "pl" },
      badge,
      h("input", {
        type: "text",
        maxlength: 12,
        value: names[i] || "",
        placeholder: `プレイヤー${i + 1}`,
        "aria-label": `${i + 1}人目の名前`,
        dataset: { fk: fkOf("n", i) },
        oninput: e => {
          names[i] = e.target.value;
          store.save("names", names);
          if (syncing() && links[i]) {
            // ★ホストが直した名前は、本人が名前を変えても上書きしない（空にすると本人の名前に戻る）
            const m = memberOf(links[i]);
            const t = e.target.value.trim();
            setOwn(links[i], "n", !!t && (!m || t !== m.name));
          }
        },
      }),
      S.rankOn &&
        hasRanks &&
        rankSelect(
          ranks[i] || "",
          v => {
            ranks[i] = v;
            store.save(RKEY, ranks);
            if (syncing() && links[i]) {
              const m = memberOf(links[i]);
              setOwn(links[i], "r", v !== okRank(m && m.rank));
            }
            if (on && S.team.how === "balance") {
              teamDirty = true;
              renderPlayers();
            }
          },
          `${i + 1}人目の${RW}`,
          fkOf("r", i),
        ),
      bindBtn,
      sync && n > 1 && h("button", { type: "button", class: "pl-x", "aria-label": `${nm}を「あそぶ人」から外す`, onclick: () => dropRow(i) }, "×"),
    );
  };

  const bindBox =
    n > 1 &&
    h(
      "div",
      { class: "bind-box" },
      seg(
        "縛る人",
        [
          { v: "all", label: "全員" },
          { v: "pick", label: "選ぶ" },
          { v: "gacha", label: "ガチャ" },
        ],
        S.bind.how,
        v => {
          S.bind.how = v;
          persist();
          renderPlayers();
          renderCta();
        },
      ),
      S.bind.how === "pick" && h("p", { class: "hint" }, "名前の右の 🔒 を押すと 🔓（縛らない）になります。縛らない人も、チーム分けと罰ゲームには入ります。"),
      gacha && [
        seg(
          "何人を縛る",
          range(1, cand).map(v => ({ v, label: `${v}人` })),
          Math.min(S.bind.n, cand),
          v => {
            S.bind.n = v;
            persist();
            renderPlayers();
            renderCta();
          },
          { cls: "count-seg" + (cand > 5 ? " grid5" : "") },
        ),
        h("p", { class: "hint" }, "引くたびに、縛られる人をガチャで決めます。🔓 にした人はガチャに入りません。縛られない人も、チーム分けと罰ゲームには入ります。"),
      ],
    );

  add(el, 
    h("div", { class: "panel-head" }, h("h2", {}, "あそぶ人"), h("span", { class: "panel-sub" }, n === 1 ? "ソロ" : on ? `${n}人・${k}チーム` : `${n}人で`)),
    seg(
      "",
      range(1, MAX_P).map(v => ({ v, label: `${v}人` })),
      n,
      changedCount,
      { cls: "count-seg" + (MAX_P > 5 ? " grid5" : "") },
    ),
    sync && h("p", { class: "hint", id: "players-auto" }, `部屋に入った人が自動で入ります。名前・${RW}・チームはここで直せて、× で外せます（外した人は部屋の欄の「＋入れる」で戻せます）。`),
    n === 1 && !sync && h("p", { class: "hint" }, `友だちとやるときは人数を増やすと、1人ずつ別の縛りや、罰ゲームを受ける人も決められます。${!NOTEAM && MAX_P > meta.teamSize ? `${MAX_P}人までのカスタムはチームにも分けられます。` : ""}`),
    n > 1 && [
      hasRanks &&
        lineOpt(
          S.rankOn,
          v => {
            S.rankOn = v;
            if (syncing()) {
              syncSt.noRank = !v; // ★わざと消したら、ランクつきの人が入ってきても勝手につけない
              saveSync();
            }
            if (on && S.team.how === "balance") ensureAssign(true);
            persist();
            renderAll();
          },
          `${RW}も入れる`,
          NOTEAM ? "ハンデに使います" : "チーム分けとハンデに使います",
        ),
      h("div", { class: "names" + (S.rankOn && hasRanks ? " with-rank" : "") + (on ? " with-team" : "") + (bindOn ? " with-bind" : "") }, range(0, n - 1).map(playerRow)),
      bindBox,
      !NOTEAM &&
      h(
        "div",
        { class: "team-box" },
        lineOpt(
          on,
          v => {
            S.team.on = v;
            if (v) ensureAssign(S.team.how !== "manual");
            persist();
            renderAll();
          },
          "チームに分ける",
          teamForced() ? `${meta.teamSize}人より多いので、チームに分けます` : "カスタムマッチのチーム戦などに",
          { locked: teamForced() },
        ),
        on && [
          seg(
            "分け方",
            [
              { v: "balance", label: `${RW}で平ら` },
              { v: "random", label: "ランダム" },
              { v: "manual", label: "自分で決める" },
            ],
            S.team.how,
            v => {
              S.team.how = v;
              ensureAssign(v !== "manual");
              persist();
              renderAll();
            },
          ),
          MAX_T > 2 &&
            S.count >= 3 &&
            seg(
              "チームの数",
              range(Math.max(2, Math.ceil(S.count / meta.teamSize)), Math.min(MAX_T, S.count)).map(v => ({ v, label: `${v}チーム` })),
              k,
              v => {
                S.team.k = v;
                ensureAssign(S.team.how !== "manual");
                persist();
                renderAll();
              },
            ),
          S.team.how === "balance" && !(S.rankOn && hasRanks) && h("p", { class: "hint" }, hasRanks ? `「${RW}も入れる」をオンにすると、${RW}の平均がそろうように分けます（いまは人数だけそろえてランダム）。` : "人数だけそろえて分けます。"),
          manual && h("p", { class: "hint" }, "名前の左の A・B を押すと、チームが入れかわります。"),
          teamDirty && S.team.how === "balance" && h("p", { class: "hint warn" }, `${RW}が変わりました。次に引くときに平らに分け直します（いま見るなら下のボタン）。`),
          h("ul", { class: "team-sum", "aria-label": "いまのチーム" }, teamSummary()),
          h(
            "div",
            { class: "row-btns" },
            h("button", { type: "button", class: "btn ghost small", onclick: () => doDraw("teams") }, manual ? "このチームを発表する" : "チームを分け直す"),
          ),
        ],
      ),
      S.rankOn &&
        hasRanks &&
        lineOpt(
          S.handicap,
          v => {
            S.handicap = v;
            persist();
            renderAll();
          },
          `${RW}でハンデ`,
          `${RW}が高い人ほどきつい縛り（配り方が「1人ずつ」のとき）`,
        ),
    ],
  );
}

// ── 王道 / カスタム ────────────────────────────────────

const DEAL_LABEL = { same: "全員おなじ", team: "チームごと", each: "1人ずつ" };
const shownDeal = d => (d === "team" && !teamOn() ? "same" : d);

function renderMode() {
  const el = $("#p-mode");
  clear(el);
  const customHint = game.sections.slice(0, 3).map(s => s.label).join("・") + "を細かく";
  const tab = (v, title, sub) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        class: "mode-tab",
        "aria-selected": String(S.mode === v),
        onclick: () => {
          if (S.mode === v) return;
          S.mode = v;
          persist();
          renderMode();
          renderCta();
        },
      },
      h("span", { class: "mode-title" }, title),
      h("span", { class: "mode-sub" }, sub),
    );
  add(el, 
    h("div", { class: "mode-tabs", role: "tablist", "aria-label": "縛りの決め方" }, tab("classic", "王道縛り", "おすすめから引く"), tab("custom", "カスタム縛り", customHint)),
    S.mode === "classic" ? classicBody() : customBody(),
  );
}

function handicapNote(deal) {
  if (!(S.rankOn && S.handicap && hasRanks) || S.count < 2) return null;
  return deal === "each"
    ? h("p", { class: "hint" }, `${RW}でハンデ: 1人ずつの縛りのむずかしさは、${RW}で決まります（${RW}が高いほど鬼）。`)
    : h("p", { class: "hint warn" }, `${RW}でハンデは、配り方が「1人ずつ」のときに効きます。`);
}

function classicBody() {
  const cfg = S.classic;
  const def = E.classicDef(game);
  const changed = opts => {
    persist();
    renderMode();
    renderCta();
    refocus(opts && opts.refocus);
  };
  const n = E.candidates(def, cfg).length;
  const deal = shownDeal(cfg.deal);
  return h(
    "div",
    { class: "mode-body" },
    levelChips("むずかしさ", E.LEVELS, cfg.lvOff, v => {
      cfg.lvOff = v;
      changed();
    }),
    seg(
      "縛りの数",
      range(1, E.MAX_COUNT).map(v => ({ v, label: `${v}つ` })),
      cfg.count,
      v => {
        cfg.count = v;
        changed();
      },
    ),
    S.count > 1 &&
      seg(
        "配り方",
        [
          { v: "same", label: "全員おなじ" },
          teamOn() && { v: "team", label: "チームごと" },
          { v: "each", label: "1人ずつ" },
        ].filter(Boolean),
        deal,
        v => {
          cfg.deal = v;
          changed();
        },
      ),
    handicapNote(deal),
    details(`classic`, `候補を見る・外す（${n} / ${E.totalOf(def, cfg)}）`, () => candEditor(def, cfg, { onChange: changed, placeholder: "自分の縛りを足す（例：毎ラウンド叫ぶ）", mineLabel: "マイ縛り", addKey: "classic" }), () => renderMode()),
  );
}

function secSummary(sec, cfg) {
  const unit = sec.unit || "こ";
  const multi = S.count > 1;
  const deal = shownDeal(cfg.deal);
  const parts = [`${E.totalOf(sec, cfg)}${unit}中${E.candidates(sec, cfg).length}${unit}`];
  if (multi) parts.push(DEAL_LABEL[deal]);
  if (multi && deal === "each") parts.push(cfg.unique ? "かぶりなし" : "かぶりあり");
  if ((sec.max || 1) > 1) parts.push(`${cfg.count}つずつ`);
  if (multi && deal === "each" && sec.comps && cfg.comp > 0 && sec.comps[cfg.comp]) parts.push(sec.comps[cfg.comp].label);
  return parts.join("・");
}

function customBody() {
  const anyEachLv = game.sections.some(s => s.levels && S.sec[s.id].on && shownDeal(S.sec[s.id].deal) === "each");
  return h(
    "div",
    { class: "mode-body" },
    h("p", { class: "hint" }, "引きたい項目をオンに。「細かく」で候補・配り方・かぶりを決められます。"),
    handicapNote(anyEachLv ? "each" : "same"),
    game.sections.map(sec => secBlock(sec)),
  );
}

function secBlock(sec) {
  const cfg = S.sec[sec.id];
  const key = "sec:" + sec.id;
  const isOpen = open.has(key);
  const multi = S.count > 1;
  const deal = shownDeal(cfg.deal);
  const changed = opts => {
    persist();
    renderMode();
    renderCta();
    refocus(opts && opts.refocus);
  };
  const toggleOpen = () => {
    isOpen ? open.delete(key) : open.add(key);
    renderMode();
  };
  return h(
    "div",
    { class: "sec" + (cfg.on ? " on" : "") },
    h(
      "div",
      { class: "sec-row" },
      sw(
        cfg.on,
        v => {
          cfg.on = v;
          changed();
        },
        sec.label,
      ),
      h(
        "button",
        { type: "button", class: "sec-main", "aria-expanded": String(isOpen), onclick: toggleOpen },
        h("span", { class: "sec-title" }, h("span", { class: "sec-icon", "aria-hidden": "true" }, sec.icon || "・"), sec.label),
        h("span", { class: "sec-sum" }, secSummary(sec, cfg)),
      ),
      h("button", { type: "button", class: "more", "aria-expanded": String(isOpen), onclick: toggleOpen }, "細かく", h("span", { class: "caret", "aria-hidden": "true" }, "▾")),
    ),
    isOpen &&
      h(
        "div",
        { class: "sec-detail" },
        sec.hint && h("p", { class: "hint" }, sec.hint),
        multi &&
          seg(
            "配り方",
            [{ v: "each", label: "1人ずつ" }, teamOn() && { v: "team", label: "チームごと" }, { v: "same", label: "全員おなじ" }].filter(Boolean),
            deal,
            v => {
              cfg.deal = v;
              changed();
            },
          ),
        multi &&
          deal === "each" &&
          seg(
            teamOn() ? "かぶり（チームの中で）" : "かぶり",
            [
              { v: true, label: "なし" },
              { v: false, label: "あり" },
            ],
            cfg.unique,
            v => {
              cfg.unique = v;
              changed();
            },
          ),
        (sec.max || 1) > 1 &&
          seg(
            "1回で引く数",
            range(1, Math.min(sec.max, E.MAX_COUNT)).map(v => ({ v, label: `${v}つ` })),
            cfg.count,
            v => {
              cfg.count = v;
              changed();
            },
          ),
        sec.comps &&
          multi &&
          deal === "each" &&
          h(
            "div",
            { class: "opt" },
            h("div", { class: "opt-label" }, teamOn() ? "構成（チームごと）" : "構成"),
            h(
              "div",
              { class: "chips" },
              sec.comps.map((c, i) =>
                h(
                  "button",
                  {
                    type: "button",
                    class: "chip pick",
                    role: "radio",
                    "aria-checked": String(cfg.comp === i),
                    "aria-pressed": String(cfg.comp === i),
                    onclick: () => {
                      cfg.comp = i;
                      changed();
                    },
                  },
                  c.label,
                ),
              ),
            ),
          ),
        sec.levels &&
          levelChips("むずかしさ", E.LEVELS, cfg.lvOff, v => {
            cfg.lvOff = v;
            changed();
          }),
        candEditor(sec, cfg, { onChange: changed, placeholder: `${sec.label}の候補を足す`, addKey: key }),
      ),
  );
}

// ── 罰ゲーム ───────────────────────────────────────────

function renderPen() {
  const el = $("#p-pen");
  clear(el);
  const cfg = S.pen;
  const cDef = E.condDef(game);
  const pDef = E.penDef(game);
  const nCond = E.candidates(cDef, cfg.cond).length;
  const nPen = E.candidates(pDef, cfg.list).length;
  const ctx = { teams: teamOn(), solo: S.count === 1 };
  const soloCond = ctx.solo && game.condPrefix !== false; // 1人なら「負けたら」だけ（だれがやるかは選ばない）
  const pickCond = soloCond ? null : E.findPick(cDef, cfg.cond, "マイ条件", cfg.pick.cond);
  const pickPen = E.findPick(pDef, cfg.list, "マイ罰ゲーム", cfg.pick.pen);
  const changed = opts => {
    persist();
    renderPen();
    renderCta();
    refocus(opts && opts.refocus);
  };
  // 自分で選ぶ（"" = ガチャで決める）。外した候補も選べる
  const pickSel = (def, cfg2, mineLabel, value, label, textOf, onPick, fk) => {
    const groups = E.groupsOf(def, cfg2, mineLabel);
    const sel = h(
      "select",
      { class: "pen-pick-sel", "aria-label": label, dataset: { fk }, onchange: e => onPick(e.target.value) },
      h("option", { value: "" }, "🎲 ガチャで決める（おまかせ）"),
      groups.length === 1
        ? groups[0].items.map(it => h("option", { value: it.id }, textOf(it)))
        : groups.map(g => h("optgroup", { label: g.label }, g.items.map(it => h("option", { value: it.id }, textOf(it))))),
    );
    sel.value = value || "";
    sel.classList.toggle("picked", !!value);
    return sel;
  };
  const who =
    game.condPrefix === false
      ? "罰ゲームは負けた人がやります。"
      : ctx.solo
        ? "罰ゲームは、試合に負けたらやります。"
        : ctx.teams
          ? "罰ゲームは負けたチームがやります（全員か、負けたチームの中の1人）。"
          : "罰ゲームは、試合に負けたらやります（全員か、その中の1人）。";
  el.classList.toggle("off", !cfg.on);
  add(el,
    h(
      "div",
      { class: "panel-head pen-head" },
      sw(
        cfg.on,
        v => {
          cfg.on = v;
          changed();
        },
        "罰ゲームもセットで引く",
      ),
      h(
        "div",
        { class: "pen-head-text" },
        h("h2", {}, "罰ゲームもセットで引く"),
        h("div", { class: "panel-sub" }, !cfg.on ? "オフ（縛りだけ引きます）" : pickPen ? `罰ゲームは「${pickPen.t}」に決めてあります` : soloCond ? `罰ゲーム${nPen}こから` : `だれが${nCond}こ × 罰ゲーム${nPen}こから`),
      ),
      h("img", { class: "pen-head-art", src: ART.penalty, alt: "", width: "52", height: "52", decoding: "async", "aria-hidden": "true" }),
    ),
    cfg.on && h("p", { class: "hint pen-who" }, who),
    cfg.on &&
      h(
        "div",
        { class: "pen-pick" },
        !soloCond &&
          field(
            "だれがやる",
            pickSel(cDef, cfg.cond, "マイ条件", pickCond ? pickCond.id : "", "だれがやるか", it => E.condText(game, it, ctx), v => {
              cfg.pick.cond = v;
              changed({ refocus: "pick-cond" });
            }, "pick-cond"),
          ),
        field(
          "なにをする",
          pickSel(pDef, cfg.list, "マイ罰ゲーム", pickPen ? pickPen.id : "", "罰ゲーム", it => it.t, v => {
            cfg.pick.pen = v;
            changed({ refocus: "pick-pen" });
          }, "pick-pen"),
        ),
      ),
    cfg.on &&
      !pickPen &&
      levelChips("つよさ", E.PEN_LEVELS, cfg.list.lvOff, v => {
        cfg.list.lvOff = v;
        changed();
      }),
    cfg.on &&
      !pickPen &&
      h(
        "label",
        { class: "check pen-real" },
        h("input", {
          type: "checkbox",
          id: "pen-no-real",
          checked: cfg.list.noReal ? true : null,
          onchange: e => {
            cfg.list.noReal = e.target.checked;
            changed();
          },
        }),
        h("span", {}, "リアル系は出さない", h("small", {}, "腕立て・スクワットなど、ゲームの外でやる罰ゲーム")),
      ),
    cfg.on &&
      details(
        "pen",
        "ガチャに入れるものを選ぶ・自分で足す",
        () => [
          !soloCond && h("h3", { class: "sub-title" }, game.condPrefix === false ? "だれがやる？" : ctx.teams ? "だれがやる？（負けたチームの中から）" : "だれがやる？（負けたときに）"),
          !soloCond && candEditor(cDef, cfg.cond, { onChange: changed, placeholder: "足す（例：一番ヘッドショットが少ない人）", mineLabel: "マイ条件", addKey: "cond" }),
          h("h3", { class: "sub-title" }, "なにをする？（罰ゲーム）"),
          candEditor(pDef, cfg.list, { onChange: changed, placeholder: "罰ゲームを足す（例：好きな人の名前を叫ぶ）", mineLabel: "マイ罰ゲーム", addKey: "pen" }),
        ],
        () => renderPen(),
      ),
    h("div", { class: "row-btns" }, h("button", { type: "button", class: "btn ghost", onclick: () => doDraw("penalty") }, pickPen && (pickCond || soloCond) ? "罰ゲームを出す" : "罰ゲームだけ引く")),
  );
}

// ── さっきの結果 ───────────────────────────────────────

const MODE_LABEL = { classic: "王道縛り", custom: "カスタム縛り", penalty: "罰ゲーム", teams: "チーム分け" };
const MODE_SHORT = { classic: "王道", custom: "カスタム", penalty: "罰", teams: "チーム" };

function summaryOf(r) {
  if (r.mode === "teams") return `チーム分け・${r.players.length}人`;
  const teamCards = (r.teams || []).flatMap(t => t.cards);
  const first = r.cards[0] || teamCards[0] || r.each.flatMap(p => p.rows)[0];
  const main = first ? (first.kind === "classic" ? (first.t ?? first.items.map(i => i.t).join("・")) : first.items.map(i => i.t).join("・")) : r.pen ? r.pen.pen.t : "（なし）";
  const more = r.cards.length + teamCards.length + (r.players.length > 1 ? 0 : r.each[0]?.rows.length || 0) - 1;
  return main + (more > 0 ? ` ほか${more}こ` : "") + (r.players.length > 1 ? `・${r.players.length}人` : "");
}

function fmtTime(at) {
  const d = new Date(at);
  const now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === now.toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

function renderHist() {
  const el = $("#p-hist");
  clear(el);
  el.hidden = !history.length;
  if (!history.length) return;
  add(el, 
    h(
      "div",
      { class: "panel-head" },
      h("h2", {}, "さっきの結果"),
      h(
        "button",
        {
          type: "button",
          class: "mini",
          onclick: () => {
            history = [];
            store.save(HKEY, history);
            renderHist();
          },
        },
        "消す",
      ),
    ),
    h(
      "ol",
      { class: "hist" },
      history.slice(0, 10).map(r =>
        h(
          "li",
          {},
          h(
            "button",
            // ★部屋で届いた結果と、部屋の人（ホスト以外）が開く記録は見るだけ（↻ で自分の画面だけ変わって、ホストとずれないように）
            { type: "button", class: "hist-btn", onclick: () => openResult(r, { animate: false, shared: r.fromRoom || (room.seat && room.view && !room.isHost()) ? "hist" : false }) },
            h("span", { class: "hist-time" }, fmtTime(r.at)),
            h("span", { class: "hist-mode" }, MODE_SHORT[r.mode] || "王道"),
            h("span", { class: "hist-main" }, summaryOf(r)),
          ),
        ),
      ),
    ),
  );
}

function pushHistory(res) {
  history = [res, ...history.filter(r => r.at !== res.at)].slice(0, 20);
  store.save(HKEY, history);
  renderHist();
}

// ── 下のボタン ─────────────────────────────────────────

/** 招待リンクで開いて、まだ部屋に入っていない（名前を入れれば入れる） */
const inviting = () => !room.seat && roomForm === "join" && joinCode.length === 4;

function renderCta() {
  // ★招待リンクで開いた人に大きな「縛りを引く」が出ていると、押して1人で引いてしまう（部屋に入らない）
  const inv = inviting();
  $("#draw-label").textContent = inv ? "部屋に入る" : "縛りを引く";
  $("#draw").classList.toggle("invite", inv);
  if (inv) {
    $("#draw-sub").textContent = `合言葉 ${joinCode}・名前を入れて入る`;
    $("#draw").classList.remove("in-room");
    return;
  }
  const bits = [];
  if (S.mode === "classic") bits.push(`王道縛り ${S.classic.count}つ`);
  else {
    const on = game.sections.filter(s => S.sec[s.id].on).map(s => s.label);
    bits.push(!on.length ? "項目なし" : on.length <= 2 ? on.join("・") : `カスタム ${on.length}項目`);
  }
  bits.push(S.count === 1 ? "ソロ" : teamOn() ? `${S.count}人・${kTeams()}チーム` : `${S.count}人`);
  if (S.count > 1 && S.bind.how !== "all") {
    const cand = Math.max(1, S.count - S.bind.free.filter(x => x < S.count).length);
    if (S.bind.how === "gacha") bits.push(`ガチャで${Math.min(S.bind.n, cand)}人を縛る`);
    else if (cand < S.count) bits.push(`縛るのは${cand}人`);
  }
  if (S.pen.on) bits.push("罰ゲームつき");
  const inRoom = room.seat && room.view && room.isHost();
  if (inRoom) bits.unshift("部屋に出す");
  $("#draw-sub").textContent = bits.join("・");
  $("#draw").classList.toggle("in-room", !!inRoom);
}

// ── 結果 ───────────────────────────────────────────────

const LV_LABEL = { 1: "ゆるめ", 2: "ふつう", 3: "鬼" };
const PEN_LV_LABEL = { 1: "ゆるめ", 2: "ふつう", 3: "きつめ" };

function poolFor(kind, secId) {
  if (kind === "classic") return E.candidates(E.classicDef(game), S.classic).map(c => E.nameOf(c));
  if (kind === "pen") return E.candidates(E.penDef(game), S.pen.list).map(c => c.t);
  if (kind === "cond") return E.candidates(E.condDef(game), S.pen.cond).map(c => E.condText(game, c, current ? E.penCtx(current) : {}));
  const sec = E.findSec(game, secId);
  return sec ? E.candidates(sec, S.sec[secId] || E.defaultSectionCfg(sec)).map(c => c.t) : [];
}

/**
 * ホストの設定のうち、ホストが替わったときに新しいホストへ引きつぐもの（縛り・罰ゲーム・チームの決め方）。
 * 人数・いまのチーム・「演出をはぶく」は、その人の画面のものを使う
 */
function shareCfg() {
  const { mode, rankOn, handicap, team, classic, sec, pen, bind } = S;
  // 縛る人は決め方と人数だけ（だれを外すかは、その人の画面の並びで決める）
  return { mode, rankOn, handicap, team: { on: team.on, how: team.how, k: team.k }, classic, sec, pen, bind: { how: bind.how, n: bind.n } };
}

/** 前のホストの設定を引きつぐ（部屋でホストになったとき） */
function adoptCfg(c) {
  const m = E.mergeSettings(E.defaultSettings(game), c);
  S = { ...m, count: S.count, fast: S.fast, team: { ...m.team, assign: S.team.assign }, bind: { ...m.bind, free: S.bind.free } };
  persist();
}

/** 部屋のホストなら、いまの結果を部屋の全員に出す */
function broadcast(type, keys = []) {
  if (!room.seat || !room.isHost() || !current || currentShared) return;
  room.show(current, { type, keys }, undefined, shareCfg());
}

function rerollBtn(label, fn, key) {
  if (currentShared) return null;
  return h(
    "button",
    {
      type: "button",
      class: "reroll",
      "aria-label": label,
      title: label,
      dataset: { key },
      onclick: e => {
        e.stopPropagation();
        if (spinning) return;
        if (room.seat && room.isHost() && !room.connected) return toast("📡 つながってから、もう一度押してね");
        if (!fn()) return toast("ほかの候補がありません");
        saveCurrent();
        renderResult({ animateKeys: [key] });
        broadcast("keys", [key]);
      },
    },
    "↻",
  );
}

function saveCurrent() {
  if (!current || currentShared) return;
  const i = history.findIndex(r => r.at === current.at);
  if (i >= 0) {
    history[i] = current;
    store.save(HKEY, history);
    renderHist();
  }
}

function classicCard(c, key, onReroll) {
  const title = reel(h("div", { class: "r-title" }), c.t, poolFor("classic"));
  const btn = onReroll && rerollBtn("この縛りだけ引き直す", onReroll, key);
  return h(
    "article",
    { class: `r-card lv${c.lv || 0}`, "data-box": "", "data-key": key },
    h("div", { class: "r-top" }, c.lv ? h("span", { class: `lv-badge lv${c.lv}` }, LV_LABEL[c.lv]) : h("span", { class: "lv-badge mine" }, "マイ縛り"), btn),
    title,
    c.d && h("p", { class: "r-desc" }, c.d),
  );
}

function secCard(label, items, secId, key, onReroll) {
  const text = items.map(i => i.t).join("・");
  const btn = onReroll && rerollBtn(`${label}だけ引き直す`, onReroll, key);
  return h(
    "article",
    { class: "r-card sec-card", "data-box": "", "data-key": key },
    h("div", { class: "r-top" }, h("span", { class: "r-label" }, label), btn),
    reel(h("div", { class: "r-title" }), text, poolFor("sec", secId)),
    items.some(i => i.dup) && h("p", { class: "r-desc" }, "※ 候補が足りないので、ほかの人とかぶっています"),
  );
}

const DISCORD_MAX = 2000; // Discord の1つのメッセージの文字数の上限（Nitro なし）
/** いまのページの URL（部屋にいるなら招待リンク） */
const pageUrl = () => location.origin + location.pathname + (room.seat && room.view ? "?r=" + room.view.code : "");

let renderSeq = 0; // 結果を描きなおした回数（演出の途中で描きなおしたら、前の演出のつづきは捨てる）

function renderResult({ animate = false, animateKeys = null, animateWho = false } = {}) {
  const res = current;
  const ov = $("#overlay");
  const seq = ++renderSeq;
  skipGacha();
  clear(ov);
  const solo = res.players.length === 1;
  const ro = !!currentShared; // 共有された結果・部屋のホストの結果（記録から開いたときも）は見るだけ
  const inRoomView = currentShared === "room";
  const histView = currentShared === "hist";
  const rankOf = i => (res.ranks && res.ranks[i]) || "";
  // 部屋の人の画面では、自分の名前の枠に色をつける（10人だと自分の縛りを探しにくいので）
  const meM = room.seat && room.view && !room.isHost() ? room.view.members.find(m => m.id === room.view.you) : null;
  const meName = ro && meM ? meM.name : "";
  const isMe = pi => !!meName && res.players[pi] === meName;

  const cardOf = (c, key, fn) => (c.kind === "classic" ? classicCard(c, key, fn) : secCard(c.label, c.items, c.sec, key, fn));
  const cards = [];
  res.cards.forEach((c, i) => cards.push(cardOf(c, "c" + i, ro ? null : () => E.rerollCard(game, S, res, i, Math.random))));
  if (solo && res.each[0]) {
    res.each[0].rows.forEach((r, j) => {
      const key = `p0-${j}`;
      const fn = ro ? null : () => E.rerollRow(game, S, res, 0, j, Math.random);
      if (r.kind === "classic") r.items.forEach(c => cards.push(classicCard(c, key, fn)));
      else cards.push(secCard(r.label, r.items, r.sec, key, fn));
    });
  }

  // 縛る人を選んだ・ガチャで決めたとき: 縛られる人を上に出し、縛らない人には「縛りなし」
  const free = new Set(res.free || []);
  const bindBlock =
    free.size > 0 &&
    h(
      "section",
      { class: "r-block bind-block" },
      h("h3", { class: "r-block-title" }, res.bindHow === "gacha" ? "🎯 縛られる人（ガチャで決定）" : "🎯 縛られる人"),
      h(
        "div",
        { class: "bind-names", "data-box": "", "data-key": "bind" },
        res.players.map((nm, i) => (free.has(i) ? null : reel(h("span", { class: "bind-name" + (isMe(i) ? " is-me" : "") }), nm, res.players))),
      ),
      h("p", { class: "bind-free" }, "縛りなし：" + res.players.map((nm, i) => (free.has(i) ? nm + (isMe(i) ? "（あなた）" : "") : "")).filter(Boolean).join("・")),
    );

  const personBox = pi => {
    const p = res.each[pi];
    return h(
      "div",
      { class: "person" + (isMe(pi) ? " is-me" : "") + (free.has(pi) ? " is-free" : "") },
      h("div", { class: "p-name" }, p.name, rankOf(pi) && h("span", { class: "p-rank" }, rankOf(pi)), isMe(pi) && h("span", { class: "me-tag" }, "あなた")),
      free.has(pi) && h("div", { class: "p-free" }, "🔓 縛りなし"),
      p.rows.map((r, j) => {
        const key = `p${pi}-${j}`;
        const btn = ro ? null : rerollBtn(`${p.name}の${r.label}を引き直す`, () => E.rerollRow(game, S, res, pi, j, Math.random), key);
        const text = r.items.map(i => i.t).join("・");
        return h(
          "div",
          { class: "p-row" + (r.kind === "classic" ? " classic" : ""), "data-box": "", "data-key": key },
          h("span", { class: "p-label" }, r.label),
          h(
            "span",
            { class: "p-val" },
            reel(h("span", { class: "p-text" }), text, poolFor(r.kind === "classic" ? "classic" : "sec", r.sec)),
            r.kind === "classic" && r.items.some(i => i.d) && h("span", { class: "p-desc" }, r.items.map(i => i.d).filter(Boolean).join(" ／ ")),
            r.items.some(i => i.dup) && h("span", { class: "p-desc" }, "※ 候補が足りずかぶり"),
          ),
          btn,
        );
      }),
    );
  };

  let teamBlocks = null;
  let people = null;
  if (res.teams) {
    teamBlocks = res.teams.map((t, ti) => {
      if (!t.members.length) return null;
      const withRows = t.members.some(i => res.each[i].rows.length);
      return h(
        "section",
        { class: `r-block team-block t${ti}` },
        h(
          "h3",
          { class: "team-title" },
          h("span", { class: `tbadge t${ti}` }, E.TEAM_SHORT[ti] || "?"),
          h("span", { class: "team-name" }, t.name),
          h("span", { class: "team-meta" }, `${t.members.length}人` + (t.avg ? `・平均 ${t.avg}` : "")),
        ),
        t.cards.length > 0 && h("div", { class: "r-cards" }, t.cards.map((c, i) => cardOf(c, `t${ti}c${i}`, ro ? null : () => E.rerollCard(game, S, res, i, Math.random, ti)))),
        withRows
          ? h("div", { class: "people" }, t.members.map(personBox))
          : h(
              "div",
              { class: "members" },
              t.members.map((i, j) =>
                h(
                  "span",
                  { class: "member" + (isMe(i) ? " is-me" : "") + (free.has(i) ? " is-free" : ""), "data-box": "", "data-key": `t${ti}m${j}` },
                  reel(h("span", { class: "m-name" }), res.players[i], res.players),
                  rankOf(i) && h("span", { class: "m-rank" }, rankOf(i)),
                  free.has(i) && h("span", { class: "m-free" }, "縛りなし"),
                ),
              ),
            ),
      );
    });
  } else if (!solo && res.each.some(p => p.rows.length)) {
    people = res.each.map((_, pi) => personBox(pi));
  }

  let penBox = null;
  if (res.pen) {
    const btn = ro ? null : rerollBtn("罰ゲームを引き直す", () => E.rerollPenalty(game, S, res, Math.random), "pen");
    const who = h("div", { class: "who" });
    if (res.pen.who) who.append(h("span", {}, "受ける人："), reel(h("strong", { class: "who-name" }), res.pen.who, res.players));
    // 受ける人のルーレット: 「ルーレットで決めた1人」のときだけ。チームがあれば、負けたチームを押してからそのチームの中で回す
    // （「全員」や「キルが一番少ない人」は試合で決まるので出さない。★前は負けた側と関係なく全員から選んでいた）
    const teamsLive = (res.teams || []).map((t, ti) => ({ ...t, ti })).filter(t => t.members.length);
    const spinIn = members => {
      if (spinning) return;
      if (room.seat && room.isHost() && !room.connected) return toast("📡 つながってから、もう一度押してね");
      const names = members.map(i => res.players[i]);
      res.pen.who = names[Math.floor(Math.random() * names.length)];
      saveCurrent();
      renderResult({ animateWho: true });
      broadcast("who");
    };
    let whoBtns = null;
    if (!solo && !ro && res.pen.cond.roulette) {
      const all = res.players.map((_, i) => i);
      if (teamsLive.length >= 2) {
        const lost = Number.isInteger(res.pen.lost) ? teamsLive.find(t => t.ti === res.pen.lost) : null;
        whoBtns = h(
          "div",
          { class: "who-btns" },
          lost
            ? h("button", { type: "button", class: "btn small ghost who-btn", onclick: () => spinIn(lost.members) }, `${lost.name}の中で引き直す`)
            : [
                h("span", { class: "who-ask" }, "負けたのは？"),
                teamsLive.map(t =>
                  h(
                    "button",
                    {
                      type: "button",
                      class: `btn small ghost who-btn t${t.ti}`,
                      onclick: () => {
                        res.pen.lost = t.ti;
                        spinIn(t.members);
                      },
                    },
                    `${E.TEAM_SHORT[t.ti]}チーム`,
                  ),
                ),
              ],
          lost && h("button", { type: "button", class: "btn small ghost who-btn", onclick: () => (delete res.pen.lost, delete res.pen.who, saveCurrent(), renderResult({}), broadcast("none")) }, "負けたチームを選び直す"),
        );
      } else {
        whoBtns = h("div", { class: "who-btns" }, h("button", { type: "button", class: "btn small ghost who-btn", onclick: () => spinIn(all) }, res.pen.who ? "受ける人を引き直す" : "受ける人をルーレットで決める"));
      }
    }
    penBox = h(
      "section",
      { class: "pen-box", "aria-label": "罰ゲーム" },
      h("img", { class: "pen-art", src: ART.penalty, alt: "", width: "76", height: "76", decoding: "async", "aria-hidden": "true" }),
      h(
        "div",
        { class: "pen-inner", "data-box": "", "data-key": "pen" },
        h("div", { class: "r-top" }, h("span", { class: "pen-tag" }, "罰ゲーム"), res.pen.pen.lv ? h("span", { class: `lv-badge lv${res.pen.pen.lv}` }, PEN_LV_LABEL[res.pen.pen.lv]) : null, btn),
        reel(h("div", { class: "pen-cond" }), res.pen.cond.t, poolFor("cond")),
        h("div", { class: "pen-arrow", "aria-hidden": "true" }, "▼"),
        reel(h("div", { class: "pen-text" }), res.pen.pen.t, poolFor("pen")),
        // 「キルが一番少ない人」などで同じ数の人がいたら、その人たち全員でやる（前は決め方がなかった）
        E.isTie(res.pen.cond) && h("p", { class: "pen-tie" }, "同じ数の人がいたら、その人たちみんなでやります"),
        who,
        whoBtns,
      ),
    );
  }

  const roomCode = inRoomView && room.view ? room.view.code : "";
  const sheet = h(
    "div",
    { class: "sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "res-title" },
    h("div", { class: "sheet-art", "aria-hidden": "true" }, h("img", { src: ART.result, alt: "", decoding: "async" })),
    h(
      "div",
      { class: "sheet-head" },
      h(
        "div",
        {},
        h("div", { class: "sheet-kicker" }, `${meta.name}・${MODE_LABEL[res.mode] || "王道縛り"}${roomCode ? `・部屋 ${roomCode}` : ""}`),
        h("h2", { id: "res-title" }, inRoomView ? "ホストが引いた結果" : histView ? (res.fromRoom ? "部屋で見た結果" : "さっきの結果") : ro ? "共有された結果" : res.mode === "teams" ? "チーム分け" : "抽選結果"),
        meName && res.players.length >= 4 && res.players.includes(meName) && h("button", { type: "button", class: "btn small me-jump", onclick: () => $(".is-me", ov)?.scrollIntoView({ block: "center", behavior: "smooth" }) }, "👤 自分のところへ"),
      ),
      h("button", { type: "button", class: "icon-btn", "aria-label": "閉じる", onclick: closeResult }, "×"),
    ),
    res.notes.length > 0 && h("ul", { class: "notes" }, res.notes.map(n => h("li", {}, n))),
    bindBlock,
    cards.length > 0 && h("section", { class: "r-block" }, h("h3", { class: "r-block-title" }, solo ? "縛り" : free.size ? "縛られる人の縛り" : "全員の縛り"), h("div", { class: "r-cards" }, cards)),
    teamBlocks,
    people && h("section", { class: "r-block" }, h("h3", { class: "r-block-title" }, "ひとりずつ"), h("div", { class: "people" }, people)),
    penBox,
    h(
      "div",
      { class: "sheet-foot" },
      inRoomView || histView
        ? h("button", { type: "button", class: "btn primary", onclick: () => closeResult() }, "閉じる")
        : ro
          ? h("button", { type: "button", class: "btn primary", onclick: () => closeResult() }, "自分でも引く")
          : h("button", { type: "button", class: "btn primary", onclick: () => doDraw(res.mode) }, res.mode === "teams" ? (S.team.how === "manual" ? "閉じる" : "もう一回分ける") : "もう一回引く"),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          // 最後の行に URL（部屋にいるなら招待リンク）。Discord で見た人が同じページを開けるように
          onclick: async () => toast((await copyText(E.resultText(res, meta.name, SITE.name, pageUrl()))) ? "コピーしました。Discord などにそのまま貼れます" : "コピーできませんでした"),
        },
        "結果をコピー",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          onclick: async () => {
            // ★Discord は1つのメッセージが2,000文字まで。長ければ説明文をはぶいて短くする。それでも長ければ知らせる
            const base = location.origin + location.pathname + "#r=";
            let url = base + E.encodeResult(res);
            if (url.length > DISCORD_MAX) url = base + E.encodeResult(res, { short: true });
            if (!(await copyText(url))) return toast("コピーできませんでした");
            toast(url.length > DISCORD_MAX ? "URLをコピーしました。ただ長いので Discord には貼れません（「結果をコピー」を使ってね）" : "結果のURLをコピーしました");
          },
        },
        "URLで共有",
      ),
    ),
    !ro &&
      res.mode !== "teams" &&
      h("p", { class: "sheet-tip" }, "↻ でその項目だけ引き直せます" + (room.seat && room.isHost() ? "（部屋の全員の画面も変わります）" : "") + "。持っていないキャラやブキが出たときも ↻ でどうぞ"),
  );
  ov.append(sheet);

  // 回す
  const boxes = $$("[data-box]", sheet);
  let targets;
  if (animateKeys) targets = boxes.filter(b => animateKeys.includes(b.dataset.key));
  else if (animate) targets = boxes;
  else targets = [];
  const els = targets.flatMap(b => $$(".reel", b));
  // ガチャガチャの演出（引いたときだけ。チーム分けだけ・演出をはぶく・動きを減らす設定のときは出さない）
  const intro = animate && !animateKeys && !S.fast && !reduceMotion && res.mode !== "teams";
  if (els.length || intro) {
    spinning = true;
    sheet.classList.add("is-spinning");
    const spin = () =>
      runReels(els, { base: animateKeys ? 550 : 750, step: animateKeys ? 160 : res.players.length > 5 ? 110 : 230, fast: S.fast || reduceMotion }).then(() => {
        if (seq !== renderSeq) return;
        spinning = false;
        sheet.classList.remove("is-spinning");
      });
    if (intro) {
      sheet.classList.add("g-wait");
      playGacha(ov, { kind: res.mode === "penalty" ? "penalty" : "draw" }).then(() => {
        if (seq !== renderSeq) return;
        sheet.classList.remove("g-wait");
        sheet.classList.add("g-show"); // 演出のあとに結果をポンと出す
        spin();
      });
    } else spin();
  }
  if (animateWho && res.pen && res.pen.who) spinWho($(".who", sheet), res);
}

/** 受ける人のルーレット */
function spinWho(who, res) {
  if (!who) return;
  clear(who);
  const nameEl = reel(h("strong", { class: "who-name" }), res.pen.who, res.players);
  who.append(h("span", {}, "受ける人："), nameEl);
  spinning = true;
  runReels([nameEl], { base: 1400, fast: S.fast || reduceMotion }).then(() => (spinning = false));
}

function openResult(res, { animate = true, shared = false, animateKeys = null, animateWho = false } = {}) {
  current = res;
  currentShared = shared;
  const ov = $("#overlay");
  const wasOpen = !ov.hidden;
  renderResult({ animate: animate && !animateKeys, animateKeys, animateWho });
  ov.hidden = false;
  document.body.classList.add("lock");
  if (!wasOpen) ov.scrollTop = 0;
  else if (!animateKeys && !animateWho) ov.scrollTo({ top: 0, behavior: "smooth" });
  if (!wasOpen) $(".sheet .btn.primary", ov)?.focus({ preventScroll: true });
}

function closeResult() {
  skipReels();
  skipGacha();
  spinning = false;
  $("#overlay").hidden = true;
  document.body.classList.remove("lock");
  if (location.hash) history_replace();
  currentShared = false;
  const back = document.body.classList.contains("guest") ? $("#p-room button") : $("#draw");
  back && back.focus({ preventScroll: true });
}

function history_replace() {
  window.history.replaceState(null, "", location.pathname + location.search);
}

function doDraw(mode = S.mode) {
  if (spinning) {
    skipGacha();
    skipReels();
    return;
  }
  if (inviting()) {
    const nameIn = $("#room-name");
    if (nameIn && nameIn.value.trim()) return $("#room-submit")?.click();
    $("#p-room").scrollIntoView({ block: "start", behavior: "smooth" });
    nameIn?.focus({ preventScroll: true });
    return toast("名前を入れて「部屋に入る」を押してね");
  }
  if (room.seat && room.view && !room.isHost()) return toast("引けるのはホストだけです");
  if (room.seat && !room.connected) return toast("📡 つながってから、もう一度押してね");
  if (mode === "teams" && S.count < 2) return toast("チームに分けるのは2人からです");
  if (mode !== "teams" && teamOn() && teamDirty && S.team.how === "balance") ensureAssign(true);
  const DS = drawSettings();
  if (mode === "teams") DS.team.on = true;
  const res = E.drawAll(game, DS, playerList(), Math.random, mode);
  if (E.isEmpty(res)) {
    toast(res.notes[0] || "引けるものがありません");
    return;
  }
  window.kazoe?.("play"); // 遊ばれた回数
  if (res.teams) {
    S.team.assign = E.assignOf(res);
    teamDirty = false;
    persist();
    renderPlayers();
  }
  if (location.hash) history_replace();
  pushHistory(res);
  openResult(res, { animate: true });
  broadcast("all");
}

// ── 部屋（ホストが引いた結果を、部屋の全員の画面に同時に出す） ──

let roomForm = null; // null / "create" / "join"
let joinCode = "";
let roomBusy = false;
let roomKey = "";
let lastSeq = -1; // 部屋で最後に見た結果の番号（-1 = 入ってからまだ部屋の様子が届いていない）
let wasGuest = false;

const myName = () => String(store.load("me-name", "") || names[0] || "").slice(0, 12);
const myRank = () => {
  const r = store.load("me-rank:" + gameId, "");
  return hasRanks && game.ranks.includes(r) ? r : "";
};
const cleanQuery = () => {
  if (location.search) window.history.replaceState(null, "", location.pathname + location.hash);
};

const room = createRoomClient({
  gameId,
  onState: v => {
    const host = v.hostId === v.you;
    const first = lastSeq < 0;
    const fresh = v.seq > lastSeq;
    lastSeq = v.seq;
    document.body.classList.toggle("guest", !host);
    if (host) syncPlayers(v);
    // ★中身が変わらなくても、「自動」の形（× や知らせ）が変わったら描き直す（読み込み直した直後・ホストが替わったとき）
    if (syncing() !== renderedSync) afterPlayersChanged(shapeNow());
    if (host && wasGuest) {
      // ★前のホストの設定（縛り・罰ゲーム）を引きつぐ（前は新しいホストの端末の設定に変わっていた）
      const took = !!(v.cfg && v.cfgBy && v.cfgBy !== v.you);
      if (took) adoptCfg(v.cfg);
      toast(took ? "あなたがホストになりました。前のホストの設定を引きついでいます" : "あなたがホストになりました。引いた結果が部屋の全員に出ます");
      renderAll();
      if (current && currentShared === "room" && !$("#overlay").hidden) closeResult(); // 開いていた「ホストが引いた結果」は閉じる（次に引けば自分の結果）
    }
    wasGuest = !host;
    renderRoom();
    renderCta();
    if (!host && fresh && !first && v.result) showRoomResult(v.result, v.anim || { type: "all" });
  },
  onLeft: msg => {
    syncSt = null; // 部屋を出たら、あそぶ人はそのまま残して、部屋の人とのつながりだけ消す
    links = [];
    saveSync();
    if (renderedSync) afterPlayersChanged(shapeNow());
    document.body.classList.remove("guest");
    wasGuest = false;
    lastSeq = -1;
    roomForm = null;
    if (currentShared === "room") closeResult();
    renderRoom(true);
    renderCta();
    if (msg) toast(msg);
  },
});

// ★部屋の人がゲームを全画面にしている（このタブが裏）ときは、タブの題名で新しい結果を知らせる。表に戻ったら元に
const BASE_TITLE = document.title;
const NEW_TITLE = "🎲 新しい結果！｜" + BASE_TITLE;
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && document.title === NEW_TITLE) document.title = BASE_TITLE;
});

/** ホストの結果を出す（部屋の人の画面） */
function showRoomResult(raw, anim) {
  const res = E.cleanResult(raw);
  if (!res) return;
  if (document.hidden) document.title = NEW_TITLE;
  res.fromRoom = true; // 記録から開いたときも見るだけにする印
  const ov = $("#overlay");
  const same = !ov.hidden && currentShared === "room" && current && current.at === res.at;
  if (spinning) skipReels();
  pushHistory(res);
  if (same) {
    current = res;
    if (anim.type === "keys") return renderResult({ animateKeys: anim.keys });
    if (anim.type === "who") return renderResult({ animateWho: true });
    if (anim.type === "none") return renderResult({});
  }
  openResult(res, { animate: anim.type === "all", shared: "room", animateKeys: anim.type === "keys" ? anim.keys : null, animateWho: anim.type === "who" });
}

// ── 部屋の人を「あそぶ人」に自動で入れる（ホストだけ） ──

/** いま部屋のホストで、「あそぶ人」を部屋の人に合わせているか */
function syncing() {
  const v = room.view;
  return !!(room.seat && v && v.hostId === v.you && syncSt && syncSt.code === v.code);
}
const okRank = r => (hasRanks && game.ranks.includes(r) ? r : "");
const memberOf = id => (id && room.view ? room.view.members.find(m => m.id === id) || null : null);
/** 入力欄の目じるし（部屋の人は id・手で足した人は何番目か）。作り直しても同じ欄に戻すため */
function fkOf(kind, i) {
  return links[i] ? `${kind}:${links[i]}` : `${kind}#${i}`;
}
function setOwn(id, key, v) {
  const o = syncSt.own[id] || { n: false, r: false };
  o[key] = v;
  if (o.n || o.r) syncSt.own[id] = o;
  else delete syncSt.own[id];
  saveSync();
}
function savePlayers() {
  store.save("names", names);
  store.save(RKEY, ranks);
  if (syncSt) saveSync();
}
function removeRow(i) {
  names.splice(i, 1);
  ranks.splice(i, 1);
  links.splice(i, 1);
  if (Array.isArray(S.team.assign)) S.team.assign.splice(i, 1);
  // 縛らない人の印も、外した人の後ろを1つずつ詰める
  S.bind.free = S.bind.free.filter(x => x !== i).map(x => (x > i ? x - 1 : x));
  S.count = Math.max(1, S.count - 1);
}

/** 名前の右の 🔒／🔓（縛る人を「選ぶ」・「ガチャ」のとき）。縛る人（ガチャに入れる人）は1人は残す */
function toggleFree(i) {
  const f = new Set(S.bind.free.filter(x => x < S.count));
  if (f.has(i)) f.delete(i);
  else {
    if (S.count - f.size <= 1) return toast(S.bind.how === "gacha" ? "ガチャに入れる人を1人は残してね" : "縛る人を1人は残してね");
    f.add(i);
  }
  S.bind.free = [...f].sort((a, b) => a - b);
  persist();
  renderPlayers();
  renderCta();
}

/** ★日本語の変換中に作り直すと、打ちかけの字が消える → 変換が終わってから */
let composing = false;
let renderLater = false;
document.addEventListener("compositionstart", () => (composing = true));
document.addEventListener("compositionend", () => {
  composing = false;
  if (!renderLater) return;
  renderLater = false;
  setTimeout(() => keepFocus(() => (renderAll(), renderRoom())), 0);
});
/** 作り直しても、打っていた欄（と書きかけの字）に戻す */
function keepFocus(fn) {
  const a = document.activeElement;
  const ds = (a && a.dataset) || {};
  const key = ds.fk || (ds.add ? "add:" + ds.add : "");
  const val = ds.add ? a.value : null;
  const sel = key && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null;
  fn();
  if (!key || (a.isConnected && document.activeElement === a)) return;
  const b = key.startsWith("add:") ? $(`[data-add="${CSS.escape(key.slice(4))}"]`) : $(`[data-fk="${CSS.escape(key)}"]`);
  if (!b) return;
  if (val != null) b.value = val;
  b.focus({ preventScroll: true });
  if (sel && b.setSelectionRange) {
    try {
      b.setSelectionRange(sel[0], sel[1]);
    } catch {
      /* 選べない欄 */
    }
  }
}
const shapeNow = () => JSON.stringify([teamOn(), S.count > 1, teamOn() ? kTeams() : 0]);
/** あそぶ人が変わったあと（ほかの欄の書きかけを消さないように、あそぶ人と、形が変わったときだけ縛りの欄を作り直す） */
function afterPlayersChanged(shapeBefore) {
  const go = () => {
    renderPlayers();
    if (shapeNow() !== shapeBefore) {
      renderMode();
      renderPen();
    }
    renderCta();
  };
  if (composing) renderLater = true;
  else keepFocus(go);
}

/**
 * 部屋の様子が届くたびに（ホストだけ）: 出た人を外す・名前とランクの変更を写す・入った人を足す。
 * 変わったところがなければ何もしない（12秒ごとの入り直しでも作り直さない）
 */
function syncPlayers(v) {
  if (!v || v.hostId !== v.you) return false;
  const before = shapeNow();
  const mem = new Map(v.members.map(m => [m.id, m]));
  if (!syncSt || syncSt.code !== v.code) {
    // はじめて（部屋を作った・ホストになった）: 部屋の人で埋めなおす
    syncSt = { code: v.code, out: [], own: {}, noRank: false };
    const list = v.members.slice(0, MAX_P);
    names = list.map(m => m.name);
    ranks = list.map(m => okRank(m.rank));
    links = list.map(m => m.id);
    S.count = Math.max(1, list.length);
    S.bind.free = []; // 並びが変わるので、縛らない人の印は消す
    if (ranks.some(Boolean)) S.rankOn = true;
    if (teamOn()) ensureAssign(S.team.how !== "manual");
    savePlayers();
    persist();
    afterPlayersChanged(before);
    return true;
  }
  let changed = false;
  let teamChange = false;
  let rankChange = false;
  const n = S.count;
  names = Array.from({ length: n }, (_, i) => names[i] || "");
  ranks = Array.from({ length: n }, (_, i) => ranks[i] || "");
  links = Array.from({ length: n }, (_, i) => links[i] || "");
  syncSt.out = syncSt.out.filter(id => mem.has(id));
  for (const id of Object.keys(syncSt.own)) if (!mem.has(id)) delete syncSt.own[id];
  // 出た人（部屋から消えた人）を外す。離席中の人は残す
  for (let i = S.count - 1; i >= 0; i--) {
    if (!links[i] || mem.has(links[i])) continue;
    if (S.count === 1) {
      names[0] = "";
      ranks[0] = "";
      links[0] = "";
    } else removeRow(i);
    changed = teamChange = true;
  }
  // 名前・ランクの変更（ホストが直したところはそのまま）
  for (let i = 0; i < S.count; i++) {
    const m = links[i] && mem.get(links[i]);
    if (!m) continue;
    const o = syncSt.own[m.id] || {};
    if (!o.n && names[i] !== m.name) {
      names[i] = m.name;
      changed = true;
    }
    if (!o.r && ranks[i] !== okRank(m.rank)) {
      ranks[i] = okRank(m.rank);
      changed = rankChange = true;
    }
  }
  // 入った人を足す（空いている行があればそこへ・なければ後ろへ・いっぱいなら見るだけ）
  const inList = new Set(links.slice(0, S.count).filter(Boolean));
  for (const m of v.members) {
    if (inList.has(m.id) || syncSt.out.includes(m.id)) continue;
    let i = -1;
    for (let j = 0; j < S.count; j++) {
      if (!links[j] && !String(names[j] || "").trim()) {
        i = j;
        break;
      }
    }
    if (i < 0) {
      if (S.count >= MAX_P) continue;
      i = S.count;
      S.count += 1;
    }
    names[i] = m.name;
    ranks[i] = okRank(m.rank);
    links[i] = m.id;
    inList.add(m.id);
    changed = teamChange = true;
    if (ranks[i]) rankChange = true;
  }
  if (!changed) return false;
  if (rankChange && !S.rankOn && !syncSt.noRank && ranks.slice(0, S.count).some(Boolean)) {
    S.rankOn = true;
    teamChange = true;
  }
  if (teamChange) {
    if (teamOn()) ensureAssign(S.team.how !== "manual");
  } else if (rankChange && teamOn() && S.team.how === "balance") teamDirty = true;
  savePlayers();
  persist();
  afterPlayersChanged(before);
  return true;
}

/** ホストが × で外す（部屋の人なら、また自動で入らないように覚えておく） */
function dropRow(i) {
  const id = links[i];
  const nm = String(names[i] || "").trim() || `プレイヤー${i + 1}`;
  const before = shapeNow();
  if (id && syncSt && !syncSt.out.includes(id)) syncSt.out.push(id);
  removeRow(i);
  if (teamOn()) ensureAssign(S.team.how !== "manual");
  savePlayers();
  persist();
  afterPlayersChanged(before);
  renderRoom();
  toast(id ? `${nm}さんを「あそぶ人」から外しました（部屋には残っています）` : `${nm}を外しました`);
}

/** 外した人・あふれた人を「あそぶ人」に戻す */
function addBack(id) {
  if (!syncing()) return;
  syncSt.out = syncSt.out.filter(x => x !== id);
  saveSync();
  syncPlayers(room.view);
  renderRoom();
  const m = memberOf(id);
  if (links.slice(0, S.count).includes(id)) toast(`${m ? m.name + "さん" : "その人"}を「あそぶ人」に入れました`);
  else toast(`「あそぶ人」は${MAX_P}人までです。× でだれかを外してから入れてね`);
}

/** あそぶ人を、いま部屋にいる人だけに戻す */
function resetToRoom() {
  if (!room.view || !confirm(`「あそぶ人」を、いま部屋にいる人だけに戻しますか？（手で足した人・直した名前と${RW}は消えます）`)) return;
  syncSt = null;
  syncPlayers(room.view);
  renderRoom();
  toast("部屋にいる人だけにしました");
}

function memberList(v) {
  const host = v.hostId === v.you;
  const sync = host && syncing();
  const inList = new Set(sync ? links.slice(0, S.count).filter(Boolean) : []);
  return h(
    "ul",
    { class: "mem-list", id: "room-members", "aria-label": "部屋にいる人" },
    v.members.map(m =>
      h(
        "li",
        { class: "mem" + (m.on ? " on" : m.away ? " away" : " wait") + (sync && !inList.has(m.id) ? " out" : "") },
        h("span", { class: "mem-dot", "aria-hidden": "true" }),
        h("span", { class: "mem-name" }, m.name),
        m.rank && h("span", { class: "mem-rank" }, m.rank),
        m.id === v.hostId && h("span", { class: "mem-tag" }, "ホスト"),
        m.id === v.you && h("span", { class: "mem-tag you" }, "あなた"),
        !m.on && h("span", { class: "sr-only" }, m.away ? "（離席中）" : "（つなぎ直し中）"),
        sync && !inList.has(m.id) && h("button", { type: "button", class: "mem-add", "aria-label": `${m.name}さんを「あそぶ人」に入れる`, onclick: () => addBack(m.id) }, "＋入れる"),
        host &&
          m.id !== v.you &&
          m.on &&
          h(
            "button",
            {
              type: "button",
              class: "mem-host",
              "aria-label": `${m.name}さんにホストを渡す`,
              onclick: () => {
                if (confirm(`${m.name}さんにホストを渡しますか？（縛りと罰ゲームの設定も引きつぎます）`)) room.handoff(m.id, shareCfg(), { onOk: () => toast(`${m.name}さんにホストを渡しました`) });
              },
            },
            "ホストを渡す",
          ),
        host &&
          m.id !== v.you &&
          h(
            "button",
            {
              type: "button",
              class: "mem-x",
              "aria-label": `${m.name}さんを部屋から外す`,
              onclick: () => {
                if (confirm(`${m.name}さんを部屋から外しますか？`)) room.kick(m.id, { onOk: () => toast(`${m.name}さんを外しました`) });
              },
            },
            "×",
          ),
      ),
    ),
  );
}

function roomIntro() {
  const head = h("div", { class: "panel-head" }, h("h2", {}, "みんなの画面に出す"), h("span", { class: "panel-sub" }, "部屋（合言葉）"));
  if (!roomForm) {
    return [
      head,
      h("p", { class: "hint top" }, "部屋を作って合言葉を送ると、あなたが引いた結果が、部屋にいる全員の画面に同時に出ます。"),
      h(
        "div",
        { class: "row-btns" },
        h("button", { type: "button", class: "btn primary small", id: "room-create-open", onclick: () => ((roomForm = "create"), renderRoom(), $("#room-name")?.focus()) }, "部屋を作る"),
        h("button", { type: "button", class: "btn small", id: "room-join-open", onclick: () => ((roomForm = "join"), renderRoom(), $("#room-code")?.focus()) }, "合言葉で入る"),
      ),
    ];
  }
  const isJoin = roomForm === "join";
  const codeIn =
    isJoin &&
    h("input", {
      id: "room-code",
      type: "text",
      maxlength: 4,
      autocapitalize: "characters",
      autocomplete: "off",
      spellcheck: "false",
      value: joinCode,
      placeholder: "ABCD",
      "aria-label": "合言葉（4文字）",
      oninput: e => {
        e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
        joinCode = e.target.value;
        renderCta();
      },
    });
  const nameIn = h("input", { id: "room-name", type: "text", maxlength: 12, value: myName(), placeholder: "例：くぁくぁ", "aria-label": "あなたの名前", autocomplete: "nickname", onkeydown: imeGuard });
  const rankIn = hasRanks && rankSelect(myRank(), () => {}, `あなたの${RW}`);
  if (rankIn) rankIn.id = "room-rank";
  const submit = h("button", { type: "submit", class: "btn primary small", id: "room-submit", disabled: roomBusy || null }, roomBusy ? "つないでいます…" : isJoin ? "部屋に入る" : "部屋を作る");
  const form = h(
    "form",
    {
      class: "room-form",
      onsubmit: async e => {
        e.preventDefault();
        if (roomBusy) return;
        const name = nameIn.value.trim().replace(/\s+/g, " ").slice(0, 12);
        if (!name) {
          toast("名前を入れてね");
          return nameIn.focus();
        }
        const code = isJoin ? codeIn.value : "";
        if (isJoin && code.length !== 4) {
          toast("合言葉は4文字です");
          return codeIn.focus();
        }
        const rank = rankIn ? rankIn.value : "";
        store.save("me-name", name);
        if (hasRanks) store.save("me-rank:" + gameId, rank);
        roomBusy = true;
        renderRoom(true);
        const res = isJoin ? await room.join({ code, name, rank }) : await room.create({ name, rank });
        roomBusy = false;
        if (!res || !res.ok) {
          if (res && res.game && res.game !== gameId && /^[a-z0-9-]+$/.test(res.game)) {
            location.href = `../${res.game}/?r=${encodeURIComponent(code)}`;
            return;
          }
          toast((res && res.error) || "うまくいきませんでした");
          renderRoom(true);
          return;
        }
        roomForm = null;
        joinCode = "";
        lastSeq = -1;
        cleanQuery();
        toast(isJoin ? (res.tookOver ? "前の席に戻りました" : "部屋に入りました") : "部屋を作りました。合言葉か招待リンクを送ってね");
        renderRoom(true);
      },
    },
    isJoin && field("合言葉", codeIn),
    field("あなたの名前", nameIn),
    rankIn && field(`${RW}（なくてもOK）`, rankIn),
    h(
      "div",
      { class: "row-btns" },
      submit,
      h(
        "button",
        {
          type: "button",
          class: "btn small ghost",
          onclick: () => {
            roomForm = null;
            joinCode = "";
            cleanQuery();
            renderRoom(true);
          },
        },
        "やめる",
      ),
    ),
  );
  return [head, form];
}

function meEditor(m) {
  const nameIn = h("input", { type: "text", maxlength: 12, value: (m && m.name) || "", "aria-label": "部屋での名前", onkeydown: imeGuard });
  return h(
    "div",
    { class: "me-edit" },
    h(
      "form",
      {
        class: "add",
        onsubmit: e => {
          e.preventDefault();
          const name = nameIn.value.trim().replace(/\s+/g, " ").slice(0, 12);
          if (!name) return toast("名前を入れてね");
          store.save("me-name", name);
          room.profile({ name }, { onOk: () => toast("名前を変えました") });
        },
      },
      nameIn,
      h("button", { type: "submit", class: "btn small" }, "名前を変える"),
    ),
    hasRanks &&
      field(
        `${RW}`,
        rankSelect(
          (m && m.rank) || "",
          v => {
            store.save("me-rank:" + gameId, v);
            room.profile({ rank: v }, { onOk: () => toast(v ? `${RW}を${v}にしました` : `${RW}を外しました`) });
          },
          `部屋での${RW}`,
        ),
      ),
  );
}

/**
 * ホストの通信が切れているとき、部屋の人に「待っています（あと◯秒で交代）」を出す。
 * 秒は1秒ごとに書きかえる（サーバーの時計とのずれは v.now で直す）
 */
let hostWaitTimer = null;
function hostWaitNote(v) {
  clearInterval(hostWaitTimer);
  hostWaitTimer = null;
  const hostM = v.members.find(m => m.id === v.hostId);
  if (!hostM || hostM.on) return null;
  const name = hostM.name + "さん";
  if (!hostM.away) return h("p", { class: "host-wait", role: "status" }, `📡 ${name}（ホスト）の通信が切れています。つなぎ直しを待っています…`);
  if (!v.hostSwapAt) return h("p", { class: "host-wait", role: "status" }, `⏳ ${name}（ホスト）が戻るのを待っています。`);
  const deadline = Date.now() + (v.hostSwapAt - v.now);
  const left = h("strong", {}, "");
  const tick = () => (left.textContent = `${Math.max(0, Math.ceil((deadline - Date.now()) / 1000))}秒`);
  tick();
  hostWaitTimer = setInterval(() => (left.isConnected ? tick() : (clearInterval(hostWaitTimer), (hostWaitTimer = null))), 1000);
  return h("p", { class: "host-wait", role: "status" }, `⏳ ${name}（ホスト）が戻るのを待っています。戻らなければ、あと `, left, " ほどで次の人がホストになります。");
}

function roomInside(v) {
  const host = v.hostId === v.you;
  const hostM = v.members.find(m => m.id === v.hostId);
  const meM = v.members.find(m => m.id === v.you);
  const invite = location.origin + location.pathname + "?r=" + v.code;
  return [
    h("div", { class: "panel-head" }, h("h2", {}, "部屋"), h("span", { class: "panel-sub" }, host ? "あなたがホスト" : hostM ? `ホスト：${hostM.name}` : "")),
    h(
      "div",
      { class: "room-code-row" },
      h("div", { class: "room-code-box" }, h("span", { class: "room-code-label" }, "合言葉"), h("strong", { class: "room-code", id: "room-code-view" }, v.code)),
      h(
        "div",
        { class: "room-share" },
        h(
          "button",
          {
            type: "button",
            class: "btn small",
            id: "room-invite",
            dataset: { url: invite },
            // Discord に貼ったとき、何の URL か分かるように合言葉も付ける
            onclick: async () => toast((await copyText(`${SITE.name}（${meta.name}）の部屋　合言葉 ${v.code}\n${invite}`)) ? "招待リンクをコピーしました。Discord などに貼ってね" : "コピーできませんでした"),
          },
          "招待リンクをコピー",
        ),
        typeof navigator.share === "function" &&
          h(
            "button",
            {
              type: "button",
              class: "btn small ghost",
              onclick: () => navigator.share({ title: `${SITE.name}（${meta.name}）の部屋`, text: `合言葉 ${v.code}`, url: invite }).catch(() => {}),
            },
            "送る",
          ),
      ),
    ),
    memberList(v),
    host
      ? [
          h("p", { class: "hint" }, `入った人は自動で「あそぶ人」に入ります（${MAX_P}人まで）。あなたが引いた結果（引き直し・受ける人のルーレットも）が、部屋の全員の画面に同時に出ます。`),
        ]
      : h(
          "div",
          { class: "room-wait" },
          h("p", {}, `${hostM ? hostM.name + "さん" : "ホスト"}が引くと、この画面に結果が出ます。`),
          hostWaitNote(v),
          v.result && h("button", { type: "button", class: "btn small", id: "room-see", onclick: () => room.view && room.view.result && showRoomResult(room.view.result, { type: "none" }) }, "いまの結果を見る"),
        ),
    details("me", `自分の名前・${RW}を変える`, () => meEditor(meM), () => renderRoom(true)),
    h(
      "div",
      { class: "row-btns end" },
      host && h("button", { type: "button", class: "mini", id: "room-reset-players", onclick: resetToRoom }, "あそぶ人を部屋の人だけに戻す"),
      h(
        "button",
        {
          type: "button",
          class: "mini",
          id: "room-leave",
          onclick: () => {
            if (confirm("部屋を出ますか？")) room.leave();
          },
        },
        "部屋を出る",
      ),
    ),
  ];
}

/**
 * 部屋の欄。★届くたびに作り直さない（書きかけの名前が消えるので）。
 * 形（部屋・ホストかどうか・結果の有無・開いている欄）が同じなら、人の一覧だけ取りかえる
 */
function renderRoom(force = false) {
  const el = $("#p-room");
  const v = room.view;
  const hostM = v && v.members.find(m => m.id === v.hostId);
  const hostSt = hostM ? [hostM.on, hostM.away, v.hostSwapAt || 0] : null; // ホストの通信の様子（変われば「待っています」を描き直す）
  const key = JSON.stringify([!!room.seat, v && v.code, v && v.hostId === v.you, v && v.hostId, !!(v && v.result), roomForm, roomBusy, open.has("me"), hostSt]);
  if (!force && v && key === roomKey && $("#room-members", el)) {
    $("#room-members", el).replaceWith(memberList(v));
    const host = v.members.find(m => m.id === v.hostId);
    const sub = $(".panel-sub", el);
    if (sub && v.hostId !== v.you && host) sub.textContent = `ホスト：${host.name}`;
    return;
  }
  roomKey = key;
  clear(el);
  el.classList.toggle("in-room", !!room.seat);
  if (!room.seat) add(el, roomIntro());
  else if (!v) {
    add(el, 
      h("div", { class: "panel-head" }, h("h2", {}, "部屋"), h("span", { class: "panel-sub" }, "つないでいます…")),
      h("div", { class: "row-btns" }, h("button", { type: "button", class: "btn small ghost", onclick: () => room.leave() }, "部屋を出る")),
    );
  } else add(el, roomInside(v));
  renderCta(); // 招待リンクで開いて、まだ入っていないあいだは下のボタンを「部屋に入る」に
}

// ── 組み立て ───────────────────────────────────────────

function renderAll() {
  renderPlayers();
  renderMode();
  renderPen();
  renderHist();
  renderCta();
}

function renderFoot() {
  const el = $("#p-foot");
  clear(el);
  add(el, 
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        checked: S.fast ? true : null,
        onchange: e => {
          S.fast = e.target.checked;
          persist();
        },
      }),
      " 演出をはぶく（すぐ結果を出す）",
    ),
    h(
      "button",
      {
        type: "button",
        class: "mini foot-reset", // 部屋の人（ホスト以外）には出さない（設定が見えないので意味がない）
        onclick: () => {
          if (!confirm(`${meta.name}の設定を最初の状態に戻しますか？（名前・${RW}と結果の記録は残ります）`)) return;
          S = E.defaultSettings(game);
          persist();
          open.clear();
          renderAll();
          renderFoot();
          renderRoom(true);
          toast("設定を最初に戻しました");
        },
      },
      "設定を最初に戻す",
    ),
  );
}

const app = $("#app");
clear(app);
app.append(
  h("section", { class: "panel room-panel", id: "p-room" }),
  h("section", { class: "panel", id: "p-players" }),
  h("section", { class: "panel", id: "p-mode" }),
  h("section", { class: "panel pen-panel", id: "p-pen" }),
  h("section", { class: "panel", id: "p-hist", hidden: true }),
  h("div", { class: "foot-opts", id: "p-foot" }),
);
renderAll();
renderFoot();

// 招待リンク（?r=合言葉）で開いたとき・前に入っていた部屋があるとき
{
  const q = (new URLSearchParams(location.search).get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  if (q && room.seat && room.seat.code === q) {
    cleanQuery();
    room.resume();
  } else if (q) {
    if (room.seat) room.forget(); // ★前の部屋の席が残っていても、招待された部屋を優先する
    roomForm = "join";
    joinCode = q;
  } else room.resume();
}
renderRoom(true);
if (roomForm === "join") {
  $("#p-room").scrollIntoView({ block: "start" });
  setTimeout(() => $("#room-name")?.focus({ preventScroll: true }), 50);
}

$("#draw").addEventListener("click", () => doDraw());
$("#overlay").addEventListener("click", e => {
  if (e.target.id === "overlay") closeResult();
  else if (spinning && !e.target.closest("button")) skipReels(); // 回っている途中で画面を押すとすぐ止まる
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("#overlay").hidden) closeResult();
});

// 共有URL（#r=…）で開いたとき
function openFromHash() {
  const m = location.hash.match(/^#r=([\w-]+)/);
  if (!m) return;
  const res = E.decodeResult(m[1]);
  if (!res || (res.game && res.game !== gameId)) {
    toast("共有された結果を読めませんでした");
    return;
  }
  openResult(res, { animate: true, shared: "url" });
}
openFromHash();
window.addEventListener("hashchange", openFromHash);
document.body.classList.add("ready");
