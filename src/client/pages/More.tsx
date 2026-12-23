// mockups/more.html — on the phone, the sections that don't fit the bottom bar, and logout.
import type { Me } from '../../shared/permissions.ts';
import { logout } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { moreTiles } from '../nav.ts';

export function More({ me }: { me: Me }) {
  const tiles = moreTiles(me);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>المزيد</h1>
          <p>{me.role === 'owner' ? 'كل أقسام المحل' : me.displayName}</p>
        </div>
      </div>
      {tiles.length > 0 && (
        <div className="grid g2">
          {tiles.map((s) => (
            <a key={s.path} className={`tile ${s.path === '/purchase' ? 'sun' : 'light'}`} href={s.path}>
              <span className="ico"><Icon name={s.icon} size={24} /></span>
              <span>{s.label}</span>
            </a>
          ))}
        </div>
      )}
      <button className="btn btn-outline btn-block" type="button" style={{ marginTop: 20 }} onClick={() => void logout(me.id)}>
        <Icon name="logout" />
        خروج
      </button>
    </>
  );
}
