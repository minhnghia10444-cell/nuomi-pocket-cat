"use strict";

const storageKey = "nuomi-pet-v1";
const statNames = ["hunger", "mood", "energy"];
const defaults = { name: "糯米", hunger: 74, mood: 78, energy: 82, sleeping: false };
const byId = (id) => document.getElementById(id);
const room = document.querySelector(".room");
const cat = byId("pet-cat");
const message = byId("pet-message");
const reaction = byId("reaction");
const napButton = document.querySelector('[data-care="nap"]');
const storageNote = byId("storage-note");
let animationTimer;
let messageTimer;
let state = readState();

function clamp(value) {
  return Math.min(100, Math.max(0, value));
}

function readState() {
  const now = Date.now();
  const saved = { ...defaults, updatedAt: now };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey));
    if (!raw || typeof raw !== "object") return saved;
    if (typeof raw.name === "string" && raw.name.trim()) saved.name = raw.name.trim().slice(0, 12);
    for (const stat of statNames) {
      if (Number.isFinite(raw[stat])) saved[stat] = clamp(raw[stat]);
    }
    saved.sleeping = raw.sleeping === true;
    if (Number.isFinite(raw.updatedAt)) saved.updatedAt = Math.min(now, raw.updatedAt);
  } catch {
    storageNote.hidden = !storageUnavailable();
  }
  return saved;
}

function storageUnavailable() {
  try {
    localStorage.getItem(storageKey);
    return false;
  } catch {
    return true;
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    storageNote.hidden = true;
  } catch {
    storageNote.hidden = false;
  }
}

function passTime() {
  const now = Date.now();
  const hours = Math.max(0, now - state.updatedAt) / 3600000;
  state.hunger = clamp(state.hunger - Math.min(hours * 2.5, 30));
  state.mood = clamp(state.mood - Math.min(hours * 1.7, 24));
  state.energy = clamp(state.energy + (state.sleeping ? hours * 32 : -Math.min(hours * 1.2, 18)));
  state.updatedAt = now;
}

function statusText() {
  if (state.sleeping) return "打盹中";
  if (state.hunger < 35) return "有点饿了";
  if (state.energy < 25) return "想休息一下";
  return state.mood >= 60 ? "精神不错" : "想要你陪";
}

function render() {
  byId("pet-name").textContent = state.name;
  byId("pet-status").textContent = statusText();
  cat.setAttribute("aria-label", `摸摸${state.name}`);
  room.dataset.sleeping = String(state.sleeping);
  napButton.setAttribute("aria-pressed", String(state.sleeping));
  byId("nap-label").textContent = state.sleeping ? "叫醒它" : "睡一会";
  for (const stat of statNames) byId(stat).value = Math.round(state[stat]);
}

function restMessage() {
  return state.sleeping ? "嘘……小猫在打盹" : "点点我，摸摸头";
}

function respond(text, emoji, motion) {
  message.textContent = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { message.textContent = restMessage(); }, 3200);
  clearTimeout(animationTimer);
  delete cat.dataset.motion;
  reaction.classList.remove("active");
  if (emoji) {
    reaction.textContent = emoji;
    void reaction.offsetWidth;
    reaction.classList.add("active");
  }
  if (motion) cat.dataset.motion = motion;
  animationTimer = setTimeout(() => {
    delete cat.dataset.motion;
    reaction.classList.remove("active");
  }, 1200);
  return text;
}

function care(action) {
  passTime();
  if (state.sleeping && action !== "nap" && action !== "pet") {
    return respond("小猫在睡觉，先叫醒它吧", "💤");
  }

  switch (action) {
    case "pet":
      state.mood = clamp(state.mood + 5);
      respond(state.sleeping ? "小猫在梦里打呼噜" : "呼噜呼噜……还想再摸一下", "♡", state.sleeping ? "" : "pet");
      break;
    case "feed":
      if (state.hunger >= 95) {
        return respond("肚子已经饱饱的啦", "♡");
      }
      state.hunger = clamp(state.hunger + 17);
      state.mood = clamp(state.mood + 3);
      respond("嚼嚼嚼……好吃！", "🐟", "feed");
      break;
    case "play":
      if (state.energy < 14) {
        return respond("有点累啦，等我睡一会儿", "💤");
      }
      state.energy = clamp(state.energy - 10);
      state.hunger = clamp(state.hunger - 5);
      state.mood = clamp(state.mood + 12);
      respond("扑到啦！再来一次", "✦", "play");
      break;
    case "nap":
      state.sleeping = !state.sleeping;
      if (state.sleeping) state.energy = clamp(state.energy + 10);
      respond(state.sleeping ? "蜷成一团，晚安喵" : "伸个懒腰，醒啦！", state.sleeping ? "💤" : "☀");
      break;
    default:
      return;
  }
  render();
  save();
  return message.textContent;
}

cat.addEventListener("click", () => care("pet"));
for (const button of document.querySelectorAll("[data-care]")) {
  button.addEventListener("click", () => care(button.dataset.care));
}

const renameDialog = byId("rename-dialog");
const input = byId("rename-input");
byId("open-rename").addEventListener("click", () => {
  input.value = state.name;
  input.setCustomValidity("");
  renameDialog.showModal();
  input.select();
});
input.addEventListener("input", () => input.setCustomValidity(""));
byId("rename-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = input.value.trim();
  if (!name) {
    input.setCustomValidity("请给小猫填一个名字。");
    input.reportValidity();
    return;
  }
  state.name = name;
  save();
  render();
  renameDialog.close();
  respond(`喵！我叫${name}`, "♡");
});

const install = byId("open-install");
install.hidden = Boolean(navigator.standalone || matchMedia("(display-mode: standalone)").matches);
install.addEventListener("click", () => byId("install-dialog").showModal());
for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}

const focusButton = byId("toggle-focus");
const focusNote = byId("focus-note");
let wakeLock;

async function keepScreenOn() {
  if (focusButton.getAttribute("aria-pressed") !== "true" || document.hidden || wakeLock) return;
  focusNote.hidden = false;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (focusButton.getAttribute("aria-pressed") !== "true" || document.hidden || wakeLock) {
      await lock.release();
      return;
    }
    wakeLock = lock;
    focusNote.textContent = "陪伴模式已保持屏幕常亮";
    lock.addEventListener("release", () => {
      if (wakeLock !== lock) return;
      wakeLock = undefined;
      focusNote.textContent = "当前由系统管理屏幕亮度";
    }, { once: true });
  } catch {
    focusNote.textContent = "当前由系统管理屏幕亮度";
  }
}

focusButton.addEventListener("click", () => {
  const active = focusButton.getAttribute("aria-pressed") !== "true";
  focusButton.setAttribute("aria-pressed", String(active));
  focusButton.querySelector("span").textContent = active ? "退出沉浸" : "沉浸模式";
  document.body.classList.toggle("immersive", active);
  if (active) {
    window.scrollTo(0, 0);
    keepScreenOn();
  } else {
    const lock = wakeLock;
    wakeLock = undefined;
    lock?.release().catch(() => {});
    focusNote.hidden = true;
  }
});

function refresh() {
  passTime();
  render();
}

refresh();
message.textContent = restMessage();
window.addEventListener("pageshow", refresh);
window.addEventListener("pagehide", save);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    refresh();
    keepScreenOn();
  } else {
    save();
  }
});
window.addEventListener("storage", (event) => {
  if (event.key === storageKey) {
    state = readState();
    refresh();
    message.textContent = restMessage();
  }
});
setInterval(refresh, 60000);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
