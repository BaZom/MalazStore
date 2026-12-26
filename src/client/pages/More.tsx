// mockups/more.html — on the phone, the sections that don't fit the bottom bar, and logout.
import type { Me } from '../../shared/permissions.ts';
import { logout } from '../sync.ts';
import { Icon } from '../Icon.tsx';
import { moreGroups } from '../nav.ts';

export function More({ me }: { me: Me }) {
  const groups = moreGroups(me);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>المزيد</h1>
          <p>{me.role === 'owner' ? 'كل أقسام المحل' : me.displayName}</p>
        </div>
      </div>
      {groups.map((g) => (
        <section key={g.label ?? 'top'} className="more-group" aria-label={g.label ?? undefined}>
          {g.label && <h2 className="more-label">{g.label}</h2>}
          <div className="grid g2">
            {g.items.map((s) => (
              <a key={s.path} className={`tile ${s.path === '/purchase' ? 'sun' : 'light'}`} href={s.path}>
                <span className="ico"><Icon name={s.icon} size={24} /></span>
                <span>{s.label}</span>
              </a>
            ))}
          </div>
        </section>
      ))}
      <button className="btn btn-outline btn-block" type="button" style={{ marginTop: 20 }} onClick={() => void logout(me)}>
        <Icon name="logout" />
        خروج
      </button>
    </>
  );
}
