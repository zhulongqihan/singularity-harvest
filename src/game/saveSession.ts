import { BACKUP_KEY, decodeSave, defaultSave, LEGACY_KEY, SAVE_KEY } from './storage'
import type { SaveData } from './types'

export const SAVE_LOCK = 'singularity-harvest:save-writer'
const PRESERVED_KEY = 'singularity-harvest:recovery'
export type SaveState = 'ready' | 'waiting' | 'memory' | 'recovery'
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export class SaveSession {
  state: SaveState = 'waiting'
  detail = ''
  save = defaultSave()
  original: string | null = null
  backup: SaveData | null = null
  private store?: Store
  private primary: string | null = null
  private release?: () => void
  private request?: AbortController

  constructor(private readonly changed: (loaded: boolean) => void) {}

  private status(state: SaveState, detail: string, loaded = false) {
    this.state = state
    this.detail = detail
    this.changed(loaded)
  }

  start(locks: LockManager | undefined, getStore: () => Store) {
    this.stop()
    if (!locks) {
      this.status('memory', '当前环境无法独占存档。离开前可导出本次进度。')
      return
    }
    const request = new AbortController()
    this.request = request
    this.status('waiting', '正在等待本机存档。关闭另一个游戏页面后，这里会自动接续最新进度。')
    // Reading the wallet, including deciding whether to migrate, belongs inside the lock.
    void locks.request(SAVE_LOCK, {signal: request.signal}, async () => {
      if (request.signal.aborted) return
      const held = new Promise<void>(resolve => { this.release = resolve })
      try {
        this.store = getStore()
        this.load()
      } catch {
        this.status('memory', '浏览器限制了存储。离开前可导出本次进度。', true)
      }
      await held
    }).catch(() => {
      if (!request.signal.aborted) this.status('memory', '浏览器未授予存档锁。离开前可导出本次进度。')
    })
  }

  stop() {
    this.request?.abort()
    this.release?.()
    this.release = undefined
    this.store = undefined
    this.state = 'waiting'
  }

  private load() {
    const store = this.store!
    this.primary = store.getItem(SAVE_KEY)
    const previous = store.getItem(BACKUP_KEY)
    // A surviving backup belongs to the new wallet even when its primary is missing.
    const legacy = this.primary === null && previous === null ? store.getItem(LEGACY_KEY) : null
    const raw = this.primary ?? legacy
    this.backup = previous !== null ? decodeSave(previous) : null
    this.original = null
    const decoded = raw === null ? null : decodeSave(raw)
    if ((raw !== null && !decoded) || (raw === null && previous !== null)) {
      this.original = raw ?? previous
      this.save = defaultSave()
      this.status('recovery', this.backup ? '原文已保留，可恢复上一份有效备份。' : '找不到有效备份。可先导出原文，再建立新档或临时试玩。', true)
      return
    }
    this.save = decoded ?? defaultSave()
    if (this.primary === null || JSON.parse(this.primary).version !== this.save.version) {
      if (raw !== null) store.setItem(BACKUP_KEY, raw)
      this.primary = JSON.stringify(this.save)
      store.setItem(SAVE_KEY, this.primary)
    }
    this.status('ready', '', true)
  }

  persist() {
    if (this.state !== 'ready' || !this.store) return
    try {
      const raw = JSON.stringify(this.save)
      if (raw === this.primary) return
      // Writes are ordered so an interrupted replacement always leaves a readable copy.
      if (this.primary !== null) this.store.setItem(BACKUP_KEY, this.primary)
      this.store.setItem(SAVE_KEY, raw)
      this.primary = raw
    } catch {
      this.status('memory', '本次进度写入失败。可继续游玩，离开前请导出。')
    }
  }

  restore(fresh = false) {
    if (this.state !== 'recovery' || !this.store) return
    const restored = fresh ? defaultSave() : this.backup
    if (!restored) return
    try {
      // Preserve each displaced source verbatim, including an empty or malformed string.
      if (this.original !== null) {
        const preserved: string[] = JSON.parse(this.store.getItem(PRESERVED_KEY) ?? '[]')
        if (!preserved.includes(this.original)) preserved.push(this.original)
        this.store.setItem(PRESERVED_KEY, JSON.stringify(preserved))
      }
      const raw = JSON.stringify(restored)
      this.store.setItem(SAVE_KEY, raw)
      this.primary = raw
      this.save = restored
      this.status('ready', '', true)
    } catch {
      this.status('recovery', '恢复未完成。请先导出原文，释放浏览器存储空间后再试。')
    }
  }

  playInMemory() {
    if (this.state === 'recovery') this.status('memory', '正在临时试玩。原始存档保持封存。', true)
  }

  reset() {
    if (this.state !== 'memory' && this.state !== 'ready') return false
    const fresh = defaultSave()
    if (this.state === 'ready' && this.store) {
      try {
        // Remove old copies first. The existing primary remains authoritative if reset fails.
        for (const key of [BACKUP_KEY, LEGACY_KEY, PRESERVED_KEY]) this.store.removeItem(key)
        const raw = JSON.stringify(fresh)
        this.store.setItem(SAVE_KEY, raw)
        this.primary = raw
        this.original = null
        this.backup = null
      } catch {
        this.status('memory', '未能重置本机存档。原有进度仍可导出。')
        return false
      }
    }
    this.save = fresh
    return true
  }

  preserved(): string[] {
    try {
      const archived: unknown = JSON.parse(this.store?.getItem(PRESERVED_KEY) ?? '[]')
      const raws: string[] = Array.isArray(archived) ? archived.filter(v => typeof v === 'string') : []
      if (this.original !== null && !raws.includes(this.original)) raws.push(this.original)
      return raws
    } catch {
      return this.original === null ? [] : [this.original]
    }
  }
}
