import { useState } from 'react';

export type KnifeCutId =
  | 'pian'
  | 'si'
  | 'ding'
  | 'gundao'
  | 'mo'
  | 'paisong'
  | 'shizihuadao'
  | 'dingdao';

export interface KnifeCutVisualizerSvgProps {
  initialCut?: KnifeCutId;
  className?: string;
}

interface KnifeCutMeta {
  id: KnifeCutId;
  name: string;
  specSize: string;
  heatSpeed: string;
  heatLevel: 1 | 2 | 3 | 4 | 5;
  flavorArea: string;
  flavorLevel: 1 | 2 | 3 | 4 | 5;
  principle: string;
  dishes: readonly string[];
}

const KNIFE_CUTS: readonly KnifeCutMeta[] = [
  {
    id: 'pian',
    name: '片',
    specSize: '厚 1.5–3mm 均匀薄片',
    heatSpeed: '极快（15–30s 断生）',
    heatLevel: 5,
    flavorArea: '高（双面大接触面）',
    flavorLevel: 4,
    principle: '厚度越一致，热传导同步性越高；薄片能迅速滑熟并均匀挂芡。',
    dishes: ['回锅肉', '水煮肉片', '清炒莴笋片'],
  },
  {
    id: 'si',
    name: '丝',
    specSize: '2×2mm 火柴棍细丝 / 4mm 粗丝',
    heatSpeed: '极快（20–40s 成熟）',
    heatLevel: 5,
    flavorArea: '极高（四面裹汁）',
    flavorLevel: 5,
    principle: '先片后切丝，比表面积激增，极适合猛火快炒与酱汁挂味；土豆丝切后泡水去游离淀粉更脆。',
    dishes: ['青椒肉丝', '鱼香肉丝', '酸辣土豆丝'],
  },
  {
    id: 'ding',
    name: '丁',
    specSize: '1–1.5cm 规整立方丁',
    heatSpeed: '快（1–2min 透心）',
    heatLevel: 4,
    flavorArea: '中高（粒粒独立裹酱）',
    flavorLevel: 4,
    principle: '先切条再横切成等边小方丁，保证主配料（鸡丁、花生、葱段）受热节奏与入口质感一致。',
    dishes: ['宫保鸡丁', '辣子鸡丁', '酱爆鸡丁'],
  },
  {
    id: 'gundao',
    name: '滚刀块',
    specSize: '斜切 45° + 滚转 90°',
    heatSpeed: '中等（适合炖焖/烧）',
    heatLevel: 3,
    flavorArea: '高（多斜剖面吸汁）',
    flavorLevel: 4,
    principle: '每一刀滚转食材产生不规则斜切面，相比直切方块显著增大受热与吸汁面积，且不易炖烂碎散。',
    dishes: ['地三鲜', '红烧茄子', '胡萝卜炖牛腩'],
  },
  {
    id: 'mo',
    name: '末',
    specSize: '1–2mm 细碎颗粒',
    heatSpeed: '瞬间释香（5–10s 易焦）',
    heatLevel: 5,
    flavorArea: '最大（细胞充分破壁）',
    flavorLevel: 5,
    principle: '大量切破细胞壁释放蒜素、姜辣素等风味物质；爆香时需控温防焦，或分两次下锅增香。',
    dishes: ['蒜蓉西兰花', '鱼香茄子', '麻婆豆腐肉末'],
  },
  {
    id: 'paisong',
    name: '拍松',
    specSize: '刀面平拍震裂纤维',
    heatSpeed: '快（裂隙导热入味）',
    heatLevel: 4,
    flavorArea: '极高（粗糙断口挂汁）',
    flavorLevel: 5,
    principle: '相比锋利刀口的光滑切面，拍松制造粗糙不规则纤维断口，让凉拌汁牢牢吸附在瓜肉裂隙中。',
    dishes: ['拍黄瓜', '拍蒜呛炒', '拍松姜块炖汤'],
  },
  {
    id: 'shizihuadao',
    name: '十字花刀',
    specSize: '45° 斜片 + 90° 交叉深切 3/4',
    heatSpeed: '极快（受热卷曲成型）',
    heatLevel: 5,
    flavorArea: '极高（蜂窝状兜汁）',
    flavorLevel: 5,
    principle: '切断致密筋膜防止加热过度回缩，受热后花刀迅速绽放成麦穗/荔枝纹，兜住浓稠酱汁。',
    dishes: ['爆炒腰花', '鱿鱼卷', '松鼠鳜鱼'],
  },
  {
    id: 'dingdao',
    name: '顶刀切肉',
    specSize: '刀刃垂直 90° 切断肌纤维',
    heatSpeed: '快（热渗透更均匀）',
    heatLevel: 4,
    flavorArea: '高（断口易吸收腌料）',
    flavorLevel: 4,
    principle: '「横切牛羊，竖切鸡，斜切猪」：垂直肌纤维落刀将长筋膜截短，口感鲜嫩不塞牙、抓浆锁水力翻倍。',
    dishes: ['小炒黄牛肉', '滑炒里脊', '葱爆羊肉'],
  },
];

function renderCutDiagram(cutId: KnifeCutId) {
  switch (cutId) {
    case 'pian':
      return (
        <g>
          {/* Left: Sliced block */}
          <g transform="translate(22, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              直刀均匀切片
            </text>
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i} transform={`translate(${i * 22}, 22)`}>
                <polygon
                  points="10,12 24,4 24,78 10,86"
                  fill="#fdba74"
                  stroke="#c2410c"
                  strokeWidth="1.4"
                />
                <polygon
                  points="2,12 10,12 10,86 2,86"
                  fill="#fb923c"
                  stroke="#c2410c"
                  strokeWidth="1.4"
                />
                <polygon
                  points="2,12 16,4 24,4 10,12"
                  fill="#fed7aa"
                  stroke="#c2410c"
                  strokeWidth="1.4"
                />
              </g>
            ))}
            <line x1="12" y1="120" x2="34" y2="120" stroke="#ea580c" strokeWidth="1.5" />
            <text x="23" y="135" textAnchor="middle" className="fill-orange-700 text-[10px] font-semibold tabular-nums dark:fill-orange-300">
              2–3mm
            </text>
          </g>
          {/* Right: Heat arrows into thin slice */}
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              双面同步热传导剖面
            </text>
            <rect x="64" y="28" width="22" height="86" rx="4" fill="#fb923c" stroke="#c2410c" strokeWidth="1.6" />
            {[42, 70, 98].map((y) => (
              <g key={y}>
                <line x1="22" y1={y} x2="56" y2={y} stroke="#dc2626" strokeWidth="1.8" strokeDasharray="3 2" />
                <polygon points={`59,${y} 52,${y - 4} 52,${y + 4}`} fill="#dc2626" />
                <line x1="128" y1={y} x2="94" y2={y} stroke="#dc2626" strokeWidth="1.8" strokeDasharray="3 2" />
                <polygon points={`91,${y} 98,${y - 4} 98,${y + 4}`} fill="#dc2626" />
              </g>
            ))}
            <text x="75" y="134" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">
              中心迅速成熟不夹生
            </text>
          </g>
        </g>
      );

    case 'si':
      return (
        <g>
          <g transform="translate(22, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              叠片改刀切细丝
            </text>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <g key={i} transform={`translate(${12 + i * 16}, ${28 + (i % 2) * 3})`}>
                <rect
                  x="0"
                  y="0"
                  width="9"
                  height="86"
                  rx="2"
                  fill="#fde047"
                  stroke="#b45309"
                  strokeWidth="1.2"
                />
              </g>
            ))}
            <line x1="28" y1="22" x2="28" y2="122" stroke="#dc2626" strokeWidth="1.4" strokeDasharray="4 3" />
            <text x="64" y="135" textAnchor="middle" className="fill-amber-700 text-[10px] font-semibold tabular-nums dark:fill-amber-300">
              2 × 2 mm 火柴棍粗细
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              横截面：四面裹汁比表面积
            </text>
            {[0, 1, 2].map((row) =>
              [0, 1, 2].map((col) => (
                <g key={`${row}-${col}`} transform={`translate(${36 + col * 28}, ${34 + row * 28})`}>
                  <rect
                    x="-3"
                    y="-3"
                    width="20"
                    height="20"
                    rx="4"
                    fill="#ea580c"
                    fillOpacity="0.22"
                  />
                  <rect
                    x="0"
                    y="0"
                    width="14"
                    height="14"
                    rx="2"
                    fill="#fde047"
                    stroke="#b45309"
                    strokeWidth="1.3"
                  />
                </g>
              )),
            )}
            <text x="74" y="134" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">
              橙晕 = 酱汁全周均匀挂味
            </text>
          </g>
        </g>
      );

    case 'ding':
      return (
        <g>
          <g transform="translate(26, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              先切条再横切成方丁
            </text>
            {[0, 1, 2].map((r) =>
              [0, 1, 2].map((c) => (
                <g key={`${r}-${c}`} transform={`translate(${14 + c * 36}, ${28 + r * 30})`}>
                  <polygon points="0,8 20,8 28,2 8,2" fill="#fed7aa" stroke="#c2410c" strokeWidth="1.2" />
                  <rect x="0" y="8" width="20" height="18" fill="#fb923c" stroke="#c2410c" strokeWidth="1.2" />
                  <polygon points="20,8 28,2 28,20 20,26" fill="#ea580c" stroke="#c2410c" strokeWidth="1.2" />
                </g>
              )),
            )}
            <text x="64" y="135" textAnchor="middle" className="fill-orange-700 text-[10px] font-semibold tabular-nums dark:fill-orange-300">
              1.2 × 1.2 × 1.2 cm
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              主配料大小统一原则
            </text>
            <rect x="24" y="42" width="34" height="34" rx="5" fill="#fb923c" stroke="#c2410c" strokeWidth="1.5" />
            <text x="41" y="92" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">鸡丁</text>
            <circle cx="90" cy="59" r="14" fill="#d97706" stroke="#92400e" strokeWidth="1.5" />
            <text x="90" y="92" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">花生</text>
            <rect x="118" y="46" width="28" height="26" rx="6" fill="#34d399" stroke="#047857" strokeWidth="1.5" />
            <text x="132" y="92" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">葱段</text>
            <text x="80" y="128" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">
              一勺入口比例与熟度完全同步
            </text>
          </g>
        </g>
      );

    case 'gundao':
      return (
        <g>
          <g transform="translate(20, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              斜切 45° 后滚转 90° 再切
            </text>
            <ellipse cx="42" cy="74" rx="22" ry="30" fill="#86efac" stroke="#15803d" strokeWidth="1.6" />
            <path d="M42 44 L132 44 A22 30 0 0 1 132 104 L42 104 Z" fill="#4ade80" stroke="#15803d" strokeWidth="1.6" />
            <line x1="70" y1="30" x2="108" y2="116" stroke="#dc2626" strokeWidth="2" strokeDasharray="5 3" />
            <line x1="112" y1="30" x2="148" y2="116" stroke="#dc2626" strokeWidth="2" strokeDasharray="5 3" />
            <path d="M32 34 A18 18 0 0 1 56 34" fill="none" stroke="#ea580c" strokeWidth="2" />
            <polygon points="58,36 52,29 50,37" fill="#ea580c" />
            <text x="44" y="24" textAnchor="middle" className="fill-orange-700 text-[9.5px] font-semibold dark:fill-orange-300">
              滚转 90°
            </text>
            <text x="95" y="135" textAnchor="middle" className="fill-stone-600 text-[10px] tabular-nums dark:fill-stone-300">
              45° 斜剖切面
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              多菱面立体块：受热吸汁增倍
            </text>
            <polygon points="34,76 74,34 128,48 112,102 52,108" fill="#86efac" stroke="#15803d" strokeWidth="1.6" />
            <polygon points="74,34 128,48 88,78" fill="#bbf7d0" stroke="#15803d" strokeWidth="1.2" />
            <polygon points="34,76 74,34 88,78 52,108" fill="#4ade80" stroke="#15803d" strokeWidth="1.2" />
            <text x="80" y="132" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">
              棱角多、切面大，炖焖久煮不碎
            </text>
          </g>
        </g>
      );

    case 'mo':
      return (
        <g>
          <g transform="translate(22, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              片 → 丝 → 细切/剁成末
            </text>
            <rect x="16" y="34" width="120" height="72" rx="10" className="fill-amber-100/70 stroke-amber-400 dark:fill-amber-950/50 dark:stroke-amber-700" strokeWidth="1.3" />
            {[
              [30, 50], [46, 58], [62, 48], [80, 54], [98, 48], [114, 60],
              [38, 72], [54, 78], [72, 68], [88, 76], [104, 70], [120, 82],
              [32, 90], [48, 92], [68, 88], [86, 92], [108, 90],
            ].map(([x, y], i) => (
              <rect
                key={i}
                x={x}
                y={y}
                width="8"
                height="7"
                rx="1.5"
                transform={`rotate(${(i * 23) % 45} ${x} ${y})`}
                fill="#fef08a"
                stroke="#ca8a04"
                strokeWidth="1"
              />
            ))}
            <text x="76" y="134" textAnchor="middle" className="fill-amber-700 text-[10px] font-semibold tabular-nums dark:fill-amber-300">
              1–2mm 细粒
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              细胞破壁与芳香分子释放
            </text>
            <circle cx="78" cy="72" r="32" fill="#fef3c7" stroke="#d97706" strokeWidth="1.5" strokeDasharray="4 2" />
            <circle cx="78" cy="72" r="14" fill="#fde047" stroke="#ca8a04" strokeWidth="1.4" />
            {[0, 60, 120, 180, 240, 300].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const x1 = 78 + Math.cos(rad) * 18;
              const y1 = 72 + Math.sin(rad) * 18;
              const x2 = 78 + Math.cos(rad) * 44;
              const y2 = 72 + Math.sin(rad) * 44;
              return (
                <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ea580c" strokeWidth="1.6" strokeLinecap="round" />
              );
            })}
            <text x="78" y="132" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">
              风味瞬时爆发，下锅防焦
            </text>
          </g>
        </g>
      );

    case 'paisong':
      return (
        <g>
          <g transform="translate(22, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              刀面平压下拍震裂
            </text>
            <rect x="28" y="22" width="96" height="18" rx="3" fill="#78716c" stroke="#44403c" strokeWidth="1.4" />
            <line x1="76" y1="43" x2="76" y2="62" stroke="#ea580c" strokeWidth="2.4" />
            <polygon points="76,66 70,57 82,57" fill="#ea580c" />
            <path d="M22 86 Q76 68 130 86 Q134 106 122 108 Q76 114 28 106 Z" fill="#4ade80" stroke="#15803d" strokeWidth="1.6" />
            <path d="M48 80 L60 94 L52 105 M82 76 L76 92 L92 104 M102 82 L112 96" fill="none" stroke="#14532d" strokeWidth="1.8" strokeLinecap="round" />
            <text x="76" y="134" textAnchor="middle" className="fill-emerald-700 text-[10px] font-semibold dark:fill-emerald-300">
              自然裂纹保留爽脆汁水
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              粗糙断口 vs 光滑刀面对比
            </text>
            <path d="M18 52 L138 52" stroke="#16a34a" strokeWidth="3" />
            <text x="78" y="42" textAnchor="middle" className="fill-stone-500 text-[9.5px] dark:fill-stone-400">
              直切光滑面：料汁易滑落
            </text>
            <path d="M18 96 L32 86 L46 98 L62 84 L78 97 L96 85 L112 98 L126 88 L138 96" fill="none" stroke="#ea580c" strokeWidth="3" strokeLinejoin="round" />
            <text x="78" y="116" textAnchor="middle" className="fill-orange-700 text-[9.5px] font-semibold dark:fill-orange-300">
              拍裂粗糙断口：料汁牢牢挂壁
            </text>
          </g>
        </g>
      );

    case 'shizihuadao':
      return (
        <g>
          <g transform="translate(22, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              45° 斜切 + 90° 交叉（深至 3/4 不切断）
            </text>
            <rect x="20" y="26" width="114" height="82" rx="14" fill="#fca5a5" stroke="#b91c1c" strokeWidth="1.6" />
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <line x1={26 + i * 22} y1="30" x2={52 + i * 16} y2="104" stroke="#991b1b" strokeWidth="1.4" strokeDasharray="4 2" />
                <line x1={26} y1={36 + i * 16} x2={128} y2={36 + i * 16} stroke="#991b1b" strokeWidth="1.4" strokeDasharray="4 2" />
              </g>
            ))}
            <text x="77" y="134" textAnchor="middle" className="fill-red-700 text-[10px] font-semibold dark:fill-red-300">
              底部连皮 1/4 不切断
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              入热锅后迅速绽放兜汁
            </text>
            <path d="M24 94 C44 48, 114 48, 134 94" fill="none" stroke="#b91c1c" strokeWidth="8" strokeLinecap="round" />
            {[36, 54, 72, 90, 108, 122].map((x, idx) => (
              <polygon
                key={x}
                points={`${x},${70 - (idx === 2 || idx === 3 ? 12 : 4)} ${x - 7},${42 - (idx === 2 || idx === 3 ? 8 : 0)} ${x + 7},${42 - (idx === 2 || idx === 3 ? 8 : 0)}`}
                fill="#fca5a5"
                stroke="#991b1b"
                strokeWidth="1.2"
              />
            ))}
            <text x="79" y="128" textAnchor="middle" className="fill-stone-600 text-[10px] dark:fill-stone-300">
              花纹张开 · 瞬熟去腥 · 满兜酱汁
            </text>
          </g>
        </g>
      );

    case 'dingdao':
      return (
        <g>
          <g transform="translate(20, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              顶刀：90° 垂直切断长肌纤维
            </text>
            <rect x="14" y="28" width="128" height="76" rx="12" fill="#f87171" stroke="#991b1b" strokeWidth="1.6" />
            {/* Horizontal muscle fibers */}
            {[40, 52, 64, 76, 88].map((y) => (
              <path
                key={y}
                d={`M20 ${y} Q56 ${y - 4} 82 ${y} T136 ${y}`}
                fill="none"
                stroke="#fee2e2"
                strokeWidth="2"
                strokeOpacity="0.85"
              />
            ))}
            {/* Vertical perpendicular cut lines */}
            {[46, 78, 110].map((x) => (
              <line key={x} x1={x} y1="18" x2={x} y2="112" stroke="#fef08a" strokeWidth="2.2" strokeDasharray="5 3" />
            ))}
            <text x="78" y="134" textAnchor="middle" className="fill-red-700 text-[10px] font-semibold dark:fill-red-300">
              刀刃 ⊥ 肉丝纹理（90° 顶刀）
            </text>
          </g>
          <g transform="translate(230, 34)">
            <text x="0" y="0" className="fill-stone-500 text-[10px] font-medium dark:fill-stone-400">
              咀嚼纤维长度对比
            </text>
            {/* Bad: parallel */}
            <rect x="16" y="26" width="126" height="36" rx="8" className="fill-stone-200/80 dark:fill-stone-800" />
            <line x1="26" y1="40" x2="132" y2="40" stroke="#dc2626" strokeWidth="3" />
            <line x1="26" y1="49" x2="132" y2="49" stroke="#dc2626" strokeWidth="3" />
            <text x="79" y="75" textAnchor="middle" className="fill-stone-500 text-[9.5px] dark:fill-stone-400">
              顺丝切：纤维整根不断，柴且塞牙
            </text>
            {/* Good: perpendicular */}
            <rect x="16" y="84" width="126" height="36" rx="8" className="fill-emerald-100/70 dark:fill-emerald-950/50" />
            {[30, 50, 70, 90, 110, 126].map((x) => (
              <g key={x}>
                <circle cx={x} cy="97" r="3.5" fill="#059669" />
                <circle cx={x} cy="108" r="3.5" fill="#059669" />
              </g>
            ))}
            <text x="79" y="135" textAnchor="middle" className="fill-emerald-700 text-[9.5px] font-semibold dark:fill-emerald-300">
              顶刀断丝：短纤维一咬即嫩
            </text>
          </g>
        </g>
      );
  }
}

export function KnifeCutVisualizerSvg({
  initialCut = 'dingdao',
  className = '',
}: KnifeCutVisualizerSvgProps) {
  const [selectedId, setSelectedId] = useState<KnifeCutId>(initialCut);
  const current =
    KNIFE_CUTS.find((cut) => cut.id === selectedId) ?? KNIFE_CUTS[0]!;

  return (
    <section
      aria-label="中餐八大基础刀工交互示意图"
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
            中餐刀工与纤维剖面图解
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            刀工不是为了好看，而是为了控制受热速度与入味面积
          </p>
        </div>
        <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-xs font-medium text-orange-800 tabular-nums dark:border-orange-800/70 dark:bg-orange-950/50 dark:text-orange-200">
          {current.specSize}
        </span>
      </div>

      {/* 8 knife cut selector tabs */}
      <div
        role="tablist"
        aria-label="选择刀工切法"
        className="mb-3 flex flex-wrap gap-1.5"
      >
        {KNIFE_CUTS.map((cut) => {
          const active = cut.id === current.id;
          return (
            <button
              key={cut.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(cut.id)}
              className={[
                'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600',
                active
                  ? 'border-orange-600 bg-orange-600 text-white shadow-xs dark:border-orange-500 dark:bg-orange-500 dark:text-stone-950'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:bg-stone-800',
              ].join(' ')}
            >
              {cut.name}
            </button>
          );
        })}
      </div>

      {/* SVG Geometric & Cross-section Visualizer */}
      <div className="overflow-hidden rounded-xl border border-stone-200/70 bg-[#faf5ec] dark:border-stone-800 dark:bg-stone-950/70">
        <svg
          viewBox="0 0 420 190"
          role="img"
          aria-label={`${current.name}刀工示意图：${current.specSize}。${current.principle}`}
          className="h-auto w-full select-none"
        >
          {/* Center divider */}
          <line
            x1="210"
            y1="20"
            x2="210"
            y2="172"
            className="stroke-stone-300 dark:stroke-stone-700"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          {renderCutDiagram(current.id)}
        </svg>
      </div>

      {/* Heat-transfer & flavor-absorption metrics */}
      <div className="mt-3 grid gap-2.5 rounded-xl bg-stone-100/80 p-3 text-xs dark:bg-stone-800/60 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-800 dark:text-stone-100">
              受热速度
            </span>
            <span className="text-orange-700 tabular-nums dark:text-orange-300">
              {current.heatSpeed}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
            <div
              className="h-full rounded-full bg-orange-500 transition-all duration-300"
              style={{ width: `${(current.heatLevel / 5) * 100}%` }}
            />
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-800 dark:text-stone-100">
              入味面积
            </span>
            <span className="text-emerald-700 tabular-nums dark:text-emerald-300">
              {current.flavorArea}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${(current.flavorLevel / 5) * 100}%` }}
            />
          </div>
        </div>
        <p className="leading-relaxed text-stone-700 dark:text-stone-300 sm:col-span-2">
          <span className="font-semibold text-stone-900 dark:text-stone-100">
            物理原理：
          </span>
          {current.principle}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
          <span className="font-semibold text-stone-800 dark:text-stone-100">
            代表菜例：
          </span>
          {current.dishes.map((dish) => (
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
