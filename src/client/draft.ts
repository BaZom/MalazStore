// Forms that survive leaving the screen (owner review 2026-12-23): what is being typed is kept in
// localStorage per user, so Back, reload or a locked phone don't lose it. Cleared on save, on "امسح",
// and for that user on logout.
import { useEffect, useRef, useState } from 'react';

const PREFIX = 'malaz-draft:';

/** "malaz-draft:purchase:<userId>". The user id is last, so logout can find that user's drafts. */
export const draftKey = (name: string, userId: string) => `${PREFIX}${name}:${userId}`;

function read<T>(key: string | null): T | undefined {
  if (key === null) return undefined;
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  } catch {
    return undefined; // storage blocked or an unreadable old draft: start blank
  }
}

/**
 * Like useState, kept in localStorage under `key` (null: not kept, e.g. an edit form). `blank()` is the empty
 * form; while the value equals it, nothing is stored. `fresh` (e.g. a barcode handed over by the scanner)
 * replaces a stored draft.
 * clear(next?) forgets the draft and starts again from `next` or a new blank().
 */
export function useDraft<T>(key: string | null, blank: () => T, fresh?: T) {
  const blankJson = useRef('');
  const [value, setValue] = useState<T>(() => {
    const empty = blank();
    blankJson.current = JSON.stringify(empty);
    return fresh ?? read<T>(key) ?? empty;
  });

  useEffect(() => {
    if (key === null) return;
    try {
      const json = JSON.stringify(value);
      if (json === blankJson.current) localStorage.removeItem(key);
      else localStorage.setItem(key, json);
    } catch {
      // storage full or blocked: the form still works, it just isn't kept
    }
  }, [key, value]);

  function clear(next?: T) {
    const start = next ?? blank();
    blankJson.current = JSON.stringify(start);
    try {
      if (key !== null) localStorage.removeItem(key);
    } catch {
      // nothing to do
    }
    setValue(start);
  }

  return [value, setValue, clear] as const;
}

/** Logout: forget every draft of this user on this device. */
export function clearDrafts(userId: string) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) && key.endsWith(`:${userId}`)) localStorage.removeItem(key);
    }
  } catch {
    // storage blocked: nothing was kept
  }
}
