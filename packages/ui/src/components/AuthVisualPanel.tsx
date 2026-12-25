import React from 'react';
import { ShieldCheck, Cpu, Zap } from 'lucide-react';

export type AuthVisualVariant =
  | 'client-login'
  | 'client-register'
  | 'worker-login'
  | 'admin-login'
  | 'default';

export interface AuthVisualPanelProps {
  variant?: AuthVisualVariant;
  className?: string;
}

const VARIANT_META: Record<
  AuthVisualVariant,
  { badge: string; title: string; description: string }
> = {
  'client-login': {
    badge: 'Client Hub',
    title: 'Autonomous AI Solutions & Real-Time Workspace',
    description:
      'Access active startup projects, track milestones, inspect deliverables, and collaborate with your engineering team in real time.',
  },
  'client-register': {
    badge: 'Workspace Onboarding',
    title: 'Launch Your Dedicated AI Engineering Hub',
    description:
      'Activate a verified Zentrio workspace with encrypted session persistence, live project telemetry, and direct delivery tracking.',
  },
  'worker-login': {
    badge: 'Worker Terminal',
    title: 'Precision Engineering & Neural Delivery Suite',
    description:
      'Manage assigned engineering sprints, submit verified deliverables, and synchronize workspace attendance seamlessly.',
  },
  'admin-login': {
    badge: 'Admin Central',
    title: 'Unified Control Room & Security Governance',
    description:
      'Oversee global operations, review client deliveries, manage role-based access, and monitor live platform telemetry.',
  },
  default: {
    badge: 'Neural Core',
    title: 'Autonomous AI Solutions & Real-Time Workspace',
    description:
      'Architecting next-generation artificial intelligence platforms, neural automation pipelines, and high-performance developer ecosystems.',
  },
};

export const AuthVisualPanel: React.FC<AuthVisualPanelProps> = ({
  variant = 'default',
  className = '',
}) => {
  const meta = VARIANT_META[variant] || VARIANT_META.default;

  return (
    <div
      className={`relative hidden lg:flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/50 dark:border-slate-800/50 hover:border-cyan-400/50 p-8 min-h-[540px] shadow-2xl hover:shadow-[0_0_45px_-12px_rgba(34,211,238,0.35)] transition-all duration-500 z-10 group ${className}`}
    >
      {/* Background Video with smooth hover zoom & brightness */}
      <video
        ref={(el) => {
          if (el) {
            el.muted = true;
            el.play().catch(() => {});
          }
        }}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        onCanPlay={(e) => {
          e.currentTarget.muted = true;
          e.currentTarget.play().catch(() => {});
        }}
        onLoadedData={(e) => {
          e.currentTarget.muted = true;
          e.currentTarget.play().catch(() => {});
        }}
        className="absolute inset-0 w-full h-full object-cover z-0 scale-100 group-hover:scale-105 brightness-90 group-hover:brightness-105 transition-all duration-700 ease-out pointer-events-none will-change-transform motion-reduce:transition-none motion-reduce:transform-none"
      >
        <source src="/videos/background-video.mp4" type="video/mp4" />
        <source src="/assets/videos/background-video.mp4" type="video/mp4" />
        <source src="/background-video.mp4" type="video/mp4" />
      </video>

      {/* Subtle Dark Vignette & Hover Glow Overlay */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-10 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-slate-950/60 group-hover:from-slate-950/75 group-hover:via-slate-950/20 group-hover:to-slate-950/50 transition-colors duration-700 pointer-events-none"
      />

      {/* Top Header Badge */}
      <div className="relative z-20 flex items-center justify-between">
        <div className="flex items-center space-x-2 px-3 py-1.5 rounded-full bg-slate-900/70 border border-slate-700/50 group-hover:border-cyan-400/40 backdrop-blur-md transition-colors duration-300">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />
          <span className="text-[10px] font-bold tracking-wider text-slate-200 uppercase">
            Zentrio · {meta.badge}
          </span>
        </div>
        <div className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 group-hover:border-cyan-400/40 backdrop-blur-md transition-colors duration-300">
          <Cpu className="w-3.5 h-3.5 text-indigo-400" />
          <span className="text-[10px] font-bold text-indigo-300">Live Engine v3.0</span>
        </div>
      </div>

      {/* Bottom Content Area */}
      <div className="relative z-20 space-y-4">
        <div className="space-y-2">
          <h3 className="text-2xl font-extrabold tracking-tight text-white drop-shadow-md">
            {meta.title}
          </h3>
          <p className="text-xs text-slate-300 font-medium leading-relaxed drop-shadow">
            {meta.description}
          </p>
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-3 gap-3 pt-2">
          <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-md flex flex-col items-center text-center transition-all duration-300 hover:-translate-y-1 hover:bg-slate-900/85 hover:border-cyan-400/60 hover:shadow-[0_0_20px_-4px_rgba(34,211,238,0.4)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 group/card">
            <ShieldCheck className="w-4 h-4 text-emerald-400 mb-1 transition-transform duration-300 group-hover/card:scale-110 motion-reduce:transform-none" />
            <span className="text-[10px] font-bold text-white">256-Bit SSL</span>
            <span className="text-[8px] text-slate-400">Encrypted Session</span>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-md flex flex-col items-center text-center transition-all duration-300 hover:-translate-y-1 hover:bg-slate-900/85 hover:border-cyan-400/60 hover:shadow-[0_0_20px_-4px_rgba(34,211,238,0.4)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 group/card">
            <Zap className="w-4 h-4 text-cyan-400 mb-1 transition-transform duration-300 group-hover/card:scale-110 motion-reduce:transform-none" />
            <span className="text-[10px] font-bold text-white">Real-Time</span>
            <span className="text-[8px] text-slate-400">Live Socket Sync</span>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-md flex flex-col items-center text-center transition-all duration-300 hover:-translate-y-1 hover:bg-slate-900/85 hover:border-cyan-400/60 hover:shadow-[0_0_20px_-4px_rgba(34,211,238,0.4)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 group/card">
            <Cpu className="w-4 h-4 text-indigo-400 mb-1 transition-transform duration-300 group-hover/card:scale-110 motion-reduce:transform-none" />
            <span className="text-[10px] font-bold text-white">Firestore</span>
            <span className="text-[8px] text-slate-400">Cloud Persistence</span>
          </div>
        </div>
      </div>
    </div>
  );
};
