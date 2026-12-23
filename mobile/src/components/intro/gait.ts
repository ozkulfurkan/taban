// Açılış sahnesinin yürüyüşü: süreye (ms) göre her ayağın yeri, yüksekliği ve eğimi.
// Saf fonksiyonlar; arayüz iş parçacığında çalışır ('worklet') ve testlenir. Uzunluklar 390×844 ekrana göre "birim"dir.

export type Foot = 'L' | 'R';
export type Step = { foot: Foot; at: number; dur: number; from: number; to: number };
export type Timeline = {
  steps: Step[];
  /** Ayakkabıların durduğu yer (merkez) */
  restY: number;
  /** Taban izlerinin kaldığı yer; kısa sürümde iz yok */
  prints: { foot: Foot; letter: 'S' | 'C'; y: number; at: number }[];
  glintAt: number; greetAt: number; openAt: number; end: number;
};
export type Pose = { y: number; x: number; lift: number; pitch: number; yaw: number };

export const SHOE = { w: 120, h: 280 };
/** Ayakların orta çizgiye uzaklığı */
export const HALF_GAP = 66;
const HIDDEN = 1010; // ekranın altı
const REST = 262;

export const FULL: Timeline = {
  steps: [
    { foot: 'L', at: 140, dur: 460, from: HIDDEN, to: 602 },
    { foot: 'R', at: 480, dur: 470, from: HIDDEN, to: 588 },
    { foot: 'L', at: 880, dur: 480, from: 602, to: REST },
    { foot: 'R', at: 1250, dur: 470, from: 588, to: REST },
  ],
  restY: REST,
  prints: [{ foot: 'L', letter: 'S', y: 602, at: 600 }, { foot: 'R', letter: 'C', y: 588, at: 950 }],
  glintAt: 1720, greetAt: 1640, openAt: 2220, end: 2780,
};

const SHORT_REST = 422;
export const SHORT: Timeline = {
  steps: [
    { foot: 'L', at: 40, dur: 340, from: HIDDEN, to: SHORT_REST },
    { foot: 'R', at: 200, dur: 340, from: HIDDEN, to: SHORT_REST },
  ],
  restY: SHORT_REST, prints: [], glintAt: 9999, greetAt: 9999, openAt: 640, end: 1060,
};

export function smooth(a: number, b: number, v: number) {
  'worklet';
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** p anındaki ayak: topuk kalkar (burun yerde), ileri uzanır, topuk basar, burun iner */
export function footPose(steps: Step[], foot: Foot, t: number): Pose {
  'worklet';
  const side = foot === 'L' ? -1 : 1;
  const mine: Step[] = [];
  for (let i = 0; i < steps.length; i++) if (steps[i].foot === foot) mine.push(steps[i]);
  let s = mine[0];
  for (let i = 1; i < mine.length; i++) if (t >= mine[i].at) s = mine[i];
  const p = Math.min(1, Math.max(0, (t - s.at) / s.dur));
  const travel = smooth(0.16, 0.84, p);
  const lift = Math.sin(Math.PI * smooth(0.06, 0.94, p));
  // Kalkışta topuk havada (−), basarken burun havada (+)
  const pitch = -34 * smooth(0, 0.24, p) * (1 - smooth(0.26, 0.6, p)) + 22 * smooth(0.5, 0.76, p) * (1 - smooth(0.8, 1, p));
  // Eğimde boy kısalır; yere değen uç (kalkışta burun, basışta topuk) yerinde kalsın diye merkez kayar
  const half = SHOE.h / 2;
  const shorten = half * (1 - Math.cos((pitch * Math.PI) / 180));
  return {
    y: s.from + (s.to - s.from) * travel + (pitch < 0 ? -shorten : shorten),
    x: side * (HALF_GAP - 12 * lift),
    lift, pitch,
    yaw: side * (3 + 5 * lift),
  };
}

/** Ayağın yere bastığı anlar (titreşim ve toz) */
export const landings = (tl: Timeline) => tl.steps.map(s => ({ foot: s.foot, at: s.at + s.dur * 0.86, y: s.to }));

/** Perdenin ayakkabı biçimindeki pencereyle ekranı tamamen açması için gereken büyüme */
export function coverScale(w: number, h: number) {
  'worklet';
  return (Math.sqrt(w * w + h * h) / 2 / 34) * 1.05;
}
