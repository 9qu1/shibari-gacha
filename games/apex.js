// 縛りガチャ：Apex Legends のデータ（2026-12-02 ユーザー「APEXの縛りガチャもつくって！」）
//
// シーズン31「サイファー」（2026-11-04〜）時点。名前は EA の日本語公式（ea.com/ja のキャラクター・マップのページ、help.ea.com/ja の武器・ランクのガイド、
// 日本語のパッチノート）で 2026-12-02 に確かめた。レジェンド28人（アサルト5・スカーミッシャー7・リコン6・コントローラー4・サポート6）。
//   クラスは公式のキャラクターページの分け方（2025-07 にレヴナントはアサルト・アッシュはスカーミッシャーへ。help.ea.com のガイドは古いまま）。
// 武器29種。ケアパッケージにしか入らないもの（クレーバー・30-30リピーター）は、はじめは外してある（off）。
// ランクは「ダイアモンド」表記（公式）・各段 IV→I・マスターとApexプレデターは1つ。
// ★シーズン32（2027年はじめ）で、ランクの作り直し（ルーキー→アイアン・エメラルドとグランドマスターを新設）とクラスの見直し・新レジェンドが予告されている。
//   出たら ranks・LEGEND_GROUPS を直す（README の「まだやっていないこと」）。
// 1チーム3人（トリオ）。カスタムマッチで友だちだけのチームを3つまで（registry の teamSize 3・maxPlayers 9・maxTeams 3）。
// レジェンドの名前・武器の名前は日本語版の書き方。公式の絵・アイコンは使わない（README の「絵」）。
// tag は「同時に出ない印」。項目をまたいでも効く（「ジャンプ禁止」×「ジャンプ中しか撃てない」・「声禁止」×「ピン禁止」など）。
// 新しいレジェンドや武器が出たら items に足すだけでよい（画面とテストは自動でついてくる）。形の説明は games/_template.js。

// ランク（低い順）。各段は IV → I の順に上がる
const TIERS = ["ルーキー", "ブロンズ", "シルバー", "ゴールド", "プラチナ", "ダイアモンド"];
const RANKS = [...TIERS.flatMap(t => ["IV", "III", "II", "I"].map(n => `${t} ${n}`)), "マスター", "Apexプレデター"];

// レジェンド（クラスごと）。comps の slots・all はこの id を使う
const LEGEND_GROUPS = [
  { id: "assault", label: "アサルト", items: ["バンガロール", "ヒューズ", "マッドマギー", "バリスティック", "レヴナント"] },
  { id: "skirmisher", label: "スカーミッシャー", items: ["レイス", "パスファインダー", "オクタン", "ホライゾン", "アッシュ", "オルター", "アクセル"] },
  { id: "recon", label: "リコン", items: ["ブラッドハウンド", "クリプト", "ヴァルキリー", "シア", "ヴァンテージ", "スパロー"] },
  { id: "controller", label: "コントローラー", items: ["コースティック", "ワットソン", "ランパート", "カタリスト"] },
  { id: "support", label: "サポート", items: ["ジブラルタル", "ライフライン", "ミラージュ", "ローバ", "ニューキャッスル", "コンジット"] },
];

// 武器（種類ごと）。ケアパッケージにしか入らないものは off（はじめは外す・自分で入れられる）
const WEAPON_GROUPS = [
  { id: "ar", label: "アサルトライフル", items: ["ハボックライフル", "VK-47フラットライン", "ヘムロックバーストAR", "R-301カービン", "ネメシスバーストAR"] },
  { id: "smg", label: "SMG", items: ["オルタネーターSMG", "プラウラーバーストPDW", "R-99 SMG", "ボルトSMG", "C.A.R. SMG"] },
  { id: "lmg", label: "LMG", items: ["ディヴォーションLMG", "L-スターEMG", "M600スピットファイア", "ランページLMG"] },
  { id: "marksman", label: "マークスマン", items: ["G7スカウト", "トリプルテイク", "ボセックコンパウンドボウ", { t: "30-30リピーター", off: true }] },
  { id: "sniper", label: "スナイパー", items: ["チャージライフル", "ロングボウDMR", "センチネル", { t: "クレーバー.50スナイパー", off: true }] },
  { id: "shotgun", label: "ショットガン", items: ["EVA-8オート", "マスティフ", "モザンビークショットガン", "ピースキーパー"] },
  { id: "pistol", label: "ピストル", items: ["RE-45オート", "P2020", "ウィングマン"] },
];
const WEAPON_CLASSES = WEAPON_GROUPS.map(g => g.label);

// バトルロイヤルのマップ（公式の日本語名）
const MAPS = ["キングスキャニオン", "ワールズエッジ", "オリンパス", "ストームポイント", "ブロークンムーン", "E地区"];

export default {
  id: "apex",

  // ランクの表（低い順）
  ranks: RANKS,
  rankTier: 4, // ハンデを効かせるランクの差（1つの色ぶん）

  // ── カスタム縛りで引く項目 ─────────────────────────────
  sections: [
    {
      id: "legend",
      label: "レジェンド",
      icon: "🦸",
      unit: "人",
      on: true,
      deal: "each", // 1人ずつ
      unique: true, // 同じチームでかぶらない（ゲームでも同じレジェンドは選べない）
      max: 1,
      hint: "1人ずつ使うレジェンドを決めます。持っていない（解放していない）レジェンドが出たら ↻ で引き直してね。",
      groups: LEGEND_GROUPS,
      // ロール構成（1人ずつ引くときだけ使う）。slots の順に割り当て、足りない人は自由
      comps: [
        { label: "おまかせ", slots: [] },
        { label: "アサルト・サポート・リコン", slots: ["assault", "support", "recon"] },
        { label: "全員アサルト", all: "assault" },
        { label: "全員スカーミッシャー", all: "skirmisher" },
        { label: "全員リコン", all: "recon" },
        { label: "全員サポート", all: "support" },
        { label: "全員コントローラー", all: "controller" },
      ],
    },
    {
      id: "weapon",
      label: "武器",
      icon: "🔫",
      unit: "種",
      on: true,
      deal: "each",
      unique: false,
      max: 2,
      hint: "引いた武器だけ使えます（2つ引くと、その2つを持つ）。見つかるまではほかの武器で戦ってOK。",
      groups: WEAPON_GROUPS,
    },
    {
      id: "skill",
      label: "アビリティ禁止",
      icon: "🚫",
      unit: "つ",
      on: false,
      deal: "each",
      unique: false,
      max: 2,
      hint: "引いたものは使えません（キーは PC のはじめの設定）。パッシブは使ってOK。",
      groups: [{ id: "slot", label: "アビリティ", items: ["戦術アビリティ（Q）", "アルティメット（Z）"] }],
    },
    {
      id: "rule",
      label: "縛りルール",
      icon: "⛓",
      unit: "こ",
      on: true,
      deal: "same", // 全員おなじ
      unique: false,
      max: 3,
      levels: true, // むずかしさで絞れる
      hint: "撃ち方・動き・降下・物資・回復・声など、細かいルールを引きます。",
      groups: [
        {
          id: "aim",
          label: "撃ち方",
          items: [
            { t: "しゃがみ撃ちだけ", lv: 1, tag: "posture" },
            { t: "ジャンプ中しか撃てない", lv: 3, tag: ["posture", "jump"] },
            { t: "腰撃ちだけ（覗くの禁止）", lv: 2, tag: "ads" },
            { t: "リロードは弾が空になってから", lv: 1 },
            { t: "ダウンした敵へのとどめはパンチで", lv: 1, tag: "finish" },
          ],
        },
        {
          id: "move",
          label: "動き",
          items: [
            { t: "ジャンプ禁止", lv: 2, tag: "jump" },
            { t: "スライディング禁止", lv: 2, tag: "slide" },
            { t: "ジップライン禁止", lv: 1, tag: "zip" },
            { t: "壁のぼり禁止", lv: 2 },
            { t: "後ろに下がるの禁止", lv: 2 },
          ],
        },
        {
          id: "drop",
          label: "降下",
          items: [
            { t: "降りる場所はジャンプマスターに全部まかせる（自分で離れない）", lv: 1 },
            { t: "いちばん人が多そうなところに降りる", lv: 2, tag: "drop" },
            { t: "マップの端っこに降りる", lv: 1, tag: "drop" },
          ],
        },
        {
          id: "loot",
          label: "物資・装備",
          items: [
            { t: "アーマーは白（Lv1）まで", lv: 2, tag: "armor" },
            { t: "アーマーを着ない", lv: 3, tag: "armor" },
            { t: "ヘルメット禁止", lv: 1 },
            { t: "スコープ禁止（アイアンサイトだけ）", lv: 2, tag: "scope" },
            { t: "アタッチメント禁止", lv: 3, tag: ["scope", "attach"] },
            { t: "最初に拾った武器から変えない", lv: 2, tag: "weapon-keep" },
            { t: "デスボックスの物資は取らない", lv: 1, tag: "box" },
            { t: "レプリケーター（クラフト）禁止", lv: 1 },
            { t: "補給物資（ケアパッケージ）を開けない", lv: 1 },
          ],
        },
        {
          id: "heal",
          label: "回復",
          items: [
            { t: "シールドの回復禁止（セル・バッテリーは使わない）", lv: 3, tag: "heal" },
            { t: "体力の回復禁止（注射器・医療キットは使わない）", lv: 2, tag: "heal" },
            { t: "フェニックスキット禁止", lv: 1 },
            { t: "撃ち合いのあいだは回復禁止（終わってから）", lv: 2 },
          ],
        },
        {
          id: "skill",
          label: "アビリティ",
          items: [
            { t: "アルティメット禁止", lv: 2, tag: "skill" },
            { t: "戦術アビリティ禁止", lv: 2, tag: "skill" },
            { t: "アビリティ全部禁止（パッシブだけ）", lv: 3, tag: "skill" },
            { t: "アルティメットは1試合1回まで", lv: 1, tag: "skill" },
            { t: "アビリティを使うときは名前を叫ぶ", lv: 1, tag: ["skill", "talk"] },
          ],
        },
        {
          id: "voice",
          label: "声・連携",
          items: [
            { t: "報告は擬音だけ", lv: 1, tag: "voice" },
            { t: "ピン禁止（声だけで伝える）", lv: 2, tag: "ping" },
            { t: "声禁止（ピンだけで伝える）", lv: 2, tag: ["voice", "talk", "ping"] },
            { t: "VC は敬語だけ", lv: 1, tag: "voice" },
            { t: "敵を見つけたら全力で叫ぶ", lv: 1, tag: "talk" },
            { t: "やられるたびに味方を1人ほめる", lv: 1 },
          ],
        },
        {
          id: "setting",
          label: "操作・設定",
          items: [
            { t: "マウス感度MAX（設定でいちばん高く）", lv: 3, tag: "sens" },
            { t: "マウス感度を最低にする", lv: 3, tag: "sens" },
            { t: "片手プレイ（右手だけ）", lv: 3, tag: "hand" },
            { t: "片手プレイ（左手だけ）", lv: 3, tag: "hand" },
            { t: "利き手と逆でマウスを持つ", lv: 3, tag: "hand" },
            { t: "視野角（FOV）をいちばんせまくする", lv: 2 },
            { t: "ヘッドホンは片耳だけ", lv: 1 },
          ],
        },
        {
          id: "fun",
          label: "ネタ",
          items: [
            { t: "倒したら決めゼリフを言う", lv: 1, tag: "talk" },
            { t: "実況しながら戦う", lv: 2, tag: "talk" },
            { t: "ダウンしたら遺言を言う", lv: 1, tag: "talk" },
            { t: "降下中はずっと歌う", lv: 1, tag: "talk" },
          ],
        },
      ],
    },
    {
      id: "map",
      label: "マップ",
      icon: "🗺",
      unit: "面",
      on: false,
      deal: "same",
      unique: false,
      max: 1,
      hint: "カスタムマッチでマップを決めるときに。",
      groups: [{ id: "br", label: "バトルロイヤル", items: MAPS }],
    },
  ],

  // ── 王道縛り（ボタン1つで引くおすすめ） ─────────────────
  // {x} は pick の中から1つ、{weapon} は武器の候補から1つ入る。each: "legend" は「1人ずつレジェンドも引く」
  // team: true は「全員でやる前提」（1人ずつちがう縛りのときは出ない）
  classics: [
    {
      id: "weapon",
      label: "武器",
      items: [
        { id: "weapon-each", name: "1人ずつ武器おまかせ", t: "武器おまかせ", d: "1人ずつルーレットで決まった武器だけで戦う（下の一覧・見つかるまではほかの武器もOK）", lv: 2, tag: "weapon", each: "weapon" },
        { id: "weapon-roulette", name: "武器ルーレット", t: "{weapon}縛り", d: "使える武器はルーレットで決まった {weapon} だけ（見つかるまではほかの武器もOK）", lv: 2, tag: "weapon" },
        { id: "same-class", name: "全員同じ種類", t: "{x}縛り", d: "使える武器はこの種類だけ", lv: 2, tag: "weapon", pick: WEAPON_CLASSES },
        { t: "ショットガン2本", d: "武器はショットガンを2本持つ", lv: 2, tag: "weapon" },
        { t: "スナイパー2本", d: "武器はスナイパーライフルを2本持つ", lv: 3, tag: "weapon" },
        { t: "最初の武器縛り", d: "最初に拾った武器から変えない", lv: 2, tag: ["weapon", "weapon-keep"] },
        { t: "アイアンサイト縛り", d: "スコープを付けない（アイアンサイトだけ）", lv: 2, tag: "scope" },
        { t: "アタッチメント禁止", d: "武器にはなにも付けない", lv: 3, tag: ["scope", "attach"] },
      ],
    },
    {
      id: "loot",
      label: "装備・回復",
      items: [
        { t: "白アーマー縛り", d: "アーマーは白（Lv1）まで", lv: 2, tag: "armor" },
        { t: "アーマーなし", d: "アーマーを着ない。体力だけで戦う", lv: 3, tag: "armor" },
        { t: "体力の回復禁止", d: "注射器・医療キットは使わない（シールドの回復はOK）", lv: 2, tag: "heal" },
        { t: "デスボックス禁止", d: "倒した敵の箱から物資を取らない", lv: 1, tag: "box" },
      ],
    },
    {
      id: "move",
      label: "降下・動き",
      items: [
        { t: "激戦区に降りる", d: "いちばん人が多そうなところに降りる", lv: 2, tag: "drop", team: true },
        { t: "端っこ降り", d: "マップの端っこに降りる", lv: 1, tag: "drop", team: true },
        { t: "ジップライン禁止", d: "ジップラインに乗らない", lv: 1, tag: "zip" },
        { t: "スライディング禁止", d: "スライディングしない", lv: 2, tag: "slide" },
        { t: "しゃがみ撃ち縛り", d: "撃つときは必ずしゃがむ", lv: 1, tag: "posture" },
        { t: "ジャンプ撃ち縛り", d: "撃っていいのはジャンプ中だけ", lv: 3, tag: ["posture", "jump"] },
      ],
    },
    {
      id: "skill",
      label: "アビリティ",
      items: [
        { t: "アビリティ禁止", d: "戦術もアルティメットも使わない（パッシブだけ）", lv: 3, tag: "skill" },
        { t: "ウルト禁止", d: "アルティメットはたまっても使わない", lv: 1, tag: "skill" },
        { t: "戦術禁止", d: "戦術アビリティ（Q）は使わない", lv: 2, tag: "skill" },
        { t: "アビリティ名を叫ぶ", d: "アビリティを使うときは名前を大声で", lv: 1, tag: ["skill", "talk"] },
      ],
    },
    {
      id: "legend",
      label: "レジェンド",
      items: [
        { id: "legend-each", name: "おまかせレジェンド", t: "おまかせレジェンド", d: "使うレジェンドはルーレットで決定（下の一覧）", lv: 1, tag: "legend", each: "legend" },
        { id: "same-role", name: "全員同じクラス", t: "全員{x}", d: "全員このクラスのレジェンドから選ぶ", lv: 2, tag: "legend", team: true, pick: ["アサルト", "スカーミッシャー", "リコン", "サポート", "コントローラー"] },
        { t: "苦手レジェンド", d: "いちばん使ったことがないレジェンドを使う", lv: 2, tag: "legend" },
        { t: "メイン封印", d: "いつも使うレジェンド以外を使う", lv: 1, tag: "legend" },
      ],
    },
    {
      id: "talk",
      label: "声・ネタ",
      items: [
        { t: "報告は擬音だけ", d: "「バーン」「ドドド」など擬音でしか報告しない", lv: 1, tag: "voice" },
        { t: "ピン禁止", d: "ピンは使わない。全部声で伝える", lv: 2, tag: "ping" },
        { t: "死ぬまで無言", d: "生きているあいだは VC で話さない（ピンはOK）", lv: 2, tag: ["voice", "talk"] },
        { t: "敬語縛り", d: "VC では敬語で話す", lv: 1, tag: "voice" },
      ],
    },
    {
      id: "control",
      label: "操作・設定",
      items: [
        { t: "感度MAX縛り", d: "マウス感度をゲームの設定でいちばん高くする。少しさわるだけで画面がぐるぐる回る", lv: 3, tag: "sens" },
        { t: "感度最低縛り", d: "マウス感度をいちばん低くする。振り向くだけでマウスパッドが足りない", lv: 3, tag: "sens" },
        { id: "one-hand", name: "片手縛り", t: "片手縛り（{x}だけ）", d: "もう片方の手は使用禁止（ひざの上）。{x}だけでキーボードもマウスも操作する", lv: 3, tag: "hand", pick: ["右手", "左手"] },
        { t: "逆手マウス", d: "利き手と逆の手でマウスを持つ", lv: 3, tag: "hand" },
        { t: "せまい視野", d: "視野角（FOV）をいちばんせまくする", lv: 2 },
        { t: "片耳だけ", d: "ヘッドホンは片耳だけで聞く", lv: 1 },
      ],
    },
  ],

  // ── このゲームだけの「だれがやるか」と罰ゲーム（共通のもの js/common.js に足される。だれがやるかは負けた側から） ──
  conditions: [
    { t: "与えたダメージが一番少ない人" },
    { t: "蘇生された回数が一番多い人" },
  ],
  penalties: [
    { t: "次の試合はジャンプマスターをやる（降りる場所を決める）", lv: 1, one: true },
    { t: "次の試合はみんなが選んだレジェンドを使う", lv: 2, multi: true },
    { t: "次の試合は降りる場所をみんなが決める", lv: 2, multi: true },
    { t: "次の試合はアーマーを着ない", lv: 3, tag: "armor" },
    { t: "次の試合はP2020とモザンビークだけで戦う", lv: 3, tag: "weapon" },
  ],
};
