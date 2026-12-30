import SwiftUI

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum Workspace {
    // Only an explicitly configured private build can send a token. Never
    // accept an arbitrary URL pasted into chat or returned by a server.
    static func endpoint(_ origin: String) throws -> URL {
        guard let u = URLComponents(string: origin), u.scheme == "https", u.host?.isEmpty == false,
              u.user == nil, u.password == nil, u.query == nil, u.fragment == nil,
              ["", "/"].contains(u.path), let url = u.url else { throw URLError(.badURL) }
        return url.appendingPathComponent("api/merchant/ledger")
    }

    static func load(_ url: URL, token: String) async throws -> Ledger {
        guard token.range(of: "^[a-zA-Z0-9_-]{32,128}$", options: .regularExpression) != nil,
              !token.hasPrefix("rzp_"), !token.hasPrefix("sk-") else { throw URLError(.userAuthenticationRequired) }
        let settings = URLSessionConfiguration.ephemeral
        settings.httpCookieStorage = nil
        settings.urlCredentialStorage = nil
        settings.urlCache = nil
        settings.timeoutIntervalForResource = 75
        let transport = URLSession(configuration: settings, delegate: NoRedirect(), delegateQueue: nil)
        defer { transport.invalidateAndCancel() }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 75)
        request.httpMethod = "GET"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await transport.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        let ledger = try JSONDecoder().decode(Ledger.self, from: data)
        guard ["test", "live"].contains(ledger.source), ledger.snapshot?.isEmpty == false,
              abs(Date().timeIntervalSince1970 - TimeInterval(ledger.asOf)) < 900 else {
            throw URLError(.cannotParseResponse)
        }
        return ledger
    }
}

struct Message: Identifiable {
    let id = UUID()
    let question, answer: String
}

@MainActor final class Session: ObservableObject {
    let voice = Voice()
    let demos: [Ledger]
    let endpoint: URL?
    @Published var agent: MerchantAgent?
    @Published var messages = [Message]()
    @Published var draft = ""
    @Published var token = ""
    @Published var error: String?
    @Published var state = VoiceState.off
    @Published var syncing = false
    var openChat: () -> Void = {}
    var dismiss: () -> Void = {}
    var toggle: () -> Void = {}
    var place: (NSPoint?) -> Void = { _ in }
    var updateMenu: () -> Void = {}
    private var connection: Task<Void, Never>?
    private var expires: TimeInterval?
    private var expiry: Timer?

    init() throws {
        if let origin = Bundle.main.object(forInfoDictionaryKey: "TomMerchantOrigin") as? String {
            endpoint = try Workspace.endpoint(origin)
            demos = []
        } else {
            endpoint = nil
            guard let url = Bundle.main.url(forResource: "demo", withExtension: "json") else { throw URLError(.fileDoesNotExist) }
            demos = try Ledger.demos(url)
            agent = MerchantAgent(demos.first { $0.store == "CB-1003" } ?? demos[0])
        }
        voice.changed = { [weak self] state, message in
            self?.state = state
            self?.error = message
            self?.updateMenu()
            if message != nil { self?.openChat() }
        }
        voice.request = { [weak self] question in self?.send(question, spoken: true) }
    }

    func connect() {
        guard let endpoint, !syncing else { return }
        let value = token
        token = ""
        syncing = true
        error = nil
        connection = Task { @MainActor [weak self] in
            defer { if !Task.isCancelled { self?.syncing = false } }
            do {
                let ledger = try await Workspace.load(endpoint, token: value)
                guard let self, !Task.isCancelled else { return }
                self.agent = MerchantAgent(ledger)
                let limit = min(Date().timeIntervalSince1970, Double(ledger.asOf)) + 900
                self.expires = limit
                self.expiry = Timer.scheduledTimer(withTimeInterval: limit - Date().timeIntervalSince1970, repeats: false) { [weak self] _ in
                    Task { @MainActor in self?.reset() }
                }
            } catch {
                if !Task.isCancelled { self?.error = "Couldn’t load this workspace. Check your access token and the private server." }
            }
        }
    }

    func reset(to ledger: Ledger? = nil) {
        connection?.cancel()
        connection = nil
        expiry?.invalidate()
        expiry = nil
        expires = nil
        token = ""
        syncing = false
        voice.stop()
        messages = []
        draft = ""
        agent = ledger.map(MerchantAgent.init)
    }

    func suspend() {
        dismiss()
        reset(to: endpoint == nil ? agent?.ledger : nil)
    }

    func mic() {
        if voice.enabled { voice.stop() }
        else if agent != nil { voice.start() }
        else { openChat() }
    }

    @discardableResult
    func send(_ text: String, spoken: Bool = false) -> String? {
        if let expires, expires <= Date().timeIntervalSince1970 { reset(); return nil }
        let q = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(500))
        guard !q.isEmpty, agent != nil else { return nil }
        guard !q.lowercased().contains("rzp_"), !q.lowercased().contains("sk-"),
              q.range(of: "[a-zA-Z0-9_-]{32,}", options: .regularExpression) == nil else {
            if !spoken { draft = ""; error = "Keep tokens and secret keys out of chat." }
            return nil
        }
        if !spoken { draft = "" }
        guard let answer = agent?.answer(q) else { return nil }
        messages.append(Message(question: q, answer: answer))
        if messages.count > 30 { messages.removeFirst() }
        let label = agent?.ledger.source == "demo" ? "Demo. " : agent?.ledger.source == "test" ? "Test account. " : ""
        return label + answer
    }
}
