// Recreates the user's brand mark as inline SVG so it renders cleanly over any background
// (no JPEG canvas / black box). Matches the uploaded logo: gold serif "VIBS",
// tracked "SAREE", line-art temple dome with flag, and a Ganga wave underneath.

const SIZES = {
  sm: { v: "text-2xl", s: "text-[8px]", svg: 32 },
  md: { v: "text-4xl", s: "text-[10px]", svg: 44 },
  lg: { v: "text-6xl md:text-7xl", s: "text-xs", svg: 72 },
  xl: { v: "text-7xl md:text-8xl", s: "text-sm", svg: 96 },
};

export const Logo = ({ size = "md", className = "" }) => {
  const s = SIZES[size];
  return (
    <div
      className={`inline-flex items-end gap-3 ${className}`}
      data-testid="vibs-logo"
    >
      <div className="flex flex-col items-center leading-none">
        <span
          className={`font-serif ${s.v} font-medium tracking-wider`}
          style={{ color: "#C9A24B" }}
        >
          VIBS
        </span>
        <span
          className={`mt-2 ${s.s}`}
          style={{
            color: "#9a9a9a",
            letterSpacing: "0.55em",
            paddingLeft: "0.55em",
          }}
        >
          SAREE
        </span>
      </div>
      <svg
        width={s.svg * 1.4}
        height={s.svg}
        viewBox="0 0 120 80"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden
      >
        {/* Temple dome */}
        <path
          d="M62 56 L62 38 C62 30, 72 24, 80 24 C88 24, 98 30, 98 38 L98 56 Z"
          stroke="#C9A24B"
          strokeWidth="1.4"
          fill="none"
        />
        {/* Inner arch */}
        <path
          d="M74 56 L74 46 C74 42, 76 40, 80 40 C84 40, 86 42, 86 46 L86 56"
          stroke="#C9A24B"
          strokeWidth="1"
          fill="none"
        />
        {/* Spire */}
        <line x1="80" y1="24" x2="80" y2="10" stroke="#C9A24B" strokeWidth="1.4" />
        {/* Flag */}
        <path d="M80 10 L90 13 L80 16 Z" stroke="#C9A24B" strokeWidth="1" fill="#C9A24B" />
        {/* Base ledge */}
        <line x1="56" y1="56" x2="104" y2="56" stroke="#C9A24B" strokeWidth="1.2" />
        {/* Ganga wave — gold */}
        <path
          d="M2 60 C 16 52, 30 68, 46 60 S 86 52, 116 60"
          stroke="#C9A24B"
          strokeWidth="1.4"
          fill="none"
        />
        {/* Ganga wave — dark blue */}
        <path
          d="M2 68 C 16 62, 30 76, 46 68 S 86 62, 116 68"
          stroke="#2c3a4a"
          strokeWidth="1.4"
          fill="none"
        />
      </svg>
    </div>
  );
};

export default Logo;
