"use strict";

const petLookup = (() => {
  let currentCity = "";
  let awaitingCity = false;
  let pendingDay = 0;
  const codexDocs = "https://developers.openai.com/learn/codex";
  const cities = {
    北京: [39.9, 116.4], 上海: [31.23, 121.47], 广州: [23.13, 113.26], 深圳: [22.54, 114.06],
    杭州: [30.27, 120.16], 南京: [32.06, 118.8], 成都: [30.57, 104.07], 重庆: [29.56, 106.55],
    武汉: [30.59, 114.31], 西安: [34.34, 108.94], 天津: [39.12, 117.2], 苏州: [31.3, 120.58],
    长沙: [28.23, 112.94], 香港: [22.32, 114.17], 澳门: [22.2, 113.55], 台北: [25.04, 121.56]
  };

  async function json(origin, params, signal) {
    const url = new URL(origin);
    url.search = new URLSearchParams(params);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("upstream");
    return response.json();
  }

  function weatherLabel(code) {
    if (code === 0) return "晴";
    if (code < 4) return ["", "少云", "多云", "阴"][code];
    if (code < 50) return "有雾";
    if (code < 60) return "有毛毛雨";
    if (code < 70 || (code >= 80 && code < 85)) return "有雨";
    if (code < 80 || code < 95) return "可能有雪";
    return "可能有雷雨";
  }

  async function forecast(question, signal) {
    const days = question.includes("后天") ? 2 : question.includes("明天") ? 1 : question.includes("今天") ? 0 : pendingDay;
    let city = Object.keys(cities).find((name) => question.includes(name));
    if (!city) {
      const clean = question.replace(/^(?:你好|嗨)?\s*糯米(?:你好)?[，,：:！!\s]*/u, "")
        .replace(/帮我|请问|查一下|查查|查询|请查|天气预报|天气|气温|今天|明天|后天|怎么样|如何|多少度|会下雨吗|要不要带伞|我在|现在|附近|这里|当地|的|[？?，,。！!]/gu, "").trim();
      if (/^(?:\p{Script=Han}{2,8}|[a-z][a-z .'-]{1,40})$/iu.test(clean)) city = clean.replace(/市$/u, "");
    }
    city ||= currentCity;
    if (!city) {
      awaitingCity = true;
      pendingDay = days;
      return { text: "喵～你想查哪个城市？直接说城市名就好。" };
    }
    let coordinates = cities[city];
    if (!coordinates) {
      const geocoding = await json("https://geocoding-api.open-meteo.com/v1/search", { name: city, count: 5, language: "zh" }, signal);
      const results = geocoding.results || [];
      const place = /\p{Script=Han}/u.test(city) ? results.find((result) => ["CN", "HK", "MO", "TW", "SG"].includes(result.country_code)) || results[0] : results[0];
      if (!place) {
        awaitingCity = true;
        pendingDay = days;
        return { text: `喵，没找到「${city}」。试试完整城市名或拼音？` };
      }
      city = place.name;
      coordinates = [place.latitude, place.longitude];
    }
    const [latitude, longitude] = coordinates;
    const data = await json("https://api.open-meteo.com/v1/forecast", {
      latitude, longitude, timezone: "auto", forecast_days: 3,
      daily: "weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max"
    }, signal);
    const daily = data.daily;
    const [code, low, high, rain] = [daily?.weather_code, daily?.temperature_2m_min, daily?.temperature_2m_max, daily?.precipitation_probability_max].map((values) => values?.[days]);
    if (![code, low, high].every(Number.isFinite)) throw new Error("no weather data");
    currentCity = city;
    awaitingCity = false;
    pendingDay = 0;
    const rainText = Number.isFinite(rain) ? `，最高降水概率 ${rain}%` : "";
    return {
      text: `${city}${["今天", "明天", "后天"][days]}${weatherLabel(code)}，气温 ${Math.round(low)} 到 ${Math.round(high)} 摄氏度${rainText}。喵～`,
      sources: [{ label: "天气数据 · Open-Meteo", url: `https://open-meteo.com/en/docs#latitude=${latitude}&longitude=${longitude}` }]
    };
  }

  async function github(query, signal) {
    const q = query.replace(/帮我|在\s*github\s*上|github|搜索|搜一下|搜|找一下|找|查一下|查询|仓库|项目|[？?，。]/giu, "").trim().slice(0, 120);
    if (!q) return { text: "想在 GitHub 找什么项目？试试说「在 GitHub 上找 OpenAI Codex 仓库」。" };
    const data = await json("https://api.github.com/search/repositories", { q, per_page: 3 }, signal);
    const items = data.items || [];
    return {
      text: items.length ? `喵，我在 GitHub 找到了 ${items.map((item) => item.full_name).join("、")}。` : `GitHub 上暂时没找到「${q}」相关的公开仓库。`,
      sources: items.map((item) => ({ label: item.full_name, url: item.html_url }))
    };
  }

  async function check(question, signal) {
    if (/天气|气温|会下雨|带伞/u.test(question) || (awaitingCity && /^(?:\p{Script=Han}{2,8}|[a-z][a-z .'-]{1,40})[。！!]?$/iu.test(question.trim()))) {
      try {
        return await forecast(question, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        return { text: "喵，天气服务这会儿没连上，请稍后再问我。" };
      }
    }
    awaitingCity = false;
    pendingDay = 0;
    if (/github/iu.test(question) && /搜|找|查|仓库|项目/u.test(question)) {
      try {
        return await github(question, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        return { text: "喵，GitHub 这会儿没返回结果，可以稍后再试。", sources: [{ label: "打开 GitHub 搜索", url: `https://github.com/search?q=${encodeURIComponent(question)}` }] };
      }
    }
    if (/\bcodex\b/iu.test(question) && /是什么|介绍|干什么|能做什么|什么是/u.test(question)) {
      return {
        text: "Codex 是 OpenAI 的编程助手。它能阅读和解释代码、修改项目文件、运行测试，也能在授权范围内帮你完成开发任务。喵～",
        sources: [{ label: "Codex · OpenAI 官方介绍", url: codexDocs }]
      };
    }
    return null;
  }

  return { check };
})();
