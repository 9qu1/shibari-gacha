// 縛りガチャ：新しいゲームのひな形
//
// 使い方（README.md の「ゲームを足す手順」と同じ）
//   1. このファイルを games/<id>.js に写す（例: games/overwatch.js）。id は英小文字・数字・ハイフン
//   2. 下の中身をそのゲームのものに書きかえる
//   3. games/registry.js の同じ id の行を status: "ready" にする（なければ1行足す）。人数（teamSize・maxPlayers・maxTeams）もそこ
//   4. npm test でデータの形を確かめる → npm start で http://localhost:8400/<id>/ を開いて見る
//
// 画面・抽選・罰ゲーム・共有URL は全部共通なので、書くのはデータだけ。

export default {
  id: "sample", // registry.js の id と同じにする

  // ── ランクの表（なくてもよい）。低い順に。チーム分けを平らにするのと「ランクでハンデ」に使う ──
  // 段（1・2・3 など）があるゲームは flatMap で作ると楽: ["ブロンズ","シルバー"].flatMap(t => [3, 2, 1].map(n => t + n))
  ranks: ["ブロンズ", "シルバー", "ゴールド", "プラチナ", "ダイヤ", "マスター"],
  // ハンデを効かせるランクの差（ranks の何段から）。書かなければ 3（VALORANT の1つの色ぶん）
  rankTier: 1,

  // ── カスタム縛りで引く項目（いくつでも・並び順がそのまま画面の順） ──
  sections: [
    {
      id: "chara", // 英数字。王道縛りの {chara} や each: "chara" で使う
      label: "キャラ", // 画面に出る名前
      icon: "👤",
      unit: "体", // 「30体中28体」の単位
      on: true, // はじめからオンか
      deal: "each", // "each" = 1人ずつ / "same" = 全員おなじ（あとで画面から変えられる）
      unique: true, // 1人ずつのとき、同じチームでかぶらない（キャラはたいてい true）
      max: 1, // 1回で引ける数の上限（1〜3）
      hint: "1人ずつ使うキャラを決めます。",
      // 候補は束（ロール・種類など）に分ける。束は「全部外す」の単位にもなる
      groups: [
        { id: "tank", label: "タンク", items: ["キャラA", "キャラB"] },
        { id: "dps", label: "アタッカー", items: ["キャラC", "キャラD", "キャラE"] },
        // はじめは外しておきたいものは { t: "名前", off: true }
        { id: "support", label: "サポート", items: ["キャラF", { t: "キャラG", off: true }] },
      ],
      // ロール構成（なくてもよい）。slots の束から順に1人ずつ。足りない人は自由
      comps: [
        { label: "おまかせ", slots: [] },
        { label: "ロール固定（1-2-2）", slots: ["tank", "dps", "dps", "support", "support"] },
        { label: "全員アタッカー", all: "dps" },
      ],
    },
    {
      id: "rule",
      label: "縛りルール",
      icon: "⛓",
      unit: "こ",
      on: true,
      deal: "same",
      max: 3,
      levels: true, // むずかしさ（lv）で絞れるようにする。true のときは全部に lv がいる
      groups: [
        {
          id: "move",
          label: "動き",
          items: [
            // lv: 1 ゆるめ / 2 ふつう / 3 鬼
            // tag が同じものは同時に出ない（「しゃがみだけ」と「ジャンプだけ」など）
            { t: "しゃがみ移動だけ", lv: 3, tag: "walk" },
            { t: "ジャンプ禁止", lv: 1 },
          ],
        },
      ],
    },
  ],

  // ── 王道縛り（ボタン1つで引くおすすめ） ──
  // t: 題名 / d: 説明 / lv: むずかしさ（必須）/ tag: 同時に出さない仲間
  // {x}: pick の中から1つ / {chara} など: sections の候補から1つ（このときは name も書く）
  // each: "chara" → そのカードが出たら、1人ずつ chara も引いて下の一覧に出す
  // team: true → 全員でやる前提の縛り（「1人ずつちがう縛り」のときは出ない）
  classics: [
    {
      id: "basic",
      label: "定番",
      items: [
        { t: "ジャンプ禁止", d: "ジャンプは一切しない", lv: 1 },
        { id: "chara-roulette", name: "キャラルーレット", t: "全員{chara}", d: "全員 {chara} を使う", lv: 2, tag: "chara", team: true },
        { id: "chara-each", name: "おまかせキャラ", t: "おまかせキャラ", d: "使うキャラはルーレットで決定（下の一覧）", lv: 1, tag: "chara", each: "chara" },
        { id: "same-role", name: "全員同じロール", t: "全員{x}", d: "全員このロールから選ぶ", lv: 2, tag: "chara", team: true, pick: ["タンク", "アタッカー", "サポート"] },
      ],
    },
  ],

  // ── このゲームだけの罰ゲーム（なくてもよい。js/common.js の共通のものに足される） ──
  // conditions は「だれがやるか」。結果では「負けたチームで、〜」「負けたら、〜」が頭に付く（負けた側がやる）
  conditions: [{ t: "一番スコアが低い人" }],
  // lv: 1 ゆるめ・2 ふつう・3 きつめ。ゲームの外でやるもの（筋トレ・おごるなど）には real: true（「リアル系は出さない」で外れる）
  penalties: [{ t: "次の試合はみんなが選んだキャラを使う", lv: 2 }],
};
