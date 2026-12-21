'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ICompass, IHeart, IHome, IKey, IUser } from './Icons';
import { SITE } from '../site';
import { readStudentName, STUDENT_CHANGED } from './StudentNav';

/** App-style tab bar on phones. PG pages have their own WhatsApp bar instead. */
export function BottomNav() {
  const path = usePathname() ?? '/';
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setName(readStudentName());
    read();
    window.addEventListener(STUDENT_CHANGED, read);
    return () => window.removeEventListener(STUDENT_CHANGED, read);
  }, []);
  if (path.startsWith('/pg/') || path.startsWith('/service/')) return null;
  const tabs = [
    { href: '/', label: 'Home', Icon: IHome, on: path === '/' },
    { href: '/cities', label: 'Explore', Icon: ICompass, on: path.startsWith('/cities') || path.split('/').length === 2 && !['/', '/saved', '/my', '/account', '/login', '/partner'].includes(path) },
    { href: '/saved', label: 'Saved', Icon: IHeart, on: path.startsWith('/saved') },
    { href: '/my', label: SITE.myName, Icon: IKey, on: path.startsWith('/my') },
    { href: name ? '/account' : '/login', label: name ? 'Account' : 'Sign in', Icon: IUser, on: path.startsWith('/account') || path.startsWith('/login') },
  ];
  return (
    <nav className="bottom-nav" aria-label="Main">
      {tabs.map(({ href, label, Icon, on }) => (
        <Link key={label} href={href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
          <Icon size={23} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

/** "Sign in" strip on Home, hidden once the student is signed in. */
export function LoginBanner() {
  const [name, setName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setName(readStudentName());
    read();
    window.addEventListener(STUDENT_CHANGED, read);
    return () => window.removeEventListener(STUDENT_CHANGED, read);
  }, []);
  if (name === undefined) return null;
  if (name)
    return (
      <Link href="/my" className="login-banner signed">
        <span className="lb-ico" aria-hidden>
          <IKey size={26} />
        </span>
        <span className="lb-text">
          <b>Hi {name}, open {SITE.myName}</b>
          <small>Your room, rent, receipts and mess in one place</small>
        </span>
        <span className="btn btn-brand btn-sm">Open</span>
      </Link>
    );
  return (
    <Link href="/login" className="login-banner">
      <span className="lb-ico" aria-hidden>
        <IKey size={26} />
      </span>
      <span className="lb-text">
        <b>Sign in for a faster enquiry</b>
        <small>Track your enquiries and see your rent and receipts in {SITE.myName}</small>
      </span>
      <span className="btn btn-brand btn-sm">Sign in</span>
    </Link>
  );
}
