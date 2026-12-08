import Foundation
import Testing
@testable import OpenTerminalCore

@MainActor struct LocalInboxTests {
    @Test func persistsUnicodeDraftsAndSeparatesServers() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let server = try ServerConnection("https://first.example.com"), store = InboxDraftStore(root: root, server: server)
        var value = InboxCapture(symbol: "AAPL"); value.title = "研究摘录"; value.note = "等待现金流证据"; value.url = "https://example.com/story"
        try store.save(value, replacing: nil)
        #expect(try InboxDraftStore(root: root, server: server).list() == [value])
        #expect(try InboxDraftStore(root: root, server: ServerConnection("https://second.example.com")).list().isEmpty)
        let encoded = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(InboxCapture())) as? [String: Any])
        #expect(encoded["symbol"] is NSNull)
    }
    @Test func rejectsStaleReplacementAndDeletionWithoutLosingNewerEdits() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let store = InboxDraftStore(root: root, server: try ServerConnection("https://first.example.com"))
        var value = InboxCapture(); value.title = "First"; try store.save(value, replacing: nil)
        var changed = value; changed.note = "Newer"; try store.save(changed, replacing: value)
        #expect(throws: InboxStorageError.self) { try store.save(value, replacing: value) }
        #expect(throws: InboxStorageError.self) { try store.remove(value) }
        #expect(try store.list() == [changed]); try store.remove(changed); #expect(try store.list().isEmpty)
    }
    @Test func refusesPathTraversalAndKeepsUnreadableFiles() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: root) }
        let store = InboxDraftStore(root: root, server: try ServerConnection("https://first.example.com"))
        var value = InboxCapture(); value.captureId = "../outside"
        #expect(throws: InboxStorageError.self) { try store.save(value, replacing: nil) }
        value = InboxCapture(); value.title = "Stored"; try store.save(value, replacing: nil)
        let folder = try #require(FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil).first)
        let file = folder.appendingPathComponent(value.id).appendingPathExtension("json"); try Data("invalid".utf8).write(to: file)
        #expect(throws: InboxStorageError.self) { try store.list() }
        #expect(FileManager.default.fileExists(atPath: file.path))
    }
    @Test func researchAndInboxLinksUseTheConfiguredOrigin() throws {
        let server = try ServerConnection("https://first.example.com")
        let link = server.researchURL(symbol: "BRK.B", kind: "decision", id: 7)
        #expect(link.host == "first.example.com")
        #expect(URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems?.contains(URLQueryItem(name: "recordId", value: "7")) == true)
        #expect(server.inboxURL().query == "inbox=1")
    }
}
