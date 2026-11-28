import type { JSX } from 'react';

export function KernelLogo({size}:{size?:number}): JSX.Element {
  const s = size ?? 32;
  return (
    <svg width={s} height={s} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#000" stroke="#333" />
      <path d="M9 11l5.5 5L9 21" stroke="#ededed" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16.5 21.5H23" stroke="#ededed" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
