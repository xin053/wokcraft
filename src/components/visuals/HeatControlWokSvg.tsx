import { useId, useState } from 'react';

export type FlameLevelId = 'low' | 'medium_low' | 'medium' | 'high';
export type WokTechniqueId = 'hot_wok_cold_oil' | 'vinegar_rim' | 'high_heat_reduce';

export interface HeatControlWokSvgProps {
  initialFlame?: FlameLevelId;
  initialTechnique?: WokTechniqueId;
  className?: string;
}

interface FlameMeta {
  id: FlameLevelId;
  label: string;
  tempText: string;
  flameScale: number;
  glowOpacity: number;
  flameNote: string;
}

interface TechniqueMeta {
  id: WokTechniqueId;
  label: string;
  recommendedFlame: FlameLevelId;
  badgeText: string;
  explanation: string;
}

const FLAMES: readonly FlameMeta[] = [
  {
    id: 'low',
    label: '小火',
    tempText: '110–140°C',
    flameScale: 0.42,
    glowOpacity: 0.22,
    flameNote: '中心微蓝小火苗，适合炒糖色、煸香香料与微沸慢炖',
  },
  {
    id: 'medium_low',
    label: '中小火',
    tempText: '140–170°C',
    flameScale: 0.64,
    glowOpacity: 0.42,
    flameNote: '火苗触及锅底中心，适合煎鱼定型、滑蛋与焖煮入味',
  },
  {
    id: 'medium',
    label: '中火',
    tempText: '170–200°C',
    flameScale: 0.84,
    glowOpacity: 0.65,
    flameNote: '内外圈蓝焰稳定贴底，适合大多数家常小炒与红烧收味',
  },
  {
    id: 'high',
    label: '大火',
    tempText: '210–250°C',
    flameScale: 1.08,
    glowOpacity: 0.92,
    flameNote: '火焰环抱锅底外缘，瞬间汽化表面水汽并激发锅气美拉德反应',
  },
];

const TECHNIQUES: readonly TechniqueMeta[] = [
  {
    id: 'hot_wok_cold_oil',
    label: '热锅冷油',
    recommendedFlame: 'medium',
    badgeText: '莱顿弗罗斯特防粘油膜',
    explanation:
      '干烧空锅至锅壁微冒青烟（约 190°C）使铁分子微孔热胀收紧，倒入冷油晃匀瞬间形成致密滑动油膜，下肉丝/鸡蛋物理不粘。',
  },
  {
    id: 'vinegar_rim',
    label: '锅边淋醋',
    recommendedFlame: 'high',
    badgeText: '锅壁瞬时气化酯香',
    explanation:
      '顺着炽热的锅壁边缘淋入陈醋/料酒，高温让刺激性挥发酸瞬间蒸发，同时与油脂及氨基酸反应生成浓郁复合酯香，香而不呛。',
  },
  {
    id: 'high_heat_reduce',
    label: '大火收汁',
    recommendedFlame: 'high',
    badgeText: '快速蒸发浓稠挂汁',
    explanation:
      '最后阶段开大火不断翻炒/推勺，让多余水分剧烈蒸发、糖分与淀粉快速浓缩成亮泽卤汁，牢牢包裹每块食材表面。',
  },
];

export function HeatControlWokSvg({
  initialFlame = 'high',
  initialTechnique = 'hot_wok_cold_oil',
  className = '',
}: HeatControlWokSvgProps) {
  const uid = useId();
  const [flameId, setFlameId] = useState<FlameLevelId>(initialFlame);
  const [techniqueId, setTechniqueId] = useState<WokTechniqueId>(initialTechnique);

  const flame = FLAMES.find((item) => item.id === flameId) ?? FLAMES[3]!;
  const technique =
    TECHNIQUES.find((item) => item.id === techniqueId) ?? TECHNIQUES[0]!;

  const wokHeatGradId = `${uid}-wok-heat`;
  const oilFilmGradId = `${uid}-oil-film`;
  const steamGradId = `${uid}-steam`;

  const handleTechniqueSelect = (tech: TechniqueMeta) => {
    setTechniqueId(tech.id);
    setFlameId(tech.recommendedFlame);
  };

  const showWokHei = flame.id === 'high';

  return (
    <section
      aria-label="火候与中式炒锅传热交互图解"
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
            火候控制与锅内热力学图解
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            切换火焰档位与经典技法，观察锅底温场、油膜与气化动态
          </p>
        </div>
        <span className="rounded-lg bg-stone-900 px-2.5 py-1 font-mono text-xs font-semibold text-orange-300 tabular-nums dark:bg-stone-950">
          锅底 {flame.tempText}
        </span>
      </div>

      {/* Controls: Flame + Technique */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="火力档位">
          <span className="mr-1 text-xs font-medium text-stone-500 dark:text-stone-400">
            火力
          </span>
          {FLAMES.map((item) => {
            const active = item.id === flame.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFlameId(item.id)}
                className={[
                  'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                  active
                    ? 'border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-500 dark:text-stone-950'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800',
                ].join(' ')}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="烹调技法模式">
          <span className="mr-1 text-xs font-medium text-stone-500 dark:text-stone-400">
            技法
          </span>
          {TECHNIQUES.map((tech) => {
            const active = tech.id === technique.id;
            return (
              <button
                key={tech.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleTechniqueSelect(tech)}
                className={[
                  'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                  active
                    ? 'border-orange-600 bg-orange-600 text-white dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800',
                ].join(' ')}
              >
                {tech.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Wok Thermal SVG */}
      <div className="overflow-hidden rounded-xl border border-stone-200/70 bg-[#faf5ec] dark:border-stone-800 dark:bg-stone-950/75">
        <svg
          viewBox="0 0 440 232"
          role="img"
          aria-label={`当前${flame.label}（${flame.tempText}），技法为${technique.label}（${technique.badgeText}）`}
          className="h-auto w-full select-none"
        >
          <defs>
            <radialGradient id={wokHeatGradId} cx="50%" cy="94%" r="68%">
              <stop offset="0%" stopColor="#ef4444" stopOpacity={flame.glowOpacity} />
              <stop offset="45%" stopColor="#f97316" stopOpacity={flame.glowOpacity * 0.72} />
              <stop offset="80%" stopColor="#44403c" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#292524" stopOpacity="1" />
            </radialGradient>
            <linearGradient id={oilFilmGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.3" />
              <stop offset="50%" stopColor="#fde047" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.3" />
            </linearGradient>
            <linearGradient id={steamGradId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#d6d3d1" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#d6d3d1" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Gas stove grates */}
          <rect x="130" y="202" width="180" height="10" rx="5" fill="#44403c" />
          <rect x="166" y="193" width="108" height="11" rx="4" fill="#57534e" />

          {/* Dynamic Flame Plumes */}
          <g transform={`translate(220, 194) scale(${flame.flameScale})`}>
            {[-46, -24, 0, 24, 46].map((offset, idx) => {
              const height = idx === 2 ? 32 : idx === 1 || idx === 3 ? 28 : 22;
              return (
                <g key={offset} transform={`translate(${offset}, 0)`}>
                  <path
                    d={`M-9 0 C-10 ${-height * 0.65}, -3 ${-height}, 0 ${-height - 6} C3 ${-height}, 10 ${-height * 0.65}, 9 0 Z`}
                    fill="#f97316"
                    fillOpacity="0.9"
                  >
                    <animate
                      attributeName="d"
                      values={`M-9 0 C-10 ${-height * 0.65}, -3 ${-height}, 0 ${-height - 6} C3 ${-height}, 10 ${-height * 0.65}, 9 0 Z;M-8 0 C-9 ${-height * 0.55}, -2 ${-height + 3}, 0 ${-height - 1} C2 ${-height + 3}, 9 ${-height * 0.55}, 8 0 Z;M-9 0 C-10 ${-height * 0.65}, -3 ${-height}, 0 ${-height - 6} C3 ${-height}, 10 ${-height * 0.65}, 9 0 Z`}
                      dur={`${0.55 + (idx % 3) * 0.12}s`}
                      repeatCount="indefinite"
                    />
                  </path>
                  <path
                    d={`M-5 0 C-5 ${-height * 0.45}, -2 ${-height * 0.68}, 0 ${-height * 0.72} C2 ${-height * 0.68}, 5 ${-height * 0.45}, 5 0 Z`}
                    fill="#38bdf8"
                  />
                </g>
              );
            })}
          </g>

          {/* Wok handle */}
          <path d="M352 100 L414 78 C419 76 422 83 417 86 L356 110 Z" fill="#78350f" stroke="#451a03" strokeWidth="1.4" />
          <path d="M88 100 L68 92 C64 90 65 85 70 86 L92 94 Z" fill="#57534e" />

          {/* Main Wok shell with thermal heat gradient */}
          <path
            d="M84 98 C98 158, 152 184, 220 184 C288 184, 342 158, 356 98 L345 98 C332 150, 282 174, 220 174 C158 174, 108 150, 95 98 Z"
            fill={`url(#${wokHeatGradId})`}
            stroke="#292524"
            strokeWidth="1.5"
          />
          {/* Inner wok cavity */}
          <path
            d="M95 98 C108 150, 158 174, 220 174 C282 174, 332 150, 345 98 Z"
            fill="#1c1917"
            fillOpacity="0.12"
          />

          {/* Technique-specific overlays */}
          {technique.id === 'hot_wok_cold_oil' ? (
            <g>
              {/* Protective Leidenfrost oil film curving along inner wok wall */}
              <path
                d="M114 128 C134 162, 174 173, 220 173 C266 173, 306 162, 326 128"
                fill="none"
                stroke={`url(#${oilFilmGradId})`}
                strokeWidth="7"
                strokeLinecap="round"
              />
              {/* Floating food pieces gliding above oil film */}
              {[
                { x: 174, y: 148, w: 28, h: 11 },
                { x: 210, y: 152, w: 30, h: 11 },
                { x: 248, y: 146, w: 26, h: 11 },
              ].map((item, idx) => (
                <rect
                  key={idx}
                  x={item.x}
                  y={item.y}
                  width={item.w}
                  height={item.h}
                  rx="5"
                  fill="#fca5a5"
                  stroke="#b91c1c"
                  strokeWidth="1.2"
                />
              ))}
              {/* Callout */}
              <line x1="220" y1="173" x2="220" y2="112" stroke="#d97706" strokeWidth="1.4" strokeDasharray="3 2" />
              <rect x="148" y="88" width="144" height="22" rx="11" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.2" />
              <text x="220" y="102.5" textAnchor="middle" className="fill-amber-900 text-[10.5px] font-semibold">
                致密油膜隔离层 · 物理防粘
              </text>
            </g>
          ) : null}

          {technique.id === 'vinegar_rim' ? (
            <g>
              {/* Food in center */}
              <ellipse cx="220" cy="158" rx="48" ry="12" fill="#ea580c" fillOpacity="0.82" />
              {/* Spoon & vinegar pour onto hot upper rim */}
              <path d="M84 44 L112 68" stroke="#78716c" strokeWidth="4" strokeLinecap="round" />
              <ellipse cx="115" cy="70" rx="10" ry="5" fill="#a8a29e" />
              <path
                d="M116 74 Q118 96 112 114"
                fill="none"
                stroke="#78350f"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray="6 3"
              >
                <animate attributeName="stroke-dashoffset" values="0;-18" dur="0.9s" repeatCount="indefinite" />
              </path>
              {/* Explosive aroma vapor cloud rising from hot rim */}
              <g>
                {[114, 134, 156].map((x, idx) => (
                  <path
                    key={x}
                    d={`M${x} 112 C${x - 8} 88, ${x + 12} 72, ${x + 2} 44`}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeOpacity="0.78"
                  >
                    <animateTransform
                      attributeName="transform"
                      type="translate"
                      values="0 4; 0 -8; 0 4"
                      dur={`${1.1 + idx * 0.2}s`}
                      repeatCount="indefinite"
                    />
                  </path>
                ))}
              </g>
              <rect x="176" y="42" width="152" height="22" rx="11" fill="#ffedd5" stroke="#ea580c" strokeWidth="1.2" />
              <text x="252" y="56.5" textAnchor="middle" className="fill-orange-900 text-[10.5px] font-semibold">
                淋灼热锅边 → 瞬时气化激香
              </text>
            </g>
          ) : null}

          {technique.id === 'high_heat_reduce' ? (
            <g>
              {/* Bubbling glossy glaze sauce */}
              <path
                d="M126 142 C146 167, 180 173, 220 173 C260 173, 294 167, 314 142 Q268 150 220 144 Q172 150 126 142 Z"
                fill="#b45309"
                fillOpacity="0.92"
              />
              {[164, 194, 224, 254, 280].map((x, idx) => (
                <circle key={x} cx={x} cy={146 + (idx % 2) * 5} r="4.5" fill="#fde68a" fillOpacity="0.85">
                  <animate
                    attributeName="r"
                    values="2.5;5.5;2.5"
                    dur={`${0.75 + idx * 0.12}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              ))}
              {/* Rapid upward steam columns */}
              {[156, 198, 240, 282].map((x, idx) => (
                <path
                  key={x}
                  d={`M${x} 134 C${x - 10} 102, ${x + 12} 76, ${x} 32`}
                  fill="none"
                  stroke={`url(#${steamGradId})`}
                  strokeWidth="6"
                  strokeLinecap="round"
                >
                  <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0 8; 0 -10; 0 8"
                    dur={`${1.15 + idx * 0.18}s`}
                    repeatCount="indefinite"
                  />
                </path>
              ))}
              <rect x="150" y="34" width="142" height="22" rx="11" fill="#fee2e2" stroke="#dc2626" strokeWidth="1.2" />
              <text x="221" y="48.5" textAnchor="middle" className="fill-red-900 text-[10.5px] font-semibold">
                水汽急蒸 · 酱汁浓稠挂壁
              </text>
            </g>
          ) : null}

          {/* Wok-hei spark particles at high heat */}
          {showWokHei ? (
            <g>
              {[
                { x: 142, y: 86, dur: '1.3s' },
                { x: 204, y: 72, dur: '1.05s' },
                { x: 266, y: 78, dur: '1.2s' },
                { x: 306, y: 92, dur: '1.4s' },
              ].map((spark, idx) => (
                <circle key={idx} cx={spark.x} cy={spark.y} r="2.6" fill="#fb923c">
                  <animate
                    attributeName="cy"
                    values={`${spark.y + 18};${spark.y - 26}`}
                    dur={spark.dur}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0;1;0"
                    dur={spark.dur}
                    repeatCount="indefinite"
                  />
                </circle>
              ))}
              <text x="336" y="34" className="fill-orange-600 text-[10px] font-semibold dark:fill-orange-400">
                锅气微粒 ↑
              </text>
            </g>
          ) : null}
        </svg>
      </div>

      {/* Explanation panel */}
      <div className="mt-3 space-y-1.5 rounded-xl bg-stone-100/80 p-3 text-xs dark:bg-stone-800/60">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-orange-600/15 px-2 py-0.5 font-semibold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
            {technique.badgeText}
          </span>
          <span className="text-stone-600 dark:text-stone-300">{flame.flameNote}</span>
        </div>
        <p className="leading-relaxed text-stone-700 dark:text-stone-300">
          {technique.explanation}
        </p>
      </div>
    </section>
  );
}
