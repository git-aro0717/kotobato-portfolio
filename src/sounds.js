// 音管理 — 琴SE + 密やかBGM
import { Audio } from "expo-av";

const FILES = {
  tap: require("../assets/sounds/tap.wav"),
  ok1: require("../assets/sounds/ok1.wav"),
  ok2: require("../assets/sounds/ok2.wav"),
  ok3: require("../assets/sounds/ok3.wav"),
  miss: require("../assets/sounds/miss.wav"),
  penalty: require("../assets/sounds/penalty.wav"),
  pass: require("../assets/sounds/pass.wav"),
  draw: require("../assets/sounds/draw.wav"),
  cpu: require("../assets/sounds/cpu.wav"),
  uno: require("../assets/sounds/uno.wav"),
  win: require("../assets/sounds/win.wav"),
  lose: require("../assets/sounds/lose.wav"),
  bgm: require("../assets/sounds/bgm.wav"),
};
const VOL = { tap: 0.25, cpu: 0.45, bgm: 0.18 };

const store = { sounds: {}, on: true, ready: false };

export const SND = {
  init: async () => {
    if (store.ready) return;
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      for (const [k, mod] of Object.entries(FILES)) {
        const { sound } = await Audio.Sound.createAsync(mod, {
          volume: VOL[k] ?? 0.7,
          isLooping: k === "bgm",
        });
        store.sounds[k] = sound;
      }
      store.ready = true;
    } catch (e) {}
  },
  play: (k) => {
    const s = store.sounds[k];
    if (s && store.on) s.replayAsync().catch(() => {});
  },
  bgm: (on) => {
    const b = store.sounds.bgm;
    if (!b) return;
    if (on && store.on) b.playAsync().catch(() => {});
    else b.pauseAsync().catch(() => {});
  },
  setOn: (v) => { store.on = v; if (!v) SND.bgm(false); },
  isOn: () => store.on,
};
