// ============================================================
// オンライン対戦(合言葉ルーム) — 第1段: ターン制しりとり・能力なし
// Game.js からは import しない(循環参照回避)。必要な部品は ui prop で受け取る。
// ============================================================
import React, { useState, useEffect, useRef } from "react";
import { View, Text, TouchableOpacity, ScrollView, SafeAreaView, TextInput } from "react-native";
import { initializeApp, getApps } from "firebase/app";
import { getDatabase, ref, set, get, onValue, runTransaction, query, orderByChild, endAt, limitToFirst } from "firebase/database";
import { SND } from "./sounds";

const firebaseConfig = {}; // 公開版では接続しません

let _db = null;
function DB() {
  throw new Error("公開版ではネット対戦を無効化しています");
  if (_db) return _db;
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  _db = getDatabase(app);
  onValue(ref(_db, ".info/serverTimeOffset"), (s) => { svOffset = s.val() || 0; });
  return _db;
}

// ---- 固定ルール(設定を持たない = 組み合わせバグを作らない) ----
const PROTOCOL = 1;
const WIN = 50;
const OUTS = 3;
const TSEC = 30;

let svOffset = 0;
const snow = () => Date.now() + svOffset;

export const MY_UID = "u" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
let MY_NAME = "";
const BLOCKED = new Map(); // id -> 表示名
let AGREED = false;

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const genCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const PCOLORS = ["#E8B84B", "#6FB1FC", "#7ED491", "#E8735C", "#C79BF0", "#F0A3C8"];

// ---- 能力(オフライン版と同一) ----
export const ABILITIES = {
  shift:    { name: "段シフト",   desc: "自分の頭文字を同じ行の上下に変える" },
  gyogae:   { name: "行がえ",     desc: "相手に渡す文字を隣の行にずらす" },
  keisho:   { name: "継承",       desc: "「ん」で終わる語が出せる。相手は同じ文字から。1回", once: true },
  fourlock: { name: "四文字縛り", desc: "次の人の言葉を4文字以上に" },
  taillock: { name: "語尾指定",   desc: "次の人の語尾を指定。1回", once: true },
  crush:    { name: "時間圧縮",   desc: "次の人の持ち時間を10秒に" },
  relay:    { name: "リレー",     desc: "自分の頭文字をそのまま相手に渡す" },
  hint:     { name: "チラ見",     desc: "候補を3つこっそり見る(自分だけ)" },
};
const ABILITY_COST = 4;
const COST_MAX = 8;
const CRUSH_SEC = 10;
// 五十音表: 行 = 列インデックス, 段 = 行インデックス
const GOJUON = [
  ["あ","か","さ","た","な","は","ま","や","ら","わ"],
  ["い","き","し","ち","に","ひ","み","",  "り",""  ],
  ["う","く","す","つ","ぬ","ふ","む","ゆ","る",""  ],
  ["え","け","せ","て","ね","へ","め","",  "れ",""  ],
  ["お","こ","そ","と","の","ほ","も","よ","ろ",""  ],
];
const findPos = (ch) => {
  for (let r = 0; r < GOJUON.length; r++) for (let c = 0; c < GOJUON[r].length; c++) if (GOJUON[r][c] === ch) return [r, c];
  return null;
};
const sameGyoChars = (ch) => { const p = findPos(ch); if (!p) return []; return GOJUON.map((row) => row[p[1]]).filter((x) => x && x !== ch); };
const nextGyoChar = (ch, dir) => {
  const p = findPos(ch); if (!p) return null;
  for (let k = 1; k <= 9; k++) {
    const c = (p[1] + dir * k + 10) % 10;
    const v = GOJUON[p[0]][c];
    if (v) return v;
  }
  return null;
};
// 手番順で「次の人」
const nextIdOf = (r) => {
  const rot = rotP(r);
  if (rot.length < 2) return null;
  return rot[((r.turnIdx || 0) + 1) % rot.length].id;
};
const armedOn = (r, id) => ((r && r.armed && r.armed[id]) || {});
const turnSecOf = (r, id) => (armedOn(r, id).crush ? CRUSH_SEC : TSEC);

let SAFE_STARTS = ["あ"];
let TAILS = [];
let CAT_NAMES = [];
const pickCats = () => [...CAT_NAMES].sort(() => Math.random() - 0.5).slice(0, 10);

// ---- 文字札(オンライン) ----
const MFD_CARDS = [{"ch": "ん", "n": 9, "p": 2}, {"ch": "う", "n": 9, "p": 2}, {"ch": "し", "n": 8, "p": 2}, {"ch": "い", "n": 8, "p": 2}, {"ch": "く", "n": 5, "p": 2}, {"ch": "か", "n": 5, "p": 2}, {"ch": "よ", "n": 5, "p": 2}, {"ch": "つ", "n": 4, "p": 2}, {"ch": "き", "n": 4, "p": 3}, {"ch": "と", "n": 4, "p": 3}, {"ch": "り", "n": 3, "p": 3}, {"ch": "こ", "n": 3, "p": 3}, {"ch": "た", "n": 3, "p": 3}, {"ch": "ゆ", "n": 3, "p": 3}, {"ch": "ー", "n": 3, "p": 3}, {"ch": "ふ", "n": 3, "p": 3}, {"ch": "は", "n": 3, "p": 3}, {"ch": "ち", "n": 2, "p": 3}, {"ch": "せ", "n": 2, "p": 4}, {"ch": "さ", "n": 2, "p": 4}, {"ch": "す", "n": 2, "p": 4}, {"ch": "け", "n": 2, "p": 4}, {"ch": "て", "n": 2, "p": 4}, {"ch": "や", "n": 2, "p": 4}, {"ch": "ひ", "n": 2, "p": 4}, {"ch": "ほ", "n": 2, "p": 4}, {"ch": "あ", "n": 2, "p": 4}, {"ch": "ら", "n": 2, "p": 4}, {"ch": "お", "n": 2, "p": 6}, {"ch": "み", "n": 2, "p": 6}, {"ch": "ま", "n": 2, "p": 6}, {"ch": "え", "n": 2, "p": 6}, {"ch": "そ", "n": 2, "p": 6}, {"ch": "る", "n": 2, "p": 6}, {"ch": "な", "n": 2, "p": 6}, {"ch": "ろ", "n": 2, "p": 6}, {"ch": "に", "n": 2, "p": 6}, {"ch": "れ", "n": 2, "p": 6}, {"ch": "も", "n": 2, "p": 8}, {"ch": "め", "n": 2, "p": 8}, {"ch": "へ", "n": 2, "p": 8}, {"ch": "わ", "n": 2, "p": 8}, {"ch": "む", "n": 2, "p": 8}, {"ch": "の", "n": 2, "p": 8}, {"ch": "ね", "n": 2, "p": 8}];
const MFD_ROUNDS = [3, 4, 5, 6, 7];
const MSEION = {};
let mfdSeq = 0;
function buildMfdDeck() {
  const d = [];
  for (const c of MFD_CARDS) for (let i = 0; i < Math.max(2, c.n); i++) d.push({ id: ++mfdSeq, ch: c.ch, p: c.p });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

// ---- カルタ(オンライン) ----
const K_MIN = 3;            // 最低文字数
const K_HAND = 5;           // 初期手札
const K_SEC = 20;           // 持ち時間
const A_DAN = ["あ","か","さ","た","な","は","ま","や","ら","わ","が","ざ","だ","ば","ぱ"];
const K_SPECIALS = [{ type: "len5", w: 4 }, { type: "len6", w: 3 }, { type: "dan", w: 4 }];
const drawKCard = (specialsOn = true) => {
  const sw = specialsOn ? K_SPECIALS.reduce((a, s) => a + s.w, 0) : 0;
  const pool = TAILS.length ? TAILS : ["う"];
  let r = Math.random() * (sw + pool.length * 2.2);
  if (specialsOn) { for (const s of K_SPECIALS) { if (r < s.w) return { type: s.type }; r -= s.w; } }
  return { type: "letter", ch: pool[Math.floor(Math.random() * pool.length)] };
};
const cardLabel = (c) => (c.type === "letter" ? c.ch : c.type === "dan" ? "ア段" : c.type === "len5" ? "5" : "6");
const cardDesc = (c) =>
  c.type === "letter" ? "「" + c.ch + "」で終わる言葉" :
  c.type === "dan" ? "あ段で終わる言葉" :
  c.type === "len5" ? "ちょうど5文字" : "ちょうど6文字";
const checkKCard = (card, w, isLast, tail) => {
  if (w.length < K_MIN) return K_MIN + "文字以上で!";
  if (isLast && w.length < K_MIN + 1) return "最後の1枚は" + (K_MIN + 1) + "文字以上!";
  if (tail === "ん") return "「ん」で終わる言葉は出せない";
  if (card.type === "letter" && tail !== card.ch) return "この札は「" + card.ch + "」で終わる言葉";
  if (card.type === "dan" && !A_DAN.includes(tail)) return "あ段で終わる言葉!";
  if (card.type === "len5" && w.length !== 5) return "ちょうど5文字で!";
  if (card.type === "len6" && w.length !== 6) return "ちょうど6文字で!";
  return null;
};

// Firebaseは空の {} や [] を保存しないので、読み込み時に既定値を補う
function normalizeRoom(v) {
  if (!v) return v;
  const r = { ...v };
  r.players = r.players || [];
  r.used = r.used || [];
  r.log = r.log || [];
  r.catNames = r.catNames || [];
  for (const k of ["scores", "outs", "alive", "lastWords", "costs", "armed", "onceUsed", "loadouts", "keisho", "pend", "hands", "mHands", "mLaid"]) r[k] = r[k] || {};
  r.mDeck = r.mDeck || []; r.mDisc = r.mDisc || [];
  r.cfg = r.cfg || { abilities: 0, category: false, tailquiz: false, kHand: 5, kSpecials: true };
  return r;
}

// ---- 部屋データ上の純関数(ブラウザ版と同一の意味論) ----
const activeP = (r) => (r.players || []).filter((p) => !p.left);
const rotP = (r) => activeP(r).filter((p) => (r.alive || {})[p.id]);
const rotOf = (r) => (r.game === "shiri" ? rotP(r) : activeP(r));
const curP = (r) => { const rot = rotOf(r); return rot.length ? rot[(r.turnIdx || 0) % rot.length] : null; };
const pname = (r, id) => (((r && r.players) || []).find((p) => p.id === id) || {}).name || "?";
const pcolor = (r, id) => PCOLORS[Math.max(0, (r.players || []).findIndex((p) => p.id === id)) % PCOLORS.length];
const addLog = (r, who, text, kind) => { r.log = [{ who, text, kind }, ...(r.log || [])].slice(0, 24); };
const rollField = () => SAFE_STARTS[Math.floor(Math.random() * SAFE_STARTS.length)];

function shiriMiss(r, pid, label, shownWord) {
  const rotBefore = activeP(r).filter((p) => (r.alive || {})[p.id]);
  const mi = Math.max(0, rotBefore.findIndex((p) => p.id === pid));
  r.outs[pid] = (r.outs[pid] || 0) - 1;
  if (shownWord) r.lastWords[pid] = shownWord;
  addLog(r, pid, pname(r, pid) + ": " + label + " — アウト!(残" + Math.max(0, r.outs[pid]) + ")", "miss");
  if (r.outs[pid] <= 0) { r.alive[pid] = false; addLog(r, "sys", pname(r, pid) + " 脱落!", "sys"); }
  r.field = rollField();
  if (r.armed) r.armed[pid] = {};
  const rotAfter = activeP(r).filter((p) => (r.alive || {})[p.id]);
  if (rotAfter.length <= 1) { r.status = "over"; r.winner = rotAfter[0] ? rotAfter[0].id : null; return; }
  const nextId = rotBefore[(mi + 1) % rotBefore.length].id;
  const ni = rotAfter.findIndex((p) => p.id === nextId);
  r.turnIdx = ni >= 0 ? ni : 0;
  r.turnStart = snow();
}

function shiriCheckScoreWin(r) {
  const rot = rotP(r);
  if (!rot.length || (r.turnIdx || 0) % rot.length !== 0) return; // 全員が同数の手番を終えた瞬間だけ判定(最終反撃権)
  if (!rot.some((p) => (r.scores[p.id] || 0) >= r.win)) return;
  const sorted = [...rot].sort((a, b) => (r.scores[b.id] || 0) - (r.scores[a.id] || 0));
  const top = r.scores[sorted[0].id] || 0;
  const second = sorted[1] ? (r.scores[sorted[1].id] || 0) : -1;
  if (top === second) { addLog(r, "sys", "同点! サドンデス続行", "sys"); return; }
  r.status = "over"; r.winner = sorted[0].id;
}

// 文字札: ラウンド精算 → 次ラウンド or 終局
function settleMfdRound(r, ps) {
  const laid = r.mLaid || {};
  let bestLen = 0;
  for (const p of ps) {
    const ws = (laid[p.id] && laid[p.id].words) || [];
    for (const w of ws) bestLen = Math.max(bestLen, w.word.length);
  }
  const winners = bestLen >= 2 ? ps.filter((p) => ((laid[p.id] && laid[p.id].words) || []).some((w) => w.word.length === bestLen)) : [];
  const solo = winners.length === 1 ? winners[0].id : null;
  for (const p of ps) {
    const L = laid[p.id] || { words: [], leftover: [] };
    const gain = (L.words || []).reduce((a, w) => a + (w.pts || 0), 0);
    const loss = (L.leftover || []).reduce((a, c) => a + (c.p || 0), 0);
    let s = Math.max(0, gain - loss);
    if (solo === p.id) s += 10;
    r.mTotals[p.id] = (r.mTotals[p.id] || 0) + s;
    const detail = "言葉+" + gain + (loss ? " / 余り-" + loss : "") + (solo === p.id ? " / 最長+10" : "");
    addLog(r, p.id, pname(r, p.id) + ": +" + s + "点(" + detail + ")", "word");
  }
  r.mRound = (r.mRound || 0) + 1;
  r.mLaid = {}; r.mOutBy = null;
  if (r.mRound >= MFD_ROUNDS.length) {
    r.status = "over";
    const sorted = [...ps].sort((a, b) => (r.mTotals[b.id] || 0) - (r.mTotals[a.id] || 0));
    r.winner = sorted[0] ? sorted[0].id : null;
    addLog(r, "sys", "全" + MFD_ROUNDS.length + "ラウンド終了!", "sys");
    return;
  }
  const deck = buildMfdDeck();
  const n = MFD_ROUNDS[r.mRound];
  r.mHands = {};
  ps.forEach((p) => { r.mHands[p.id] = deck.splice(0, n); });
  r.mDisc = [deck.pop()];
  r.mDeck = deck;
  r.mPhase = "draw";
  r.turnIdx = (r.turnIdx || 0) + 1;
  r.turnStart = snow();
  addLog(r, "sys", "第" + (r.mRound + 1) + "ラウンド開始(手札" + n + "枚)", "sys");
}

async function tx(code, mutate) {
  const res = await runTransaction(ref(DB(), "rooms/" + code), (r) => {
    if (!r) return r;
    r.players = r.players || []; r.used = r.used || []; r.log = r.log || [];
    r.scores = r.scores || {}; r.outs = r.outs || {}; r.alive = r.alive || {}; r.lastWords = r.lastWords || {};
    r.costs = r.costs || {}; r.armed = r.armed || {}; r.onceUsed = r.onceUsed || {}; r.loadouts = r.loadouts || {};
    r.keisho = r.keisho || {}; r.pend = r.pend || {}; r.cfg = r.cfg || { abilities: 0, category: false, tailquiz: false, kHand: 5, kSpecials: true };
    if (mutate(r) === false) return;
    r.seq = (r.seq || 0) + 1; r.updatedAt = snow();
    return r;
  });
  return res.committed;
}

async function gcRooms() {
  try {
    const q = query(ref(DB(), "rooms"), orderByChild("updatedAt"), endAt(snow() - 24 * 3600 * 1000), limitToFirst(12));
    const snap = await get(q);
    const v = snap.val() || {};
    for (const k of Object.keys(v)) await set(ref(DB(), "rooms/" + k), null);
  } catch (e) { /* 掃除は失敗しても支障なし */ }
}

const NG_NAME = ["ちんこ", "まんこ", "せっくす", "しね", "ころす", "うんこちんちん"];
const nameOk = (n) => { const s = (n || "").trim(); return s.length > 0 && s.length <= 8 && !NG_NAME.some((w) => s.includes(w)); };

export default function OnlineGame({ dict, onExit, ui }) {
  const { C, st, FX, KanaBoard, normalize, headChar, tailChar, endsWithN, kbCycle, modTo } = ui;

  const [screen, setScreen] = useState("entry");
  const [name, setName] = useState(MY_NAME);
  const [codeIn, setCodeIn] = useState("");
  const [code, setCode] = useState("");
  const [room, setRoom] = useState(null);
  const [input, setInput] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [praise, setPraise] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [picker, setPicker] = useState(null);
  const [sel, setSel] = useState(null);
  const [mComp, setMComp] = useState([]);
  const [mLocked, setMLocked] = useState([]);
  const [hintWords, setHintWords] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [, force] = useState(0);

  const turnSeenRef = useRef(Date.now());
  const autoFiredRef = useRef(false);
  const turnKeyRef = useRef("");
  const unsubRef = useRef(null);

  useEffect(() => {
    if (!dict) return;
    if (dict.safeStarts && dict.safeStarts.length) SAFE_STARTS = dict.safeStarts;
    if (dict.viableTails && dict.viableTails.length) TAILS = dict.viableTails;
    if (dict.cats) CAT_NAMES = [...dict.cats.keys()];
  }, [dict]);

  // カテゴリ縛りの許可語セット(部屋のカテゴリ名から自分の辞書で組む)
  const catSet = React.useMemo(() => {
    if (!room || !room.catNames || !room.catNames.length || !dict || !dict.cats) return null;
    const s = new Set();
    for (const n of room.catNames) for (const w of (dict.cats.get(n) || [])) s.add(w);
    return s;
  }, [room && room.catNames && room.catNames.join(","), dict]);

  // 画面更新用の時計(タイマー表示と代理執行の判定に使う)
  useEffect(() => {
    const t = setInterval(() => force((v) => v + 1), 250);
    return () => clearInterval(t);
  }, []);

  // 手番が変わった瞬間をローカルで観測して計時開始(端末間の時計ズレを避ける)
  // ※ 描画は useEffect より先に走るため、ここでは同期的に判定する
  //    (これを怠ると「開始直後にいきなり時間切れ」「相手のミス直後に自分もミス」が起きる)
  const turnKey = room ? String(room.status) + "|" + String(room.turnIdx) + "|" + String(room.turnStart) : "";
  if (turnKeyRef.current !== turnKey) {
    turnKeyRef.current = turnKey;
    turnSeenRef.current = Date.now();
    autoFiredRef.current = false;
  }

  const reject = (m) => { FX.error(); setMsg(m); };

  // 対局中はBGMを鳴らす
  useEffect(() => { SND.bgm(!!(room && room.status === "playing")); }, [room && room.status]);
  useEffect(() => () => SND.bgm(false), []);

  // 相手の手にも音を鳴らす(自分の手は各操作側で鳴らしている)
  const lastLogRef = useRef(null);
  useEffect(() => {
    if (!room || !room.log || !room.log.length) return;
    const top = room.log[0];
    const key = String(room.seq || 0) + "|" + String(top.text || "");
    if (lastLogRef.current === null) { lastLogRef.current = key; return; }
    if (lastLogRef.current === key) return;
    lastLogRef.current = key;
    if (top.who === MY_UID || top.who === "sys") return;
    if (top.kind === "word") SND.play("ok1");
    else if (top.kind === "miss") SND.play("penalty");
    else SND.play("cpu");
  }, [room && room.seq]);

  const watch = (c) => {
    if (unsubRef.current) unsubRef.current();
    unsubRef.current = onValue(ref(DB(), "rooms/" + c), (snap) => {
      const v = snap.val();
      if (!v) { setMsg("部屋が消えました"); setRoom(null); setScreen("entry"); return; }
      setRoom(normalizeRoom(v));
    });
  };

  const stopWatch = () => { if (unsubRef.current) { unsubRef.current(); unsubRef.current = null; } };
  useEffect(() => () => stopWatch(), []);

  const createRoom = async () => {
    if (!nameOk(name)) return reject("名前は1〜8文字で(不適切な語は不可)");
    MY_NAME = name.trim();
    setBusy(true); setMsg("");
    const c = genCode();
    const state = {
      protocol: PROTOCOL, seq: 1, updatedAt: snow(), status: "lobby",
      game: "shiri", mode: "turn", win: WIN, outsSel: OUTS, timerSec: TSEC,
      hands: {}, mDeck: [], mDisc: [], mHands: {}, mLaid: {}, mRound: 0, mTotals: {}, mOutBy: null,
      cfg: { abilities: 3, category: false, tailquiz: false, kHand: 5, kSpecials: true },
      costs: {}, armed: {}, onceUsed: {}, loadouts: {}, keisho: {},
      tailLock: null, wordCount: 0, catNames: [],
      host: MY_UID,
      players: [{ id: MY_UID, name: MY_NAME, left: false }],
      log: [], winner: null, field: "あ", used: [], turnIdx: 0, turnStart: 0,
      scores: {}, outs: {}, alive: {}, lastWords: {},
    };
    try {
      await set(ref(DB(), "rooms/" + c), state);
      gcRooms();
      setCode(c); setScreen("room"); watch(c);
    } catch (e) { setMsg("作成できませんでした: " + (e.message || "通信エラー")); }
    setBusy(false);
  };

  const joinRoom = async () => {
    if (!nameOk(name)) return reject("名前は1〜8文字で(不適切な語は不可)");
    const c = (codeIn || "").trim().toUpperCase();
    if (c.length !== 4) return reject("合言葉は4文字です");
    MY_NAME = name.trim();
    setBusy(true); setMsg("");
    let err = "";
    const ok = await tx(c, (r) => {
      if ((r.protocol || 0) !== PROTOCOL) { err = "相手はバージョンが違います。両方ともアプリを更新してください"; return false; }
      if (r.status === "playing" && !r.players.some((p) => p.id === MY_UID)) { err = "対局中の部屋には入れません"; return false; }
      if (activeP(r).length >= 6) { err = "満室です(6人まで)"; return false; }
      if ([...BLOCKED.keys()].some((b) => r.players.some((p) => p.id === b && !p.left))) { err = "ブロック中の相手がいる部屋には入れません"; return false; }
      const me = r.players.find((p) => p.id === MY_UID);
      if (me) { me.left = false; me.name = MY_NAME; }
      else {
        // 同じ名前で抜けた人がいれば、その席に戻る(アプリを閉じても復帰できる)
        const seat = r.players.find((p) => p.left && p.name === MY_NAME);
        if (seat) {
          const oldId = seat.id;
          seat.id = MY_UID; seat.left = false;
          for (const k of ["scores", "outs", "alive", "lastWords", "costs", "armed", "onceUsed", "loadouts", "keisho", "pend"]) {
            if (r[k] && r[k][oldId] !== undefined) { r[k][MY_UID] = r[k][oldId]; delete r[k][oldId]; }
          }
          if (r.host === oldId) r.host = MY_UID;
          addLog(r, "sys", MY_NAME + " が復帰", "sys");
          return;
        }
        r.players.push({ id: MY_UID, name: MY_NAME, left: false });
      }
      addLog(r, "sys", MY_NAME + " が参加", "sys");
    }).catch(() => false);
    setBusy(false);
    if (!ok) return reject(err || "その合言葉の部屋は見つかりません");
    setCode(c); setScreen("room"); watch(c);
  };

  const startGame = async () => {
    FX.select();
    await tx(code, (r) => {
      if (r.host !== MY_UID || r.status === "playing") return false;
      const ps = activeP(r);
      if (ps.length < 2) return false;
      r.winner = null;
      r.field = rollField(); r.used = []; r.log = [];
      if (r.game === "karuta") {
        r.scores = {}; r.lastWords = {}; r.hands = {};
        // 手番が早いほど手札を多く持つ(先行不利の調整)
        const BONUS = { 2: [1, 0], 3: [1, 0, 0], 4: [1, 1, 0, 0], 5: [2, 1, 1, 0, 0], 6: [2, 2, 1, 1, 0, 0] };
        const bn = BONUS[ps.length] || ps.map(() => 0);
        const kh = (r.cfg && r.cfg.kHand) || K_HAND;
        const ksp = !(r.cfg && r.cfg.kSpecials === false);
        ps.forEach((p, i) => {
          r.scores[p.id] = 0; r.alive[p.id] = true;
          r.hands[p.id] = Array.from({ length: kh + (bn[i] || 0) }, () => drawKCard(ksp));
        });
        r.status = "playing"; r.turnIdx = 0; r.turnStart = snow();
        addLog(r, "sys", "カルタ開始! 先攻は " + ps[0].name, "sys");
        return;
      }
      if (r.game === "mojifuda") {
        r.mRound = 0; r.mTotals = {}; r.mLaid = {}; r.mOutBy = null;
        const deck = buildMfdDeck();
        const n = MFD_ROUNDS[0];
        r.mHands = {};
        ps.forEach((p) => { r.mHands[p.id] = deck.splice(0, n); r.mTotals[p.id] = 0; r.alive[p.id] = true; });
        r.mDisc = [deck.pop()];
        r.mDeck = deck;
        r.mPhase = "draw";
        r.status = "playing"; r.turnIdx = 0; r.turnStart = snow();
        addLog(r, "sys", "文字札 第1ラウンド開始! 先攻は " + ps[0].name, "sys");
        return;
      }
      r.scores = {}; r.outs = {}; r.alive = {}; r.lastWords = {};
      r.costs = {}; r.armed = {}; r.onceUsed = {}; r.loadouts = {}; r.keisho = {};
      r.wordCount = 0;
      r.tailLock = r.cfg.tailquiz && TAILS.length ? TAILS[Math.floor(Math.random() * TAILS.length)] : null;
      r.catNames = r.cfg.category ? pickCats() : [];
      ps.forEach((p) => { r.scores[p.id] = 0; r.outs[p.id] = OUTS; r.alive[p.id] = true; r.costs[p.id] = 0; r.armed[p.id] = {}; r.onceUsed[p.id] = {}; });
      r.turnIdx = 0; r.turnStart = snow();
      if ((r.cfg.abilities || 0) > 0) {
        r.status = "select";
        addLog(r, "sys", "能力を" + r.cfg.abilities + "つ選んでください", "sys");
      } else {
        r.status = "playing";
        addLog(r, "sys", "対局開始! 先攻は " + ps[0].name, "sys");
      }
    });
  };

  const leave = async () => {
    const c = code;
    stopWatch();
    setScreen("entry"); setRoom(null); setCode(""); setInput(""); setMsg("");
    if (!c) return;
    try {
      await tx(c, (r) => {
        const me = r.players.find((p) => p.id === MY_UID);
        if (me) me.left = true;
        r.alive[MY_UID] = false;
        addLog(r, "sys", pname(r, MY_UID) + " が退出", "sys");
        if (r.status === "playing") {
          const rest = activeP(r).filter((p) => r.alive[p.id]);
          if (rest.length <= 1) { r.status = "over"; r.winner = rest[0] ? rest[0].id : null; }
          else { const cp = curP(r); if (!cp) r.turnIdx = 0; r.turnStart = snow(); }
        }
      });
    } catch (e) { /* 退出は失敗しても画面は戻す */ }
  };

  const doPass = async (auto, ts0) => {
    const r0 = room;
    if (!r0) return;
    const ok = await tx(code, (r) => {
      if (r.status !== "playing") return false;
      const cp = curP(r);
      if (!cp || cp.id !== MY_UID) return false;
      if (auto && r.turnStart !== ts0) return false; // 二重執行の防止
      shiriMiss(r, MY_UID, auto ? "時間切れ" : "パス", null);
    });
    if (ok) { auto ? FX.penalty() : FX.pass(); setInput(""); }
  };

  // 代理執行: 本人は0秒で、他の全員も-2秒で執行できる(誰かの端末が生きていれば必ず進む)
  const fireTimeout = async (r) => {
    const ts0 = r.turnStart;
    const ok = await tx(code, (rr) => {
      if (rr.status !== "playing" || rr.turnStart !== ts0) return false;
      const cp = curP(rr);
      if (!cp) return false;
      shiriMiss(rr, cp.id, "時間切れ", null);
    });
    if (ok) FX.penalty();
  };

  const submit = async () => {
    const r0 = room;
    if (!r0 || r0.status !== "playing") return;
    const cp = curP(r0);
    if (!cp || cp.id !== MY_UID) return;
    const w = normalize(input);
    if (!w) return;
    if (!/^[ぁ-ゖー]+$/.test(w)) return reject("ひらがなで");
    if (headChar(w) !== r0.field) return reject("「" + r0.field + "」で始まる言葉じゃない");
    if (!dict.kanaSet.has(w)) return reject("辞書にない言葉");
    if ((r0.used || []).includes(w)) return reject("すでに使われた言葉");
    // 自分にかかっている縛りの確認
    const myArmed = armedOn(r0, MY_UID);
    if (myArmed.fourlock && w.length < 4) return reject("【四文字縛り】4文字以上で!");
    const effTail = myArmed.taillock || r0.tailLock;
    const isN = endsWithN(w);
    const keishoOn = !!(r0.keisho || {})[MY_UID];
    if (effTail && !isN && tailChar(w) !== effTail) return reject("「" + effTail + "」で終わる言葉で!");
    if (catSet && !catSet.has(w)) return reject("今回のカテゴリにない言葉");
    const d = dict.display.get(w);
    const shown = d ? d + "(" + w + ")" : w;
    const ok = await tx(code, (r) => {
      if (r.status !== "playing" || r.field !== r0.field || (r.used || []).includes(w)) return false;
      const c2 = curP(r);
      if (!c2 || c2.id !== MY_UID) return false;
      r.used.push(w);
      const kOn = !!(r.keisho || {})[MY_UID];
      if (isN && !kOn) { shiriMiss(r, MY_UID, shown + " …「ん」!", shown); return; }
      r.scores[MY_UID] = (r.scores[MY_UID] || 0) + w.length;
      r.lastWords[MY_UID] = shown;
      addLog(r, MY_UID, pname(r, MY_UID) + ": " + shown + " +" + w.length + "点" + (isN && kOn ? "【継承】" : ""), "word");
      // 次に渡す文字(継承 / リレー / 行がえ)
      const pend = (r.pend && r.pend[MY_UID]) || {};
      let nextField = isN && kOn ? r.field : tailChar(w);
      if (pend.relay) nextField = r.field;
      if (pend.gyogae) { const g = nextGyoChar(nextField, pend.gyogae); if (g) nextField = g; }
      r.field = nextField;
      if (r.pend) r.pend[MY_UID] = {};
      if (r.keisho) r.keisho[MY_UID] = false;
      r.armed[MY_UID] = {};
      // コスト獲得(負けている側は多め)
      const top = Math.max(...rotP(r).map((p) => r.scores[p.id] || 0));
      r.costs[MY_UID] = Math.min(COST_MAX, (r.costs[MY_UID] || 0) + ((r.scores[MY_UID] || 0) < top ? 2 : 1));
      // 語尾お題は5手ごとに変わる
      if (r.cfg && r.cfg.tailquiz) {
        r.wordCount = (r.wordCount || 0) + 1;
        if (r.wordCount % 5 === 0 && TAILS.length) {
          const pool = TAILS.filter((c) => c !== r.tailLock);
          r.tailLock = pool[Math.floor(Math.random() * pool.length)];
          addLog(r, "sys", "お題語尾が「" + r.tailLock + "」に変わった!", "sys");
        }
      }
      if (activeP(r).length === 2 && r.scores[MY_UID] >= r.win) addLog(r, "sys", pname(r, MY_UID) + " 先取点到達! 相手の最終反撃!", "sys");
      r.turnIdx = (r.turnIdx || 0) + 1;
      r.turnStart = snow();
      shiriCheckScoreWin(r);
    });
    if (!ok) return reject("一手遅かったようです");
    setInput(""); setMsg("");
    if (isN) FX.penalty();
    else {
      (w.length >= 8 ? FX.grand : w.length >= 5 ? FX.special : FX.ok)();
      setPraise({ t: w.length >= 8 ? "やんごとなき一手…!" : w.length >= 5 ? "お見事!" : "良し", tier: w.length >= 8 ? 3 : w.length >= 5 ? 2 : 1 });
      setTimeout(() => setPraise(null), 1100);
    }
  };

  // ---- カルタ ----
  const kSubmit = async () => {
    const r0 = room;
    if (!r0 || r0.status !== "playing" || r0.game !== "karuta") return;
    const cp = curP(r0);
    if (!cp || cp.id !== MY_UID) return;
    if (sel === null) return reject("まず手札を選んでね");
    const myHand = (r0.hands || {})[MY_UID] || [];
    const card = myHand[sel];
    if (!card) return reject("札を選び直してね");
    const w = normalize(input);
    if (!w) return;
    if (!/^[ぁ-ゖー]+$/.test(w)) return reject("ひらがなで");
    if (headChar(w) !== r0.field) return reject("「" + r0.field + "」で始まる言葉じゃない");
    if (!dict.kanaSet.has(w)) return reject("辞書にない言葉");
    if ((r0.used || []).includes(w)) return reject("すでに使われた言葉");
    const err = checkKCard(card, w, myHand.length === 1, tailChar(w));
    if (err) return reject(err);
    const d = dict.display.get(w);
    const shown = d ? d + "(" + w + ")" : w;
    const ok = await tx(code, (r) => {
      if (r.status !== "playing" || r.field !== r0.field || (r.used || []).includes(w)) return false;
      const c2 = curP(r);
      if (!c2 || c2.id !== MY_UID) return false;
      const hand = r.hands[MY_UID] || [];
      if (!hand[sel]) return false;
      r.used.push(w);
      r.scores[MY_UID] = (r.scores[MY_UID] || 0) + w.length;
      r.lastWords[MY_UID] = shown;
      r.hands[MY_UID] = hand.filter((_, i) => i !== sel);
      const rem = r.hands[MY_UID].length;
      addLog(r, MY_UID, pname(r, MY_UID) + ": " + shown + "【" + cardLabel(card) + "】残り" + rem + "枚" + (rem === 1 ? " — リーチ!" : ""), "word");
      r.field = tailChar(w);
      if (rem === 0) { r.status = "over"; r.winner = MY_UID; addLog(r, "sys", pname(r, MY_UID) + " が使い切った!", "sys"); return; }
      r.turnIdx = (r.turnIdx || 0) + 1;
      r.turnStart = snow();
    });
    if (!ok) return reject("一手遅かったようです");
    setSel(null); setInput(""); setMsg("");
    (w.length >= 8 ? FX.grand : w.length >= 5 ? FX.special : FX.ok)();
    setPraise({ t: w.length >= 8 ? "やんごとなき一手…!" : w.length >= 5 ? "お見事!" : "良し", tier: w.length >= 8 ? 3 : w.length >= 5 ? 2 : 1 });
    setTimeout(() => setPraise(null), 1100);
  };

  const kDraw = async (auto, ts0) => {
    const r0 = room;
    if (!r0 || r0.status !== "playing" || r0.game !== "karuta") return;
    const ok = await tx(code, (r) => {
      if (r.status !== "playing") return false;
      const cp = curP(r);
      if (!cp) return false;
      if (auto) { if (r.turnStart !== ts0) return false; }
      else if (cp.id !== MY_UID) return false;
      const who = auto ? cp.id : MY_UID;
      const c = drawKCard(!(r.cfg && r.cfg.kSpecials === false));
      r.hands[who] = [...(r.hands[who] || []), c];
      addLog(r, who, pname(r, who) + ": " + (auto ? "時間切れ — " : "") + "1枚引いた(" + cardLabel(c) + ")", "miss");
      r.turnIdx = (r.turnIdx || 0) + 1;
      r.turnStart = snow();
    });
    if (ok) { auto ? FX.penalty() : FX.draw(); setSel(null); setInput(""); }
  };

  // ---- 文字札 ----
  const mDrawFrom = async (from) => {
    const r0 = room;
    if (!r0 || r0.game !== "mojifuda") return;
    const ok = await tx(code, (r) => {
      if (r.status !== "playing" || r.mPhase !== "draw") return false;
      if (r.mOutBy) return false;  // あがりが出た後は引けない
      const cp = curP(r);
      if (!cp || cp.id !== MY_UID) return false;
      let card;
      if (from === "deck") {
        if (!r.mDeck || !r.mDeck.length) {
          if (!r.mDisc || r.mDisc.length <= 1) return false;
          const top = r.mDisc.pop();
          r.mDeck = r.mDisc.sort(() => Math.random() - 0.5);
          r.mDisc = [top];
        }
        card = r.mDeck.pop();
      } else {
        if (!r.mDisc || !r.mDisc.length) return false;
        card = r.mDisc.pop();
      }
      r.mHands[MY_UID] = [...(r.mHands[MY_UID] || []), card];
      r.mPhase = "main";
      addLog(r, MY_UID, pname(r, MY_UID) + ": " + (from === "deck" ? "山札から引いた" : "捨て札の「" + card.ch + "」を拾った"), "sys");
    });
    if (ok) FX.draw();
  };

  const mDiscard = async (cardId) => {
    const ok = await tx(code, (r) => {
      if (r.status !== "playing" || r.mPhase !== "main") return false;
      const cp = curP(r);
      if (!cp || cp.id !== MY_UID) return false;
      const hand = r.mHands[MY_UID] || [];
      const card = hand.find((c) => c.id === cardId);
      if (!card) return false;
      r.mHands[MY_UID] = hand.filter((c) => c.id !== cardId);
      r.mDisc = [...(r.mDisc || []), card];
      addLog(r, MY_UID, pname(r, MY_UID) + ": 「" + card.ch + "」を捨てた", "sys");
      r.mPhase = r.mOutBy ? "main" : "draw";
      r.turnIdx = (r.turnIdx || 0) + 1;
      r.turnStart = snow();
    });
    if (ok) { FX.ok(); setMLocked([]); setMComp([]); }
  };

  // 手札から作った言葉を確定して提出(あがり or 精算)
  const mLayDown = async (isOut) => {
    const r0 = room;
    if (!r0) return;
    const hand = (r0.mHands || {})[MY_UID] || [];
    const usedIds = new Set(mLocked.flatMap((wd) => wd.ids));
    const leftover = hand.filter((c) => !usedIds.has(c.id));
    if (isOut && leftover.length > 1) return reject("1枚残し以下にしてください");
    const words = mLocked.map((wd) => ({ word: wd.word, pts: wd.pts }));
    const ok = await tx(code, (r) => {
      if (r.status !== "playing" || r.mPhase !== "main") return false;
      const cp = curP(r);
      if (!cp || cp.id !== MY_UID) return false;
      const h = r.mHands[MY_UID] || [];
      const left = h.filter((c) => !usedIds.has(c.id));
      r.mLaid = r.mLaid || {};
      const goingOut = isOut && !r.mOutBy;
      // あがりで捨てる1枚は減点に数えない
      const penal = goingOut ? [] : left;
      r.mLaid[MY_UID] = { words, leftover: penal.map((c) => ({ ch: c.ch, p: c.p })) };
      if (goingOut) {
        r.mOutBy = MY_UID;
        if (left.length === 1) { r.mDisc = [...(r.mDisc || []), left[0]]; }
        addLog(r, MY_UID, pname(r, MY_UID) + ": " + (left.length === 0 ? "完全あがり!" : "あがり!") + "(" + words.map((x) => x.word).join("、") + ")", "word");
      } else {
        addLog(r, MY_UID, pname(r, MY_UID) + ": 精算(" + (words.map((x) => x.word).join("、") || "言葉なし") + ")", "sys");
      }
      r.mHands[MY_UID] = [];
      // 全員が出し終わったらラウンド精算
      const ps2 = activeP(r);
      if (ps2.every((p) => r.mLaid[p.id])) { settleMfdRound(r, ps2); return; }
      r.mPhase = r.mOutBy ? "main" : "draw";  // 誰かがあがった後は引けない
      r.turnIdx = (r.turnIdx || 0) + 1;
      r.turnStart = snow();
    });
    if (ok) { isOut ? FX.win() : FX.ok(); setMLocked([]); setMComp([]); }
    else reject("今は出せません");
  };

  // ---- 能力 ----
  const myLoadout = (room && room.loadouts && room.loadouts[MY_UID]) || [];
  const myCost = (room && room.costs && room.costs[MY_UID]) || 0;
  const myOnce = (room && room.onceUsed && room.onceUsed[MY_UID]) || {};

  const toggleLoadout = async (id) => {
    FX.select();
    await tx(code, (r) => {
      if (r.status !== "select") return false;
      const n = (r.cfg && r.cfg.abilities) || 0;
      const cur = r.loadouts[MY_UID] || [];
      if (cur.includes(id)) r.loadouts[MY_UID] = cur.filter((x) => x !== id);
      else if (cur.length < n) r.loadouts[MY_UID] = [...cur, id];
      else return false;
      // 全員が選び終わったら開始
      const ps = activeP(r);
      const done = ps.every((p) => ((r.loadouts[p.id] || []).length === n));
      if (done) {
        r.status = "playing";
        r.turnIdx = 0; r.turnStart = snow();
        addLog(r, "sys", "対局開始! 先攻は " + ps[0].name, "sys");
      }
    });
  };

  const useAbil = async (id, arg) => {
    const r0 = room;
    if (!r0 || r0.status !== "playing") return;
    if (id === "hint") { // 自分だけの機能。同期しない
      if (myCost < ABILITY_COST) return reject("コストが足りません");
      const pool = [];
      const need = armedOn(r0, MY_UID);
      const eff = need.taillock || r0.tailLock;
      for (const w of dict.kanaSet) {
        if (headChar(w) !== r0.field) continue;
        if ((r0.used || []).includes(w)) continue;
        if (need.fourlock && w.length < 4) continue;
        if (eff && tailChar(w) !== eff) continue;
        if (catSet && !catSet.has(w)) continue;
        pool.push(w);
        if (pool.length >= 3) break;
      }
      const ok = await tx(code, (r) => {
        if ((r.costs[MY_UID] || 0) < ABILITY_COST) return false;
        r.costs[MY_UID] -= ABILITY_COST;
        addLog(r, MY_UID, pname(r, MY_UID) + "【チラ見】", "sys");
      });
      if (ok) { FX.special(); setHintWords(pool.length ? pool : ["候補なし…"]); setTimeout(() => setHintWords(null), 4000); }
      return;
    }
    const ok = await tx(code, (r) => {
      if (r.status !== "playing") return false;
      const cp = curP(r);
      if (!cp || cp.id !== MY_UID) return false;
      if ((r.costs[MY_UID] || 0) < ABILITY_COST) return false;
      if (!(r.loadouts[MY_UID] || []).includes(id)) return false;
      const once = r.onceUsed[MY_UID] || (r.onceUsed[MY_UID] = {});
      if (ABILITIES[id].once && once[id]) return false;
      const target = nextIdOf(r);
      const nm = pname(r, MY_UID);
      if (id === "fourlock") {
        if (!target) return false;
        r.armed[target] = { ...(r.armed[target] || {}), fourlock: true };
        addLog(r, MY_UID, nm + "【四文字縛り】次の人は4文字以上!", "sys");
      } else if (id === "crush") {
        if (!target) return false;
        r.armed[target] = { ...(r.armed[target] || {}), crush: true };
        addLog(r, MY_UID, nm + "【時間圧縮】次の人は" + CRUSH_SEC + "秒!", "sys");
      } else if (id === "taillock") {
        if (!target || !arg) return false;
        r.armed[target] = { ...(r.armed[target] || {}), taillock: arg };
        once.taillock = true;
        addLog(r, MY_UID, nm + "【語尾指定】次の人は「" + arg + "」終わりで!", "sys");
      } else if (id === "keisho") {
        r.keisho[MY_UID] = true; once.keisho = true;
        addLog(r, MY_UID, nm + "【継承】次の一手は「ん」で終われる", "sys");
      } else if (id === "shift") {
        if (!arg) return false;
        r.field = arg;
        addLog(r, MY_UID, nm + "【段シフト】「" + arg + "」に変えた", "sys");
      } else if (id === "gyogae") {
        if (!arg) return false;
        r.pend[MY_UID] = { ...(r.pend[MY_UID] || {}), gyogae: arg };
        addLog(r, MY_UID, nm + "【行がえ】渡す文字を隣の行へ", "sys");
      } else if (id === "relay") {
        r.pend[MY_UID] = { ...(r.pend[MY_UID] || {}), relay: true };
        addLog(r, MY_UID, nm + "【リレー】同じ文字を相手に渡す", "sys");
      } else return false;
      r.costs[MY_UID] -= ABILITY_COST;
    });
    if (ok) { FX.special(); setPicker(null); setMsg(""); }
    else reject("今は使えません");
  };

  const sendReport = async (reason) => {
    try {
      await set(ref(DB(), "reports/" + MY_UID + "_" + Date.now()), {
        ts: snow(), room: code, reporter: MY_UID,
        targetId: reportTarget, targetName: room ? pname(room, reportTarget) : "?",
        reason, lastWord: (room && room.lastWords && room.lastWords[reportTarget]) || "",
      });
      setMsg("通報を受け付けました");
    } catch (e) { setMsg("通報の送信に失敗しました"); }
    setReportOpen(false); setReportTarget(null);
  };

  const blockUser = (id) => {
    BLOCKED.set(id, (room && pname(room, id)) || "相手");
    setMsg(((room && pname(room, id)) || "相手") + " をブロックしました(発言が非表示になります)");
    setReportOpen(false); setReportTarget(null);
  };
  const maskIfBlocked = (id, text) => (BLOCKED.has(id) ? "(ブロック中の相手の発言)" : text);

  // ---------- 画面: 初回の同意 ----------
  if (screen === "entry") return <SafeAreaView><Text>公開用サンプルではネット対戦を無効化しています。</Text><TouchableOpacity onPress={onExit}><Text>ロビーへ戻る</Text></TouchableOpacity></SafeAreaView>;
  if (screen === "entry" && !AGREED) {
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <View style={st.setHead}>
            <TouchableOpacity style={st.backBtn} onPress={onExit}><Text style={st.backText}>←</Text></TouchableOpacity>
            <Text style={st.h2}>オンライン対戦の利用について</Text>
          </View>
          <Text style={[st.sub, { textAlign: "left", lineHeight: 22, marginTop: 8 }]}>
            オンライン対戦では、他の参加者が入力した言葉と表示名が画面に表示されます。
          </Text>
          <View style={{ backgroundColor: C.panel2, borderRadius: 11, padding: 12, marginTop: 12 }}>
            <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700", marginBottom: 6 }}>守っていただくこと</Text>
            <Text style={{ color: C.dim, fontSize: 12.5, lineHeight: 20 }}>・他の人を傷つける言葉や、不快にさせる表示名を使わないでください{"\n"}・嫌がらせや、なりすましはご遠慮ください{"\n"}・違反があった場合、対局への参加を制限することがあります</Text>
          </View>
          <View style={{ backgroundColor: C.panel2, borderRadius: 11, padding: 12, marginTop: 10 }}>
            <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700", marginBottom: 6 }}>困ったときは</Text>
            <Text style={{ color: C.dim, fontSize: 12.5, lineHeight: 20 }}>・対局画面の「通報」から、相手の通報とブロックができます{"\n"}・ブロックした相手の発言は表示されず、その人がいる部屋には入りません{"\n"}・通報は開発者が確認し、必要な対応を行います</Text>
          </View>
          <Text style={[st.tiny, { marginTop: 12, lineHeight: 18 }]}>
            対局の進行に必要な情報(表示名・出した言葉)は一時的にサーバーで処理され、古い対局データは自動的に削除されます。
          </Text>
          <TouchableOpacity style={[st.primaryBtn, { alignSelf: "center", marginTop: 18 }]} onPress={() => { AGREED = true; FX.select(); force((v) => v + 1); }}>
            <Text style={st.primaryText}>同意して進む</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- 画面: 入口 ----------
  if (screen === "entry") {
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16, alignItems: "center" }}>
          <View style={st.setHead}>
            <TouchableOpacity style={st.backBtn} onPress={onExit}><Text style={st.backText}>←</Text></TouchableOpacity>
            <Text style={st.h2}>オンライン対戦(β)</Text>
          </View>
          <Text style={[st.sub, { textAlign: "left", marginBottom: 14 }]}>
            合言葉で部屋を作り、友達を招いて対戦します。ルールは固定(ターン制しりとり・50点先取・30秒・残機3)。2〜6人。
          </Text>
          <Text style={[st.tiny, { alignSelf: "flex-start", marginBottom: 4 }]}>あなたの名前(8文字まで)</Text>
          <TextInput
            style={inpStyle(C)}
            value={name}
            onChangeText={setName}
            placeholder="名前"
            placeholderTextColor="#5F7096"
            maxLength={8}
          />
          <TouchableOpacity style={[st.primaryBtn, { marginTop: 16 }, busy && { opacity: 0.5 }]} disabled={busy} onPress={createRoom}>
            <Text style={st.primaryText}>部屋を作る</Text>
          </TouchableOpacity>
          <Text style={[st.tiny, { marginTop: 22, alignSelf: "flex-start" }]}>合言葉で参加する</Text>
          <TextInput
            style={[inpStyle(C), { letterSpacing: 6, textAlign: "center", fontSize: 22 }]}
            value={codeIn}
            onChangeText={(t) => setCodeIn(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
            placeholder="ABCD"
            placeholderTextColor="#5F7096"
            autoCapitalize="characters"
            maxLength={4}
          />
          <TouchableOpacity style={[st.primaryBtn, { marginTop: 10, backgroundColor: C.line }, busy && { opacity: 0.5 }]} disabled={busy} onPress={joinRoom}>
            <Text style={st.primaryText}>参加する</Text>
          </TouchableOpacity>
          {!!msg && <Text style={[st.msg, { marginTop: 14, textAlign: "center" }]}>{msg}</Text>}
          {BLOCKED.size > 0 && (
            <View style={{ width: "100%", maxWidth: 420, marginTop: 20, backgroundColor: C.panel2, borderRadius: 11, padding: 12 }}>
              <Text style={[st.tiny, { marginBottom: 6 }]}>ブロック中({BLOCKED.size}人) — タップで解除</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {[...BLOCKED.entries()].map(([id, nm]) => (
                  <TouchableOpacity key={id} style={chipStyle(C)} onPress={() => { BLOCKED.delete(id); SND.play("tap"); force((v) => v + 1); }}>
                    <Text style={{ color: C.ink, fontSize: 13 }}>{nm} ✕</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[st.tiny, { marginTop: 8, lineHeight: 17 }]}>※ ブロックはアプリを終了すると解除されます(端末に保存する対応は次のバージョンで)</Text>
            </View>
          )}
          <Text style={[st.tiny, { marginTop: 24, textAlign: "center", lineHeight: 18 }]}>
            オンライン対戦では、対局の進行に必要な情報(表示名・出した言葉)が一時的にサーバーで処理されます
          </Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!room) {
    return (
      <SafeAreaView style={st.app}>
        <View style={st.center}><Text style={st.sub}>接続中…</Text></View>
      </SafeAreaView>
    );
  }

  const ps = activeP(room);
  const blockedHere = ps.filter((p) => BLOCKED.has(p.id) && p.id !== MY_UID);
  if (blockedHere.length) {
    return (
      <SafeAreaView style={st.app}>
        <View style={st.center}>
          <Text style={st.h2}>ブロック中の相手がいます</Text>
          <Text style={[st.sub, { textAlign: "center", marginTop: 10 }]}>
            {blockedHere.map((p) => p.name).join("、")} がこの部屋にいます。{"\n"}この部屋では対局できません。
          </Text>
          <TouchableOpacity style={[st.primaryBtn, { marginTop: 18 }]} onPress={leave}><Text style={st.primaryText}>部屋を出る</Text></TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }
  const cp = curP(room);
  const myTurn = !!cp && cp.id === MY_UID && room.status === "playing";
  const iAmHost = room.host === MY_UID;

  // 時間切れの執行(本人0秒 / 全員-2秒で代理)
  // 通報・ブロックのパネル(3モード共通で使う)
  const reportPanel = !reportOpen ? null : (
    <View style={{ width: "100%", maxWidth: 420, backgroundColor: "#2A1414", borderWidth: 1, borderColor: "#B3261E", borderRadius: 11, padding: 10, marginTop: 6, gap: 8 }}>
      {!reportTarget ? (
        <>
          <Text style={{ color: C.ink, fontSize: 12 }}>誰を通報・ブロックしますか?</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {ps.filter((p) => p.id !== MY_UID).map((p) => (
              <TouchableOpacity key={p.id} style={chipStyle(C)} onPress={() => setReportTarget(p.id)}>
                <Text style={{ color: C.ink, fontSize: 13 }}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : (
        <>
          <Text style={{ color: C.ink, fontSize: 12 }}>{pname(room, reportTarget)} への対応を選んでください</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {["不快な言葉", "不適切な名前", "その他"].map((x) => (
              <TouchableOpacity key={x} style={chipStyle(C)} onPress={() => sendReport(x)}>
                <Text style={{ color: C.ink, fontSize: 13 }}>通報: {x}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={[chipStyle(C), { borderColor: "#B3261E" }]} onPress={() => blockUser(reportTarget)}>
              <Text style={{ color: "#E8735C", fontSize: 13 }}>ブロックする</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
      <TouchableOpacity onPress={() => { setReportOpen(false); setReportTarget(null); }}>
        <Text style={[st.tiny, { textAlign: "right" }]}>とじる</Text>
      </TouchableOpacity>
    </View>
  );

  const isKaruta = room.game === "karuta";
  const isMfd = room.game === "mojifuda";
  const curSec = isKaruta ? K_SEC : (cp ? turnSecOf(room, cp.id) : TSEC);
  if (room.status === "playing" && cp && !autoFiredRef.current && !isMfd) {
    const remRaw = curSec * 1000 - (Date.now() - turnSeenRef.current);
    if ((remRaw <= 0 && cp.id === MY_UID) || remRaw <= -2000) {
      autoFiredRef.current = true;
      if (isKaruta) kDraw(true, room.turnStart);
      else if (cp.id === MY_UID) doPass(true, room.turnStart);
      else fireTimeout(room);
    }
  }
  const remMs = Math.max(0, curSec * 1000 - (Date.now() - turnSeenRef.current));

  // ---------- 画面: 待機ロビー ----------
  if (room.status === "lobby") {
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16, alignItems: "center" }}>
          <Text style={[st.tiny, { marginBottom: 4 }]}>合言葉</Text>
          <Text style={{ color: C.gold, fontSize: 44, fontWeight: "800", letterSpacing: 10, marginBottom: 6 }}>{code}</Text>
          <Text style={[st.sub, { marginBottom: 18, textAlign: "center" }]}>この4文字を友達に伝えて、「参加する」から入ってもらいます</Text>
          <View style={{ width: "100%", maxWidth: 420 }}>
            {ps.map((p) => (
              <View key={p.id} style={rowStyle(C, p.id === MY_UID)}>
                <Text style={{ color: pcolor(room, p.id), fontSize: 15, fontWeight: "700", flex: 1 }}>
                  {p.name}{p.id === room.host ? " (部屋主)" : ""}{p.id === MY_UID ? " ← あなた" : ""}
                </Text>
              </View>
            ))}
          </View>
          <Text style={[st.tiny, { marginTop: 10 }]}>{ps.length}人待機中(2〜6人で開始できます)</Text>
          {iAmHost && (
            <View style={{ width: "100%", maxWidth: 420, marginTop: 16, backgroundColor: C.panel2, borderRadius: 11, padding: 12 }}>
              <Text style={[st.tiny, { marginBottom: 8 }]}>部屋の設定(部屋主のみ)</Text>
              <Text style={[st.tiny, { marginTop: 2 }]}>ゲーム</Text>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                {[["shiri", "しりとり"], ["karuta", "速別カルタ"], ["mojifuda", "文字札"]].map(([g, label]) => (
                  <TouchableOpacity key={g} style={[chipStyle(C), (room.game || "shiri") === g && { borderColor: C.gold }]}
                    onPress={() => tx(code, (r) => { if (r.host !== MY_UID) return false; r.game = g; })}>
                    <Text style={{ color: (room.game || "shiri") === g ? C.gold : C.dim, fontSize: 13 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {(room.game || "shiri") === "karuta" && (<>
              <Text style={[st.tiny, { marginTop: 10 }]}>手札(基本)</Text>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
                {[4, 5, 6].map((v) => (
                  <TouchableOpacity key={v} style={[chipStyle(C), (((room.cfg || {}).kHand) || 5) === v && { borderColor: C.gold }]}
                    onPress={() => tx(code, (r) => { if (r.host !== MY_UID) return false; r.cfg = { ...(r.cfg || {}), kHand: v }; })}>
                    <Text style={{ color: (((room.cfg || {}).kHand) || 5) === v ? C.gold : C.dim, fontSize: 13 }}>{v}枚</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[st.tiny, { marginTop: 10 }]}>特殊札(ア段・5文字・6文字)</Text>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
                {[["あり", true], ["なし", false]].map(([label, v]) => (
                  <TouchableOpacity key={label} style={[chipStyle(C), ((room.cfg || {}).kSpecials !== false) === v && { borderColor: C.gold }]}
                    onPress={() => tx(code, (r) => { if (r.host !== MY_UID) return false; r.cfg = { ...(r.cfg || {}), kSpecials: v }; })}>
                    <Text style={{ color: ((room.cfg || {}).kSpecials !== false) === v ? C.gold : C.dim, fontSize: 13 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              </>)}
              {(room.game || "shiri") === "shiri" && (<>
              <Text style={[st.tiny, { marginTop: 10 }]}>能力の数</Text>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
                {[0, 1, 2, 3].map((v) => (
                  <TouchableOpacity key={v} style={[chipStyle(C), ((room.cfg || {}).abilities || 0) === v && { borderColor: C.gold }]}
                    onPress={() => tx(code, (r) => { if (r.host !== MY_UID) return false; r.cfg = { ...(r.cfg || {}), abilities: v }; })}>
                    <Text style={{ color: ((room.cfg || {}).abilities || 0) === v ? C.gold : C.dim, fontSize: 13 }}>{v === 0 ? "なし" : v + "つ"}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[st.tiny, { marginTop: 10 }]}>カテゴリ縛り / 語尾お題</Text>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
                <TouchableOpacity style={[chipStyle(C), (room.cfg || {}).category && { borderColor: C.gold }]}
                  onPress={() => tx(code, (r) => { if (r.host !== MY_UID) return false; r.cfg = { ...(r.cfg || {}), category: !(r.cfg || {}).category }; })}>
                  <Text style={{ color: (room.cfg || {}).category ? C.gold : C.dim, fontSize: 13 }}>カテゴリ10種</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[chipStyle(C), (room.cfg || {}).tailquiz && { borderColor: C.gold }]}
                  onPress={() => tx(code, (r) => { if (r.host !== MY_UID) return false; r.cfg = { ...(r.cfg || {}), tailquiz: !(r.cfg || {}).tailquiz }; })}>
                  <Text style={{ color: (room.cfg || {}).tailquiz ? C.gold : C.dim, fontSize: 13 }}>語尾お題(5手ごと)</Text>
                </TouchableOpacity>
              </View>
              </>)}
            </View>
          )}
          {iAmHost ? (
            <TouchableOpacity style={[st.primaryBtn, { marginTop: 18 }, ps.length < 2 && { opacity: 0.35 }]} disabled={ps.length < 2} onPress={startGame}>
              <Text style={st.primaryText}>対局をはじめる</Text>
            </TouchableOpacity>
          ) : (
            <Text style={[st.sub, { marginTop: 18 }]}>部屋主が開始するのを待っています…</Text>
          )}
          <TouchableOpacity style={{ marginTop: 16 }} onPress={leave}><Text style={[st.sub, { textDecorationLine: "underline" }]}>部屋を出る</Text></TouchableOpacity>
          {!!msg && <Text style={[st.msg, { marginTop: 12 }]}>{msg}</Text>}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- 画面: 能力選択 ----------
  if (room.status === "select") {
    const n = (room.cfg || {}).abilities || 0;
    const ids = Object.keys(ABILITIES);
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text style={st.h2}>能力を{n}つ選ぶ({myLoadout.length}/{n})</Text>
          <Text style={[st.tiny, { marginTop: 4, marginBottom: 12 }]}>コストは1手ごとに1(負けていると2)たまり、使用に4必要です</Text>
          {ids.map((id) => {
            const on = myLoadout.includes(id);
            return (
              <TouchableOpacity key={id} style={[rowStyle(C, on), { alignItems: "flex-start" }]} onPress={() => toggleLoadout(id)}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: on ? C.gold : C.ink, fontSize: 14, fontWeight: "700" }}>{ABILITIES[id].name}{on ? " ✓" : ""}</Text>
                  <Text style={{ color: C.dim, fontSize: 12, lineHeight: 18 }}>{ABILITIES[id].desc}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
          <Text style={[st.sub, { marginTop: 14, textAlign: "center" }]}>
            {ps.filter((p) => ((room.loadouts || {})[p.id] || []).length === n).length}/{ps.length}人が選択済み — 全員そろうと開始します
          </Text>
          <TouchableOpacity style={{ marginTop: 14 }} onPress={leave}><Text style={[st.sub, { textDecorationLine: "underline", textAlign: "center" }]}>部屋を出る</Text></TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- 画面: 結果 ----------
  if (room.status === "over") {
    const won = room.winner === MY_UID;
    const g = room.game || "shiri";
    const rows = [...(room.players || [])].filter((p) => !p.left || (room.scores && room.scores[p.id] != null) || (room.mTotals && room.mTotals[p.id] != null))
      .map((p) => ({
        id: p.id, name: p.name,
        score: g === "mojifuda" ? ((room.mTotals || {})[p.id] || 0) : ((room.scores || {})[p.id] || 0),
        rest: ((room.hands || {})[p.id] || []).length,
        alive: !!(room.alive || {})[p.id],
      }))
      .sort((a, b) => (g === "karuta" ? (a.rest - b.rest || b.score - a.score)
        : g === "mojifuda" ? (b.score - a.score)
        : ((b.alive ? 1 : 0) - (a.alive ? 1 : 0) || b.score - a.score)));
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16, alignItems: "center" }}>
          <View style={[st.titleCard, { borderColor: won ? C.gold : "#666" }]}>
            <Text style={[st.titleKana, { color: won ? C.red : "#555" }]}>{won ? "勝" : "了"}</Text>
          </View>
          <Text style={st.h1}>{won ? "勝利!" : (room.winner ? pname(room, room.winner) + " の勝ち" : "対局終了")}</Text>
          <View style={{ width: "100%", maxWidth: 420, marginTop: 14, marginBottom: 14 }}>
            {rows.map((r, i) => (
              <View key={r.id} style={rowStyle(C, r.id === MY_UID)}>
                <Text style={{ width: 34, color: i === 0 ? C.gold : C.dim, fontSize: 14, fontWeight: "800" }}>{i + 1}位</Text>
                <Text style={{ flex: 1, color: pcolor(room, r.id), fontSize: 14, fontWeight: r.id === MY_UID ? "700" : "400" }}>{r.name}</Text>
                <Text style={{ color: C.gold, fontSize: 14, fontWeight: "700" }}>{r.score}点</Text>
              </View>
            ))}
          </View>
          <View style={{ width: "100%", maxWidth: 420, backgroundColor: C.panel2, borderRadius: 11, padding: 10, marginBottom: 14 }}>
            <Text style={[st.tiny, { color: C.gold, marginBottom: 6 }]}>対局の記録</Text>
            <ScrollView style={{ maxHeight: 220 }}>
              {(room.log || []).slice().reverse().map((e, i) => (
                <Text key={i} style={{ color: e.kind === "miss" ? C.redSoft : e.kind === "sys" ? C.faint : C.dim, fontSize: 12, lineHeight: 19 }}>
                  {maskIfBlocked(e.who, e.text)}
                </Text>
              ))}
            </ScrollView>
          </View>
          {iAmHost && (
            <TouchableOpacity style={st.primaryBtn} onPress={startGame}><Text style={st.primaryText}>同じ面子でもう一局</Text></TouchableOpacity>
          )}
          <TouchableOpacity style={{ marginTop: 14 }} onPress={leave}><Text style={[st.sub, { textDecorationLine: "underline" }]}>部屋を出る</Text></TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- 画面: 対局中(速別カルタ) ----------
  if (isKaruta) {
    const myHand = (room.hands || {})[MY_UID] || [];
    return (
      <SafeAreaView style={st.app}>
        <View style={{ flex: 1, padding: 12, alignItems: "center" }}>
          <View style={{ width: "100%", maxWidth: 420, marginBottom: 4 }}>
            {ps.map((p) => (
              <View key={p.id} style={[rowStyle(C, p.id === MY_UID), { paddingVertical: 5 }]}>
                <Text style={{ color: pcolor(room, p.id), fontSize: 13, fontWeight: "700", width: 84 }} numberOfLines={1}>
                  {p.name}{cp && cp.id === p.id ? " ▶" : ""}
                </Text>
                <Text style={{ flex: 1, color: C.faint, fontSize: 11 }} numberOfLines={1}>
                  {maskIfBlocked(p.id, (room.lastWords || {})[p.id] || "—")}
                </Text>
                <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700", width: 42, textAlign: "right" }}>{(room.scores || {})[p.id] || 0}</Text>
                <Text style={{ color: ((room.hands || {})[p.id] || []).length === 1 ? C.redSoft : C.faint, fontSize: 11, width: 44, textAlign: "right" }}>
                  {((room.hands || {})[p.id] || []).length}枚{((room.hands || {})[p.id] || []).length === 1 ? "!" : ""}
                </Text>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[st.eyebrow, myTurn && { color: C.gold, fontWeight: "700" }]}>
              {myTurn ? "あなたの番" : (cp ? pname(room, cp.id) + " の番…" : "…")}
            </Text>
            <Text style={[st.tiny, { color: remMs < 6000 ? C.red : C.gold }]}>{Math.ceil(remMs / 1000)}秒</Text>
            <TouchableOpacity onPress={() => { setReportOpen(!reportOpen); setReportTarget(null); }}><Text style={st.exitMini}>通報</Text></TouchableOpacity>
            <TouchableOpacity onPress={leave}><Text style={st.exitMini}>抜ける</Text></TouchableOpacity>
          </View>
          {reportPanel}

          <View style={[st.titleCard, { marginTop: 8, marginBottom: 6 }]}>
            <Text style={st.titleKana}>{room.field}</Text>
          </View>
          <View style={st.timerTrack}>
            <View style={[st.timerFill, { width: (remMs / (curSec * 1000)) * 100 + "%", backgroundColor: remMs < 6000 ? C.red : C.gold }]} />
          </View>

          {sel !== null && myHand[sel] && (
            <Text style={[st.tiny, { color: C.gold, marginTop: 4 }]}>{cardDesc(myHand[sel])}(3文字以上{myHand.length === 1 ? "・最後の1枚は4文字以上" : ""})</Text>
          )}
          {praise && <Text style={[st.praise, praise.tier === 2 && st.praise2, praise.tier === 3 && st.praise3]}>{praise.t}</Text>}
          {!!msg && <Text style={st.msg}>{msg}</Text>}

          <View style={st.inputRow}>
            <View style={st.kanaField}>
              <Text style={input ? st.kanaText : st.kanaPh}>
                {input || (myTurn ? (sel !== null ? "「" + room.field + "」→「" + cardLabel(myHand[sel]) + "」" : "まず手札を選ぶ") : "相手の番です")}
              </Text>
            </View>
            <TouchableOpacity style={[st.submitBtn, !myTurn && { opacity: 0.4 }]} disabled={!myTurn} onPress={kSubmit}>
              <Text style={st.submitText}>出す</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[st.submitBtn, { backgroundColor: C.line }, !myTurn && { opacity: 0.4 }]} disabled={!myTurn} onPress={() => kDraw(false)}>
              <Text style={st.submitText}>引く</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, justifyContent: "center", width: "100%", maxWidth: 420, marginTop: 4 }}>
            {myHand.map((c, i) => (
              <TouchableOpacity key={i} style={[kCardStyle(C), sel === i && { borderColor: C.gold, borderWidth: 2.5 }]} disabled={!myTurn} onPress={() => { SND.play("tap"); setSel(sel === i ? null : i); setMsg(""); }}>
                <Text style={{ color: c.type === "letter" ? "#1A1A1A" : "#8A6D1F", fontSize: c.type === "letter" ? 22 : 15, fontWeight: "700" }}>{cardLabel(c)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <KanaBoard
            disabled={!myTurn}
            onChar={(c) => setInput((s) => s + c)}
            onMod={() => setInput((s) => (s ? s.slice(0, -1) + kbCycle(s[s.length - 1]) : s))}
            onModTo={(k) => setInput((s) => (s ? s.slice(0, -1) + modTo(s[s.length - 1], k) : s))}
            onBack={() => setInput((s) => s.slice(0, -1))}
          />

          <ScrollView style={st.log}>
            {(room.log || []).map((e, i) => (
              <Text key={i} style={{ color: e.kind === "miss" ? C.redSoft : e.kind === "sys" ? C.faint : C.dim, fontSize: 12, lineHeight: 19 }}>
                {maskIfBlocked(e.who, e.text)}
              </Text>
            ))}
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  }

  // ---------- 画面: 対局中(文字札) ----------
  if (isMfd) {
    const myHand = (room.mHands || {})[MY_UID] || [];
    const usedIds = new Set([...mLocked.flatMap((wd) => wd.ids), ...mComp.map((e) => e.card.id)]);
    const leftoverCount = myHand.filter((c) => !mLocked.flatMap((wd) => wd.ids).includes(c.id)).length;
    const canOut = myTurn && room.mPhase === "main" && mLocked.length > 0 && mComp.length === 0 && leftoverCount <= 1;
    const lockWord = () => {
      if (mComp.length < 2) return reject("2枚以上で言葉を作る");
      const word = mComp.map((e) => e.ch).join("");
      if (!dict.kanaSet.has(word)) return reject("「" + word + "」は辞書にない");
      setMLocked((l) => [...l, { word, ids: mComp.map((e) => e.card.id), pts: mComp.reduce((a, e) => a + e.card.p, 0) }]);
      setMComp([]); setMsg(""); FX.ok();
    };
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 12, alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%", maxWidth: 420, backgroundColor: C.panel, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 }}>
            <Text style={{ color: C.ink, fontSize: 13, fontWeight: "700" }}>R{(room.mRound || 0) + 1}/{MFD_ROUNDS.length}</Text>
            <Text style={{ color: C.dim, fontSize: 12 }}>{cp ? pname(room, cp.id) + " の番" : ""}</Text>
            <TouchableOpacity onPress={() => { setReportOpen(!reportOpen); setReportTarget(null); }}><Text style={st.exitMini}>通報</Text></TouchableOpacity>
            <TouchableOpacity onPress={leave}><Text style={st.exitMini}>抜ける</Text></TouchableOpacity>
          </View>
          {reportPanel}

          <View style={{ width: "100%", maxWidth: 420, marginTop: 5 }}>
            {ps.map((p) => (
              <View key={p.id} style={[rowStyle(C, p.id === MY_UID), { paddingVertical: 5 }]}>
                <Text style={{ color: pcolor(room, p.id), fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>
                  {p.name}{cp && cp.id === p.id ? " ▶" : ""}{(room.mLaid || {})[p.id] ? " 済" : ""}
                </Text>
                <Text style={{ color: C.faint, fontSize: 11, width: 54, textAlign: "right" }}>{((room.mHands || {})[p.id] || []).length}枚</Text>
                <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700", width: 46, textAlign: "right" }}>{(room.mTotals || {})[p.id] || 0}</Text>
              </View>
            ))}
          </View>

          {!!room.mOutBy && (
            <View style={{ width: "100%", maxWidth: 420, marginTop: 8, backgroundColor: "#3A2A10", borderWidth: 1.5, borderColor: C.gold, borderRadius: 11, padding: 10 }}>
              <Text style={{ color: C.gold, fontSize: 14, fontWeight: "800" }}>
                {pname(room, room.mOutBy)} があがりました — 最後の精算
              </Text>
              <Text style={{ color: C.ink, fontSize: 12, lineHeight: 19, marginTop: 4 }}>
                もう札は引けません。作れる言葉を「確定」してから{"\n"}「精算する」を押してください。言葉にできなかった札は減点になります。
              </Text>
            </View>
          )}
          {!room.mOutBy && (
          <View style={{ flexDirection: "row", gap: 10, width: "100%", maxWidth: 420, alignItems: "center", marginTop: 8 }}>
            <TouchableOpacity style={[mpileStyle(C, true), myTurn && room.mPhase === "draw" && { borderColor: C.gold }]}
              disabled={!(myTurn && room.mPhase === "draw")} onPress={() => mDrawFrom("deck")}>
              <Text style={{ color: C.dim, fontSize: 11 }}>山札</Text>
              <Text style={{ color: C.ink, fontSize: 18, fontWeight: "700" }}>{(room.mDeck || []).length}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[mpileStyle(C, false), myTurn && room.mPhase === "draw" && { borderColor: C.gold }]}
              disabled={!(myTurn && room.mPhase === "draw" && (room.mDisc || []).length)} onPress={() => mDrawFrom("disc")}>
              <Text style={{ color: "#8A7A5A", fontSize: 11 }}>捨て札</Text>
              <Text style={{ color: "#1A1A1A", fontSize: 28, fontWeight: "600" }}>{(room.mDisc || []).length ? room.mDisc[room.mDisc.length - 1].ch : "—"}</Text>
            </TouchableOpacity>
            <Text style={{ flex: 1, color: myTurn ? C.gold : C.dim, fontSize: 11, lineHeight: 17 }}>
              {!myTurn
                ? (cp ? pname(room, cp.id) + " の番…\n" : "") + ((room.log || [])[0] ? maskIfBlocked(room.log[0].who, room.log[0].text) : "")
                : room.mPhase === "draw" ? "山札か捨て札から1枚引く" : "言葉を組む or 1枚捨てて番を終える"}
            </Text>
          </View>
          )}
          {!!room.mOutBy && !myTurn && (
            <Text style={[st.tiny, { marginTop: 8 }]}>{cp ? pname(room, cp.id) + " が精算中…" : "精算中…"}</Text>
          )}
          {/* 相手が出した言葉を並べて見せる(観戦しやすさ) */}
          {Object.keys(room.mLaid || {}).length > 0 && (
            <View style={{ width: "100%", maxWidth: 420, marginTop: 8, backgroundColor: C.panel2, borderRadius: 11, padding: 10 }}>
              <Text style={[st.tiny, { color: C.gold, marginBottom: 4 }]}>出そろった言葉</Text>
              {ps.filter((p) => (room.mLaid || {})[p.id]).map((p) => {
                const L = room.mLaid[p.id];
                const ws = (L.words || []).map((w) => w.word + "(+" + w.pts + ")").join("、") || "言葉なし";
                const lf = (L.leftover || []).length;
                return (
                  <Text key={p.id} style={{ color: C.dim, fontSize: 12, lineHeight: 19 }}>
                    <Text style={{ color: pcolor(room, p.id), fontWeight: "700" }}>{p.name}</Text>
                    {" "}{maskIfBlocked(p.id, ws)}{lf ? "  余り" + lf + "枚" : ""}
                  </Text>
                );
              })}
            </View>
          )}

          {myTurn && room.mPhase === "main" && (
            <View style={{ width: "100%", maxWidth: 420, backgroundColor: C.panel2, borderRadius: 11, padding: 9, gap: 7, marginTop: 8 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, minHeight: 50, alignItems: "center", justifyContent: "center" }}>
                {mComp.length ? mComp.map((e, i) => (
                  <TouchableOpacity key={e.card.id} style={mTileStyle(C, true)} onPress={() => setMComp((l) => l.map((x, j) => (j === i ? { ...x, ch: kbCycle(x.ch) } : x)))}>
                    <Text style={{ color: C.gold, fontSize: 21, fontWeight: "700" }}>{e.ch}</Text>
                  </TouchableOpacity>
                )) : <Text style={{ color: C.faint, fontSize: 11 }}>手札をタップして言葉を組む(組んだ札タップで゛゜小)</Text>}
              </View>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <TouchableOpacity style={[st.submitBtn, { flex: 1 }]} onPress={lockWord}><Text style={st.submitText}>確定</Text></TouchableOpacity>
                <TouchableOpacity style={[st.submitBtn, { flex: 1, backgroundColor: C.line }]} onPress={() => setMComp([])}><Text style={st.submitText}>クリア</Text></TouchableOpacity>
              </View>
            </View>
          )}

          {mLocked.length > 0 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 6 }}>
              {mLocked.map((wd, i) => (
                <TouchableOpacity key={i} style={{ backgroundColor: "#1B2E22", borderWidth: 1.5, borderColor: "#4BC98A", borderRadius: 9, paddingVertical: 6, paddingHorizontal: 12 }}
                  onPress={() => setMLocked((l) => l.filter((_, j) => j !== i))}>
                  <Text style={{ color: "#7ED491", fontSize: 13, fontWeight: "700" }}>{wd.word} <Text style={{ color: C.faint }}>+{wd.pts} ×</Text></Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, justifyContent: "center", width: "100%", maxWidth: 420, marginTop: 8 }}>
            {myHand.map((c) => {
              const dim = usedIds.has(c.id);
              return (
                <TouchableOpacity key={c.id} style={[mTileStyle(C, false), dim && { opacity: 0.28 }]}
                  disabled={!myTurn || room.mPhase !== "main" || dim}
                  onPress={() => { SND.play("tap"); setMComp((l) => [...l, { card: c, ch: c.ch }]); }}>
                  <Text style={{ color: "#1A1A1A", fontSize: 24, fontWeight: "700" }}>{c.ch}</Text>
                  <Text style={{ position: "absolute", right: 3, bottom: 1, fontSize: 9, color: "#8A7A5A" }}>{c.p}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {!!msg && <Text style={[st.msg, { marginTop: 6 }]}>{msg}</Text>}

          {myTurn && room.mPhase === "main" && (
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 10 }}>
              {!room.mOutBy && (
                <TouchableOpacity style={[st.primaryBtn, !canOut && { opacity: 0.35 }]} disabled={!canOut} onPress={() => mLayDown(true)}>
                  <Text style={st.primaryText}>あがる!</Text>
                </TouchableOpacity>
              )}
              {!!room.mOutBy && (
                <View style={{ alignItems: "center", width: "100%" }}>
                  <Text style={[st.tiny, { marginBottom: 6, color: leftoverCount > 0 ? C.redSoft : "#7ED491" }]}>
                    {leftoverCount > 0 ? "言葉にできていない札 " + leftoverCount + "枚 → 減点になります" : "すべて言葉にできました!"}
                  </Text>
                  <TouchableOpacity style={st.primaryBtn} onPress={() => mLayDown(false)}><Text style={st.primaryText}>この内容で精算する</Text></TouchableOpacity>
                </View>
              )}
              {!room.mOutBy && mComp.length === 0 && (
                <Text style={[st.tiny, { width: "100%", textAlign: "center", marginTop: 4 }]}>捨てる札をタップ(下の手札)して番を終える</Text>
              )}
            </View>
          )}
          {myTurn && room.mPhase === "main" && !room.mOutBy && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, justifyContent: "center", width: "100%", maxWidth: 420, marginTop: 6 }}>
              {myHand.filter((c) => !mLocked.flatMap((wd) => wd.ids).includes(c.id)).map((c) => (
                <TouchableOpacity key={"d" + c.id} style={[mTileStyle(C, false), { borderStyle: "dashed", borderColor: C.red }]} onPress={() => mDiscard(c.id)}>
                  <Text style={{ color: "#1A1A1A", fontSize: 20 }}>{c.ch}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <ScrollView style={[st.log, { marginTop: 10 }]}>
            {(room.log || []).map((e, i) => (
              <Text key={i} style={{ color: e.kind === "miss" ? C.redSoft : e.kind === "sys" ? C.faint : C.dim, fontSize: 12, lineHeight: 19 }}>
                {maskIfBlocked(e.who, e.text)}
              </Text>
            ))}
          </ScrollView>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- 画面: 対局中 ----------
  return (
    <SafeAreaView style={st.app}>
      <View style={{ flex: 1, padding: 12, alignItems: "center" }}>
        <View style={{ width: "100%", maxWidth: 420, marginBottom: 4 }}>
          {ps.map((p) => (
            <View key={p.id} style={[rowStyle(C, p.id === MY_UID), { paddingVertical: 5, opacity: (room.alive || {})[p.id] ? 1 : 0.4 }]}>
              <Text style={{ color: pcolor(room, p.id), fontSize: 13, fontWeight: "700", width: 84 }} numberOfLines={1}>
                {p.name}{cp && cp.id === p.id ? " ▶" : ""}
              </Text>
              <Text style={{ flex: 1, color: C.faint, fontSize: 11 }} numberOfLines={1}>
                {maskIfBlocked(p.id, (room.lastWords || {})[p.id] || "—")}
              </Text>
              <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700", width: 46, textAlign: "right" }}>{(room.scores || {})[p.id] || 0}</Text>
              <Text style={{ color: ((room.outs || {})[p.id] || 0) <= 1 ? C.redSoft : C.faint, fontSize: 11, width: 34, textAlign: "right" }}>
                残{Math.max(0, (room.outs || {})[p.id] || 0)}
              </Text>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[st.eyebrow, myTurn && { color: C.gold, fontWeight: "700" }]}>
            {myTurn ? "あなたの番" : (cp ? pname(room, cp.id) + " の番…" : "…")}
          </Text>
          <Text style={[st.tiny, { color: remMs < 8000 ? C.red : C.gold }]}>{Math.ceil(remMs / 1000)}秒</Text>
          <TouchableOpacity onPress={() => { setReportOpen(!reportOpen); setReportTarget(null); }}><Text style={st.exitMini}>通報</Text></TouchableOpacity>
          <TouchableOpacity onPress={leave}><Text style={st.exitMini}>抜ける</Text></TouchableOpacity>
        </View>

        {reportPanel}


        <View style={[st.titleCard, { marginTop: 8, marginBottom: 6 }]}>
          <Text style={st.titleKana}>{room.field}</Text>
        </View>
        <View style={st.timerTrack}>
          <View style={[st.timerFill, { width: (remMs / (curSec * 1000)) * 100 + "%", backgroundColor: remMs < 8000 ? C.red : C.gold }]} />
        </View>

        {(() => {
          const a = armedOn(room, MY_UID);
          const badges = [];
          if (room.tailLock) badges.push("お題語尾「" + room.tailLock + "」");
          if (a.taillock) badges.push("語尾指定「" + a.taillock + "」");
          if (a.fourlock) badges.push("四文字以上");
          if (a.crush) badges.push("時間圧縮");
          if ((room.keisho || {})[MY_UID]) badges.push("継承中");
          if (catSet) badges.push("カテゴリ縛り");
          return badges.length ? <Text style={[st.tiny, { color: C.gold, marginTop: 2 }]}>{badges.join(" / ")}</Text> : null;
        })()}
        {hintWords && <Text style={[st.tiny, { color: "#7ED491", marginTop: 2 }]}>チラ見: {hintWords.join(" / ")}</Text>}
        {praise && <Text style={[st.praise, praise.tier === 2 && st.praise2, praise.tier === 3 && st.praise3]}>{praise.t}</Text>}
        {!!msg && <Text style={st.msg}>{msg}</Text>}

        <View style={st.inputRow}>
          <View style={st.kanaField}>
            <Text style={input ? st.kanaText : st.kanaPh}>{input || (myTurn ? "「" + room.field + "」から始まる言葉" : "相手の番です")}</Text>
          </View>
          <TouchableOpacity style={[st.submitBtn, !myTurn && { opacity: 0.4 }]} disabled={!myTurn} onPress={submit}>
            <Text style={st.submitText}>出す</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[st.submitBtn, { backgroundColor: C.line }, !myTurn && { opacity: 0.4 }]} disabled={!myTurn} onPress={() => doPass(false, room.turnStart)}>
            <Text style={st.submitText}>パス</Text>
          </TouchableOpacity>
        </View>

        {myLoadout.length > 0 && (
          <View style={{ width: "100%", maxWidth: 420, marginTop: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={[st.tiny, { color: C.gold }]}>コスト {myCost}/{COST_MAX}</Text>
              {myLoadout.map((id) => {
                const used = ABILITIES[id].once && myOnce[id];
                const can = myTurn && myCost >= ABILITY_COST && !used;
                return (
                  <TouchableOpacity key={id} style={[chipStyle(C), can && { borderColor: C.gold }, !can && { opacity: 0.35 }]} disabled={!can}
                    onPress={() => {
                      if (id === "taillock") setPicker(picker === "taillock" ? null : "taillock");
                      else if (id === "shift") setPicker(picker === "shift" ? null : "shift");
                      else if (id === "gyogae") setPicker(picker === "gyogae" ? null : "gyogae");
                      else useAbil(id);
                    }}>
                    <Text style={{ color: can ? C.gold : C.faint, fontSize: 12 }}>{ABILITIES[id].name}{used ? "(済)" : ""}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {picker === "taillock" && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                {TAILS.slice(0, 24).map((ch) => (
                  <TouchableOpacity key={ch} style={chipStyle(C)} onPress={() => useAbil("taillock", ch)}>
                    <Text style={{ color: C.ink, fontSize: 14 }}>{ch}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {picker === "shift" && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                {sameGyoChars(room.field).map((ch) => (
                  <TouchableOpacity key={ch} style={chipStyle(C)} onPress={() => useAbil("shift", ch)}>
                    <Text style={{ color: C.ink, fontSize: 14 }}>{ch}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {picker === "gyogae" && (
              <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                <TouchableOpacity style={chipStyle(C)} onPress={() => useAbil("gyogae", -1)}><Text style={{ color: C.ink, fontSize: 13 }}>← ひとつ前の行へ</Text></TouchableOpacity>
                <TouchableOpacity style={chipStyle(C)} onPress={() => useAbil("gyogae", 1)}><Text style={{ color: C.ink, fontSize: 13 }}>次の行へ →</Text></TouchableOpacity>
              </View>
            )}
          </View>
        )}

        <KanaBoard
          disabled={!myTurn}
          onChar={(c) => setInput((s) => s + c)}
          onMod={() => setInput((s) => (s ? s.slice(0, -1) + kbCycle(s[s.length - 1]) : s))}
          onModTo={(k) => setInput((s) => (s ? s.slice(0, -1) + modTo(s[s.length - 1], k) : s))}
          onBack={() => setInput((s) => s.slice(0, -1))}
        />

        <ScrollView style={st.log}>
          {(room.log || []).map((e, i) => (
            <Text key={i} style={{ color: e.kind === "miss" ? C.redSoft : e.kind === "sys" ? C.faint : C.dim, fontSize: 12, lineHeight: 19 }}>
              {maskIfBlocked(e.who, e.text)}
            </Text>
          ))}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

// ---- ローカルスタイル(Game.js の st に依存しない部分) ----
const inpStyle = (C) => ({
  width: "100%", maxWidth: 420, backgroundColor: "#182238", borderWidth: 1, borderColor: "#2A3550",
  borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: "#F2EFE6", fontSize: 16,
});
const rowStyle = (C, me) => ({
  flexDirection: "row", alignItems: "center", gap: 8,
  backgroundColor: me ? "#1E2A46" : "#151E33", borderRadius: 10,
  paddingVertical: 9, paddingHorizontal: 12, marginBottom: 5,
  borderWidth: me ? 1.5 : 0, borderColor: "#E8B84B",
});
const kCardStyle = (C) => ({
  width: 46, height: 62, backgroundColor: "#FDFBF4", borderWidth: 2, borderColor: "#C9BFA6",
  borderRadius: 8, alignItems: "center", justifyContent: "center",
});
const mTileStyle = (C, sel) => ({
  width: sel ? 42 : 46, height: sel ? 56 : 62,
  backgroundColor: sel ? "#2E2A14" : "#FDFBF4",
  borderWidth: 2, borderColor: sel ? "#E8B84B" : "#C9BFA6",
  borderRadius: 8, alignItems: "center", justifyContent: "center",
});
const mpileStyle = (C, back) => ({
  width: 60, height: 78, backgroundColor: back ? "#1B2540" : "#FDFBF4",
  borderWidth: 2, borderColor: back ? "#2A3550" : "#C9BFA6",
  borderRadius: 8, alignItems: "center", justifyContent: "center",
});
const chipStyle = (C) => ({
  borderWidth: 1, borderColor: "#3E4C6E", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6,
});
