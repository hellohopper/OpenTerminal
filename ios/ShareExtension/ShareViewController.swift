#if os(iOS)
import UIKit
import Social
import UniformTypeIdentifiers
import OpenTerminalCore

@MainActor final class ShareViewController: SLComposeServiceViewController {
    private var pending = 0
    private var sourceLink = ""
    private var excerpt = ""
    private var loadFailed = false
    private var destination: ServerConnection?
    override func viewDidLoad() {
        super.viewDidLoad()
        title = NSLocalizedString("Save research locally", comment: "")
        if let group = Bundle.main.object(forInfoDictionaryKey: "InboxAppGroup") as? String,
           let address = UserDefaults(suiteName: group)?.string(forKey: "inbox-server") {
            destination = try? ServerConnection(address)
        }
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        excerpt = items.compactMap { $0.attributedContentText?.string }.joined(separator: "\n\n")
        for provider in items.flatMap({ $0.attachments ?? [] }) {
            let type = provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) ? UTType.url.identifier : provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) ? UTType.plainText.identifier : nil
            guard let type else { continue }; pending += 1
            provider.loadItem(forTypeIdentifier: type, options: nil) { @Sendable [weak self] value, error in
                let text = (value as? URL)?.absoluteString ?? (value as? String)
                let failed = error != nil || text == nil
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    if failed { self.loadFailed = true }
                    else if type == UTType.url.identifier {
                        if !self.sourceLink.isEmpty && self.sourceLink != text { self.loadFailed = true }
                        else { self.sourceLink = text ?? "" }
                    } else if let text, !self.excerpt.contains(text) { self.excerpt += (self.excerpt.isEmpty ? "" : "\n\n") + text }
                    self.pending -= 1; self.validateContent()
                }
            }
        }
        validateContent()
    }
    override func isContentValid() -> Bool {
        guard destination != nil, pending == 0, !loadFailed, sourceLink.utf16.count <= 2000,
              excerpt.utf16.count <= 10000, (contentText ?? "").utf16.count <= 4000 else { return false }
        if !sourceLink.isEmpty {
            guard let parts = URLComponents(string: sourceLink), ["https","http"].contains(parts.scheme ?? ""), parts.host != nil, parts.user == nil, parts.password == nil else { return false }
        }
        return !sourceLink.isEmpty || !excerpt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !(contentText ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
    override func configurationItems() -> [Any]! {
        let configuration: SLComposeSheetConfigurationItem? = SLComposeSheetConfigurationItem()
        guard let item = configuration else { return [] }
        item.title = NSLocalizedString("Local draft · upload in OpenTerminal", comment: "")
        item.value = destination?.origin.host ?? NSLocalizedString("Open the app inbox and choose a server first", comment: "")
        return [item]
    }
    override func didSelectPost() {
        guard isContentValid(), let destination else { return }
        do {
            guard let group = Bundle.main.object(forInfoDictionaryKey: "InboxAppGroup") as? String,
                  let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { throw InboxStorageError.invalid }
            var draft = InboxCapture()
            draft.url = sourceLink; draft.excerpt = excerpt; draft.note = contentText ?? ""
            let heading = draft.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? excerpt : draft.note
            let fallback = NSLocalizedString("Shared research", comment: "")
            let title = heading.split(whereSeparator: \.isNewline).first.map(String.init) ?? URL(string: sourceLink)?.host ?? fallback
            draft.title = title.isEmpty ? fallback : String(decoding: title.utf16.prefix(120), as: UTF16.self)
            let store = InboxDraftStore(root: container.appendingPathComponent("ResearchInbox", isDirectory: true), server: destination)
            try store.save(draft, replacing: nil)
            extensionContext?.completeRequest(returningItems: nil)
        } catch { extensionContext?.cancelRequest(withError: error) }
    }
}
#endif
