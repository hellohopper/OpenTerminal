import Foundation
import Testing
import OpenTerminalCore
@testable import OpenTerminalAppModel

@Suite(.serialized) @MainActor struct InboxTests {
    private func fixture(root: URL) async throws -> (TerminalModel, InboxModel) {
        InboxProtocol.handler = { $0.fixture() }
        let terminal = TerminalModel(defaults: InboxDefaults(suiteName: "inbox-memory-\(UUID())")!, credentials: InboxCredentials()) { server, credential in
            let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [InboxProtocol.self]
            return TerminalAPI(server: server, credential: credential, configuration: config)
        }
        terminal.serverText = "https://first.example.com"; await terminal.restoreSession()
        return (terminal, InboxModel(terminal: terminal, root: root))
    }
    private func response(_ id: String) -> String { #"{"id":7,"version":1,"payload":{"captureId":"\#(id)","symbol":null,"title":"Draft","status":"inbox"}}"# }
    @Test func failedUploadsKeepTheSameDurableCaptureUntilAcknowledged() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root); InboxProtocol.handler = nil }
        let (terminal, inbox) = try await fixture(root: root)
        inbox.draft.title = "Draft"; inbox.draft.note = "Offline thought"; #expect(inbox.persist())
        let original = inbox.draft, reopened = InboxModel(terminal: terminal, root: root)
        #expect(reopened.local == [original]); reopened.select(original); #expect(reopened.draft == original)
        InboxProtocol.handler = { $0.respond(503, #"{"error":"Offline"}"#) }
        await inbox.upload(); #expect(inbox.draft == original && inbox.local == [original] && inbox.error != nil)
        let body = response(original.id)
        InboxProtocol.handler = { request in request.respond(200, request.request.httpMethod == "POST" ? body : "[]") }
        await inbox.upload(); #expect(inbox.local.isEmpty && inbox.draft.isEmpty && inbox.message != nil)
        #expect(InboxModel(terminal: terminal, root: root).local.isEmpty)
    }
    @Test func lateUploadAfterSignOutCannotEraseLocalDraftOrRestoreRemoteData() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root); InboxProtocol.handler = nil }
        let (terminal, inbox) = try await fixture(root: root); inbox.draft.title = "Draft"; inbox.draft.note = "Keep"; #expect(inbox.persist())
        let original = inbox.draft, gate = InboxGate()
        InboxProtocol.handler = { request in if request.request.httpMethod == "POST" { gate.hold(request) } else { request.fixture() } }
        let upload = Task { await inbox.upload() }
        for _ in 0..<200 { if gate.waiting { break }; try await Task.sleep(for: .milliseconds(5)) }
        #expect(gate.waiting); await terminal.signOut(); gate.release(200, response(original.id)); await upload.value
        #expect(inbox.local == [original] && !inbox.canUpload && inbox.remote.isEmpty)
        let offline = InboxModel(terminal: terminal, root: root); #expect(offline.local == [original]); offline.draft.title = "New offline draft"; offline.draft.note = "Still local"; #expect(offline.persist())
    }
    @Test func newerEditsSurviveTheUploadOfAnOlderDraft() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root); InboxProtocol.handler = nil }
        let (_, inbox) = try await fixture(root: root); inbox.draft.title = "Draft"; inbox.draft.note = "Original"; #expect(inbox.persist())
        let original = inbox.draft, gate = InboxGate()
        InboxProtocol.handler = { request in if request.request.httpMethod == "POST" { gate.hold(request) } else { request.respond(200, "[]") } }
        let upload = Task { await inbox.upload() }
        for _ in 0..<200 { if gate.waiting { break }; try await Task.sleep(for: .milliseconds(5)) }
        inbox.draft.note = "Newer edits"; #expect(inbox.persist()); gate.release(200, response(original.id)); await upload.value
        #expect(inbox.draft.note == "Newer edits" && inbox.local.first?.note == "Newer edits" && inbox.draft.id != original.id)
    }
}

@MainActor private final class InboxCredentials: CredentialStorage {
    func load(_ server: String) throws -> Data? { try JSONEncoder().encode(MobileCredential(id: "phone", name: "Phone", token: "test-note-token", expiresAt: "2030-01-01T00:00:00Z")) }
    func save(_ data: Data, server: String) throws {}
    func remove(_ server: String) {}
}
private final class InboxDefaults: UserDefaults, @unchecked Sendable {
    override func set(_ value: Any?, forKey key: String) {}
    override func string(forKey key: String) -> String? { nil }
}
private final class InboxGate: @unchecked Sendable {
    private let lock = NSLock(); private var held: InboxProtocol?
    var waiting: Bool { lock.withLock { held != nil } }
    func hold(_ value: InboxProtocol) { lock.withLock { held = value } }
    private func take() -> InboxProtocol? { lock.withLock { let value = held; held = nil; return value } }
    func release(_ status: Int, _ body: String) { take()?.respond(status, body) }
}
private final class InboxProtocol: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var handler: (@Sendable (InboxProtocol) -> Void)?
    private let lock = NSLock(); private var stopped = false
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() { Self.handler?(self) }
    override func stopLoading() { lock.withLock { stopped = true } }
    func respond(_ status: Int, _ body: String) {
        guard !lock.withLock({ stopped }) else { return }
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: ["content-type": "application/json"])!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8)); client?.urlProtocolDidFinishLoading(self)
    }
    func fixture() {
        if request.url?.path == "/api/mobile/session" && request.httpMethod != "DELETE" { respond(200, #"{"id":"phone","name":"Phone","expiresAt":"2030-01-01T00:00:00Z"}"#) }
        else if request.httpMethod == "DELETE" { respond(204, "") }
        else if request.url?.path == "/api/research-actions/inbox" { respond(200, "[]") }
        else { respond(404, #"{"error":"Unexpected opportunity fixture"}"#) }
    }
}
