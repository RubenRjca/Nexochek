import { useEffect, useState } from 'react';

const NUMERIC_KEYPAD_QUERY = '(max-width: 760px), (pointer: coarse)';

function matchesNumericKeypadQuery() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(NUMERIC_KEYPAD_QUERY).matches;
}

/** Shows the custom keypad on phone-sized or touch-first screens only. */
export function useMobileKeypad() {
  const [enabled, setEnabled] = useState(matchesNumericKeypadQuery);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(NUMERIC_KEYPAD_QUERY);
    const update = () => setEnabled(query.matches);
    update();
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    query.addListener(update);
    return () => query.removeListener(update);
  }, []);

  return enabled;
}
