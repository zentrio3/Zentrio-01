import React, { useEffect, useRef, useState } from 'react';
import { Logo3DCanvas } from './Logo3DCanvas';

type IntroPhase = 'kinetic' | 'morph' | 'logo_solo' | 'revealed';

interface KineticFrame {
  primary: string;
  secondary: string;
  fontClass: string;
  accent?: boolean;
}

const KINETIC_FRAMES: KineticFrame[] = [
  { primary: 'ZENTRIO', secondary: 'SOFTWARE SOLUTIONS', fontClass: 'font-[var(--font-syne)] tracking-[-0.04em]' },
  { primary: 'Zentrio', secondary: 'Software Solutions', fontClass: 'font-[var(--font-editorial)] italic tracking-normal' },
  { primary: 'ZENTRIO', secondary: 'SOFTWARE SOLUTIONS', fontClass: 'font-mono tracking-[0.14em]' },
  { primary: 'ZENTRIO', secondary: 'SOFTWARE SOLUTIONS', fontClass: 'font-[var(--font-grotesk)] tracking-[-0.02em]' },
  { primary: 'AGILE', secondary: 'ZENTRIO', fontClass: 'font-[var(--font-syne)] tracking-[0.06em]', accent: true },
  { primary: 'Progressive', secondary: 'ARCHITECTURE', fontClass: 'font-[var(--font-editorial)] italic tracking-wide' },
  { primary: 'ENDURANCE', secondary: 'ENGINEERING', fontClass: 'font-mono font-bold tracking-[0.18em]', accent: true },
  { primary: 'AGILE · PROGRESSIVE · ENDURANCE', secondary: 'ZENTRIO SOFTWARE SOLUTIONS', fontClass: 'font-heading tracking-[-0.03em]' },
];

const SERVICES_EDITORIAL = [
  {
    idx: '01',
    title: 'Custom Web & Cloud Platforms',
    detail: 'High-scale Astro, React, and Node.js systems with hardened auth, role workspaces, and clean API architecture.',
    href: '/pricing',
  },
  {
    idx: '02',
    title: 'Applied AI & Grounded RAG',
    detail: 'Enterprise knowledge assistants and multi-provider LLM pipelines with vector search and source citations.',
    href: '/pricing',
  },
  {
    idx: '03',
    title: 'Machine Learning & Vision',
    detail: 'Real-time PyTorch and YOLO computer vision models engineered for low-latency production inference.',
    href: '/projects',
  },
  {
    idx: '04',
    title: 'Mobile & Product Engineering',
    detail: 'Cross-platform Flutter and React Native builds paired with accessible, token-driven UI design systems.',
    href: '/projects',
  },
];

export const HomeExperience: React.FC = () => {
  const [introPhase, setIntroPhase] = useState<IntroPhase>('kinetic');
  const [frameIndex, setFrameIndex] = useState(0);
  const [heroScrollFade, setHeroScrollFade] = useState(1);
  const [isDesktop, setIsDesktop] = useState(true);
  const [modelsReady, setModelsReady] = useState(false);

  const cursorRef = useRef({ x: -9, y: -9 });
  const scrollDockRef = useRef(0);

  const heroLogoSlotRef = useRef<HTMLDivElement>(null);
  const cornerLogoSlotRef = useRef<HTMLDivElement>(null);
  const heroNameSlotRef = useRef<HTMLDivElement>(null);
  const cornerNameSlotRef = useRef<HTMLDivElement>(null);

  // Play kinetic intro once per session (skipped on return visits & reduced-motion, skippable via click/Escape)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let alreadySeen = false;
    try {
      alreadySeen = window.sessionStorage.getItem('zentrio_home_intro_seen') === '1';
    } catch {}

    if (prefersReduced || alreadySeen) {
      document.documentElement.classList.remove('zentrio-intro-locked');
      setIntroPhase('revealed');
      return;
    }

    document.documentElement.classList.add('zentrio-intro-locked');

    const cycleTimer = window.setInterval(() => {
      setFrameIndex((i) => (i + 1) % KINETIC_FRAMES.length);
    }, 155);

    const finishIntro = () => {
      window.clearInterval(cycleTimer);
      try {
        window.sessionStorage.setItem('zentrio_home_intro_seen', '1');
      } catch {}
      document.documentElement.classList.remove('zentrio-intro-locked');
      setIntroPhase('revealed');
    };

    const morphTimer = window.setTimeout(() => {
      window.clearInterval(cycleTimer);
      setIntroPhase('morph');
    }, 1350);

    const soloTimer = window.setTimeout(() => {
      setIntroPhase('logo_solo');
    }, 1700);

    const revealTimer = window.setTimeout(finishIntro, 2500);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.clearTimeout(morphTimer);
        window.clearTimeout(soloTimer);
        window.clearTimeout(revealTimer);
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(cycleTimer);
      window.clearTimeout(morphTimer);
      window.clearTimeout(soloTimer);
      window.clearTimeout(revealTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.documentElement.classList.remove('zentrio-intro-locked');
    };
  }, []);

  // Cursor tracking for logo & 3D name sensitivity + center-explode trigger
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      cursorRef.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      cursorRef.current.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  // Smooth scroll & resize tracking
  useEffect(() => {
    const updateScroll = () => {
      const vh = Math.max(1, window.innerHeight);
      const y = window.scrollY;
      setIsDesktop(window.innerWidth >= 1024);

      scrollDockRef.current = Math.max(0, Math.min(1, y / (vh * 0.42)));

      const fade = Math.max(0, Math.min(1, 1 - y / (vh * 0.25)));
      setHeroScrollFade(fade);
    };

    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, []);

  const logoVisible = introPhase !== 'kinetic';
  const chromeVisible = introPhase === 'revealed';
  const currentFrame = KINETIC_FRAMES[frameIndex];

  const logoLayerOpacity = isDesktop ? 1 : heroScrollFade;

  return (
    <div className="relative bg-[#f8fafc] text-slate-950">
      {/* =====================================================================
          PERSISTENT 3D OBSIDIAN LOGO + NAME STAGE (Synced to Flexbox slot rects)
         ===================================================================== */}
      <div
        className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-300"
        style={{ opacity: logoVisible ? logoLayerOpacity : 0 }}
      >
        <Logo3DCanvas
          scrollDockRef={scrollDockRef}
          introActive={logoVisible}
          wordmarkActive={chromeVisible}
          cursorRef={cursorRef}
          heroSlotRef={heroLogoSlotRef}
          cornerSlotRef={cornerLogoSlotRef}
          heroNameSlotRef={heroNameSlotRef}
          cornerNameSlotRef={cornerNameSlotRef}
          onModelsReady={() => setModelsReady(true)}
        />
      </div>

      {/* =====================================================================
          SESSION-SCOPED KINETIC INTRO -> MORPH -> SOLO OBSIDIAN LOGO (click/Esc skips)
         ===================================================================== */}
      {introPhase !== 'revealed' && (
        <div
          onClick={() => {
            try {
              window.sessionStorage.setItem('zentrio_home_intro_seen', '1');
            } catch {}
            document.documentElement.classList.remove('zentrio-intro-locked');
            setIntroPhase('revealed');
          }}
          className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden transition-all duration-700 ${
            introPhase === 'logo_solo' ? 'pointer-events-none bg-transparent' : 'bg-[#f8fafc]'
          }`}
        >
          <div
            className={`px-6 text-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              introPhase === 'kinetic'
                ? 'opacity-100 scale-100 blur-0'
                : introPhase === 'morph'
                  ? 'opacity-0 scale-[0.2] blur-md'
                  : 'opacity-0 scale-0'
            }`}
          >
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.34em] text-[#ff7a1a]">
              {currentFrame.secondary}
            </div>
            <div
              className={`mt-3 text-4xl sm:text-6xl md:text-7xl font-extrabold leading-none ${
                currentFrame.fontClass
              } ${currentFrame.accent ? 'text-[#ff7a1a]' : 'text-[#141922]'}`}
            >
              {currentFrame.primary}
            </div>
          </div>

          {introPhase === 'morph' && (
            <div className="pointer-events-none absolute h-36 w-36 animate-ping rounded-full border-2 border-[#ff7a1a]/60" />
          )}
        </div>
      )}

      {/* =====================================================================
          1. UNIFIED RESPONSIVE HERO GROUP (All 6 elements move together)
         ===================================================================== */}
      <section
        className="relative z-10 flex min-h-[calc(100svh-68px)] flex-col items-center justify-center pt-[clamp(1rem,5svh,4.5rem)] pb-[max(1rem,clamp(1rem,3svh,2.5rem))]"
        style={{
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div
          className="hero-unified-group flex w-full max-w-[min(92vw,760px)] flex-col items-center text-center transition-opacity duration-500"
          style={{
            opacity: chromeVisible ? 1 : 0,
            pointerEvents: chromeVisible ? 'auto' : 'none',
          }}
        >
          {/* 1. Responsive 3D Logo Layout Slot (with 2D fallback until GLB models are ready) */}
          <div
            ref={heroLogoSlotRef}
            className="hero-logo-slot relative flex aspect-[733/533] shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <img
              src="/zentrio-mark.png"
              alt=""
              className={`h-[72%] w-auto object-contain transition-opacity duration-300 ${modelsReady ? 'opacity-0' : 'opacity-90'}`}
            />
          </div>

          {/* 2. Responsive 3D ZENTRIO Name Layout Slot (with 2D wordmark fallback until GLB ready) */}
          <div
            ref={heroNameSlotRef}
            className="hero-wordmark-slot relative flex aspect-[619/111] max-w-full shrink-0 items-center justify-center"
          >
            <h1 className={modelsReady ? 'sr-only' : 'font-heading text-4xl sm:text-6xl font-extrabold tracking-[0.14em] text-[#141922] transition-opacity duration-300'}>
              ZENTRIO
            </h1>
          </div>

          {/* 3–6. Subtitles & Action Buttons (fade cleanly on scroll) */}
          <div
            className="flex w-full flex-col items-center transition-all duration-300"
            style={{
              opacity: chromeVisible ? heroScrollFade : 0,
              transform: `translateY(${(1 - heroScrollFade) * -10}px)`,
              pointerEvents: heroScrollFade < 0.2 ? 'none' : 'auto',
            }}
          >
            <p className="mt-[clamp(0.7rem,1.9svh,1.25rem)] font-mono text-[clamp(10px,1.2vw,12px)] font-semibold uppercase tracking-[clamp(0.18em,0.5vw,0.28em)] text-slate-900">
              Software Solutions
            </p>
            <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-mono text-[clamp(9.5px,1.05vw,11.5px)] font-medium uppercase tracking-[clamp(0.12em,0.38vw,0.24em)] text-slate-500">
              <span>Agile</span>
              <span className="text-[#ff7a1a]">·</span>
              <span>Progressive</span>
              <span className="text-[#ff7a1a]">·</span>
              <span>Endurance</span>
            </p>

            <div className="mt-[clamp(1.1rem,3svh,2rem)] flex w-full max-w-[360px] flex-col min-[360px]:flex-row items-center justify-center gap-3">
              <a
                href="/portal/client-register"
                className="logo-blade-pill inline-flex min-h-[44px] w-full min-[360px]:w-auto items-center justify-center whitespace-nowrap bg-[#141922] px-6 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.15em] text-white transition hover:bg-[#ff7a1a] hover:text-[#0b0f17]"
              >
                Start a Project
              </a>
              <a
                href="/projects"
                className="logo-blade-pill inline-flex min-h-[44px] w-full min-[360px]:w-auto items-center justify-center whitespace-nowrap border border-slate-900/15 bg-white px-6 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.15em] text-slate-800 transition hover:border-slate-900/40"
              >
                Work
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2. CORNER LOGO + WORDMARK | OPPOSITE EDITORIAL INFO
         ===================================================================== */}
      <section
        id="about"
        className="relative z-10 border-t border-slate-200 bg-transparent py-20 lg:py-28 px-4 sm:px-8"
      >
        <div className="mx-auto grid max-w-[1260px] gap-12 lg:grid-cols-12">
          {/* Left Sticky Column (Desktop): Corner-Docked 3D Logo + 3D Name Lockup */}
          <div className="hidden lg:block lg:col-span-5">
            <div className="sticky top-28 flex flex-col items-center">
              <div
                ref={cornerLogoSlotRef}
                className="w-[180px] aspect-[733/533]"
                aria-hidden="true"
              />
              <div
                ref={cornerNameSlotRef}
                className="mt-3 w-[196px] aspect-[619/111]"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Right Column (Opposite Side): Clean, Concise Company, Services & Vision */}
          <div className="lg:col-span-7 space-y-20 sm:space-y-24">
            {/* Company Overview */}
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#ff7a1a]">
                01 / Company
              </span>
              <h2 className="mt-3 font-heading text-2xl sm:text-4xl font-extrabold tracking-[-0.03em] text-slate-950">
                Engineered software built for long-term endurance.
              </h2>
              <p className="mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-slate-600">
                Founded in 2024, Zentrio delivers production web platforms, mobile apps, grounded RAG AI, and computer vision pipelines with approx. starting estimates tailored to your requirements and full source ownership.
              </p>
              <div className="mt-8 grid grid-cols-3 gap-4 sm:gap-6 border-t border-slate-200 pt-6">
                <div>
                  <div className="font-heading text-xl sm:text-3xl font-extrabold text-slate-950">15+</div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">Systems Shipped</div>
                </div>
                <div>
                  <div className="font-heading text-xl sm:text-3xl font-extrabold text-slate-950">7–14d</div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">MVP Kickoff</div>
                </div>
                <div>
                  <div className="font-heading text-xl sm:text-3xl font-extrabold text-[#ff7a1a]">100%</div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">Code Ownership</div>
                </div>
              </div>
            </div>

            {/* Services Provided — Clean Software Studio List Layout */}
            <div>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#ff7a1a]">
                    02 / Services
                  </span>
                  <h2 className="mt-2 font-heading text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-slate-950">
                    Capabilities
                  </h2>
                </div>
                <a
                  href="/pricing"
                  className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-slate-700 hover:text-[#ff7a1a]"
                >
                  Pricing &rarr;
                </a>
              </div>

              <div className="mt-8 border-t border-slate-200">
                {SERVICES_EDITORIAL.map((svc) => (
                  <a
                    key={svc.idx}
                    href={svc.href}
                    className="group grid grid-cols-[36px_1fr] sm:grid-cols-[56px_1.1fr_1.5fr_auto] items-center gap-3 sm:gap-4 border-b border-slate-200 py-5 sm:py-6 transition-all duration-200 hover:bg-slate-50 sm:hover:px-3"
                  >
                    <span className="font-mono text-xs font-semibold text-slate-400 group-hover:text-[#ff7a1a]">
                      {svc.idx}
                    </span>
                    <h3 className="font-heading text-base sm:text-lg font-bold text-slate-950">
                      {svc.title}
                    </h3>
                    <p className="col-span-2 sm:col-span-1 text-sm leading-relaxed text-slate-600">
                      {svc.detail}
                    </p>
                    <span className="hidden sm:inline-flex font-mono text-base text-slate-400 transition-transform group-hover:translate-x-1 group-hover:-translate-y-0.5 group-hover:text-[#ff7a1a]">
                      ↗
                    </span>
                  </a>
                ))}
              </div>
            </div>

            {/* Motive, Vision & Mission */}
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#ff7a1a]">
                03 / Direction
              </span>
              <div className="mt-6 grid gap-6 sm:grid-cols-3 border-t border-slate-200 pt-7">
                <div>
                  <div className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-slate-950">
                    Motive
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Replace fragmented builds with clear architecture and direct engineering ownership.
                  </p>
                </div>
                <div>
                  <div className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-slate-950">
                    Vision
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Dependable software and applied AI built to scale cleanly long after launch.
                  </p>
                </div>
                <div>
                  <div className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-slate-950">
                    Mission
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Ship with agile speed, progressive craft, and production-grade endurance.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
