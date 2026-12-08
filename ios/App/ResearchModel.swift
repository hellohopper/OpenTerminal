import Foundation
import SwiftUI
import Combine
import OpenTerminalCore

enum ResearchSection: String, CaseIterable { case quote = "Quote", chart = "Price chart", news = "News", notes = "Research notes" }
struct ResearchDraft: Equatable { var title = ""; var body = ""; var isEmpty: Bool { title.isEmpty && body.isEmpty } }
@MainActor final class ResearchNoteState: ObservableObject {
    @Published var title: String { didSet { if title != oldValue { edited() } } }
    @Published var body: String { didSet { if body != oldValue { edited() } } }
    @Published var saving = false
    @Published var message: String?
    @Published var error: String?
    @Published var savedRevision = 0
    @Published var deleting: Set<Int> = []
    @Published var deleteErrors: [Int: String] = [:]
    @Published var deletedIDs: Set<Int> = []
    private(set) var draftRevision = 0
    init(_ draft: ResearchDraft) { title = draft.title; body = draft.body }
    private func edited() { draftRevision += 1; message = nil; error = nil }
    func clear() {
        title = ""; body = ""; saving = false; message = nil; error = nil
        savedRevision = 0; draftRevision = 0; deleting = []; deleteErrors = [:]; deletedIDs = []
    }
}

@MainActor final class ResearchModel: ObservableObject {
    @Published var quote: Quote?
    @Published var candles: [Candle] = []
    @Published var news: [NewsItem] = []
    @Published var notes: [JournalEntry] = []
    @Published private var searchText = ""
    var noteSearch: String { get { searchText } set { guard current else { return }; searchText = newValue; noteSearchError = nil } }
    @Published private(set) var notesQuery = ""
    @Published private(set) var nextNoteCursor: Int?
    @Published private(set) var loadingMoreNotes = false
    @Published private(set) var notePageError: String?
    @Published private(set) var noteSearchError: String?
    @Published private var selectedRange = "6M"
    var range: String { get { selectedRange } set { guard current else { return }; selectedRange = newValue; terminal.rememberChartRange(newValue) } }
    @Published var loading: Set<ResearchSection> = []
    @Published var errors: [ResearchSection: String] = [:]
    @Published var updated: [ResearchSection: Date] = [:]
    var title: String { get { noteState.title } set { guard current else { return }; noteState.title = newValue; keepDraft() } }
    var bodyText: String { get { noteState.body } set { guard current else { return }; noteState.body = newValue; keepDraft() } }
    var saving: Bool { get { noteState.saving } set { noteState.saving = newValue } }
    var message: String? { get { noteState.message } set { noteState.message = newValue } }
    var saveError: String? { get { noteState.error } set { noteState.error = newValue } }
    var noteRevision: Int { noteState.savedRevision }
    var deletingNoteIDs: Set<Int> { noteState.deleting }
    var noteDeleteErrors: [Int: String] { noteState.deleteErrors }
    let symbol: String
    private let terminal: TerminalModel
    private let session: UUID
    private let draftKey: String
    private let noteState: ResearchNoteState
    private var noteUpdates: AnyCancellable?
    private var noteDeletions: AnyCancellable?
    private var noteSaves: AnyCancellable?
    private var authorization: AnyCancellable?
    private var notesRefresh: Task<Void, Never>?
    private var requests: [ResearchSection: UUID] = [:]
    var hasDraft: Bool { !draft.isEmpty }
    private var draft: ResearchDraft { ResearchDraft(title: title, body: bodyText) }

    init(terminal: TerminalModel, symbol: String) {
        self.terminal = terminal; self.symbol = symbol; session = terminal.sessionID
        draftKey = "\(terminal.server?.origin.absoluteString ?? "")|\(symbol)"
        var restored: ResearchDraft?, restoreError: String?
        if terminal.signedIn, let origin = terminal.server?.origin.absoluteString {
            do { if let value = try terminal.researchFiles?.draft(origin: origin, symbol: symbol) { restored = ResearchDraft(title: value.title, body: value.body) } }
            catch { restoreError = error.localizedDescription }
        }
        let state = terminal.signedIn ? (terminal.researchNoteStates[draftKey] ?? ResearchNoteState(terminal.researchDrafts[draftKey] ?? restored ?? ResearchDraft())) : ResearchNoteState(ResearchDraft())
        if terminal.signedIn { terminal.researchNoteStates[draftKey] = state }; noteState = state
        if let restoreError { state.error = restoreError }
        selectedRange = terminal.signedIn ? terminal.preferredChartRange : "6M"
        noteUpdates = state.objectWillChange.sink { [weak self] in self?.objectWillChange.send() }
        noteDeletions = state.$deletedIDs.sink { [weak self] ids in self?.notes.removeAll { ids.contains($0.id) } }
        noteSaves = state.$savedRevision.dropFirst().sink { [weak self] _ in self?.scheduleNotesRefresh() }
        authorization = terminal.$signedIn.sink { [weak self] signedIn in if !signedIn { self?.clear() } }
    }
    private var current: Bool { terminal.sessionID == session && terminal.signedIn }
    private func clear() {
        requests = [:]; notesRefresh?.cancel(); notesRefresh = nil
        quote = nil; candles = []; news = []; notes = []; searchText = ""; notesQuery = ""; nextNoteCursor = nil
        loading = []; loadingMoreNotes = false; errors = [:]; updated = [:]; notePageError = nil; noteSearchError = nil
        loadedRange = nil; selectedRange = "6M"
    }
    private func keepDraft() {
        guard current else { return }
        terminal.researchDrafts[draftKey] = draft.isEmpty ? nil : draft
        if let origin = terminal.server?.origin.absoluteString {
            do { try terminal.researchFiles?.saveDraft(StoredResearchDraft(title: title, body: bodyText), origin: origin, symbol: symbol) }
            catch { saveError = error.localizedDescription }
        }
    }
    func queueDraft() {
        guard current, !saving else { return }
        if terminal.researchInbox.collect(title: title, text: bodyText, url: "", symbol: symbol) { discardDraft(); message = nativeText("Saved in the offline research inbox.") }
        else { saveError = terminal.researchInbox.error }
    }
    func discardDraft() {
        guard current, !saving else { return }
        do {
            if let origin = terminal.server?.origin.absoluteString { try terminal.researchFiles?.saveDraft(StoredResearchDraft(), origin: origin, symbol: symbol) }
            noteState.title = ""; noteState.body = ""; terminal.researchDrafts[draftKey] = nil; message = nil; saveError = nil
        } catch { saveError = error.localizedDescription }
    }
    func refreshOverview() async {
        async let quote: Void = load(.quote)
        async let news: Void = load(.news)
        async let notes: Void = load(.notes)
        _ = await (quote, news, notes)
    }
    func refresh() async {
        async let overview: Void = refreshOverview()
        async let chart: Void = load(.chart)
        _ = await (overview, chart)
    }
    func load(_ section: ResearchSection) async {
        if section == .notes { await loadNotes(); return }
        guard current, !Task.isCancelled, let api = terminal.api else { return }
        let request = UUID(), selectedRange = range
        requests[section] = request; loading.insert(section); errors[section] = nil
        if section == .chart && loadedRange != selectedRange { candles = []; updated[.chart] = nil }
        defer { if requests[section] == request { loading.remove(section) } }
        func accept() -> Bool { current && !Task.isCancelled && requests[section] == request && (section != .chart || selectedRange == range) }
        do {
            switch section {
            case .quote:
                let values: [Quote] = try await api.get("/api/quotes", query: ["symbols": symbol])
                guard accept() else { return }; quote = values.first
            case .chart:
                let values: [Candle] = try await api.get("/api/history/\(symbol)", query: ["range": selectedRange])
                guard accept() else { return }; candles = values.sorted { $0.time < $1.time }; loadedRange = selectedRange
            case .news:
                let values: [NewsItem] = try await api.get("/api/news", query: ["symbol": symbol])
                guard accept() else { return }; news = values
            case .notes: break // Notes use their own cursor and search request guard.
            }
            updated[section] = .now
        } catch {
            guard accept(), !(error is CancellationError) else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { errors[section] = error.localizedDescription }
        }
    }
    func searchNotes() async {
        guard current, !Task.isCancelled else { return }
        let query = noteSearch.trimmingCharacters(in: .whitespacesAndNewlines)
        guard query.utf16.count <= 200, query.split(whereSeparator: { $0.isWhitespace }).count <= 8 else {
            noteSearchError = nativeText("Use up to 200 characters and eight search keywords."); return
        }
        noteSearchError = nil
        if query != notesQuery { notes = []; nextNoteCursor = nil; updated[.notes] = nil }
        notesQuery = query
        await loadNotes()
    }
    func clearNotesSearch() async { noteSearch = ""; await searchNotes() }
    func loadMoreNotes() async {
        guard let cursor = nextNoteCursor, !loading.contains(.notes), !loadingMoreNotes else { return }
        await loadNotes(before: cursor)
    }
    private func loadNotes(before: Int? = nil) async {
        guard current, !Task.isCancelled, let api = terminal.api else { return }
        let request = UUID(), query = notesQuery
        requests[.notes] = request
        if before == nil { loading.insert(.notes); errors[.notes] = nil; loadingMoreNotes = false }
        else { loadingMoreNotes = true }
        notePageError = nil
        defer {
            if requests[.notes] == request { loading.remove(.notes); loadingMoreNotes = false }
        }
        func accept() -> Bool { current && !Task.isCancelled && requests[.notes] == request && notesQuery == query }
        var parameters = ["symbol": symbol, "kind": "research"]
        if !query.isEmpty { parameters["q"] = query }
        if let before { parameters["before"] = String(before) }
        do {
            let page: JournalList = try await api.get("/api/journal", query: parameters)
            guard accept() else { return }
            guard query.isEmpty || page.query == query else {
                throw ConnectionError.response(409, "Update the Mac backend to search research notes.")
            }
            var seen = Set(before == nil ? [] : notes.map(\.id))
            let rows = page.entries.filter { !noteState.deletedIDs.contains($0.id) && seen.insert($0.id).inserted }
            notes = before == nil ? rows : notes + rows
            nextNoteCursor = page.nextCursor.flatMap { $0 > 0 && $0 < (before ?? Int.max) ? $0 : nil }
            updated[.notes] = .now
        } catch {
            guard accept(), !(error is CancellationError) else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else if before == nil { errors[.notes] = error.localizedDescription }
            else { notePageError = error.localizedDescription }
        }
    }
    private var loadedRange: String?
    func deleteNote(_ note: JournalEntry) async {
        guard current, let api = terminal.api, !Task.isCancelled, note.symbol == symbol,
              !noteState.deleting.contains(note.id), !noteState.deletedIDs.contains(note.id),
              let saved = notes.first(where: { $0.id == note.id }) else { return }
        guard saved == note else { noteState.deleteErrors[note.id] = nativeText("This note changed. Refresh and review it before deleting."); return }
        guard let version = note.version, !version.isEmpty, version.utf16.count <= 100 else {
            noteState.deleteErrors[note.id] = nativeText("Update the Mac backend before deleting research notes."); return
        }
        noteState.deleting.insert(note.id); noteState.deleteErrors[note.id] = nil
        defer { noteState.deleting.remove(note.id) }
        do {
            try await api.delete("/api/journal/\(note.id)", query: ["version": version])
            guard current else { return }
            // Share the confirmed removal with reopened views and filter delayed pages in this session.
            noteState.deletedIDs.insert(note.id)
        } catch {
            guard current, !(error is CancellationError) else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { noteState.deleteErrors[note.id] = error.localizedDescription }
        }
    }
    private func scheduleNotesRefresh() {
        guard current else { return }
        // Invalidate pre-save pages immediately, before the replacement task starts.
        requests[.notes] = UUID(); loading.remove(.notes); loadingMoreNotes = false; updated[.notes] = nil; notePageError = nil
        notesRefresh?.cancel()
        notesRefresh = Task { [weak self] in
            guard !Task.isCancelled else { return }
            await self?.load(.notes)
        }
    }
    func saveNote() async {
        guard current, let api = terminal.api, !saving, !Task.isCancelled else { return }
        let submitted = draft, revision = noteState.draftRevision
        let submittedTitle = submitted.title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !submittedTitle.isEmpty, submittedTitle.utf16.count <= 120, submitted.body.utf16.count <= 20000 else {
            saveError = nativeText("Use a title up to 120 characters and a note up to 20,000 characters."); return
        }
        saving = true; message = nil; saveError = nil; defer { saving = false }
        do {
            let _: Acknowledgement = try await api.post("/api/journal", body: NoteInput(symbol: symbol, title: submittedTitle, body: submitted.body))
            // An acknowledged write is complete even if its presenting task was canceled.
            guard current else { return }
            if noteState.draftRevision == revision {
                title = ""; bodyText = ""; message = nativeText("Note saved.")
            } else { message = nativeText("Note saved. Newer edits are kept as a draft.") }
            noteState.savedRevision += 1
        } catch {
            guard current, !(error is CancellationError) else { return }
            if error as? ConnectionError == .unauthorized { await terminal.report(error) }
            else { saveError = error.localizedDescription }
        }
    }
}
func nativeText(_ key: String) -> String { NSLocalizedString(key, comment: "") }

// Uses the same version-checked opportunity card as the browser.
struct OpportunityPayload: Codable, Equatable, Sendable {
    var symbol: String
    var status = "research"
    var reason = ""
    var catalyst = ""
    var reviewDate: String?
    var currency = "USD"
    var buyLow: Double?
    var buyHigh: Double?
    var thesisId: Int?
    var valuationId: Int?
    enum CodingKeys: String, CodingKey { case symbol, status, reason, catalyst, reviewDate, currency, buyLow, buyHigh, thesisId, valuationId }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(symbol, forKey: .symbol); try c.encode(status, forKey: .status)
        try c.encode(reason, forKey: .reason); try c.encode(catalyst, forKey: .catalyst)
        try c.encode(currency, forKey: .currency)
        // Explicit nulls are part of the shared API's replacement contract.
        try c.encode(reviewDate, forKey: .reviewDate); try c.encode(buyLow, forKey: .buyLow)
        try c.encode(buyHigh, forKey: .buyHigh); try c.encode(thesisId, forKey: .thesisId)
        try c.encode(valuationId, forKey: .valuationId)
    }
}
struct OpportunityRow: Decodable, Sendable { let id: Int; let version: Int; let payload: OpportunityPayload }
struct OpportunitySubmission: Encodable, Sendable {
    let payload: OpportunityPayload; let version: Int; let recordId: Int?
    enum CodingKeys: String, CodingKey { case version, recordId }
    func encode(to encoder: Encoder) throws {
        try payload.encode(to: encoder)
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(version, forKey: .version); try c.encode(recordId, forKey: .recordId)
    }
}
@MainActor final class OpportunityModel: ObservableObject {
    @Published var draft: OpportunityPayload
    @Published private(set) var saved: OpportunityPayload
    @Published private(set) var busy = false
    @Published private(set) var loaded = false
    @Published private(set) var error: String?
    @Published private(set) var message: String?
    private(set) var version = 0
    private(set) var recordId: Int?
    private let terminal: TerminalModel
    private let session: UUID
    let symbol: String
    var dirty: Bool { draft != saved }
    private var current: Bool { terminal.sessionID == session && terminal.signedIn }
    init(terminal: TerminalModel, symbol: String) {
        self.terminal = terminal; session = terminal.sessionID; self.symbol = symbol
        let initial = OpportunityPayload(symbol: symbol); draft = initial; saved = initial
    }
    func reload() async {
        guard current, let api = terminal.api, !busy else { return }
        busy = true; error = nil; message = nil; defer { busy = false }
        do {
            let rows: [OpportunityRow] = try await api.get("/api/research-workflow/opportunities")
            guard current, !Task.isCancelled else { return }
            let row = rows.first { $0.payload.symbol == symbol }
            draft = row?.payload ?? OpportunityPayload(symbol: symbol); saved = draft
            version = row?.version ?? 0; recordId = row?.id; loaded = true
        } catch { await report(error) }
    }
    func save() async {
        guard current, let api = terminal.api, loaded, !busy, !Task.isCancelled else { return }
        let submitted = draft
        busy = true; error = nil; message = nil; defer { busy = false }
        do {
            let row: OpportunityRow = try await api.post("/api/research-workflow/opportunities", body: OpportunitySubmission(payload: submitted, version: version, recordId: recordId))
            guard current, !Task.isCancelled else { return }
            saved = row.payload; version = row.version; recordId = row.id
            if draft == submitted { draft = row.payload }
            message = nativeText("Opportunity saved.")
        } catch { await report(error) }
    }
    func remove() async {
        guard current, let api = terminal.api, loaded, !busy, let recordId, !Task.isCancelled else { return }
        busy = true; error = nil; message = nil; defer { busy = false }
        do {
            try await api.delete("/api/research-workflow/opportunities/\(recordId)", query: ["version": String(version)])
            guard current, !Task.isCancelled else { return }
            draft = OpportunityPayload(symbol: symbol); saved = draft; version = 0; self.recordId = nil
            message = nativeText("Opportunity removed.")
        } catch { await report(error) }
    }
    private func report(_ failure: Error) async {
        guard current, !(failure is CancellationError) else { return }
        if failure as? ConnectionError == .unauthorized { await terminal.report(failure) }
        else { error = failure.localizedDescription }
    }
}
