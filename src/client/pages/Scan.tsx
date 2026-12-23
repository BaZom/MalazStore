// mockups/scan.html — camera finds the barcode by itself, or type it. Looks only in the shop's own
// products (every barcode of each product); an unknown barcode goes to a new or an existing product.
// "اشتري منه" (block 03) opens the purchase screen with the product.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { can, type Me } from '../../shared/permissions.ts';
import { cleanBarcode, isValidBarcode, matchesSearch, type Product } from '../../shared/products.ts';
import { api, ApiError } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { navigate } from '../nav.ts';
import { getDetector } from '../scanner.ts';
import { errorText, NoticeBox, ProductRow, type Notice } from '../ui.tsx';

type Result =
  | { status: 'idle' }
  | { status: 'looking'; code: string }
  | { status: 'found'; code: string; product: Product }
  | { status: 'unknown'; code: string }
  | { status: 'error'; message: string };

export function Scan({ me }: { me: Me }) {
  const [result, setResult] = useState<Result>({ status: 'idle' });
  const [manual, setManual] = useState('');
  const scanning = result.status === 'idle';

  async function lookUp(raw: string) {
    const code = cleanBarcode(raw);
    if (!isValidBarcode(code)) return setResult({ status: 'error', message: 'اكتب رقم الباركود: أرقام أو حروف إنجليزي من غير مسافات.' });
    setResult({ status: 'looking', code });
    try {
      const { product } = await api<{ product: Product }>(`/api/products/lookup?barcode=${encodeURIComponent(code)}`);
      setResult({ status: 'found', code, product });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'unknown_barcode') setResult({ status: 'unknown', code });
      else setResult({ status: 'error', message: errorText(err) });
    }
  }

  function submitManual(e: FormEvent) {
    e.preventDefault();
    void lookUp(manual);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>امسح الباركود</h1>
          <p>وجّه الكاميرا على الباركود وهي هتلقطه لوحدها</p>
        </div>
      </div>
      <div className="stack">
        <Camera active={scanning} code={result.status === 'idle' || result.status === 'error' ? null : result.code} onCode={(code) => void lookUp(code)} />

        {!scanning && (
          <button className="btn btn-outline btn-block" type="button" onClick={() => setResult({ status: 'idle' })}>
            <Icon name="barcode" />
            امسح تاني
          </button>
        )}

        {result.status === 'found' && (
          <>
            <section className="card" style={{ borderColor: '#8CCBA8' }}>
              <div className="row" style={{ marginBottom: 12 }}>
                <span className="badge b-ok"><Icon name="check" size={14} />لقيناه!</span>
                <span className="small muted">المنتج ده متسجل عندنا</span>
              </div>
              <ProductRow product={result.product} />
            </section>
            <div className={can(me, 'purchase') ? 'grid g2' : undefined}>
              <a className="btn btn-primary btn-block" href={`/products/${result.product.id}`}>افتح المنتج</a>
              {can(me, 'purchase') && (
                <a className="btn btn-outline btn-block" href={`/purchase?product=${result.product.id}`}>
                  <Icon name="box" />
                  اشتري منه
                </a>
              )}
            </div>
          </>
        )}

        {result.status === 'unknown' && <Unknown me={me} code={result.code} />}
        {result.status === 'error' && <NoticeBox notice={{ kind: 'bad', text: result.message }} />}

        <form className="card stack tight" onSubmit={submitManual}>
          <label className="label" htmlFor="manual">الكاميرا مش شغالة؟ اكتب الرقم</label>
          <div className="searchbar">
            <input className="input" id="manual" inputMode="numeric" dir="ltr" placeholder="4210201437963" style={{ textAlign: 'right' }} value={manual} onChange={(e) => setManual(e.target.value)} />
            <button className="btn btn-outline" type="submit" disabled={result.status === 'looking'}>دوّر</button>
          </div>
        </form>

        <div className="alert a-info">
          <Icon name="info" size={18} />
          <span><b>لو الباركود مش متسجل عندنا</b>، تقدر تضيفه لمنتج موجود أو تعمل منتج جديد وتكتب اسمه.</span>
        </div>
      </div>
    </>
  );
}

type CameraState = 'starting' | 'on' | 'denied' | 'unavailable' | 'insecure';

const CAMERA_MESSAGES: Record<Exclude<CameraState, 'on' | 'starting'>, string> = {
  denied: 'الكاميرا مقفولة. اسمح للموقع يستخدم الكاميرا من إعدادات المتصفح، أو اكتب الرقم تحت.',
  unavailable: 'مش قادرين نشغّل الكاميرا على الجهاز ده. اكتب الرقم تحت.',
  insecure: 'الكاميرا محتاجة رابط آمن (https). اكتب الرقم تحت.',
};

/** The live camera with the scan frame. Stops the camera when paused or when leaving the screen. Also used on the purchase screen. */
export function Camera({ active, code, onCode }: { active: boolean; code: string | null; onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [state, setState] = useState<CameraState>('starting');

  useEffect(() => {
    if (!active) return;
    if (!window.isSecureContext) return setState('insecure');
    if (!navigator.mediaDevices?.getUserMedia) return setState('unavailable');

    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    setState('starting');

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (err) {
        if (!stopped) setState(err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'unavailable');
        return;
      }
      const video = videoRef.current;
      if (stopped || !video) return stream.getTracks().forEach((t) => t.stop());
      video.srcObject = stream;
      await video.play().catch(() => {});
      const detector = await getDetector().catch(() => null);
      if (stopped) return;
      if (!detector) {
        stream.getTracks().forEach((t) => t.stop());
        return setState('unavailable');
      }
      setState('on');

      const tick = async () => {
        if (stopped) return;
        if (video.readyState >= 2) {
          const found = await detector.detect(video).catch(() => []);
          const value = found[0]?.rawValue;
          if (value && !stopped) return onCodeRef.current(value);
        }
        if (!stopped) timer = window.setTimeout(tick, 150);
      };
      void tick();
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [active]);

  const message = active && state !== 'on' && state !== 'starting' ? CAMERA_MESSAGES[state] : null;

  return (
    <div className="viewfinder" role="img" aria-label={code ? `الكاميرا قرت الباركود ${code}` : 'الكاميرا بتدوّر على باركود'}>
      <video ref={videoRef} muted playsInline autoPlay style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: active ? 'block' : 'none' }} />
      {code && <span className="vf-code">{code}</span>}
      {message ? (
        <span className="vf-hint" style={{ position: 'static', padding: '0 20px' }}>{message}</span>
      ) : (
        <div className="frame">{active && <span className="laser" />}</div>
      )}
      {active && !message && <span className="vf-hint">{state === 'starting' ? 'بنشغّل الكاميرا…' : 'قرّب الباركود شوية لو مش واضح'}</span>}
    </div>
  );
}

/** Unknown barcode: new product with it, or add it to an existing product (users allowed to add products). */
function Unknown({ me, code }: { me: Me; code: string }) {
  const [picking, setPicking] = useState(false);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!picking || products) return;
    api<{ products: Product[] }>('/api/products').then(
      (r) => setProducts(r.products),
      (err: unknown) => setNotice({ kind: 'bad', text: errorText(err) }),
    );
  }, [picking, products]);

  const found = useMemo(() => (query.trim() ? (products ?? []).filter((p) => matchesSearch(p, query)).slice(0, 8) : []), [products, query]);

  async function addTo(product: Product) {
    if (!window.confirm(`تضيف الباركود ${code} لـ"${product.name}"؟`)) return;
    setBusy(true);
    setNotice(null);
    try {
      await api(`/api/products/${product.id}/barcodes`, { method: 'POST', body: { barcode: code } });
      navigate(`/products/${product.id}`);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
      setBusy(false);
    }
  }

  return (
    <section className="card stack tight" style={{ borderColor: '#F5DFA0' }}>
      <div className="row">
        <span className="badge b-low">مش متسجل</span>
        <span className="small muted">الباركود <span className="ltr">{code}</span> مش على أي منتج عندنا</span>
      </div>
      {can(me, 'addProducts') ? (
        <>
          <div className="grid g2">
            <a className="btn btn-primary btn-block" href={`/products/new?barcode=${encodeURIComponent(code)}`}>
              <Icon name="plus" />
              منتج جديد
            </a>
            <button className="btn btn-outline btn-block" type="button" onClick={() => setPicking(true)} aria-expanded={picking}>ضيفه لمنتج موجود</button>
          </div>
          {picking && (
            <div className="stack tight">
              <label className="with-icon">
                <span className="sr-only">دوّر على المنتج</span>
                <Icon name="search" />
                <input className="input" type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="اكتب اسم المنتج" />
              </label>
              {found.map((p) => (
                <button key={p.id} type="button" className="prow" disabled={busy} onClick={() => void addTo(p)}>
                  <span className="info">
                    <span className="name">{p.name}</span>
                    {p.altName && (
                      <>
                        <br />
                        <span className="meta">{p.altName}</span>
                      </>
                    )}
                  </span>
                  <span className="end"><span className="badge b-info">ضيف هنا</span></span>
                </button>
              ))}
              {query.trim() && products && found.length === 0 && <p className="small muted">مفيش منتج بالاسم ده.</p>}
            </div>
          )}
        </>
      ) : (
        <p className="small">قول لصاحب المحل يضيف الباركود ده لمنتج موجود أو يعمل منتج جديد.</p>
      )}
      <NoticeBox notice={notice} />
    </section>
  );
}
