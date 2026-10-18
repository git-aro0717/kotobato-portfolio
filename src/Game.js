// しりとりバトル / 速別カルタ — Expo (React Native) 移植 v0
// Web版プライベートマッチからの移植。音はハプティクス(振動)で代替。
import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, SafeAreaView, StatusBar, FlatList, Alert,
} from "react-native";
import * as Haptics from "expo-haptics";
import { SND } from "./sounds";
import OnlineGame from "./Online";

const DICT = require("../assets/dict.json");

// ---------- 触覚フィードバック(SE代替) ----------
const hap = (fn) => { try { fn(); } catch (e) {} };
const FX = {
  ok: () => { hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)); SND.play("ok1"); },
  special: () => { hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); SND.play("ok2"); },
  grand: () => { hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); SND.play("ok3"); },
  error: () => { hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)); SND.play("miss"); },
  penalty: () => { hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)); SND.play("penalty"); },
  pass: () => { hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)); SND.play("pass"); },
  draw: () => { hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)); SND.play("draw"); },
  cpu: () => { hap(() => Haptics.selectionAsync()); SND.play("cpu"); },
  select: () => { hap(() => Haptics.selectionAsync()); SND.play("tap"); },
  uno: () => { hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)); SND.play("uno"); },
  win: () => { hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); SND.play("win"); },
  lose: () => { hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)); SND.play("lose"); },
};

// ---------- 文字処理 ----------
const SMALL = { ゃ:"や", ゅ:"ゆ", ょ:"よ", ぁ:"あ", ぃ:"い", ぅ:"う", ぇ:"え", ぉ:"お", っ:"つ" };
const kataToHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const normalize = (s) => kataToHira(s.trim());
const tailChar = (w) => { let i = w.length - 1; while (i > 0 && w[i] === "ー") i--; return SMALL[w[i]] || w[i]; };
const headChar = (w) => SMALL[w[0]] || w[0];
const endsWithN = (w) => tailChar(w) === "ん";
const beforeN = (w) => { const s = w.replace(/ー+$/, ""); let i = s.length - 2; while (i > 0 && s[i] === "ー") i--; const c = s[i]; return SMALL[c] || c; };
const GOJUON_ROWS = [
["あ","い","う","え","お"],["か","き","く","け","こ"],["さ","し","す","せ","そ"],["た","ち","つ","て","と"],
["な","に","ぬ","ね","の"],["は","ひ","ふ","へ","ほ"],["ま","み","む","め","も"],["や","ゆ","よ"],
["ら","り","る","れ","ろ"],["わ"],["が","ぎ","ぐ","げ","ご"],["ざ","じ","ず","ぜ","ぞ"],
["だ","ぢ","づ","で","ど"],["ば","び","ぶ","べ","ぼ"],["ぱ","ぴ","ぷ","ぺ","ぽ"],
];
const shiftDan = (ch, dir) => { const r = GOJUON_ROWS.find((x) => x.includes(ch)); if (!r) return ch; const i = r.indexOf(ch); return r[(i + dir + r.length) % r.length]; };
const shiftGyo = (ch) => { const ri = GOJUON_ROWS.findIndex((x) => x.includes(ch)); if (ri < 0) return ch; const row = GOJUON_ROWS[ri]; const vi = row.indexOf(ch); const nx = GOJUON_ROWS[(ri + 1) % GOJUON_ROWS.length]; return nx[Math.min(vi, nx.length - 1)]; };
const ROWS = { あ:["あ","い","う","え","お"], か:["か","き","く","け","こ"], さ:["さ","し","す","せ","そ"], た:["た","ち","つ","て","と"], な:["な","に","ぬ","ね","の"], は:["は","ひ","ふ","へ","ほ"], ま:["ま","み","む","め","も"], や:["や","ゆ","よ"], ら:["ら","り","る","れ","ろ"] };
const CPU_NAMES = ["壱", "弐", "参", "肆", "伍"];

// ---------- カルタ札 ----------
const SPECIALS = [{ type: "len5", w: 4 }, { type: "len6", w: 3 }, { type: "dan", w: 4 }];
const A_DAN = ["あ","か","さ","た","な","は","ま","や","ら","わ","が","ざ","だ","ば","ぱ"];
const LETTERS = Object.keys(DICT.weights);
const makeDraw = (specialsOn) => {
  const totalS = specialsOn ? SPECIALS.reduce((a, s) => a + s.w, 0) : 0;
  const totalL = LETTERS.reduce((a, c) => a + DICT.weights[c], 0);
  return () => {
    let r = Math.random() * (totalS + totalL);
    if (specialsOn) {
      for (const s of SPECIALS) {
        if (r < s.w) return { type: s.type };
        r -= s.w;
      }
    }
    for (const c of LETTERS) { if (r < DICT.weights[c]) return { type: "letter", ch: c }; r -= DICT.weights[c]; }
    return { type: "letter", ch: "う" };
  };
};
const cardLabel = (c) => c.type === "letter" ? c.ch : c.type === "dan" ? "ア段" : c.type === "len5" ? "5" : "6";
const cardDesc = (c) =>
  c.type === "letter" ? `「${c.ch}」で終わる言葉` :
  c.type === "dan" ? "あ段(あ・か・さ・た…)のどれかで終わる言葉" :
  c.type === "len5" ? "ちょうど5文字(語尾自由)" : "ちょうど6文字(語尾自由)";

// ---------- 能力 ----------
const ABILITIES = {
  shift:    { name: "段シフト",   desc: "自分の頭文字を同じ行の上下に変える" },
  gyogae:   { name: "行がえ",     desc: "相手に渡す文字を隣の行にずらす" },
  keisho:   { name: "継承",       desc: "「ん」語が出せる。相手は前の文字から。1回", once: true },
  fourlock: { name: "四文字縛り", desc: "CPUの次の言葉を4文字以上に" },
  taillock: { name: "語尾指定",   desc: "CPUの次の語尾を指定。1回", once: true },
  crush:    { name: "時間圧縮",   desc: "CPUの思考を削る" },
  relay:    { name: "リレー",     desc: "頭の文字を相手に渡す" },
  hint:     { name: "チラ見",     desc: "候補を3つこっそり見る" },
};
const PICKER_CHARS = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ".split("");
const ABILITY_COST = 4;
const COST_MAX = 8;
const SHIRI_LV = {
  よわい: { smart: 0.15, ab: 0.15, keisho: 0.15, shorty: 0.85, fumble: 0.12 },
  ふつう: { smart: 0.5, ab: 0.4, keisho: 0.4, shorty: 0.3, fumble: 0.03 },
  つよい: { smart: 0.85, ab: 0.6, keisho: 0.55, shorty: 0, fumble: 0 },
};
const KARUTA_DELAY = { よわい: [14000, 26000], ふつう: [8000, 18000], つよい: [5000, 12000] };

// ---------- ひらがなキーボード ----------
const KB_ROWS = [
  ["あ","か","さ","た","な","は","ま","や","ら","わ"],
  ["い","き","し","ち","に","ひ","み","","り",""],
  ["う","く","す","つ","ぬ","ふ","む","ゆ","る","を"],
  ["え","け","せ","て","ね","へ","め","","れ","ん"],
  ["お","こ","そ","と","の","ほ","も","よ","ろ","ー"],
];
const KB_CYCLES = ["かが","きぎ","くぐ","けげ","こご","さざ","しじ","すず","せぜ","そぞ","ただ","ちぢ","てで","とど","はばぱ","ひびぴ","ふぶぷ","へべぺ","ほぼぽ","つづっ","やゃ","ゆゅ","よょ","あぁ","いぃ","うぅ","えぇ","おぉ"];
const kbCycle = (c) => { for (const cy of KB_CYCLES) { const i = cy.indexOf(c); if (i >= 0) return cy[(i + 1) % cy.length]; } return c; };
const MOD_DAKU = { か:"が",き:"ぎ",く:"ぐ",け:"げ",こ:"ご",さ:"ざ",し:"じ",す:"ず",せ:"ぜ",そ:"ぞ",た:"だ",ち:"ぢ",つ:"づ",て:"で",と:"ど",は:"ば",ひ:"び",ふ:"ぶ",へ:"べ",ほ:"ぼ" };
const MOD_HANDAKU = { は:"ぱ",ひ:"ぴ",ふ:"ぷ",へ:"ぺ",ほ:"ぽ" };
const MOD_SMALL = { あ:"ぁ",い:"ぃ",う:"ぅ",え:"ぇ",お:"ぉ",つ:"っ",や:"ゃ",ゆ:"ゅ",よ:"ょ" };
const kbSeion = (c) => { for (const cy of KB_CYCLES) { if (cy.indexOf(c) >= 0) return cy[0]; } return c; };
const modTo = (c, kind) => {
  const b = kbSeion(c);
  const t = kind === "daku" ? MOD_DAKU[b] : kind === "handaku" ? MOD_HANDAKU[b] : MOD_SMALL[b];
  return t || c;
};

// フリック: [タップ, 左, 上, 右, 下]
const FLICK = {
  "あ":["あ","い","う","え","お"], "か":["か","き","く","け","こ"], "さ":["さ","し","す","せ","そ"],
  "た":["た","ち","つ","て","と"], "な":["な","に","ぬ","ね","の"], "は":["は","ひ","ふ","へ","ほ"],
  "ま":["ま","み","む","め","も"], "や":["や","ゆ","ゆ","よ","よ"], "ら":["ら","り","る","れ","ろ"],
  "わ":["わ","を","ん","ー","ー"],
};
let KB_MODE_G = "grid"; // セッション内で記憶

function FlickKey({ base, disabled, onChar }) {
  const [guide, setGuide] = React.useState(false);
  const start = React.useRef({ x: 0, y: 0 });
  const set = FLICK[base];
  return (
    <View
      style={[st.kbKey, st.fkey]}
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={(e) => { start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; setGuide(true); }}
      onResponderTerminate={() => setGuide(false)}
      onResponderRelease={(e) => {
        setGuide(false);
        if (disabled) return;
        const dx = e.nativeEvent.pageX - start.current.x;
        const dy = e.nativeEvent.pageY - start.current.y;
        let ch;
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) ch = set[0];
        else if (Math.abs(dx) >= Math.abs(dy)) ch = dx < 0 ? set[1] : set[3];
        else ch = dy < 0 ? set[2] : set[4];
        if (ch) { SND.play("tap"); onChar(ch); }
      }}
    >
      <Text style={[st.kbKeyText, { fontSize: 22 }]}>{base}</Text>
      {guide && (
        <View style={st.fpop} pointerEvents="none">
          <View style={st.fpopRow}><View style={st.fcell} /><View style={[st.fcell, st.fon]}><Text style={st.fch}>{set[2]}</Text></View><View style={st.fcell} /></View>
          <View style={st.fpopRow}><View style={[st.fcell, st.fon]}><Text style={st.fch}>{set[1]}</Text></View><View style={[st.fcell, st.fon, st.fc]}><Text style={[st.fch, { color: "#10182B" }]}>{set[0]}</Text></View><View style={[st.fcell, st.fon]}><Text style={st.fch}>{set[3]}</Text></View></View>
          <View style={st.fpopRow}><View style={st.fcell} /><View style={[st.fcell, st.fon]}><Text style={st.fch}>{set[4]}</Text></View><View style={st.fcell} /></View>
        </View>
      )}
    </View>
  );
}


// ================= あそびかた(チュートリアル) =================
const HOWTO_SEEN = {};
const stepBadge = { width: 26, height: 26, borderRadius: 13, backgroundColor: "#E8B84B", alignItems: "center", justifyContent: "center" };
const stepBadgeText = { color: "#10182B", fontSize: 14, fontWeight: "800" };
const howtoBtn = { marginLeft: "auto", borderWidth: 1, borderColor: "#3E4C6E", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 };
const howtoBtnText = { color: "#9FB3D9", fontSize: 12 };
const HOWTO = {
  shiriSet: {
    title: "通常しりとり",
    lead: "場の文字から始まる言葉を出して点を稼ぐ、1対1のしりとり勝負。",
    steps: [
      ["場の文字を見る", "画面中央の札の文字が「お題」。その文字から始まる言葉を出します。"],
      ["言葉を入力して「出す」", "キーボードで入力。長い言葉ほど高得点(文字数=得点)。8文字以上を出すと特別な演出が出ます。"],
      ["先に目標点を取れば勝ち", "設定した先取点(初期50点)に届いた方の勝ち。ただし相手の「最終反撃」を凌ぐ必要があります。"],
      ["「ん」で終わると残機が減る", "出せない時は「パス」。残機がゼロになると負けです。"],
    ],
    tips: [
      "キーボードは右上の「⇄」で五十音とフリック入力を切替できます。",
      "「゛゜小」キーは、左フリックで濁点・上で半濁点・右で小文字になります。",
      "設定で能力やカテゴリ縛りを足すと、対戦の駆け引きが濃くなります。",
    ],
  },
  karutaSet: {
    title: "速別カルタ",
    lead: "配られた手札を場に合わせて出し切る、最大6人のスピード勝負。",
    steps: [
      ["まず手札を1枚選ぶ", "手札は「言葉の条件」が書かれた札。選ぶと、その条件が画面に出ます。"],
      ["条件に合う言葉を出す", "場の文字から始まり、選んだ札の条件も満たす言葉を入力して「出す」。使えた札は手札から消えます。"],
      ["出せなければ「引く」", "手札が1枚増えて手番が終わります。無理せず引くのも作戦。"],
      ["先に手札を使い切れば1位", "終了時は、残り枚数の少ない順に順位がつきます。同数なら得点(出した言葉の文字数合計)で決着。"],
    ],
    tips: [
      "残り1枚になると「リーチ!」。誰かが上がると、その時点で全員の順位が確定します。",
      "「速攻」設定にすると手番がなくなり、全員同時の早い者勝ちになります。",
    ],
  },
  mojifuda: {
    title: "文字札(β)",
    lead: "文字の札を組み合わせて言葉を作る、AIとの5ラウンド対局。",
    steps: [
      ["山札か捨て札から1枚引く", "手番の最初に必ず1枚引きます。捨て札は相手が捨てた札。"],
      ["手札をタップして言葉を組む", "2枚以上で言葉になればOK。組み立て中の札はタップで濁点・半濁点・小文字に変化します(か→が、つ→づ→っ)。"],
      ["「確定」で言葉を固定", "1手番で複数の言葉を作れます。間違えたら固定した言葉をタップで解除。"],
      ["あがる or 1枚捨てる", "1枚残して全部を言葉にできたら「あがる!」。全札を言葉にすると「完全あがり」。無理なら1枚捨てて手番を渡します。"],
    ],
    tips: [
      "言葉に使った札の点が加点、余った札は減点。欲張るほど リスク が上がるチキンレースです。",
      "そのラウンドで最も長い言葉を作ると +10点のボーナス。",
      "手札は3枚→7枚と増えていきます。合計点で勝負。",
    ],
  },
};

function FlickModKey({ disabled, onMod, onModTo }) {
  const [guide, setGuide] = React.useState(false);
  const start = React.useRef({ x: 0, y: 0 });
  return (
    <View
      style={[st.kbKey, st.fkey]}
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={(e) => { start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; setGuide(true); }}
      onResponderTerminate={() => setGuide(false)}
      onResponderRelease={(e) => {
        setGuide(false);
        if (disabled) return;
        const dx = e.nativeEvent.pageX - start.current.x;
        const dy = e.nativeEvent.pageY - start.current.y;
        SND.play("tap");
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { onMod(); return; }
        if (Math.abs(dx) >= Math.abs(dy)) { if (dx < 0) onModTo("daku"); else onModTo("small"); }
        else if (dy < 0) onModTo("handaku");
        else onMod();
      }}
    >
      <Text style={[st.kbKeyText, { fontSize: 16 }]}>゛゜小</Text>
      {guide && (
        <View style={st.fpop} pointerEvents="none">
          <View style={st.fpopRow}><View style={st.fcell} /><View style={[st.fcell, st.fon]}><Text style={st.fch}>゜</Text></View><View style={st.fcell} /></View>
          <View style={st.fpopRow}><View style={[st.fcell, st.fon]}><Text style={st.fch}>゛</Text></View><View style={[st.fcell, st.fon, st.fc]}><Text style={[st.fch, { fontSize: 13 }]}>巡回</Text></View><View style={[st.fcell, st.fon]}><Text style={st.fch}>小</Text></View></View>
          <View style={st.fpopRow}><View style={st.fcell} /><View style={st.fcell} /><View style={st.fcell} /></View>
        </View>
      )}
    </View>
  );
}

function KanaBoard({ onChar, onMod, onModTo, onBack, disabled }) {
  const [mode, setMode] = React.useState(KB_MODE_G);
  const flip = () => { const m = mode === "flick" ? "grid" : "flick"; KB_MODE_G = m; setMode(m); SND.play("tap"); };
  const toggle = (
    <View style={{ flexDirection: "row", justifyContent: "flex-end", width: "100%" }}>
      <TouchableOpacity onPress={flip} style={st.kbToggle}>
        <Text style={{ color: C.dim, fontSize: 12 }}>⇄ {mode === "flick" ? "五十音キーボードへ" : "フリック入力へ"}</Text>
      </TouchableOpacity>
    </View>
  );
  if (mode === "flick") {
    const F = (b) => <FlickKey key={b} base={b} disabled={disabled} onChar={onChar} />;
    return (
      <View style={[st.kb, disabled && { opacity: 0.45 }]}>
        {toggle}
        <View style={st.kbRow}>{F("あ")}{F("か")}{F("さ")}</View>
        <View style={st.kbRow}>{F("た")}{F("な")}{F("は")}</View>
        <View style={st.kbRow}>{F("ま")}{F("や")}{F("ら")}</View>
        <View style={st.kbRow}>
          <FlickModKey disabled={disabled} onMod={onMod} onModTo={onModTo || ((k) => onMod())} />
          {F("わ")}
          <TouchableOpacity style={[st.kbKey, st.fkey]} disabled={disabled} onPress={() => { SND.play("tap"); onBack(); }}>
            <Text style={[st.kbKeyText, { fontSize: 15, color: C.dim }]}>⌫</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
  return (
    <View style={[st.kb, disabled && { opacity: 0.45 }]}>
      {toggle}
      {KB_ROWS.map((row, ri) => (
        <View key={ri} style={st.kbRow}>
          {row.map((c, ci) => c ? (
            <TouchableOpacity key={ci} style={st.kbKey} disabled={disabled} onPress={() => { SND.play("tap"); onChar(c); }}>
              <Text style={st.kbKeyText}>{c}</Text>
            </TouchableOpacity>
          ) : <View key={ci} style={[st.kbKey, { opacity: 0 }]} />)}
        </View>
      ))}
      <View style={st.kbRow}>
        <TouchableOpacity style={[st.kbKey, { flex: 2 }]} disabled={disabled} onPress={() => { SND.play("tap"); onMod(); }}>
          <Text style={[st.kbKeyText, { fontSize: 16 }]}>゛゜小</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[st.kbKey, { flex: 3 }]} disabled={disabled} onPress={() => { SND.play("tap"); onBack(); }}>
          <Text style={[st.kbKeyText, { fontSize: 15, color: C.dim }]}>⌫ けす</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ---------- 共通UI部品 ----------
const C = {
  bg: "#10182B", panel: "#1C2740", panel2: "#141E36", line: "#2A3550",
  ink: "#F2EFE6", dim: "#9FB3D9", faint: "#5F7096",
  gold: "#E8B84B", red: "#B3261E", redSoft: "#E8735C", card: "#F7F3E8",
};
const Chip = ({ on, label, onPress }) => (
  <TouchableOpacity style={[st.chip, on && st.chipOn]} onPress={() => { FX.select(); onPress(); }}>
    <Text style={[st.chipText, on && { color: C.ink }]}>{label}</Text>
  </TouchableOpacity>
);
const confirmExit = (onExit) => Alert.alert("対戦を抜ける", "この試合を放棄します。よろしい?", [
  { text: "つづける", style: "cancel" },
  { text: "抜ける", style: "destructive", onPress: onExit },
]);

const Karuta = ({ ch, alert }) => (
  <View style={[st.karuta, alert && { borderWidth: 2, borderColor: C.red }]}>
    <View style={st.karutaCorner} />
    <Text style={st.karutaChar}>{ch}</Text>
  </View>
);

// ============================================================
export default function Game() {
  const dict = useMemo(() => {
    const byHead = new Map(); const kanaSet = new Set(); const display = new Map();
    const parse = (lines, cpuVocab) => {
      for (const line of lines) {
        const sep = line.indexOf("|");
        const k = sep < 0 ? line : line.slice(0, sep);
        const d = sep < 0 ? line : line.slice(sep + 1);
        if (kanaSet.has(k)) continue;
        kanaSet.add(k);
        if (d !== k) display.set(k, d);
        if (cpuVocab) { const h = headChar(k); if (!byHead.has(h)) byHead.set(h, []); byHead.get(h).push(k); }
      }
    };
    parse(DICT.common, true);
    parse(DICT.extra, false);
    const cats = new Map();
    for (const [name, lines] of Object.entries(DICT.cats)) {
      const arr = [];
      for (const line of lines) {
        const sep = line.indexOf("|");
        const k = sep < 0 ? line : line.slice(0, sep);
        arr.push(k);
        if (sep >= 0 && !display.has(k)) display.set(k, line.slice(sep + 1));
      }
      cats.set(name, arr);
    }
    const safeStarts = [...byHead.entries()].filter(([c, a]) => a.length >= 1 && c !== "ん").map(([c]) => c);
    const tailCounts = new Map();
    for (const arr of byHead.values()) for (const w of arr) { const t = tailChar(w); if (t !== "ん") tailCounts.set(t, (tailCounts.get(t) || 0) + 1); }
    const viableTails = [...tailCounts.entries()].filter(([, n]) => n >= 1).map(([c]) => c);
    return { byHead, kanaSet, display, safeStarts, cats, viableTails };
  }, []);

  const [screen, setScreen] = useState("lobby");
  const [howtoFor, setHowtoFor] = useState("shiriSet");
  const openMode = (target) => {
    if (!HOWTO_SEEN[target]) { HOWTO_SEEN[target] = true; setHowtoFor(target); setScreen("howto"); }
    else setScreen(target);
  };
  const [sndOn, setSndOn] = useState(true);
  useEffect(() => { SND.init(); }, []);
  const [shiriCfg, setShiriCfg] = useState({ win: 50, outs: 3, sec: 20, cpu: "ふつう", abilities: 3, category: false, tailquiz: false, hintOn: false });
  const [karutaCfg, setKarutaCfg] = useState({ realtime: false, cpus: 4, level: "ふつう", hand: 5, specials: true, minLen: 3 });

  if (screen === "about") return (
    <SafeAreaView style={st.app}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <View style={st.setHead}>
          <TouchableOpacity style={st.backBtn} onPress={() => setScreen("lobby")}><Text style={st.backText}>←</Text></TouchableOpacity>
          <Text style={st.h2}>「ことばと!」について</Text>
        </View>
        <Text style={[st.modeName, { marginTop: 12 }]}>辞書データ</Text>
        <Text style={[st.sub, { textAlign: "left", lineHeight: 22 }]}>本アプリは JMdict / JMnedict 辞書ファイルを使用しています。これらのファイルは Electronic Dictionary Research and Development Group (EDRDG) の所有物であり、同グループのライセンス(Creative Commons Attribution-ShareAlike 4.0)に従って使用しています。www.edrdg.org</Text>
        <Text style={[st.modeName, { marginTop: 16 }]}>プレイデータ</Text>
        <Text style={[st.sub, { textAlign: "left", lineHeight: 22 }]}>このアプリの対局はすべて端末内で完結し、個人情報の収集や外部送信は行いません。</Text>
        <Text style={[st.modeName, { marginTop: 16 }]}>ことばが通らない?</Text>
        <Text style={[st.sub, { textAlign: "left", lineHeight: 22 }]}>実在する言葉が「辞書にない」と弾かれた場合は、ストアのレビュー等で教えてください。辞書は継続的に更新されます。</Text>
      </ScrollView>
    </SafeAreaView>
  );

  if (screen === "lobby") return (
    <SafeAreaView style={st.app}>
      <StatusBar barStyle="light-content" />
      <View style={st.center}>
        <View style={st.titleCard}><Text style={st.titleKana}>言</Text></View>
        <Text style={st.h1}>ことばと!</Text>
        <Text style={st.sub}>しりとり×カルタ ことば対戦</Text>
        <TouchableOpacity style={st.modeBtn} onPress={() => { FX.select(); openMode("shiriSet"); }}>
          <Text style={st.modeName}>通常しりとり</Text>
          <Text style={st.modeDesc}>1vs1。文字数=得点、能力・縛りを自由設定</Text>
        </TouchableOpacity>
        <TouchableOpacity style={st.modeBtn} onPress={() => { FX.select(); openMode("karutaSet"); }}>
          <Text style={st.modeName}>速別カルタ</Text>
          <Text style={st.modeDesc}>最大6人。手札の文字で言葉を作り、先に使い切る</Text>
        </TouchableOpacity>
        <TouchableOpacity style={st.modeBtn} onPress={() => { FX.select(); openMode("mojifuda"); }}>
          <Text style={st.modeName}>文字札(β)</Text>
          <Text style={st.modeDesc}>札で言葉を組むカードゲーム。AIと5ラウンド勝負</Text>
        </TouchableOpacity>
        <TouchableOpacity style={st.modeBtn} onPress={() => { FX.select(); setScreen("online"); }}>
          <Text style={st.modeName}>オンライン対戦(β)</Text>
          <Text style={st.modeDesc}>合言葉で部屋を作って友達と対戦。2〜6人・しりとり</Text>
        </TouchableOpacity>
        <TouchableOpacity style={st.modeBtn} onPress={() => { FX.select(); setScreen("dict"); }}>
          <Text style={st.modeName}>ことば辞書</Text>
          <Text style={st.modeDesc}>15カテゴリの言葉を眺める。「ん」地雷は赤表示</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Text style={st.sub}>音</Text>
          <Chip on={sndOn} label="ON" onPress={() => { setSndOn(true); SND.setOn(true); }} />
          <Chip on={!sndOn} label="OFF" onPress={() => { setSndOn(false); SND.setOn(false); }} />
        </View>
        <TouchableOpacity onPress={() => setScreen("about")}>
          <Text style={[st.sub, { textDecorationLine: "underline", fontSize: 11 }]}>辞書・利用情報について(EDRDG表記)</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  if (screen === "howto") {
    const h = HOWTO[howtoFor] || HOWTO.shiriSet;
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <View style={st.setHead}>
            <TouchableOpacity style={st.backBtn} onPress={() => setScreen("lobby")}><Text style={st.backText}>←</Text></TouchableOpacity>
            <Text style={st.h2}>{h.title} — あそびかた</Text>
          </View>
          <Text style={[st.sub, { textAlign: "left", marginBottom: 14 }]}>{h.lead}</Text>
          {h.steps.map((s, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10, marginBottom: 14, width: "100%" }}>
              <View style={stepBadge}><Text style={stepBadgeText}>{i + 1}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontSize: 15, fontWeight: "700", marginBottom: 2 }}>{s[0]}</Text>
                <Text style={{ color: C.dim, fontSize: 13, lineHeight: 20 }}>{s[1]}</Text>
              </View>
            </View>
          ))}
          <View style={{ backgroundColor: C.panel2, borderRadius: 11, padding: 12, marginTop: 4, marginBottom: 16 }}>
            <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700", marginBottom: 6 }}>コツ</Text>
            {h.tips.map((t, i) => (
              <Text key={i} style={{ color: C.dim, fontSize: 12.5, lineHeight: 20, marginBottom: 3 }}>・{t}</Text>
            ))}
          </View>
          <TouchableOpacity style={[st.primaryBtn, { alignSelf: "center" }]} onPress={() => { FX.select(); setScreen(howtoFor); }}>
            <Text style={st.primaryText}>はじめる</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (screen === "shiriSet") return (
    <SafeAreaView style={st.app}>
      <ScrollView contentContainerStyle={{ padding: 14, alignItems: "center" }}>
        <View style={st.setHead}>
          <TouchableOpacity style={st.backBtn} onPress={() => setScreen("lobby")}><Text style={st.backText}>←</Text></TouchableOpacity>
          <Text style={st.h2}>通常しりとり — 設定</Text>
          <TouchableOpacity style={howtoBtn} onPress={() => { SND.play("tap"); setHowtoFor("shiriSet"); setScreen("howto"); }}>
            <Text style={howtoBtnText}>あそびかた</Text>
          </TouchableOpacity>
        </View>
        <SetRow label="先取点">{[30, 50, 70].map((v) => <Chip key={v} on={shiriCfg.win === v} label={`${v}点`} onPress={() => setShiriCfg({ ...shiriCfg, win: v })} />)}</SetRow>
        <SetRow label="残機">{[["∞", null], ["5", 5], ["3", 3], ["1", 1]].map(([l, v]) => <Chip key={l} on={shiriCfg.outs === v} label={l} onPress={() => setShiriCfg({ ...shiriCfg, outs: v })} />)}</SetRow>
        <SetRow label="制限時間">{[10, 15, 20, 30].map((v) => <Chip key={v} on={shiriCfg.sec === v} label={`${v}秒`} onPress={() => setShiriCfg({ ...shiriCfg, sec: v })} />)}</SetRow>
        <SetRow label="CPU難易度">{["よわい", "ふつう", "つよい"].map((v) => <Chip key={v} on={shiriCfg.cpu === v} label={v} onPress={() => setShiriCfg({ ...shiriCfg, cpu: v })} />)}</SetRow>
        <SetRow label="能力の数">{[0, 1, 2, 3].map((v) => <Chip key={v} on={shiriCfg.abilities === v} label={v === 0 ? "なし" : `${v}つ`} onPress={() => setShiriCfg({ ...shiriCfg, abilities: v })} />)}</SetRow>
        <SetRow label="カテゴリ縛り">{[["なし", false], ["10種抽選", true]].map(([l, v]) => <Chip key={l} on={shiriCfg.category === v} label={l} onPress={() => setShiriCfg({ ...shiriCfg, category: v })} />)}</SetRow>
        <SetRow label="語尾お題">{[["なし", false], ["5手ごと", true]].map(([l, v]) => <Chip key={l} on={shiriCfg.tailquiz === v} label={l} onPress={() => setShiriCfg({ ...shiriCfg, tailquiz: v })} />)}</SetRow>
        <SetRow label="ヒント">{[["なし", false], ["常時", true]].map(([l, v]) => <Chip key={l} on={shiriCfg.hintOn === v} label={l} onPress={() => setShiriCfg({ ...shiriCfg, hintOn: v })} />)}</SetRow>
        <Text style={[st.tiny, { marginBottom: 8 }]}>先攻はあなた。得点勝ちには相手の「最終反撃」を凌ぐ必要あり(同点はサドンデス)</Text>
        <TouchableOpacity style={st.primaryBtn} onPress={() => { FX.select(); setScreen("shiriPlay"); }}>
          <Text style={st.primaryText}>この設定で対局</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );

  if (screen === "karutaSet") return (
    <SafeAreaView style={st.app}>
      <ScrollView contentContainerStyle={{ padding: 14, alignItems: "center" }}>
        <View style={st.setHead}>
          <TouchableOpacity style={st.backBtn} onPress={() => setScreen("lobby")}><Text style={st.backText}>←</Text></TouchableOpacity>
          <Text style={st.h2}>速別カルタ — 設定</Text>
          <TouchableOpacity style={howtoBtn} onPress={() => { SND.play("tap"); setHowtoFor("karutaSet"); setScreen("howto"); }}>
            <Text style={howtoBtnText}>あそびかた</Text>
          </TouchableOpacity>
        </View>
        <SetRow label="進行">{[["ターン制", false], ["速攻", true]].map(([l, v]) => <Chip key={l} on={karutaCfg.realtime === v} label={l} onPress={() => setKarutaCfg({ ...karutaCfg, realtime: v, hand: 5 })} />)}</SetRow>
        <SetRow label="CPU人数">{[1, 2, 3, 4, 5].map((v) => <Chip key={v} on={karutaCfg.cpus === v} label={`${v}`} onPress={() => setKarutaCfg({ ...karutaCfg, cpus: v })} />)}</SetRow>
        <SetRow label="CPU難易度">{["よわい", "ふつう", "つよい"].map((v) => <Chip key={v} on={karutaCfg.level === v} label={v} onPress={() => setKarutaCfg({ ...karutaCfg, level: v })} />)}</SetRow>
        <SetRow label={karutaCfg.realtime ? "手札" : "手札(基本)"}>{(karutaCfg.realtime ? [5, 7, 10] : [4, 5, 6]).map((v) => <Chip key={v} on={karutaCfg.hand === v} label={`${v}枚`} onPress={() => setKarutaCfg({ ...karutaCfg, hand: v })} />)}</SetRow>
        {!karutaCfg.realtime && <Text style={[st.tiny, { marginBottom: 8 }]}>ターン制は手番が早いほど手札が多い(2人: 先手+1 / 4人: 1・2番+1 / 6人: 1・2番+2、3・4番+1 など)</Text>}
        <SetRow label="特殊札">{[["あり", true], ["なし", false]].map(([l, v]) => <Chip key={l} on={karutaCfg.specials === v} label={l} onPress={() => setKarutaCfg({ ...karutaCfg, specials: v })} />)}</SetRow>
        <SetRow label="最短文字数">{[3, 4].map((v) => <Chip key={v} on={karutaCfg.minLen === v} label={`${v}文字`} onPress={() => setKarutaCfg({ ...karutaCfg, minLen: v })} />)}</SetRow>
        <TouchableOpacity style={st.primaryBtn} onPress={() => { FX.select(); setScreen("karutaPlay"); }}>
          <Text style={st.primaryText}>この設定で対局</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );

  if (screen === "online") return (
    <OnlineGame
      dict={dict}
      onExit={() => setScreen("lobby")}
      ui={{ C, st, FX, KanaBoard, normalize, headChar, tailChar, endsWithN, kbCycle, modTo }}
    />
  );
  if (screen === "mojifuda") return <MojifudaGame dict={dict} onExit={() => setScreen("lobby")} onHowto={() => { setHowtoFor("mojifuda"); setScreen("howto"); }} />;
  if (screen === "dict") return <DictViewer dict={dict} onExit={() => setScreen("lobby")} />;
  if (screen === "shiriPlay") return <ShiriBattle dict={dict} cfg={shiriCfg} onExit={() => setScreen("shiriSet")} />;
  return <KarutaGame dict={dict} cfg={karutaCfg} onExit={() => setScreen("karutaSet")} />;
}

const SetRow = ({ label, children }) => (
  <View style={st.setRow}>
    <Text style={st.setLabel}>{label}</Text>
    <View style={st.setChips}>{children}</View>
  </View>
);

// ============================================================
// 通常しりとり
// ============================================================
function ShiriBattle({ dict, cfg, onExit }) {
  const LV = SHIRI_LV[cfg.cpu];
  const [phase, setPhase] = useState(cfg.abilities > 0 ? "select" : "boot");
  const [loadout, setLoadout] = useState([]);
  const [turn, setTurn] = useState("player");
  const [req, setReq] = useState("し");
  const [used, setUsed] = useState(() => new Set());
  const [pScore, setPScore] = useState(0);
  const [cScore, setCScore] = useState(0);
  const [pOuts, setPOuts] = useState(cfg.outs);
  const [cOuts, setCOuts] = useState(cfg.outs);
  const [cost, setCost] = useState(2);
  const [cpuCost, setCpuCost] = useState(2);
  const [cpuLoadout, setCpuLoadout] = useState([]);
  const [onceUsed, setOnceUsed] = useState({});
  const [cpuOnce, setCpuOnce] = useState({});
  const [armed, setArmed] = useState({});
  const [cpuArmed, setCpuArmed] = useState({});
  const [streak, setStreak] = useState(0);
  const [input, setInput] = useState("");
  const [timeLeft, setTimeLeft] = useState(cfg.sec);
  const [turnSec, setTurnSec] = useState(cfg.sec);
  const [log, setLog] = useState([]);
  const [msg, setMsg] = useState("");
  const [flash, setFlash] = useState(false);
  const [winner, setWinner] = useState(null);
  const [hintWords, setHintWords] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(null);
  const [tailLock, setTailLock] = useState(null);
  const [praise, setPraise] = useState(null);
  const [lastWords, setLastWords] = useState({});
  const [activeCats, setActiveCats] = useState([]);
  const matchRef = useRef(null);
  const wordCountRef = useRef(0);
  const bootRef = useRef(false);
  const timerRef = useRef(null);
  const duelRef = useRef(false);

  const pushLog = (e) => setLog((l) => [e, ...l].slice(0, 40));
  const arm = (k, v = true) => setArmed((a) => ({ ...a, [k]: v }));
  const disarmAll = (keys) => setArmed((a) => { const b = { ...a }; keys.forEach((k) => delete b[k]); return b; });
  const canPay = cost >= ABILITY_COST;
  const payCost = () => setCost((c) => c - ABILITY_COST);
  const gainCost = (ps, cs) => setCost((c) => Math.min(COST_MAX, c + (ps < cs ? 2 : 1)));
  const loseOut = (mine) => (mine ? setPOuts : setCOuts)((o) => (cfg.outs === null ? o : o - 1));

  const randomStart = () => { const ss = matchRef.current ? matchRef.current.safeStarts : dict.safeStarts; return ss[Math.floor(Math.random() * ss.length)]; };
  const rollTail = () => setTailLock((prev) => {
    const pool = dict.viableTails.filter((c) => c !== prev);
    const t = pool[Math.floor(Math.random() * pool.length)];
    pushLog({ who: "sys", text: `お題語尾が「${t}」に変わった!` });
    return t;
  });
  const countWord = () => { if (!cfg.tailquiz) return; wordCountRef.current += 1; if (wordCountRef.current % 5 === 0) rollTail(); };

  const candidates = (prefix, usedSet, opts = {}) => {
    const bh = matchRef.current ? matchRef.current.byHead : dict.byHead;
    let pool = (bh.get(prefix) || []).filter((w) => !usedSet.has(w));
    if (!opts.allowN) pool = pool.filter((w) => !endsWithN(w));
    if (opts.minLen) pool = pool.filter((w) => w.length >= opts.minLen);
    if (opts.tailIs) pool = pool.filter((w) => tailChar(w) === opts.tailIs);
    return pool;
  };
  const validSet = () => (matchRef.current ? matchRef.current.set : dict.kanaSet);

  const start = () => {
    if (cfg.category) {
      const names = [...dict.cats.keys()].sort(() => Math.random() - 0.5).slice(0, 10);
      const set = new Set();
      for (const n of names) for (const w of dict.cats.get(n)) set.add(w);
      const byHead = new Map();
      for (const w of set) { const h = headChar(w); if (!byHead.has(h)) byHead.set(h, []); byHead.get(h).push(w); }
      let safeStarts = [...byHead.entries()].filter(([c, a]) => a.length >= 25 && c !== "ん").map(([c]) => c);
      if (!safeStarts.length) safeStarts = [...byHead.keys()].filter((c) => c !== "ん");
      matchRef.current = { set, byHead, safeStarts };
      setActiveCats(names);
    } else { matchRef.current = null; setActiveCats([]); }
    setPhase("playing"); setTurn("player");
    setReq(randomStart());
    setUsed(new Set()); setPScore(0); setCScore(0); setCost(2); setCpuCost(2);
    setPOuts(cfg.outs); setCOuts(cfg.outs); setStreak(0);
    setOnceUsed({}); setCpuOnce({}); setArmed({}); setCpuArmed({});
    setLog([]); setMsg(""); setWinner(null); setHintWords(null); setPickerOpen(null); setInput("");
    setLastWords({}); duelRef.current = false;
    setTurnSec(cfg.sec);
    wordCountRef.current = 0;
    setTailLock(cfg.tailquiz ? dict.viableTails[Math.floor(Math.random() * dict.viableTails.length)] : null);
    const ids = ["shift", "keisho", "fourlock", "taillock", "crush", "gyogae"];
    setCpuLoadout(ids.sort(() => Math.random() - 0.5).slice(0, cfg.abilities));
  };
  useEffect(() => { if (phase === "boot" && !bootRef.current) { bootRef.current = true; start(); } // eslint-disable-next-line
  }, [phase]);

  useEffect(() => {
    if (phase !== "playing" || turn !== "player") return;
    setTimeLeft(turnSec);
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) { clearInterval(timerRef.current); onMiss("時間切れ"); return 0; }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line
  }, [phase, turn, turnSec]);

  useEffect(() => {
    SND.bgm(phase === "playing");
    return () => SND.bgm(false);
    // eslint-disable-next-line
  }, [phase]);

  useEffect(() => {
    if (phase !== "playing") return;
    if (cfg.outs !== null && cOuts <= 0) { setWinner("player"); setPhase("over"); FX.win(); return; }
    if (cfg.outs !== null && pOuts <= 0) { setWinner("cpu"); setPhase("over"); FX.lose(); return; }
    // 最終反撃権: 得点勝負の判定は両者が同数の手番を終えた瞬間のみ(先攻=あなた)
    if (turn === "player" && (pScore >= cfg.win || cScore >= cfg.win)) {
      if (pScore > cScore) { setWinner("player"); setPhase("over"); FX.win(); }
      else if (cScore > pScore) { setWinner("cpu"); setPhase("over"); FX.lose(); }
      else if (!duelRef.current) { duelRef.current = true; pushLog({ who: "sys", text: "同点! サドンデス — 次にリードした方の勝ち" }); }
    }
    // eslint-disable-next-line
  }, [pScore, cScore, pOuts, cOuts, phase, turn]);

  const resetRound = (reason) => { const nr = randomStart(); setMsg(`${reason} → 「${nr}」から再開`); setReq(nr); setHintWords(null); };
  const onMiss = (label) => {
    label === "パス" ? FX.pass() : FX.penalty();
    loseOut(true); setStreak(0);
    pushLog({ who: "sys", text: `${label} — アウト!` });
    setCpuArmed({}); setTurnSec(cfg.sec); setInput("");
    resetRound(label); setTurn("cpu");
  };

  const submit = () => {
    if (phase !== "playing" || turn !== "player") return;
    const w = normalize(input);
    if (!w) return;
    if (headChar(w) !== req) return reject(`「${req}」で始まる言葉じゃない`);
    if (!validSet().has(w)) return reject(cfg.category && dict.kanaSet.has(w) ? "今回のカテゴリにない言葉" : "辞書にない言葉");
    if (used.has(w)) return reject("すでに使われた言葉");
    if (cpuArmed.fourlock && w.length < 4) return reject("【四文字縛り】4文字以上で!");
    const effTail = cpuArmed.taillock || tailLock;
    const isN = endsWithN(w);
    if (effTail && !isN && tailChar(w) !== effTail) return reject(`語尾「${effTail}」で終わる言葉!`);

    clearInterval(timerRef.current);
    const disp = dict.display.get(w);
    const shown = disp ? `${disp}(${w})` : w;
    if (isN && !armed.keisho) {
      FX.penalty(); setUsed((u) => new Set(u).add(w)); loseOut(true); setStreak(0);
      pushLog({ who: "p", text: `${shown} …「ん」! アウト!` });
      setLastWords((lw) => ({ ...lw, p: shown }));
      setInput(""); setCpuArmed({}); setTurnSec(cfg.sec);
      resetRound("「ん」事故"); setTurn("cpu");
      return;
    }
    const pts = w.length;
    let praiseText, tier;
    if (pts >= 8) { FX.grand(); praiseText = "やんごとなき一手…!"; tier = 3; }
    else if (pts >= 5) { FX.special(); praiseText = "お見事!"; tier = 2; }
    else { FX.ok(); praiseText = "良し"; tier = 1; }
    setPraise({ t: praiseText, tier });
    setTimeout(() => setPraise(null), 1200);
    setUsed((u) => new Set(u).add(w));
    const ns = streak + 1; setStreak(ns);
    let bonus = 0;
    if (ns % 5 === 0) { bonus = 3; pushLog({ who: "sys", text: `連続${ns}語ノーミス! +3点` }); }
    const newP = pScore + pts + bonus;
    setPScore(newP); gainCost(newP, cScore);
    setLastWords((lw) => ({ ...lw, p: shown }));
    if (newP >= cfg.win && cScore < cfg.win) pushLog({ who: "sys", text: "先取点到達! 相手の最終反撃を凌げば勝ち" });
    setInput(""); setMsg(""); setHintWords(null);
    let next;
    if (isN && armed.keisho) { next = beforeN(w); pushLog({ who: "p", text: `${shown} +${pts}点 【継承】相手は「${next}」` }); }
    else if (armed.relay) { next = headChar(w); pushLog({ who: "p", text: `${shown} +${pts}点 【リレー】「${next}」を渡す` }); }
    else { next = tailChar(w); pushLog({ who: "p", text: `${shown} +${pts}点` }); }
    if (armed.gyogae) { const sh = shiftGyo(next); pushLog({ who: "sys", text: `【行がえ】「${next}」→「${sh}」` }); next = sh; }
    disarmAll(["keisho", "relay", "gyogae"]);
    setCpuArmed({}); setTurnSec(cfg.sec);
    countWord();
    setReq(next); setTurn("cpu");
  };
  const passTurn = () => { if (phase !== "playing" || turn !== "player") return; clearInterval(timerRef.current); onMiss("パス"); };
  const reject = (r) => { FX.error(); setMsg(r); setFlash(true); setTimeout(() => setFlash(false), 400); };

  useEffect(() => {
    if (phase !== "playing" || turn !== "cpu") return;
    const t = setTimeout(() => {
      let myReq = req;
      let myCost = cpuCost;
      const myOnce = { ...cpuOnce };
      const has = (id) => cpuLoadout.includes(id);
      const mbh = matchRef.current ? matchRef.current.byHead : dict.byHead;
      const unusedCount = (h) => (mbh.get(h) || []).filter((x) => !used.has(x) && !endsWithN(x)).length;
      const opts = {};
      if (armed.fourlock) opts.minLen = 4;
      if (armed.taillock || tailLock) opts.tailIs = armed.taillock || tailLock;
      let pool = candidates(myReq, used, opts);
      if (pool.length === 0 && has("shift") && myCost >= ABILITY_COST) {
        const up = shiftDan(myReq, -1), down = shiftDan(myReq, 1);
        const cu = candidates(up, used, opts).length, cd = candidates(down, used, opts).length;
        if (cu > 0 || cd > 0) {
          const pick = cu >= cd ? up : down;
          myCost -= ABILITY_COST; myReq = pick;
          pool = candidates(pick, used, opts);
          pushLog({ who: "c", text: `CPU【段シフト】頭文字を「${pick}」に` });
        }
      }
      if (armed.crush && pool.length > 0) {
        const n = Math.max(1, Math.floor(pool.length * 0.3));
        pool = pool.sort(() => Math.random() - 0.5).slice(0, n);
        if (Math.random() < 0.15) pool = [];
      }
      disarmAll(["fourlock", "taillock", "crush"]);
      if (LV.shorty && pool.length > 0 && Math.random() < LV.shorty) {
        const sp = pool.filter((x) => x.length <= 3);
        if (sp.length > 0) pool = sp;
      }
      if (LV.fumble && pool.length > 0 && Math.random() < LV.fumble) pool = [];
      if (pool.length === 0) {
        FX.penalty(); loseOut(false);
        setCpuCost(Math.min(COST_MAX, myCost + (cScore < pScore ? 2 : 1)));
        pushLog({ who: "c", text: "CPU、出せない! アウト!" });
        resetRound("CPUが詰み"); setTurn("player");
        return;
      }
      let w = null, useKeisho = false;
      if (has("keisho") && !myOnce.keisho && myCost >= ABILITY_COST && Math.random() < LV.keisho) {
        const nPool = candidates(myReq, used, { tailIs: undefined, minLen: opts.minLen, allowN: true }).filter((x) => endsWithN(x) && x.length >= 3);
        let best = null, br = Infinity;
        for (const cand of nPool.slice(0, 80)) { const r = unusedCount(beforeN(cand)); if (r < br) { br = r; best = cand; } }
        if (best && br <= 60) { w = best; useKeisho = true; }
      }
      if (!w) {
        if (Math.random() < LV.smart) {
          let best = null, bs = Infinity;
          for (const cand of pool.slice(0, 60)) { const r = unusedCount(tailChar(cand)); if (r < bs) { bs = r; best = cand; } }
          w = best;
        } else w = pool[Math.floor(Math.random() * pool.length)];
      }
      FX.cpu();
      const disp = dict.display.get(w);
      const shown = disp ? `${disp}(${w})` : w;
      setUsed((u) => new Set(u).add(w));
      const newC = cScore + w.length;
      setCScore(newC);
      pushLog({ who: "c", text: `${shown} +${w.length}点` });
      setLastWords((lw) => ({ ...lw, c: shown }));
      let next;
      if (useKeisho) {
        myCost -= ABILITY_COST; myOnce.keisho = true;
        next = beforeN(w);
        pushLog({ who: "c", text: `CPU【継承】あなたは「${next}」から!` });
      } else {
        next = tailChar(w);
        if (has("gyogae") && myCost >= ABILITY_COST && Math.random() < LV.ab) {
          const sh = shiftGyo(next);
          if (unusedCount(sh) < unusedCount(next) * 0.5) { myCost -= ABILITY_COST; pushLog({ who: "c", text: `CPU【行がえ】「${next}」→「${sh}」` }); next = sh; }
        }
      }
      const newArmed = {};
      if (myCost >= ABILITY_COST && Math.random() < LV.ab) {
        const off = cpuLoadout.filter((id) => id === "fourlock" || (id === "taillock" && !myOnce.taillock) || id === "crush");
        if (off.length > 0) {
          const pick = off[Math.floor(Math.random() * off.length)];
          if (pick === "fourlock") { myCost -= ABILITY_COST; newArmed.fourlock = true; pushLog({ who: "c", text: "CPU【四文字縛り】4文字以上で!" }); }
          else if (pick === "crush") { myCost -= ABILITY_COST; newArmed.crush = true; pushLog({ who: "c", text: "CPU【時間圧縮】持ち時間10秒!" }); }
          else if (!tailLock) {
            const heads = (mbh.get(next) || []).filter((x) => !used.has(x));
            const byTail = new Map();
            for (const x of heads) { const tc = tailChar(x); if (tc !== "ん") byTail.set(tc, (byTail.get(tc) || 0) + 1); }
            let bc = null, bn = Infinity;
            for (const [tc, n] of byTail) if (n >= 1 && n <= 6 && n < bn) { bn = n; bc = tc; }
            if (bc) { myCost -= ABILITY_COST; myOnce.taillock = true; newArmed.taillock = bc; pushLog({ who: "c", text: `CPU【語尾指定】「${bc}」で終わる言葉で!` }); }
          }
        }
      }
      setCpuArmed(newArmed);
      setTurnSec(newArmed.crush ? Math.min(10, cfg.sec) : cfg.sec);
      setCpuOnce(myOnce);
      setCpuCost(Math.min(COST_MAX, myCost + (newC < pScore ? 2 : 1)));
      countWord();
      setReq(next); setMsg(""); setHintWords(null);
      setTurn("player");
    }, 1200 + Math.random() * 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [turn, phase]);

  const activate = (id) => {
    if (turn !== "player" || !canPay) return;
    if (ABILITIES[id].once && onceUsed[id]) return;
    switch (id) {
      case "shift": setPickerOpen(pickerOpen === "shift" ? null : "shift"); return;
      case "taillock": setPickerOpen(pickerOpen === "taillock" ? null : "taillock"); return;
      case "keisho": if (armed.keisho) return; payCost(); arm("keisho"); setOnceUsed((o) => ({ ...o, keisho: true })); FX.special(); pushLog({ who: "sys", text: "【継承】待機—「ん」解禁" }); return;
      case "relay": if (armed.relay) return; payCost(); arm("relay"); FX.special(); pushLog({ who: "sys", text: "【リレー】待機" }); return;
      case "gyogae": if (armed.gyogae) return; payCost(); arm("gyogae"); FX.special(); pushLog({ who: "sys", text: "【行がえ】待機" }); return;
      case "fourlock": if (armed.fourlock) return; payCost(); arm("fourlock"); FX.special(); pushLog({ who: "sys", text: "【四文字縛り】CPUの次は4文字以上" }); return;
      case "crush": if (armed.crush) return; payCost(); arm("crush"); FX.special(); pushLog({ who: "sys", text: "【時間圧縮】CPUの思考を削る" }); return;
      case "hint": {
        payCost();
        const pool = candidates(req, used, { tailIs: (cpuArmed.taillock || tailLock) || undefined, minLen: cpuArmed.fourlock ? 4 : 0 });
        const picks = [];
        for (let i = 0; i < 3 && pool.length > 0; i++) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        setHintWords(picks); FX.special(); pushLog({ who: "sys", text: "【チラ見】" });
        return;
      }
      default: return;
    }
  };
  const pickShift = (dir) => { payCost(); const n = shiftDan(req, dir); setReq(n); setPickerOpen(null); FX.special(); pushLog({ who: "sys", text: `【段シフト】「${n}」に` }); };
  const pickTail = (ch) => { payCost(); arm("taillock", ch); setOnceUsed((o) => ({ ...o, taillock: true })); setPickerOpen(null); FX.special(); pushLog({ who: "sys", text: `【語尾指定】CPUは「${ch}」終わりで` }); };
  const toggleAbility = (id) => { FX.select(); setLoadout((l) => l.includes(id) ? l.filter((x) => x !== id) : (l.length < cfg.abilities ? [...l, id] : l)); };

  const freeHint = (cfg.hintOn && turn === "player" && phase === "playing")
    ? candidates(req, used, { tailIs: (cpuArmed.taillock || tailLock) || undefined, minLen: cpuArmed.fourlock ? 4 : 0 })[0]
    : null;

  if (phase === "select") return (
    <SafeAreaView style={st.app}>
      <ScrollView contentContainerStyle={{ padding: 14, alignItems: "center" }}>
        <View style={st.setHead}>
          <TouchableOpacity style={st.backBtn} onPress={onExit}><Text style={st.backText}>←</Text></TouchableOpacity>
          <Text style={st.h2}>能力を{cfg.abilities}つ選ぶ({loadout.length}/{cfg.abilities})</Text>
        </View>
        <View style={st.abilityGrid}>
          {Object.entries(ABILITIES).map(([id, a]) => {
            const on = loadout.includes(id);
            return (
              <TouchableOpacity key={id} style={[st.abCard, on && st.abCardOn]} onPress={() => toggleAbility(id)}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Text style={st.abName}>{a.name}</Text>
                  {a.once && <Text style={st.onceBadge}>1回</Text>}
                </View>
                <Text style={st.abDesc}>{a.desc}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity style={[st.primaryBtn, loadout.length !== cfg.abilities && { opacity: 0.4 }]} disabled={loadout.length !== cfg.abilities} onPress={start}>
          <Text style={st.primaryText}>対局開始</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );

  if (phase === "over") {
    const won = winner === "player";
    return (
      <SafeAreaView style={st.app}>
        <View style={st.center}>
          <View style={[st.titleCard, { borderColor: won ? C.gold : "#666" }]}>
            <Text style={[st.titleKana, { color: won ? C.red : "#555" }]}>{won ? "勝" : "負"}</Text>
          </View>
          <Text style={st.h1}>{won ? "勝利!" : "敗北…"}</Text>
          <Text style={st.sub}>あなた {pScore}点 — CPU {cScore}点</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TouchableOpacity style={st.primaryBtn} onPress={cfg.abilities > 0 ? () => { setLoadout([]); setPhase("select"); } : start}>
              <Text style={st.primaryText}>もう一局</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[st.primaryBtn, { backgroundColor: C.line }]} onPress={onExit}>
              <Text style={st.primaryText}>設定へ</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }
  if (phase === "boot") return <SafeAreaView style={st.app} />;

  const outsDisp = (o) => cfg.outs === null ? "ミス自由" : "残 " + "●".repeat(Math.max(0, o)) + "○".repeat(cfg.outs - Math.max(0, o));
  return (
    <SafeAreaView style={st.app}>
      <View style={{ flex: 1, padding: 12, alignItems: "center" }}>
        <View style={st.scoreboard}>
          <View style={[st.scoreSide, { opacity: turn === "player" ? 1 : 0.5 }]}>
            <Text style={st.scoreLabel}>あなた</Text>
            <Text style={st.scoreNum}>{pScore}</Text>
            <Text style={st.tiny}>{outsDisp(pOuts)}</Text>
            {streak >= 2 && <Text style={st.tiny}>連続{streak}語</Text>}
            <Text style={st.lastWord} numberOfLines={1}>{lastWords.p || "—"}</Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text style={st.scoreTarget}>先取{"\n"}{cfg.win}</Text>
            <TouchableOpacity onPress={() => confirmExit(onExit)}><Text style={st.exitMini}>抜ける</Text></TouchableOpacity>
          </View>
          <View style={[st.scoreSide, { opacity: turn === "cpu" ? 1 : 0.5 }]}>
            <Text style={st.scoreLabel}>CPU({cfg.cpu})</Text>
            <Text style={st.scoreNum}>{cScore}</Text>
            <Text style={st.tiny}>{outsDisp(cOuts)}</Text>
            <Text style={st.lastWord} numberOfLines={1}>{lastWords.c || "—"}</Text>
          </View>
        </View>
        {activeCats.length > 0 && (
          <View style={st.chipsWrap}>{activeCats.map((c) => <Text key={c} style={st.catChip}>{c}</Text>)}</View>
        )}
        <Text style={st.eyebrow}>{turn === "player" ? "あなたの番" : "CPUが考え中…"}</Text>
        <Karuta ch={req} alert={flash} />
        {turn === "player" && (
          <View style={st.timerTrack}>
            <View style={[st.timerFill, { width: `${(timeLeft / turnSec) * 100}%`, backgroundColor: timeLeft <= 6 ? C.red : C.gold }]} />
          </View>
        )}
        {praise && <Text style={[st.praise, praise.tier === 2 && st.praise2, praise.tier === 3 && st.praise3]}>{praise.t}</Text>}
        {!!msg && <Text style={st.msg}>{msg}</Text>}
        <View style={st.chipsWrap}>
          {tailLock && <Text style={[st.badge, st.badgeHot]}>語尾「{tailLock}」縛り</Text>}
          {armed.keisho && <Text style={st.badge}>継承 待機</Text>}
          {armed.relay && <Text style={st.badge}>リレー 待機</Text>}
          {armed.gyogae && <Text style={st.badge}>行がえ 待機</Text>}
          {armed.fourlock && <Text style={st.badge}>四文字縛り</Text>}
          {armed.taillock && <Text style={st.badge}>語尾「{armed.taillock}」指定</Text>}
          {armed.crush && <Text style={st.badge}>時間圧縮</Text>}
          {cpuArmed.fourlock && <Text style={[st.badge, st.badgeHot]}>⚠ 4文字以上!</Text>}
          {cpuArmed.taillock && <Text style={[st.badge, st.badgeHot]}>⚠ 語尾「{cpuArmed.taillock}」!</Text>}
          {cpuArmed.crush && <Text style={[st.badge, st.badgeHot]}>⚠ 時間10秒!</Text>}
        </View>
        {hintWords && (
          <View style={st.chipsWrap}>
            {hintWords.length ? hintWords.map((w) => {
              const d = dict.display.get(w);
              return <Text key={w} style={st.badge}>{d ? `${d}(${w})` : w}</Text>;
            }) : <Text style={st.tiny}>候補なし…</Text>}
          </View>
        )}
        <View style={st.inputRow}>
          <View style={st.kanaField}>
            <Text style={input ? st.kanaText : st.kanaPh}>{input || `「${req}」から始まる言葉`}</Text>
          </View>
          <TouchableOpacity style={[st.submitBtn, turn !== "player" && { opacity: 0.4 }]} disabled={turn !== "player"} onPress={submit}>
            <Text style={st.submitText}>出す</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[st.submitBtn, { backgroundColor: C.line }, turn !== "player" && { opacity: 0.4 }]} disabled={turn !== "player"} onPress={passTurn}>
            <Text style={st.submitText}>パス</Text>
          </TouchableOpacity>
        </View>
        <KanaBoard disabled={turn !== "player"}
          onChar={(c) => setInput((s) => s + c)}
          onMod={() => setInput((s) => (s ? s.slice(0, -1) + kbCycle(s[s.length - 1]) : s))}
          onModTo={(k) => setInput((s) => (s ? s.slice(0, -1) + modTo(s[s.length - 1], k) : s))}
          onBack={() => setInput((s) => s.slice(0, -1))} />
        {cfg.hintOn && (
          <Text style={[st.tiny, { alignSelf: "flex-start", marginBottom: 4 }]}>
            ヒント: {turn === "player" ? (freeHint ? (dict.display.get(freeHint) ? `${dict.display.get(freeHint)}(${freeHint})` : freeHint) : "候補なし…パス推奨") : "—"}
          </Text>
        )}
        {cfg.abilities > 0 && (
          <View style={{ width: "100%" }}>
            <View style={{ flexDirection: "row", gap: 3, marginBottom: 4, alignItems: "center" }}>
              <Text style={st.tiny}>力 </Text>
              {Array.from({ length: COST_MAX }).map((_, i) => (
                <View key={i} style={[st.costPip, { backgroundColor: i < cost ? C.gold : C.line }]} />
              ))}
            </View>
            <View style={st.chipsWrapL}>
              {loadout.map((id) => {
                const a = ABILITIES[id];
                const spent = a.once && onceUsed[id];
                const isArmed = !!armed[id];
                const off = !canPay || turn !== "player" || spent || isArmed;
                return (
                  <TouchableOpacity key={id} style={[st.abBtn, off && st.abOff, isArmed && st.abArmed]}
                    disabled={off && pickerOpen !== id} onPress={() => activate(id)}>
                    <Text style={[st.abBtnText, off && { color: C.faint }]}>{a.name} {spent ? "済" : ABILITY_COST}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {pickerOpen === "shift" && (
              <View style={st.chipsWrapL}>
                <TouchableOpacity style={st.abBtn} onPress={() => pickShift(-1)}><Text style={st.abBtnText}>↑「{shiftDan(req, -1)}」</Text></TouchableOpacity>
                <TouchableOpacity style={st.abBtn} onPress={() => pickShift(1)}><Text style={st.abBtnText}>↓「{shiftDan(req, 1)}」</Text></TouchableOpacity>
                <TouchableOpacity style={[st.abBtn, { borderColor: C.line }]} onPress={() => setPickerOpen(null)}><Text style={st.abBtnText}>やめる</Text></TouchableOpacity>
              </View>
            )}
            {pickerOpen === "taillock" && (
              <View style={st.chipsWrapL}>
                {PICKER_CHARS.map((c) => (
                  <TouchableOpacity key={c} style={st.kanaMini} onPress={() => pickTail(c)}><Text style={st.kbKeyText}>{c}</Text></TouchableOpacity>
                ))}
                <TouchableOpacity style={[st.abBtn, { borderColor: C.line }]} onPress={() => setPickerOpen(null)}><Text style={st.abBtnText}>やめる</Text></TouchableOpacity>
              </View>
            )}
          </View>
        )}
        <ScrollView style={st.log}>
          {log.map((e, i) => (
            <Text key={i} style={{ color: e.who === "p" ? C.ink : e.who === "c" ? C.dim : C.gold, fontSize: 12, lineHeight: 20 }}>
              {e.who === "p" ? "▶ " : e.who === "c" ? "◀ " : "◆ "}{e.text}
            </Text>
          ))}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}


// ============================================================
// 文字札(β) — 札で言葉を組むAI対局
// ============================================================
const MFD_CARDS = [{"ch": "ん", "n": 9, "p": 2}, {"ch": "う", "n": 9, "p": 2}, {"ch": "し", "n": 8, "p": 2}, {"ch": "い", "n": 8, "p": 2}, {"ch": "く", "n": 5, "p": 2}, {"ch": "か", "n": 5, "p": 2}, {"ch": "よ", "n": 5, "p": 2}, {"ch": "つ", "n": 4, "p": 2}, {"ch": "き", "n": 4, "p": 3}, {"ch": "と", "n": 4, "p": 3}, {"ch": "り", "n": 3, "p": 3}, {"ch": "こ", "n": 3, "p": 3}, {"ch": "た", "n": 3, "p": 3}, {"ch": "ゆ", "n": 3, "p": 3}, {"ch": "ー", "n": 3, "p": 3}, {"ch": "ふ", "n": 3, "p": 3}, {"ch": "は", "n": 3, "p": 3}, {"ch": "ち", "n": 2, "p": 3}, {"ch": "せ", "n": 2, "p": 4}, {"ch": "さ", "n": 2, "p": 4}, {"ch": "す", "n": 2, "p": 4}, {"ch": "け", "n": 2, "p": 4}, {"ch": "て", "n": 2, "p": 4}, {"ch": "や", "n": 2, "p": 4}, {"ch": "ひ", "n": 2, "p": 4}, {"ch": "ほ", "n": 2, "p": 4}, {"ch": "あ", "n": 2, "p": 4}, {"ch": "ら", "n": 2, "p": 4}, {"ch": "お", "n": 2, "p": 6}, {"ch": "み", "n": 2, "p": 6}, {"ch": "ま", "n": 2, "p": 6}, {"ch": "え", "n": 2, "p": 6}, {"ch": "そ", "n": 2, "p": 6}, {"ch": "る", "n": 2, "p": 6}, {"ch": "な", "n": 2, "p": 6}, {"ch": "ろ", "n": 2, "p": 6}, {"ch": "に", "n": 2, "p": 6}, {"ch": "れ", "n": 2, "p": 6}, {"ch": "も", "n": 2, "p": 8}, {"ch": "め", "n": 2, "p": 8}, {"ch": "へ", "n": 2, "p": 8}, {"ch": "わ", "n": 2, "p": 8}, {"ch": "む", "n": 2, "p": 8}, {"ch": "の", "n": 2, "p": 8}, {"ch": "ね", "n": 2, "p": 8}];
const MFD_ROUNDS = [3, 4, 5, 6, 7];
const MSEION = {};
for (const cy of KB_CYCLES) for (const c of cy) MSEION[c] = cy[0];
const mBase = (c) => MSEION[c] || c;
let mfdSeq = 0;
function mfdDeck() {
  const d = [];
  for (const c of MFD_CARDS) for (let i = 0; i < c.n; i++) d.push({ id: ++mfdSeq, ch: c.ch, p: c.p });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
const mLockIds = (s) => new Set(s.locked.flatMap((w) => w.cards.map((e) => e.card.id)));
const mCompIds = (s) => new Set(s.comp.map((e) => e.card.id));
const mCounts = (cards) => { const m = {}; for (const c of cards) m[c.ch] = (m[c.ch] || 0) + 1; return m; };
const mTake = (counts, word) => { const m = { ...counts }; for (const ch of word) { const b = mBase(ch); if (!m[b]) return null; m[b]--; } return m; };
const mWordPts = (word, cards) => { const pool = cards.slice(); let pts = 0; for (const ch of word) { const b = mBase(ch); const i = pool.findIndex((c) => c.ch === b); if (i >= 0) { pts += pool[i].p; pool.splice(i, 1); } } return pts; };

function MojifudaGame({ dict, onExit, onHowto }) {
  const byLen = useMemo(() => {
    const m = { 2: [], 3: [], 4: [], 5: [] };
    for (const w of dict.kanaSet) { const L = w.length; if (L >= 2 && L <= 5) m[L].push(w); }
    return m;
  }, [dict]);
  const [g, setG] = useState({ scr: "title", round: 0, totals: { p: 0, c: 0 }, hist: [], st: null, rr: null });

  const mut = (fn) => setG((old) => {
    const s = old.st;
    const n = { ...old, totals: { ...old.totals }, hist: [...old.hist],
      st: s ? { ...s, deck: [...s.deck], disc: [...s.disc], pH: [...s.pH], cH: [...s.cH], comp: [...s.comp], locked: [...s.locked], log: [...s.log] } : null };
    fn(n); return n;
  });
  const logAdd = (s, t) => { s.log = [t, ...s.log].slice(0, 4); };
  const reshuffle = (s) => { if (s.disc.length <= 1) return; const top = s.disc.pop(); s.deck = s.disc.sort(() => Math.random() - 0.5); s.disc = [top]; };

  const roundInit = (n, rIdx) => {
    const deck = mfdDeck();
    const hn = MFD_ROUNDS[rIdx];
    n.round = rIdx; n.rr = null; n.scr = "play";
    n.st = { deck, disc: [deck.pop()], pH: deck.splice(0, hn), cH: deck.splice(0, hn), turn: "p", phase: "draw", comp: [], locked: [], msg: "", log: [], outBy: null, cLaid: null, pend: false };
  };
  const begin = () => { SND.play("tap"); mut((n) => { n.totals = { p: 0, c: 0 }; n.hist = []; roundInit(n, 0); }); };

  const draw = (from) => mut((n) => {
    const s = n.st; if (!s || s.turn !== "p" || s.phase !== "draw") return;
    let card;
    if (from === "deck") { if (!s.deck.length) reshuffle(s); card = s.deck.pop(); logAdd(s, "あなた: 山札から引いた"); }
    else { if (!s.disc.length) return; card = s.disc.pop(); logAdd(s, "あなた: 捨て札の「" + card.ch + "」を拾った"); }
    s.pH.push(card); s.phase = "main"; s.msg = ""; FX.draw();
  });
  const tapHand = (id) => mut((n) => {
    const s = n.st; if (!s || s.turn !== "p") return;
    const card = s.pH.find((c) => c.id === id); if (!card) return;
    if (s.phase === "discardSel") {
      if (mLockIds(s).has(id)) return;
      s.pH = s.pH.filter((c) => c.id !== id); s.disc.push(card);
      s.comp = []; s.locked = []; s.phase = "draw"; s.turn = "c"; s.msg = "";
      logAdd(s, "あなた: 「" + card.ch + "」を捨てた"); SND.play("tap");
      return;
    }
    if (s.phase !== "main" || mLockIds(s).has(id) || mCompIds(s).has(id)) return;
    s.comp.push({ card, ch: card.ch }); s.msg = ""; SND.play("tap");
  });
  const tapComp = (i) => mut((n) => { const s = n.st; if (!s || s.phase !== "main") return; s.comp = s.comp.map((e, j) => j === i ? { ...e, ch: kbCycle(e.ch) } : e); SND.play("tap"); });
  const lockWord = () => mut((n) => {
    const s = n.st; if (!s) return;
    if (s.comp.length < 2) { FX.error(); s.msg = "2枚以上で言葉を作る"; return; }
    const word = s.comp.map((e) => e.ch).join("");
    if (!dict.kanaSet.has(word)) { FX.error(); s.msg = "「" + word + "」は辞書にない"; return; }
    s.locked.push({ cards: s.comp, word }); s.comp = []; s.msg = ""; FX.ok();
  });
  const unlock = (i) => mut((n) => { const s = n.st; if (!s) return; s.locked = s.locked.filter((_, j) => j !== i); SND.play("tap"); });
  const canOut = (s) => s && s.turn === "p" && s.phase === "main" && s.locked.length > 0 && s.comp.length === 0 && s.pH.length - mLockIds(s).size <= 1;
  const goOut = () => mut((n) => {
    const s = n.st; if (!canOut(s)) return;
    const leftover = s.pH.find((c) => !mLockIds(s).has(c.id));
    if (leftover) {
      s.disc.push(leftover);
      logAdd(s, "あなた: あがり! 「" + leftover.ch + "」を捨てた");
    } else {
      logAdd(s, "あなた: 完全あがり! 全札を言葉に!");
    }
    if (!s.outBy) s.outBy = "p";
    s.turn = "c"; s.phase = "draw";
    FX.win();
    if (s.outBy === "c") s.pend = true;
  });
  const discardMode = () => mut((n) => { const s = n.st; if (s && s.phase === "main") { s.phase = "discardSel"; s.msg = "捨てる札をタップ"; } });
  const cancelDiscard = () => mut((n) => { const s = n.st; if (s && s.phase === "discardSel") { s.phase = "main"; s.msg = ""; } });
  const settleBtn = () => mut((n) => {
    const s = n.st; if (!s || s.turn !== "p" || s.phase !== "main" || s.outBy !== "c") return;
    const lids = mLockIds(s);
    const free = s.pH.filter((c) => !lids.has(c.id));
    if (free.length > 0) { const d = free[0]; s.pH = s.pH.filter((c) => c.id !== d.id); s.disc.push(d); logAdd(s, "あなた: 精算して「" + d.ch + "」を捨てた"); }
    s.pend = true;
  });

  const partition = (counts, remain, maxLen, acc) => {
    if (remain === 0) return acc;
    if (remain === 1) return null;
    for (let len = Math.min(maxLen, remain); len >= 2; len--) {
      const pool = byLen[len]; if (!pool || !pool.length) continue;
      const tries = Math.min(pool.length, 700);
      const off = Math.floor(Math.random() * pool.length);
      for (let t = 0; t < tries; t++) {
        const w = pool[(off + t) % pool.length];
        const next = mTake(counts, w);
        if (next) { const r = partition(next, remain - len, maxLen, acc.concat([w])); if (r) return r; }
      }
    }
    return null;
  };
  const findOut = (hand) => {
    for (let li = 0; li < hand.length; li++) {
      const rest = hand.filter((_, i) => i !== li);
      const words = partition(mCounts(rest), rest.length, 3, []);
      if (words) return { words: words.map((w) => ({ word: w, pts: mWordPts(w, rest) })), leftover: hand[li] };
    }
    return null;
  };
  const greedy = (hand) => {
    let counts = mCounts(hand); const pool = hand.slice(); const words = [];
    for (let gI = 0; gI < 4; gI++) {
      let found = null;
      for (let len = Math.min(4, pool.length); len >= 2 && !found; len--) {
        const arr = byLen[len]; if (!arr || !arr.length) continue;
        const off = Math.floor(Math.random() * arr.length);
        for (let t = 0; t < Math.min(arr.length, 500); t++) {
          const w = arr[(off + t) % arr.length];
          const next = mTake(counts, w);
          if (next) { found = w; counts = next; break; }
        }
      }
      if (!found) break;
      words.push({ word: found, pts: mWordPts(found, pool) });
      for (const ch of found) { const b = mBase(ch); const i = pool.findIndex((c) => c.ch === b); if (i >= 0) pool.splice(i, 1); }
    }
    return { words, leftoverCards: pool };
  };
  const aiMove = (finalTurn) => mut((n) => {
    const s = n.st; if (!s || s.turn !== "c") return;
    if (!s.deck.length) reshuffle(s);
    s.cH.push(s.deck.pop());
    logAdd(s, "AI: 山札から引いた"); FX.cpu();
    const res = !finalTurn && Math.random() > 0.3 ? findOut(s.cH) : null;
    if (res) {
      s.cLaid = { words: res.words, leftoverCards: [] };
      s.cH = []; if (!s.outBy) s.outBy = "c"; s.disc.push(res.leftover);
      logAdd(s, "AI: あがり!(" + res.words.map((w) => w.word).join("、") + ")");
      s.turn = "p"; s.phase = "main";
      s.msg = "AIがあがった! 最後の1手番 — 言葉を確定して精算";
      return;
    }
    if (finalTurn) {
      const laid = greedy(s.cH);
      s.cLaid = laid; s.cH = [];
      if (laid.leftoverCards.length) s.disc.push(laid.leftoverCards.shift());
      logAdd(s, "AI: 精算(" + (laid.words.map((w) => w.word).join("、") || "言葉なし") + ")");
      s.pend = true;
      return;
    }
    const d = s.cH.splice(Math.floor(Math.random() * s.cH.length), 1)[0];
    s.disc.push(d);
    logAdd(s, "AI: 「" + d.ch + "」を捨てた");
    s.turn = "p"; s.phase = "draw";
  });
  const settle = () => mut((n) => {
    const s = n.st; if (!s) return;
    s.pend = false;
    const lids = mLockIds(s);
    const pWords = s.locked.map((w) => ({ word: w.word, pts: w.cards.reduce((a, e) => a + e.card.p, 0) }));
    const pLeft = s.pH.filter((c) => !lids.has(c.id));
    const cWords = s.cLaid ? s.cLaid.words : [];
    const cLeft = s.cLaid ? (s.cLaid.leftoverCards || []) : s.cH;
    let pS = Math.max(0, pWords.reduce((a, w) => a + w.pts, 0) - pLeft.reduce((a, c) => a + c.p, 0));
    let cS = Math.max(0, cWords.reduce((a, w) => a + w.pts, 0) - cLeft.reduce((a, c) => a + c.p, 0));
    const pL = Math.max(0, ...pWords.map((w) => w.word.length));
    const cL = Math.max(0, ...cWords.map((w) => w.word.length));
    let bonus = null;
    if (pL > cL && pL >= 2) { pS += 10; bonus = "p"; }
    else if (cL > pL && cL >= 2) { cS += 10; bonus = "c"; }
    n.rr = { pWords, cWords, pLeft, cLeft, pS, cS, bonus, outBy: s.outBy };
    n.totals.p += pS; n.totals.c += cS;
    n.hist.push({ r: n.round + 1, p: pS, c: cS });
    (pS >= cS ? FX.win : FX.lose)();
    n.scr = "rres";
  });
  const nextRound = () => { SND.play("tap"); mut((n) => { if (n.round + 1 >= MFD_ROUNDS.length) n.scr = "final"; else roundInit(n, n.round + 1); }); };

  useEffect(() => {
    const s = g.st;
    if (g.scr !== "play" || !s) return;
    if (s.pend) { const t = setTimeout(settle, 700); return () => clearTimeout(t); }
    if (s.turn === "c") {
      const finalTurn = s.outBy === "p";
      const t = setTimeout(() => aiMove(finalTurn), 1300 + Math.random() * 1500);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line
  }, [g]);

  const Card = ({ c, dim, dash, sel, onPress, dis }) => (
    <TouchableOpacity style={[sel ? st.mcardSel : st.mcard, dim && { opacity: 0.28 }, dash && st.mdash]} disabled={dis} onPress={onPress}>
      <Text style={sel ? st.mcardSelTxt : st.mcardTxt}>{c.ch}</Text>
      <Text style={sel ? st.mptsSel : st.mpts}>{c.p}</Text>
    </TouchableOpacity>
  );

  if (g.scr === "title") return (
    <SafeAreaView style={st.app}>
      <ScrollView contentContainerStyle={{ padding: 16, alignItems: "center" }}>
        <View style={st.setHead}>
          <TouchableOpacity style={st.backBtn} onPress={onExit}><Text style={st.backText}>←</Text></TouchableOpacity>
          <Text style={st.h2}>文字札(β)</Text>
          {!!onHowto && (
            <TouchableOpacity style={howtoBtn} onPress={() => { SND.play("tap"); onHowto(); }}>
              <Text style={howtoBtnText}>あそびかた</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={st.titleCard}><Text style={st.titleKana}>札</Text></View>
        <Text style={[st.sub, { marginTop: 6 }]}>手札ぜんぶを言葉に変えろ — 5ラウンド勝負</Text>
        <View style={{ backgroundColor: C.panel, borderRadius: 12, padding: 12, marginTop: 12, width: "100%", maxWidth: 420 }}>
          <Text style={[st.sub, { textAlign: "left", lineHeight: 22 }]}>① 山札か捨て札から1枚引く{"\n"}② 手札で言葉を組む(2枚以上・複数語OK)。組んだ札はタップで濁点・半濁点・小文字に変化(か→が、つ→づ→っ){"\n"}③ 1枚残して言葉にできたら「あがり」(1枚は捨て札に)。全札を言葉にしたら「完全あがり」。無理なら1枚捨てて番を渡す{"\n"}④ 言葉の札の点が加点、余り札は減点。最長ワード+10{"\n"}⑤ 手札は3枚→7枚と増える。合計点で勝負</Text>
        </View>
        <TouchableOpacity style={[st.primaryBtn, { marginTop: 14 }]} onPress={begin}><Text style={st.primaryText}>AIと対局をはじめる</Text></TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );

  if (g.scr === "rres" && g.rr) { const rr = g.rr; return (
    <SafeAreaView style={st.app}>
      <ScrollView contentContainerStyle={{ padding: 16, alignItems: "center" }}>
        <Text style={st.h2}>ラウンド{g.round + 1} 結果{rr.outBy === "p" ? " — あなたのあがり!" : rr.outBy === "c" ? " — AIのあがり" : ""}</Text>
        <View style={{ flexDirection: "row", gap: 10, width: "100%", maxWidth: 420, marginTop: 10 }}>
          {[["あなた", C.gold, rr.pWords, rr.pLeft, rr.pS, rr.bonus === "p"], ["AI", "#6FB1FC", rr.cWords, rr.cLeft, rr.cS, rr.bonus === "c"]].map(([name, color, words, left, score, bn]) => (
            <View key={name} style={{ flex: 1, backgroundColor: C.panel, borderRadius: 12, padding: 10 }}>
              <Text style={{ color, fontWeight: "700", fontSize: 14 }}>{name}{bn ? " 👑" : ""}</Text>
              {words.length ? words.map((w, i) => (
                <Text key={i} style={{ color: C.ink, fontSize: 13, lineHeight: 20 }}>{dict.display.get(w.word) || w.word} <Text style={{ color: "#7ED491", fontSize: 12 }}>+{w.pts}</Text></Text>
              )) : <Text style={{ color: C.faint, fontSize: 12 }}>言葉なし</Text>}
              {left.length > 0 && <Text style={{ color: C.red, fontSize: 12 }}>余り {left.map((c) => c.ch).join("")} −{left.reduce((a, c) => a + c.p, 0)}</Text>}
              {bn && <Text style={{ color: C.gold, fontSize: 12, fontWeight: "700" }}>最長ワード +10</Text>}
              <Text style={{ color: C.ink, fontSize: 24, fontWeight: "800", marginTop: 4 }}>+{score}</Text>
            </View>
          ))}
        </View>
        <Text style={[st.sub, { marginTop: 10 }]}>合計 <Text style={{ color: C.gold, fontWeight: "700" }}>{g.totals.p}</Text> vs <Text style={{ color: "#6FB1FC", fontWeight: "700" }}>{g.totals.c}</Text></Text>
        <TouchableOpacity style={[st.primaryBtn, { marginTop: 12 }]} onPress={nextRound}>
          <Text style={st.primaryText}>{g.round + 1 >= MFD_ROUNDS.length ? "最終結果へ" : `ラウンド${g.round + 2}へ(手札${MFD_ROUNDS[g.round + 1]}枚)`}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  ); }

  if (g.scr === "final") { const won = g.totals.p >= g.totals.c; return (
    <SafeAreaView style={st.app}>
      <View style={[st.center, { justifyContent: "center" }]}>
        <View style={st.titleCard}><Text style={st.titleKana}>{won ? "勝" : "了"}</Text></View>
        <Text style={st.h1}>{won ? "勝利!" : "AIの勝ち"}</Text>
        <Text style={st.sub}><Text style={{ color: C.gold, fontSize: 24, fontWeight: "800" }}>{g.totals.p}</Text>  vs  <Text style={{ color: "#6FB1FC", fontSize: 24, fontWeight: "800" }}>{g.totals.c}</Text></Text>
        {g.hist.map((h) => <Text key={h.r} style={st.tiny}>R{h.r}  あなた +{h.p} / AI +{h.c}</Text>)}
        <TouchableOpacity style={[st.primaryBtn, { marginTop: 14 }]} onPress={begin}><Text style={st.primaryText}>もう一度</Text></TouchableOpacity>
        <TouchableOpacity style={{ marginTop: 10 }} onPress={onExit}><Text style={[st.sub, { textDecorationLine: "underline" }]}>ホームへ</Text></TouchableOpacity>
      </View>
    </SafeAreaView>
  ); }

  const s = g.st; if (!s) return null;
  const lids = mLockIds(s), cids = mCompIds(s);
  const isDraw = s.turn === "p" && s.phase === "draw";
  const isMain = s.turn === "p" && (s.phase === "main" || s.phase === "discardSel");
  const hint = isDraw ? "山札か捨て札をタップして1枚引く"
    : s.turn === "c" ? "AIの番…"
    : s.phase === "discardSel" ? "捨てる札をタップ"
    : s.outBy === "c" ? "最後の手番! 言葉を確定して「精算」"
    : "言葉を組む or 1枚捨てて番を終える";
  return (
    <SafeAreaView style={st.app}>
      <View style={[st.center, { paddingTop: 8, gap: 7 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%", maxWidth: 420, backgroundColor: C.panel, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 }}>
          <Text style={{ color: C.ink, fontSize: 13, fontWeight: "700" }}>R{g.round + 1}/{MFD_ROUNDS.length}</Text>
          <Text style={{ color: C.gold, fontSize: 13, fontWeight: "700" }}>あなた {g.totals.p}</Text>
          <Text style={{ color: "#6FB1FC", fontSize: 13, fontWeight: "700" }}>AI {g.totals.c} <Text style={{ color: C.faint }}>(手札{s.cH.length})</Text></Text>
          <TouchableOpacity onPress={() => confirmExit(onExit)}><Text style={{ color: C.faint, fontSize: 12 }}>やめる</Text></TouchableOpacity>
        </View>
        <View style={{ flexDirection: "row", gap: 10, width: "100%", maxWidth: 420, alignItems: "center" }}>
          <TouchableOpacity style={[st.mpile, st.mpileBack, isDraw && st.mGlow]} disabled={!isDraw} onPress={() => draw("deck")}>
            <Text style={{ color: C.dim, fontSize: 11 }}>山札</Text><Text style={{ color: C.ink, fontSize: 18, fontWeight: "700" }}>{s.deck.length}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[st.mpile, isDraw && st.mGlow]} disabled={!isDraw || !s.disc.length} onPress={() => draw("disc")}>
            <Text style={{ color: "#8A7A5A", fontSize: 11 }}>捨て札</Text><Text style={st.mpileCh}>{s.disc.length ? s.disc[s.disc.length - 1].ch : "—"}</Text>
          </TouchableOpacity>
          <Text style={{ flex: 1, color: C.dim, fontSize: 11, lineHeight: 17 }}>{hint}</Text>
        </View>
        {isMain && (
          <View style={{ width: "100%", maxWidth: 420, backgroundColor: C.panel2, borderRadius: 11, padding: 9, gap: 7 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, minHeight: 52, alignItems: "center", justifyContent: "center" }}>
              {s.comp.length ? s.comp.map((e, i) => (
                <Card key={e.card.id} c={{ ch: e.ch, p: e.card.p }} sel onPress={() => tapComp(i)} />
              )) : <Text style={{ color: C.faint, fontSize: 11 }}>手札をタップして言葉を組む(組んだ札タップで゛゜小)</Text>}
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              <TouchableOpacity style={[st.submitBtn, { flex: 1 }]} onPress={lockWord}><Text style={st.submitText}>確定</Text></TouchableOpacity>
              <TouchableOpacity style={[st.submitBtn, { flex: 1, backgroundColor: C.line }]} onPress={() => mut((n) => { n.st.comp = []; })}><Text style={st.submitText}>クリア</Text></TouchableOpacity>
            </View>
          </View>
        )}
        {s.locked.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
            {s.locked.map((w, i) => (
              <TouchableOpacity key={i} style={st.mword} onPress={() => unlock(i)}>
                <Text style={{ color: "#7ED491", fontSize: 13, fontWeight: "700" }}>{w.word} <Text style={{ color: C.faint }}>+{w.cards.reduce((a, e) => a + e.card.p, 0)} ×</Text></Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, justifyContent: "center", width: "100%", maxWidth: 420 }}>
          {s.pH.map((c) => (
            <Card key={c.id} c={c}
              dim={lids.has(c.id) || (s.phase === "main" && cids.has(c.id))}
              dash={s.phase === "discardSel" && !lids.has(c.id)}
              dis={s.turn !== "p" || (s.phase === "main" && (lids.has(c.id) || cids.has(c.id)))}
              onPress={() => tapHand(c.id)} />
          ))}
        </View>
        {!!s.msg && <Text style={[st.msg, { minHeight: 16 }]}>{s.msg}</Text>}
        {isMain && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {s.outBy !== "c" && <TouchableOpacity style={[st.primaryBtn, !canOut(s) && { opacity: 0.35 }]} disabled={!canOut(s)} onPress={goOut}><Text style={st.primaryText}>あがる!</Text></TouchableOpacity>}
            {s.outBy === "c" && <TouchableOpacity style={st.primaryBtn} onPress={settleBtn}><Text style={st.primaryText}>精算する</Text></TouchableOpacity>}
            {s.phase === "main" && s.outBy !== "c" && <TouchableOpacity style={[st.primaryBtn, { backgroundColor: C.line }]} onPress={discardMode}><Text style={st.primaryText}>1枚捨てて番を終える</Text></TouchableOpacity>}
            {s.phase === "discardSel" && <TouchableOpacity style={[st.primaryBtn, { backgroundColor: C.line }]} onPress={cancelDiscard}><Text style={st.primaryText}>捨てるのをやめる</Text></TouchableOpacity>}
          </View>
        )}
        <ScrollView style={[st.log, { marginTop: "auto" }]}>
          {s.log.map((t, i) => <Text key={i} style={{ color: C.dim, fontSize: 12, lineHeight: 19, opacity: 1 - i * 0.18 }}>{t}</Text>)}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

// ============================================================
// 速別カルタ
// ============================================================
function KarutaGame({ dict, cfg, onExit }) {
  const drawCard = useMemo(() => makeDraw(cfg.specials), [cfg.specials]);
  const MIN_LEN = cfg.minLen;
  const LAST_MIN = cfg.minLen + 1;
  const [phase, setPhase] = useState("playing");
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState("");
  const [ver, setVer] = useState(0);
  const [field, setField] = useState("あ");
  const [pHand, setPHand] = useState([]);
  const [cpuHands, setCpuHands] = useState([]);
  const [used, setUsed] = useState(() => new Set());
  const [sel, setSel] = useState(null);
  const [input, setInput] = useState("");
  const [timeLeft, setTimeLeft] = useState(20);
  const [log, setLog] = useState([]);
  const [msg, setMsg] = useState("");
  const [flash, setFlash] = useState(false);
  const [winner, setWinner] = useState(null);
  const [praise, setPraise] = useState(null);
  const [lastWords, setLastWords] = useState({});
  const [scores, setScores] = useState({});
  const bootRef = useRef(false);
  const timerRef = useRef(null);
  const pushLog = (e) => setLog((l) => [e, ...l].slice(0, 40));

  const start = () => {
    setField(dict.safeStarts[Math.floor(Math.random() * dict.safeStarts.length)]);
    // ターン制: 手番が早いほど手札を多く持つ(先行不利の調整)
    const total = cfg.cpus + 1;
    const BONUS = { 2: [1, 0], 3: [1, 0, 0], 4: [1, 1, 0, 0], 5: [2, 1, 1, 0, 0], 6: [2, 2, 1, 1, 0, 0] };
    const bonus = cfg.realtime ? Array(total).fill(0) : (BONUS[total] || Array(total).fill(0));
    setPHand(Array.from({ length: cfg.hand + bonus[0] }, drawCard));
    setCpuHands(Array.from({ length: cfg.cpus }, (_, i) => Array.from({ length: cfg.hand + bonus[i + 1] }, drawCard)));
    setUsed(new Set()); setSel(null); setInput(""); setMsg(""); setLog([]); setWinner(null); setLastWords({}); setScores({});
    setPhase("playing"); setTurn(0); setBusy(false); setBanner(""); setVer((v) => v + 1);
  };
  useEffect(() => { if (!bootRef.current) { bootRef.current = true; start(); } // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (cfg.realtime || phase !== "playing" || turn !== 0) return;
    setTimeLeft(20);
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) { clearInterval(timerRef.current); doDraw(true); return 0; }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line
  }, [phase, turn, cfg.realtime]);

  useEffect(() => {
    SND.bgm(phase === "playing");
    return () => SND.bgm(false);
    // eslint-disable-next-line
  }, [phase]);

  useEffect(() => {
    if (phase !== "playing") return;
    if (pHand.length === 0 && log.length > 0) { setWinner(-1); setPhase("over"); FX.win(); }
    else {
      const wi = cpuHands.findIndex((h) => h.length === 0);
      if (wi >= 0 && log.length > 0) { setWinner(wi); setPhase("over"); FX.lose(); }
    }
    // eslint-disable-next-line
  }, [pHand, cpuHands, phase, log]);

  const afterPlay = (b) => { setBusy(true); setBanner(b); setTimeout(() => { setBusy(false); setBanner(""); setVer((v) => v + 1); }, 1300); };

  const checkCard = (card, w, isLast) => {
    if (w.length < MIN_LEN) return `${MIN_LEN}文字以上で!`;
    if (isLast && w.length < LAST_MIN) return `最後の1枚は${LAST_MIN}文字以上!`;
    const t = tailChar(w);
    if (t === "ん") return "「ん」で終わる言葉は出せない";
    if (card.type === "letter" && t !== card.ch) return `この札は「${card.ch}」で終わる言葉`;
    if (card.type === "dan" && !A_DAN.includes(t)) return "あ段で終わる言葉!";
    if (card.type === "len5" && w.length !== 5) return "ちょうど5文字で!";
    if (card.type === "len6" && w.length !== 6) return "ちょうど6文字で!";
    return null;
  };
  const canAct = cfg.realtime ? !busy : turn === 0;

  const submit = () => {
    if (phase !== "playing" || !canAct) return;
    if (sel === null) return reject("手札を選んでね");
    const w = normalize(input);
    if (!w) return;
    if (headChar(w) !== field) return reject(`「${field}」で始まる言葉じゃない`);
    if (!dict.kanaSet.has(w)) return reject("辞書にない言葉");
    if (used.has(w)) return reject("すでに使われた言葉");
    const card = pHand[sel];
    const err = checkCard(card, w, pHand.length === 1);
    if (err) return reject(err);
    if (!cfg.realtime) clearInterval(timerRef.current);
    let praiseText, tier;
    if (w.length >= 8) { FX.grand(); praiseText = "やんごとなき一手…!"; tier = 3; }
    else if (w.length >= 5) { FX.special(); praiseText = "お見事!"; tier = 2; }
    else { FX.ok(); praiseText = "良し"; tier = 1; }
    setPraise({ t: praiseText, tier });
    setTimeout(() => setPraise(null), 1200);
    const disp = dict.display.get(w);
    const shown = disp ? `${disp}(${w})` : w;
    setUsed((u) => new Set(u).add(w));
    setScores((s) => ({ ...s, p: (s.p || 0) + w.length }));
    const nh = pHand.filter((_, i) => i !== sel);
    setPHand(nh);
    if (nh.length === 1) FX.uno();
    pushLog({ who: "p", text: `${shown} 【${cardLabel(card)}】残り${nh.length}枚${nh.length === 1 ? " — リーチ!" : ""}` });
    setLastWords((lw) => ({ ...lw, p: shown }));
    if (cfg.realtime) afterPlay(`あなた: ${shown} → 次は「${tailChar(w)}」`);
    setField(tailChar(w));
    setSel(null); setInput(""); setMsg("");
    if (!cfg.realtime) setTurn(1);
  };
  const doDraw = (isTimeout = false) => {
    if (phase !== "playing" || !canAct) return;
    if (!cfg.realtime) clearInterval(timerRef.current);
    FX.draw();
    const c = drawCard();
    setPHand((h) => [...h, c]);
    pushLog({ who: "p", text: `${isTimeout ? "時間切れ — " : ""}1枚引いた(${cardLabel(c)})` });
    setSel(null); setMsg("");
    if (cfg.realtime) setVer((v) => v + 1);
    else { setInput(""); setTurn(1); }
  };
  const reject = (r) => { FX.error(); setMsg(r); setFlash(true); setTimeout(() => setFlash(false), 400); };

  const findPlay = (hand) => {
    const pool = (dict.byHead.get(field) || []).filter((x) => !used.has(x) && tailChar(x) !== "ん");
    let order = hand.map((_, i) => i);
    if (cfg.level === "つよい") {
      order = order.sort((a, b) => {
        const wa = hand[a].type === "letter" ? (DICT.weights[hand[a].ch] || 0) : 99;
        const wb = hand[b].type === "letter" ? (DICT.weights[hand[b].ch] || 0) : 99;
        return wa - wb;
      });
    } else order = order.sort(() => Math.random() - 0.5);
    const searchPool = cfg.level === "よわい" ? pool.sort(() => Math.random() - 0.5).slice(0, Math.max(20, Math.floor(pool.length * 0.3))) : pool;
    for (const i of order) {
      const card = hand[i];
      const isLast = hand.length === 1;
      const minL = isLast ? LAST_MIN : MIN_LEN;
      let cand;
      if (card.type === "letter") cand = searchPool.filter((x) => tailChar(x) === card.ch && x.length >= minL);
      else if (card.type === "dan") cand = searchPool.filter((x) => A_DAN.includes(tailChar(x)) && x.length >= minL);
      else if (card.type === "len5") cand = searchPool.filter((x) => x.length === 5);
      else cand = searchPool.filter((x) => x.length === 6);
      if (cand.length > 0) return { idx: i, card, word: cand[Math.floor(Math.random() * cand.length)] };
    }
    return null;
  };
  const applyCpuPlay = (idx, play) => {
    FX.cpu();
    const disp = dict.display.get(play.word);
    const shown = disp ? `${disp}(${play.word})` : play.word;
    setUsed((u) => new Set(u).add(play.word));
    setScores((s) => ({ ...s, [idx]: (s[idx] || 0) + play.word.length }));
    setCpuHands((hs) => hs.map((h, j) => (j === idx ? h.filter((_, i) => i !== play.idx) : h)));
    const rem = cpuHands[idx].length - 1;
    if (rem === 1) FX.uno();
    pushLog({ who: "c", text: `${CPU_NAMES[idx]}: ${shown} 【${cardLabel(play.card)}】残り${rem}枚${rem === 1 ? " — リーチ!" : ""}` });
    setLastWords((lw) => ({ ...lw, [idx]: shown }));
    setField(tailChar(play.word));
    setMsg("");
    return rem;
  };
  const cpuDraws = (idx) => {
    FX.draw();
    const c = drawCard();
    setCpuHands((hs) => hs.map((h, j) => (j === idx ? [...h, c] : h)));
    pushLog({ who: "c", text: `${CPU_NAMES[idx]}、1枚引いた` });
    setLastWords((lw) => ({ ...lw, [idx]: "(1枚引いた)" }));
  };

  useEffect(() => {
    if (cfg.realtime || phase !== "playing" || turn === 0) return;
    const idx = turn - 1;
    const t = setTimeout(() => {
      const nextTurn = turn >= cfg.cpus ? 0 : turn + 1;
      const play = findPlay(cpuHands[idx] || []);
      if (!play) { cpuDraws(idx); setTurn(nextTurn); return; }
      const rem = applyCpuPlay(idx, play);
      if (rem > 0) setTurn(nextTurn);
    }, 900 + Math.random() * 1100);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [turn, phase]);

  useEffect(() => {
    if (!cfg.realtime || phase !== "playing" || busy) return;
    const [lo, hi] = KARUTA_DELAY[cfg.level];
    const timers = [];
    cpuHands.forEach((hand, idx) => {
      if (hand.length === 0) return;
      timers.push(setTimeout(() => {
        const play = findPlay(hand);
        if (!play) { cpuDraws(idx); setVer((v) => v + 1); return; }
        const disp = dict.display.get(play.word);
        const shown = disp ? `${disp}(${play.word})` : play.word;
        applyCpuPlay(idx, play);
        afterPlay(`${CPU_NAMES[idx]}: ${shown} → 次は「${tailChar(play.word)}」`);
      }, lo + Math.random() * (hi - lo)));
    });
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line
  }, [phase, busy, ver, field]);

  if (phase === "over") {
    const rows = [
      { key: "p", name: "あなた", rest: pHand.length, score: scores.p || 0, me: true },
      ...cpuHands.map((h, i) => ({ key: "c" + i, name: CPU_NAMES[i], rest: h.length, score: scores[i] || 0 })),
    ].sort((a, b) => a.rest - b.rest || b.score - a.score);
    const myRank = rows.findIndex((r) => r.me) + 1;
    const won = myRank === 1;
    return (
      <SafeAreaView style={st.app}>
        <ScrollView contentContainerStyle={{ padding: 16, alignItems: "center" }}>
          <View style={[st.titleCard, { borderColor: won ? C.gold : "#666" }]}>
            <Text style={[st.titleKana, { color: won ? C.red : "#555" }]}>{won ? "勝" : String(myRank)}</Text>
          </View>
          <Text style={st.h1}>{won ? "語彙王!" : myRank + "位"}</Text>
          <Text style={st.sub}>{won ? "手札を使い切った!" : rows[0].name + "が先に上がった(あなたの残り" + pHand.length + "枚)"}</Text>
          <View style={{ width: "100%", maxWidth: 420, marginTop: 14, marginBottom: 10 }}>
            {rows.map((r, i) => (
              <View key={r.key} style={{ flexDirection: "row", alignItems: "center", backgroundColor: r.me ? "#1E2A46" : C.panel2, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 12, marginBottom: 5, borderWidth: r.me ? 1.5 : 0, borderColor: C.gold }}>
                <Text style={{ width: 36, color: i === 0 ? C.gold : C.dim, fontSize: 15, fontWeight: "800" }}>{i + 1}位</Text>
                <Text style={{ flex: 1, color: C.ink, fontSize: 14, fontWeight: r.me ? "700" : "400" }}>{r.name}</Text>
                <Text style={{ width: 60, textAlign: "right", color: C.gold, fontSize: 14, fontWeight: "700" }}>{r.score}点</Text>
                <Text style={{ width: 58, textAlign: "right", color: r.rest === 0 ? "#7ED491" : C.faint, fontSize: 12 }}>{r.rest === 0 ? "あがり" : "残" + r.rest}</Text>
              </View>
            ))}
          </View>
          <Text style={[st.tiny, { marginBottom: 14, textAlign: "center" }]}>順位は残り枚数の少ない順。同数なら得点(出した言葉の文字数の合計)で決まります</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TouchableOpacity style={st.primaryBtn} onPress={start}><Text style={st.primaryText}>もう一局</Text></TouchableOpacity>
            <TouchableOpacity style={[st.primaryBtn, { backgroundColor: C.line }]} onPress={onExit}><Text style={st.primaryText}>設定へ</Text></TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={st.app}>
      <View style={{ flex: 1, padding: 12, alignItems: "center" }}>
        <View style={{ width: "100%", gap: 3, marginBottom: 4 }}>
          {cpuHands.map((h, i) => (
            <View key={i} style={[st.cpuRow, { opacity: !cfg.realtime && turn !== i + 1 ? 0.55 : 1 }]}>
              <View style={{ width: 108 }}>
                <Text style={st.tiny}>{CPU_NAMES[i]} <Text style={{ color: C.gold }}>{scores[i] || 0}点</Text>{!cfg.realtime && turn === i + 1 ? " 考え中" : ""}</Text>
                <Text style={st.lastWord} numberOfLines={1}>{lastWords[i] || "—"}</Text>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 3, flex: 1 }}>
                {h.map((_, j) => <View key={j} style={st.cardBack} />)}
              </View>
              <Text style={[st.tiny, { width: 44, textAlign: "right", color: h.length === 1 ? C.redSoft : C.faint }]}>{h.length}枚{h.length === 1 ? "!" : ""}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[st.eyebrow, cfg.realtime && busy && { color: C.gold, fontWeight: "700" }]}>
            {cfg.realtime ? (busy ? banner : "早い者勝ち!") : (turn === 0 ? "あなたの番" : `${CPU_NAMES[turn - 1]}の番…`)}
          </Text>
          <Text style={[st.tiny, { color: C.gold }]}>あなた {scores.p || 0}点</Text>
          <TouchableOpacity onPress={() => confirmExit(onExit)}><Text style={st.exitMini}>抜ける</Text></TouchableOpacity>
        </View>
        <Karuta ch={field} alert={flash} />
        {!cfg.realtime && turn === 0 && (
          <View style={st.timerTrack}>
            <View style={[st.timerFill, { width: `${(timeLeft / 20) * 100}%`, backgroundColor: timeLeft <= 6 ? C.red : C.gold }]} />
          </View>
        )}
        {praise && <Text style={[st.praise, praise.tier === 2 && st.praise2, praise.tier === 3 && st.praise3]}>{praise.t}</Text>}
        {!!msg && <Text style={st.msg}>{msg}</Text>}
        {sel !== null && <Text style={[st.tiny, { color: C.gold }]}>{cardDesc(pHand[sel])}</Text>}
        <View style={st.inputRow}>
          <View style={st.kanaField}>
            <Text style={input ? st.kanaText : st.kanaPh}>{input || (sel !== null ? `「${field}」→「${cardLabel(pHand[sel])}」` : "まず手札を選ぶ")}</Text>
          </View>
          <TouchableOpacity style={[st.submitBtn, !canAct && { opacity: 0.4 }]} disabled={!canAct} onPress={submit}>
            <Text style={st.submitText}>出す</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[st.submitBtn, { backgroundColor: C.line }, !canAct && { opacity: 0.4 }]} disabled={!canAct} onPress={() => doDraw(false)}>
            <Text style={st.submitText}>引く</Text>
          </TouchableOpacity>
        </View>
        <View style={st.chipsWrapL}>
          {pHand.map((c, i) => (
            <TouchableOpacity key={i}
              style={[st.handCard, c.type !== "letter" && st.handCardSp, sel === i && st.handCardSel]}
              onPress={() => { setSel(sel === i ? null : i); setMsg(""); }}>
              <Text style={[st.handCardText, c.type !== "letter" && { color: C.gold, fontSize: 15 }]}>{cardLabel(c)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <KanaBoard disabled={!canAct}
          onChar={(c) => setInput((s) => s + c)}
          onMod={() => setInput((s) => (s ? s.slice(0, -1) + kbCycle(s[s.length - 1]) : s))}
          onModTo={(k) => setInput((s) => (s ? s.slice(0, -1) + modTo(s[s.length - 1], k) : s))}
          onBack={() => setInput((s) => s.slice(0, -1))} />
        <ScrollView style={st.log}>
          {log.map((e, i) => (
            <Text key={i} style={{ color: e.who === "p" ? C.ink : C.dim, fontSize: 12, lineHeight: 20 }}>
              {e.who === "p" ? "▶ " : "◀ "}{e.text}
            </Text>
          ))}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

// ============================================================
// ことば辞書(カテゴリビューア)
// ============================================================
const GYO_FILTER = { あ: "あいうえお", か: "かきくけこがぎぐげご", さ: "さしすせそざじずぜぞ", た: "たちつてとだぢづでど", な: "なにぬねの", は: "はひふへほばびぶべぼぱぴぷぺぽ", ま: "まみむめも", や: "やゆよ", ら: "らりるれろ", わ: "わを" };
function DictViewer({ dict, onExit }) {
  const cats = [...dict.cats.keys()];
  const [cat, setCat] = useState(cats[0]);
  const [gyo, setGyo] = useState(null);
  const words = useMemo(() => {
    let list = dict.cats.get(cat) || [];
    if (gyo) list = list.filter((w) => GYO_FILTER[gyo].includes(headChar(w)));
    return list.slice(0, 400);
  }, [cat, gyo]);
  return (
    <SafeAreaView style={st.app}>
      <View style={{ flex: 1, padding: 12 }}>
        <View style={st.setHead}>
          <TouchableOpacity style={st.backBtn} onPress={onExit}><Text style={st.backText}>←</Text></TouchableOpacity>
          <Text style={st.h2}>ことば辞書</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 8 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {cats.map((c) => <Chip key={c} on={cat === c} label={c} onPress={() => setCat(c)} />)}
          </View>
        </ScrollView>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
          {Object.keys(GYO_FILTER).map((g) => (
            <TouchableOpacity key={g} style={[st.kanaMini, gyo === g && { borderColor: C.gold, backgroundColor: "#232F4E" }]} onPress={() => { SND.play("tap"); setGyo(gyo === g ? null : g); }}>
              <Text style={st.kbKeyText}>{g}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={st.tiny}>{cat}{gyo ? ` × ${gyo}行` : ""} — {words.length}語(赤=「ん」で終わる地雷)</Text>
        <FlatList
          style={{ flex: 1, marginTop: 6 }}
          data={words}
          keyExtractor={(w) => w}
          initialNumToRender={30}
          renderItem={({ item: w }) => {
            const d = dict.display.get(w);
            const isN = endsWithN(w);
            return <Text style={{ color: isN ? C.redSoft : C.ink, fontSize: 14, lineHeight: 25 }}>{d ? `${d}(${w})` : w}{isN ? " ⚠" : ""}</Text>;
          }}
        />
      </View>
    </SafeAreaView>
  );
}

// ---------- スタイル ----------
const st = StyleSheet.create({
  app: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, gap: 14 },
  titleCard: { width: 100, height: 136, backgroundColor: C.card, borderRadius: 8, borderWidth: 3, borderColor: C.gold, alignItems: "center", justifyContent: "center" },
  titleKana: { fontSize: 60, color: "#1A1A1A", fontWeight: "600" },
  h1: { fontSize: 26, color: C.ink, letterSpacing: 3, fontWeight: "700" },
  h2: { fontSize: 18, color: C.ink, fontWeight: "700" },
  sub: { color: C.dim, fontSize: 13, textAlign: "center" },
  modeBtn: { backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.line, borderRadius: 14, padding: 16, width: "100%" },
  modeName: { fontSize: 18, color: C.ink, fontWeight: "700", marginBottom: 4 },
  modeDesc: { fontSize: 12, color: C.dim },
  setHead: { flexDirection: "row", alignItems: "center", gap: 10, width: "100%", maxWidth: 420, marginBottom: 12 },
  backBtn: { backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.line, borderRadius: 8, width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  backText: { color: C.ink, fontSize: 16 },
  setRow: { width: "100%", maxWidth: 420, marginBottom: 10 },
  setLabel: { fontSize: 12, color: C.dim, marginBottom: 6 },
  setChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.line, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14 },
  chipOn: { borderColor: C.gold, backgroundColor: "#232F4E" },
  chipText: { fontSize: 13, color: C.dim },
  primaryBtn: { backgroundColor: C.red, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 32, marginTop: 8 },
  primaryText: { color: C.card, fontSize: 15, fontWeight: "700", letterSpacing: 2 },
  exitMini: { color: C.dim, fontSize: 12, borderWidth: 1, borderColor: C.line, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 4, overflow: "hidden" },
  scoreboard: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", width: "100%", maxWidth: 420, marginBottom: 6 },
  scoreSide: { alignItems: "center", width: 110 },
  scoreLabel: { fontSize: 12, color: C.dim },
  scoreNum: { fontSize: 30, fontWeight: "800", color: C.ink },
  scoreTarget: { fontSize: 11, color: C.faint, textAlign: "center" },
  tiny: { fontSize: 10, color: C.faint, marginTop: 2 },
  lastWord: { fontSize: 10, color: C.dim, marginTop: 1 },
  eyebrow: { fontSize: 12, color: C.dim, marginBottom: 6, minHeight: 16 },
  karuta: { width: 96, height: 128, backgroundColor: C.card, borderRadius: 8, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  karutaCorner: { position: "absolute", top: 8, left: 8, width: 12, height: 12, backgroundColor: C.red, borderTopLeftRadius: 6, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  karutaChar: { fontSize: 66, color: "#1A1A1A", fontWeight: "600" },
  timerTrack: { width: "70%", maxWidth: 280, height: 6, backgroundColor: C.panel, borderRadius: 3, overflow: "hidden", marginBottom: 4 },
  timerFill: { height: "100%" },
  msg: { color: C.redSoft, fontSize: 12, fontWeight: "600", minHeight: 16 },
  praise: { color: C.dim, fontSize: 14, fontWeight: "700" },
  praise2: { color: C.gold, fontSize: 17 },
  praise3: { color: "#FFD97A", fontSize: 21, letterSpacing: 3 },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 5, justifyContent: "center", marginBottom: 4, maxWidth: 420 },
  chipsWrapL: { flexDirection: "row", flexWrap: "wrap", gap: 5, width: "100%", maxWidth: 420, marginBottom: 6 },
  badge: { backgroundColor: C.line, color: C.gold, fontSize: 10, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 12, overflow: "hidden", fontWeight: "600" },
  badgeHot: { backgroundColor: "#3A1512", color: C.redSoft, borderWidth: 1, borderColor: C.red },
  catChip: { backgroundColor: "#2E2A14", color: "#F4C542", fontSize: 9, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, overflow: "hidden" },
  inputRow: { flexDirection: "row", gap: 6, width: "100%", maxWidth: 420, marginBottom: 6 },
  kanaField: { flex: 1, backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, minHeight: 42, justifyContent: "center" },
  kanaText: { color: C.ink, fontSize: 16, letterSpacing: 1 },
  kanaPh: { color: C.faint, fontSize: 13 },
  submitBtn: { backgroundColor: C.red, borderRadius: 10, paddingHorizontal: 16, justifyContent: "center" },
  submitText: { color: C.card, fontSize: 14, fontWeight: "700" },
  kb: { width: "100%", maxWidth: 420, gap: 4, marginBottom: 6 },
  kbRow: { flexDirection: "row", gap: 4 },
  kbKey: { flex: 1, height: 47, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  kbKeyText: { color: C.ink, fontSize: 20 },
  fkey: { height: 56 },
  kbToggle: { paddingVertical: 4, paddingHorizontal: 10 },
  fpop: { position: "absolute", top: -64, alignSelf: "center", zIndex: 30, elevation: 8 },
  fpopRow: { flexDirection: "row" },
  fcell: { width: 40, height: 40, margin: 1, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  fon: { backgroundColor: "#E8B84B", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  fc: { backgroundColor: "#FDF6E3" },
  fch: { color: "#10182B", fontSize: 19, fontWeight: "700" },
  mcard: { width: 48, height: 64, backgroundColor: "#FDFBF4", borderWidth: 2, borderColor: "#C9BFA6", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  mcardTxt: { color: "#1A1A1A", fontSize: 24, fontWeight: "700" },
  mcardSel: { width: 42, height: 56, backgroundColor: "#2E2A14", borderWidth: 2, borderColor: C.gold, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  mcardSelTxt: { color: C.gold, fontSize: 21, fontWeight: "700" },
  mpts: { position: "absolute", right: 3, bottom: 1, fontSize: 9, color: "#8A7A5A" },
  mptsSel: { position: "absolute", right: 3, bottom: 1, fontSize: 9, color: "#9c8a4a" },
  mdash: { borderStyle: "dashed", borderColor: C.red },
  mword: { backgroundColor: "#1B2E22", borderWidth: 1.5, borderColor: "#4BC98A", borderRadius: 9, paddingVertical: 6, paddingHorizontal: 12 },
  mpile: { width: 60, height: 78, backgroundColor: "#FDFBF4", borderWidth: 2, borderColor: "#C9BFA6", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  mpileBack: { backgroundColor: C.panel, borderColor: C.line },
  mpileCh: { color: "#1A1A1A", fontSize: 30, fontWeight: "600", lineHeight: 34 },
  mGlow: { borderColor: C.gold, borderWidth: 2.5 },
  kanaMini: { width: 30, height: 30, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  costPip: { width: 16, height: 7, borderRadius: 4 },
  abBtn: { backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.gold, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 11 },
  abOff: { borderColor: C.line },
  abArmed: { backgroundColor: "#3A3010" },
  abBtnText: { color: C.ink, fontSize: 12, fontWeight: "600" },
  abilityGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, width: "100%", maxWidth: 420, justifyContent: "space-between" },
  abCard: { backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.line, borderRadius: 12, padding: 11, width: "48%" },
  abCardOn: { borderColor: C.gold, backgroundColor: "#232F4E" },
  abName: { fontSize: 13, color: C.ink, fontWeight: "700" },
  onceBadge: { fontSize: 9, backgroundColor: C.red, color: C.card, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1, marginLeft: "auto", overflow: "hidden" },
  abDesc: { fontSize: 10.5, color: C.dim, marginTop: 5, lineHeight: 15 },
  cpuRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardBack: { width: 15, height: 22, backgroundColor: C.line, borderWidth: 1, borderColor: "#3A4770", borderRadius: 3 },
  handCard: { width: 44, height: 60, backgroundColor: C.card, borderWidth: 2, borderColor: "#C9BFA6", borderRadius: 7, alignItems: "center", justifyContent: "center" },
  handCardSp: { backgroundColor: "#2E2A14", borderColor: C.gold },
  handCardSel: { borderColor: C.red, transform: [{ translateY: -6 }] },
  handCardText: { fontSize: 21, fontWeight: "700", color: "#1A1A1A" },
  log: { width: "100%", maxWidth: 420, maxHeight: 78, backgroundColor: C.panel2, borderRadius: 10, padding: 8, marginTop: "auto" },
});
