import Foundation
import Testing
import OpenTerminalCore
@testable import OpenTerminalAppModel

@Suite(.serialized) @MainActor struct OpportunityTests {
    private func fixture() async throws -> (TerminalModel, OpportunityModel) {
        OpportunityProtocol.handler = { $0.fixture() }
        let terminal = TerminalModel(defaults: OpportunityDefaults(suiteName: "opportunity-memory-\(UUID())")!, credentials: OpportunityCredentials()) { server, credential in
            let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [OpportunityProtocol.self]
            return TerminalAPI(server: server, credential: credential, configuration: config)
        }
        terminal.serverText = "https://first.example.com"; await terminal.restoreSession()
        return (terminal, OpportunityModel(terminal: terminal, symbol: "AAPL"))
    }
    @Test func sendsExplicitNullsAndReviewedIdentityWithoutLosingNewEdits() async throws {
        let (_, model) = try await fixture(); defer { OpportunityProtocol.handler = nil }
        await model.reload(); #expect(model.loaded && model.version == 0 && !model.dirty)
        model.draft.reason = "Original draft"
        let gate = OpportunityGate()
        OpportunityProtocol.handler = { request in
            if request.request.httpMethod == "POST" { gate.hold(request) } else { request.fixture() }
        }
        let saving = Task { await model.save() }
        for _ in 0..<200 { if gate.waiting { break }; try await Task.sleep(for: .milliseconds(5)) }
        #expect(gate.waiting && model.busy)
        model.draft.reason = "Newer draft"
        gate.release(200, #"{"id":7,"version":1,"payload":{"symbol":"AAPL","status":"research","reason":"Original draft","catalyst":"","currency":"USD","reviewDate":null,"buyLow":null,"buyHigh":null,"thesisId":null,"valuationId":null}}"#)
        await saving.value
        #expect(model.version == 1 && model.recordId == 7 && model.draft.reason == "Newer draft" && model.dirty)
        let encoded = try JSONEncoder().encode(OpportunitySubmission(payload: model.draft, version: 1, recordId: 7))
        let json = try #require(JSONSerialization.jsonObject(with: encoded) as? [String: Any])
        #expect(json["version"] as? Int == 1 && json["recordId"] as? Int == 7)
        #expect(json["buyLow"] is NSNull && json["reviewDate"] is NSNull && json["thesisId"] is NSNull)
    }
    @Test func conflictKeepsDraftAndExplicitReloadAcceptsLatestCardAndLinks() async throws {
        let (_, model) = try await fixture(); defer { OpportunityProtocol.handler = nil }
        await model.reload(); model.draft.reason = "Keep on conflict"
        OpportunityProtocol.handler = { $0.respond(409, #"{"error":"Opportunity changed. Reload before saving."}"#) }
        await model.save(); #expect(model.draft.reason == "Keep on conflict" && model.error != nil && model.version == 0)
        OpportunityProtocol.handler = { $0.respond(200, #"[{"id":8,"version":3,"payload":{"symbol":"AAPL","status":"price","reason":"From web","catalyst":"","currency":"USD","reviewDate":null,"buyLow":90,"buyHigh":100,"thesisId":12,"valuationId":13}}]"#) }
        await model.reload(); #expect(model.draft.reason == "From web" && model.version == 3 && !model.dirty && model.error == nil)
        #expect(model.draft.thesisId == 12 && model.draft.valuationId == 13)
        OpportunityProtocol.handler = { request in
            #expect(request.request.httpMethod == "DELETE" && request.request.url?.path == "/api/research-workflow/opportunities/8" && request.request.url?.query == "version=3")
            request.respond(200, #"{"ok":true}"#)
        }
        await model.remove(); #expect(model.recordId == nil && model.version == 0 && !model.dirty)
    }
    @Test func signOutRejectsLateResearchResponseAndPreventsFurtherWrites() async throws {
        let (terminal, model) = try await fixture(); defer { OpportunityProtocol.handler = nil }
        let gate = OpportunityGate()
        OpportunityProtocol.handler = { request in
            if request.request.url?.path == "/api/research-workflow/opportunities" { gate.hold(request) }
            else { request.fixture() }
        }
        let loading = Task { await model.reload() }
        for _ in 0..<200 { if gate.waiting { break }; try await Task.sleep(for: .milliseconds(5)) }
        #expect(gate.waiting); await terminal.signOut(); gate.release(200, "[]"); await loading.value
        #expect(!model.loaded && !model.busy && model.error == nil)
        OpportunityProtocol.handler = { request in Issue.record("Signed-out model issued a request"); request.respond(401, "{}") }
        await model.save(); await model.reload(); await model.remove()
    }
}

@MainActor private final class OpportunityCredentials: CredentialStorage {
    func load(_ server: String) throws -> Data? { try JSONEncoder().encode(MobileCredential(id: "phone", name: "Phone", token: "test-note-token", expiresAt: "2030-01-01T00:00:00Z")) }
    func save(_ data: Data, server: String) throws {}
    func remove(_ server: String) {}
}
private final class OpportunityDefaults: UserDefaults, @unchecked Sendable {
    override func set(_ value: Any?, forKey key: String) {}
    override func string(forKey key: String) -> String? { nil }
}
private final class OpportunityGate: @unchecked Sendable {
    private let lock = NSLock(); private var held: OpportunityProtocol?
    var waiting: Bool { lock.withLock { held != nil } }
    func hold(_ value: OpportunityProtocol) { lock.withLock { held = value } }
    private func take() -> OpportunityProtocol? { lock.withLock { let value = held; held = nil; return value } }
    func release(_ status: Int, _ body: String) { take()?.respond(status, body) }
}
private final class OpportunityProtocol: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var handler: (@Sendable (OpportunityProtocol) -> Void)?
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
        else if request.url?.path == "/api/research-workflow/opportunities" { respond(200, "[]") }
        else { respond(404, #"{"error":"Unexpected opportunity fixture"}"#) }
    }
}
