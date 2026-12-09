export type ToastKind = 'success' | 'error' | 'info'
export interface ToastItem { id: number; text: string; kind: ToastKind }
type Listener = (t: ToastItem) => void
const listeners = new Set<Listener>()
let n = 0
export const onToast = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l) } }
export const toast = (text: string, kind: ToastKind = 'success') => { const t = { id: ++n, text, kind }; listeners.forEach((l) => l(t)) }
