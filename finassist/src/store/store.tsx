import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  AppData, AssistantMessage, CompanyProfile, DocumentRecord, Extraction, FinancialAccount, ImportBatch, Invoice, Match, Reminder, ReminderLevel, Transaction, TxSource,
} from '../domain/types.ts'
import { emptyData } from '../domain/types.ts'
import { todayISO, addDays, diffDays } from '../domain/dates.ts'
import { buildDemoData, sampleExtraction } from '../demo/demoData.ts'
import { confirmMatch, manualMatch, rejectMatch, runMatching } from '../domain/matching.ts'
import { mergeTransactions, normalizeRows, type ColumnMapping, type Table } from '../domain/importTransactions.ts'
import { findDuplicateDocument, parseInvoiceText } from '../domain/extraction.ts'
import { invoiceFromExtraction, statusAfterAnalysis } from '../domain/invoices.ts'
import { answerLocally } from '../domain/assistantTools.ts'
import { draftReminder, newReminder } from '../domain/reminders.ts'
import { invoiceState } from '../domain/derive.ts'
import { uid } from '../domain/text.ts'
import { detectMime, safeName, sha256, validateFile } from '../lib/files.ts'
import { deleteFile, getFile, putFile } from '../lib/fileStore.ts'
import { supabase } from '../lib/supabase.ts'
import { createLiveSync, createWorkspace, loadWorkspace } from './liveSync.ts'
import { toast } from '../lib/toast.ts'

export type Mode = 'demo' | 'local' | 'live'
export interface AppState {
  ready: boolean
  mode: Mode | null
  data: AppData
  user: { id: string; email: string } | null
  workspaceId: string | null
  sync: 'idle' | 'saving' | 'error'
  syncError: string | null
  today: string
}

const KEYS = { mode: 'clairo.mode', demo: 'clairo.demo.v1', demoBuilt: 'clairo.demo.built', local: 'clairo.local.v1' }
const initial: AppState = { ready: false, mode: null, data: emptyData(), user: null, workspaceId: null, sync: 'idle', syncError: null, today: todayISO() }

const reuse = (prev: Match[], next: Match[]): Match[] => {
  const old = new Map(prev.map((m) => [m.id, m]))
  return next.map((m) => { const o = old.get(m.id); return o && JSON.stringify(o) === JSON.stringify(m) ? o : m })
}

class Store {
  state: AppState = initial
  private listeners = new Set<() => void>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private syncBase: AppData = emptyData()
  private liveSync: ReturnType<typeof createLiveSync> | null = null
  private queue: Promise<void> = Promise.resolve()
  private booted = false

  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l) }
  getSnapshot = () => this.state
  private set(p: Partial<AppState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l()) }

  // ─── Démarrage ──────────────────────────────────────────────────────────────
  async boot() {
    if (this.booted) return
    this.booted = true
    const today = todayISO()
    if (supabase) {
      const { data } = await supabase.auth.getSession()
      if (data.session) { await this.bootLive(supabase, data.session.user); return }
      supabase.auth.onAuthStateChange((evt, session) => {
        if (evt === 'SIGNED_IN' && session && this.state.mode !== 'live') void this.bootLive(supabase!, session.user)
        if (evt === 'SIGNED_OUT' && this.state.mode === 'live') this.set({ ...initial, ready: true, today })
      })
    }
    const mode = localStorage.getItem(KEYS.mode) as Mode | null
    if (mode === 'demo') this.loadDemo(false)
    else if (mode === 'local') this.loadLocal()
    else this.set({ ready: true, today })
  }

  private async bootLive(sb: SupabaseClient, user: { id: string; email?: string; user_metadata?: Record<string, string> }) {
    try {
      await sb.from('profiles').upsert({ id: user.id, first_name: user.user_metadata?.first_name ?? null, last_name: user.user_metadata?.last_name ?? null })
      let ctx = await loadWorkspace(sb, localStorage.getItem('clairo.ws'))
      if (!ctx) {
        const name = user.user_metadata?.company_name || 'Mon entreprise'
        await createWorkspace(sb, name)
        ctx = await loadWorkspace(sb)
      }
      if (!ctx) throw new Error('workspace')
      localStorage.setItem(KEYS.mode, 'live'); localStorage.setItem('clairo.ws', ctx.workspaceId)
      this.liveSync = createLiveSync(sb, ctx.workspaceId)
      this.syncBase = ctx.data
      this.set({ ready: true, mode: 'live', data: ctx.data, user: { id: user.id, email: user.email ?? '' }, workspaceId: ctx.workspaceId, today: todayISO() })
    } catch (e) {
      console.error(e)
      this.set({ ready: true, mode: null, syncError: 'Impossible de charger votre espace. Vérifiez votre connexion.' })
    }
  }

  startDemo() { localStorage.setItem(KEYS.mode, 'demo'); this.loadDemo(true) }
  startLocal() { localStorage.setItem(KEYS.mode, 'local'); this.loadLocal() }
  resetDemo() { this.loadDemo(true) }

  private loadDemo(fresh: boolean) {
    const today = todayISO()
    const built = localStorage.getItem(KEYS.demoBuilt)
    let data: AppData | null = null
    if (!fresh && built && Math.abs(diffDays(today, built)) <= 7) { try { data = JSON.parse(localStorage.getItem(KEYS.demo) ?? 'null') } catch { data = null } }
    if (!data) { data = buildDemoData(today); localStorage.setItem(KEYS.demoBuilt, today); localStorage.setItem(KEYS.demo, JSON.stringify(data)) }
    this.set({ ready: true, mode: 'demo', data, user: null, workspaceId: null, today })
  }
  private loadLocal() {
    let data: AppData = emptyData()
    try { data = { ...emptyData(), ...JSON.parse(localStorage.getItem(KEYS.local) ?? 'null') } } catch { /* première utilisation */ }
    this.set({ ready: true, mode: 'local', data, user: null, workspaceId: null, today: todayISO() })
  }

  async signOut() {
    if (this.state.mode === 'live' && supabase) await supabase.auth.signOut()
    localStorage.removeItem(KEYS.mode)
    this.liveSync = null
    this.set({ ...initial, ready: true, today: todayISO() })
  }
  /** Quitte la démo/le mode local sans supprimer les données locales. */
  leave() { localStorage.removeItem(KEYS.mode); this.set({ ...initial, ready: true, today: todayISO() }) }

  // ─── Mise à jour des données + persistance ──────────────────────────────────
  update(fn: (d: AppData) => AppData, opts: { rematch?: boolean } = {}) {
    const prev = this.state.data
    let next = fn(prev)
    if (opts.rematch) {
      const run = runMatching(next.transactions, next.invoices, next.matches, next.settings.match, new Date().toISOString())
      next = { ...next, matches: reuse(next.matches, run.matches) }
    }
    if (next === prev) return
    this.set({ data: next })
    this.persist(next)
  }
  private persist(next: AppData) {
    const { mode } = this.state
    if (mode === 'demo' || mode === 'local') {
      if (this.saveTimer) clearTimeout(this.saveTimer)
      this.saveTimer = setTimeout(() => { try { localStorage.setItem(mode === 'demo' ? KEYS.demo : KEYS.local, JSON.stringify(next)) } catch { toast('Espace de stockage du navigateur plein : exportez vos données.', 'error') } }, 250)
    } else if (mode === 'live' && this.liveSync) {
      const sync = this.liveSync
      this.set({ sync: 'saving' })
      const base = this.syncBase
      this.syncBase = next
      this.queue = this.queue.then(() => sync.push(base, next)).then(
        () => { if (this.state.sync !== 'error') this.set({ sync: 'idle' }) },
        (e: unknown) => { console.error(e); this.syncBase = base; this.set({ sync: 'error', syncError: 'Enregistrement impossible. Vos modifications sont affichées mais pas sauvegardées.' }) },
      )
    }
  }
  flush() { return this.queue }
  private audit(d: AppData, action: string, entity: string, entityId: string | null, detail?: string): AppData {
    return { ...d, audit: [...d.audit.slice(-199), { id: uid('au'), at: new Date().toISOString(), action, entity, entityId, detail }] }
  }

  // ─── Profil & réglages ──────────────────────────────────────────────────────
  setCompany(c: CompanyProfile) { this.update((d) => ({ ...d, company: c })) }
  patchCompany(p: Partial<CompanyProfile>) { this.update((d) => (d.company ? { ...d, company: { ...d.company, ...p } } : d)) }
  setSettings(p: Partial<AppData['settings']>) { this.update((d) => ({ ...d, settings: { ...d.settings, ...p } }), { rematch: !!p.match }) }
  setAccountBalance(accountId: string, cents: number | null) { this.update((d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === accountId ? { ...a, openingBalanceCents: cents } : a)) })) }

  // ─── Documents ──────────────────────────────────────────────────────────────
  async ingestFiles(files: File[]): Promise<{ added: number; rejected: { name: string; reason: string }[] }> {
    const rejected: { name: string; reason: string }[] = []
    let added = 0
    for (const file of files) {
      const err = await validateFile(file)
      if (err) { rejected.push({ name: file.name, reason: err }); continue }
      const hash = await sha256(file)
      if (this.state.data.documents.some((d) => d.contentHash === hash)) { rejected.push({ name: file.name, reason: 'Déjà importé (fichier identique).' }); continue }
      const id = uid('doc')
      const doc: DocumentRecord = { id, name: file.name.slice(0, 255), mimeType: detectMime(file), size: file.size, status: 'pending', uploadedAt: new Date().toISOString(), storagePath: null, contentHash: hash, extraction: null, errorMessage: null, invoiceId: null, corrections: [] }
      added++
      if (this.state.mode === 'live' && supabase && this.state.workspaceId) {
        const path = `${this.state.workspaceId}/${id}-${safeName(file.name)}`
        const up = await supabase.storage.from('documents').upload(path, file, { contentType: doc.mimeType, upsert: false })
        if (up.error) { rejected.push({ name: file.name, reason: 'Envoi impossible. Réessayez.' }); added--; continue }
        doc.storagePath = path
        this.update((d) => ({ ...d, documents: [doc, ...d.documents] }))
        void this.analyzeLive(doc)
      } else {
        await putFile(id, file).catch(() => undefined)
        this.update((d) => ({ ...d, documents: [doc, ...d.documents] }))
        void this.analyzeLocal(doc, file)
      }
    }
    return { added, rejected }
  }

  private patchDoc(id: string, p: Partial<DocumentRecord>, sync = true) {
    const fn = (d: AppData): AppData => ({ ...d, documents: d.documents.map((x) => (x.id === id ? { ...x, ...p } : x)) })
    if (sync) this.update(fn)
    else { this.state = { ...this.state, data: fn(this.state.data) }; this.syncBase = fn(this.syncBase); this.set({}) }
  }

  private async analyzeLive(doc: DocumentRecord) {
    const sb = supabase!
    try {
      await this.flush() // la ligne « documents » doit exister avant l'appel de la fonction
      this.patchDoc(doc.id, { status: 'analyzing' }, false)
      const { data, error } = await sb.functions.invoke('extract-document', { body: { documentId: doc.id } })
      if (error) throw error
      const [{ data: row }, { data: ext }] = await Promise.all([
        sb.from('documents').select('status, error_message').eq('id', doc.id).single(),
        sb.from('document_extractions').select('data, corrections').eq('document_id', doc.id).maybeSingle(),
      ])
      const extraction = (ext?.data as Extraction | undefined) ?? null
      this.patchDoc(doc.id, { status: row?.status ?? (data?.status ?? 'error'), errorMessage: row?.error_message ?? null, extraction }, false)
      if (extraction) this.markDuplicate(doc.id)
    } catch {
      this.patchDoc(doc.id, { status: 'error', errorMessage: 'L\'analyse a échoué. Vous pouvez saisir les informations manuellement.' })
    }
  }

  private async analyzeLocal(doc: DocumentRecord, file: File) {
    this.patchDoc(doc.id, { status: 'analyzing' })
    try {
      if (doc.mimeType === 'application/pdf') {
        const { pdfToText } = await import('../lib/pdfText.ts')
        const text = await pdfToText(file)
        const ex = parseInvoiceText(text)
        const empty = ex.totalTtcCents === null && !ex.invoiceNumber
        if (!text.trim() || empty) this.patchDoc(doc.id, { status: 'needs_review', extraction: blankExtraction('Aucun texte exploitable dans ce PDF (scan ?). Saisissez les informations.') })
        else this.patchDoc(doc.id, { status: 'needs_review', extraction: ex })
      } else {
        this.patchDoc(doc.id, { status: 'needs_review', extraction: blankExtraction('Lecture automatique des photos disponible avec un compte (analyse IA sécurisée). Saisissez les informations en regard de l\'image.') })
      }
      this.markDuplicate(doc.id)
    } catch {
      this.patchDoc(doc.id, { status: 'needs_review', extraction: blankExtraction('Lecture automatique impossible. Saisissez les informations.') })
    }
  }

  /** Ajoute un document d'exemple 100 % fictif (démo) : simule l'analyse en deux temps. */
  addSampleDocument() {
    const n = this.state.data.documents.length
    const id = uid('doc')
    const ex = sampleExtraction(n, this.state.today)
    const doc: DocumentRecord = { id, name: `exemple_facture_${n + 1}.pdf`, mimeType: 'application/pdf', size: 84_000, status: 'analyzing', uploadedAt: new Date().toISOString(), storagePath: null, contentHash: `sample-${id}`, extraction: null, errorMessage: null, invoiceId: null, corrections: [], demo: true }
    this.update((d) => ({ ...d, documents: [doc, ...d.documents] }))
    setTimeout(() => { this.patchDoc(id, { extraction: ex, status: statusAfterAnalysis(ex) }); this.markDuplicate(id) }, 1200)
  }

  private markDuplicate(id: string) {
    const d = this.state.data
    const doc = d.documents.find((x) => x.id === id)
    if (!doc?.extraction) return
    const dup = findDuplicateDocument(doc, d.documents.filter((x) => x.id !== id))
    if (dup) {
      const issues = `Doublon probable de « ${d.documents.find((x) => x.id === dup)?.name} ».`
      this.patchDoc(id, { status: 'needs_review', extraction: { ...doc.extraction, notes: [doc.extraction.notes, issues].filter(Boolean).join(' ') } })
    }
  }

  editExtraction(id: string, patch: Partial<Extraction>) {
    this.update((d) => ({
      ...d,
      documents: d.documents.map((x) => {
        if (x.id !== id) return x
        const base = x.extraction ?? blankExtraction(null)
        const corrections = [...x.corrections, ...(Object.keys(patch) as (keyof Extraction)[]).filter((k) => JSON.stringify(base[k]) !== JSON.stringify(patch[k])).map((k) => ({ at: new Date().toISOString(), field: k, from: base[k], to: patch[k] }))]
        return { ...x, extraction: { ...base, ...patch }, corrections, status: x.status === 'validated' ? 'needs_review' : x.status === 'error' || x.status === 'pending' ? 'needs_review' : x.status }
      }),
    }))
  }

  /** L'utilisateur confirme les données : crée/met à jour la facture associée puis relance le rapprochement. */
  validateDocument(id: string): { ok: boolean; reason?: string } {
    const doc = this.state.data.documents.find((x) => x.id === id)
    if (!doc?.extraction) return { ok: false, reason: 'Aucune donnée à valider.' }
    if (doc.extraction.totalTtcCents === null) return { ok: false, reason: 'Renseignez au moins le montant TTC.' }
    if (doc.extraction.documentType === 'unknown' || doc.extraction.documentType === 'other') return { ok: false, reason: 'Choisissez le type de document (achat, vente, ticket…).' }
    const now = new Date().toISOString()
    this.update((d) => {
      const inv = invoiceFromExtraction(doc, doc.extraction!, now, doc.invoiceId)
      if (!inv) return d
      const invoices = doc.invoiceId ? d.invoices.map((i) => (i.id === inv.id ? { ...inv, createdAt: i.createdAt } : i)) : [inv, ...d.invoices]
      const documents = d.documents.map((x) => (x.id === id ? { ...x, status: 'validated' as const, invoiceId: inv.id } : x))
      return this.audit({ ...d, invoices, documents }, 'validate', 'document', id)
    }, { rematch: true })
    return { ok: true }
  }

  deleteDocument(id: string) {
    const doc = this.state.data.documents.find((x) => x.id === id)
    this.update((d) => {
      const invIds = new Set(d.invoices.filter((i) => i.documentId === id).map((i) => i.id))
      return this.audit({
        ...d, documents: d.documents.filter((x) => x.id !== id), invoices: d.invoices.filter((i) => !invIds.has(i.id)),
        matches: d.matches.filter((m) => !m.allocations.some((a) => invIds.has(a.invoiceId))), reminders: d.reminders.filter((r) => !invIds.has(r.invoiceId)),
      }, 'delete', 'document', id)
    }, { rematch: true })
    if (doc && this.state.mode === 'local') void deleteFile(id).catch(() => undefined)
  }

  async documentUrl(doc: DocumentRecord): Promise<string | null> {
    if (doc.demo) return null
    if (this.state.mode === 'live' && supabase && doc.storagePath) {
      const { data } = await supabase.storage.from('documents').createSignedUrl(doc.storagePath, 300) // URL signée temporaire (5 min)
      return data?.signedUrl ?? null
    }
    const blob = await getFile(doc.id).catch(() => undefined)
    return blob ? URL.createObjectURL(blob) : null
  }
  async documentBlob(doc: DocumentRecord): Promise<Blob | null> {
    if (doc.demo) return null
    if (this.state.mode === 'live' && supabase && doc.storagePath) return (await supabase.storage.from('documents').download(doc.storagePath)).data
    return (await getFile(doc.id).catch(() => undefined)) ?? null
  }

  // ─── Factures (saisie manuelle) ─────────────────────────────────────────────
  saveInvoice(inv: Invoice) {
    this.update((d) => ({ ...d, invoices: d.invoices.some((i) => i.id === inv.id) ? d.invoices.map((i) => (i.id === inv.id ? inv : i)) : [inv, ...d.invoices] }), { rematch: true })
  }
  setInvoiceCancelled(id: string, cancelled: boolean) { this.update((d) => this.audit({ ...d, invoices: d.invoices.map((i) => (i.id === id ? { ...i, cancelled } : i)) }, cancelled ? 'cancel' : 'restore', 'invoice', id), { rematch: true }) }
  deleteInvoice(id: string) {
    this.update((d) => this.audit({ ...d, invoices: d.invoices.filter((i) => i.id !== id), matches: d.matches.filter((m) => !m.allocations.some((a) => a.invoiceId === id)), reminders: d.reminders.filter((r) => r.invoiceId !== id), documents: d.documents.map((x) => (x.invoiceId === id ? { ...x, invoiceId: null } : x)) }, 'delete', 'invoice', id), { rematch: true })
  }

  // ─── Transactions ───────────────────────────────────────────────────────────
  importTransactions(args: { table: Table; mapping: ColumnMapping; source: TxSource; filename: string }): ImportBatch {
    const d0 = this.state.data
    let account = d0.accounts.find((a) => a.kind === args.source)
    const accounts = [...d0.accounts]
    if (!account) { account = { id: uid('acc'), name: { bank: 'Compte bancaire', stripe: 'Stripe', paypal: 'PayPal', other: 'Autre' }[args.source], kind: args.source, currency: 'EUR', openingBalanceCents: null }; accounts.push(account) }
    const batchId = uid('batch')
    const res = normalizeRows(args.table, { source: args.source, mapping: args.mapping, accountId: account.id, batchId })
    const merged = mergeTransactions(d0.transactions, res.transactions)
    const batch: ImportBatch = { id: batchId, filename: args.filename, source: args.source, accountId: account.id, importedAt: new Date().toISOString(), rowCount: args.table.rows.length, insertedCount: merged.inserted.length, duplicateCount: merged.duplicates.length, skippedCount: res.skipped.length }
    this.update((d) => this.audit({ ...d, accounts, batches: [batch, ...d.batches], transactions: merged.merged }, 'import', 'transactions', batchId, `${batch.insertedCount} ajoutées, ${batch.duplicateCount} doublons`), { rematch: true })
    return batch
  }
  patchTx(id: string, p: Partial<Transaction>) { this.update((d) => ({ ...d, transactions: d.transactions.map((t) => (t.id === id ? { ...t, ...p } : t)) })) }
  deleteTx(id: string) { this.update((d) => this.audit({ ...d, transactions: d.transactions.filter((t) => t.id !== id), matches: d.matches.filter((m) => m.transactionId !== id) }, 'delete', 'transaction', id), { rematch: true }) }
  snooze(id: string, days: number) { this.patchTx(id, { snoozedUntil: addDays(this.state.today, days) }) }
  addAccount(a: Omit<FinancialAccount, 'id'>) { this.update((d) => ({ ...d, accounts: [...d.accounts, { ...a, id: uid('acc') }] })) }

  // ─── Rapprochements ─────────────────────────────────────────────────────────
  rematch() { this.update((d) => ({ ...d }), { rematch: true }) }
  confirm(matchId: string) { this.update((d) => this.audit({ ...d, matches: confirmMatch(d.matches, matchId, new Date().toISOString()) }, 'confirm', 'match', matchId), { rematch: true }) }
  reject(matchId: string) { this.update((d) => this.audit({ ...d, matches: rejectMatch(d.matches, matchId, new Date().toISOString()) }, 'reject', 'match', matchId), { rematch: true }) }
  link(txId: string, invoiceId: string, amountCents?: number) {
    this.update((d) => {
      const tx = d.transactions.find((t) => t.id === txId); const inv = d.invoices.find((i) => i.id === invoiceId)
      if (!tx || !inv) return d
      return this.audit({ ...d, matches: manualMatch(d.matches, tx, inv, new Date().toISOString(), amountCents) }, 'link', 'match', txId)
    }, { rematch: true })
  }
  unlink(matchId: string) { this.update((d) => this.audit({ ...d, matches: d.matches.map((m) => (m.id === matchId ? { ...m, status: 'rejected' as const, decidedAt: new Date().toISOString() } : m)) }, 'unlink', 'match', matchId), { rematch: true }) }

  // ─── Relances ───────────────────────────────────────────────────────────────
  createReminder(invoiceId: string, level: ReminderLevel): Reminder | null {
    const d = this.state.data
    const inv = d.invoices.find((i) => i.id === invoiceId)
    if (!inv) return null
    const st = invoiceState(inv, d, this.state.today)
    const r = newReminder(invoiceId, draftReminder(inv, level, d.company, st.outstandingCents ?? inv.totalTtcCents ?? 0, this.state.today), new Date().toISOString())
    this.update((x) => ({ ...x, reminders: [r, ...x.reminders] }))
    return r
  }
  editReminder(id: string, p: Partial<Pick<Reminder, 'subject' | 'body'>>) { this.update((d) => ({ ...d, reminders: d.reminders.map((r) => (r.id === id ? { ...r, ...p } : r)) })) }
  markReminderSent(id: string) { this.update((d) => this.audit({ ...d, reminders: d.reminders.map((r) => (r.id === id ? { ...r, markedSentAt: new Date().toISOString() } : r)) }, 'mark_sent', 'reminder', id)) }
  deleteReminder(id: string) { this.update((d) => ({ ...d, reminders: d.reminders.filter((r) => r.id !== id) })) }

  dismissAnomaly(id: string) { this.update((d) => ({ ...d, dismissedAnomalies: { ...d.dismissedAnomalies, [id]: new Date().toISOString() } })) }
  restoreAnomalies() { this.update((d) => ({ ...d, dismissedAnomalies: {} })) }

  // ─── Assistant ──────────────────────────────────────────────────────────────
  async ask(question: string): Promise<void> {
    const at = () => new Date().toISOString()
    const userMsg: AssistantMessage = { id: uid('msg'), role: 'user', text: question, at: at() }
    this.update((d) => ({ ...d, messages: [...d.messages.slice(-49), userMsg] }))
    let reply: AssistantMessage
    try {
      if (this.state.mode === 'live' && supabase) {
        const { data, error } = await supabase.functions.invoke('assistant', { body: { question, workspaceId: this.state.workspaceId } })
        if (error) throw error
        reply = { id: uid('msg'), role: 'assistant', text: data.text, at: at(), sources: data.sources, actions: data.actions, draft: data.draft }
      } else {
        const r = answerLocally(question, this.state.data, this.state.today)
        reply = { id: uid('msg'), role: 'assistant', text: r.text, at: at(), sources: r.sources, actions: r.actions, draft: r.draft }
      }
    } catch {
      reply = { id: uid('msg'), role: 'assistant', text: 'Je n\'ai pas pu répondre (erreur réseau). Vos données n\'ont pas été modifiées. Réessayez dans un instant.', at: at() }
    }
    this.update((d) => ({ ...d, messages: [...d.messages, reply] }))
  }
  clearMessages() { this.update((d) => ({ ...d, messages: [] })) }

  // ─── RGPD ───────────────────────────────────────────────────────────────────
  async exportAllData(): Promise<Blob> {
    if (this.state.mode === 'live' && supabase && this.state.workspaceId) {
      const { data, error } = await supabase.rpc('export_workspace_data', { p_workspace: this.state.workspaceId })
      if (error) throw error
      return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    }
    return new Blob([JSON.stringify(this.state.data, null, 2)], { type: 'application/json' })
  }
  async deleteEverything(): Promise<void> {
    if (this.state.mode === 'live' && supabase) {
      const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: 'SUPPRIMER' } })
      if (error) throw error
      await supabase.auth.signOut().catch(() => undefined)
    }
    for (const k of Object.values(KEYS)) localStorage.removeItem(k)
    localStorage.removeItem('clairo.ws')
    this.liveSync = null
    this.set({ ...initial, ready: true, today: todayISO() })
  }
}

export const blankExtraction = (note: string | null): Extraction => ({
  documentType: 'unknown', supplierName: null, customerName: null, invoiceNumber: null, issueDate: null, dueDate: null, totalHtCents: null, totalTtcCents: null, vatCents: null, vatRate: null,
  vatBreakdown: [], currency: 'EUR', suggestedCategory: null, paymentMethod: null, paymentReference: null, vatNumber: null, confidence: 0, notes: note,
})

export const store = new Store()
const Ctx = createContext(store)

export function AppProvider({ children }: { children: ReactNode }) {
  useEffect(() => { void store.boot() }, [])
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}
export function useApp() {
  const s = useContext(Ctx)
  const state = useSyncExternalStore(s.subscribe, s.getSnapshot)
  return { state, data: state.data, store: s }
}
