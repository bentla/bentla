export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const

const EXT_MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

export function detectMime(file: File): string {
  if ((ALLOWED_MIME as readonly string[]).includes(file.type)) return file.type
  return EXT_MIME[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? file.type
}

/** Vérifie la signature binaire (pas seulement l'extension) : un .exe renommé en .pdf est refusé. */
export async function validateFile(file: File): Promise<string | null> {
  if (file.size === 0) return 'Fichier vide.'
  if (file.size > MAX_FILE_BYTES) return `Fichier trop volumineux (max ${MAX_FILE_BYTES / 1024 / 1024} Mo).`
  const mime = detectMime(file)
  if (!(ALLOWED_MIME as readonly string[]).includes(mime)) return 'Format non pris en charge (PDF, JPG, PNG ou WEBP).'
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const ok =
    (mime === 'application/pdf' && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) ||
    (mime === 'image/jpeg' && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
    (mime === 'image/png' && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) ||
    (mime === 'image/webp' && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45)
  return ok ? null : 'Le contenu du fichier ne correspond pas à son format.'
}

export async function sha256(file: Blob): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export const safeName = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80)
