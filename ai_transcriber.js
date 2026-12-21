/**
 * PoliMi Webex Enhancer - AI Audio Speech-to-Text & Spotify-Style Synced Lyrics Engine
 * Extracts audio tracks directly from Webex MP4 streams or offline files (zero microphone usage),
 * performs AI Speech-to-Text with word-level timestamps, and renders Spotify-style interactive lyrics.
 */

const AITranscriber = (function () {
    // Default Groq API key storage key (supports both plural and singular)
    const GROQ_KEY_STORAGE = "webex_groq_api_keys";
    const GROQ_KEY_STORAGE_LEGACY = "webex_groq_api_key";
    // Local-only debug mode flag (never written to chrome.storage.sync)
    const DEBUG_STORAGE_KEY = "webex_ai_debug";

    let cachedApiKey = "";
    try {
        cachedApiKey = (localStorage.getItem(GROQ_KEY_STORAGE) || localStorage.getItem(GROQ_KEY_STORAGE_LEGACY) || "").trim();
    } catch (_) {}

    let debugModeEnabled = false;
    try {
        debugModeEnabled = localStorage.getItem(DEBUG_STORAGE_KEY) === "true";
    } catch (_) {}

    let activeRun = null;
    let lastDebugReport = null;
    let lastRunWarnings = [];

    function hasValidExtensionRuntime() {
        try {
            return Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
        } catch (_) {
            return false;
        }
    }

    // Synchronize keys safely: chrome.storage.local is authoritative over chrome.storage.sync
    if (typeof chrome !== "undefined" && chrome.storage) {
        if (chrome.storage.local) {
            chrome.storage.local.get([GROQ_KEY_STORAGE, GROQ_KEY_STORAGE_LEGACY, DEBUG_STORAGE_KEY], (localRes) => {
                if (localRes && typeof localRes[DEBUG_STORAGE_KEY] !== "undefined") {
                    debugModeEnabled = localRes[DEBUG_STORAGE_KEY] === true || localRes[DEBUG_STORAGE_KEY] === "true";
                    try { localStorage.setItem(DEBUG_STORAGE_KEY, debugModeEnabled ? "true" : "false"); } catch (_) {}
                }

                const localKey = ((localRes && (localRes[GROQ_KEY_STORAGE] || localRes[GROQ_KEY_STORAGE_LEGACY])) || "").trim();
                if (localKey) {
                    cachedApiKey = localKey;
                    try {
                        localStorage.setItem(GROQ_KEY_STORAGE, cachedApiKey);
                        localStorage.setItem(GROQ_KEY_STORAGE_LEGACY, cachedApiKey);
                    } catch (_) {}
                } else if (chrome.storage.sync) {
                    // Only fall back to sync when local storage has no key configured
                    chrome.storage.sync.get([GROQ_KEY_STORAGE, GROQ_KEY_STORAGE_LEGACY, "webex_student_email"], (syncRes) => {
                        const syncKey = ((syncRes && (syncRes[GROQ_KEY_STORAGE] || syncRes[GROQ_KEY_STORAGE_LEGACY])) || "").trim();
                        if (syncKey && !cachedApiKey) {
                            cachedApiKey = syncKey;
                            try {
                                localStorage.setItem(GROQ_KEY_STORAGE, cachedApiKey);
                                localStorage.setItem(GROQ_KEY_STORAGE_LEGACY, cachedApiKey);
                            } catch (_) {}
                            try {
                                chrome.storage.local.set({ [GROQ_KEY_STORAGE]: cachedApiKey, [GROQ_KEY_STORAGE_LEGACY]: cachedApiKey });
                            } catch (_) {}
                        }
                        if (syncRes && syncRes.webex_student_email) {
                            try {
                                if (!localStorage.getItem("webex_student_email")) {
                                    localStorage.setItem("webex_student_email", syncRes.webex_student_email);
                                }
                            } catch (_) {}
                        }
                    });
                }
            });
        } else if (chrome.storage.sync) {
            chrome.storage.sync.get([GROQ_KEY_STORAGE, GROQ_KEY_STORAGE_LEGACY, "webex_student_email"], (syncRes) => {
                const syncKey = ((syncRes && (syncRes[GROQ_KEY_STORAGE] || syncRes[GROQ_KEY_STORAGE_LEGACY])) || "").trim();
                if (syncKey && !cachedApiKey) {
                    cachedApiKey = syncKey;
                    try {
                        localStorage.setItem(GROQ_KEY_STORAGE, cachedApiKey);
                        localStorage.setItem(GROQ_KEY_STORAGE_LEGACY, cachedApiKey);
                    } catch (_) {}
                }
                if (syncRes && syncRes.webex_student_email) {
                    try {
                        if (!localStorage.getItem("webex_student_email")) {
                            localStorage.setItem("webex_student_email", syncRes.webex_student_email);
                        }
                    } catch (_) {}
                }
            });
        }

        if (chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
            chrome.storage.onChanged.addListener((changes, areaName) => {
                if (!changes) return;
                if (areaName === "local" && changes[DEBUG_STORAGE_KEY]) {
                    const nv = changes[DEBUG_STORAGE_KEY].newValue;
                    debugModeEnabled = nv === true || nv === "true";
                    try { localStorage.setItem(DEBUG_STORAGE_KEY, debugModeEnabled ? "true" : "false"); } catch (_) {}
                }
                if (areaName === "local" || areaName === "sync") {
                    const keyChange = changes[GROQ_KEY_STORAGE] || changes[GROQ_KEY_STORAGE_LEGACY];
                    if (keyChange && typeof keyChange.newValue === "string") {
                        const nextVal = keyChange.newValue.trim();
                        if (areaName === "local") {
                            cachedApiKey = nextVal;
                            try {
                                if (nextVal) {
                                    localStorage.setItem(GROQ_KEY_STORAGE, nextVal);
                                    localStorage.setItem(GROQ_KEY_STORAGE_LEGACY, nextVal);
                                } else {
                                    localStorage.removeItem(GROQ_KEY_STORAGE);
                                    localStorage.removeItem(GROQ_KEY_STORAGE_LEGACY);
                                }
                            } catch (_) {}
                        } else if (areaName === "sync" && nextVal && nextVal !== cachedApiKey && !cachedApiKey) {
                            cachedApiKey = nextVal;
                            try {
                                localStorage.setItem(GROQ_KEY_STORAGE, nextVal);
                                localStorage.setItem(GROQ_KEY_STORAGE_LEGACY, nextVal);
                            } catch (_) {}
                        }
                    }
                }
            });
        }
    }

    function getApiKey() {
        if (cachedApiKey && cachedApiKey.trim()) return cachedApiKey.trim();
        try {
            const saved = localStorage.getItem(GROQ_KEY_STORAGE) || localStorage.getItem(GROQ_KEY_STORAGE_LEGACY);
            if (saved && saved.trim()) {
                cachedApiKey = saved.trim();
                return cachedApiKey;
            }
        } catch (_) {}
        return "";
    }

    function setApiKey(key) {
        const clean = (key || "").trim();
        cachedApiKey = clean;
        try {
            if (clean) {
                localStorage.setItem(GROQ_KEY_STORAGE, clean);
                localStorage.setItem(GROQ_KEY_STORAGE_LEGACY, clean);
            } else {
                localStorage.removeItem(GROQ_KEY_STORAGE);
                localStorage.removeItem(GROQ_KEY_STORAGE_LEGACY);
            }
        } catch (_) {}
        if (hasValidExtensionRuntime() && chrome.storage) {
            try {
                if (chrome.storage.local) {
                    if (clean) {
                        chrome.storage.local.set({ [GROQ_KEY_STORAGE]: clean, [GROQ_KEY_STORAGE_LEGACY]: clean });
                    } else {
                        chrome.storage.local.remove([GROQ_KEY_STORAGE, GROQ_KEY_STORAGE_LEGACY]);
                    }
                }
                if (chrome.storage.sync) {
                    if (clean) {
                        chrome.storage.sync.set({ [GROQ_KEY_STORAGE]: clean, [GROQ_KEY_STORAGE_LEGACY]: clean });
                    } else {
                        chrome.storage.sync.remove([GROQ_KEY_STORAGE, GROQ_KEY_STORAGE_LEGACY]);
                    }
                }
            } catch (_) {}
        }
    }

    function isDebugMode() {
        try {
            const raw = localStorage.getItem(DEBUG_STORAGE_KEY);
            if (raw !== null) debugModeEnabled = raw === "true";
        } catch (_) {}
        return !!debugModeEnabled;
    }

    function setDebugMode(enabled) {
        debugModeEnabled = !!enabled;
        try {
            localStorage.setItem(DEBUG_STORAGE_KEY, debugModeEnabled ? "true" : "false");
        } catch (_) {}
        if (hasValidExtensionRuntime() && chrome.storage && chrome.storage.local) {
            try {
                chrome.storage.local.set({ [DEBUG_STORAGE_KEY]: debugModeEnabled });
            } catch (_) {}
        }
        return debugModeEnabled;
    }

    function getLastDebugReport() {
        return lastDebugReport;
    }

    function maskApiKey(rawKey, slotIndex = 0) {
        const clean = String(rawKey || "").trim();
        const label = `slot#${slotIndex + 1}`;
        if (clean.length < 10) return `${label}[****]`;
        const tail = clean.slice(-2);
        const head = clean.startsWith("gsk_") ? "gsk_****" : "****";
        return `${label}[${head}…${tail}]`;
    }

    function parseAndDeduplicateKeys(apiKeyRaw) {
        const raw = String(apiKeyRaw || "").trim();
        if (!raw) return { slots: [], duplicatesRemoved: 0 };

        let parsedEntries = [];
        if (raw.startsWith("[")) {
            try {
                const arr = JSON.parse(raw);
                if (Array.isArray(arr)) {
                    parsedEntries = arr.map((obj, idx) => ({
                        name: (obj && obj.name ? String(obj.name).trim() : `Chiave ${idx + 1}`),
                        key: (obj && obj.key ? String(obj.key).trim() : "")
                    }));
                }
            } catch (_) {
                parsedEntries = [];
            }
        } else {
            parsedEntries = raw.split(",").map((k, idx) => ({
                name: `Chiave ${idx + 1}`,
                key: k.trim()
            }));
        }

        const seen = new Set();
        const slots = [];
        let duplicatesRemoved = 0;

        for (const entry of parsedEntries) {
            if (!entry.key) continue;
            if (seen.has(entry.key)) {
                duplicatesRemoved++;
                continue;
            }
            seen.add(entry.key);
            const slotIndex = slots.length;
            slots.push({
                slotIndex,
                name: entry.name || `Chiave ${slotIndex + 1}`,
                key: entry.key,
                masked: maskApiKey(entry.key, slotIndex)
            });
        }

        return { slots, duplicatesRemoved };
    }

    // =========================================================================
    // 1. Audio Resampling & WAV 16-Bit Mono Encoding (Web Audio API)
    // =========================================================================
    function writeWavString(view, offset, str) {
        for (let i = 0; i < str.length; i++) {
            view.setUint8(offset + i, str.charCodeAt(i));
        }
    }

    function encodePcmSliceToWavBlob(pcmSlice, sampleRate) {
        const byteLength = pcmSlice.length * 2;
        const wavBuffer = new ArrayBuffer(44 + byteLength);
        const view = new DataView(wavBuffer);

        writeWavString(view, 0, "RIFF");
        view.setUint32(4, 36 + byteLength, true);
        writeWavString(view, 8, "WAVE");
        writeWavString(view, 12, "fmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeWavString(view, 36, "data");
        view.setUint32(40, byteLength, true);

        let offset = 44;
        for (let i = 0; i < pcmSlice.length; i++, offset += 2) {
            const s = Math.max(-1, Math.min(1, pcmSlice[i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        }

        return new Blob([view], { type: "audio/wav" });
    }

    async function convertAudioBufferTo16kMonoWav(audioBuffer) {
        const targetSampleRate = 16000;
        if (audioBuffer.sampleRate === targetSampleRate && audioBuffer.numberOfChannels === 1) {
            return encodePcmSliceToWavBlob(audioBuffer.getChannelData(0), targetSampleRate);
        }

        const totalDuration = audioBuffer.duration;
        const targetLength = Math.ceil(totalDuration * targetSampleRate);

        const offlineCtx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, targetLength, targetSampleRate);
        const source = offlineCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(offlineCtx.destination);
        source.start(0);

        const renderedBuffer = await offlineCtx.startRendering();
        return encodePcmSliceToWavBlob(renderedBuffer.getChannelData(0), targetSampleRate);
    }

    // Find lowest-RMS silence point inside [minCutSample, maxCutSample] to avoid splitting mid-word
    function findBestSilenceCutSample(pcmData, sampleRate, minCutSample, maxCutSample) {
        if (maxCutSample <= minCutSample) return maxCutSample;
        const winSamples = Math.max(1, Math.round(0.05 * sampleRate)); // 50ms RMS window
        const stepSamples = Math.max(1, Math.round(0.025 * sampleRate)); // 25ms stride

        if (maxCutSample - minCutSample <= winSamples) {
            return maxCutSample;
        }

        let bestCenter = maxCutSample;
        let lowestRmsSq = Infinity;

        for (let start = minCutSample; start + winSamples <= maxCutSample; start += stepSamples) {
            let sumSq = 0;
            const end = start + winSamples;
            for (let j = start; j < end; j++) {
                const v = pcmData[j];
                sumSq += v * v;
            }
            const rmsSq = sumSq / winSamples;
            if (rmsSq < lowestRmsSq) {
                lowestRmsSq = rmsSq;
                bestCenter = Math.min(maxCutSample, Math.max(minCutSample, start + Math.floor(winSamples / 2)));
            }
        }

        return bestCenter;
    }

    function computeSliceRms(pcmSlice) {
        if (!pcmSlice || pcmSlice.length === 0) return 0;
        let sumSq = 0;
        // Stride sampling for huge slices (>500k samples) keeps O(N) negligible while remaining accurate
        const step = pcmSlice.length > 500000 ? 4 : 1;
        let count = 0;
        for (let i = 0; i < pcmSlice.length; i += step) {
            const v = pcmSlice[i];
            sumSq += v * v;
            count++;
        }
        return count > 0 ? Math.sqrt(sumSq / count) : 0;
    }

    // Slice a Float32Array into silence-snapped WAV chunks of up to chunkDurationSec (default 180s)
    function slicePcmTo16kWavChunks(pcmData, sampleRate, chunkDurationSec = 180, options = {}) {
        if (!pcmData || pcmData.length === 0 || !sampleRate || sampleRate <= 0) {
            return [];
        }

        const maxSamples = Math.max(1, Math.round(chunkDurationSec * sampleRate));
        const windowSpanSec = options.silenceSearchWindowSec !== undefined
            ? Math.max(0, options.silenceSearchWindowSec)
            : Math.min(8, chunkDurationSec * 0.15);
        const minTailMergeSamples = Math.round(2 * sampleRate);

        const chunks = [];
        let cur = 0;
        let index = 0;

        while (cur < pcmData.length) {
            const remaining = pcmData.length - cur;
            let cutSample;

            if (remaining <= maxSamples) {
                cutSample = pcmData.length;
            } else if (remaining - maxSamples <= minTailMergeSamples && remaining * 2 <= 24 * 1024 * 1024) {
                // Merge tiny <=2s tail into final chunk to avoid degenerate micro-chunks
                cutSample = pcmData.length;
            } else {
                const maxCutSample = cur + maxSamples;
                const minCutOffset = Math.max(1, Math.round((chunkDurationSec - windowSpanSec) * sampleRate));
                const minCutSample = Math.min(maxCutSample, cur + minCutOffset);
                cutSample = findBestSilenceCutSample(pcmData, sampleRate, minCutSample, maxCutSample);
            }

            if (cutSample <= cur) {
                cutSample = Math.min(pcmData.length, cur + maxSamples);
            }

            const slice = pcmData.subarray(cur, cutSample);
            const blob = encodePcmSliceToWavBlob(slice, sampleRate);
            const startTimeSec = cur / sampleRate;
            const endTimeSec = cutSample / sampleRate;
            const rmsEnergy = computeSliceRms(slice);

            chunks.push({
                blob,
                index: index++,
                startSample: cur,
                endSample: cutSample,
                startTimeSec,
                endTimeSec,
                durationSec: (cutSample - cur) / sampleRate,
                byteSize: 44 + slice.length * 2,
                rmsEnergy
            });

            cur = cutSample;
        }

        return chunks;
    }

    // Helper to stream media files via background service worker (bypassing Webex CSP and CORS)
    function fetchMediaViaBackground(url, onProgress = () => {}, authToken = "") {
        return new Promise((resolve, reject) => {
            if (!hasValidExtensionRuntime() || !chrome.runtime.connect) {
                return reject(new Error("Extension context invalidated"));
            }
            try {
                const port = chrome.runtime.connect({ name: "STREAM_URL_DATA" });
                const chunks = [];
                let total = 0;
                let received = 0;

                port.onMessage.addListener((msg) => {
                    if (msg.type === "STREAM_START") {
                        total = msg.totalBytes;
                        onProgress({ stage: "download", percent: 8, detail: "Download avviato tramite background sicuro..." });
                    } else if (msg.type === "STREAM_CHUNK") {
                        let bytes = null;
                        if (msg.base64Chunk) {
                            const binary = atob(msg.base64Chunk);
                            bytes = new Uint8Array(binary.length);
                            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                        } else if (msg.buffer && msg.buffer.byteLength) {
                            bytes = new Uint8Array(msg.buffer);
                        }
                        if (bytes && bytes.byteLength > 0) {
                            chunks.push(bytes);
                            received += bytes.byteLength;
                        }

                        if (total > 0) {
                            const pct = Math.min(65, Math.round((received / total) * 55) + 10);
                            const mb = (received / (1024 * 1024)).toFixed(1);
                            const totMb = (total / (1024 * 1024)).toFixed(1);
                            onProgress({ stage: "download", percent: pct, detail: `Download traccia audio (${mb} MB / ${totMb} MB)...` });
                        } else {
                            const mb = (received / (1024 * 1024)).toFixed(1);
                            onProgress({ stage: "download", percent: 35, detail: `Download traccia audio (${mb} MB)...` });
                        }
                    } else if (msg.type === "STREAM_END") {
                        try { port.disconnect(); } catch (_) {}
                        const allBytes = new Uint8Array(received);
                        let pos = 0;
                        for (const c of chunks) {
                            allBytes.set(c, pos);
                            pos += c.length;
                        }
                        resolve(allBytes);
                    } else if (msg.type === "STREAM_ERROR") {
                        try { port.disconnect(); } catch (_) {}
                        reject(new Error(msg.error || "Errore durante il download in background"));
                    }
                });

                port.onDisconnect.addListener(() => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message || "Connessione background interrotta"));
                    }
                });

                port.postMessage({ type: "REQUEST_URL", url, referer: window.location.href, token: authToken });
            } catch (err) {
                reject(err);
            }
        });
    }

    // =========================================================================
    // 2. Audio Track Downloader & Decoder (Zero Microphone)
    // =========================================================================
    async function extractAudioTrackFromUrl(mediaUrl, onProgress = () => {}, authToken = "") {
        onProgress({ stage: "download", percent: 5, detail: "Connessione al flusso audio..." });

        let allBytes = null;

        // Mode A: Local Blob (from IndexedDB, memory buffer, or local file)
        if (typeof mediaUrl === "string" && mediaUrl.startsWith("blob:")) {
            try {
                const res = await fetch(mediaUrl);
                if (!res.ok) throw new Error(`Lettura buffer locale fallita (${res.status})`);
                const arrayBuf = await res.arrayBuffer();
                allBytes = new Uint8Array(arrayBuf);
            } catch (blobErr) {
                throw new Error("Impossibile leggere il buffer locale del video: " + blobErr.message);
            }
        } else {
            // Mode B: Remote URL (Webex CDN / AWS S3)
            let directSuccess = false;
            try {
                const fetchHeaders = {};
                if (authToken && mediaUrl.includes("webex.com")) {
                    fetchHeaders["Authorization"] = `Bearer ${authToken}`;
                }
                const res = await fetch(mediaUrl, { mode: "cors", headers: fetchHeaders });
                if (res.ok) {
                    const totalBytes = parseInt(res.headers.get("content-length") || "0", 10);
                    const reader = res.body.getReader();
                    const chunks = [];
                    let received = 0;

                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        chunks.push(value);
                        received += value.length;

                        if (totalBytes > 0) {
                            const pct = Math.min(65, Math.round((received / totalBytes) * 60) + 5);
                            const mb = (received / (1024 * 1024)).toFixed(1);
                            const totMb = (totalBytes / (1024 * 1024)).toFixed(1);
                            onProgress({ stage: "download", percent: pct, detail: `Scaricamento traccia audio (${mb} MB / ${totMb} MB)...` });
                        }
                    }

                    allBytes = new Uint8Array(received);
                    let pos = 0;
                    for (const c of chunks) {
                        allBytes.set(c, pos);
                        pos += c.length;
                    }
                    directSuccess = true;
                }
            } catch (directErr) {
                console.debug("[AITranscriber] Direct fetch blocked (likely CSP/CORS), trying background proxy:", directErr);
            }

            if (!directSuccess || !allBytes) {
                onProgress({ stage: "download", percent: 8, detail: "Download sicuro tramite background..." });
                allBytes = await fetchMediaViaBackground(mediaUrl, onProgress, authToken);
            }
        }

        if (!allBytes || allBytes.length < 50) {
            throw new Error("Dati audio non validi o flusso vuoto ricevuto.");
        }

        const headerSnippet = new TextDecoder().decode(allBytes.subarray(0, Math.min(300, allBytes.length)));
        if (headerSnippet.includes("<Error>") || headerSnippet.includes("AccessDenied") || headerSnippet.includes("<!DOCTYPE html>")) {
            throw new Error("Flusso audio non accessibile o link Webex scaduto. Ricarica la pagina e riprova.");
        }

        onProgress({ stage: "decode", percent: 70, detail: "Decodifica digitale dell'audio (PCM)..." });

        const rawBuffer = allBytes.buffer.slice(allBytes.byteOffset, allBytes.byteOffset + allBytes.byteLength);
        allBytes = null;

        let audioCtx;
        try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
        } catch (_) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }

        let audioBuffer;
        try {
            audioBuffer = await audioCtx.decodeAudioData(rawBuffer);
        } catch (e) {
            throw new Error("Impossibile decodificare la traccia audio dal file multimediale: " + e.message);
        } finally {
            try { audioCtx.close(); } catch (_) {}
        }

        onProgress({ stage: "resample", percent: 85, detail: "Ricampionamento 16kHz per Speech-to-Text..." });

        const targetSampleRate = 16000;
        const totalDuration = audioBuffer.duration;
        let monoPcm;

        if (audioBuffer.sampleRate === targetSampleRate && audioBuffer.numberOfChannels === 1) {
            // Fast path: copy directly without a redundant OfflineAudioContext pass
            monoPcm = new Float32Array(audioBuffer.getChannelData(0));
        } else {
            const targetLength = Math.ceil(totalDuration * targetSampleRate);
            const offlineCtx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, targetLength, targetSampleRate);
            const source = offlineCtx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(offlineCtx.destination);
            source.start(0);

            const rendered = await offlineCtx.startRendering();
            monoPcm = rendered.getChannelData(0);
        }
        audioBuffer = null;

        onProgress({ stage: "ready", percent: 100, detail: `Traccia audio pronta (${formatTime(totalDuration)})` });
        return { pcmData: monoPcm, sampleRate: targetSampleRate, duration: totalDuration };
    }

    // =========================================================================
    // 3. Transport Helpers, Abort & Single-Attempt Groq API Client
    // =========================================================================
    async function blobToBase64Fast(blob) {
        const ab = await blob.arrayBuffer();
        const u8 = new Uint8Array(ab);
        let binary = "";
        const chunkSize = 16384;
        for (let i = 0; i < u8.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + chunkSize)));
        }
        return btoa(binary);
    }

    // Serialize heavy IPC Base64 encoding so 6+ concurrent workers never allocate huge strings in the same tick
    let ipcEncodeTail = Promise.resolve();
    function withIpcEncodeLock(fn) {
        const next = ipcEncodeTail.then(fn, fn);
        ipcEncodeTail = next.then(() => new Promise(r => setTimeout(r, 40)), () => {});
        return next;
    }

    function parseDurationTokenToMs(val) {
        if (val === null || val === undefined) return 0;
        const str = String(val).trim();
        if (!str) return 0;
        if (/^\d+(?:\.\d+)?$/.test(str)) return Math.ceil(parseFloat(str) * 1000);

        let totalMs = 0;
        let matched = false;
        const tokenRe = /(\d+(?:\.\d+)?)\s*(ms|h|m|s)/gi;
        let m;
        while ((m = tokenRe.exec(str)) !== null) {
            matched = true;
            const num = parseFloat(m[1]);
            const unit = m[2].toLowerCase();
            if (unit === "ms") totalMs += num;
            else if (unit === "s") totalMs += num * 1000;
            else if (unit === "m") totalMs += num * 60 * 1000;
            else if (unit === "h") totalMs += num * 3600 * 1000;
        }
        if (matched) return Math.ceil(totalMs);

        const parsedDate = Date.parse(str);
        if (!isNaN(parsedDate)) return Math.max(0, parsedDate - Date.now());
        return 0;
    }

    function parseRetryAfterMs(headers, errText) {
        if (headers && typeof headers.get === "function") {
            const candidates = [
                headers.get("retry-after"),
                headers.get("x-ratelimit-reset-requests"),
                headers.get("x-ratelimit-reset-audio-seconds")
            ];
            for (const c of candidates) {
                const ms = parseDurationTokenToMs(c);
                if (ms > 0) return ms;
            }
        }
        if (errText) {
            const msgMatch = String(errText).match(/try again in\s+([0-9a-zA-Z.\s]+?)(?:\.|,|$)/i);
            if (msgMatch && msgMatch[1]) {
                const ms = parseDurationTokenToMs(msgMatch[1]);
                if (ms > 0) return ms;
            }
        }
        return 0;
    }

    function classifyGroqError(status, errMsg, aborted = false) {
        if (aborted) return "ABORTED";
        const msg = String(errMsg || "");
        if (/context invalidated/i.test(msg)) {
            return "CONTEXT_INVALIDATED";
        }
        if (/organization_restricted|restricted|banned|suspended|deactivated|blocked|disabled/i.test(msg)) {
            return "ACCOUNT_BANNED";
        }
        if (status === 401 || status === 403 || /invalid_api_key|invalid api key|unauthorized/i.test(msg)) {
            return "AUTH_FATAL";
        }
        if (/7200|per hour|per day|hourly|daily/i.test(msg)) {
            return "QUOTA_FATAL";
        }
        if (status === 413 || /25\s*mb|file size/i.test(msg)) {
            return "PAYLOAD_FATAL";
        }
        if (status === 429 || /rate_limit|rate limit|per minute|\bRPM\b|\bASH\b|\bASD\b/i.test(msg)) {
            return "RATE_LIMIT";
        }
        return "TRANSIENT";
    }

    function formatFriendlySlotReason(kind, rawErr = "") {
        switch (kind) {
            case "ACCOUNT_BANNED":
                return "Account Groq bannato o limitato (es. email non consentita / organizzazione ristretta)";
            case "AUTH_FATAL":
                return "Chiave API non valida, scaduta o revocata";
            case "QUOTA_FATAL":
                return "Quota gratuita oraria/giornaliera esaurita su questo account";
            case "RATE_LIMIT":
                return "Troppe limitazioni Rate Limit (429) consecutive";
            case "TRANSIENT":
                return "Errori di connessione/server ripetuti su questo slot";
            default:
                return rawErr ? String(rawErr).slice(0, 120) : "Errore su questa chiave API";
        }
    }

    function abort() {
        if (!activeRun) return;
        activeRun.aborted = true;
        try { activeRun.controller.abort(); } catch (_) {}
        if (hasValidExtensionRuntime() && chrome.runtime.sendMessage) {
            try {
                chrome.runtime.sendMessage({
                    type: "ABORT_TRANSCRIPTION_API",
                    runId: activeRun.runId
                }, () => { void chrome.runtime.lastError; });
            } catch (_) {}
        }
    }

    async function sendChunkToGroqOnce({ wavBlob, apiKey, language = "it", prompt = "", model = "whisper-large-v3-turbo", signal = null, runId = "", requestId = "", chunkIndex = 0, slotIndex = 0, customTransport = null }) {
        const cleanKey = (apiKey || "").trim();
        if (!cleanKey) {
            return { ok: false, kind: "AUTH_FATAL", status: 401, retryAfterMs: 0, error: "Chiave API mancante. Configura la tua chiave Groq.", usedModel: model, fallbackUsed: false, durationMs: 0 };
        }
        if (signal && signal.aborted) {
            return { ok: false, kind: "ABORTED", status: 0, retryAfterMs: 0, error: "Richiesta annullata", usedModel: model, fallbackUsed: false, durationMs: 0 };
        }

        const t0 = Date.now();

        if (typeof customTransport === "function") {
            return await customTransport({ wavBlob, apiKey: cleanKey, language, prompt, model, signal, runId, requestId, chunkIndex, slotIndex });
        }

        const isExtensionPage = (typeof location !== "undefined" && location.protocol === "chrome-extension:");
        const hasChromeRuntimeObj = (typeof chrome !== "undefined" && chrome.runtime);
        if (!isExtensionPage && hasChromeRuntimeObj && !hasValidExtensionRuntime()) {
            return { ok: false, kind: "CONTEXT_INVALIDATED", status: 0, retryAfterMs: 0, error: "Extension context invalidated", usedModel: model, fallbackUsed: false, durationMs: 0 };
        }
        const hasRuntimeProxy = (hasValidExtensionRuntime() && typeof chrome.runtime.sendMessage === "function");

        // Content Script pages MUST use background proxy (no silent fallthrough to direct fetch)
        if (!isExtensionPage && hasRuntimeProxy) {
            let b64;
            try {
                b64 = await withIpcEncodeLock(async () => {
                    if (signal && signal.aborted) throw new Error("ABORTED");
                    return await blobToBase64Fast(wavBlob);
                });
            } catch (encErr) {
                const isAborted = (signal && signal.aborted) || (encErr && encErr.message === "ABORTED");
                return {
                    ok: false,
                    kind: isAborted ? "ABORTED" : "TRANSIENT",
                    status: 0,
                    retryAfterMs: 0,
                    error: encErr ? encErr.message : "Errore codifica audio IPC",
                    usedModel: model,
                    fallbackUsed: false,
                    durationMs: Date.now() - t0
                };
            }

            if (signal && signal.aborted) {
                return { ok: false, kind: "ABORTED", status: 0, retryAfterMs: 0, error: "Richiesta annullata", usedModel: model, fallbackUsed: false, durationMs: Date.now() - t0 };
            }

            const resp = await new Promise((resolve) => {
                let settled = false;
                const onAbort = () => {
                    if (settled) return;
                    settled = true;
                    resolve({ success: false, aborted: true, status: 0, error: "Richiesta annullata", retryAfterMs: 0 });
                };
                if (signal) signal.addEventListener("abort", onAbort, { once: true });

                try {
                    chrome.runtime.sendMessage({
                        type: "TRANSCRIBE_AUDIO_API",
                        apiKey: cleanKey,
                        language,
                        prompt,
                        model,
                        runId,
                        requestId,
                        audioBase64: b64
                    }, (r) => {
                        if (signal) signal.removeEventListener("abort", onAbort);
                        if (settled) return;
                        settled = true;
                        if (chrome.runtime.lastError) {
                            resolve({ success: false, status: 0, error: chrome.runtime.lastError.message, retryAfterMs: 0 });
                        } else if (!r) {
                            resolve({ success: false, status: 0, error: "Canale Service Worker chiuso prima della risposta", retryAfterMs: 0 });
                        } else {
                            resolve(r);
                        }
                    });
                } catch (sendErr) {
                    if (signal) signal.removeEventListener("abort", onAbort);
                    if (!settled) {
                        settled = true;
                        resolve({ success: false, status: 0, error: sendErr ? sendErr.message : "Errore invio IPC", retryAfterMs: 0 });
                    }
                }
            });

            // Release reference to large base64 string ASAP
            b64 = null;

            const meta = resp.meta || {};
            const durationMs = meta.durationMs || (Date.now() - t0);
            const usedModel = meta.usedModel || model;
            const fallbackUsed = !!meta.fallbackUsed;

            if (resp.success && resp.data) {
                return { ok: true, data: resp.data, status: meta.status || 200, usedModel, fallbackUsed, durationMs };
            }

            const aborted = !!resp.aborted || !!(signal && signal.aborted);
            const status = resp.status || 0;
            const errMsg = resp.error || "Errore proxy trascrizione";
            const retryAfterMs = Number(resp.retryAfterMs) || parseRetryAfterMs(null, errMsg);
            return {
                ok: false,
                kind: classifyGroqError(status, errMsg, aborted),
                status,
                retryAfterMs,
                error: errMsg,
                usedModel,
                fallbackUsed,
                durationMs
            };
        }

        // Direct fetch (for chrome-extension:// pages such as offline_player.html or Node test environments)
        let usedModel = model;
        let fallbackUsed = false;

        async function execDirectFetch(targetModel) {
            const formData = new FormData();
            formData.append("file", wavBlob, "audio.wav");
            formData.append("model", targetModel);
            formData.append("response_format", "verbose_json");
            formData.append("language", language);
            formData.append("temperature", "0");
            formData.append("timestamp_granularities[]", "word");
            formData.append("timestamp_granularities[]", "segment");
            if (prompt) formData.append("prompt", prompt);

            return await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${cleanKey}`
                },
                body: formData,
                signal: signal || undefined
            });
        }

        try {
            let res = await execDirectFetch(usedModel);
            if (!res.ok && res.status === 400) {
                let testJson = null;
                try { testJson = await res.clone().json(); } catch (_) {}
                if (testJson && testJson.error?.message && testJson.error.message.includes("model")) {
                    usedModel = "whisper-large-v3";
                    fallbackUsed = true;
                    res = await execDirectFetch(usedModel);
                }
            }

            const durationMs = Date.now() - t0;
            if (!res.ok) {
                let errText = "";
                try {
                    const j = await res.json();
                    errText = j.error?.message || JSON.stringify(j);
                } catch (_) {
                    errText = await res.text();
                }
                const retryAfterMs = parseRetryAfterMs(res.headers, errText);
                return {
                    ok: false,
                    kind: classifyGroqError(res.status, errText, false),
                    status: res.status,
                    retryAfterMs,
                    error: errText,
                    usedModel,
                    fallbackUsed,
                    durationMs
                };
            }

            const data = await res.json();
            return { ok: true, data, status: res.status, usedModel, fallbackUsed, durationMs };
        } catch (fetchErr) {
            const aborted = (fetchErr && fetchErr.name === "AbortError") || !!(signal && signal.aborted);
            return {
                ok: false,
                kind: classifyGroqError(0, fetchErr ? fetchErr.message : "Errore di rete", aborted),
                status: 0,
                retryAfterMs: 0,
                error: fetchErr ? fetchErr.message : "Errore di rete",
                usedModel,
                fallbackUsed,
                durationMs: Date.now() - t0
            };
        }
    }

    // Legacy single-chunk helper preserved for testGroqConnection & external callers
    async function transcribeWavChunkWithGroq(wavBlob, apiKey, language = "it", prompt = "", retryCount = 0) {
        const res = await sendChunkToGroqOnce({ wavBlob, apiKey, language, prompt });
        if (res.ok) return res.data;

        if (res.kind === "RATE_LIMIT" && retryCount < 2) {
            const waitMs = res.retryAfterMs > 0 ? res.retryAfterMs : 6000;
            await new Promise(r => setTimeout(r, waitMs));
            return transcribeWavChunkWithGroq(wavBlob, apiKey, language, prompt, retryCount + 1);
        }
        if (res.kind === "ACCOUNT_BANNED") {
            throw new Error("Account Groq bannato o limitato da Groq (organization_restricted). Sostituisci questa chiave.");
        }
        if (res.kind === "AUTH_FATAL") {
            throw new Error("Chiave API Groq non valida o errata. Verifica la tua chiave su console.groq.com/keys.");
        }
        if (res.kind === "QUOTA_FATAL") {
            throw new Error("Raggiunto il limite orario del piano gratuito Groq (max 2 ore di audio all'ora, circa 7.200s). Riprova tra un'ora o usa un'altra chiave gratuita.");
        }
        if (res.kind === "PAYLOAD_FATAL") {
            throw new Error("Il blocco audio supera il limite di 25 MB di Groq.");
        }
        throw new Error(`Errore API Groq (${res.status || "Proxy"}): ${res.error}`);
    }

    // =========================================================================
    // 4. Deterministic Reassembly, Word Alignment & Integrity Verification
    // =========================================================================
    function roundTime(sec) {
        return Math.round(Number(sec) * 1000) / 1000;
    }

    function splitTextToFallbackCues(rawText, chunkStart, chunkEnd) {
        const text = String(rawText || "").trim();
        if (!text) return [];

        const rawSentences = text
            .split(/(?<=[.!?])\s+/)
            .map(s => s.trim())
            .filter(Boolean);

        const parts = [];
        for (const s of rawSentences) {
            const words = s.split(/\s+/).filter(Boolean);
            if (words.length <= 16) {
                parts.push(s);
            } else {
                for (let i = 0; i < words.length; i += 14) {
                    parts.push(words.slice(i, i + 14).join(" "));
                }
            }
        }
        if (parts.length === 0) return [];

        const totalWeight = parts.reduce((acc, p) => acc + Math.max(1, p.length), 0);
        const totalDur = Math.max(0.1, chunkEnd - chunkStart);
        let cursor = chunkStart;

        return parts.map((part, idx) => {
            const frac = Math.max(1, part.length) / totalWeight;
            const segStart = roundTime(cursor);
            const rawEnd = idx === parts.length - 1 ? chunkEnd : Math.min(chunkEnd, cursor + totalDur * frac);
            const segEnd = roundTime(Math.max(segStart + 0.04, rawEnd));
            cursor = segEnd;
            return {
                start: segStart,
                end: segEnd,
                text: part,
                words: interpolateWordTimestamps(part, segStart, segEnd)
            };
        });
    }

    function clampWordsIntoCue(words, cueStart, cueEnd) {
        if (!Array.isArray(words) || words.length === 0) return [];
        const span = Math.max(0.04, cueEnd - cueStart);
        let prevWEnd = cueStart;

        return words.map((w, idx) => {
            let ws = Math.max(cueStart, Math.min(cueEnd - 0.01, Number(w.start)));
            let we = Math.max(ws + 0.01, Math.min(cueEnd, Number(w.end)));
            if (isNaN(ws) || isNaN(we)) {
                const slice = span / words.length;
                ws = cueStart + idx * slice;
                we = cueStart + (idx + 1) * slice;
            }
            if (ws < prevWEnd) {
                ws = Math.min(cueEnd - 0.01, prevWEnd);
                we = Math.max(ws + 0.01, Math.min(cueEnd, we));
            }
            prevWEnd = we;
            return {
                text: w.text,
                start: roundTime(ws),
                end: roundTime(we)
            };
        });
    }

    function assembleCuesFromChunkResults(resultsArray, totalDuration, chunkEventsMap = null) {
        const allCues = [];
        let allWordsCount = 0;
        const alerts = [];
        let prevCueEnd = 0;

        for (let i = 0; i < resultsArray.length; i++) {
            const entry = resultsArray[i];
            if (!entry || !entry.result) continue;

            const chunk = entry.chunk;
            const result = entry.result;
            const chunkStart = chunk.startTimeSec;
            const chunkEnd = chunk.endTimeSec;
            const chunkDur = Math.max(0.05, chunk.durationSec);
            const events = (chunkEventsMap && chunkEventsMap.get(i)) || [];
            const chunkCues = [];

            if (Array.isArray(result.segments) && result.segments.length > 0) {
                const clampedSegs = [];

                for (const seg of result.segments) {
                    const segText = seg && seg.text ? String(seg.text).trim() : "";
                    if (!segText) continue;

                    const rawRelStart = Number(seg.start);
                    const rawRelEnd = Number(seg.end);
                    if (isNaN(rawRelStart) || rawRelStart >= chunkDur - 0.02) {
                        events.push("CLAMPED_HALLUCINATED_TAIL");
                        continue;
                    }

                    const relStart = Math.max(0, Math.min(chunkDur - 0.04, rawRelStart));
                    const safeRawEnd = isNaN(rawRelEnd) ? relStart + 0.5 : rawRelEnd;
                    if (safeRawEnd > chunkDur + 0.05) {
                        events.push("CLAMPED_SEG_END");
                    }
                    const relEnd = Math.max(Math.min(chunkDur, relStart + 0.04), Math.min(chunkDur, safeRawEnd));

                    let ownWords = [];
                    if (Array.isArray(seg.words) && seg.words.length > 0) {
                        ownWords = seg.words
                            .map(w => {
                                const wText = w && w.word ? String(w.word).trim() : (w && w.text ? String(w.text).trim() : "");
                                if (!wText) return null;
                                const rws = Math.max(relStart, Math.min(relEnd, Number(w.start) || relStart));
                                const rwe = Math.max(rws + 0.01, Math.min(relEnd, Number(w.end) || rws + 0.01));
                                return {
                                    text: wText,
                                    start: roundTime(chunkStart + rws),
                                    end: roundTime(chunkStart + rwe)
                                };
                            })
                            .filter(Boolean);
                    }

                    clampedSegs.push({
                        relStart,
                        relEnd,
                        text: segText,
                        ownWords,
                        assignedTopWords: []
                    });
                }

                clampedSegs.sort((a, b) => a.relStart - b.relStart || a.relEnd - b.relEnd);

                // 1-to-1 assignment of top-level result.words (eliminates ±0.2s boundary duplicates)
                const needsTopWords = clampedSegs.some(s => s.ownWords.length === 0) && Array.isArray(result.words) && result.words.length > 0;
                if (needsTopWords) {
                    const topWords = result.words
                        .map(w => {
                            const wText = w && w.word ? String(w.word).trim() : (w && w.text ? String(w.text).trim() : "");
                            if (!wText) return null;
                            const rawWs = Number(w.start);
                            if (isNaN(rawWs) || rawWs >= chunkDur - 0.01) return null;
                            const rws = Math.max(0, Math.min(chunkDur - 0.01, rawWs));
                            const rwe = Math.max(rws + 0.01, Math.min(chunkDur, Number(w.end) || rws + 0.01));
                            return { text: wText, relStart: rws, relEnd: rwe };
                        })
                        .filter(Boolean)
                        .sort((a, b) => a.relStart - b.relStart || a.relEnd - b.relEnd);

                    for (const w of topWords) {
                        const wMid = (w.relStart + w.relEnd) / 2;
                        let targetSeg = null;

                        for (const s of clampedSegs) {
                            if (wMid >= s.relStart && wMid <= s.relEnd) {
                                targetSeg = s;
                                break;
                            }
                        }
                        if (!targetSeg) {
                            let bestDist = Infinity;
                            for (const s of clampedSegs) {
                                const dist = wMid < s.relStart ? (s.relStart - wMid) : (wMid > s.relEnd ? (wMid - s.relEnd) : 0);
                                if (dist <= 0.6 && dist < bestDist) {
                                    bestDist = dist;
                                    targetSeg = s;
                                }
                            }
                        }

                        if (targetSeg && targetSeg.ownWords.length === 0) {
                            targetSeg.assignedTopWords.push({
                                text: w.text,
                                start: roundTime(chunkStart + w.relStart),
                                end: roundTime(chunkStart + w.relEnd)
                            });
                        }
                    }
                }

                for (const s of clampedSegs) {
                    let absStart = roundTime(chunkStart + s.relStart);
                    let absEnd = roundTime(chunkStart + s.relEnd);
                    let words = s.ownWords;

                    if (words.length === 0 && s.assignedTopWords.length > 0) {
                        words = s.assignedTopWords;
                        const firstWStart = words[0].start;
                        const lastWEnd = words[words.length - 1].end;
                        absStart = roundTime(Math.max(chunkStart, Math.min(absStart, firstWStart)));
                        absEnd = roundTime(Math.min(chunkEnd, Math.max(absEnd, lastWEnd)));
                    }

                    if (words.length === 0) {
                        words = interpolateWordTimestamps(s.text, absStart, absEnd);
                    }

                    chunkCues.push({
                        start: absStart,
                        end: Math.max(absStart + 0.04, Math.min(chunkEnd, absEnd)),
                        text: s.text,
                        words
                    });
                }
            }

            if (chunkCues.length === 0 && Array.isArray(result.words) && result.words.length > 0) {
                let currentWords = [];
                let sentStart = chunkStart;
                const validWords = result.words
                    .map(w => {
                        const wText = w && w.word ? String(w.word).trim() : (w && w.text ? String(w.text).trim() : "");
                        if (!wText) return null;
                        const rawWs = Number(w.start);
                        if (isNaN(rawWs) || rawWs >= chunkDur - 0.01) return null;
                        const rws = Math.max(0, Math.min(chunkDur - 0.01, rawWs));
                        const rwe = Math.max(rws + 0.01, Math.min(chunkDur, Number(w.end) || rws + 0.01));
                        return {
                            text: wText,
                            start: roundTime(chunkStart + rws),
                            end: roundTime(chunkStart + rwe)
                        };
                    })
                    .filter(Boolean);

                validWords.forEach((w, wIdx) => {
                    if (currentWords.length === 0) sentStart = w.start;
                    currentWords.push(w);

                    const isEndPunct = /[.!?]$/.test(w.text);
                    if (isEndPunct || currentWords.length >= 10 || wIdx === validWords.length - 1) {
                        chunkCues.push({
                            start: sentStart,
                            end: Math.max(sentStart + 0.04, w.end),
                            text: currentWords.map(x => x.text).join(" "),
                            words: [...currentWords]
                        });
                        currentWords = [];
                    }
                });
            }

            if (chunkCues.length === 0 && result.text && String(result.text).trim()) {
                events.push("DEGRADED_CHUNK_TEXT_ONLY");
                alerts.push(`Chunk ${i}: risposta degradata (solo text senza segments/words), applicata distribuzione proporzionale.`);
                const fallbackCues = splitTextToFallbackCues(result.text, chunkStart, chunkEnd);
                chunkCues.push(...fallbackCues);
            } else if (chunkCues.length === 0 && chunk.rmsEnergy > 0.015) {
                events.push("EMPTY_TRANSCRIPT_ON_AUDIBLE_AUDIO");
                alerts.push(`Chunk ${i}: trascrizione vuota su audio con energia rilevante (rms=${chunk.rmsEnergy.toFixed(4)}).`);
            }

            // Sort ONLY within this chunk, then enforce strict cross-chunk monotonicity
            chunkCues.sort((a, b) => a.start - b.start || a.end - b.end);

            let emittedForChunk = 0;
            for (const cue of chunkCues) {
                let cStart = roundTime(Math.max(chunkStart, Math.min(chunkEnd - 0.02, cue.start)));
                let cEnd = roundTime(Math.min(chunkEnd, Math.max(cStart + 0.04, cue.end)));

                if (cStart < prevCueEnd) {
                    cStart = roundTime(Math.min(chunkEnd - 0.02, prevCueEnd));
                    cEnd = roundTime(Math.min(chunkEnd, Math.max(cStart + 0.04, cEnd)));
                }

                // If previous cue touched chunkEnd and squeezed this cue, trim previous cue slightly if safe
                if (allCues.length > 0 && cStart < allCues[allCues.length - 1].end) {
                    const prev = allCues[allCues.length - 1];
                    if (prev.end - prev.start > 0.08) {
                        prev.end = roundTime(Math.max(prev.start + 0.04, cStart));
                        prev.words = clampWordsIntoCue(prev.words, prev.start, prev.end);
                    } else {
                        cStart = prev.end;
                        cEnd = roundTime(Math.max(cStart + 0.04, cEnd));
                    }
                }

                const finalWords = clampWordsIntoCue(cue.words, cStart, cEnd);
                allWordsCount += finalWords.length;
                allCues.push({
                    start: cStart,
                    end: cEnd,
                    text: cue.text,
                    words: finalWords
                });
                prevCueEnd = Math.max(prevCueEnd, cEnd);
                emittedForChunk++;
            }

            entry.cuesEmitted = emittedForChunk;
        }

        const integrity = verifyTranscriptIntegrity(allCues, resultsArray.map(r => r && r.chunk).filter(Boolean), totalDuration);
        if (!integrity.valid) {
            alerts.push(...integrity.anomalies);
        }

        return { cues: allCues, allWordsCount, alerts, integrity };
    }

    function verifyTranscriptIntegrity(cues, chunks = [], totalDuration = 0) {
        const anomalies = [];
        if (!Array.isArray(cues)) {
            return { valid: false, anomalies: ["Cues array non valido"] };
        }

        const maxDuration = totalDuration > 0 ? totalDuration : (chunks.length > 0 ? chunks[chunks.length - 1].endTimeSec : Infinity);

        for (let i = 0; i < cues.length; i++) {
            const c = cues[i];
            if (typeof c.start !== "number" || typeof c.end !== "number" || isNaN(c.start) || isNaN(c.end)) {
                anomalies.push(`Cue #${i}: timestamp NaN`);
                continue;
            }
            if (c.start < -0.001 || c.end > maxDuration + 0.5) {
                anomalies.push(`Cue #${i}: fuori bounds [${c.start}, ${c.end}] vs duration=${maxDuration}`);
            }
            if (c.end < c.start) {
                anomalies.push(`Cue #${i}: end < start (${c.end} < ${c.start})`);
            }
            if (i > 0) {
                const prev = cues[i - 1];
                if (c.start < prev.start - 0.001) {
                    anomalies.push(`Cue #${i}: ordine non monotono (${c.start} < ${prev.start})`);
                }
                if (c.start < prev.end - 0.001) {
                    anomalies.push(`Cue #${i}: overlap con cue #${i - 1} (${c.start} < ${prev.end})`);
                }
                const gap = c.start - prev.end;
                if (gap > 20 && chunks.length > 0) {
                    const mid = (prev.end + c.start) / 2;
                    const spanningChunk = chunks.find(ch => mid >= ch.startTimeSec && mid <= ch.endTimeSec);
                    if (spanningChunk && spanningChunk.rmsEnergy > 0.015) {
                        anomalies.push(`Buco temporale di ${gap.toFixed(1)}s tra ${prev.end}s e ${c.start}s su audio parlato (chunk ${spanningChunk.index})`);
                    }
                }
            }
            if (Array.isArray(c.words)) {
                for (let wIdx = 0; wIdx < c.words.length; wIdx++) {
                    const w = c.words[wIdx];
                    if (w.start < c.start - 0.01 || w.end > c.end + 0.01) {
                        anomalies.push(`Cue #${i} parola #${wIdx}: fuori intervallo cue`);
                        break;
                    }
                    if (wIdx > 0 && w.start < c.words[wIdx - 1].start - 0.001) {
                        anomalies.push(`Cue #${i} parola #${wIdx}: ordine parole non monotono`);
                        break;
                    }
                }
            }
        }

        return {
            valid: anomalies.length === 0,
            anomalies
        };
    }

    // =========================================================================
    // 5. N-API Agnostic Event-Driven Transcription Orchestrator
    // =========================================================================
    async function transcribeAudioTrack(audioData, onProgress = () => {}, options = {}) {
        let apiKeyRaw = options.apiKeysRaw !== undefined ? options.apiKeysRaw : getApiKey();
        if (!apiKeyRaw) {
            apiKeyRaw = await promptForGroqApiKey();
            if (!apiKeyRaw) throw new Error("Chiave API necessaria per la trascrizione vocale.");
        }

        const { slots: parsedSlots, duplicatesRemoved } = parseAndDeduplicateKeys(apiKeyRaw);
        if (parsedSlots.length === 0) {
            throw new Error("Chiave API necessaria per la trascrizione vocale.");
        }

        // Cancel any lingering previous transcription run before starting a fresh one
        if (activeRun && !activeRun.aborted) {
            abort();
        }

        const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const controller = typeof AbortController !== "undefined" ? new AbortController() : { signal: { aborted: false, addEventListener() {}, removeEventListener() {} }, abort() { this.signal.aborted = true; } };
        const run = { runId, controller, aborted: false };
        activeRun = run;
        lastRunWarnings = [];

        const runStartMs = Date.now();
        const { pcmData, sampleRate, duration } = audioData;
        const chunks = slicePcmTo16kWavChunks(pcmData, sampleRate, options.chunkDurationSec ?? 180, options);
        const totalChunks = chunks.length;

        if (totalChunks === 0) {
            activeRun = null;
            return [];
        }

        const numKeys = parsedSlots.length;
        const staggerMs = options.staggerMs ?? 350;
        const minSlotIntervalMs = options.minSlotIntervalMs ?? 3200;
        const baseRateLimitBackoffMs = options.baseRateLimitBackoffMs ?? 4500;
        const transientBackoffMs = options.transientBackoffMs ?? 1500;
        const maxRateLimitsPerSlot = options.maxRateLimitsPerSlot ?? 6;
        const maxChunkAttempts = options.maxChunkAttempts ?? Math.max(8, numKeys * 3);

        const slots = parsedSlots.map(s => ({
            slotIndex: s.slotIndex,
            name: s.name,
            key: s.key,
            masked: s.masked,
            busy: false,
            disabled: false,
            disabledReason: "",
            failureKind: "",
            friendlyReason: "",
            cooldownUntil: runStartMs + s.slotIndex * staggerMs,
            lastDispatchAt: 0,
            consecutiveRateLimits: 0,
            consecutiveTransients: 0
        }));

        const tasks = chunks.map((chunk, idx) => ({
            chunkIndex: idx,
            chunk,
            status: "PENDING",
            attempts: 0,
            lastFailedSlot: -1,
            events: []
        }));

        const resultsArray = new Array(totalChunks).fill(null);
        const chunkEventsMap = new Map();
        const traceByChunk = new Array(totalChunks).fill(null);

        let completedChunks = 0;
        let arrivalSeq = 0;
        let retriesCount = 0;
        let failoversCount = 0;
        let fallbacksCount = 0;
        let lastErrorMessage = "";

        const inFlight = new Map(); // chunkIndex -> Promise

        function buildActiveWarningsList() {
            return slots
                .filter(s => s.disabled)
                .map(s => ({
                    slotNumber: s.slotIndex + 1,
                    slotName: s.name || `Chiave ${s.slotIndex + 1}`,
                    maskedKey: s.masked,
                    kind: s.failureKind || "TRANSIENT",
                    reason: s.friendlyReason || formatFriendlySlotReason(s.failureKind, s.disabledReason)
                }));
        }

        function emitProgress() {
            const pct = Math.round((completedChunks / totalChunks) * 100);
            const activeCount = slots.filter(s => !s.disabled).length;
            const warnings = buildActiveWarningsList();
            lastRunWarnings = warnings;
            onProgress({
                stage: "transcribing",
                percent: pct,
                detail: `Trascrizione parallela (${activeCount}/${numKeys} API attive): completati ${completedChunks}/${totalChunks} blocchi...`,
                warnings
            });
        }

        function pickReadySlot(task, now) {
            let preferred = null;
            let fallback = null;
            for (const s of slots) {
                if (s.disabled || s.busy || s.cooldownUntil > now) continue;
                if (s.slotIndex !== task.lastFailedSlot) {
                    if (!preferred || s.lastDispatchAt < preferred.lastDispatchAt) {
                        preferred = s;
                    }
                } else if (!fallback || s.lastDispatchAt < fallback.lastDispatchAt) {
                    fallback = s;
                }
            }
            return preferred || fallback;
        }

        function launchTaskOnSlot(task, slot) {
            const dispatchTime = Date.now();
            slot.busy = true;
            slot.lastDispatchAt = dispatchTime;
            slot.cooldownUntil = dispatchTime + minSlotIntervalMs;
            task.status = "IN_FLIGHT";
            task.attempts++;

            const requestId = `${runId}_c${task.chunkIndex}_a${task.attempts}`;
            emitProgress();

            const p = sendChunkToGroqOnce({
                wavBlob: task.chunk.blob,
                apiKey: slot.key,
                language: options.language || "it",
                prompt: options.prompt || "",
                model: options.model || "whisper-large-v3-turbo",
                signal: controller.signal,
                runId,
                requestId,
                chunkIndex: task.chunkIndex,
                slotIndex: slot.slotIndex,
                customTransport: options.transport || null
            }).then((res) => {
                slot.busy = false;
                inFlight.delete(task.chunkIndex);

                if (run.aborted || res.kind === "ABORTED") {
                    task.status = "PENDING";
                    return;
                }

                if (res.ok) {
                    slot.consecutiveRateLimits = 0;
                    slot.consecutiveTransients = 0;
                    if (res.fallbackUsed) fallbacksCount++;

                    const arrivalOrder = ++arrivalSeq;
                    resultsArray[task.chunkIndex] = {
                        chunk: task.chunk,
                        result: res.data,
                        meta: {
                            apiSlotIndex: slot.slotIndex,
                            maskedKey: slot.masked,
                            usedModel: res.usedModel,
                            fallbackUsed: res.fallbackUsed,
                            durationMs: res.durationMs,
                            arrivalOrder
                        }
                    };
                    traceByChunk[task.chunkIndex] = {
                        chunkIndex: task.chunkIndex,
                        apiSlotIndex: slot.slotIndex + 1,
                        maskedKey: slot.masked,
                        startSec: roundTime(task.chunk.startTimeSec),
                        endSec: roundTime(task.chunk.endTimeSec),
                        byteSize: task.chunk.byteSize,
                        httpStatus: res.status || 200,
                        attempts: task.attempts,
                        usedModel: res.usedModel,
                        fallbackUsed: !!res.fallbackUsed,
                        sentAtOffsetMs: dispatchTime - runStartMs,
                        latencyMs: res.durationMs,
                        arrivalOrder,
                        reassemblyOrder: task.chunkIndex + 1,
                        cuesEmitted: 0,
                        events: [...task.events]
                    };
                    task.status = "DONE";
                    completedChunks++;
                    emitProgress();
                    return;
                }

                // Failure path: handle per-slot cooldown/disabling and re-queue chunk immediately
                lastErrorMessage = `${slot.masked}: ${res.error}`;
                if (res.kind === "RATE_LIMIT") {
                    retriesCount++;
                    slot.consecutiveRateLimits++;
                    const backoff = res.retryAfterMs > 0
                        ? res.retryAfterMs
                        : Math.min(15000, Math.round(baseRateLimitBackoffMs * Math.pow(1.4, slot.consecutiveRateLimits - 1)));
                    slot.cooldownUntil = Date.now() + backoff;
                    task.events.push(`429@${slot.masked}(wait=${backoff}ms)`);

                    if (slot.consecutiveRateLimits >= maxRateLimitsPerSlot) {
                        slot.disabled = true;
                        slot.failureKind = "RATE_LIMIT";
                        slot.disabledReason = `Troppi 429 (${res.error})`;
                        slot.friendlyReason = formatFriendlySlotReason("RATE_LIMIT", res.error);
                        task.events.push(`SLOT_DISABLED@${slot.masked}`);
                    }
                    if (numKeys > 1) failoversCount++;
                    task.lastFailedSlot = slot.slotIndex;
                    task.status = "PENDING";
                    emitProgress();
                } else if (res.kind === "ACCOUNT_BANNED" || res.kind === "AUTH_FATAL" || res.kind === "QUOTA_FATAL") {
                    slot.disabled = true;
                    slot.failureKind = res.kind;
                    slot.disabledReason = res.error;
                    slot.friendlyReason = formatFriendlySlotReason(res.kind, res.error);
                    task.events.push(`${res.kind}@${slot.masked}`);
                    if (numKeys > 1) failoversCount++;
                    task.lastFailedSlot = slot.slotIndex;
                    task.status = "PENDING";
                    emitProgress();
                } else if (res.kind === "CONTEXT_INVALIDATED") {
                    task.events.push(`CONTEXT_INVALIDATED@${slot.masked}`);
                    task.status = "FATAL";
                    run.fatalError = new Error("Extension context invalidated");
                } else if (res.kind === "PAYLOAD_FATAL") {
                    task.events.push(`PAYLOAD_413@${slot.masked}`);
                    task.status = "FATAL";
                    run.fatalError = new Error("Il blocco audio supera il limite di 25 MB di Groq.");
                } else {
                    retriesCount++;
                    slot.consecutiveTransients++;
                    slot.cooldownUntil = Date.now() + transientBackoffMs;
                    task.events.push(`TRANSIENT(${res.status || 0})@${slot.masked}`);
                    if (slot.consecutiveTransients >= 4) {
                        slot.disabled = true;
                        slot.failureKind = "TRANSIENT";
                        slot.disabledReason = `Errori ripetuti (${res.error})`;
                        slot.friendlyReason = formatFriendlySlotReason("TRANSIENT", res.error);
                        task.events.push(`SLOT_DISABLED@${slot.masked}`);
                    }
                    if (numKeys > 1) failoversCount++;
                    task.lastFailedSlot = slot.slotIndex;
                    task.status = "PENDING";
                    emitProgress();
                }
            });

            inFlight.set(task.chunkIndex, p);
        }

        try {
            while (completedChunks < totalChunks) {
                if (run.aborted) {
                    throw new Error("Trascrizione annullata dall'utente.");
                }
                if (run.fatalError) {
                    throw run.fatalError;
                }

                const now = Date.now();
                let dispatchedAny = false;

                for (const task of tasks) {
                    if (task.status !== "PENDING") continue;
                    if (task.attempts >= maxChunkAttempts) {
                        throw new Error(`Impossibile completare il blocco ${task.chunkIndex + 1}/${totalChunks} dopo ${task.attempts} tentativi. Dettaglio: ${lastErrorMessage || "Quota/Rate limit"}`);
                    }
                    const readySlot = pickReadySlot(task, now);
                    if (!readySlot) continue;
                    launchTaskOnSlot(task, readySlot);
                    dispatchedAny = true;
                }

                if (completedChunks >= totalChunks) break;
                if (dispatchedAny) continue;

                const healthySlots = slots.filter(s => !s.disabled);
                if (healthySlots.length === 0 && inFlight.size === 0) {
                    const summary = slots.map(s => `${s.masked}: ${s.disabledReason || "disattivato"}`).join("; ");
                    throw new Error(`Trascrizione non completata (${completedChunks}/${totalChunks} blocchi elaborati). Nessuna chiave API utilizzabile rimasta. Dettaglio: ${summary}`);
                }

                // Wait for next task completion or earliest slot cooldown expiry (interrupted immediately by abort)
                const waiters = [...inFlight.values()];
                let minCooldownWait = Infinity;
                for (const s of healthySlots) {
                    if (!s.busy) {
                        const rem = Math.max(5, s.cooldownUntil - Date.now());
                        if (rem < minCooldownWait) minCooldownWait = rem;
                    }
                }

                let cooldownTimer = null;
                if (minCooldownWait < Infinity) {
                    waiters.push(new Promise(resolve => {
                        cooldownTimer = setTimeout(resolve, minCooldownWait);
                    }));
                }

                let abortListener = null;
                waiters.push(new Promise(resolve => {
                    if (controller.signal.aborted) return resolve();
                    abortListener = resolve;
                    controller.signal.addEventListener("abort", abortListener, { once: true });
                }));

                await Promise.race(waiters);
                if (cooldownTimer) clearTimeout(cooldownTimer);
                if (abortListener) controller.signal.removeEventListener("abort", abortListener);
            }

            if (run.aborted) {
                throw new Error("Trascrizione annullata dall'utente.");
            }

            for (let i = 0; i < totalChunks; i++) {
                if (traceByChunk[i]) {
                    chunkEventsMap.set(i, traceByChunk[i].events);
                }
            }

            const { cues, allWordsCount, alerts, integrity } = assembleCuesFromChunkResults(resultsArray, duration, chunkEventsMap);
            if (duplicatesRemoved > 0) {
                alerts.unshift(`Rilevate e rimosse ${duplicatesRemoved} chiavi API duplicate dal pool.`);
            }

            for (let i = 0; i < totalChunks; i++) {
                if (traceByChunk[i] && resultsArray[i]) {
                    traceByChunk[i].cuesEmitted = resultsArray[i].cuesEmitted || 0;
                    traceByChunk[i].events = chunkEventsMap.get(i) ? [...chunkEventsMap.get(i)] : [];
                }
            }

            lastDebugReport = {
                runId,
                numApiSlots: numKeys,
                duplicatesRemoved,
                totalChunks,
                durationSec: roundTime(duration),
                elapsedMs: Date.now() - runStartMs,
                allWordsCount,
                cuesCount: cues.length,
                fallbacksCount,
                retriesCount,
                failoversCount,
                anomalies: integrity.anomalies,
                alerts,
                chunksTrace: traceByChunk.filter(Boolean)
            };

            if (isDebugMode()) {
                console.groupCollapsed(`[AITranscriber Debug] Run ${runId} • ${numKeys} API • ${totalChunks} chunk • ${cues.length} frasi • ${lastDebugReport.elapsedMs}ms`);
                console.log("Summary:", {
                    numApiSlots: lastDebugReport.numApiSlots,
                    duplicatesRemoved: lastDebugReport.duplicatesRemoved,
                    totalChunks: lastDebugReport.totalChunks,
                    durationSec: lastDebugReport.durationSec,
                    elapsedMs: lastDebugReport.elapsedMs,
                    retriesCount: lastDebugReport.retriesCount,
                    failoversCount: lastDebugReport.failoversCount,
                    fallbacksCount: lastDebugReport.fallbacksCount,
                    anomaliesCount: lastDebugReport.anomalies.length
                });
                if (typeof console.table === "function") {
                    console.table(lastDebugReport.chunksTrace.map(t => ({
                        chunk: t.chunkIndex,
                        slot: t.maskedKey,
                        range: `${t.startSec}s->${t.endSec}s`,
                        bytes: t.byteSize,
                        http: t.httpStatus,
                        tries: t.attempts,
                        model: t.usedModel,
                        latencyMs: t.latencyMs,
                        arrived: t.arrivalOrder,
                        order: t.reassemblyOrder,
                        cues: t.cuesEmitted,
                        events: t.events.join(",")
                    })));
                }
                if (alerts.length > 0) {
                    console.warn("[AITranscriber Debug Alerts]", alerts);
                }
                console.groupEnd();
            }

            lastRunWarnings = buildActiveWarningsList();

            onProgress({
                stage: "complete",
                percent: 100,
                detail: `Trascrizione completata in parallelo: ${allWordsCount} parole riconosciute!`,
                warnings: lastRunWarnings
            });

            return cues;
        } finally {
            lastRunWarnings = buildActiveWarningsList();
            if (activeRun && activeRun.runId === runId) {
                activeRun = null;
            }
        }
    }

    // =========================================================================
    // 6. Word Timestamps Helper & Spotify Lyrics Formatting
    // =========================================================================
    function interpolateWordTimestamps(sentenceText, startTime, endTime) {
        if (!sentenceText) return [];
        const words = sentenceText.trim().split(/\s+/).filter(Boolean);
        if (words.length === 0) return [];
        const duration = Math.max(0.04, endTime - startTime);
        const wordDur = duration / words.length;

        return words.map((w, idx) => ({
            text: w,
            start: roundTime(startTime + idx * wordDur),
            end: roundTime(startTime + (idx + 1) * wordDur)
        }));
    }

    function ensureWordTimestamps(cue) {
        if (cue.words && Array.isArray(cue.words) && cue.words.length > 0) {
            return cue.words;
        }
        cue.words = interpolateWordTimestamps(cue.text, cue.start, cue.end);
        return cue.words;
    }

    function formatTime(seconds) {
        if (isNaN(seconds) || seconds < 0) return "00:00";
        const totalSecs = Math.floor(seconds);
        const h = Math.floor(totalSecs / 3600);
        const m = Math.floor((totalSecs % 3600) / 60);
        const s = totalSecs % 60;
        if (h > 0) {
            return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
        }
        return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    }

    // Test Groq API Key connectivity with a 1-second sample to immediately verify in Groq Cloud console
    async function testGroqConnection(apiKey) {
        const cleanKey = (apiKey || "").trim();
        if (!cleanKey) {
            return { success: false, error: "Inserisci prima la tua chiave API (inizia per gsk_...)." };
        }
        if (!cleanKey.startsWith("gsk_")) {
            return { success: false, error: "La chiave API deve iniziare con 'gsk_' (copiata da console.groq.com/keys)." };
        }

        try {
            const sampleRate = 16000;
            const silence = new Float32Array(sampleRate);
            const testBlob = encodePcmSliceToWavBlob(silence, sampleRate);
            const result = await transcribeWavChunkWithGroq(testBlob, cleanKey, "it", "Test PoliMi Enhancer");
            return { success: true, result };
        } catch (err) {
            return { success: false, error: err.message || "Errore sconosciuto durante il test" };
        }
    }

    function getLastRunWarnings() {
        return [...lastRunWarnings];
    }

    // Prompt user for their Groq API Key
    function promptForGroqApiKey() {
        return new Promise((resolve) => {
            let debugChecked = isDebugMode();
            const overlay = document.createElement("div");
            overlay.className = "webex-helper-modal-overlay";
            overlay.innerHTML = `
                <div class="webex-helper-modal" style="width: 530px; max-width: 92vw;">
                    <div class="webex-helper-modal-header">
                        <span class="webex-helper-modal-title" style="display: inline-flex; align-items: center; gap: 8px;">
                            <span>🔑 Configurazione AI Whisper Speech-to-Text</span>
                            <span style="font-size: 10px; font-weight: 700; color: #38bdf8; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 9999px; padding: 1px 7px;">v2.0.15</span>
                        </span>
                        <button class="webex-helper-close-btn" id="modal-groq-close">✕</button>
                    </div>
                    <p style="font-size: 12px; color: #94a3b8; margin-bottom: 10px; line-height: 1.5;">
                        Per trascrivere l'intera lezione parola per parola con il modello vocale <b>Whisper-large-v3-turbo</b>, inserisci una chiave API di <a href="https://console.groq.com/keys" target="_blank" style="color: #38bdf8; text-decoration: underline;">Groq (100% Gratuita)</a>:
                    </p>
                    
                    <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.28); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 11.5px; color: #cbd5e1; line-height: 1.5;">
                        <b style="color: #34d399; font-size: 12px;">📊 Limiti del Piano Gratuito Groq (Free Tier):</b>
                        <ul style="margin: 4px 0 0 16px; padding: 0;">
                            <li><b>Volume Audio:</b> Circa <b>2 ore di lezione all'ora</b> (7.200 secondi/ora) e fino a ~8 ore/giorno (~2.000 richieste). Ideale per studiare 1-2 lezioni al giorno gratis!</li>
                            <li><b>Limite Dimensione:</b> Max <b>25 MB</b> per singola richiesta (l'estensione gestisce questo limite in automatico, spezzando l'audio in blocchi compatti da 3 minuti).</li>
                            <li><b>Rate Limits (RPM):</b> Max <b>20 richieste al minuto</b> (l'estensione gestisce code e pause automatiche per non sforare mai).</li>
                        </ul>
                    </div>

                    <div style="background: rgba(56, 189, 248, 0.08); border: 1px solid rgba(56, 189, 248, 0.25); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 11.5px; color: #cbd5e1;">
                        💡 <b>MOLTIPLICA LA VELOCITÀ (Novità!):</b> Inserisci più chiavi API create con <b>ACCOUNT GOOGLE DIVERSI</b>. L'algoritmo suddividerà il carico tra di esse inviando i blocchi in parallelo (es. 3 chiavi = trascrizione 3 volte più veloce!). Inserire più chiavi dello stesso account NON serve a nulla.
                        <br>Vai su <a href="https://console.groq.com/keys" target="_blank" style="color: #38bdf8; font-weight: 700;">console.groq.com/keys</a> per generarle.
                    </div>

                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-size: 11.5px; font-weight: 700; color: #94a3b8; text-transform: uppercase;">CHIAVI API GROQ (Max 10)</span>
                        <button id="modal-groq-add-key" style="background: rgba(56,189,248,0.2); border: 1px solid rgba(56,189,248,0.4); color: #38bdf8; border-radius: 4px; padding: 2px 8px; cursor: pointer; font-size: 14px; font-weight: bold;">+</button>
                    </div>
                    <div id="modal-groq-keys-container" style="max-height: 180px; overflow-y: auto; margin-bottom: 10px; display: flex; flex-direction: column; gap: 6px;">
                        <!-- Inputs added dynamically -->
                    </div>

                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 9px 12px; margin-bottom: 10px;">
                        <div style="display: flex; flex-direction: column; gap: 2px;">
                            <span style="font-size: 12px; font-weight: 600; color: #e2e8f0;">🐞 Modalità Debug Pipeline (Log Locali)</span>
                            <span style="font-size: 11px; color: #94a3b8; line-height: 1.35;">Mostra tabella chunk, slot API, retry/failover e check timestamp in Console (solo locale)</span>
                        </div>
                        <button type="button" id="modal-groq-debug-switch" role="switch" aria-checked="${debugChecked ? "true" : "false"}" style="position: relative; flex-shrink: 0; width: 44px; height: 24px; border-radius: 9999px; border: 1px solid ${debugChecked ? "#38bdf8" : "rgba(255,255,255,0.2)"}; background: ${debugChecked ? "#0284c7" : "#1e293b"}; cursor: pointer; padding: 0; transition: background 0.2s ease, border-color 0.2s ease; display: inline-flex; align-items: center;">
                            <span id="modal-groq-debug-knob" style="position: absolute; left: ${debugChecked ? "22px" : "2px"}; width: 18px; height: 18px; border-radius: 50%; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.4); transition: left 0.2s ease;"></span>
                        </button>
                    </div>
                    
                    <div style="display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 8px;">
                        <button class="webex-subtitles-action-btn" id="modal-groq-cancel">Annulla</button>
                        <button class="webex-subtitles-action-btn active" id="modal-groq-save" style="background: #0284c7; color: #fff; font-weight: 700;">Salva</button>
                    </div>
                </div>
            `;
            document.body.appendChild(overlay);

            const keysContainer = overlay.querySelector("#modal-groq-keys-container");
            const addKeyBtn = overlay.querySelector("#modal-groq-add-key");
            const debugSwitch = overlay.querySelector("#modal-groq-debug-switch");
            const debugKnob = overlay.querySelector("#modal-groq-debug-knob");

            function syncDebugSwitchUI(state) {
                if (!debugSwitch || !debugKnob) return;
                debugSwitch.setAttribute("aria-checked", state ? "true" : "false");
                debugSwitch.style.background = state ? "#0284c7" : "#1e293b";
                debugSwitch.style.borderColor = state ? "#38bdf8" : "rgba(255,255,255,0.2)";
                debugKnob.style.left = state ? "22px" : "2px";
            }

            if (debugSwitch) {
                debugSwitch.onclick = () => {
                    debugChecked = setDebugMode(!isDebugMode());
                    syncDebugSwitchUI(debugChecked);
                };
            }

            let keysArray = [];
            const rawStored = getApiKey();
            if (rawStored.startsWith("[")) {
                try {
                    keysArray = JSON.parse(rawStored);
                } catch (_) {}
            } else if (rawStored) {
                keysArray = rawStored.split(",").map((k, i) => ({ name: `Chiave ${i + 1}`, key: k.trim() })).filter(k => k.key);
            }
            if (keysArray.length === 0) keysArray.push({ name: "Chiave 1", key: "" });

            function renderKeys() {
                keysContainer.replaceChildren();
                keysArray.forEach((obj, idx) => {
                    const row = document.createElement("div");
                    row.style.display = "flex";
                    row.style.gap = "8px";
                    row.style.alignItems = "center";
                    row.style.background = "rgba(255,255,255,0.03)";
                    row.style.padding = "8px";
                    row.style.borderRadius = "8px";
                    row.style.border = "1px solid rgba(255,255,255,0.05)";

                    const nameInput = document.createElement("input");
                    nameInput.type = "text";
                    nameInput.value = obj.name;
                    nameInput.placeholder = "Nome (es. Mario Rossi)";
                    nameInput.style.width = "140px";
                    nameInput.style.padding = "8px";
                    nameInput.style.background = "rgba(0,0,0,0.3)";
                    nameInput.style.border = "1px solid rgba(255,255,255,0.1)";
                    nameInput.style.borderRadius = "6px";
                    nameInput.style.color = "#fff";
                    nameInput.style.fontSize = "12px";
                    nameInput.style.outline = "none";
                    nameInput.oninput = (e) => { obj.name = e.target.value; };
                    row.appendChild(nameInput);

                    const keyInput = document.createElement("input");
                    keyInput.type = "password";
                    keyInput.value = obj.key;
                    keyInput.placeholder = "gsk_...";
                    keyInput.style.flex = "1";
                    keyInput.style.padding = "8px";
                    keyInput.style.background = "rgba(0,0,0,0.35)";
                    keyInput.style.border = "1px solid rgba(255,255,255,0.18)";
                    keyInput.style.borderRadius = "6px";
                    keyInput.style.color = "#fff";
                    keyInput.style.fontFamily = "monospace";
                    keyInput.style.fontSize = "12px";
                    keyInput.style.outline = "none";
                    keyInput.oninput = (e) => { obj.key = e.target.value; };
                    row.appendChild(keyInput);

                    const eyeBtn = document.createElement("button");
                    eyeBtn.textContent = "👁️";
                    eyeBtn.style.background = "transparent";
                    eyeBtn.style.border = "none";
                    eyeBtn.style.color = "#94a3b8";
                    eyeBtn.style.cursor = "pointer";
                    eyeBtn.style.fontSize = "14px";
                    eyeBtn.onclick = () => {
                        if (keyInput.type === "password") {
                            keyInput.type = "text";
                            eyeBtn.style.opacity = "0.5";
                        } else {
                            keyInput.type = "password";
                            eyeBtn.style.opacity = "1";
                        }
                    };
                    row.appendChild(eyeBtn);

                    const testBtnSingle = document.createElement("button");
                    testBtnSingle.textContent = "🧪 Test";
                    testBtnSingle.style.background = "rgba(56, 189, 248, 0.15)";
                    testBtnSingle.style.border = "1px solid rgba(56, 189, 248, 0.35)";
                    testBtnSingle.style.color = "#38bdf8";
                    testBtnSingle.style.borderRadius = "6px";
                    testBtnSingle.style.padding = "6px 10px";
                    testBtnSingle.style.fontSize = "11px";
                    testBtnSingle.style.fontWeight = "bold";
                    testBtnSingle.style.cursor = "pointer";
                    testBtnSingle.onclick = async () => {
                        const k = obj.key.trim();
                        if (!k) { alert("Inserisci una chiave prima di testarla!"); return; }
                        testBtnSingle.disabled = true;
                        testBtnSingle.textContent = "⏳...";
                        const res = await testGroqConnection(k);
                        testBtnSingle.disabled = false;
                        if (res.success) {
                            testBtnSingle.textContent = "✅ OK";
                            testBtnSingle.style.background = "rgba(16, 185, 129, 0.15)";
                            testBtnSingle.style.borderColor = "rgba(16, 185, 129, 0.4)";
                            testBtnSingle.style.color = "#34d399";
                        } else {
                            testBtnSingle.textContent = "❌ Fallito";
                            testBtnSingle.style.background = "rgba(239, 68, 68, 0.15)";
                            testBtnSingle.style.borderColor = "rgba(239, 68, 68, 0.4)";
                            testBtnSingle.style.color = "#ef4444";
                            alert("Errore test: " + res.error);
                        }
                    };
                    row.appendChild(testBtnSingle);

                    const delBtn = document.createElement("button");
                    delBtn.textContent = "🗑️";
                    delBtn.style.background = "transparent";
                    delBtn.style.border = "none";
                    delBtn.style.color = "#ef4444";
                    delBtn.style.fontSize = "14px";
                    delBtn.style.cursor = "pointer";
                    delBtn.style.padding = "4px";
                    delBtn.onclick = () => {
                        keysArray.splice(idx, 1);
                        if (keysArray.length === 0) keysArray.push({ name: "Chiave 1", key: "" });
                        renderKeys();
                    };
                    row.appendChild(delBtn);

                    keysContainer.appendChild(row);
                });
                addKeyBtn.style.opacity = keysArray.length >= 10 ? "0.5" : "1";
                addKeyBtn.style.pointerEvents = keysArray.length >= 10 ? "none" : "auto";
            }
            renderKeys();

            addKeyBtn.onclick = () => {
                if (keysArray.length < 10) {
                    keysArray.push({ name: `Chiave ${keysArray.length + 1}`, key: "" });
                    renderKeys();
                }
            };

            overlay.querySelector("#modal-groq-close").onclick = () => { overlay.remove(); resolve(null); };
            overlay.querySelector("#modal-groq-cancel").onclick = () => { overlay.remove(); resolve(null); };

            overlay.querySelector("#modal-groq-save").onclick = () => {
                const validKeys = keysArray.filter(k => k.key.trim() !== "");
                if (validKeys.length > 0) {
                    const finalStr = JSON.stringify(validKeys);
                    setApiKey(finalStr);
                    overlay.remove();
                    resolve(finalStr);
                } else {
                    alert("Inserisci almeno una chiave API valida!");
                }
            };
        });
    }

    return {
        getApiKey,
        setApiKey,
        testGroqConnection,
        promptForGroqApiKey,
        extractAudioTrackFromUrl,
        transcribeAudioTrack,
        ensureWordTimestamps,
        formatTime,
        abort,
        isDebugMode,
        setDebugMode,
        getLastDebugReport,
        getLastRunWarnings,
        _internals: {
            slicePcmTo16kWavChunks,
            parseAndDeduplicateKeys,
            verifyTranscriptIntegrity,
            assembleCuesFromChunkResults,
            maskApiKey,
            parseRetryAfterMs,
            classifyGroqError
        }
    };
})();

// Export for module or background script
if (typeof module !== "undefined" && module.exports) {
    module.exports = AITranscriber;
}
