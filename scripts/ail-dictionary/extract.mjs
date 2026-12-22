// Extracts AIL's plan abbreviation list (George's 129-page "AIL Abbreviation List Searchable" PDF, an OCR of AIL's
// ATWORK.TXT plan table) into src/ail/data/planRows.json. The PDF itself stays out of Git (private AIL material).
//
//   for i in $(seq 1 129); do echo "@@PAGE $i"; pdftotext -raw -f $i -l $i list.pdf -; done > pages.txt
//   node scripts/ail-dictionary/extract.mjs pages.txt src/ail/data/planRows.json
//
// The PDF is a Google Doc of OCR text: its table columns (PLAN-CODE SHORT FORM DESCRIPTION CURRENTLY COMMENTS) were
// flowed into paragraphs, so runs of rows are sometimes stacked (several plan codes, then their abbreviations, then
// their forms). This keeps every abbreviation it finds, pairs it with its plan code in order, and marks how sure the
// pairing is. Nothing is guessed: unreadable parts stay as the raw text with the page number.
import fs from 'node:fs';

const [, , inPath, outPath] = process.argv;
const src = fs.readFileSync(inPath, 'utf8');

// Google Docs turned "$...$" spans into math: italic letters, spaces dropped, "-" as U+2212. Undo what we can.
function fixMath(s) {
  return s.replace(/[\u{1D400}-\u{1D7FF}]+/gu, run => {
    let n = run.normalize('NFKC');
    n = n.replace(/(?<![A-Z0-9])([A-Z0-9])(\d{3})(\d{2})(?=[A-Z])/g, ' $1 $2 $3 ');
    n = n.replace(/(D100[01])(NO|YES)/g, ' $1 $2').replace(/Monthly/g, ' Monthly ');
    return ` ${n} `;
  }).replace(/\u2212/g, '-');
}

const toks = []; // { t, page }
const parts = src.split(/@@PAGE (\d+)\n/);
let pagesRead = 0;
for (let i = 1; i < parts.length; i += 2) {
  pagesRead++;
  const page = +parts[i];
  let text = fixMath(parts[i + 1].replace(/\f/g, ' '));
  text = text.replace(/ATWORK\.\s*TXT/g, ' ').replace(/\b[PR]age\s+\d+\b/gi, ' ')
    .replace(/PLAN-CODE\s+SHORT\s+FORM\s+DESCRIPTION\s+CURRENTLY\s+COMMENTS/g, ' ');
  for (let t of text.split(/\s+/)) {
    if (!t) continue;
    const par = t.match(/^[(C]([A-Z][A-Z0-9@&\-]{2,})\)$/); // "(WLM)", OCR "CWHOLF25)"
    if (par) t = par[1];
    toks.push({ t, page });
  }
}

// Words in the description/comment columns that look like codes but are not abbreviations of a plan.
const STOP = new Set(`YES NO NONE MT WA NZ CD RATES RATE FEM MALE FEMALE DEC COV ONLY TERM LIFE UNISEX SERIES ISS FAM IND VAR ACCIDENT
HOSPITAL ISSUED INDIVIDUAL COMM COM ADLT ADULT ADULTS PROTECTOR FORMS FAMILY MAX MIN AGE SPEC NAIC CHOICE BLUE SEAL PREFERRED CHILDREN
OFF USED PERMANENT PROT INCREASE REGULAR EXECUTIVE CAR AMERICAN RED EFFECTIVE NEVER NEV CSO NON-SM PAID FLAT PREMIUM POLICY SAME
STANDARD STAN RES EMERGENCY ACC PLAN FUN WKS MISC REFERENCE ENTRY WITH NON-CAN COMMENTS SMOKER COUNTEROFFER FUNERAL BLENDED MOD AIL
PAGE HOS FED GOV EMP APP BENFT GTD ISSUE KIDS SPECIAL GROUP BASIC HOSP MED SURG EXPENSE MEDICAL SURGICAL EXP CODES INCOME LISTING
NUMERIC NUMBER SHORT NAME DESCRIPTION CURRENTLY PURE ENDOWMENT JOINT PAY FOR YRS RMS SENIOR CHILD WIFE RIDER RETURN OF AND THE ALL
ADD ADB ETI NFO PU UW-M UW-F NS SM INC REG IL ME UT VA WI MI CO MD MN AZ AR FL IN KY PA TX OH CA GA OR SC CT NY NJ NC TN MO LA AL MS
OK KS NE IA SD ND WY ID NV NM HI AK DE DC RI NH VT WV`.split(/\s+/));
// The middle group is sometimes scanned with dots ("1 2.2.1 25" on p. 63): kept as printed, never repaired, so its
// series comes from the rows around it (src/ail/dictionary.ts).
const isCode3 = (a, b, c) => /^[A-Z0-9]$/.test(a) && (/^\d{3}$/.test(b) || /^\d\.\d\.\d$/.test(b)) && /^\d{2}$/.test(c);
// Policy form column: 5 digits (21000), 3-4 digits (844, 1299 is a date so needs context), 1-2 letters + digits (C20000,
// R4509, L227, RT20, TL100), or a short family word repeated down the column (CDK, CNM, CNMR82).
const FORM_WORDS = new Set('CDK CNM HBB HGF HLH CDB CDF CDC CDN CNC CNR CGN CGG CCM CIM SCMP SCMH CAF CAR CNMR82 CNM777 CNP777 CAN-CA HIC HAC ISCM'.split(' '));
const ocr0 = s => s.replace(/(?<=[0-9])[Oo]/g, '0').replace(/(?<=[0-9])[Oo]/g, '0').replace(/(?<=[0-9])l/g, '1');
const isForm = t => FORM_WORDS.has(t) || /^\d{3,5}$/.test(ocr0(t)) || /^[A-Z]{1,2}\d{3,5}$/.test(ocr0(t));
const isShort = (t, afterCode) => {
  if (!/^[A-Z0-9][A-Z0-9@&\-+.]*$/.test(t) || !/[A-Z]/.test(t) || STOP.has(t) || t.includes(',')) return false;
  if (isForm(t)) return false;
  if (t.length < 3 && !afterCode) return false;
  if (t.length > 16 || /^\d+[A-Z]?%?$/.test(t) || /^[A-Z]{1,2}\d$/.test(t) && !afterCode) return false; // L6, Y8 rate class
  return true;
};

// Walk the tokens into items.
const items = [];
for (let i = 0; i < toks.length;) {
  const a = toks[i], b = toks[i + 1], c = toks[i + 2];
  if (b && c && isCode3(a.t, b.t, c.t)) { items.push({ k: 'code', t: `${a.t} ${b.t} ${c.t}`, page: a.page, i }); i += 3; continue; }
  const afterCode = items.length && items[items.length - 1].k === 'code' && items[items.length - 1].i + 3 === i;
  if (a.t === 'YES' || a.t === 'NO') items.push({ k: 'yn', t: a.t, page: a.page, i });
  else if (isShort(a.t, afterCode)) items.push({ k: 'short', t: a.t, page: a.page, i });
  i++;
}

const rows = [];
const textBetween = (from, to) => toks.slice(from, to).map(x => x.t).join(' ');
// A "direct" row: plan code immediately followed by its abbreviation. Its body runs to the next plan code or to the
// next abbreviation that starts another row.
let pendCodes = [], pendShorts = [];
function flushCluster(endTok) {
  if (!pendCodes.length && !pendShorts.length) return;
  const n = Math.min(pendCodes.length, pendShorts.length);
  const from = Math.min(...[...pendCodes, ...pendShorts].map(x => x.i));
  const raw = textBetween(from, endTok);
  const yn = raw.split(' ').filter(t => t === 'YES' || t === 'NO');
  const balanced = pendCodes.length === pendShorts.length;
  for (let j = 0; j < Math.max(pendCodes.length, pendShorts.length); j++) {
    const c = pendCodes[j], s = pendShorts[j];
    rows.push({
      planCode: c ? c.t : null, short: s ? s.t : null, page: (c ?? s).page, form: null, description: null,
      currently: balanced && yn.length === n ? yn[j] : null, comments: null, raw,
      parse: c && s ? (balanced ? 'stacked' : 'stacked-unbalanced') : c ? 'code-only' : 'short-only',
    });
  }
  pendCodes = []; pendShorts = [];
}
for (let k = 0; k < items.length; k++) {
  const it = items[k], nx = items[k + 1];
  // A code followed by a run of abbreviations while earlier codes still wait for theirs is a stacked block, not a row.
  let run = 0; while (items[k + 1 + run] && items[k + 1 + run].k === 'short') run++;
  const stacked = pendCodes.length > pendShorts.length && run >= 2;
  if (it.k === 'code' && nx && nx.k === 'short' && nx.i === it.i + 3 && !stacked) {
    flushCluster(it.i);
    // body: tokens after the short up to the next code, or the next short that is directly followed by a form
    let end = toks.length, m = k + 2;
    for (; m < items.length; m++) {
      const x = items[m];
      if (x.k === 'code') { end = x.i; break; }
      if (x.k === 'short' && toks[x.i + 1] && isForm(toks[x.i + 1].t) && x.i > nx.i + 2) { end = x.i; break; }
    }
    // "CODE SHORT1 SHORT2 FORM1 FORM2 ... YES YES": two rows printed side by side, the second one's plan code not
    // printed (often named in its comment, e.g. REF TERM ENTRY-C55222). Split them, sharing the description text.
    let r = 1; while (toks[nx.i + r] && isShort(toks[nx.i + r].t, false) && items.some(x => x.i === nx.i + r && x.k === 'short')) r++;
    if (r >= 2 && toks.slice(nx.i + r, nx.i + 2 * r).every(x => isForm(x.t))) {
      const rest = toks.slice(nx.i + 2 * r, end).map(x => x.t);
      const yn = rest.filter(t => t === 'YES' || t === 'NO');
      const raw = textBetween(it.i, end);
      for (let j = 0; j < r; j++) rows.push({ planCode: j === 0 ? it.t : null, short: toks[nx.i + j].t, page: it.page, form: toks[nx.i + r + j].t,
        description: null, currently: yn.length === r ? yn[j] : null, comments: null, raw, parse: 'side-by-side' });
      k = m - 1;
      continue;
    }
    const body = toks.slice(nx.i + 1, end).map(x => x.t);
    let form = null;
    if (body.length && isForm(body[0])) form = body.shift();
    const y = body.findIndex(t => t === 'YES' || t === 'NO');
    // No YES/NO printed (e.g. the 2016 LWLR rows): the description ends at the rate class (L6, M8, Y6NZ...) or at the
    // first comment word, and the rest is the comment.
    const cut = y >= 0 ? y : body.findIndex(t => /^[LMY]\d(NZ)?$|^\*|^Effective$|^Effectuve$|^rates$/i.test(t));
    const description = (cut < 0 ? body : body.slice(0, cut)).join(' ');
    const comments = y >= 0 ? body.slice(y + 1).join(' ') : cut >= 0 ? body.slice(cut).join(' ') : '';
    const extraYn = y >= 0 && body.slice(y + 1).some(t => t === 'YES' || t === 'NO');
    rows.push({ planCode: it.t, short: nx.t, page: it.page, form, description, currently: y < 0 ? null : body[y], comments,
      raw: textBetween(it.i, end), parse: y >= 0 && !extraYn ? 'clean' : 'partial' });
    // shorts swallowed into this body (stacked rows that lost their codes) are kept, not dropped
    k = m - 1;
    continue;
  }
  if (it.k === 'code') pendCodes.push(it);
  else if (it.k === 'short') pendShorts.push(it);
}
flushCluster(toks.length);

// Abbreviations the walk saw inside a direct row's body (e.g. a second row's code lost to OCR) are kept as short-only.
const seen = new Set(rows.map(r => r.short).filter(Boolean));
for (const it of items) if (it.k === 'short' && !seen.has(it.t)) {
  const ctx = textBetween(Math.max(0, it.i - 12), it.i + 14);
  rows.push({ planCode: null, short: it.t, page: it.page, form: null, description: null, currently: null, comments: null, raw: ctx, parse: 'short-only' });
  seen.add(it.t);
}
rows.sort((a, b) => a.page - b.page);
// Clean rows need no raw text; the rest keep up to 240 characters of the text around them for review.
for (const r of rows) { if (r.parse === 'clean') delete r.raw; else if (r.raw && r.raw.length > 240) r.raw = r.raw.slice(0, 240) + '…';
  for (const k of Object.keys(r)) if (r[k] === null || r[k] === '') delete r[k]; }
fs.writeFileSync(outPath, JSON.stringify({ source: 'AIL Abbreviation List Searchable (ATWORK.TXT), 129 pages', pagesRead, rows }, null, 0).replace(/\},\{/g, '},\n{'));
const by = {}; for (const r of rows) by[r.parse] = (by[r.parse] ?? 0) + 1;
console.log({ pagesRead, rows: rows.length, codes: rows.filter(r => r.planCode).length, shorts: seen.size, by });
