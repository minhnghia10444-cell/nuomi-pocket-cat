"use strict";

(() => {
  const details = byId("shortcut-setup");
  const status = byId("shortcut-status");
  const dialog = byId("doubao-dialog");
  const make = byId("make-shortcut-key");
  const revoke = byId("revoke-shortcut-key");
  const output = byId("shortcut-key");
  const box = byId("shortcut-key-box");
  const address = "https://nuomi-pocket-cat.branchingburr32.chatgpt.site/api/shortcut.mp3";
  const waitingForCredentials = "先在上方保存「火山方舟密钥」和「豆包语音密钥」，再生成口令。";

  async function request(method = "GET") {
    return petConnection.authorized({ method, signal: AbortSignal.timeout(10000) }, "/api/shortcut-key");
  }

  function clear() {
    output.value = "";
    box.hidden = true;
  }

  async function refresh() {
    if (!details.open) return;
    if (!petConnection.has()) {
      status.textContent = waitingForCredentials;
      return;
    }
    try {
      const result = await request();
      if (!result.ok) throw new Error();
      const { ready, active } = await result.json();
      revoke.hidden = !active;
      make.textContent = active ? "重新生成口令" : "生成口令";
      if (!ready || !output.value) {
        status.textContent = ready ? (active ? "当前已有一个口令。重新生成会停用旧口令。" : "豆包已保存，可以生成口令。") : waitingForCredentials;
      }
    } catch {
      status.textContent = "暂时读不到快捷指令设置，稍后再试。";
    }
  }

  make.addEventListener("click", async () => {
    if (!petConnection.has()) {
      status.textContent = waitingForCredentials;
      return;
    }
    make.disabled = true;
    try {
      const result = await request("POST");
      if (result.status === 409) {
        status.textContent = waitingForCredentials;
        return;
      }
      if (!result.ok) throw new Error();
      const { token } = await result.json();
      if (!dialog.open) return;
      output.value = token;
      box.hidden = false;
      revoke.hidden = false;
      make.textContent = "重新生成口令";
      status.textContent = "口令只显示这一次。复制后粘贴到你自己的「问糯米」。";
    } catch {
      status.textContent = "没能生成口令，稍后再试。";
    } finally {
      make.disabled = false;
    }
  });

  revoke.addEventListener("click", async () => {
    try {
      const result = await request("DELETE");
      if (!result.ok) throw new Error();
      clear();
      revoke.hidden = true;
      make.textContent = "生成口令";
      status.textContent = "口令已撤销。";
    } catch {
      status.textContent = "没能撤销口令，稍后再试。";
    }
  });

  byId("copy-shortcut-key").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent = "口令已复制。";
    } catch {
      output.select();
      output.setSelectionRange(0, output.value.length);
      status.textContent = "长按复制已选中的口令。";
    }
  });
  byId("copy-shortcut-url").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address);
      status.textContent = "地址已复制。";
    } catch {
      status.textContent = address;
    }
  });

  function openFromLink() {
    if (location.hash !== "#shortcut") return;
    byId("open-chat").click();
    if (!dialog.open) byId("enable-ai").click();
    details.open = true;
  }

  details.addEventListener("toggle", refresh);
  dialog.addEventListener("provider-changed", refresh);
  dialog.addEventListener("close", clear);
  window.addEventListener("hashchange", openFromLink);
  openFromLink();
})();
