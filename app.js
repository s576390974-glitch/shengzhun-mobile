(() => {
  "use strict";

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const SOLFEGE_SHORT = ["1", "#1", "2", "#2", "3", "4", "#4", "5", "#5", "6", "#6", "7"];
  const SOLFEGE_NAME = ["Do", "#Do", "Re", "#Re", "Mi", "Fa", "#Fa", "Sol", "#Sol", "La", "#La", "Si"];
  const GRID_LEFT_PAD = 74;
  const LOCAL_BASELINE_KEY = "shengzhun_baseline_v1";
  const LOCAL_HISTORY_KEY = "shengzhun_history_v1";
  const LOCAL_THEME_KEY = "shengzhun_theme_v1";
  const MAX_LOCAL_HISTORY = 50;
  const RANGE_SCALE = [40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72];
  const RANGE_START_IDX = 9; // G3 (低5·Sol / 196Hz) 男声舒适说话中间起点
  const WARMUP_TOTAL_SEC = 120;
  const WARMUP_STEPS = [
    {
      start: 0,
      end: 30,
      badge: "第 1 步 · 叹气松喉",
      text: "像忙完一天长长叹口气，轻发「哈——」或「唉——」，肩膀彻底垮下来，别憋气。",
      right: "手轻摸脖子前面，喉结不往上顶、不发硬，声音是被气轻送出来的",
      avoid: "耸肩往胸口猛吸气，或喉咙绷紧硬挤出声",
      cueAudio: "./audio/step1_sigh.mp3",
      cueLabel: "▶ 听真人叹气示范",
      cueDurationHint: "约 2.1 秒",
      cueMidi: null,
      pitchLabel: ""
    },
    {
      start: 30,
      end: 60,
      badge: "第 2 步 · 闭嘴哼鸣",
      text: "上下牙微松、嘴唇轻闭，像吃到好吃的轻哼「嗯——」，先听真人示范再按定音高稳住 3 秒。",
      right: "鼻梁两侧或上嘴唇微微发麻发震，喉咙几乎没费力感",
      avoid: "咬紧后槽牙，或使劲喊把声带压死",
      cueAudio: "./audio/step2_hum.mp3",
      cueLabel: "▶ 听真人哼鸣示范",
      cueDurationHint: "约 3.0 秒",
      cueMidi: 55,
      pitchLabel: "定音高 · 低5·Sol"
    },
    {
      start: 60,
      end: 90,
      badge: "第 3 步 · 说话位开口",
      text: "先闭嘴「嗯——」1 秒找鼻梁微麻，位置别掉，再轻轻张嘴滑成「嗯→啊」，像跟朋友自言自语。",
      right: "张嘴瞬间不掉回喉咙变干瘪大白嗓，右侧声质标亮「实心稳 / 较自然」",
      avoid: "漏气发虚的悄悄话，或往前硬顶的大白嗓",
      cueAudio: "./audio/step3_open.mp3",
      cueLabel: "▶ 听真人开口示范",
      cueDurationHint: "约 2.6 秒",
      cueMidi: 57,
      pitchLabel: "定音高 · 低6·La"
    },
    {
      start: 90,
      end: 120,
      badge: "第 4 步 · 唇颤放松",
      text: "彻底放松双唇，吹出匀气带声「嘟噜噜（唇颤）」，给声带做 30 秒轻按摩；也可改为早起气泡音。",
      right: "做完喉咙松快不累；若感刺痛、干痒或嘶哑必须立刻停练喝温水",
      avoid: "用力憋气硬吹，或双唇僵硬卡成干吼声",
      cueAudio: "./audio/step4_relax.mp3",
      cueLabel: "▶ 听真人唇颤示范",
      cueDurationHint: "约 2.9 秒",
      cueMidi: null,
      pitchLabel: ""
    }
  ];
  const SONG_CUES = {
    xiaochou: "入歌：先轻叹口气，用「自言自语」的松弛位置轻吐进主歌",
    shinian: "入歌：主歌像贴近聊天收着唱，副歌靠情绪自然推上去，别挤喉",
    qingtian: "入歌：位置稍靠前带轻快说话感，副歌松喉稳住别硬喊"
  };
  const REF_KEYS = [
    { note: "C3", midi: 48 },
    { note: "D3", midi: 50 },
    { note: "E3", midi: 52 },
    { note: "F3", midi: 53 },
    { note: "G3", midi: 55 },
    { note: "A3", midi: 57 },
    { note: "B3", midi: 59 },
    { note: "C4", midi: 60 },
    { note: "D4", midi: 62 },
    { note: "E4", midi: 64 },
    { note: "F4", midi: 65 }
  ];

  const state = {
    demoMode: false,
    backendMode: "checking", // checking | local_api | static_offline
    deferredInstallPrompt: null,
    activeTab: "breath",
    micActive: false,
    audioCtx: null,
    mediaStream: null,
    sourceNode: null,
    processorNode: null,
    zeroGain: null,
    selectedMicId: "",
    selectedMicLabel: "",
    sampleRate: 48000,

    // YIN 实时缓冲与平滑
    ringBuffer: new Float32Array(2048),
    ringFill: 0,
    medianBuf: [],
    clarityBuf: [],
    liveRms: 0,
    liveDb: -90,
    liveHz: null,
    liveNote: null,
    liveSolidity: { text: "声质：待发声", cls: "badge-muted" },

    // Tab 1: 4 步学正确发声（每步 30 秒，总计 2 分钟）
    selectedVoiceStep: 0,
    warmupRunning: false,
    warmupStartMs: 0,
    warmupStageIdx: -1,
    warmupTimerId: null,
    voiceCueAudio: null,
    voiceCuePlayingStep: -1,
    voiceCuePlaySeq: 0,
    voiceCueMuteUntil: 0,

    // Tab 1: 气息计时
    breathRunning: false,
    breathStartMs: 0,
    breathElapsed: 0,
    lockedBreathSec: null,
    breathHistory: [],
    breathTimerId: null,

    // Tab 2: 舒适音域 & 带唱试音阶向导
    rangeScanning: false,
    rangeMinMidi: null,
    rangeMaxMidi: null,
    rangeMinHz: null,
    rangeMaxHz: null,
    lockedRange: null,
    rangeStableFrames: [],
    rangeCurve: [],
    rangeGuide: {
      active: false,
      dir: "idle", // idle | down | up | done
      scaleIdx: RANGE_START_IDX,
      targetMidi: RANGE_SCALE[RANGE_START_IDX],
      listenAfterMs: 0,
      holdFrames: 0,
      requiredFrames: 6,
      stepTimerId: null,
      showTargetLine: false
    },

    // Tab 3: 练音准 & 录干声
    recordCurve: [],
    targetRefMidi: null,
    targetRefExpireAt: 0,
    recording: false,
    recordStartMs: 0,
    recordChunks: [],
    recordSamplesCount: 0,
    recordTimerId: null,
    lastWavBlob: null,
    lastWavBase64: null,
    lastPitchSummary: null,
    recPitchSamples: [],

    // 节拍器
    metroRunning: false,
    metroBpm: 76,
    metroTimerId: null,

    // Tab 3: 听音抓准（盲听 5 题）
    ear: {
      active: false,
      phase: "idle", // idle | playing | listening | reveal | summary
      total: 5,
      index: 0,
      targetMidi: null,
      holdFrames: [],
      requiredFrames: 14,
      scores: [],
      phaseTimerId: null
    },

    recordingsDir: "recordings\\"
  };

  const $ = (id) => document.getElementById(id);

  function midiToFreq(midi) {
    return 440.0 * Math.pow(2, (midi - 69) / 12);
  }

  function freqToNoteInfo(freq) {
    if (!freq || !Number.isFinite(freq) || freq <= 0) return null;
    const midiFloat = 69 + 12 * Math.log2(freq / 440.0);
    const midi = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midi) * 100);
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return {
      freq,
      midiFloat,
      midi,
      cents,
      note: `${name}${octave}`
    };
  }

  function octaveTag(octave) {
    if (octave <= 2) return "超低";
    if (octave === 3) return "低";
    if (octave === 4) return "中";
    if (octave === 5) return "高";
    return "超高";
  }

  function noteToPlain(noteStr) {
    const m = /^([A-G]#?)(-?\d+)$/.exec(String(noteStr || "").trim());
    if (!m) return String(noteStr || "--");
    const idx = NOTE_NAMES.indexOf(m[1]);
    if (idx === -1) return noteStr;
    const oct = Number(m[2]);
    return `${octaveTag(oct)}${SOLFEGE_SHORT[idx]}·${SOLFEGE_NAME[idx]}`;
  }

  function noteToPlainWithCode(noteStr) {
    if (!noteStr || noteStr === "--") return "--";
    return `${noteToPlain(noteStr)} (${noteStr})`;
  }

  function noteToKeyLabel(noteStr) {
    const m = /^([A-G]#?)(-?\d+)$/.exec(String(noteStr || "").trim());
    if (!m) return { sol: noteStr || "--", sub: "" };
    const idx = NOTE_NAMES.indexOf(m[1]);
    if (idx === -1) return { sol: noteStr, sub: "" };
    const oct = Number(m[2]);
    return {
      sol: `${SOLFEGE_SHORT[idx]} ${SOLFEGE_NAME[idx]}`,
      sub: `${octaveTag(oct)}·${noteStr}`
    };
  }

  function formatSec(sec) {
    return `${sec.toFixed(1)}`;
  }

  function formatMmSs(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isAiNoiseMic(label) {
    return /broadcast|krisp|rtx voice|voicemod/i.test(label || "");
  }

  function updateMicWarning() {
    const label = state.selectedMicLabel || $("micSelect").selectedOptions[0]?.textContent || "";
    const warn = isAiNoiseMic(label);
    $("aiMicBanner").classList.toggle("hidden", !warn);
  }

  // YIN 音高检测：窗口 W=1024，频率范围 65Hz~1050Hz，阈值 0.15，同时返回周期清晰度指标
  function detectPitchYIN(samples2048, sampleRate) {
    const W = 1024;
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < W; i++) {
      const v = samples2048[i];
      sumSq += v * v;
      const av = Math.abs(v);
      if (av > peak) peak = av;
    }
    const rms = Math.sqrt(sumSq / W);
    if (rms < 0.006) {
      return { freq: null, cmndf: 1.0, minCmndf: 1.0, rms, peak };
    }

    const tauMin = Math.max(2, Math.floor(sampleRate / 1050));
    const tauMax = Math.min(W - 2, Math.floor(sampleRate / 65));
    const cmndf = new Float32Array(tauMax + 1);
    cmndf[0] = 1.0;

    let runningSum = 0;
    let minCmndf = 1.0;
    for (let tau = 1; tau <= tauMax; tau++) {
      let d = 0;
      for (let j = 0; j < W; j++) {
        const delta = samples2048[j] - samples2048[j + tau];
        d += delta * delta;
      }
      runningSum += d;
      const val = runningSum > 0 ? (d * tau) / runningSum : 1.0;
      cmndf[tau] = val;
      if (tau >= tauMin && val < minCmndf) minCmndf = val;
    }

    if (rms < 0.008) {
      return { freq: null, cmndf: 1.0, minCmndf, rms, peak };
    }

    let tauEstimate = -1;
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (cmndf[tau] < 0.15) {
        while (tau + 1 < tauMax && cmndf[tau + 1] < cmndf[tau]) {
          tau++;
        }
        tauEstimate = tau;
        break;
      }
    }

    if (tauEstimate === -1) {
      return { freq: null, cmndf: 1.0, minCmndf, rms, peak };
    }

    let betterTau = tauEstimate;
    if (tauEstimate > 1 && tauEstimate < tauMax) {
      const s0 = cmndf[tauEstimate - 1];
      const s1 = cmndf[tauEstimate];
      const s2 = cmndf[tauEstimate + 1];
      const a = (s0 + s2) / 2 - s1;
      const b = (s2 - s0) / 2;
      if (a > 0) {
        const shift = -b / (2 * a);
        if (Math.abs(shift) < 1) {
          betterTau = tauEstimate + shift;
        }
      }
    }

    const freq = sampleRate / betterTau;
    if (freq < 65 || freq > 1050) {
      return { freq: null, cmndf: 1.0, minCmndf, rms, peak };
    }
    return { freq, cmndf: cmndf[tauEstimate], minCmndf, rms, peak };
  }

  // 纯本地声学估算「实心稳 / 偏虚 / 偏冲」，仅作练习参考，非医学诊断
  function evaluateVoiceSolidity(rms, db, peak, yinRes) {
    if (db < -48 || rms < 0.006) {
      state.clarityBuf = [];
      return { text: "声质：待发声", cls: "badge-muted" };
    }
    if (db >= -8 || peak >= 0.92) {
      return { text: "偏冲/防硬喊（参考）", cls: "badge-danger" };
    }
    if (yinRes && yinRes.freq) {
      state.clarityBuf.push(yinRes.cmndf);
      if (state.clarityBuf.length > 5) state.clarityBuf.shift();
      const avgC = state.clarityBuf.reduce((a, b) => a + b, 0) / state.clarityBuf.length;
      if (avgC <= 0.08 && db >= -34) {
        return { text: "实心稳（参考）", cls: "badge-ok" };
      }
      if (avgC > 0.11 || db < -34) {
        return { text: "偏虚/气偏散（参考）", cls: "badge-warn" };
      }
      return { text: "较自然（参考）", cls: "badge-gold" };
    }
    if (db >= -40 && (!yinRes || yinRes.minCmndf >= 0.2)) {
      return { text: "偏虚/漏气多（参考）", cls: "badge-warn" };
    }
    return { text: "较自然（参考）", cls: "badge-gold" };
  }

  function smoothPitch(rawFreq) {
    if (!rawFreq) {
      state.medianBuf = [];
      return null;
    }
    state.medianBuf.push(rawFreq);
    if (state.medianBuf.length > 3) state.medianBuf.shift();
    if (state.medianBuf.length < 3) return rawFreq;
    const sorted = [...state.medianBuf].sort((a, b) => a - b);
    return sorted[1];
  }

  async function refreshMicList(preferNative) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === "audioinput");
    const select = $("micSelect");
    const prevId = state.selectedMicId || select.value;
    select.innerHTML = "";

    if (mics.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "未检测到可用麦克风";
      select.appendChild(opt);
      return;
    }

    let bestNativeId = "";
    mics.forEach((m, idx) => {
      const opt = document.createElement("option");
      opt.value = m.deviceId;
      opt.textContent = m.label || `麦克风设备 ${idx + 1}`;
      select.appendChild(opt);
      if (!bestNativeId && !isAiNoiseMic(m.label)) {
        bestNativeId = m.deviceId;
      }
    });

    if (preferNative && bestNativeId) {
      select.value = bestNativeId;
    } else if (prevId && mics.some((m) => m.deviceId === prevId)) {
      select.value = prevId;
    } else if (bestNativeId) {
      select.value = bestNativeId;
    }

    state.selectedMicId = select.value;
    state.selectedMicLabel = select.selectedOptions[0]?.textContent || "";
    updateMicWarning();
  }

  async function stopMicrophone() {
    if (state.recording) {
      stopRecording();
    }
    if (state.ear.active) {
      stopEarChallenge();
    }
    if (state.rangeGuide.active) {
      stopRangeGuide(false);
    }
    if (state.processorNode) {
      state.processorNode.disconnect();
      state.processorNode.onaudioprocess = null;
      state.processorNode = null;
    }
    if (state.zeroGain) {
      state.zeroGain.disconnect();
      state.zeroGain = null;
    }
    if (state.sourceNode) {
      state.sourceNode.disconnect();
      state.sourceNode = null;
    }
    if (state.mediaStream) {
      state.mediaStream.getTracks().forEach((t) => t.stop());
      state.mediaStream = null;
    }
    state.micActive = false;
    setMicButtonLabel("启用麦克风");
    $("denoiseBadge").textContent = "未连接";
    $("denoiseBadge").className = "badge badge-muted";
    $("meterFill").style.width = "0%";
    $("meterDb").textContent = "-- dB";
  }

  function isStaticOnlyHost() {
    if (location.protocol === "file:") return true;
    const params = new URLSearchParams(location.search);
    if (params.get("static") === "1") return true;
    const host = (location.hostname || "").toLowerCase();
    return host.endsWith(".github.io") || host === "github.io";
  }

  async function detectBackend() {
    if (isStaticOnlyHost()) {
      state.backendMode = "static_offline";
      return state.backendMode;
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 1800) : null;
    try {
      const resp = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        if (data && data.ok === true) {
          state.backendMode = "local_api";
          return state.backendMode;
        }
      }
    } catch (_) {
      // 无本地后端时静默切换至纯静态离线模式
    } finally {
      if (timer) clearTimeout(timer);
    }
    state.backendMode = "static_offline";
    return state.backendMode;
  }

  function applyBackendModeUI() {
    const isOffline = state.backendMode === "static_offline";
    $("staticModeBadge").classList.toggle("hidden", !isOffline);
    $("btnClearLocalHistory").classList.toggle("hidden", !isOffline);
    $("btnSaveTake").classList.toggle("hidden", isOffline);

    const dlBtn = $("btnDownloadWav");
    if (dlBtn) {
      dlBtn.className = isOffline ? "btn btn-primary btn-lg" : "btn btn-outline btn-lg";
    }

    if (isOffline) {
      $("stripDir").textContent = "本机浏览器存储（零上传）";
      $("btnBreathSaveOnly").textContent = "存此项基准到本机";
      $("btnRangeSaveOnly").textContent = "存音域基准到本机";
      if (state.demoMode) {
        $("recStatsLine").textContent = `本地唱段初筛：覆盖 ${noteToPlainWithCode("G3")} ~ ${noteToPlainWithCode("C4")} · 音分偏差±25内占比 86%（点下方下载 .wav 录音保存到本机）`;
      }
      if (location.protocol === "https:" && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      }
    } else {
      $("stripDir").textContent = state.recordingsDir || "recordings\\";
      $("btnBreathSaveOnly").textContent = "仅存此项指标到档案";
      $("btnRangeSaveOnly").textContent = "仅存音域到档案";
    }
  }

  function readLocalJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeLocalJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function persistLocalBaseline() {
    if (state.demoMode) return;
    const prev = readLocalJson(LOCAL_BASELINE_KEY, {});
    const next = {
      ...prev,
      updated_at: new Date().toISOString()
    };
    if (state.lockedBreathSec !== null) {
      next.breath_sec = state.lockedBreathSec;
    }
    if (state.lockedRange && state.lockedRange.low_note) {
      next.range = state.lockedRange;
    }
    writeLocalJson(LOCAL_BASELINE_KEY, next);
  }

  function restoreLocalBaseline() {
    if (state.demoMode) return;
    const saved = readLocalJson(LOCAL_BASELINE_KEY, null);
    if (!saved || typeof saved !== "object") return;
    if (typeof saved.breath_sec === "number" && Number.isFinite(saved.breath_sec)) {
      state.lockedBreathSec = saved.breath_sec;
      $("stripBreath").textContent = `${saved.breath_sec} 秒`;
    }
    if (saved.range && saved.range.low_note && saved.range.high_note) {
      state.lockedRange = saved.range;
      $("stripRange").textContent = `${noteToPlain(saved.range.low_note)} ~ ${noteToPlain(saved.range.high_note)}`;
    }
  }

  function appendLocalHistoryItem(item) {
    const list = readLocalJson(LOCAL_HISTORY_KEY, []);
    const arr = Array.isArray(list) ? list : [];
    arr.unshift(item);
    if (arr.length > MAX_LOCAL_HISTORY) arr.length = MAX_LOCAL_HISTORY;
    return writeLocalJson(LOCAL_HISTORY_KEY, arr);
  }

  function buildLocalTimestampTag() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  function sanitizeFileTag(tag) {
    return String(tag || "干声录音").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 28) || "干声录音";
  }

  function setMicButtonLabel(text) {
    const lbl = $("btnMicLabel");
    if (lbl) lbl.textContent = text;
    else $("btnMicToggle").textContent = text;
  }

  function setRecordButtonState(recording, labelText) {
    const btn = $("btnRecordToggle");
    const lbl = $("btnRecordLabel");
    if (lbl) lbl.textContent = labelText;
    else btn.textContent = labelText;
    btn.classList.toggle("is-recording", !!recording);
    btn.className = recording
      ? "btn btn-primary btn-lg btn-rec is-recording"
      : "btn btn-danger btn-lg btn-rec";
  }

  function applyTheme(theme, persist) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    const meta = $("metaThemeColor");
    if (meta) meta.setAttribute("content", next === "light" ? "#f2f2f7" : "#000000");
    if (persist) {
      try { localStorage.setItem(LOCAL_THEME_KEY, next); } catch (_) {}
    }
  }

  function initTheme() {
    const q = new URLSearchParams(location.search).get("theme");
    if (q === "light" || q === "dark") {
      applyTheme(q, false);
      return;
    }
    let saved = "dark";
    try {
      const v = localStorage.getItem(LOCAL_THEME_KEY);
      if (v === "light" || v === "dark") saved = v;
    } catch (_) {}
    applyTheme(saved, false);
  }

  function getCanvasTheme() {
    const isLight = document.documentElement.dataset.theme === "light";
    return isLight
      ? {
          grid: "rgba(60, 60, 67, 0.14)",
          midC: "rgba(0, 122, 255, 0.40)",
          label: "rgba(60, 60, 67, 0.62)",
          labelC4: "#007aff",
          hint: "rgba(60, 60, 67, 0.56)",
          breath: "#007aff",
          breathTop: "rgba(0, 122, 255, 0.24)",
          breathBot: "rgba(0, 122, 255, 0.01)",
          curve: "#34c759",
          curveGlow: "rgba(52, 199, 89, 0.30)",
          target: "#ff9500",
          band: "rgba(255, 149, 0, 0.13)",
          maskBg: "rgba(255, 255, 255, 0.86)",
          maskBorder: "rgba(0, 122, 255, 0.35)",
          maskTitle: "#007aff",
          maskSub: "rgba(60, 60, 67, 0.78)"
        }
      : {
          grid: "rgba(235, 235, 245, 0.08)",
          midC: "rgba(10, 132, 255, 0.42)",
          label: "rgba(235, 235, 245, 0.46)",
          labelC4: "#0a84ff",
          hint: "rgba(235, 235, 245, 0.45)",
          breath: "#0a84ff",
          breathTop: "rgba(10, 132, 255, 0.28)",
          breathBot: "rgba(10, 132, 255, 0.0)",
          curve: "#30d158",
          curveGlow: "rgba(48, 209, 88, 0.42)",
          target: "#ff9f0a",
          band: "rgba(255, 159, 10, 0.14)",
          maskBg: "rgba(28, 28, 30, 0.86)",
          maskBorder: "rgba(10, 132, 255, 0.45)",
          maskTitle: "#0a84ff",
          maskSub: "rgba(235, 235, 245, 0.76)"
        };
  }

  function strokeRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function getMicHelpTip() {
    return [
      "排查建议：",
      "1. 请确认在 HTTPS 网址（如 GitHub Pages）下打开；",
      "2. 华为/鸿蒙浏览器请关闭「坚盾守护模式 / 高级安全模式」；",
      "3. 在手机系统设置里允许该浏览器使用麦克风，并重新点启用。"
    ].join("\n");
  }

  async function startMicrophone(preferNativeOnFirst) {
    if (location.protocol === "file:") {
      alert("直接双击打开本地 HTML 会拦截麦克风。\n电脑版请运行「启动声乐体检与练音准.bat」，手机版请用 HTTPS 网址（GitHub Pages）打开。");
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $("denoiseBadge").textContent = "不支持或未在 HTTPS 下";
      $("denoiseBadge").className = "badge badge-danger";
      alert(`当前环境未开放麦克风接口。\n${getMicHelpTip()}`);
      return;
    }
    await stopMicrophone();

    try {
      const constraints = {
        audio: {
          deviceId: state.selectedMicId ? { exact: state.selectedMicId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      state.mediaStream = stream;

      await refreshMicList(preferNativeOnFirst);
      const trackLabel = stream.getAudioTracks()[0]?.label || "";
      if (preferNativeOnFirst && isAiNoiseMic(trackLabel) && state.selectedMicId) {
        // 如果首次系统默认分到了 AI 降噪麦，自动切到原生麦重连一次
        stream.getTracks().forEach((t) => t.stop());
        return startMicrophone(false);
      }

      if (!state.audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        state.audioCtx = new Ctx();
      }
      if (state.audioCtx.state === "suspended") {
        await state.audioCtx.resume();
      }
      state.sampleRate = state.audioCtx.sampleRate;

      state.sourceNode = state.audioCtx.createMediaStreamSource(stream);
      state.processorNode = state.audioCtx.createScriptProcessor(4096, 1, 1);
      state.zeroGain = state.audioCtx.createGain();
      state.zeroGain.gain.value = 0;

      state.processorNode.onaudioprocess = handleAudioProcess;
      state.sourceNode.connect(state.processorNode);
      state.processorNode.connect(state.zeroGain);
      state.zeroGain.connect(state.audioCtx.destination);

      state.micActive = true;
      state.selectedMicLabel = trackLabel || $("micSelect").selectedOptions[0]?.textContent || "默认麦克风";
      updateMicWarning();

      setMicButtonLabel("切换 / 重连麦");
      $("denoiseBadge").textContent = "已强制关闭浏览器降噪";
      $("denoiseBadge").className = "badge badge-ok";
    } catch (err) {
      $("denoiseBadge").textContent = "麦克风授权失败";
      $("denoiseBadge").className = "badge badge-danger";
      alert(`无法开启麦克风：${err.message || err}\n\n${getMicHelpTip()}`);
    }
  }

  function handleAudioProcess(event) {
    const input = event.inputBuffer.getChannelData(0);
    let sumSq = 0;
    for (let i = 0; i < input.length; i++) {
      sumSq += input[i] * input[i];
    }
    const rms = Math.sqrt(sumSq / input.length);
    const db = Math.max(-90, Math.round(20 * Math.log10(Math.max(rms, 1e-5))));
    state.liveRms = rms;
    state.liveDb = db;

    // 录制 PCM 数据块
    if (state.recording) {
      const copy = new Float32Array(input.length);
      copy.set(input);
      state.recordChunks.push(copy);
      state.recordSamplesCount += copy.length;
    }

    // 滑动 2048 窗口做 YIN 音高识别
    const len = input.length;
    if (len >= 2048) {
      state.ringBuffer.set(input.subarray(len - 2048));
    } else {
      state.ringBuffer.copyWithin(0, len);
      state.ringBuffer.set(input, 2048 - len);
    }

    const yinRes = detectPitchYIN(state.ringBuffer, state.sampleRate);
    const rawFreq = yinRes ? yinRes.freq : null;
    const freq = smoothPitch(rawFreq);
    const noteInfo = freqToNoteInfo(freq);

    state.liveHz = freq;
    state.liveNote = noteInfo;
    state.liveSolidity = evaluateVoiceSolidity(yinRes.rms, db, yinRes.peak, yinRes);

    if (state.breathRunning) {
      state.breathHistory.push(Math.min(1, rms * 10));
      if (state.breathHistory.length > 180) state.breathHistory.shift();
    }

    if (state.rangeScanning) {
      processRangeFrame(noteInfo);
    }

    if (state.rangeGuide.active) {
      processRangeGuideFrame(noteInfo);
    }

    if (state.ear.active && state.ear.phase === "listening") {
      processEarFrame(noteInfo);
    }

    if (state.activeTab === "record" || state.recording) {
      state.recordCurve.push(noteInfo ? noteInfo.midiFloat : null);
      if (state.recordCurve.length > 160) state.recordCurve.shift();
      if (state.recording && noteInfo) {
        state.recPitchSamples.push(noteInfo);
      }
    }

    updateLiveMeterUI();
  }

  function updateLiveMeterUI() {
    const pct = Math.max(0, Math.min(100, ((state.liveDb + 65) / 65) * 100));
    $("meterFill").style.width = `${pct.toFixed(0)}%`;
    $("meterDb").textContent = `${state.liveDb} dB`;

    const isEarBlind = state.ear.active && (state.ear.phase === "playing" || state.ear.phase === "listening");
    const notePlain = state.liveNote ? noteToPlain(state.liveNote.note) : "--";
    const noteWithCode = state.liveNote ? noteToPlainWithCode(state.liveNote.note) : "--";
    const rangeSub = state.liveNote ? `${state.liveNote.note} · ${state.liveNote.freq.toFixed(1)} Hz` : "-- Hz";
    const hzTxt = state.liveNote ? `${state.liveNote.freq.toFixed(1)} Hz` : "-- Hz";

    $("rangeLiveNote").textContent = notePlain;
    $("rangeLiveHz").textContent = rangeSub;
    $("recLiveNote").textContent = isEarBlind ? "盲听中..." : noteWithCode;
    $("recLiveHz").textContent = isEarBlind ? "-- Hz" : hzTxt;

    const isCuePlayingMute = state.micActive && performance.now() < state.voiceCueMuteUntil;
    const sol = isCuePlayingMute
      ? { text: "声质：播放示范中", cls: "badge-muted" }
      : (state.liveSolidity || { text: "声质：待发声", cls: "badge-muted" });
    ["breathSolidityBadge", "rangeSolidityBadge", "recSolidityBadge"].forEach((id) => {
      const el = $(id);
      if (el) {
        const useSol = id === "breathSolidityBadge" ? sol : (state.liveSolidity || { text: "声质：待发声", cls: "badge-muted" });
        el.textContent = useSol.text;
        el.className = `badge ${useSol.cls} solidity-badge`;
      }
    });

    if (state.liveNote) {
      const c = state.liveNote.cents;
      const sign = c > 0 ? "+" : "";
      const tag = Math.abs(c) <= 20 ? "稳" : c > 0 ? "偏高" : "偏低";
      $("rangeCentsText").textContent = `${sign}${c} 音分 · ${tag}`;
      const pos = Math.max(2, Math.min(98, 50 + c));
      $("rangeCentsPointer").style.left = `${pos}%`;
      $("rangeCentsPointer").style.background = Math.abs(c) <= 20 ? "var(--ok)" : "var(--accent)";
    } else {
      $("rangeCentsText").textContent = "等待发声";
      $("rangeCentsPointer").style.left = "50%";
      $("rangeCentsPointer").style.background = "var(--muted)";
    }
  }

  // Tab 1: 零基础 4 步学正确发声（可点步跟练 + 2 分钟自动连练 + CC0 真人示范音）
  function defaultVoiceCueMeta(st) {
    return `真人示范${st.cueDurationHint || "约 3 秒"}（CC0 · 离线可播）`;
  }

  function resetVoiceCueButtonUI() {
    const st = WARMUP_STEPS[state.selectedVoiceStep] || WARMUP_STEPS[0];
    const cueBtn = $("btnVoicePlayCue");
    if (cueBtn) {
      cueBtn.textContent = st.cueLabel;
      cueBtn.classList.remove("btn-playing");
      cueBtn.setAttribute("aria-pressed", "false");
    }
    const metaEl = $("voiceCueMeta");
    if (metaEl && !metaEl.dataset.err) {
      metaEl.textContent = defaultVoiceCueMeta(st);
    }
  }

  function stopVoiceStepCue(keepMuteTail) {
    state.voiceCuePlaySeq += 1;
    const wasPlaying = state.voiceCuePlayingStep !== -1;
    state.voiceCuePlayingStep = -1;
    if (state.voiceCueAudio) {
      try {
        state.voiceCueAudio.pause();
        state.voiceCueAudio.currentTime = 0;
      } catch (_) {}
    }
    if (keepMuteTail && wasPlaying) {
      state.voiceCueMuteUntil = Math.max(state.voiceCueMuteUntil, performance.now() + 450);
    } else if (!keepMuteTail) {
      state.voiceCueMuteUntil = 0;
    }
    const metaEl = $("voiceCueMeta");
    if (metaEl) delete metaEl.dataset.err;
    resetVoiceCueButtonUI();
  }

  function ensureVoiceCueAudio() {
    if (!state.voiceCueAudio) {
      const audio = new Audio();
      audio.preload = "auto";
      audio.setAttribute("playsinline", "");
      audio.addEventListener("ended", () => {
        state.voiceCuePlayingStep = -1;
        state.voiceCueMuteUntil = Math.max(state.voiceCueMuteUntil, performance.now() + 450);
        const metaEl = $("voiceCueMeta");
        if (metaEl) delete metaEl.dataset.err;
        resetVoiceCueButtonUI();
      });
      audio.addEventListener("error", () => {
        if (state.voiceCuePlayingStep === -1) return;
        state.voiceCuePlayingStep = -1;
        state.voiceCueMuteUntil = 0;
        const metaEl = $("voiceCueMeta");
        if (metaEl) {
          metaEl.dataset.err = "1";
          metaEl.textContent = "真人示范音加载失败，请联网刷新重试（可先按文字体感动作练习）";
        }
        resetVoiceCueButtonUI();
      });
      state.voiceCueAudio = audio;
    }
    return state.voiceCueAudio;
  }

  function selectVoiceStep(idx, syncTimer) {
    const safeIdx = Math.max(0, Math.min(WARMUP_STEPS.length - 1, idx));
    const prevIdx = state.selectedVoiceStep;
    if (prevIdx !== safeIdx || state.voiceCuePlayingStep !== -1) {
      stopVoiceStepCue(true);
    }
    state.selectedVoiceStep = safeIdx;
    const st = WARMUP_STEPS[safeIdx];
    document.querySelectorAll(".voice-step-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.vstep) === safeIdx);
    });
    $("warmupStepText").textContent = st.text;
    const rightEl = $("voiceRightText");
    if (rightEl) rightEl.textContent = st.right;
    const avoidEl = $("voiceAvoidText");
    if (avoidEl) avoidEl.textContent = st.avoid;

    const pitchBtn = $("btnVoicePlayPitch");
    if (pitchBtn) {
      if (st.pitchLabel && st.cueMidi !== null) {
        pitchBtn.textContent = st.pitchLabel;
        pitchBtn.classList.remove("hidden");
      } else {
        pitchBtn.classList.add("hidden");
      }
    }
    const metaEl = $("voiceCueMeta");
    if (metaEl) {
      delete metaEl.dataset.err;
      metaEl.textContent = defaultVoiceCueMeta(st);
    }
    resetVoiceCueButtonUI();

    if (syncTimer && state.warmupRunning) {
      state.warmupStartMs = performance.now() - st.start * 1000;
      state.warmupStageIdx = safeIdx;
      $("warmupStageBadge").textContent = st.badge;
      $("warmupStageBadge").className = "badge badge-gold";
      $("warmupTimer").textContent = formatMmSs(WARMUP_TOTAL_SEC - st.start);
      $("warmupProgressFill").style.width = `${((st.start / WARMUP_TOTAL_SEC) * 100).toFixed(1)}%`;
    }
  }

  function playVoiceStepCue() {
    const idx = state.selectedVoiceStep;
    const st = WARMUP_STEPS[idx] || WARMUP_STEPS[0];
    if (state.voiceCuePlayingStep === idx) {
      stopVoiceStepCue(true);
      return;
    }
    stopVoiceStepCue(false);
    const seq = ++state.voiceCuePlaySeq;
    const audio = ensureVoiceCueAudio();
    const metaEl = $("voiceCueMeta");
    if (metaEl) {
      delete metaEl.dataset.err;
      metaEl.textContent = "正在播放真人示范音（已暂锁声质防外放回采）…";
    }
    const cueBtn = $("btnVoicePlayCue");
    if (cueBtn) {
      cueBtn.textContent = "■ 停止示范";
      cueBtn.classList.add("btn-playing");
      cueBtn.setAttribute("aria-pressed", "true");
    }
    state.voiceCuePlayingStep = idx;
    state.voiceCueMuteUntil = performance.now() + 5000;

    try {
      const targetUrl = new URL(st.cueAudio, location.href).href;
      if (audio.src !== targetUrl) {
        audio.src = st.cueAudio;
      } else if (audio.readyState > 0) {
        try {
          audio.currentTime = 0;
        } catch (_) {}
      }
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          if (seq !== state.voiceCuePlaySeq) return;
          state.voiceCuePlayingStep = -1;
          state.voiceCueMuteUntil = 0;
          if (metaEl) {
            metaEl.dataset.err = "1";
            metaEl.textContent = "真人示范音加载失败，请联网刷新重试（可先按文字体感动作练习）";
          }
          resetVoiceCueButtonUI();
        });
      }
    } catch (_) {
      if (seq !== state.voiceCuePlaySeq) return;
      state.voiceCuePlayingStep = -1;
      state.voiceCueMuteUntil = 0;
      if (metaEl) {
        metaEl.dataset.err = "1";
        metaEl.textContent = "真人示范音加载失败，请联网刷新重试（可先按文字体感动作练习）";
      }
      resetVoiceCueButtonUI();
    }
  }

  function playVoiceStepPitch() {
    const st = WARMUP_STEPS[state.selectedVoiceStep] || WARMUP_STEPS[0];
    if (st.cueMidi === null || st.cueMidi === undefined) return;
    stopVoiceStepCue(false);
    state.voiceCueMuteUntil = performance.now() + 1450;
    const metaEl = $("voiceCueMeta");
    if (metaEl) {
      delete metaEl.dataset.err;
      metaEl.textContent = `已播定音高参考线（仅定音高，非发声示范）· 1.4 秒后恢复声质检测`;
    }
    playPureTone(st.cueMidi, 1.2);
    setTimeout(() => {
      if (state.voiceCuePlayingStep === -1 && performance.now() >= state.voiceCueMuteUntil - 30) {
        const cur = WARMUP_STEPS[state.selectedVoiceStep] || WARMUP_STEPS[0];
        const m = $("voiceCueMeta");
        if (m && !m.dataset.err) m.textContent = defaultVoiceCueMeta(cur);
      }
    }, 1500);
  }

  function playWarmupChime(freq) {
    try {
      const ctx = ensureAudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    } catch (_) {}
  }

  function stopWarmup(completed) {
    stopVoiceStepCue(true);
    state.warmupRunning = false;
    state.warmupStageIdx = -1;
    clearInterval(state.warmupTimerId);
    $("btnWarmupToggle").textContent = completed ? "再练一遍 2 分钟" : "连练 2 分钟";
    $("btnWarmupToggle").className = "btn btn-primary btn-sm";
    if (completed) {
      $("warmupTimer").textContent = "完成";
      $("warmupStageBadge").textContent = "已开嗓 ✓";
      $("warmupStageBadge").className = "badge badge-ok";
      $("warmupProgressFill").style.width = "100%";
      playWarmupChime(659.25);
    } else {
      $("warmupTimer").textContent = "02:00";
      $("warmupStageBadge").textContent = "4 步 × 30 秒";
      $("warmupStageBadge").className = "badge badge-gold";
      $("warmupProgressFill").style.width = "0%";
      selectVoiceStep(state.selectedVoiceStep, false);
    }
  }

  function toggleWarmup() {
    if (state.warmupRunning) {
      stopWarmup(false);
      return;
    }
    state.warmupRunning = true;
    state.warmupStartMs = performance.now();
    state.warmupStageIdx = -1;
    $("btnWarmupToggle").textContent = "停止连练";
    $("btnWarmupToggle").className = "btn btn-danger btn-sm";
    clearInterval(state.warmupTimerId);

    const tick = () => {
      const elapsed = (performance.now() - state.warmupStartMs) / 1000;
      if (elapsed >= WARMUP_TOTAL_SEC) {
        stopWarmup(true);
        return;
      }
      const left = Math.ceil(WARMUP_TOTAL_SEC - elapsed);
      $("warmupTimer").textContent = formatMmSs(left);
      $("warmupProgressFill").style.width = `${((elapsed / WARMUP_TOTAL_SEC) * 100).toFixed(1)}%`;
      const idx = Math.min(WARMUP_STEPS.length - 1, Math.floor(elapsed / 30));
      if (idx !== state.warmupStageIdx) {
        state.warmupStageIdx = idx;
        selectVoiceStep(idx, false);
        $("warmupStageBadge").textContent = WARMUP_STEPS[idx].badge;
        $("warmupStageBadge").className = "badge badge-gold";
        const chimes = [392, 440, 493.88, 523.25];
        playWarmupChime(chimes[idx] || 440);
      }
    };
    tick();
    state.warmupTimerId = setInterval(tick, 120);
  }

  // Tab 1: 气息底盘
  function rateBreath(sec) {
    if (sec < 10) return { text: "偏短（<10秒）：前两周先把匀速吐气拉稳", cls: "var(--warn)" };
    if (sec < 15) return { text: "起步水平（10~15秒）：能唱短句，继续往上稳", cls: "var(--accent)" };
    if (sec < 20) return { text: "日常够用（15~20秒）：绝大多数流行歌够撑", cls: "var(--ok)" };
    return { text: "非常稳（≥20秒）：长音和尾音底座很扎实", cls: "var(--ok)" };
  }

  async function toggleBreathTimer() {
    if (!state.demoMode && !state.micActive) {
      await startMicrophone(true);
    }
    if (state.breathRunning) {
      state.breathRunning = false;
      clearInterval(state.breathTimerId);
      $("btnBreathStart").textContent = "重新计时";
      $("btnBreathStart").className = "btn btn-primary btn-lg";
      $("btnBreathLock").disabled = state.breathElapsed < 1;
      $("btnBreathSaveOnly").disabled = state.breathElapsed < 1;
    } else {
      state.breathElapsed = 0;
      state.breathHistory = [];
      state.breathStartMs = performance.now();
      state.breathRunning = true;
      $("btnBreathStart").textContent = "停表（气尽或开始抖就点）";
      $("btnBreathStart").className = "btn btn-danger btn-lg";
      $("btnBreathLock").disabled = true;
      $("breathSaveMsg").textContent = "";

      clearInterval(state.breathTimerId);
      state.breathTimerId = setInterval(() => {
        state.breathElapsed = (performance.now() - state.breathStartMs) / 1000;
        $("breathTimer").innerHTML = `${formatSec(state.breathElapsed)} <small>秒</small>`;
        const r = rateBreath(state.breathElapsed);
        $("breathRating").textContent = r.text;
        $("breathRating").style.color = r.cls;
      }, 80);
    }
  }

  function lockBreathScore() {
    if (state.breathElapsed < 1) return;
    state.lockedBreathSec = Number(state.breathElapsed.toFixed(1));
    $("stripBreath").textContent = `${state.lockedBreathSec} 秒`;
    persistLocalBaseline();
    const tip = state.backendMode === "static_offline"
      ? "（已存本机浏览器基准，可随时点「存此项基准到本机」写入历史）"
      : "（录制干声保存时会自动一并带走）";
    $("breathSaveMsg").textContent = `已锁存气息成绩：${state.lockedBreathSec} 秒${tip}`;
  }

  // Tab 2: 舒适音域 & 带唱试音阶向导（大白话 + 防外放自激）
  function formatRangePlainShort(midi) {
    const info = freqToNoteInfo(midiToFreq(midi));
    if (!info) return "--";
    return noteToPlain(info.note);
  }

  function formatRangeRel(idx) {
    if (idx === RANGE_START_IDX) return "中音起点（舒适说话位）";
    if (idx < RANGE_START_IDX) return `比起点低 ${RANGE_START_IDX - idx} 格`;
    return `比起点高 ${idx - RANGE_START_IDX} 格`;
  }

  function describeRangeSpan(minMidi, maxMidi) {
    const semitones = Math.max(0, maxMidi - minMidi);
    const steps = RANGE_SCALE.filter((m) => m >= minMidi && m <= maxMidi).length;
    if (semitones < 8) {
      return `已测舒适跨度：约 ${steps} 格白键（${semitones} 个半音）· 继续往下和往上多探两格更准`;
    }
    if (semitones < 14) {
      return `已测舒适跨度：约 ${steps} 格白键（${semitones} 个半音）· 大多数流行主歌够用`;
    }
    if (semitones < 20) {
      return `已测舒适跨度：约 ${steps} 格白键（${semitones} 个半音）· 很够唱了，流行歌基本拿捏`;
    }
    return `已测舒适跨度：约 ${steps} 格白键（${semitones} 个半音）· 舒适区非常宽，重点打磨稳度和音色`;
  }

  function updateRangeGuideDisplay() {
    const g = state.rangeGuide;
    const noteEl = $("rangeGuideNote");
    const relEl = $("rangeGuideRel");
    if (noteEl) noteEl.textContent = formatRangePlainShort(g.targetMidi);
    if (relEl) relEl.textContent = formatRangeRel(g.scaleIdx);
  }

  function recordRangeMidi(midi, hzVal) {
    const freq = hzVal || midiToFreq(midi);
    if (state.rangeMinMidi === null || midi < state.rangeMinMidi) {
      state.rangeMinMidi = midi;
      state.rangeMinHz = freq;
    }
    if (state.rangeMaxMidi === null || midi > state.rangeMaxMidi) {
      state.rangeMaxMidi = midi;
      state.rangeMaxHz = freq;
    }
    renderRangeOutputs();
  }

  function playRangeStepTone(idx, autoStartListening) {
    const g = state.rangeGuide;
    clearTimeout(g.stepTimerId);
    const clamped = Math.max(0, Math.min(RANGE_SCALE.length - 1, idx));
    g.scaleIdx = clamped;
    g.targetMidi = RANGE_SCALE[clamped];
    g.showTargetLine = true;
    g.holdFrames = 0;
    updateRangeGuideDisplay();
    $("rangeGuideHoldFill").style.width = "0%";

    playPureTone(g.targetMidi, 1.1);

    if (autoStartListening) {
      // 播音 1.1s + 余音缓冲 0.35s 内严禁判定，防手机外放自激误跳
      g.listenAfterMs = performance.now() + 1450;
      $("rangeGuideFeedback").textContent = "先听清这一声（1 秒后跟哼「嗯——」）…";
      g.stepTimerId = setTimeout(() => {
        if (g.active && g.dir !== "done" && g.dir !== "idle") {
          $("rangeGuideFeedback").textContent = "现在跟着轻哼「嗯——」，让绿线贴近橙色线";
        }
      }, 1460);
    } else {
      $("rangeGuideFeedback").textContent = `已播放「${formatRangePlainShort(g.targetMidi)}」参考音（${formatRangeRel(clamped)}）`;
    }
  }

  function stopRangeGuide(completed) {
    const g = state.rangeGuide;
    clearTimeout(g.stepTimerId);
    g.active = false;
    g.listenAfterMs = 0;
    g.holdFrames = 0;
    $("rangeGuideHoldTrack").classList.add("hidden");
    $("rangeGuideHoldFill").style.width = "0%";
    $("btnRangeSwitchDir").classList.add("hidden");
    $("btnRangeGuideStart").textContent = completed ? "重新带唱测音域" : "开始带唱测音域（自动递进）";
    $("btnRangeGuideStart").className = "btn btn-primary btn-lg";
    if (completed) {
      g.dir = "done";
      state.rangeScanning = false;
      $("btnRangeScan").textContent = "自由滑音采集（无引导）";
      $("btnRangeScan").className = "btn btn-ghost";
      $("rangeGuideStepBadge").textContent = "测量完成 ✓";
      $("rangeGuideStepBadge").className = "badge badge-ok";
      if (state.rangeMinMidi !== null && state.rangeMaxMidi !== null) {
        lockRangeScore();
        $("rangeGuideFeedback").textContent = "已自动锁存你的舒适音域，右边看降 Key 参考";
      } else {
        $("rangeGuideFeedback").textContent = "暂未录入稳定音高，可以重新带唱或点「↓ / ↑」手动试";
      }
      playWarmupChime(659.25);
    } else {
      g.dir = "idle";
      $("rangeGuideStepBadge").textContent = "共 2 步：先探低音 → 再探高音";
      $("rangeGuideStepBadge").className = "badge badge-gold";
      $("rangeGuideFeedback").textContent = "点上方开始，听完 1 声就轻哼「嗯——」";
    }
  }

  async function startRangeGuide() {
    if (state.rangeGuide.active) {
      stopRangeGuide(false);
      return;
    }
    if (!state.demoMode && !state.micActive) {
      await startMicrophone(true);
      if (!state.micActive) return;
    }
    resetRangeScan();
    const g = state.rangeGuide;
    g.active = true;
    g.dir = "down";
    g.scaleIdx = RANGE_START_IDX;
    state.rangeScanning = true;
    $("btnRangeScan").textContent = "暂停自由采集";
    $("btnRangeScan").className = "btn btn-ghost";
    $("btnRangeGuideStart").textContent = "停止向导";
    $("btnRangeGuideStart").className = "btn btn-danger btn-lg";
    $("btnRangeSwitchDir").classList.remove("hidden");
    $("btnRangeSwitchDir").textContent = "下不去了，改测高音 ↑";
    $("rangeGuideHoldTrack").classList.remove("hidden");
    $("rangeGuideStepBadge").textContent = "第 1 步 · 往下探最低音（别压嗓）";
    $("rangeGuideStepBadge").className = "badge badge-gold";
    playRangeStepTone(RANGE_START_IDX, true);
  }

  function switchRangeGuideDir() {
    const g = state.rangeGuide;
    if (!g.active) return;
    if (g.dir === "down") {
      g.dir = "up";
      $("rangeGuideStepBadge").textContent = "第 2 步 · 往上探最高音（别扯脖子）";
      $("rangeGuideStepBadge").className = "badge badge-gold";
      $("btnRangeSwitchDir").textContent = "快扯嗓了，完成测音域 ✓";
      const nextIdx = Math.min(RANGE_SCALE.length - 1, RANGE_START_IDX + 1);
      playRangeStepTone(nextIdx, true);
    } else {
      stopRangeGuide(true);
    }
  }

  function stepRangeManual(delta) {
    const g = state.rangeGuide;
    const nextIdx = Math.max(0, Math.min(RANGE_SCALE.length - 1, g.scaleIdx + delta));
    playRangeStepTone(nextIdx, g.active);
  }

  function processRangeGuideFrame(noteInfo) {
    const g = state.rangeGuide;
    if (!g.active || g.dir === "idle" || g.dir === "done") return;
    if (performance.now() < g.listenAfterMs) return;

    if (!noteInfo) {
      g.holdFrames = Math.max(0, g.holdFrames - 1);
      $("rangeGuideHoldFill").style.width = `${Math.round((g.holdFrames / g.requiredFrames) * 100)}%`;
      return;
    }

    const diffCents = Math.round((noteInfo.midiFloat - g.targetMidi) * 100);
    if (Math.abs(diffCents) <= 55) {
      g.holdFrames += 1;
      $("rangeGuideFeedback").textContent = "稳住了！再保持一下就自动下一格…";
    } else if (diffCents < -55) {
      g.holdFrames = Math.max(0, g.holdFrames - 1);
      $("rangeGuideFeedback").textContent = "稍微偏低，声音往上抬一点 ↑";
    } else {
      g.holdFrames = Math.max(0, g.holdFrames - 1);
      $("rangeGuideFeedback").textContent = "稍微偏高，放松往下放一点 ↓";
    }

    const pct = Math.min(100, Math.round((g.holdFrames / g.requiredFrames) * 100));
    $("rangeGuideHoldFill").style.width = `${pct}%`;

    if (g.holdFrames >= g.requiredFrames) {
      recordRangeMidi(g.targetMidi, midiToFreq(g.targetMidi));
      playWarmupChime(880);
      $("rangeGuideFeedback").textContent = `「${formatRangePlainShort(g.targetMidi)}」唱到了 ✓，准备下一格…`;
      // 暂锁判定避免连跳
      g.listenAfterMs = performance.now() + 999999;
      clearTimeout(g.stepTimerId);
      g.stepTimerId = setTimeout(() => {
        if (!g.active) return;
        if (g.dir === "down") {
          if (g.scaleIdx <= 0) {
            switchRangeGuideDir();
          } else {
            playRangeStepTone(g.scaleIdx - 1, true);
          }
        } else if (g.dir === "up") {
          if (g.scaleIdx >= RANGE_SCALE.length - 1) {
            stopRangeGuide(true);
          } else {
            playRangeStepTone(g.scaleIdx + 1, true);
          }
        }
      }, 650);
    }
  }

  function processRangeFrame(noteInfo) {
    // 带唱播音与防自激缓冲期内不计入最低/最高音，防止外放参考音污染结果
    if (state.rangeGuide.active && performance.now() < state.rangeGuide.listenAfterMs) {
      state.rangeStableFrames = [];
      return;
    }
    if (!noteInfo) {
      state.rangeStableFrames = [];
      return;
    }
    state.rangeCurve.push(noteInfo.midiFloat);
    if (state.rangeCurve.length > 140) state.rangeCurve.shift();

    state.rangeStableFrames.push(noteInfo);
    if (state.rangeStableFrames.length > 4) state.rangeStableFrames.shift();

    // 连续 >=3 帧（约 250ms）波动在 1 个半音内才认为是真实稳定音高
    if (state.rangeStableFrames.length >= 3) {
      const midis = state.rangeStableFrames.map((x) => x.midi);
      const spread = Math.max(...midis) - Math.min(...midis);
      if (spread <= 1) {
        const rep = state.rangeStableFrames[state.rangeStableFrames.length - 1];
        recordRangeMidi(rep.midi, rep.freq);
      }
    }
  }

  function renderRangeOutputs() {
    const spanEl = $("rangeSpanSummary");
    if (state.rangeMinMidi === null || state.rangeMaxMidi === null) {
      $("rangeLowOut").textContent = "--";
      $("rangeLowHz").textContent = "-- Hz";
      $("rangeHighOut").textContent = "--";
      $("rangeHighHz").textContent = "-- Hz";
      if (spanEl) spanEl.textContent = "测完后这里会用大白话告诉你舒适区有多宽";
      return;
    }
    const lowInfo = freqToNoteInfo(midiToFreq(state.rangeMinMidi));
    const highInfo = freqToNoteInfo(midiToFreq(state.rangeMaxMidi));
    $("rangeLowOut").textContent = noteToPlain(lowInfo.note);
    $("rangeLowHz").textContent = `${lowInfo.note} · ${state.rangeMinHz.toFixed(1)} Hz`;
    $("rangeHighOut").textContent = noteToPlain(highInfo.note);
    $("rangeHighHz").textContent = `${highInfo.note} · ${state.rangeMaxHz.toFixed(1)} Hz`;
    if (spanEl) spanEl.textContent = describeRangeSpan(state.rangeMinMidi, state.rangeMaxMidi);
    $("btnRangeLock").disabled = false;
    $("btnRangeSaveOnly").disabled = false;
    updateSongAdvice(state.rangeMaxMidi);
  }

  function updateSongAdvice(maxMidi) {
    // 基于常见男声流行歌高音体感门槛做试唱参考（非绝对标准，以不扯脖子为准）
    const list = $("songAdviceList");
    const c1 = maxMidi >= 64
      ? "原调直接能稳稳拿捏，重点盯音准和匀气"
      : "偏中低音舒适区，先试原调，觉得高句紧就降 1 Key";
    const c2 = maxMidi >= 65
      ? "原调副歌可试唱，注意松喉别挤卡"
      : maxMidi >= 62
        ? "建议在 KTV 试降 1~2 个 Key，顺滑很多"
        : "果断降 2~3 个 Key 或先用备选《好久不见》";
    const c3 = maxMidi >= 67
      ? "可试原调或降 1 Key，注意副歌别硬喊"
      : "建议降 2 个 Key 起步，副歌轻松不破音";

    list.innerHTML = `
      <li>
        <div class="advice-top"><span>1 号《消愁》</span><em>${c1}</em></div>
        <div class="song-cue">${SONG_CUES.xiaochou}</div>
      </li>
      <li>
        <div class="advice-top"><span>2 号《十年》</span><em>${c2}</em></div>
        <div class="song-cue">${SONG_CUES.shinian}</div>
      </li>
      <li>
        <div class="advice-top"><span>3 号《晴天》</span><em>${c3}</em></div>
        <div class="song-cue">${SONG_CUES.qingtian}</div>
      </li>
    `;
  }

  async function toggleRangeScan() {
    if (!state.demoMode && !state.micActive) {
      await startMicrophone(true);
    }
    state.rangeScanning = !state.rangeScanning;
    if (state.rangeScanning) {
      $("btnRangeScan").textContent = "暂停自由采集";
      $("btnRangeScan").className = "btn btn-danger";
      $("rangeSaveMsg").textContent = "";
    } else {
      $("btnRangeScan").textContent = "自由滑音采集（无引导）";
      $("btnRangeScan").className = "btn btn-ghost";
    }
  }

  function resetRangeScan() {
    if (state.rangeGuide.active) {
      stopRangeGuide(false);
    }
    state.rangeMinMidi = null;
    state.rangeMaxMidi = null;
    state.rangeMinHz = null;
    state.rangeMaxHz = null;
    state.rangeStableFrames = [];
    state.rangeCurve = [];
    $("btnRangeLock").disabled = true;
    $("btnRangeSaveOnly").disabled = true;
    $("rangeSaveMsg").textContent = "";
    renderRangeOutputs();
  }

  function lockRangeScore() {
    if (state.rangeMinMidi === null || state.rangeMaxMidi === null) return;
    const low = freqToNoteInfo(midiToFreq(state.rangeMinMidi)).note;
    const high = freqToNoteInfo(midiToFreq(state.rangeMaxMidi)).note;
    state.lockedRange = {
      low_note: low,
      high_note: high,
      low_hz: Number(state.rangeMinHz.toFixed(1)),
      high_hz: Number(state.rangeMaxHz.toFixed(1))
    };
    $("stripRange").textContent = `${noteToPlain(low)} ~ ${noteToPlain(high)}`;
    persistLocalBaseline();
    const tip = state.backendMode === "static_offline"
      ? "（已存本机浏览器基准，可随时点「存音域基准到本机」写入历史）"
      : "（录干声保存时会自动一起带走）";
    $("rangeSaveMsg").textContent = `已锁存舒适音域：${noteToPlainWithCode(low)} ~ ${noteToPlainWithCode(high)}${tip}`;
  }

  // Tab 3: 参考音键盘 & 节拍器
  function buildRefKeyboard() {
    const host = $("refKeyboard");
    host.innerHTML = "";
    REF_KEYS.forEach((k) => {
      const hz = midiToFreq(k.midi);
      const lbl = noteToKeyLabel(k.note);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "key-btn";
      btn.dataset.midi = String(k.midi);
      btn.innerHTML = `<span class="key-sol">${lbl.sol}</span><span class="key-code mono">${lbl.sub}</span><span class="key-hz mono">${Math.round(hz)}Hz</span>`;
      btn.addEventListener("click", () => playReferenceTone(k.midi, btn));
      host.appendChild(btn);
    });
  }

  function ensureAudioCtx() {
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      state.audioCtx = new Ctx();
    }
    if (state.audioCtx.state === "suspended") {
      state.audioCtx.resume();
    }
    return state.audioCtx;
  }

  function playPureTone(midi, durationSec = 1.2) {
    const ctx = ensureAudioCtx();
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    sub.type = "sine";
    sub.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    sub.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    sub.start(now);
    osc.stop(now + durationSec + 0.02);
    sub.stop(now + durationSec + 0.02);
    return freq;
  }

  function playReferenceTone(midi, btnEl) {
    const freq = playPureTone(midi, 1.2);

    document.querySelectorAll(".key-btn.active").forEach((b) => b.classList.remove("active"));
    btnEl.classList.add("active");
    setTimeout(() => btnEl.classList.remove("active"), 1200);

    state.targetRefMidi = midi;
    state.targetRefExpireAt = performance.now() + 4500;
    const noteName = freqToNoteInfo(freq).note;
    $("recTargetInfo").textContent = `目标参考线：${noteToPlainWithCode(noteName)} · ${freq.toFixed(1)} Hz`;
  }

  // Tab 3: 听音抓准（盲听 5 题练耳闭环）
  function getEarNotePool() {
    const natural = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67];
    let lo = 48;
    let hi = 60;
    const rng = state.lockedRange && state.lockedRange.low_note && state.lockedRange.high_note
      ? state.lockedRange
      : (state.rangeMinMidi !== null && state.rangeMaxMidi !== null
        ? {
            low_note: freqToNoteInfo(midiToFreq(state.rangeMinMidi)).note,
            high_note: freqToNoteInfo(midiToFreq(state.rangeMaxMidi)).note
          }
        : null);
    if (rng) {
      const parseMidi = (n) => {
        const m = /^([A-G]#?)(-?\d+)$/.exec(String(n || "").trim());
        if (!m) return null;
        const idx = NOTE_NAMES.indexOf(m[1]);
        return idx === -1 ? null : (Number(m[2]) + 1) * 12 + idx;
      };
      const pLo = parseMidi(rng.low_note);
      const pHi = parseMidi(rng.high_note);
      if (pLo !== null && pHi !== null && pHi - pLo >= 4) {
        lo = Math.max(48, pLo + 1);
        hi = Math.min(67, pHi - 1);
      }
    }
    const pool = natural.filter((m) => m >= lo && m <= hi);
    return pool.length >= 4 ? pool : [48, 50, 52, 53, 55, 57, 59, 60];
  }

  function renderEarLog() {
    const host = $("earResultLog");
    if (!state.ear.scores.length) {
      host.classList.add("hidden");
      host.innerHTML = "";
      return;
    }
    host.classList.remove("hidden");
    host.innerHTML = state.ear.scores.map((s, i) => {
      const cls = s.score >= 100 ? "ok" : s.score >= 80 ? "gold" : s.score >= 50 ? "warn" : "danger";
      const sign = s.centsDiff > 0 ? "+" : "";
      return `<span class="ear-pill ${cls} mono">第${i + 1}题 ${noteToPlain(s.targetNote)} · ${sign}${s.centsDiff}音分 · ${s.score}分</span>`;
    }).join("");
  }

  function stopEarChallenge() {
    clearTimeout(state.ear.phaseTimerId);
    state.ear.active = false;
    state.ear.phase = "idle";
    state.ear.targetMidi = null;
    state.ear.holdFrames = [];
    $("btnEarStart").textContent = "开始挑战";
    $("btnEarStart").disabled = false;
    $("btnEarReplay").classList.add("hidden");
    $("btnEarStop").classList.add("hidden");
    $("earHoldTrack").classList.add("hidden");
    $("earHoldFill").style.width = "0%";
    $("earProgress").textContent = "5 题/局";
    if (!state.ear.scores.length) {
      $("earPromptText").textContent = "随机播 1.2 秒标准音，先隐藏绿线靠耳朵哼稳 1.2 秒再揭晓音分";
    }
    updateLiveMeterUI();
  }

  function nextEarQuestion() {
    clearTimeout(state.ear.phaseTimerId);
    if (state.ear.index >= state.ear.total) {
      state.ear.active = false;
      state.ear.phase = "summary";
      const avg = Math.round(state.ear.scores.reduce((a, x) => a + x.score, 0) / state.ear.scores.length);
      const hit = state.ear.scores.filter((x) => Math.abs(x.centsDiff) <= 30).length;
      $("earProgress").textContent = `完成 · 均分 ${avg}`;
      $("earPromptText").textContent = `本局完成！平均 ${avg} 分 · ±30 音分命中 ${hit}/${state.ear.total} 题（点开始可再来一局）`;
      $("btnEarStart").textContent = "再来一局";
      $("btnEarStart").disabled = false;
      $("btnEarReplay").classList.add("hidden");
      $("btnEarStop").classList.add("hidden");
      $("earHoldTrack").classList.add("hidden");
      updateLiveMeterUI();
      return;
    }

    const pool = getEarNotePool();
    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && pick === state.ear.targetMidi) {
      pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    }
    state.ear.targetMidi = pick;
    state.ear.holdFrames = [];
    state.ear.phase = "playing";
    state.recordCurve = [];
    $("earProgress").textContent = `第 ${state.ear.index + 1}/${state.ear.total} 题`;
    $("earPromptText").textContent = "🎧 正在播放目标音（已隐藏绿线），听清后用「啊/嗯」轻哼跟稳 1.2 秒…";
    $("earHoldTrack").classList.remove("hidden");
    $("earHoldFill").style.width = "0%";
    $("btnEarReplay").classList.remove("hidden");
    $("recTargetInfo").textContent = "盲听挑战中：先隐藏参考线，用耳朵找音";

    playPureTone(pick, 1.2);
    updateLiveMeterUI();
    state.ear.phaseTimerId = setTimeout(() => {
      if (state.ear.active && state.ear.phase === "playing") {
        state.ear.phase = "listening";
        $("earPromptText").textContent = "现在开口轻哼目标音，稳住 1.2 秒自动揭晓偏差！";
      }
    }, 1250);
  }

  function replayEarQuestion() {
    if (!state.ear.active || state.ear.targetMidi === null) return;
    if (state.ear.phase === "reveal" || state.ear.phase === "summary") return;
    state.ear.holdFrames = [];
    $("earHoldFill").style.width = "0%";
    state.ear.phase = "playing";
    playPureTone(state.ear.targetMidi, 1.2);
    clearTimeout(state.ear.phaseTimerId);
    state.ear.phaseTimerId = setTimeout(() => {
      if (state.ear.active && state.ear.phase === "playing") {
        state.ear.phase = "listening";
      }
    }, 1250);
  }

  function processEarFrame(noteInfo) {
    if (!noteInfo) {
      if (state.ear.holdFrames.length > 0) state.ear.holdFrames.pop();
      $("earHoldFill").style.width = `${Math.round((state.ear.holdFrames.length / state.ear.requiredFrames) * 100)}%`;
      return;
    }
    const frames = state.ear.holdFrames;
    if (frames.length > 0) {
      const prev = frames[frames.length - 1];
      if (Math.abs(noteInfo.midiFloat - prev.midiFloat) > 1.2) {
        state.ear.holdFrames = [noteInfo];
      } else {
        frames.push(noteInfo);
      }
    } else {
      frames.push(noteInfo);
    }
    const pct = Math.min(100, Math.round((state.ear.holdFrames.length / state.ear.requiredFrames) * 100));
    $("earHoldFill").style.width = `${pct}%`;
    if (state.ear.holdFrames.length >= state.ear.requiredFrames) {
      revealEarAnswer();
    }
  }

  function revealEarAnswer() {
    state.ear.phase = "reveal";
    const diffs = state.ear.holdFrames
      .map((f) => Math.round((f.midiFloat - state.ear.targetMidi) * 100))
      .sort((a, b) => a - b);
    const medDiff = diffs[Math.floor(diffs.length / 2)] || 0;
    const absD = Math.abs(medDiff);
    const score = absD <= 15 ? 100 : absD <= 30 ? 80 : absD <= 55 ? 50 : 20;
    const targetNote = freqToNoteInfo(midiToFreq(state.ear.targetMidi)).note;
    const sign = medDiff > 0 ? "+" : "";
    const tag = absD <= 15 ? "神准！" : absD <= 30 ? "合格过关" : medDiff > 0 ? "略偏高" : "略偏低";

    state.ear.scores.push({ targetNote, centsDiff: medDiff, score });
    renderEarLog();

    state.targetRefMidi = state.ear.targetMidi;
    state.targetRefExpireAt = performance.now() + 2600;
    $("recTargetInfo").textContent = `揭晓：${noteToPlainWithCode(targetNote)} · 偏差 ${sign}${medDiff} 音分`;
    $("earPromptText").textContent = `本题目标 ${noteToPlainWithCode(targetNote)}：偏差 ${sign}${medDiff} 音分（${tag}，+${score} 分），即将进入下一题…`;
    $("earHoldFill").style.width = "100%";
    updateLiveMeterUI();

    state.ear.index += 1;
    clearTimeout(state.ear.phaseTimerId);
    state.ear.phaseTimerId = setTimeout(nextEarQuestion, 2300);
  }

  async function startEarChallenge() {
    if (!state.demoMode && !state.micActive) {
      await startMicrophone(true);
      if (!state.micActive) return;
    }
    clearTimeout(state.ear.phaseTimerId);
    state.ear.active = true;
    state.ear.index = 0;
    state.ear.scores = [];
    state.ear.holdFrames = [];
    renderEarLog();
    $("btnEarStart").disabled = true;
    $("btnEarStop").classList.remove("hidden");
    $("btnEarReplay").classList.remove("hidden");
    nextEarQuestion();
  }

  function playMetroTick() {
    const ctx = ensureAudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);

    const dot = $("metroDot");
    dot.classList.add("flash");
    setTimeout(() => dot.classList.remove("flash"), 90);
  }

  function toggleMetronome() {
    if (state.metroRunning) {
      state.metroRunning = false;
      clearInterval(state.metroTimerId);
      $("btnMetroToggle").textContent = "开启节拍器";
      $("btnMetroToggle").className = "btn btn-outline btn-sm";
    } else {
      state.metroRunning = true;
      $("btnMetroToggle").textContent = "关闭节拍器";
      $("btnMetroToggle").className = "btn btn-primary btn-sm";
      playMetroTick();
      const intervalMs = Math.round(60000 / state.metroBpm);
      clearInterval(state.metroTimerId);
      state.metroTimerId = setInterval(playMetroTick, intervalMs);
    }
  }

  // Tab 3: 干声录制与 PCM16 WAV 编码
  function encodeWav16BitMono(chunks, totalSamples, sampleRate) {
    const dataBytes = totalSamples * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataBytes, true);

    let offset = 44;
    for (let c = 0; c < chunks.length; c++) {
      const ch = chunks[c];
      for (let i = 0; i < ch.length; i++) {
        const s = Math.max(-1, Math.min(1, ch[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return new Uint8Array(buffer);
  }

  function uint8ToBase64(bytes) {
    const chunkSize = 0x8000;
    let binary = "";
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  async function toggleRecording() {
    if (state.recording) {
      stopRecording();
      return;
    }
    if (!state.demoMode && !state.micActive) {
      await startMicrophone(true);
      if (!state.micActive) return;
    }

    state.recording = true;
    state.recordChunks = [];
    state.recordSamplesCount = 0;
    state.recPitchSamples = [];
    state.lastWavBlob = null;
    state.lastWavBase64 = null;
    state.recordStartMs = performance.now();

    $("previewBox").classList.add("hidden");
    $("saveResultBox").classList.add("hidden");
    $("btnSaveTake").disabled = true;
    $("btnDownloadWav").disabled = true;
    setRecordButtonState(true, "停止录音");
    $("recStatsLine").textContent = "正在录制原生无修音干声...";

    clearInterval(state.recordTimerId);
    state.recordTimerId = setInterval(() => {
      const elapsed = (performance.now() - state.recordStartMs) / 1000;
      $("recTimer").textContent = `${formatMmSs(elapsed)} / 02:00`;
      $("recProgressFill").style.width = `${Math.min(100, (elapsed / 120) * 100).toFixed(1)}%`;
      if (elapsed >= 120) {
        stopRecording();
      }
    }, 150);
  }

  function stopRecording() {
    if (!state.recording) return;
    state.recording = false;
    clearInterval(state.recordTimerId);

    setRecordButtonState(false, "重新录干声（建议 45 秒）");

    if (state.recordSamplesCount < state.sampleRate * 0.5) {
      $("recStatsLine").textContent = "录音时长太短（不足 0.5 秒），请重新录制。";
      return;
    }

    const wavBytes = encodeWav16BitMono(state.recordChunks, state.recordSamplesCount, state.sampleRate);
    state.lastWavBase64 = uint8ToBase64(wavBytes);
    state.lastWavBlob = new Blob([wavBytes], { type: "audio/wav" });

    const prevUrl = $("previewAudio").dataset.blobUrl;
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    const url = URL.createObjectURL(state.lastWavBlob);
    $("previewAudio").src = url;
    $("previewAudio").dataset.blobUrl = url;
    $("previewBox").classList.remove("hidden");

    const samples = state.recPitchSamples;
    let pitchSummary = { voiced_frames: samples.length };
    if (samples.length > 0) {
      const midis = samples.map((s) => s.midi);
      const minM = Math.min(...midis);
      const maxM = Math.max(...midis);
      const inTune = samples.filter((s) => Math.abs(s.cents) <= 25).length;
      const inTunePct = Math.round((inTune / samples.length) * 100);
      pitchSummary = {
        voiced_frames: samples.length,
        take_low_note: freqToNoteInfo(midiToFreq(minM)).note,
        take_high_note: freqToNoteInfo(midiToFreq(maxM)).note,
        steady_ratio_pct: inTunePct
      };
      $("recStatsLine").textContent = state.backendMode === "static_offline"
        ? `本地唱段初筛：覆盖 ${noteToPlainWithCode(pitchSummary.take_low_note)} ~ ${noteToPlainWithCode(pitchSummary.take_high_note)} · 音分偏差±25内占比 ${inTunePct}%（点下方下载 .wav 录音保存到本机）`
        : `本地唱段初筛：覆盖 ${noteToPlainWithCode(pitchSummary.take_low_note)} ~ ${noteToPlainWithCode(pitchSummary.take_high_note)} · 音分偏差±25内占比 ${inTunePct}%（点右侧保存后可直接给 AI 听音面诊）`;
    } else {
      $("recStatsLine").textContent = "已完成干声录制，未检测到明显人声音高（请检查是否静音或麦离太远），可先试听确认。";
    }
    state.lastPitchSummary = pitchSummary;
    $("btnSaveTake").disabled = false;
    $("btnDownloadWav").disabled = false;
  }

  function downloadWavRecording() {
    if (!state.lastWavBlob) return;
    const tag = sanitizeFileTag(getSelectedTag());
    const fileName = `${buildLocalTimestampTag()}_${tag}.wav`;
    const url = URL.createObjectURL(state.lastWavBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    const durSec = state.sampleRate > 0 ? Number((state.recordSamplesCount / state.sampleRate).toFixed(1)) : null;
    if (state.backendMode === "static_offline") {
      appendLocalHistoryItem({
        tag: getSelectedTag(),
        created_at: new Date().toISOString(),
        mic_label: state.selectedMicLabel || "手机/浏览器麦克风",
        breath_sec: state.lockedBreathSec,
        range: state.lockedRange,
        pitch_summary: state.lastPitchSummary,
        notes: $("recNotes").value.trim(),
        local_only: true,
        exported_wav_name: fileName,
        analysis: durSec ? { duration_sec: durSec } : {}
      });
      loadHistory();
    }

    const box = $("saveResultBox");
    box.classList.remove("hidden");
    box.innerHTML = `
      <div><strong>✅ 已触发本地下载：</strong><code>${escapeHtml(fileName)}</code>${durSec ? `（约 ${escapeHtml(durSec)}s）` : ""}</div>
      <div style="margin-top:6px;">音频全程纯本地运算生成，<strong>绝未上传任何服务器</strong>。文件会保存到你手机/电脑的「下载」目录。</div>
    `;
  }

  function getSelectedTag() {
    const preset = $("tagPreset").value;
    if (preset === "custom") {
      return $("customTagInput").value.trim() || "自定义干声";
    }
    return preset;
  }

  async function saveRecordingToServer() {
    if (!state.lastWavBase64) return;
    $("btnSaveTake").disabled = true;
    $("btnSaveTake").textContent = "正在写入本地档案...";

    try {
      const body = {
        tag: getSelectedTag(),
        mic_label: state.selectedMicLabel || $("micSelect").selectedOptions[0]?.textContent || "",
        breath_sec: state.lockedBreathSec,
        range: state.lockedRange,
        pitch_summary: state.lastPitchSummary,
        notes: $("recNotes").value.trim(),
        wav_base64: state.lastWavBase64
      };

      const resp = await fetch("/api/save-recording", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "保存失败");
      }

      const rec = data.record;
      const an = rec.analysis || {};
      const box = $("saveResultBox");
      box.classList.remove("hidden");
      box.innerHTML = `
        <div><strong>✅ 已安全落盘！</strong> 时长 <strong>${escapeHtml(an.duration_sec)}s</strong> · 均方根音量 <strong>${escapeHtml(an.rms_dbfs)} dBFS</strong> · ${escapeHtml(an.health_message)}</div>
        <div class="path-row">
          <span>文件位置：</span>
          <code id="savedPathText">${escapeHtml(rec.wav_path)}</code>
          <button type="button" class="btn btn-outline btn-sm" id="btnCopySavedPath">复制路径</button>
        </div>
        <div style="margin-top:6px;">现在直接去聊天框跟 AI 说「<strong>录好了，帮我面诊</strong>」就行，摘要已同步写入 <code>最新体检摘要.md</code>。</div>
      `;
      $("btnCopySavedPath").addEventListener("click", () => copyText(rec.wav_path, $("btnCopySavedPath")));
      loadHistory();
    } catch (err) {
      alert(`保存失败：${err.message || err}`);
    } finally {
      $("btnSaveTake").disabled = false;
      $("btnSaveTake").textContent = "一键保存到本地给 AI 面诊";
    }
  }

  async function saveCheckupOnly(msgEl) {
    const breathSec = state.lockedBreathSec !== null
      ? state.lockedBreathSec
      : (state.breathElapsed >= 1 ? Number(state.breathElapsed.toFixed(1)) : null);
    let rng = state.lockedRange;
    if (!rng && state.rangeMinMidi !== null && state.rangeMaxMidi !== null) {
      rng = {
        low_note: freqToNoteInfo(midiToFreq(state.rangeMinMidi)).note,
        high_note: freqToNoteInfo(midiToFreq(state.rangeMaxMidi)).note,
        low_hz: Number(state.rangeMinHz.toFixed(1)),
        high_hz: Number(state.rangeMaxHz.toFixed(1))
      };
    }

    if (state.backendMode === "static_offline") {
      if (breathSec !== null) {
        state.lockedBreathSec = breathSec;
        $("stripBreath").textContent = `${breathSec} 秒`;
      }
      if (rng) {
        state.lockedRange = rng;
        $("stripRange").textContent = `${noteToPlain(rng.low_note)} ~ ${noteToPlain(rng.high_note)}`;
      }
      persistLocalBaseline();
      const ok = appendLocalHistoryItem({
        tag: "基线指标（本机）",
        created_at: new Date().toISOString(),
        mic_label: state.selectedMicLabel || "本机浏览器",
        breath_sec: breathSec,
        range: rng,
        notes: "纯静态离线基准存档",
        local_only: true
      });
      msgEl.textContent = ok
        ? "✅ 已保存到本机浏览器（localStorage），纯本地不上传，已同步至「历史」页。"
        : "❌ 浏览器本地存储空间不足或被隐私模式拦截，未能写入。";
      loadHistory();
      return;
    }

    try {
      const resp = await fetch("/api/save-checkup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tag: "基线指标",
          mic_label: state.selectedMicLabel || "",
          breath_sec: breathSec,
          range: rng,
          notes: "纯体检指标存档"
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || "保存失败");
      msgEl.textContent = `✅ 指标已存入档案（${data.record.json_file}），已同步更新 最新体检摘要.md。`;
      loadHistory();
    } catch (err) {
      msgEl.textContent = `❌ 存档失败：${err.message || err}`;
    }
  }

  function copyText(text, btn) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        const old = btn.textContent;
        btn.textContent = "已复制";
        setTimeout(() => (btn.textContent = old), 1400);
      });
    }
  }

  function renderHistoryCards(host, items, isOffline) {
    if (!items || items.length === 0) {
      host.innerHTML = isOffline
        ? `<div class="empty-state">本机还没有保存的基准或下载记录。先测一次气息/音域点「存基准到本机」，或在「练音准」录完点「下载 .wav 录音」。</div>`
        : `<div class="empty-state">还没有保存的录音或体检记录，先到「3. 练音准 & 录 45 秒干声」录一段吧。</div>`;
      return;
    }

    host.innerHTML = "";
    items.forEach((it) => {
      const card = document.createElement("div");
      card.className = "history-card";
      const an = it.analysis || {};
      const rng = it.range && it.range.low_note ? `${noteToPlainWithCode(it.range.low_note)} ~ ${noteToPlainWithCode(it.range.high_note)}` : "未测";
      const breath = it.breath_sec !== null && it.breath_sec !== undefined ? `${it.breath_sec} 秒` : "未测";
      const ts = String(it.created_at || "").slice(0, 19).replace("T", " ");
      const ps = it.pitch_summary || {};

      let badgeHtml = `<span class="badge badge-muted">${isOffline ? "本机记录" : "纯指标"}</span>`;
      if (it.exported_wav_name) {
        badgeHtml = `<span class="badge badge-gold">已下载 WAV</span>`;
      } else if (it.wav_file) {
        if (an.audio_health === "ok") badgeHtml = `<span class="badge badge-ok">收音正常 (${an.rms_dbfs} dBFS)</span>`;
        else if (an.audio_health === "too_quiet") badgeHtml = `<span class="badge badge-warn">偏小/疑似静音</span>`;
        else if (an.audio_health === "clipping") badgeHtml = `<span class="badge badge-danger">有削波爆音</span>`;
      }

      const audioHtml = !isOffline && it.wav_file
        ? `<audio controls preload="none" src="/api/recordings/${encodeURIComponent(it.wav_file)}"></audio>`
        : "";

      const summaryLine = ps.take_low_note && ps.take_high_note
        ? `<span>唱段初筛：<strong>${escapeHtml(noteToPlainWithCode(ps.take_low_note))} ~ ${escapeHtml(noteToPlainWithCode(ps.take_high_note))}</strong>${ps.steady_ratio_pct !== undefined ? ` · 稳准 ${escapeHtml(ps.steady_ratio_pct)}%` : ""}</span>`
        : "";

      card.innerHTML = `
        <div class="history-top">
          <div>
            <strong>${escapeHtml(it.tag || "录音记录")}</strong>
            <span class="muted-text mono" style="margin-left:8px;">${escapeHtml(ts)}</span>
          </div>
          <div>${badgeHtml}</div>
        </div>
        <div class="history-meta">
          <span>气息：<strong>${escapeHtml(breath)}</strong></span>
          <span>音域：<strong>${escapeHtml(rng)}</strong></span>
          ${an.duration_sec ? `<span>时长：<strong>${escapeHtml(an.duration_sec)}s</strong></span>` : ""}
          ${summaryLine}
          <span>麦：${escapeHtml(it.mic_label || "未标注")}</span>
        </div>
        ${it.notes ? `<div class="muted-text">备注：${escapeHtml(it.notes)}</div>` : ""}
        ${it.exported_wav_name ? `<div class="muted-text mono" style="font-size:11px;">已导出到本机下载：${escapeHtml(it.exported_wav_name)}</div>` : ""}
        ${audioHtml}
        ${it.wav_path ? `<div class="muted-text mono" style="font-size:11px;">路径：${escapeHtml(it.wav_path)}</div>` : ""}
      `;
      host.appendChild(card);
    });
  }

  function clearLocalHistory() {
    if (!confirm("确定清空保存在当前浏览器里的所有本机历史记录吗？（不会影响已下载的 .wav 文件）")) return;
    try {
      localStorage.removeItem(LOCAL_HISTORY_KEY);
    } catch (_) {}
    loadHistory();
  }

  async function loadHistory() {
    const host = $("historyList");
    if (state.backendMode === "checking") return;
    if (state.backendMode === "static_offline") {
      const items = readLocalJson(LOCAL_HISTORY_KEY, []);
      renderHistoryCards(host, Array.isArray(items) ? items : [], true);
      return;
    }
    try {
      const resp = await fetch("/api/recordings");
      const data = await resp.json();
      if (data.recordings_dir) {
        state.recordingsDir = data.recordings_dir;
        $("stripDir").textContent = data.recordings_dir;
      }
      renderHistoryCards(host, data.items || [], false);
    } catch (err) {
      host.innerHTML = `<div class="empty-state">加载记录失败：${escapeHtml(err.message || err)}</div>`;
    }
  }

  // Canvas 高清 DPR 自适配与绘制循环
  function syncCanvasSize(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.round(rect.width);
    const cssH = Math.round(rect.height);
    if (cssW <= 0 || cssH <= 0) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: cssW, h: cssH };
  }

  function getGridLeftPad(w) {
    return w < 460 ? 58 : GRID_LEFT_PAD;
  }

  function drawBreathCanvas() {
    const sized = syncCanvasSize($("breathCanvas"));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const pal = getCanvasTheme();
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach((r) => {
      ctx.beginPath();
      ctx.moveTo(0, h * r);
      ctx.lineTo(w, h * r);
      ctx.stroke();
    });

    const data = state.breathHistory;
    if (data.length === 0) {
      ctx.fillStyle = pal.hint;
      ctx.font = w < 460 ? "12px -apple-system, PingFang SC, sans-serif" : "13px -apple-system, PingFang SC, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        w < 460 ? "点「开始计时」发「嘶——」音查看气流平稳度" : "点左侧「开始计时」并发「嘶——」音，这里会画出你的气流平稳度",
        w / 2,
        h / 2
      );
      return;
    }

    const step = w / Math.max(1, data.length - 1);
    const pts = data.map((v, idx) => ({
      x: idx * step,
      y: h - 18 - v * (h - 36)
    }));

    // 渐变面积填充（Apple 健康曲线风格）
    const grad = ctx.createLinearGradient(0, 12, 0, h - 10);
    grad.addColorStop(0, pal.breathTop);
    grad.addColorStop(1, pal.breathBot);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.lineTo(pts[pts.length - 1].x, h);
    ctx.lineTo(pts[0].x, h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = pal.breath;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();

    const last = pts[pts.length - 1];
    ctx.fillStyle = pal.breath;
    ctx.beginPath();
    ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPitchGrid(ctx, w, h, minMidi, maxMidi) {
    const pal = getCanvasTheme();
    const leftPad = getGridLeftPad(w);
    const gridNotes = [36, 43, 48, 52, 55, 60, 64, 67, 72, 76, 84]; // C2~C6 关键参考线
    ctx.font = w < 460 ? '10px -apple-system, SF Mono, Consolas, sans-serif' : '11px -apple-system, SF Mono, Consolas, sans-serif';
    ctx.textAlign = "left";

    gridNotes.forEach((m) => {
      if (m < minMidi || m > maxMidi) return;
      const y = h - ((m - minMidi) / (maxMidi - minMidi)) * (h - 24) - 12;
      ctx.strokeStyle = m === 60 ? pal.midC : pal.grid;
      ctx.lineWidth = m === 60 ? 1.3 : 1;
      ctx.beginPath();
      ctx.moveTo(leftPad - 4, y);
      ctx.lineTo(w - 6, y);
      ctx.stroke();

      const info = freqToNoteInfo(midiToFreq(m));
      const oct = Math.floor(m / 12) - 1;
      const s = SOLFEGE_SHORT[((m % 12) + 12) % 12];
      const label = `${octaveTag(oct)}${s}·${info.note}`;
      ctx.fillStyle = m === 60 ? pal.labelC4 : pal.label;
      ctx.fillText(label, 6, y + 3.5);
    });
  }

  function drawCurve(ctx, w, h, points, minMidi, maxMidi, emptyHint, emptyHintShort) {
    const pal = getCanvasTheme();
    const leftPad = getGridLeftPad(w);
    if (!points || points.length === 0 || points.every((p) => p === null)) {
      ctx.fillStyle = pal.hint;
      ctx.font = w < 460 ? "12px -apple-system, PingFang SC, sans-serif" : "13px -apple-system, PingFang SC, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(w < 460 && emptyHintShort ? emptyHintShort : emptyHint, (w + leftPad) / 2, h / 2);
      return;
    }

    const drawW = w - leftPad - 12;
    const step = drawW / Math.max(1, points.length - 1);

    ctx.save();
    ctx.strokeStyle = pal.curve;
    ctx.lineWidth = w < 460 ? 2.6 : 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = pal.curveGlow;
    ctx.shadowBlur = 7;

    let drawing = false;
    let lastPt = null;
    ctx.beginPath();
    points.forEach((m, i) => {
      if (m === null || m < minMidi || m > maxMidi) {
        drawing = false;
        return;
      }
      const x = leftPad + i * step;
      const y = h - ((m - minMidi) / (maxMidi - minMidi)) * (h - 24) - 12;
      lastPt = { x, y };
      if (!drawing) {
        ctx.moveTo(x, y);
        drawing = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();

    if (lastPt) {
      ctx.shadowBlur = 10;
      ctx.fillStyle = pal.curve;
      ctx.beginPath();
      ctx.arc(lastPt.x, lastPt.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(lastPt.x, lastPt.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRangePlainGrid(ctx, w, h, minMidi, maxMidi) {
    const pal = getCanvasTheme();
    const leftPad = getGridLeftPad(w);
    const gridNotes = [40, 43, 48, 52, 55, 60, 64, 67, 72];
    ctx.font = w < 460 ? '10px -apple-system, PingFang SC, sans-serif' : '11px -apple-system, PingFang SC, sans-serif';
    ctx.textAlign = "left";

    gridNotes.forEach((m) => {
      if (m < minMidi || m > maxMidi) return;
      const y = h - ((m - minMidi) / (maxMidi - minMidi)) * (h - 24) - 12;
      ctx.strokeStyle = m === 60 ? pal.midC : pal.grid;
      ctx.lineWidth = m === 60 ? 1.3 : 1;
      ctx.beginPath();
      ctx.moveTo(leftPad - 4, y);
      ctx.lineTo(w - 6, y);
      ctx.stroke();

      const label = m <= 40 ? "极低音" : m === 43 ? "极低5" : formatRangePlainShort(m);
      ctx.fillStyle = m === 60 ? pal.labelC4 : pal.label;
      ctx.fillText(label, 6, y + 3.5);
    });
  }

  function drawRangeCanvas() {
    const sized = syncCanvasSize($("rangeCanvas"));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const pal = getCanvasTheme();
    ctx.clearRect(0, 0, w, h);

    // 聚焦人声实用区（不再用 4 个八度把声音压扁）
    const minMidi = Math.min(40, (state.rangeMinMidi ?? 48) - 2);
    const maxMidi = Math.max(72, (state.rangeMaxMidi ?? 64) + 2);
    const leftPad = getGridLeftPad(w);
    drawRangePlainGrid(ctx, w, h, minMidi, maxMidi);

    // 画出当前跟唱目标音 ±50 音分柔和达标带 + 橙色虚线 + 目标小标签
    if (state.rangeGuide.showTargetLine || state.demoMode) {
      const m = state.rangeGuide.targetMidi;
      const toY = (midiVal) => h - ((midiVal - minMidi) / (maxMidi - minMidi)) * (h - 24) - 12;
      const y = toY(m);
      const yTop = toY(m + 0.55);
      const yBot = toY(m - 0.55);
      ctx.save();
      ctx.fillStyle = pal.band;
      ctx.fillRect(leftPad, Math.min(yTop, yBot), w - leftPad - 8, Math.abs(yBot - yTop));
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = pal.target;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(leftPad, y);
      ctx.lineTo(w - 8, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const tagTxt = `目标：${formatRangePlainShort(m)}`;
      ctx.font = "600 10.5px -apple-system, PingFang SC, sans-serif";
      const tw = ctx.measureText(tagTxt).width + 14;
      const tx = w - tw - 10;
      const ty = Math.max(6, Math.min(h - 24, y - 22));
      strokeRoundedRect(ctx, tx, ty, tw, 18, 9);
      ctx.fillStyle = pal.target;
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText(tagTxt, tx + tw / 2, ty + 12.5);
      ctx.restore();
    }

    const hasCurve = state.rangeCurve && state.rangeCurve.some((p) => p !== null);
    if (!hasCurve && (state.rangeGuide.active || state.rangeGuide.showTargetLine)) {
      ctx.save();
      ctx.fillStyle = pal.hint;
      ctx.font = w < 460 ? "11.5px -apple-system, PingFang SC, sans-serif" : "12px -apple-system, PingFang SC, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(
        state.rangeGuide.active ? "听完 1 声后跟着橙线轻哼「嗯——」" : "点「开始带唱测音域」跟着橙线哼",
        leftPad + 6,
        20
      );
      ctx.restore();
      return;
    }

    drawCurve(
      ctx,
      w,
      h,
      state.rangeCurve,
      minMidi,
      maxMidi,
      "点下方「开始带唱测音域」，跟着橙色参考线轻哼",
      "点下方开始，跟着橙色线轻哼"
    );
  }

  function drawRecordPitchCanvas() {
    const sized = syncCanvasSize($("recordPitchCanvas"));
    if (!sized) return;
    const { ctx, w, h } = sized;
    const pal = getCanvasTheme();
    ctx.clearRect(0, 0, w, h);

    const minMidi = 40; // E2
    const maxMidi = 76; // E5
    const leftPad = getGridLeftPad(w);
    drawPitchGrid(ctx, w, h, minMidi, maxMidi);

    // 盲听挑战作答期间隐藏曲线与参考线，用圆角玻璃遮罩提示
    if (state.ear.active && (state.ear.phase === "playing" || state.ear.phase === "listening")) {
      ctx.save();
      strokeRoundedRect(ctx, leftPad, 12, w - leftPad - 10, h - 24, 14);
      ctx.fillStyle = pal.maskBg;
      ctx.fill();
      ctx.strokeStyle = pal.maskBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = pal.maskTitle;
      ctx.font = w < 460 ? "700 13px -apple-system, PingFang SC, sans-serif" : "700 15px -apple-system, PingFang SC, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `盲听作答中（第 ${state.ear.index + 1} / ${state.ear.total} 题）`,
        (leftPad + w - 10) / 2,
        h / 2 - 8
      );
      ctx.fillStyle = pal.maskSub;
      ctx.font = w < 460 ? "11.5px -apple-system, PingFang SC, sans-serif" : "12.5px -apple-system, PingFang SC, sans-serif";
      ctx.fillText(
        "已隐藏音高线，请用耳朵哼稳 1.2 秒，稳住自动揭晓",
        (leftPad + w - 10) / 2,
        h / 2 + 16
      );
      ctx.restore();
      return;
    }

    // 若刚点击了标准参考键，画出 ±20 音分柔和达标带 + 虚线参考线
    if (state.targetRefMidi !== null && (state.demoMode || performance.now() < state.targetRefExpireAt)) {
      const m = state.targetRefMidi;
      const toY = (midiVal) => h - ((midiVal - minMidi) / (maxMidi - minMidi)) * (h - 24) - 12;
      const y = toY(m);
      const yTop = toY(m + 0.35);
      const yBot = toY(m - 0.35);
      ctx.save();
      ctx.fillStyle = pal.band;
      ctx.fillRect(leftPad, Math.min(yTop, yBot), w - leftPad - 8, Math.abs(yBot - yTop));
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = pal.target;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(leftPad, y);
      ctx.lineTo(w - 8, y);
      ctx.stroke();
      ctx.restore();
    }

    drawCurve(
      ctx,
      w,
      h,
      state.recordCurve,
      minMidi,
      maxMidi,
      "启用麦克风后开口哼唱，这里会实时显示你的音高线（稳住 3 秒成直线）",
      "开启麦后开口哼唱，稳住 3 秒成直线"
    );
  }

  function renderLoop() {
    if (state.activeTab === "breath") drawBreathCanvas();
    if (state.activeTab === "range") drawRangeCanvas();
    if (state.activeTab === "record") drawRecordPitchCanvas();
    requestAnimationFrame(renderLoop);
  }

  function switchTab(tabName) {
    if (tabName !== "breath" && typeof stopVoiceStepCue === "function") {
      stopVoiceStepCue(true);
    }
    state.activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tabName}`);
    });
    if (tabName === "history") loadHistory();
  }

  // Headless Edge 无麦截屏演示钩子（仅 URL 含 ?demo=1 时生效）
  function applyDemoHookIfRequested() {
    const params = new URLSearchParams(location.search);
    const tab = params.get("tab");
    if (tab && ["breath", "range", "record", "history"].includes(tab)) {
      switchTab(tab);
    }
    if (params.get("demo") !== "1") return;

    state.demoMode = true;
    $("demoBadge").classList.remove("hidden");
    $("denoiseBadge").textContent = "已强制关闭浏览器降噪";
    $("denoiseBadge").className = "badge badge-ok";
    $("micSelect").innerHTML = `
      <option value="demo-razer" selected>麦克风 (Razer Kraken Kitty V2 Pro)</option>
      <option value="demo-nv">麦克风 (NVIDIA Broadcast)</option>
    `;
    $("meterFill").style.width = "64%";
    $("meterDb").textContent = "-18 dB";

    state.lockedBreathSec = 16.4;
    state.breathElapsed = 16.4;
    $("breathTimer").innerHTML = `16.4 <small>秒</small>`;
    $("breathRating").textContent = rateBreath(16.4).text;
    $("breathRating").style.color = "var(--ok)";
    $("stripBreath").textContent = "16.4 秒";
    for (let i = 0; i < 120; i++) {
      state.breathHistory.push(0.48 + Math.sin(i * 0.14) * 0.05);
    }

    state.rangeMinMidi = 48; // C3
    state.rangeMinHz = midiToFreq(48);
    state.rangeMaxMidi = 64; // E4
    state.rangeMaxHz = midiToFreq(64);
    state.lockedRange = { low_note: "C3", high_note: "E4", low_hz: 130.8, high_hz: 329.6 };
    $("stripRange").textContent = `${noteToPlain("C3")} ~ ${noteToPlain("E4")}`;
    state.rangeGuide.scaleIdx = RANGE_START_IDX;
    state.rangeGuide.targetMidi = RANGE_SCALE[RANGE_START_IDX];
    state.rangeGuide.showTargetLine = true;
    updateRangeGuideDisplay();
    renderRangeOutputs();
    for (let i = 0; i < 110; i++) {
      state.rangeCurve.push(48 + Math.sin(i * 0.05) * 8 + 8);
    }

    state.liveNote = freqToNoteInfo(midiToFreq(60) * 1.004);
    state.liveHz = state.liveNote.freq;
    state.liveDb = -18;
    state.liveSolidity = { text: "实心稳（参考）", cls: "badge-ok" };
    updateLiveMeterUI();

    state.targetRefMidi = 60; // C4 参考线
    for (let i = 0; i < 130; i++) {
      const m = 55 + Math.sin(i * 0.08) * 3 + (i > 75 ? 5 - Math.sin(i * 0.2) * 0.15 : 0);
      state.recordCurve.push(m);
    }
    $("recTargetInfo").textContent = `目标参考线：${noteToPlainWithCode("C4")} · 261.6 Hz`;
    $("recStatsLine").textContent = `本地唱段初筛：覆盖 ${noteToPlainWithCode("G3")} ~ ${noteToPlainWithCode("C4")} · 音分偏差±25内占比 86%（点右侧保存后可直接给 AI 听音面诊）`;
  }

  function init() {
    initTheme();
    if (location.protocol === "file:") {
      $("fileBanner").classList.remove("hidden");
    }

    const themeBtn = $("btnThemeToggle");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const cur = document.documentElement.dataset.theme === "light" ? "light" : "dark";
        applyTheme(cur === "light" ? "dark" : "light", true);
      });
    }
    const tipsBtn = $("btnTipsToggle");
    if (tipsBtn) {
      tipsBtn.addEventListener("click", () => {
        const det = $("mobileTipsDetails");
        if (!det) return;
        det.open = !det.open;
        if (det.open) det.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }

    buildRefKeyboard();

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    $("micSelect").addEventListener("change", () => {
      state.selectedMicId = $("micSelect").value;
      state.selectedMicLabel = $("micSelect").selectedOptions[0]?.textContent || "";
      updateMicWarning();
      if (state.micActive) startMicrophone(false);
    });

    $("btnMicToggle").addEventListener("click", () => startMicrophone(!state.micActive));
    $("btnWarmupToggle").addEventListener("click", toggleWarmup);
    document.querySelectorAll(".voice-step-btn").forEach((btn) => {
      btn.addEventListener("click", () => selectVoiceStep(Number(btn.dataset.vstep), true));
    });
    const voiceCueBtn = $("btnVoicePlayCue");
    if (voiceCueBtn) voiceCueBtn.addEventListener("click", playVoiceStepCue);
    const voicePitchBtn = $("btnVoicePlayPitch");
    if (voicePitchBtn) voicePitchBtn.addEventListener("click", playVoiceStepPitch);
    document.querySelectorAll(".jump-voice-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchTab("breath");
        const card = $("warmupCard");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    selectVoiceStep(0, false);
    $("btnBreathStart").addEventListener("click", toggleBreathTimer);
    $("btnBreathLock").addEventListener("click", lockBreathScore);
    $("btnBreathSaveOnly").addEventListener("click", () => saveCheckupOnly($("breathSaveMsg")));

    $("btnRangeGuideStart").addEventListener("click", startRangeGuide);
    $("btnRangeSwitchDir").addEventListener("click", switchRangeGuideDir);
    $("btnRangeStepDown").addEventListener("click", () => stepRangeManual(-1));
    $("btnRangeReplay").addEventListener("click", () => stepRangeManual(0));
    $("btnRangeStepUp").addEventListener("click", () => stepRangeManual(1));
    $("btnRangeScan").addEventListener("click", toggleRangeScan);
    $("btnRangeReset").addEventListener("click", resetRangeScan);
    $("btnRangeLock").addEventListener("click", lockRangeScore);
    $("btnRangeSaveOnly").addEventListener("click", () => saveCheckupOnly($("rangeSaveMsg")));

    $("metroSlider").addEventListener("input", () => {
      state.metroBpm = Number($("metroSlider").value);
      $("metroBpmVal").textContent = `${state.metroBpm} BPM`;
      if (state.metroRunning) {
        clearInterval(state.metroTimerId);
        state.metroTimerId = setInterval(playMetroTick, Math.round(60000 / state.metroBpm));
      }
    });
    $("btnMetroToggle").addEventListener("click", toggleMetronome);
    $("btnEarStart").addEventListener("click", startEarChallenge);
    $("btnEarReplay").addEventListener("click", replayEarQuestion);
    $("btnEarStop").addEventListener("click", stopEarChallenge);

    $("tagPreset").addEventListener("change", () => {
      $("customTagWrap").style.display = $("tagPreset").value === "custom" ? "flex" : "none";
    });
    $("btnRecordToggle").addEventListener("click", toggleRecording);
    $("btnSaveTake").addEventListener("click", saveRecordingToServer);
    $("btnDownloadWav").addEventListener("click", downloadWavRecording);
    $("btnRefreshHistory").addEventListener("click", loadHistory);
    $("btnClearLocalHistory").addEventListener("click", clearLocalHistory);

    const installBtn = $("btnInstallPwa");
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (installBtn) installBtn.classList.remove("hidden");
    });
    if (installBtn) {
      installBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!state.deferredInstallPrompt) return;
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice.catch(() => {});
        state.deferredInstallPrompt = null;
        installBtn.classList.add("hidden");
      });
    }
    window.addEventListener("appinstalled", () => {
      state.deferredInstallPrompt = null;
      if (installBtn) installBtn.classList.add("hidden");
    });

    // 空格键快捷启停气息计时（仅在 Tab 1 且焦点不在输入框时）
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && state.activeTab === "breath") {
        const tag = (document.activeElement?.tagName || "").toUpperCase();
        if (!["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(tag)) {
          e.preventDefault();
          toggleBreathTimer();
        }
      }
    });

    const isDemo = new URLSearchParams(location.search).get("demo") === "1";
    if (!isDemo && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      refreshMicList(true).catch(() => {});
    }
    applyDemoHookIfRequested();
    if (!isDemo) {
      restoreLocalBaseline();
    }
    detectBackend().then(() => {
      applyBackendModeUI();
      if (!isDemo) {
        loadHistory();
      } else if (state.activeTab === "history") {
        loadHistory();
      }
    });
    requestAnimationFrame(renderLoop);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
