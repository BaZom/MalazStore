// mockups/employees.html — owner only: accounts, permissions, password reset, deactivate (never delete).
import { useEffect, useState, type FormEvent } from 'react';
import { MIN_PASSWORD_LENGTH, passwordProblem, PERMISSIONS, type Employee, type Permission, type Permissions } from '../../shared/permissions.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { firstName, initials } from '../names.ts';
import { errorText, NoticeBox, type Notice } from '../ui.tsx';

const LABELS: Record<Permission, [string, string]> = {
  sell: ['يسجّل بيع', 'يبيع ويحدد السعر مع الزبون'],
  dailyClose: ['يقفل اليوم', 'يعدّ الدرج آخر اليوم'],
  purchase: ['يسجّل شراء', 'يدخّل بضاعة جديدة'],
  addProducts: ['يضيف منتجات', 'يعمل منتج جديد في الكتالوج'],
  return: ['يسجّل مرتجع', 'يرجّع فلوس لزبون'],
  stockCount: ['يعمل جرد', 'يعدّ البضاعة ويسجل الفرق'],
  viewCosts: ['يشوف أسعار الشراء والمكسب', 'مقفولة لكل الموظفين في الأول'],
};

// Same defaults as the database: sell and daily close on, the rest off.
const DEFAULT_PERMISSIONS: Permissions = { sell: true, dailyClose: true, purchase: false, addProducts: false, return: false, stockCount: false, viewCosts: false };

const PASSWORD_HINT = `${MIN_PASSWORD_LENGTH} حروف أو أرقام على الأقل.`;

export function Employees() {
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null); // employee id, or 'new'

  useEffect(() => {
    api<{ employees: Employee[] }>('/api/employees').then(
      ({ employees }) => {
        setEmployees(employees);
        setSelected(employees[0]?.id ?? 'new');
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  const replace = (e: Employee) => setEmployees((list) => list && list.map((x) => (x.id === e.id ? e : x)));
  const current = employees?.find((e) => e.id === selected);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الموظفين</h1>
          <p>مين يدخل السيستم، وكل واحد يقدر يعمل إيه</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={() => setSelected('new')}>
            <Icon name="plus" />
            ضيف موظف
          </button>
        </div>
      </div>

      <MyPassword />

      {loadError && <NoticeBox notice={{ kind: 'bad', text: loadError }} />}

      {employees && (
        <div className="split list-first">
          <aside className="stack tight">
            {employees.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`prow${e.id === selected ? ' selected' : ''}${e.active ? '' : ' dim'}`}
                onClick={() => setSelected(e.id)}
                aria-pressed={e.id === selected}
              >
                <span className="avatar" style={{ width: 48, height: 48 }}>{initials(e.displayName)}</span>
                <span className="info">
                  <span className="name">{e.displayName}</span>
                  <br />
                  <span className="meta ltr">{e.username}</span>
                </span>
                {e.active ? <span className="badge b-ok">شغّال</span> : <span className="badge b-out">موقوف</span>}
              </button>
            ))}
            <div className="empty small">عايز تضيف حد من العيلة؟ دوس "ضيف موظف" واعمله اسم مستخدم وباسورد.</div>
          </aside>

          {selected === 'new' ? (
            <NewEmployee
              onCreated={(e) => {
                setEmployees((list) => [...(list ?? []), e]);
                setSelected(e.id);
              }}
            />
          ) : current ? (
            <EmployeeCard key={current.id} employee={current} onChange={replace} />
          ) : null}
        </div>
      )}
    </>
  );
}

/**
 * "حسابي" (owner, 2026-12-26): the owner changes their own password — the current one, then the new one twice.
 * This device stays logged in; the owner's other devices must log in again. A forgotten owner password is reset on
 * the server (npm run user:reset-password -- owner).
 */
function MyPassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setOpen(false);
    setCurrent('');
    setPassword('');
    setAgain('');
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setNotice({ kind: 'bad', text: problem });
    if (password !== again) return setNotice({ kind: 'bad', text: 'الباسورد الجديد مش زي اللي كتبته تاني. اكتبه تاني بالظبط.' });
    setBusy(true);
    setNotice(null);
    try {
      await api('/api/me/password', { method: 'POST', body: { current, password } });
      close();
      setNotice({ kind: 'ok', text: 'الباسورد بتاعك اتغيّر. الجهاز ده لسه داخل، وأي موبايل أو كمبيوتر تاني هيحتاج يدخل بالباسورد الجديد.' });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  return (
    <section className="card" style={{ marginBottom: 16 }} aria-label="حسابي">
      <div className="row between">
        <div className="row">
          <span className="avatar" style={{ width: 48, height: 48 }}><Icon name="lock" size={20} /></span>
          <div>
            <h2>حسابي</h2>
            <p className="small muted">صاحب المحل · الباسورد بتاعك</p>
          </div>
        </div>
        {!open && (
          <button className="btn btn-outline btn-sm" type="button" onClick={() => { setOpen(true); setNotice(null); }}>
            <Icon name="lock" size={18} />
            غيّر الباسورد بتاعي
          </button>
        )}
      </div>

      {open && (
        <form className="card soft stack tight" style={{ marginTop: 10 }} onSubmit={save}>
          <div className="field">
            <label htmlFor="my-current">الباسورد الحالي</label>
            <input className="input" id="my-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="my-new">الباسورد الجديد</label>
            <input className="input" id="my-new" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <span className="hint">{PASSWORD_HINT} أي جهاز تاني داخل بحسابك هيخرج.</span>
          </div>
          <div className="field">
            <label htmlFor="my-again">اكتب الباسورد الجديد تاني</label>
            <input className="input" id="my-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          </div>
          <div className="row">
            <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>احفظ الباسورد</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={close}>إلغاء</button>
          </div>
        </form>
      )}

      {notice && <div style={{ marginTop: 10 }}><NoticeBox notice={notice} /></div>}
    </section>
  );
}

function NewEmployee({ onCreated }: { onCreated: (e: Employee) => void }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [permissions, setPermissions] = useState(DEFAULT_PERMISSIONS);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setNotice({ kind: 'bad', text: problem });
    setBusy(true);
    setNotice(null);
    try {
      const { employee } = await api<{ employee: Employee }>('/api/employees', {
        method: 'POST',
        body: { username, displayName, password, permissions },
      });
      onCreated(employee);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
      setBusy(false);
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h2>موظف جديد</h2>
      <div className="field">
        <label htmlFor="new-name">الاسم</label>
        <input className="input" id="new-name" autoFocus value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="مثلاً: أحمد محمد" required />
      </div>
      <div className="field">
        <label htmlFor="new-username">اسم المستخدم</label>
        <input
          className="input"
          id="new-username"
          dir="ltr"
          style={{ textAlign: 'right' }}
          autoCapitalize="none"
          autoComplete="off"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="مثلاً: ahmed"
          required
        />
        <span className="hint">حروف إنجليزي صغيرة أو أرقام. ده اللي هيكتبه وهو بيدخل.</span>
      </div>
      <div className="field">
        <label htmlFor="new-password">الباسورد</label>
        <input className="input" id="new-password" type="text" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <span className="hint">{PASSWORD_HINT}</span>
      </div>
      <div>
        <h3 style={{ margin: '4px 0' }}>يقدر يعمل إيه؟</h3>
        <PermissionSwitches value={permissions} onChange={setPermissions} />
      </div>
      <NoticeBox notice={notice} />
      <div className="row">
        <button className="btn btn-primary" type="submit" disabled={busy}>ضيف الموظف</button>
      </div>
    </form>
  );
}

function EmployeeCard({ employee, onChange }: { employee: Employee; onChange: (e: Employee) => void }) {
  const [displayName, setDisplayName] = useState(employee.displayName);
  const [permissions, setPermissions] = useState(employee.permissions);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const name = firstName(employee.displayName);

  async function patch(body: object, done: string) {
    setBusy(true);
    setNotice(null);
    try {
      const { employee: updated } = await api<{ employee: Employee }>(`/api/employees/${employee.id}`, { method: 'PATCH', body });
      onChange(updated);
      setNotice({ kind: 'ok', text: done });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  function toggleActive() {
    if (employee.active && !window.confirm(`توقّف حساب ${employee.displayName}؟ مش هيقدر يدخل لحد ما ترجّعه.`)) return;
    void patch({ active: !employee.active }, employee.active ? 'الحساب اتوقف.' : 'الحساب رجع يشتغل.');
  }

  async function resetPassword(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setNotice({ kind: 'bad', text: problem });
    setBusy(true);
    setNotice(null);
    try {
      await api(`/api/employees/${employee.id}/password`, { method: 'POST', body: { password } });
      setPassword('');
      setShowPassword(false);
      setNotice({ kind: 'ok', text: `الباسورد اتغيّر. بلّغ ${name} بالباسورد الجديد عشان يدخل بيه.` });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  return (
    <section className="card">
      <div className="row between" style={{ marginBottom: 8 }}>
        <div className="row">
          <span className="avatar" style={{ width: 56, height: 56, fontSize: 18 }}>{initials(employee.displayName)}</span>
          <div>
            <h2>{employee.displayName}</h2>
            <p className="small muted">موظف · اسم المستخدم <span className="ltr">{employee.username}</span></p>
          </div>
        </div>
        <button className="btn btn-outline btn-sm" type="button" onClick={() => setShowPassword((v) => !v)} aria-expanded={showPassword}>
          <Icon name="lock" size={18} />
          غيّر الباسورد
        </button>
      </div>

      {showPassword && (
        <form className="card soft stack tight" style={{ margin: '10px 0' }} onSubmit={resetPassword}>
          <div className="field">
            <label htmlFor="reset-password">الباسورد الجديد لـ{name}</label>
            <input className="input" id="reset-password" type="text" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <span className="hint">{PASSWORD_HINT} هيخرج من أي جهاز كان داخل منه.</span>
          </div>
          <div className="row">
            <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>احفظ الباسورد</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShowPassword(false)}>إلغاء</button>
          </div>
        </form>
      )}

      {!employee.active && (
        <div className="alert a-warn" style={{ margin: '10px 0' }}>
          <Icon name="alert" size={18} />
          <span>الحساب ده موقوف. مش هيقدر يدخل لحد ما ترجّعه.</span>
        </div>
      )}

      <div className="field" style={{ marginTop: 10 }}>
        <label htmlFor="edit-name">الاسم</label>
        <input className="input" id="edit-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </div>

      <h3 style={{ margin: '14px 0 4px' }}>يقدر يعمل إيه؟</h3>
      <PermissionSwitches value={permissions} onChange={setPermissions} />
      <div className="alert a-info" style={{ marginTop: 14 }}>
        <Icon name="info" size={18} />
        <span>البيع عمره ما بيتمنع: لو حد باع أقل من سعر البيع أو باع حاجة السيستم شايفها خلصانة، البيعة بتتسجل وبيوصلك تنبيه.</span>
      </div>

      {notice && <div style={{ marginTop: 14 }}><NoticeBox notice={notice} /></div>}

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => patch({ displayName, permissions }, 'اتحفظ.')}>
          احفظ
        </button>
        {employee.active ? (
          <button className="btn btn-danger" type="button" disabled={busy} onClick={toggleActive}>وقّف الحساب</button>
        ) : (
          <button className="btn btn-outline" type="button" disabled={busy} onClick={toggleActive}>رجّع الحساب</button>
        )}
        <span className="small muted">لو وقّفته، عملياته القديمة بتفضل زي ما هي.</span>
      </div>
    </section>
  );
}

function PermissionSwitches({ value, onChange }: { value: Permissions; onChange: (p: Permissions) => void }) {
  return (
    <div>
      {PERMISSIONS.map((p) => (
        <label className="switch" key={p}>
          <span>
            {LABELS[p][0]}
            <small>{LABELS[p][1]}</small>
          </span>
          <input type="checkbox" checked={value[p]} onChange={(e) => onChange({ ...value, [p]: e.target.checked })} />
        </label>
      ))}
    </div>
  );
}
