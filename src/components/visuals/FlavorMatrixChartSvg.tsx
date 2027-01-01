import { useState } from 'react';
import type { FlavorMatrix } from '@/types/domain';

export interface FlavorMatrixChartSvgProps {
  flavor?: FlavorMatrix;
  servings?: number;
  baseServings?: number;
  className?: string;
}

const DEFAULT_FLAVOR: FlavorMatrix = {
  id: 'yuxiang',
  name: '鱼香味（经典荔枝酸甜微辣）',
  description:
    '无鱼而有鱼香：以泡椒与葱姜蒜末爆出复合脂香，再借「糖醋平衡 + 生抽提鲜」形成回口微甜、酸香不呛的经典川式味型。',
  axes: {
    salty: 3.5,
    sweet: 3.5,
    sour: 4,
    spicy: 3,
    numbing: 0.5,
    umami: 4,
    aroma: 4.5,
  },
  ratio_formula: [
    {
      ingredient_id: 'sea-black-vinegar',
      ingredient_name: '陈醋',
      parts: 3,
      base_grams: 22,
      unit_hint: '约 1.5 瓷勺',
      role: '主酸提香',
      scaling_exponent: 0.82,
    },
    {
      ingredient_id: 'sea-white-sugar',
      ingredient_name: '白糖',
      parts: 2.5,
      base_grams: 18,
      unit_hint: '约 1.2 瓷勺',
      role: '柔和荔枝甜',
      scaling_exponent: 0.82,
    },
    {
      ingredient_id: 'sea-light-soy',
      ingredient_name: '生抽',
      parts: 2,
      base_grams: 15,
      unit_hint: '约 1 瓷勺',
      role: '底咸提鲜',
      scaling_exponent: 0.8,
    },
    {
      ingredient_id: 'sea-doubanjiang',
      ingredient_name: '郫县豆瓣/泡椒',
      parts: 1.5,
      base_grams: 14,
      unit_hint: '约 1 勺',
      role: '红油辣香',
      scaling_exponent: 0.85,
    },
    {
      ingredient_id: 'sea-cooking-wine',
      ingredient_name: '黄酒/料酒',
      parts: 1,
      base_grams: 10,
      unit_hint: '约 0.7 瓷勺',
      role: '去腥增酯香',
      scaling_exponent: 0.85,
    },
    {
      ingredient_id: 'sea-starch',
      ingredient_name: '水淀粉',
      parts: 1,
      base_grams: 8,
      unit_hint: '约半勺干淀粉调水',
      role: '收汁挂壁',
      scaling_exponent: 0.9,
    },
  ],
  representative_recipe_ids: ['yuxiang-rousi', 'yuxiang-qiezi'],
};

const FLAVOR_AXES: ReadonlyArray<{
  key: keyof FlavorMatrix['axes'];
  label: string;
}> = [
  { key: 'salty', label: '咸' },
  { key: 'sweet', label: '甜' },
  { key: 'sour', label: '酸' },
  { key: 'spicy', label: '辣' },
  { key: 'numbing', label: '麻' },
  { key: 'umami', label: '鲜' },
  { key: 'aroma', label: '香' },
];

const SEGMENT_COLORS = [
  '#c2410c',
  '#ea580c',
  '#d97706',
  '#059669',
  '#0284c7',
  '#7c3aed',
  '#db2777',
] as const;

const CX = 150;
const CY = 136;
const R = 92;

function axisPoint(index: number, ratio: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / FLAVOR_AXES.length;
  return {
    x: CX + Math.cos(angle) * R * ratio,
    y: CY + Math.sin(angle) * R * ratio,
  };
}

function formatGrams(grams: number): string {
  if (grams >= 20) return `${Math.round(grams)}g`;
  return `${(Math.round(grams * 2) / 2).toFixed(grams % 1 === 0 ? 0 : 1)}g`;
}

export function FlavorMatrixChartSvg({
  flavor,
  servings,
  baseServings = 2,
  className = '',
}: FlavorMatrixChartSvgProps) {
  const activeFlavor = flavor ?? DEFAULT_FLAVOR;
  const [internalServings, setInternalServings] = useState(baseServings);
  const isControlled = servings !== undefined;
  const effectiveServings = Math.max(1, isControlled ? servings : internalServings);

  const scaleFactor = effectiveServings / Math.max(1, baseServings);

  const scaledFormula = activeFlavor.ratio_formula.map((item) => {
    const exp = item.scaling_exponent > 0 ? item.scaling_exponent : 0.82;
    const scaledGrams = item.base_grams * Math.pow(scaleFactor, exp);
    return {
      ...item,
      scaledGrams,
    };
  });

  const totalGrams = scaledFormula.reduce((sum, item) => sum + item.scaledGrams, 0);
  const safeTotalGrams = totalGrams > 0 ? totalGrams : 1;

  const axisValues = FLAVOR_AXES.map((axis) => activeFlavor.axes[axis.key]);
  const maxAxisVal = Math.max(5, ...axisValues);

  const radarPoints = axisValues
    .map((val, idx) => {
      const pt = axisPoint(idx, Math.max(0, Math.min(maxAxisVal, val)) / maxAxisVal);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  // Precompute stacked bar segments in SVG coordinate width 320
  const BAR_WIDTH = 320;
  let runningX = 0;
  const barSegments = scaledFormula.map((item, idx) => {
    const pct = item.scaledGrams / safeTotalGrams;
    const width = pct * BAR_WIDTH;
    const seg = {
      ...item,
      pct,
      x: runningX,
      width,
      color: SEGMENT_COLORS[idx % SEGMENT_COLORS.length]!,
    };
    runningX += width;
    return seg;
  });

  return (
    <section
      aria-label={`${activeFlavor.name} 七维风味与调料配比可视化`}
      className={[
        'rounded-2xl border border-stone-200/90 bg-[#fffdf9] p-4 shadow-sm',
        'dark:border-stone-800 dark:bg-stone-900/90',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            {activeFlavor.name}
          </h3>
          <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-stone-500 dark:text-stone-400">
            {activeFlavor.description}
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs dark:border-stone-700 dark:bg-stone-800/80">
          <span className="text-stone-500 dark:text-stone-400">份量换算</span>
          {isControlled ? (
            <span className="font-semibold text-orange-700 tabular-nums dark:text-orange-300">
              {effectiveServings} 人份
            </span>
          ) : (
            <div className="inline-flex items-center gap-1">
              {[1, 2, 4, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={effectiveServings === n}
                  onClick={() => setInternalServings(n)}
                  className={[
                    'rounded px-1.5 py-0.5 font-medium tabular-nums transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-600',
                    effectiveServings === n
                      ? 'bg-orange-600 text-white dark:bg-orange-500 dark:text-stone-950'
                      : 'text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-700',
                  ].join(' ')}
                >
                  {n}人
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        {/* 7-Axis Heptagon Radar */}
        <div className="overflow-hidden rounded-xl border border-stone-200/70 bg-[#faf5ec] p-2 dark:border-stone-800 dark:bg-stone-950/70">
          <svg
            viewBox="0 0 300 272"
            role="img"
            aria-label={`${activeFlavor.name} 七维风味雷达图`}
            className="mx-auto h-auto w-full max-w-[270px] select-none"
          >
            {/* Concentric heptagon grid */}
            {[0.2, 0.4, 0.6, 0.8, 1].map((ring) => (
              <polygon
                key={ring}
                points={FLAVOR_AXES.map((_, idx) => {
                  const pt = axisPoint(idx, ring);
                  return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                }).join(' ')}
                fill={ring === 1 ? 'rgba(234,88,12,0.04)' : 'none'}
                className="stroke-stone-300 dark:stroke-stone-700"
                strokeWidth={ring === 1 ? 1.3 : 0.85}
              />
            ))}

            {/* Spokes & Axis Labels */}
            {FLAVOR_AXES.map((axis, idx) => {
              const outer = axisPoint(idx, 1);
              const labelPt = axisPoint(idx, 1.24);
              const val = activeFlavor.axes[axis.key];
              return (
                <g key={axis.key}>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={outer.x}
                    y2={outer.y}
                    className="stroke-stone-300 dark:stroke-stone-700"
                    strokeWidth="0.95"
                  />
                  <text
                    x={labelPt.x}
                    y={labelPt.y}
                    textAnchor="middle"
                    className="fill-stone-800 text-[12px] font-semibold dark:fill-stone-200"
                  >
                    {axis.label}
                  </text>
                  <text
                    x={labelPt.x}
                    y={labelPt.y + 12}
                    textAnchor="middle"
                    className="fill-stone-500 text-[9.5px] tabular-nums dark:fill-stone-400"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Flavor polygon */}
            <polygon
              points={radarPoints}
              fill="#ea580c"
              fillOpacity="0.24"
              stroke="#ea580c"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />

            {/* Vertex nodes */}
            {axisValues.map((val, idx) => {
              const pt = axisPoint(idx, Math.max(0, Math.min(maxAxisVal, val)) / maxAxisVal);
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r="3.8"
                  fill="#ea580c"
                  className="stroke-white dark:stroke-stone-900"
                  strokeWidth="1.5"
                />
              );
            })}
          </svg>
        </div>

        {/* Dynamic Proportional Stacked Bar & Nonlinear Ratio Formula */}
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-800 dark:text-stone-100">
                黄金味汁比例（非线性调料换算）
              </span>
              <span className="font-medium text-stone-500 tabular-nums dark:text-stone-400">
                合计约 {formatGrams(totalGrams)}
              </span>
            </div>

            <svg
              viewBox={`0 0 ${BAR_WIDTH} 28`}
              role="img"
              aria-label="味汁调料比例堆叠条形图"
              className="h-7 w-full overflow-hidden rounded-lg"
            >
              {barSegments.map((seg) => (
                <g key={seg.ingredient_id}>
                  <rect
                    x={seg.x}
                    y="0"
                    width={Math.max(0, seg.width)}
                    height="28"
                    fill={seg.color}
                  >
                    <title>
                      {seg.ingredient_name}：{formatGrams(seg.scaledGrams)}（{Math.round(seg.pct * 100)}%）
                    </title>
                  </rect>
                  {seg.width >= 36 ? (
                    <text
                      x={seg.x + seg.width / 2}
                      y="17.5"
                      textAnchor="middle"
                      fill="#ffffff"
                      className="text-[10px] font-semibold tabular-nums"
                    >
                      {Math.round(seg.pct * 100)}%
                    </text>
                  ) : null}
                </g>
              ))}
            </svg>
          </div>

          <ul className="divide-y divide-stone-200/70 rounded-xl border border-stone-200/80 bg-stone-50/70 text-xs dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-950/40">
            {barSegments.map((seg) => (
              <li
                key={seg.ingredient_id}
                className="flex items-center justify-between gap-2 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-semibold text-stone-900 dark:text-stone-100">
                    {seg.ingredient_name}
                  </span>
                  <span className="hidden text-[11px] text-stone-500 sm:inline dark:text-stone-400">
                    {seg.role}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                  <span className="rounded bg-stone-200/70 px-1.5 py-0.5 text-[11px] text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                    {seg.parts} 份
                  </span>
                  <span className="w-12 text-right font-semibold text-orange-700 dark:text-orange-300">
                    {formatGrams(seg.scaledGrams)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
