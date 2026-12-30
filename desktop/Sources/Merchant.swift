import Foundation

struct Ledger: Decodable {
    let source, name: String
    let store, snapshot: String?
    let asOf: Int
    let payments: [Payment]

    var cases: [Case] {
        payments.flatMap { payment in
            payment.disputes.map { Case(payment: payment, issue: $0) }
        }.sorted {
            if $0.issue.status != $1.issue.status {
                if $0.issue.status == "open" { return true }
                if $1.issue.status == "open" { return false }
            }
            if $0.issue.phase != $1.issue.phase { return $0.issue.phase < $1.issue.phase }
            return ($0.issue.due ?? .max) < ($1.issue.due ?? .max)
        }
    }

    static func demos(_ url: URL) throws -> [Ledger] {
        let ledgers = try JSONDecoder().decode([Ledger].self, from: Data(contentsOf: url))
        guard !ledgers.isEmpty, ledgers.allSatisfy({ $0.source == "demo" && $0.store != nil }) else {
            throw URLError(.cannotParseResponse)
        }
        return ledgers
    }
}
struct Payment: Decodable {
    let id, currency, status: String
    let amount, refunded, created: Int
    let disputes: [Issue]
}
struct Case: Identifiable {
    let payment: Payment
    let issue: Issue
    var id: String { issue.id }
}
struct Issue: Decodable {
    let id, phase, status, currency, description, reason: String
    let amount, created: Int
    let due: Int?
    let plan: Plan
    struct Plan: Decodable {
        let items: [Item]
        let next: [String]
        let timing, prevention: String
        let eligible: Bool
        struct Item: Decodable { let state, label: String }
    }
    var statusLabel: String { status.replacingOccurrences(of: "_", with: " ") }
    var amountLabel: String { money(Decimal(amount), currency) }
}

func money(_ minor: Decimal, _ code: String) -> String {
    let f = NumberFormatter()
    f.locale = Locale(identifier: "en_IN")
    f.numberStyle = .currency
    f.currencyCode = code
    let major = minor / pow(Decimal(10), f.maximumFractionDigits)
    f.minimumFractionDigits = 0
    return f.string(from: major as NSDecimalNumber) ?? "\(code) \(major)"
}

private var india: Calendar {
    var c = Calendar(identifier: .iso8601)
    c.timeZone = TimeZone(identifier: "Asia/Kolkata")!
    return c
}
func localDate(_ timestamp: Int, time: Bool = false) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_IN")
    f.timeZone = india.timeZone
    f.dateFormat = time ? "d MMM yyyy, h:mm a" : "d MMM yyyy"
    return f.string(from: Date(timeIntervalSince1970: Double(timestamp)))
}

struct MerchantAgent {
    let ledger: Ledger
    let cases: [Case]
    var selected: String?
    var current: Case? { cases.first { $0.id == selected } }
    init(_ ledger: Ledger) {
        self.ledger = ledger
        cases = ledger.cases
        selected = cases.first?.id
    }

    private func summary(month: Bool, previous: Bool) -> String {
        let now = Date(timeIntervalSince1970: Double(ledger.asOf))
        let unit: Calendar.Component = month ? .month : .weekOfYear
        let start = india.dateInterval(of: unit, for: now)!.start
        let first = previous ? india.date(byAdding: unit, value: -1, to: start)! : start
        let from = Int(first.timeIntervalSince1970)
        let to = previous ? Int(start.timeIntervalSince1970) - 1 : ledger.asOf
        let period = from...to
        let rows = ledger.payments.filter { period.contains($0.created) }
        let captured = rows.filter { $0.status == "captured" }
        let failed = rows.filter { $0.status == "failed" }.count
        let flagged = rows.filter { $0.disputes.contains { $0.phase == "chargeback" } }.count
        let filed = cases.map(\.issue).filter { period.contains($0.created) && $0.phase == "chargeback" }
        let open = filed.filter { $0.status == "open" }
        func total(_ values: [(String, Int)]) -> String {
            var amounts = [String: Decimal]()
            for (code, amount) in values { amounts[code, default: 0] += Decimal(amount) }
            return amounts.keys.sorted().map { money(amounts[$0]!, $0) }.joined(separator: " and ")
        }
        let range = localDate(from) == localDate(to) ? localDate(to) : "\(localDate(from)) to \(localDate(to))"
        var lines = ["\(ledger.name), \(previous ? "last" : "this") \(month ? "month" : "week"), \(range) IST.",
                     "\(rows.count) payment\(rows.count == 1 ? "" : "s"), \(failed) failed."]
        if !captured.isEmpty {
            lines.append("\(total(captured.map { ($0.currency, $0.amount) })) captured across \(captured.count) payment\(captured.count == 1 ? "" : "s").")
        }
        let refunded = rows.filter { $0.refunded > 0 }
        if !refunded.isEmpty { lines.append("Recorded refunds on these payments total \(total(refunded.map { ($0.currency, $0.refunded) })).") }
        if flagged > 0 { lines.append("\(flagged) of these payments have chargebacks.") }
        lines.append("\(filed.count) new chargeback\(filed.count == 1 ? "" : "s") across all orders.")
        if !open.isEmpty { lines.append("\(open.count) still open for \(total(open.map { ($0.currency, $0.amount) })).") }
        lines.append("Check settlements separately for payouts.")
        return lines.joined(separator: " ")
    }

    mutating func answer(_ question: String, now: Int = Int(Date().timeIntervalSince1970)) -> String {
        let words = question.lowercased().replacingOccurrences(of: "charge back", with: "chargeback").split { !$0.isLetter && !$0.isNumber }.map(String.init)
        let q = Set(words)
        func has(_ terms: String...) -> Bool { !q.isDisjoint(with: terms) }
        let month = has("month", "months", "monthly")
        let week = has("week", "weeks", "weekly")
        let action = has("submit", "accept", "file", "approve", "send", "refund", "transfer", "pay", "reverse")
        if action && !has("how", "what", "why", "when", "should", "can", "did") {
            return "I’m read-only. I can explain the case and the steps for an authorized merchant to review."
        }
        let caseQuestion = has("why", "due", "deadline", "contest", "evidence", "payout", "resolve", "prevent", "reason")
        let report = has("summary", "overview", "recap", "summarise", "summarize", "sales", "transactions", "report", "payments", "revenue")
        if !caseQuestion && (month || week || (report && !has("flagged", "disputes", "chargebacks"))) {
            if month && week || has("next", "tomorrow", "yesterday", "today", "year", "daily") {
                return "Choose one period. I can summarize this week, last week, this month or last month in India time."
            }
            if !week && !month && (has("previous", "last", "this") || words.contains("much")) {
                return "Which period did you mean, this week or this month?"
            }
            return summary(month: month, previous: has("previous", "last"))
        }
        if has("list", "flagged", "which", "priority", "urgent", "chargebacks", "disputes", "cases") && !caseQuestion {
            let flagged = cases.filter { $0.issue.phase == "chargeback" }
            guard !flagged.isEmpty else { return "There are no chargebacks in this snapshot." }
            selected = flagged[0].id
            let list = flagged.prefix(3).map { "\($0.id), \($0.issue.amountLabel), \($0.issue.statusLabel)" }.joined(separator: ". ")
            let detail = flagged.count > 3 ? " Here are the first three." : ""
            return "\(flagged.count) chargeback\(flagged.count == 1 ? "" : "s").\(detail) \(list). I’ve selected \(flagged[0].id). Ask why or what to do next."
        }
        // Match complete references only. A payment can have multiple disputes.
        let references = words.indices.filter { index in
            ["pay", "cb", "dp", "disp"].contains(words[index]) || words[index].contains(where: \.isNumber)
        }
        let candidates = Set(references.flatMap { i in
            (1...min(4, words.count - i)).map { words[i..<(i + $0)].joined() }
        })
        let matches = candidates.isEmpty ? [] : cases.filter { record in
            [record.id, record.payment.id].contains { id in
                candidates.contains(id.lowercased().filter { $0.isLetter || $0.isNumber })
            }
        }
        if matches.count > 1 { return "More than one dispute matches. Choose the specific case in chat." }
        let match = matches.first
        if match == nil && !references.isEmpty {
            return "I couldn’t match that reference. Select the exact dispute in chat before asking about it."
        }
        if let match { selected = match.id }
        if has("next", "previous", "first", "second", "third") && has("case", "dispute", "one", "chargeback") && !has("what", "do", "should") {
            let index = cases.firstIndex { $0.id == selected } ?? 0
            let target = has("first") ? 0 : has("second") ? 1 : has("third") ? 2 : index + (has("previous") ? -1 : 1)
            guard cases.indices.contains(target) else { return "There’s no case at that position. Ask me to list the chargebacks." }
            selected = cases[target].id
        }
        guard let item = current else { return "There’s no dispute in this snapshot. Ask for a weekly or monthly summary." }
        let d = item.issue
        let prefix = "\(d.id), \(d.amountLabel), \(d.statusLabel)."
        let checkedAt = ledger.source == "demo" ? ledger.asOf : now
        let expired = d.status == "open" && (d.due ?? .max) <= checkedAt
        let timing = expired ? "The reply deadline has passed. Check the original notice and contact Razorpay support for any remaining options." : d.plan.timing
        let missing = d.plan.items.filter { $0.state == "Missing" }
        let pending = d.plan.items.filter { $0.state == "Verify" }
        let checklist = missing.isEmpty ? pending : missing
        let proof = checklist.isEmpty ? "No gaps are marked. Verify the records against the notice." :
            (missing.isEmpty ? "Please verify " : "Missing evidence includes ") + checklist.map(\.label).joined(separator: ", ") + "."
        if has("deadline", "when", "time", "due", "late") { return "\(prefix) \(timing)" }
        if has("avoid", "prevent", "prevention", "reduce") { return "\(prefix) \(d.plan.prevention)" }
        if has("evidence", "documents", "proof", "missing", "records") { return "\(prefix) \(proof) \(timing)" }
        if has("settlement", "payout", "paid", "receive", "money", "win", "guarantee") {
            return "\(prefix) A dispute status cannot confirm a payout. Check the final decision and reconcile the settlement report with your bank credit."
        }
        if has("contest", "resolve", "challenge", "respond", "reply", "next", "how", "submit", "accept", "fight", "appeal") {
            if expired { return "\(prefix) \(timing)" }
            if !d.plan.eligible { return "\(prefix) \(timing) \(d.plan.next.last ?? "")" }
            return "\(prefix) \(timing) \(proof) " + d.plan.next.joined(separator: " ")
        }
        if match != nil || has("why", "reason", "case", "dispute", "disputed", "chargeback", "payment", "status", "happened", "one", "explain") {
            return "\(prefix) \(d.description) \(timing) \(proof)"
        }
        return "Try “Summarize this week”, “List chargebacks” or “Why was this payment disputed?”"
    }
}
