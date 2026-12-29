/** Illustration du pack Examen blanc : une copie corrigée, sa note et un crayon. */
export const IconeExamenBlanc = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 96 96" className={className} aria-hidden="true" fill="none">
    {/* Copie de derrière */}
    <rect x="25" y="12" width="46" height="62" rx="6" transform="rotate(9 48 43)" fill="#F6C979" />
    {/* Copie */}
    <rect x="17" y="12" width="50" height="68" rx="6" fill="#FFFFFF" stroke="#1E2F66" strokeWidth="3" />
    <rect x="26" y="22" width="20" height="5" rx="2.5" fill="#1E2F66" />
    {/* Réponses cochées */}
    <g strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M26 42l3 3 6-7M26 55l3 3 6-7M26 68l3 3 6-7" stroke="#22A06B" />
      <path d="M42 42h16M42 55h12M42 68h8" stroke="#C5CCDD" />
    </g>
    {/* Note */}
    <circle cx="68" cy="25" r="16" fill="#E5484D" stroke="#FFFFFF" strokeWidth="3" />
    <text x="68" y="31" textAnchor="middle" fontSize="16" fontWeight="800" fill="#FFFFFF" fontFamily="inherit">18</text>
    {/* Crayon */}
    <g transform="rotate(40 68 66)">
      <rect x="62" y="42" width="12" height="7" rx="2.5" fill="#F29CA3" stroke="#1E2F66" strokeWidth="2.5" />
      <rect x="62" y="49" width="12" height="26" fill="#E9A23B" stroke="#1E2F66" strokeWidth="2.5" />
      <path d="M62 75h12l-6 12z" fill="#FFE9C7" stroke="#1E2F66" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M66 83h4l-2 4z" fill="#1E2F66" />
    </g>
  </svg>
);
