import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "./db.js";
import { addRecord, records, updateRecord } from "./records.js";
import { journalSchema } from "./routes/journal.js";
import { symbolSchema } from "./validation.js";
import { digest } from "./research-workflow.js";
import type { Inbox } from "./research-actions.js";
export const inboxSchema=z.object({clientId:z.string().uuid(),title:z.string().trim().min(1).max(120),text:z.string().max(17000),url:z.string().max(2000).refine(v=>{try{return !v||/^https?:$/.test(new URL(v).protocol);}catch{return false;}},"Use an HTTP(S) link.").or(z.literal("")),symbol:symbolSchema.optional(),image:journalSchema.shape.image});
export type InboxItem=z.infer<typeof inboxSchema>&{status:"pending"|"archived"|"converted";journalId?:number;receivedAt:string;inputHash:string};
// Both inbox APIs read the same collection. Translate records saved by the original capture API.
export function normalizeInbox(item: Inbox | InboxItem): Inbox {
  if ('captureId' in item) return item;
  return {
    captureId: item.clientId, title: item.title, symbol: item.symbol ?? null,
    url: item.url, excerpt: '', note: item.text, image: item.image, inputHash: item.inputHash,
    capturedAt: item.receivedAt, receivedAt: item.receivedAt,
    status: item.status === 'pending' ? 'inbox' : 'archived',
    conversion: item.status === 'converted' && item.symbol && item.journalId
      ? {kind: 'journal', id: item.journalId, symbol: item.symbol, inputVersion: 0, reason: ''} : null,
  };
}
export function inboxForCaptureClient(p: Inbox) {
  return {
    title: p.title, url: p.url, text: [p.excerpt, p.note].filter(Boolean).join('\n\n'),
    symbol: p.symbol ?? undefined, image: p.image, receivedAt: p.receivedAt,
    status: p.conversion ? 'converted' : p.status === 'inbox' ? 'pending' : 'archived',
    journalId: p.conversion?.kind === 'journal' ? p.conversion.id : undefined,
    conversion: p.conversion,
  };
}
export async function captureInbox(input: z.infer<typeof inboxSchema>) {
  return db.transaction(async () => {
    const hash = digest(input);
    const rows = await records<Inbox | InboxItem>('research-inbox');
    const existing = rows.find(r => normalizeInbox(r.payload).captureId === input.clientId);
    if (existing) {
      if (normalizeInbox(existing.payload).inputHash !== hash) throw new Error('This capture ID already belongs to different content.');
      return {id: existing.id, duplicate: true};
    }
    const receipt = await db.prepare('SELECT payload FROM research_records WHERE kind=? AND record_key=?').get('inbox-receipt', input.clientId);
    if (receipt) {
      const saved = JSON.parse(receipt.payload);
      if (saved.inputHash !== hash) throw new Error('This capture ID already belongs to different content.');
      return {id: saved.id, duplicate: true};
    }
    const other = await db.prepare('SELECT id FROM research_records WHERE kind=? AND record_key=?').get('capture-receipt', `research-inbox:${input.clientId}`);
    if (other) throw new Error('This capture ID already belongs to different content.');
    if (rows.length >= 200) throw new Error('Inbox limit is 200 items. Remove finished items before collecting more.');
    const now = new Date().toISOString();
    const item: Inbox = {
      captureId: input.clientId, title: input.title, symbol: input.symbol ?? null,
      url: input.url, excerpt: '', note: input.text, image: input.image, inputHash: hash,
      capturedAt: now, receivedAt: now, status: 'inbox', conversion: null,
    };
    const id = await addRecord('research-inbox', item, input.clientId);
    await addRecord('inbox-receipt', {clientId: input.clientId, inputHash: hash, id}, input.clientId);
    return {id, duplicate: false};
  })();
}
export async function convertInbox(id: number, version: number, symbol: string, title: string, text: string) {
  return db.transaction(async () => {
    const row = (await records<Inbox | InboxItem>('research-inbox')).find(r => r.id === id);
    if (!row || row.version !== version) throw new Error('Inbox item changed. Reload before converting.');
    const item = normalizeInbox(row.payload);
    if (item.conversion) {
      if (item.conversion.kind !== 'journal') throw new Error('This item has already been organized. Open its saved record.');
      return {id: item.conversion.id};
    }
    const body = [text, item.url ? `Source: ${item.url}` : ''].filter(Boolean).join('\n\n');
    const parsed = journalSchema.parse({symbol, title, body, kind: 'research', image: item.image});
    const result = await db.prepare('INSERT INTO journal_entries (symbol,title,body,kind,image,version) VALUES (?,?,?,?,?,?)')
      .run(symbol, parsed.title, parsed.body, 'research', parsed.image ?? null, randomUUID());
    const journalId = Number(result.lastInsertRowid);
    await updateRecord('research-inbox', id, version, {
      ...item, symbol, status: 'archived', conversion: {kind: 'journal', id: journalId, symbol, inputVersion: version, reason: ''},
    });
    return {id: journalId};
  })();
}
