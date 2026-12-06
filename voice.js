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
  const cloudChoice = byId("cloud-asr-option");
  const cloud = byId("cloud-asr");
  const audio = byId("voice-audio");
  const nativeRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  const providerNote = "AI 联网由 Puter 提供，用量计入你的 Puter 账户。";
  let sdkPromise;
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

  function signedIn() {
    return Boolean(window.puter?.auth?.isSignedIn());
  }

  function updateControls() {
    const connected = signedIn();
    enable.textContent = connected ? "AI 联网已连接" : "启用 AI 联网";
    enable.disabled = connected;
    cloudChoice.hidden = !connected || !canRecord;
    cloud.disabled = !nativeRecognition;
    if (!nativeRecognition) cloud.checked = true;
    mic.disabled = Boolean(pending) || (!nativeRecognition && !(canRecord && connected));
    mic.setAttribute("aria-pressed", String(Boolean(activeMic)));
    mic.setAttribute("aria-label", activeMic ? "结束录音" : "开始听你说话");
    send.disabled = Boolean(pending || activeMic);
    replay.disabled = !latestReply || Boolean(activeMic);
  }

  function loadSDK() {
    if (window.puter) return Promise.resolve(window.puter);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.puter.com/v2/";
      script.async = true;
      const timer = setTimeout(() => finish(false), 8000);
      function finish(ok) {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        if (ok && window.puter) {
          resolve(window.puter);
        } else {
          script.remove();
          sdkPromise = undefined;
          reject(new Error("Puter unavailable"));
        }
      }
      script.onload = () => finish(true);
      script.onerror = () => finish(false);
      document.head.append(script);
    });
    return sdkPromise;
  }

  function describeError(error) {
    const code = error?.error?.code || error?.code || error?.error || error?.name;
    if (code === "popup_blocked" || code === "auth_window_closed") return "授权窗口未完成。请在 Safari 打开本页，再点启用 AI 联网。";
    if (code === "NotAllowedError") return "浏览器未授权麦克风。你可以在 Safari 设置中授权，或用键盘输入。";
    if (code === "TimeoutError") return "这次回复等得有点久，可以再试一次。";
    if (code === "insufficient_funds" || code === "usage_limit_exceeded") return "Puter 用量不足。普通摸摸、喂饭可以继续用。";
    return "这次没连上语音或问答服务，稍后再试。";
  }

  enable.addEventListener("click", async () => {
    if (!window.puter) {
      setStatus("正在加载，稍后再点一次启用。");
      try {
        await loadSDK();
        if (dialog.open) setStatus("已准备好。请点「启用 AI 联网」打开 Puter 授权。");
      } catch {
        if (dialog.open) setStatus("当前网络连接不到 Puter。普通摸摸、喂饭可以继续用。");
      }
      return;
    }
    enable.disabled = true;
    try {
      await window.puter.auth.signIn({ attempt_temp_user_creation: true });
      if (dialog.open) setStatus(nativeRecognition ? "AI 联网已连接，可以打字或点麦克风说话。" : "AI 联网已连接，点麦克风可使用 Puter 云端听写。");
    } catch (error) {
      if (dialog.open) setStatus(describeError(error));
    } finally {
      updateControls();
    }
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
    window.speechSynthesis?.cancel();
    audio.pause();
    const source = audio.getAttribute("src");
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    audio.removeAttribute("src");
    audio.hidden = true;
  }

  async function speak(text) {
    stopSpeaking();
    const version = playbackVersion;
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      const phrase = new SpeechSynthesisUtterance(text);
      phrase.lang = "zh-CN";
      phrase.rate = 0.88;
      phrase.pitch = 1.22;
      const voices = speechSynthesis.getVoices().filter((voice) => /^zh[-_]cn$/i.test(voice.lang));
      const voice = voices.find((item) => /tingting|meijia|婷婷|美佳/i.test(item.name)) || voices.find((item) => item.localService) || voices[0];
      if (voice) phrase.voice = voice;
      phrase.onerror = (event) => {
        if (dialog.open && playbackVersion === version && !["canceled", "interrupted"].includes(event.error)) {
          setStatus("系统朗读没有启动，可以点「朗读回复」重试。");
        }
      };
      speechSynthesis.speak(phrase);
      return;
    }
    if (!signedIn()) {
      setStatus("系统朗读不可用，可启用 AI 联网后使用云端朗读。");
      return;
    }
    try {
      const spoken = await window.puter.ai.txt2speech(text, { language: "cmn-CN", voice: "Zhiyu" });
      if (version !== playbackVersion || !dialog.open) {
        if (spoken.src.startsWith("blob:")) URL.revokeObjectURL(spoken.src);
        return;
      }
      audio.src = spoken.src;
      audio.hidden = false;
      await audio.play().catch(() => setStatus("点音频下方的播放按钮听糯米朗读。"));
    } catch (error) {
      if (dialog.open && playbackVersion === version) setStatus(describeError(error));
    }
  }

  replay.addEventListener("click", () => speak(latestReply));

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

  function answerSources(response) {
    const annotations = [
      ...(response?.message?.annotations || []),
      ...((Array.isArray(response?.message?.content) ? response.message.content : []).flatMap((item) => item.annotations || [])),
      ...((response?.output || []).flatMap((item) => (item.content || []).flatMap((part) => part.annotations || [])))
    ];
    return annotations.filter((item) => item?.type === "url_citation").map((item) => {
      const citation = item.url_citation || item;
      return { url: citation.url, label: citation.title };
    });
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
      const direct = await petLookup.check(text, request.signal);
      if (!dialog.open || request.signal.aborted) return;
      if (direct) {
        setStatus("可以继续说话。");
        reply(direct.text, direct.sources);
        return;
      }
      if (!signedIn()) {
        input.value = text;
        setStatus(`点「启用 AI 联网」，授权后可继续发送这道问题。 ${providerNote}`);
        return;
      }
      const user = { role: "user", content: text };
      const response = await window.puter.ai.chat([
        { role: "system", content: "你是软糯的小橘猫糯米。用用户的语言回答，语气轻柔，偶尔说喵。先给结论，再用一两句补充，适合朗读。涉及实时和可验证的信息时使用联网搜索，优先官方和原始来源。找不到可靠信息就如实说。你只能使用公开搜索，无法读到用户设备、已登录应用、私有仓库或聊天记录。不得声称读取了这些数据或执行了设备操作。" },
        ...history,
        user
      ], false, { model: "openai/gpt-6-luna", tools: [{ type: "web_search" }], normalize: true, max_tokens: 1250, signal: request.signal });
      if (!dialog.open || request.signal.aborted) return;
      const content = response?.message?.content;
      const raw = typeof content === "string" ? content : content?.filter?.((part) => part.type === "text").map((part) => part.text).join("");
      const answer = (raw || response?.output_text)?.trim();
      if (!answer) throw new Error("empty answer");
      history = [...history, user, { role: "assistant", content: answer }].slice(-8);
      setStatus("可以继续说话。");
      reply(answer, answerSources(response));
    } catch (error) {
      if (!dialog.open || request.signal.reason?.name === "AbortError") return;
      input.value ||= text;
      setStatus(describeError(request.signal.reason || error));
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
    session.stream?.getTracks().forEach((track) => track.stop());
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
        ? "系统听写暂不可用。可以打字，或连接 AI 后试试云端听写。"
        : "这次没听清。可以再说一次，或用键盘输入。");
    };
    recognition.onend = () => {
      if (activeMic === session) acceptTranscript(session, "");
    };
    recognition.start();
    session.timer = setTimeout(() => recognition.stop(), 12000);
    setStatus("糯米在听。说完后可以点一下麦克风。");
  }

  async function startCloud(session) {
    setStatus("正在请求麦克风。本次录音会交给 Puter 识别。");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    session.stream = stream;
    if (session.cancelled || !dialog.open) {
      disposeMic(session);
      return;
    }
    const recorder = new MediaRecorder(stream);
    session.recorder = recorder;
    const parts = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) parts.push(event.data);
    };
    recorder.onerror = () => {
      if (activeMic !== session) return;
      disposeMic(session);
      setStatus("录音没有完成，可以再试一次。");
    };
    recorder.onstop = async () => {
      if (activeMic !== session || session.cancelled) return;
      clearTimeout(session.timer);
      stream.getTracks().forEach((track) => track.stop());
      if (!parts.length) return acceptTranscript(session, "");
      setStatus("正在识别这段录音……");
      const audioInput = new Blob(parts, { type: recorder.mimeType || parts[0].type });
      try {
        const transcription = await window.puter.ai.speech2txt(audioInput, { language: "zh", response_format: "text" });
        acceptTranscript(session, typeof transcription === "string" ? transcription : transcription?.text);
      } catch (error) {
        if (activeMic !== session) return;
        disposeMic(session);
        setStatus(describeError(error));
      }
    };
    recorder.start();
    session.timer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 12000);
    setStatus("正在云端听写。说完请点麦克风，最长录制 12 秒。");
  }

  function cancelMic() {
    const session = activeMic;
    if (!session) return;
    session.cancelled = true;
    if (session.recorder?.state === "recording") session.recorder.stop();
    session.recognition?.abort();
    disposeMic(session);
  }

  mic.addEventListener("click", async () => {
    if (activeMic) {
      if (activeMic.recorder?.state === "recording") activeMic.recorder.stop();
      else if (activeMic.recognition) activeMic.recognition.stop();
      else cancelMic();
      return;
    }
    const session = {};
    activeMic = session;
    stopSpeaking();
    updateControls();
    try {
      if ((cloud.checked || !nativeRecognition) && signedIn() && canRecord) await startCloud(session);
      else startNative(session);
    } catch (error) {
      if (activeMic !== session) return;
      disposeMic(session);
      setStatus(describeError(error));
    }
  });

  byId("open-chat").addEventListener("click", () => {
    byId("chat-title").textContent = `和${state.name}说话`;
    dialog.showModal();
    setStatus(nativeRecognition ? "可以直接查天气和公开 GitHub。其他问题可启用 AI 联网。" : "可以键盘输入，或连接 Puter 后使用云端听写。");
    updateControls();
    loadSDK().then(updateControls).catch(() => {});
  });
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
