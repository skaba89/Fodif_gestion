'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  INTENTIONAL_LOGOUT_EVENT,
  LOGIN_HREF,
  resolvePortalFromPath,
} from '../../lib/portal-access';
import { confirmLeavingDrafts, eraseDraftsOnLeaving } from '../../lib/field-drafts';
import styles from './AccountMenu.module.css';

const SESSION_CHECK_INTERVAL_MS = 60_000;
const LAST_PORTAL_STORAGE_KEY = 'fodip:last-portal';


/**
 * Shared authenticated account controls for every portal.
 *
 * AppShell is the single access guard for portal routes. AccountMenu deliberately does not
 * redirect on portal 401/role mismatches: rendering the menu twice (desktop + drawer) must never
 * race AppShell with competing navigations. On shared authenticated pages, where no portal shell
 * exists, this component can still route an expired session to the canonical login page.
 *
 * Privacy rule: account identifiers and roles are deliberately absent from the global shell.
 * Identity remains on the dedicated profile page; this control stores only the canonical home
 * resolved from the roles returned by the authenticated session.
 *
 * `loginHref` remains accepted temporarily so existing portal layouts stay source-compatible,
 * but every account now uses the single canonical /connexion entry point.
 */
export function AccountMenu({ loginLabel = 'Connexion' }: { loginHref?: string; loginLabel?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const loginHref = LOGIN_HREF;
  const [authenticated, setAuthenticated] = useState(false);
  const intentionalLogout = useRef(false);
  const portal = resolvePortalFromPath(pathname);

  // AppShell renders account controls in both the desktop header and mobile drawer. Synchronize
  // the two instances so a session check already in flight in the non-clicked instance cannot
  // mistake an explicit logout for an expired session.
  useEffect(() => {
    const onIntentionalLogout = () => { intentionalLogout.current = true; };
    window.addEventListener(INTENTIONAL_LOGOUT_EVENT, onIntentionalLogout);
    return () => window.removeEventListener(INTENTIONAL_LOGOUT_EVENT, onIntentionalLogout);
  }, []);

  const redirectExpiredSession = useCallback(() => {
    if (intentionalLogout.current || pathname === loginHref) return;
    router.replace(`${loginHref}?reason=session-expired`);
    router.refresh();
  }, [loginHref, pathname, router]);

  const checkSession = useCallback(async () => {
    if (pathname === loginHref) {
      setAuthenticated(false);
      return;
    }

    try {
      const response = await fetch('/api/session/me', { cache: 'no-store' });
      if (response.ok) {
        intentionalLogout.current = false;
        setAuthenticated(true);
        return;
      }

      setAuthenticated(false);
      // Portal authentication and authorization are owned by AppShell. Only shared authenticated
      // pages without a portal shell need AccountMenu to perform the expired-session redirect.
      if (response.status === 401 && !portal) redirectExpiredSession();
    } catch {
      // A network outage is not the same thing as an expired session. Keep the portal mounted and
      // let page-level error handling report connectivity problems instead of forcing logout.
      setAuthenticated(false);
    }
  }, [pathname, loginHref, portal, redirectExpiredSession]);

  useEffect(() => {
    if (portal) window.sessionStorage.setItem(LAST_PORTAL_STORAGE_KEY, portal);

    if (pathname === loginHref) {
      setAuthenticated(false);
      return;
    }

    void checkSession();
    const interval = window.setInterval(() => { void checkSession(); }, SESSION_CHECK_INTERVAL_MS);
    const onFocus = () => { void checkSession(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void checkSession();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [checkSession, loginHref, pathname, portal]);

  async function logout() {
    if (!confirmLeavingDrafts()) return;
    intentionalLogout.current = true;
    window.dispatchEvent(new Event(INTENTIONAL_LOGOUT_EVENT));
    setAuthenticated(false);
    await Promise.all([fetch('/api/session/logout', { method: 'POST' }), eraseDraftsOnLeaving()]);
    router.replace(loginHref);
    router.refresh();
  }

  if (!authenticated) {
    return <Link className={styles.secondaryAction} href={loginHref}>{loginLabel}</Link>;
  }

  return (
    <div className={styles.actions} aria-label="Actions du compte">
      <Link className={styles.profileAction} href="/profil">Mon profil</Link>
      <Link className={styles.profileAction} href="/assistance">Assistance</Link>
      <button className={styles.secondaryAction} type="button" onClick={logout}>Déconnexion</button>
    </div>
  );
}
