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
    timeline: '2–5 Weeks',
    stack: 'Astro · React · Node.js · Firestore',
    deliverable: 'Production web app, RBAC portal & source repo',
    href: '/pricing',
  },
  {
    idx: '02',
    title: 'Applied AI & Grounded RAG',
    detail: 'Enterprise knowledge assistants and multi-provider LLM pipelines with vector search and source citations.',
    timeline: '2–4 Weeks',
    stack: 'LLMs · Embeddings · Vector DB · Streaming API',
    deliverable: 'Cited RAG assistant, eval suite & prompt guardrails',
    href: '/pricing',
  },
  {
    idx: '03',
    title: 'Machine Learning & Vision',
    detail: 'Real-time PyTorch and YOLO computer vision models engineered for low-latency production inference.',
    timeline: '3–6 Weeks',
    stack: 'PyTorch · YOLO · FastAPI · Docker',
    deliverable: 'Trained weights, inference API & benchmark report',
    href: '/projects',
  },
  {
    idx: '04',
    title: 'Mobile & Product Engineering',
    detail: 'Cross-platform Flutter and React Native builds paired with accessible, token-driven UI design systems.',
    timeline: '3–6 Weeks',
    stack: 'Flutter · React Native · TypeScript',
    deliverable: 'iOS/Android builds, design tokens & backend sync',
    href: '/projects',
  },
];

const STACK_PILLS = ['Astro', 'React 19', 'Node.js', 'TypeScript', 'Firestore', 'Applied AI', 'PyTorch'];

const COMPANY_PILLARS = [
  {
    id: 'systems',
    label: 'Systems',
    headline: 'Engineered software built for long-term endurance.',
    summary:
      'Founded in 2024, Zentrio builds production web platforms, role-based portals, and cloud APIs designed to stay maintainable years after launch.',
    highlight: 'Zero vendor lock-in with clean modular TypeScript & Node.js repositories.',
  },
  {
    id: 'ai',
    label: 'AI & Data',
    headline: 'Grounded AI pipelines with measurable accuracy.',
    summary:
      'We pair vector retrieval, structured prompt guardrails, and PyTorch vision models with real-time streaming interfaces and auditability.',
    highlight: 'Source-cited RAG assistants and low-latency inference APIs.',
  },
  {
    id: 'ownership',
    label: 'Ownership',
    headline: 'Transparent scope, milestones, and 100% code handover.',
    summary:
      'Every engagement includes fixed approx. estimates, milestone previews in your client workspace, and complete IP & repository transfer.',
    highlight: 'Direct engineer access—no middle-layer agency handoffs.',
  },
];

const DELIVERY_STEPS = [
  {
    step: '01',
    label: 'Discover',
    desc: 'Scope, constraints & fixed estimate',
    detail: 'We map your core workflows, technical constraints, and milestone budget into a clear specification within 48 hours.',
    checkpoint: 'Fixed Scope & Milestone Plan',
  },
  {
    step: '02',
    label: 'Architect',
    desc: 'Data model, APIs & UI system',
    detail: 'Database schemas, RBAC security boundaries, and interactive component architecture are locked before heavy build begins.',
    checkpoint: 'System Blueprint & Prototype',
  },
  {
    step: '03',
    label: 'Ship',
    desc: 'Iterative builds with live previews',
    detail: 'Weekly staging deployments inside your Zentrio client workspace so you test real features continuously.',
    checkpoint: 'Staging Builds & QA Sign-off',
  },
  {
    step: '04',
    label: 'Scale',
    desc: 'Full source handover & endurance',
    detail: 'Production launch, CI/CD documentation, and 100% source code ownership with optional ongoing SLA support.',
    checkpoint: 'Production Launch & IP Transfer',
  },
];

const SECTION_LABELS: Record<number, { code: string; title: string }> = {
  0: { code: '00', title: 'Overview' },
  1: { code: '01', title: 'Company' },
  2: { code: '02', title: 'Services' },
  3: { code: '03', title: 'Direction' },
};

export const HomeExperience: React.FC = () => {
  const [introPhase, setIntroPhase] = useState<IntroPhase>('kinetic');
  const [frameIndex, setFrameIndex] = useState(0);
  const [heroScrollFade, setHeroScrollFade] = useState(1);
  const [isDesktop, setIsDesktop] = useState(true);
  const [modelsReady, setModelsReady] = useState(false);
  const [activeSection, setActiveSection] = useState(0);
  const [selectedServiceIdx, setSelectedServiceIdx] = useState(0);
  const [selectedPillarIdx, setSelectedPillarIdx] = useState(0);
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);

  const cursorRef = useRef({ x: -9, y: -9 });
  const scrollDockRef = useRef(0);
  const activeSectionRef = useRef(0);

  const heroLogoSlotRef = useRef<HTMLDivElement>(null);
  const cornerLogoSlotRef = useRef<HTMLDivElement>(null);
  const heroNameSlotRef = useRef<HTMLDivElement>(null);
  const companyRef = useRef<HTMLDivElement>(null);
  const servicesRef = useRef<HTMLDivElement>(null);
  const directionRef = useRef<HTMLDivElement>(null);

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

  // Section-driven 3D emblem state observer
  useEffect(() => {
    const targets: Array<{ el: HTMLDivElement | null; idx: number }> = [
      { el: companyRef.current, idx: 1 },
      { el: servicesRef.current, idx: 2 },
      { el: directionRef.current, idx: 3 },
    ];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const found = targets.find((t) => t.el === entry.target);
            if (found) {
              activeSectionRef.current = found.idx;
              setActiveSection(found.idx);
            }
          }
        }
      },
      { rootMargin: '-35% 0px -45% 0px', threshold: 0.05 }
    );
    targets.forEach((t) => {
      if (t.el) observer.observe(t.el);
    });
    return () => observer.disconnect();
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
          activeSectionRef={activeSectionRef}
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
          {/* Left Sticky Column (Desktop): Corner-Docked 3D Emblem + Architectural Status Badge */}
          <div className="hidden lg:block lg:col-span-5">
            <div className="sticky top-28 flex flex-col items-center">
              <div
                ref={cornerLogoSlotRef}
                className="w-[190px] aspect-[733/533]"
                aria-hidden="true"
              />
              <div className="mt-4 flex flex-col items-center text-center">
                <div className="font-heading text-sm font-extrabold uppercase tracking-[0.26em] text-[#141922]">
                  Zentrio
                </div>
                <div className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600 shadow-2xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#ff7a1a]" />
                  <span>{(SECTION_LABELS[activeSection] || SECTION_LABELS[1]).code} / {(SECTION_LABELS[activeSection] || SECTION_LABELS[1]).title}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: 3 Distinct, Interactive Architectural Sections */}
          <div className="lg:col-span-7 space-y-24 sm:space-y-28">
            {/* 01 / COMPANY — Interactive Pillar Switcher + Bento Grid */}
            <div ref={companyRef}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#ff7a1a]">
                  01 / Company
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                  {COMPANY_PILLARS.map((pillar, idx) => (
                    <button
                      key={pillar.id}
                      type="button"
                      onClick={() => setSelectedPillarIdx(idx)}
                      className={`cursor-pointer rounded-md px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                        selectedPillarIdx === idx
                          ? 'bg-[#141922] text-white'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {pillar.label}
                    </button>
                  ))}
                </div>
              </div>

              <h2 className="mt-4 font-heading text-2xl sm:text-4xl font-extrabold tracking-[-0.03em] text-slate-950">
                {COMPANY_PILLARS[selectedPillarIdx].headline}
              </h2>
              <p className="mt-3 max-w-2xl text-sm sm:text-base leading-relaxed text-slate-600">
                {COMPANY_PILLARS[selectedPillarIdx].summary}
              </p>

              {/* Bento Grid: Highlight + Metrics + Stack */}
              <div className="mt-7 grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-7 rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#ff7a1a]">
                    Architectural Principle
                  </div>
                  <p className="mt-2 text-sm font-medium leading-relaxed text-slate-800">
                    {COMPANY_PILLARS[selectedPillarIdx].highlight}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {STACK_PILLS.map((tech) => (
                      <span
                        key={tech}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-5 grid grid-cols-2 sm:grid-cols-1 gap-3">
                  <div className="rounded-2xl bg-[#141922] p-4 text-white">
                    <div className="font-heading text-2xl font-extrabold text-[#ff7a1a]">100%</div>
                    <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300">
                      Source Code Ownership
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <div className="font-heading text-xl font-extrabold text-slate-950">15+</div>
                      <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-slate-500">Shipped</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <div className="font-heading text-xl font-extrabold text-slate-950">7–14d</div>
                      <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-slate-500">Kickoff</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 02 / SERVICES — Interactive Dark Studio Showcase */}
            <div ref={servicesRef}>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#ff7a1a]">
                    02 / Services
                  </span>
                  <h2 className="mt-2 font-heading text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-slate-950">
                    Capabilities Studio
                  </h2>
                </div>
                <a
                  href="/pricing"
                  className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-slate-700 hover:text-[#ff7a1a]"
                >
                  Full Pricing &rarr;
                </a>
              </div>

              {/* Capability Selector Tabs */}
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SERVICES_EDITORIAL.map((svc, idx) => {
                  const selected = selectedServiceIdx === idx;
                  return (
                    <button
                      key={svc.idx}
                      type="button"
                      onClick={() => setSelectedServiceIdx(idx)}
                      className={`cursor-pointer rounded-xl border px-3.5 py-3 text-left transition-all ${
                        selected
                          ? 'border-[#141922] bg-[#141922] text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div className={`font-mono text-[10px] font-bold ${selected ? 'text-[#ff7a1a]' : 'text-slate-400'}`}>
                        {svc.idx}
                      </div>
                      <div className="mt-1 font-heading text-xs font-bold leading-snug">
                        {svc.title}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Dark Obsidian Showcase Panel */}
              <div className="mt-4 rounded-2xl bg-[#141922] p-6 sm:p-7 text-white shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#ff7a1a]">
                      Capability {SERVICES_EDITORIAL[selectedServiceIdx].idx}
                    </span>
                    <h3 className="mt-1 font-heading text-xl sm:text-2xl font-extrabold text-white">
                      {SERVICES_EDITORIAL[selectedServiceIdx].title}
                    </h3>
                  </div>
                  <span className="rounded-full border border-[#ff7a1a]/40 bg-[#ff7a1a]/15 px-3 py-1 font-mono text-[11px] font-semibold text-[#ff9a4d]">
                    Est. {SERVICES_EDITORIAL[selectedServiceIdx].timeline}
                  </span>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-slate-300">
                  {SERVICES_EDITORIAL[selectedServiceIdx].detail}
                </p>

                <div className="mt-6 grid gap-4 sm:grid-cols-2 rounded-xl border border-white/10 bg-white/5 p-4 text-xs">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Core Stack</div>
                    <div className="mt-1 font-medium text-white">{SERVICES_EDITORIAL[selectedServiceIdx].stack}</div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Key Deliverable</div>
                    <div className="mt-1 font-medium text-white">{SERVICES_EDITORIAL[selectedServiceIdx].deliverable}</div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href={SERVICES_EDITORIAL[selectedServiceIdx].href}
                    className="logo-blade-pill inline-flex items-center gap-2 bg-[#ff7a1a] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#0b0f17] transition hover:bg-[#ff9240]"
                  >
                    Explore &amp; Estimate &rarr;
                  </a>
                  <a
                    href="/portal/client-register"
                    className="inline-flex items-center rounded-lg border border-white/15 px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-slate-200 transition hover:border-white/40 hover:text-white"
                  >
                    Request Scope
                  </a>
                </div>
              </div>
            </div>

            {/* 03 / DIRECTION — Interactive 4-Phase Delivery Stepper + Ethos */}
            <div ref={directionRef}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-[#ff7a1a]">
                    03 / Direction
                  </span>
                  <h2 className="mt-2 font-heading text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-slate-950">
                    How We Deliver
                  </h2>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  Step {DELIVERY_STEPS[selectedStepIdx].step} of 04
                </span>
              </div>

              {/* Interactive Stepper */}
              <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="grid grid-cols-4 gap-2">
                  {DELIVERY_STEPS.map((item, idx) => {
                    const active = selectedStepIdx === idx;
                    return (
                      <button
                        key={item.step}
                        type="button"
                        onClick={() => setSelectedStepIdx(idx)}
                        className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-[#ff7a1a] bg-[#ff7a1a]/8'
                            : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                        }`}
                      >
                        <div className={`font-mono text-[10px] font-bold ${active ? 'text-[#ff7a1a]' : 'text-slate-400'}`}>
                          {item.step}
                        </div>
                        <div className="mt-0.5 font-heading text-xs sm:text-sm font-bold text-slate-950">
                          {item.label}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-heading text-lg font-bold text-slate-950">
                      {DELIVERY_STEPS[selectedStepIdx].step}. {DELIVERY_STEPS[selectedStepIdx].label} — {DELIVERY_STEPS[selectedStepIdx].desc}
                    </div>
                    <span className="rounded-md bg-[#141922] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
                      {DELIVERY_STEPS[selectedStepIdx].checkpoint}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {DELIVERY_STEPS[selectedStepIdx].detail}
                  </p>
                </div>
              </div>

              {/* Motive / Vision / Mission Compact Strip */}
              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff7a1a]">Motive</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Replace fragmented builds with clear architecture and direct engineering ownership.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff7a1a]">Vision</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Dependable software and applied AI built to scale cleanly long after launch.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff7a1a]">Mission</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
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
