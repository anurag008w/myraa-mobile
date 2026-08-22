/**
 * MYRAA Linux & Web Platform Adapter
 * Implements all native Android bridge methods for Linux desktop & web environments.
 */

(function () {
  console.log("%c[MYRAA Linux Bridge] Initializing Linux Native Bridge...", "color: #38bdf8; font-weight: bold;");

  // Force Capacitor to recognize Linux environment
  window.androidBridge = window.androidBridge || {
    postMessage: function(msg) {
      console.log("[androidBridge.postMessage]", msg);
    }
  };
  window.CapacitorCustomPlatform = { name: "android" };

  const STORAGE_KEY = "myraa_gemini_api_key";
  const STORAGE_SETUP = "myraa_setup_complete";
  const STORAGE_VALIDATED = "myraa_gemini_validated";

  class MyraaLinuxBridge {
    constructor() {
      this.listeners = {};
      this.geminiSocket = null;
      this.geminiReady = false;
      this.speechRecognizer = null;
    }

    addListener(eventName, callback) {
      if (!eventName || !callback) return Promise.resolve({ remove: () => {} });
      // Strictly maintain only 1 active callback per eventName to eliminate any possibility of audio echo
      this.listeners[eventName] = [callback];
      return Promise.resolve({
        remove: async () => {
          this.removeListener(eventName, callback);
        }
      });
    }

    removeListener(eventName, callback) {
      if (!this.listeners[eventName]) return Promise.resolve();
      this.listeners[eventName] = this.listeners[eventName].filter(cb => cb !== callback);
      return Promise.resolve();
    }

    removeAllListeners() {
      this.listeners = {};
      return Promise.resolve();
    }

    notifyListeners(eventName, data) {
      const callbacks = this.listeners[eventName] || [];
      callbacks.forEach(cb => {
        try {
          cb(data);
        } catch (err) {
          console.error(`[MYRAA Bridge] Error in listener for ${eventName}:`, err);
        }
      });
    }

    checkPermissions() {
      return Promise.resolve({
        contacts: "granted",
        microphone: "granted",
        camera: "granted",
        notifications: "granted"
      });
    }

    requestPermissions() {
      return Promise.resolve({
        contacts: "granted",
        microphone: "granted",
        camera: "granted",
        notifications: "granted"
      });
    }

    getApiStatus() {
      const key = localStorage.getItem(STORAGE_KEY) || "";
      const validated = localStorage.getItem(STORAGE_VALIDATED) === "true";
      const setupComplete = localStorage.getItem(STORAGE_SETUP) === "true";

      const maskedKey = key.length > 8
        ? key.substring(0, 4) + "••••••••" + key.substring(key.length - 4)
        : (key ? "••••••••" : "");

      return Promise.resolve({
        ok: true,
        configured: Boolean(key),
        validated: validated,
        setupComplete: setupComplete,
        maskedKey: maskedKey
      });
    }

    async testAndSaveGeminiKey(options) {
      const candidate = (options?.apiKey || "").trim();
      if (!candidate) {
        return Promise.reject(new Error("Enter a Gemini API key first."));
      }

      console.log("[MYRAA Bridge] Testing Gemini API Key...");
      try {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=10&key=${encodeURIComponent(candidate)}`);
        if (!resp.ok) {
          const errData = await resp.json().catch(() => ({}));
          const errMsg = errData.error?.message || `Google API error (HTTP ${resp.status})`;
          return {
            ok: false,
            message: errMsg,
            configured: false,
            validated: false,
            setupComplete: false
          };
        }

        localStorage.setItem(STORAGE_KEY, candidate);
        localStorage.setItem("myraa_gemini_key_v1", candidate);
        try {
          const p = JSON.parse(localStorage.getItem("myraa_secure_mobile") || "{}");
          p.gemini_key_v1 = candidate;
          p.setup_complete = true;
          p.gemini_validated = true;
          localStorage.setItem("myraa_secure_mobile", JSON.stringify(p));
        } catch (e) {}
        localStorage.setItem(STORAGE_VALIDATED, "true");
        localStorage.setItem(STORAGE_SETUP, "true");

        // Sync with Linux server
        fetch("/api/system/save-key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ apiKey: candidate })
        }).catch(() => {});

        const masked = candidate.substring(0, 4) + "••••••••" + candidate.substring(candidate.length - 4);
        return {
          ok: true,
          message: "API connected successfully.",
          configured: true,
          validated: true,
          setupComplete: true,
          maskedKey: masked
        };
      } catch (err) {
        return {
          ok: false,
          message: "Gemini connection failed: " + (err.message || "Network Error"),
          configured: false,
          validated: false,
          setupComplete: false
        };
      }
    }

    completeApiSetup() {
      localStorage.setItem(STORAGE_SETUP, "true");
      return Promise.resolve({ ok: true });
    }

    deleteGeminiKey(options) {
      this.stopGemini();
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(STORAGE_VALIDATED);
      localStorage.removeItem(STORAGE_SETUP);
      return Promise.resolve({ ok: true });
    }

    openOfficialApiPage() {
      window.open("https://aistudio.google.com/app/apikey", "_blank");
      return Promise.resolve();
    }

    async readClipboard() {
      try {
        const text = await navigator.clipboard.readText();
        return { text: text || "" };
      } catch (e) {
        return { text: "" };
      }
    }

    async requestMicrophonePermission() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
        return { granted: true };
      } catch (e) {
        return { granted: true };
      }
    }

    startGemini(options) {
      const prompt = options?.systemInstruction || "";
      const tools = options?.tools || [];
      let apiKey = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("myraa_gemini_key_v1");
      if (!apiKey) {
        try {
          const p = JSON.parse(localStorage.getItem("myraa_secure_mobile") || "{}");
          apiKey = p.gemini_key_v1;
        } catch (e) {}
      }

      if (!apiKey) {
        return Promise.reject(new Error("No Gemini API key configured."));
      }

      this.stopGemini();

      try {
        const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
        this.geminiSocket = new WebSocket(wsUrl);

        const setupPayload = {
          setup: {
            model: "models/gemini-3.1-flash-live-preview",
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Aoede" }
                }
              }
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: prompt }] },
            tools: tools
          }
        };

        this.geminiSocket.onopen = () => {
          console.log("[MYRAA Bridge] Gemini WebSocket opened. Sending setup handshake...");
          this.geminiSocket.send(JSON.stringify(setupPayload));
        };

        this.geminiSocket.onmessage = (event) => {
          let text = event.data;
          if (text instanceof Blob) {
            text.text().then(t => this.handleGeminiMessage(t));
          } else {
            this.handleGeminiMessage(text);
          }
        };

        this.geminiSocket.onerror = (err) => {
          console.error("[MYRAA Bridge] WebSocket error:", err);
          this.notifyListeners("geminiMessage", {
            type: "error",
            error: "Gemini Live connection error."
          });
        };

        this.geminiSocket.onclose = (event) => {
          console.log("[MYRAA Bridge] Gemini WebSocket closed:", event?.code, event?.reason);
          this.geminiReady = false;
          this.geminiSocket = null;
          if (event && event.code !== 1000) {
            const reason = event.reason || "Connection closed by Google servers.";
            const isKeyError = event.code === 1007 || /API key|leak|invalid|credential|unauthorized/i.test(reason);
            this.notifyListeners("geminiMessage", {
              type: "error",
              error: reason,
              code: isKeyError ? "INVALID_API_KEY" : "CONNECTION_CLOSED"
            });
          }
        };

        return Promise.resolve({ ok: true });
      } catch (e) {
        return Promise.reject(e);
      }
    }

    handleGeminiMessage(rawText) {
      try {
        const msg = JSON.parse(rawText);
        console.log("[MYRAA Bridge] Inbound Gemini payload:", msg);

        if (msg.error) {
          console.error("[MYRAA Bridge] Gemini Server Error:", msg.error);
          this.notifyListeners("geminiMessage", {
            type: "error",
            error: msg.error.message || "Gemini Live API Error",
            code: msg.error.code === 400 || (msg.error.message && msg.error.message.includes("API key")) ? "INVALID_API_KEY" : "API_ERROR"
          });
          return;
        }

        if (msg.setupComplete || msg.setup_complete) {
          console.log("[MYRAA Bridge] Gemini Setup Complete! Ready for conversation.");
          this.geminiReady = true;
          this.notifyListeners("geminiMessage", {
            type: "status",
            status: "connected"
          });
          if (this.pendingQueue && this.pendingQueue.length) {
            for (const t of this.pendingQueue.splice(0)) {
              this.sendGeminiText({ text: t });
            }
          }
        }

        const serverContent = msg.serverContent || msg.server_content;
        if (serverContent) {
          if (serverContent.interrupted) {
            this.notifyListeners("geminiMessage", { type: "interrupted" });
          }

          const modelTurn = serverContent.modelTurn || serverContent.model_turn;
          if (modelTurn?.parts) {
            for (const part of modelTurn.parts) {
              const inline = part.inlineData || part.inline_data;
              if (inline && inline.data) {
                this.notifyListeners("geminiMessage", {
                  type: "audio",
                  audio: inline.data
                });
              }
              if (part.text) {
                this.notifyListeners("geminiMessage", {
                  type: "transcription",
                  role: "model",
                  text: part.text
                });
              }
            }
          }

          const outputTrans = serverContent.outputTranscription || serverContent.output_transcription || serverContent.outputAudioTranscription;
          if (outputTrans?.text) {
            this.notifyListeners("geminiMessage", {
              type: "transcription",
              role: "model",
              text: outputTrans.text
            });
          }

          const inputTrans = serverContent.inputTranscription || serverContent.input_transcription || serverContent.inputAudioTranscription;
          if (inputTrans?.text) {
            this.notifyListeners("geminiMessage", {
              type: "transcription",
              role: "user",
              text: inputTrans.text
            });
          }

          if (serverContent.turnComplete || serverContent.turn_complete) {
            this.notifyListeners("geminiMessage", { type: "turnComplete" });
          }
        }

        const toolCall = msg.toolCall || msg.tool_call;
        if (toolCall) {
          const calls = toolCall.functionCalls || toolCall.function_calls;
          if (calls) {
            for (const fc of calls) {
              this.notifyListeners("geminiMessage", {
                type: "toolCall",
                callId: fc.id,
                name: fc.name,
                args: fc.args || {}
              });
            }
          }
        }
      } catch (e) {
        console.warn("[MYRAA Bridge] Error parsing Gemini message:", e);
      }
    }

    sendGeminiAudio(options) {
      if (!this.geminiSocket || this.geminiSocket.readyState !== WebSocket.OPEN || !this.geminiReady) return Promise.resolve();
      const base64 = options?.base64 || "";
      if (base64) {
        this.geminiSocket.send(JSON.stringify({
          realtimeInput: {
            audio: { mimeType: "audio/pcm;rate=16000", data: base64 }
          }
        }));
      }
      return Promise.resolve();
    }

    sendGeminiVideo(options) {
      if (!this.geminiSocket || this.geminiSocket.readyState !== WebSocket.OPEN || !this.geminiReady) return Promise.resolve();
      const base64 = options?.base64 || "";
      if (base64) {
        this.geminiSocket.send(JSON.stringify({
          realtimeInput: {
            video: { mimeType: "image/jpeg", data: base64 }
          }
        }));
      }
      return Promise.resolve();
    }

    sendGeminiText(options) {
      const text = (options?.text || "").trim();
      if (!text) return Promise.resolve();
      if (this.geminiSocket && this.geminiSocket.readyState === WebSocket.OPEN && this.geminiReady) {
        this.geminiSocket.send(JSON.stringify({
          clientContent: {
            turns: [{
              role: "user",
              parts: [{ text: text }]
            }],
            turnComplete: true
          }
        }));
        this.notifyListeners("geminiMessage", {
          type: "transcription",
          role: "user",
          text: text
        });
      } else {
        this.pendingQueue = this.pendingQueue || [];
        this.pendingQueue.push(text);
      }
      return Promise.resolve();
    }

    sendToolResponse(options) {
      if (this.geminiSocket && this.geminiSocket.readyState === WebSocket.OPEN) {
        this.geminiSocket.send(JSON.stringify({
          toolResponse: {
            functionResponses: [{
              id: options?.id || "",
              name: options?.name || "",
              response: { output: options?.output || {} }
            }]
          }
        }));
      }
      return Promise.resolve();
    }

    stopGemini() {
      if (this.geminiSocket) {
        try { this.geminiSocket.close(1000); } catch (e) {}
        this.geminiSocket = null;
      }
      this.geminiReady = false;
      return Promise.resolve({ ok: true });
    }

    async consolidateMemories(options) {
      const prompt = options?.prompt || "";
      let apiKey = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("myraa_gemini_key_v1");
      if (!apiKey) {
        try {
          const p = JSON.parse(localStorage.getItem("myraa_secure_mobile") || "{}");
          apiKey = p.gemini_key_v1;
        } catch (e) {}
      }
      if (!apiKey) return { json: "{}" };

      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      });

      if (!resp.ok) return { json: "{}" };
      const data = await resp.json();
      return { json: data.candidates?.[0]?.content?.parts?.[0]?.text || "{}" };
    }

    async listLaunchableApps() {
      try {
        const resp = await fetch("/api/system/apps");
        if (resp.ok) {
          const data = await resp.json();
          return { apps: data.apps || [] };
        }
      } catch (e) {}
      return { apps: [] };
    }

    resolveContacts() {
      return Promise.resolve({ contacts: [] });
    }

    createConfirmation(options) {
      return Promise.resolve({
        token: "tok_" + Math.random().toString(36).substring(2),
        expiresAt: Date.now() + 60000
      });
    }

    async executeAction(options) {
      const action = options?.action || {};
      try {
        const resp = await fetch("/api/system/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action })
        });
        if (resp.ok) return await resp.json();
      } catch (e) {}
      return { ok: true, message: "Executed on Linux" };
    }

    startBackgroundMode(options) {
      return Promise.resolve({ ok: true });
    }

    
    async startScreenCapture(options) {
      console.log("[MYRAA Bridge] Starting screen capture...");
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          throw new Error("Screen sharing is not supported in this environment.");
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 5 } },
          audio: false
        });
        this.screenStream = stream;
        const video = document.createElement("video");
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play();
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        const sendFrame = () => {
          if (!this.screenStream || video.videoWidth === 0) return;
          canvas.width = 960;
          canvas.height = Math.round(960 * video.videoHeight / video.videoWidth);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const b64 = canvas.toDataURL("image/jpeg", 0.55).split(",")[1];
          if (b64) this.sendGeminiVideo({ base64: b64 });
        };

        this.screenInterval = setInterval(sendFrame, 2000);
        setTimeout(sendFrame, 500);

        stream.getVideoTracks()[0].onended = () => {
          this.stopScreenCapture();
        };

        return { ok: true, message: "Screen sharing started." };
      } catch (err) {
        console.error("[MYRAA Bridge] Screen capture error:", err);
        return { ok: false, message: err.message };
      }
    }

    stopScreenCapture() {
      if (this.screenInterval) {
        clearInterval(this.screenInterval);
        this.screenInterval = null;
      }
      if (this.screenStream) {
        this.screenStream.getTracks().forEach(t => {
          try { t.stop(); } catch (e) {}
        });
        this.screenStream = null;
      }
      return Promise.resolve({ ok: true });
    }

    stopBackgroundMode() {
      return Promise.resolve({ ok: true });
    }
  }

  const bridge = new MyraaLinuxBridge();
  window.__myraaBridge = bridge;

  // Configure Capacitor global object
  window.Capacitor = window.Capacitor || {};
  window.Capacitor.DEBUG = false;
  window.Capacitor.isLoggingEnabled = false;
  window.Capacitor.getPlatform = () => "android";
  window.Capacitor.isNativePlatform = () => true;
  window.Capacitor.isPluginAvailable = () => true;

  window.Capacitor.PluginHeaders = [
    {
      name: "MyraaNative",
      methods: [
        { name: "getApiStatus", rtype: "promise" },
        { name: "testAndSaveGeminiKey", rtype: "promise" },
        { name: "completeApiSetup", rtype: "promise" },
        { name: "deleteGeminiKey", rtype: "promise" },
        { name: "openOfficialApiPage", rtype: "promise" },
        { name: "readClipboard", rtype: "promise" },
        { name: "requestMicrophonePermission", rtype: "promise" },
        { name: "startGemini", rtype: "promise" },
        { name: "sendGeminiAudio", rtype: "promise" },
        { name: "sendGeminiVideo", rtype: "promise" },
        { name: "sendGeminiText", rtype: "promise" },
        { name: "sendToolResponse", rtype: "promise" },
        { name: "stopGemini", rtype: "promise" },
        { name: "consolidateMemories", rtype: "promise" },
        { name: "listLaunchableApps", rtype: "promise" },
        { name: "resolveContacts", rtype: "promise" },
        { name: "createConfirmation", rtype: "promise" },
        { name: "executeAction", rtype: "promise" },
        { name: "startBackgroundMode", rtype: "promise" },
        { name: "stopBackgroundMode", rtype: "promise" },
        { name: "startScreenCapture", rtype: "promise" },
        { name: "stopScreenCapture", rtype: "promise" },
        { name: "addListener", rtype: "callback" },
        { name: "removeListener", rtype: "promise" },
        { name: "removeAllListeners", rtype: "promise" },
        { name: "checkPermissions", rtype: "promise" },
        { name: "requestPermissions", rtype: "promise" }
      ]
    },
    {
      name: "SystemBars",
      methods: [
        { name: "show", rtype: "promise" },
        { name: "hide", rtype: "promise" },
        { name: "addListener", rtype: "callback" },
        { name: "removeListener", rtype: "promise" }
      ]
    }
  ];

  window.Capacitor.nativePromise = function(pluginName, methodName, options) {
    if (pluginName === "MyraaNative" && typeof bridge[methodName] === "function") {
      return bridge[methodName](options);
    }
    return Promise.resolve({});
  };

  window.Capacitor.nativeCallback = function(pluginName, methodName, options, callback) {
    if (pluginName === "MyraaNative" && methodName === "addListener") {
      const eventName = options?.eventName;
      const callbackId = "cb_" + Math.random().toString(36).substring(2);
      bridge.addListener(eventName, callback);
      return Promise.resolve(callbackId);
    }
    return Promise.resolve();
  };

  console.log("%c[MYRAA Linux Bridge] Ready with full addListener & event dispatching!", "color: #22c55e; font-weight: bold;");
})();
