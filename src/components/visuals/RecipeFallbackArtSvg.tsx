import { useId } from 'react';

export interface RecipeFallbackArtSvgProps {
  category: string;
  title: string;
  className?: string;
}

type MotifKey =
  | 'stirfry'
  | 'veg'
  | 'soup'
  | 'noodle'
  | 'seafood'
  | 'cold'
  | 'tofu'
  | 'default';

function detectMotif(category: string, title: string): MotifKey {
  const text = `${category} ${title}`.toLowerCase();
  if (/(汤|羹|炖|煲|soup|broth)/.test(text)) return 'soup';
  if (/(素|青菜|蔬菜|时蔬|菇|笋|veg)/.test(text)) return 'veg';
  if (/(鱼|虾|蟹|贝|水产|海鲜|seafood)/.test(text)) return 'seafood';
  if (/(面|粉|饭|饺|饼|主食|粥|noodle|rice)/.test(text)) return 'noodle';
  if (/(凉拌|凉菜|拍黄瓜|冷盘|cold)/.test(text)) return 'cold';
  if (/(豆腐|蛋|蒸蛋|tofu|egg)/.test(text)) return 'tofu';
  if (/(荤|肉|炒|烧|爆|鸡|牛|猪|羊|meat|stir)/.test(text)) return 'stirfry';
  return 'default';
}

const MOTIF_PALETTE: Record<
  MotifKey,
  { bgFrom: string; bgTo: string; accent: string; rim: string }
> = {
  stirfry: { bgFrom: '#fef3e2', bgTo: '#fde2c4', accent: '#c2410c', rim: '#ea580c' },
  veg: { bgFrom: '#eef8f1', bgTo: '#d6f0df', accent: '#047857', rim: '#10b981' },
  soup: { bgFrom: '#fef6e4', bgTo: '#fae4bc', accent: '#b45309', rim: '#d97706' },
  noodle: { bgFrom: '#fdf4e7', bgTo: '#f7dec0', accent: '#b45309', rim: '#ea580c' },
  seafood: { bgFrom: '#eef6fa', bgTo: '#d4ebf5', accent: '#0369a1', rim: '#0ea5e9' },
  cold: { bgFrom: '#eff8f2', bgTo: '#d9efe3', accent: '#0f766e', rim: '#14b8a6' },
  tofu: { bgFrom: '#fdf7eb', bgTo: '#f5e7cb', accent: '#a16207', rim: '#eab308' },
  default: { bgFrom: '#faf3e8', bgTo: '#f0dfca', accent: '#9a3412', rim: '#d97706' },
};

function renderCenterIllustration(motif: MotifKey, accent: string) {
  switch (motif) {
    case 'veg':
      return (
        <g transform="translate(160, 102)">
          <path d="M-26 12 C-24 -16, -2 -26, 20 -20 C24 2, 10 20, -26 12 Z" fill="#34d399" stroke="#047857" strokeWidth="1.6" />
          <path d="M-22 10 Q2 -4 17 -16" fill="none" stroke="#ecfdf5" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M-12 20 C-4 2, 18 -2, 32 8 C24 22, 4 28, -12 20 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.5" />
          <circle cx="-18" cy="-14" r="4" fill="#fb923c" />
        </g>
      );
    case 'soup':
      return (
        <g transform="translate(160, 102)">
          <circle cx="0" cy="4" r="34" fill="#fde68a" fillOpacity="0.72" />
          <path d="M-22 2 Q-8 -8 4 2 T26 2" fill="none" stroke="#b45309" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.6" />
          <circle cx="-10" cy="6" r="5" fill="#10b981" />
          <circle cx="8" cy="-4" r="4.5" fill="#f97316" />
          <circle cx="14" cy="12" r="3.5" fill="#10b981" />
          <path d="M-14 -34 C-18 -44, -8 -50, -12 -58 M2 -36 C-2 -46, 8 -52, 4 -60 M16 -34 C12 -44, 22 -50, 18 -58" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeOpacity="0.55" />
        </g>
      );
    case 'seafood':
      return (
        <g transform="translate(160, 102)">
          <path d="M-32 2 C-16 -18, 12 -18, 28 2 C12 22, -16 22, -32 2 Z" fill="#fdba74" stroke="#9a3412" strokeWidth="1.6" />
          <polygon points="24,2 38,-10 35,2 38,14" fill="#fb923c" stroke="#9a3412" strokeWidth="1.4" />
          <circle cx="-16" cy="-1" r="2.3" fill="#431407" />
          <path d="M-6 -6 Q2 2 -6 10 M4 -7 Q12 2 4 11" fill="none" stroke="#9a3412" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="-12" y1="-16" x2="10" y2="-12" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'noodle':
      return (
        <g transform="translate(160, 102)">
          {[-14, -4, 6, 16].map((y) => (
            <path
              key={y}
              d={`M-28 ${y} Q-14 ${y - 7} 0 ${y} T28 ${y}`}
              fill="none"
              stroke="#d97706"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          ))}
          <circle cx="10" cy="-10" r="10" fill="#fffbeb" stroke="#d97706" strokeWidth="1.2" />
          <circle cx="11" cy="-9" r="5" fill="#f59e0b" />
          <circle cx="-14" cy="10" r="3" fill="#10b981" />
        </g>
      );
    case 'cold':
      return (
        <g transform="translate(160, 102)">
          <circle cx="-12" cy="4" r="13" fill="#86efac" stroke="#15803d" strokeWidth="1.5" />
          <circle cx="10" cy="-4" r="12" fill="#4ade80" stroke="#15803d" strokeWidth="1.5" />
          <circle cx="8" cy="14" r="11" fill="#bbf7d0" stroke="#15803d" strokeWidth="1.5" />
          <path d="M-20 -12 Q-6 -20 4 -10" fill="none" stroke="#dc2626" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="-2" cy="4" r="2" fill="#fef08a" />
          <circle cx="16" cy="-6" r="2" fill="#fef08a" />
        </g>
      );
    case 'tofu':
      return (
        <g transform="translate(160, 102)">
          {[
            [-22, -16],
            [2, -14],
            [-14, 4],
            [10, 6],
          ].map(([x, y], idx) => (
            <rect
              key={idx}
              x={x}
              y={y}
              width="18"
              height="16"
              rx="3"
              fill="#fef9c3"
              stroke="#ca8a04"
              strokeWidth="1.4"
            />
          ))}
          <circle cx="-2" cy="-2" r="3.5" fill="#dc2626" />
          <circle cx="18" cy="2" r="3" fill="#10b981" />
          <circle cx="-16" cy="14" r="3" fill="#10b981" />
        </g>
      );
    default:
      return (
        <g transform="translate(160, 102)">
          <ellipse cx="-10" cy="4" rx="16" ry="11" transform="rotate(-18 -10 4)" fill="#ea580c" fillOpacity="0.88" stroke="#9a3412" strokeWidth="1.4" />
          <ellipse cx="14" cy="-2" rx="14" ry="10" transform="rotate(14 14 -2)" fill="#fb923c" stroke="#9a3412" strokeWidth="1.4" />
          <ellipse cx="4" cy="14" rx="14" ry="9" fill="#c2410c" stroke="#7c2d12" strokeWidth="1.4" />
          <path d="M-24 -12 Q-8 -22 6 -12" fill="none" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" />
          <circle cx="18" cy="12" r="3.2" fill="#fef08a" />
          <path d="M-8 -36 C-12 -45, -2 -51, -6 -58 M8 -38 C4 -47, 14 -53, 10 -60" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.5" />
        </g>
      );
  }
}

export function RecipeFallbackArtSvg({
  category,
  title,
  className = '',
}: RecipeFallbackArtSvgProps) {
  const uid = useId();
  const motif = detectMotif(category, title);
  const palette = MOTIF_PALETTE[motif];
  const bgGradId = `${uid}-bg`;
  const plateGradId = `${uid}-plate`;

  return (
    <div
      className={[
        'relative overflow-hidden rounded-xl bg-[#faf3e8] dark:bg-stone-900',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <svg
        viewBox="0 0 320 200"
        role="img"
        aria-label={`${title}（${category}）矢量盘饰图`}
        className="block h-full w-full select-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={bgGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.bgFrom} />
            <stop offset="100%" stopColor={palette.bgTo} />
          </linearGradient>
          <radialGradient id={plateGradId} cx="42%" cy="38%" r="62%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="82%" stopColor="#f5efe6" />
            <stop offset="100%" stopColor="#e7dfd3" />
          </radialGradient>
        </defs>

        {/* Warm table canvas */}
        <rect width="320" height="200" fill={`url(#${bgGradId})`} />

        {/* Subtle woven linen horizontal accents */}
        <line x1="0" y1="26" x2="320" y2="26" stroke={palette.accent} strokeOpacity="0.08" strokeWidth="1" />
        <line x1="0" y1="174" x2="320" y2="174" stroke={palette.accent} strokeOpacity="0.08" strokeWidth="1" />

        {/* Ceramic plate shadow */}
        <ellipse cx="163" cy="110" rx="68" ry="64" fill="#78716c" fillOpacity="0.14" />

        {/* Warm handmade ceramic plate */}
        <circle cx="160" cy="102" r="66" fill={`url(#${plateGradId})`} stroke="#d6cdc0" strokeWidth="2" />
        <circle
          cx="160"
          cy="102"
          r="56"
          fill="none"
          stroke={palette.rim}
          strokeOpacity="0.28"
          strokeWidth="1.5"
          strokeDasharray="6 4"
        />
        <circle cx="160" cy="102" r="46" fill="#fffdf9" stroke="#e7dfd3" strokeWidth="1" />

        {/* Category-tailored garnish illustration */}
        {renderCenterIllustration(motif, palette.accent)}

        {/* Chopsticks resting neatly on right ceramic rest */}
        <g transform="translate(242, 42) rotate(12)">
          <rect x="-4" y="84" width="26" height="8" rx="4" fill="#d6cdc0" stroke="#a8a29e" strokeWidth="1" />
          <polygon points="2,0 6,0 5,126 3,126" fill="#78350f" />
          <polygon points="12,2 16,2 15,128 13,128" fill="#92400e" />
        </g>

        {/* Traditional vermilion seal stamp on top-left */}
        <g transform="translate(18, 16)">
          <rect width="22" height="36" rx="4" fill="#b91c1c" fillOpacity="0.88" />
          <text
            x="11"
            y="16"
            textAnchor="middle"
            fill="#fffbeb"
            className="text-[10px] font-bold"
          >
            灶
          </text>
          <text
            x="11"
            y="29"
            textAnchor="middle"
            fill="#fffbeb"
            className="text-[10px] font-bold"
          >
            艺
          </text>
        </g>

        {/* Category pill on bottom-left */}
        <g transform="translate(16, 164)">
          <rect width="74" height="22" rx="11" fill="#1c1917" fillOpacity="0.68" />
          <text
            x="37"
            y="14.5"
            textAnchor="middle"
            fill="#fafaf9"
            className="text-[10.5px] font-medium"
          >
            {category.slice(0, 6) || '家常菜'}
          </text>
        </g>
      </svg>
    </div>
  );
}
