"use strict";

const storageKey = "nuomi-pet-v1";
const statNames = petModel.stats;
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

function readState() {
  try {
    return petModel.read(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    storageNote.hidden = false;
    return petModel.read(null);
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

function statusText() {
  if (state.sleeping) return "打盹中";
  if (state.hunger < 35) return "有点饿了";
  if (state.energy < 25) return "想休息一下";
  return state.mood >= 60 ? "精神不错" : "想要你陪";
}

function render() {
  byId("pet-name").textContent = state.name;
  byId("talk-label").textContent = `和${state.name}说话`;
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

function commitCare(action, name) {
  const operation = { action, name, at: Date.now() };
  const feedback = petModel.apply(state, operation);
  save();
  render();
  window.dispatchEvent(new CustomEvent("pet-operation", { detail: operation }));
  return respond(...feedback);
}

function care(action) {
  const operation = action === "nap" ? (state.sleeping ? "wake" : "sleep") : action;
  return commitCare(operation);
}

function acceptSyncedPet(snapshot, pending) {
  state = petModel.read(snapshot);
  for (const operation of pending) petModel.apply(state, operation);
  refresh();
  save();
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
  commitCare("rename", name);
  renameDialog.close();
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
  petModel.advance(state);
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
