"use strict";

const petConnection = (() => {
  const panel = byId("sync-dialog");
  const status = byId("sync-status");
  const link = byId("sync-link");
  const create = byId("sync-create");
  const join = byId("sync-join");
  const copy = byId("sync-copy");
  const secretKey = "nuomi-sync-key";
  const pendingPrefix = "nuomi-sync-operation:";
  const siteOrigin = "https://nuomi-pocket-cat.branchingburr32.chatgpt.site";
  const apiOrigin = location.origin === siteOrigin ? location.origin : siteOrigin;
  const endpoint = new URL("/api/pet", apiOrigin);
  const tokenPattern = /^[a-f0-9]{64}$/;
  let key;
  try { key = localStorage.getItem(secretKey); } catch {}
  const fragment = new URLSearchParams(location.hash.slice(1));
  let invite = fragment.get("connect");
  if (fragment.has("connect")) {
    fragment.delete("connect");
    const clean = new URL(location.href);
    clean.hash = fragment.toString();
    history.replaceState(null, "", clean);
  }
  if (!tokenPattern.test(invite)) invite = "";
  if (!tokenPattern.test(key)) key = "";
  let appliedRevision = -1;
  let running = false;
  let refreshRequested = false;

  function setStatus(text) { status.textContent = text; }

  function showLink() {
    create.hidden = Boolean(key || invite);
    join.hidden = !invite;
    byId("sync-address").hidden = !key || Boolean(invite);
    byId("sync-paste").hidden = Boolean(key || invite);
    if (!key || invite) return;
    const url = new URL(location.href);
    url.hash = new URLSearchParams({ connect: key }).toString();
    link.value = url.href;
  }

  async function call(secret, method = "GET", payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11000);
    try {
      const response = await fetch(endpoint, {
        method, signal: controller.signal, cache: "no-store",
        headers: { Authorization: `Bearer ${secret}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {})
      });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function outbox(secret) {
    const prefix = `${pendingPrefix}${secret}:`;
    return Object.keys(localStorage)
      .filter((item) => item.startsWith(prefix))
      .map((item) => JSON.parse(localStorage.getItem(item)))
      .filter(Boolean)
      .sort((a, b) => a.at - b.at);
  }

  async function synchronize() {
    if (!key) return;
    if (running) {
      refreshRequested = true;
      return;
    }
    const current = key;
    running = true;
    try {
      const operations = outbox(current).slice(0, 24);
      const result = await call(current, operations.length ? "POST" : "GET", operations.length ? { operations } : undefined);
      if (current !== key) return;
      for (const operation of operations) localStorage.removeItem(`${pendingPrefix}${current}:${operation.id}`);
      const remaining = outbox(current);
      if (result.revision >= appliedRevision) {
        appliedRevision = result.revision;
        acceptSyncedPet(result.state, remaining);
      }
      if (!invite) setStatus(remaining.length ? "正在同步喂养进度……" : "已同步，可以在另一台设备接着养。");
      refreshRequested ||= remaining.length > 0;
    } catch {
      if (!invite) setStatus("同步遇到网络问题。这台设备上可以继续喂养，联网后会重试。");
    } finally {
      running = false;
      if (refreshRequested) {
        refreshRequested = false;
        synchronize();
      }
    }
  }

  function connect(secret, result) {
    localStorage.setItem(secretKey, secret);
    key = secret;
    invite = "";
    appliedRevision = result.revision;
    acceptSyncedPet(result.state, outbox(secret));
    showLink();
    setStatus("已连接。这只糯米可以在两台设备上继续养。");
  }

  let connecting;
  function ensure() {
    if (key) return Promise.resolve();
    if (connecting) return connecting;
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join("");
    connecting = call(secret, "PUT", { state }).then((result) => connect(secret, result))
      .finally(() => { connecting = undefined; });
    return connecting;
  }

  function authorized(options, path = "/api/doubao") {
    return fetch(new URL(path, apiOrigin), {
      ...options,
      cache: "no-store",
      headers: { Authorization: `Bearer ${key}`, ...(options?.body ? { "Content-Type": "application/json" } : {}) }
    });
  }

  create.addEventListener("click", async () => {
    create.disabled = true;
    setStatus("正在创建同步链接……");
    try {
      await ensure();
    } catch {
      setStatus("暂时无法建立同步，请稍后点「创建同步链接」重试。");
    } finally {
      create.disabled = false;
    }
  });

  async function connectDevice(secret, button) {
    if (!tokenPattern.test(secret)) {
      setStatus("请粘贴糯米小窝的完整同步链接。");
      return;
    }
    button.disabled = true;
    setStatus("正在找你的糯米……");
    try {
      const result = await call(secret);
      connect(secret, result);
    } catch (error) {
      setStatus(error.message === "404" ? "找不到这只糯米。请在原设备重新复制同步链接。" : "连接失败，请检查网络后重试。");
    } finally {
      button.disabled = false;
    }
  }

  join.addEventListener("click", () => connectDevice(invite, join));
  byId("sync-paste-button").addEventListener("click", (event) => {
    const pasted = byId("sync-pasted");
    let token;
    try { token = new URLSearchParams(new URL(pasted.value.trim()).hash.slice(1)).get("connect"); } catch {}
    if (tokenPattern.test(token)) pasted.value = "";
    connectDevice(token, event.currentTarget);
  });

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      setStatus("链接已复制。请只发给自己的另一台设备。");
    } catch {
      link.select();
      link.setSelectionRange(0, link.value.length);
      setStatus("请复制已选中的链接。");
    }
  });
  byId("open-sync").addEventListener("click", () => {
    showLink();
    if (!panel.open) panel.showModal();
    if (key && !invite) synchronize();
  });
  panel.addEventListener("close", () => {
    invite = "";
    showLink();
  });
  window.addEventListener("pet-operation", (event) => {
    if (!key) return;
    try {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(`${pendingPrefix}${key}:${id}`, JSON.stringify({ ...event.detail, id }));
      synchronize();
    } catch {
      setStatus("这台设备暂时无法保存待同步的操作。");
    }
  });
  window.addEventListener("online", synchronize);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) synchronize();
  });
  setInterval(() => { if (!document.hidden) synchronize(); }, 15000);
  if (invite) {
    showLink();
    setStatus("连接后，这台设备会载入你的同步进度。");
    panel.showModal();
  } else {
    synchronize();
  }
  return { has: () => Boolean(key), ensure, authorized };
})();
