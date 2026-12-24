// End-to-end checks against a local copy of the site. Never touches the live database.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const URL_ = 'http://127.0.0.1:8099/drum-charts/';
const AUTH = 'http://127.0.0.1:9099';
let failed = 0, newVersion = false;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(got)); };

const SONGS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'].map((name, i) => ({
  id: 's' + i, name, artist: '', bpm: 100 + i, timeSig: '4/4', structure: '', reference: '', tag: false, track: false,
  amNumber: i < 4 ? i + 1 : null, pmNumber: i === 1 ? 1 : null,
  chart: { rows: [{ text: 'Intro', color: 'gray', note: 'Hats' }], videoUrl: null, note: 'keep me' }
}));

// Stands in for config.js: points sign-in at the emulator and exposes the database to the test.
const CONFIG = `window.DRUM_CHARTS_CONFIG={apiKey:'x',projectId:'demo-drum-charts'};
firebase.initializeApp(window.DRUM_CHARTS_CONFIG);firebase.auth().useEmulator('${AUTH}');
window.testDb=firebase.firestore();firebase.initializeApp=function(){};`;

function serve() {
  return http.createServer((req, res) => {
    let p = req.url.split('?')[0].replace('/drum-charts', '');
    if (p === '/') p = '/index.html';
    res.setHeader('content-type', p.endsWith('.js') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream');
    if (p === '/config.js') return res.end(CONFIG);
    try {
      let body = fs.readFileSync(path.join(ROOT, p));
      if (p === '/index.html' && newVersion) body = String(body).replace('<h1>', '<h1>NEW ');
      res.end(body);
    } catch (e) { res.statusCode = 404; res.end(); }
  }).listen(8099);
}

(async () => {
  let server = serve();
  await fetch(AUTH + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'editor@example.com', password: 'test-passcode' })
  });
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => check('no page errors', false, e.message));
  const count = n => page.waitForFunction(n => document.querySelectorAll('#songRows tr[data-id]').length === n, n, { timeout: 15000 });
  const order = () => page.$$eval('.setsheet-song', els => els.map(e => e.querySelector('.setsheet-num').textContent + e.querySelector('h3').textContent).join(' '));
  const song = id => page.evaluate(async id => (await testDb.collection('songs').doc(id).get({ source: 'cache' })).data(), id);

  await page.goto(URL_);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForSelector('#lockBtn');
  check('locked: no editing', !await page.isVisible('#addBtn'));
  await page.click('#lockBtn');
  await page.fill('#passInput', 'wrong-one'); await page.click('#lockSubmitBtn');
  await page.waitForFunction(() => document.getElementById('lockError').textContent);
  check('wrong passcode refused', !await page.isVisible('#addBtn'));
  await page.fill('#passInput', 'test-passcode'); await page.click('#lockSubmitBtn');
  await page.waitForSelector('#addBtn');
  await page.click('#lockBtn');
  const off = !await page.isVisible('#addBtn');
  await page.click('#lockBtn');
  check('lock switches editing off and on without the passcode', off && await page.isVisible('#addBtn') && !await page.isVisible('#lockModal'));

  await page.evaluate(s => { const b = testDb.batch(); s.forEach(d => b.set(testDb.collection('songs').doc(d.id), d)); b.commit(); }, SONGS);
  await count(5);

  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const before = await paper();
  await page.click('#settingsBtn');
  check('the drum opens settings', await page.isVisible('#settingsView') && !await page.isVisible('#listView'));
  await page.click('[data-scheme=black]');
  check('a colour scheme changes the page', before !== 'rgb(0, 0, 0)' && await paper() === 'rgb(0, 0, 0)', await paper());
  await page.reload(); await count(5);
  check('the colour scheme is remembered', await paper() === 'rgb(0, 0, 0)' && await page.getAttribute('[data-scheme=black]', 'aria-pressed') === 'true');
  await page.click('#settingsBtn'); await page.click('[data-scheme=""]');
  check('match device goes back', await paper() === before, await paper());
  await page.click('#settingsBtn');
  check('the drum closes settings again', !await page.isVisible('#settingsView') && await page.isVisible('#listView'));
  await page.click('tr[data-id=s0]'); await page.click('#settingsBtn'); await page.click('#settingsBack');
  check('settings goes back to the song it was opened from', await page.isVisible('#viewMode') && !await page.isVisible('#listView'));
  await page.click('#settingsBtn');

  await page.click('[data-view=am]');
  check('a set button leaves settings', !await page.isVisible('#settingsView') && await page.isVisible('#setSheet') && !await page.isVisible('#panel'));
  await page.click('.setsheet-song:nth-child(2) .setsheet-remove'); await page.waitForTimeout(300);
  check('remove closes the gap', await order() === '1Alpha 2Charlie 3Delta', await order());
  check('other set untouched', (await song('s1')).pmNumber === 1);
  await page.fill('#setSearchInput', 'Echo'); await page.click('.setsearch-item');
  await page.fill('.setadd-numinput', '2'); await page.click('.setadd-confirm'); await page.waitForTimeout(300);
  check('add at a chosen number', await order() === '1Alpha 2Echo 3Charlie 4Delta', await order());

  await page.click('.jump:nth-child(3)'); await page.waitForTimeout(100);
  check('jump button marks its song', await page.textContent('.jump.here .j-num') === '3');

  await page.click('.setsheet-song:nth-child(2) h3');
  check('a song in a set opens in editing', await page.isVisible('#editMode') && !await page.isVisible('#viewMode'));
  await page.click('#cancelBtn');
  check('Done goes back to the set', await page.isVisible('#setSheet') && !await page.isVisible('#panel'));
  await page.click('#lockBtn'); await page.click('.setsheet-song:nth-child(2)', { position: { x: 60, y: 70 } });
  check('with editing off a tap in the set opens nothing', await page.isVisible('#setSheet') && !await page.isVisible('#panel'));
  await page.click('.setsheet-song:nth-child(2) h3');
  check('with editing off the title still opens editing', await page.isVisible('#editMode'));
  await page.click('#cancelBtn');
  check('editing is still off after Done', await page.isVisible('#setSheet') && !await page.isVisible('.setsheet-remove'));
  // Really logging out would hide the made-up songs, which only exist on this device.
  await page.evaluate(() => Object.defineProperty(firebase.auth(), 'currentUser', { value: null, configurable: true }));
  await page.click('.setsheet-song:nth-child(2) h3');
  check('a title opens nothing on a device that is not logged in', await page.isVisible('#setSheet') && !await page.isVisible('#panel'));
  await page.evaluate(() => { delete firebase.auth().currentUser; });
  await page.click('#lockBtn');

  await page.click('[data-view=all]'); await page.click('tr[data-id=s0]'); await page.click('#editModeBtn');
  check('a song with sections opens on what to play', await page.isVisible('.cr-note') && !await page.isVisible('#f-name') && !await page.isVisible('#seq'));
  await page.click('#editSteps [data-step="1"]');
  await page.fill('#f-artist', 'New Artist'); await page.click('#saveBtn'); await page.waitForTimeout(300);
  const s0 = await song('s0');
  check('edit saved, hidden note kept', s0.artist === 'New Artist' && s0.chart.note === 'keep me', s0);
  check('save keeps the page open', await page.isVisible('#editMode'));
  await page.click('.nextbtn');
  const names = () => page.$$eval('.seqrow', els => els.map(e => e.textContent).join(' '));
  const tap = name => page.click(`#palette [data-text="${name}"]`);
  await tap('Chorus'); await tap('Bridge');
  check('each tap adds to the end, without the keyboard', await names() === 'Intro Chorus Bridge' && await page.evaluate(() => document.activeElement.tagName !== 'INPUT'), await names());
  await page.click('.seqrow[data-idx="0"] .seqname'); await tap('Verse');
  check('new section goes after the chosen one', await names() === 'Intro Verse Chorus Bridge', await names());
  await page.click('.seqrow[data-idx="1"] .seqdel'); await page.click('#seqAction');
  check('removed section can be put back', await names() === 'Intro Verse Chorus Bridge', await names());
  await tap('Verse 2');
  check('tapping 2 makes the plain verse number 1', await names() === 'Intro Verse 1 Chorus Bridge Verse 2', await names());
  await page.click('.seqrow[data-idx="4"] .seqdel');
  check('taking it away makes it plain again', await names() === 'Intro Verse Chorus Bridge', await names());
  await page.click('#cancelBtn');
  check('leaving with unsaved changes asks first', await page.isVisible('#leaveModal') && await page.isVisible('#editMode'));
  await page.click('#stayBtn');
  await page.click('#seqStep [data-step="3"]'); await page.fill('.chartrow:nth-child(4) .cr-note', 'Big');
  await page.click('#editSteps [data-step="2"]'); await page.click('.seqrow[data-idx="3"] .seqname'); await page.click('#seqRename'); await page.fill('#seqName', ''); await page.click('#editSteps [data-step="3"]'); await page.click('#saveBtn');
  check('notes without a section name are not dropped', (await page.textContent('#panelStatus')).startsWith('Name the marked section') && await page.isVisible('.needs-name') && (await song('s0')).chart.rows.length === 1);
  await page.fill('#seqName', 'Tag'); await page.click('#saveBtn'); await page.waitForTimeout(300);
  check('sections saved in order', (await song('s0')).chart.rows.map(r => r.text).join(' ') === 'Intro Verse Chorus Tag');
  await page.click('#cancelBtn');
  check('leaving after saving does not ask', !await page.isVisible('#leaveModal') && await page.isVisible('#viewMode'));
  await page.click('#panelClose');

  server.closeAllConnections(); server.close(); await ctx.setOffline(true);
  await page.reload(); await count(5);
  check('opens offline, still unlocked', await page.isVisible('#addBtn'));
  await page.click('#addBtn'); check('a new song starts with its info', await page.isVisible('#f-name') && !await page.isVisible('#chartRows')); await page.fill('#f-name', 'Offline Song'); await page.click('#saveBtn'); await page.waitForTimeout(700);
  check('offline save says so', (await page.textContent('#panelStatus')).startsWith('Saved on this device'), await page.textContent('#panelStatus'));
  await page.fill('#f-artist', 'Again'); await page.click('#saveBtn'); await page.waitForTimeout(700);
  await page.reload(); await count(6);
  check('offline song kept once', await page.locator('#songRows tr', { hasText: 'Offline Song' }).count() === 1);

  newVersion = true; server = serve(); await ctx.setOffline(false); await page.reload();
  check('site updates arrive online', (await page.textContent('h1')).startsWith('NEW'));

  await browser.close();
  console.log(failed ? failed + ' failed' : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
