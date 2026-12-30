import SwiftUI

extension Color {
    static let ink = Color(red: 25/255, green: 40/255, blue: 57/255)
    static let action = Color(red: 48/255, green: 94/255, blue: 1)
    static let lime = Color(red: 198/255, green: 240/255, blue: 118/255)
    static let secondaryInk = Color(red: 82/255, green: 104/255, blue: 128/255)
    static let wash = Color(red: 241/255, green: 245/255, blue: 250/255)
}

struct Wave: View {
    var active = false
    var body: some View {
        HStack(spacing: 2.4) {
            ForEach(0..<5, id: \.self) { i in
                Capsule().fill(i == 2 ? Color.lime : .white)
                    .frame(width: 3, height: [7, 16, 24, 13, 8][i])
            }
        }
        .frame(width: 38, height: 38)
        .background(LinearGradient(colors: [.action, Color(red: 0.11, green: 0.24, blue: 0.82)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing), in: Circle())
        .overlay(Circle().stroke(active ? Color.lime : Color.clear, lineWidth: 2))
    }
}

struct Pill: View {
    @ObservedObject var session: Session
    @State private var origin: NSPoint?
    @State private var hovering = false

    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 8) {
                Wave(active: session.voice.enabled)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Tom").font(.system(size: 14, weight: .bold))
                    Text(session.state.rawValue).font(.system(size: 10, weight: .medium))
                        .foregroundStyle(session.voice.enabled ? Color.lime : Color.white.opacity(0.8))
                }.frame(width: 59, alignment: .leading)
            }
            .frame(height: 48).contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 4).onChanged { _ in
                if origin == nil { origin = NSEvent.mouseLocation }
                session.place(origin)
            }.onEnded { _ in origin = nil; session.place(nil) })
            .onTapGesture { session.toggle() }
            .accessibilityElement(children: .ignore).accessibilityLabel("Tom, \(session.state.rawValue). Open or close chat")
            .accessibilityAddTraits(.isButton).accessibilityAction { session.toggle() }
            .help("Click to chat · Drag to move")
            Button {
                if session.state == .speaking { session.voice.silence() } else { session.mic() }
            } label: {
                Image(systemName: session.state == .speaking ? "stop.fill" : session.voice.enabled ? "mic.fill" : "mic.slash")
                    .font(.system(size: 15, weight: .semibold))
                    .frame(width: 33, height: 33)
                    .foregroundStyle(session.voice.enabled ? Color.ink : .white)
                    .background(session.voice.enabled ? Color.lime : .white.opacity(0.15), in: Circle())
            }.buttonStyle(.plain)
                .help(session.state == .speaking ? "Stop speaking" : session.voice.enabled ? "Turn off microphone" : "Enable Hey Tom on this Mac")
        }
        .padding(.leading, 7).padding(.trailing, 10).frame(height: 52)
        .foregroundStyle(.white).background(Color.ink, in: Capsule())
        .overlay(Capsule().stroke(.white.opacity(hovering ? 0.5 : 0.12), lineWidth: 1))
        .onHover { hovering = $0 }
    }
}

private struct Tool: View {
    let icon: String
    let name: String
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 14, weight: .medium))
                .frame(width: 28, height: 28).contentShape(Rectangle())
        }.buttonStyle(.plain).help(name).accessibilityLabel(name)
    }
}

struct Chat: View {
    @ObservedObject var session: Session
    private var ledger: Ledger? { session.agent?.ledger }
    private var current: Case? { session.agent?.current }
    @FocusState private var typing: Bool

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 9) {
                Wave(active: session.voice.enabled)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Tom").font(.system(size: 18, weight: .bold))
                    Text("Chargeback Sentinel").font(.system(size: 12)).foregroundStyle(Color.secondaryInk)
                }
                Spacer()
                if !session.messages.isEmpty {
                    Tool(icon: "trash", name: "Clear chat") { session.voice.silence(); session.messages = [] }
                }
                if session.endpoint != nil && ledger != nil {
                    Tool(icon: "rectangle.portrait.and.arrow.right", name: "Sign out") { session.reset() }
                }
                Tool(icon: "xmark", name: "Close chat") { session.dismiss() }
            }.padding(.horizontal, 18).padding(.vertical, 14)
            Divider()
            if let error = session.error {
                Text(error).font(.system(size: 12, weight: .medium)).foregroundStyle(.red)
                    .padding(10).frame(maxWidth: .infinity).background(.red.opacity(0.05))
            }
            if let ledger {
                context(ledger)
                transcript
                controls
            } else { signIn }
        }
        .font(.system(size: 14)).foregroundStyle(Color.ink)
        .background(.white).clipShape(RoundedRectangle(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).stroke(Color.ink.opacity(0.1)))
        .environment(\.colorScheme, .light)
        .onExitCommand { session.dismiss() }
    }

    @ViewBuilder private func context(_ ledger: Ledger) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 6) {
                Text(ledger.source.uppercased()).font(.system(size: 10, weight: .bold))
                    .padding(.horizontal, 7).padding(.vertical, 4)
                    .background(ledger.source == "live" ? Color.lime : Color.white, in: Capsule())
                Text(ledger.name).fontWeight(.semibold).lineLimit(1)
                if ledger.source == "demo" {
                    Menu {
                        ForEach(session.demos, id: \.store) { store in
                            Button(store.name) { session.reset(to: store) }
                        }
                    } label: { Image(systemName: "chevron.down") }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("Change demo store")
                }
                Spacer()
                Text(localDate(ledger.asOf) + " IST").font(.system(size: 11)).foregroundStyle(Color.secondaryInk)
            }
            if let current {
                HStack(spacing: 8) {
                    Menu {
                        ForEach(session.agent?.cases ?? []) { row in
                            Button("\(row.id) · \(row.issue.phase) · \(row.issue.amountLabel) · \(row.issue.statusLabel)") {
                                session.voice.silence()
                                session.agent?.selected = row.id
                            }
                        }
                    } label: {
                        Text(current.id).lineLimit(1).truncationMode(.middle)
                    }.menuStyle(.borderlessButton).help("Choose dispute")
                    Spacer(minLength: 0)
                    Text(current.issue.amountLabel).fontWeight(.semibold)
                    Text(current.issue.statusLabel.capitalized).font(.system(size: 11, weight: .semibold))
                        .padding(.horizontal, 8).padding(.vertical, 4).foregroundStyle(Color.action)
                        .background(Color.action.opacity(0.08), in: Capsule())
                }
                Text(current.payment.id).font(.system(size: 11, design: .monospaced)).foregroundStyle(Color.secondaryInk)
                    .lineLimit(1).textSelection(.enabled)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 18).padding(.vertical, 13).background(Color.wash)
    }

    private var transcript: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if session.messages.isEmpty {
                        VStack(alignment: .leading, spacing: 9) {
                            Text("What would you like to know?").font(.system(size: 21, weight: .bold))
                            Text("Ask about your transactions or choose a dispute above. I can explain the claim and help you prepare a response.")
                                .foregroundStyle(Color.secondaryInk).lineSpacing(3)
                            ForEach(["Summarize this week", "Why was this payment disputed?", "What evidence is missing?"], id: \.self) { prompt in
                                Button { session.send(prompt) } label: {
                                    HStack {
                                        Text(prompt).fontWeight(.medium)
                                        Spacer()
                                        Image(systemName: "arrow.up.right")
                                    }.padding(.horizontal, 13).frame(height: 39)
                                        .background(Color.action.opacity(0.055), in: RoundedRectangle(cornerRadius: 10))
                                        .foregroundStyle(Color.action)
                                }.buttonStyle(.plain)
                            }
                        }
                    }
                    ForEach(session.messages) { message in
                        VStack(alignment: .leading, spacing: 12) {
                            Text(message.question).foregroundStyle(.white).padding(11)
                                .background(Color.action, in: RoundedRectangle(cornerRadius: 14))
                                .frame(maxWidth: .infinity, alignment: .trailing)
                            HStack {
                                Text("Tom").fontWeight(.bold)
                                Spacer()
                                Tool(icon: "speaker.wave.2", name: "Read reply aloud") {
                                    session.voice.say(message.answer)
                                }
                            }
                            Text(message.answer).textSelection(.enabled).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                        }.id(message.id)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).padding(18)
            }
            .onChange(of: session.messages.last?.id) { _, id in
                if let id { proxy.scrollTo(id, anchor: .bottom) }
            }
            .onAppear { if let id = session.messages.last?.id { proxy.scrollTo(id, anchor: .bottom) } }
        }
    }

    private var controls: some View {
        VStack(spacing: 11) {
            HStack {
                TextField("Ask Tom a question", text: $session.draft).textFieldStyle(.plain)
                    .focused($typing).onSubmit { session.send(session.draft) }
                Button { session.send(session.draft) } label: {
                    Image(systemName: "arrow.up").fontWeight(.bold).foregroundStyle(.white)
                        .frame(width: 32, height: 32).background(Color.action, in: Circle())
                }.buttonStyle(.plain).help("Send question")
            }.padding(.leading, 13).padding(.trailing, 7).frame(height: 47)
                .overlay(RoundedRectangle(cornerRadius: 13).stroke(typing ? Color.action : Color.ink.opacity(0.19)))
            HStack {
                Button { session.mic() } label: {
                    Label(session.voice.enabled ? "Turn mic off" : "Enable Hey Tom", systemImage: session.voice.enabled ? "mic.slash" : "mic")
                        .font(.system(size: 12, weight: .semibold)).foregroundStyle(.white)
                        .padding(.horizontal, 12).frame(height: 34).background(Color.ink, in: Capsule())
                }.buttonStyle(.plain)
                Spacer()
                if session.state == .speaking {
                    Button("Stop speaking") { session.voice.silence() }.buttonStyle(.plain).foregroundStyle(Color.action)
                } else {
                    Text(session.voice.enabled ? "Listening on this Mac" : "On-device voice · Mic off")
                        .font(.system(size: 11)).foregroundStyle(Color.secondaryInk)
                }
            }
        }.padding(.horizontal, 17).padding(.bottom, 16).padding(.top, 8)
    }

    private var signIn: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Connect your workspace").font(.system(size: 22, weight: .bold))
            Text("Read-only access to \(session.endpoint?.host ?? "") for up to 15 minutes. Use your workspace token. Keep Razorpay keys on your server.")
            SecureField("Merchant access token", text: $session.token)
                .textFieldStyle(.roundedBorder).onSubmit { session.connect() }
            Button(session.syncing ? "Loading…" : "Connect") { session.connect() }
                .buttonStyle(.borderedProminent).tint(Color.action).disabled(session.syncing || session.token.isEmpty)
            Spacer()
        }.padding(20)
    }
}
