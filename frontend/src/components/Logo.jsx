export const Logo = ({ size = "md", className = "" }) => {
  const sizes = {
    sm: { v: "text-2xl", s: "text-[8px]", svg: 28 },
    md: { v: "text-4xl", s: "text-[10px]", svg: 36 },
    lg: { v: "text-6xl md:text-7xl", s: "text-xs", svg: 64 },
    xl: { v: "text-7xl md:text-8xl", s: "text-sm", svg: 84 },
  };
  const s = sizes[size];
  return (
    <div className={`inline-flex items-center gap-3 ${className}`} data-testid="vibs-logo">
      <div className="flex flex-col items-center leading-none">
        <span
          className={`font-serif ${s.v} font-medium tracking-wider`}
          style={{ color: "var(--vibs-gold)" }}
        >
          VIBS
        </span>
        <span
          className={`mt-1 ${s.s}`}
          style={{
            color: "#9a9a9a",
            letterSpacing: "0.5em",
            paddingLeft: "0.5em",
          }}
        >
          SAREE
        </span>
      </div>
      <svg
        width={s.svg}
        height={s.svg * 0.7}
        viewBox="0 0 80 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden
      >
        {/* Ganga wave */}
        <path
          d="M2 38 C 14 32, 26 44, 40 38 S 66 32, 78 38"
          stroke="#C9A24B"
          strokeWidth="1.2"
          fill="none"
        />
        <path
          d="M2 44 C 14 40, 26 50, 40 44 S 66 40, 78 44"
          stroke="#2c3a4a"
          strokeWidth="1"
          fill="none"
          opacity="0.8"
        />
        {/* Temple dome */}
        <path
          d="M50 36 L50 24 C50 18, 56 14, 60 14 C64 14, 70 18, 70 24 L70 36 Z"
          stroke="#C9A24B"
          strokeWidth="1.2"
          fill="none"
        />
        {/* Spire */}
        <line x1="60" y1="14" x2="60" y2="6" stroke="#C9A24B" strokeWidth="1.2" />
        {/* Flag */}
        <path d="M60 6 L66 8 L60 10 Z" stroke="#C9A24B" strokeWidth="1" fill="#C9A24B" />
        {/* Base */}
        <line x1="46" y1="36" x2="74" y2="36" stroke="#C9A24B" strokeWidth="1" />
      </svg>
    </div>
  );
};

export default Logo;
