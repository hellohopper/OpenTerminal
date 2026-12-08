import SwiftUI
import OpenTerminalCore

struct InboxView: View {
    @StateObject private var inbox: InboxModel
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var terminal: TerminalModel
    @ViewState<Bool> private var discard = false
    @ViewState<Bool> private var leaving = false
    init(terminal: TerminalModel, symbol: String? = nil) { _inbox = StateObject(wrappedValue: InboxModel(terminal: terminal, symbol: symbol)) }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Drafts are saved on this device, separated by server. Upload is manual. Local drafts remain after sign-out.").font(.caption)
                    if let server = inbox.server { Text(server.origin.absoluteString).font(.caption).foregroundStyle(.secondary) }
                    if let error = inbox.storageError { Text(error).foregroundStyle(.orange) }
                    if let error = inbox.error { Text(error).foregroundStyle(.orange) }
                    if let message = inbox.message { Text(message).foregroundStyle(.secondary) }
                    if inbox.busy { ProgressView("Loading…") }
                }
                Section("New research capture") {
                    TextField("Capture title", text: $inbox.draft.title)
                    TextField("Related symbol (optional)", text: Binding(get: { inbox.draft.symbol ?? "" }, set: { inbox.draft.symbol = $0.isEmpty ? nil : $0.uppercased() })).terminalInput(ticker: true)
                    TextField("Source link", text: $inbox.draft.url).terminalInput()
                    TextField("Source excerpt", text: $inbox.draft.excerpt, axis: .vertical).lineLimit(3...8)
                    TextField("My thought", text: $inbox.draft.note, axis: .vertical).lineLimit(3...8)
                    Button("Save local draft") { _ = inbox.persist() }
                    Button("Upload to research inbox") { Task { await inbox.upload() } }.disabled(!inbox.canUpload || inbox.draft.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    Button("Start another capture") { inbox.newCapture() }
                    Button("Discard local draft", role: .destructive) { discard = true }
                }.disabled(inbox.busy)
                Section("Local drafts") {
                    Button("Reload local drafts") { inbox.reloadLocal() }.disabled(inbox.busy)
                    ForEach(inbox.local) { value in Button { inbox.select(value) } label: { VStack(alignment: .leading) { Text(value.title.isEmpty ? nativeText("Untitled capture") : value.title); Text(value.symbol ?? "—").font(.caption) } }.disabled(inbox.busy) }
                }
                if terminal.signedIn { Section { NavigationLink("Share and upload queue") { ResearchInboxView() } } }
                Section("Uploaded research") {
                    Button("Reload inbox") { Task { await inbox.loadRemote() } }.disabled(!inbox.canUpload)
                    Text("Organize uploaded items into notes or opportunity cards in the web inbox.").font(.caption)
                    ForEach(inbox.remote) { row in Text("\(row.payload.symbol ?? "—") · \(row.payload.title)") }
                    if let server = inbox.server { Link("Open web inbox", destination: server.inboxURL()) }
                }
            }.navigationTitle("Research inbox")
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { if inbox.persist() { dismiss() } else { leaving = true } }.disabled(inbox.busy) } }
                .onChange(of: inbox.draft) { _, _ in _ = inbox.persist() }
                .task { await inbox.loadRemote() }
                .interactiveDismissDisabled(inbox.busy || inbox.storageError != nil)
                .confirmationDialog("Discard this local draft?", isPresented: $discard, titleVisibility: .visible) {
                    Button("Discard local draft", role: .destructive) { inbox.discard() }
                    Button("Cancel", role: .cancel) {}
                }
                .confirmationDialog("Local saving failed. Leave without saving?", isPresented: $leaving, titleVisibility: .visible) {
                    Button("Leave without saving", role: .destructive) { dismiss() }
                    Button("Stay", role: .cancel) {}
                }
        }
    }
}
struct NativeResearchTasks: View {
    @StateObject private var tasks: ResearchTasksModel
    let server: ServerConnection?
    @ViewState<Bool> private var expanded = false
    @ViewState<String> private var filter = "pending"
    init(terminal: TerminalModel) { _tasks = StateObject(wrappedValue: ResearchTasksModel(terminal: terminal)); server = terminal.server }
    var body: some View {
        DisclosureGroup("Research tasks", isExpanded: $expanded) {
            Button("Refresh research tasks") { Task { await tasks.load() } }.disabled(tasks.busy)
            Picker("Task status", selection: $filter) { Text("Pending").tag("pending"); Text("Snoozed").tag("snoozed"); Text("Done").tag("done") }
            if tasks.busy { ProgressView("Loading…") }
            if let error = tasks.error { Text(error).foregroundStyle(.orange) }
            ForEach(tasks.tasks.filter { $0.status == filter }) { row in
                VStack(alignment: .leading, spacing: 6) {
                    Text(row.title).font(.headline); Text(row.detail).font(.caption)
                    if let server, let symbol = row.symbol, let record = row.record { Link("Open source", destination: server.researchURL(symbol: symbol, kind: record.kind, id: record.id)) }
                    HStack {
                        Button(LocalizedStringKey(row.status == "done" ? "Reopen" : "Complete")) { Task { await tasks.update(row, status: row.status == "done" ? "pending" : "done") } }
                        Button("Snooze 1 hour") { Task { await tasks.update(row, status: "snoozed") } }
                    }.disabled(tasks.busy).buttonStyle(.bordered)
                }
            }
        }.onChange(of: expanded) { _, value in if value { Task { await tasks.load() } } }
    }
}
