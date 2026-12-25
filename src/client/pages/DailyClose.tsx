// mockups/daily-close.html — what should be in the drawer (opening float + cash sales − refunds − money taken
// out for purchases), the count (typed, or by banknotes), the reason when it differs, the float left for
// tomorrow and what to hand over. The very first close asks for the opening float (decision 1). A close is
// never edited (decision 19); if someone else closed the day first, their close is shown (decision 20).
// Block 04b decision 4: before closing, this device's unsent sales are sent; any left are named (count and total)
// and the close may still go ahead.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { salesCount } from '../../shared/plural.ts';
import { CLOSE_REASON_MAX, shiftDay, type DailyClosePreview, type DailyCloseView, type DrawerNumbers } from '../../shared/sales.ts';
import { api, ApiError } from '../api.ts';
import { getStatus, readOutbox } from '../device.ts';
import { Icon } from '../Icon.tsx';
import { recordTotal } from '../offline.ts';
import { syncNow } from '../sync.ts';
import { errorText, NoticeBox, timeWhen, type Notice } from '../ui.tsx';

const NOTES = [200, 100, 50, 20, 10, 5, 1] as const; // Egyptian banknotes, pounds

const dayTitle = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayText = (day: string) => dayTitle.format(new Date(`${day}T00:00:00Z`));

/** After the day's name: yesterday, or an older day nobody closed (owner decision E17). */
const dayNote = (p: DailyClosePreview) =>
  p.day === p.today ? '' : p.day === shiftDay(p.today, -1) ? ' (امبارح)' : ' (اليوم ده ماتقفلش)';

/** Piasters as typed pounds: 50000 → "500". */
const poundsText = (piasters: number) => (piasters % 100 === 0 ? String(piasters / 100) : (piasters / 100).toFixed(2));

export function DailyClose() {
  const [preview, setPreview] = useState<DailyClosePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [openingFloat, setOpeningFloat] = useState('');
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState<Record<number, number>>({});
  const [reason, setReason] = useState('');
  const [floatLeft, setFloatLeft] = useState<string | null>(null); // null: follows the opening float
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    setNotice(null);
    setOpeningFloat('');
    setCounted('');
    setNotes({});
    setReason('');
    setFloatLeft(null);
    api<DailyClosePreview>('/api/daily-close').then(setPreview, (err: unknown) => setLoadError(errorText(err)));
  }
  useEffect(load, []);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!preview) return null;

  const head = (
    <div className="page-head">
      <div>
        <h1>قفل اليوم</h1>
        <p>{dayText(preview.day)}{dayNote(preview)} · اعدّ الدرج وقارن باللي المفروض يكون فيه</p>
      </div>
    </div>
  );
  // After closing an earlier day (one that was skipped, or yesterday), go on to the next one.
  const onNext = preview.day < preview.today ? load : undefined;
  if (preview.close) return <>{head}<SavedClose close={preview.close} notice={notice} onNext={onNext} /></>;
  if (preview.blocked) return <>{head}<NoticeBox notice={{ kind: 'bad', text: preview.blocked }} /></>;

  const n = preview.numbers;
  const firstClose = n.openingFloat === null;
  const typedFloat = firstClose ? (openingFloat.trim() ? parsePounds(openingFloat) : null) : n.openingFloat;
  const expected = typedFloat === null ? null : typedFloat + n.cashSales - n.cashRefunds - n.cashOut;
  const countedValue = counted.trim() ? parsePounds(counted) : null;
  const diff = expected !== null && countedValue !== null ? countedValue - expected : null;
  const floatText = floatLeft ?? (typedFloat !== null ? poundsText(typedFloat) : '');
  const floatValue = floatText.trim() ? parsePounds(floatText) : null;
  const handOver = countedValue !== null && floatValue !== null ? countedValue - floatValue : null;

  function setNote(note: number, value: number) {
    const next = { ...notes, [note]: Math.max(0, value) };
    setNotes(next);
    setCounted(String(NOTES.reduce((sum, x) => sum + x * (next[x] ?? 0), 0)));
  }

  async function close() {
    setNotice(null);
    if (firstClose && typedFloat === null) return setNotice({ kind: 'bad', text: 'اكتب الفكة اللي كانت في الدرج أول اليوم.' });
    if (countedValue === null) return setNotice({ kind: 'bad', text: 'اكتب عدّيت كام في الدرج، بالأرقام.' });
    if (floatValue === null) return setNotice({ kind: 'bad', text: 'اكتب الفكة اللي هتسيبها لبكرة، بالأرقام.' });
    if (floatValue > countedValue) return setNotice({ kind: 'bad', text: 'الفكة اللي هتسيبها أكتر من اللي في الدرج.' });
    if (diff !== 0 && !reason.trim()) return setNotice({ kind: 'bad', text: 'اكتب سبب الفرق.' });

    // Send this device's unsent sales first; if some went, the numbers moved: show them before closing.
    const before = readOutbox().length;
    if (before > 0) {
      setBusy(true);
      if (getStatus().online) await syncNow();
      setBusy(false);
      const left = readOutbox();
      if (left.length < before) {
        const fresh = await api<DailyClosePreview>(`/api/daily-close?day=${preview!.day}`).catch(() => null);
        if (fresh) setPreview({ ...preview!, numbers: fresh.numbers });
        return setNotice({ kind: 'bad', text: 'اتبعتت بيعات كانت على الجهاز ده، والأرقام اتحدّثت. راجعها واقفل تاني.' });
      }
      if (left.length > 0) {
        const total = left.reduce((sum, r) => sum + recordTotal(r), 0);
        if (!window.confirm(`فيه ${salesCount(left.length)} على الجهاز ده لسه متبعتتش (${formatMoney(total)}). مش هتدخل في حساب القفل ده. تقفل برضه؟`)) return;
      }
    }
    if (!window.confirm(`تقفل يوم ${dayText(preview!.day)}؟ القفل مش بيتعدّل بعد كده.`)) return;
    setBusy(true);
    try {
      const r = await api<{ close: DailyCloseView }>('/api/daily-close', {
        method: 'POST',
        body: { day: preview!.day, counted: countedValue, floatLeft: floatValue, reason: reason.trim() || undefined, openingFloat: firstClose ? typedFloat : undefined },
      });
      setNotice({ kind: 'ok', text: 'تمام! اليوم اتقفل.' });
      setPreview({ ...preview!, close: r.close });
    } catch (err) {
      if (err instanceof ApiError && err.data.close) {
        setPreview({ ...preview!, close: err.data.close as DailyCloseView }); // someone closed it first
        setNotice({ kind: 'bad', text: err.message });
      } else {
        if (err instanceof ApiError && err.data.numbers) setPreview({ ...preview!, numbers: err.data.numbers as DrawerNumbers }); // e.g. a sale arrived meanwhile
        setNotice({ kind: 'bad', text: errorText(err) });
      }
    }
    setBusy(false);
  }

  return (
    <>
      {head}
      <div className="split">
        <div className="stack">
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>المفروض في الدرج</h2>
            {firstClose ? (
              <div className="field" style={{ margin: '8px 0' }}>
                <label htmlFor="opening">الفكة أول اليوم</label>
                <div className="with-unit">
                  <input className="input tnum" id="opening" inputMode="decimal" value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} />
                  <span className="unit">ج.م.</span>
                </div>
                <span className="hint">ده أول قفل على السيستم: اكتب الفكة اللي كانت في الدرج الصبح. بعد كده بتيجي لوحدها من القفل اللي قبله.</span>
              </div>
            ) : (
              <div className="kv"><span className="k">الفكة أول اليوم</span><span className="v">{formatMoney(n.openingFloat!)}</span></div>
            )}
            <div className="kv">
              <span className="k">مبيعات كاش <span className="small">({n.saleCount === 0 ? 'مفيش بيعات' : salesCount(n.saleCount)})</span></span>
              <span className="v" style={{ color: 'var(--ok)' }}>+ {formatMoney(n.cashSales)}</span>
            </div>
            <div className="kv"><span className="k">مرتجعات اتدفعت من الدرج</span><span className="v">− {formatMoney(n.cashRefunds)}</span></div>
            <div className="kv"><span className="k">فلوس طلعت من الدرج <span className="small">(شراء ودفع لمورّدين)</span></span><span className="v">− {formatMoney(n.cashOut)}</span></div>
            <div className="kv total"><span className="k">المفروض يكون</span><span className="v">{expected === null ? '—' : formatMoney(expected)}</span></div>
          </section>
          <details className="card">
            <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 17, fontFamily: 'var(--display)' }}>
              عدّ بالفئات <span className="small muted" style={{ fontFamily: 'var(--font)', fontWeight: 400 }}>(اختياري، أسهل)</span>
            </summary>
            <div className="grid" style={{ marginTop: 14, gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))' }}>
              {NOTES.map((note) => (
                <div className="row between" style={{ flexWrap: 'nowrap' }} key={note}>
                  <span className="bold">{note} جنيه</span>
                  <span className="stepper">
                    <button type="button" aria-label="أقل" onClick={() => setNote(note, (notes[note] ?? 0) - 1)}><Icon name="minus" size={18} /></button>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={notes[note] ?? 0}
                      onChange={(e) => setNote(note, /^\d+$/.test(e.target.value) ? Number(e.target.value) : 0)}
                      aria-label={`عدد ورق ${note} جنيه`}
                    />
                    <button type="button" aria-label="أكتر" onClick={() => setNote(note, (notes[note] ?? 0) + 1)}><Icon name="plus" size={18} /></button>
                  </span>
                </div>
              ))}
            </div>
          </details>
        </div>

        <aside className="card stack">
          <div className="field">
            <label htmlFor="counted">عدّيت كام في الدرج؟</label>
            <div className="with-unit">
              <input className="input tnum" id="counted" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} style={{ fontSize: 22, fontWeight: 700, minHeight: 56 }} />
              <span className="unit">ج.م.</span>
            </div>
            {counted.trim() && countedValue === null && <span className="hint" style={{ color: 'var(--bad)' }}>اكتب المبلغ بالأرقام.</span>}
          </div>
          {diff === 0 && <div className="alert a-ok"><Icon name="check" size={18} /><span><b>مظبوط!</b> الدرج زي ما المفروض بالظبط.</span></div>}
          {diff !== null && diff !== 0 && (
            <div className="alert a-warn">
              <Icon name="alert" size={18} />
              <span><b>فيه {diff > 0 ? 'زيادة' : 'عجز'} {formatAmount(Math.abs(diff))} ج.م.</b> مش مشكلة، اكتب السبب وهيوصل لصاحب المحل.</span>
            </div>
          )}
          {diff !== null && diff !== 0 && (
            <div className="field">
              <label htmlFor="reason">إيه سبب الفرق؟</label>
              <textarea className="input" id="reason" rows={2} maxLength={CLOSE_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: ادّيت زبون باقي غلط" />
            </div>
          )}
          <div className="divider" />
          <div className="field">
            <label htmlFor="float">هتسيب فكة لبكرة</label>
            <div className="with-unit">
              <input className="input tnum" id="float" inputMode="decimal" value={floatText} onChange={(e) => setFloatLeft(e.target.value)} />
              <span className="unit">ج.م.</span>
            </div>
          </div>
          <div className="kv"><span className="k">هتسلّم لصاحب المحل</span><span className="v">{handOver === null ? '—' : formatMoney(Math.max(0, handOver))}</span></div>
          <NoticeBox notice={notice} />
          <button className="btn btn-primary btn-lg btn-block" type="button" disabled={busy} onClick={() => void close()}>
            <Icon name="lock" />
            {busy ? 'بنقفل…' : 'اقفل اليوم'}
          </button>
          <p className="small muted">بعد القفل، أرقام اليوم ده بتتقفل. أي غلط بيتشرح في سبب القفل اللي بعده.</p>
        </aside>
      </div>
    </>
  );
}

function SavedClose({ close, notice, onNext }: { close: DailyCloseView; notice: Notice; onNext?: () => void }) {
  return (
    <div className="stack">
      <NoticeBox notice={notice} />
      <section className="card">
        <div className="card-head">
          <h2>اليوم ده اتقفل</h2>
          <span className="badge b-ok"><Icon name="lock" size={14} /> مقفول</span>
        </div>
        <div className="kv"><span className="k">الفكة أول اليوم</span><span className="v">{formatMoney(close.openingFloat)}</span></div>
        <div className="kv"><span className="k">مبيعات كاش</span><span className="v" style={{ color: 'var(--ok)' }}>+ {formatMoney(close.cashSales)}</span></div>
        <div className="kv"><span className="k">مرتجعات اتدفعت من الدرج</span><span className="v">− {formatMoney(close.cashRefunds)}</span></div>
        <div className="kv"><span className="k">فلوس طلعت من الدرج</span><span className="v">− {formatMoney(close.cashOut)}</span></div>
        <div className="kv"><span className="k">المفروض يكون</span><span className="v">{formatMoney(close.expected)}</span></div>
        <div className="kv"><span className="k">اتعدّ</span><span className="v">{formatMoney(close.counted)}</span></div>
        <div className="kv">
          <span className="k">الفرق</span>
          <span className="v">{close.difference === 0 ? 'مظبوط' : `${close.difference > 0 ? 'زيادة' : 'عجز'} ${formatMoney(Math.abs(close.difference))}`}</span>
        </div>
        {close.reason && <div className="kv"><span className="k">السبب</span><span className="v">{close.reason}</span></div>}
        <div className="kv"><span className="k">فكة لبكرة</span><span className="v">{formatMoney(close.floatLeft)}</span></div>
        <div className="kv total"><span className="k">اتسلّم لصاحب المحل</span><span className="v">{formatMoney(close.handOver)}</span></div>
        <p className="small muted" style={{ marginTop: 8 }}>قفله {close.closedByName} · {timeWhen(close.closedAt)}</p>
      </section>
      {onNext && <button type="button" className="btn btn-primary btn-block" onClick={onNext}>اقفل اليوم اللي بعده</button>}
      <a className="btn btn-outline btn-block" href="/">الرئيسية</a>
    </div>
  );
}
