// Expressive 2D SVG characters and menu emblems (no 3D poly, lightweight & crisp on mobile)

function eyesAndBrows(mood) {
  switch (mood) {
    case 'happy':
    case 'excited':
    case 'great':
      return `
        <path d="M36 46 Q41 40 46 46" fill="none" stroke="#1E2430" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M54 46 Q59 40 64 46" fill="none" stroke="#1E2430" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M35 37 Q41 33 46 36" fill="none" stroke="#1E2430" stroke-width="2" stroke-linecap="round"/>
        <path d="M54 36 Q59 33 65 37" fill="none" stroke="#1E2430" stroke-width="2" stroke-linecap="round"/>
      `;
    case 'angry':
    case 'stern':
    case 'bad':
    case 'contradicts':
      return `
        <circle cx="41" cy="46" r="3" fill="#1E2430"/>
        <circle cx="59" cy="46" r="3" fill="#1E2430"/>
        <line x1="34" y1="36" x2="46" y2="41" stroke="#1E2430" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="66" y1="36" x2="54" y2="41" stroke="#1E2430" stroke-width="2.6" stroke-linecap="round"/>
      `;
    case 'skeptical':
    case 'weak':
    case 'smug':
      return `
        <circle cx="41" cy="46" r="2.8" fill="#1E2430"/>
        <circle cx="59" cy="46" r="2.8" fill="#1E2430"/>
        <path d="M35 39 L46 39" fill="none" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M54 37 Q60 33 66 37" fill="none" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>
      `;
    case 'sad':
    case 'nervous':
    case 'out':
      return `
        <circle cx="41" cy="47" r="2.8" fill="#1E2430"/>
        <circle cx="59" cy="47" r="2.8" fill="#1E2430"/>
        <line x1="35" y1="40" x2="46" y2="36" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="65" y1="40" x2="54" y2="36" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>
      `;
    case 'confused':
    case 'surprised':
      return `
        <circle cx="41" cy="46" r="3.4" fill="#1E2430"/>
        <circle cx="59" cy="46" r="3.4" fill="#1E2430"/>
        <circle cx="42" cy="45" r="1" fill="#fff"/>
        <circle cx="60" cy="45" r="1" fill="#fff"/>
        <path d="M35 35 Q41 31 46 35" fill="none" stroke="#1E2430" stroke-width="2.1" stroke-linecap="round"/>
        <path d="M54 37 Q59 34 65 37" fill="none" stroke="#1E2430" stroke-width="2.1" stroke-linecap="round"/>
      `;
    default:
      return `
        <circle cx="41" cy="46" r="2.8" fill="#1E2430"/>
        <circle cx="59" cy="46" r="2.8" fill="#1E2430"/>
        <circle cx="42" cy="45" r="0.9" fill="#fff"/>
        <circle cx="60" cy="45" r="0.9" fill="#fff"/>
        <path d="M35 38 Q41 36 46 38" fill="none" stroke="#1E2430" stroke-width="2" stroke-linecap="round"/>
        <path d="M54 38 Q59 36 65 38" fill="none" stroke="#1E2430" stroke-width="2" stroke-linecap="round"/>
      `;
  }
}

function mouth(mood) {
  switch (mood) {
    case 'excited':
    case 'great':
      return `<path d="M40 57 Q50 70 60 57 Z" fill="#E11D48" stroke="#1E2430" stroke-width="2" stroke-linejoin="round"/>
              <path d="M43 58 Q50 61 57 58" fill="#fff"/>`;
    case 'happy':
    case 'good':
      return `<path d="M41 58 Q50 66 59 58" fill="none" stroke="#1E2430" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'smug':
      return `<path d="M43 60 Q52 62 59 56" fill="none" stroke="#1E2430" stroke-width="2.3" stroke-linecap="round"/>`;
    case 'angry':
    case 'bad':
    case 'contradicts':
      return `<path d="M41 63 Q50 56 59 63" fill="none" stroke="#1E2430" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'sad':
    case 'nervous':
    case 'out':
      return `<path d="M42 62 Q50 57 58 62" fill="none" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>`;
    case 'confused':
    case 'surprised':
      return `<ellipse cx="50" cy="60" rx="4.5" ry="5" fill="#1E2430"/>`;
    case 'skeptical':
    case 'weak':
      return `<line x1="42" y1="60" x2="57" y2="59" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>`;
    default:
      return `<path d="M43 59 Q50 63 57 59" fill="none" stroke="#1E2430" stroke-width="2.2" stroke-linecap="round"/>`;
  }
}

export function renderCustomerSvg({ mood = 'neutral', variant = 0 } = {}) {
  const palettes = [
    { shirt: '#F97316', hair: '#3B2314', skin: '#F1C29B', bg: '#FFF1E6' },
    { shirt: '#EC4899', hair: '#1E293B', skin: '#D89E72', bg: '#FDF2F8' },
    { shirt: '#0EA5E9', hair: '#713F12', skin: '#F5CCA8', bg: '#E0F2FE' },
    { shirt: '#8B5CF6', hair: '#27272A', skin: '#C98A5E', bg: '#F3E8FF' },
  ];
  const p = palettes[variant % palettes.length];
  return `
  <svg class="char-svg char-mood-${mood}" viewBox="0 0 100 104" aria-hidden="true">
    <circle cx="50" cy="52" r="46" fill="${p.bg}"/>
    <path d="M18 98 C20 75 34 70 50 70 C66 70 80 75 82 98 Z" fill="${p.shirt}" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M40 70 Q50 82 60 70" fill="#fff" stroke="#1E2430" stroke-width="2"/>
    <rect x="43" y="61" width="14" height="12" rx="4" fill="${p.skin}" stroke="#1E2430" stroke-width="2"/>
    <circle cx="29" cy="48" r="5" fill="${p.skin}" stroke="#1E2430" stroke-width="2"/>
    <circle cx="71" cy="48" r="5" fill="${p.skin}" stroke="#1E2430" stroke-width="2"/>
    <circle cx="50" cy="46" r="22" fill="${p.skin}" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M27 44 C26 22 40 17 53 19 C67 20 74 28 73 45 C68 35 60 32 50 32 C40 32 32 35 27 44 Z" fill="${p.hair}" stroke="#1E2430" stroke-width="2.3" stroke-linejoin="round"/>
    <circle cx="34" cy="54" r="3.5" fill="#F472B6" opacity="0.35"/>
    <circle cx="66" cy="54" r="3.5" fill="#F472B6" opacity="0.35"/>
    ${eyesAndBrows(mood)}
    ${mouth(mood)}
  </svg>`;
}

export function renderJudgeSvg({ mood = 'neutral' } = {}) {
  return `
  <svg class="char-svg char-mood-${mood}" viewBox="0 0 100 104" aria-hidden="true">
    <circle cx="50" cy="52" r="46" fill="#EEF0FF"/>
    <path d="M16 98 C18 74 34 69 50 69 C66 69 82 74 84 98 Z" fill="#1E2430" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M39 70 L50 86 L61 70 Z" fill="#F8FAFC"/>
    <path d="M44 74 L48 92 L50 86 L52 92 L56 74" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
    <rect x="43" y="61" width="14" height="11" rx="4" fill="#D49A6E" stroke="#1E2430" stroke-width="2"/>
    <circle cx="29" cy="48" r="5" fill="#D49A6E" stroke="#1E2430" stroke-width="2"/>
    <circle cx="71" cy="48" r="5" fill="#D49A6E" stroke="#1E2430" stroke-width="2"/>
    <circle cx="50" cy="46" r="22" fill="#D49A6E" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M27 42 C25 22 40 16 50 16 C60 16 75 22 73 42 C67 31 58 29 50 29 C42 29 33 31 27 42 Z" fill="#E2E8F0" stroke="#1E2430" stroke-width="2.2"/>
    <circle cx="50" cy="18" r="6" fill="#CBD5E1" stroke="#1E2430" stroke-width="2"/>
    <rect x="34" y="40" width="14" height="11" rx="3" fill="none" stroke="#334155" stroke-width="1.8"/>
    <rect x="52" y="40" width="14" height="11" rx="3" fill="none" stroke="#334155" stroke-width="1.8"/>
    <line x1="48" y1="45" x2="52" y2="45" stroke="#334155" stroke-width="1.8"/>
    ${eyesAndBrows(mood)}
    ${mouth(mood)}
    <g transform="translate(74 68) rotate(-18)">
      <rect x="0" y="6" width="18" height="4" rx="2" fill="#92400E" stroke="#1E2430" stroke-width="1.4"/>
      <rect x="-3" y="0" width="8" height="16" rx="2" fill="#B45309" stroke="#1E2430" stroke-width="1.4"/>
    </g>
  </svg>`;
}

export function renderOpponentSvg({ mood = 'smug' } = {}) {
  return `
  <svg class="char-svg char-mood-${mood}" viewBox="0 0 100 104" aria-hidden="true">
    <circle cx="50" cy="52" r="46" fill="#FEF3C7"/>
    <path d="M18 98 C20 75 34 70 50 70 C66 70 80 75 82 98 Z" fill="#3B4CCA" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M40 70 L50 85 L60 70 Z" fill="#fff"/>
    <polygon points="50,74 46,96 54,96" fill="#DC2626" stroke="#1E2430" stroke-width="1.2"/>
    <rect x="43" y="61" width="14" height="11" rx="4" fill="#E8B892" stroke="#1E2430" stroke-width="2"/>
    <circle cx="50" cy="46" r="22" fill="#E8B892" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M28 42 C26 24 44 16 62 20 C72 22 74 34 72 44 C66 32 52 29 39 33 C34 35 30 38 28 42 Z" fill="#1E293B" stroke="#1E2430" stroke-width="2.2"/>
    ${eyesAndBrows(mood)}
    ${mouth(mood)}
  </svg>`;
}

export function renderSharkSvg(sharkId, { mood = 'neutral' } = {}) {
  if (sharkId === 'vikram') {
    return `
    <svg class="char-svg char-mood-${mood}" viewBox="0 0 100 104" aria-hidden="true">
      <circle cx="50" cy="52" r="46" fill="#E2E8F0"/>
      <path d="M18 98 C20 75 34 70 50 70 C66 70 80 75 82 98 Z" fill="#1E293B" stroke="#1E2430" stroke-width="2.5"/>
      <path d="M41 70 L50 84 L59 70 Z" fill="#F8FAFC"/>
      <polygon points="50,74 47,96 53,96" fill="#0D9488"/>
      <rect x="43" y="61" width="14" height="11" rx="4" fill="#CC8E63" stroke="#1E2430" stroke-width="2"/>
      <circle cx="50" cy="46" r="22" fill="#CC8E63" stroke="#1E2430" stroke-width="2.5"/>
      <path d="M28 42 C27 25 38 19 52 19 C64 19 73 26 72 42 C66 31 58 29 50 29 C41 29 33 32 28 42 Z" fill="#0F172A" stroke="#1E2430" stroke-width="2"/>
      <circle cx="41" cy="46" r="6.5" fill="none" stroke="#1E2430" stroke-width="2"/>
      <circle cx="59" cy="46" r="6.5" fill="none" stroke="#1E2430" stroke-width="2"/>
      <line x1="47.5" y1="46" x2="52.5" y2="46" stroke="#1E2430" stroke-width="2"/>
      ${eyesAndBrows(mood)}
      ${mouth(mood)}
    </svg>`;
  }
  if (sharkId === 'neha') {
    return `
    <svg class="char-svg char-mood-${mood}" viewBox="0 0 100 104" aria-hidden="true">
      <circle cx="50" cy="52" r="46" fill="#E6FAF7"/>
      <path d="M23 48 C22 20 78 20 77 48 L79 74 C72 68 62 72 50 72 C38 72 28 68 21 74 Z" fill="#271915" stroke="#1E2430" stroke-width="2.2"/>
      <path d="M18 98 C20 75 34 70 50 70 C66 70 80 75 82 98 Z" fill="#0D9488" stroke="#1E2430" stroke-width="2.5"/>
      <path d="M40 70 Q50 82 60 70 Z" fill="#FFFFFF" stroke="#1E2430" stroke-width="1.6"/>
      <rect x="43" y="61" width="14" height="11" rx="4" fill="#DC9F74" stroke="#1E2430" stroke-width="2"/>
      <circle cx="50" cy="46" r="21" fill="#DC9F74" stroke="#1E2430" stroke-width="2.5"/>
      <path d="M29 44 C31 28 45 25 60 28 C66 30 70 36 71 44 C64 34 52 32 39 34 C34 36 31 39 29 44 Z" fill="#271915"/>
      <circle cx="34" cy="54" r="3" fill="#FB7185" opacity="0.35"/>
      <circle cx="66" cy="54" r="3" fill="#FB7185" opacity="0.35"/>
      ${eyesAndBrows(mood)}
      ${mouth(mood)}
    </svg>`;
  }
  return `
  <svg class="char-svg char-mood-${mood}" viewBox="0 0 100 104" aria-hidden="true">
    <circle cx="50" cy="52" r="46" fill="#FEF3C7"/>
    <path d="M18 98 C20 75 34 70 50 70 C66 70 80 75 82 98 Z" fill="#D97706" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M39 70 L50 83 L61 70 Z" fill="#1E293B"/>
    <rect x="43" y="61" width="14" height="11" rx="4" fill="#EDB994" stroke="#1E2430" stroke-width="2"/>
    <circle cx="50" cy="46" r="22" fill="#EDB994" stroke="#1E2430" stroke-width="2.5"/>
    <path d="M27 42 C24 28 32 16 48 16 C64 15 76 23 73 42 C67 30 57 26 45 28 C37 29 31 34 27 42 Z" fill="#78350F" stroke="#1E2430" stroke-width="2.2"/>
    <circle cx="58" cy="22" r="5" fill="#92400E"/>
    <circle cx="44" cy="19" r="5" fill="#92400E"/>
    ${eyesAndBrows(mood)}
    ${mouth(mood)}
  </svg>`;
}

export function renderCardIcon(gameId) {
  if (gameId === 'sketch') {
    return `
    <svg class="hub-icon" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="6" y="8" width="52" height="48" rx="12" fill="#FFF1E6" stroke="#F97316" stroke-width="2.5"/>
      <path d="M18 43 Q27 25 38 35 T47 22" fill="none" stroke="#F97316" stroke-width="3.2" stroke-linecap="round"/>
      <g transform="translate(33 17) rotate(32)">
        <rect x="0" y="0" width="9" height="22" rx="2" fill="#FDBA74" stroke="#1E2430" stroke-width="2"/>
        <polygon points="0,22 9,22 4.5,30" fill="#FEF3C7" stroke="#1E2430" stroke-width="1.8"/>
      </g>
    </svg>`;
  }
  if (gameId === 'courtroom') {
    return `
    <svg class="hub-icon" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="6" y="8" width="52" height="48" rx="12" fill="#EEF0FF" stroke="#3B4CCA" stroke-width="2.5"/>
      <g transform="translate(18 22) rotate(-25)">
        <rect x="10" y="14" width="22" height="6" rx="3" fill="#92400E" stroke="#1E2430" stroke-width="2"/>
        <rect x="0" y="6" width="12" height="22" rx="3" fill="#D97706" stroke="#1E2430" stroke-width="2"/>
      </g>
      <rect x="17" y="43" width="30" height="6" rx="3" fill="#3B4CCA" stroke="#1E2430" stroke-width="1.8"/>
    </svg>`;
  }
  return `
  <svg class="hub-icon" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="6" y="8" width="52" height="48" rx="12" fill="#E6FAF7" stroke="#0D9488" stroke-width="2.5"/>
    <path d="M16 44 C18 28 31 18 46 21 C41 28 40 35 44 44 Z" fill="#0D9488" stroke="#1E2430" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M14 44 Q32 39 50 44" fill="none" stroke="#14B8A6" stroke-width="3" stroke-linecap="round"/>
    <circle cx="46" cy="18" r="5" fill="#F59E0B" stroke="#1E2430" stroke-width="1.8"/>
  </svg>`;
}
