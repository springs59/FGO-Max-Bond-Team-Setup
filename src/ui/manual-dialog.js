import { saveBlob } from '../../native/shared/file-save.js'
import { isNative } from '../../native/shared/store.js'
import { MANUAL_GUIDE_HTML, MANUAL_SECTION_IDS } from './manual-guide.js'

const PDF_NAME = 'FGO-Bond-Team-Manual.pdf'
const SECTION_TITLES = ['五步上手', '条件设置', '结果阅读', '编辑 · 对比 · 保存', '工具与排错']

export async function downloadManualPdf(href, button) {
  const label = button?.textContent
  if (button) { button.disabled = true; button.textContent = '正在准备…' }
  try {
    const response = await fetch(href)
    if (!response.ok) throw Error('无法读取说明书 PDF')
    await saveBlob(await response.blob(), PDF_NAME)
  } catch (error) {
    alert(`说明书 PDF 下载失败：${error.message}`)
  } finally {
    if (button && button.isConnected) { button.disabled = false; button.textContent = label }
  }
}

export function openManual() {
  if (document.querySelector('dialog.manual-dialog.guide-dialog')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'manual-dialog guide-dialog'
  dialog.setAttribute('aria-label', '使用说明')
  const pdfHref = new URL('../../docs/manual/FGO-Bond-Team-Manual.pdf', import.meta.url).href
  const htmlHref = new URL('../../docs/manual/index.html', import.meta.url).href
  const tocHtml = MANUAL_SECTION_IDS.map((id, index) =>
    `<button type="button" class="guide-toc-item" data-guide-target="${id}" ${index === 0 ? 'aria-current="true"' : ''}>${SECTION_TITLES[index]}</button>`
  ).join('')
  dialog.innerHTML = `
    <header class="manual-dialog-head guide-head">
      <div class="guide-heading"><span class="guide-kicker">使用说明</span><strong>5 步看懂羁绊配队</strong></div>
      <div class="manual-dialog-actions">
        <button type="button" data-guide-pdf>下载 PDF</button>
        <a class="manual-dialog-link" data-guide-full href="${htmlHref}" target="_blank" rel="noopener">完整图文版</a>
        <button type="button" data-guide-close>关闭</button>
      </div>
    </header>
    <div class="guide-body">
      <nav class="guide-toc" aria-label="使用说明目录">${tocHtml}</nav>
      <article class="guide-article" id="guideArticle" tabindex="0" aria-label="使用说明正文，可滚动">${MANUAL_GUIDE_HTML}</article>
    </div>`
  if (isNative()) dialog.querySelector('[data-guide-full]')?.setAttribute('hidden', '')
  const article = dialog.querySelector('.guide-article')
  const toc = dialog.querySelector('.guide-toc')
  const tocItems = [...dialog.querySelectorAll('[data-guide-target]')]
  const sections = MANUAL_SECTION_IDS.map(id => dialog.querySelector(`#${id}`))
  let currentSection = -1
  let ticking = false
  let motion = 0
  const sectionTop = (section) => section.getBoundingClientRect().top - article.getBoundingClientRect().top + article.scrollTop
  const markCurrent = (index) => {
    if (index === currentSection) return
    currentSection = index
    tocItems.forEach((item, i) => {
      if (i === index) item.setAttribute('aria-current', 'true')
      else item.removeAttribute('aria-current')
    })
    if (toc && toc.scrollWidth > toc.clientWidth + 1) {
      const item = tocItems[index], itemRect = item.getBoundingClientRect(), tocRect = toc.getBoundingClientRect()
      toc.scrollLeft += itemRect.left - tocRect.left - (toc.clientWidth - itemRect.width) / 2
    }
  }
  const refreshCurrent = () => {
    const marker = article.scrollTop + 24
    let index = 0
    for (let i = 0; i < sections.length; i++) if (sectionTop(sections[i]) <= marker) index = i
    markCurrent(index)
  }
  const jumpTo = (id) => {
    const section = dialog.querySelector(`#${id}`)
    if (!section) return
    clearTimeout(motion)
    const start = article.scrollTop
    const target = Math.max(0, sectionTop(section) - 12)
    const first = performance.now()
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300
    if (!duration) { article.scrollTop = target; refreshCurrent(); return }
    const step = () => {
      const t = Math.min(1, (performance.now() - first) / duration)
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      article.scrollTop = start + (target - start) * eased
      if (t < 1) motion = setTimeout(step, 16)
      else refreshCurrent()
    }
    motion = setTimeout(step, 0)
  }
  tocItems.forEach((item) => item.addEventListener('click', () => jumpTo(item.dataset.guideTarget)))
  article.addEventListener('scroll', () => {
    if (ticking) return
    ticking = true
    requestAnimationFrame(() => { ticking = false; refreshCurrent() })
  }, { passive: true })
  article.addEventListener('wheel', () => clearTimeout(motion), { passive: true })
  dialog.querySelector('[data-guide-close]')?.addEventListener('click', () => dialog.close())
  dialog.querySelector('[data-guide-pdf]')?.addEventListener('click', (event) => downloadManualPdf(pdfHref, event.currentTarget))
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
  dialog.addEventListener('close', () => { clearTimeout(motion); dialog.remove() })
  document.body.append(dialog)
  dialog.showModal()
  refreshCurrent()
}
