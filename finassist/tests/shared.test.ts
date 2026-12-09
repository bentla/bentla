import { execSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

describe('Domaine partagé client/serveur', () => {
  it('les Edge Functions utilisent exactement le même code de calcul que le navigateur', () => {
    expect(() => execSync('node scripts/sync-shared.mjs --check', { cwd: new URL('..', import.meta.url).pathname, stdio: 'pipe' })).not.toThrow()
  })
})
