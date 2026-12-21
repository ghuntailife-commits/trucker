'use client';
// Hardcard photos (George, 2026-12-01): upload pictures of a union contact's hardcard, see them on the contact,
// open them big, and add one to a text with one tap. Bulk upload matches photos to contacts by file name.
import { useEffect, useMemo, useState } from 'react';
import type { Contact } from '../../src/rules/types';
import { HC_MAX, hcPhotoIds, loadHcPhotos, matchPhotoName, saveHcPhotos } from '../../src/live/hcPhotos';
import { textPicture } from './quo';
import { Dialog } from './shared';
import { unzipSync } from 'fflate';

const IMG = /\.(jpe?g|png|heic|heif|webp|gif)$/i;
/** The photos inside a .zip (folders inside it are fine; Mac's __MACOSX copies are skipped). */
async function fromZip(z: File): Promise<File[]> {
  const out = unzipSync(new Uint8Array(await z.arrayBuffer()), { filter: f => IMG.test(f.name) && !/(^|\/)(__MACOSX|\.)/.test(f.name) });
  return Object.entries(out).map(([path, data]) => {
    const name = path.split('/').pop() || path, ext = name.split('.').pop()!.toLowerCase();
    return new File([data], name, { type: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : /^hei/.test(ext) ? 'image/heic' : 'image/jpeg' });
  });
}

/** This contact's photos, loaded when `on`. */
export function useHcPhotos(agent: string, id: string, on: boolean) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    setPhotos([]);
    if (!on || !id) return;
    let live = true;
    loadHcPhotos(agent, id).then(p => { if (live) setPhotos(p); }).catch(() => {});
    return () => { live = false; };
  }, [agent, id, on, rev]);
  return { photos, reload: () => setRev(r => r + 1), set: setPhotos };
}

export function HardcardPhotos({ agent, c, onText, say, onChange }: { agent: string; c: Contact; onText?: () => void; say?: (t: string, k?: 'ok' | 'warn') => void; onChange?: (n: number) => void }) {
  const show = c.list === 'Hardcards';
  const hc = useHcPhotos(agent, c.id, show);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState<number | null>(null);
  if (!show) return null;
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = HC_MAX - hc.photos.length;
    if (room <= 0) { say?.(`Up to ${HC_MAX} photos per contact. Remove one first.`, 'warn'); return; }
    setBusy(true);
    try {
      const pics: string[] = [];
      for (const f of [...files].slice(0, room)) pics.push(await textPicture(f));
      const next = [...hc.photos, ...pics];
      await saveHcPhotos(agent, c.id, next); hc.set(next); onChange?.(next.length);
      say?.(`Saved ${pics.length} hardcard photo${pics.length === 1 ? '' : 's'} for ${c.first}.`);
    } catch (e) { say?.((e as Error).message, 'warn'); } finally { setBusy(false); }
  };
  const remove = async (i: number) => {
    if (!window.confirm('Remove this hardcard photo?')) return;
    const next = hc.photos.filter((_, j) => j !== i);
    try { await saveHcPhotos(agent, c.id, next); hc.set(next); setBig(null); onChange?.(next.length); } catch (e) { say?.((e as Error).message, 'warn'); }
  };
  return <div className="hcphotos" aria-label="Hardcard photos">
    <div className="hchead"><span className="eyebrow">Hardcard</span>
      {hc.photos.length < HC_MAX && <label className="linkish">{busy ? 'Saving…' : hc.photos.length ? '+ Add photo' : 'Upload hardcard photo'}
        <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={e => { void add(e.target.files); e.target.value = ''; }} /></label>}</div>
    {hc.photos.length > 0 ? <div className="hcthumbs">
      {hc.photos.map((p, i) => <div key={i} className="hcthumbwrap">
        <button className={`hcthumb${big === i ? ' on' : ''}`} onClick={() => setBig(big === i ? null : i)} title={big === i ? 'Close' : 'Open'}><img src={p} alt={`Hardcard ${i + 1}`} /></button>
        {big !== i && <div className="hcpop" aria-hidden><img src={p} alt="" /></div>}
      </div>)}
    </div> : <p className="hint">No photo of {c.first}&rsquo;s hardcard yet.</p>}
    {big != null && hc.photos[big] && <div className="hcinline" aria-label={`Hardcard ${big + 1} of ${hc.photos.length}`}>
      <button className="hcbig" onClick={() => setBig(null)} title="Click to close"><img src={hc.photos[big]} alt="Hardcard" /></button>
      <div className="bar">
        {hc.photos.length > 1 && <><button className="btn sm" onClick={() => setBig((big + hc.photos.length - 1) % hc.photos.length)}>‹ Prev</button>
          <span className="hint">{big + 1} of {hc.photos.length}</span>
          <button className="btn sm" onClick={() => setBig((big + 1) % hc.photos.length)}>Next ›</button></>}
        <a className="btn sm" href={hc.photos[big]} download={`hardcard-${c.first}-${c.last}-${big + 1}.jpg`.replace(/\s+/g, '-')}>Download</a>
        <button className="btn sm" onClick={() => void remove(big)}>Remove</button>
        <span className="grow" />
        <button className="btn sm" onClick={() => setBig(null)}>Close</button>
        {onText && <button className="btn sm primary" onClick={() => { setBig(null); onText(); }}>Text {c.first}…</button>}
      </div>
    </div>}
  </div>;
}

/** Many photos at once, matched to Hardcards contacts by file name (name or phone number). Preview before saving. */
/** `everyone`: match against every contact given (the contact library, where hardcards aren't marked yet). */
export function HardcardPhotoUpload({ agent, contacts, onClose, say, everyone, onSaved }: { agent: string; contacts: Contact[]; onClose: () => void; say: (t: string, k?: 'ok' | 'warn') => void; everyone?: boolean; onSaved?: (ids: string[]) => void }) {
  const hcs = useMemo(() => (everyone ? contacts : contacts.filter(c => c.list === 'Hardcards')), [contacts, everyone]);
  const [rows, setRows] = useState<{ name: string; file: File; c: Contact | null; pick: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [have, setHave] = useState<Set<string>>(new Set());
  useEffect(() => { hcPhotoIds(agent).then(setHave).catch(() => {}); }, [agent]);
  const [reading, setReading] = useState(false);
  const choose = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setReading(true);
    try {
      const files: File[] = [];
      for (const f of [...fs]) {
        if (/\.zip$/i.test(f.name)) files.push(...await fromZip(f));
        else if (f.type.startsWith('image/') || IMG.test(f.name)) files.push(f);
      }
      if (!files.length) { say('No photos found in what you picked.', 'warn'); return; }
      setRows(files.map(f => { const c = matchPhotoName(f.name, hcs); return { name: f.name, file: f, c, pick: c?.id ?? '' }; }));
    } catch (e) { say(`Couldn't open that file: ${(e as Error).message}`, 'warn'); } finally { setReading(false); }
  };
  const ready = rows.filter(r => r.pick);
  const save = async () => {
    let n = 0; const fails: string[] = [];
    const byId = new Map<string, File[]>();
    for (const r of ready) byId.set(r.pick, [...(byId.get(r.pick) ?? []), r.file]);
    let k = 0;
    for (const [id, files] of byId) {
      setBusy(`Saving ${++k} of ${byId.size}…`);
      try {
        const old = have.has(id) ? await loadHcPhotos(agent, id) : [];
        const pics: string[] = [];
        for (const f of files.slice(0, Math.max(0, HC_MAX - old.length))) pics.push(await textPicture(f));
        if (pics.length) { await saveHcPhotos(agent, id, [...old, ...pics]); n += pics.length; }
        if (files.length > pics.length) fails.push(`${hcs.find(c => c.id === id)?.first ?? 'A contact'} already has ${HC_MAX} photos`);
      } catch (e) { fails.push(`${files[0].name}: ${(e as Error).message}`); }
    }
    setBusy('');
    onSaved?.([...byId.keys()]);
    say(`Saved ${n} hardcard photo${n === 1 ? '' : 's'}.${fails.length ? ` Not saved: ${fails.slice(0, 3).join('; ')}${fails.length > 3 ? '…' : ''}` : ''}`, fails.length ? 'warn' : 'ok');
    onClose();
  };
  const label = (c: Contact) => `${c.first} ${c.last}${c.phone ? ` · ${c.phone}` : ''}${c.state ? ` · ${c.state}` : ''}`;
  // hundreds of photos against thousands of contacts: one shared type-to-find list instead of a dropdown per photo
  const big = hcs.length > 300;
  const byLabel = useMemo(() => (big ? new Map(hcs.map(c => [label(c), c.id])) : null), [hcs, big]); // eslint-disable-line react-hooks/exhaustive-deps
  const labelOf = useMemo(() => new Map(hcs.map(c => [c.id, label(c)])), [hcs]); // eslint-disable-line react-hooks/exhaustive-deps
  const [typed, setTyped] = useState<Record<number, string>>({});
  return <Dialog title="Upload hardcard photos" onClose={busy ? () => {} : onClose} wide>
    {!rows.length ? <>
      <p className="hint">Pick the photos, a whole folder, or a .zip file. Each file named after the person, like <b>Pat Union.jpg</b> (or their phone number), is matched to their Hardcards contact automatically. You see every match before anything is saved.</p>
      <div className="bar">
        <label className="btn primary">{reading ? 'Reading…' : 'Choose photos or a .zip'}<input type="file" accept="image/*,.zip,application/zip" multiple hidden disabled={reading} onChange={e => { void choose(e.target.files); e.target.value = ''; }} /></label>
        <label className="btn">Choose a folder<input type="file" multiple hidden disabled={reading} {...{ webkitdirectory: '' }} onChange={e => { void choose(e.target.files); e.target.value = ''; }} /></label>
      </div>
      {!hcs.length && !everyone && <p className="warnline">You have no Hardcards contacts yet. Import them first (Contacts &gt; Import, tick Hardcards).</p>}
      <div className="bar"><button className="btn" onClick={onClose}>Cancel</button></div>
    </> : <>
      <p><b>{ready.length}</b> of {rows.length} photo{rows.length === 1 ? '' : 's'} matched. Pick the person for any that didn&rsquo;t match, or leave them to skip.</p>
      <div className="plan hcplan">
        {rows.map((r, i) => <div key={i} className={r.pick ? 'ok' : 'no'}><span>{i + 1}</span><b title={r.name}>{r.name}</b>
          {byLabel ? <input list="hc-people" placeholder="Type a name to pick, or leave empty to skip" aria-label={`Who is in ${r.name}`}
              value={typed[i] ?? (r.pick ? labelOf.get(r.pick) ?? '' : '')}
              onChange={e => { const v = e.target.value; setTyped(t => ({ ...t, [i]: v })); const id = byLabel.get(v) ?? ''; setRows(rs => rs.map((x, j) => (j === i ? { ...x, pick: id } : x))); }} />
            : <select value={r.pick} onChange={e => setRows(rs => rs.map((x, j) => (j === i ? { ...x, pick: e.target.value } : x)))} aria-label={`Who is in ${r.name}`}>
            <option value="">Skip this photo</option>
            {hcs.map(c => <option key={c.id} value={c.id}>{label(c)}{have.has(c.id) ? ' (has a photo)' : ''}</option>)}
          </select>}</div>)}
        {byLabel && <datalist id="hc-people">{hcs.map(c => <option key={c.id} value={labelOf.get(c.id)} />)}</datalist>}
      </div>
      <div className="bar"><button className="btn" disabled={!!busy} onClick={() => setRows([])}>Back</button>
        <button className="btn primary" disabled={!ready.length || !!busy} onClick={() => void save()}>{busy || `Save ${ready.length} photo${ready.length === 1 ? '' : 's'}`}</button></div>
    </>}
  </Dialog>;
}
