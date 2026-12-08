import Foundation
import SwiftUI
import OpenTerminalCore

struct InboxRow: Decodable, Identifiable, Sendable {
    let id: Int; let version: Int; let payload: Payload
    struct Payload: Decodable, Sendable { let captureId: String; let symbol: String?; let title: String; let status: String }
}
@MainActor final class InboxModel: ObservableObject {
    @Published var draft: InboxCapture
    @Published private(set) var local: [InboxCapture] = []
    @Published private(set) var remote: [InboxRow] = []
    @Published private(set) var busy = false
    @Published private(set) var error: String?
    @Published private(set) var storageError: String?
    @Published private(set) var message: String?
    private let terminal: TerminalModel
    private let session: UUID
    private let store: InboxDraftStore?
    private var persisted: InboxCapture?
    let server: ServerConnection?
    init(terminal: TerminalModel, symbol: String? = nil, root: URL? = nil) {
        self.terminal = terminal; session = terminal.sessionID
        server = terminal.server ?? (try? ServerConnection(terminal.serverText))
        draft = InboxCapture(symbol: symbol)
        do {
            if let server { store = InboxDraftStore(root: try root ?? InboxDraftStore.defaultRoot(), server: server) }
            else { store = nil }
        } catch { store = nil; storageError = error.localizedDescription }
        if store == nil && storageError == nil { storageError = nativeText("Enter a server address before collecting local research.") }
        #if os(iOS)
        if terminal.signedIn, let server, let group = Bundle.main.object(forInfoDictionaryKey: "InboxAppGroup") as? String {
            UserDefaults(suiteName: group)?.set(server.origin.absoluteString, forKey: "inbox-server")
        }
        #endif
        reloadLocal()
    }
    var canUpload: Bool { terminal.signedIn && terminal.sessionID == session && terminal.server == server && !busy }
    func reloadLocal() {
        guard let store else { return }
        do { local = try store.list(); storageError = nil }
        catch { storageError = error.localizedDescription }
    }
    @discardableResult func persist() -> Bool {
        guard let store else { return false }
        if draft.isEmpty && persisted == nil { return true }
        do { try store.save(draft, replacing: persisted); persisted = draft; local = try store.list(); storageError = nil; return true }
        catch { storageError = error.localizedDescription; return false }
    }
    func select(_ value: InboxCapture) {
        guard !busy, persist() else { return }
        reloadLocal()
        guard let latest = local.first(where: { $0.id == value.id }) else { return }
        draft = latest; persisted = latest; error = nil; message = nil
    }
    func newCapture() {
        guard !busy, persist() else { return }
        let symbol = draft.symbol; draft = InboxCapture(symbol: symbol); persisted = nil; error = nil; message = nil
    }
    func discard() {
        guard !busy, let store else { return }
        do {
            if let persisted { try store.remove(persisted) }
            draft = InboxCapture(symbol: draft.symbol); persisted = nil; reloadLocal(); error = nil; message = nil
        } catch { storageError = error.localizedDescription }
    }
    func upload() async {
        guard canUpload, let api = terminal.api, let store, persist() else { return }
        let submitted = draft
        busy = true; error = nil; message = nil; defer { busy = false }
        do {
            let row: InboxRow = try await api.post("/api/research-actions/inbox", body: submitted)
            guard terminal.sessionID == session, terminal.signedIn, !Task.isCancelled else { return }
            guard row.payload.captureId.lowercased() == submitted.captureId.lowercased() else { throw InboxStorageError.invalid }
            if draft == submitted {
                try store.remove(submitted); persisted = nil; draft = InboxCapture(symbol: submitted.symbol)
            } else {
                // The accepted capture is immutable. Newer local edits need a new retry identity.
                var newer = draft; newer.captureId = UUID().uuidString.lowercased()
                try store.save(newer, replacing: nil)
                if let persisted { try store.remove(persisted) }
                draft = newer; persisted = newer
            }
            message = nativeText("Research uploaded. Newer local edits are kept."); reloadLocal()
            await loadRemote()
        } catch {
            guard terminal.sessionID == session else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { self.error = error.localizedDescription }
        }
    }
    func loadRemote() async {
        guard terminal.sessionID == session, terminal.signedIn, terminal.server == server, let api = terminal.api else { return }
        do {
            let rows: [InboxRow] = try await api.get("/api/research-actions/inbox")
            guard terminal.sessionID == session, terminal.signedIn, !Task.isCancelled else { return }
            remote = rows; error = nil
        } catch {
            guard terminal.sessionID == session else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { self.error = error.localizedDescription }
        }
    }
}

struct ResearchTaskRow: Decodable, Identifiable, Sendable {
    let key: String; let title: String; let detail: String; let symbol: String?; let status: String; let version: Int
    let record: Record?
    struct Record: Decodable, Sendable { let kind: String; let id: Int }
    var id: String { key }
}
@MainActor final class ResearchTasksModel: ObservableObject {
    @Published private(set) var tasks: [ResearchTaskRow] = []
    @Published private(set) var error: String?
    @Published private(set) var busy = false
    private let terminal: TerminalModel
    private let session: UUID
    init(terminal: TerminalModel) { self.terminal = terminal; session = terminal.sessionID }
    private var current: Bool { terminal.signedIn && terminal.sessionID == session }
    func load() async {
        guard current, !busy, let api = terminal.api else { return }
        busy = true; defer { busy = false }
        await fetch(api)
    }
    private func fetch(_ api: TerminalAPI) async {
        struct Response: Decodable, Sendable { let tasks: [ResearchTaskRow] }
        let symbols = terminal.watchlist
        do {
            let response: Response = try await api.get("/api/today", query: ["symbols": symbols.joined(separator: ",")])
            guard current, !Task.isCancelled, symbols == terminal.watchlist else { return }
            tasks = response.tasks.filter { $0.key.hasPrefix("opportunity:") || $0.key.hasPrefix("decision:") }; error = nil
        } catch {
            guard current, !(error is CancellationError) else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { self.error = error.localizedDescription }
        }
    }
    func update(_ row: ResearchTaskRow, status: String) async {
        guard current, !busy, let api = terminal.api else { return }
        busy = true; error = nil; defer { busy = false }
        do {
            // Server accepts null until for non-snoozed tasks.
            let until = status == "snoozed" ? ISO8601DateFormatter().string(from: Date().addingTimeInterval(3600)) : nil
            let _: Acknowledgement = try await api.post("/api/today/state", body: TaskStateInput(key: row.key, version: row.version, status: status, until: until))
            guard current else { return }; await fetch(api)
        } catch {
            guard current, !(error is CancellationError) else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { self.error = error.localizedDescription }
        }
    }
}
private struct TaskStateInput: Encodable, Sendable {
    let key: String; let version: Int; let status: String; let until: String?
    enum CodingKeys: String, CodingKey { case key, version, status, until }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(key, forKey: .key); try c.encode(version, forKey: .version)
        try c.encode(status, forKey: .status); try c.encode(until, forKey: .until)
    }
}
