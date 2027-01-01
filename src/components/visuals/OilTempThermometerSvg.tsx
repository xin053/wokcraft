import { useId, useState } from 'react';

export interface OilTempThermometerSvgProps {
  initialTemp?: number;
  className?: string;
}

interface OilStage {
  id: 'warm' | 'medium' | 'hot' | 'searing';
  chengLabel: string;
  title: string;
  rangeLabel: string;
  sensoryCue: string;
  scienceNote: string;
  bestFor: readonly string[];
  accentColor: string;
  badgeClass: string;
}

const OIL_STAGES: Record<OilStage['id'], OilStage> = {
  warm: {
    id: 'warm',
    chengLabel: '三四成热',
    title: '温油滑熟',
    rangeLabel: '90–125°C',
    sensoryCue: '油面平静微起细纹，干木筷入油仅冒少量极细气泡，无青烟',
    scienceNote: '低温传热柔和，肉丝表层淀粉缓慢糊化锁水，不糊底、不溅油',
    bestFor: ['滑炒肉丝', '软滑嫩蛋', '低温炸花生米', '滑油虾仁'],
    accentColor: '#eab308',
    badgeClass:
      'border-yellow-300/80 bg-yellow-50 text-yellow-900 dark:border-yellow-700/70 dark:bg-yellow-950/60 dark:text-yellow-200',
  },
  medium: {
    id: 'medium',
    chengLabel: '四五成热',
    title: '中温爆香',
    rangeLabel: '130–150°C',
    sensoryCue: '油面四周向中间轻微翻动，木筷周围冒出密集细小气泡',
    scienceNote: '足以溶解葱姜蒜、干辣椒中的脂溶性芳香分子而不致焦苦',
    bestFor: ['葱姜蒜爆香', '花椒煸香', '软炸里脊', '干煸初炸'],
    accentColor: '#f59e0b',
    badgeClass:
      'border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200',
  },
  hot: {
    id: 'hot',
    chengLabel: '五六成热',
    title: '热油猛炒',
    rangeLabel: '155–185°C',
    sensoryCue: '油面明显波动、初起微烟，木筷入油迅速涌出中大气泡并伴滋滋声',
    scienceNote: '表层水分瞬间汽化触发美拉德褐变，食材外香里嫩、不出一盘水',
    bestFor: ['猛火炒青菜', '宫保鸡丁', '鱼香肉丝', '初炸排骨'],
    accentColor: '#ea580c',
    badgeClass:
      'border-orange-300/90 bg-orange-50 text-orange-900 dark:border-orange-700/70 dark:bg-orange-950/60 dark:text-orange-200',
  },
  searing: {
    id: 'searing',
    chengLabel: '七八成热',
    title: '旺油复炸 / 呛香',
    rangeLabel: '190–220°C',
    sensoryCue: '油面平静反光、持续冒明显青烟，木筷一插即刻剧烈翻腾大泡',
    scienceNote: '极高热流逼出表皮残余水分形成酥壳，切忌超 230°C 烟点产生焦苦味',
    bestFor: ['复炸酥肉/锅包肉', '水煮肉片淋油', '油泼辣子', '高温封边'],
    accentColor: '#dc2626',
    badgeClass:
      'border-red-300/90 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200',
  },
};

const PRESETS = [
  { label: '三四成热 · 滑油', temp: 110 },
  { label: '五六成热 · 爆炒', temp: 170 },
  { label: '七八成热 · 复炸', temp: 210 },
] as const;

const BUBBLE_SEEDS = [
  { dx: -14, y: 158, r: 2.3, delay: '0s', dur: '1.6s', minT: 90 },
  { dx: 11, y: 162, r: 2.1, delay: '0.4s', dur: '1.7s', minT: 90 },
  { dx: -6, y: 150, r: 2.5, delay: '0.2s', dur: '1.4s', minT: 105 },
  { dx: 16, y: 154, r: 2.7, delay: '0.6s', dur: '1.35s', minT: 120 },
  { dx: -20, y: 155, r: 3.0, delay: '0.1s', dur: '1.2s', minT: 130 },
  { dx: 5, y: 146, r: 3.1, delay: '0.5s', dur: '1.15s', minT: 135 },
  { dx: -11, y: 142, r: 3.4, delay: '0.3s', dur: '1.05s', minT: 150 },
  { dx: 20, y: 148, r: 3.6, delay: '0.7s', dur: '0.95s', minT: 160 },
  { dx: -26, y: 150, r: 3.8, delay: '0.15s', dur: '0.9s', minT: 170 },
  { dx: 14, y: 140, r: 4.1, delay: '0.45s', dur: '0.85s', minT: 180 },
  { dx: -4, y: 138, r: 4.4, delay: '0.25s', dur: '0.78s', minT: 190 },
  { dx: 26, y: 144, r: 4.3, delay: '0.55s', dur: '0.75s', minT: 200 },
  { dx: -18, y: 137, r: 4.7, delay: '0.05s', dur: '0.7s', minT: 210 },
] as const;

function getStage(temp: number): OilStage {
  if (temp <= 125) return OIL_STAGES.warm;
  if (temp <= 150) return OIL_STAGES.medium;
  if (temp <= 185) return OIL_STAGES.hot;
  return OIL_STAGES.searing;
}

export function OilTempThermometerSvg({
  initialTemp = 165,
  className = '',
}: OilTempThermometerSvgProps) {
  const uid = useId();
  const [temp, setTemp] = useState(() => Math.min(220, Math.max(90, initialTemp)));
  const stage = getStage(temp);

  const ratio = (temp - 90) / (220 - 90);
  const barHeight = 20 + ratio * 124;
  const barY = 168 - barHeight;
  const smokeOpacity = temp < 150 ? 0 : Math.min(0.85, (temp - 145) / 75);
  const rippleStrength = 0.25 + ratio * 0.75;

  const oilGradId = `${uid}-oil`;
  const wokGradId = `${uid}-wok`;
  const thermoGradId = `${uid}-thermo`;
  const smokeGradId = `${uid}-smoke`;

  return (
    <section
      aria-label="中餐油温成数交互图解"
      className={[
        'rounded-2xl border border-stone-200/90 bg-[#fffdf9] p-4 shadow-sm',
        'dark:border-stone-800 dark:bg-stone-900/90',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            油温成数交互图解
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            拖动滑块观察木筷气泡、油面波纹与青烟变化
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stage.badgeClass}`}
          >
            <span>{stage.chengLabel}</span>
            <span className="opacity-80">· {stage.title}</span>
          </span>
          <span className="rounded-lg bg-stone-900 px-2.5 py-1 font-mono text-sm font-bold text-amber-300 tabular-nums dark:bg-stone-950">
            {temp}°C
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-stone-200/70 bg-[#faf5ec] dark:border-stone-800 dark:bg-stone-950/70">
        <svg
          viewBox="0 0 420 225"
          role="img"
          aria-label={`当前油温 ${temp} 摄氏度，属于${stage.chengLabel}（${stage.title}）：${stage.sensoryCue}`}
          className="h-auto w-full select-none"
        >
          <defs>
            <linearGradient id={thermoGradId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#eab308" />
              <stop offset="55%" stopColor="#ea580c" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
            <linearGradient id={oilGradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={temp >= 190 ? '#f59e0b' : '#fde047'}
                stopOpacity="0.92"
              />
              <stop
                offset="100%"
                stopColor={temp >= 190 ? '#b45309' : '#d97706'}
                stopOpacity="0.96"
              />
            </linearGradient>
            <linearGradient id={wokGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#44403c" />
              <stop offset="55%" stopColor="#292524" />
              <stop offset="100%" stopColor="#1c1917" />
            </linearGradient>
            <linearGradient id={smokeGradId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#a8a29e" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#a8a29e" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Left: Temperature gauge */}
          <g transform="translate(24, 16)">
            <rect
              x="22"
              y="14"
              width="20"
              height="156"
              rx="10"
              className="fill-stone-200/90 stroke-stone-300 dark:fill-stone-800 dark:stroke-stone-700"
              strokeWidth="1.5"
            />
            <rect
              x="25"
              y={barY}
              width="14"
              height={barHeight}
              rx="7"
              fill={`url(#${thermoGradId})`}
            />
            <circle
              cx="32"
              cy="176"
              r="14"
              className="fill-stone-200 stroke-stone-300 dark:fill-stone-800 dark:stroke-stone-700"
              strokeWidth="1.5"
            />
            <circle cx="32" cy="176" r="10.5" fill={stage.accentColor} />

            {[220, 180, 150, 120, 90].map((mark) => {
              const y = 168 - (20 + ((mark - 90) / 130) * 124);
              return (
                <g key={mark}>
                  <line
                    x1="44"
                    y1={y}
                    x2="51"
                    y2={y}
                    className="stroke-stone-400 dark:stroke-stone-500"
                    strokeWidth="1.2"
                  />
                  <text
                    x="55"
                    y={y + 3.5}
                    className="fill-stone-600 text-[9.5px] font-medium tabular-nums dark:fill-stone-400"
                  >
                    {mark}°
                  </text>
                </g>
              );
            })}
            <text
              x="32"
              y="202"
              textAnchor="middle"
              className="fill-stone-600 text-[10px] font-medium dark:fill-stone-400"
            >
              油温计
            </text>
          </g>

          {/* Right: Wok cross-section + animated oil & chopstick */}
          <g transform="translate(115, 0)">
            {/* Rising smoke wisps (visible from ~150°C upward) */}
            {smokeOpacity > 0 ? (
              <g opacity={smokeOpacity}>
                {[
                  { x: 96, d: 'M96 112 C88 92, 108 76, 98 48 C94 36, 102 26, 97 16' },
                  { x: 145, d: 'M145 108 C156 84, 134 66, 148 38 C154 26, 144 18, 150 10' },
                  { x: 194, d: 'M194 112 C184 90, 204 72, 192 44 C188 34, 198 24, 194 14' },
                ].map((wisp, index) => (
                  <path
                    key={wisp.x}
                    d={wisp.d}
                    fill="none"
                    stroke={`url(#${smokeGradId})`}
                    strokeWidth={temp >= 195 ? 4.5 : 2.6}
                    strokeLinecap="round"
                  >
                    <animateTransform
                      attributeName="transform"
                      type="translate"
                      values="0 6; 0 -8; 0 6"
                      dur={`${2.1 - index * 0.25}s`}
                      repeatCount="indefinite"
                    />
                  </path>
                ))}
                <text
                  x="220"
                  y="44"
                  className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400"
                >
                  {temp >= 190 ? '明显青烟' : '初起微烟'}
                </text>
              </g>
            ) : (
              <text
                x="212"
                y="46"
                className="fill-stone-400 text-[10px] dark:fill-stone-500"
              >
                无青烟
              </text>
            )}

            {/* Wok outer handles */}
            <path
              d="M20 116 L4 108 C1 106 2 101 6 102 L26 109 Z"
              fill="#57534e"
            />
            <path
              d="M270 116 L286 108 C289 106 288 101 284 102 L264 109 Z"
              fill="#57534e"
            />

            {/* Wok body */}
            <path
              d="M22 114 C30 176, 86 202, 145 202 C204 202, 260 176, 268 114 Z"
              fill={`url(#${wokGradId})`}
              stroke="#57534e"
              strokeWidth="2"
            />

            {/* Oil pool inside wok */}
            <path
              d="M44 134 C54 176, 98 193, 145 193 C192 193, 236 176, 246 134 Z"
              fill={`url(#${oilGradId})`}
            />
            <ellipse
              cx="145"
              cy="134"
              rx="101"
              ry="14"
              fill={temp >= 190 ? '#fbbf24' : '#fef08a'}
              fillOpacity="0.65"
            />

            {/* Animated oil ripples */}
            <ellipse
              cx="145"
              cy="134"
              rx={52 + ratio * 26}
              ry={6 + ratio * 4}
              fill="none"
              stroke="#fffbeb"
              strokeWidth={1 + ratio * 1.1}
              strokeOpacity={rippleStrength * 0.75}
              strokeDasharray={temp >= 160 ? '6 4' : '12 8'}
            >
              <animate
                attributeName="rx"
                values={`${44 + ratio * 22};${64 + ratio * 26};${44 + ratio * 22}`}
                dur={`${1.9 - ratio * 0.9}s`}
                repeatCount="indefinite"
              />
            </ellipse>
            <ellipse
              cx="145"
              cy="134"
              rx={28 + ratio * 18}
              ry={3.5 + ratio * 2.5}
              fill="none"
              stroke="#fef3c7"
              strokeWidth="1.2"
              strokeOpacity={rippleStrength * 0.8}
            />

            {/* Wooden chopstick dipped into oil */}
            <g>
              <polygon
                points="139,18 148,18 146,166 141,166"
                fill="#b45309"
                stroke="#78350f"
                strokeWidth="1"
              />
              <line
                x1="143.5"
                y1="20"
                x2="143.5"
                y2="164"
                stroke="#fde68a"
                strokeOpacity="0.35"
                strokeWidth="1.2"
              />
              <text
                x="155"
                y="34"
                className="fill-stone-600 text-[10px] font-medium dark:fill-stone-300"
              >
                干木筷试温
              </text>
            </g>

            {/* Chopstick bubbles scaling dynamically with temperature */}
            <g>
              {BUBBLE_SEEDS.filter((b) => temp >= b.minT).map((bubble, idx) => (
                <circle
                  key={idx}
                  cx={143.5 + bubble.dx}
                  cy={bubble.y}
                  r={bubble.r * (0.85 + ratio * 0.35)}
                  fill="#fffbeb"
                  fillOpacity="0.88"
                  stroke="#d97706"
                  strokeWidth="0.7"
                >
                  <animate
                    attributeName="cy"
                    values={`${bubble.y + 10};${bubble.y - 14}`}
                    dur={bubble.dur}
                    begin={bubble.delay}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.9;0.95;0"
                    dur={bubble.dur}
                    begin={bubble.delay}
                    repeatCount="indefinite"
                  />
                </circle>
              ))}
            </g>

            {/* Subtle burner glow under wok */}
            <ellipse
              cx="145"
              cy="208"
              rx={38 + ratio * 40}
              ry="5"
              fill={stage.accentColor}
              fillOpacity={0.25 + ratio * 0.45}
            />
          </g>
        </svg>
      </div>

      {/* Slider & Presets */}
      <div className="mt-3.5 space-y-2.5">
        <div className="flex items-center gap-3">
          <label
            htmlFor={`${uid}-slider`}
            className="shrink-0 text-xs font-medium text-stone-600 dark:text-stone-400"
          >
            调节油温
          </label>
          <input
            id={`${uid}-slider`}
            type="range"
            min={90}
            max={220}
            step={5}
            value={temp}
            onChange={(event) => setTemp(Number(event.target.value))}
            className="h-2 flex-1 cursor-pointer accent-orange-600 dark:accent-orange-500"
          />
          <span className="w-16 text-right text-xs font-medium text-stone-600 tabular-nums dark:text-stone-400">
            {stage.rangeLabel}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => {
            const active = Math.abs(temp - preset.temp) <= 10;
            return (
              <button
                key={preset.temp}
                type="button"
                aria-pressed={active}
                onClick={() => setTemp(preset.temp)}
                className={[
                  'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                  active
                    ? 'border-orange-500 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800',
                ].join(' ')}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sensory cue & best-for dishes */}
      <div className="mt-3 grid gap-2 rounded-xl bg-stone-100/80 p-3 text-xs dark:bg-stone-800/60 sm:grid-cols-2">
        <div>
          <span className="font-semibold text-stone-800 dark:text-stone-100">
            感官判断：
          </span>
          <span className="text-stone-600 dark:text-stone-300">{stage.sensoryCue}</span>
        </div>
        <div>
          <span className="font-semibold text-stone-800 dark:text-stone-100">
            传热原理：
          </span>
          <span className="text-stone-600 dark:text-stone-300">{stage.scienceNote}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
          <span className="font-semibold text-stone-800 dark:text-stone-100">
            适用菜例：
          </span>
          {stage.bestFor.map((dish) => (
            <span
              key={dish}
              className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-stone-700 shadow-xs dark:bg-stone-900 dark:text-stone-300"
            >
              {dish}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
