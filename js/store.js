// 縛りガチャ：この端末の中だけに保存する（サーバーには送らない）
const NS = "shibari-gacha:v1:";

export function load(key, fallback) {
  try {
    const s = localStorage.getItem(NS + key);
    return s == null ? fallback : JSON.parse(s);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value));
  } catch {
    /* 容量いっぱい・プライベートモードなど。保存できなくても遊べる */
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(NS + key);
  } catch {
    /* なにもしない */
  }
}
