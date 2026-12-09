// 縛りガチャ：部屋の通信（画面側）
//   ホストが引いた結果を、部屋の全員の画面に同時に出す。通信は ../socket.io/socket.io.js（cfio・Socket.IO と同じ使い方）
//   部屋を使うときだけつなぐ（ふつうに1人で使うときはつながない）
//
// ★同期ズレ対策（C:\Claude\100pita・scanan と同じ一式。メモ realtime-sync-always-required）
//   ・切れたら早めにつなぎ直す（0.5〜2秒）。つながったら席に入り直す（room:rejoin は何度呼んでも安全）
//   ・画面に戻ったとき・フォーカス・オンラインに戻ったとき・12秒ごとにも入り直す
//   ・画面に戻ったときだけウォッチドッグ: 5秒なにも届かなければ接続を張り直す（つながっているつもりで死んでいる接続）
//   ・別のタブ・端末に席を取られたら（io server disconnect）、待機の画面を出して手で選んでもらう（自動で奪い返すと取り合いになる）
//   ・切れて1.5秒たったら「通信が切れました」の帯。戻ったら「つながりました！」
//   ・部屋の中の操作は emitAck: 切れていたら送らずに「📡 つながってから…」・6秒返事がなければ押し直せるように戻す
//   ・サーバーの版がちがえば1回だけ読み込み直す（古い JS のまま遊ばない）
import { $, toast } from "./dom.js?v=5245646";
import * as store from "./store.js?v=5245646";

const MY_BUILD = document.querySelector('meta[name="build"]')?.content || "";
const OFFLINE_MSG = "📡 つながってから、もう一度押してね";

export function createRoomClient({ gameId, onState, onLeft }) {
  const KEY = "room:" + gameId; // { code, token, id }
  const valid = s => s && typeof s === "object" && typeof s.code === "string" && /^[A-Z0-9]{4}$/.test(s.code) && typeof s.token === "string" && s.token;
  let seat = valid(store.load(KEY, null)) ? store.load(KEY, null) : null;
  let socket = null;
  let view = null;
  let lastRaw = null; // 席が決まる前に届いた state（作った直後など）
  let superseded = false;
  let lastRecycleAt = 0;
  let lastRxAt = Date.now();
  let serverBoot = "";

  function setSeat(s) {
    seat = s ? { code: s.code, token: s.token, id: s.id } : null;
    if (seat) store.save(KEY, seat);
    else store.remove(KEY);
    if (seat && lastRaw && lastRaw.code === seat.code) accept(lastRaw);
  }

  function accept(v) {
    view = v;
    netUp();
    onState(v);
  }

  function ensure() {
    if (socket) {
      if (!socket.connected) socket.connect();
      return socket;
    }
    if (typeof io !== "function") {
      toast("通信の部品を読めませんでした。ページを開き直してね");
      return null;
    }
    socket = io({
      autoConnect: false,
      reconnectionDelay: 500, // 切れたら早めにつなぎ直す
      reconnectionDelayMax: 2000,
      auth: { build: MY_BUILD && MY_BUILD !== "__BUILD__" ? MY_BUILD : "dev" },
    });
    socket.io.on("packet", () => (lastRxAt = Date.now()));
    socket.io.on("ping", () => (lastRxAt = Date.now()));
    socket.on("connect", () => {
      netUp();
      resync();
    });
    socket.on("disconnect", reason => {
      // サーバーから切られた＝別のタブ・端末が同じ席で入ってきた。黙って奪い返すと2画面が取り合うので、手で選んでもらう
      if (reason === "io server disconnect" && seat) {
        superseded = true;
        netUp();
        $("#takeover").hidden = false;
        return;
      }
      netDown();
    });
    socket.on("connect_error", () => netDown());
    // サーバーが新しい版になっていたら1回だけ読み込み直す（同じ版には1回だけ＝読み込み直しの繰り返しを防ぐ）
    socket.on("hello", ({ build, boot } = {}) => {
      if (boot && serverBoot && boot !== serverBoot) {
        try {
          sessionStorage.setItem("shibari-gacha.restarted", "1");
        } catch {}
      }
      if (boot) serverBoot = boot;
      if (!build || !MY_BUILD || MY_BUILD === "__BUILD__" || build === MY_BUILD) return;
      try {
        if (sessionStorage.getItem("shibari-gacha.reloadedFor") === build) return;
        sessionStorage.setItem("shibari-gacha.reloadedFor", build);
      } catch {
        return;
      }
      location.reload();
    });
    socket.on("state", v => {
      if (!v || typeof v !== "object") return;
      lastRaw = v;
      if (!seat || v.code !== seat.code) return; // 出た部屋から遅れて届いたもの・席が決まる前
      accept(v);
    });
    socket.on("kicked", () => {
      setSeat(null);
      view = null;
      onLeft("ホストに部屋から外されました");
    });
    socket.connect();
    return socket;
  }

  /** 席に入り直す。watch=true のときだけウォッチドッグ（画面に戻ったとき・送れなかったとき） */
  function resync(watch = false) {
    if (!seat || superseded) return;
    if (!socket || !socket.connected) {
      ensure();
      return;
    }
    const sentAt = Date.now();
    let acked = false;
    socket.emit("room:rejoin", { code: seat.code, token: seat.token }, res => {
      acked = true;
      if (res && res.ok) return;
      if (res && res.gone) gone();
    });
    if (!watch) return;
    setTimeout(() => {
      if (acked || lastRxAt > sentAt) return; // 何か届いた＝遅いだけで生きている
      if (!superseded && seat && socket.connected && document.visibilityState === "visible" && Date.now() - lastRecycleAt > 15000) {
        lastRecycleAt = Date.now();
        socket.disconnect().connect();
      }
    }, 5000);
  }

  /** 部屋が終わっていた（サーバーの入れ替わり・時間切れ）・席がなかった。読み込み直して最新の画面に戻す */
  function gone() {
    let why = "部屋が終わっていました";
    try {
      if (sessionStorage.getItem("shibari-gacha.restarted")) {
        why = "サーバーの更新で部屋が終わりました。お手数ですが作り直してください";
        sessionStorage.removeItem("shibari-gacha.restarted");
      }
    } catch {}
    setSeat(null);
    view = null;
    if (!store.load(KEY, null)) {
      try {
        sessionStorage.setItem("shibari-gacha.toast", why);
        location.replace(location.pathname);
        return;
      } catch {}
    }
    onLeft(why); // 保存が効かない端末は、読み込み直すと同じことを繰り返すのでその場で
  }

  // ── 通信が切れたときの帯（すぐ戻る切断でちらつかないよう1.5秒たってから出す） ──
  let netDownAt = 0;
  let netShown = false;
  let netTimer = null;
  function netDown() {
    if (!seat || superseded || netDownAt) return;
    netDownAt = Date.now();
    netTimer = setTimeout(() => {
      if (!netDownAt || superseded || !seat) return;
      netShown = true;
      $("#net-bar").hidden = false;
    }, 1500);
  }
  function netUp() {
    clearTimeout(netTimer);
    const was = netShown;
    netDownAt = 0;
    netShown = false;
    $("#net-bar").hidden = true;
    if (was) toast("つながりました！");
  }

  /** 送って、サーバーが「受け取った」と返すのを待つ。切れていたら送らない・6秒返事がなければ onFail */
  function emitAck(ev, payload, { onOk, onFail } = {}) {
    if (!socket || !socket.connected) {
      toast(OFFLINE_MSG);
      onFail && onFail();
      return false;
    }
    socket.timeout(6000).emit(ev, payload, (err, res) => {
      if (err) {
        toast("📡 送れませんでした。もう一度押してね");
        resync(true);
        onFail && onFail();
        return;
      }
      if (!res || !res.ok) {
        toast((res && res.error) || "受け付けられませんでした。もう一度押してね");
        if (res && res.rejoin) resync();
        onFail && onFail(res);
        return;
      }
      onOk && onOk(res);
    });
    return true;
  }

  function whenConnected(ms) {
    return new Promise(resolve => {
      if (socket && socket.connected) return resolve(true);
      const t = setTimeout(() => {
        socket && socket.off("connect", done);
        resolve(false);
      }, ms);
      function done() {
        clearTimeout(t);
        resolve(true);
      }
      socket.once("connect", done);
    });
  }

  /** 部屋を作る・入る（つながっていなければ、つないでから） */
  async function enter(ev, payload) {
    if (!ensure()) return { ok: false, error: "通信の部品を読めませんでした" };
    if (!(await whenConnected(8000))) return { ok: false, error: "📡 つながりませんでした。通信を確かめて、もう一度押してね" };
    return new Promise(resolve =>
      socket.timeout(8000).emit(ev, payload, (err, res) => {
        if (err) return resolve({ ok: false, error: "📡 返事がありませんでした。もう一度押してね" });
        if (res && res.ok) {
          superseded = false;
          setSeat(res); // ★返事の中で席を決める（すぐあとに届く state を受け取れるように）
        }
        resolve(res || { ok: false, error: "うまくいきませんでした" });
      }),
    );
  }

  /** 部屋を出る（自分で） */
  function leave() {
    if (socket && socket.connected && seat) socket.emit("room:leave", {});
    setSeat(null);
    view = null;
    lastRaw = null;
    netUp();
    if (socket) socket.disconnect(); // 部屋にいないあいだはつながない
    onLeft(null);
  }

  // 席を取られた画面の2つのボタン
  $("#takeover-retake").addEventListener("click", () => {
    superseded = false;
    $("#takeover").hidden = true;
    ensure(); // connect → resync で席を取り返す
  });
  $("#takeover-leave").addEventListener("click", () => {
    superseded = false;
    $("#takeover").hidden = true;
    setSeat(null); // ★サーバーには知らせない（席はもう1つの画面のもの）
    view = null;
    onLeft(null);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resync(true);
  });
  window.addEventListener("focus", () => resync(true));
  window.addEventListener("online", () => resync(true));
  setInterval(() => {
    if (document.visibilityState === "visible") resync();
  }, 12000);

  try {
    const t = sessionStorage.getItem("shibari-gacha.toast");
    if (t) {
      sessionStorage.removeItem("shibari-gacha.toast");
      setTimeout(() => toast(t), 300);
    }
  } catch {}

  return {
    get seat() {
      return seat;
    },
    get view() {
      return view;
    },
    get connected() {
      return !!(socket && socket.connected);
    },
    isHost: () => !!(view && seat && view.hostId === view.you),
    /** 保存してあった席に戻る（ページを開いたとき） */
    resume() {
      if (seat) ensure();
    },
    /** 招待リンクで別の部屋に入るとき、前の席は忘れる（サーバーは離席として扱う） */
    forget() {
      setSeat(null);
      view = null;
    },
    create: ({ name, rank }) => enter("room:create", { game: gameId, name, rank }),
    join: ({ code, name, rank }) => enter("room:join", { game: gameId, code, name, rank }),
    leave,
    /** cfg はホストの設定（ホストが替わったとき、新しいホストが引きつぐ） */
    show: (result, anim, opts, cfg) => emitAck("room:show", { result, anim, cfg }, opts),
    handoff: (id, cfg, opts) => emitAck("room:handoff", { id, cfg }, opts),
    profile: (p, opts) => emitAck("room:profile", p, opts),
    kick: (id, opts) => emitAck("room:kick", { id }, opts),
  };
}
