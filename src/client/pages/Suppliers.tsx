// mockups/suppliers.html — owner only (decision 12): the shops and traders we buy from. Add, edit,
// deactivate / reactivate (never deleted). Each supplier: purchases count, this month, last purchase, the
// products we buy from them with their last price compared with another supplier, and their purchases.
// The link to the operations history (history.html) arrives with block 05.
// Owner adjustments 2026-12-23: what we still owe each supplier ("لسه علينا له", or a credit "لينا عنده"),
// overdue rests marked on the list, each purchase's paid / rest / due day, payments, and "دفعنا له".
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { pieces, times } from '../../shared/plural.ts';
import { thumbText } from '../../shared/products.ts';
import { purchaseNumber } from '../../shared/stock.ts';
import { cairoToday, PAID_FROM_LABELS, PAYMENT_NOTE_MAX, type PaidFrom, type Supplier, type SupplierDetail } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { dayMonth, errorText, newId, NoticeBox, supplierInitials, type Notice } from '../ui.tsx';

/** "لسه علينا 1,500 ج.م." / "لينا عنده 200 ج.م." / "خالصين". */
function balanceText(balance: number): string {
  if (balance > 0) return `لسه علينا ${formatMoney(balance)}`;
  if (balance < 0) return `لينا عنده ${formatMoney(-balance)}`;
  return 'خالصين';
}

const monthName = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', timeZone: 'Africa/Cairo' });

function listMeta(s: Supplier): string {
  const parts = [s.area];
  if (s.purchaseCount) parts.push(times(s.purchaseCount), `آخر شراء ${dayMonth(s.lastPurchaseOn!)}`);
  else parts.push('مفيش مشتريات لسه');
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
                <span className="end">
                  {s.balance !== 0 && <span className="small bold" style={s.balance > 0 ? { color: 'var(--tomato-d)' } : { color: 'var(--ok)' }}>{balanceText(s.balance)}</span>}
                  {s.overdue && <span className="badge b-out">فات ميعاده</span>}
                  {!s.active && <span className="badge b-out">موقوف</span>}
                </span>
                {s.active && <Icon name="chev" size={18} />}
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

  const load = () =>
    api<SupplierDetail>(`/api/suppliers/${id}`).then(
      (d) => {
        setDetail(d);
        onChange(d.supplier); // the list's balance too
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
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

      <div className="card stat" style={detail.supplier.overdue ? { borderColor: 'var(--tomato)' } : undefined}>
        <div className="label">{s.balance < 0 ? 'لينا عنده' : 'لسه علينا له'}</div>
        <div className="value" style={s.balance > 0 ? { color: 'var(--tomato-d)' } : undefined}>
          {formatAmount(Math.abs(s.balance))} <span className="unit">ج.م.</span>
        </div>
        <div className="sub">
          {s.balance === 0 ? 'خالصين: مفيش فلوس علينا ولا لينا.' : s.balance < 0 ? 'دفعنا أكتر من اللي علينا (أو شراء مدفوع اتلغى): بيتخصم من اللي جاي.' : 'إجمالي المشتريات − اللي دفعناه.'}
          {s.overdue && <> <span className="badge b-out">فيه باقي فات ميعاده</span></>}
        </div>
      </div>
      <PaymentForm supplier={s} onSaved={() => void load()} />

      <div className="grid g3">
        <div className="card stat"><div className="label">مرات الشراء</div><div className="value" style={{ fontSize: 22 }}>{times(s.purchaseCount)}</div></div>
        <div className="card stat"><div className="label">اشترينا منه في {monthName.format(new Date())}</div><div className="value">{formatAmount(detail.monthTotal)} <span className="unit">ج.م.</span></div></div>
        <div className="card stat">
          <div className="label">آخر شراء</div>
          {detail.lastPurchase ? (
            <>
              <div className="value" style={{ fontSize: 22 }}>{dayMonth(detail.lastPurchase.purchasedOn)}</div>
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
                      {dayMonth(p.at)} · {p.source === 'opening' ? 'رصيد افتتاحي' : <a className="ltr" href={`/purchases/${p.purchaseId}`}>{purchaseNumber(p.purchaseNumber!)}</a>}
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
          detail.purchases.map((p) => {
            const rest = p.total - p.paidNow;
            const late = !p.cancelled && rest > 0 && p.dueOn !== null && p.dueOn < cairoToday();
            return (
              <a className="tl-item" key={p.id} href={`/purchases/${p.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                <span className="tl-dot buy"><Icon name="box" size={18} /></span>
                <div style={{ flex: 1 }}>
                  <div className="bold"><span className="ltr">{purchaseNumber(p.number)}</span> · {dayMonth(p.purchasedOn)} {p.cancelled && <span className="badge b-out">اتلغى</span>}</div>
                  <div className="small muted">{[...p.lines.map((l) => `${l.name} × ${l.qty}`), pieces(p.pieces), PAID_FROM_LABELS[p.paidFrom]].join(' · ')}</div>
                  <div className="small">
                    {rest === 0 ? (
                      <span className="muted">مدفوع كله</span>
                    ) : (
                      <>
                        دفعنا {formatAmount(p.paidNow)}
                        {p.cancelled ? <span className="muted"> (فاضل رصيد لينا)</span> : <> · الباقي <b>{formatAmount(rest)}</b>{p.dueOn && ` · لحد ${dayMonth(p.dueOn)}`}</>}
                        {late && <> <span className="badge b-out">فات ميعاده</span></>}
                      </>
                    )}
                  </div>
                </div>
                <div className="bold tnum" style={p.cancelled ? { textDecoration: 'line-through' } : undefined}>{formatMoney(p.total)}</div>
              </a>
            );
          })
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2>دفعنا له بعدين</h2></div>
        {detail.payments.length === 0 ? (
          <div className="empty small">لسه مفيش دفعات بعد الشراء.</div>
        ) : (
          detail.payments.map((p) => (
            <div className="tl-item" key={p.id}>
              <span className="tl-dot sale"><Icon name="cash" size={18} /></span>
              <div style={{ flex: 1 }}>
                <div className="bold">{dayMonth(p.paidOn)} · {PAID_FROM_LABELS[p.paidFrom]}</div>
                <div className="small muted">{[p.note, p.createdByName].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="bold tnum">{formatMoney(p.amount)}</div>
            </div>
          ))
        )}
        <p className="small muted" style={{ marginTop: 8 }}>الدفعة بتتخصم من إجمالي اللي علينا للمورّد، مش من شراء واحد.</p>
      </section>
    </section>
  );
}

/** "دفعنا له": money paid later, against the whole balance. From the drawer counts in today's close. */
function PaymentForm({ supplier, onSaved }: { supplier: Supplier; onSaved: () => void }) {
  const today = cairoToday();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [paidFrom, setPaidFrom] = useState<PaidFrom>('outside');
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const id = useRef(newId()); // kept until saved: a retry or a double tap saves once
  const value = parsePounds(amount);
  const pastDated = paidOn < today;
  const credit = value !== null && value > supplier.balance ? value - Math.max(supplier.balance, 0) : 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setNotice(null);
    if (value === null || value <= 0) return setNotice({ kind: 'bad', text: 'اكتب دفعنا كام، بالأرقام (أكبر من صفر).' });
    if (paidOn > today) return setNotice({ kind: 'bad', text: 'التاريخ ده لسه مجاش.' });
    setBusy(true);
    try {
      await api(`/api/suppliers/${supplier.id}/payments`, {
        method: 'POST',
        body: { id: id.current, amount: value, paidOn: paidOn === today ? undefined : paidOn, paidFrom: pastDated ? 'outside' : paidFrom, note },
      });
      id.current = newId();
      setAmount('');
      setNote('');
      setPaidOn(today);
      setOpen(false);
      setNotice({ kind: 'ok', text: `اتسجل: دفعنا ${formatMoney(value)} لـ${supplier.name}.` });
      onSaved();
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  if (!open) {
    return (
      <div className="stack tight">
        <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}><Icon name="cash" />دفعنا له</button>
        <NoticeBox notice={notice} />
      </div>
    );
  }

  return (
    <form className="card stack tight" onSubmit={submit}>
      <h2>دفعنا لـ{supplier.name}</h2>
      <div className="grid g2">
        <div className="field">
          <label htmlFor="pay-amount">دفعنا كام؟</label>
          <div className="with-unit">
            <input className="input tnum" id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus required />
            <span className="unit">ج.م.</span>
          </div>
          {supplier.balance > 0 && (
            <button className="btn btn-ghost btn-sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => setAmount(String(supplier.balance / 100))}>
              كل اللي علينا ({formatAmount(supplier.balance)})
            </button>
          )}
        </div>
        <div className="field">
          <label htmlFor="pay-day">إمتى؟</label>
          <input className="input" id="pay-day" type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value || today)} />
        </div>
      </div>
      {pastDated ? (
        <div className="alert a-info"><Icon name="info" size={18} /><span>دفعة بتاريخ قديم بتتسجل <b>{PAID_FROM_LABELS.outside}</b>، ومش بتتخصم من درج النهارده.</span></div>
      ) : (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack tight">
          <legend className="label" style={{ marginBottom: 8 }}>الفلوس اتدفعت منين؟</legend>
          <div className="grid g2">
            <label className="choice">
              <input type="radio" name="pay-from" checked={paidFrom === 'outside'} onChange={() => setPaidFrom('outside')} />
              <span>{PAID_FROM_LABELS.outside}<small>صاحب المحل دفع من جيبه</small></span>
            </label>
            <label className="choice">
              <input type="radio" name="pay-from" checked={paidFrom === 'drawer'} onChange={() => setPaidFrom('drawer')} />
              <span>{PAID_FROM_LABELS.drawer}<small>هتتخصم في قفل النهارده</small></span>
            </label>
          </div>
        </fieldset>
      )}
      <div className="field">
        <label htmlFor="pay-note">ملاحظة <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span></label>
        <input className="input" id="pay-note" maxLength={PAYMENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {credit > 0 && (
        <div className="alert a-warn"><Icon name="alert" size={18} /><span>ده أكتر من اللي علينا. الزيادة ({formatMoney(credit)}) هتبقى رصيد لينا عنده.</span></div>
      )}
      <NoticeBox notice={notice} />
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'بنسجّل…' : 'سجّل الدفعة'}</button>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setOpen(false)}>إلغاء</button>
      </div>
    </form>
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
      {badge} <span className="small muted">{o.supplierName} {formatAmount(o.price)}{o.source === 'opening' ? ' (رصيد افتتاحي)' : ''}</span>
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
