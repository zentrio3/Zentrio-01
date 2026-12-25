export type MiniCaseId =
  | 'GREET'
  | 'CHASE'
  | 'CURIOUS'
  | 'FOLLOW'
  | 'PATROL'
  | 'BOUNDARY'
  | 'NOD'
  | 'DOCKED';

export type MiniFaceExpression = 'happy' | 'heart' | 'cool' | 'wink' | 'neutral' | 'hud';
export type MiniFaceStyle = 'smooth' | 'pixel' | 'mesh';
export type MiniActionPose = 'idle' | 'hi' | 'nod' | 'think';
export type PageSectionZone = 'hero' | 'company' | 'services' | 'vision' | 'studio';

export interface MiniAgentState {
  /** Normalized screen coordinates [-1..1] */
  x: number;
  y: number;
  vx: number;
  vy: number;
  activeCase: MiniCaseId;
  actionPose: MiniActionPose;
  suggestedExpr: MiniFaceExpression;
  speechText: string;
  showSpeech: boolean;
  bankRoll: number;
  pitchTilt: number;
  yawFace: number;
  lastGreetTime: number;
  lastSectionSeen: PageSectionZone;
  manualPoseUntil: number;
  manualPose: MiniActionPose;
  manualSpeech: string;
  manualExpr: MiniFaceExpression | null;
}

export interface MiniStepInput {
  dt: number;
  now: number;
  cursorX: number;
  cursorY: number;
  cursorVx: number;
  cursorVy: number;
  cursorIdleSec: number;
  section: PageSectionZone;
  freeFlyEnabled: boolean;
  dockedTarget: { x: number; y: number };
}

export function createInitialMiniAgent(): MiniAgentState {
  return {
    x: 0.62,
    y: 0.05,
    vx: 0,
    vy: 0,
    activeCase: 'PATROL',
    actionPose: 'idle',
    suggestedExpr: 'happy',
    speechText: 'Hii! 👋',
    showSpeech: false,
    bankRoll: 0,
    pitchTilt: 0,
    yawFace: 0,
    lastGreetTime: -10,
    lastSectionSeen: 'hero',
    manualPoseUntil: 0,
    manualPose: 'idle',
    manualSpeech: '',
    manualExpr: null,
  };
}

const SECTION_LINES: Record<PageSectionZone, string> = {
  hero: 'Welcome to Zentrio! 👋',
  company: 'Agile · Progressive · Endurance',
  services: 'Web · RAG AI · Vision Systems',
  vision: 'Built for clean endurance.',
  studio: 'Customize my visor screen! ✨',
};

/**
 * Trained PD-Steering + Multi-Case Interactive Decision Engine for Zentrio Mini
 * Controls aerial monitor flight, cursor personal-space orbit, edge repulsion,
 * aerodynamic banking, contextual speech, and visor emotion state.
 */
export function stepMiniBehavior(state: MiniAgentState, input: MiniStepInput): MiniAgentState {
  const dt = Math.min(Math.max(input.dt, 0.001), 0.05);
  const { now, cursorX, cursorY, cursorVx, cursorVy, cursorIdleSec, section, freeFlyEnabled, dockedTarget } =
    input;

  const cursorSpeed = Math.hypot(cursorVx, cursorVy);
  const dx = cursorX - state.x;
  const dy = cursorY - state.y;
  const distToCursor = Math.hypot(dx, dy);

  let targetX = dockedTarget.x;
  let targetY = dockedTarget.y;
  let nextCase: MiniCaseId = 'DOCKED';
  let nextPose: MiniActionPose = 'idle';
  let nextExpr: MiniFaceExpression = 'happy';
  let speech = state.speechText;
  let showSpeech = false;

  // 1. Manual trigger override (e.g. user clicked robot or pressed Nod/Wave/Think)
  if (now < state.manualPoseUntil) {
    nextCase = state.manualPose === 'nod' ? 'NOD' : 'GREET';
    nextPose = state.manualPose;
    nextExpr = state.manualExpr || (state.manualPose === 'nod' ? 'heart' : 'happy');
    speech = state.manualSpeech || 'Yes! ✓';
    showSpeech = true;
  }

  // 2. Free-Flight Mode across the monitor
  if (freeFlyEnabled) {
    if (cursorIdleSec > 2.8) {
      // CASE: Autonomous figure-8 aerial patrol
      nextCase = 'PATROL';
      targetX = Math.sin(now * 0.55) * 0.58;
      targetY = Math.sin(now * 1.1) * 0.22 + 0.06;
      nextPose = 'idle';
      nextExpr = 'hud';
      if (now % 9 < 2.2) {
        speech = SECTION_LINES[section];
        showSpeech = true;
      }
    } else if (cursorSpeed > 1.45) {
      // CASE: High-speed cursor chase
      nextCase = 'CHASE';
      // Aim just behind/beside cursor so robot never occludes pointer
      const sideOffset = cursorX > 0 ? -0.22 : 0.22;
      targetX = cursorX + sideOffset;
      targetY = cursorY + 0.06;
      nextPose = 'idle';
      nextExpr = 'cool';
      speech = 'Tracking fast! ⚡';
      showSpeech = true;
    } else if (distToCursor < 0.16) {
      // CASE: Curious close hover
      nextCase = 'CURIOUS';
      // Maintain smart 0.22 personal space offset
      const angle = Math.atan2(state.y - cursorY, state.x - cursorX);
      targetX = cursorX + Math.cos(angle) * 0.22;
      targetY = cursorY + Math.sin(angle) * 0.18;
      if (now - state.lastGreetTime > 5.0) {
        state.lastGreetTime = now;
      }
      nextPose = 'think';
      nextExpr = 'wink';
      speech = section === 'studio' ? 'Try changing my eyes!' : 'Click me! 👋';
      showSpeech = true;
    } else if (distToCursor < 0.36 && now - state.lastGreetTime > 6.5) {
      // CASE: Friendly Greet when cursor enters zone
      state.lastGreetTime = now;
      state.manualPoseUntil = now + 2.4;
      state.manualPose = 'hi';
      state.manualExpr = 'happy';
      state.manualSpeech = SECTION_LINES[section];
      nextCase = 'GREET';
      nextPose = 'hi';
      nextExpr = 'happy';
      speech = state.manualSpeech;
      showSpeech = true;
    } else {
      // CASE: Magnetic Companion Follow (offset halo beside cursor)
      nextCase = 'FOLLOW';
      const offsetX = cursorX > 0.1 ? -0.25 : 0.25;
      const offsetY = cursorY > 0.25 ? -0.14 : 0.12;
      targetX = cursorX + offsetX;
      targetY = cursorY + offsetY;
      if (now >= state.manualPoseUntil) {
        nextPose = 'idle';
        nextExpr = 'happy';
      }
    }

    // Section transition micro-callout
    if (section !== state.lastSectionSeen) {
      state.lastSectionSeen = section;
      if (now >= state.manualPoseUntil) {
        state.manualPoseUntil = now + 2.3;
        state.manualPose = section === 'vision' ? 'think' : 'hi';
        state.manualExpr = section === 'studio' ? 'heart' : 'happy';
        state.manualSpeech = SECTION_LINES[section];
      }
    }

    // Edge boundary avoidance repulsion field
    if (Math.abs(state.x) > 0.80 || Math.abs(state.y) > 0.72) {
      nextCase = 'BOUNDARY';
    }
    targetX = Math.max(-0.78, Math.min(0.78, targetX));
    targetY = Math.max(-0.62, Math.min(0.62, targetY));
  } else {
    // Docked neatly inside the Visor Studio viewport
    targetX = dockedTarget.x;
    targetY = dockedTarget.y;
    nextCase = now < state.manualPoseUntil ? nextCase : 'DOCKED';
  }

  // PD Spring-Damper Flight Physics
  const stiffness = freeFlyEnabled ? 7.5 : 10.0;
  const damping = freeFlyEnabled ? 4.4 : 5.8;
  const ax = (targetX - state.x) * stiffness - state.vx * damping;
  const ay = (targetY - state.y) * stiffness - state.vy * damping;

  state.vx += ax * dt;
  state.vy += ay * dt;
  state.x += state.vx * dt;
  state.y += state.vy * dt;

  // Aerodynamic roll & pitch from velocity + yaw toward cursor
  const targetBank = Math.max(-0.34, Math.min(0.34, -state.vx * 0.26));
  const targetPitch = Math.max(-0.22, Math.min(0.22, state.vy * 0.18));
  const targetYaw = Math.max(-0.55, Math.min(0.55, (cursorX - state.x) * 0.65));

  state.bankRoll += (targetBank - state.bankRoll) * 0.14;
  state.pitchTilt += (targetPitch - state.pitchTilt) * 0.14;
  state.yawFace += (targetYaw - state.yawFace) * 0.12;

  state.activeCase = nextCase;
  state.actionPose = nextPose;
  state.suggestedExpr = nextExpr;
  state.speechText = speech;
  state.showSpeech = showSpeech;

  return state;
}
