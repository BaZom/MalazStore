// mockups/login.html — one screen for owner and employees; the role decides which home opens.
// Block 04b: typing a password needs the net (decision 22); offline, only a session checked within 12 hours continues.
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api.ts';
import { useStatus } from '../device.ts';
import { Icon } from '../Icon.tsx';

export function Login({ notice }: { notice: string | null }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { online } = useStatus();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/login', { method: 'POST', body: { username, password } });
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'حصلت مشكلة. جرّب تاني.');
      setBusy(false);
    }
  }

  return (
    <main className="login-wrap" style={{ minHeight: '100vh' }}>
      <section className="login-art" aria-hidden="true">
        <span className="logo-bubble xl">ملاذ</span>
        <div>
          <div style={{ fontFamily: 'var(--display)', fontSize: 34, fontWeight: 700 }}>ملاذ ستور</div>
          <div style={{ color: '#F3E6EE', fontSize: 18 }}>ملاذك في الحي</div>
        </div>
        <div style={{ letterSpacing: '.32em', color: 'var(--sun)', fontWeight: 700, direction: 'ltr' }}>MALAZ STORE</div>
      </section>
      <section className="login-form">
        <form className="login-card" onSubmit={submit}>
          <div className="stack tight" style={{ alignItems: 'flex-start' }}>
            <span className="logo-bubble" style={{ fontSize: 30 }}>ملاذ</span>
            <h1 style={{ marginTop: 14 }}>أهلاً بيك!</h1>
            <p className="muted">ادخل باسم المستخدم والباسورد اللي صاحب المحل عملهولك.</p>
          </div>
          {!online && !error && (
            <div className="alert a-warn" role="status">
              <Icon name="wifioff" size={18} />
              <span>الدخول محتاج نت. وصّل النت وجرّب تاني.</span>
            </div>
          )}
          {(error ?? notice) && (
            <div className="alert a-bad" role="alert">
              <Icon name="alert" size={18} />
              <span>{error ?? notice}</span>
            </div>
          )}
          <div className="field">
            <label htmlFor="u">اسم المستخدم</label>
            <input
              className="input"
              id="u"
              autoComplete="username"
              autoCapitalize="none"
              placeholder="مثلاً: ahmed"
              dir="ltr"
              style={{ textAlign: 'right' }}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="p">الباسورد</label>
            <input
              className="input"
              id="p"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
            {busy ? 'لحظة…' : 'ادخل'}
          </button>
          <div className="alert a-info">
            <Icon name="info" size={18} />
            <span>نسيت الباسورد؟ كلّم صاحب المحل وهو يغيّرهولك.</span>
          </div>
        </form>
      </section>
    </main>
  );
}
