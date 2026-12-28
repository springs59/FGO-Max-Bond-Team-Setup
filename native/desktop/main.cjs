const { app, BrowserWindow, protocol, net, ipcMain, Tray, Menu, nativeImage, Notification, shell } = require('electron')
const path = require('node:path'), fs = require('node:fs'), { pathToFileURL } = require('node:url')
const softwareUpdatePath=(()=>{try{return require.resolve('./software-update.cjs')}catch{return null}})()
const setupSoftwareUpdate=softwareUpdatePath?require('./software-update.cjs'):null
protocol.registerSchemesAsPrivileged([{ scheme:'app', privileges:{ standard:true, secure:true, supportFetchAPI:true, corsEnabled:true, stream:true } }])
let main, tasks, host, tray, quitting=false, interval, lastState='', ready=false
const softwareSmoke=process.argv.includes('--software-update-smoke')
const noUpdateSmoke=process.argv.includes('--no-update-smoke')
const smoke=process.argv.includes('--smoke')||softwareSmoke
if(smoke&&process.env.FGO_SMOKE_PROFILE)app.setPath('userData',process.env.FGO_SMOKE_PROFILE)
let settings={auto:true,softwareAuto:true}, software=null
const origin='app://fgo'
function siteRoot() { if(!app.isPackaged)return path.resolve(__dirname,'../site'); const noUpdate=path.join(process.resourcesPath,'site-no-update'); return fs.existsSync(noUpdate)?noUpdate:path.join(process.resourcesPath,'site') }
function captureFolderPath() { return path.join(app.getPath('documents'), 'FGO Bond', 'captures') }
function captureFilePath(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.raw\.php$/.test(name)) throw Error('CAPTURE_FILE_NAME_INVALID')
  const dir = captureFolderPath(), target = path.resolve(dir, name)
  if (path.dirname(target) !== path.resolve(dir)) throw Error('CAPTURE_FILE_NAME_INVALID')
  return target
}
function opts(show=true) { return { width:1400,height:980,minWidth:390,minHeight:620,show,title:'通关羁绊',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false} } }
function protect(win) {
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(origin+'/'))event.preventDefault()})
}
function showMain() {
  if(!main || main.isDestroyed()) { main=new BrowserWindow(opts(!smoke)); protect(main); main.loadURL(origin+'/index.html'); main.on('close',event=>{if(!quitting){event.preventDefault();main.hide()}}) }
  if(!smoke){main.show();main.focus()}
}
function showTasks() {
  if(!tasks || tasks.isDestroyed()) {
    tasks=new BrowserWindow({...opts(),width:920});protect(tasks)
    const win=tasks
    // Return to the existing team window; keep this window on the task page for reuse.
    win.webContents.on('will-navigate',(event,url)=>{
      const destination=new URL(url)
      if(destination.protocol==='app:'&&destination.hostname==='fgo'&&destination.pathname==='/index.html') {
        event.preventDefault();showMain();win.hide()
      }
    })
    win.loadURL(origin+'/native/tasks.html')
  }
  tasks.show();tasks.focus()
}
function command(value={}) { if(ready)host.webContents.send('native-host-command',{action:value.action==='pause'?'pause':'start',force:value.force===true,accountOnly:value.accountOnly===true,offline:smoke}) }
function schedule() {clearInterval(interval); if(settings.auto)interval=setInterval(()=>command(),6*60*60*1000)}
function trusted(event) { return [main,tasks,host].some(w=>w&&!w.isDestroyed()&&w.webContents===event.sender) && event.senderFrame?.url.startsWith(origin+'/') }
app.on('window-all-closed',()=>{})
app.on('before-quit',()=>{quitting=true})
if(!app.requestSingleInstanceLock())app.quit()
else app.on('second-instance',showMain)
app.whenReady().then(()=>{
  if(noUpdateSmoke){
    let clean=!softwareUpdatePath
    try{const root=siteRoot();clean=clean&&!fs.existsSync(path.join(root,'native','shared','software-ui.js'))&&!fs.readFileSync(path.join(root,'native','tasks.html'),'utf8').includes('software-update')}catch{clean=false}
    app.exit(clean?0:1);return
  }
  const config=path.join(app.getPath('userData'),'native-settings.json')
  try{settings=JSON.parse(fs.readFileSync(config,'utf8'))}catch{}
  if(softwareSmoke&&!setupSoftwareUpdate){console.error('Software update is not available in this build');app.exit(1);return}
  if(setupSoftwareUpdate)software=setupSoftwareUpdate({app,net,ipcMain,trusted,settings,config,showTasks,smoke,softwareSmoke,onQuit:()=>{quitting=true}})
  if(software?.ready())return
  protocol.handle('app', async request => {
    const url=new URL(request.url)
    if(url.hostname!=='fgo')return new Response('Forbidden',{status:403})
    let rel
    try{rel=decodeURIComponent(url.pathname)}catch{return new Response('Bad path',{status:400})}
    const root=siteRoot(), dest=path.resolve(root,'.'+rel)
    if(!dest.startsWith(root+path.sep)||rel.includes('..'))return new Response('Forbidden',{status:403})
    try {
      const r=await net.fetch(pathToFileURL(dest).href)
      const h=new Headers(r.headers)
      h.set('Content-Security-Policy',rel==='/native/captcha-frame.html'?"sandbox allow-scripts; default-src 'none'; script-src 'self' https://static.geetest.com https://api.geetest.com https://static.geevisit.com; connect-src https://api.geetest.com https://static.geetest.com https://static.geevisit.com https://monitor.geetest.com; img-src data: https://static.geetest.com https://static.geevisit.com; style-src 'unsafe-inline' https://static.geetest.com https://static.geevisit.com; base-uri 'none'; form-action 'none'":"default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' blob: https://static.atlasacademy.io https://api.atlasacademy.io https://springs59.github.io https://raw.githubusercontent.com; frame-src 'self'; object-src 'none'")
      return new Response(r.body,{status:r.status,headers:h})
    }catch{return new Response('Not found',{status:404})}
  })
  ipcMain.handle('native-capture-http',async(event,payload)=>{
    if(!trusted(event))throw Error('FORBIDDEN')
    const allowed=new Set(['line3-sdk-center-login-sh.biligame.net','line3-s2-bili-fate.bilibiligame.net','line3-s2-ios-fate.bilibiligame.net'])
    const url=new URL(String(payload?.url||'')),method=payload?.method==='POST'?'POST':'GET'
    if(url.protocol!=='https:'||!allowed.has(url.hostname))throw Error('CAPTURE_DESTINATION_REJECTED')
    const headers={}
    for(const name of ['User-Agent','Content-Type','X-Unity-Version']){const value=payload?.headers?.[name];if(typeof value==='string'&&value.length<500)headers[name]=value}
    if(method==='POST'&&(typeof payload?.body!=='string'||payload.body.length>65536))throw Error('CAPTURE_REQUEST_INVALID')
    const response=await net.fetch(url.href,{method,headers,body:method==='POST'?payload.body:undefined,redirect:'manual'})
    const bytes=Buffer.from(await response.arrayBuffer())
    if(bytes.length>64*1024*1024)throw Error('CAPTURE_RESPONSE_TOO_LARGE')
    return {status:response.status,headers:Object.fromEntries(response.headers),body:bytes.toString('base64')}
  })
  ipcMain.on('native-command',(event,value)=>{if(trusted(event))command(value)})
  ipcMain.handle('native-open-capture',async(event,url)=>{
    if(!trusted(event)||typeof url!=='string'||!url.startsWith('https://game.bilibili.com/sdk/scanH5/'))throw Error('CAPTURE_DESTINATION_REJECTED')
    await shell.openExternal(url);return true
  })
  ipcMain.handle('native-capture-file-folder',event=>{if(!trusted(event))throw Error('FORBIDDEN');return captureFolderPath()})
  ipcMain.handle('native-capture-file-save',(event,payload={})=>{
    if(!trusted(event))throw Error('FORBIDDEN')
    const target=captureFilePath(payload.name); if(typeof payload.base64!=='string'||payload.base64.length>90*1024*1024)throw Error('CAPTURE_FILE_INVALID')
    const bytes=Buffer.from(payload.base64,'base64'); if(bytes.length>64*1024*1024)throw Error('CAPTURE_FILE_TOO_LARGE')
    fs.mkdirSync(path.dirname(target),{recursive:true}); const temp=target+'.tmp-'+process.pid
    fs.writeFileSync(temp,bytes); try{fs.copyFileSync(temp,target)}finally{try{fs.rmSync(temp,{force:true})}catch{}}
    return {name:payload.name,size:bytes.length,path:target}
  })
  ipcMain.handle('native-capture-file-read',(event,payload={})=>{
    if(!trusted(event))throw Error('FORBIDDEN')
    const target=captureFilePath(payload.name), stat=fs.statSync(target); if(stat.size>64*1024*1024)throw Error('CAPTURE_FILE_TOO_LARGE')
    return {name:payload.name,size:stat.size,mtime:stat.mtimeMs,body:fs.readFileSync(target).toString('base64')}
  })
  ipcMain.handle('native-capture-file-delete',(event,payload={})=>{
    if(!trusted(event))throw Error('FORBIDDEN')
    const target=captureFilePath(payload.name); try{fs.rmSync(target,{force:true})}catch{} return true
  })
  ipcMain.on('native-auto',(event,value)=>{if(trusted(event)){settings.auto=value===true;fs.writeFileSync(config,JSON.stringify(settings));schedule()}})
  ipcMain.on('native-open-tasks',event=>{if(trusted(event))showTasks()})
  ipcMain.on('native-apply',event=>{if(trusted(event)){showMain();main.reload();tasks?.close()}})
  ipcMain.on('native-report',(event,s)=>{
    if(event.sender!==host?.webContents||!s||typeof s.state!=='string')return
    tray?.setToolTip(('通关羁绊 · '+String(s.phase)).slice(0,120))
    if(smoke&&['done','error'].includes(s.state)){
      fs.writeFileSync(process.env.FGO_SMOKE_OUTPUT||path.join(app.getPath('userData'),'smoke.json'),JSON.stringify(s,null,2));app.exit(s.state==='done'?0:1);return
    }
    if(lastState==='running'&&['done','error'].includes(s.state)&&Notification.isSupported())new Notification({title:s.state==='done'?'图鉴与预计算已就绪':'数据更新失败',body:s.state==='done'?'点击任务中心查看结果，旧数据仍可继续使用。':String(s.error||s.phase).slice(0,150)}).show()
    lastState=s.state
  })
  if(!smoke){
    tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'icon.png')));tray.setToolTip('通关羁绊')
    const items=[{label:'打开配队',click:showMain},{label:'更新与后台任务',click:showTasks}]
    if(software)items.push(software.trayItem)
    items.push({label:'检查数据更新',click:()=>command()},{label:'暂停后台任务',click:()=>command({action:'pause'})},{type:'separator'},{label:'退出软件',click:()=>app.quit()})
    tray.setContextMenu(Menu.buildFromTemplate(items));tray.on('double-click',showMain)
  }
  showMain()
  host=new BrowserWindow({...opts(false),width:300,height:200});protect(host)
  if(smoke)host.webContents.on('console-message',(e,...args)=>console.log(e.message||args[1]||''))
  host.webContents.on('did-finish-load',()=>{ready=true;if(settings.auto||smoke)command()})
  host.webContents.on('render-process-gone',()=>{ready=false;host.reload()})
  host.loadURL(origin+'/native/host.html');schedule()
  if(smoke)setTimeout(()=>{fs.writeFileSync(process.env.FGO_SMOKE_OUTPUT||'smoke.json',JSON.stringify({state:'error',error:'background smoke timeout'}));app.exit(1)},120000)
})
