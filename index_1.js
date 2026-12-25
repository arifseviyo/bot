const http = require('http')
const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const collect = require('mineflayer-collectblock').plugin

const PASS = process.env.PANEL_PASSWORD
if (!PASS) { console.error('PANEL_PASSWORD ayarla!'); process.exit(1) }

const MAX = 5
let bots = [], timers = [], logs = []
const log = m => { logs.push(new Date().toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' }) + ' ' + m); logs = logs.slice(-60); console.log(m) }

function join ({ host, port, version }, username) {
  const b = mineflayer.createBot({ host, port: Number(port) || 25565, username, version: version || '1.21.11', auth: 'offline' })
  b.job = 0
  bots.push(b)
  b.loadPlugin(pathfinder); b.loadPlugin(collect)
  const say = m => log('[' + username + '] ' + m)
  b.once('spawn', () => { b.pathfinder.setMovements(new Movements(b)); say('Oyuna girdi') })
  b.on('messagestr', say)
  b.on('kicked', r => say('Atıldı: ' + JSON.stringify(r)))
  b.on('error', e => say('Hata: ' + e.message))
  b.on('end', () => { say('Bağlantı kapandı'); b.job++; bots = bots.filter(x => x !== b) })
}

function connect (c) {
  if (bots.length || timers.length) return log('Zaten bağlı. Önce çık.')
  const n = Math.min(Math.max(parseInt(c.count) || 1, 1), MAX)
  const base = (c.name || 'Bot').slice(0, 15)
  for (let i = 0; i < n; i++) timers.push(setTimeout(() => join(c, i ? base + (i + 1) : base), i * 6000))
  setTimeout(() => { timers = [] }, n * 6000)
}

function stop (b) {
  b.job++
  if (!b.entity) return
  b.collectBlock.cancelTask().catch(() => {})
  b.pathfinder.setGoal(null)
}

async function gather (b, test, label) {
  stop(b)
  const me = b.job
  for (let i = 0; i < 32 && me === b.job; i++) {
    const block = b.findBlock({ matching: x => test(x.name), maxDistance: 48 })
    if (!block) return log('Yakında ' + label + ' yok')
    try { await b.collectBlock.collect(block) } catch (e) { return log('Durdu: ' + e.message) }
  }
}

function command (c) {
  if (c.cmd === 'connect') return connect(c)
  if (c.cmd === 'quit') { timers.forEach(clearTimeout); timers = []; return bots.forEach(b => b.quit()) }
  const ready = bots.filter(b => b.entity)
  if (!ready.length) return log('Oyunda bot yok')
  for (const b of ready) {
    if (c.cmd === 'stop') stop(b)
    if (c.cmd === 'chat' && c.text) b.chat(c.text)
    if (c.cmd === 'wood') gather(b, n => n.endsWith('_log'), 'odun').catch(e => log(e.message))
    if (c.cmd === 'mine') gather(b, n => n.endsWith('_ore') || n === 'stone', 'maden').catch(e => log(e.message))
    if (c.cmd === 'follow') {
      const p = b.players[c.text]?.entity
      if (!p) log('Oyuncu görünmüyor (ismi yaz)')
      else { stop(b); b.pathfinder.setGoal(new goals.GoalFollow(p, 2), true) }
    }
  }
}

const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:sans-serif;background:#111;color:#eee;max-width:500px;margin:auto;padding:12px}
input,button{font-size:16px;padding:10px;margin:3px 0;box-sizing:border-box}input{width:100%}pre{background:#000;padding:8px;height:260px;overflow:auto;white-space:pre-wrap}</style>
<h3>Bot Paneli</h3><input id="pass" type="password" placeholder="Panel şifresi">
<input id="host" placeholder="Sunucu IP"><input id="port" placeholder="Port (25565)">
<input id="name" placeholder="Bot ismi"><input id="version" value="1.21.11" placeholder="Sürüm">
<input id="count" type="number" min="1" max="5" value="1" placeholder="Bot sayısı (1-5)">
<button onclick="send('connect')">Bağlan</button> <button onclick="send('quit')">Çık</button>
<input id="text" placeholder="Mesaj / takip edilecek oyuncu">
<button onclick="send('chat')">Gönder</button> <button onclick="send('follow')">Takip</button>
<button onclick="send('wood')">Odun</button> <button onclick="send('mine')">Maden</button> <button onclick="send('stop')">Dur</button>
<pre id="out"></pre>
<script>
const v=i=>document.getElementById(i).value
async function send(cmd){
  const body={cmd};for(const k of ['host','port','name','version','count','text'])body[k]=v(k)
  const r=await fetch('/api',{method:'POST',headers:{'x-pass':encodeURIComponent(v('pass'))},body:JSON.stringify(body)})
  document.getElementById('out').textContent=r.ok?(await r.json()).join('\\n'):'Şifre yanlış veya hata'
}
setInterval(()=>v('pass')&&send('log'),3000)
</script>`

http.createServer((req, res) => {
  if (req.url !== '/api') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(page) }
  if (req.headers['x-pass'] !== encodeURIComponent(PASS)) { res.statusCode = 401; return res.end() }
  let data = ''
  req.on('data', d => { data += d; if (data.length > 5000) req.destroy() })
  req.on('end', () => {
    try {
      const c = JSON.parse(data)
      if (c.cmd !== 'log') Promise.resolve(command(c)).catch(e => log(e.message))
      res.end(JSON.stringify(logs))
    } catch (e) { log(e.message); res.statusCode = 400; res.end() }
  })
}).listen(process.env.PORT || 3000)
