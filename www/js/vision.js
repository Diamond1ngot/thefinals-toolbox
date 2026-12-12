/* =========================================================
   THE FINALS TOOLBOX — Vision AI Scoreboard Photo Scanner
   Supports Gemini, Zhipu GLM-4V, Qwen-VL, SiliconFlow, OpenAI & Custom
   Uses CapacitorHttp on native Android (no CORS issues) + fetch on Web
   ========================================================= */
(() => {
  'use strict';

  const PROVIDERS = {
    gemini: {
      name: 'Google Gemini',
      kind: 'gemini',
      model: 'gemini-2.5-flash',
      url: 'https://generativelanguage.googleapis.com/v1beta',
      hint: 'Free tier at aistudio.google.com · Highest accuracy for THE FINALS UI'
    },
    zhipu: {
      name: 'Zhipu GLM-4V',
      kind: 'openai',
      model: 'glm-4v-flash',
      url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      hint: 'Direct in China · glm-4v-flash has a free tier at open.bigmodel.cn'
    },
    qwen: {
      name: 'Qwen-VL (DashScope)',
      kind: 'openai',
      model: 'qwen-vl-max-latest',
      url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      hint: 'Direct in China · Great Chinese/English OCR at dashscope.console.aliyun.com'
    },
    siliconflow: {
      name: 'SiliconFlow',
      kind: 'openai',
      model: 'Qwen/Qwen3-VL-32B-Instruct',
      url: 'https://api.siliconflow.cn/v1/chat/completions',
      hint: 'Direct in China · Qwen3-VL-32B (or Qwen3-VL-8B / Qwen3-VL-30B-A3B) at cloud.siliconflow.cn'
    },
    openai: {
      name: 'OpenAI',
      kind: 'openai',
      model: 'gpt-4o-mini',
      url: 'https://api.openai.com/v1/chat/completions',
      hint: 'Standard OpenAI Vision API (gpt-4o-mini / gpt-4o)'
    },
    custom: {
      name: 'Custom (OpenAI API)',
      kind: 'openai',
      model: '',
      url: '',
      hint: 'Any OpenAI-compatible chat/completions URL (Doubao Ark, OpenRouter, Ollama…)'
    }
  };

  const MODE_ALIASES = {
    'quick cash': 'Quick Cash', 'quickcash': 'Quick Cash', '快速提现': 'Quick Cash', '快速现金': 'Quick Cash',
    'point break': 'Point Break', 'pointbreak': 'Point Break', '据点突破': 'Point Break', '破点': 'Point Break', '据点': 'Point Break',
    'team deathmatch': 'Team Deathmatch', 'tdm': 'Team Deathmatch', '团队死斗': 'Team Deathmatch', '死斗': 'Team Deathmatch',
    'power shift': 'Power Shift', 'powershift': 'Power Shift', '阵地推进': 'Power Shift', '能量转移': 'Power Shift', '推车': 'Power Shift',
    'solo showdown': 'Solo Showdown', 'soloshowdown': 'Solo Showdown', 'bank it': 'Solo Showdown', '单人决战': 'Solo Showdown', '个人对决': 'Solo Showdown', '单人': 'Solo Showdown',
    'cashout': 'Cashout', 'world tour': 'Cashout', 'tournament': 'Cashout', '提现': 'Cashout', '世界巡回赛': 'Cashout', '锦标赛': 'Cashout',
    'ranked cashout': 'Ranked Cashout', 'ranked tournament': 'Ranked Cashout', 'ranked': 'Ranked Cashout', '排位提现': 'Ranked Cashout', '排位赛': 'Ranked Cashout', '排位': 'Ranked Cashout',
    'practice range': 'Practice Range', 'practice': 'Practice Range', '训练场': 'Practice Range', '靶场': 'Practice Range'
  };

  const MAP_ALIASES = {
    'monaco': 'Monaco', '摩纳哥': 'Monaco',
    'seoul': 'Seoul', '首尔': 'Seoul',
    'skyway stadium': 'Skyway Stadium', 'skyway': 'Skyway Stadium', '天际体育场': 'Skyway Stadium', '高空体育场': 'Skyway Stadium', '空中体育场': 'Skyway Stadium',
    'las vegas': 'Las Vegas', 'vegas': 'Las Vegas', '拉斯维加斯': 'Las Vegas',
    'las vegas stadium': 'Las Vegas Stadium', 'vegas stadium': 'Las Vegas Stadium', '拉斯维加斯体育场': 'Las Vegas Stadium',
    'sys$horizon': 'SYS$HORIZON', 'syshorizon': 'SYS$HORIZON', 'sys horizon': 'SYS$HORIZON', 'horizon': 'SYS$HORIZON', '系统地平线': 'SYS$HORIZON', '地平线': 'SYS$HORIZON',
    'kyoto': 'Kyoto', 'kyoto 1568': 'Kyoto', '京都': 'Kyoto',
    'fortune stadium': 'Fortune Stadium', 'fortune': 'Fortune Stadium', '财富体育场': 'Fortune Stadium',
    'bernal': 'Bernal', '伯纳尔': 'Bernal', '贝尔纳尔': 'Bernal',
    'nozomi/citadel': 'NOZOMI/CITADEL', 'nozomi': 'NOZOMI/CITADEL', 'citadel': 'NOZOMI/CITADEL', '望/堡垒': 'NOZOMI/CITADEL', '堡垒': 'NOZOMI/CITADEL', '望': 'NOZOMI/CITADEL',
    'fangwai city': 'Fangwai City', 'fangwai': 'Fangwai City', '方外城': 'Fangwai City', '方外': 'Fangwai City',
    'galaxy estates': 'Galaxy Estates', 'galaxy': 'Galaxy Estates', '银河庄园': 'Galaxy Estates', '星系庄园': 'Galaxy Estates',
    'alfa acta p.e.a.c.e. center': 'ALFA ACTA P.E.A.C.E. Center', 'peace center': 'ALFA ACTA P.E.A.C.E. Center', 'alfa acta': 'ALFA ACTA P.E.A.C.E. Center', '和平中心': 'ALFA ACTA P.E.A.C.E. Center',
    'starlight hollow': 'Starlight Hollow', 'starlight': 'Starlight Hollow', '星光谷': 'Starlight Hollow', '星光峡谷': 'Starlight Hollow', '星光': 'Starlight Hollow',
    'mini-mode arena': 'Mini-Mode Arena', 'mini mode arena': 'Mini-Mode Arena', 'mini arena': 'Mini-Mode Arena', '迷你场地': 'Mini-Mode Arena', '迷你模式': 'Mini-Mode Arena',
    'practice range': 'Practice Range', '训练场': 'Practice Range'
  };

  function buildPrompt(playerName) {
    const meRule = playerName
      ? `The user's in-game name / Embark ID is "${playerName}". Find the row whose player name best matches "${playerName}" (ignore case, #1234 tag, or minor photo blur).`
      : `Identify the local player's OWN row ("me"): look for the highlighted/brighter row background, distinct gold/yellow/cyan self-name color, a "(YOU)" / arrow marker, or a dedicated personal stats summary panel.`;

    return `You are an expert OCR & scoreboard reader for the video game "THE FINALS".
Analyze this photo or screenshot of a THE FINALS match scoreboard, tab overlay, or post-match summary (UI may be in English or Chinese, and the photo may be tilted or have screen glare).

CRITICAL RULES FOR ACCURACY:
1. PLAYER ROW: ${meRule}
2. SCOREBOARD COLUMNS: On THE FINALS scoreboard, columns typically include:
   - Eliminations / Kills (击杀 / 淘汰) -> "kills"
   - Assists (助攻) -> DO NOT put assists into kills or revives!
   - Deaths (死亡) -> "deaths"
   - Revives (复活) -> "revives" (carefully check column icon: heart/cross/defib = Revives, NOT Assists!)
   - Combat / Support / Objective score (战斗/支援/目标分) -> these are scores (e.g. 2,450), NOT cashout dollars!
3. CASHOUT AMOUNT ("cash"):
   - Extract the dollar cashout amount with "$" (e.g. "$48,500" -> 48500, "$20,000" -> 20000) for the player's OWN TEAM (shown in team bank/banner or post-match cashout summary).
   - If the mode is Team Deathmatch or Practice Range, or no "$" cashout amount appears on screen, return 0 (and add "cash" to "uncertain" if cropped out).
4. MODE ("mode"): Must be EXACTLY one of these strings (or null if not visible):
   "Quick Cash", "Point Break", "Team Deathmatch", "Power Shift", "Solo Showdown", "Cashout", "Ranked Cashout", "Practice Range".
   (CN hints: 快速提现=Quick Cash, 据点突破/破点=Point Break, 团队死斗=Team Deathmatch, 阵地推进/能量转移=Power Shift, 单人决战=Solo Showdown, 提现/世界巡回赛/锦标赛=Cashout, 排位提现/排位赛=Ranked Cashout, 训练场=Practice Range).
5. MAP ("map"): Must be EXACTLY one of these strings (or null if not visible):
   "Monaco", "Seoul", "Skyway Stadium", "Las Vegas", "Las Vegas Stadium", "SYS$HORIZON", "Kyoto", "Fortune Stadium", "Bernal", "NOZOMI/CITADEL", "Fangwai City", "Galaxy Estates", "ALFA ACTA P.E.A.C.E. Center", "Starlight Hollow", "Mini-Mode Arena", "Practice Range".
   (CN hints: 摩纳哥=Monaco, 首尔=Seoul, 天际体育场=Skyway Stadium, 拉斯维加斯=Las Vegas, 拉斯维加斯体育场=Las Vegas Stadium, 京都=Kyoto, 财富体育场=Fortune Stadium, 伯纳尔=Bernal, 望/堡垒=NOZOMI/CITADEL, 方外城=Fangwai City, 银河庄园=Galaxy Estates, 和平中心=ALFA ACTA P.E.A.C.E. Center, 星光谷=Starlight Hollow, 训练场=Practice Range).
   You may also infer the map from background arena visuals if clear, but add "map" to "uncertain" if guessed.
6. NEVER invent stats. If any field is blurry, unreadable, or missing, put its key name ("mode","map","kills","revives","deaths","cash") in "uncertain".

Return ONLY a valid JSON object (no markdown fences, no commentary) with this exact schema:
{
  "mode": "string or null",
  "map": "string or null",
  "kills": 0,
  "revives": 0,
  "deaths": 0,
  "cash": 0,
  "player": "detected player name or null",
  "confidence": "high | medium | low",
  "uncertain": [],
  "note": "brief 1-line English summary of which row/screen was read"
}`;
  }

  /* ---------- Image preparation (high-res, color-preserving JPEG) ---------- */
  function prepareImage(file, maxSide = 1600, quality = 0.9) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No image selected'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const sw = img.naturalWidth || img.width;
          const sh = img.naturalHeight || img.height;
          let scale = Math.min(1, maxSide / Math.max(sw, sh));
          if (Math.min(sw, sh) * scale < 64) {
            scale = Math.min(maxSide / Math.max(sw, sh), 64 / Math.max(1, Math.min(sw, sh)));
          }
          const w = Math.max(64, Math.round(sw * scale));
          const h = Math.max(64, Math.round(sh * scale));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL('image/jpeg', quality);
          const base64 = dataUrl.split(',')[1];
          URL.revokeObjectURL(url);
          resolve({ base64, dataUrl, mime: 'image/jpeg', width: w, height: h });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode this image'));
      };
      img.src = url;
    });
  }

  function pickErrMsg(body, fallback) {
    const raw = body && ((body.error && (body.error.message || body.error)) || body.message || body.msg);
    if (!raw) return fallback;
    return typeof raw === 'string' ? raw : JSON.stringify(raw);
  }

  /* ---------- Native-first HTTP POST (avoids CORS in Android APK) ---------- */
  async function postJson(url, headers, payload) {
    const Cap = window.Capacitor;
    const Plugins = (Cap && Cap.Plugins) || {};
    const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
    if (isNative && Plugins.CapacitorHttp) {
      const res = await Plugins.CapacitorHttp.post({
        url,
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        data: payload,
        connectTimeout: 30000,
        readTimeout: 60000
      });
      const body = typeof res.data === 'string' ? safeJsonParse(res.data) : res.data;
      if (res.status < 200 || res.status >= 300) {
        throw new Error(pickErrMsg(body, `HTTP ${res.status}`));
      }
      return body;
    }

    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 60000) : null;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined
      });
      const text = await res.text();
      const body = safeJsonParse(text);
      if (!res.ok) {
        throw new Error(pickErrMsg(body, text.slice(0, 180) || `HTTP ${res.status}`));
      }
      return body;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function safeJsonParse(s) {
    try { return JSON.parse(s); } catch (e) { return null; }
  }

  function extractJson(text) {
    if (text && typeof text === 'object') return text;
    const s = String(text || '').trim();
    if (!s) throw new Error('Empty response from Vision AI');
    const direct = safeJsonParse(s);
    if (direct && typeof direct === 'object') return direct;
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) {
      const p = safeJsonParse(fence[1].trim());
      if (p && typeof p === 'object') return p;
    }
    const i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i >= 0 && j > i) {
      const p = safeJsonParse(s.slice(i, j + 1));
      if (p && typeof p === 'object') return p;
    }
    throw new Error('AI did not return valid JSON');
  }

  /* ---------- Call selected Vision AI provider ---------- */
  async function callVisionApi(cfg, img) {
    const preset = PROVIDERS[cfg.provider] || PROVIDERS.gemini;
    const apiKey = (cfg.apiKey || '').trim();
    const model = (cfg.model || preset.model || '').trim();
    const prompt = buildPrompt((cfg.playerName || '').trim());
    if (!apiKey && cfg.provider !== 'custom') throw new Error('Please set your Vision API Key first');
    if (!model) throw new Error('Please enter a Vision model name');

    if (preset.kind === 'gemini') {
      const base = (cfg.customUrl || preset.url).replace(/\/+$/, '');
      const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const payload = {
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: img.mime, data: img.base64 } }
          ]
        }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json'
        }
      };
      const res = await postJson(url, {}, payload);
      const parts = res && res.candidates && res.candidates[0] && res.candidates[0].content && res.candidates[0].content.parts;
      const text = parts ? parts.map((p) => p.text || '').join('\n') : '';
      return extractJson(text);
    }

    // OpenAI-compatible Vision endpoint (Zhipu GLM-4V, Qwen-VL, SiliconFlow, OpenAI, Custom)
    let url = (cfg.provider === 'custom' ? (cfg.customUrl || '') : (cfg.customUrl || preset.url)).trim();
    if (!url) throw new Error('Please enter your Vision API endpoint URL');
    if (!/\/chat\/completions\/?$/i.test(url)) url = url.replace(/\/+$/, '') + '/chat/completions';

    const headers = {};
    if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
    const payload = {
      model,
      temperature: 0,
      max_tokens: 450,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: img.dataUrl, detail: 'high' } }
        ]
      }]
    };
    const res = await postJson(url, headers, payload);
    const msg = res && res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content;
    const text = Array.isArray(msg) ? msg.map((x) => x.text || '').join('\n') : (msg || '');
    return extractJson(text);
  }

  /* ---------- Normalization & bilingual fuzzy matching ---------- */
  function matchKey(raw, canonicalList, aliasMap) {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.trim();
    if (!clean) return null;
    const exact = canonicalList.find((x) => x.toLowerCase() === clean.toLowerCase());
    if (exact) return exact;
    const low = clean.toLowerCase().replace(/\s+/g, ' ');
    if (aliasMap[low]) return aliasMap[low];
    const stripped = low.replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
    for (const [k, v] of Object.entries(aliasMap)) {
      const ks = k.replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
      if (ks && (stripped === ks || (ks.length >= 3 && stripped.includes(ks)))) return v;
    }
    for (const item of canonicalList) {
      const is = item.toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (is && (stripped.includes(is) || is.includes(stripped))) return item;
    }
    return null;
  }

  function parseCash(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.min(99999999, Math.round(v)));
    if (typeof v !== 'string') return 0;
    const s = v.trim().toLowerCase().replace(/[$,\s]/g, '');
    if (!s) return 0;
    const km = s.match(/^(\d+(?:\.\d+)?)k$/);
    if (km) return Math.max(0, Math.min(99999999, Math.round(parseFloat(km[1]) * 1000)));
    const digits = s.replace(/\D/g, '');
    return Math.max(0, Math.min(99999999, parseInt(digits, 10) || 0));
  }

  function parseStat(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.min(99, Math.round(v)));
    if (typeof v === 'string') return Math.max(0, Math.min(99, parseInt(v.replace(/\D/g, ''), 10) || 0));
    return 0;
  }

  function normalizeResult(raw, modes, modeMaps) {
    const allMaps = Array.from(new Set(Object.values(modeMaps).flat()));
    let mode = matchKey(raw.mode, modes, MODE_ALIASES);
    let map = matchKey(raw.map, allMaps, MAP_ALIASES);

    // Infer mode from exclusive map if mode wasn't detected
    if (!mode && map) {
      if (map === 'Practice Range') mode = 'Practice Range';
      else if (map === 'ALFA ACTA P.E.A.C.E. Center') mode = 'Team Deathmatch';
      else if (map === 'Mini-Mode Arena') mode = 'Solo Showdown';
    }
    // If detected map isn't valid for detected mode, check if mode should adapt or mark map uncertain
    const uncertain = new Set(
      (Array.isArray(raw.uncertain) ? raw.uncertain : [])
        .map((x) => String(x).toLowerCase().trim())
    );
    if (!mode) uncertain.add('mode');
    if (!map) uncertain.add('map');
    if (mode && map && modeMaps[mode] && !modeMaps[mode].includes(map)) {
      uncertain.add('map');
    }

    const k = parseStat(raw.kills != null ? raw.kills : raw.k);
    const r = parseStat(raw.revives != null ? raw.revives : raw.r);
    const d = parseStat(raw.deaths != null ? raw.deaths : raw.d);
    const cash = parseCash(raw.cash != null ? raw.cash : raw.cashout);
    const conf = ['high', 'medium', 'low'].includes(String(raw.confidence || '').toLowerCase())
      ? String(raw.confidence).toLowerCase()
      : (uncertain.size ? 'medium' : 'high');

    return {
      mode,
      map,
      k,
      r,
      d,
      cash,
      player: raw.player && typeof raw.player === 'string' ? raw.player.trim().slice(0, 40) : '',
      confidence: conf,
      uncertain: Array.from(uncertain),
      note: raw.note && typeof raw.note === 'string' ? raw.note.trim().slice(0, 140) : ''
    };
  }

  async function scanPhoto(file, cfg, modes, modeMaps) {
    const img = await prepareImage(file);
    const raw = await callVisionApi(cfg, img);
    const result = normalizeResult(raw, modes, modeMaps);
    return { img, result, raw };
  }

  async function testConnection(cfg) {
    // 64x64 JPEG (>28px minimum required by Qwen3-VL / Qwen2.5-VL) to validate endpoint + key + vision support
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const x = c.getContext('2d'); x.fillStyle = '#E8112D'; x.fillRect(0, 0, 64, 64);
    const dataUrl = c.toDataURL('image/jpeg', 0.85);
    const img = { base64: dataUrl.split(',')[1], dataUrl, mime: 'image/jpeg', width: 64, height: 64 };
    const preset = PROVIDERS[cfg.provider] || PROVIDERS.gemini;
    const apiKey = (cfg.apiKey || '').trim();
    const model = (cfg.model || preset.model || '').trim();
    if (!apiKey && cfg.provider !== 'custom') throw new Error('Enter your API Key first');
    if (!model) throw new Error('Enter a model name first');

    if (preset.kind === 'gemini') {
      const base = (cfg.customUrl || preset.url).replace(/\/+$/, '');
      const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      await postJson(url, {}, {
        contents: [{ parts: [{ text: 'Reply with {"ok":true}' }, { inline_data: { mime_type: 'image/jpeg', data: img.base64 } }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 20 }
      });
      return true;
    }
    let url = (cfg.provider === 'custom' ? (cfg.customUrl || '') : (cfg.customUrl || preset.url)).trim();
    if (!url) throw new Error('Enter an endpoint URL first');
    if (!/\/chat\/completions\/?$/i.test(url)) url = url.replace(/\/+$/, '') + '/chat/completions';
    const headers = apiKey ? { Authorization: 'Bearer ' + apiKey } : {};
    await postJson(url, headers, {
      model,
      max_tokens: 16,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply OK' }, { type: 'image_url', image_url: { url: img.dataUrl } }] }]
    });
    return true;
  }

  window.TFVision = {
    PROVIDERS,
    prepareImage,
    buildPrompt,
    normalizeResult,
    scanPhoto,
    testConnection
  };
})();
