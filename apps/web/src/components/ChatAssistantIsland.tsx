import React, { useState, useRef, useEffect } from 'react';
import { X, Send } from 'lucide-react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface Message {
  role: 'user' | 'assistant';
  html: string;
}

const ALLOWED_TAGS = new Set(['A', 'STRONG', 'B', 'I', 'EM', 'BR', 'CODE']);

const isSafeHref = (raw: string): boolean => {
  const val = raw.trim();
  if (val.startsWith('/') && !val.startsWith('//')) return true;
  if (val.toLowerCase().startsWith('mailto:')) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

const sanitizeChatHtml = (input: string): string => {
  if (typeof window === 'undefined' || !input) return '';
  const doc = new DOMParser().parseFromString(input, 'text/html');
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    const inner = Array.from(el.childNodes).map(walk).join('');
    if (!ALLOWED_TAGS.has(tag)) return inner;
    if (tag === 'BR') return '<br>';
    if (tag === 'A') {
      const href = el.getAttribute('href') || '';
      if (!isSafeHref(href)) return inner;
      const safeHref = href.replace(/"/g, '&quot;');
      return `<a href="${safeHref}" class="chat-link">${inner}</a>`;
    }
    const lower = tag.toLowerCase();
    return `<${lower}>${inner}</${lower}>`;
  };
  return Array.from(doc.body.childNodes).map(walk).join('');
};

/**
 * Compact interactive 3D Zentrio Mini Robot assistant launcher:
 * Renders worker-free /models/Zentrio_Mini_Viewer.glb waving "Hii!" with a smiling (^^) flat OLED face
 * in the bottom-right corner with zero Draco worker/CSP dependency.
 */
const MiniLauncher3D: React.FC = () => {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.05,
      20
    );
    camera.position.set(-0.18, 0.58, 1.72);
    camera.lookAt(0, 0.53, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.85;

    scene.add(new THREE.AmbientLight('#dce8ff', 0.85));
    const key = new THREE.DirectionalLight('#ffffff', 2.25);
    key.position.set(-1.3, 2.0, 2.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#ff9a4d', 1.2);
    rim.position.set(1.5, 1.2, -1.2);
    scene.add(rim);

    // Smiling (^^) flat OLED canvas texture
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 512;
    faceCanvas.height = 320;
    const ctx = faceCanvas.getContext('2d')!;
    ctx.fillStyle = '#04070e';
    ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = 14;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(256 + s * 96, 146, 36, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(256, 178, 38, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();

    const faceTex = new THREE.CanvasTexture(faceCanvas);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.flipY = false;

    let rootModel: THREE.Group | null = null;
    const bones: Record<string, THREE.Bone> = {};
    const restQuats: Record<string, THREE.Quaternion> = {};
    const restPos: Record<string, THREE.Vector3> = {};
    const restWorldDirs: Record<string, THREE.Vector3> = {};
    const restWorldQuats: Record<string, THREE.Quaternion> = {};
    const parentRestWorldQuats: Record<string, THREE.Quaternion> = {};

    const loader = new GLTFLoader();
    let disposed = false;

    loader.load('/models/Zentrio_Mini_Viewer.glb', (gltf) => {
      if (disposed) return;
      rootModel = gltf.scene;
      scene.add(rootModel);
      rootModel.updateMatrixWorld(true);

      rootModel.traverse((o) => {
        if ((o as THREE.Bone).isBone) {
          const b = o as THREE.Bone;
          bones[b.name] = b;
          restQuats[b.name] = b.quaternion.clone();
          restPos[b.name] = b.position.clone();
          const wq = new THREE.Quaternion();
          b.getWorldQuaternion(wq);
          restWorldQuats[b.name] = wq;
          restWorldDirs[b.name] = new THREE.Vector3(0, 1, 0).applyQuaternion(wq).normalize();
          const pq = new THREE.Quaternion();
          if (b.parent) b.parent.getWorldQuaternion(pq);
          parentRestWorldQuats[b.name] = pq;
        }
        if ((o as THREE.Mesh).isMesh) {
          const mesh = o as THREE.Mesh;
          if (
            mesh.name.includes('Mini_Face_Expr_') ||
            mesh.name.includes('Mini_Face_HUD_Corner')
          ) {
            mesh.visible = false;
          } else if (mesh.name.includes('Mini_Face_Display_Screen')) {
            const mat = (mesh.material as THREE.Material).clone() as THREE.MeshStandardMaterial;
            mat.emissiveMap = faceTex;
            mat.emissive = new THREE.Color('#ffffff');
            mat.emissiveIntensity = 1.65;
            mat.needsUpdate = true;
            mesh.material = mat;
          }
          const mat = mesh.material as THREE.MeshPhysicalMaterial;
          if (mat && mat.name.includes('Logo_Solid')) {
            mat.anisotropy = 0.0;
            mat.roughness = 0.28;
            mat.metalness = 0.22;
            if (mat.specularColor) mat.specularColor.set('#ffffff');
            mat.specularIntensity = 0.5;
          }
        }
      });
    });

    const _qWorld = new THREE.Quaternion();
    const _eul = new THREE.Euler();
    const _qTmp = new THREE.Quaternion();
    const _qInv = new THREE.Quaternion();
    const _vB = new THREE.Vector3();
    const _qTwist = new THREE.Quaternion();
    const _yAxis = new THREE.Vector3(0, 1, 0);

    const setDelta = (name: string, rx: number, ry: number, rz: number, alpha = 0.16) => {
      const b = bones[name];
      const rq = restQuats[name];
      const pwq = parentRestWorldQuats[name];
      if (!b || !rq || !pwq) return;
      _eul.set(rx, ry, rz, 'YXZ');
      _qWorld.setFromEuler(_eul);
      _qInv.copy(pwq).invert();
      _qTmp.copy(_qInv).multiply(_qWorld).multiply(pwq).multiply(rq);
      b.quaternion.slerp(_qTmp, alpha);
    };

    const aimDir = (name: string, tx: number, ty: number, tz: number, twistDeg = 0, alpha = 0.18) => {
      const b = bones[name];
      const rq = restQuats[name];
      const rdir = restWorldDirs[name];
      if (!b || !rq || !rdir || !rootModel) return;
      rootModel.updateMatrixWorld(true);
      const curParentWQ = new THREE.Quaternion();
      if (b.parent) b.parent.getWorldQuaternion(curParentWQ);
      _vB.set(tx, ty, tz).normalize();
      _qWorld.setFromUnitVectors(rdir, _vB);
      _qInv.copy(curParentWQ).invert();
      _qTmp.copy(_qInv).multiply(_qWorld).multiply(restWorldQuats[name]);
      if (Math.abs(twistDeg) > 0.01) {
        _qTwist.setFromAxisAngle(_yAxis, THREE.MathUtils.degToRad(twistDeg));
        _qTmp.multiply(_qTwist);
      }
      b.quaternion.slerp(_qTmp, alpha);
    };

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = performance.now() * 0.001;
      if (rootModel && bones.Head) {
        rootModel.position.y = Math.sin(t * 2.4) * 0.018;
        rootModel.rotation.y = -0.18 + Math.sin(t * 1.1) * 0.10;
        const wave = Math.sin(t * 7.2) * 0.22;
        aimDir('UpperArm_R', -0.90, 0.38, 0.20, 52, 0.18);
        aimDir('Forearm_R', -0.54 + wave * 0.55, 0.79, 0.28, 24, 0.18);
        aimDir('Hand_R', -0.44 + wave * 0.85, 0.88, 0.18, 15, 0.18);
        aimDir('UpperArm_L', 0.34, -0.93, -0.05, 0, 0.14);
        setDelta('Head', -0.04, -0.08, -0.05, 0.14);
        setDelta('Neck', -0.02, -0.04, -0.03, 0.14);
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      pmrem.dispose();
      envTex.dispose();
      faceTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={hostRef} className="pointer-events-none h-full w-full" />;
};

export const ChatAssistantIsland: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      html: 'Hii! I am Zentrio Mini. Ask about our services, pricing, engineering team, or architecture stack.',
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const sendQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = input.trim();
    if (!query || sending) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', html: query }]);
    setSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await res.json().catch(() => ({}));
      const reply =
        data?.response ||
        data?.message ||
        'Unable to reach the assistant right now. Please email zentrio3.contact@gmail.com.';
      setMessages((prev) => [...prev, { role: 'assistant', html: reply }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          html: 'Network error. Please use our <a href="/contact" class="underline text-indigo-600">Contact page</a>.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed z-[49]"
      style={{
        bottom: 'max(0.9rem, env(safe-area-inset-bottom))',
        right: 'max(0.9rem, env(safe-area-inset-right))',
      }}
    >
      {open ? (
        <div className="flex h-[460px] w-[350px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#141922] text-[11px] font-bold text-[#ff7a1a]">
                ^^
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">Zentrio Mini</div>
                <div className="text-[11px] text-slate-500">Hii! Ask about services & specs</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-xl bg-[#141922] px-3.5 py-2.5 text-white'
                    : 'mr-auto max-w-[90%] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-700 [&_a]:font-medium [&_a]:text-[#ff7a1a] [&_a]:underline'
                }
              >
                {m.role === 'user' ? (
                  <span>{m.html}</span>
                ) : (
                  <div dangerouslySetInnerHTML={{ __html: sanitizeChatHtml(m.html) }} />
                )}
              </div>
            ))}
            {sending && (
              <div className="mr-auto rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-500">
                Thinking...
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={sendQuery} className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Say hii or ask anything..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#ff7a1a] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#141922] text-white hover:bg-[#ff7a1a] hover:text-[#0b0f17] disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Chat with Zentrio Mini"
          className="group relative flex h-[84px] w-[76px] sm:h-[104px] sm:w-[92px] flex-col items-center justify-end bg-transparent focus:outline-none cursor-pointer"
        >
          <span className="pointer-events-none absolute -top-2 right-1 whitespace-nowrap rounded-full border border-slate-900/12 bg-white/95 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#141922] shadow-sm transition-transform duration-200 group-hover:-translate-y-0.5">
            Hii! <span className="text-[#ff7a1a]">^^</span>
          </span>
          <MiniLauncher3D />
        </button>
      )}
    </div>
  );
};
