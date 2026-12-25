const http = require('http')
const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const collect = require('mineflayer-collectblock').plugin

const PASS = process.env.PANEL_PASSWORD
if (!PASS) { console.error('PANEL_PASSWORD ayarla!'); process.exit(1) }

let bot = null, job = 0, logs = []
const log = m => { logs.push(new Date().toLocaleTimeString('tr-TR') + ' ' + m); logs = logs.slice(-50); console.log(m) }

function connect ({ host, port, name, version }) {
  if (bot) return log('Zaten bağlı. Önce çık.')
  const b = mineflayer.createBot({ host, port: Number(port) || 25565, username: name || 'Bot', version: version || false, auth: 'offline' })
  bot = b
  b.loadPlugin(pathfinder); b.loadPlugin(collect)
  b.once('spawn', () => { b.pathfinder.setMovements(new Movements(b)); log('Oyuna girdi') })
  b.on('messagestr', m => log(m))
  b.on('kicked', r => log('Atıldı: ' + JSON.stringify(r)))
  b.on('error', e => log('Hata: ' + e.message))
  b.on('end', () => { log('Bağlantı kapandı'); job++; bot = null })
}

function stop () {
  job++
  if (!bot?.entity) return
  bot.collectBlock.cancelTask().catch(() => {})
  bot.pathfinder.setGoal(null)
}

async function gather (test, label) {
  stop()
  const me = job, b = bot
  log(label + ' toplanıyor')
  for (let i = 0; i < 32 && me === job; i++) {
    const block = b.findBlock({ matching: x => test(x.name), maxDistance: 48 })
    if (!block) return log('Yakında ' + label + ' yok')
    try { await b.collectBlock.collect(block) } catch (e) { return log('Durdu: ' + e.message) }
  }
  if (me === job) log('Bitti')
}

function command (c) {
  if (c.cmd === 'connect') return connect(c)
  if (!bot?.entity) return log('Bot oyunda değil')
  if (c.cmd === 'quit') return bot.quit()
  if (c.cmd === 'stop') return stop()
  if (c.cmd === 'chat' && c.text) return bot.chat(c.text)
  if (c.cmd === 'wood') return gather(n => n.endsWith('_log'), 'odun')
  if (c.cmd === 'mine') return gather(n => n.endsWith('_ore') || n === 'stone', 'maden')
  if (c.cmd === 'follow') {
    const p = bot.players[c.text]?.entity
    if (!p) return log('Oyuncu görünmüyor (ismi yaz)')
    stop(); bot.pathfinder.setGoal(new goals.GoalFollow(p, 2), true)
  }
}

const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:sans-serif;background:#111;color:#eee;max-width:500px;margin:auto;padding:12px}
input,button{font-size:16px;padding:10px;margin:3px 0;box-sizing:border-box}input{width:100%}pre{background:#000;padding:8px;height:260px;overflow:auto;white-space:pre-wrap}</style>
<h3>Bot Paneli</h3><input id="pass" type="password" placeholder="Panel şifresi">
<input id="host" placeholder="Sunucu IP"><input id="port" placeholder="Port (25565)">
<input id="name" placeholder="Bot ismi"><input id="version" placeholder="Sürüm (örn 1.21.11)">
<button onclick="send('connect')">Bağlan</button> <button onclick="send('quit')">Çık</button>
<input id="text" placeholder="Mesaj / takip edilecek oyuncu">
<button onclick="send('chat')">Gönder</button> <button onclick="send('follow')">Takip</button>
<button onclick="send('wood')">Odun</button> <button onclick="send('mine')">Maden</button> <button onclick="send('stop')">Dur</button>
<pre id="out"></pre>
<script>
const v=i=>document.getElementById(i).value
async function send(cmd){
  const body={cmd};for(const k of ['host','port','name','version','text'])body[k]=v(k)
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
