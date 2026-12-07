import { useEffect, useState } from 'react';
import { useStudioStore } from '@/stores/useStudioStore';

export function useResolvedTheme(): 'light' | 'dark' {
  const theme = useStudioStore((s) => s.theme);
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}
