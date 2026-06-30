// VIBS logo: gold serif "VIBS" + tracked "SAREE" + the user's exact temple+wave mark
// (transparent PNG so it renders cleanly over any background).

const TEMPLE_PNG = "https://customer-assets.emergentagent.com/job_kashi-edit/artifacts/bypnj9po_vibs_temple_icon_transparent.png";

const SIZES = {
  sm: { v: "text-2xl", s: "text-[8px]", icon: 36 },
  md: { v: "text-4xl", s: "text-[10px]", icon: 52 },
  lg: { v: "text-6xl md:text-7xl", s: "text-xs", icon: 96 },
  xl: { v: "text-7xl md:text-8xl", s: "text-sm", icon: 128 },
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
      <img
        src={TEMPLE_PNG}
        alt=""
        aria-hidden
        draggable="false"
        style={{
          height: s.icon,
          width: "auto",
          imageRendering: "auto",
          filter: "contrast(1.18) brightness(1.12) saturate(1.1) drop-shadow(0 0 6px rgba(201,162,75,0.45)) drop-shadow(0 0 1px rgba(201,162,75,0.6))",
        }}
        className="select-none object-contain"
      />
    </div>
  );
};

export default Logo;
