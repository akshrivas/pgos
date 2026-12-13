'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/** Reads the first-name cookie, so pages stay statically cached and the header needs no API call. */
export function readStudentName(): string | null {
  const m = typeof document === 'undefined' ? null : /(?:^|;\s*)kn_name=([^;]*)/.exec(document.cookie);
  return m?.[1] ? decodeURIComponent(m[1]) : null;
}

/** Sign-in, sign-out and profile saves call this so the header updates without a reload. */
export const STUDENT_CHANGED = 'kn-student-changed';
export const announceStudentChange = () => window.dispatchEvent(new Event(STUDENT_CHANGED));

export function StudentNav() {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setName(readStudentName());
    read();
    window.addEventListener(STUDENT_CHANGED, read);
    return () => window.removeEventListener(STUDENT_CHANGED, read);
  }, []);
  return name ? (
    <Link className="link keep student-chip" href="/account" title="My account">
      <span className="avatar" aria-hidden>
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="nm">{name}</span>
    </Link>
  ) : (
    <Link className="link keep" href="/login">
      Sign in
    </Link>
  );
}
