import { useEffect, useState } from 'react';

/** Keeps date-driven summaries fresh after midnight and when a mobile app resumes. */
export function useCurrentDate() {
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    let midnightTimer: number | undefined;
    const scheduleMidnightRefresh = () => {
      if (midnightTimer !== undefined) window.clearTimeout(midnightTimer);
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setDate(nextMidnight.getDate() + 1);
      nextMidnight.setHours(0, 0, 1, 0);
      midnightTimer = window.setTimeout(() => {
        setToday(new Date());
        scheduleMidnightRefresh();
      }, Math.max(1_000, nextMidnight.getTime() - now.getTime()));
    };
    const refreshDate = () => {
      setToday(new Date());
      scheduleMidnightRefresh();
    };
    const refreshOnVisibility = () => { if (!document.hidden) refreshDate(); };

    scheduleMidnightRefresh();
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', refreshOnVisibility);
    return () => {
      if (midnightTimer !== undefined) window.clearTimeout(midnightTimer);
      window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', refreshOnVisibility);
    };
  }, []);

  return today;
}
