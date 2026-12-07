// Optional software-update wiring. The no-update installer omits this file, so
// main.cjs never registers update IPC, tray entries or background checks.
const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('node:child_process')
const { Updater } = require('./updater.cjs')
const { createUpdateFetch } = require('./update-fetch.cjs')

module.exports = function setupSoftwareUpdate({ app, net, ipcMain, trusted, settings, config, showTasks, smoke, softwareSmoke, onQuit, saveSettings }) {
  const updater = new Updater({
    version: app.getVersion(),
    dir: path.join(app.getPath('userData'), 'software-updates'),
    fetch: createUpdateFetch(net),
    auto: settings.softwareAuto !== false,
    supported: app.isPackaged && process.platform === 'win32',
    install: file => new Promise((resolve, reject) => {
      // NSIS updates in place; the profile and IndexedDB are outside the install directory.
      const child = spawn(file, ['--updated', '/S', '--force-run', '/D=' + path.dirname(app.getPath('exe'))], { detached: true, stdio: 'ignore' })
      child.once('error', reject)
      child.once('spawn', () => { child.unref(); onQuit?.(); app.quit(); resolve() })
    }),
  })
  let interval = null
  const persist = () => (saveSettings || (() => fs.writeFileSync(config, JSON.stringify(settings))))()
  function schedule() {
    clearInterval(interval)
    if (settings.softwareAuto !== false && !smoke) interval = setInterval(() => updater.check(), 6 * 60 * 60 * 1000)
  }
  function ready() {
    if (softwareSmoke) {
      updater.check().then(state => {
        fs.writeFileSync(process.env.FGO_SMOKE_OUTPUT || path.join(app.getPath('userData'), 'software-smoke.json'), JSON.stringify(state, null, 2))
        app.exit(['current', 'available', 'ready'].includes(state.state) ? 0 : 1)
      }).catch(error => { console.error(error); app.exit(1) })
      return true
    }
    schedule()
    if (!smoke) updater.restore().then(() => { if (settings.softwareAuto !== false) updater.check() })
    ipcMain.handle('native-software-status', event => trusted(event) ? updater.status() : null)
    ipcMain.handle('native-software-command', async (event, action) => {
      if (!trusted(event)) throw new Error('Untrusted update command')
      if (action === 'check') return updater.check()
      if (action === 'download') return updater.download()
      if (action === 'pause') return updater.pause()
      if (action === 'install') return updater.apply()
      return updater.status()
    })
    ipcMain.handle('native-software-auto', (event, value) => {
      if (!trusted(event)) return
      settings.softwareAuto = value === true
      persist()
      updater.set({ auto: settings.softwareAuto })
      schedule()
      return updater.status()
    })
    return false
  }
  return {
    ready,
    check: () => updater.check(),
    trayItem: { label: '检查软件更新', click: () => { showTasks(); updater.check() } },
  }
}
