"use strict";

(() => {
  const dialog = byId("chat-dialog");
  const log = byId("chat-log");
  const status = byId("chat-status");
  const form = byId("chat-form");
  const input = byId("chat-input");
  const mic = byId("chat-mic");
  const send = byId("chat-send");
  const enable = byId("enable-ai");
  const replay = byId("replay-voice");
  const settings = byId("doubao-dialog");
  const setupStatus = byId("doubao-status");
  const voiceChoice = byId("voice-choice");
  const voicePreference = "nuomi-voice-choice";
  const audio = byId("voice-audio");
  const nativeRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let configured = { ark: false, voice: false };
  let voices = [];
  let voiceJob;
  let cachedSpeech;
  let activeMic;
  let pending;
  let latestReply = "";
  let history = [];
  let playbackVersion = 0;
  const jokes = [
    "你知道猫咪为什么不打字吗？因为它只会按喵键。",
    "有一天，小猫想做数学题。写着写着就睡着了，因为它最会算的是呼噜数。",
    "鱼为什么不回我消息？它说自己不在网上，在水里。喵～",
    "小猫去图书馆借书。管理员问想借哪一本？它说，要有猫砂的，方便做笔记。",
    "我练了半天钢琴，终于会一首了。曲名叫《不小心踩到琴键》。"
  ];
  let jokeIndex = Math.floor(Math.random() * jokes.length);

  function setStatus(text) {
    status.textContent = text;
  }

  function updateControls() {
    enable.textContent = configured.ark ? "豆包设置" : "连接豆包";
    mic.disabled = Boolean(pending) || !nativeRecognition;
    mic.setAttribute("aria-pressed", String(Boolean(activeMic)));
    mic.setAttribute("aria-label", activeMic ? "结束听写" : "开始听你说话");
    send.disabled = Boolean(pending || activeMic);
    replay.disabled = !latestReply || Boolean(activeMic);
    byId("disconnect-doubao").hidden = !configured.ark && !configured.voice;
  }

  function errorText(error) {
    return ({
      ark_setup: "点「连接豆包」保存密钥后，就能继续问我。",
      invalid_key: "请核对复制的是完整密钥。",
      key_rejected: "豆包没有接受这把密钥，请到「豆包设置」更新。",
      ark_service: "请在火山方舟开通豆包模型和「豆包搜索 Custom 版」，再试一次。",
      quota: "豆包暂时没有可用额度，或问得太快了。稍后再试。",
      no_answer: "豆包这次没有返回回答，可以换个问法。",
      TimeoutError: "豆包这次找得有点久，稍后可以再问我。",
      timeout: "豆包这次找得有点久，稍后可以再问我。"
    })[error.message] || "这次没连上豆包，稍后再试。";
  }

  async function provider(options) {
    const result = await petConnection.authorized(options);
    if (!result.ok) {
      const body = await result.json().catch(() => ({}));
      throw new Error(body.error || "upstream");
    }
    return result;
  }

  async function loadConfig() {
    if (petConnection.has()) {
      const result = await provider({ signal: AbortSignal.timeout(7000) });
      configured = await result.json();
    }
    updateControls();
  }

  function refreshVoices() {
    const speech = window.speechSynthesis;
    voices = speech ? speech.getVoices().filter((item) => /^zh(?:[-_]|$)/i.test(item.lang)) : [];
    voiceChoice.length = 1;
    for (const item of voices) voiceChoice.add(new Option(item.name, item.voiceURI));
    let saved = "";
    try { saved = localStorage.getItem(voicePreference); } catch {}
    if (voices.some((item) => item.voiceURI === saved)) voiceChoice.value = saved;
  }

  voiceChoice.addEventListener("change", () => {
    try { localStorage.setItem(voicePreference, voiceChoice.value); } catch {}
    cachedSpeech = undefined;
  });
  window.speechSynthesis?.addEventListener("voiceschanged", refreshVoices);

  enable.addEventListener("click", async () => {
    stopSpeaking();
    refreshVoices();
    settings.showModal();
    setupStatus.textContent = "";
    try {
      await loadConfig();
      if (configured.ark) setupStatus.textContent = configured.voice ? "已保存搜索和软糯语音。" : "已保存搜索，朗读使用手机声音。";
    } catch {
      setupStatus.textContent = "暂时读不到豆包设置，请稍后重试。";
    }
  });

  byId("doubao-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const ark = byId("ark-key");
    const voice = byId("voice-key");
    if (!ark.value.trim() && !voice.value.trim()) {
      setupStatus.textContent = "贴上要保存的密钥。手机声音会在选中时直接保存。";
      return;
    }
    const save = byId("save-doubao");
    save.disabled = true;
    setupStatus.textContent = "正在保存……";
    try {
      await petConnection.ensure();
      const result = await provider({ method: "PUT", body: JSON.stringify({ ark: ark.value, voice: voice.value }), signal: AbortSignal.timeout(10000) });
      configured = await result.json();
      cachedSpeech = undefined;
      setupStatus.textContent = "保存好了。返回跟糯米说句话，就能试用。";
      settings.dispatchEvent(new Event("provider-changed"));
      setStatus(configured.ark ? "可以问糯米，让豆包帮忙查资料。" : "已保存豆包语音。");
    } catch (error) {
      setupStatus.textContent = errorText(error);
    } finally {
      ark.value = "";
      voice.value = "";
      save.disabled = false;
      updateControls();
    }
  });

  byId("disconnect-doubao").addEventListener("click", async () => {
    try {
      configured = await (await provider({ method: "DELETE", signal: AbortSignal.timeout(7000) })).json();
      cachedSpeech = undefined;
      setupStatus.textContent = "已断开豆包。";
      settings.dispatchEvent(new Event("provider-changed"));
      updateControls();
    } catch (error) {
      setupStatus.textContent = errorText(error);
    }
  });
  settings.addEventListener("close", () => {
    byId("ark-key").value = "";
    byId("voice-key").value = "";
  });

  function bubble(text, role) {
    const line = document.createElement("p");
    line.className = "chat-bubble";
    line.dataset.role = role;
    line.textContent = text;
    log.append(line);
    while (log.childElementCount > 24) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function stopSpeaking() {
    playbackVersion += 1;
    voiceJob?.abort();
    window.speechSynthesis?.cancel();
    audio.pause();
    const source = audio.getAttribute("src");
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    audio.removeAttribute("src");
    audio.hidden = true;
  }

  function phoneVoice(text, version) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setStatus("这台设备暂时无法朗读，可以看文字回复。");
      return;
    }
    const phrase = new SpeechSynthesisUtterance(text);
    const voice = voices.find((item) => item.voiceURI === voiceChoice.value)
      || voices.find((item) => /mei.?jia|美佳|hsiao.?chen|曉臻|晓臻/i.test(item.name))
      || voices.find((item) => /enhanced|premium|增强|高品质/i.test(item.name))
      || voices.find((item) => /^zh[-_]CN$/i.test(item.lang)) || voices[0];
    if (voice) phrase.voice = voice;
    phrase.lang = voice?.lang || "zh-CN";
    phrase.rate = 0.91;
    phrase.pitch = 1.01;
    phrase.volume = 0.85;
    phrase.onerror = (event) => {
      if (dialog.open && playbackVersion === version && !["canceled", "interrupted"].includes(event.error)) {
        setStatus("系统朗读没有启动，点「朗读回复」可以重试。");
      }
    };
    speechSynthesis.speak(phrase);
  }

  async function speak(text) {
    if (!text) return;
    stopSpeaking();
    const version = playbackVersion;
    if (!configured.voice) {
      phoneVoice(text, version);
      return;
    }
    const job = new AbortController();
    voiceJob = job;
    const timer = setTimeout(() => job.abort(), 18000);
    try {
      if (cachedSpeech?.text !== text) {
        const result = await provider({
          method: "POST", signal: job.signal, body: JSON.stringify({ action: "speak", text: text.slice(0, 1200) })
        });
        cachedSpeech = { text, blob: await result.blob() };
      }
      if (version !== playbackVersion || !dialog.open) return;
      audio.src = URL.createObjectURL(cachedSpeech.blob);
      audio.hidden = false;
      await audio.play().catch(() => setStatus("点下方的播放键，就能听糯米说。"));
    } catch {
      if (version !== playbackVersion || !dialog.open) return;
      setStatus("豆包语音暂时不可用，先用手机声音读给你。");
      phoneVoice(text, version);
    } finally {
      clearTimeout(timer);
      if (voiceJob === job) voiceJob = undefined;
    }
  }

  replay.addEventListener("click", () => speak(latestReply));
  byId("preview-voice").addEventListener("click", () => speak("喵，我是糯米。我在这儿呢，想问我点什么呀？"));

  function reply(text, sources = []) {
    latestReply = text.replace(/\[([^\]]+)\]\(https?:[^)]+\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[*#`]/g, "").trim();
    bubble(latestReply, "cat");
    const seen = new Set();
    for (const source of sources) {
      let url;
      try { url = new URL(source.url); } catch { continue; }
      if (url.protocol !== "https:" || seen.has(url.href) || seen.size >= 5) continue;
      seen.add(url.href);
      const anchor = document.createElement("a");
      anchor.href = url.href;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.className = "chat-source";
      anchor.textContent = source.label || url.hostname;
      log.append(anchor);
    }
    log.scrollTop = log.scrollHeight;
    updateControls();
    if (byId("auto-voice").checked) speak(latestReply);
  }

  function localReply(question) {
    const name = state.name;
    const command = question
      .replace(/[\s，。,.！!？?、]/g, "")
      .replace(/^\s*(请帮我|帮我|麻烦你|请)/, "");
    const plain = command.replace(name, "").replace(/^(?:你好|嗨|喂)(?=.)/, "").replace(/^(给你|给它|给小猫|给(?!我))/, "").replace(/(吧|啦|了|呀|哦)$/, "");
    if (/^(?:(?:你能|可不可以|能不能|给我|帮我|请你|请))*(?:再)?(?:讲|说|来)(?:我|个|一个|一则|一段)*(?:小|冷)?笑话(?:听听|吗)?$/.test(plain)) {
      const joke = jokes[jokeIndex];
      jokeIndex = (jokeIndex + 1) % jokes.length;
      return joke;
    }
    if (/^(?:你好|嗨|在吗|在不在)$/.test(plain)) return "喵～我在这儿呢。想摸摸我，还是想和我说说话？";
    if (/^(喂饭|开饭|吃饭|喂食|喂零食|喂你|喂|喂吃饭|喂吃零食|吃零食|给吃的|喂你吃饭|喂它吃饭)$/.test(plain)) return care("feed");
    if (/^(摸摸|摸头|摸摸头|摸你|摸摸你|摸摸它|摸它|撸猫)$/.test(plain)) return care("pet");
    if (/^(陪玩|陪你玩|陪它玩|玩一会儿?|一起玩)$/.test(plain)) return care("play");
    if (/^(睡觉|打盹|睡一会儿?)$/.test(plain)) return state.sleeping ? "已经在打盹啦。" : care("nap");
    if (/^(醒醒|起来|叫醒|叫醒它)$/.test(plain)) return state.sleeping ? care("nap") : "我已经醒着啦。";
    if (/^(饿不饿|饿了吗|你饿吗|状态怎么样|状态|你怎么样)$/.test(plain)) return `我现在${statusText()}，饱腹是 ${Math.round(state.hunger)}，心情是 ${Math.round(state.mood)}。`;
    return "";
  }

  async function submit(question) {
    const text = question.trim().slice(0, 500);
    if (!text || pending || activeMic || !dialog.open) return;
    const local = localReply(text);
    if (local) {
      input.value = "";
      bubble(text, "you");
      setStatus("可以继续说话。");
      reply(local);
      return;
    }
    input.value = "";
    bubble(text, "you");
    const request = new AbortController();
    pending = request;
    const timer = setTimeout(() => request.abort(new DOMException("Timed out", "TimeoutError")), 40000);
    updateControls();
    setStatus(`${state.name}在查……`);
    try {
      if (!configured.ark) {
        const direct = await petLookup.check(text, request.signal);
        if (!dialog.open || request.signal.aborted) return;
        if (direct) {
          setStatus("可以继续说话。");
          reply(direct.text, direct.sources);
          return;
        }
        throw new Error("ark_setup");
      }
      setStatus("糯米正在请豆包查资料……");
      const result = await provider({
        method: "POST", signal: request.signal,
        body: JSON.stringify({ question: text, history })
      });
      const answer = await result.json();
      if (!dialog.open || request.signal.aborted) return;
      if (!answer.text) throw new Error("no_answer");
      history = [...history, { role: "user", content: text }, { role: "assistant", content: answer.text }].slice(-4);
      setStatus(answer.searched ? "豆包已查过公开资料。" : "豆包已回复。");
      reply(answer.text, answer.sources);
    } catch (error) {
      if (!dialog.open || request.signal.reason?.name === "AbortError") return;
      input.value ||= text;
      setStatus(errorText(request.signal.reason || error));
    } finally {
      clearTimeout(timer);
      if (pending === request) pending = undefined;
      updateControls();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit(input.value);
  });

  for (const sample of document.querySelectorAll("[data-question]")) {
    sample.addEventListener("click", () => submit(sample.dataset.question));
  }

  function disposeMic(session) {
    clearTimeout(session.timer);
    if (activeMic === session) activeMic = undefined;
    updateControls();
  }

  function acceptTranscript(session, transcript) {
    if (activeMic !== session || session.cancelled) return;
    disposeMic(session);
    const text = transcript?.trim();
    if (text) {
      input.value = text.slice(0, 500);
      submit(input.value);
    } else {
      setStatus("没有听清。可以再说一次，或用键盘输入。");
    }
  }

  function startNative(session) {
    const recognition = new nativeRecognition();
    session.recognition = recognition;
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => acceptTranscript(session, event.results[event.resultIndex]?.[0]?.transcript);
    recognition.onerror = (event) => {
      if (activeMic !== session) return;
      disposeMic(session);
      setStatus(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "系统听写暂不可用，可以用键盘上的麦克风，或打字。"
        : "这次没听清。可以再说一次，或用键盘输入。");
    };
    recognition.onend = () => {
      if (activeMic === session) acceptTranscript(session, "");
    };
    recognition.start();
    session.timer = setTimeout(() => recognition.stop(), 12000);
    setStatus("糯米在听。说完后可以点一下麦克风。");
  }

  function cancelMic() {
    const session = activeMic;
    if (!session) return;
    session.cancelled = true;
    session.recognition?.abort();
    disposeMic(session);
  }

  mic.addEventListener("click", () => {
    if (activeMic) {
      activeMic.recognition.stop();
      return;
    }
    const session = {};
    activeMic = session;
    stopSpeaking();
    updateControls();
    try {
      startNative(session);
    } catch (error) {
      if (activeMic !== session) return;
      disposeMic(session);
      setStatus(error.name === "NotAllowedError" ? "请在 Safari 允许麦克风，或先用键盘输入。" : "这次没能开启麦克风，可以再试一次。");
    }
  });

  function openChat() {
    if (dialog.open) return;
    byId("chat-title").textContent = `和${state.name}说话`;
    dialog.showModal();
    refreshVoices();
    setStatus(nativeRecognition ? "点麦克风告诉我你的问题。" : "可以打字，或用键盘上的麦克风。");
    updateControls();
    loadConfig().catch(() => {});
  }
  byId("open-chat").addEventListener("click", openChat);
  window.addEventListener("hashchange", () => { if (location.hash === "#talk") openChat(); });
  if (location.hash === "#talk") openChat();
  dialog.addEventListener("close", () => {
    cancelMic();
    pending?.abort();
    stopSpeaking();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelMic();
      stopSpeaking();
    }
  });
})();
