import React, { useState } from 'react';
import type { ProjectCaseStudy } from '../data/site';
import { X, ArrowUpRight, CheckCircle2 } from 'lucide-react';

interface Props {
  projects: ProjectCaseStudy[];
}

export const ProjectsShowcaseIsland: React.FC<Props> = ({ projects }) => {
  const categories = ['All', ...Array.from(new Set(projects.map((p) => p.category)))];
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeProject, setActiveProject] = useState<ProjectCaseStudy | null>(null);

  const visible =
    selectedCategory === 'All'
      ? projects
      : projects.filter((p) => p.category === selectedCategory);

  return (
    <div>
      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => {
          const active = cat === selectedCategory;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={
                active
                  ? 'rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer'
                  : 'rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 cursor-pointer'
              }
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Case Studies Grid */}
      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visible.map((proj) => (
          <article
            key={proj.id}
            className="enterprise-card flex flex-col overflow-hidden"
          >
            <div className="aspect-[16/10] w-full overflow-hidden border-b border-slate-200 bg-slate-100">
              <img
                src={proj.image}
                alt={proj.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
              />
            </div>
            <div className="flex flex-1 flex-col p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {proj.category}
                </span>
                <span className="font-mono text-xs font-medium text-teal-700">
                  {proj.metrics.impact}
                </span>
              </div>
              <h2 className="mt-3 font-heading text-lg font-bold text-slate-900">{proj.title}</h2>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{proj.shortDesc}</p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {proj.technologies.slice(0, 4).map((tech) => (
                  <span
                    key={tech}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                  >
                    {tech}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setActiveProject(proj)}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
              >
                <span>Inspect Architecture</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Detail Modal */}
      {activeProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setActiveProject(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-56 w-full overflow-hidden border-b border-slate-200 bg-slate-100">
              <img
                src={activeProject.image}
                alt={activeProject.title}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setActiveProject(null)}
                aria-label="Close modal"
                className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-slate-700 shadow-sm hover:bg-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 sm:p-8">
              <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                {activeProject.category}
              </span>
              <h3 className="mt-3 font-heading text-2xl font-bold text-slate-950">
                {activeProject.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {activeProject.longDesc}
              </p>

              <div className="mt-6 grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Timeline</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">{activeProject.metrics.timeline}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Reference</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">{activeProject.metrics.client}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Outcome</div>
                  <div className="mt-0.5 text-sm font-bold text-teal-700">{activeProject.metrics.impact}</div>
                </div>
              </div>

              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
                    Key Capabilities
                  </h4>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600">
                    {activeProject.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
                    Use Cases
                  </h4>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600">
                    {activeProject.useCases.map((u) => (
                      <li key={u} className="flex items-start gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" />
                        <span>{u}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-6 border-t border-slate-200 pt-5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
                  Technology Stack
                </h4>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeProject.technologies.map((tech) => (
                    <span
                      key={tech}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
