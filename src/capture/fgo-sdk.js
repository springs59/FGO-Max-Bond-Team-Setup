// Bilibili FGO CN SDK login adapter. All network access goes through the
// injected `request` function, allowing a single protocol implementation to be
// used by Node tests and by the Electron / Android native HTTP bridges.

export const FGO_CN_SDK = 'https://line3-sdk-center-login-sh.biligame.net'
export const FGO_CN_GAME_SERVERS = {
  android: 'https://line3-s2-bili-fate.bilibiligame.net',
  ios: 'https://line3-s2-ios-fate.bilibiligame.net',
}
const REQUIRED_PROFILE_KEYS = ['version', 'sdk_base', 'sdk_key', 'development_code', 'session_prefix']

// Compact MD5 for signing the app-level SDK fields. Web Crypto has no MD5.
const md5 = (text) => {
  const bytes = new TextEncoder().encode(String(text))
  const add = (a, b) => (a + b) >>> 0
  const rol = (v, c) => (v << c) | (v >>> (32 - c))
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000))
  const paddedLength = (((bytes.length + 8) >>> 6) + 1) * 64
  const data = new Uint8Array(paddedLength); data.set(bytes); data[bytes.length] = 0x80
  const view = new DataView(data.buffer); view.setUint32(paddedLength - 8, bytes.length * 8, true)
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476
  for (let chunk = 0; chunk < paddedLength; chunk += 64) {
    const M = new Uint32Array(16); for (let i = 0; i < 16; i++) M[i] = view.getUint32(chunk + i * 4, true)
    let A = a0, B = b0, C = c0, D = d0
    for (let i = 0; i < 64; i++) {
      let F, g
      if (i < 16) { F = (B & C) | (~B & D); g = i }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16 }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16 }
      else { F = C ^ (B | ~D); g = (7 * i) % 16 }
      const s = S [i < 16 ? 0 : i < 32 ? 1 : i < 48 ? 2 : 3] // group selector below
      const group = [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15][i % 16]
      const shift = S[(i >> 4) * 4 + (i % 4)]
      const oldD = D; D = C; C = B
      B = add(B, rol(add(add(A, F), add(K[i], M[g])), shift)); A = oldD
    }
    a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D)
  }
  const out = new Uint8Array(16); const ov = new DataView(out.buffer)
  ;[a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v, true))
  return [...out].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const bytesToBig = (bytes) => { let value = 0n; for (const byte of bytes) value = (value << 8n) | BigInt(byte); return value }
const bigToBytes = (value, length) => { const bytes = new Uint8Array(length); for (let i = length - 1; i >= 0; i--) { bytes[i] = Number(value & 255n); value >>= 8n } return bytes }
const powMod = (base, exponent, modulus) => { let result = 1n; base %= modulus; while (exponent > 0n) { if (exponent & 1n) result = result * base % modulus; base = base * base % modulus; exponent >>= 1n } return result }
async function encryptPassword(issue, password) {
  if (String(issue?.code) !== '0' || typeof issue.cipher_key !== 'string' || typeof issue.hash !== 'string' || issue.cipher_key.length > 4096 || issue.hash.length > 256) throw new Error('密码加密公钥无效')
  const der = b64bytes(issue.cipher_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')); if (!der) throw new Error('密码加密公钥无效')
  let jwk
  try { const key = await crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['encrypt']); jwk = await crypto.subtle.exportKey('jwk', key) } catch { throw new Error('密码加密公钥无效') }
  if (!jwk?.n || !jwk?.e) throw new Error('密码加密公钥无效')
  const b64url = (text) => b64bytes(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4))
  const modulus = bytesToBig(b64url(jwk.n)), exponent = bytesToBig(b64url(jwk.e)), payload = new TextEncoder().encode(issue.hash + password)
  const size = Math.ceil(modulus.toString(16).length / 2)
  if (payload.length + 11 > size || size < 128 || size > 512) throw new Error('密码输入无效')
  const padding = new Uint8Array(size - payload.length - 3), random = new Uint8Array(padding.length * 2); let filled = 0
  while (filled < padding.length) { crypto.getRandomValues(random); for (const byte of random) { if (byte && filled < padding.length) padding[filled++] = byte } }
  const block = new Uint8Array(size); block[0] = 0; block[1] = 2; block.set(padding, 2); block[2 + padding.length] = 0; block.set(payload, 3 + padding.length)
  return btoa(String.fromCharCode(...bigToBytes(powMod(bytesToBig(block), exponent, modulus), size)))
}

export function validateCaptureProfile(value) {
  if (!value || typeof value !== 'object' || REQUIRED_PROFILE_KEYS.some((key) => !(key in value))) throw new Error('登录协议配置不完整')
  if (!value.sdk_base || typeof value.sdk_base !== 'object' || ['version', 'sdk_key', 'development_code', 'session_prefix'].some((key) => typeof value[key] !== 'string' || !value[key].trim())) throw new Error('登录协议配置不完整')
  if (!/^\d{1,3}(?:\.\d{1,4}){1,5}$/.test(String(value.version))) throw new Error('登录协议版本格式无效')
  return value
}

export function qrLoginPage(result) {
  const ticket = result?.ticket
  if (typeof ticket !== 'string' || !ticket) throw new Error('二维码生成失败')
  let page = typeof result.redirect_url === 'string' ? result.redirect_url : 'https://game.bilibili.com/sdk/scanH5/'
  if (!/^https:\/\/(?:[a-z0-9-]+\.)+(?:biligame\.com|biligame\.net|bilibili\.com|bilibiligame\.net)\//i.test(page)) throw new Error('二维码跳转地址不受信任')
  const query = new URLSearchParams({ ticket, fromNative: 'biligame://portal/auth/login/qrcode', id: String(result.game_base_id ?? ''), st: '0' })
  return `${page}${page.includes('?') ? '&' : '?'}${query}`
}

const toBytes = async (value) => {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  return new TextEncoder().encode(String(value ?? ''))
}
const b64bytes = (text) => {
  try {
    const binary = atob(text.replace(/\s+/g, ''))
    return Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch { return null }
}
const unquoteBytes = (text) => new TextEncoder().encode(decodeURIComponent(text))
async function inflate(bytes, format) {
  if (typeof DecompressionStream === 'undefined') throw new Error('当前环境不支持响应解压')
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Decode FGO game responses: gzip/zlib/base64/url-encoding, up to five layers. */
export async function decodeGameResponse(input) {
  let bytes = await toBytes(input)
  for (let layer = 0; layer < 5; layer++) {
    while (bytes.length && (bytes[0] === 32 || bytes[0] === 10 || bytes[0] === 13 || bytes[0] === 9)) bytes = bytes.subarray(1)
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bytes = bytes.subarray(3)
    if (bytes[0] === 0x7b) {
      const root = JSON.parse(new TextDecoder().decode(bytes))
      if (!root || typeof root !== 'object' || Array.isArray(root)) throw new Error('游戏响应格式无效')
      return root
    }
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) { bytes = await inflate(bytes, 'gzip'); continue }
    if (bytes[0] === 0x78 && [0x01, 0x9c, 0xda].includes(bytes[1])) { bytes = await inflate(bytes, 'deflate'); continue }
    const text = new TextDecoder().decode(bytes).trim()
    if (text.includes('%')) { bytes = unquoteBytes(text); continue }
    const decoded = b64bytes(text); if (!decoded) throw new Error('游戏响应编码无效')
    bytes = decoded
  }
  throw new Error('游戏响应编码无效')
}

export function createFgoCapture({ profile, server = 'android', request, now = () => Date.now() }) {
  validateCaptureProfile(profile)
  if (!Object.hasOwn(FGO_CN_GAME_SERVERS, server)) throw new Error('请选择国服安卓区或 iOS 区')
  const gameUrl = FGO_CN_GAME_SERVERS[server]
  const form = async (url, fields, ua) => {
    const response = await request(url, {
      method: 'POST',
      headers: { 'User-Agent': ua, 'Content-Type': 'application/x-www-form-urlencoded', 'X-Unity-Version': '2019.4.40f1' },
      body: new URLSearchParams(Object.entries(fields).map(([key, value]) => [key, String(value)])).toString(),
      redirect: 'manual',
    })
    if (response.status < 200 || response.status >= 300) throw new Error(`网络请求失败（HTTP ${response.status}）`)
    return toBytes(response.body ?? response.bytes ?? response.text ?? '')
  }
  const sdk = async (action, extra = {}) => {
    const fields = { ...profile.sdk_base, timestamp: String(now()) , ...extra }
    fields.sign = md5(Object.keys(fields).sort().map((key) => fields[key]).join('') + profile.sdk_key)
    const raw = await form(`${FGO_CN_SDK}/api/external/qrcode.login/${action}/v3`, fields, 'Mozilla/5.0 BSGameSDK')
    try { return JSON.parse(new TextDecoder().decode(raw)) } catch { throw new Error('官方 SDK 响应无法解析') }
  }
  const game = async (path, fields, { preserveRawOnError = false } = {}) => {
    const raw = await form(gameUrl + path, fields, 'Dalvik/2.1.0 (Linux; U; Android 9)')
    let root
    try { root = await decodeGameResponse(raw) } catch (error) { if (preserveRawOnError) return { error, raw }; throw error }
    const row = Array.isArray(root.response) && root.response.length === 1 ? root.response[0] : null
    const fail = row?.fail
    const hasFail = fail != null && fail !== false && fail !== '' && !(typeof fail === 'object' && Object.keys(fail).length === 0)
    if (!row || !['0', '00'].includes(String(row.resCode)) || hasFail || !row.success || typeof row.success !== 'object') {
      if (preserveRawOnError) return { error: new Error(`游戏登录被拒绝（${row?.resCode ?? '未知'}）`), raw }
      throw new Error(`游戏登录被拒绝（${row?.resCode ?? '未知'}）`)
    }
    return { success: row.success, raw }
  }
  const sdkLogin = async (path, extra) => {
    const fields = { ...profile.sdk_base, domain: new URL(FGO_CN_SDK).hostname, timestamp: String(now()), ...extra }
    fields.sign = md5(Object.keys(fields).sort().map((key) => fields[key]).join('') + profile.sdk_key)
    const raw = await form(FGO_CN_SDK + path, fields, 'Mozilla/5.0 BSGameSDK')
    try { return JSON.parse(new TextDecoder().decode(raw)) } catch { throw new Error('官方 SDK 响应无法解析') }
  }
  let passwordSession = null
  const authorizedUser = (root) => {
    if (String(root.code) !== '0' || !/^\d{1,32}$/.test(String(root.uid ?? '')) || typeof root.access_key !== 'string' || !root.access_key) throw new Error(root.message || '账号密码登录失败')
    return { uid: String(root.uid), access_key: root.access_key, uname: root.uname || root.username || '', username: root.username || root.uname || '' }
  }
  const startCaptcha = async (code) => {
    let root, type
    if (code === '200006') { root = await sdkLogin('/api/external/start_captcha/v3', { captcha_category: 'acctAntiFraud' }); type = 'geetest' }
    else if (['200000', '200001', '200005', '200007'].includes(code)) { root = await sdkLogin('/api/client/start_captcha', { version: '1' }); type = '1' }
    else throw new Error(root?.message || '需要额外验证，但当前验证类型不受支持')
    if (String(root.code) !== '0' || String(root.captcha_type) !== type || (type === '1' && String(root.gs) !== '1')) throw new Error(root.message || '当前无法发起验证码验证')
    const token = type === '1' ? root.gt_user_id : root.ctoken
    const safe = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 1024 && /^[\x21-\x7e]+$/.test(v)
    if (!safe(root.gt) || !safe(root.challenge) || !safe(token)) throw new Error('验证码挑战数据无效')
    passwordSession.challengeCode = code
    return { state: 'challenge', captchaType: type, gt: root.gt, challenge: root.challenge, ctoken: token }
  }

  return {
    async generateQr() {
      const root = await sdk('generate')
      if (String(root.code) !== '0' || !root.data?.ticket) throw new Error(root.message || '二维码生成失败')
      return { ticket: root.data.ticket, loginUrl: qrLoginPage(root.data), gameBaseId: root.data.game_base_id }
    },
    async pollQr(ticket) {
      const root = await sdk('status', { ticket })
      const code = String(root.code)
      if (code === '0') {
        const data = root.data || {}
        if (!data.access_key || !String(data.uid || '').match(/^\d+$/)) throw new Error('登录凭据字段缺失')
        return { state: 'authorized', user: { uid: String(data.uid), access_key: data.access_key, uname: data.uname || data.username || '', username: data.username || data.uname || '' } }
      }
      if (code === '710000') return { state: 'waiting_scan' }
      if (code === '710002') return { state: 'waiting_confirm' }
      if (code === '710001') return { state: 'expired' }
      throw new Error(root.message || '扫码状态查询失败，请重新生成二维码')
    },
    async captureAfterScan(user) {
      const uid = String(user?.uid || ''), access = user?.access_key
      if (!/^\d+$/.test(uid) || !access) throw new Error('扫码授权信息不完整')
      const common = { deviceid: crypto.randomUUID().replaceAll('-', ''), os: 'Android OS 9 / API-28', ptype: 'Android', appVer: profile.version, dateVer: '0', lastAccessTime: String(Math.floor(now() / 1000)), try: '', dataVer: '0', developmentAuthCode: profile.development_code }
      const member = { ...common, t: '22360', v: '1.0.1', s: '1', mac: '0', imei: '', bundleid: 'com.bilibili.fatego', username: user.uname || user.username || '', type: 'token', rkuid: uid, access_token: access, rksdkid: '1', rkchannel: '24', version: '0' }
      let result = await game('/rongame_beta/rgfate/60_member/logintomembercenter.php', member)
      if (!result.success) throw result.error
      for (const key of ['dateVer', 'dataVer']) if (!/^\d{1,12}$/.test(String(result.success[key] ?? ''))) throw new Error('游戏登录响应字段缺失')
      common.dateVer = String(result.success.dateVer); common.dataVer = String(result.success.dataVer)
      const loginParams = { ...common, rgsid: '1001', rguid: result.success.rguid, rgusk: result.success.rgusk, idfa: '', v: '1.0.1', mac: '0', imei: '', type: 'login', nickname: String(result.success.rgusk).slice(0, 10), rkchannel: '24', assetbundleFolder: '', userAgent: '1', t: '20399', s: '1', rksdkid: '1' }
      result = await game('/rongame_beta/rgfate/60_1001/login.php', loginParams)
      if (!result.success) throw result.error
      const login = result.success
      if (login.sguid == null || login.sgusk == null) throw new Error('游戏登录响应字段缺失')
      const params = { ...common, ac: 'action', key: 'toplogin', userId: String(login.sguid), usk: md5(profile.session_prefix + String(login.sgusk)), umk: '', rgsid: '1001', rkchannel: '24', userAgent: '1', lastAccessTime: '0', nickname: String(login.nickname ?? ''), sgtype: String(login.sgtype ?? ''), sgtag: String(login.sgtag ?? '') }
      const rawResult = await game(`/rongame_beta/rgfate/60_1001/ac.php?${new URLSearchParams({ _userId: String(login.sguid), _key: 'toplogin' })}`, params, { preserveRawOnError: true })
      if (rawResult.error) return { raw: rawResult.raw, parseError: rawResult.error.message }
      return { raw: rawResult.raw, parseError: '' }
    },
    async passwordLogin(account, password, verification = null) {
      account = String(account || '').trim()
      if (!account || account.length > 256 || typeof password !== 'string' || !password || password.length > 256) throw new Error('请输入有效的 B 站账号和密码')
      if (!passwordSession || passwordSession.account !== account) {
        const issue = await sdkLogin('/api/external/issue/cipher/v3', { cipher_type: 'bili_login_rsa' })
        if (String(issue.code) !== '0') throw new Error(issue.message || '无法取得密码加密公钥')
        passwordSession = { account, cipher: await encryptPassword(issue, password), challengeCode: null, refreshed: false }
      }
      const fields = { user_id: account, pwd: passwordSession.cipher }
      if (verification) {
        const { captchaType, ctoken, challenge, validate, seccode } = verification
        const safe = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 1024 && /^[\x21-\x7e]+$/.test(v)
        if (!['geetest', '1'].includes(captchaType) || ![ctoken, challenge, validate, seccode].every(safe)) throw new Error('验证码验证结果不完整')
        Object.assign(fields, { captcha_type: captchaType, ctoken, challenge, validate, seccode })
        if (captchaType === '1') fields.gt_user_id = ctoken
      }
      const root = await sdkLogin('/api/external/login/v3', fields)
      const code = String(root.code)
      if (code === '0') { const user = authorizedUser(root); passwordSession = null; return { state: 'authorized', user } }
      const challenges = ['200000', '200001', '200005', '200006', '200007']
      if (challenges.includes(code) && !verification) return startCaptcha(code)
      if (code === '-662' && !passwordSession.refreshed) { passwordSession.refreshed = true; const issue = await sdkLogin('/api/external/issue/cipher/v3', { cipher_type: 'bili_login_rsa' }); passwordSession.cipher = await encryptPassword(issue, password); return this.passwordLogin(account, password, verification) }
      if (code === '60010') { passwordSession = null; return this.passwordLogin(account, password, verification) }
      throw new Error(root.message || (challenges.includes(code) ? '验证码验证未通过，请重试' : '账号密码登录失败'))
    },
  }
}

export const fgoCaptureInternals = { md5 }
