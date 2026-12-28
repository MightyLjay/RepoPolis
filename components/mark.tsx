/** The app's mark: a road sign with a skyline on it. */
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="7" fill="var(--sign)" />
      <rect x="3.2" y="3.2" width="25.6" height="25.6" rx="5" fill="none" stroke="#fff" strokeWidth="1.4" />
      <path d="M8 24V15h4.5v9M14 24V8.500h4.500V24M20 24V12.500h4V24" fill="#fff" />
    </svg>
  );
}
