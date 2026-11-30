// 縛りガチャ：文字がくるくる変わって止まる演出（スロットのリール）
// requestAnimationFrame は裏のタブで止まるので setTimeout で回す（かならず終わる）

const pools = new WeakMap();
let skipping = false;

/** 回す文字。final が止まる文字、pool が回っているあいだに出す候補 */
export function reel(el, final, pool) {
  el.classList.add("reel");
  el.dataset.final = final;
  el.textContent = final;
  pools.set(el, pool || []);
  return el;
}

/** 今回っているものを全部すぐ止める */
export function skipReels() {
  skipping = true;
}

/**
 * els を順番に止める。1つ目は base ミリ秒、そのあと step ミリ秒ずつ遅れて止まる。
 * box は回っているあいだ .spinning がつく親（説明の文はそのあいだ隠す）
 */
export function runReels(els, { base = 700, step = 200, max = 2600, fast = false } = {}) {
  skipping = false;
  return Promise.all(els.map((el, i) => spinOne(el, fast ? 0 : Math.min(max, base + i * step))));
}

function spinOne(el, dur) {
  return new Promise(resolve => {
    const final = el.dataset.final || "";
    const pool = (pools.get(el) || []).filter(t => t && t !== final);
    const box = el.closest("[data-box]");
    const land = () => {
      el.textContent = final;
      el.classList.remove("spinning");
      box && box.classList.remove("spinning");
      // 止まった瞬間に「ドン」と大きくなる
      el.classList.remove("landed");
      void el.offsetWidth;
      el.classList.add("landed");
      resolve();
    };
    if (!pool.length || dur <= 0) {
      land();
      return;
    }
    el.classList.add("spinning");
    box && box.classList.add("spinning");
    const t0 = Date.now();
    let last = "";
    const tick = () => {
      const p = (Date.now() - t0) / dur;
      if (p >= 1 || skipping) {
        land();
        return;
      }
      let t;
      do t = pool[Math.floor(Math.random() * pool.length)];
      while (pool.length > 1 && t === last);
      last = t;
      el.textContent = t;
      // はじめは速く、だんだん遅く
      setTimeout(tick, 45 + 230 * p * p);
    };
    tick();
  });
}
