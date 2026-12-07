'use client';

import { useState } from 'react';

/**
 * For forms that use a React form action (`<form action={fn}>`). React holds a submit made
 * before hydration and replays it, so nothing is ever sent natively in the URL; but it also
 * resets the form after every action. `keep(formData)` puts the typed values back after a
 * failed attempt: render `<form key={kept.key}>` and give fields `defaultValue={kept.value(n)}`.
 */
export function useKeptValues() {
  const [state, setState] = useState({ values: {} as Record<string, string>, version: 0 });
  return {
    key: state.version,
    value: (name: string): string | undefined => state.values[name],
    /** Keeps every text value except `omit` (e.g. passwords). */
    keep(formData: FormData, omit: readonly string[] = []) {
      const values: Record<string, string> = {};
      for (const [name, value] of formData) {
        if (typeof value === 'string' && !omit.includes(name)) values[name] = value;
      }
      setState((current) => ({ values, version: current.version + 1 }));
    },
    clear() {
      setState((current) => ({ values: {}, version: current.version + 1 }));
    },
  };
}
