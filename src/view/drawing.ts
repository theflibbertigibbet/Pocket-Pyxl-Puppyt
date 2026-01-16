
import type { BoneSegment, Point, Skeleton } from '../core/types';
import { W } from '../core/kinematics';

// --- Theme & constants ---
const SELECTION_COLOR = '#E025A8'; // Magenta for "Aim" mode highlight
const JOINT_FILL_COLOR = '#1A1A1A';
const PIN_COLOR = '#FF3B30'; // Also used for pinned joints
const JOINT_RADIUS = 5;

// --- Asset Cache ---
const imageCache: { [src: string]: HTMLImageElement } = {};

// --- Color Palettes ---

// Default: A completely grayscale version
const DEFAULT_PALETTE = {
  PAPER: '#D3D3D3',         // Torso (Light Gray)
  INK: '#A4A4A4',           // Head, Forearms, Shins (Gray)
  SKIRT: '#484848',          // Waist, Biceps (Dark Gray)
  PRIMARY_MASS: '#1A1A1A',    // Thighs, Hands / Feet (Black)
  PIVOT: '#4D4D4D',           // Neck (Mid Gray)
};

// Pigment Pack: The desaturated color scheme
const PIGMENT_PALETTE = {
  PAPER: '#D1D9C7',         // Torso (Desaturated Cool Yellow-Green)
  INK: '#A4A4A4',           // Head, Forearms, Shins (Light Gray)
  SKIRT: '#4D3A61',          // Waist, Biceps (Desaturated Dark Purple)
  PRIMARY_MASS: '#1A1A1A',    // Thighs, Hands / Feet (Black)
  PIVOT: '#4D4D4D',           // Neck
};

// Ink: A dark, almost-black purple skin.
const INK_PALETTE = {
  PAPER: '#24212b',
  INK: '#24212b',
  SKIRT: '#24212b',
  PRIMARY_MASS: '#24212b',
  PIVOT: '#24212b',
};

// Emperor: A duplicate of the high-contrast Ink skin.
const EMPEROR_PALETTE = {
  PAPER: '#A4A4A4',
  INK: '#A4A4A4',
  SKIRT: '#A4A4A4',
  PRIMARY_MASS: '#1A1A1A',    // Used for hands/feet
  PIVOT: '#A4A4A4',
};

const HOMER_PALETTE = {
  PAPER: '#FFFFFF',         // White
  INK: '#FFD700',           // Yellow
  SKIRT: '#3B82F6',          // Blue
  PRIMARY_MASS: '#FFFFFF',    // White (for collar)
  PIVOT: '#FFFFFF',           // White (for neck)
};


export const PALETTES = {
  default: DEFAULT_PALETTE,
  pigment: PIGMENT_PALETTE,
  ink: INK_PALETTE,
  emperor: EMPEROR_PALETTE,
  homer: HOMER_PALETTE,
};

export type Skin = keyof typeof PALETTES;

const getColor = (key: string, skin: Skin): string => {
  const palette = PALETTES[skin];

  if (skin === 'homer') {
    if (key === 'head' || key.includes('elbow') || key.includes('hand')) return palette.INK; // Yellow
    if (key === 'torso' || key.includes('shoulder')) return palette.PAPER; // White
    if (key === 'waist' || key.includes('hip') || key.includes('knee')) return palette.SKIRT; // Blue
    if (key.includes('foot')) return '#24212b'; // Black
    return palette.PAPER; // Fallback to white for other parts like neck
  }

  // The 'Ink' and 'Emperor' skins have special logic to make most parts a single color.
  if (skin === 'ink' || skin === 'emperor') {
    if (key.includes('hand') || key.includes('foot')) {
      return palette.PRIMARY_MASS; // Hands and feet remain black
    }
    return palette.INK; // Everything else is light gray
  }
  
  // Logic for 'default' and 'pigment' skins
  if (key === 'torso') return palette.PAPER;
  if (key === 'head') return palette.INK;
  if (key === 'waist') return palette.SKIRT;
  if (key === 'neck') return palette.PIVOT;
  
  // Limbs
  if (key.includes('hip')) return palette.PRIMARY_MASS;
  if (key.includes('shoulder')) return palette.SKIRT;
  if (key.includes('elbow') || key.includes('knee')) return palette.INK;
  if (key.includes('hand') || key.includes('foot')) return palette.PRIMARY_MASS;

  return '#000000'; // Fallback
};

// --- Dynamic Path definitions for each part ---

const pathHead = (ctx: CanvasRenderingContext2D, width: number) => {
  // width is HEAD_SIZE. The base size this was designed for was ~63.
  const scale = width / 63;
  const collarLength = 15 * scale;
  const collarWidth = 26 * scale;
  const neckHeight = 15 * scale;
  const headRadius = 28 * scale * (2 / 3);

  // This defines a compound path for filling later.
  ctx.beginPath();
  ctx.ellipse(collarLength / 2, 0, collarLength / 2, collarWidth / 2, 0, 0, Math.PI * 2);
  ctx.closePath();
  
  const headCenterX = neckHeight + headRadius * 0.9;
  ctx.moveTo(headCenterX + headRadius, 0); 
  ctx.arc(headCenterX, 0, headRadius, 0, Math.PI * 2);
  ctx.closePath();
};

const pathTorso = (ctx: CanvasRenderingContext2D, length: number, width: number) => {
  const halfWidth = width / 2;
  ctx.beginPath();
  ctx.moveTo(0, 0); 
  ctx.lineTo(length, -halfWidth);
  ctx.lineTo(length, halfWidth);
  ctx.closePath();
};

const pathWaist = (ctx: CanvasRenderingContext2D, length: number, width: number) => {
  const halfWidth = width / 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(length, -halfWidth);
  ctx.lineTo(length, halfWidth);
  ctx.closePath();
};

const pathLimb = (ctx: CanvasRenderingContext2D, length: number, width: number) => {
    const halfWidth = width / 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length / 2, -halfWidth);
    ctx.lineTo(length, 0);
    ctx.lineTo(length / 2, halfWidth);
    ctx.closePath();
};

const pathHandOrFoot = (ctx: CanvasRenderingContext2D, length: number, width: number) => {
  const halfWidth = width / 2;
  ctx.beginPath();
  ctx.moveTo(0, -halfWidth);
  ctx.lineTo(length, 0);
  ctx.lineTo(0, halfWidth);
  ctx.closePath();
};


const PATH_MAP: { [key: string]: (ctx: CanvasRenderingContext2D, length: number, width: number) => void } = {
  'head': (ctx, _len, width) => pathHead(ctx, width),
  'neck': () => {}, // Neck is implicit
  'torso': pathTorso, 
  'waist': pathWaist,
  'left.shoulder': pathLimb, 'right.shoulder': pathLimb,
  'left.elbow': pathLimb, 'right.elbow': pathLimb,
  'left.hand': pathHandOrFoot, 'right.hand': pathHandOrFoot,
  'left.hip': pathLimb, 'right.hip': pathLimb,
  'left.knee': pathLimb, 'right.knee': pathLimb,
  'left.foot': pathHandOrFoot, 'right.foot': pathHandOrFoot,
};

export const drawSilhouette = (ctx: CanvasRenderingContext2D, skeleton: Skeleton, color = '#1A1A1A') => {
    ctx.save();
    ctx.fillStyle = color;
    skeleton.bones.forEach(bone => {
        const pathFn = PATH_MAP[bone.key];
        if (!pathFn) return;
        ctx.save();
        ctx.translate(bone.start.x, bone.start.y);
        ctx.rotate(bone.angle);
        const boneLength = Math.hypot(bone.end.x - bone.start.x, bone.end.y - bone.start.y);
        pathFn(ctx, boneLength, bone.width);
        ctx.fill();
        ctx.restore();
    });
    ctx.restore();
};

export const drawWireframe = (ctx: CanvasRenderingContext2D, skeleton: Skeleton) => {
    ctx.save();
    ctx.strokeStyle = '#1A1A1A';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.35;
    skeleton.bones.forEach(bone => {
        if (bone.key === 'head') return; // Don't draw head bone line
        ctx.beginPath();
        ctx.moveTo(bone.start.x, bone.start.y);
        ctx.lineTo(bone.end.x, bone.end.y);
        ctx.stroke();
    });
    drawJoints(ctx, skeleton.joints);
    ctx.restore();
};

const drawSelectionHighlight = (ctx: CanvasRenderingContext2D, bone: BoneSegment) => {
  const pathFn = PATH_MAP[bone.key];
  if (!pathFn) return;
  ctx.save();
  ctx.translate(bone.start.x, bone.start.y);
  ctx.rotate(bone.angle);
  const boneLength = Math.hypot(bone.end.x - bone.start.x, bone.end.y - bone.start.y);
  pathFn(ctx, boneLength, bone.width);
  ctx.strokeStyle = SELECTION_COLOR;
  ctx.lineWidth = 12;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.restore();
};

const drawImageAsset = (ctx: CanvasRenderingContext2D, bone: BoneSegment, assetUrl: string) => {
    const drawImg = (img: HTMLImageElement) => {
        const boneLength = Math.hypot(bone.end.x - bone.start.x, bone.end.y - bone.start.y);
        if (boneLength < 1) return;
        const boneAngle = Math.atan2(bone.end.y - bone.start.y, bone.end.x - bone.start.x);
        const center = { x: (bone.start.x + bone.end.x) / 2, y: (bone.start.y + bone.end.y) / 2 };
        const h = bone.width;
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.rotate(boneAngle);
        ctx.drawImage(img, -boneLength / 2, -h / 2, boneLength, h);
        ctx.restore();
    };
    if (imageCache[assetUrl]) {
        if(imageCache[assetUrl].complete) drawImg(imageCache[assetUrl]);
    } else {
        const img = new Image();
        img.src = assetUrl;
        img.onload = () => {}; 
        imageCache[assetUrl] = img;
    }
};

export const drawPart = (ctx: CanvasRenderingContext2D, bone: BoneSegment, isHighlighted: boolean, assetUrl: string | null, skin: Skin) => {
    if (isHighlighted) {
        drawSelectionHighlight(ctx, bone);
    }
    if (assetUrl) {
        drawImageAsset(ctx, bone, assetUrl);
        return;
    }
    
    // --- Custom Part Drawing Logic ---
    if (bone.key === 'head') {
      ctx.save();
      ctx.translate(bone.start.x, bone.start.y);
      ctx.rotate(bone.angle);

      // Scale all drawing based on the bone's width (HEAD_SIZE)
      const scale = bone.width / 63; // Base size this was designed for was ~63.
      const collarLength = 15 * scale;
      const collarWidth = 26 * scale;
      const neckHeight = 15 * scale;
      const headRadius = 28 * scale * (2 / 3);

      // Draw collar shape
      ctx.beginPath();
      ctx.ellipse(collarLength / 2, 0, collarLength / 2, collarWidth / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = PALETTES[skin].PRIMARY_MASS;
      ctx.fill();

      // Draw head shape
      const headCenterX = neckHeight + headRadius * 0.9;
      ctx.beginPath();
      ctx.arc(headCenterX, 0, headRadius, 0, Math.PI * 2);
      ctx.fillStyle = getColor('head', skin);
      ctx.fill();

      ctx.restore();
    } else {
      // Default drawing for all other parts
      const pathFn = PATH_MAP[bone.key];
      if (!pathFn) return;
      ctx.save();
      ctx.translate(bone.start.x, bone.start.y);
      ctx.rotate(bone.angle);
      const boneLength = Math.hypot(bone.end.x - bone.start.x, bone.end.y - bone.start.y);
      pathFn(ctx, boneLength, bone.width);
      ctx.fillStyle = getColor(bone.key, skin);
      ctx.fill();
      ctx.restore();
    }
};

export const drawJoints = (ctx: CanvasRenderingContext2D, joints: { [key: string]: Point }, pinnedPoints?: { [key: string]: Point } | null, dragMode?: string | null) => {
    const GROUNDED_PIN_COLOR = '#3B82F6';
    for (const key in joints) {
        const p = joints[key];
        const isPinned = pinnedPoints && pinnedPoints[key];
        const isHead = key === 'head';
        const isGroundedAnchor = dragMode === 'grounded_ik' && isPinned;
        if (isGroundedAnchor) {
            ctx.save();
            ctx.fillStyle = GROUNDED_PIN_COLOR;
            ctx.globalAlpha = 0.4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, JOINT_RADIUS * 3.5, 0, 2 * Math.PI);
            ctx.fill();
            ctx.restore();
        }
        if (isHead && !isPinned) continue;
        ctx.fillStyle = isPinned ? PIN_COLOR : JOINT_FILL_COLOR;
        const radius = isPinned ? JOINT_RADIUS * 1.5 : JOINT_RADIUS;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI);
        ctx.fill();
    }
};

export const drawJointMarkers = (ctx: CanvasRenderingContext2D, joints: { [key: string]: Point }) => {
    const markerSize = 10;
    ctx.save();
    ctx.strokeStyle = 'rgba(60, 60, 67, 0.2)';
    ctx.lineWidth = 1;
    for (const key in joints) {
        const p = joints[key];
        ctx.beginPath();
        ctx.moveTo(p.x - markerSize, p.y);
        ctx.lineTo(p.x + markerSize, p.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - markerSize);
        ctx.lineTo(p.x, p.y + markerSize);
        ctx.stroke();
    }
    ctx.restore();
};
