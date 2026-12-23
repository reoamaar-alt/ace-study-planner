/**
 * Ace — an original mascot: a muscular graphing calculator with a confident, encouraging
 * personality. Pure inline SVG (no external image), so it stays crisp at icon and illustration
 * sizes. Not modeled on any real product's branding, logo, button layout or colors.
 *
 * Variants:
 *  - "default"    confident, screen shows an upward grade line
 *  - "thinking"   calculating, screen shows a blinking cursor / "?"
 *  - "celebrating" success, screen shows a star and the arms are raised higher
 *  - "warning"    incomplete data, screen shows "!" and the face is a little worried
 */
export type MascotVariant = "default" | "thinking" | "celebrating" | "warning";

export interface MascotProps {
  variant?: MascotVariant;
  size?: number;
  className?: string;
  /** Set to a real description when the mascot conveys information a screen reader needs (e.g. a state icon). Omit for purely decorative use. */
  alt?: string;
}

const BODY = "#3A4652"; // dark gray calculator body
const BODY_DARK = "#2A333C";
const SCREEN = "#0F2A40"; // matches --official navy
const SCREEN_LINE = "#7CCBFF"; // brand light blue
const ACCENT_YELLOW = "#FFD84D";
const SKIN_ARM = "#3A4652";
const FACE = "#FFFFFF";

function Screen({ variant }: { variant: MascotVariant }) {
  switch (variant) {
    case "celebrating":
      return (
        <>
          <path d="M50 44 l3.2 6.6 7.3.9-5.3 5 1.3 7.2-6.5-3.5-6.5 3.5 1.3-7.2-5.3-5 7.3-.9z" fill={ACCENT_YELLOW} />
        </>
      );
    case "warning":
      return (
        <>
          <rect x="47.5" y="42" width="5" height="14" rx="2.5" fill={ACCENT_YELLOW} />
          <circle cx="50" cy="60" r="2.6" fill={ACCENT_YELLOW} />
        </>
      );
    case "thinking":
      return (
        <>
          <circle cx="50" cy="50" r="9" fill="none" stroke={SCREEN_LINE} strokeWidth="3" strokeDasharray="4 5" />
          <circle cx="50" cy="50" r="2.4" fill={SCREEN_LINE} />
        </>
      );
    default:
      return <path d="M34 60 L42 50 L50 55 L64 38" fill="none" stroke={SCREEN_LINE} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />;
  }
}

function Face({ variant }: { variant: MascotVariant }) {
  if (variant === "warning") {
    return (
      <g>
        <circle cx="42" cy="88" r="2.6" fill={FACE} />
        <circle cx="58" cy="88" r="2.6" fill={FACE} />
        <path d="M43 98 q7 -4 14 0" stroke={FACE} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  if (variant === "celebrating") {
    return (
      <g>
        <path d="M38 86 q4 -5 8 0" stroke={FACE} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M54 86 q4 -5 8 0" stroke={FACE} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M40 95 q10 9 20 0" stroke={FACE} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="42" cy="88" r="2.8" fill={FACE} />
      <circle cx="58" cy="88" r="2.8" fill={FACE} />
      <path d="M41 96 q9 6 18 0" stroke={FACE} strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </g>
  );
}

/** The two flexing arms. Raised a touch higher (and rotated a touch more) when celebrating. */
function Arms({ variant }: { variant: MascotVariant }) {
  const lift = variant === "celebrating" ? -6 : 0;
  return (
    <g>
      {/* left arm */}
      <g transform={`translate(0 ${lift})`}>
        <path d="M20 78 C8 76 4 62 12 52 C16 47 24 47 26 53 C28 58 24 61 21 64 C18 67 19 72 24 74 Z" fill={SKIN_ARM} stroke={BODY_DARK} strokeWidth="1.5" />
        <circle cx="14" cy="58" r="6.5" fill={SKIN_ARM} stroke={BODY_DARK} strokeWidth="1.5" />
      </g>
      {/* right arm (mirrored) */}
      <g transform={`translate(0 ${lift})`}>
        <path d="M80 78 C92 76 96 62 88 52 C84 47 76 47 74 53 C72 58 76 61 79 64 C82 67 81 72 76 74 Z" fill={SKIN_ARM} stroke={BODY_DARK} strokeWidth="1.5" />
        <circle cx="86" cy="58" r="6.5" fill={SKIN_ARM} stroke={BODY_DARK} strokeWidth="1.5" />
      </g>
    </g>
  );
}

/** Original vector mascot: a muscular graphing calculator, flexing. See module doc for variant meanings. */
export function AceMascot({ variant = "default", size = 40, className, alt }: MascotProps) {
  const decorative = !alt;
  return (
    <svg
      viewBox="0 0 100 116"
      width={size}
      height={(size * 116) / 100}
      className={className}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={alt}
    >
      <Arms variant={variant} />
      {/* body */}
      <rect x="26" y="18" width="48" height="80" rx="12" fill={BODY} stroke={BODY_DARK} strokeWidth="2" />
      {/* screen */}
      <rect x="34" y="30" width="32" height="26" rx="4" fill={SCREEN} />
      <Screen variant={variant} />
      {/* small brand-colored buttons */}
      <circle cx="40" cy="66" r="3.4" fill={SCREEN_LINE} />
      <circle cx="50" cy="66" r="3.4" fill={ACCENT_YELLOW} />
      <circle cx="60" cy="66" r="3.4" fill={SCREEN_LINE} />
      <rect x="36" y="74" width="10" height="6" rx="2" fill="#4B5A67" />
      <rect x="50" y="74" width="14" height="6" rx="2" fill="#4B5A67" />
      <rect x="36" y="82" width="28" height="6" rx="2" fill="#4B5A67" />
      {/* face on the body, below the screen */}
      <Face variant={variant} />
    </svg>
  );
}
