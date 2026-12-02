interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  tone?: 'dark' | 'light';
}

export function BrandMark({
  size = 'md',
  showText = true,
  tone = 'dark',
}: BrandMarkProps) {
  const dim =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
      ? 'w-14 h-14'
      : size === 'xl'
      ? 'w-20 h-20 sm:w-24 sm:h-24'
      : 'w-11 h-11';

  const textColor = tone === 'light' ? 'text-[#F4F9FF]' : 'text-[#041538]';

  return (
    <div className="inline-flex items-center gap-3 shrink-0">
      <div
        className={`${dim} relative rounded-[24%] overflow-hidden shadow-lg ring-1 ring-sky-200/40 shrink-0 bg-gradient-to-br from-[#0EA5E9] via-[#0252C7] to-[#001B52] flex items-center justify-center`}
      >
        <svg
          viewBox="0 0 120 120"
          className="w-full h-full"
          role="img"
          aria-label="شعار فصلاوي"
        >
          <defs>
            <linearGradient id="faslawyBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="45%" stopColor="#0252C7" />
              <stop offset="100%" stopColor="#001B52" />
            </linearGradient>
            <linearGradient id="faslawyWhite" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DCEEFF" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" rx="26" fill="url(#faslawyBg)" />
          <path
            d="M22 76 C38 66, 52 68, 60 80 C68 68, 82 66, 98 76 L92 84 C78 75, 66 76, 60 86 C54 76, 42 75, 28 84 Z"
            fill="url(#faslawyWhite)"
          />
          <path
            d="M28 64 C42 56, 53 58, 60 69 C67 58, 78 56, 92 64 L87 71 C75 64, 65 65, 60 74 C55 65, 45 64, 33 71 Z"
            fill="#38BDF8"
            opacity="0.9"
          />
          <path
            d="M36 56 C48 48, 60 44, 78 26 C72 44, 66 54, 58 64 C52 57, 45 55, 36 56 Z"
            fill="url(#faslawyWhite)"
          />
          <circle cx="56" cy="39" r="7" fill="url(#faslawyWhite)" />
          <path d="M40 24 L56 18 L72 24 L56 30 Z" fill="#FFFFFF" />
          <path d="M47 27 L47 32 C52 34, 60 34, 65 32 L65 27 Z" fill="#BAE6FD" />
          <line x1="42" y1="24" x2="42" y2="35" stroke="#FFFFFF" strokeWidth="2" />
          <path
            d="M90 16 L92.5 22 L99 22.5 L94 26.5 L95.5 33 L90 29.5 L84.5 33 L86 26.5 L81 22.5 L87.5 22 Z"
            fill="#FFFFFF"
          />
          <text
            aria-hidden="true"
            x="60"
            y="105"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="20"
            fontWeight="800"
            fontStyle="italic"
            fontFamily="system-ui, sans-serif"
          >
            Faslawy
          </text>
          <path
            d="M26 111 Q60 107 94 111"
            stroke="#38BDF8"
            strokeWidth="2.5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {showText && (
        <span className={`text-lg font-extrabold tracking-tight whitespace-nowrap ${textColor}`}>
          فصلاوي
        </span>
      )}
    </div>
  );
}
