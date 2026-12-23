// mockups/suppliers.html — owner only (decision 12): the shops and traders we buy from. Add, edit,
// deactivate / reactivate (never deleted). Each supplier: purchases count, this month, last purchase, the
// products we buy from them with their last price compared with another supplier, and their purchases.
// The link to the operations history (history.html) arrives with block 05.
import { useEffect, useState, type FormEvent } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { pieces, times } from '../../shared/plural.ts';
import { thumbText } from '../../shared/products.ts';
import { purchaseNumber } from '../../shared/stock.ts';
import { PAID_FROM_LABELS, type Supplier, type SupplierDetail } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { dayMonth, errorText, NoticeBox, supplierInitials, type Notice } from '../ui.tsx';

const monthName = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', timeZone: 'Africa/Cairo' });

function listMeta(s: Supplier): string {
  const parts = [s.area];
  if (s.purchaseCount) parts.push(times(s.purchaseCount), `آخر شراء ${dayMonth(s.lastPurchaseAt!)}`);
  else parts.push(s.inOpening ? 'من الدفتر · مفيش مشتريات على السيستم لسه' : 'مفيش مشتريات لسه');
  return parts.filter(Boolean).join(' · ');
}

export function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get('id'));

  useEffect(() => {
    api<{ suppliers: Supplier[] }>('/api/suppliers').then(
      (r) => {
        setSuppliers(r.suppliers);
        setSelected((s) => (s && r.suppliers.some((x) => x.id === s) ? s : (r.suppliers[0]?.id ?? 'new')));
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  const replace = (s: Supplier) => setSuppliers((list) => list && list.map((x) => (x.id === s.id ? s : x)));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>المورّدين</h1>
          <p>المحلات والتجار اللي بنشتري منهم</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={() => setSelected('new')}><Icon name="plus" />ضيف مورّد</button>
        </div>
      </div>
      {loadError && <NoticeBox notice={{ kind: 'bad', text: loadError }} />}
      {suppliers && (
        <div className="split list-first">
          <aside className="stack tight">
            {suppliers.map((s) => (
              <button key={s.id} type="button" className={`prow${s.id === selected ? ' selected' : ''}${s.active ? '' : ' dim'}`} onClick={() => setSelected(s.id)} aria-pressed={s.id === selected}>
                <span className="avatar" style={{ width: 48, height: 48, fontSize: 15 }}>{supplierInitials(s.name)}</span>
                <span className="info">
                  <span className="name">{s.name}</span>
                  <br />
                  <span className="meta">{listMeta(s)}</span>
                </span>
                {s.active ? <Icon name="chev" size={18} /> : <span className="badge b-out">موقوف</span>}
              </button>
            ))}
            <div className="empty small">بتشتري من حد جديد؟ دوس "ضيف مورّد"، أو ضيفه وانت بتسجل الشراء.</div>
          </aside>
          {selected === 'new' ? (
            <SupplierEditor
              onSaved={(s) => {
                setSuppliers((list) => [...(list ?? []), s]);
                setSelected(s.id);
              }}
            />
          ) : selected ? (
            <SupplierPage key={selected} id={selected} onChange={replace} />
          ) : null}
        </div>
      )}
    </>
  );
}

function SupplierPage({ id, onChange }: { id: string; onChange: (s: Supplier) => void }) {
  const [detail, setDetail] = useState<SupplierDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api<SupplierDetail>(`/api/suppliers/${id}`).then(setDetail, (err: unknown) => setLoadError(errorText(err)));
  useEffect(() => {
    void load();
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!detail) return null;
  const s = detail.supplier;

  async function setActive(active: boolean) {
    if (!active && !window.confirm(`توقف "${s.name}"؟ مش هيظهر في الشراء الجديد، وكل مشترياته وأسعاره هتفضل متسجلة.`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<{ supplier: Supplier }>(`/api/suppliers/${id}`, { method: 'PATCH', body: { active } });
      onChange(r.supplier);
      setDetail((d) => d && { ...d, supplier: r.supplier });
      setNotice({ kind: 'ok', text: active ? 'المورّد رجع يشتغل.' : 'المورّد اتوقف.' });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  if (editing) {
    return (
      <SupplierEditor
        supplier={s}
        onCancel={() => setEditing(false)}
        onSaved={(updated) => {
          onChange(updated);
          setDetail((d) => d && { ...d, supplier: updated });
          setEditing(false);
        }}
      />
    );
  }

  return (
    <section className="stack">
      <div className="card">
        <div className="row between">
          <div className="row">
            <span className="avatar" style={{ width: 56, height: 56, fontSize: 17 }}>{supplierInitials(s.name)}</span>
            <div>
              <h2>{s.name}</h2>
              <p className="small muted">مورّد{s.area && ` · ${s.area}`}{!s.active && ' · موقوف'}</p>
            </div>
          </div>
          <button className="btn btn-outline btn-sm" type="button" onClick={() => setEditing(true)}><Icon name="edit" size={18} />عدّل البيانات</button>
        </div>
        <div style={{ marginTop: 10 }}>
          <div className="kv"><span className="k">المنطقة</span><Value text={s.area} /></div>
          <div className="kv"><span className="k">التليفون</span><Value text={s.phone} ltr /></div>
          <div className="kv"><span className="k">ملاحظات</span><Value text={s.notes} /></div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => void setActive(!s.active)}>
            {s.active ? 'وقّف المورّد ده' : 'رجّعه يشتغل'}
          </button>
          <span className="small muted">{s.active ? 'المورّد الموقوف مش بيظهر في الشراء الجديد، وتاريخه بيفضل.' : 'موقوف: مش بيظهر في الشراء الجديد.'}</span>
        </div>
        {notice && <div style={{ marginTop: 10 }}><NoticeBox notice={notice} /></div>}
      </div>

      <div className="grid g3">
        <div className="card stat"><div className="label">مرات الشراء</div><div className="value" style={{ fontSize: 22 }}>{times(s.purchaseCount)}</div></div>
        <div className="card stat"><div className="label">اشترينا منه في {monthName.format(new Date())}</div><div className="value">{formatAmount(detail.monthTotal)} <span className="unit">ج.م.</span></div></div>
        <div className="card stat">
          <div className="label">آخر شراء</div>
          {detail.lastPurchase ? (
            <>
              <div className="value" style={{ fontSize: 22 }}>{dayMonth(detail.lastPurchase.at)}</div>
              <div className="sub"><a href={`/purchases/${detail.lastPurchase.id}`} style={{ textDecoration: 'none' }} className="ltr">{purchaseNumber(detail.lastPurchase.number)}</a></div>
            </>
          ) : (
            <div className="value" style={{ fontSize: 18 }}>لسه</div>
          )}
        </div>
      </div>

      <section className="card">
        <div className="card-head"><h2>المنتجات اللي بنجيبها منه</h2><span className="small muted">آخر سعر عنده</span></div>
        {detail.products.length === 0 ? (
          <div className="empty small">لسه مفيش منتجات من المورّد ده.</div>
        ) : (
          <div className="table-wrap">
            <table className="t rt">
              <thead><tr><th>المنتج</th><th className="n">آخر سعر</th><th>إمتى</th><th>مقارنة بمورّد تاني</th></tr></thead>
              <tbody>
                {detail.products.map((p) => (
                  <tr key={p.productId}>
                    <td className="main">
                      <span className="cell-prod">
                        <span className="thumb">{thumbText(p.name)}</span>
                        <span>
                          <a className="rowlink" href={`/products/${p.productId}/history`}>{p.name}</a>
                          {p.altName && <><br /><span className="small muted" style={{ fontWeight: 400 }}>{p.altName}</span></>}
                        </span>
                      </span>
                    </td>
                    <td data-label="آخر سعر" className="n bold">{formatMoney(p.price)}</td>
                    <td data-label="إمتى">
                      {dayMonth(p.at)} · {p.source === 'opening' ? 'من الدفتر' : <a className="ltr" href={`/purchases/${p.purchaseId}`}>{purchaseNumber(p.purchaseNumber!)}</a>}
                    </td>
                    <td data-label="مقارنة"><Comparison row={p} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="alert a-info" style={{ marginTop: 12 }}>
          <Icon name="trend" size={18} />
          <span>كل ما سعر منتج يتغير عند أي مورّد بيتسجل في تاريخ الأسعار، عشان تعرف مين أرخص قبل ما تشتري.</span>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>المشتريات منه</h2></div>
        {detail.purchases.length === 0 ? (
          <div className="empty small">لسه مفيش مشتريات من المورّد ده على السيستم.</div>
        ) : (
          detail.purchases.map((p) => (
            <a className="tl-item" key={p.id} href={`/purchases/${p.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="tl-dot buy"><Icon name="box" size={18} /></span>
              <div style={{ flex: 1 }}>
                <div className="bold"><span className="ltr">{purchaseNumber(p.number)}</span> · {dayMonth(p.at)} {p.cancelled && <span className="badge b-out">اتلغى</span>}</div>
                <div className="small muted">{[...p.lines.map((l) => `${l.name} × ${l.qty}`), pieces(p.pieces), PAID_FROM_LABELS[p.paidFrom]].join(' · ')}</div>
              </div>
              <div className="bold tnum" style={p.cancelled ? { textDecoration: 'line-through' } : undefined}>{formatMoney(p.total)}</div>
            </a>
          ))
        )}
      </section>
    </section>
  );
}

function Value({ text, ltr = false }: { text: string | null; ltr?: boolean }) {
  if (!text) return <span className="v muted" style={{ fontWeight: 400 }}>مش متسجل</span>;
  return <span className={`v${ltr ? ' ltr' : ''}`} style={{ whiteSpace: 'normal' }}>{text}</span>;
}

function Comparison({ row }: { row: SupplierDetail['products'][number] }) {
  const o = row.other;
  if (!o) {
    return (
      <span>
        <span className="badge b-info">مفيش مورّد تاني</span> <span className="small muted">نفس السعر من {dayMonth(row.sameSince)}</span>
      </span>
    );
  }
  const diff = row.price - o.price;
  const badge = diff > 0 ? <span className="badge b-low">أغلى بـ {formatAmount(diff)}</span> : diff < 0 ? <span className="badge b-ok">أرخص بـ {formatAmount(-diff)}</span> : <span className="badge b-info">نفس السعر</span>;
  return (
    <span>
      {badge} <span className="small muted">{o.supplierName} {formatAmount(o.price)}{o.source === 'opening' ? ' (من الدفتر)' : ''}</span>
    </span>
  );
}

/** New supplier, or edit one (owner): name required; area, phone, notes optional. */
function SupplierEditor({ supplier, onSaved, onCancel }: { supplier?: Supplier; onSaved: (s: Supplier) => void; onCancel?: () => void }) {
  const [name, setName] = useState(supplier?.name ?? '');
  const [area, setArea] = useState(supplier?.area ?? '');
  const [phone, setPhone] = useState(supplier?.phone ?? '');
  const [notes, setNotes] = useState(supplier?.notes ?? '');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const body = { name, area, phone, notes };
      const r = supplier
        ? await api<{ supplier: Supplier }>(`/api/suppliers/${supplier.id}`, { method: 'PATCH', body })
        : await api<{ supplier: Supplier }>('/api/suppliers', { method: 'POST', body });
      onSaved(r.supplier);
      return;
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h2>{supplier ? `تعديل ${supplier.name}` : 'مورّد جديد'}</h2>
      <div className="field">
        <label htmlFor="s-name">الاسم</label>
        <input className="input" id="s-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required placeholder="مثلاً: النيل للإلكترونيات" />
      </div>
      <div className="field">
        <label htmlFor="s-area">المنطقة <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span></label>
        <input className="input" id="s-area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="مثلاً: العتبة" />
      </div>
      <div className="field">
        <label htmlFor="s-phone">التليفون <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span></label>
        <input className="input" id="s-phone" inputMode="tel" dir="ltr" style={{ textAlign: 'right' }} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="s-notes">ملاحظات <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span></label>
        <textarea className="input" id="s-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="بنجيب منه إيه، مواعيده…" />
      </div>
      <NoticeBox notice={notice} />
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={busy}>{supplier ? 'احفظ التعديل' : 'ضيف المورّد'}</button>
        {onCancel && <button className="btn btn-ghost" type="button" onClick={onCancel}>إلغاء</button>}
      </div>
    </form>
  );
}
