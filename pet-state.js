"use strict";

const petModel = (() => {
  const stats = ["hunger", "mood", "energy"];
  const clamp = (value) => Math.min(100, Math.max(0, value));
  const careActions = ["pet", "feed", "play", "nap", "sleep", "wake"];

  function read(raw, now = Date.now()) {
    return {
      name: typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 12) : "糯米",
      hunger: Number.isFinite(raw?.hunger) ? clamp(raw.hunger) : 74,
      mood: Number.isFinite(raw?.mood) ? clamp(raw.mood) : 78,
      energy: Number.isFinite(raw?.energy) ? clamp(raw.energy) : 82,
      sleeping: raw?.sleeping === true,
      updatedAt: Number.isFinite(raw?.updatedAt) ? Math.min(now, Math.max(0, raw.updatedAt)) : now
    };
  }

  function advance(state, now = Date.now()) {
    const hours = Math.max(0, now - state.updatedAt) / 3600000;
    state.hunger = clamp(state.hunger - Math.min(hours * 2.5, 30));
    state.mood = clamp(state.mood - Math.min(hours * 1.7, 24));
    state.energy = clamp(state.energy + (state.sleeping ? hours * 32 : -Math.min(hours * 1.2, 18)));
    state.updatedAt = Math.max(state.updatedAt, now);
  }

  function apply(state, operation, now = Date.now()) {
    const { action, name, at = now } = operation;
    advance(state, Math.min(at, now));
    if (action === "rename") {
      state.name = name.trim().slice(0, 12);
      return ["喵，我记住我的名字啦。", "♡"];
    }
    if (state.sleeping && (action === "feed" || action === "play")) return ["小猫在睡觉，先叫醒它吧", "💤"];
    switch (action) {
      case "pet":
        state.mood = clamp(state.mood + 5);
        return state.sleeping ? ["小猫在梦里打呼噜", "♡"] : ["呼噜呼噜……还想再摸一下", "♡", "pet"];
      case "feed":
        if (state.hunger >= 95) return ["肚子已经饱饱的啦", "♡"];
        state.hunger = clamp(state.hunger + 17);
        state.mood = clamp(state.mood + 3);
        return ["嚼嚼嚼……好吃！", "🐟", "feed"];
      case "play":
        if (state.energy < 14) return ["有点累啦，等我睡一会儿", "💤"];
        state.energy = clamp(state.energy - 10);
        state.hunger = clamp(state.hunger - 5);
        state.mood = clamp(state.mood + 12);
        return ["扑到啦！再来一次", "✦", "play"];
      case "nap":
      case "sleep":
      case "wake": {
        const sleeping = action === "nap" ? !state.sleeping : action === "sleep";
        if (sleeping && !state.sleeping) state.energy = clamp(state.energy + 10);
        state.sleeping = sleeping;
        return [sleeping ? "蜷成一团，晚安喵" : "伸个懒腰，醒啦！", sleeping ? "💤" : "☀"];
      }
    }
  }

  return { stats, read, advance, apply, careActions };
})();
