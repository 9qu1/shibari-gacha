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

export const SITE = {
  name: "縛りガチャ",
  tagline: "ゲームの縛りと罰ゲームを、ワンタップで。",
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
    status: "soon",
    teamSize: 5,
    maxPlayers: 10,
    maxTeams: 2,
    accent: "#f99e1a",
    onAccent: "#1a1206",
    owner: "Blizzard Entertainment",
  },
  {
    id: "splatoon",
    name: "スプラトゥーン3",
    short: "スプラ",
    status: "soon",
    teamSize: 4,
    maxPlayers: 8,
    maxTeams: 2,
    accent: "#c8f000",
    onAccent: "#16190a",
    owner: "任天堂",
  },
  {
    id: "apex",
    name: "Apex Legends",
    short: "APEX",
    status: "soon",
    teamSize: 3,
    maxPlayers: 9,
    maxTeams: 3,
    accent: "#da292a",
    onAccent: "#ffffff",
    owner: "Electronic Arts",
  },
];

/** ページの下に出す、権利についての一言 */
export function legalText(g) {
  return `${g.name} は ${g.owner} の商標または登録商標です。このサイトは非公式のファンツールで、${g.owner} とは関係ありません。`;
}
