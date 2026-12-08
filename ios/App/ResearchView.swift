import SwiftUI
import Charts
import OpenTerminalCore

struct ResearchView: View {
    @EnvironmentObject private var model: TerminalModel
    let symbol: String
    var isModal = false
    var body: some View { ResearchContent(terminal: model, symbol: symbol, isModal: isModal).id("\(model.sessionID):\(symbol)") }
}
private struct ResearchContent: View {
    @ObservedObject var terminal: TerminalModel
    @StateObject private var research: ResearchModel
    @Environment(\.dismiss) private var dismiss
    @ViewState<Bool> private var leaving = false
    @ViewState<Bool> private var opportunity = false
    @ViewState<JournalEntry?> private var deleting = nil
    let isModal: Bool
    init(terminal: TerminalModel, symbol: String, isModal: Bool) {
        self.terminal = terminal; self.isModal = isModal
        _research = StateObject(wrappedValue: ResearchModel(terminal: terminal, symbol: symbol))
    }
    private func status(_ section: ResearchSection) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if research.loading.contains(section) { ProgressView("Loading…") }
            if let error = research.errors[section] { Text(error).foregroundStyle(.orange); Button("Retry") { Task { await research.load(section) } } }
            if let updated = research.updated[section] { Text("Updated \(updated.formatted(date: .omitted, time: .shortened))").font(.caption).foregroundStyle(.secondary) }
        }
    }
    var body: some View {
        List {
            Section("Quote") {
                status(.quote)
                if let quote = research.quote { QuoteRow(quote: quote); Text("\(quote.currency ?? "—") · \(quote.source)").font(.caption).foregroundStyle(.secondary) }
            }
            Section("Price chart") {
                Picker("Range", selection: $research.range) { ForEach(TerminalModel.chartRanges, id: \.self) { Text($0) } }.pickerStyle(.segmented)
                status(.chart)
                if !research.candles.isEmpty {
                    Chart(research.candles) { point in LineMark(x: .value("Date", point.date), y: .value("Close", point.close)).foregroundStyle(.orange) }
                        .frame(height: 220).chartYScale(domain: .automatic(includesZero: false))
                        .accessibilityLabel("\(research.symbol) closing prices, \(research.range)")
                }
            }
            Section("Opportunity checklist") {
                Button("Edit opportunity") { opportunity = true }
                Text("Changes and earnings expectations are available in Full company research.").font(.caption).foregroundStyle(.secondary)
            }
            Section("News") {
                status(.news)
                ForEach(research.news.prefix(10)) { item in if let url = item.url { Link(destination: url) { VStack(alignment: .leading) { Text(item.title); Text(item.publisher).font(.caption).foregroundStyle(.secondary) } } } }
                if research.news.isEmpty && !research.loading.contains(.news) && research.errors[.news] == nil { Text("No headlines available.").foregroundStyle(.secondary) }
            }
            Section("Research notes") {
                TextField("Search note titles and text", text: $research.noteSearch)
                    .autocorrectionDisabled().submitLabel(.search).onSubmit { Task { await research.searchNotes() } }
                HStack {
                    Button("Search notes") { Task { await research.searchNotes() } }
                    if !research.noteSearch.isEmpty || !research.notesQuery.isEmpty { Button("Clear search") { Task { await research.clearNotesSearch() } } }
                }.buttonStyle(.borderless)
                if let error = research.noteSearchError { Text(error).foregroundStyle(.orange) }
                if !research.notesQuery.isEmpty { Text("Results for “\(research.notesQuery)”").font(.caption).foregroundStyle(.secondary) }
                status(.notes)
                ForEach(research.notes) { note in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(note.title).font(.headline); Text(note.body).font(.callout)
                        Button("Delete note", role: .destructive) { deleting = note }
                            .buttonStyle(.borderless).disabled(research.deletingNoteIDs.contains(note.id))
                        if research.deletingNoteIDs.contains(note.id) { ProgressView("Deleting note…") }
                        if let error = research.noteDeleteErrors[note.id] {
                            Text(error).font(.callout).foregroundStyle(.red)
                            Button("Refresh notes") { Task { await research.load(.notes) } }.buttonStyle(.borderless)
                        }
                    }
                }
                if research.notes.isEmpty && !research.loading.contains(.notes) && research.errors[.notes] == nil {
                    Text(LocalizedStringKey(research.notesQuery.isEmpty ? "No research notes yet." : "No matching notes.")).foregroundStyle(.secondary)
                }
                if research.loadingMoreNotes { ProgressView("Loading older notes…") }
                if let error = research.notePageError { Text(error).foregroundStyle(.orange) }
                if research.nextNoteCursor != nil {
                    Button(LocalizedStringKey(research.notePageError == nil ? "Load older notes" : "Retry older notes")) { Task { await research.loadMoreNotes() } }
                        .disabled(research.loading.contains(.notes) || research.loadingMoreNotes)
                }
                TextField("Note title", text: $research.title)
                TextEditor(text: $research.bodyText).frame(minHeight: 120).accessibilityLabel("Note body")
                Button(LocalizedStringKey(research.saving ? "Saving…" : "Save note")) { Task { await research.saveNote() } }.disabled(research.saving || research.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                if let error = research.saveError { Text(error).foregroundStyle(.orange) }
                if let message = research.message { Text(message).foregroundStyle(.secondary) }
                if research.hasDraft { Button("Keep offline in inbox") { research.queueDraft() }.disabled(research.saving) }
                if research.hasDraft { Text("Draft saved on this device until sign-out.").font(.caption).foregroundStyle(.secondary) }
            }
            if let server = terminal.server {
                Section { Link("Full company research", destination: server.researchURL(symbol: research.symbol)); ShareLink("Share research link", item: server.researchURL(symbol: research.symbol)) }
            }
        }.navigationTitle(research.symbol)
            .sheet(isPresented: $opportunity) { OpportunityEditor(terminal: terminal, symbol: research.symbol) }
            .refreshable { await research.refresh() }
            .task { await research.refreshOverview() }
            .task(id: research.range) { await research.load(.chart) }
            .interactiveDismissDisabled(research.hasDraft || research.saving)
            .terminalBackButtonHidden(research.hasDraft || research.saving)
            .toolbar {
                if isModal || research.hasDraft || research.saving {
                    ToolbarItem(placement: .cancellationAction) { Button(LocalizedStringKey(isModal ? "Close" : "Back")) { if research.hasDraft || research.saving { leaving = true } else { dismiss() } } }
                }
            }
            .confirmationDialog("Leave research?", isPresented: $leaving, titleVisibility: .visible) {
                Button("Keep draft and leave") { dismiss() }
                if !research.saving { Button("Discard draft and leave", role: .destructive) { research.discardDraft(); dismiss() } }
                Button("Stay", role: .cancel) {}
            } message: { Text(LocalizedStringKey(research.saving ? "Your note is still saving. Newer edits remain saved on this device." : "Your draft is saved on this device and cleared on sign-out.")) }
            .alert("Delete research note?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) {
                Button("Delete note", role: .destructive) {
                    if let note = deleting { Task { await research.deleteNote(note) } }
                    deleting = nil
                }
                Button("Cancel", role: .cancel) { deleting = nil }
            } message: {
                if let note = deleting { Text("\(note.symbol) · \(note.title)\n\n\(nativeText("This removes the saved note from the Mac and every connected device. Your current draft is kept."))") }
            }
    }
}
extension View {
    @ViewBuilder func terminalBackButtonHidden(_ hidden: Bool) -> some View {
        #if os(iOS)
        navigationBarBackButtonHidden(hidden)
        #else
        self
        #endif
    }
}


private struct OpportunityEditor: View {
    @StateObject private var model: OpportunityModel
    @Environment(\.dismiss) private var dismiss
    @ViewState<String?> private var confirmation = nil
    init(terminal: TerminalModel, symbol: String) {
        _model = StateObject(wrappedValue: OpportunityModel(terminal: terminal, symbol: symbol))
    }
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("One shared opportunity card per company. Buy ranges are your assumptions, not trading instructions. Links refer to saved research.")
                        .font(.caption).foregroundStyle(.secondary)
                    if model.busy { ProgressView("Loading…") }
                    if let error = model.error { Text(error).foregroundStyle(.orange) }
                    if let message = model.message { Text(message).foregroundStyle(.secondary) }
                    Button("Reload saved card") { if model.dirty { confirmation = "reload" } else { Task { await model.reload() } } }.disabled(model.busy)
                }
                if model.loaded {
                    Section("Research status") {
                        Picker("Research status", selection: $model.draft.status) {
                            Text("To research").tag("research"); Text("Waiting for price").tag("price")
                            Text("Waiting for earnings").tag("earnings"); Text("Excluded for now").tag("excluded")
                        }
                        TextField("Why I am watching", text: $model.draft.reason, axis: .vertical).lineLimit(3...8)
                        TextField("Next catalyst", text: $model.draft.catalyst, axis: .vertical)
                        TextField("Review date (YYYY-MM-DD)", text: Binding(get: { model.draft.reviewDate ?? "" }, set: { model.draft.reviewDate = $0.isEmpty ? nil : $0 }))
                    }.disabled(model.busy)
                    Section("Expected range") {
                        TextField("Buy range low", value: $model.draft.buyLow, format: .number)
                        TextField("Buy range high", value: $model.draft.buyHigh, format: .number)
                        Picker("Currency", selection: $model.draft.currency) { ForEach(["USD","EUR","GBP","JPY","CHF","CAD","AUD","CNY","HKD"], id: \.self) { Text($0) } }
                        Text("Saved thesis and valuation links are preserved. Manage links in Full company research.").font(.caption).foregroundStyle(.secondary)
                    }.disabled(model.busy)
                    Section {
                        Button("Save opportunity") { Task { await model.save() } }.disabled(model.busy)
                        if model.recordId != nil { Button("Delete opportunity", role: .destructive) { confirmation = "delete" }.disabled(model.busy) }
                    }
                }
            }.navigationTitle(model.symbol + " · " + nativeText("Opportunity"))
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { if model.dirty { confirmation = "leave" } else { dismiss() } }.disabled(model.busy) } }
                .task { if !model.loaded { await model.reload() } }
                .interactiveDismissDisabled(model.dirty || model.busy)
                .confirmationDialog("Confirm opportunity action", isPresented: Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }), titleVisibility: .visible) {
                    if confirmation == "reload" { Button("Replace unsaved edits with the latest saved card?", role: .destructive) { Task { await model.reload() }; confirmation = nil } }
                    if confirmation == "delete" { Button("Delete this shared opportunity card?", role: .destructive) { Task { await model.remove() }; confirmation = nil } }
                    if confirmation == "leave" { Button("Discard draft and leave", role: .destructive) { confirmation = nil; dismiss() } }
                    Button("Cancel", role: .cancel) { confirmation = nil }
                }
        }
    }
}
