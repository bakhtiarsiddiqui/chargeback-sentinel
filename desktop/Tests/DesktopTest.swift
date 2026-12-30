import AVFoundation
import AppKit

// A separate build exercises real AppKit, the sample-rate converter, VAD,
// local model and speech renderer without ever requesting microphone access.
@MainActor enum DesktopTest {
    static let root = URL(fileURLWithPath: CommandLine.arguments[1])
    static let renderer = AVSpeechSynthesizer()

    static func check(_ condition: Bool, _ label: String) {
        guard condition else { print("FAIL \(label)"); exit(1) }
        print("PASS \(label)")
    }

    static func capture(_ panel: NSPanel, _ name: String) throws {
        let view = panel.contentView!
        view.layoutSubtreeIfNeeded()
        let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: rep)
        try rep.representation(using: .png, properties: [:])!.write(to: root.appendingPathComponent(name + ".png"))
    }

    static func run(_ app: Desktop) {
        setbuf(stdout, nil)
        let session = app.session!
        check(!session.voice.enabled && !app.chat.isVisible && app.pill.isVisible, "mic off, floating control only")
        check(app.pill.level == .floating && !app.pill.hidesOnDeactivate && app.pill.collectionBehavior.contains([.canJoinAllSpaces, .fullScreenAuxiliary]), "floating panel configuration")
        let saved = app.pill.frame
        let mouse = NSEvent.mouseLocation
        app.move(NSPoint(x: mouse.x + 80, y: mouse.y - 60))
        app.move(nil)
        check(saved != app.pill.frame && app.pill.screen!.visibleFrame.contains(app.pill.frame), "drag and clamp")
        app.recenter()
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            let click = NSEvent.mouseEvent(with: type, location: NSPoint(x: 48, y: 25), modifierFlags: [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: app.pill.windowNumber, context: nil,
                eventNumber: 1, clickCount: 1, pressure: 1)!
            app.pill.sendEvent(click)
        }
        check(app.chat.isVisible && app.chat.canBecomeKey && !app.chat.frame.intersects(app.pill.frame), "chat opens beside control")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            do {
                try capture(app.pill, "pill")
                try capture(app.chat, "chat")
                app.toggleChat()
                guard var agent = session.agent else { exit(1) }
                check(session.demos.count == 9 && agent.current?.id == "CB-1003", "fixture scope")
                let week = agent.answer("Give me this week's transaction summary")
                let month = agent.answer("What about this month?")
                print(week, month)
                check(week.contains("1 payment,") && week.contains("2,499") && week.contains("0 new chargebacks"), "Monday IST boundary")
                check(month.contains("22 payments") && month.contains("42,073") && month.contains("3,899") &&
                      month.contains("3 new chargebacks") && month.contains("1 still open for ₹899"), "captured, refunds, retrieval excluded")
                check(agent.answer("last month").contains("0 payments"), "empty period")
                check(agent.answer("why").contains("did not arrive"), "reported reason")
                check(agent.answer("what evidence").contains("Proof of delivery"), "missing evidence")
                check(agent.answer("how do I contest").contains("Contest & upload"), "open case steps")
                check(agent.answer("DP-1003-2").contains("under review") && agent.answer("what next").contains("Monitor"), "follow-up context")
                check(agent.answer("submit my dispute").contains("read-only"), "no mutations")
                check(agent.answer("CB-9999").contains("couldn’t match"), "unknown ID")
                check(agent.answer("CB-10030").contains("couldn’t match"), "partial IDs rejected")
                check(agent.answer("which payments were flagged as charge backs").contains("3 chargebacks"), "flagged payments")
                check(agent.answer("what should I do next for this case").contains("CB-1003"), "next step keeps selected case")
                check(agent.answer("how do I receive a payout").contains("cannot confirm"), "no payout promise")
                check(tryValidOrigin(), "private HTTPS origin only")
                var gate = WakeGate()
                check(gate.hear("she said hey Tom list cases", at: 0) == .ignore &&
                      gate.hear("Hey Tommy", at: 0) == .ignore, "unaddressed speech")
                gate.opened(at: 1)
                check(gate.hear("last week", at: 2) == .ask("last week") &&
                      gate.hear("last week", at: 3) == .ignore, "one follow-up")
                gate.opened(at: 4)
                check(gate.hear("last week", at: 13) == .ignore, "prompt expiry")
                var vad = Endpointer()
                check(vad.push([Float](repeating: 0, count: 320_000)) == nil, "silence ignored")
                let decoder = try Decoder(model: Bundle.main.url(forResource: "tom", withExtension: "bin")!)
                let checks = ["prompt", "42,073", "2,499", "Proof of delivery", "stop", "ignore", "did not arrive"]
                for (index, expected) in checks.enumerated() {
                    let text = try recognize(root.appendingPathComponent("test\(index + 1).wav"), decoder)
                    print("Clip \(index + 1) → \(text)")
                    let result: String
                    switch gate.hear(text, at: 20) {
                    case .prompt: result = "prompt"
                    case .stop: result = "stop"
                    case .ignore: result = "ignore"
                    case .ask(let q): result = session.voice.request(q) ?? ""
                    }
                    check(result.contains(expected), "audio \(index + 1) → \(expected)")
                }
                check(!app.chat.isVisible && session.messages.count == 4, "voice leaves transcript hidden")
                app.show()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    try! capture(app.chat, "reply")
                    session.reset(to: session.demos[0])
                    check(session.messages.isEmpty && session.agent?.current?.id == "CB-1001", "switch clears history")
                    app.suspend()
                    check(!app.chat.isVisible && !session.voice.enabled, "suspend")
                    render(week)
                }
            } catch { print("FAIL \(error)"); exit(1) }
        }
    }

    static func tryValidOrigin() -> Bool {
        let valid = try? Workspace.endpoint("https://merchant.example")
        return valid?.absoluteString == "https://merchant.example/api/merchant/ledger" &&
            ["http://merchant.example", "https://alice@example.org", "https://example.org/path", "https://example.org?x=1"]
                .allSatisfy { (try? Workspace.endpoint($0)) == nil }
    }

    static func recognize(_ url: URL, _ decoder: Decoder) throws -> String {
        let file = try AVAudioFile(forReading: url)
        let queue = DispatchQueue(label: "tom.test")
        let stream = try MicrophoneStream(input: file.processingFormat, decoder: decoder, queue: queue)
        var text: String?
        stream.onClip = { _, result in text = try? result.get() }
        stream.enable(1)
        let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 1024)!
        while file.framePosition < file.length {
            try file.read(into: buffer, frameCount: 1024)
            stream.receive(buffer)
            queue.sync {}
        }
        buffer.frameLength = 1024
        buffer.floatChannelData![0].update(repeating: 0, count: 1024)
        for _ in 0...Int(file.processingFormat.sampleRate / 1024) {
            stream.receive(buffer)
            queue.sync {}
        }
        return text ?? ""
    }

    static func render(_ text: String) {
        let speech = Voice.speech(text)
        print("Renderer \(speech.voice?.name ?? "system")")
        DispatchQueue.main.asyncAfter(deadline: .now() + 35) { print("FAIL speech timeout"); exit(1) }
        var frames = 0
        var peak: Float = 0
        renderer.write(speech) { buffer in
            guard let pcm = buffer as? AVAudioPCMBuffer else { return }
            if pcm.frameLength <= 1 {
                print("Speech frames \(frames), peak \(peak)")
                exit(frames > 16000 && peak > 0.01 ? 0 : 1)
            }
            frames += Int(pcm.frameLength)
            if let data = pcm.floatChannelData?[0] {
                for i in 0..<Int(pcm.frameLength) { peak = max(peak, abs(data[i])) }
            } else if let data = pcm.int16ChannelData?[0] {
                for i in 0..<Int(pcm.frameLength) { peak = max(peak, abs(Float(data[i])) / 32768) }
            }
        }
    }
}
