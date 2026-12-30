// Web Speech is half-duplex. Keep each new recognizer separate so cancelled
// callbacks can never turn a microphone back on or answer in the wrong case.
export function startConversation(
  { state, ask, error, transcript, exchange, idle },
  realtime = false,
  handsFree = false,
) {
  let closed = false,
    recognition,
    utterance,
    stream,
    connection,
    audio,
    restart,
    guard,
    silence = 0;
  const lifecycle = new AbortController();
  const options = { signal: lifecycle.signal };
  const leave = () => stop("Call ended when you left the workspace.");
  // A capturing Chrome tab can remain visible after its window loses focus.
  // Stop synchronously, then reject late permission, network and audio events.
  function active() {
    if (!closed && (document.hidden || !document.hasFocus())) leave();
    return !closed;
  }
  window.addEventListener("blur", leave, options);
  window.addEventListener("pagehide", leave, options);
  document.addEventListener("freeze", leave, options);
  document.addEventListener("visibilitychange", active, options);
  let promptedUntil = 0,
    earlyEnds = 0;
  const timeout = handsFree
    ? undefined
    : setTimeout(() => stop("Call ended after five minutes."), 300000);
  function stop(note) {
    if (closed) return;
    closed = true;
    lifecycle.abort();
    clearTimeout(timeout);
    clearTimeout(restart);
    clearTimeout(guard);
    recognition?.abort();
    if (utterance) window.speechSynthesis.cancel();
    stream?.getTracks().forEach((t) => t.stop());
    connection?.close();
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
    }
    error(note);
  }
  const interrupt = () => {
    if (!active() || !utterance) return;
    utterance = null;
    clearTimeout(guard);
    window.speechSynthesis.cancel();
    listen();
  };
  function speak(text) {
    if (!active()) return;
    if (!text) return stop("The answer is unavailable. Use text to retry.");
    state("Speaking", "", true);
    const phrase = (utterance = new SpeechSynthesisUtterance(text));
    phrase.lang = "en-IN";
    const voices = window.speechSynthesis.getVoices();
    const voice =
      voices.find((v) => v.localService && v.lang === "en-IN") ||
      voices.find((v) => v.localService && /^en[-_]/.test(v.lang));
    if (voice) phrase.voice = voice;
    phrase.onend = () => {
      if (!active() || utterance !== phrase) return;
      clearTimeout(guard);
      utterance = null;
      restart = setTimeout(listen, 250);
    };
    phrase.onerror = () => {
      if (utterance === phrase)
        stop("Speech playback failed. The answer is in chat.");
    };
    guard = setTimeout(
      () => stop("Speech timed out. You can continue by text."),
      120000,
    );
    window.speechSynthesis.speak(phrase);
  }
  function listen() {
    if (!active()) return;
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech || !window.speechSynthesis || !window.SpeechSynthesisUtterance)
      return stop(
        "Voice isn’t supported here. Use text or a browser with speech recognition and playback.",
      );
    const mic = (recognition = new Speech());
    const since = Date.now();
    mic.lang = "en-IN";
    mic.interimResults = true;
    mic.continuous = handsFree;
    const current = () => active() && recognition === mic;
    state("Starting microphone…");
    mic.onstart = () => {
      if (current()) state(handsFree ? "Hey Tom on" : "Listening…");
    };
    mic.onerror = (e) => {
      if (!current() || e.error === "no-speech") return;
      const notes = {
        "not-allowed":
          "Microphone access was denied. Allow it in your browser to use voice.",
        "audio-capture": "No working microphone found.",
        "service-not-allowed": "The browser speech service is disabled.",
        network:
          "The browser’s speech service is unreachable. Check your connection or use text.",
      };
      stop(
        notes[e.error] ||
          "Speech recognition stopped. Try again or type your question.",
      );
    };
    mic.onend = () => {
      if (!current()) return;
      recognition = null;
      earlyEnds = Date.now() - since < 1000 ? earlyEnds + 1 : 0;
      if (earlyEnds >= 3)
        return stop("Speech recognition stopped. Start Hey Tom again.");
      if (!handsFree && ++silence >= 3)
        return stop("No speech detected. Start another call when ready.");
      restart = setTimeout(listen, 350);
    };
    mic.onresult = async (e) => {
      if (!current()) return;
      const result = e.results[e.resultIndex];
      let text = result[0].transcript.trim();
      if (!text || !result.isFinal) {
        if (!handsFree) state("Listening…", text);
        return;
      }
      if (handsFree) {
        // Ignore ambient transcripts in the browser. Never pass them to chat.
        const wake = /^hey[, ]+\s*tom\b[\s.,!?…:–—-]*/i;
        if (wake.test(text)) {
          text = text.replace(wake, "").trim();
          if (!text) {
            promptedUntil = Date.now() + 8000;
            state("Ask now");
            clearTimeout(guard);
            guard = setTimeout(() => {
              if (current()) state("Hey Tom on");
            }, 8000);
            return;
          }
        } else if (Date.now() >= promptedUntil) return;
        promptedUntil = 0;
        clearTimeout(guard);
      }
      if (
        /^(hang up|end (the )?call|stop listening|goodbye tom)[.!]?$/i.test(
          text,
        )
      )
        return stop("Call ended.");
      if (handsFree && !idle()) return state("Hey Tom on");
      silence = 0;
      recognition = null;
      mic.abort();
      state("Thinking…", handsFree ? "" : text);
      try {
        speak(await ask(text, active));
      } catch {
        stop("Voice paused. Use text to continue.");
      }
    };
    try {
      mic.start();
    } catch {
      stop("Cannot start the microphone. Try text instead.");
    }
  }
  async function connect() {
    state("Connecting…");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active()) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      connection = new RTCPeerConnection();
      audio = document.createElement("audio");
      audio.autoplay = true;
      document.body.append(audio);
      connection.ontrack = (e) => {
        if (!active()) return;
        audio.srcObject = e.streams[0] || new MediaStream([e.track]);
        audio
          .play()
          .catch(() => stop("Audio playback is blocked by your browser."));
      };
      stream.getTracks().forEach((t) => connection.addTrack(t, stream));
      connection.onconnectionstatechange = () => {
        if (
          ["failed", "disconnected", "closed"].includes(
            connection.connectionState,
          )
        )
          stop("Voice disconnected.");
      };
      const channel = connection.createDataChannel("oai-events");
      channel.onclose = () => stop("Voice disconnected.");
      channel.onmessage = (e) => {
        if (!active()) return;
        const event = JSON.parse(e.data);
        if (event.type === "session.created") {
          clearTimeout(guard);
          state("Live · speak now");
        }
        if (event.type === "input_audio_buffer.speech_started")
          state("Listening…");
        if (event.type === "response.output_audio_transcript.delta")
          state("Speaking");
        if (
          event.type === "response.output_audio_transcript.done" &&
          event.transcript
        ) {
          transcript(event.transcript);
          state("Live · speak now");
        }
        if (event.type === "error" || event.response?.status === "failed")
          stop("Realtime session failed. Try browser voice or text.");
      };
      guard = setTimeout(() => stop("Voice connection timed out."), 25000);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      if (!active()) return;
      const result = await exchange(offer.sdp);
      if (active())
        await connection.setRemoteDescription({
          type: "answer",
          sdp: result.sdp,
        });
    } catch {
      stop(
        "Realtime voice unavailable. Check microphone permission or use browser voice.",
      );
    }
  }
  queueMicrotask(() => {
    if (active()) realtime ? connect() : listen();
  });
  return { stop, interrupt };
}
