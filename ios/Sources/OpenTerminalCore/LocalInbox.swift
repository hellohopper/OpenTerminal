import Foundation
import CryptoKit

public struct InboxCapture: Codable, Equatable, Identifiable, Sendable {
    public var captureId: String
    public var symbol: String?
    public var title: String
    public var url: String
    public var excerpt: String
    public var note: String
    public var capturedAt: String
    public var id: String { captureId }
    public var isEmpty: Bool { title.isEmpty && url.isEmpty && excerpt.isEmpty && note.isEmpty }
    public init(symbol: String? = nil) {
        captureId = UUID().uuidString.lowercased(); self.symbol = symbol
        title = ""; url = ""; excerpt = ""; note = ""
        capturedAt = ISO8601DateFormatter().string(from: .now)
    }
    enum CodingKeys: String, CodingKey { case captureId, symbol, title, url, excerpt, note, capturedAt }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(captureId, forKey: .captureId); try c.encode(symbol, forKey: .symbol)
        try c.encode(title, forKey: .title); try c.encode(url, forKey: .url)
        try c.encode(excerpt, forKey: .excerpt); try c.encode(note, forKey: .note)
        try c.encode(capturedAt, forKey: .capturedAt)
    }
}
public enum InboxStorageError: LocalizedError {
    case changed, full, invalid
    public var errorDescription: String? {
        let key = switch self {
        case .changed: "This local draft changed. Reload local drafts before replacing it."
        case .full: "Keep up to 100 local inbox drafts."
        case .invalid: "The local inbox draft could not be read. Its file has been kept."
        }
        return NSLocalizedString(key, comment: "")
    }
}
// Main-actor access serializes edits in the app. The share extension only creates new UUID files.
@MainActor public final class InboxDraftStore {
    private let directory: URL
    public init(root: URL, server: ServerConnection) {
        let hash = SHA256.hash(data: Data(server.origin.absoluteString.utf8)).map { String(format: "%02x", $0) }.joined()
        directory = root.appendingPathComponent(hash, isDirectory: true)
    }
    private func location(_ id: String) throws -> URL {
        guard UUID(uuidString: id) != nil else { throw InboxStorageError.invalid }
        return directory.appendingPathComponent(id.lowercased()).appendingPathExtension("json")
    }
    private func load(_ file: URL) throws -> InboxCapture {
        guard let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 100000,
              let value = try? JSONDecoder().decode(InboxCapture.self, from: Data(contentsOf: file)),
              UUID(uuidString: value.captureId) != nil,
              value.captureId.lowercased() == file.deletingPathExtension().lastPathComponent else { throw InboxStorageError.invalid }
        return value
    }
    public func list() throws -> [InboxCapture] {
        guard FileManager.default.fileExists(atPath: directory.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.fileSizeKey]).filter { $0.pathExtension == "json" }.map(load).sorted { $0.capturedAt > $1.capturedAt }
    }
    public func save(_ value: InboxCapture, replacing expected: InboxCapture?) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let file = try location(value.id)
        let old = FileManager.default.fileExists(atPath: file.path) ? try load(file) : nil
        guard old == expected else { throw InboxStorageError.changed }
        if old == nil { if try list().count >= 100 { throw InboxStorageError.full } }
        let data = try JSONEncoder().encode(value)
        guard data.count <= 100000 else { throw InboxStorageError.invalid }
        #if os(iOS)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        #else
        try data.write(to: file, options: .atomic)
        #endif
        var excluded = file; var values = URLResourceValues(); values.isExcludedFromBackup = true
        try excluded.setResourceValues(values)
    }
    public func remove(_ expected: InboxCapture) throws {
        let file = try location(expected.id)
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        guard try load(file) == expected else { throw InboxStorageError.changed }
        try FileManager.default.removeItem(at: file)
    }
    public static func defaultRoot() throws -> URL {
        #if os(iOS)
        if let group = Bundle.main.object(forInfoDictionaryKey: "InboxAppGroup") as? String,
           let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) {
            return root.appendingPathComponent("ResearchInbox", isDirectory: true)
        }
        #endif
        return try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("OpenTerminal/ResearchInbox", isDirectory: true)
    }
}
