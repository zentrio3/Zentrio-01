export interface ServiceItem {
  id: string;
  title: string;
  summary: string;
  highlights: string[];
  icon: 'code' | 'smartphone' | 'bot' | 'cpu' | 'chart' | 'layers';
}

export interface ProjectCaseStudy {
  id: number;
  title: string;
  category: string;
  shortDesc: string;
  longDesc: string;
  technologies: string[];
  features: string[];
  useCases: string[];
  metrics: {
    timeline: string;
    client: string;
    impact: string;
  };
  image: string;
}

export interface PricingTier {
  id: string;
  tier: string;
  description: string;
  originalPrice: number;
  offerPrice: number;
  discountLabel: string;
  billingType: string;
  popular?: boolean;
  features: string[];
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  bio: string;
  quote: string;
  experience: string;
  email: string;
  skills: { name: string; level: number }[];
  image: string;
}

export const SITE_INFO = {
  name: 'Zentrio',
  tagline: 'Enterprise Software & Applied AI Engineering',
  description:
    'Zentrio architects production web platforms, cross-platform mobile apps, custom RAG assistants, and computer vision pipelines for modern organizations.',
  domain: 'https://zentrio.ai',
  contactEmail: 'zentrio3.contact@gmail.com',
  supportEmail: 'zentriotechnology3@gmail.com',
  founded: 'Q1 2024',
  location: 'India (Remote-First Global Delivery)',
  copyright: '© 2026 Zentrio. All rights reserved.',
  socials: [
    { label: 'LinkedIn', href: 'https://www.linkedin.com/company/zentrio3' },
    { label: 'GitHub', href: 'https://github.com/Rishi4676/ZENTRIO3' },
    { label: 'YouTube', href: 'https://www.youtube.com/@zentrio3' },
    { label: 'X', href: 'https://x.com/zentrio_3' },
    { label: 'Instagram', href: 'https://www.instagram.com/zentrio3' },
  ],
};

export const HOME_STATS = [
  { value: '2+ Years', label: 'Engineering Collective' },
  { value: '15+', label: 'Production Systems Delivered' },
  { value: '99%', label: 'Client Satisfaction Rate' },
  { value: '7–14 Days', label: 'Typical MVP Kickoff' },
];

export const COMPANY_TIMELINE = [
  {
    period: 'Q1 2024',
    title: 'Zentrio Founded',
    description:
      'Established by a core engineering collective focused on applied machine learning, model tuning, and full-stack product delivery.',
  },
  {
    period: 'Q3 2025',
    title: 'V2 Platform & Cloud Architecture',
    description:
      'Standardized reusable full-stack blueprints, automated CI/CD deployments, and production RAG integration pipelines.',
  },
  {
    period: '2026 — Active',
    title: 'Unified Enterprise Workspaces & AI Agents',
    description:
      'Delivering end-to-end client portals, role-based operational dashboards, invoicing flows, and YOLO vision systems.',
  },
];

export const CORE_SERVICES: ServiceItem[] = [
  {
    id: 'svc_web',
    title: 'Web Applications & Portals',
    summary:
      'Production React, Astro, and Node.js platforms built with httpOnly JWT sessions, CSRF defense, and cloud Firestore persistence.',
    highlights: ['Role-based access control', 'API & webhook engineering', 'Performance & SEO optimization'],
    icon: 'code',
  },
  {
    id: 'svc_mobile',
    title: 'Mobile Platforms',
    summary:
      'Cross-platform iOS and Android applications engineered with Flutter and React Native, backed by offline-capable sync.',
    highlights: ['Biometric authentication', 'Offline-first local cache', 'Real-time push notifications'],
    icon: 'smartphone',
  },
  {
    id: 'svc_ai_rag',
    title: 'RAG Chatbots & AI Assistants',
    summary:
      'Custom support and knowledge assistants using Gemini, Claude, and OpenAI with grounded vector retrieval and citations.',
    highlights: ['Document & KB ingestion', 'Hallucination guardrails', 'Multi-provider routing'],
    icon: 'bot',
  },
  {
    id: 'svc_ml',
    title: 'Machine Learning & Vision',
    summary:
      'Custom predictive models, automated classification engines, and low-latency YOLO computer vision inference pipelines.',
    highlights: ['PyTorch & TensorFlow', 'YOLO object detection', 'Production inference APIs'],
    icon: 'cpu',
  },
  {
    id: 'svc_analytics',
    title: 'Data Engineering & BI',
    summary:
      'Automated Python and Spark data pipelines feeding executive KPI dashboards, anomaly detection, and scheduled PDF reporting.',
    highlights: ['ETL pipeline automation', 'Interactive BI charts', 'Automated executive digests'],
    icon: 'chart',
  },
  {
    id: 'svc_uiux',
    title: 'UI/UX & Brand Systems',
    summary:
      'High-clarity enterprise design systems, interactive Figma prototypes, accessibility audits, and vector brand guidelines.',
    highlights: ['Design system tokens', 'Interactive wireframes', 'WCAG keyboard accessibility'],
    icon: 'layers',
  },
];

export const PROJECTS_CATALOG: ProjectCaseStudy[] = [
  {
    id: 1,
    title: 'Enterprise Web Portal & SaaS Suite',
    category: 'Web Application',
    shortDesc: 'Custom web applications, client portals, SaaS platforms, and administrative management systems.',
    longDesc:
      'A complete suite of web application solutions engineered for scale and security. We build customized dashboards, client onboarding portals, and operational hubs using modern server-first architectures and hardened APIs.',
    technologies: ['Astro', 'React', 'TypeScript', 'Node.js', 'Express.js', 'Firebase Firestore', 'Tailwind CSS'],
    features: [
      'Clean enterprise UI with accessible component primitives',
      'Secure httpOnly cookie JWT sessions and CSRF double-submit protection',
      'Real-time project tracking, quotation workflows, and audit logs',
      'Cloud-native deployment ready for Vercel and dedicated Node hosts',
    ],
    useCases: [
      'Enterprise SaaS Client & Operations Hubs',
      'Real-time Inventory Tracking & Billing Dashboards',
      'Executive Financial Overview & Reporting Portals',
    ],
    metrics: { timeline: '4 Months', client: 'Synergy Corp', impact: '+38% Workflow Automation' },
    image: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 2,
    title: 'Cross-Platform Mobile Commerce & Ops App',
    category: 'Mobile Application',
    shortDesc: 'Cross-platform and native mobile applications with offline-first synchronization.',
    longDesc:
      'High-performance iOS and Android mobile applications configured with biometric sign-in, push notifications, and resilient local SQLite sync engines for low-connectivity environments.',
    technologies: ['Flutter', 'React Native', 'Expo', 'Kotlin', 'Swift', 'Firebase', 'Supabase'],
    features: [
      'Biometric Fingerprint and FaceID authentication',
      'Offline-first local SQL database synchronization',
      'Scheduled push notifications and deep linking',
      '60fps native rendering performance optimizations',
    ],
    useCases: [
      'Field Operations & CRM Mobile Clients',
      'Connected IoT Sensor Monitoring & Control Apps',
      'Internal Workforce Communication Portals',
    ],
    metrics: { timeline: '3.5 Months', client: 'BioPulse Inc', impact: '120K+ App Installs' },
    image: '/assets/mobile_app.jpg',
  },
  {
    id: 3,
    title: 'Grounded RAG Support Assistant',
    category: 'Chatbot & AI Assistant',
    shortDesc: 'Custom AI assistants, customer support bots, and grounded RAG automation pipelines.',
    longDesc:
      'Autonomous support and knowledge-retrieval pipelines built with Retrieval-Augmented Generation (RAG) over Large Language Models, mapping technical manuals and API docs into cited responses.',
    technologies: ['Gemini', 'OpenAI', 'Claude', 'LangChain', 'RAG', 'Pinecone', 'FAISS'],
    features: [
      'Context-aware vector document ingestion & chunking',
      'Semantic similarity guardrails against hallucinations',
      'Inline source citations and page references',
      'Role-scoped prompt tuning and analytics',
    ],
    useCases: [
      'Automated Tier-1 Customer Support Deflection',
      'Internal Engineering Knowledge Base Search',
      'Interactive Multi-language Product Guides',
    ],
    metrics: { timeline: '2 Months', client: 'Kortex SaaS', impact: '74% Auto-Resolution Rate' },
    image: 'https://images.unsplash.com/photo-1531747118685-ca8fa6e08806?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 4,
    title: 'Predictive Retail & Supply Analytics',
    category: 'Data Analytics',
    shortDesc: 'Business intelligence dashboards and forecasting pipelines with anomaly alerts.',
    longDesc:
      'Automated data pipelines and forecasting engines that extract ERP and transaction logs, detect statistical anomalies, and surface real-time operational KPIs.',
    technologies: ['Python', 'Pandas', 'NumPy', 'SQL', 'Apache Spark', 'Power BI', 'Tableau'],
    features: [
      'Interactive trendlines and multi-dimensional heatmaps',
      'Automated ETL ingestion and validation rules',
      'Scheduled weekly PDF executive summary reports',
      'Statistical outlier and stockout warning alerts',
    ],
    useCases: [
      'Multi-channel Sales Velocity & Demand Forecasting',
      'Supply Chain Bottleneck Identification',
      'Customer Retention & Funnel Conversion Tracking',
    ],
    metrics: { timeline: '5 Months', client: 'Apex Retailers', impact: '-18% Stockout Rate' },
    image: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 5,
    title: 'Startup Brand Architecture & System',
    category: 'Branding & Logo',
    shortDesc: 'Modern startup branding, vector logo systems, and digital design guidelines.',
    longDesc:
      'Comprehensive visual identity packages for technology companies covering typography hierarchies, scalable SVG logo marks, color tokens, and reusable Figma component libraries.',
    technologies: ['Figma', 'Illustrator', 'Photoshop', 'Spline', 'Canva'],
    features: [
      'Responsive SVG vector marks for light and dark surfaces',
      'Figma design tokens and spacing blueprints',
      'Print-ready and digital social asset kits',
      'Comprehensive brand usage documentation',
    ],
    useCases: [
      'Early-stage Tech Startup Identity Launches',
      'SaaS Product Rebrands & UI Consistency Packs',
      'Investor Deck & Marketing Collateral Kits',
    ],
    metrics: { timeline: '1.5 Months', client: 'Nebula Corp', impact: '100% Vector Brand System' },
    image: 'https://images.unsplash.com/photo-1626785774573-4b799315345d?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 6,
    title: 'Corporate Event & Digital RSVP Suite',
    category: 'Invitation Design',
    shortDesc: 'Custom digital invitations, interactive event cards, and RSVP tracking.',
    longDesc:
      'Bespoke digital invitation and RSVP workflows crafted for product launches, conferences, and executive events with clean typography and instant guest confirmation tracking.',
    technologies: ['Figma', 'Illustrator', 'Photoshop', 'Canva', 'Adobe Express'],
    features: [
      'Custom typography and layout compositions',
      'Unique shareable RSVP confirmation links',
      'High-resolution print and vector PDF exports',
      'Mobile-responsive event landing cards',
    ],
    useCases: [
      'Annual Engineering & SaaS Conference Invites',
      'VIP Product Launch RSVP Portals',
      'Corporate Milestone Event Packages',
    ],
    metrics: { timeline: '2 Months', client: 'Vows & Venues', impact: '50K+ RSVPs Handled' },
    image: 'https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 7,
    title: 'Technical Specification & SRS Compiler',
    category: 'Project Report',
    shortDesc: 'Structured engineering reports, SRS documents, and LaTeX documentation systems.',
    longDesc:
      'Precision technical documentation packages transforming architecture diagrams, API schemas, and system specifications into publication-grade LaTeX PDFs and Markdown manuals.',
    technologies: ['LaTeX', 'Overleaf', 'Markdown', 'MS Word', 'Google Docs'],
    features: [
      'Standardized LaTeX macro and section templates',
      'Architecture and schema documentation formatting',
      'Clean mathematical and algorithmic typesetting',
      'Multi-format export (PDF, DOCX, Markdown)',
    ],
    useCases: [
      'ISO & Security Compliance Documentation',
      'Developer API Integration Manuals',
      'Technical Audit & Academic Engineering Reports',
    ],
    metrics: { timeline: '2.5 Months', client: 'Zentrio Internal', impact: '40+ Hours Saved/Report' },
    image: 'https://images.unsplash.com/photo-1457369804613-52c61a468e7d?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 8,
    title: 'Enterprise Design System & UX Audit',
    category: 'UI/UX Design',
    shortDesc: 'Interactive wireframes, accessible component systems, and UX funnel optimization.',
    longDesc:
      'End-to-end UX research, wireframe flows, interactive Framer/Figma prototypes, and WCAG keyboard accessibility audits engineered for rapid engineering handover.',
    technologies: ['Figma', 'Framer', 'Adobe XD', 'FigJam', 'Miro'],
    features: [
      'Accessible contrast and keyboard navigation audits',
      'Responsive desktop and mobile grid prototypes',
      'Interactive component state specifications',
      'Developer-ready token and spacing handoff',
    ],
    useCases: [
      'Enterprise FinTech Dashboard Redesigns',
      'Multi-step Onboarding Funnel Optimization',
      'Unified Multi-App Design System Architecture',
    ],
    metrics: { timeline: '3 Months', client: 'Aurelius Labs', impact: '94% System Usability Score' },
    image: 'https://images.unsplash.com/photo-1541462608143-67571c6738dd?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 9,
    title: 'Real-Time YOLO Vision Classifier',
    category: 'Machine Learning',
    shortDesc: 'Edge computer vision models, predictive scoring, and automated inference APIs.',
    longDesc:
      'Low-latency computer vision and ML inference pipelines built on PyTorch and YOLO for real-time object sorting, anomaly inspection, and automated document parsing.',
    technologies: ['Python', 'PyTorch', 'YOLO', 'OpenCV', 'TensorFlow', 'Scikit-Learn', 'HuggingFace'],
    features: [
      'Low-latency video frame ingestion pipelines',
      'Domain-fine-tuned YOLO detection weights',
      'Authenticated REST inference endpoint wrappers',
      'Automated drift and accuracy monitoring logs',
    ],
    useCases: [
      'Logistics Conveyor Real-time Sorting Vision',
      'Automated Quality & Anomaly Inspection',
      'Document Layout Parsing & Classification',
    ],
    metrics: { timeline: '6 Months', client: 'Logix Logistics', impact: '99.8% Vision Accuracy' },
    image: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80',
  },
];

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'svc_web',
    tier: 'Web Application',
    description: 'Custom web applications, enterprise portals, SaaS platforms, and management dashboards.',
    originalPrice: 14999,
    offerPrice: 9999,
    discountLabel: '33% OFF',
    billingType: 'Fixed fee',
    popular: true,
    features: [
      'Astro / React / Next.js frontend',
      'Secure JWT & CSRF cookie auth',
      'REST API & Firestore integration',
      'Custom Admin Management Panel',
    ],
  },
  {
    id: 'svc_mobile',
    tier: 'Mobile Application',
    description: 'Cross-platform iOS & Android applications with offline-first sync capabilities.',
    originalPrice: 19999,
    offerPrice: 15000,
    discountLabel: '25% OFF',
    billingType: 'Fixed fee',
    features: [
      'iOS & Android unified codebase',
      'Biometric authentication support',
      'Offline SQLite sync engine',
      'Push notification center',
    ],
  },
  {
    id: 'svc_ai_rag',
    tier: 'AI Chatbot / RAG',
    description: 'Custom AI support assistants and grounded Retrieval-Augmented Generation pipelines.',
    originalPrice: 29999,
    offerPrice: 18999,
    discountLabel: '36% OFF',
    billingType: 'Fixed fee',
    popular: true,
    features: [
      'Custom RAG vector ingestion',
      'Gemini, Claude & Groq routing',
      'Cited source reference links',
      'Prompt & guardrail controls',
    ],
  },
  {
    id: 'svc_analytics',
    tier: 'Data Analytics',
    description: 'Business intelligence dashboards, ETL pipelines, and automated anomaly reporting.',
    originalPrice: 19999,
    offerPrice: 12999,
    discountLabel: '35% OFF',
    billingType: 'Fixed fee',
    features: [
      'Automated ETL data pipelines',
      'Statistical anomaly alerts',
      'Scheduled PDF executive reports',
      'Interactive BI chart panels',
    ],
  },
  {
    id: 'svc_uiux',
    tier: 'UI/UX Design',
    description: 'Modern user experiences, interactive prototypes, design tokens, and accessibility audits.',
    originalPrice: 14999,
    offerPrice: 8999,
    discountLabel: '40% OFF',
    billingType: 'Fixed fee',
    features: [
      'High-fidelity Figma prototypes',
      'Responsive grid wireframes',
      'Tokenized spacing & color guide',
      'Keyboard accessibility audit',
    ],
  },
  {
    id: 'svc_ml',
    tier: 'Machine Learning',
    description: 'Edge computer vision models, predictive forecasting, and custom inference APIs.',
    originalPrice: 29999,
    offerPrice: 20000,
    discountLabel: '33% OFF',
    billingType: 'Fixed fee',
    features: [
      'Custom YOLO vision weights',
      'Low-latency video inference',
      'Trained model weights package',
      'Secured REST API endpoints',
    ],
  },
  {
    id: 'svc_branding',
    tier: 'Branding & Logo',
    description: 'Startup visual identity, scalable vector logo marks, and brand usage guidelines.',
    originalPrice: 3999,
    offerPrice: 2000,
    discountLabel: '50% OFF',
    billingType: 'Fixed fee',
    features: [
      'Original responsive SVG logos',
      'Figma color & type libraries',
      'Print-ready export packs',
      'Digital brand guidelines doc',
    ],
  },
  {
    id: 'svc_report',
    tier: 'Project Report',
    description: 'Structured technical documentation, SRS specifications, and LaTeX report compilation.',
    originalPrice: 2999,
    offerPrice: 1500,
    discountLabel: '50% OFF',
    billingType: 'Fixed fee',
    features: [
      'Standard LaTeX spec layouts',
      'Architecture & schema diagrams',
      'Multi-format PDF & MD export',
      'Consistent typography system',
    ],
  },
  {
    id: 'svc_invitation',
    tier: 'Invitation Design',
    description: 'Digital event invitations, creative RSVP cards, and launch event assets.',
    originalPrice: 2999,
    offerPrice: 999,
    discountLabel: '66% OFF',
    billingType: 'Fixed fee',
    features: [
      'Custom layout variations',
      'Editorial typography hierarchy',
      'Online RSVP link integration',
      'High-resolution PDF exports',
    ],
  },
];

export const SPECIAL_OFFERS = [
  'Free Architecture Consultation',
  'Fast 7–14 Day MVP Kickoff',
  '10% Multi-Service Bundle (BUNDLE10)',
  'Full Source Code & Handover',
  'Post-Launch Technical Support',
];

export const TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'w1',
    name: 'Syed Rashid S',
    role: 'Co-Founder & Chief Architect',
    bio: 'Leads software architecture, distributed backend systems, and developer platforms—aligning client digital transformations with reliable cloud and AI infrastructure.',
    quote: 'The best way to predict the future is to engineer it with clarity and discipline.',
    experience: '2+ Years',
    email: 'syedrashid272005@gmail.com',
    skills: [
      { name: 'System Architecture', level: 95 },
      { name: 'Platform Strategy', level: 90 },
      { name: 'API & Cloud Security', level: 88 },
    ],
    image: '/assets/team/syed.jpg',
  },
  {
    id: 'w2',
    name: 'Pushparaj B',
    role: 'Co-Founder & Computer Vision Lead',
    bio: 'Specializes in Python, real-time video processing, YOLO object detection pipelines, and high-responsiveness web and mobile interfaces.',
    quote: 'Simplicity is not the absence of features, but the presence of clear utility.',
    experience: '2+ Years',
    email: 'pushparajforyou6@gmail.com',
    skills: [
      { name: 'Python & Vision', level: 90 },
      { name: 'Computer Vision', level: 85 },
      { name: 'Frontend & Backend', level: 93 },
    ],
    image: '/assets/team/pushparaj.png',
  },
  {
    id: 'w3',
    name: 'Gowri Sankar V S',
    role: 'Co-Founder & Engineering Lead',
    bio: 'Drives full-stack engineering execution, scalable workspace delivery, and production reliability across client engagements.',
    quote: 'Reliable software comes from clean execution and disciplined engineering.',
    experience: '2+ Years',
    email: 'gxwr143@gmail.com',
    skills: [
      { name: 'Full-Stack Engineering', level: 92 },
      { name: 'Delivery Operations', level: 90 },
      { name: 'Database Systems', level: 86 },
    ],
    image: '/assets/team/gowrisankar.jpeg',
  },
  {
    id: 'w4',
    name: 'Rishigesh K',
    role: 'Co-Founder & Lead AI Engineer',
    bio: 'Focuses on neural network optimization, large language models, custom Retrieval-Augmented Generation (RAG) workflows, and production ML deployment.',
    quote: 'Well-grounded models turn raw organizational data into dependable decisions.',
    experience: '2+ Years',
    email: 'rishigeshkrishnasamy412@gmail.com',
    skills: [
      { name: 'AI & Machine Learning', level: 92 },
      { name: 'RAG & LLM Systems', level: 88 },
      { name: 'Data Analytics', level: 78 },
    ],
    image: '/assets/team/rishigesh.jpeg',
  },
];
