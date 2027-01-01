import { useMemo, useState } from 'react';
import type { CookwareItem } from '@/types/domain';

export interface CookwareRadarSvgProps {
  cookware?: CookwareItem[];
  initialSelectedIds?: string[];
  className?: string;
}

const DEFAULT_COOKWARE: CookwareItem[] = [
  {
    id: 'carbon-steel-wok',
    name: '熟铁炒锅',
    category: '锅具',
    beginner_priority: 1,
    price_min_cny: 120,
    price_max_cny: 280,
    use_cases: ['猛火爆炒', '颠勺出锅气', '滑炒肉丝'],
    buying_guide: '首选 32cm 氮化或手工锻打熟铁锅，锅壁薄、导热极快。',
    seasoning_and_care: '开锅润油，用后温水刷净烧干抹薄油防锈。',
    metrics: { heat_speed: 5, heat_retention: 3, weight: 4, non_stick: 3.5, care_ease: 3 },
    svg_asset_id: 'carbon-steel-wok',
  },
  {
    id: 'cast-iron-pot',
    name: '铸铁炖锅',
    category: '锅具',
    beginner_priority: 2,
    price_min_cny: 180,
    price_max_cny: 520,
    use_cases: ['红烧焖肉', '砂锅煲汤', '低温慢炖'],
    buying_guide: '厚重聚热、密封性好，适合炖煮但不适合单手颠勺。',
    seasoning_and_care: '珐琅铸铁防锈省心，避免骤冷骤热与金属硬铲刮擦。',
    metrics: { heat_speed: 2.5, heat_retention: 5, weight: 1.5, non_stick: 3.5, care_ease: 3.5 },
    svg_asset_id: 'cast-iron-pot',
  },
  {
    id: 'nonstick-pan',
    name: '涂层不粘锅',
    category: '锅具',
    beginner_priority: 1,
    price_min_cny: 90,
    price_max_cny: 240,
    use_cases: ['煎蛋摊饼', '煎鱼煎豆腐', '少油快手菜'],
    buying_guide: '新手必备第二口锅，忌干烧与超 240°C 大火爆炒，属耗材定期更换。',
    seasoning_and_care: '搭配硅胶/木铲，放凉后海绵清洗可显著延长涂层寿命。',
    metrics: { heat_speed: 3.5, heat_retention: 2.5, weight: 4.5, non_stick: 5, care_ease: 4.5 },
    svg_asset_id: 'nonstick-pan',
  },
  {
    id: 'stainless-clad-pan',
    name: '不锈钢复合锅',
    category: '锅具',
    beginner_priority: 3,
    price_min_cny: 220,
    price_max_cny: 600,
    use_cases: ['酸汤番茄菜', '煎牛排/做酱汁', '焯水煮面'],
    buying_guide: '耐酸碱不串味、无涂层寿命极长，需掌握水珠测试防粘。',
    seasoning_and_care: '耐洗碗机与钢丝球，顽固焦渍加小苏打煮沸即净。',
    metrics: { heat_speed: 4, heat_retention: 4, weight: 3.5, non_stick: 2.5, care_ease: 5 },
    svg_asset_id: 'stainless-clad-pan',
  },
];

const AXES: ReadonlyArray<{
  key: keyof CookwareItem['metrics'];
  label: string;
}> = [
  { key: 'heat_speed', label: '导热速度' },
  { key: 'heat_retention', label: '蓄热能力' },
  { key: 'weight', label: '轻便手感' },
  { key: 'non_stick', label: '防粘程度' },
  { key: 'care_ease', label: '保养省心' },
];

const SERIES_PALETTE = [
  { stroke: '#ea580c', fill: '#ea580c', badge: 'bg-orange-600' },
  { stroke: '#059669', fill: '#059669', badge: 'bg-emerald-600' },
  { stroke: '#2563eb', fill: '#2563eb', badge: 'bg-blue-600' },
] as const;

const CENTER_X = 180;
const CENTER_Y = 154;
const RADIUS = 104;

function polarPoint(axisIndex: number, ratio: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (axisIndex * 2 * Math.PI) / AXES.length;
  return {
    x: CENTER_X + Math.cos(angle) * RADIUS * ratio,
    y: CENTER_Y + Math.sin(angle) * RADIUS * ratio,
  };
}

function polygonPoints(values: number[], maxScale: number): string {
  return values
    .map((value, idx) => {
      const clamped = Math.max(0, Math.min(maxScale, value)) / maxScale;
      const pt = polarPoint(idx, clamped);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');
}

export function CookwareRadarSvg({
  cookware,
  initialSelectedIds,
  className = '',
}: CookwareRadarSvgProps) {
  const items = useMemo(
    () => (cookware && cookware.length > 0 ? cookware : DEFAULT_COOKWARE),
    [cookware],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      return initialSelectedIds.slice(0, 3);
    }
    return items.slice(0, Math.min(3, items.length)).map((item) => item.id);
  });

  const activeItems = useMemo(() => {
    const matched = selectedIds
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is CookwareItem => item !== undefined);
    if (matched.length > 0) return matched;
    return items.slice(0, Math.min(2, items.length));
  }, [items, selectedIds]);

  const maxScale = useMemo(() => {
    let highest = 5;
    for (const item of items) {
      for (const axis of AXES) {
        const val = item.metrics[axis.key];
        if (val > highest) highest = val;
      }
    }
    if (highest > 10) return 100;
    if (highest > 5) return 10;
    return 5;
  }, [items]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((itemId) => itemId !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  return (
    <section
      aria-label="厨具特性五维雷达对比图"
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
            厨具特性雷达对比
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            点选 1–3 种厨具同屏对比五维性能（满分 {maxScale} 分）
          </p>
        </div>
        <span className="text-xs font-medium text-stone-500 tabular-nums dark:text-stone-400">
          已选 {activeItems.length}/3
        </span>
      </div>

      {/* Toggle selector pills */}
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="选择对比厨具">
        {items.map((item) => {
          const activeIndex = activeItems.findIndex((active) => active.id === item.id);
          const isSelected = activeIndex !== -1;
          const color = isSelected
            ? SERIES_PALETTE[activeIndex % SERIES_PALETTE.length]!
            : null;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggleItem(item.id)}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                isSelected
                  ? 'border-stone-800 bg-stone-900 text-white dark:border-stone-200 dark:bg-stone-100 dark:text-stone-950'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800',
              ].join(' ')}
            >
              <span
                className={`h-2 w-2 rounded-full ${color ? color.badge : 'bg-stone-300 dark:bg-stone-600'}`}
                aria-hidden="true"
              />
              <span>{item.name}</span>
            </button>
          );
        })}
      </div>

      <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        {/* Pentagon Radar SVG */}
        <div className="overflow-hidden rounded-xl border border-stone-200/70 bg-[#faf5ec] p-2 dark:border-stone-800 dark:bg-stone-950/70">
          <svg
            viewBox="0 0 360 300"
            role="img"
            aria-label={`正在对比：${activeItems.map((i) => i.name).join('、')}`}
            className="mx-auto h-auto w-full max-w-[340px] select-none"
          >
            {/* Concentric grid rings */}
            {[0.2, 0.4, 0.6, 0.8, 1].map((ring) => (
              <polygon
                key={ring}
                points={AXES.map((_, idx) => {
                  const pt = polarPoint(idx, ring);
                  return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                }).join(' ')}
                fill={ring === 1 ? 'rgba(214,211,209,0.14)' : 'none'}
                className="stroke-stone-300 dark:stroke-stone-700"
                strokeWidth={ring === 1 ? 1.4 : 0.9}
              />
            ))}

            {/* Axis spokes & labels */}
            {AXES.map((axis, idx) => {
              const outer = polarPoint(idx, 1);
              const labelPt = polarPoint(idx, 1.24);
              return (
                <g key={axis.key}>
                  <line
                    x1={CENTER_X}
                    y1={CENTER_Y}
                    x2={outer.x}
                    y2={outer.y}
                    className="stroke-stone-300 dark:stroke-stone-700"
                    strokeWidth="1"
                  />
                  <text
                    x={labelPt.x}
                    y={labelPt.y + 4}
                    textAnchor="middle"
                    className="fill-stone-700 text-[11.5px] font-semibold dark:fill-stone-300"
                  >
                    {axis.label}
                  </text>
                </g>
              );
            })}

            {/* Data polygons */}
            {activeItems.map((item, seriesIdx) => {
              const palette = SERIES_PALETTE[seriesIdx % SERIES_PALETTE.length]!;
              const vals = AXES.map((axis) => item.metrics[axis.key]);
              return (
                <g key={item.id}>
                  <polygon
                    points={polygonPoints(vals, maxScale)}
                    fill={palette.fill}
                    fillOpacity="0.18"
                    stroke={palette.stroke}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  {vals.map((val, axisIdx) => {
                    const pt = polarPoint(
                      axisIdx,
                      Math.max(0, Math.min(maxScale, val)) / maxScale,
                    );
                    return (
                      <circle
                        key={axisIdx}
                        cx={pt.x}
                        cy={pt.y}
                        r="3.8"
                        fill={palette.stroke}
                        className="stroke-white dark:stroke-stone-900"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Comparison Breakdown Table */}
        <div className="space-y-2.5">
          <div className="overflow-x-auto rounded-xl border border-stone-200/80 dark:border-stone-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200/80 bg-stone-100/80 dark:border-stone-800 dark:bg-stone-800/70">
                  <th className="px-2.5 py-2 font-semibold text-stone-700 dark:text-stone-300">
                    维度
                  </th>
                  {activeItems.map((item, idx) => {
                    const palette = SERIES_PALETTE[idx % SERIES_PALETTE.length]!;
                    return (
                      <th
                        key={item.id}
                        className="px-2.5 py-2 font-semibold text-stone-800 dark:text-stone-100"
                      >
                        <span className="inline-flex items-center gap-1">
                          <span
                            className={`h-2 w-2 rounded-full ${palette.badge}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.name}</span>
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/60 dark:divide-stone-800/80">
                {AXES.map((axis) => (
                  <tr key={axis.key}>
                    <td className="px-2.5 py-1.5 text-stone-600 dark:text-stone-400">
                      {axis.label}
                    </td>
                    {activeItems.map((item) => (
                      <td
                        key={item.id}
                        className="px-2.5 py-1.5 font-semibold text-stone-900 tabular-nums dark:text-stone-100"
                      >
                        {item.metrics[axis.key]}
                        <span className="font-normal text-stone-400">/{maxScale}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-1.5">
            {activeItems.map((item, idx) => {
              const palette = SERIES_PALETTE[idx % SERIES_PALETTE.length]!;
              return (
                <div
                  key={item.id}
                  className="rounded-lg bg-stone-100/75 px-3 py-2 text-xs dark:bg-stone-800/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900 dark:text-stone-100">
                      <span
                        className={`h-2 w-2 rounded-full ${palette.badge}`}
                        aria-hidden="true"
                      />
                      {item.name}
                    </span>
                    <span className="text-[11px] text-stone-500 tabular-nums dark:text-stone-400">
                      ¥{item.price_min_cny}–{item.price_max_cny}
                    </span>
                  </div>
                  <p className="mt-0.5 text-stone-600 dark:text-stone-300">
                    {item.buying_guide}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
