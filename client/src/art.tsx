// Original product drawings, used until the owner uploads a photo.
import type { ReactNode } from 'react';

const INK = '#22252d', GOLD = '#f2b417', RED = '#d6382c', STEEL = '#c9ced8', WHITE = '#ffffff', BLUE = '#3d7bd9', TEAL = '#1fa88f';

const wheel = (x: number, y: number, r: number) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={INK} />
    <circle cx={x} cy={y} r={r - 3} fill="none" stroke="#4a4f5c" strokeWidth="3" strokeDasharray="4 3" />
    <circle cx={x} cy={y} r={r * 0.45} fill={STEEL} />
    <circle cx={x} cy={y} r={r * 0.14} fill={INK} />
  </g>
);
const rotor = (x: number, y: number) => (
  <g>
    <ellipse cx={x} cy={y - 8} rx="25" ry="4" fill={INK} opacity=".25" />
    <rect x={x - 3} y={y - 8} width="6" height="12" rx="2" fill={INK} />
    <circle cx={x} cy={y + 5} r="7" fill={GOLD} />
  </g>
);

const DRAWINGS = {
  crawler: <>
    <path d="M38 88 56 58h62l16 24h28v18H38z" fill={RED} />
    <path d="M63 64h24v18H52zM94 64h20l12 18H94z" fill="#bfe0f5" />
    <rect x="60" y="48" width="56" height="6" rx="3" fill={INK} />
    <rect x="38" y="96" width="124" height="8" fill={INK} />
    <circle cx="156" cy="88" r="5" fill={GOLD} />
    {wheel(62, 108, 24)}{wheel(142, 108, 24)}
  </>,
  truck: <>
    <path d="M28 100V76h50l20-24h38l14 24h24v24z" fill={BLUE} />
    <path d="M102 58h29l9 18h-52z" fill="#bfe0f5" />
    <path d="M28 82h146v6H28z" fill={GOLD} />
    <rect x="30" y="66" width="44" height="8" rx="2" fill={INK} />
    {wheel(58, 104, 21)}{wheel(146, 104, 21)}
  </>,
  drift: <>
    <path d="M22 106c0-14 8-20 26-23l30-21c8-5 38-5 50 2l24 19c20 3 28 10 28 23z" fill={GOLD} />
    <path d="M84 68h22v15H64zM112 68c10 0 16 4 26 15h-26z" fill="#2b3a4d" />
    <path d="M26 68h26v7H26zM34 75h6v12h-6z" fill={INK} />
    <path d="M40 94h122v6H40z" fill={RED} />
    {wheel(60, 108, 17)}{wheel(146, 108, 17)}
    <path d="M8 118h26M2 108h18" stroke={STEEL} strokeWidth="4" strokeLinecap="round" />
  </>,
  drone: <>
    <path d="M45 50 86 76M155 50l-41 26M55 100l33-16M145 100l-33-16" stroke={INK} strokeWidth="8" strokeLinecap="round" />
    {rotor(45, 45)}{rotor(155, 45)}{rotor(55, 96)}{rotor(145, 96)}
    <rect x="76" y="62" width="48" height="32" rx="13" fill={RED} />
    <rect x="86" y="68" width="28" height="9" rx="4" fill={WHITE} opacity=".8" />
    <circle cx="100" cy="103" r="11" fill={INK} /><circle cx="100" cy="103" r="5" fill={BLUE} />
  </>,
  robot: <>
    <path d="M100 14v18" stroke={INK} strokeWidth="4" /><circle cx="100" cy="14" r="6" fill={RED} />
    <rect x="70" y="30" width="60" height="42" rx="12" fill={STEEL} />
    <circle cx="86" cy="50" r="8" fill={INK} /><circle cx="114" cy="50" r="8" fill={INK} />
    <circle cx="88" cy="48" r="3" fill={GOLD} /><circle cx="116" cy="48" r="3" fill={GOLD} />
    <rect x="62" y="76" width="76" height="46" rx="10" fill={TEAL} />
    <rect x="80" y="88" width="40" height="20" rx="4" fill={WHITE} opacity=".85" />
    <path d="M62 84 42 108M138 84l20 24" stroke={STEEL} strokeWidth="11" strokeLinecap="round" />
    <path d="M82 122v14M118 122v14" stroke={INK} strokeWidth="13" strokeLinecap="round" />
  </>,
  battery: <>
    <path d="M152 58c28-4 30 24 8 30M152 76c14 4 12 26-4 34" stroke={RED} strokeWidth="6" fill="none" />
    <rect x="30" y="40" width="124" height="78" rx="12" fill={BLUE} />
    <rect x="30" y="62" width="124" height="34" fill={GOLD} />
    <text x="92" y="87" textAnchor="middle" fontSize="22" fontWeight="800" fill={INK}>LiPo 2S</text>
    <rect x="164" y="104" width="22" height="16" rx="3" fill={RED} />
  </>,
  propeller: <>
    {[0, 120, 240].map((a) => <path key={a} d="M100 76C90 52 92 22 108 14c12 12 8 42-8 62z" fill={a ? STEEL : RED} stroke={INK} strokeWidth="2" transform={`rotate(${a} 100 76)`} />)}
    <circle cx="100" cy="76" r="13" fill={INK} /><circle cx="100" cy="76" r="5" fill={GOLD} />
  </>,
  box: <>
    <path d="M100 18 162 46v60l-62 30-62-30V46z" fill={GOLD} />
    <path d="M100 76v60L38 106V46z" fill="#d99c0d" />
    <path d="M38 46l62 30 62-30M70 32l62 29v20" stroke={INK} strokeWidth="3" fill="none" />
  </>,
} satisfies Record<string, ReactNode>;
export type Drawing = keyof typeof DRAWINGS;

const RULES: [RegExp, Drawing][] = [
  [/propeller/i, 'propeller'], [/drone|quad/i, 'drone'], [/crawler|jeep/i, 'crawler'], [/truck|buggy/i, 'truck'], [/car|drift/i, 'drift'],
  [/robot|toys?\b/i, 'robot'], [/batter|lipo/i, 'battery'],
];
/** The item's own name decides first, then its category. */
export const drawingFor = (name: string, category = ''): Drawing =>
  RULES.find(([re]) => re.test(name))?.[1] ?? RULES.find(([re]) => re.test(category))?.[1] ?? 'box';

const BACKDROPS = ['#fff1d6', '#e3efff', '#ffe6e2', '#dff5ee', '#efe9fb'];

export function Art({ kind }: { kind: Drawing }) {
  return (
    <svg viewBox="0 0 200 150" aria-hidden="true" focusable="false">
      <ellipse cx="100" cy="136" rx="68" ry="7" fill="#1b1d2414" />
      {DRAWINGS[kind]}
    </svg>
  );
}

export function Picture({ id, name, category, image }: { id: number; name: string; category?: string; image?: boolean | string }) {
  if (image) return <img className="picture" src={`/api/shop/image/${id}`} alt={name} loading="lazy" />;
  const kind = drawingFor(name, category);
  return <span className="picture art" style={{ background: BACKDROPS[Object.keys(DRAWINGS).indexOf(kind) % BACKDROPS.length] }}><Art kind={kind} /></span>;
}
