// Follow-up emails from Dispatch (George, 2026-11-27): the policy summary after a sale and the no-cost benefits
// email after a no-sale, the same wording and look George sends today, for every agent, signed by that agent.
// Pure: builds the subject, HTML, plain text and the list of attachments. Sent by /api/email/send from the agent's
// own Gmail. Tested in test/followUp.test.ts. The wording comes from src/email/words.ts (each agent can change it).
import { emailWords, type MyEmails } from './words';

export interface Signature { name: string; title: string; phone: string; email: string; npn: string; site: string;
  /** data: URL of the agent's photo (small JPEG/PNG), or '' for none */ photo: string }

export const GEORGE_SIGNATURE: Omit<Signature, 'photo'> = { name: 'George Hunt', title: 'Regional Benefits Director', phone: '615-753-1733',
  email: 'ghunt.ailife@gmail.com', npn: '22237655', site: 'ailife.com' };
export const blankSignature = (name: string, email = ''): Signature => ({ name, title: 'Benefits Representative', phone: '', email, npn: '', site: 'ailife.com', photo: '' });

export type MetWhen = 'today' | 'this evening' | 'last night' | 'yesterday';
export type SaleCert = 'attach' | 'blank' | 'later' | 'link';
export type NoSaleCert = 'attach' | 'blank' | 'digital' | 'link';
/** 'link': no certificate attached, the client signs it online at the agent's signing link (George, 2026-12-01). */
export const okSignLink = (u: string | undefined) => /^https:\/\/[^\s"'<>]+$/.test(String(u ?? '').trim());
const signLinkHtml = (u: string) => `<br><a href="${esc(u.trim())}" style="color:#00558C;font-weight:bold">Sign your AD&amp;D certificate here</a>`;
const SIGN_P = 'Please use the link below to sign your AD&amp;D certificate. Once it is signed, please keep a copy somewhere safe so that if something happens, you and your family will have proof of it.';

export interface SaleEmail { kind: 'sale'; /** the agent's own wording (My emails) */ words?: MyEmails; first: string; to: string; cc?: string; when: MetWhen; opening: string; coverage: string[];
  monthly: number; draftDay: string; startMonth?: string; trial: boolean;
  /** The spouse's own policy, written in the same meeting (George, 2026-12-10). monthly = the spouse's own premium. */
  spouse?: { first: string; coverage: string[]; monthly: number; trial: boolean } | null;
  add: null | { amount: number; group: string; cert: SaleCert; signLink?: string }; childKit: boolean; willKit: boolean }
export interface NoSaleEmail { kind: 'nosale'; /** the agent's own wording (My emails) */ words?: MyEmails; first: string; to: string; cc?: string; when: MetWhen; /** Claude's tailored opening from the call notes, or '' */ opening?: string; amount: number; group: string; cert: NoSaleCert; signLink?: string; childKit: boolean }
/** One coverage option in the meeting email: whole life plus, optionally, accidental death (ADB) or term on top. */
export interface Tier { name: string; whole: number; extra: number; extraKind: 'adb' | 'term'; monthly: number }
/** "Meeting Overview & Key Points" (George, 2026-11-29): after a presentation, what was covered and, usually, the
 * coverage options. The opening is Claude's (from the call notes) or the agent's own. */
export interface MeetingEmail { kind: 'meeting'; /** the agent's own wording (My emails) */ words?: MyEmails; first: string; to: string; cc?: string; opening: string; tiers: Tier[];
  foc: boolean; termWhole: boolean; nextStep: string; signoff: string }
/** George (2026-12-07): sent to the contact before the meeting. Who we are, that the meeting activates their no-cost
 *  benefits and goes over the permanent benefit, the no-cost benefits in brief, and a short look at the permanent one. */
export interface IntroEmail { kind: 'intro'; /** the agent's own wording (My emails) */ words?: MyEmails; first: string; to: string; cc?: string;
  /** union contacts vs truckers: changes how the benefits are introduced */ audience: 'union' | 'trucker'; group: string;
  /** "on Thursday at 6pm", optional */ when: string; /** spouse / advisor welcome to join */ guests: boolean; letter: boolean; signoff: string }
export type FollowUp = SaleEmail | NoSaleEmail | MeetingEmail | IntroEmail;

/** Files the email carries. 'upload' is the client's own certificate the agent attached. */
export type FileKey = 'add-certificate-blank.pdf' | 'ail-plus.pdf' | 'ail-plus-small.pdf' | 'will-kit.pdf' | 'child-safe-kit.pdf' | 'upload';
export interface Attachment { file: FileKey; filename: string; mime: string }
export interface Built { subject: string; html: string; text: string; attachments: Attachment[]; to: string; cc: string }

const PDF = 'application/pdf';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** $4,000 · $1,250 · $61.94 */
export function dollars(n: number): string {
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
/** Good Morning / Afternoon / Evening by the time in Eastern (the team's clock), as George's emails do. */
export function greeting(now: number, tz = 'America/New_York'): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
}
/** 12 → "12th", "3" → "3rd"; text that isn't a number is kept. */
export function ordinal(v: string): string {
  const m = String(v).trim().match(/^(\d{1,2})(st|nd|rd|th)?$/i);
  if (!m) return String(v).trim();
  const n = Number(m[1]);
  const suf = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suf}`;
}

const P = (t: string, mb = 20) => `<p style="margin:0 0 ${mb}px 0">${t}</p>`;
const H = (t: string) => `<div style="font-size:16px;line-height:22px;font-weight:bold;color:#00558C;margin:0 0 6px 0">${t}</div>`;
const UL = (items: string[]) => `<ul style="margin:0 0 20px 0;padding:0 0 0 22px">${items.map(i => `<li style="margin:0 0 6px 0">${i}</li>`).join('\n')}</ul>`;
const BOX = (bar: string, label: string, inner: string) =>
  `<table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;margin:0 0 18px 0">\n<tr>\n<td width="4" bgcolor="${bar}" style="width:4px;font-size:0;line-height:0"> </td>\n` +
  `<td bgcolor="#F3F7FA" style="padding:14px 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:#1a1a1a">\n` +
  `<div style="font-size:11px;line-height:16px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#00558C;margin:0 0 6px 0">${label}</div>\n${inner}\n</td>\n</tr>\n</table>`;
const addLines = (amount: number) => {
  const full = esc(dollars(amount)), half = esc(dollars(amount / 2));
  return `<div style="margin:0 0 4px 0"><b>${full}</b> paid to the beneficiary of your choice if you pass away from an accident</div>\n` +
    `<div style="margin:0 0 4px 0"><b>${full}</b> paid to you for the loss of both hands, both feet, sight in both eyes, or any combination of the two</div>\n` +
    `<div style="margin:0"><b>${half}</b> paid to you for the loss of one hand, one foot, or sight in one eye</div>`;
};
const MORE = H('More About Us') + '\n' + P('<a href="https://e806.globelifeinsurance.com/about#historyofglobe" style="color:#00558C">Globe Life History</a><br><a href="https://e806.globelifeinsurance.com/globelifereviews#jbf" style="color:#00558C">Globe Life Reviews</a>', 28);
/** Puts a link on its own line under the last paragraph. */
const withLink = (ps: string[], link: string) => (ps.length ? [...ps.slice(0, -1), `${ps[ps.length - 1]}<br>${link}`] : [link]);
type Words = ReturnType<typeof emailWords>;
/** Lines inside a colored box; a line that starts in italics (an analogy) is set in grey. */
const boxLines = (lines: string[], gap: number) => lines.map((l, i) =>
  `<div style="margin:${i === lines.length - 1 ? 0 : `0 0 ${gap}px 0`}${l.startsWith('<i>') ? ';color:#3a4a58' : ''}">${l}</div>`).join('\n');

/** The agent's signature, rebuilt in the body as George's Gmail signature is (photo, two-color rule, name, title, contact, logo, NPN). */
export function signatureHtml(s: Signature): string {
  const font = "'Segoe UI',-apple-system,Helvetica,Arial,sans-serif";
  const dot = '<span style="color:rgb(195,202,209);padding:0px 7px">·</span>';
  const tel = s.phone.replace(/\D/g, '');
  const bits = [
    s.phone && `<a href="tel:+1${tel.slice(-10)}" style="color:rgb(26,26,26);text-decoration:none">${esc(s.phone)}</a>`,
    s.email && `<a href="mailto:${esc(s.email)}" style="color:rgb(26,26,26);text-decoration:none">${esc(s.email)}</a>`,
    s.site && `<a href="https://${esc(s.site.replace(/^https?:\/\//, ''))}/" style="color:rgb(0,85,140);text-decoration:none">${esc(s.site.replace(/^https?:\/\//, ''))}</a>`,
  ].filter(Boolean).join(dot);
  const photo = s.photo ? `<td style="padding:0px 14px 0px 0px;vertical-align:middle"><img src="cid:sigphoto" width="64" height="64" alt="${esc(s.name)}" style="display:block;border:0px;border-radius:4px;width:64px;height:64px"></td>` : '';
  return `<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tbody><tr>${photo}` +
    `<td width="2" style="width:2px;padding:0px;font-size:0px;line-height:0"><table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tbody><tr><td width="2" height="40" bgcolor="#00558C" style="width:2px;height:40px;line-height:0"> </td></tr><tr><td width="2" height="24" bgcolor="#319B42" style="width:2px;height:24px;line-height:0"> </td></tr></tbody></table></td>` +
    `<td style="padding:0px 22px 0px 14px;vertical-align:middle"><div style="font-family:Georgia,'Times New Roman',Times,serif;font-size:18px;line-height:22px;font-weight:bold;color:rgb(26,26,26);letter-spacing:-0.2px">${esc(s.name)}</div>` +
    (s.title ? `<div style="font-family:${font};font-size:10.5px;line-height:15px;font-weight:bold;color:rgb(0,85,140);letter-spacing:0.9px;text-transform:uppercase;padding-top:2px">${esc(s.title)}</div>` : '') +
    `<div style="height:5px;line-height:5px;font-size:0px"> </div><div style="font-family:${font};font-size:12px;line-height:18px;color:rgb(26,26,26)">${bits}</div></td>` +
    `<td style="padding:0px;vertical-align:middle"><img src="cid:siglogo" width="124" height="43" alt="Globe Life | American Income Division" style="display:block;border:0px;width:124px;height:43px">` +
    (s.npn ? `<div style="padding-top:5px"><span style="font-family:${font};font-size:9.5px;line-height:14px;color:rgb(138,147,156);letter-spacing:0.7px">NPN ${esc(s.npn)}</span></div>` : '') +
    `</td></tr></tbody></table>`;
}

const wrap = (inner: string) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:#1a1a1a;max-width:640px">\n${inner}\n</div>`;

/** Does the agent's own opening already thank or greet? Then it replaces "Thanks for taking some time with me". */
const thanksAlready = (s: string) => /^\s*(thank|it was (a|great)|great (speaking|talking|meeting)|pleasure)/i.test(s);

export function buildFollowUp(e: FollowUp, sig: Signature, now: number): Built {
  const hi = P(`${greeting(now)} ${esc(e.first.trim())},`, 16);
  const end = signatureHtml(sig);
  const W = emailWords(e.words, { first: e.first.trim(), agent: sig.name });
  const subj = (key: string) => W.text(key).replace(/\s+/g, ' ').trim() || 'Following up';
  if (e.kind === 'nosale') {
    const certPs = W.paras(e.cert === 'link' ? 'nosale.certLink' : e.cert === 'digital' ? 'nosale.certDigital' : 'nosale.cert');
    if (e.cert === 'link') certPs[certPs.length - 1] = `${certPs[certPs.length - 1] ?? ''}${signLinkHtml(e.signLink ?? '')}`;
    const ps = (list: string[], mb = 20) => list.map(t => P(t, mb));
    const html = wrap([hi,
      P(`${e.opening?.trim() ? esc(e.opening.trim()) : W.line('nosale.thanks', { when: e.when })} ${W.line('nosale.intro', { group: e.group.trim() || 'your union' })}`, 16),
      BOX('#00558C', 'Your AD&amp;D Benefit &ndash; Activated', addLines(e.amount)),
      ...ps(certPs),
      H('AIL Plus Discount Card'), ...ps(W.paras('nosale.ailplus')),
      H('Will Kit'), ...ps(W.paras('nosale.will')),
      ...(e.childKit ? [H('Child Safe Kit'), ...ps(W.paras('nosale.childKit'))] : []),
      ...ps(W.paras('nosale.close')),
      MORE, end].join('\n'));
    const attachments: Attachment[] = [
      ...(e.cert === 'attach' ? [{ file: 'upload' as const, filename: 'AD&D Certificate.pdf', mime: PDF }] : e.cert === 'blank' ? [{ file: 'add-certificate-blank.pdf' as const, filename: 'AD&D Certificate.pdf', mime: PDF }] : []),
      { file: 'ail-plus-small.pdf', filename: 'AIL Plus.pdf', mime: PDF },
      { file: 'will-kit.pdf', filename: 'Legacy Will Kit.pdf', mime: PDF },
      ...(e.childKit ? [{ file: 'child-safe-kit.pdf' as const, filename: 'Child Safe Kit.pdf', mime: PDF }] : []),
    ];
    return { subject: subj('nosale.subject'), html, text: htmlToText(html, sig), attachments, to: e.to.trim(), cc: (e.cc ?? '').trim() };
  }

  if (e.kind === 'meeting') return buildMeeting(e, hi, end, sig, W, subj);
  if (e.kind === 'intro') return buildIntro(e, end, sig, now, W, subj);

  // sale
  const when = e.when;
  const opening = e.opening.trim() ? esc(e.opening.trim()) : W.line('sale.opening');
  const day = ordinal(e.draftDay);
  const first = thanksAlready(opening) ? opening : `${W.line('sale.thanks', { when })} ${opening}`;
  const sp = e.spouse && e.spouse.first.trim() ? e.spouse : null;
  const spName = sp ? esc(sp.first.trim()) : '';
  const anyStd = !e.trial || (!!sp && !sp.trial), allTrial = e.trial && (!sp || sp.trial);
  const UW = 'will go through some additional underwriting before a final decision is made';
  const intro = sp ? (
    e.trial && sp.trial ? `${first} Your applications have been submitted and ${UW}. No payment will be drafted while they are being reviewed, and I will reach out as soon as I have an update. Below are the details on the policies we applied for ${when}:`
    : e.trial ? `${first} ${spName}&rsquo;s policy is in place, and you are both in full control of your coverage. Your application has been submitted and ${UW}. No payment will be drafted for it while it is being reviewed, and I will reach out as soon as I have an update. Below are the details on both policies from ${when}:`
    : sp.trial ? `${first} Your policy is in place, and you are in full control of it. ${spName}&rsquo;s application has been submitted and ${UW}. No payment will be drafted for it while it is being reviewed, and I will reach out as soon as I have an update. Below are the details on both policies from ${when}:`
    : `${first} You are both in full control of these policies and can adjust them as needed. Feel free to reach out with any concerns or questions as I will be your agent going forward - never hesitate to reach out to me. Below are the details on the policies we set up ${when}:`)
    : `${first} ${W.line(e.trial ? 'sale.introTrial' : 'sale.intro', { when })}`;
  const pay = e.trial
    ? `<b>Payment:</b> Once approved, a total of ${esc(dollars(e.monthly))}/month, drafted on the ${esc(day)} of each month`
    : `<b>Payment:</b> Total of ${esc(dollars(e.monthly))}/month. Your first premium will draft within the next 1-5 business days, and after that it will be drafted on the ${esc(day)} of each month${e.startMonth?.trim() ? ` starting in ${esc(e.startMonth.trim())}` : ''}.`;
  const lines = e.coverage.map(c => c.trim()).filter(Boolean).map(c => `<div style="font-size:16px;line-height:25px;font-weight:bold">${esc(c)}</div>`).join('\n');
  const policy = BOX('#00558C', e.trial ? 'Your Application' : 'Your Policy', `${lines}\n<div style="margin:10px 0 0 0">${pay}</div>`);
  const spLines = sp ? sp.coverage.map(c => c.trim()).filter(Boolean).map(c => `<div style="font-size:16px;line-height:25px;font-weight:bold">${esc(c)}</div>`).join('\n') : '';
  const spPay = !sp ? '' : sp.trial
    ? `<b>Payment:</b> Once approved, ${esc(dollars(sp.monthly))}/month, drafted on the ${esc(day)} of each month`
    : `<b>Payment:</b> ${esc(dollars(sp.monthly))}/month${e.trial ? '. The first premium will draft within the next 1-5 business days, and after that' : ','} drafted on the ${esc(day)} of each month.`;
  const spBox = sp ? [BOX('#00558C', `${spName}&rsquo;s ${sp.trial ? 'Application' : 'Policy'}`, `${spLines}\n<div style="margin:10px 0 0 0">${spPay}</div>`)] : [];
  const add = e.add;
  const grp = add?.group.trim();
  const addBlock = add && add.cert !== 'later' ? [
    BOX('#319B42', 'Your AD&amp;D Benefit &ndash; Activated', addLines(add.amount)),
    add.cert === 'link' ? P(`This is provided to you at no cost${grp ? ` for being a member in good standing with ${esc(grp)}` : ''}${e.trial ? ', and it is active now regardless of your application' : ''}. ${SIGN_P}${signLinkHtml(add.signLink ?? '')}`) : P(e.trial
      ? `This is provided to you at no cost${grp ? ` for being a member in good standing with ${esc(grp)}` : ''}, and it is active now regardless of your application. Your AD&amp;D certificate is attached to this email. Please print it and put it somewhere safe so that if something happens, you and your family will have proof of it.`
      : `This is provided to you at no cost${grp ? ` for being a member in good standing with ${esc(grp)}` : ''}, and your AD&amp;D certificate is attached to this email. Please print it and put it somewhere safe so that if something happens, you and your family will have proof of it.`),
  ] : [];
  const free = [
    ...(add?.cert === 'later' ? [`I am working with the home office to get you your ${esc(dollars(add.amount))} AD&amp;D (Accidental Death &amp; Dismemberment) benefit, and I will send your certificate as soon as it is ready.`] : []),
    W.line('sale.ailplus'),
    W.line(e.willKit ? 'sale.willAttached' : 'sale.willOffer'),
    ...(e.childKit ? [W.line('sale.childKit')] : []),
  ];
  const html = wrap([hi, P(intro, 16), policy, ...spBox,
    ...(anyStd ? W.paras('sale.checkin').map(t => P(t)) : []),
    H(allTrial ? 'Policy Details (once approved)' : 'Policy Details'),
    UL(W.items('sale.details')),
    ...addBlock,
    H('Free Benefits'), UL(free),
    ...(!anyStd ? W.paras('sale.closeTrial').map(t => P(t))
      : [H('Customer Login for Policy'), ...withLink(W.paras('sale.login'), '<a href="https://myaccount.ailife.com/" style="color:#00558C">https://myaccount.ailife.com/</a>').map(t => P(t))]),
    MORE, end].join('\n'));
  const attachments: Attachment[] = [
    ...(add && add.cert === 'attach' ? [{ file: 'upload' as const, filename: 'AD&D Certificate.pdf', mime: PDF }] : add && add.cert === 'blank' ? [{ file: 'add-certificate-blank.pdf' as const, filename: 'AD&D Certificate.pdf', mime: PDF }] : []),
    ...(e.willKit ? [{ file: 'will-kit.pdf' as const, filename: 'Legacy Will Kit.pdf', mime: PDF }] : []),
    { file: e.childKit ? 'ail-plus-small.pdf' : 'ail-plus.pdf', filename: 'AIL Plus.pdf', mime: PDF },
    ...(e.childKit ? [{ file: 'child-safe-kit.pdf' as const, filename: 'Child Safe Kit.pdf', mime: PDF }] : []),
  ];
  return { subject: subj('sale.subject'), html, text: htmlToText(html, sig), attachments, to: e.to.trim(), cc: (e.cc ?? '').trim() };
}

const TIER_COLORS: Record<string, string> = { gold: '#C9A227', silver: '#9AA4AE', bronze: '#B0703C', platinum: '#5B6B7A' };
const tierColor = (name: string, i: number) => TIER_COLORS[name.trim().toLowerCase()] ?? ['#00558C', '#319B42', '#6B7C8F'][i % 3];
/** "$225,000 of Whole Life Coverage, $200,000 ADB ($425,000 if accidental death)" */
export function tierLine(t: Tier): string {
  const parts = [`${dollars(t.whole)} of Whole Life Coverage`];
  if (t.extra > 0) parts.push(t.extraKind === 'adb' ? `${dollars(t.extra)} ADB (${dollars(t.whole + t.extra)} if accidental death)` : `${dollars(t.extra)} temporary (term) coverage`);
  return parts.join(', ');
}
const usedTiers = (e: MeetingEmail) => e.tiers.filter(t => t.whole > 0 || t.monthly > 0);

function buildMeeting(e: MeetingEmail, hi: string, end: string, sig: Signature, W: Words, subj: (k: string) => string): Built {
  const opening = e.opening.trim().replace(/\s*(below is a summary of our discussion:?)\s*$/i, '');
  const tiers = usedTiers(e);
  const rows = tiers.map((t, i) => `<tr>\n<td width="14" style="width:14px;padding:12px 0 12px 16px;vertical-align:top${i ? ';border-top:1px solid #DCE5EC' : ''}"><div style="width:14px;height:14px;border-radius:7px;background:${tierColor(t.name, i)};font-size:0;line-height:0">&nbsp;</div></td>\n` +
    `<td style="padding:10px 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:21px;color:#1a1a1a${i ? ';border-top:1px solid #DCE5EC' : ''}"><b>${esc(t.name.trim() || `Option ${i + 1}`)}</b><br><span style="color:#3a4a58">${esc(tierLine(t))}</span></td>\n` +
    `<td align="right" style="padding:10px 16px 10px 8px;font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:21px;font-weight:bold;color:#00558C;white-space:nowrap;vertical-align:middle${i ? ';border-top:1px solid #DCE5EC' : ''}">${t.monthly > 0 ? `${esc(dollars(t.monthly))}<span style="font-size:12px;font-weight:normal;color:#6B7C8F">/month</span>` : ''}</td>\n</tr>`).join('\n');
  const options = tiers.length ? `<table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;margin:0 0 20px 0;background:#F3F7FA;border-left:4px solid #319B42">\n` +
    `<tr><td colspan="3" style="padding:14px 16px 4px 16px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#00558C">Your Coverage Options</td></tr>\n${rows}\n</table>` : '';
  const html = wrap([hi,
    P(`${esc(opening)}${opening ? ' ' : ''}${W.line('meeting.summary')}`, 20),
    ...(e.foc ? [H('The Freedom of Choice Certificate (Fast Payout &amp; Funeral Protection)'),
      ...W.paras('meeting.foc').map((t, i, a) => P(t, i === a.length - 1 ? 12 : 20)),
      UL(W.items('meeting.focList'))] : []),
    ...(e.termWhole ? [H('Term vs. Whole Life Insurance: The Core Differences'),
      BOX('#9AA4AE', 'Term Insurance &ndash; Temporary', boxLines(W.items('meeting.term'), 4)),
      BOX('#319B42', 'Whole Life Insurance &ndash; Permanent + Living Benefits', boxLines(W.items('meeting.whole'), 6))] : []),
    ...W.paras('meeting.owned').map(t => P(t)),
    options,
    ...(e.nextStep.trim() ? [P(esc(e.nextStep.trim()))] : []),
    P(esc(e.signoff.trim() || 'Have a wonderful day,'), 14),
    end].join('\n'));
  return { subject: subj(tiers.length ? 'meeting.subjectOptions' : 'meeting.subject'), html, text: htmlToText(html, sig), attachments: [], to: e.to.trim(), cc: (e.cc ?? '').trim() };
}

/** One no-cost benefit: green check, bold name, one line on why it matters. */
const PERK = (title: string, line: string, first = false) => `<tr>\n<td width="34" style="width:34px;padding:12px 0 12px 16px;vertical-align:top${first ? '' : ';border-top:1px solid #DCE5EC'}"><div style="width:22px;height:22px;border-radius:11px;background:#319B42;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;font-weight:bold;text-align:center">&#10003;</div></td>\n` +
  `<td style="padding:11px 16px 11px 10px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:#1a1a1a${first ? '' : ';border-top:1px solid #DCE5EC'}"><b>${title}</b><br><span style="color:#3a4a58">${line}</span></td>\n</tr>`;

function buildIntro(e: IntroEmail, end: string, sig: Signature, now: number, W: Words, subj: (k: string) => string): Built {
  const first = esc(e.first.trim());
  const when = e.when.trim();
  // union contacts get their union by name; truckers get the transportation wording (George, 2026-12-07)
  const through = e.audience === 'union' ? `as a member of ${e.group.trim() || 'your union'}` : `as ${e.group.trim() ? `part of ${e.group.trim()}` : 'a member of the transportation industry'}`;
  const perks = `<table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;margin:0 0 20px 0;background:#F3F7FA;border-left:4px solid #319B42">\n` +
    `<tr><td colspan="2" style="padding:14px 16px 2px 16px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#00558C">Your No-Cost Benefits &ndash; $0 to you</td></tr>\n` +
    PERK('Accidental Death &amp; Dismemberment (AD&amp;D) Coverage', W.line('intro.perkAdd'), true) + '\n' +
    PERK('AIL Plus Discount Card', W.line('intro.perkPlus')) + '\n' +
    PERK('Will Kit', W.line('intro.perkWill')) + '\n</table>';
  const html = wrap([
    P(`${greeting(now)} ${first},`, 16),
    ...W.paras('intro.hello', { through }).map(t => P(t, 16)),
    BOX('#00558C', 'About Our Meeting', `<div style="margin:0">${W.line('intro.meeting', { when })}${e.guests ? ` ${W.line('intro.guests')}` : ''}</div>`),
    perks,
    H('The Permanent Benefit'),
    ...W.paras('intro.permanent').map(t => P(t, 10)),
    UL(W.items('intro.permanentList')),
    ...(e.letter ? W.paras('intro.letter').map(t => P(t)) : []),
    ...W.paras('intro.close', { when }).map(t => P(t)),
    P(esc(e.signoff.trim() || 'Have a wonderful day,'), 14),
    end].join('\n'));
  const attachments: Attachment[] = e.letter ? [{ file: 'upload', filename: 'Meeting Letter.pdf', mime: PDF }] : [];
  return { subject: subj('intro.subject'), html, text: htmlToText(html, sig), attachments, to: e.to.trim(), cc: (e.cc ?? '').trim() };
}

/** Plain-text copy for mail apps that don't show HTML. */
export function htmlToText(html: string, sig: Signature): string {
  const body = html.split('<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tbody><tr>')[0]
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, (_m, href: string, t: string) => (href.startsWith('https://e806') ? `${t}: ${href}` : t))
    .replace(/<li[^>]*>/g, '- ').replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|div|li|tr|ul)>/g, '\n')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&ndash;/g, '–').replace(/&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .split('\n').map(l => l.trim()).filter((l, i, a) => l || (a[i - 1] ?? '') !== '').join('\n').trim();
  const sigText = [sig.name, sig.title, [sig.phone, sig.email, sig.site].filter(Boolean).join(' · '), sig.npn ? `NPN ${sig.npn}` : ''].filter(Boolean).join('\n');
  return `${body}\n\n${sigText}\n`;
}

/** What's missing before it can send, in plain words; [] when ready. */
export function emailProblems(e: FollowUp, opts: { hasUpload: boolean }): string[] {
  const out: string[] = [];
  if (!e.first.trim()) out.push('the client\'s first name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.to.trim())) out.push('a valid email address');
  if (e.cc?.trim() && !e.cc.split(',').every(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim()))) out.push('a valid cc address');
  if (e.kind === 'intro') {
    if (e.letter && !opts.hasUpload) out.push('the meeting letter PDF');
  } else if (e.kind === 'meeting') {
    if (e.opening.trim().length < 20) out.push('an opening paragraph');
    usedTiers(e).forEach((t, i) => { if (!(t.whole > 0) || !(t.monthly > 0)) out.push(`the ${t.name.trim() || `option ${i + 1}`} amount and monthly price`); });
  } else if (e.kind === 'nosale') {
    if (!(e.amount > 0)) out.push('the AD&D amount');
    if (e.cert === 'attach' && !opts.hasUpload) out.push('the certificate PDF');
    if (e.cert === 'link' && !okSignLink(e.signLink)) out.push('the AD&D signing link (starting with https://)');
  } else {
    if (!e.coverage.some(c => c.trim())) out.push('at least one coverage line');
    if (!(e.monthly > 0)) out.push('the monthly total');
    if (e.spouse && e.spouse.first.trim()) {
      if (!e.spouse.coverage.some(c => c.trim())) out.push("the spouse's coverage");
      if (!(e.spouse.monthly > 0)) out.push("the spouse's monthly");
    }
    if (!e.draftDay.trim()) out.push('the draft day');
    if (e.add && !(e.add.amount > 0)) out.push('the AD&D amount');
    if (e.add?.cert === 'attach' && !opts.hasUpload) out.push('the certificate PDF');
    if (e.add?.cert === 'link' && !okSignLink(e.add.signLink)) out.push('the AD&D signing link (starting with https://)');
  }
  return out;
}

/** The blank certificate is printed for $2,000. */
export const BLANK_CERT_AMOUNT = 2000;

/** "11/28/2026" in Eastern, for the certificate's "Date Certificate Delivered". */
export const deliveredDate = (now: number, tz = 'America/New_York') => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: '2-digit', day: '2-digit', year: 'numeric' }).format(now);
