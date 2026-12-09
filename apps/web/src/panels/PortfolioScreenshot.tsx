import { type HoldingRow, holdingUnitCost, holdingsToTransactions, normalizeHoldings } from '@meridian/portfolio';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Field } from '../components/ui';
import { fmtMoney } from '../lib/format';
import { uid, usePortfolio, useUi } from '../state/store';

const today = () => new Date().toISOString().slice(0, 10);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Vercel caps request bodies at 4.5 MB; stay well under it after base64 + JSON. */
const MAX_B64 = 3_200_000;

interface Extracted {
  broker: string | null;
  asOf: string | null;
  cash: number | null;
  notes: string | null;
  holdings: { symbol: string; name: string | null; qty: number; avgCost: number | null; costBasis: number | null; price: number | null; marketValue: number | null; buyDate: string | null }[];
}

type Row = HoldingRow & { key: string };

/** Downscale so the long edge is ≤ 2400 px and the payload fits the request limit. */
async function encodeImage(file: Blob): Promise<{ data: string; mediaType: 'image/png' | 'image/jpeg' }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const strip = (u: string) => u.slice(u.indexOf(',') + 1);
  const png = strip(canvas.toDataURL('image/png'));
  if (png.length <= MAX_B64) return { data: png, mediaType: 'image/png' };
  for (const q of [0.92, 0.8, 0.65]) {
    const jpg = strip(canvas.toDataURL('image/jpeg', q));
    if (jpg.length <= MAX_B64) return { data: jpg, mediaType: 'image/jpeg' };
  }
  throw new Error('Image is too large — crop the screenshot to the holdings table.');
}

const toRow = (h: Partial<HoldingRow>): Row => ({ key: uid('h'), symbol: h.symbol ?? '', qty: h.qty ?? 0, avgCost: h.avgCost, costBasis: h.costBasis, price: h.price, marketValue: h.marketValue, buyDate: h.buyDate, name: h.name });
const opt = (v: number | null) => (v === null || !Number.isFinite(v) ? undefined : v);

/**
 * Create a portfolio from a screenshot of a broker's holdings page: the server reads the table, the user reviews
 * and edits the rows next to the image, then each position becomes a transfer-in lot in a new or existing account.
 */
export function ScreenshotImport({ onCreated }: { onCreated?: (accountId: string) => void }) {
  const pf = usePortfolio();
  const [img, setImg] = useState<{ url: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [dest, setDest] = useState<string>('new');
  const [name, setName] = useState('Screenshot portfolio');
  const [asOf, setAsOf] = useState(today());
  const [cash, setCash] = useState<number | ''>('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);

  const read = async (file: Blob, fname: string) => {
    if (!file.type.startsWith('image/')) return setError('That file is not an image.');
    if (busyRef.current) return;
    setError(null);
    setNotes(null);
    setImg((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return { url: URL.createObjectURL(file), name: fname };
    });
    setBusy(true);
    try {
      const { data, mediaType } = await encodeImage(file);
      const res = await fetch('/api/holdings/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: data, mediaType }) });
      const j = (await res.json().catch(() => ({}))) as Extracted & { error?: string };
      if (!res.ok) throw new Error(j.error ?? `Request failed (${res.status})`);
      setRows(j.holdings.map((h) => toRow({ symbol: h.symbol, name: h.name ?? undefined, qty: h.qty, avgCost: opt(h.avgCost), costBasis: opt(h.costBasis), price: opt(h.price), marketValue: opt(h.marketValue), buyDate: h.buyDate && ISO.test(h.buyDate) ? h.buyDate : undefined })));
      setNotes(j.notes);
      if (j.asOf && ISO.test(j.asOf)) setAsOf(j.asOf);
      setCash(j.cash && j.cash > 0 ? j.cash : '');
      if (j.broker) setName(`${j.broker} portfolio`);
      if (!j.holdings.length) setError('No holdings found in that image.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // paste anywhere while this tab is open; only image pastes are taken, so text still pastes into inputs
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
      const f = item?.getAsFile();
      if (f && !busyRef.current) {
        e.preventDefault();
        void readRef.current(f, 'pasted image');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const valid = useMemo(() => normalizeHoldings(rows ?? []), [rows]);
  const update = (key: string, patch: Partial<HoldingRow>) => setRows((rs) => rs?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? rs);

  const create = () => {
    if (!valid.length || !ISO.test(asOf)) return;
    const accountId = dest === 'new' ? pf.addAccount({ name: name.trim() || 'Screenshot portfolio', currency: 'USD', lotMethod: 'FIFO' }) : dest;
    const txs = holdingsToTransactions(valid, { accountId, asOf, cash: cash === '' ? undefined : cash, newId: () => uid('t') });
    pf.addTxs(txs);
    const undated = valid.filter((h) => !h.buyDate).length;
    useUi.getState().toast({
      title: `${dest === 'new' ? 'Created portfolio' : 'Added'} ${valid.length} position${valid.length === 1 ? '' : 's'}`,
      body: undated ? `${undated} without a buy date open on ${asOf}, so holding periods and returns before that date are not known.` : undefined,
      tone: 'ok',
    });
    setRows(null);
    setImg(null);
    setNotes(null);
    onCreated?.(accountId);
  };

  return (
    <div className="p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
          <ImagePlus className="size-3.5" /> {busy ? 'Reading screenshot…' : 'Choose screenshot…'}
        </button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f, f.name); e.target.value = ''; }} />
        <button className="btn" disabled={busy} onClick={() => { setRows((rs) => [...(rs ?? []), toRow({})]); setError(null); }}>
          <Plus className="size-3.5" /> Enter by hand
        </button>
        <span className="text-dim">Screenshot of your broker's positions page — choose a file, paste it here (Ctrl/⌘+V) or drop it below.</span>
      </div>
      {!rows && (
        <div
          role="button"
          tabIndex={0}
          aria-label="Drop or paste a holdings screenshot"
          className="mt-2 flex h-20 items-center justify-center rounded border border-dashed border-border text-[11px] text-faint focus:border-accent focus:outline-none"
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read(f, f.name); }}
        >
          {busy ? 'Reading holdings…' : 'Drop a screenshot here'}
        </div>
      )}
      {error && <p className="mt-2 text-[11px] text-danger" role="alert">{error}</p>}
      {rows && (
        <div className="mt-3 flex flex-wrap gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Into">
                <select className="input" value={dest} onChange={(e) => setDest(e.target.value)}>
                  <option value="new">New portfolio</option>
                  {pf.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              {dest === 'new' && (
                <Field label="Portfolio name">
                  <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                </Field>
              )}
              <Field label="Date for unknown buy dates" hint="lots with no buy date open on this day">
                <input className="input" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
              </Field>
              <Field label="Cash balance">
                <input className="input" type="number" min={0} step="0.01" value={cash} placeholder="none" onChange={(e) => setCash(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))} />
              </Field>
            </div>
            <table className="table">
              <thead>
                <tr><th>Symbol</th><th className="text-right">Shares</th><th className="text-right">Cost / share</th><th>Buy date <span className="text-faint">(optional)</span></th><th className="text-right">Value</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const c = holdingUnitCost(r);
                  return (
                    <tr key={r.key}>
                      <td><input className="input h-6 w-24 uppercase" value={r.symbol} onChange={(e) => update(r.key, { symbol: e.target.value })} aria-label="Symbol" title={r.name} /></td>
                      <td className="text-right"><input className="input h-6 w-24 text-right" type="number" min={0} step="any" value={r.qty || ''} onChange={(e) => update(r.key, { qty: Number(e.target.value) })} aria-label={`${r.symbol} shares`} /></td>
                      <td className="text-right">
                        <input className="input h-6 w-24 text-right" type="number" min={0} step="any" value={c.source === 'avg' || c.source === 'total' ? +(c.cost ?? 0).toFixed(4) : ''} placeholder={c.source === 'price' ? c.cost?.toFixed(2) : '—'} title={c.source === 'price' ? 'No cost shown — using the snapshot price' : undefined} onChange={(e) => update(r.key, { avgCost: e.target.value === '' ? undefined : Number(e.target.value), costBasis: undefined })} aria-label={`${r.symbol} cost per share`} />
                      </td>
                      <td><input className="input h-6" type="date" value={r.buyDate ?? ''} onChange={(e) => update(r.key, { buyDate: e.target.value || undefined })} aria-label={`${r.symbol} buy date`} /></td>
                      <td className="text-right text-dim">{r.marketValue !== undefined ? fmtMoney(r.marketValue) : r.price !== undefined && r.qty ? fmtMoney(r.price * r.qty) : '—'}</td>
                      <td><button className="icon-btn" aria-label={`Remove ${r.symbol || 'row'}`} onClick={() => setRows((rs) => rs?.filter((x) => x.key !== r.key) ?? rs)}><Trash2 className="size-3.5" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button className="btn" onClick={() => setRows((rs) => [...(rs ?? []), toRow({})])}><Plus className="size-3.5" /> Add row</button>
              <button className="btn btn-primary" disabled={!valid.length || !ISO.test(asOf)} onClick={create}>
                {dest === 'new' ? 'Create portfolio' : 'Add to account'} ({valid.length})
              </button>
              <button className="btn" onClick={() => { setRows(null); setImg(null); setNotes(null); setError(null); }}>Cancel</button>
            </div>
            <p className="mt-1 text-[10px] text-faint">
              Read by AI from the image — check every row against your statement. Where no cost is shown the snapshot price is used (shown in grey); type the real cost if you know it.
              {notes && <><br />Reader notes: {notes}</>}
            </p>
          </div>
          {img && <img src={img.url} alt={`Screenshot ${img.name}`} className="max-h-[420px] max-w-[min(360px,100%)] self-start rounded border border-border object-contain" />}
        </div>
      )}
    </div>
  );
}
