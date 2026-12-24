import { useSyncExternalStore } from 'react'
const q = matchMedia('(max-width: 820px), (max-height: 480px)'), subscribe = (f: () => void) => { q.addEventListener('change', f); return () => q.removeEventListener('change', f) }
/** Phones in both directions and small tablets get sheets and a bottom bar instead of side panels. */
export const useCompact = () => useSyncExternalStore(subscribe, () => q.matches)
