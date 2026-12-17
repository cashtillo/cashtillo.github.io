// Daily check of Menards' Ray's List for the Hodgkins store (store 3206).
// Writes rays-list/hodgkins.json, which Ray's List reads to drop items no longer listed
// and to start cards for new building materials listings.
//
// Run: node tools/rays-list-sync.mjs [out=rays-list/hodgkins.json]
// Needs: npm i playwright && npx playwright install --with-deps chromium
//
// It never writes a file it isn't sure of: a failed or partial read exits with an error,
// or saves complete:false, which the page treats as "remove nothing".
import fs from 'node:fs';

export const STORE_ID = 3206;
export const STORE_NAME = 'HODGKINS';
const BASE = 'https://www.menards.com';
const LIST_URL = BASE + '/main/rayslist.html';
const BM_PARAM = 'categoryHierarchy=Building+Materials_5640';
const MAX_PAGES = 15;

// ---- pure helpers (tested in sync.test.mjs) ----
export function money(s) {
  const m = String(s || '').replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
  return m ? '$' + Number(m[1]).toFixed(2) : '';
}
// Text of one listing card on the Ray's List page
export function parseCardText(id, name, text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const was = t.match(/(?:^|\s)PRICE\s*\$\s*([\d,]+\.\d{2})/);
  // Sale price is shown in pieces: "$ 200 00 each"
  const sale = t.match(/SALE PRICE\s*\$\s*([\d,]+)\s*(?:\.\s*)?(\d{2})\s*([A-Za-z]+)?/);
  const store = t.match(/Available In-Store Only\s*\(([^)]+)\)/i);
  return {
    id, name: String(name || '').trim(),
    was: was ? money(was[1]) : '',
    now: sale ? money(sale[1].replace(/,/g, '') + '.' + sale[2]) : '',
    unit: sale && sale[3] ? sale[3].toUpperCase() : 'EACH',
    store: store ? store[1].trim().toUpperCase() : '',
  };
}
// Text of a listing's own page
export function parseDetailText(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const sku = t.match(/Sku:\s*(\d{6,8})/i);
  const qty = t.match(/Quantity Available:\s*(\d+)/i);
  const only = t.match(/Only at:\s*([A-Z][A-Z .'&-]*?)(?=\s+[A-Z][a-z]|\s*$)/);
  const was = t.match(/Was\s*\$\s*([\d,]+\.\d{2})/i);
  const now = t.match(/NOW\s*\$\s*([\d,]+\.\d{2})\s*([a-z]+)?/);
  return {
    sku: sku ? sku[1] : '',
    qty: qty ? Number(qty[1]) : null,
    store: only ? only[1].trim().toUpperCase() : '',
    was: was ? money(was[1]) : '',
    now: now ? money(now[1]) : '',
  };
}
// Put a run together, reusing SKUs read on earlier days for listings already known
export const BM_SCOPE = 'Building Materials';
// scope: 'Building Materials' when only that filter was read, so the page leaves other items alone.
// Left out, it is worked out: a read where every listing is a building materials one is that scope.
export function buildFeed({ cards, bmIds, details, prev, checkedAt, scope }) {
  const prevById = {};
  (prev && prev.listings || []).forEach(l => { prevById[l.id] = l; });
  const bm = new Set(bmIds || []);
  if (!scope) scope = cards.length && cards.every(c => bm.has(c.id)) ? BM_SCOPE : 'all';
  const problems = [];
  const listings = cards.map(c => {
    const d = details[c.id] || {};
    const p = prevById[c.id] || {};
    const sku = d.sku || p.sku || '';
    if (!sku) problems.push('no SKU for ' + c.id);
    if (c.store && c.store !== STORE_NAME) problems.push(c.id + ' is at ' + c.store);
    return {
      id: c.id, sku, name: c.name,
      was: d.was || c.was || '', now: d.now || c.now || '', unit: c.unit || 'EACH',
      qty: d.qty != null ? d.qty : (p.qty != null ? p.qty : null),
      category: scope === BM_SCOPE || bm.has(c.id) ? BM_SCOPE : '',
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const prevScope = prev ? (prev.scope || 'all') : '';
  // Only compare with a read of the same kind: a building materials read is naturally smaller than a full one
  const prevCount = prev && prev.complete && prev.listings && prevScope === scope ? prev.listings.length : 0;
  // A sudden drop to under half of yesterday's count is more likely a bad read than a sell-off
  if (prevCount >= 20 && listings.length < prevCount / 2) problems.push('only ' + listings.length + ' listings, was ' + prevCount);
  if (listings.length < 10) problems.push('only ' + listings.length + ' listings');
  const feed = {
    store: STORE_NAME, storeId: STORE_ID, checkedAt, scope,
    complete: problems.length === 0, problems,
    count: listings.length, listings,
  };
  if (scope === BM_SCOPE) {
    // Every building materials SKU ever seen on the list, with the last day it was seen.
    // The page only removes an item it knows was on this list and has now left it.
    const seen = Object.assign({}, prev && prev.seenSkus || {});
    (prev && prev.listings || []).forEach(l => {
      const d = String(l.sku || '').replace(/\D/g, '');
      if (d && /building materials/i.test(l.category || '') && !seen[d]) seen[d] = String(prev.checkedAt || '').slice(0, 10);
    });
    const day = String(checkedAt || '').slice(0, 10);
    listings.forEach(l => { const d = String(l.sku || '').replace(/\D/g, ''); if (d) seen[d] = day; });
    feed.seenSkus = seen;
  }
  return feed;
}

// ---- browser part ----
async function readListPages(page, extraParam) {
  const out = new Map();
  for (let n = 1; n <= MAX_PAGES; n++) {
    const url = LIST_URL + '?' + [extraParam, n > 1 ? 'page=' + n : ''].filter(Boolean).join('&');
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitForText(page, /SALE PRICE/, 30000);
    await page.waitForTimeout(1500);
    const cards = await page.evaluate(() => {
      const seen = {}, res = [];
      document.querySelectorAll('a[href]').forEach(a => {
        const m = (a.getAttribute('href') || '').match(/(?:^|\/)(b-\d+)\.htm$/);
        if (!m || seen[m[1]]) return;
        const name = (a.textContent || '').trim();
        if (!name) return;
        let el = a;
        for (let i = 0; i < 8 && el.parentElement; i++) {
          el = el.parentElement;
          if (/SALE PRICE/.test(el.innerText || '')) break;
        }
        seen[m[1]] = 1;
        res.push({ id: m[1], name, text: el.innerText || '' });
      });
      return res;
    });
    let added = 0;
    for (const c of cards) if (!out.has(c.id)) { out.set(c.id, c); added++; }
    if (!added) break;
  }
  return [...out.values()];
}

// What a page looked like, for the log when something goes wrong
async function describe(page, resp) {
  let text = '';
  try { text = (await page.evaluate(() => document.body ? document.body.innerText : '')).replace(/\s+/g, ' ').slice(0, 600); } catch (e) {}
  let title = '';
  try { title = await page.title(); } catch (e) {}
  return `status=${resp ? resp.status() : '?'} url=${page.url()} title="${title}" text="${text}"`;
}
// Menards draws most of its pages with script after load, so wait for what we need
async function waitForText(page, re, ms) {
  try {
    await page.waitForFunction(src => new RegExp(src, 'i').test(document.body ? document.body.innerText : ''), re.source, { timeout: ms });
    return true;
  } catch (e) { return false; }
}
async function setStore(page) {
  const storeUrl = BASE + '/store-details/store.html?store=' + STORE_ID;
  let resp = await page.goto(storeUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log('store page: ' + (await describe(page, resp)).slice(0, 200));
  if (!(await waitForText(page, /HODGKINS/, 30000))) throw new Error('store page never showed Hodgkins: ' + await describe(page, resp));
  // "Make My Store" for Hodgkins sits in the page heading; the nearby stores' buttons come later
  const btn = page.getByRole('button', { name: /^make (this )?my store$|set as my store/i }).first();
  const already = page.getByRole('button', { name: /HODGKINS is My Store/i });
  if (!(await already.count())) {
    try { await btn.waitFor({ timeout: 15000 }); await btn.click(); } catch (e) { throw new Error('no Make My Store button: ' + await describe(page, resp)); }
    await page.waitForTimeout(3000);
  }
  resp = await page.goto(LIST_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!(await waitForText(page, /Available In-Store Only \(HODGKINS\)|HODGKINS, IL/, 30000))) {
    throw new Error('could not set the store to Hodgkins: ' + await describe(page, resp));
  }
}

export async function run(outPath) {
  const { chromium } = await import('playwright');
  const prev = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')) : null;
  const browser = await chromium.launch({ channel: 'chromium' }); // full browser, not the bare headless shell
  const context = await browser.newContext({
    locale: 'en-US', timezoneId: 'America/Chicago', viewport: { width: 1366, height: 900 },
  });
  const page = await context.newPage();
  try {
    await setStore(page);
    // David asked for building materials only (Dec 17), so only that filter is read
    const raw = await readListPages(page, BM_PARAM);
    const cards = raw.map(c => parseCardText(c.id, c.name, c.text));
    const bmIds = raw.map(c => c.id);
    const prevById = {};
    (prev && prev.listings || []).forEach(l => { prevById[l.id] = l; });
    const details = {};
    for (const c of cards) {
      if (prevById[c.id] && prevById[c.id].sku) continue; // SKU of a listing never changes
      await page.goto(BASE + '/main/' + c.id + '.htm', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await waitForText(page, /Sku:/, 20000);
      await page.waitForTimeout(1000 + Math.random() * 1500);
      details[c.id] = parseDetailText(await page.evaluate(() => document.body.innerText));
    }
    const feed = buildFeed({ cards, bmIds, details, prev, checkedAt: new Date().toISOString(), scope: BM_SCOPE });
    if (!feed.listings.length) throw new Error('no listings read');
    fs.writeFileSync(outPath, JSON.stringify(feed, null, 1) + '\n');
    console.log(`${feed.count} listings, ${bmIds.length} building materials, complete=${feed.complete}`);
    if (feed.problems.length) console.log('problems:', feed.problems.join('; '));
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run(process.argv[2] || 'rays-list/hodgkins.json').catch(e => { console.error(e.message); process.exit(1); });
}
