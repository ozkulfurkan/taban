// Yılbaşı kampanyası: "2027'ye ücretsiz gir, 2028'de ödemeye başla" (seslendirmeli, 68,5 sn).
// Sahne süreleri seslendirmedeki duraklamalara göre ayarlıdır (sahne başları: 0 · 11,38 · 19,2 · 27,4 · 35 · 41,85 · 47,9 · 52,3 · 58,8).
(() => {
  const ST = !LS; // dikey (story)
  const GOLD = '#E9B949';

  // ── Yardımcılar
  function big(html, size, extra = {}) {
    return el('div', 'h', html, { position: 'absolute', left: 0, width: W + 'px', textAlign: 'center', fontSize: size + 'px', lineHeight: 1, opacity: 0, ...extra });
  }
  function pill(text, { dark = false, size = ST ? 34 : 30 } = {}) {
    return el('div', 'pill', `<span style="width:12px;height:12px;border-radius:50%;background:${dark ? 'var(--pembe)' : 'var(--bordo)'};display:inline-block"></span>${text}`,
      { position: 'absolute', fontSize: size + 'px', padding: ST ? '18px 28px' : '16px 26px', background: dark ? 'rgba(246,237,228,.12)' : '#fff', color: dark ? 'var(--krem)' : 'var(--bordo)',
        boxShadow: dark ? 'none' : '0 14px 30px -14px rgba(60,30,20,.35)', border: dark ? '1.5px solid rgba(246,237,228,.25)' : '1.5px solid rgba(107,26,44,.12)', opacity: 0, whiteSpace: 'nowrap' });
  }
  // Konfeti: deterministik (t'ye bağlı)
  function confetti(root, n, seed = 1) {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const cols = ['#F6EDE4', '#EBC8CE', GOLD, '#fff', '#C66E7E'];
    return Array.from({ length: n }, () => {
      const w = 10 + rnd() * 14, d = el('div', '', null, { position: 'absolute', width: w + 'px', height: w * (.4 + rnd() * .5) + 'px', background: cols[Math.floor(rnd() * cols.length)], borderRadius: rnd() < .3 ? '50%' : '2px', opacity: 0, zIndex: 4 });
      root.append(d);
      return { d, x: rnd() * W, v: 380 + rnd() * 420, sway: 30 + rnd() * 70, ph: rnd() * 6, rot: (rnd() - .5) * 900, delay: rnd() * .8 };
    });
  }
  function animConfetti(list, t, start, life = 3.2) {
    for (const c of list) {
      const lt = t - start - c.delay;
      if (lt < 0 || lt > life) { c.d.style.opacity = 0; continue; }
      const y = -60 + lt * c.v, x = c.x + Math.sin(lt * 2.2 + c.ph) * c.sway;
      c.d.style.opacity = 1 - seg(lt, life - .6, life);
      c.d.style.transform = `translate(${x}px, ${y}px) rotate(${c.rot * lt}deg)`;
    }
  }
  const cur = (list, t, first) => { let v = first; for (const [at, s] of list) if (t >= at) v = s; return v; };

  // ── Genel ekran sahnesi: başlık + tarayıcı (+ isteğe bağlı telefon), ekran değişimi, yakınlaşma, haplar
  // swaps: [[t, ekran, { s, o: [x,y] }?]]; pills: [[t, metin]]; phone: { src, swaps }
  function screenScene({ dur, bg = 'bordo', eyebrow, title, sub, subAt = .45, src, zoom, swaps = [], pills = [], phone: ph }) {
    const dark = bg === 'bordo';
    return {
      dur, bg,
      build(root) {
        const hy = ST ? 280 : 210;
        this.hd = headline(eyebrow, title, sub, ST ? { y: hy, size: 88 } : { x: 120, y: hy, w: 660, size: 78 });
        if (this.hd.parts.s) this.hd.parts.s.style.fontSize = (ST ? 40 : 34) + 'px';
        root.append(this.hd);
        const bw = ST ? 1000 : 1040, bh = ST ? 820 : Math.round(bw * .625);
        this.g = ST ? { w: bw, h: bh, x: 40, y: 690 } : { w: bw, h: bh, x: 820, y: (H - bh - 46) / 2 - (ph ? 30 : 0) };
        this.br = browser(src, { w: this.g.w, h: this.g.h, x: this.g.x, y: this.g.y });
        root.append(this.br);
        if (ph) {
          this.phL = ST ? { w: 290, x: 750, y: 900 } : { w: 290, x: 1600, y: 430 };
          this.ph = phone(ph.src, this.phL); this.ph.style.zIndex = 5; root.append(this.ph);
        }
        this.pl = pills.map(([at, txt], i) => {
          const n = pill(txt, { dark });
          if (ST) { n.style.left = (60 + (i % 2) * 500) + 'px'; n.style.top = (1590 + Math.floor(i / 2) * 92) + 'px'; }
          else { n.style.left = '120px'; n.style.top = (640 + i * 86) + 'px'; }
          root.append(n); return { at, n };
        });
        this.swaps = [[0, src, zoom], ...swaps];
      },
      update(t) {
        animHead(this.hd, t, .05);
        if (this.hd.parts.s) { const p = easeOut(seg(t, subAt, subAt + .55)); this.hd.parts.s.style.opacity = p; this.hd.parts.s.style.transform = `translateY(${(1 - p) * 30}px)`; }
        show(this.br, t, .25, .95, 70);
        // Geçerli ekran ve yakınlaşması
        let k = 0; for (let i = 0; i < this.swaps.length; i++) if (t >= this.swaps[i][0]) k = i;
        const [ts, s, z] = this.swaps[k];
        if (!this.br.img.src.endsWith(s + '.png')) this.br.img.src = SHOTS + s + '.png';
        const swapIn = k > 0 ? easeOut(seg(t, ts, ts + .35)) : 1;
        this.br.img.style.opacity = swapIn;
        const BS = ST ? 1.42 : 1; let sc = BS; this.br.img.style.transformOrigin = z ? `${z.o[0] * 100}% ${z.o[1] * 100}%` : '50% 0%'; if (z) { const zs = ST ? Math.pow(z.s, .6) : z.s; sc = BS * lerp(1, zs, easeInOut(seg(t, ts + (z.d ?? .5), ts + (z.d ?? .5) + 1.6))); }
        this.br.img.style.transform = `scale(${sc})`;
        if (this.ph) {
          const p = easeOut(seg(t, ph.at ?? 1, (ph.at ?? 1) + .6));
          this.ph.style.opacity = p; this.ph.style.transform = `translateY(${(1 - p) * 80}px) rotate(${(1 - p) * 4}deg)`;
          this.ph.swap(cur(ph.swaps || [], t, ph.src));
        }
        for (const { at, n } of this.pl) { const p = easeOut(seg(t, at, at + .4)); n.style.opacity = p; n.style.transform = `translateY(${(1 - p) * 24}px) scale(${lerp(.9, 1, p)})`; }
      },
    };
  }

  // ── 1) Giriş: 1 yıl ücretsiz · kurulum yok · kredi kartı yok → bilgisayar + mobil → 2027 → 2028
  const intro = {
    dur: 11.73, bg: 'bordo',
    build(root) {
      const y0 = ST ? 620 : 250;
      this.l1 = big('1 yıl <em>ücretsiz.</em>', ST ? 150 : 170, { top: y0 + 'px' });
      this.l2 = big('Kurulum yok.', ST ? 96 : 96, { top: (y0 + (ST ? 230 : 240)) + 'px', color: 'rgba(246,237,228,.9)' });
      this.l3 = big('Kredi kartı yok.', ST ? 96 : 96, { top: (y0 + (ST ? 360 : 370)) + 'px', color: 'rgba(246,237,228,.9)' });
      root.append(this.l1, this.l2, this.l3);
      // Bilgisayar + telefon
      const bw = ST ? 1000 : 1120, bh = Math.round(bw * .625);
      this.dv = el('div', 'x', null, { left: 0, top: 0, width: W + 'px', height: H + 'px', opacity: 0 });
      this.br = browser('y-dashboard', ST ? { w: bw, h: bh, x: 40, y: 600 } : { w: bw, h: bh, x: 250, y: 190 });
      this.ph = phone('ym-ana', ST ? { w: 400, x: 640, y: 860 } : { w: 330, x: 1330, y: 260 });
      const cap = el('div', 'h', 'Hem bilgisayarınızda, <em>hem cebinizde.</em>', { position: 'absolute', left: 0, width: W + 'px', textAlign: 'center', fontSize: (ST ? 76 : 70) + 'px', top: (ST ? 330 : 90) + 'px' });
      const tags = el('div', '', `<span class="pill" style="background:rgba(246,237,228,.12);color:var(--krem)">💻 Web</span><span class="pill" style="background:rgba(246,237,228,.12);color:var(--krem)">📱 Mobil uygulama</span>`,
        { position: 'absolute', left: 0, width: W + 'px', display: 'flex', justifyContent: 'center', gap: '18px', top: (ST ? 1720 : 985) + 'px' });
      this.dv.append(this.br, this.ph, cap, tags); root.append(this.dv);
      this.cap = cap; this.tags = tags;
      // 2027 → 2028
      this.yr = el('div', 'x', null, { left: 0, top: 0, width: W + 'px', height: H + 'px', opacity: 0 });
      const t1 = el('div', 'h', `<span class="mono" style="font-family:Fraunces">2027</span>'ye <em>SoleCost</em> ile girin`, { position: 'absolute', left: 0, width: W + 'px', textAlign: 'center', fontSize: (ST ? 84 : 86) + 'px', top: (ST ? 470 : 170) + 'px' });
      const y27 = el('div', 'h', '2027', { position: 'absolute', fontSize: (ST ? 210 : 230) + 'px', color: 'var(--krem)', left: (ST ? 90 : 390) + 'px', top: (ST ? 760 : 380) + 'px' });
      const ar = el('div', 'h', '→', { position: 'absolute', fontSize: (ST ? 150 : 170) + 'px', color: GOLD, left: (ST ? 485 : 860) + 'px', top: (ST ? 790 : 410) + 'px' });
      const y28 = el('div', 'h', '<em>2028</em>', { position: 'absolute', fontSize: (ST ? 210 : 230) + 'px', left: (ST ? 590 : 1040) + 'px', top: (ST ? 760 : 380) + 'px' });
      const t2 = el('div', '', '2028\'de ödemeye başlayın', { position: 'absolute', font: `600 ${ST ? 48 : 46}px/1 Geist`, color: 'var(--bordo)', background: GOLD, padding: ST ? '28px 44px' : '26px 42px', borderRadius: '999px', left: '50%', top: (ST ? 1100 : 720) + 'px', whiteSpace: 'nowrap' });
      const free = el('div', '', 'ÜCRETSİZ', { position: 'absolute', font: `700 ${ST ? 34 : 32}px/1 Geist`, letterSpacing: '.2em', color: 'var(--pembe)', left: (ST ? 150 : 470) + 'px', top: (ST ? 1000 : 640) + 'px' });
      this.yr.append(t1, y27, ar, y28, t2, free); root.append(this.yr);
      Object.assign(this, { t1, y27, ar, y28, t2, free });
      this.cf1 = confetti(root, 70, 3); this.cf2 = confetti(root, 90, 11);
    },
    update(t) {
      // 0–4,1: üç vurucu satır
      const out1 = 1 - easeInOut(seg(t, 3.95, 4.3));
      const p1 = easeOut(seg(t, 0, .45)); this.l1.style.opacity = p1 * out1; this.l1.style.transform = `scale(${lerp(1.35, 1, p1)})`;
      const p2 = easeOut(seg(t, 1.72, 2.1)); this.l2.style.opacity = p2 * out1; this.l2.style.transform = `translateX(${(1 - p2) * -80}px)`;
      const p3 = easeOut(seg(t, 2.8, 3.18)); this.l3.style.opacity = p3 * out1; this.l3.style.transform = `translateX(${(1 - p3) * 80}px)`;
      animConfetti(this.cf1, t, 0.05, 3.4);
      // 4,1–6,8: cihazlar
      const pd = easeOut(seg(t, 4.1, 4.6)) * (1 - easeInOut(seg(t, 6.55, 6.85)));
      this.dv.style.opacity = pd;
      const pb = easeOut(seg(t, 4.1, 4.8)); this.br.style.transform = `translateY(${(1 - pb) * 80}px)`;
      const pp = easeOut(seg(t, 4.9, 5.6)); this.ph.style.opacity = pp; this.ph.style.transform = `translateY(${(1 - pp) * 120}px) rotate(${(1 - pp) * 6}deg)`;
      show(this.cap, t, 4.15, 4.7, 30); show(this.tags, t, 5.2, 5.7, 20);
      // 6,8–11,7: 2027 → 2028
      this.yr.style.opacity = easeOut(seg(t, 6.75, 7.05));
      show(this.t1, t, 6.8, 7.3, 30);
      const a = easeOut(seg(t, 7.2, 7.7)); this.y27.style.opacity = a; this.y27.style.transform = `scale(${lerp(.6, 1, a)})`;
      show(this.free, t, 7.7, 8.1, 16);
      const b = easeOut(seg(t, 9.15, 9.5)); this.ar.style.opacity = b; this.ar.style.transform = `translateX(${(1 - b) * -60}px)`;
      const c = easeOut(seg(t, 9.35, 9.85)); this.y28.style.opacity = c; this.y28.style.transform = `scale(${lerp(1.5, 1, c)})`;
      const d = easeOut(seg(t, 9.9, 10.35)); this.t2.style.opacity = d; this.t2.style.transform = `translateX(-50%) scale(${lerp(.8, 1, d) * (1 + Math.sin(Math.max(0, t - 10.4) * 4) * .015)})`;
      animConfetti(this.cf2, t, 9.35, 3.2);
    },
  };

  // ── 2) Tanıtım
  const tanitim = screenScene({
    dur: 8.17, bg: 'krem', eyebrow: 'SoleCost', title: 'Ayakkabı üreticileri için <em>özel</em> yönetim paneli',
    sub: 'İşinizin <b>tamamı</b>, tek ekranda.', subAt: 5.6,
    src: 'y-dashboard', zoom: { s: 1.18, o: [.5, .2], d: .8 },
    pills: [[5.9, 'Ön muhasebe'], [6.15, 'Sipariş'], [6.4, 'Personel'], [6.65, 'Numune']],
  });

  // ── 3) e-Fatura
  const efatura = screenScene({
    dur: 8.55, bg: 'bordo', eyebrow: 'e-Belge', title: 'e&#8209;Fatura, e&#8209;Arşiv, e&#8209;İrsaliye <em>panelden</em>',
    sub: 'Gelen faturalar <b>otomatik</b> alışlarınıza işlenir.', subAt: 4.8,
    src: 'b-efatura-modal', zoom: { s: 1.45, o: [.5, .45], d: .6 },
    swaps: [[2.9, 'b-efatura-sonuc', { s: 1.35, o: [.6, .42], d: .2 }], [4.75, 'b-gelen', { s: 1.3, o: [.55, .3], d: .4 }]],
    pills: [[.3, 'e-Fatura'], [1.1, 'e-Arşiv'], [1.9, 'e-İrsaliye'], [5.2, 'Gelen faturalar → Alış']],
  });

  // ── 4) Mobil
  const mobil = {
    dur: 7.95, bg: 'krem',
    build(root) {
      this.hd = headline('Mobil uygulama', 'İşiniz <em>cebinizde</em>', 'Sipariş, tahsilat ve faturalar telefonunuzda. <b>Nerede olursanız olun.</b>',
        ST ? { y: 280, size: 96 } : { x: 120, y: 280, w: 720, size: 96 });
      this.hd.parts.s.style.fontSize = (ST ? 40 : 36) + 'px';
      root.append(this.hd);
      const L = ST ? [{ w: 400, x: 80, y: 760, r: -5 }, { w: 450, x: 550, y: 720, r: 4 }] : [{ w: 380, x: 980, y: 150, r: -6 }, { w: 400, x: 1400, y: 120, r: 4 }];
      this.p1 = phone('ym-ana', L[0]); this.p2 = phone('ym-siparis', L[1]);
      this.L = L; root.append(this.p1, this.p2);
      this.pl = [[1.3, 'Siparişleri görün'], [2.9, 'Tahsilat girin'], [4.2, 'Faturaları kontrol edin']].map(([at, txt], i) => {
        const n = pill(txt); n.style.zIndex = 6;
        if (ST) { n.style.left = [70, 390, 640][i] + 'px'; n.style.top = '615px'; n.style.fontSize = '27px'; n.style.padding = '14px 20px'; }
        else { n.style.left = '120px'; n.style.top = (700 + i * 86) + 'px'; }
        root.append(n); return { at, n };
      });
    },
    update(t) {
      animHead(this.hd, t, .05);
      const s = this.hd.parts.s; const ps = easeOut(seg(t, .5, 1)); s.style.opacity = ps;
      [[this.p1, .2], [this.p2, .45]].forEach(([p, a], i) => { const q = easeOut(seg(t, a, a + .7)); p.style.opacity = q; p.style.transform = `translateY(${(1 - q) * 110}px) rotate(${this.L[i].r * q}deg)`; });
      this.p2.swap(cur([[2.85, 'ym-tahsilat'], [4.15, 'ym-belgeler'], [5.9, 'ym-siparis-detay']], t, 'ym-siparis'));
      this.p1.swap(cur([[4.15, 'ym-cari']], t, 'ym-ana'));
      for (const { at, n } of this.pl) { const p = easeOut(seg(t, at, at + .4)); n.style.opacity = p; n.style.transform = `translateY(${(1 - p) * 24}px)`; }
    },
  };

  // ── 5) Sipariş
  const siparis = screenScene({
    dur: 7.2, bg: 'bordo', eyebrow: 'Sipariş takibi', title: 'Siparişleri <em>numara numara</em> takip edin',
    sub: 'Hangi aşamada, ne zaman teslim: <b>anında</b> görün.', subAt: 2.8,
    src: 'y-siparisler', zoom: { s: 1.1, o: [.35, .2], d: .4 },
    swaps: [[2.6, 'y-siparis-detay', { s: 1.55, o: [.35, .45], d: .3 }]],
    pills: [[1.2, 'Beden dağılımı'], [3.2, 'Üretim aşaması'], [4.4, 'Termin takibi']],
  });

  // ── 6) Ön muhasebe
  const muhasebe = screenScene({
    dur: 6.4, bg: 'krem', eyebrow: 'Ön muhasebe', title: 'Satış, alış, tahsilat ve <em>çek</em>',
    sub: 'Cari bakiyeleriniz <b>her an güncel.</b>', subAt: 3.5,
    src: 'y-satislar', zoom: { s: 1.15, o: [.5, .2], d: .3 },
    swaps: [[1.9, 'y-cekler', { s: 1.2, o: [.55, .35], d: .2 }], [3.4, 'y-cari', { s: 1.3, o: [.6, .3], d: .2 }]],
    pills: [[.3, 'Satış & Alış'], [1.1, 'Tahsilat'], [1.9, 'Çek portföyü'], [3.6, 'Cari bakiye']],
  });

  // ── 7) Personel
  const personel = screenScene({
    dur: 4.75, bg: 'bordo', eyebrow: 'Personel', title: 'Çalışma, avans ve ödeme <em>kolayca</em>',
    src: 'y-personel', zoom: { s: 1.15, o: [.5, .3], d: .3 },
    swaps: [[1.9, 'y-personel-detay', { s: 1.3, o: [.55, .3], d: .1 }]],
    pills: [[1.1, 'Maaş & hakediş'], [1.9, 'Avans'], [2.6, 'Prim & mesai']],
  });

  // ── 8) Numune
  const numune = screenScene({
    dur: 6.85, bg: 'krem', eyebrow: 'Numune takibi', title: 'Numuneleriniz <em>kaybolmasın</em>',
    sub: 'Hangi müşteriye, hangi modelden, ne zaman: <b>tek tıkla</b>.', subAt: 2.1,
    src: 'y-numuneler', zoom: { s: 1.3, o: [.5, .35], d: .4 },
    swaps: [[3.0, 'y-numune-detay', { s: 1.25, o: [.45, .35], d: .2 }]],
    phone: { src: 'ym-numune', at: 2.2 },
    pills: [[2.4, 'Müşteri'], [3.1, 'Model'], [3.9, 'Kargo & takip']],
  });

  // ── 9) Kapanış
  const kapanis = {
    dur: 9.7, bg: 'bordo',
    build(root) {
      const c = el('div', 'x', null, { left: 0, top: 0, width: W + 'px', height: H + 'px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: (ST ? 44 : 30) + 'px' });
      const logo = el('div', '', MARK(ST ? 170 : 140));
      const l1 = el('div', 'h', '1 yıl <em>ücretsiz!</em>', { fontSize: (ST ? 130 : 120) + 'px' });
      const l2 = el('div', 'h', '2028\'e kadar tek kuruş ödemeyin', { fontSize: (ST ? 64 : 60) + 'px', color: 'rgba(246,237,228,.92)', padding: '0 60px' });
      const cta = el('div', '', 'Hemen kaydolun →', { font: `600 ${ST ? 46 : 42}px/1 Geist`, color: 'var(--bordo)', background: GOLD, padding: ST ? '30px 52px' : '26px 46px', borderRadius: '999px' });
      const url = el('div', 'h', 'solecost.com', { fontSize: (ST ? 96 : 86) + 'px', color: '#fff' });
      const foot = el('div', '', 'Web + Mobil uygulama', { font: `500 ${ST ? 32 : 28}px/1 Geist`, color: 'rgba(246,237,228,.6)', letterSpacing: '.06em' });
      c.append(logo, l1, l2, cta, url, foot); root.append(c);
      Object.assign(this, { logo, l1, l2, cta, url, foot });
      this.cf = confetti(root, 110, 29);
    },
    update(t) {
      const p = easeOut(seg(t, 0, .6)); this.logo.style.opacity = p; this.logo.style.transform = `scale(${lerp(.6, 1, p)})`;
      const a = easeOut(seg(t, .25, .7)); this.l1.style.opacity = a; this.l1.style.transform = `scale(${lerp(1.3, 1, a)})`;
      show(this.l2, t, 1.95, 2.45, 30);
      const c = show(this.cta, t, 4.8, 5.25, 30); this.cta.style.transform += ` scale(${1 + Math.sin(Math.max(0, t - 5.3) * 3.5) * .02 * c})`;
      const u = easeOut(seg(t, 5.9, 6.4)); this.url.style.opacity = u; this.url.style.transform = `scale(${lerp(.8, 1, u)})`;
      show(this.foot, t, 6.6, 7.1, 16);
      animConfetti(this.cf, t, .2, 3.6);
    },
  };

  window.CONCEPT = { formats: ['landscape', 'story'], scenes: [intro, tanitim, efatura, mobil, siparis, muhasebe, personel, numune, kapanis] };
})();
