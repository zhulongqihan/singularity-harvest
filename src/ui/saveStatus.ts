import { SaveSession } from '../game/saveSession'
import './saveStatus.css'

const labels = {
  ready: '本机可保存',
  waiting: '另一页正在使用存档',
  memory: '仅本次有效',
  recovery: '存档需要恢复',
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], {type: 'application/json;charset=utf-8'}))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function button(label: string, action: () => void) {
  const el = document.createElement('button')
  el.type = 'button'
  el.textContent = label
  el.addEventListener('click', action)
  return el
}

export class SaveStatusView {
  private readonly notice = document.createElement('aside')
  private panel?: HTMLElement

  constructor(private readonly session: SaveSession, private readonly app: HTMLElement) {
    this.notice.className = 'save-notice'
    this.notice.setAttribute('aria-live', 'polite')
    this.notice.hidden = true
    document.body.append(this.notice)
  }

  settings(host: HTMLElement) {
    this.panel = document.createElement('section')
    this.panel.className = 'save-panel'
    host.append(this.panel)
    this.fillPanel()
  }

  private fillPanel() {
    if (!this.panel) return
    this.panel.replaceChildren()
    const host = this.panel.parentElement
    const reset = host?.querySelector<HTMLButtonElement>('[data-act=reset]')
    if (reset) {
      reset.dataset.temporary = String(this.session.state === 'memory')
      reset.textContent = this.session.state === 'memory' ? '重置本次试玩' : '重置本机存档'
    }
    const title = document.createElement('strong')
    title.textContent = labels[this.session.state]
    this.panel.append(title, button('导出当前进度', () => download(JSON.stringify(this.session.save, null, 2), 'singularity-save.json')))
    this.addOriginals(this.panel)
  }

  private addOriginals(host: HTMLElement) {
    this.session.preserved().forEach((raw, i) => {
      host.append(button('导出存档原文' + (i ? ' ' + (i + 1) : ''), () => download(raw, 'singularity-original-' + (i + 1) + '.json')))
    })
  }

  update() {
    const {state, detail} = this.session
    this.app.dataset.saveState = state
    this.app.inert = state === 'waiting' || state === 'recovery'
    this.notice.hidden = state === 'ready'
    this.notice.dataset.state = state
    this.notice.replaceChildren()
    if (state !== 'ready') {
      const heading = document.createElement('strong')
      heading.textContent = labels[state]
      const description = document.createElement('span')
      description.textContent = detail
      this.notice.append(heading, description)
      if (state === 'recovery') {
        this.addOriginals(this.notice)
        if (this.session.backup) this.notice.append(button('恢复有效备份', () => this.session.restore()))
        else this.notice.append(button('保留原文并建立新档', () => this.session.restore(true)))
        this.notice.append(button('仅本次试玩', () => this.session.playInMemory()))
      }
    }
    this.fillPanel()
  }
}
