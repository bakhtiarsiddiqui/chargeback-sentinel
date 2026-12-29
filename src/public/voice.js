// Web Speech is half-duplex. Keep each new recognizer separate so cancelled
// callbacks can never turn a microphone back on or answer in the wrong case.
export function startConversation(
  { state, ask, error, transcript, exchange, idle },
  { realtime = false, handsFree = false, background = false } = {},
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
  const active = () => !closed;
  const standby = background ? "Background mic on" : "Hey Tom on";
  let track,
    earlyEnds = 0;
  let promptedUntil = 0;
  const timeout = handsFree
    ? undefined
    : setTimeout(() => stop("Call ended after five minutes."), 300000);
  function stop(note) {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearTimeout(restart);
    clearTimeout(guard);
    recognition?.abort();
    if (utterance) window.speechSynthesis?.cancel();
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
  function speak(text, wakeReply = false) {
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
      restart = setTimeout(() => listen(wakeReply), 250);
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
  function listen(awaitingQuestion = false) {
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
    function prompt() {
      promptedUntil = Date.now() + 8000;
      state("Ask now");
      clearTimeout(guard);
      guard = setTimeout(() => {
        if (current()) state(standby);
      }, 8000);
    }
    mic.onstart = () => {
      if (!current()) return;
      if (awaitingQuestion) prompt();
      else state(handsFree ? standby : "Listening…");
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
      // An unavailable recognizer must not spin up a new capture loop.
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
            if (!background) return prompt();
            // Give an audible cue when the merchant cannot see "Ask now".
            promptedUntil = 0;
            clearTimeout(guard);
            recognition = null;
            mic.abort();
            return speak("I’m listening.", true);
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
      if (handsFree && !idle()) return state(standby);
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
      if (background) {
        if (track?.readyState !== "live")
          return stop("Background microphone disconnected.");
        mic.start(track);
      } else mic.start();
    } catch {
      stop("Cannot start the microphone. Try text instead.");
    }
  }
  async function startBackground() {
    if (
      !(window.SpeechRecognition || window.webkitSpeechRecognition) ||
      !window.speechSynthesis ||
      !window.SpeechSynthesisUtterance ||
      !navigator.mediaDevices?.getUserMedia
    )
      return stop(
        "This browser does not support background voice. Try desktop Chrome.",
      );
    state("Starting microphone…");
    try {
      // Retain the same consented capture track through speech-service restarts.
      // Abort recognition during each reply so Tom cannot wake himself.
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active()) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = input;
      track = stream.getAudioTracks()[0];
      if (!track) return stop("No working microphone found.");
      track.onended = () => stop("Background microphone disconnected.");
      listen();
    } catch (e) {
      stop(
        e.name === "NotAllowedError"
          ? "Microphone access was denied. Allow it in your browser to use voice."
          : "Background microphone unavailable. Try foreground voice.",
      );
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
    if (!active()) return;
    if (realtime) connect();
    else if (handsFree && background) startBackground();
    else listen();
  });
  return { stop, interrupt };
}
