export function Icons() {
  return (
    <svg aria-hidden="true" style={{ display: 'none' }}>
      <defs>
        <symbol id="find" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></symbol>
        <symbol id="lib" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="3" /><path d="M6 4.5h12" /></symbol>
        <symbol id="set" viewBox="0 0 24 24"><path d="M4 7h7M17 7h3M4 17h3M13 17h7" /><circle cx="14" cy="7" r="3" /><circle cx="10" cy="17" r="3" /></symbol>
        <symbol id="x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></symbol>
        <symbol id="plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></symbol>
        <symbol id="lock" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="3" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></symbol>
        <symbol id="ok" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7" /></symbol>
        <symbol id="s" viewBox="0 0 24 24"><path d="M4 10v4M8 6.5v11M12 3.5v17M16 7.5v9M20 10v4" /></symbol>
        <symbol id="t" viewBox="0 0 24 24"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8.5 9h7M12 9v7" /></symbol>
        <symbol id="im" viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="3" /><path d="M4 16l5-4.5 4 3.5 2.5-2 5 4" /></symbol>
        <symbol id="down" viewBox="0 0 24 24"><path d="M5 9l7 7 7-7" /></symbol>
        <symbol id="pl" viewBox="0 0 24 24"><path d="M7 4.5c0-1 1-1.5 1.8-1l11 7.3c.8.5.8 1.7 0 2.2l-11 7.5c-.8.5-1.8 0-1.8-1z" /></symbol>
        <symbol id="pa" viewBox="0 0 24 24"><rect x="5" y="4" width="5" height="16" rx="1.8" /><rect x="14" y="4" width="5" height="16" rx="1.8" /></symbol>
        <symbol id="prv" viewBox="0 0 24 24"><path d="M6 5v14M19 5.5L9.5 12l9.5 6.5z" fill="currentColor" /></symbol>
        <symbol id="nxt" viewBox="0 0 24 24"><path d="M18 5v14M5 5.5l9.5 6.5L5 18.5z" fill="currentColor" /></symbol>
        <symbol id="cp" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="12" rx="3" /><path d="M15 5.5A2.5 2.5 0 0 0 12.5 3h-6A2.5 2.5 0 0 0 4 5.5v7A2.5 2.5 0 0 0 5.5 15" /></symbol>
        <symbol id="cut" viewBox="0 0 24 24"><path d="M12 15V3M8 7l4-4 4 4M5 12v6a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-6" /></symbol>
        <symbol id="fold" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2.5 2.5H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></symbol>
        <symbol id="full" viewBox="0 0 24 24"><path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4" /></symbol>
      </defs>
    </svg>
  );
}

export function Ico({ id, className = 'i' }: { id: string; className?: string }) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={`#${id}`} />
    </svg>
  );
}
