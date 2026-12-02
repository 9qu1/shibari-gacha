// 縛りガチャ：ゲームの一覧（トップのカードと、ゲームごとのページの見出しに使う）
//
// ゲームを足すときは README.md の「ゲームを足す手順」を見る。
//   1. games/<id>.js にデータを書く（ひな形は games/_template.js）
//   2. ここに1行足して status を "ready" にする
//   3. npm test（データの形を確かめる）
//
// status: "ready" = 遊べる / "soon" = トップに「準備中」で出すだけ
// teamSize: 1チームの人数（ロール構成・かぶりなしはこの人数で考える）
// maxPlayers: 「あそぶ人」に入れられる人数（カスタムマッチで全員入れる数。teamSize より多いとチームに分ける）
// maxTeams: 分けられるチームの数の上限（2 なら「2チーム」だけ）
// hero: 看板の絵（ページの上とトップのカード）・og: 貼ったときの画像。どちらもオリジナルの絵だけ（公式の絵は使えない・README の「絵」）

export const SITE = {
  name: "縛りガチャ",
  tagline: "ゲームの縛りと罰ゲームを、ワンタップで。",
  url: "https://9qu1.com/shibari-gacha/", // 公開している場所（共有の画像は絶対の URL がいる）
  og: "img/ogp.jpg", // Discord などに貼ったときの画像（tools/make-images.mjs で作る）
};

export const GAMES = [
  {
    id: "valorant",
    name: "VALORANT",
    short: "ヴァロ",
    status: "ready",
    teamSize: 5,
    maxPlayers: 10,
    maxTeams: 2,
    accent: "#ff4655",
    onAccent: "#ffffff",
    hero: "img/valorant-hero.webp", // 看板の絵（Codex のオリジナル・design/raw/hero-a.png が元）
    og: "img/ogp-valorant.jpg",
    owner: "Riot Games",
    title: "VALORANT 縛りルーレット｜縛りガチャ（罰ゲームつき）",
    description:
      "ヴァロの縛りをワンタップで抽選。王道の縛りも、エージェント・武器・スキルの細かい縛りも、罰ゲームとセットで決められます。10人のカスタムはランクでチーム分け、部屋を作れば結果をみんなの画面に同時に出せます。",
    lead: "王道の縛りはボタン1つ。エージェント・武器・スキルを細かく決めたいときは「カスタム縛り」へ。10人までのチーム分けと、みんなの画面に結果を出す部屋もあります。",
  },
  {
    id: "overwatch",
    name: "オーバーウォッチ",
    short: "OW",
    status: "ready",
    teamSize: 5,
    maxPlayers: 10,
    maxTeams: 2,
    accent: "#f99e1a",
    onAccent: "#1a1206",
    hero: "img/overwatch-hero.webp", // 看板の絵（Codex のオリジナル・design/raw/ow-hero-*.png が元）
    og: "img/ogp-overwatch.jpg",
    owner: "Blizzard Entertainment",
    title: "オーバーウォッチ 縛りルーレット｜縛りガチャ（罰ゲームつき）",
    description:
      "OW の縛りをワンタップで抽選。王道の縛りも、ヒーロー・スキル・マップの細かい縛りも、罰ゲームとセットで決められます。10人のカスタムはランクでチーム分け（ロール固定 1-2-2 も）、部屋を作れば結果をみんなの画面に同時に出せます。",
    lead: "王道の縛りはボタン1つ。ヒーロー（ロール固定 1-2-2 も）・スキル・マップを細かく決めたいときは「カスタム縛り」へ。10人までのチーム分けと、みんなの画面に結果を出す部屋もあります。",
  },
  {
    id: "splatoon",
    name: "スプラトゥーン3",
    short: "スプラ",
    status: "ready",
    teamSize: 4,
    maxPlayers: 8, // プライベートマッチで戦う人数（観戦の2人は入れない）
    maxTeams: 2,
    accent: "#c8f000",
    onAccent: "#16190a",
    hero: "img/splatoon-hero.webp", // 看板の絵（Codex のオリジナル・design/raw/spla-hero-a.png が元）
    og: "img/ogp-splatoon.jpg",
    owner: "任天堂",
    title: "スプラトゥーン3 縛りルーレット｜縛りガチャ（罰ゲームつき）",
    description:
      "スプラの縛りをワンタップで抽選。王道の縛りも、ブキ・スペシャル・ステージ・ルールの細かい縛りも、罰ゲームとセットで決められます。8人のプライベートマッチはウデマエでチーム分け、部屋を作れば結果をみんなの画面に同時に出せます。",
    lead: "王道の縛りはボタン1つ。ブキ・スペシャル・ステージ・ルールを細かく決めたいときは「カスタム縛り」へ。8人までのチーム分けと、みんなの画面に結果を出す部屋もあります。",
  },
  {
    id: "mahjong",
    name: "麻雀",
    short: "麻雀",
    status: "ready",
    teamSize: 4,
    maxPlayers: 4, // 1卓。チームには分けない（mahjong.js の teams: false）
    maxTeams: 2,
    accent: "#1fbf75",
    onAccent: "#04140c",
    hero: "img/mahjong-hero.webp", // 看板の絵（Codex のオリジナル・design/raw/mj-hero-b.png が元）
    og: "img/ogp-mahjong.jpg",
    owner: "", // 会社のゲームではないので、商標の一言は出さない
    title: "麻雀 縛りルーレット｜縛りガチャ（罰ゲームつき）",
    description:
      "麻雀の縛りをワンタップで抽選。鳴き禁止・リーチ禁止・役縛りなどの縛りと、ラスの人がやる罰ゲームをセットで決められます。リアルの卓でも、ネット麻雀の友人戦でも。部屋を作れば結果をみんなの画面に同時に出せます。",
    lead: "王道の縛りはボタン1つ。狙う役やルールを細かく決めたいときは「カスタム縛り」へ。罰ゲームはラスの人がやります。リアルの卓でも、ネット麻雀の友人戦でも使えます。",
  },
  {
    id: "apex",
    name: "Apex Legends",
    short: "APEX",
    status: "ready",
    teamSize: 3,
    maxPlayers: 9, // カスタムマッチで友だちだけの3人チームを3つまで
    maxTeams: 3,
    accent: "#da292a",
    onAccent: "#ffffff",
    hero: "img/apex-hero.webp", // 看板の絵（Codex のオリジナル・design/raw/apex-hero-b.png が元）
    og: "img/ogp-apex.jpg",
    owner: "Electronic Arts",
    title: "Apex Legends 縛りルーレット｜縛りガチャ（罰ゲームつき）",
    description:
      "APEX の縛りをワンタップで抽選。王道の縛りも、レジェンド・武器・アビリティ・降下や物資の細かい縛りも、罰ゲームとセットで決められます。3人チームはランクで平らに分けられ、部屋を作れば結果をみんなの画面に同時に出せます。",
    lead: "王道の縛りはボタン1つ。レジェンド・武器・アビリティ・降下や物資を細かく決めたいときは「カスタム縛り」へ。9人までのチーム分けと、みんなの画面に結果を出す部屋もあります。",
  },
];

/** ページの下に出す、権利についての一言 */
export function legalText(g) {
  if (!g.owner) return ""; // 会社のゲームではないもの（麻雀など）
  return `${g.name} は ${g.owner} の商標または登録商標です。このサイトは非公式のファンツールで、${g.owner} とは関係ありません。`;
}
