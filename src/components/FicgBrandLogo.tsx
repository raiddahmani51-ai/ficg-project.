export function FicgBrandLogo({compact = false}: {compact?: boolean}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      {/* Purple-Pink Gamepad + Tilted Golden Crown SVG */}
      <svg
        width={compact ? 38 : 46}
        height={compact ? 34 : 40}
        viewBox="0 0 64 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(168,85,247,0.55)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ficgCrownGrad" x1="18" y1="2" x2="42" y2="20" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FDE047" />
            <stop offset="1" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id="ficgPadGrad" x1="6" y1="18" x2="58" y2="52" gradientUnits="userSpaceOnUse">
            <stop stopColor="#EC4899" />
            <stop offset="0.48" stopColor="#9333EA" />
            <stop offset="1" stopColor="#6D28D9" />
          </linearGradient>
        </defs>

        {/* Tilted Crown */}
        <g transform="rotate(-11 30 13)">
          <path
            d="M17 18L20 6L29 13L38 4L41 18H17Z"
            fill="url(#ficgCrownGrad)"
            stroke="#FEF08A"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="5.5" r="2" fill="#FDE047" />
          <circle cx="29" cy="3.5" r="2" fill="#FDE047" />
          <circle cx="38" cy="4.5" r="2" fill="#FDE047" />
        </g>

        {/* Gamepad Silhouette */}
        <path
          d="M16 20H48C54.6 20 59.5 25.4 58.9 32.1L57.7 44.2C57.3 48.1 54.1 51 50.2 51C47.7 51 45.4 49.7 44 47.6L40.8 42.6C39.9 41.2 38.4 40.4 36.8 40.4H27.2C25.6 40.4 24.1 41.2 23.2 42.6L20 47.6C18.6 49.7 16.3 51 13.8 51C9.9 51 6.7 48.1 6.3 44.2L5.1 32.1C4.5 25.4 9.4 20 16 20Z"
          fill="url(#ficgPadGrad)"
          stroke="#C084FC"
          strokeWidth="1.4"
        />

        {/* Left D-Pad */}
        <rect x="16.5" y="25.5" width="4" height="12" rx="1.4" fill="#170E29" />
        <rect x="12.5" y="29.5" width="12" height="4" rx="1.4" fill="#170E29" />

        {/* Center Select / Start */}
        <rect x="28.5" y="29" width="3" height="2" rx="1" fill="#E9D5FF" />
        <rect x="33" y="29" width="3" height="2" rx="1" fill="#E9D5FF" />

        {/* Right ABXY Buttons */}
        <circle cx="46" cy="27" r="2.2" fill="#FDE047" />
        <circle cx="50.5" cy="31.5" r="2.2" fill="#67E8F9" />
        <circle cx="41.5" cy="31.5" r="2.2" fill="#F472B6" />
        <circle cx="46" cy="36" r="2.2" fill="#A7F3D0" />
      </svg>

      {/* Bold Italic Gradient FICG Wordmark + Subtitle */}
      <div className="flex flex-col leading-none text-start">
        <span className="font-display text-xl sm:text-2xl font-black italic tracking-tight bg-gradient-to-r from-[#EC4899] via-[#A855F7] to-[#818CF8] bg-clip-text text-transparent drop-shadow-[0_0_10px_rgba(168,85,247,0.35)]">
          FICG
        </span>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-medium tracking-wide text-slate-500 dark:text-[#C4B5FD]/85 whitespace-nowrap">
          Face Intel Community Gaming
        </span>
      </div>
    </div>
  );
}
