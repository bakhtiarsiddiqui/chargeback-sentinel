import AVFoundation
import AppKit

// One serial decoder owns Whisper and the sample-rate converter. Bound the
// handoff to avoid queuing minutes of ambient sound behind a slow inference.
final class MicrophoneStream {
    private let conversion: AVAudioConverter
    private let mono: AVAudioFormat
    private let decoder: Decoder
    private let queue: DispatchQueue
    private let lock = NSLock()
    private var generation: Int?
    private let room = DispatchSemaphore(value: 4)
    private var detector = Endpointer()
    var onClip: ((Int, Result<String, Error>) -> Void)?

    init(input: AVAudioFormat, decoder: Decoder, queue: DispatchQueue) throws {
        guard input.sampleRate >= 8000, input.channelCount > 0, input.commonFormat == .pcmFormatFloat32,
              !input.isInterleaved,
              let format = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
              let converter = AVAudioConverter(from: input, to: format) else { throw ListeningError.device }
        mono = format
        conversion = converter
        self.decoder = decoder
        self.queue = queue
    }

    func enable(_ id: Int?) {
        lock.lock()
        generation = id
        if id != nil {
            queue.async { self.detector = Endpointer(); self.conversion.reset() }
        }
        lock.unlock()
    }

    func receive(_ input: AVAudioPCMBuffer) {
        guard lock.try() else { return }
        let id = generation
        lock.unlock()
        guard let id, input.frameLength > 0, room.wait(timeout: .now()) == .success else { return }
        guard let copy = AVAudioPCMBuffer(pcmFormat: input.format, frameCapacity: input.frameLength),
              let dst = copy.floatChannelData, let src = input.floatChannelData else {
            room.signal()
            return
        }
        copy.frameLength = input.frameLength
        for i in 0..<Int(input.format.channelCount) {
            dst[i].update(from: src[i], count: Int(input.frameLength))
        }
        queue.async { [self] in
            defer { room.signal() }
            lock.lock()
            let accept = generation == id
            lock.unlock()
            guard accept else { return }
            do {
                let count = AVAudioFrameCount(ceil(Double(copy.frameLength) * 16000 / copy.format.sampleRate)) + 64
                guard let result = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: count) else { throw ListeningError.device }
                var error: NSError?
                var spent = false
                let status = conversion.convert(to: result, error: &error) { _, state in
                    if spent { state.pointee = .noDataNow; return nil }
                    spent = true
                    state.pointee = .haveData
                    return copy
                }
                guard status != .error, let channel = result.floatChannelData?[0] else { throw ListeningError.device }
                let samples = Array(UnsafeBufferPointer(start: channel, count: Int(result.frameLength)))
                guard let clip = detector.push(samples) else { return }
                lock.lock()
                let valid = generation == id
                if valid { generation = nil }
                lock.unlock()
                guard valid else { return }
                onClip?(id, .success(try decoder.decode(clip)))
            } catch { onClip?(id, .failure(error)) }
        }
    }
}

enum VoiceState: String {
    case off = "Mic off", loading = "Starting…", armed = "Hey Tom", asking = "Listening…", speaking = "Speaking"
}

final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    private let queue = DispatchQueue(label: "tom.local.speech", qos: .userInitiated)
    private var turn = 0
    private var gate = WakeGate()
    private var engine: AVAudioEngine?
    private var stream: MicrophoneStream?
    private var route: NSObjectProtocol?
    private var speaker = AVSpeechSynthesizer()
    private var utterance: AVSpeechUtterance?
    private var awaiting = false
    private(set) var enabled = false
    var changed: (VoiceState, String?) -> Void = { _, _ in }
    var request: (String) -> String? = { _ in nil }

    override init() {
        super.init()
        speaker.delegate = self
    }

    func start() {
        stop()
        enabled = true
        changed(.loading, nil)
        let id = turn
        AVCaptureDevice.requestAccess(for: .audio) { [weak self] allowed in
            DispatchQueue.main.async {
                guard let self, self.turn == id else { return }
                guard allowed else {
                    self.stop("Microphone blocked. Allow Tom under System Settings → Privacy & Security → Microphone.")
                    return
                }
                guard let url = Bundle.main.url(forResource: "tom", withExtension: "bin") else {
                    self.stop("Speech model missing. Rebuild Tom.")
                    return
                }
                self.queue.async {
                    let decoder = try? Decoder(model: url)
                    DispatchQueue.main.async {
                        guard id == self.turn else { return }
                        guard let decoder else { self.stop("Couldn’t open the speech model."); return }
                        self.attach(decoder)
                    }
                }
            }
        }
    }

    private func attach(_ decoder: Decoder) {
        let audio = AVAudioEngine()
        let input = audio.inputNode
        let format = input.outputFormat(forBus: 0)
        do {
            let stream = try MicrophoneStream(input: format, decoder: decoder, queue: queue)
            stream.onClip = { [weak self] id, result in
                DispatchQueue.main.async {
                    guard let self, id == self.turn else { return }
                    switch result {
                    case let .success(text): self.heard(text)
                    case .failure: self.stop("Listening stopped. Check your input device and try again.")
                    }
                }
            }
            self.stream = stream
            engine = audio
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak stream] buffer, _ in
                stream?.receive(buffer)
            }
            audio.prepare()
            try audio.start()
            route = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange,
                object: audio, queue: .main) { [weak self, weak audio] _ in
                guard let self, let audio, self.engine === audio else { return }
                self.stop("Audio device changed. Enable Hey Tom again when ready.")
            }
            listen()
        } catch { stop("No usable microphone. Check Sound settings and try again.") }
    }

    private func listen(followUp: Bool = false) {
        guard enabled, let stream else { return }
        turn += 1
        if followUp {
            gate.opened(at: ProcessInfo.processInfo.systemUptime)
            let id = turn
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
                guard let self, self.turn == id else { return }
                self.changed(.armed, nil)
            }
        }
        changed(followUp ? .asking : .armed, nil)
        stream.enable(turn)
    }

    private func heard(_ text: String) {
        switch gate.hear(text, at: ProcessInfo.processInfo.systemUptime) {
        case .ignore: listen()
        case .prompt: say("I’m listening.", followUp: true)
        case .stop: stop()
        case .ask(let question):
            if let answer = request(question), enabled { say(answer) }
            else { stop() }
        }
    }

    static func speech(_ text: String) -> AVSpeechUtterance {
        let speech = AVSpeechUtterance(string: text.replacingOccurrences(of: "→", with: ", then "))
        let available = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("en-") }
        speech.voice = available.first { $0.gender == .male && $0.language == "en-IN" } ??
            available.first { $0.gender == .male && $0.language == "en-US" } ??
            AVSpeechSynthesisVoice(language: "en-IN") ?? AVSpeechSynthesisVoice(language: "en-US")
        speech.rate = 0.51
        return speech
    }

    func say(_ text: String, followUp: Bool = false) {
        guard !enabled || stream != nil else { return }
        turn += 1
        stream?.enable(nil)
        gate = WakeGate()
        utterance = nil
        speaker.stopSpeaking(at: .immediate)
        awaiting = followUp
        let next = Self.speech(text)
        utterance = next
        changed(.speaking, nil)
        speaker.speak(next)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.utterance === utterance else { return }
            self.finish()
        }
    }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.utterance === utterance else { return }
            self.finish()
        }
    }

    func silence() {
        guard utterance != nil else { return }
        awaiting = false
        utterance = nil
        speaker.stopSpeaking(at: .immediate)
        finish()
    }

    private func finish() {
        utterance = nil
        let id = turn
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self, self.turn == id else { return }
            if self.enabled { self.listen(followUp: self.awaiting) }
            else { self.changed(.off, nil) }
        }
    }

    func stop(_ error: String? = nil) {
        turn += 1
        enabled = false
        stream?.enable(nil)
        stream = nil
        if let route { NotificationCenter.default.removeObserver(route) }
        route = nil
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        engine = nil
        gate = WakeGate()
        utterance = nil
        speaker.stopSpeaking(at: .immediate)
        changed(.off, error)
    }
}
