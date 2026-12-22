// mockups/home-owner.html and home-employee.html — quick actions only for now (owner decision):
// the sales, drawer and profit cards arrive with blocks 04–06.
import { can, type Me } from '../../shared/permissions.ts';
import { Icon } from '../Icon.tsx';
import { firstName } from '../names.ts';

const greeting = () => (new Date().getHours() < 12 ? 'صباح الفل' : 'مساء الفل');

export function Home({ me }: { me: Me }) {
  return me.role === 'owner' ? <OwnerHome me={me} /> : <EmployeeHome me={me} />;
}

function OwnerHome({ me }: { me: Me }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greeting()} يا {me.displayName}!</h1>
          <p>عايز تعمل إيه النهارده؟</p>
        </div>
      </div>
      <div className="grid g4">
        <a className="tile primary" href="/sell"><span className="ico"><Icon name="cart" size={24} /></span><span>بيع<small>سجّل بيعة جديدة</small></span></a>
        <a className="tile sun" href="/purchase"><span className="ico"><Icon name="box" size={24} /></span><span>شراء<small>بضاعة جديدة دخلت</small></span></a>
        <a className="tile light" href="/scan"><span className="ico"><Icon name="barcode" size={24} /></span><span>امسح باركود<small>اعرف أي منتج بسرعة</small></span></a>
        <a className="tile light" href="/daily-close"><span className="ico"><Icon name="cash" size={24} /></span><span>قفل اليوم<small>اعدّ فلوس الدرج</small></span></a>
      </div>
    </>
  );
}

function EmployeeHome({ me }: { me: Me }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greeting()} يا {firstName(me.displayName)}!</h1>
          <p>يلا نكمّل اليوم</p>
        </div>
      </div>
      <div className="stack">
        <div className="grid g2">
          {can(me, 'sell') && (
            <a className="tile primary" href="/sell" style={{ minHeight: 140 }}>
              <span className="ico"><Icon name="cart" size={26} /></span>
              <span style={{ fontSize: 22 }}>بيع<small>سجّل بيعة جديدة</small></span>
            </a>
          )}
          <a className="tile sun" href="/scan" style={{ minHeight: 140 }}>
            <span className="ico"><Icon name="barcode" size={26} /></span>
            <span style={{ fontSize: 22 }}>امسح<small>اعرف السعر والكمية</small></span>
          </a>
        </div>
        {can(me, 'dailyClose') && (
          <a className="card row between" href="/daily-close" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span className="row">
              <span className="tl-dot count"><Icon name="cash" size={18} /></span>
              <span><b>قفل اليوم</b><br /><span className="small muted">اعدّ الدرج قبل ما تمشي</span></span>
            </span>
            <Icon name="chev" />
          </a>
        )}
      </div>
    </>
  );
}
