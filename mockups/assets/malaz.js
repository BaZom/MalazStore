/* Malaz Store mockups — shared shell, icons and small helpers.
   Each page: <body data-role="owner|employee" data-nav="key" data-page="file.html" data-day="…" data-back="file.html" data-note="…">
   data-shell="none" skips the app chrome (login, index). */
(function () {
  const ICONS = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    cart: 'M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2 M9 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M17 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
    box: 'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8',
    tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M7.5 7.5h.01',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    clipboard: 'M9 3h6v3H9z M9 4.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5.5a1 1 0 0 0-1-1h-3 M9 13l2 2 4-4',
    chart: 'M3 21h18M7 17v-6M12 17V5M17 17v-9',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
    cash: 'M2 6h20v12H2z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 10v4 M18 10v4',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M21 21l-4.35-4.35',
    barcode: 'M3 5v14M6 5v14M9 5v14M13 5v14M16 5v14M18 5v14M21 5v14',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    alert: 'M12 3l10 18H2z M12 10v4.5 M12 17.5h.01',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 16v-5 M12 8h.01',
    back: 'M5 12h14 M13 6l6 6-6 6',
    chev: 'M15 6l-6 6 6 6',
    wifioff: 'M2 2l20 20 M8.5 16.5a5 5 0 0 1 7 0 M5 12.9a10 10 0 0 1 5.2-2.8 M19 12.9a10 10 0 0 0-2.4-1.7 M2 8.8a15 15 0 0 1 4.2-2.6 M22 8.8A15 15 0 0 0 10.7 5 M12 20h.01',
    cloud: 'M17.5 19H8a6 6 0 1 1 5.7-8h.8a4.5 4.5 0 0 1 3 8z M9.5 14.5l2 2 3.5-3.5',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
    download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
    camera: 'M3 8a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    ret: 'M9 14L4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3',
    edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9 M13.7 21a2 2 0 0 1-3.4 0',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    calendar: 'M3 5h18v16H3z M16 3v4M8 3v4M3 10h18',
    x: 'M18 6L6 18M6 6l12 12',
    lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
    file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z M14 3v5h5 M9 13h6M9 17h6',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    truck: 'M1 5h13v11H1z M14 9h4l4 4v3h-8 M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M18.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    trend: 'M3 17l6-6 4 4 8-8 M14 7h7v7',
  };
  function svg(name, size) {
    const d = ICONS[name] || ICONS.info;
    const s = size || 20;
    return `<svg class="ic" aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  }

  const BLOCKS = {
    0: 'Overview', 1: '01 · Foundation & access', 2: '02 · Product catalog', 3: '03 · Purchasing & stock entry',
    4: '04 · Sales & checkout', 5: '05 · Inventory control', 6: '06 · Reporting',
  };
  // [file, block, Arabic title, English description, isNew]
  const PAGES = [
    ['login.html', 1, 'تسجيل الدخول', 'Sign in (no public sign-up)'],
    ['home-owner.html', 1, 'الرئيسية — صاحب المحل', 'Owner home / dashboard'],
    ['home-employee.html', 1, 'الرئيسية — الموظف', 'Employee home'],
    ['employees.html', 1, 'الموظفين والصلاحيات', 'Employees & permissions'],
    ['more.html', 1, 'المزيد', 'Phone menu for owner sections'],
    ['products.html', 2, 'المنتجات', 'Catalog search & list'],
    ['scan.html', 2, 'مسح الباركود', 'Barcode scan'],
    ['product.html', 2, 'تفاصيل المنتج', 'Product detail (zero stock)'],
    ['product-history.html', 2, 'تاريخ الأسعار', 'Price & supplier history', true],
    ['product-new.html', 2, 'منتج جديد', 'Create / match product'],
    ['suppliers.html', 3, 'المورّدين', 'Suppliers (where we buy from)', true],
    ['opening-stock.html', 3, 'الرصيد الافتتاحي', 'Opening stock (from paper)', true],
    ['purchase.html', 3, 'تسجيل شراء', 'New purchase (multi-item)'],
    ['purchase-done.html', 3, 'الشراء اتسجل', 'Purchase complete'],
    ['sell.html', 4, 'تسجيل بيع', 'Sell: cart, haggled price, cash', ],
    ['sale-done.html', 4, 'البيعة اتسجلت', 'Sale complete'],
    ['daily-close.html', 4, 'قفل اليوم', 'Daily cash close', true],
    ['history.html', 5, 'سجل العمليات', 'Transaction history'],
    ['return.html', 5, 'مرتجع', 'Return from original sale'],
    ['stock-count.html', 5, 'الجرد', 'Stock count'],
    ['stock-count-review.html', 5, 'مراجعة الجرد', 'Confirm stock adjustment'],
    ['alerts.html', 5, 'التنبيهات', 'Owner alerts (flagged, never blocked)', true],
    ['reports.html', 6, 'التقارير', 'Monthly report'],
    ['inventory-report.html', 6, 'المخزون آخر الفترة', 'Closing inventory'],
    ['employee-activity.html', 6, 'أداء الموظفين', 'Employee activity'],
    ['export.html', 6, 'تصدير التقرير', 'Export to Excel'],
  ];

  const NAV = {
    owner: [
      ['home-owner', 'الرئيسية', 'home'], ['sell', 'بيع', 'cart'], ['purchase', 'شراء', 'box'],
      ['products', 'المنتجات', 'tag'], ['suppliers', 'المورّدين', 'truck'], ['history', 'سجل العمليات', 'list'], ['stock-count', 'الجرد', 'clipboard'],
      ['alerts', 'التنبيهات', 'bell', 1], 'sep', ['reports', 'التقارير', 'chart'], ['daily-close', 'قفل اليوم', 'cash'],
      ['employees', 'الموظفين', 'users'],
    ],
    employee: [
      ['home-employee', 'الرئيسية', 'home'], ['sell', 'بيع', 'cart'], ['products', 'المنتجات', 'tag'],
      ['history', 'عملياتي', 'list'], ['daily-close', 'قفل اليوم', 'cash'],
    ],
  };
  const BOTTOM = {
    owner: [['home-owner', 'الرئيسية', 'home'], ['products', 'المنتجات', 'tag'], ['sell', 'بيع', 'cart'], ['reports', 'التقارير', 'chart'], ['more', 'المزيد', 'grid']],
    employee: [['home-employee', 'الرئيسية', 'home'], ['products', 'المنتجات', 'tag'], ['sell', 'بيع', 'cart'], ['history', 'عملياتي', 'list'], ['daily-close', 'قفل اليوم', 'cash']],
  };
  const USERS = {
    owner: { name: 'صاحب المحل', role: 'المالك', initial: 'ص' },
    employee: { name: 'أحمد محمد', role: 'موظف', initial: 'أح' },
  };

  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  function reviewBar(b) {
    const page = b.dataset.page || location.pathname.split('/').pop();
    const i = PAGES.findIndex((p) => p[0] === page);
    const p = PAGES[i];
    const prev = i > 0 ? PAGES[i - 1] : null;
    const next = i >= 0 && i < PAGES.length - 1 ? PAGES[i + 1] : null;
    const title = p ? `Block ${BLOCKS[p[1]]} — ${p[3]}` : (b.dataset.rbtitle || 'Malaz Store mockups');
    const role = b.dataset.shell === 'none' ? '' : ` · Viewing as: ${b.dataset.role === 'employee' ? 'employee (Ahmed)' : 'owner'}`;
    const day = b.dataset.day ? ` · Scenario: ${b.dataset.dayEn || ''}` : '';
    const bar = el(`<div class="review-bar" role="region" aria-label="Mockup review bar">
      <a href="index.html">☰ All pages</a>
      <span class="rb-title">${title}</span><span>${i >= 0 ? `${i + 1}/${PAGES.length}` : ''}${role}${day}</span>
      <span class="rb-spacer"></span>
      ${b.dataset.shell === 'none' ? '' : '<button type="button" id="rb-offline" aria-pressed="false">Simulate offline</button>'}
      ${prev ? `<a href="${prev[0]}">← Prev</a>` : ''}${next ? `<a href="${next[0]}">Next →</a>` : ''}
      ${b.dataset.note ? `<span class="rb-note">Review note: ${b.dataset.note}</span>` : ''}
    </div>`);
    b.prepend(bar);
    const btn = bar.querySelector('#rb-offline');
    if (btn) {
      const set = (on) => {
        b.classList.toggle('offline', on); btn.setAttribute('aria-pressed', on);
        document.querySelectorAll('[data-sync-label]').forEach((n) => { n.textContent = on ? 'أوفلاين · 3 مستنية' : 'متصل'; });
        try { sessionStorage.setItem('malaz-offline', on ? '1' : ''); } catch (e) {}
      };
      btn.addEventListener('click', () => set(!b.classList.contains('offline')));
      let start = b.dataset.offline === 'true';
      try { if (sessionStorage.getItem('malaz-offline')) start = true; } catch (e) {}
      if (start) setTimeout(() => set(true));
    }
  }

  function shell(b) {
    const role = b.dataset.role === 'employee' ? 'employee' : 'owner';
    const nav = b.dataset.nav || '';
    const u = USERS[role];
    const main = document.querySelector('main');
    const app = el('<div class="app"></div>');
    const side = el(`<nav class="sidebar" aria-label="القائمة"></nav>`);
    side.append(el(`<a class="side-brand" href="${role === 'owner' ? 'home-owner.html' : 'home-employee.html'}"><span class="logo-bubble">ملاذ</span><span class="t"><b>ملاذ ستور</b><small>MALAZ STORE</small></span></a>`));
    NAV[role].forEach((n) => {
      if (n === 'sep') { side.append(el('<div class="side-sep"></div>')); return; }
      side.append(el(`<a class="side-link${n[0] === nav ? ' on' : ''}" href="${n[0]}.html"${n[0] === nav ? ' aria-current="page"' : ''}>${svg(n[2])}<span>${n[1]}</span>${n[3] ? `<span class="count">${n[3]}</span>` : ''}</a>`));
    });
    side.append(el(`<div class="side-user"><span class="avatar">${u.initial}</span><span>${u.name}<small>${u.role}</small></span><a href="login.html" class="icon-btn" style="margin-inline-start:auto;width:40px;height:40px;background:transparent;border-color:rgba(255,255,255,.2);color:#fff" aria-label="خروج">${svg('logout', 18)}</a></div>`));

    const wrap = el('<div class="main"></div>');
    const back = b.dataset.back ? `<a class="back" href="${b.dataset.back}" aria-label="رجوع">${svg('back')}</a>` : '';
    wrap.append(el(`<header class="topbar">${back}
      <a class="brand" href="${role === 'owner' ? 'home-owner.html' : 'home-employee.html'}"><span class="logo-bubble" style="font-size:15px">ملاذ</span><span>ملاذ ستور</span></a>
      <span class="day">${b.dataset.day || ''}</span><span class="spacer"></span>
      <span class="sync">${svg('cloud', 16)}<span data-sync-label>متصل</span></span>
      <span class="user-chip"><span class="avatar">${u.initial}</span></span>
    </header>`));
    wrap.append(el(`<div class="offline-banner" role="status">${svg('wifioff')}<span>النت فاصل؟ ولا يهمك، بنحفظ كل حاجة على الجهاز وهنبعتها أول ما يرجع.</span><span class="badge" style="background:#fff;color:var(--aub)">3 عمليات مستنية</span></div>`));
    main.parentNode.insertBefore(app, main);
    wrap.append(main);
    const items = BOTTOM[role];
    const onBottom = items.some((n) => n[0] === nav);
    const bn = el(`<nav class="bottom-nav" aria-label="التنقل" style="--n:${items.length}"></nav>`);
    items.forEach((n) => {
      const on = n[0] === nav || (n[0] === 'more' && !onBottom);
      bn.append(el(`<a href="${n[0]}.html" class="${n[0] === 'sell' ? 'sell-tab ' : ''}${on ? 'on' : ''}"${on ? ' aria-current="page"' : ''}>${svg(n[2], 22)}<span>${n[1]}</span></a>`));
    });
    wrap.append(bn);
    app.append(side, wrap);
  }

  function icons(root) {
    (root || document).querySelectorAll('i[data-icon]').forEach((i) => {
      const s = el(svg(i.dataset.icon, +i.dataset.size || 20));
      if (i.style.cssText) s.style.cssText = i.style.cssText;
      i.replaceWith(s);
    });
  }

  function steppers() {
    document.querySelectorAll('[data-stepper]').forEach((st) => {
      const input = st.querySelector('input');
      st.querySelectorAll('button[data-step]').forEach((btn) => btn.addEventListener('click', () => {
        const min = input.min === '' ? 0 : +input.min;
        input.value = Math.max(min, (+input.value || 0) + +btn.dataset.step);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }));
    });
  }

  function indexPage() {
    const host = document.getElementById('page-index');
    if (!host) return;
    Object.keys(BLOCKS).filter((k) => k !== '0').forEach((k) => {
      const pages = PAGES.filter((p) => String(p[1]) === k);
      host.append(el(`<section class="idx-block"><h2><span class="idx-num">${k.padStart(2, '0')}</span>${BLOCKS[k].slice(5)}</h2>
        <div class="idx-links">${pages.map((p) => `<a href="${p[0]}"><b>${p[2]}</b><small>${p[4] ? '<span class="new">NEW · </span>' : ''}${p[3]}</small></a>`).join('')}</div></section>`));
    });
  }

  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  // Arabic plural for pieces: 0 خلصان, 1 قطعة واحدة, 2 قطعتين, 3–10 قطع, 11+ قطعة
  const plural = (n) => n === 0 ? 'خلصان' : n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتين' : n <= 10 ? n + ' قطع' : n + ' قطعة';
  window.Malaz = { fmt, svg, icons, plural, PAGES };

  const b = document.body;
  reviewBar(b);
  if (b.dataset.shell !== 'none') shell(b);
  indexPage();
  icons();
  steppers();
})();
