// 縛りガチャ：ガチャガチャの演出（ハンドルを回す → カプセルが出てくる → パカッと開く → 結果）
// 機械もカプセルも CSS で描く（公式の絵は使わない・README の「絵」）。動きは style.css の「ガチャの演出」。
// CSS のアニメは裏のタブで止まることがあるので、終わりは setTimeout で決める（かならず終わる）。タップでとばせる。

import { h } from "./dom.js?v=5537235";

export const GACHA_MS = 2300; // 演出の長さ（style.css の --g-dur と同じ）
let finish = null;

/** いま出ている演出をすぐ終わらせる */
export function skipGacha() {
  if (finish) finish();
}

/**
 * box（結果の重ね）の上に演出を出す。終わったら（またはタップで）消えて resolve。
 * kind: "draw"（縛り）/ "penalty"（罰ゲームだけ・カプセルが赤い）
 */
export function playGacha(box, { kind = "draw" } = {}) {
  skipGacha();
  return new Promise(resolve => {
    const balls = Array.from({ length: 9 }, (_, i) => h("span", { class: `g-ball g-b${i}` }));
    const sparks = Array.from({ length: 12 }, (_, i) => h("span", { class: "g-spark", style: `--a:${i * 30}deg` }));
    const el = h(
      "div",
      { class: "gacha" + (kind === "penalty" ? " is-pen" : ""), "aria-hidden": "true" },
      h(
        "div",
        { class: "g-stage" },
        h(
          "div",
          { class: "g-machine" },
          h("div", { class: "g-globe" }, balls, h("span", { class: "g-shine" })),
          h("div", { class: "g-body" }, h("div", { class: "g-knob" }, h("span", { class: "g-grip" })), h("div", { class: "g-slot" })),
          h("div", { class: "g-foot" }),
        ),
        h("div", { class: "g-sfx g-sfx1" }, "ガチャ"),
        h("div", { class: "g-sfx g-sfx2" }, "ガチャッ"),
        h("div", { class: "g-flash" }),
        h("div", { class: "g-sparks" }, sparks),
        h("div", { class: "g-cap" }, h("span", { class: "g-top" }), h("span", { class: "g-bot" })),
        h("div", { class: "g-sfx g-pop" }, "ポンッ！"),
      ),
      h("p", { class: "g-skip" }, "タップでとばす"),
    );
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      finish = null;
      clearTimeout(timer);
      el.classList.add("g-out");
      setTimeout(() => el.remove(), 200);
      resolve();
    };
    finish = end;
    el.addEventListener("click", end);
    const timer = setTimeout(end, GACHA_MS);
    box.append(el);
  });
}
