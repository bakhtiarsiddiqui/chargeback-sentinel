import Foundation
import Accelerate

// The only state that can turn ambient transcription into a merchant request.
struct WakeGate {
    enum Event: Equatable { case ignore, prompt, ask(String), stop }
    private var until: TimeInterval?
    mutating func opened(at now: TimeInterval) { until = now + 8 }
    mutating func hear(_ phrase: String, at now: TimeInterval) -> Event {
        let text = phrase.lowercased().split { !$0.isLetter && !$0.isNumber }.joined(separator: " ")
        guard !text.isEmpty else { return .ignore }
        let addressed = ["hey tom", "hay tom"].contains { text == $0 || text.hasPrefix($0 + " ") }
        guard addressed || now < (until ?? -.infinity) else { return .ignore }
        until = nil
        let question = addressed ? String(text.dropFirst(8)) : text
        if question.isEmpty { return .prompt }
        if ["stop listening", "mute", "microphone off", "turn off the microphone"].contains(question) {
            return .stop
        }
        return .ask(question)
    }
}

// Mono 16 kHz. Measure 20 ms blocks, keep a short lead-in and cut after a
// pause. No files, no rolling history of conversations, no silent decodes.
struct Endpointer {
    private var floor: Float = 0.001
    private var pending = [Float]()
    private var lead = [Float]()
    private var clip = [Float]()
    private var loud = 0
    private var quiet = 0

    mutating func push(_ input: [Float]) -> [Float]? {
        pending.append(contentsOf: input)
        var i = 0
        while i + 320 <= pending.count {
            let block = pending[i..<(i + 320)]
            i += 320
            let rms = vDSP.rootMeanSquare(block)
            let voiced = rms > max(0.003, min(0.028, floor * 3.5))
            if clip.isEmpty && !voiced {
                floor = 0.97 * floor + 0.03 * rms
                lead.append(contentsOf: block)
                if lead.count > 4000 { lead.removeFirst(320) }
                continue
            }
            if clip.isEmpty {
                clip = lead
                lead.removeAll(keepingCapacity: true)
            }
            clip.append(contentsOf: block)
            if voiced { loud += 1; quiet = 0 } else { quiet += 1 }
            if quiet >= 32 || clip.count >= 16_000 * 15 {
                let utterance = clip
                let valid = loud >= 7
                clip = []
                quiet = 0
                loud = 0
                if valid {
                    pending.removeAll()
                    return utterance
                }
            }
        }
        pending.removeFirst(i)
        return nil
    }
}

enum ListeningError: Error { case model, recognition, device }

final class Decoder {
    private let engine: UnsafeMutableRawPointer
    init(model: URL) throws {
        guard let ptr = tom_open(model.path) else { throw ListeningError.model }
        engine = ptr
    }
    deinit { tom_close(engine) }
    func decode(_ clip: [Float]) throws -> String {
        var buffer = [CChar](repeating: 0, count: 4096)
        let length = tom_decode(engine, clip, Int32(clip.count), &buffer, 4096)
        guard length >= 0 else { throw ListeningError.recognition }
        return String(cString: buffer).trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
