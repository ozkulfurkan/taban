import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { SHOE, type Foot } from './gait';
import { WORDS } from './letters';

// Yukarıdan görünen spor ayakkabı (sağ tek; sol tek aynasıdır, yazı ters dönmez) ve bıraktığı taban izi.

/** Dış taban çizgisi: [x, y] çiftleri; ilk nokta başlangıç, sonrası üçerli bezier noktaları. Pencere de bu biçimde açılır. */
export const OUTLINE = [
  52, 5, 82, 1, 107, 25, 111, 62, 114, 92, 105, 118, 101, 146, 98, 172, 103, 196, 100, 226, 97, 257, 82, 275, 61, 275,
  40, 275, 25, 257, 23, 228, 21, 198, 25, 176, 20, 148, 15, 120, 7, 98, 9, 64, 11, 30, 27, 8, 52, 5,
];

/** Noktalardan yol: ölçek ve kaydırmayla (mirror: sol tek) */
export function outlinePath(scale: number, dx: number, dy: number, mirror: boolean) {
  'worklet';
  let d = '';
  for (let i = 0; i < OUTLINE.length; i += 2) {
    const x = (mirror ? SHOE.w - OUTLINE[i] : OUTLINE[i]) - SHOE.w / 2;
    const y = OUTLINE[i + 1] - SHOE.h / 2;
    if (i === 0) d += 'M'; else if ((i - 2) % 6 === 0) d += 'C';
    d += `${(x * scale + dx).toFixed(1)} ${(y * scale + dy).toFixed(1)} `;
  }
  return `${d}Z`;
}

const BASE = outlinePath(1, SHOE.w / 2, SHOE.h / 2, false);
const inset = (s: number) => outlinePath(s, SHOE.w / 2, SHOE.h / 2, false);
const UPPER = inset(0.9);
const WELT = inset(0.945);
const INK = '#6B1A2C';

const flip = (foot: Foot) => (foot === 'L' ? `translate(${SHOE.w} 0) scale(-1 1)` : undefined);
const box = `0 0 ${SHOE.w} ${SHOE.h}`;

export function Shoe({ foot, label, width }: { foot: Foot; label: 'SOLE' | 'COST'; width: number }) {
  const k = foot; // aynı ekranda iki svg: tanım adları çakışmasın
  return (
    <Svg width={width} height={(width * SHOE.h) / SHOE.w} viewBox={box}>
      <Defs>
        <LinearGradient id={`rubber${k}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" /><Stop offset="1" stopColor="#D9C6B4" />
        </LinearGradient>
        <LinearGradient id={`upper${k}`} x1="0" y1="0" x2="1" y2="0.9">
          <Stop offset="0" stopColor="#FFF7EC" /><Stop offset="0.55" stopColor="#F1DFCB" /><Stop offset="1" stopColor="#D3B79E" />
        </LinearGradient>
        <LinearGradient id={`panel${k}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#9A3049" /><Stop offset="1" stopColor="#5C1424" />
        </LinearGradient>
        <RadialGradient id={`toe${k}`} cx="0.36" cy="0.3" r="0.75">
          <Stop offset="0" stopColor="#FFFFFF" /><Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id={`collar${k}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#24070E" /><Stop offset="1" stopColor="#5B1A2A" />
        </LinearGradient>
        <LinearGradient id={`insole${k}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8A5B45" /><Stop offset="1" stopColor="#D9A982" />
        </LinearGradient>
        <ClipPath id={`clip${k}`}><Path d={UPPER} /></ClipPath>
      </Defs>
      <G transform={flip(foot)}>
        {/* Taban kenarı ve kenar dikişi */}
        <Path d={BASE} fill={`url(#rubber${k})`} />
        <Path d={BASE} fill="none" stroke="#B79F8B" strokeWidth={1.2} />
        <Path d={WELT} fill="none" stroke={INK} strokeWidth={1.7} strokeDasharray="5 3.6" strokeLinecap="round" />
        <Path d={UPPER} fill={`url(#upper${k})`} stroke="#BFA18A" strokeWidth={0.8} />
        <G clipPath={`url(#clip${k})`}>
          {/* Yan panel ve topuk: bordo deri */}
          <Path d="M120 104 C104 116 92 128 86 146 C84 168 88 190 84 214 L120 214 Z" fill={`url(#panel${k})`} />
          <Path d="M0 104 C14 116 28 128 35 146 C37 168 33 190 37 214 L0 214 Z" fill={`url(#panel${k})`} />
          <Path d="M0 206 L37 206 C38 240 46 250 60 250 C74 250 82 240 84 206 L120 206 L120 280 L0 280 Z" fill={`url(#panel${k})`} />
          <Path d="M112 108 C98 118 88 130 82 146" fill="none" stroke="#F6E3D2" strokeWidth={1.1} strokeDasharray="3.4 2.8" />
          <Path d="M8 108 C22 118 32 130 39 146" fill="none" stroke="#F6E3D2" strokeWidth={1.1} strokeDasharray="3.4 2.8" />
          {/* Işık ve gölge */}
          <Path d="M100 20 C112 60 104 110 97 146 C94 180 100 220 92 262 L120 262 L120 20 Z" fill="#3A0D18" opacity={0.14} />
          <Ellipse cx={48} cy={48} rx={46} ry={48} fill={`url(#toe${k})`} opacity={0.85} />
        </G>
        {/* Burun dikişi */}
        <Path d="M15 84 C34 104 86 104 106 84" fill="none" stroke="#B08E76" strokeWidth={1.4} />
        <Path d="M16 89 C36 109 85 109 105 89" fill="none" stroke={INK} strokeWidth={1.2} strokeDasharray="3.6 2.8" opacity={0.8} />
        {/* Ağız ve iç taban */}
        <Path d="M60 160 C82 160 88 178 86 204 C85 232 76 246 60 246 C44 246 36 232 35 204 C33 178 39 160 60 160 Z" fill="#F6E6D5" stroke="#C5A78F" strokeWidth={1} />
        <Path d="M60 167 C77 167 81 182 79.500 205 C78 228 72 239 60 239 C48 239 42.500 228 41.500 205 C40 182 43 167 60 167 Z" fill={`url(#collar${k})`} />
        <Path d="M60 186 C72 186 74 196 73 209 C72 226 68 234 60 234 C52 234 49 226 48 209 C47 196 48 186 60 186 Z" fill={`url(#insole${k})`} />
        {/* Dil ve bağcıklar */}
        <Path d="M43 106 C48 101 73 101 78 106 L76 172 C72 180 49 180 45 172 Z" fill="#FFF9F1" stroke="#CDB29B" strokeWidth={1} />
        {[112, 124, 136, 148].map(y => (
          <G key={y}>
            <Path d={`M36 ${y} L85 ${y + 9}`} stroke="#A98A74" strokeWidth={6} strokeLinecap="round" opacity={0.35} transform="translate(0.8 1.8)" />
            <Path d={`M85 ${y} L36 ${y + 9}`} stroke="#EBDCCB" strokeWidth={5} strokeLinecap="round" />
            <Path d={`M36 ${y} L85 ${y + 9}`} stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" />
            <Circle cx={35} cy={y} r={2.6} fill={INK} /><Circle cx={86} cy={y} r={2.6} fill={INK} />
          </G>
        ))}
        {/* Fiyonk */}
        <G fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeWidth={4.4}>
          <Path d="M60 165 C44 152 28 160 34 170 C40 177 52 172 60 165" />
          <Path d="M60 165 C76 152 93 160 87 170 C81 177 69 172 60 165" />
          <Path d="M60 165 C54 178 48 184 43 190 M60 165 C67 178 72 184 78 189" />
        </G>
        <Rect x={54.5} y={160} width={11} height={10} rx={4} fill="#F3E4D4" stroke="#CDB29B" strokeWidth={0.8} />
        {/* Topuk kulpu */}
        <Rect x={53} y={250} width={15} height={17} rx={4} fill="#F6E3D2" stroke={INK} strokeWidth={1} />
      </G>
      <Path d={WORDS[label]} fill={INK} transform={`translate(${foot === 'L' ? 61 : 59} 60) scale(0.9)`} />
    </Svg>
  );
}

/** Yumuşak gölge: aynı biçim, dışa doğru solan kenarla */
export function ShoeShadow({ foot, width }: { foot: Foot; width: number }) {
  return (
    <Svg width={width} height={(width * SHOE.h) / SHOE.w} viewBox={box} style={{ overflow: 'visible' }}>
      <G transform={flip(foot)}>
        {[18, 12, 6].map(w => <Path key={w} d={inset(0.93)} fill="#1C0309" stroke="#1C0309" strokeWidth={w} strokeLinejoin="round" opacity={0.3} />)}
      </G>
    </Svg>
  );
}

const TREAD = [16, 30, 44, 58, 72, 86, 100, 202, 216, 230, 244];

export function Footprint({ foot, letter, width }: { foot: Foot; letter: 'S' | 'C'; width: number }) {
  return (
    <Svg width={width} height={(width * SHOE.h) / SHOE.w} viewBox={box}>
      <Defs>
        <ClipPath id={`tread${foot}`}><Path d={inset(0.82)} /></ClipPath>
        <LinearGradient id={`press${foot}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#3B0A16" /><Stop offset="1" stopColor="#541222" />
        </LinearGradient>
      </Defs>
      <G transform={flip(foot)}>
        <Path d={inset(0.97)} fill={`url(#press${foot})`} opacity={0.9} />
        <Path d={inset(0.97)} fill="none" stroke="#A64A60" strokeWidth={1} opacity={0.7} />
        <Path d={inset(0.89)} fill="none" stroke="#F3D9C4" strokeWidth={1.8} strokeDasharray="6 4.4" strokeLinecap="round" opacity={0.85} />
        <G clipPath={`url(#tread${foot})`} stroke="#F3D9C4" strokeWidth={3.4} fill="none" opacity={0.26} strokeLinejoin="round">
          {TREAD.map(y => <Path key={y} d={`M0 ${y} l15 8 l15 -8 l15 8 l15 -8 l15 8 l15 -8 l15 8 l15 -8`} />)}
        </G>
      </G>
      <Path d={WORDS[letter]} fill="#FFF3E6" transform={`translate(${foot === 'L' ? 58 : 61} 154) scale(0.88)`} />
    </Svg>
  );
}
