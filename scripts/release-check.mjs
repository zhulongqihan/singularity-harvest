import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = resolve(root, 'dist')
const manifestName = 'release.json'
const saveKey = 'singularity-harvest:save'
const saveFormat = 3
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

async function fileHashes(folder = '') {
  const files = {}
  for (const entry of await readdir(resolve(dist, folder), { withFileTypes: true })) {
    const name = folder + entry.name
    if (entry.isDirectory()) Object.assign(files, await fileHashes(name + '/'))
    else if (entry.isFile() && name !== manifestName) files[name] = digest(await readFile(resolve(dist, name)))
    else if (!entry.isFile()) throw Error('Unexpected asset: ' + name)
  }
  return files
}

function revision() {
  if (/^[a-f\d]{40}$/i.test(process.env.GITHUB_SHA ?? '')) return process.env.GITHUB_SHA.slice(0, 8)
  const git = args => execFileSync('git', args, {cwd:root, encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim()
  try {
    return git(['rev-parse','--short=8','HEAD']) + (git(['status','--porcelain']) ? '-dirty' : '')
  } catch {
    return 'local'
  }
}

async function buildManifest() {
  const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
  const commit = revision()
  const entry = resolve(dist, 'index.html')
  const html = (await readFile(entry, 'utf8')).replace(/^\s*<meta name="game-(version|revision)"[^>]+>/gm, '')
  assert(html.includes('</head>'), 'Missing build entry point')
  await writeFile(entry, html.replace('</head>', '  <meta name="game-version" content="' + version +
    '">\n    <meta name="game-revision" content="' + commit + '">\n  </head>'))
  const manifest = { version, revision:commit, saveKey, saveFormat, files:await fileHashes() }
  await writeFile(resolve(dist, manifestName), JSON.stringify(manifest, null, 2) + '\n')
}

async function verifiedBundle() {
  const manifest = JSON.parse(await readFile(resolve(dist, manifestName), 'utf8'))
  assert.equal(manifest.saveKey, saveKey, 'Incompatible save location')
  assert.equal(manifest.saveFormat, saveFormat, 'Incompatible save schema')
  assert(manifest.files['index.html'], 'Missing HTML entry in release manifest')
  assert.deepEqual(await fileHashes(), manifest.files, 'Bundle checksum mismatch')
  return manifest
}

async function verifyRemote(base, manifest) {
  async function fetchAsset(path) {
    const url = new URL(path, base)
    url.searchParams.set('release-check', manifest.revision + '-' + Date.now())
    const response = await fetch(url, { signal:AbortSignal.timeout(12000), cache:'no-store' })
    assert.equal(response.status, 200, url.href)
    return Buffer.from(await response.arrayBuffer())
  }
  // A Pages deployment may briefly be visible at one edge before another.
  for (let attempt = 0; ; attempt++) {
    try {
      assert.deepEqual(JSON.parse(await fetchAsset(manifestName)), manifest, 'Deployed manifest mismatch')
      await Promise.all(Object.entries(manifest.files).map(async ([path, hash]) => {
        assert.equal(digest(await fetchAsset(path)), hash, 'Different deployed bytes for ' + path)
      }))
      return
    } catch (error) {
      if (attempt >= 5) throw error
      await new Promise(resolve => setTimeout(resolve, 5000))
    }
  }
}

async function smoke(manifest, target) {
  const { chromium } = await import('playwright')
  let server, browser
  try {
    let base = target
    if (!base) {
      const { preview } = await import('vite')
      server = await preview({root, logLevel:'error', preview:{host:'127.0.0.1', port:0, open:false}})
      base = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
    }
    if (!base.endsWith('/')) base += '/'
    await verifyRemote(base, manifest)
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined})
    const page = await browser.newPage({ viewport:{width:1280, height:720} })
    await page.addInitScript(() => {
      // Exercise copy and its manual fallback without changing the host clipboard.
      Object.defineProperty(navigator, 'clipboard', { value:{
        async writeText(text) {
          if (window.feedbackCopied) throw new Error('Clipboard unavailable')
          window.feedbackCopied = text
        }
      } })
    })
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    const act = name => page.locator('[data-act="' + name + '"]:visible').first()
    const phase = name => page.locator('#interface[data-phase="' + name + '"]').waitFor({timeout:45000})
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey)
    await page.goto(base)
    await phase('title')
    assert.equal(await page.locator('meta[name=game-revision]').getAttribute('content'), manifest.revision)
    if (manifest.version.includes('-rc.')) {
      assert.match(await page.locator('.candidate-note:visible').innerText(), /真机与首次玩家验收待完成/)
    }
    await act('settings').click()
    await page.locator('details.feedback summary').click()
    assert((await page.locator('[data-build]').textContent()).includes(manifest.version + ' · ' + manifest.revision))
    await page.locator('[data-problem]').fill('验证首局反馈')
    await page.locator('[data-copy-feedback]').click()
    const copied = await page.evaluate(() => window.feedbackCopied)
    assert(copied.includes('1280 × 720') && copied.includes('已结算航次 0') && copied.includes('验证首局反馈'))
    await page.locator('[data-copy-feedback]').click()
    assert.equal(await page.locator('[data-manual-copy]:visible').inputValue(), copied)
    await act('close').click()
    await act('launch').click()
    await phase('playing')
    await page.mouse.move(640, 360)
    await page.mouse.down()
    await page.waitForTimeout(700)
    await page.mouse.up()
    await phase('summary')
    const first = await saved()
    assert.equal(first.runs, 1)
    assert.equal(first.version, manifest.saveFormat, 'Written save schema must match release metadata')
    assert(first.totalKills > 0 && first.dust > 0, 'Initial collapse must pay earned dust')
    await act('share-link').click()
    const share=page.locator('[data-share-url]:visible')
    assert.equal(await share.inputValue(), 'https://zhulongqihan.github.io/singularity-harvest/')
    assert(manifest.files['collapse-preview.jpg'])
    assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'), (await share.inputValue())+'collapse-preview.jpg')
    await act('tree').click()
    await page.locator('[data-node=auto_magnet]').click()
    await page.locator('[data-map=buy]').click()
    assert.equal((await saved()).levels.auto_magnet, 1)
    await page.reload()
    await phase('title')
    await act('tree').click()
    await phase('tree')
    assert.equal((await saved()).levels.auto_magnet, 1)
    assert.deepEqual(errors, [])
    console.log('Verified', manifest.version, manifest.revision, 'assets, first collapse, settlement, purchase and reload at', base)
  } finally {
    await browser?.close()
    await server?.close()
  }
}

const command = process.argv[2]
if (command === 'manifest') await buildManifest()
else if (command === 'verify') await verifiedBundle()
else if (command === 'smoke') await smoke(await verifiedBundle(), process.argv[3])
else throw Error('Expected manifest, verify or smoke [deployment-url]')
